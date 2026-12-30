import {windowsLicenses} from './device-license.cjs';
import {fileURLToPath} from 'node:url';

const directory=process.env.PZ_LICENSE_DIRECTORY;
const packaged=process.platform==='win32' && fileURLToPath(import.meta.url).includes('app.asar.unpacked');
if(packaged&&!directory)throw new Error('Missing desktop license directory');
const local=directory?windowsLicenses(directory):null;
export function licensed(product){
  return !local || !!local.stores[product]?.active();
}
if(!licensed('desktop'))throw new Error('Desktop activation required');

export function backupCredentials(){
  const serial=local?.stores.backup.certificate();
  return serial?{serial,device:local.device}:null;
}

export function desktopCredentials(){
  const serial=local?.stores.desktop.certificate();
  return serial?{serial,device:local.device}:null;
}
