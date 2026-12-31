import { query } from './db.mjs';

// Changes whenever a row the POS shows is added, edited or removed (xmin is per row version).
export async function catalogVersion(userId) {
  const { rows } = await query(`
    SELECT md5(concat_ws('|',
      (SELECT string_agg(id::text || ':' || xmin::text, ',' ORDER BY id) FROM products),
      (SELECT string_agg(barcode || ':' || xmin::text, ',' ORDER BY barcode) FROM product_barcodes),
      (SELECT string_agg(id::text || ':' || xmin::text, ',' ORDER BY id) FROM customers),
      (SELECT string_agg(id::text || ':' || xmin::text, ',' ORDER BY id) FROM categories),
      (SELECT string_agg(id::text || ':' || xmin::text, ',' ORDER BY id) FROM units),
      (SELECT string_agg(product_id::text, ',' ORDER BY product_id) FROM favorite_products WHERE user_id = $1)
    )) AS version`, [userId]);
  return { version: rows[0].version };
}
