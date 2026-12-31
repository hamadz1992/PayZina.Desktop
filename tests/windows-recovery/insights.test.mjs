import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {insightSql,insights,dailySummary} from '../../server/insights.mjs';
test('net demand, margin, daily alert, aging and owner isolation',async t=>{
 const pg=new PGlite();
 t.after(()=>pg.close());
 await pg.exec(readFileSync(new URL('../../database/migrations/050_owner_daily_delivery.sql',import.meta.url),'utf8'));
 await pg.exec(`
 create table sales(id int,created_at date,total numeric,paid numeric,subtotal numeric,customer_id int,status text,invoice_number text);
 create table sale_items(id int,sale_id int,product_id int,product_name text,quantity int,line_total numeric,purchase_price numeric,item_type text);
 create table return_items(sale_item_id int,quantity int,refund_total numeric,line_total numeric);
 create table returns(sale_id int,total numeric,refund_method text,debt_reduction numeric);
 create table products(id int,name text,current_stock int,active boolean);
 create table customers(id int,name text,active boolean,is_default boolean);
 create table customer_payments(customer_id int, amount numeric);
 insert into customers values(1,'client',true,false);
 insert into products values(1,'tea',1,true);
 insert into sales select i,current_date-i,100,0,100,1,'paid','s' from unnest(array[8,15,22,29]) i;
 insert into customer_payments values(1,150);
 insert into sales values(1,current_date-1,60,60,60,null,'paid','1'),(2,current_date,8,8,10,null,'paid','2'),(3,current_date,0,0,10,1,'cancelled','3');
 insert into sale_items values(1,1,1,'tea',6,60,5,'product'),(2,2,1,'tea',1,10,9,'product'),(3,3,1,'tea',99,10,999,'product');
 insert into return_items values(1,1,10,10);
 insert into returns values(1,10,null,null);
 create table cloud_store_identity(singleton boolean,store_id text);
 insert into cloud_store_identity values(true,'A');`);
 const q=(s,args)=>pg.query(s.replace("localtime>=time '07:00'","true"),args);
 const d=insights((await q(insightSql)).rows[0]);
 assert.equal(d.drop,50);assert.equal(+d.buy[0].qty,2);assert.equal(+d.margins[0].profit,24);
 assert.equal(+d.losses[0].profit,-1);assert.equal(d.aging[0].age,22);assert.equal(+d.aging[0].balance,250);
 let sent=0;
 const run=store=>dailySummary(q,async()=>({sales:{count:1},netSales:50,netProfit:24,expenses:0,debt:250}),
  {PZ_OWNER_BOT_TOKEN:'fake',PZ_OWNER_CHAT_ID:'12',PZ_OWNER_STORE_ID:store},
  async()=>{sent++;return Response.json({ok:true})});
 await run('B');assert.equal(sent,0);await run('A');await run('A');assert.equal(sent,1);
});
