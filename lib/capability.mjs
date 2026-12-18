import { buildTasks, gradeAnswer, IQ_VERSION } from '../vendor/ccfp/iq.mjs';

export const CAP_VERSION = 'ccfp-2.10.0-iq' + IQ_VERSION + '-quick-zh-batch1';

const labels = {
  mul: '整数乘法', letters: '字母计数', listops: '列表操作',
  modpow: '模幂运算', crt: '同余方程', code: '代码推演',
  knights: '逻辑推理', inclusion: '容斥计数', sorting: '多条件排序',
  base: '进制转换', dates: '日期计算',
};

function questions(seed) {
  if (!Number.isInteger(seed) || seed < 1 || seed > 2147483647) {
    throw new Error('题组种子应为 1 到 2147483647 之间的整数。');
  }
  return buildTasks(seed, 'quick').map((task, i) => ({
    task, id: 'Q' + String(i + 1).padStart(2, '0'),
    label: task.kind === 'mul' && task.level === 3 ? '大数乘法' : labels[task.kind],
  }));
}

export function makeCapability(seed) {
  const tasks = questions(seed);
  const template = JSON.stringify(Object.fromEntries(tasks.map(({ id }) => [id, ''])));
  return [
    '请独立完成下面的 12 道题。不要使用任何工具、外部资料、子代理或代码执行。',
    '只返回一个 JSON 对象，按文末模板填写所有答案，每个值都用双引号包裹。只写最终结果，不附单位或解释。整数不要分组，列表保留方括号，无法求解时填“未知”。',
    ...tasks.map(({ id, task }) => '【' + id + '】' + task.zh),
    '请填满以下模板，保留所有题号。', template,
  ].join('\n\n');
}

function parseAnswers(raw) {
  if (typeof raw !== 'string' || !raw.trim()) throw new Error('请粘贴完整的能力题回答。');
  if (raw.length > 32768) throw new Error('回答过长，请只粘贴最终的 JSON 对象。');
  const fence = raw.match(/^[ \t]*(\x60{3}|~~~)(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*\1[ \t]*$/im);
  const text = (fence?.[2] ?? raw).trim();
  let data;
  try {
    // Preserve the exact decimal digits of unquoted answers beyond Number.MAX_SAFE_INTEGER.
    data = JSON.parse(text, (_, value, ctx) => {
      if (typeof value !== 'number') return value;
      if (ctx?.source != null) return ctx.source;
      if (Number.isSafeInteger(value)) return String(value);
      throw new Error();
    });
  } catch {
    throw new Error('无法读取答案，请粘贴完整 JSON，所有答案用英文双引号包裹。');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('请使用题目中的 JSON 对象模板，按题号填写答案。');
  }
  // JSON.parse silently retains the last of duplicate keys. Count all property tokens
  // in the flat object, skipping quoted text inside answers.
  const seen = new Set();
  for (const [, token, colon] of text.matchAll(/("(?:\\.|[^"\\])*")(\s*:)?/g)) {
    if (!colon) continue;
    const key = JSON.parse(token);
    if (seen.has(key)) throw new Error('题号重复，请确保每个题号只出现一次。');
    seen.add(key);
  }
  return data;
}

function readAnswer(value, id, type) {
  if (Array.isArray(value) && value.length && value.every(v => typeof v === 'string' && v.trim())) {
    if (type === 'list') value = '[' + value.join(', ') + ']';
    if (type === 'set') value = value.join(', ');
  }
  if (typeof value !== 'string' || !value.trim() || value.length > 512) {
    throw new Error('请补齐 ' + id + ' 的答案，只填结果，无法求解时填“未知”。');
  }
  return value.trim();
}

// Upstream extracts answers from prose. In a structured field, ensure a partial
// match (e.g. the integer part of a decimal) cannot accidentally earn a point.
function matchesFormat(task, actual) {
  switch (task.grade) {
    case 'int': return /^-?(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(actual);
    case 'list': return /^\[\s*\d+(?:\s*[,，]\s*\d+)*\s*\]$/.test(actual);
    case 'exact': return /^[a-z0-9]+$/i.test(actual);
    case 'set': {
      if (task.answer === 'none') return /^(none|无|没有|没有骑士)$/i.test(actual);
      const names = actual.toLowerCase().split(/\s*[,，、]\s*/);
      return names.length === task.answer.split(',').length && names.every(name => /^[a-z]+$/.test(name));
    }
    default: return true;
  }
}

export function gradeCapability(seed, raw) {
  const tasks = questions(seed);
  const answers = parseAnswers(raw);
  if (Object.keys(answers).some(key => !tasks.some(({ id }) => key === id))) {
    throw new Error('出现模板以外的题号，请只保留 Q01 到 Q12。');
  }
  const items = tasks.map(({ id, label, task }) => {
    const actual = readAnswer(answers[id], id, task.grade);
    // The upstream extractor only reads the last line of a free-form answer.
    const input = task.grade === 'list' || task.grade === 'set' ? actual.replace(/[\r\n]+/g, ' ') : actual;
    const pass = matchesFormat(task, actual) && gradeAnswer(task, input);
    return { id, label, pass, actual, expected: task.answer };
  });
  const correct = items.filter(item => item.pass).length;
  const total = items.length;
  return { score: Math.round(100 * correct / total), correct, total, items };
}
