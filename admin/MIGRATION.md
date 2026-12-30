# PayZina deployment

Run from admin with Node 22+. Run node --test and node scripts/stage-edge.mjs.
The generated dist-edge directory is a staging workspace. Never publish it as static assets.
The payzina-admin handler authenticates admin sessions, MFA, device certificates and activation tokens itself.
Before deployment, preserve the original Railway session secret, password hash, username,
PZ_DESKTOP_SIGNING_KEY and contact as Supabase function secrets. The key must match
server/desktop-license-public.pem. Keep server secrets out of the Pages build.
The error relay uses MONITORING_INGEST_SECRET and optional TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.

Run node scripts/build-pages.mjs and serve only admin/dist through Cloudflare Pages.
Verify login, MFA, cookie expiry, /api/desktop-license/info public key, test activation
and encrypted backup round-trip before switching a test workstation with
PZ_USE_SUPABASE_ADMIN=1. Unset it to restore the previous endpoint.
