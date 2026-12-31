export async function loginSupportIdentity(req, query) {
  const address = req.socket.remoteAddress;
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address)) return null;
  const { rows } = await query(`
    SELECT COALESCE(NULLIF(BTRIM(s.store_name), ''), i.store_name) AS "storeName",
           i.store_id AS "storeId"
    FROM cloud_store_identity i
    LEFT JOIN store_settings s ON s.id = 1
    WHERE i.singleton = TRUE
  `);
  return { storeName: rows[0]?.storeName || '', storeId: rows[0]?.storeId || '' };
}
