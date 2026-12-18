import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const root=new URL('../', import.meta.url);
const lock=readFileSync(new URL('vendor.lock',root),'utf8').trim().split(/\r?\n/);
for (const entry of lock) {
  const [sum,path]=entry.split('  ');
  if (!/^vendor\/[A-Za-z0-9_/-]+(?:\.\w+)?$/.test(path)) throw new Error('无效的依赖路径');
  const bytes=readFileSync(new URL(path, root));
  if (createHash('sha256').update(bytes).digest('hex')!==sum) throw new Error('依赖校验失败 '+path);
}
console.log('离线引擎、参考库和授权文件校验通过，共 '+lock.length+' 项。');
