import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

function valid(r, name) {
  if (!r || r.id + '.json' !== name || r.schema !== 1 ||
      typeof r.date !== 'string' || !Number.isFinite(Date.parse(r.date)) ||
      typeof r.model !== 'string' || !/^gemini-[a-z0-9._-]+$/.test(r.model) ||
      !['low','medium','high','xhigh','default'].includes(r.effort) ||
      !['all','cap','fp'].includes(r.mode) || !Array.isArray(r.notes) ||
      (r.source!=null && r.source!=='agy' && r.source!=='manual') ||
      !Array.isArray(r.alerts) || !r.alerts.every(a=>typeof a?.message==='string')) return false;
  const {fingerprint:fp,capability:cap}=r;
  if (!!cap !== (r.mode!=='fp') || !!fp !== (r.mode!=='cap')) return false;
  if (fp && (!Array.isArray(fp.warnings) || !Array.isArray(fp.counts) ||
      fp.counts.length!==3 || !fp.counts.every(Number.isInteger) ||
      !Array.isArray(fp.candidates) || !fp.candidates.length ||
      !fp.candidates.every(c=>typeof c?.model==='string' && (c.confidence===null ||
        (Number.isFinite(c.confidence) && c.confidence>=0 && c.confidence<=1))))) return false;
  if (cap && (!Array.isArray(cap.items) || cap.total!==cap.items.length || !cap.total ||
      !cap.items.every(item=>typeof item?.pass==='boolean') ||
      cap.correct!==cap.items.filter(item=>item.pass).length ||
      cap.score!==Math.round(100*cap.correct/cap.total))) return false;
  return r.baseline==null || Number.isFinite(r.baseline);
}

// Each run has its own file. A second window never rewrites the rest of the history.
export function storage(root) {
  mkdirSync(root, {recursive: true});
  function save(record) {
    const temp = join(root, randomUUID() + '.tmp');
    writeFileSync(temp, JSON.stringify(record), { flag:'wx', mode:0o600 });
    renameSync(temp, join(root, record.id + '.json'));
  }
  function snapshot() {
    const history = [];
    let skipped = 0;
    for (const name of readdirSync(root)) {
      if (!/^[\da-f-]{36}\.json$/.test(name)) continue;
      try {
        const r = JSON.parse(readFileSync(join(root, name), 'utf8'));
        if (!valid(r,name)) {skipped++;continue;}
        history.push(r);
      } catch {skipped++;}
    }
    history.sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    return {history, skipped};
  }
  function acknowledge(ids) {
    for (const r of snapshot().history) {
      if (ids.includes(r.id) && r.alerts.length && !r.read) save({...r, read:true});
    }
  }
  return { snapshot, save, acknowledge };
}
