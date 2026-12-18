export const POLICY = Object.freeze({ minConfidence: 0.75, baselineSize: 3, drop: 15 });

export function compareProfile(a, b) {
  return a.model === b.model && a.effort === b.effort && (a.source??'manual') === (b.source??'manual');
}

// Records arrive in chronological order. Freeze the initial median so a slow decline
// cannot shift the reference every time a new session is added.
export function analyze(result, history, enrolled, skipped=0) {
  const alerts = [], notes = [];
  const { fingerprint: fp, capability: cap } = result;
  let baseline = null;
  if (fp) {
    const best = fp.candidates[0];
    notes.push(...fp.warnings);
    if (!enrolled) notes.push('所选型号没有对应的参考指纹，仅展示库内候选。');
    if (best.confidence == null || best.confidence < POLICY.minConfidence) {
      notes.push('指纹置信度不足，建议换一组新题再测。');
    } else if (enrolled && best.model !== result.model && !fp.warnings.length) {
      alerts.push({ kind: 'identity', title: '指纹候选与所选型号不同',
        message: '首选候选为 ' + best.model + '，置信度 ' + (100 * best.confidence).toFixed(1) + '%。请核对模型选择并在新会话复测。' });
    }
  }
  if (cap && skipped) {
    notes.push('部分历史记录无法读取，本轮暂停能力基线对比。');
  } else if (cap) {
    const first = history.filter(r => compareProfile(r, result) && r.capability && r.capVersion === result.capVersion)
      .slice(0, POLICY.baselineSize);
    if (first.length === POLICY.baselineSize) {
      baseline = first.map(r => r.capability.score).sort((a,b) => a-b)[1];
      const gap = baseline - cap.score;
      if (gap >= POLICY.drop) alerts.push({ kind: 'score', title: '能力得分下降',
        message: '本轮 ' + cap.score + ' 分，比最初三轮的中位数 ' + baseline + ' 分低 ' + gap + ' 分。请在相同条件下复测。' });
    } else {
      notes.push(first.length === 2 ? '三轮能力基线已集齐，从下一轮开始对比。' :
        '再完成 ' + (2 - first.length) + ' 轮同配置能力检测即可建立基线。');
    }
  }
  return { alerts, notes: [...new Set(notes)], baseline };
}
