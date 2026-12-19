import type { YearRecord, Correction, InsightsResult, Insight } from './types';
import { monthlyStats, computeDrainScores, drainEvidence, correlation, isExercise, isFoodDelivery, isTurningRecord, applyCorrections, monthsCovered } from './stats';
import { monthLabel, monthFullName } from './dates';

const DRAIN_WORDS = /tired|exhausted|behind|escalat|deadline|burn|skipped|fumes/i;
void DRAIN_WORDS;

export interface EngineContext {
  records: YearRecord[];
  corrections: Correction[];
}

export function localInsights({ records, corrections }: EngineContext): InsightsResult {
  const effect = applyCorrections(records, corrections);
  const active = effect ? records.filter((r) => !effect.excludedIds.has(r.id)) : records;
  const stats = monthlyStats(active);
  computeDrainScores(stats);
  const withData = stats.filter((s) => s.drainScore != null);
  const insights: Insight[] = [];
  const thin: string[] = [];

  // Drain months
  const drains = withData.filter((s) => (s.drainScore ?? 0) > 0.8)
    .sort((a, b) => (b.drainScore ?? 0) - (a.drainScore ?? 0)).slice(0, 4);
  for (const d of drains) {
    const ev = drainEvidence(active, d.month).map((r) => r.id);
    insights.push({
      title: `${monthFullName(d.month)} was one of your hardest months`,
      type: 'drain',
      finding: `${monthFullName(d.month)} scores ${d.drainScore!.toFixed(2)} on your drain index` +
        (d.avgMood != null ? ` with average mood ${d.avgMood.toFixed(1)}/5` : '') +
        (d.avgSleep != null ? ` and average sleep ${d.avgSleep.toFixed(1)}h` : '') +
        (d.totalHours != null ? ` across ${d.totalHours.toFixed(0)} logged work hours` : '') +
        '.',
      evidence: ev,
      confidence: 'high',
      caveat: 'A drain index compares months against each other, so it reflects relative load, not an absolute judgement.',
    });
  }

  // Energy months
  const energy = withData.filter((s) => (s.drainScore ?? 0) < -0.8)
    .sort((a, b) => (a.drainScore ?? 0) - (b.drainScore ?? 0)).slice(0, 3);
  for (const e of energy) {
    const ev = active.filter((r) => r.date.startsWith(e.month) && ((r.mood ?? 0) >= 4 || (r.energy ?? 0) >= 4)).slice(0, 6).map((r) => r.id);
    insights.push({
      title: `${monthFullName(e.month)} was a high-energy month`,
      type: 'energy',
      finding: `${monthFullName(e.month)} had your lowest drain score (${e.drainScore!.toFixed(2)})` +
        (e.avgMood != null ? `, with average mood ${e.avgMood.toFixed(1)}/5` : '') +
        (e.avgEnergy != null ? ` and energy ${e.avgEnergy.toFixed(1)}/5` : '') + '.',
      evidence: ev,
      confidence: 'high',
      caveat: 'High-energy months may simply have lighter load. Compare what changed before copying habits.',
    });
  }

  // Turning points
  const turning = turningPoint(active, stats);
  if (turning) {
    insights.push(turning);
  }
  const turningRecords = active.filter(isTurningRecord).slice(0, 6);
  if (turningRecords.length >= 3) {
    insights.push({
      title: 'Clear fresh-start moments stand out in your records',
      type: 'turning_point',
      finding: `You logged ${turningRecords.length} records describing a new start, first win or a new rule, clustered around ${[...new Set(turningRecords.map((r) => monthFullName(r.date.slice(0, 7))))].join(', ')}.`,
      evidence: turningRecords.map((r) => r.id),
      confidence: 'high',
      caveat: 'Starting things is not the same as sustaining them. Check whether later records confirm the change.',
    });
  }

  // Blind spot: delivery spend vs drain
  const rDelivery = correlation(withData.map((s) => s.deliverySpend), withData.map((s) => s.drainScore));
  if (rDelivery != null && rDelivery > 0.6) {
    const ev = active.filter((r) => isFoodDelivery(r)).slice(0, 6).map((r) => r.id);
    insights.push({
      title: 'Food delivery spend rises in your hardest months, but you rarely mention it',
      type: 'blind_spot',
      finding: `Delivery spend and your drain score move together (r = ${rDelivery.toFixed(2)}). You spent the most on delivery in ${withData.slice().sort((a, b) => (b.deliverySpend ?? 0) - (a.deliverySpend ?? 0))[0] ? monthFullName(withData.slice().sort((a, b) => (b.deliverySpend ?? 0) - (a.deliverySpend ?? 0))[0].month) : 'some months'}, yet journals rarely mention it.`,
      evidence: ev,
      confidence: 'medium',
      caveat: 'Correlation is not cause. Ordering food may be a symptom of hard months, not a cause of them.',
    });
  }

  // Exercise vs mood
  const exMonths = stats.filter((s) => s.exerciseSessions >= 2);
  const rEx = correlation(stats.map((s) => s.exerciseSessions), stats.map((s) => s.avgMood));
  if (rEx != null && exMonths.length >= 3) {
    const ev = active.filter(isExercise).slice(0, 6).map((r) => r.id);
    insights.push({
      title: rEx > 0.4 ? 'More exercise months tend to be better-mood months' : 'Exercise months do not clearly track mood',
      type: 'pattern',
      finding: rEx > 0.4
        ? `Months with more exercise sessions tend to have higher average mood (r = ${rEx.toFixed(2)}). ${monthFullName(exMonths.sort((a, b) => b.exerciseSessions - a.exerciseSessions)[0].month)} had the most sessions.`
        : `The link between exercise sessions and mood is weak in your data (r = ${rEx.toFixed(2)}).`,
      evidence: ev,
      confidence: ev.length >= 5 ? 'high' : ev.length >= 3 ? 'medium' : 'low',
      caveat: 'Correlation, not cause. Months with more exercise may also be less busy overall.',
    });
  }

  // Thin evidence: categories with < 3 records
  const catCounts = new Map<string, number>();
  for (const r of active) {
    const c = r.category.toLowerCase();
    catCounts.set(c, (catCounts.get(c) ?? 0) + 1);
  }
  for (const [cat, count] of catCounts) {
    if (count < 3 && cat !== 'uncategorised') thin.push(`${cat} (${count} record${count === 1 ? '' : 's'} all year)`);
  }
  const months = monthsCovered(active);
  if (months.length < 4) thin.push(`only ${months.length} month${months.length === 1 ? '' : 's'} of data`);

  const summary = drains.length > 0
    ? `Your records point to ${drains.map((d) => monthFullName(d.month)).join(', ')} as the hardest stretch of the year, driven by ${drains[0].totalHours != null ? 'high logged hours' : 'low mood, energy and sleep'}. ${energy.length > 0 ? `${monthFullName(energy[0].month)} was your strongest month.` : ''}`
    : 'There is not enough contrast between months to name a hardest stretch yet. Add more records to sharpen the picture.';

  return {
    summary,
    insights: insights.slice(0, 10),
    thin_evidence: thin,
    engine: 'local',
    createdAt: Date.now(),
  };
}

