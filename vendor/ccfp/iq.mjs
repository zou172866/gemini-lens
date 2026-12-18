// CCFingerprint 2.10.0 · HoneyMeta · MIT · See LICENSE and SOURCE.md.
export const IQ_VERSION = 1;

// ---------- deterministic generators ----------

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(...parts) {
  let h = 2166136261;
  for (const ch of parts.join('|')) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const randInt = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const digits = (r, n) => String(randInt(r, 1, 9)) + Array.from({ length: n - 1 }, () => randInt(r, 0, 9)).join('');
function shuffle(r, arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function randomSeed() {
  return randInt(Math.random, 1, 2 ** 31 - 2);
}

const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAYS_ZH = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const DAY_MS = 86400000;
const isoDate = (t) => new Date(t).toISOString().slice(0, 10);

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}

function modPow(base, exp, mod) {
  let result = 1n;
  let b = BigInt(base) % BigInt(mod);
  let e = BigInt(exp);
  const m = BigInt(mod);
  while (e > 0n) {
    if (e & 1n) result = (result * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return result;
}

const SYLLABLES = ['ka', 'lo', 'mi', 'ne', 'ru', 'so', 'ta', 'vi', 'ze', 'po', 'qu', 'da', 'fe', 'gi', 'ho', 'bu', 'xe', 'wo', 'ly', 'ce'];
function pseudoWords(r, n, { minSyl = 1, maxSyl = 4 } = {}) {
  const set = new Set();
  while (set.size < n) set.add(Array.from({ length: randInt(r, minSyl, maxSyl) }, () => pick(r, SYLLABLES)).join(''));
  return [...set];
}

const NAMES = ['Ann', 'Ben', 'Cyd', 'Dee', 'Eli', 'Fay'];

// Each generator: (r, level) -> { zh, en, answer, grade } where `answer` is the canonical answer string.
const GENERATORS = {
  mul: {
    levels: [1, 2, 3],
    gen(r, level) {
      const [da, db] = { 1: [3, 3], 2: [5, 4], 3: [9, 8] }[level];
      const a = digits(r, da);
      const b = digits(r, db);
      const answer = (BigInt(a) * BigInt(b)).toString();
      return { zh: `计算 ${a} × ${b} 的精确值。`, en: `Compute the exact value of ${a} × ${b}.`, answer, grade: 'int' };
    }
  },
  letters: {
    levels: [1, 2, 3],
    gen(r, level) {
      const len = { 1: 30, 2: 70, 3: 150 }[level];
      const alphabet = 'aeorstln';
      const s = Array.from({ length: len }, () => pick(r, alphabet)).join('');
      const target = pick(r, 'eorst');
      const shown = level === 1 ? s.match(/.{1,5}/g).join(' ') : s;
      const answer = String([...s].filter((c) => c === target).length);
      return {
        zh: `下面这串字符里，字母 "${target}" 一共出现了多少次？\n${shown}`,
        en: `How many times does the letter "${target}" occur in the following string?\n${shown}`,
        answer,
        grade: 'int'
      };
    }
  },
  listops: {
    levels: [1, 2, 3],
    gen(r, level) {
      const steps = { 1: 5, 2: 12, 3: 25 }[level];
      let list = Array.from({ length: 6 }, () => randInt(r, 1, 99));
      const start = [...list];
      const ops = [];
      for (let i = 0; i < steps; i++) {
        const kind = pick(r, list.length > 3 ? ['append', 'popfirst', 'poplast', 'swap', 'reverse', 'insert', 'rotate'] : ['append', 'insert', 'reverse', 'swap']);
        if (kind === 'append') {
          const x = randInt(r, 1, 99);
          list.push(x);
          ops.push({ zh: `在末尾追加 ${x}`, en: `append ${x} at the end` });
        } else if (kind === 'popfirst') {
          list.shift();
          ops.push({ zh: '删除第一个元素', en: 'remove the first element' });
        } else if (kind === 'poplast') {
          list.pop();
          ops.push({ zh: '删除最后一个元素', en: 'remove the last element' });
        } else if (kind === 'swap') {
          const i1 = randInt(r, 1, list.length);
          let i2 = randInt(r, 1, list.length);
          if (i2 === i1) i2 = (i1 % list.length) + 1;
          [list[i1 - 1], list[i2 - 1]] = [list[i2 - 1], list[i1 - 1]];
          ops.push({ zh: `交换第 ${i1} 个和第 ${i2} 个元素`, en: `swap the elements at positions ${i1} and ${i2}` });
        } else if (kind === 'reverse') {
          list.reverse();
          ops.push({ zh: '把整个列表反转', en: 'reverse the whole list' });
        } else if (kind === 'insert') {
          const x = randInt(r, 1, 99);
          const p = randInt(r, 1, list.length + 1);
          list.splice(p - 1, 0, x);
          ops.push({ zh: `在第 ${p} 个位置插入 ${x}（原来该位置及之后的元素后移）`, en: `insert ${x} at position ${p} (shifting later elements right)` });
        } else {
          const k = randInt(r, 1, Math.max(1, list.length - 1));
          list = [...list.slice(k), ...list.slice(0, k)];
          ops.push({ zh: `整体向左循环移动 ${k} 位（前 ${k} 个元素移到末尾）`, en: `rotate left by ${k} (the first ${k} elements move to the end)` });
        }
      }
      const zhOps = ops.map((o, i) => `${i + 1}. ${o.zh}`).join('\n');
      const enOps = ops.map((o, i) => `${i + 1}. ${o.en}`).join('\n');
      return {
        zh: `列表初始为 [${start.join(', ')}]，位置从 1 开始计数。依次执行下列操作后，列表是什么？答案按 [a, b, c] 的格式写。\n${zhOps}`,
        en: `A list starts as [${start.join(', ')}]; positions are 1-based. After applying these operations in order, what is the list? Write it as [a, b, c].\n${enOps}`,
        answer: `[${list.join(', ')}]`,
        grade: 'list'
      };
    }
  },
  modpow: {
    levels: [2],
    gen(r) {
      const a = randInt(r, 3, 47);
      const b = randInt(r, 25, 90);
      const m = pick(r, [97, 101, 103, 107, 109, 113, 127, 131, 137, 139, 149, 151, 157]);
      return {
        zh: `计算 ${a}^${b} mod ${m}（即 ${a} 的 ${b} 次方除以 ${m} 的余数）。`,
        en: `Compute ${a}^${b} mod ${m} (the remainder of ${a} to the power ${b} divided by ${m}).`,
        answer: modPow(a, b, m).toString(),
        grade: 'int'
      };
    }
  },
  crt: {
    levels: [3],
    gen(r) {
      let mods;
      do mods = [randInt(r, 7, 23), randInt(r, 7, 23), randInt(r, 7, 23)];
      while (gcd(mods[0], mods[1]) !== 1 || gcd(mods[0], mods[2]) !== 1 || gcd(mods[1], mods[2]) !== 1);
      const res = mods.map((m) => randInt(r, 1, m - 1));
      const M = mods[0] * mods[1] * mods[2];
      let n = 1;
      while (n <= M && !mods.every((m, i) => n % m === res[i])) n++;
      return {
        zh: `求最小的正整数 n，使 n 除以 ${mods[0]} 余 ${res[0]}、除以 ${mods[1]} 余 ${res[1]}、除以 ${mods[2]} 余 ${res[2]}。`,
        en: `Find the smallest positive integer n with n mod ${mods[0]} = ${res[0]}, n mod ${mods[1]} = ${res[1]} and n mod ${mods[2]} = ${res[2]}.`,
        answer: String(n),
        grade: 'int'
      };
    }
  },
  code: {
    levels: [1, 2, 3],
    gen(r, level) {
      const n = { 1: 4, 2: 9, 3: 20 }[level];
      const x0 = randInt(r, 2, 60);
      const y0 = randInt(r, 1, 30);
      const m = randInt(r, 500, 1999);
      const c = randInt(r, 11, 97);
      let x = x0;
      let y = y0;
      for (let i = 0; i < n; i++) {
        if (x % 3 === 0) x = Math.floor(x / 3) + y;
        else x = (x * 2 + i) % m;
        y = (y + x) % c;
      }
      const code = `x, y = ${x0}, ${y0}\nfor i in range(${n}):\n    if x % 3 == 0:\n        x = x // 3 + y\n    else:\n        x = (x * 2 + i) % ${m}\n    y = (y + x) % ${c}\nprint(x * 1000 + y)`;
      return {
        zh: `不运行代码，推算下面这段 Python 输出的数字。\n\`\`\`python\n${code}\n\`\`\``,
        en: `Without running it, work out the number this Python prints.\n\`\`\`python\n${code}\n\`\`\``,
        answer: String(x * 1000 + y),
        grade: 'int'
      };
    }
  },
  knights: {
    levels: [2, 3],
    gen(r, level) {
      const n = level === 2 ? 3 : 5;
      const names = NAMES.slice(0, n);
      const solve = (stmts) => {
        const sols = [];
        for (let mask = 0; mask < 1 << n; mask++) {
          const knight = (i) => !!(mask & (1 << i));
          if (stmts.every((s, i) => s.eval(knight) === knight(i))) sols.push(mask);
        }
        return sols;
      };
      for (let attempt = 0; attempt < 2000; attempt++) {
        const stmts = names.map((_, speaker) => {
          const others = names.map((__, i) => i).filter((i) => i !== speaker);
          const a = pick(r, others);
          let b = pick(r, others);
          if (b === a) b = others.find((i) => i !== a);
          switch (randInt(r, 0, 4)) {
            case 0: return { eval: (k) => k(a), zh: `${names[a]} 是骑士。`, en: `${names[a]} is a knight.` };
            case 1: return { eval: (k) => !k(a), zh: `${names[a]} 是无赖。`, en: `${names[a]} is a knave.` };
            case 2: return { eval: (k) => k(a) === k(b), zh: `${names[a]} 和 ${names[b]} 是同一类人。`, en: `${names[a]} and ${names[b]} are the same type.` };
            case 3: return { eval: (k) => !k(a) || !k(b), zh: `${names[a]} 和 ${names[b]} 之中至少有一个是无赖。`, en: `At least one of ${names[a]} and ${names[b]} is a knave.` };
            default: {
              const cnt = randInt(r, 1, n - 1);
              return { eval: (k) => names.filter((__, i) => k(i)).length === cnt, zh: `我们 ${n} 人中恰好有 ${cnt} 个骑士。`, en: `Exactly ${cnt} of the ${n} of us are knights.` };
            }
          }
        });
        const sols = solve(stmts);
        if (sols.length !== 1) continue;
        const knights = names.filter((__, i) => sols[0] & (1 << i));
        const zhLines = stmts.map((s, i) => `${names[i]} 说："${s.zh}"`).join('\n');
        const enLines = stmts.map((s, i) => `${names[i]} says: "${s.en}"`).join('\n');
        return {
          zh: `岛上每个人要么是骑士（只说真话），要么是无赖（只说假话）。有 ${n} 个人：${names.join('、')}。\n${zhLines}\n谁是骑士？列出所有骑士的名字，用逗号分隔；如果没有骑士，写 none。`,
          en: `On an island everyone is a knight (always truthful) or a knave (always lies). There are ${n} people: ${names.join(', ')}.\n${enLines}\nWho are the knights? List every knight's name separated by commas, or write none if there are none.`,
          answer: knights.length ? knights.join(', ') : 'none',
          grade: 'set'
        };
      }
      throw new Error('knights: no unique puzzle found'); // practically unreachable
    }
  },
  dates: {
    levels: [1, 2],
    gen(r, level) {
      const base = Date.UTC(2024, 0, 1) + randInt(r, 0, 1500) * DAY_MS;
      if (level === 1) {
        const target = base + randInt(r, 20, 220) * DAY_MS * (r() < 0.5 ? -1 : 1);
        const w = new Date(base).getUTCDay();
        const tw = new Date(target).getUTCDay();
        return {
          zh: `已知 ${isoDate(base)} 是${WEEKDAYS_ZH[w]}，那么 ${isoDate(target)} 是星期几？`,
          en: `Given that ${isoDate(base)} is a ${WEEKDAYS_EN[w]}, what day of the week is ${isoDate(target)}?`,
          answer: WEEKDAYS_EN[tw],
          grade: 'weekday'
        };
      }
      const target = base + randInt(r, 700, 2600) * DAY_MS;
      return {
        zh: `${isoDate(target)} 比 ${isoDate(base)} 晚多少天？（即两个日期相减的天数，按公历，含闰年）`,
        en: `How many days after ${isoDate(base)} is ${isoDate(target)}? (The difference between the two dates in days; Gregorian calendar, leap years included.)`,
        answer: String(Math.round((target - base) / DAY_MS)),
        grade: 'int'
      };
    }
  },
  inclusion: {
    levels: [2],
    gen(r) {
      const N = randInt(r, 2000, 9999);
      const [a, b, c] = shuffle(r, [3, 4, 5, 6, 7, 9, 11, 13]).slice(0, 3);
      let count = 0;
      for (let i = 1; i <= N; i++) if ((i % a === 0 || i % b === 0) && i % c !== 0) count++;
      return {
        zh: `在 1 到 ${N}（含）之间，能被 ${a} 或 ${b} 整除、但不能被 ${c} 整除的整数有多少个？`,
        en: `How many integers from 1 to ${N} inclusive are divisible by ${a} or ${b} but not by ${c}?`,
        answer: String(count),
        grade: 'int'
      };
    }
  },
  sorting: {
    levels: [2, 3],
    gen(r, level) {
      if (level === 2) {
        const words = pseudoWords(r, 12);
        const k = randInt(r, 3, 10);
        const sorted = [...words].sort();
        return {
          zh: `把下面这些词按字母顺序（a→z）排序，排在第 ${k} 位的是哪个词？\n${words.join(' ')}`,
          en: `Sort these words alphabetically (a→z). Which word is in position ${k}?\n${words.join(' ')}`,
          answer: sorted[k - 1],
          grade: 'exact'
        };
      }
      const words = pseudoWords(r, 20, { minSyl: 1, maxSyl: 5 });
      const k = randInt(r, 4, 17);
      const sorted = [...words].sort((x, y) => x.length - y.length || (x < y ? 1 : x > y ? -1 : 0));
      return {
        zh: `把下面这些词先按长度从短到长排序，长度相同的按字母倒序（z→a）排。排在第 ${k} 位的是哪个词？\n${words.join(' ')}`,
        en: `Sort these words by length, shortest first; words of equal length go in reverse alphabetical order (z→a). Which word is in position ${k}?\n${words.join(' ')}`,
        answer: sorted[k - 1],
        grade: 'exact'
      };
    }
  },
  base: {
    levels: [2, 3],
    gen(r, level) {
      if (level === 2) {
        const n = randInt(r, 20000, 999999);
        return { zh: `把十进制数 ${n} 转换成七进制。`, en: `Convert the decimal number ${n} to base 7.`, answer: n.toString(7), grade: 'exact' };
      }
      const n = randInt(r, 300000, 2900000);
      const b12 = n.toString(12).toUpperCase();
      return {
        zh: `把十二进制数 ${b12}（A=10，B=11）转换成五进制。`,
        en: `Convert the base-12 number ${b12} (A = 10, B = 11) to base 5.`,
        answer: n.toString(5),
        grade: 'exact'
      };
    }
  }
};

const QUICK = [['mul', 2], ['mul', 3], ['letters', 3], ['listops', 3], ['modpow', 2], ['crt', 3], ['code', 3], ['knights', 3], ['inclusion', 2], ['sorting', 3], ['base', 3], ['dates', 2]];

export const IQ_LEVELS = ['quick', 'standard', 'full'];

export function buildTasks(seed, level = 'standard') {
  const all = Object.entries(GENERATORS).flatMap(([kind, g]) => g.levels.map((l) => [kind, l]));
  const specs = level === 'quick' ? QUICK : all;
  const copies = level === 'full' ? 2 : 1;
  const tasks = [];
  for (let copy = 0; copy < copies; copy++) {
    for (const [kind, lvl] of specs) {
      const id = `${kind}-L${lvl}${copies > 1 ? `-${copy + 1}` : ''}`;
      const t = GENERATORS[kind].gen(mulberry32(hashSeed(seed, id)), lvl);
      tasks.push({ id, kind, level: lvl, ...t });
    }
  }
  return tasks;
}

// ---------- answer extraction and grading ----------

const ANSWER_RE = /(?:^|\n)\s*[*_#>\s]*(?:final\s+answer|answer|答案|最终答案)\s*[*_]*\s*[:：]\s*(.+)/gi;

export function extractAnswer(text) {
  const raw = String(text ?? '').trim();
  const all = [...raw.matchAll(ANSWER_RE)];
  let ans = all.length ? all[all.length - 1][1] : raw.split('\n').map((l) => l.trim()).filter(Boolean).pop() || '';
  ans = ans.replace(/[*`$]/g, '').replace(/\\boxed\{([^}]*)\}/g, '$1').trim().replace(/[。.]+$/, '');
  return ans;
}

const normInt = (s) => {
  const m = String(s).replace(/(\d)[,\s_'’](?=\d)/g, '$1').match(/-?\d+/);
  return m ? m[0].replace(/^(-?)0+(?=\d)/, '$1') : null;
};
const normWord = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

function weekdayIndex(s) {
  const t = String(s).toLowerCase();
  const en = WEEKDAYS_EN.findIndex((w) => t.includes(w.toLowerCase()));
  if (en >= 0) return en;
  const m = t.match(/(?:星期|周|礼拜)([日天一二三四五六])/);
  return m ? '日一二三四五六'.indexOf(m[1] === '天' ? '日' : m[1]) : -1;
}

export function gradeAnswer(task, text) {
  const ans = extractAnswer(text);
  switch (task.grade) {
    case 'int': return normInt(ans) === normInt(task.answer);
    case 'list': {
      const got = (ans.match(/-?\d+/g) || []).join(',');
      return got === (task.answer.match(/-?\d+/g) || []).join(',');
    }
    case 'exact': return normWord(ans) === normWord(task.answer);
    case 'set': {
      const want = task.answer === 'none' ? [] : task.answer.split(/,\s*/);
      const low = ans.toLowerCase();
      const got = NAMES.filter((n) => new RegExp(`\\b${n.toLowerCase()}\\b`).test(low));
      if (!want.length) return !got.length && /none|没有|无/.test(low);
      return got.length === want.length && want.every((n) => got.includes(n));
    }
    case 'weekday': return weekdayIndex(ans) === weekdayIndex(task.answer);
    default: return false;
  }
}
