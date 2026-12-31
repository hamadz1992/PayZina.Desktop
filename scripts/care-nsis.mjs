import {createRequire} from 'node:module';
import {existsSync} from 'node:fs';
import {join} from 'node:path';

export async function resolveCareNsis(){
  // Keep standard Windows installations usable offline.
  if(process.platform==='win32' && !process.env.ELECTRON_BUILDER_NSIS_DIR){
    for(const base of [process.env['ProgramFiles(x86)'],process.env.ProgramFiles]){
      if(!base)continue;
      const path=join(base,'NSIS','makensis.exe');
      if(existsSync(path))return {path};
    }
    const dirs=(process.env.PATH||'').split(';').filter(Boolean);
    for(const dir of dirs){
      const path=join(dir.replace(/^"|"$/g,''),'makensis.exe');
      if(existsSync(path))return {path};
    }
  }
  // Use the dependency pinned by Desktop, including its cache, checksum and NSISDIR.
  const require=createRequire(import.meta.url);
  const builder=createRequire(require.resolve('electron-builder'));
  const {getMakeNsisPath}=builder('app-builder-lib/out/toolsets/windows');
  const tool=await getMakeNsisPath();
  if(!existsSync(tool.path))throw Error('NSIS compiler missing: '+tool.path);
  return tool;
}
