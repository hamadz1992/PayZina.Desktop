import { monitorEventLoopDelay } from 'node:perf_hooks';
import { AsyncLocalStorage } from 'node:async_hooks';

const context = new AsyncLocalStorage();
const delay = monitorEventLoopDelay({resolution:50});
delay.enable();
const minute = () => Math.floor(Date.now()/60000);
const series = new Map();
let active = 0;
const bounds = [5,10,25,50,100,200,300,500,750,1000,2000,5000,10000,30000,Infinity];

function record(type,name,ms,error) {
  const time = minute();
  for(const key of series.keys()) if(key <= time-60 || key>time) series.delete(key);
  if(!series.has(time)) series.set(time,new Map());
  const bucket = series.get(time);
  const key = type+name;
  if(!bucket.has(key)) bucket.set(key,{type,name,count:0,total:0,max:0,errors:0,slow:0,hist:bounds.map(()=>0)});
  const row = bucket.get(key);
  row.count++;
  row.total+=ms;
  row.max=Math.max(row.max,ms);
  row.errors+=Number(Boolean(error));
  row.slow+=Number(ms >= (type==='sql'?200:500));
  row.hist[bounds.findIndex(n=>ms<=n)]++;
}

export function trackSync(elapsed,failed){
  record('sync','مزامنة الهاتف',Math.max(0,elapsed),failed);
}

const reports=new Set('dashboard top-products daily-sales expense-summary debtors stagnant-products'.split(' '));
const routes = new Set('catalog discovery favorites import roles zakat auth cloud customers expenses products sales returns suppliers settings reports diagnostics backup backups users permissions inventory health mobile setup sync dashboard purchases'.split(' '));
export function observe(handler) {
  return (req,res)=>{
    const [,,group,detail] = req.url.split('?')[0].split('/',4);
    const section=group==='reports' && reports.has(detail)?group+'/'+detail:group;

    const route = (['GET','POST','PATCH','DELETE','PUT','OPTIONS'].includes(req.method)?req.method:'OTHER')+' /api/'+(routes.has(group)?section:'other');
    const start=performance.now();
    active++;
    let done=false;
    function finish(){
      if(done)return;
      done=true;
      active--;
      if(res.statusCode===401 || res.statusCode===403 || res.statusCode===429){
        const name=res.statusCode===403?'forbidden':res.statusCode===429?'limited':
          group==='auth' && detail==='login'?'login':'unauthorized';
        record('security',name,0,false);
      }
      record('api',route,performance.now()-start,!res.writableFinished || res.statusCode>=500);
    }
    res.once('finish',finish);
    res.once('close',finish);
    return context.run(route,()=>handler(req,res));
  };
}

// Pool.query uses callbacks internally. Transaction clients also use promises.
export function instrumentClient(client) {
  const original=client.query;
  client.query=function(...args){
    const source=context.getStore();
    if(source===false)return original.apply(this,args);
    const sql=typeof args[0]==='string'?args[0]:args[0]?.text;
    const op=typeof sql==='string' && /^\s*(SELECT|INSERT|UPDATE|DELETE|WITH|BEGIN|COMMIT|ROLLBACK)\b/i.exec(sql)?.[1];
    const label=(op?op.toUpperCase():'OTHER')+' · '+(source||'background');
    const start=performance.now();
    const end=err=>record('sql',label,performance.now()-start,err);
    const cb=args.at(-1);
    if(typeof cb==='function')args[args.length-1]=function(...data){end(data[0]);return cb.apply(this,data)};
    try {
      const result=original.apply(this,args);
      if(typeof cb!=='function' && result?.then)return result.then(v=>{end();return v},err=>{end(err);throw err});
      return result;
    } catch(err){end(err);throw err}
  };
}

export function snapshot(pool,minutes=15){
  const now=minute(), rows=new Map(), traffic=Array(minutes).fill(0);
  for(const [time,bucket] of series){
    const index=time-now+minutes-1;
    if(index<0||index>=minutes)continue;
    for(const [key,r] of bucket){
      if(r.type==='api')traffic[index]+=r.count;
      if(!rows.has(key))rows.set(key,{...r,hist:r.hist.slice()});
      else {
        const a=rows.get(key);
        for(const k of ['total','count','slow','errors'])a[k]+=r[k];
        a.max=Math.max(a.max,r.max);
        r.hist.forEach((n,i)=>a.hist[i]+=n);
      }
    }
  }
  const items=[...rows.values()].sort((a,b)=>b.total-a.total).map(({hist,total,max,...r})=>{
    let need=Math.ceil(r.count*.95);
    const bound=bounds[hist.findIndex(n=>(need-=n)<=0)];
    return {...r,avg:Math.round(total/r.count),p95:Math.ceil(Math.min(max,bound)),max:Math.ceil(max)};
  });
  return {items,traffic,active,uptime:Math.floor(process.uptime()),rss:Math.round(process.memoryUsage().rss/1048576),
    lag:delay.count?Math.max(0,Math.round(delay.percentile(95)/1e6-50)):null,
    busy:pool.totalCount-pool.idleCount,waiting:pool.waitingCount,capacity:pool.options.max};
}

export function deviceReport(pool){
  const {items,...stats}=snapshot(pool,60);
  const rows=type=>items.filter(r=>r.type===type);
  const totals={};
  for(const type of ['api','sql','sync']){
    totals[type]={};
    for(const key of ['count','errors','slow'])
      totals[type][key]=rows(type).reduce((sum,r)=>sum+r[key],0);
  }
  const events=Object.fromEntries(rows('security').map(r=>[r.name,r.count]));
  return {...stats,events,totals,items:[...rows('api').slice(0,10),...rows('sql').slice(0,10),...rows('sync')]};
}

export function startHealthReports(pool,credentials,request=fetch,backupStatus){
  if(!process.env.PZ_LICENSE_DIRECTORY || process.env.PZ_DEVICE_STATS==='0')return;
  process.on('message',msg=>{
    if(msg?.type==='renderer-fault')record('security','renderer',0,false);
  });
  async function upload(){
    try{
      const license=credentials();
      if(!license)return;
      const report=deviceReport(pool);
      if(backupStatus){
        try{report.backup=await backupStatus()}catch{ /* keep sending health if the backup folder is unavailable */ }
      }
      const response=await request('https://payzina-admin.pages.dev/api/device-health',{
        method:'PUT',redirect:'error',signal:AbortSignal.timeout(10000),
        headers:{'content-type':'application/json','x-pz-device':license.device,authorization:'Bearer '+license.serial},
        body:JSON.stringify(report)
      });
      if(!response.ok)console.warn('[health] upload unavailable',response.status);
    }catch{console.warn('[health] upload unavailable')}
  }
  setTimeout(upload,60000).unref();
  setInterval(upload,15*60000).unref();
}
