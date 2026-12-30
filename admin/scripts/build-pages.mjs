import {mkdir, copyFile} from 'node:fs/promises';
const root = new URL('../',import.meta.url);
const output = new URL('dist/',root);
await mkdir(output,{recursive:true});
for (const file of ['index.html','app.js','styles.css'])
  await copyFile(new URL('public/'+file,root),new URL(file,output));
await copyFile(new URL('pages-worker.js',root),new URL('_worker.js',output));
await copyFile(new URL('pages-headers',root),new URL('_headers',output));
