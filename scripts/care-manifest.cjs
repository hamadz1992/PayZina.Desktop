const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');

// The installer changes the executable signature and adds updater metadata later.
module.exports=async function inventory({electronPlatformName,appOutDir,packager}){
  if(electronPlatformName!=='win32')return;
  const files={};
  async function walk(dir){
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
      const file=path.join(dir,entry.name);
      const name=path.relative(appOutDir,file).split(path.sep).join('/');
      if(entry.isDirectory())await walk(file);
      else if(entry.isFile() && !['PayZina.exe','resources/care-integrity.json','resources/app-update.yml'].includes(name)){
        const hash=createHash('sha256');
        for await(const bytes of fs.createReadStream(file))hash.update(bytes);
        files[name]=hash.digest('hex');
      }
    }
  }
  await walk(appOutDir);
  for(const name of ['resources/app.asar','resources/app.asar.unpacked/server/index.mjs','resources/node/node.exe']){
    if(!files[name])throw Error('Missing packaged file: '+name);
  }
  fs.writeFileSync(path.join(appOutDir,'resources/care-integrity.json'),JSON.stringify({version:packager.appInfo.version,files}));
};
