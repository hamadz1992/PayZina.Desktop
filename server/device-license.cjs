'use strict';
const {createHash,createPublicKey,verify}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');

function deviceCode(machineGuid,uuid) {
  const ids=[machineGuid,uuid].map(v=>String(v||'').trim().toLowerCase());
  if(ids.some(id=>!/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.test(id)||/^[0-]+$|^[f-]+$/.test(id))) {
    throw new Error('Invalid Windows device identity');
  }
  const hash=createHash('sha256').update('PayZina.Desktop/device/v1:'+ids.join(':')).digest('hex');
  return 'PZ-'+hash.slice(0,32).toUpperCase().match(/.{4}/g).join('-');
}

function windowsDeviceCode() {
  const system=path.join(process.env.SystemRoot || 'C:\\Windows','System32');
  const run=(file,args)=>execFileSync(path.join(system,file),args,{windowsHide:true,encoding:'utf8',timeout:12000}).trim();
  const guid=run('reg.exe',['query','HKLM\\SOFTWARE\\Microsoft\\Cryptography','/v','MachineGuid','/reg:64']).split(/\s+/).pop();
  const uuid=run('WindowsPowerShell/v1.0/powershell.exe',['-NoProfile','-NonInteractive','-Command','(Get-CimInstance Win32_ComputerSystemProduct -ErrorAction Stop).UUID']);
  return deviceCode(guid,uuid);
}

const products=['desktop','phone','backup'];
function validSerial(publicKey,device,product,serial) {
  if(!products.includes(product))return false;
  if(!/^PZ-(?:[0-9A-F]{4}-){7}[0-9A-F]{4}$/.test(device)||typeof serial!=='string'||!/^PZ1\.[A-Za-z0-9_-]{86}$/.test(serial))return false;
  try {
    const key=createPublicKey(publicKey);
    const signature=Buffer.from(serial.slice(4),'base64url');
    return key.asymmetricKeyType==='ed25519' && signature.toString('base64url')===serial.slice(4) &&
      verify(null,Buffer.from('PayZina.Desktop/license/v1:'+product+':'+device),key,signature);
  } catch {return false;}
}

function licenseStore(directory,publicKey,device,product) {
  if(!products.includes(product))throw new Error('Unknown product');
  const file=path.join(directory,product+'-license.txt');
  const check=serial=>validSerial(publicKey,device,product,serial);
  return {
    certificate(){
      try{const serial=fs.readFileSync(file,'utf8').trim();return check(serial)?serial:null;}catch{return null;}
    },
    active(){return Boolean(this.certificate());},
    activate(serial){
      if(!check(serial))return false;
      fs.writeFileSync(file+'.tmp',serial,{mode:0o600});
      fs.renameSync(file+'.tmp',file);
      return this.active();
    }
  };
}
function windowsLicenses(directory){
  const device=windowsDeviceCode();
  const key=fs.readFileSync(path.join(__dirname,'desktop-license-public.pem'),'utf8');
  const stores=Object.fromEntries(products.map(p=>[p,licenseStore(directory,key,device,p)]));
  return {device,stores};
}
module.exports={deviceCode,windowsDeviceCode,validSerial,licenseStore,windowsLicenses,products};
