(()=>{
"use strict";
const viewport=document.getElementById("scene-viewport");
if(!viewport||!window.THREE)return;
const THREE=window.THREE;
try{
 const scene=new THREE.Scene();
 scene.background=new THREE.Color(0x151c2c);
 scene.fog=new THREE.Fog(0x151c2c,48,90);
 const camera=new THREE.OrthographicCamera(-15,15,10,-10,.1,120);
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
 renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 renderer.outputEncoding=THREE.sRGBEncoding;
 renderer.domElement.className="office-3d-canvas";
 renderer.domElement.setAttribute("aria-label","مكتب PayZina ثلاثي الأبعاد. اسحب لتدوير المشهد، وضم إصبعين للتقريب أو الإبعاد، واختر موظفاً لفتح ملفه.");
 renderer.domElement.tabIndex=0;viewport.appendChild(renderer.domElement);
 const labels=document.createElement("div");labels.className="office-3d-labels";viewport.appendChild(labels);
 const hint=document.createElement("div");hint.className="office-3d-hint";hint.textContent="اسحب للتدوير • ضم إصبعين للتقريب والإبعاد • اختر موظفاً لفتح ملفه";viewport.appendChild(hint);
 const hemi=new THREE.HemisphereLight(0xffffff,0xc7d3e6,.66);scene.add(hemi);
 const sun=new THREE.DirectionalLight(0xffffff,.5);sun.position.set(-12,24,15);sun.castShadow=true;Object.assign(sun.shadow.camera,{left:-20,right:20,top:20,bottom:-20});sun.shadow.mapSize.set(2048,2048);scene.add(sun);
 const mat=(color,roughness=.82)=>new THREE.MeshStandardMaterial({color,roughness});
 const box=(parent,w,h,d,color,x,y,z)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(color));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m};
 const cyl=(parent,r1,r2,h,color,x,y,z)=>{const m=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,h,20),mat(color));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m};
 const sphere=(parent,r,color,x,y,z)=>{const m=new THREE.Mesh(new THREE.SphereGeometry(r,16,12),mat(color));m.position.set(x,y,z);m.castShadow=true;parent.add(m);return m};
 const white=0xf4f7fb, floorWhite=0xe9f3fb, timber=0xd99a62, chairBlue=0x1f5fd1, dark=0x1d2740, felt=0x15803d;
 const glass=new THREE.MeshStandardMaterial({color:0x8fc4ff,transparent:true,opacity:.28,roughness:.2,depthWrite:false});
 const pane=(w,h,d,x,y,z)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),glass);m.position.set(x,y,z);scene.add(m)};
 // Bright work floor with a warm timber lounge along the back.
 box(scene,28,.45,20,white,0,-.25,0);
 box(scene,27.6,.06,13.2,floorWhite,0,0,3.2);
 box(scene,27.6,.07,6.4,timber,0,0,-6.6);
 // White perimeter walls, navy back band and blue windows.
 box(scene,28,2.2,.3,dark,0,1.05,-10);
 box(scene,28,.14,.36,white,0,2.2,-10);
 box(scene,.3,1.5,20,white,-14,.7,0);
 box(scene,.3,.55,20,white,14,.25,0);
 box(scene,28,.55,.3,white,0,.25,10);
 for(let z=-7;z<=7;z+=3.5)box(scene,.08,.85,2.2,0x5b9cf0,-13.82,.82,z);
 const plant=(x,z)=>{cyl(scene,.3,.24,.55,0x8a5a3b,x,.3,z);sphere(scene,.6,0x2f8f4e,x,1.05,z)};
 const chair=(x,z,backZ)=>{box(scene,.55,.16,.55,chairBlue,x,.45,z);box(scene,.55,.6,.12,chairBlue,x,.8,z+backZ);cyl(scene,.07,.07,.4,dark,x,.2,z)};
 const makeHuman=(name,x,z,shirt,role,skin=0xdba783)=>{
   const root=new THREE.Group();root.position.set(x,0,z);scene.add(root);
   const body=new THREE.Group();root.add(body);
   const torso=sphere(body,.36,shirt,0,1.18,0);torso.scale.set(.94,1.35,.62);
   box(body,.2,.12,.035,0xf2f4f7,0,1.53,-.19);
   box(body,.075,.36,.045,role==="assistant"?0xe4b85c:0x263d62,0,1.3,-.225);
   cyl(body,.105,.105,.19,skin,0,1.66,0);
   const head=sphere(body,.255,skin,0,1.91,-.005);head.scale.set(.88,1.08,.88);
   const hair=sphere(body,.26,0x30251f,0,2.055,.012);hair.scale.set(1,.48,1);
   for(const ex of [-.09,.09]){sphere(body,.027,skin,ex,1.92,-.218);sphere(body,.025,0x202b3c,ex,1.94,-.225);}
   sphere(body,.035,skin,0,1.875,-.238);
   const makeArm=side=>{
     const pivot=new THREE.Group();pivot.position.set(side*.31,1.48,0);body.add(pivot);
     cyl(pivot,.105,.09,.39,shirt,0,-.2,0);
     sphere(pivot,.09,skin,0,-.41,0);
     cyl(pivot,.078,.07,.34,shirt,0,-.58,-.005);
     sphere(pivot,.075,skin,0,-.79,-.015);
     return pivot;
   };
   const leftArm=makeArm(-1),rightArm=makeArm(1),legs=[];
   for(const lx of [-.145,.145]){
     const leg=new THREE.Group();leg.position.set(lx,.78,0);body.add(leg);
     cyl(leg,.105,.12,.55,0x26364b,0,-.27,0);
     sphere(leg,.105,0x26364b,0,-.54,0).scale.set(1,.35,1);
     box(leg,.19,.12,.34,0x202b3c,0,-.57,-.09);
     legs.push(leg);
   }
   let tag=null;
   if(role!=="agent"){
     tag=document.createElement("div");tag.className="office-3d-label executive-label";
     const status=document.createElement("small");status.textContent=role==="assistant"?"تنسيق التقارير":"الإدارة والقرار";
     const title=document.createElement("span");title.textContent=name;tag.append(status,title);labels.append(tag);
   }
   return {root,body,head,leftArm,rightArm,legs,tag,x,z,role,phase:Math.random()*4,breakTarget:null,atCafe:false};
 };
 const executives=[
   makeHuman("المدير",-11,-5.35,0x244f8e,"manager"),
   makeHuman("مساعد المدير",11,-5.35,0x177b70,"assistant")
 ];

 const roundTable=(x,z)=>{cyl(scene,.75,.75,.12,white,x,.78,z);cyl(scene,.09,.09,.75,dark,x,.4,z);chair(x-1.15,z,0);chair(x+1.15,z,0);chair(x,z-1.05,-.24)};
 // Manager and assistant desks in the back corners.
 [-11,11].forEach(x=>{box(scene,2.6,.2,1.2,0x8a5a3b,x,.8,-7);box(scene,2.4,.7,.12,0x6b4a32,x,.4,-6.5);box(scene,.9,.55,.08,dark,x,1.2,-7.25);chair(x,-8.1,-.24)});

 // Lounge: round tables, timber frames, game table, sofa and coffee cabinet.
 [-7,-3,1].forEach(x=>{roundTable(x,-7.6);box(scene,.12,2.6,.12,0x6b4a32,x-1.5,1.3,-9.3);box(scene,.12,2.6,.12,0x6b4a32,x+1.5,1.3,-9.3);box(scene,3.12,.12,.12,0x6b4a32,x,2.6,-9.3)});
 box(scene,2.8,.55,1.5,0x6b4a32,4.6,.35,-6);box(scene,2.6,.12,1.3,felt,4.6,.68,-6);
 box(scene,4.2,.5,1.1,chairBlue,7.6,.3,-4.4);box(scene,4.2,.85,.28,chairBlue,7.6,.8,-3.9);
 box(scene,1.3,1.6,.9,dark,8,.8,-8.8);cyl(scene,.14,.14,.26,white,8,1.75,-8.8);
 [[-13,-9],[-5,-9.2],[3,-9.2],[13,-9],[13,9],[-13,9]].forEach(([x,z])=>plant(x,z));
 // Low glass partitions between the desks.
 for(const z of [.3,5.3])for(let x=-12;x<=12;x+=4)pane(.08,1.15,3,x,.62,z);
 // Department desk clusters in the central workspace.
 const people=[
  ["bazaar_sync","بزار كل شيء بالمعقول", -6,1],
  ["store_dev_sync","محل تطوير", -1,1],
  ["security","الأمن",4,1],
  ["issue_detection","اكتشاف المشاكل",9,1]
 ];
 const clickable=[],tagById=new Map(),employeeStates=new Map();
 const cafeSeats=[{x:-8.15,z:-7.55},{x:-4.15,z:-7.55},{x:0,z:-7.55},{x:2.15,z:-7.55}];
 const agentHumans=new Map();
 const animateHuman=(person,time,walking,sitting=false,working=false)=>{
   const amp=reduceMotion?0:1,t=time+person.phase;
   person.body.position.y=(sitting?-.34:0)+(walking?0:Math.sin(t*1.8)*.012*amp);
   person.head.rotation.y=Math.sin(t*.7)*.12*amp;
   const swing=walking?.72:working?.24:.12;
   const rhythm=walking?7:working?4.4:2.1;
   person.leftArm.rotation.x=Math.sin(t*rhythm)*swing*amp+(sitting?-.45:0);
   person.rightArm.rotation.x=Math.sin(t*rhythm+Math.PI)*swing*amp+(sitting?-.45:0);
   person.legs.forEach((leg,j)=>{leg.rotation.x=walking?Math.sin(t*7+j*Math.PI)*.58*amp:(sitting?-1.18:Math.sin(t*1.6+j*Math.PI)*.025*amp);});
 };
 // Only roles backed by real code are shown as working.
 const agentStates=new Map();
 let running=true;
 function paint(id){
   const state=employeeStates.get(id);if(!state)return;
   const value=running?(agentStates.get(id)||"unknown"):"inactive";
   const activity=state.activityText||"بانتظار دورة الفحص";
   const colors={healthy:0x22c55e,warning:0xf5b731,needs_intervention:0xf5b731,critical:0xef4444,checking:0xf59e0b,unknown:0x9aa7ba,inactive:0x64748b};
   state.ring.material.color.set(colors[value]??colors.unknown);
   const human=agentHumans.get(id);
   if(human)human.person.breakTarget=(value==="inactive"||value==="idle"||value==="unknown")?human.cafe:human.desk;
   state.activityLabel.textContent=value==="inactive"?"استراحة في المقهى":activity;
   state.tag.classList.toggle("alert",value==="critical"||value==="needs_intervention");state.tag.classList.toggle("inactive",value==="unknown"||value==="inactive");
   state.status.textContent=({healthy:"سليم",warning:"تحذير",needs_intervention:"يحتاج تدخل",critical:"مشكلة",checking:"يفحص",unknown:"لا توجد بيانات",inactive:"استراحة في المقهى"})[value]||"لا توجد بيانات";
 }
 people.forEach(([id,name,x,z])=>{
   const g=new THREE.Group();g.position.set(x,0,z);scene.add(g);
   box(g,2,.14,1.1,white,0,.8,0);
   for(const lx of [-.9,.9])box(g,.1,.75,.9,0xc3cfdf,lx,.4,0);
   box(g,.8,.52,.08,dark,0,1.22,-.2);box(g,.08,.2,.08,dark,0,.95,-.2);
   box(g,.66,.06,.3,0x52607a,0,.9,.2);
   cyl(g,.25,.3,.7,dark,0,.85,.86);
   const human=makeHuman(name,x,z+1.15,chairBlue,"agent");
   human.root.position.set(x,0,z+1.15);
   agentHumans.set(id,{person:human,desk:{x,z:z+1.15},cafe:cafeSeats[agentHumans.size]});
   const ring=new THREE.Mesh(new THREE.TorusGeometry(1.05,.06,8,48),mat(0x22c55e));
   ring.rotation.x=Math.PI/2;ring.position.set(0,.09,.75);g.add(ring);
   g.userData.agentId=id;g.traverse(o=>{if(o.isMesh)o.userData.agentId=id});
   clickable.push(g);
   const tag=document.createElement("button");tag.type="button";tag.className="office-3d-label";
   const title=document.createElement("span");title.textContent=name.replace(/ AI$/,"");
   const copy=document.createElement("span");copy.className="agent-label-copy";const status=document.createElement("small");const activityLabel=document.createElement("small");activityLabel.className="agent-activity";copy.append(title,status,activityLabel);tag.append(copy);
   tag.setAttribute("aria-label","فتح ملف "+name);tag.addEventListener("click",()=>select(id));
   labels.append(tag);tagById.set(id,tag);employeeStates.set(id,{ring,tag,status,activityLabel,activityText:"بانتظار دورة الفحص",name});paint(id);
 });
 function select(id){if(window.PayZinaOffice)window.PayZinaOffice.chooseAgent(id);tagById.forEach((tag,key)=>tag.classList.toggle("selected",key===id));}
 window.PayZinaOffice3D={setAgentStatus(id,status,activity){if(!employeeStates.has(id))return;agentStates.set(id,status);if(activity)employeeStates.get(id).activityText=activity;paint(id);},getAgentActivity(id){const entry=agentHumans.get(id);return entry?{atCafe:entry.person.atCafe,x:entry.person.root.position.x,z:entry.person.root.position.z}:null;}};

 const actions=document.querySelectorAll("[data-office-action]");
 actions.forEach(button=>button.addEventListener("click",()=>{
   running=button.dataset.officeAction==="start";
   employeeStates.forEach((state,id)=>paint(id));
   actions.forEach(b=>b.setAttribute("aria-pressed",String(b===button)));
 }));
 let yaw=.72,pitch=.72,zoom=.66,targetX=0,targetZ=0,goalX=0,goalZ=0,goalZoom=.66,drag=null,pinch=null;
 const activePointers=new Map(),raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();
 const views={
  manager:{x:-11,z:-7,zoom:1.42},
  assistant:{x:11,z:-7,zoom:1.42},
  play:{x:4.6,z:-6,zoom:1.48},
  coffee:{x:-3,z:-7.6,zoom:1.48},
  all:{x:0,z:0,zoom:.66}
 };
 document.querySelectorAll("[data-office-view]").forEach(button=>button.addEventListener("click",()=>{
   const view=views[button.dataset.officeView];if(!view)return;
   goalX=view.x;goalZ=view.z;goalZoom=view.zoom;
   document.querySelectorAll("[data-office-view]").forEach(b=>b.classList.toggle("active",b===button));
 }));
 function updateCamera(){
   camera.position.set(targetX+36*Math.sin(yaw)*Math.cos(pitch),36*Math.sin(pitch),targetZ+36*Math.cos(yaw)*Math.cos(pitch));
   camera.lookAt(targetX,0,targetZ);
   const h=10/zoom;camera.left=-h*camera.aspect;camera.right=h*camera.aspect;camera.top=h;camera.bottom=-h;camera.updateProjectionMatrix();
 }
 function resize(){const w=Math.max(1,viewport.clientWidth),h=Math.max(1,viewport.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;updateCamera();}
 function zoomBy(delta){zoom=Math.max(.58,Math.min(1.75,zoom+delta));goalZoom=zoom;updateCamera();}
 viewport.addEventListener("pointerdown",e=>{
   if(e.target.closest("button"))return;
   activePointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
   try{viewport.setPointerCapture(e.pointerId)}catch{/* Pointer capture is optional on unsupported browsers. */}
   if(activePointers.size===2){drag=null;const p=[...activePointers.values()];pinch={distance:Math.max(1,Math.hypot(p[1].x-p[0].x,p[1].y-p[0].y)),zoom};}
   else if(activePointers.size===1)drag={x:e.clientX,y:e.clientY,yaw,pitch,moved:false};
 });
 viewport.addEventListener("pointermove",e=>{
   if(!activePointers.has(e.pointerId))return;
   activePointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
   if(activePointers.size>=2){const p=[...activePointers.values()];const distance=Math.max(1,Math.hypot(p[1].x-p[0].x,p[1].y-p[0].y));if(pinch){zoom=Math.max(.58,Math.min(1.75,pinch.zoom*distance/pinch.distance));goalZoom=zoom;updateCamera()}return;}
   if(!drag)return;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>4)drag.moved=true;
   yaw=drag.yaw-dx*.006;pitch=Math.max(.32,Math.min(1.28,drag.pitch+dy*.004));updateCamera();
 });
 const finishPointer=e=>{
   if(!activePointers.has(e.pointerId))return;
   const wasPinching=!!pinch;activePointers.delete(e.pointerId);
   if(wasPinching){pinch=null;drag=null;if(activePointers.size===1){const p=[...activePointers.values()][0];drag={x:p.x,y:p.y,yaw,pitch,moved:true};}return;}
   if(drag&&!drag.moved&&activePointers.size===0){
     const r=renderer.domElement.getBoundingClientRect();pointer.x=((e.clientX-r.left)/r.width)*2-1;pointer.y=-((e.clientY-r.top)/r.height)*2+1;
     raycaster.setFromCamera(pointer,camera);const hit=raycaster.intersectObjects(clickable,true)[0];
     if(hit){let obj=hit.object;while(obj&&!obj.userData.agentId)obj=obj.parent;if(obj)select(obj.userData.agentId);}
   }
   drag=null;
 };
 viewport.addEventListener("pointerup",finishPointer);
 viewport.addEventListener("pointercancel",e=>{activePointers.delete(e.pointerId);drag=null;pinch=null;});
 viewport.addEventListener("wheel",e=>{e.preventDefault();zoomBy(e.deltaY<0?.07:-.07);},{passive:false});
 renderer.domElement.addEventListener("keydown",e=>{
   if(e.key==="ArrowLeft")yaw-=.08;else if(e.key==="ArrowRight")yaw+=.08;
   else if(e.key==="ArrowUp")pitch=Math.max(.32,pitch-.06);else if(e.key==="ArrowDown")pitch=Math.min(1.28,pitch+.06);
   else if(e.key==="+"||e.key==="=")zoomBy(.08);else if(e.key==="-")zoomBy(-.08);
   else if(e.key==="0"){goalX=targetX=0;goalZ=targetZ=0;zoom=goalZoom=.66;yaw=.72;pitch=.72;}
   else return;e.preventDefault();updateCamera();
 });
 const reduceMotion=window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
 const project=(x,y,z)=>new THREE.Vector3(x,y,z).project(camera);
 function animate(){
   requestAnimationFrame(animate);
   const time=performance.now()*.001;
   if(!reduceMotion){targetX+=(goalX-targetX)*.075;targetZ+=(goalZ-targetZ)*.075;zoom+=(goalZoom-zoom)*.075;}
   updateCamera();
   const rect=viewport.getBoundingClientRect();
   executives.forEach(person=>{
     animateHuman(person,time,false,false);
     const p=project(person.root.position.x,2.65,person.root.position.z);
     person.tag.style.left=((p.x+1)*.5*rect.width)+"px";
     person.tag.style.top=((1-p.y)*.5*rect.height)+"px";
     person.tag.style.display=p.z<1?"flex":"none";
   });
   agentHumans.forEach(({person,desk,cafe},id)=>{
     const target=person.breakTarget||desk,dx=target.x-person.root.position.x,dz=target.z-person.root.position.z;
     const distance=Math.hypot(dx,dz),walking=distance>.13;
     if(walking){
       const step=reduceMotion?1:.045;
       person.root.position.x+=dx*step;person.root.position.z+=dz*step;
       person.root.rotation.y=Math.atan2(dx,dz);person.atCafe=false;
     }else{
       person.root.position.x=target.x;person.root.position.z=target.z;
       person.atCafe=target===cafe;if(person.atCafe)person.root.rotation.y=Math.PI;
     }
     const currentStatus=agentStates.get(id);const working=running&&["checking","healthy","needs_intervention","warning","critical"].includes(currentStatus);
     animateHuman(person,time,walking,person.atCafe,working);
   });
   renderer.render(scene,camera);
   people.forEach(([id])=>{
     const human=agentHumans.get(id)?.person;
     if(!human)return;
     const p=project(human.root.position.x,2.65,human.root.position.z),tag=tagById.get(id);
     tag.style.left=((p.x+1)*.5*rect.width)+"px";tag.style.top=((1-p.y)*.5*rect.height)+"px";tag.style.display=p.z<1?"flex":"none";
   });
 }
 if(typeof ResizeObserver!=="undefined"){const ro=new ResizeObserver(resize);ro.observe(viewport);}else window.addEventListener("resize",resize);
 resize();document.querySelector('[data-office-view="all"]')?.classList.add("active");animate();viewport.classList.add("three-ready");
}catch(error){console.warn("PayZina 3D office:",error);viewport.querySelector(".office-3d-canvas")?.remove();viewport.querySelector(".office-3d-labels")?.remove();viewport.querySelector(".office-3d-hint")?.remove();}
})();