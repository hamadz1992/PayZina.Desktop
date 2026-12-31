const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {app}=require('electron');
const base=app.getPath('userData');
const pending=path.join(base,'release-probe.json');
const fail=path.join(base,'release-failure.txt');

async function report(version,action){
 const license=require('../server/device-license.cjs').windowsLicenses(base);
 const cert=license.stores.desktop.certificate();
 if(!cert)throw Error('ترخيص Windows غير متاح.');
 const response=await fetch('https://payzina-admin.pages.dev/api/update-check',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
  headers:{'content-type':'application/json','x-pz-device':license.device,authorization:'Bearer '+cert},
  body:JSON.stringify({version,action})
 });
 if(!response.ok)throw Error('تعذر تأكيد خطة توزيع التحديث.');
 return (await response.json()).allowed===true;
}

// Run independently so even a crash before Electron initialization is observable.
// Never restore a database, terminate a process or run a command from a marker.
const watch=String.raw`
$ErrorActionPreference = 'Stop'
$marker=$env:PZ_MARK
$exe=$env:PZ_EXE
$target=$env:PZ_NEXT
$dir=Split-Path -Parent $exe
$setup=$env:PZ_PREV
$hash=$env:PZ_HASH
if (!(Test-Path -LiteralPath $setup)) {exit 1}
[IO.File]::WriteAllText($env:PZ_READY,'ready')
Wait-Process -Id ([int]$env:PZ_PARENT) -Timeout 180 -ErrorAction SilentlyContinue
for ($i=0;$i -lt 90;$i++){
 Start-Sleep -Seconds 2
 if (!(Test-Path -LiteralPath $marker)) {exit}
 if ((Get-Content -Raw -LiteralPath $marker|ConvertFrom-Json).id -ne $env:PZ_ATTEMPT){exit}
}
[IO.File]::WriteAllText($env:PZ_FAIL,$target)
if (!(Test-Path -LiteralPath $exe)) {exit}
if ((Get-Item -LiteralPath $exe).VersionInfo.ProductVersion -ne $target) {exit}
if (Get-Process -Name ([IO.Path]::GetFileNameWithoutExtension($exe)) -ErrorAction SilentlyContinue) {exit}
$stream=[IO.File]::OpenRead($setup)
try {
 if ((Get-FileHash -InputStream $stream -Algorithm SHA256).Hash -ne $hash){exit 1}
 if (!(Test-Path -LiteralPath $marker)) {exit}
 $p=Start-Process -FilePath $setup -ArgumentList "/S --updated /D=$dir" -Verb RunAs -PassThru -Wait
 if ($p.ExitCode -eq 0) {Remove-Item -LiteralPath $marker -ErrorAction SilentlyContinue; Start-Process -FilePath $exe}
} finally {$stream.Dispose()}
`;
async function arm(version,backup){
 if(!backup.installer||!/^[a-f0-9]{64}$/i.test(backup.installerSha256))throw Error('يلزم مثبّت سابق موثّق للرجوع الآمن.');
 const id=require('node:crypto').randomUUID(),ready=path.join(base,id+'.ready');
 fs.writeFileSync(pending,JSON.stringify({version,id}));
 try{
  const child=spawn(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
   ['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(watch,'utf16le').toString('base64')],
   {detached:true,windowsHide:true,stdio:'ignore',cwd:base,env:{...process.env,PZ_ATTEMPT:id,PZ_MARK:pending,
    PZ_EXE:process.execPath,PZ_NEXT:version,PZ_PREV:backup.installer,PZ_HASH:backup.installerSha256,
    PZ_READY:ready,PZ_FAIL:fail,PZ_PARENT:String(process.pid)}});
  await new Promise((resolve,reject)=>{child.once('error',reject);child.once('spawn',resolve)});
  child.unref();
  for(let i=0;i<100;i++){
   if(fs.existsSync(ready)){fs.unlinkSync(ready);return}
   await new Promise(r=>setTimeout(r,100));
  }
  throw Error('تعذّر تشغيل مراقب التحديث.');
 }catch(e){fs.rmSync(pending,{force:true});throw e}
}
let crashes=[],reported=false;
function fault(){
 if(!app.isPackaged||process.platform!=='win32'||reported)return;
 const now=Date.now();
 crashes=crashes.filter(at=>now-at<10*60000);
 crashes.push(now);
 if(crashes.length>=2){
  reported=true;
  report(app.getVersion(),'failed').catch(()=>{reported=false});
 }
}
async function startup(win,health){
 if(!app.isPackaged||process.platform!=='win32')return;
 if(fs.existsSync(fail)){
  const version=fs.readFileSync(fail,'utf8').trim();
  report(version,'failed').then(()=>fs.rmSync(fail,{force:true})).catch(()=>{});
 }
 if(!fs.existsSync(pending))return;
 const probe=JSON.parse(fs.readFileSync(pending,'utf8'));
 if(probe.version!==app.getVersion())return;
 for(let i=0;i<50&&!win.isDestroyed();i++){
  await new Promise(r=>setTimeout(r,2000));
  if(win.isDestroyed()||win.webContents.isCrashed())return;
  if(!await health()||!await win.webContents.executeJavaScript("Boolean(document.querySelector('#root > *'))").catch(()=>false))continue;
  if(fs.existsSync(pending)&&JSON.parse(fs.readFileSync(pending,'utf8')).id===probe.id){
   fs.unlinkSync(pending);
   await report(probe.version,'ok');
  }
  return;
 }
}
module.exports={arm,report,startup,fault};
