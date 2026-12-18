import {test} from 'node:test';
import assert from 'node:assert/strict';
import checks from '../scripts/preflight.cjs';

test('启动检查精确区分 Node.js 22.16 的版本边界',()=>{
  for (const old of ['18.20.3','20.19.5','22.9.0','22.15.1']) assert.equal(checks.supported(old),false);
  for (const version of ['22.16.0','22.20.0','24.0.0','26.1.0']) assert.equal(checks.supported(version),true);
});