function turningPoint(records: YearRecord[], stats: { month: string; avgMood?: number; entries: number; drainScore?: number }[]): Insight | null {
  const withMood = stats.filter((s) => s.avgMood != null && s.entries >= 2);
  if (withMood.length < 7) return null;
  let best = -1, bestI = -1;
  for (let i = 3; i < withMood.length - 3; i++) {
    const before = withMood.slice(0, i).map((s) => s.avgMood!);
    const after = withMood.slice(i).map((s) => s.avgMood!);
    const diff = Math.abs(after.reduce((a, b) => a + b, 0) / after.length - before.reduce((a, b) => a + b, 0) / before.length);
    if (diff > best) { best = diff; bestI = i; }
  }
  if (bestI < 0 || best < 0.4) return null;
  const boundary = withMood[bestI].month;
  const ev = records.filter((r) => r.date.startsWith(boundary) || r.date.startsWith(withMood[bestI - 1].month)).slice(0, 6).map((r) => r.id);
  return {
    title: `Your mood shifted around ${monthLabel(boundary)}`,
    type: 'turning_point',
    finding: `Average mood before ${monthLabel(boundary)} differs from after it by ${best.toFixed(1)} points on the 5-point scale — the largest step change in the year.`,
    evidence: ev,
    confidence: 'high',
    caveat: 'A step change in monthly averages shows timing, not cause. Look at what else changed that month.',
  };
}

