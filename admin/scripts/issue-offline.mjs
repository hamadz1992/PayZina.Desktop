// Owner workstation only. Never put the private key in the installer or the repository.
import {readFileSync} from 'node:fs';
import {createPrivateKey,createPublicKey,sign} from 'node:crypto';
const [product,device]=process.argv.slice(2);
if(!['desktop','phone','backup'].includes(product)||!/^PZ-(?:[0-9A-F]{4}-){7}[0-9A-F]{4}$/.test(device||'')){
  throw new Error('Usage: node admin/scripts/issue-offline.mjs desktop|phone|backup PZ-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX');
}
if(!process.env.PZ_DESKTOP_SIGNING_KEY)throw new Error('Set PZ_DESKTOP_SIGNING_KEY on the owner workstation only');
const key=createPrivateKey({key:Buffer.from(process.env.PZ_DESKTOP_SIGNING_KEY,'base64'),format:'der',type:'pkcs8'});
const expected=readFileSync(new URL('../../server/desktop-license-public.pem',import.meta.url),'utf8');
if(createPublicKey(key).export({format:'pem',type:'spki'}).trim()!==expected.trim())throw new Error('Signing key does not match the desktop build');
console.log('PZ1.'+sign(null,Buffer.from('PayZina.Desktop/license/v1:'+product+':'+device),key).toString('base64url'));
