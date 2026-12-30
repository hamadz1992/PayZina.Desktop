import {mkdir,copyFile,writeFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const out=new URL('dist-edge/supabase/functions/payzina-admin/',root);
await mkdir(out,{recursive:true});
for(const name of ['edge','server','desktop-licenses','license-directory','desktop-backup','reports','groq','sync-monitor','manager-office','office-agent-status'])
  await copyFile(new URL(name+'.mjs',root),new URL(name+'.mjs',out));
await writeFile(new URL('index.ts',out),"import {serve} from './edge.mjs';\nDeno.serve(serve);\n");
