import {createCipheriv,createDecipheriv,randomBytes,scrypt} from 'node:crypto';
import {promisify} from 'node:util';
const derive=promisify(scrypt);

export async function encryptBackup(bytes,password){
  const salt=randomBytes(16),iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',await derive(password,salt,32),iv);
  const encrypted=Buffer.concat([cipher.update(bytes),cipher.final()]);
  return Buffer.concat([Buffer.from('PZB1'),salt,iv,cipher.getAuthTag(),encrypted]);
}
export async function decryptBackup(bytes,password){
  if(bytes.length<=48||bytes.toString('ascii',0,4)!=='PZB1') throw new Error('Invalid backup');
  const key=await derive(password,bytes.subarray(4,20),32);
  const decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(20,32));
  decipher.setAuthTag(bytes.subarray(32,48));
  return Buffer.concat([decipher.update(bytes.subarray(48)),decipher.final()]);
}
