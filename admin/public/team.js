const view=document.getElementById('view'),msg=document.getElementById('msg'),tog=document.getElementById('toggle');
if(!window.THREE){msg.textContent='تعذر تحميل مكتبة الرسم. تأكد من اتصال الإنترنت.';throw 0}
const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(40,1,.1,200),R=new THREE.WebGLRenderer({antialias:true,alpha:true});
R.setPixelRatio(Math.min(devicePixelRatio,2));view.appendChild(R.domElement);
scene.add(new THREE.HemisphereLight(0xffffff,0x8090a8,.85));
const sun=new THREE.DirectionalLight(0xffffff,.4);sun.position.set(6,12,8);scene.add(sun);
function mesh(g,c,x,y,z,p=scene,o=1){const m=new THREE.Mesh(g,new THREE.MeshLambertMaterial({color:c,transparent:o<1,opacity:o}));m.position.set(x,y,z);p.add(m);return m}
const box=(w,h,d,c,x,y,z,p,o)=>mesh(new THREE.BoxGeometry(w,h,d),c,x,y,z,p,o);
const cyl=(r,h,c,x,y,z,p)=>mesh(new THREE.CylinderGeometry(r,r,h,20),c,x,y,z,p);
// الأرضية والجدران
box(18,.3,8,0xcfe0f5,0,-.15,1);box(18,.3,5,0xc89563,0,-.15,-5.5);
box(18,1.4,.2,0xf2f4f8,0,.7,5);box(.2,1.8,13,0xf2f4f8,-9,.9,-1.5);box(.2,1.4,13,0xf2f4f8,9,.7,-1.5);box(18,.6,.2,0x14213d,0,.3,-8);
// الاستراحة والنباتات
[-5,0,5].forEach(x=>{cyl(.7,.1,0xffffff,x,.8,-5.5);cyl(.08,.8,0x555555,x,.4,-5.5);[-1.1,1.1].forEach(d=>{box(.6,.5,.6,0x1f5fd1,x+d,.25,-5.5);box(.12,.8,.6,0x1f5fd1,x+d*1.25,.7,-5.5)})});
box(1,1.3,.8,0x333a4d,7.5,.65,-7);box(2.6,.5,1,0x1f5fd1,7,.25,-2);box(2.6,1,.25,0x1f5fd1,7,.6,-2.6);
[[-8.4,-7.4],[-2.5,-7.4],[2.5,-7.4],[8.4,-4],[-8.4,-2],[8.4,4.3]].forEach(([x,z])=>{cyl(.25,.4,0x8a5a3b,x,.2,z);mesh(new THREE.SphereGeometry(.5,12,10),0x2f8f4e,x,.85,z)});
// النوافذ والمظلات والزجاج ومكان اللعب
for(let z=-6;z<4;z+=1.8)box(.05,1.1,1.1,0x7ab8ff,-8.87,1,z);
[-5,0,5].forEach(x=>{[-1.6,1.6].forEach(d=>box(.1,2.2,.1,0x6b4a32,x+d,1.1,-6.8));box(3.4,.12,.12,0x6b4a32,x,2.2,-6.8)});
box(.06,1.5,6,0x1f5fd1,4.4,.75,1.8,scene,.25);box(4.4,1.5,.06,0x1f5fd1,6.7,.75,1.9,scene,.25);
box(2,.25,1.1,0x15803d,2.5,.75,-3.8);box(1.7,.7,.8,0x6b4a32,2.5,.35,-3.8);
// الموظفون
const $=id=>document.getElementById(id);
const spots=[[-6.8,-2],[-4,-2],[-1.2,-2],[2,-1.6],[-6.8,1.4],[-4,1.4],[-1.2,1.4],[2,1.4],[6.6,.2],[6.6,3.2],[-6.8,4],[-4,4],[-1.2,4],[2,4]];
const LINKS={'ChatGPT':'https://chatgpt.com/','Claude':'https://claude.ai/new','Gemini':'https://gemini.google.com/app','Penpot':'https://design.penpot.app/'};
const DEFAULTS=['VS Code','ChatGPT','Penpot','Claude','Playwright','AlphaCode','Gemini','Cline','كريم','نور'];
const STATUS={new:'جديدة',doing:'جارية',stuck:'متعثرة',done:'منجزة'};
const S={work:['يخدم','#22c55e'],idle:['متاح','#38bdf8'],off:['متوقف','#8b93a7'],alert:['يحتاج تدخل','#ffd166']};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const safeUrl=u=>{try{const x=new URL(u);return x.protocol==='https:'?x.href:''}catch(e){return ''}};
function clean(data){
 if(!data||!Array.isArray(data.team))return null;
 const used=new Set();
 return data.team.slice(0,spots.length).filter(m=>m&&typeof m.name==='string'&&m.name.trim()).map(m=>{
  let slot=Number.isInteger(m.slot)&&m.slot>=0&&m.slot<spots.length&&!used.has(m.slot)?m.slot:spots.findIndex((_,i)=>!used.has(i));used.add(slot);
  return{id:uid(),slot,name:m.name.slice(0,40),url:safeUrl(m.url||''),on:m.on!==false,tasks:(Array.isArray(m.tasks)?m.tasks:[]).filter(t=>t&&typeof t.text==='string').map(t=>({id:uid(),text:t.text.slice(0,2000),status:Object.hasOwn(STATUS,t.status)?t.status:'new',reply:typeof t.reply==='string'?t.reply.slice(0,12000):''}))}});
}
let team=null;
try{team=clean(JSON.parse(localStorage.getItem('office-v2')))}catch(e){}
if(!team){
 let old={};try{old=JSON.parse(localStorage.getItem('tasks'))||{}}catch(e){}
 team=clean({team:DEFAULTS.map(n=>({name:n,url:LINKS[n],tasks:old[n]?[{text:old[n]}]:[]}))});
}
function save(){try{localStorage.setItem('office-v2',JSON.stringify({team}))}catch(e){msg.textContent='تعذر الحفظ في هذا المتصفح، صدّر نسخة.'}}
const state=a=>!a.on?'off':a.tasks.some(t=>t.status==='stuck')?'alert':a.tasks.some(t=>t.status==='doing')?'work':'idle';
let sel=null;const desks=new Map();
function makeDesk(a){
 const[x,z]=spots[a.slot],g=new THREE.Group();g.position.set(x,0,z);scene.add(g);
 box(1.7,.12,.8,0xffffff,0,.8,0,g);box(1.6,.75,.08,0xdde3ee,0,.38,-.35,g);box(.7,.45,.06,0x111827,0,1.12,-.2,g);
 const p=new THREE.Group();p.position.z=.65;g.add(p);
 cyl(.26,.7,0x14213d,0,.75,0,p);mesh(new THREE.SphereGeometry(.24,16,12),0xd9a47c,0,1.32,0,p);box(.55,.9,.1,0x2b3550,0,.65,.35,p);
 [-1.15,1.15].forEach(d=>box(.05,1.1,1.7,0x1f5fd1,d,.55,.2,g,.25));
 const ring=mesh(new THREE.TorusGeometry(1,.045,8,40),0x22c55e,0,.03,.3,g);ring.rotation.x=Math.PI/2;
 const tag=document.createElement('button');view.appendChild(tag);
 tag.onclick=()=>{sel=a;$('task').value='';draw()};
 return{g,p,ring,tag};
}
function drawTags(){
 for(const[a,d]of desks)if(!team.includes(a)){scene.remove(d.g);d.tag.remove();desks.delete(a)}
 team.forEach(a=>{
  if(!desks.has(a))desks.set(a,makeDesk(a));
  const d=desks.get(a),k=state(a),[label,color]=S[k],dot=document.createElement('i'),name=document.createElement('bdi');
  dot.style.background=color;name.textContent=a.name;d.tag.replaceChildren(dot,' ',name,' '+label);
  d.tag.className='tag'+(k==='alert'?' alert':a===sel?' sel':'');d.ring.material.color.set(color);
 });
}
const el=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
function copyText(text){
 const fallback=()=>{const t=el('textarea');t.value=text;document.body.append(t);t.select();const ok=document.execCommand('copy');t.remove();if(!ok)throw 0};
 return navigator.clipboard?navigator.clipboard.writeText(text).catch(fallback):new Promise(r=>r(fallback()));
}
function draw(){
 drawTags();$('panel').hidden=!sel;if(!sel)return;
 msg.textContent=sel.name+': '+S[state(sel)][0];
 $('toggle').textContent=sel.on?'إيقاف':'تشغيل';
 $('list').replaceChildren(...sel.tasks.slice().reverse().map(t=>{
  const li=el('li'),text=el('p',t.text),select=el('select'),go=el('button',sel.url?'انسخ وافتح':'انسخ'),del=el('button','حذف');
  select.setAttribute('aria-label','حالة المهمة');
  for(const[k,v]of Object.entries(STATUS)){const o=el('option',v);o.value=k;select.append(o)}
  select.value=t.status;select.onchange=()=>{t.status=select.value;save();draw()};
  go.onclick=()=>{
   const a=sel,copied=copyText(t.text);
   if(a.url)window.open(a.url,'_blank','noopener');
   copied.then(()=>{if(t.status==='new'){t.status='doing';save()}draw();msg.textContent='تم نسخ المهمة، الصقها في '+a.name},()=>msg.textContent='تعذر النسخ، انسخ النص يدوياً');
  };
  del.onclick=()=>{if(confirm('حذف المهمة؟')){sel.tasks=sel.tasks.filter(x=>x!==t);save();draw()}};
  const run=el('button',running.has(t)?'جارٍ التنفيذ...':'نفّذ'),owner=sel;run.disabled=running.has(t);run.onclick=()=>execute(t,owner);
  li.append(text,select,run,go,del);if(t.reply){const r=el('pre',t.reply);r.className='reply';li.append(r)}return li;
 }));
}
const running=new Set();
async function execute(t,a){
 running.add(t);t.status='doing';save();draw();let failed='';
 try{
  const response=await fetch('/api/office/run',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({taskText:t.text,agentName:a.name})});
  const payload=await response.json();if(!response.ok)throw new Error(payload.error||'تعذر التنفيذ ('+response.status+').');
  t.reply=payload.reply;t.status='done';
 }catch(e){t.status='stuck';failed=String(e.message||e)}
 running.delete(t);save();draw();if(failed)msg.textContent=failed;
}
$('form').onsubmit=e=>{e.preventDefault();const text=$('task').value.trim();if(!sel||!text)return;sel.tasks.push({id:uid(),text,status:'new'});$('task').value='';save();draw()};
$('toggle').onclick=()=>{sel.on=!sel.on;save();draw()};
$('rename').onclick=()=>{const n=(prompt('الاسم الجديد',sel.name)||'').trim();if(n){sel.name=n.slice(0,40);save();draw()}};
$('link').onclick=()=>{const u=prompt('رابط الأداة (يبدأ بـ https://)، أو اتركه فارغاً',sel.url);if(u===null)return;const ok=safeUrl(u.trim());if(u.trim()&&!ok){msg.textContent='الرابط غير صالح.';return}sel.url=ok;save();draw()};
$('remove').onclick=()=>{if(!confirm('حذف '+sel.name+' ومهامه؟'))return;team=team.filter(a=>a!==sel);sel=null;save();draw();msg.textContent='تم الحذف.'};
$('add').onclick=()=>{
 const slot=spots.findIndex((_,i)=>!team.some(a=>a.slot===i));
 if(slot<0){msg.textContent='المكتب ممتلئ ('+spots.length+' موظفاً).';return}
 const n=(prompt('اسم الموظف')||'').trim();if(!n)return;
 sel={id:uid(),slot,name:n.slice(0,40),url:LINKS[n]||'',on:true,tasks:[]};team.push(sel);save();draw();
};
$('on').onclick=()=>{team.forEach(a=>a.on=true);save();draw()};
$('off').onclick=()=>{team.forEach(a=>a.on=false);save();draw()};
$('export').onclick=()=>{const a=el('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({team},null,1)],{type:'application/json'}));a.download='office-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
$('import').onclick=()=>$('file').click();
$('file').onchange=async()=>{
 const f=$('file').files[0];$('file').value='';if(!f)return;
 try{const next=clean(JSON.parse(await f.text()));if(!next)throw 0;if(!confirm('سيُستبدل المكتب الحالي بالنسخة. متابعة؟'))return;team=next;sel=null;save();draw();msg.textContent='تم الاستيراد.'}
 catch(e){msg.textContent='ملف النسخة غير صالح.'}
};
// الكاميرا
let yaw=.45,pitch=.75,zoom=1,tx=0,tz=-1,goal=[0,-1];
document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{const[x,z]=b.dataset.go.split(',').map(Number);goal=[x/2,z||-1];zoom=x||z?.65:1});
const pts=new Map();
R.domElement.onpointerdown=e=>{R.domElement.setPointerCapture(e.pointerId);pts.set(e.pointerId,e)};
R.domElement.onpointerup=R.domElement.onpointercancel=e=>pts.delete(e.pointerId);
R.domElement.onpointermove=e=>{const o=pts.get(e.pointerId);if(!o)return;
if(pts.size==2){const q=[...pts.values()].find(v=>v.pointerId!=e.pointerId);zoom*=Math.hypot(o.clientX-q.clientX,o.clientY-q.clientY)/(Math.hypot(e.clientX-q.clientX,e.clientY-q.clientY)||1)}
else{yaw-=(e.clientX-o.clientX)*.008;pitch=Math.max(.3,Math.min(1.4,pitch+(e.clientY-o.clientY)*.006))}
zoom=Math.max(.4,Math.min(1.8,zoom));pts.set(e.pointerId,e)};
R.domElement.onwheel=e=>{e.preventDefault();zoom=Math.max(.4,Math.min(1.8,zoom*(e.deltaY>0?1.1:.9)))};
function size(){R.setSize(view.clientWidth,view.clientHeight);cam.aspect=view.clientWidth/view.clientHeight;cam.updateProjectionMatrix()}
addEventListener('resize',size);size();draw();
const v=new THREE.Vector3(),calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
(function loop(t=0){tx+=(goal[0]-tx)*.08;tz+=(goal[1]-tz)*.08;
const d=Math.max(22,29/cam.aspect)*zoom;
cam.position.set(tx+d*Math.sin(yaw)*Math.cos(pitch),d*Math.sin(pitch),tz+d*Math.cos(yaw)*Math.cos(pitch));cam.lookAt(tx,0,tz);
team.forEach((a,i)=>desks.get(a).p.position.y=state(a)=='work'&&!calm?Math.abs(Math.sin(t/250+i))*.05:0);
R.render(scene,cam);
// Project every name, then push overlapping ones upwards so all stay readable.
const placed=[],W=view.clientWidth,H=view.clientHeight;
team.map(m=>{const a=desks.get(m);v.set(a.g.position.x,2,a.g.position.z+.5).project(cam);return{a,x:(v.x+1)/2*W,y:(1-v.y)/2*H}})
.sort((p,q)=>q.y-p.y).forEach(({a,x,y})=>{
 const w=a.tag.offsetWidth,h=a.tag.offsetHeight+2;
 x=Math.max(w/2+2,Math.min(W-w/2-2,x));
 let hit;while((hit=placed.find(o=>Math.abs(o.x-x)<(o.w+w)/2+2&&y>o.y-o.h&&y-h<o.y)))y=hit.y-hit.h;
 placed.push({x,y,w,h});a.tag.style.left=x+'px';a.tag.style.top=y+'px';
});
requestAnimationFrame(loop)})();
// Open an employee right away so the task box is visible without any clicking.
sel=team.find(a=>a.name==='Claude')||team[0]||null;draw();
fetch('/api/me',{cache:'no-store'}).then(r=>r.json()).then(x=>{if(!x.authenticated||!x.mfaEnabled)location.replace('/')}).catch(()=>location.replace('/'));
