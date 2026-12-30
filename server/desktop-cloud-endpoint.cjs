'use strict';
// Switch both clients together only after verifying the deployed signing key.
const base = process.env.PZ_USE_SUPABASE_ADMIN === '1'
  ? 'https://sfkexloenuyjkofkrktl.supabase.co/functions/v1/payzina-admin'
  : 'https://payzina-admin-production.up.railway.app';
module.exports = base + '/api/desktop-license';
