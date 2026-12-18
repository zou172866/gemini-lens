import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { FP_VERSION, makeFingerprint, gradeFingerprint, listModels } from '../lib/fingerprint.mjs';

const challenges = [300, 309, 315].map(expected_count => ({ expected_count }));

// Deterministic synthetic fixture for the offline pipeline only. The numbers do
// not come from any model and cannot establish an identification accuracy.
function fixture() {
  let state = 19;
  return challenges.map(({ expected_count: length }) =>
    Array.from({ length }, (_, i) => {
      state = state * 16807 % 2147483647;
      return 1 + state % 150 + (i % 2) * 200;
    }).join(' '));
}

test('official bank, detector and challenges agree with the fixed version', async () => {
  const file = name => readFile(new URL('../vendor/dubias/' + name, import.meta.url));
  const bank = JSON.parse(await file('unified_bank.json'));
  const hash = createHash('sha256').update(await file('shared_detector.bin')).digest('hex');
  assert.equal(hash, bank.files['shared_detector.bin'].sha256);
  assert.match(FP_VERSION, /0\.3\.0/);
  const models = await listModels();
  assert.equal(models.length, 83);
  assert.ok(models.includes('gemini-4-neon') && models.includes('gemini-4-carbon'));
  const group = await makeFingerprint();
  assert.equal(new Set(group.map(q => q.id)).size, 3);
  assert.equal(new Set(group.map(q => q.expected_count)).size, 3);
  for (const q of group) {
    assert.ok(q.expected_count >= 292 && q.expected_count <= 332);
    assert.ok(q.prompt.includes(String(q.expected_count)) && q.prompt.includes('355'));
  }
});

test('loads and ranks five candidates offline with calibrated probabilities', async t => {
  const network = t.mock.method(globalThis, 'fetch', () => { throw new Error('unexpected network'); });
  const result = await gradeFingerprint(challenges, fixture());
  assert.equal(network.mock.callCount(), 0);
  assert.deepEqual(result.counts, [300, 309, 315]);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.candidates.length, 5);
  assert.equal(result.candidates[0].model, 'gpt-4o');
  assert.ok(Math.abs(result.candidates[0].confidence - 0.3903241) < 1e-6);
  const models = await listModels();
  let previous = 1;
  for (const { model, confidence } of result.candidates) {
    assert.ok(models.includes(model));
    assert.ok(Number.isFinite(confidence) && confidence >= 0 && confidence <= previous);
    previous = confidence;
  }
});

test('invalid, incomplete and duplicate samples fail before ranking', async () => {
  const [one, two, three] = fixture();
  await assert.rejects(gradeFingerprint(challenges, [one, two]), /三/);
  await assert.rejects(gradeFingerprint([], [one, two, three]), /三/);
  await assert.rejects(gradeFingerprint([null, null, null], [one, two, three]), /题组无效/);
  await assert.rejects(gradeFingerprint(challenges, [one, null, three]), /第 2/);
  await assert.rejects(gradeFingerprint(challenges, ['1 2 3', two, three]), /第 1.*165/);
  await assert.rejects(gradeFingerprint(challenges, [one, two, one.replaceAll(' ', ',')]), /重复/);
  await assert.rejects(gradeFingerprint(challenges, [one, two, '1 345 '.repeat(155)]), /规律/);
  const counting = Array.from({ length: 300 }, (_, i) => i + 1).join(' ');
  await assert.rejects(gradeFingerprint(challenges, [counting, two, three]), /规律/);
});

test('SDK sequence gate rejects independent uniform random draws', async () => {
  let state = 31;
  const uniform = challenges.map(({ expected_count: length }) => Array.from({ length }, () => {
    state = state * 16807 % 2147483647;
    return 1 + state % 355;
  }).join(' '));
  await assert.rejects(gradeFingerprint(challenges, uniform), /工具/);
});

test('count and quality warnings use the numbers actually scored', async () => {
  const [one, two, three] = fixture();
  const result = await gradeFingerprint(challenges, [one.split(' ').slice(0, 180).join(','), two, three + ' 56 58']);
  assert.deepEqual(result.counts, [180, 309, 315]);
  assert.match(result.warnings.join(' '), /第 1/);
});

test('warns on biased prompts and out-of-range numbers', async () => {
  const [one, two, three] = fixture();
  const high = one.split(' ').map(n => 200 + Math.floor(n * 0.4)).join(' ');
  const result = await gradeFingerprint(challenges, [high, two, three + ' 999']);
  assert.match(result.warnings.join(' '), /第 1.*分布异常.*第 3.*范围外/);
});

test('extra valid numbers cannot hide out-of-range values from the original replies', async () => {
  const [one, two, three] = fixture();
  const result = await gradeFingerprint(challenges, [
    '999 ' + one + ' 23',
    two.replace(' ', ' 0 ') + ' 1',
    three + ' 355 -1',
  ]);
  assert.deepEqual(result.counts, [300, 309, 315]);
  assert.equal(result.warnings.length, 3);
  for (const [i, warning] of result.warnings.entries()) {
    assert.match(warning, new RegExp('第 ' + (i + 1) + '.*范围外'));
  }
});