export function applyDrainExclusions(records: YearRecord[], corrections: Correction[]): { active: YearRecord[]; excluded: YearRecord[] } {
  const effect = applyCorrections(records, corrections);
  if (!effect) return { active: records, excluded: [] };
  return {
    active: records.filter((r) => !effect.excludedIds.has(r.id)),
    excluded: records.filter((r) => effect.excludedIds.has(r.id)),
  };
}

export function localAnswer(question: string, ctx: EngineContext): { text: string; evidence: string[] } {
  const { records, corrections } = ctx;
  const effect = applyCorrections(records, corrections);
  const active = effect ? records.filter((r) => !effect.excludedIds.has(r.id)) : records;
  const excluded = effect ? records.filter((r) => effect.excludedIds.has(r.id)) : [];
  const stats = monthlyStats(active);
  computeDrainScores(stats);
  const q = question.toLowerCase();
  const evIds = (rows: YearRecord[]) => rows.map((r) => r.id);

  const drainMonths = stats.filter((s) => (s.drainScore ?? 0) > 0.8).sort((a, b) => (b.drainScore ?? 0) - (a.drainScore ?? 0)).slice(0, 3);
  const energyMonths = stats.filter((s) => (s.drainScore ?? 0) < -0.8).sort((a, b) => (a.drainScore ?? 0) - (b.drainScore ?? 0)).slice(0, 3);

  const exclusionNote = excluded.length > 0
    ? `\n\nNote: ${excluded.length} record${excluded.length === 1 ? '' : 's'} excluded by your correction ("${corrections[corrections.length - 1]?.text ?? ''}"): ${evIds(excluded).join(', ')}.`
    : '';

  if (/drain|hard|worst|tired|burn/.test(q)) {
    if (drainMonths.length === 0) return { text: `I could not find strong evidence for which months drained you most — the data does not separate months clearly yet.${exclusionNote}`, evidence: [] };
    const lines = drainMonths.map((s) => {
      const ev = drainEvidence(active, s.month);
      return `• ${monthFullName(s.month)}: drain score ${s.drainScore!.toFixed(2)}` +
        (s.avgMood != null ? `, mood ${s.avgMood.toFixed(1)}/5` : '') +
        (s.avgSleep != null ? `, sleep ${s.avgSleep.toFixed(1)}h` : '') +
        (s.totalHours != null ? `, ${s.totalHours.toFixed(0)} work hours` : '') +
        ` — e.g. ${ev.slice(0, 3).map((r) => r.id).join(', ')}`;
    });
    return { text: `Your hardest months, by the drain index (low mood, energy and sleep plus high hours):\n${lines.join('\n')}${exclusionNote}`, evidence: drainMonths.flatMap((s) => evIds(drainEvidence(active, s.month)).slice(0, 2)) };
  }
  if (/best|energy|good months|strongest/.test(q)) {
    if (energyMonths.length === 0) return { text: 'No month stands out as clearly high-energy yet. The contrast between months is too small.', evidence: [] };
    const ev = active.filter((r) => energyMonths.some((s) => r.date.startsWith(s.month)) && ((r.mood ?? 0) >= 4 || (r.energy ?? 0) >= 4)).slice(0, 6);
    return { text: `Your best months: ${energyMonths.map((s) => `${monthFullName(s.month)} (drain ${s.drainScore!.toFixed(2)}${s.avgMood != null ? `, mood ${s.avgMood.toFixed(1)}/5` : ''})`).join('; ')}.${exclusionNote}`, evidence: evIds(ev) };
  }
  if (/change|turning|after/.test(q)) {
    const turning = active.filter(isTurningRecord).slice(0, 6);
    if (turning.length === 0) return { text: 'I could not find strong evidence for a clear turning point in your records.', evidence: [] };
    return { text: `Records that look like turning points (new starts, firsts, wins):\n${turning.map((r) => `• ${r.date}: ${r.description.slice(0, 90)} [${r.id}]`).join('\n')}${exclusionNote}`, evidence: evIds(turning) };
  }
  if (/spend|money|food|delivery|expense/.test(q)) {
    const deliveryRows = active.filter(isFoodDelivery);
    const byMonth = new Map<string, number>();
    for (const r of deliveryRows) byMonth.set(r.date.slice(0, 7), (byMonth.get(r.date.slice(0, 7)) ?? 0) + (r.spend_inr ?? 0));
    const top = [...byMonth.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
    const rD = correlation(stats.map((s) => s.deliverySpend), stats.map((s) => s.drainScore));
    return {
      text: `Food delivery spend by month (top 3): ${top.map(([m, v]) => `${monthFullName(m)} ₹${v.toFixed(0)}`).join(', ')}.` +
        (rD != null && rD > 0.6 ? ` This rises in your hardest months (r = ${rD.toFixed(2)}) — a blind spot worth noticing. Correlation is not cause.` : '') +
        exclusionNote,
      evidence: evIds(deliveryRows.slice(0, 6)),
    };
  }
  if (/sleep/.test(q)) {
    const rows = stats.filter((s) => s.avgSleep != null);
    if (rows.length === 0) return { text: 'There are no sleep records to analyse yet.', evidence: [] };
    const best = rows.slice().sort((a, b) => (b.avgSleep ?? 0) - (a.avgSleep ?? 0))[0];
    return { text: `Average sleep by month: ${rows.map((s) => `${monthFullName(s.month)} ${s.avgSleep!.toFixed(1)}h`).join(', ')}. Your best month was ${monthFullName(best.month)} at ${best.avgSleep!.toFixed(1)}h.${exclusionNote}`, evidence: evIds(active.filter((r) => r.sleep_hours != null).slice(0, 6)) };
  }
  if (/exercise|run|gym|workout|yoga/.test(q)) {
    const ex = active.filter(isExercise).slice(0, 6);
    const rEx = correlation(stats.map((s) => s.exerciseSessions), stats.map((s) => s.avgMood));
    return { text: `You logged ${stats.reduce((a, s) => a + s.exerciseSessions, 0)} exercise sessions across the year.` + (rEx != null ? ` Months with more exercise tend to have ${rEx > 0.4 ? 'higher' : 'similar'} mood (r = ${rEx.toFixed(2)}) — correlation, not cause.` : '') + exclusionNote, evidence: evIds(ex) };
  }
  if (/thin|missing|unsure|not enough/.test(q)) {
    const catCounts = new Map<string, number>();
    for (const r of active) catCounts.set(r.category.toLowerCase(), (catCounts.get(r.category.toLowerCase()) ?? 0) + 1);
    const thin = [...catCounts.entries()].filter(([, c]) => c < 3).map(([c, n]) => `${c} (${n})`);
    return { text: `Areas with too little evidence to conclude: ${thin.length > 0 ? thin.join(', ') : 'none — every category has at least 3 records'}. Months covered: ${monthsCovered(active).length}.${exclusionNote}`, evidence: [] };
  }

  // generic: top 5 matching records
  const words = q.split(/\W+/).filter((w) => w.length > 3);
  const scored = active.map((r) => ({ r, s: words.filter((w) => r.description.toLowerCase().includes(w)).length }))
    .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 5);
  if (scored.length < 3) {
    return { text: `I could not find strong evidence for that in your records — only ${scored.length} matching entr${scored.length === 1 ? 'y' : 'ies'}. Try asking about your months, sleep, spending or energy.${exclusionNote}`, evidence: evIds(scored.map((x) => x.r)) };
  }
  return { text: `Here is what your records mention on that:\n${scored.map((x) => `• ${x.r.date}: ${x.r.description.slice(0, 90)} [${x.r.id}]`).join('\n')}${exclusionNote}`, evidence: evIds(scored.map((x) => x.r)) };
}
