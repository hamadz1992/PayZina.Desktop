'use strict';
// Supabase is the default. Set 0 only for a deliberate Railway rollback.
const base = process.env.PZ_USE_SUPABASE_ADMIN !== '0'
  ? 'https://sfkexloenuyjkofkrktl.supabase.co/functions/v1/payzina-admin'
  : 'https://payzina-admin-production.up.railway.app';
module.exports = base + '/api/desktop-license';
