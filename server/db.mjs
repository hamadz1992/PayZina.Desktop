import { instrumentClient } from './performance.mjs';
import pg from 'pg';
import 'dotenv/config';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Opt in for managed PostgreSQL (for example Supabase). Keep local PostgreSQL
  // unchanged by default; never disable certificate verification for TLS.
  ...(String(process.env.DB_SSL || '').toLowerCase() === 'true'
    ? { ssl: { rejectUnauthorized: true } }
    : {}),
  max: Number(process.env.DB_POOL_MAX || 10),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
});

pool.on('connect', instrumentClient);
pool.on('error', (error) => {
  console.error('[postgres] idle client error:', error);
});

// Stop new application work before taking the pre-restore snapshot.
// Existing transactions keep their own client until COMMIT/ROLLBACK.
let restoring=false;
function assertAvailable(){
  if(restoring)throw Object.assign(new Error('استعادة قاعدة البيانات جارية. انتظر اكتمالها.'),{statusCode:503});
}
export async function withRestoreLock(work){
  assertAvailable();
  restoring=true;
  try{
    const deadline=Date.now()+30000;
    while(pool.waitingCount || pool.totalCount>pool.idleCount){
      if(Date.now()>deadline)throw Object.assign(new Error('القاعدة مشغولة. لم تبدأ الاستعادة.'),{statusCode:503});
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    // Close our own idle clients gracefully before terminating other sessions.
    while(pool.idleCount>0){
      const idle=await pool.connect();
      idle.release(true);
    }
    return await work(pool.query.bind(pool));
  }finally{restoring=false}
}

export async function healthCheck() {
  const result = await query('SELECT 1 AS ok');
  return result.rows[0]?.ok === 1;
}

export async function query(text, params) {
  assertAvailable();
  return pool.query(text, params);
}

export async function withTransaction(work) {
  assertAvailable();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function withOptionalTransaction(client, work) {
  return client ? work(client) : withTransaction(work);
}
