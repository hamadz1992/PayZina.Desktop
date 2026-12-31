import {resolveCareNsis} from './care-nsis.mjs';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,statSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const revision='a414ae11aef4f4c325f8802212b0b4006df06774';
const repo='https://github.com/hamadz1992/PayZina.Care.git';
const inputs=['Advanced.cs','Care.cs','Doctor.cs','Maintenance.cs','build.cmd','setup.nsi',
 'care.ico','index.html','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll',
 'WebView2Loader.dll','LICENSE.txt','NOTICE.txt','README.txt'];
const work=mkdtempSync(join(tmpdir(),'payzina-care-'));
try {
 const local=process.env.PAYZINA_CARE_SOURCE;
 if(local){
  // Explicit developer override. Copy inputs so the source tree stays untouched.
  for(const file of inputs)copyFileSync(resolve(local,file),join(work,file));
 }else{
  const git=(...args)=>execFileSync('git',args,{cwd:work,encoding:'utf8',stdio:['inherit','pipe','inherit']}).trim();
  git('init','--quiet');
  git('fetch','--depth=1','--no-tags',repo,revision);
  if(git('rev-parse','FETCH_HEAD')!==revision)throw Error('Unexpected Care revision');
  git('checkout',revision,'--',...inputs);
 }
 for(const name of inputs){
  const file=statSync(join(work,name));
  if(!file.isFile()||!file.size)throw Error('Missing Care input: '+name);
 }
 console.log('Care sources verified:',local?'local override':revision);
 const nsis=await resolveCareNsis();
 console.log('Care NSIS:',nsis.path);
 if(!process.argv.includes('--check-only')){
  if(process.platform!=='win32')throw Error('Care packaging requires Windows.');
  execFileSync(process.env.ComSpec||'cmd.exe',['/d','/c','scripts\\bundle-care.cmd'],{
   cwd:root,stdio:'inherit',env:{...process.env,...nsis.env,PAYZINA_CARE_NSIS:nsis.path,PAYZINA_CARE_SOURCE:work}
  });
 }
}catch(error){
 console.error('Care preparation failed:',error.message);
 process.exitCode=1;
}finally{
 rmSync(work,{recursive:true,force:true,maxRetries:3});
}
