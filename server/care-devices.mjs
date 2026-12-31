import fs from 'node:fs/promises';
import path from 'node:path';
export function summarizeDevices(rows,at=new Date().toISOString()){
 const phones=rows.filter(d=>d.platform==='android');
 const approved=phones.filter(d=>d.status==='approved');
 const latest=approved.filter(d=>Number.isFinite(Date.parse(d.last_seen_at))).sort((a,b)=>Date.parse(b.last_seen_at)-Date.parse(a.last_seen_at))[0];
 const care=[latest?.care].filter(c=>c&&/^[012](-[0-9]{1,6}){3}-[012]$/.test(c.code)&&Date.parse(at)-Date.parse(c.at)>=-120000&&Date.parse(at)-Date.parse(c.at)<900000).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
 const out={at,approved:approved.length,pending:phones.filter(d=>d.status==='pending').length,last:latest?.last_seen_at||null,version:latest?.app_version||null};
 if(approved.length&&approved.every(d=>typeof d.pushActive==='boolean'))out.pushActive=approved.filter(d=>d.pushActive).length;
 if(care){out.code=care.code;out.codeAt=care.at;}
 return out;
}
export async function saveCareSummary(response){
 if(response?.registered===false||!process.env.LOCALAPPDATA||!Array.isArray(response?.devices))return;
 const folder=path.join(process.env.LOCALAPPDATA,'Bazaar','logs');
 await fs.mkdir(folder,{recursive:true});
 await fs.writeFile(path.join(folder,'care-devices.json'),JSON.stringify(summarizeDevices(response.devices)),{mode:0o600});
}
