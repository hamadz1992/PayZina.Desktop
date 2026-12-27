// Finds invoices that were cancelled after a return had been recorded (the stock
// was put back twice) and corrects the excess with a compensating movement.
// Invoices, returns and money records are never changed or deleted.
import { query, withTransaction } from './db.mjs';
import { logAuditTx } from './audit.mjs';

export const REPAIR_REFERENCE = 'double_restock_fix';

const CONFLICT_SQL = `
  WITH returned AS (
    SELECT r.sale_id, ri.product_id, SUM(ri.quantity) AS quantity
    FROM returns r JOIN return_items ri ON ri.return_id=r.id
    GROUP BY r.sale_id, ri.product_id
  ), restocked AS (
    SELECT reference_id AS sale_id, product_id, SUM(quantity) AS quantity, MAX(created_at) AS cancelled_at
    FROM stock_movements WHERE type='CANCEL' AND reference_type='sale'
    GROUP BY reference_id, product_id
  )
  SELECT s.id AS sale_id, s.invoice_number, x.product_id, p.name AS product_name, p.active,
         p.current_stock, LEAST(x.quantity, c.quantity) AS excess, c.cancelled_at,
         (SELECT COALESCE(SUM(COALESCE(r.refund_amount, r.total)),0) FROM returns r WHERE r.sale_id=s.id) AS refunded,
         EXISTS(SELECT 1 FROM stock_movements f WHERE f.reference_type='${REPAIR_REFERENCE}'
                AND f.reference_id=s.id AND f.product_id=x.product_id) AS repaired,
         EXISTS(SELECT 1 FROM stock_movements a WHERE a.product_id=x.product_id AND a.created_at>c.cancelled_at
                AND COALESCE(a.reference_type,'') NOT IN ('sale','return','${REPAIR_REFERENCE}')) AS adjusted_later
  FROM returned x
  JOIN sales s ON s.id=x.sale_id AND s.status='cancelled'
  JOIN restocked c ON c.sale_id=x.sale_id AND c.product_id=x.product_id
  JOIN products p ON p.id=x.product_id
  ORDER BY c.cancelled_at, s.invoice_number, p.name`;

function classify(rows) {
  const remaining = new Map();
  return rows.map(row => {
    const productId = String(row.product_id);
    const excess = Number(row.excess);
    const stock = remaining.has(productId) ? remaining.get(productId) : Number(row.current_stock);
    let state = 'fixable';
    if (row.repaired) state = 'repaired';
    else if (!row.active) state = 'inactive';
    else if (row.adjusted_later) state = 'review_adjusted';
    else if (stock < excess) state = 'review_stock';
    if (state === 'fixable') remaining.set(productId, stock - excess);
    return {
      saleId: row.sale_id, invoiceNumber: row.invoice_number, productId,
      productName: row.product_name, currentStock: Number(row.current_stock),
      excess, refunded: Number(row.refunded), state
    };
  });
}

export async function findReturnConflicts(client = null) {
  const run = client ? client.query.bind(client) : query;
  return classify((await run(CONFLICT_SQL)).rows);
}

export async function repairReturnConflicts({ userId = null, createBackup }) {
  if (typeof createBackup !== 'function') throw new Error('A backup function is required.');
  if (!(await findReturnConflicts()).some(row => row.state === 'fixable')) return { backup: null, fixed: [] };
  // No correction happens unless this succeeds.
  const backup = await createBackup();
  const fixed = await withTransaction(async client => {
    await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, [REPAIR_REFERENCE]);
    await client.query(`SELECT id FROM products WHERE id IN (
      SELECT ri.product_id FROM return_items ri JOIN returns r ON r.id=ri.return_id
      JOIN sales s ON s.id=r.sale_id WHERE s.status='cancelled') ORDER BY id FOR UPDATE`);
    const rows = (await findReturnConflicts(client)).filter(row => row.state === 'fixable');
    for (const row of rows) {
      await client.query('UPDATE products SET current_stock=current_stock-$1, updated_at=now() WHERE id=$2', [row.excess, row.productId]);
      await client.query(`INSERT INTO stock_movements(product_id,type,quantity,reference_type,reference_id,note,user_id)
        VALUES($1,'ADJUSTMENT_OUT',$2,$3,$4,$5,$6)`,
        [row.productId, -row.excess, REPAIR_REFERENCE, row.saleId,
          `تصحيح إرجاع مزدوج للفاتورة ${row.invoiceNumber}`, userId]);
    }
    if (rows.length) {
      await logAuditTx(client, { userId, action: 'DOUBLE_RESTOCK_REPAIRED', entityType: 'sale', entityId: null,
        payload: { backup: backup?.name || null, rows: rows.map(r => ({ sale_id: r.saleId, product_id: r.productId, quantity: r.excess })) } });
    }
    return rows;
  });
  return { backup: backup?.name || null, fixed };
}
