// Store-local calendar days. Closed days for demand and anomaly detection.
export const insightSql=`
WITH days AS (
 SELECT s.*,current_date-s.created_at::date age,
 CASE WHEN s.subtotal>0 THEN s.total::numeric/s.subtotal ELSE 1 END factor
 FROM sales s WHERE s.status<>'cancelled' AND s.created_at>=current_date-30 AND s.created_at<current_date+1
), lines AS (
 SELECT d.age,d.invoice_number,i.product_id,i.product_name,
 i.quantity-coalesce(r.qty,0) units,
 round((i.line_total*d.factor-coalesce(r.refund,0)-i.purchase_price*(i.quantity-coalesce(r.qty,0)))::numeric,2) profit
 FROM days d JOIN sale_items i ON d.id=i.sale_id
 LEFT JOIN LATERAL (SELECT sum(quantity) qty,sum(coalesce(refund_total,line_total*d.factor)) refund
 FROM return_items WHERE sale_item_id=i.id) r ON true WHERE i.item_type='product'
), products30 AS (
 SELECT product_id,max(product_name) name,sum(units) FILTER(WHERE age>0) sold,
 sum(profit) FILTER(WHERE age<30) profit FROM lines GROUP BY product_id
), buy AS (
 SELECT p.name,p.current_stock stock,t.sold,ceil(t.sold*14.0/30-p.current_stock) qty
 FROM products30 t JOIN products p ON p.id=t.product_id WHERE p.active AND t.sold>0
 AND t.sold*14.0/30>p.current_stock ORDER BY qty DESC LIMIT 50
), margins AS (
 SELECT name,profit FROM products30 WHERE profit IS NOT NULL ORDER BY profit DESC LIMIT 50
), losses AS (
 SELECT product_name name,invoice_number invoice,profit FROM lines WHERE age=0 AND profit<0 ORDER BY profit LIMIT 50
), invoices AS (
 SELECT s.id,s.customer_id,s.created_at,greatest(s.total-s.paid-coalesce(
 (SELECT sum(CASE WHEN refund_method IS NULL THEN total ELSE coalesce(debt_reduction,0) END)
 FROM returns WHERE sale_id=s.id),0),0) due FROM sales s WHERE s.status<>'cancelled' AND s.total>s.paid
), fifo AS (
 SELECT i.*,sum(due) over(partition by customer_id order by created_at,id) running FROM invoices i WHERE due>0
), aging AS (
 SELECT c.id,c.name,current_date-min(f.created_at)::date age,max(f.running)-coalesce(pay.amount,0) balance
 FROM fifo f JOIN customers c ON c.id=f.customer_id
 LEFT JOIN (SELECT customer_id,sum(amount) amount FROM customer_payments GROUP BY customer_id) pay ON pay.customer_id=c.id
 WHERE c.active AND NOT c.is_default AND f.running>coalesce(pay.amount,0)
 GROUP BY c.id,c.name,pay.amount HAVING current_date-min(f.created_at)::date>=7 ORDER BY age DESC LIMIT 50
), daily AS (
 SELECT age,sum(total-coalesce((SELECT sum(r.total) FROM returns r WHERE r.sale_id=d.id),0)) amount
 FROM days d WHERE age IN (1,8,15,22,29) GROUP BY age
)
SELECT (SELECT json_agg(buy) FROM buy) buy,(SELECT json_agg(margins) FROM margins) margins,
 (SELECT json_agg(losses) FROM losses) losses,(SELECT json_agg(aging) FROM aging) aging,
 coalesce(max(amount) FILTER(WHERE age=1),0) yesterday,
 CASE WHEN count(*) FILTER(WHERE age>1)=4 THEN avg(amount) FILTER(WHERE age>1) END baseline FROM daily`;
export function insights(row){
 const drop=row.baseline>0?100*(1-row.yesterday/row.baseline):0;
 return {...row,drop:drop>=30?Math.round(drop):0};
}
export async function dailySummary(query,dashboard,env=process.env,send=fetch){
 const {PZ_OWNER_BOT_TOKEN:token,PZ_OWNER_CHAT_ID:chat,PZ_OWNER_STORE_ID:store}=env;
 if(!token||!/^\d+$/.test(chat||'')||!store)return;
 const [target]=(await query(`SELECT (current_date-1)::text AS "day",current_date::text AS "until"
 FROM cloud_store_identity WHERE singleton AND store_id::text=$1 AND localtime>=time '07:00'`,[store])).rows;
 if(!target)return;
 const {day,until}=target;
 const claim=await query(`INSERT INTO owner_daily_delivery(store_id,day) VALUES($1,$2)
 ON CONFLICT(store_id,day) DO UPDATE SET attempted=now() WHERE NOT owner_daily_delivery.sent
 AND owner_daily_delivery.attempted<now()-interval '30 minutes' RETURNING day`,[store,day]);
 if(!claim.rows.length)return;
 const report=await dashboard(day,until);
 const text=['PayZina · '+day,'الفواتير '+report.sales.count,'صافي المبيعات '+report.netSales+' دج',
 'صافي الربح '+report.netProfit+' دج','المصاريف '+report.expenses+' دج','رصيد الديون الحالي '+report.debt+' دج'].join('\n');
 const response=await send('https://api.telegram.org/bot'+token+'/sendMessage',{method:'POST',redirect:'error',
 signal:AbortSignal.timeout(15000),headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chat,text})});
 if(!response.ok||!(await response.json()).ok)throw Error('Delivery failed');
 await query('UPDATE owner_daily_delivery SET sent=true WHERE store_id=$1 AND day=$2',[store,day]);
}
