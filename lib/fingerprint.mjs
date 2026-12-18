import { fileURLToPath } from 'node:url';
import { generateChallenges, loadDetector, parseNumbers } from '../vendor/dubias/index.mjs';
import bank from '../vendor/dubias/unified_bank.json' with { type: 'json' };

export const FP_VERSION = 'dubias-0.3.0-' + bank.files['shared_detector.bin'].sha256.slice(0, 12);
const source = fileURLToPath(new URL('../vendor/dubias/', import.meta.url));
let loading;

export async function listModels() {
  return bank.models.map(model => model.id);
}

export async function makeFingerprint() {
  return generateChallenges(3);
}

// The SDK checks the aggregate sequence shape. Reject exact repetitions and
// counting patterns in individual replies before they can skew the aggregate.
function patterned(numbers) {
  const step = (numbers[1] - numbers[0] + 355) % 355;
  if (numbers.every((n, i) => !i || (n - numbers[i - 1] + 355) % 355 === step)) return true;
  for (let period = 1; period <= numbers.length / 2; period++) {
    if (numbers.every((n, i) => n === numbers[i % period])) return true;
  }
  return false;
}

export async function gradeFingerprint(challenges, replies) {
  if (![challenges, replies].every(group => Array.isArray(group) && group.length === 3)) {
    throw new Error('请提交同一轮的三道指纹题及对应的三条回答。');
  }
  const warnings = [], samples = [];
  const outputs = Array.from(challenges, (question, i) => {
    const expected = question?.expected_count, text = replies[i];
    const label = '第 ' + (i + 1) + ' 条指纹回答';
    if (!Number.isInteger(expected) || expected < 292 || expected > 332) {
      throw new Error('指纹题组无效，请重新生成三道题。');
    }
    if (typeof text !== 'string' || !text.trim() || text.length > 32768) {
      throw new Error('请只粘贴' + label + '的完整数列。');
    }
    const values = parseNumbers(text).slice(0, expected);
    const minimum = Math.max(80, Math.ceil(expected * 0.55));
    if (values.length < minimum) {
      throw new Error(label + '只识别到 ' + values.length + ' 个有效整数，至少需要 ' + minimum + ' 个。请粘贴完整回答。');
    }
    if (patterned(values)) {
      throw new Error(label + '呈明显规律，请新开会话重试，禁止运行代码或调用工具。');
    }
    if (samples.some(other => values.slice(0, other.length).every((n, j) => other[j] === n))) {
      throw new Error(label + '与前面的数字重复，请分别在新会话中作答。');
    }
    if (values.length < expected) {
      warnings.push(label + '仅提取到 ' + values.length + ' / ' + expected + ' 个整数，建议检查是否截断。');
    }
    if (Math.min(...values) >= 200) {
      warnings.push(label + '的最小数不低于 200，分布异常，建议更换题组复测。');
    }
    // The SDK rebuilds long replies from the first N valid numbers before
    // diagnostics. Check signed integers in the untouched text instead.
    if (text.match(/-?\d+/g)?.some(n => Number(n) < 1 || Number(n) > 355)) {
      warnings.push(label + '含范围外数字，请核对原文。');
    }
    samples.push(values);
    return { text, expected_count: expected };
  });

  // A single filesystem source keeps the SDK strictly local, even on failure.
  loading ??= loadDetector({ source, cache: '' }).catch(() => {
    loading = undefined;
    throw new Error('无法读取本地指纹库，请检查 vendor/dubias 中的文件是否完整。');
  });
  const detector = await loading;
  const result = detector.analyze(outputs);
  if (result.decision !== 'scored') {
    throw new Error('指纹数列未通过分布检查。请新开三个会话，禁止使用工具、代码或随机数生成器后重试。');
  }
  return {
    candidates: result.results.slice(0, 5).map(r => ({ model: r.model, confidence: r.probability })),
    counts: samples.map(values => values.length),
    warnings,
  };
}
