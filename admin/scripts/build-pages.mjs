import {mkdir, copyFile, readFile, writeFile} from 'node:fs/promises';
const root = new URL('../',import.meta.url);
const output = new URL('dist/',root);
await mkdir(output,{recursive:true});
for (const file of ['index.html','operations.js','app.js','styles.css','cairo-arabic-wght-normal.woff2','cairo-latin-wght-normal.woff2','cairo-license.txt'])
  await copyFile(new URL('public/'+file,root),new URL(file,output));
const worker = await readFile(new URL('pages-worker.js',root),'utf8');
const sha = process.env.CF_PAGES_COMMIT_SHA || '';
const revision = /^[0-9a-f]{40}$/i.test(sha) ? sha.slice(0,12) : 'local';
await writeFile(new URL('_worker.js',output),worker.replace('__BUILD_REVISION__',revision));
await copyFile(new URL('pages-headers',root),new URL('_headers',output));
