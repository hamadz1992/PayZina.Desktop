const fs=require('node:fs');
const path=require('node:path');
const {randomBytes}=require('node:crypto');

// This channel is private to the spawned local API. No renderer IPC handlers.
function bindRecovery(child,dir,safeStorage){
  const current=path.join(dir,'cloud-installation-secret.bin');
  const pending=current+'.pending';
  child.on('message',message=>{
    if(message?.type!=='windows-recovery')return;
    const {id,operation}=message;
    const reply=value=>child.send({type:'windows-recovery',id,...value},()=>{});
    try{
      if(!safeStorage.isEncryptionAvailable())throw Error();
      if(operation==='stage'){
        const secret=randomBytes(32).toString('base64url');
        const temp=pending+'.'+randomBytes(8).toString('hex');
        fs.writeFileSync(temp,safeStorage.encryptString(secret),{mode:0o600,flag:'wx',flush:true});
        fs.renameSync(temp,pending);
        return reply({ok:true,secret});
      }
      if(operation==='read'&&!fs.existsSync(pending))return reply({ok:true});
      const secret=safeStorage.decryptString(fs.readFileSync(pending));
      if(!/^[A-Za-z0-9_-]{43}$/.test(secret))throw Error();
      if(operation==='read')return reply({ok:true,secret});
      if(message.secret!==secret)throw Error();
      if(operation==='commit')fs.renameSync(pending,current);
      else if(operation==='discard')fs.unlinkSync(pending);
      else throw Error();
      reply({ok:true});
    }catch{reply({ok:false});}
  });
}
module.exports={bindRecovery};
