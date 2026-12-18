// Uses only a stock Node x64 distribution and the Windows inbox C# compiler.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync,renameSync,rmSync,realpathSync} from 'node:fs';
import {basename,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {windowsIcon} from './windows-icon.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const out=join(root,'artifacts');
const hash=data=>createHash('sha256').update(data).digest('hex');
const read=file=>readFileSync(join(root,file));
const version=JSON.parse(read('package.json')).version;
const exe='Gemini-Lens.exe';
if (process.platform!=='win32' || process.arch!=='x64') throw new Error('请在 Windows x64 上构建。');
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('版本号格式不正确。');
const compiler=join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
if (!existsSync(compiler)) throw new Error('未找到 Windows .NET Framework C# 编译器。');
const runtime=readFileSync(process.execPath);
// https://nodejs.org/dist/v24.22.2/SHASUMS256.txt · win-x64/node.exe
if (hash(runtime)!=='1c331340fa6cac5e4294725959070a143fa0507195a78ad77eed7943f719aac9')
  throw new Error('请使用官方 Node.js v24.22.2 Windows x64 原版 node.exe 构建。');
const license=readFileSync(join(dirname(process.execPath),'LICENSE'));
if (hash(license.toString().replaceAll('\r\n','\n'))!=='5888dbb9a1d2b18f2c3e6c5f6af1b39de658372b402a0577b002777f14c62ace')
  throw new Error('缺少与内置 Node.js 匹配的 LICENSE 文件。');
execFileSync(process.execPath,['scripts/verify-vendor.mjs'],{cwd:root,stdio:'inherit'});

// An explicit manifest keeps local history, exports and working files out of the EXE.
const files=[
 'portable/app.mjs','server.mjs','package.json',
 'lib/agy.mjs','lib/analysis.mjs','lib/automatic.mjs','lib/capability.mjs','lib/fingerprint.mjs','lib/storage.mjs',
 'public/index.html','public/app.js','public/auto.js','public/views.js','public/icons.js',
 'public/lens.svg','public/print.svg','public/styles.css',
 'vendor/ccfp/iq.mjs','vendor/ccfp/LICENSE','vendor/ccfp/SOURCE.md',
 'vendor/dubias/index.mjs','vendor/dubias/unified_bank.json','vendor/dubias/shared_detector.bin',
 'vendor/dubias/LICENSE','vendor/dubias/LICENSE.fzstd','vendor/dubias/README.md',
 'LICENSE','THIRD_PARTY_NOTICES.md','vendor.lock'
];
const notices=['LICENSE','THIRD_PARTY_NOTICES.md','vendor/ccfp/LICENSE','vendor/dubias/LICENSE','vendor/dubias/LICENSE.fzstd']
  .map(file=>file+'\n\n'+read(file).toString()).concat(['Node.js '+process.version+'\n\n'+license.toString()]).join('\n\n-------------------------\n\n');
mkdirSync(out,{recursive:true});
const work=mkdtempSync(join(out,'portable-'));
try {
  const resources=[];
  function pack(file,bytes) {
    const fileName='file'+resources.length;
    writeFileSync(join(work,fileName+'.gz'),gzipSync(bytes,{level:7}));
    resources.push({fileName,file,sha:hash(bytes)});
  }
  for(const file of files) pack(file,read(file));
  pack('node.exe',runtime);pack('NODE-LICENSE',license);
  pack('NOTICES.txt',Buffer.from('\uFEFF'+notices));
  writeFileSync(join(work,'files.tsv'),resources.map(r=>r.file+'\t'+r.sha).join('\n'));
  writeFileSync(join(work,'app.ico'),windowsIcon());
  writeFileSync(join(work,'Version.cs'),'[assembly:System.Reflection.AssemblyVersion("'+version+'.0")]\n'+
    '[assembly:System.Reflection.AssemblyFileVersion("'+version+'.0")]');
  // Use relative inputs, so no developer machine paths enter the distributable.
  writeFileSync(join(work,'Launcher.cs'),read('portable/Launcher.cs'));
  const flags=['/nologo','/platform:x64','/target:winexe','/optimize+','/codepage:65001','/win32icon:app.ico',
    '/reference:System.IO.Compression.dll','/reference:System.Drawing.dll','/reference:System.Windows.Forms.dll',
    '/out:'+exe,'/resource:files.tsv,files.tsv',...resources.map(r=>'/resource:'+r.fileName+'.gz,'+r.fileName),
    'Launcher.cs','Version.cs'];
  execFileSync(compiler,flags,{cwd:work,windowsHide:true,stdio:'inherit'});
  const built=readFileSync(join(work,exe));
  const sha=hash(built);
  renameSync(join(work,exe),join(out,exe));
  writeFileSync(join(out,exe+'.sha256'),sha+'  '+exe+'\n');
  console.log(exe+' · '+(built.length/1048576).toFixed(2)+' MiB · SHA-256 '+sha);
} finally {
  if (dirname(realpathSync(work))===realpathSync(out) && /^portable-[a-zA-Z0-9]{6}$/.test(basename(work))) {
    rmSync(work,{recursive:true,maxRetries:4,retryDelay:200});
  }
}
