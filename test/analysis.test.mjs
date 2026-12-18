import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../lib/analysis.mjs';

function record(score, extra = {}) {
  return { model: 'gemini-a', effort: 'high', capVersion: 'v1', capability: { score }, ...extra };
}

test('固定最早三次的中位数，按型号、档位、版本隔离，包含恰好下降15分', () => {
  const history = [record(10, {effort:'low'}),record(20, {model:'gemini-b'}),
    record(10, {capVersion:'v0'}),record(1,{capability:null}),record(100),record(60),record(90),record(11)];
  const r = analyze(record(75), history, true);
  assert.equal(r.baseline, 90);
  assert.equal(r.alerts[0].kind, 'score');
  assert.equal(analyze(record(76), history, true).alerts.length, 0);
  assert.equal(analyze(record(0), history.slice(0,6), true).baseline, null);
});

test('未入库、低置信度、信号异常时不把指纹差异当作换模告警', () => {
  function check(confidence, enrolled = true, warnings = [], model='gemini-b') {
    return analyze(record(90, {fingerprint: {candidates:[{model, confidence}], warnings}}), [], enrolled);
  }
  assert.equal(check(0.75).alerts[0].kind, 'identity');
  assert.equal(check(0.749).alerts.length, 0);
  assert.equal(check(null).alerts.length, 0);
  assert.equal(check(1,false).alerts.length, 0);
  assert.equal(check(1,true,['可疑']).alerts.length, 0);
  assert.equal(check(1,true,[],'gemini-a').alerts.length, 0);
});
