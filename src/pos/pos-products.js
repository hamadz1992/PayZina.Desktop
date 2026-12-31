export const toPosProduct = p => ({
  id: p.id,
  name: p.name,
  barcode: p.barcode || '',
  barcodes: Array.isArray(p.barcodes) ? p.barcodes.map(String) : [String(p.barcode || '')],
  category: p.category || '',
  unit: p.unit || '',
  purchase: Number(p.purchase_price || 0),
  price: Number(p.sale_price || 0),
  stock: Number(p.current_stock || 0),
  min: Number(p.minimum_stock || 0)
});

// An edited invoice keeps its own prices, and keeps lines whose product is no longer on sale.
export function invoiceToCart(items = [], products = []) {
  const byId = new Map(products.map(p => [String(p.id), p]));
  return items.map(item => {
    const price = Number(item.price ?? item.unit_price ?? 0);
    const quantity = Number(item.quantity || 1);
    if (item.item_type === 'direct_amount') {
      return { id: `direct-${item.id}`, name: 'سلعة', price, quantity, isDirectAmount: true };
    }
    const p = byId.get(String(item.product_id));
    return {
      id: p?.id ?? item.product_id,
      name: p?.name ?? item.name,
      barcode: p?.barcode ?? item.barcode,
      price,
      quantity,
      max: Number(p?.stock || 0) + quantity
    };
  });
}
