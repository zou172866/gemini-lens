import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAP_VERSION, makeCapability, gradeCapability } from '../lib/capability.mjs';

// Fixed independent fixture for the pinned upstream quick generator.
const seed = 12345;
const answers = {
  Q01: '103348040', Q02: '32474879125824604', Q03: '23', Q04: '[17, 3, 36]',
  Q05: '27', Q06: '1219', Q07: '567006', Q08: 'Ann, Ben',
  Q09: '2473', Q10: 'zepo', Q11: '233334141', Q12: '898',
};
const valid = JSON.stringify(answers);
const grade = changes => gradeCapability(seed, JSON.stringify({ ...answers, ...changes }));

test('固定题组按种子复现，题号完整，提示不含答案', () => {
  const prompt = makeCapability(seed);
  assert.match(CAP_VERSION, /ccfp-2\.10\.0-iq1-quick-zh-batch1/);
  assert.equal(prompt, makeCapability(seed));
  assert.notEqual(prompt, makeCapability(seed + 1));
  assert.match(prompt, /不要使用任何工具/);
  assert.match(prompt, /JSON/);
  assert.equal(prompt.includes(answers.Q02), false);
  assert.deepEqual([...prompt.matchAll(/^【(Q\d\d)】/gm)].map(m => m[1]), Object.keys(answers));
});

test('标准答案通过，得分按通过数计算，保留逐题详情', () => {
  const result = gradeCapability(seed, valid);
  assert.equal(result.score, 100);
  assert.equal(result.correct, 12);
  assert.equal(result.total, 12);
  for (const { id, label, pass, actual, expected } of result.items) {
    assert.match(label, /[\u4e00-\u9fff]/);
    assert.equal(pass, true);
    assert.equal(actual, answers[id]);
    assert.equal(expected, answers[id]);
  }
  const twoWrong = grade({ Q03: '未知', Q09: '2473.1' });
  assert.equal(twoWrong.correct, 10);
  assert.equal(twoWrong.score, 83);
  assert.deepEqual(twoWrong.items.filter(item => !item.pass).map(item => item.id), ['Q03', 'Q09']);
  assert.equal(gradeCapability(seed, JSON.stringify(Object.fromEntries(
    Object.keys(answers).map(id => [id, '未知']),
  ))).score, 0);
});

test('兼容代码块、数字、列表与无序骑士姓名，超长整数不因 JSON 舍入被误判', () => {
  const body = JSON.stringify({ ...answers, Q03: 23, Q04: [17, 3, 36], Q08: 'Ben, Ann' });
  assert.equal(gradeCapability(seed, '答案如下\n~~~JSON\n' + body + '\n~~~').score, 100);
  assert.equal(gradeCapability(seed, '\x60\x60\x60json\n' + body + '\n\x60\x60\x60').score, 100);
  const large = valid.replace('"' + answers.Q02 + '"', answers.Q02);
  assert.equal(gradeCapability(seed, large).score, 100);
  assert.equal(gradeCapability(seed, large.replace(answers.Q02, '32474879125824605')).correct, 11);
});

test('多行列表和骑士姓名按完整答案评分，详情保留原始换行', () => {
  for (const newline of ['\n', '\r\n']) {
    const raw = { Q04: '[17,' + newline + '3,36]', Q08: 'Ann,' + newline + 'Ben' };
    const { items } = grade(raw);
    assert.deepEqual(items.filter(item => !item.pass).map(item => item.id), []);
    for (const [id, value] of Object.entries(raw)) {
      assert.equal(items.find(item => item.id === id).actual, value);
    }
  }
  const wrong = grade({ Q04: '[19,\n3,36]', Q08: 'Eli,\nBen' });
  assert.equal(wrong.correct, 10);
});

test('含多余项、负号或未知人员的答案不能按局部匹配得分', () => {
  const bad = grade({ Q04: '[17, 错误, 3, 36]', Q08: 'Ann, Ben, Bob', Q11: '-233334141' });
  assert.deepEqual(bad.items.filter(item => !item.pass).map(item => item.id), ['Q04', 'Q08', 'Q11']);
  const noKnight = gradeCapability(2147483647, JSON.stringify({ ...answers, Q08: '无法确定' }));
  assert.equal(noKnight.items.find(item => item.id === 'Q08').pass, false);
});

test('缺题、重复、占位、嵌套或额外题号需要修复，不能拉低成绩', () => {
  for (const raw of [null, '', 'oops', '{', '{}', 'null', '[]', '[1]', 'x'.repeat(33000)]) {
    assert.throws(() => gradeCapability(seed, raw), /[\u4e00-\u9fff]/);
  }
  for (const Q03 of [undefined, null, ' ', {}, [], true, 'x'.repeat(1000)]) {
    assert.throws(() => grade({ Q03 }), /Q03/);
  }
  assert.throws(() => grade({ Q04: [{}] }), /Q04/);
  assert.throws(() => grade({ Q13: '1' }), /题号/);
  assert.throws(() => gradeCapability(seed, '{"Q01":"1",' + valid.slice(1)), /重复/);
});

test('种子需要在约定范围内', () => {
  for (const invalid of [0, -1, 1.5, '1', 2147483648, null]) {
    assert.throws(() => makeCapability(invalid), /种子/);
    assert.throws(() => gradeCapability(invalid, valid), /种子/);
  }
  assert.doesNotThrow(() => makeCapability(1));
  assert.doesNotThrow(() => makeCapability(2147483647));
});
