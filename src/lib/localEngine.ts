import type {
  YearRecord,
  Correction,
  InsightsResult,
  Insight,
  PlanResult,
  PlanActionItem,
  StoryResult,
  Tone,
} from './types';
import {
  monthlyStats,
  computeDrainScores,
  drainEvidence,
  correlation,
  isExercise,
  isFoodDelivery,
  isMeeting,
  isTurningRecord,
  applyCorrections,
  monthsCovered,
  sleepMoodPoints,
  computeFinanceSummary,
  groupLinkedEvents,
} from './stats.ts';
import { monthLabel, monthFullName } from './dates.ts';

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

  // 1. Meetings vs mood (primary pattern)
  const rMeetings = correlation(
    stats.map((s) => s.meetings),
    stats.map((s) => s.avgMood)
  );
  if (rMeetings != null && stats.length >= 3) {
    const busiest = [...stats].sort((a, b) => b.meetings - a.meetings)[0];
    const calmest = [...stats].sort((a, b) => a.meetings - b.meetings)[0];
    const ev = active
      .filter((r) => isMeeting(r) && (r.date.startsWith(busiest.month) || r.date.startsWith(calmest.month)))
      .slice(0, 6)
      .map((r) => r.id);
    insights.push({
      title: 'Meeting-heavy months track noticeably lower mood',
      type: 'pattern',
      finding:
        `Monthly meeting count and average mood move inversely (r = ${rMeetings.toFixed(2)}). ` +
        `${monthFullName(busiest.month)} peaked at ${busiest.meetings} meetings` +
        (busiest.avgMood != null ? ` (mood ${busiest.avgMood.toFixed(1)}/5)` : '') +
        `, whereas ${monthFullName(calmest.month)} had ${calmest.meetings} meetings` +
        (calmest.avgMood != null ? ` (mood ${calmest.avgMood.toFixed(1)}/5).` : '.'),
      stat: `r = ${rMeetings.toFixed(2)}`,
      statLabel: 'Meetings vs mood',
      evidence: ev,
      confidence: Math.abs(rMeetings) >= 0.6 && stats.length >= 6 ? 'high' : 'medium',
      caveat: 'Correlation does not prove causation. Crisis months often generate both more meetings and lower mood.',
    });
  }

  // 2. Sleep vs mood (record-level)
  const smPts = sleepMoodPoints(active);
  const rSleepMood = correlation(
    smPts.map((p) => p.sleep),
    smPts.map((p) => p.mood)
  );
  if (rSleepMood != null && smPts.length >= 5) {
    const shortSleep = smPts.filter((p) => p.sleep < 6);
    const fullSleep = smPts.filter((p) => p.sleep >= 7);
    const avgShort = shortSleep.length > 0 ? shortSleep.reduce((a, p) => a + p.mood, 0) / shortSleep.length : undefined;
    const avgFull = fullSleep.length > 0 ? fullSleep.reduce((a, p) => a + p.mood, 0) / fullSleep.length : undefined;
    const ev = [...shortSleep.slice(0, 3), ...fullSleep.slice(0, 3)].map((p) => p.id);
    insights.push({
      title: 'Sleep duration is your strongest day-to-day mood signal',
      type: 'pattern',
      finding:
        `Across ${smPts.length} paired entries, sleep hours correlate strongly with mood (r = ${rSleepMood.toFixed(2)}). ` +
        (avgShort != null && avgFull != null
          ? `Days under 6h sleep average ${avgShort.toFixed(1)}/5 mood, compared with ${avgFull.toFixed(1)}/5 on 7h+ nights.`
          : 'Longer sleep nights consistently coincide with brighter mood scores.'),
      stat: `r = ${rSleepMood.toFixed(2)}`,
      statLabel: `${smPts.length} paired entries`,
      evidence: ev,
      confidence: smPts.length >= 20 ? 'high' : 'medium',
      caveat: 'Self-reported sleep and mood are logged together, which can amplify perceived links on stressful days.',
    });
  }

  // 3. Hardest (drain) stretch
  const drains = withData
    .filter((s) => (s.drainScore ?? 0) > 0.8)
    .sort((a, b) => (b.drainScore ?? 0) - (a.drainScore ?? 0));
  if (drains.length > 0) {
    const topDrain = drains[0];
    const drainList = drains.slice(0, 3).map((d) => monthFullName(d.month)).join(', ');
    const ev = drainEvidence(active, topDrain.month).map((r) => r.id);
    insights.push({
      title: `${monthFullName(topDrain.month)} led your hardest stretch of the year`,
      type: 'drain',
      finding:
        `Drain index peaked in ${monthFullName(topDrain.month)} (${topDrain.drainScore!.toFixed(2)})` +
        (drains.length > 1 ? `, with ${drainList} all elevated` : '') +
        (topDrain.avgMood != null ? `. Average mood dropped to ${topDrain.avgMood.toFixed(1)}/5` : '') +
        (topDrain.avgSleep != null ? `, sleep to ${topDrain.avgSleep.toFixed(1)}h` : '') +
        (topDrain.totalHours != null ? ` across ${topDrain.totalHours.toFixed(0)} work hours.` : '.'),
      stat: `${topDrain.drainScore!.toFixed(2)}`,
      statLabel: `Peak drain (${monthFullName(topDrain.month)})`,
      evidence: ev,
      confidence: ev.length >= 5 ? 'high' : 'medium',
      caveat: 'The drain index compares your months against each other (z-scores), measuring relative load rather than an absolute baseline.',
    });
  }

  // 4. Food delivery blind spot
  const rDelivery = correlation(
    withData.map((s) => s.deliverySpend),
    withData.map((s) => s.drainScore)
  );
  const deliveryRows = active.filter(isFoodDelivery);
  if (rDelivery != null && deliveryRows.length >= 3) {
    const peakDel = [...withData]
      .filter((s) => s.deliverySpend != null)
      .sort((a, b) => (b.deliverySpend ?? 0) - (a.deliverySpend ?? 0))[0];
    const calmDel = [...withData]
      .filter((s) => s.deliverySpend != null)
      .sort((a, b) => (a.deliverySpend ?? 0) - (b.deliverySpend ?? 0))[0];
    const ev = (peakDel ? deliveryRows.filter((r) => r.date.startsWith(peakDel.month)) : deliveryRows)
      .slice(0, 6)
      .map((r) => r.id);
    insights.push({
      title: 'Food delivery spend quietly spikes during drain months',
      type: 'blind_spot',
      finding:
        `Delivery spend moves tightly with your drain score (r = ${rDelivery.toFixed(2)}). ` +
        (peakDel && calmDel
          ? `${monthFullName(peakDel.month)} hit ₹${Math.round(peakDel.deliverySpend ?? 0).toLocaleString('en-IN')} versus ₹${Math.round(calmDel.deliverySpend ?? 0).toLocaleString('en-IN')} in ${monthFullName(calmDel.month)} — a quiet stress indicator rarely mentioned in journals.`
          : 'Higher spending coincides with lower mood and sleep.'),
      stat: peakDel ? `₹${Math.round(peakDel.deliverySpend ?? 0).toLocaleString('en-IN')}` : `r = ${rDelivery.toFixed(2)}`,
      statLabel: peakDel ? `Peak (${monthFullName(peakDel.month)})` : 'Spend vs drain',
      evidence: ev,
      confidence: Math.abs(rDelivery) >= 0.6 ? 'high' : 'medium',
      caveat: 'Correlation is not cause. Ordering takeout is likely a downstream symptom of exhaustion, not its root trigger.',
    });
  }

  // 5. High-energy month
  const energyMonths = withData
    .filter((s) => (s.drainScore ?? 0) < -0.5)
    .sort((a, b) => (a.drainScore ?? 0) - (b.drainScore ?? 0));
  if (energyMonths.length > 0) {
    const best = energyMonths[0];
    const ev = active
      .filter((r) => r.date.startsWith(best.month) && ((r.mood ?? 0) >= 4 || (r.energy ?? 0) >= 4))
      .slice(0, 6)
      .map((r) => r.id);
    insights.push({
      title: `${monthFullName(best.month)} was your strongest high-energy month`,
      type: 'energy',
      finding:
        `${monthFullName(best.month)} recorded your lowest drain score (${best.drainScore!.toFixed(2)})` +
        (best.avgMood != null ? `, average mood ${best.avgMood.toFixed(1)}/5` : '') +
        (best.avgEnergy != null ? `, energy ${best.avgEnergy.toFixed(1)}/5` : '') +
        (best.avgSleep != null ? `, and ${best.avgSleep.toFixed(1)}h sleep.` : '.'),
      stat: best.avgMood != null ? `${best.avgMood.toFixed(1)}/5` : `${best.drainScore!.toFixed(2)}`,
      statLabel: `Avg mood (${monthFullName(best.month)})`,
      evidence: ev,
      confidence: ev.length >= 4 ? 'high' : 'medium',
      caveat: 'High-energy months may simply reflect lighter external deadlines or fewer urgent meetings rather than habits alone.',
    });
  }

  // 6. Turning point OR exercise vs mood
  const turning = turningPoint(active, stats);
  const rEx = correlation(
    stats.map((s) => s.exerciseSessions),
    stats.map((s) => s.avgMood)
  );
  const exMonths = stats.filter((s) => s.exerciseSessions >= 2);
  if (rEx != null && exMonths.length >= 3 && Math.abs(rEx) >= 0.3) {
    const topEx = [...exMonths].sort((a, b) => b.exerciseSessions - a.exerciseSessions)[0];
    const ev = active.filter(isExercise).slice(0, 6).map((r) => r.id);
    insights.push({
      title: rEx > 0.3 ? 'Consistent exercise tracks brighter-mood months' : 'Exercise frequency alone does not predict mood',
      type: 'pattern',
      finding:
        rEx > 0.3
          ? `Months with more exercise sessions tend to show higher mood (r = ${rEx.toFixed(2)}). ${monthFullName(topEx.month)} led with ${topEx.exerciseSessions} logged sessions.`
          : `The link between exercise count and monthly mood is weak in your logs (r = ${rEx.toFixed(2)}).`,
      stat: `r = ${rEx.toFixed(2)}`,
      statLabel: `${stats.reduce((a, s) => a + s.exerciseSessions, 0)} sessions total`,
      evidence: ev,
      confidence: ev.length >= 5 && exMonths.length >= 5 ? 'high' : 'medium',
      caveat: 'Correlation, not cause. Lower-stress months typically leave more time and energy to work out.',
    });
  } else if (turning) {
    insights.push(turning);
  } else {
    const turningRecords = active.filter(isTurningRecord).slice(0, 6);
    if (turningRecords.length >= 2) {
      insights.push({
        title: 'Fresh-start moments stand out across your logs',
        type: 'turning_point',
        finding: `You logged ${turningRecords.length} entries marking new rules, starts, or wins clustered in ${[...new Set(turningRecords.map((r) => monthFullName(r.date.slice(0, 7))))].join(', ')}.`,
        stat: `${turningRecords.length} moments`,
        statLabel: 'Turning records',
        evidence: turningRecords.map((r) => r.id),
        confidence: turningRecords.length >= 5 ? 'high' : 'medium',
        caveat: 'Starting a new rule is not the same as sustaining it — check later months to see what stuck.',
      });
    }
  }

  // Ensure we fill up to 6 insights if we have a turning point not yet added
  if (insights.length < 6 && turning && !insights.some((i) => i.type === 'turning_point')) {
    insights.push(turning);
  }

  // Finance insights for new schema (amount_inr + direction + balance_inr)
  const fin = computeFinanceSummary(active);
  if (fin.hasFinanceSchema) {
    const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
    const incomeRows = active.filter((r) => r.direction === 'income');
    const sipRows = active.filter((r) => r.direction === 'investment');
    const expenseRows = active.filter((r) => r.direction === 'expense' || r.direction === 'refund');

    // 1. Savings rate
    if (fin.totalIncome > 0) {
      insights.push({
        title: `Net savings rate is ${fin.savingsRate.toFixed(1)}% (${fin.investmentRate.toFixed(1)}% into SIPs)`,
        type: fin.savingsRate >= 20 ? 'energy' : 'blind_spot',
        finding:
          `Across ${inr(fin.totalIncome)} total income and ${inr(fin.netSpending)} net spending (expenses minus refunds, excluding transfers/SIPs/loans), ` +
          `you retained ${inr(fin.totalIncome - fin.netSpending)} (${fin.savingsRate.toFixed(1)}%) and invested ${inr(fin.investmentTotal)} in SIPs.`,
        stat: `${fin.savingsRate.toFixed(1)}%`,
        statLabel: 'Net savings rate',
        evidence: [...sipRows.slice(0, 3), ...incomeRows.slice(0, 3)].map((r) => r.id),
        confidence: incomeRows.length >= 3 ? 'high' : 'medium',
        caveat: 'Transfers (credit card bill payments), SIP investments, and family loans are excluded from spending.',
      });
    }

    // 2. Burn rate (personal vs business)
    insights.push({
      title: `Monthly burn rate averages ${inr(fin.monthlyBurnRate)}/mo`,
      type: 'pattern',
      finding:
        `Net spending across ${fin.monthsCount} months totals ${inr(fin.netSpending)} ` +
        `(${inr(fin.grossExpense)} expenses minus ${inr(fin.refundTotal)} refunds): ` +
        `${inr(fin.personalBurnRate)}/mo personal and ${inr(fin.businessBurnRate)}/mo business.`,
      stat: `${inr(fin.monthlyBurnRate)}/mo`,
      statLabel: 'Monthly burn rate',
      evidence: expenseRows.slice(0, 6).map((r) => r.id),
      confidence: expenseRows.length >= 20 ? 'high' : 'medium',
      caveat: 'Annual or lumpy items (insurance, travel, incorporation) raise the 12-month average.',
    });

    // 3. Runway months
    if (fin.latestBalanceInr != null && fin.runwayMonths != null) {
      const balRows = active.filter((r) => r.balance_inr != null).slice(-4);
      insights.push({
        title: `Current balance gives ~${fin.runwayMonths.toFixed(1)} months of runway`,
        type: fin.runwayMonths < 2 ? 'drain' : 'pattern',
        finding:
          `Latest HDFC Savings balance (${fin.latestBalanceDate}) is ${inr(fin.latestBalanceInr)}. ` +
          `At the ${inr(fin.monthlyBurnRate)}/mo average burn rate, that covers ${fin.runwayMonths.toFixed(1)} months without new income.`,
        stat: `${fin.runwayMonths.toFixed(1)} mo`,
        statLabel: `Balance ${inr(fin.latestBalanceInr)}`,
        evidence: balRows.map((r) => r.id),
        confidence: 'high',
        caveat: 'Runway uses HDFC Savings balance_inr only and assumes average monthly burn continues.',
      });
    }

    // 4. Recurring vs one-off income
    if (fin.totalIncome > 0) {
      insights.push({
        title: `Recurring run-rate is ${inr(fin.monthlyRecurringRunRate)}/mo (${inr(fin.oneOffIncome)} one-offs excluded)`,
        type: 'turning_point',
        finding:
          `Of ${inr(fin.totalIncome)} total inflows, ${inr(fin.recurringIncome)} is recurring/operating income ` +
          `and ${inr(fin.oneOffIncome)} comes from one-offs (F&F settlement, hackathon prize, startup grant) excluded from run-rate.`,
        stat: `${inr(fin.monthlyRecurringRunRate)}/mo`,
        statLabel: 'Recurring run-rate',
        evidence: [...fin.oneOffRecords, ...incomeRows.slice(0, 3)].slice(0, 6).map((r) => r.id),
        confidence: 'high',
        caveat: 'Client consulting invoices are counted in operating income even though timing is lumpy.',
      });
    }

    // 5. Card interest
    if (fin.cardInterestTotal > 0) {
      insights.push({
        title: `Credit card interest cost ${inr(fin.cardInterestTotal)} after a partial bill payment`,
        type: 'blind_spot',
        finding:
          `You paid ${inr(fin.cardInterestTotal)} in ICICI Bank finance charges across ${fin.cardInterestCount} event${fin.cardInterestCount === 1 ? '' : 's'} — ` +
          `triggered by carrying a partial balance on the credit card bill.`,
        stat: inr(fin.cardInterestTotal),
        statLabel: 'Card interest paid',
        evidence: fin.cardInterestRecords.map((r) => r.id),
        confidence: 'high',
        caveat: 'Card bill transfers themselves are excluded from spending; only the underlying purchases and interest fee count.',
      });
    }
  }

  // Thin evidence: categories with < 3 records
  const catCounts = new Map<string, number>();
  for (const r of active) {
    const c = r.category.toLowerCase();
    catCounts.set(c, (catCounts.get(c) ?? 0) + 1);
  }
  for (const [cat, count] of catCounts) {
    if (count < 3 && cat !== 'uncategorised') {
      thin.push(`${cat} (${count} record${count === 1 ? '' : 's'} all year)`);
    }
  }
  const months = monthsCovered(active);
  if (months.length < 4) {
    thin.push(`only ${months.length} month${months.length === 1 ? '' : 's'} of data`);
  }

  const summary = drains.length > 0
    ? `Your records point to ${drains.slice(0, 3).map((d) => monthFullName(d.month)).join(', ')} as the hardest stretch of the year, closely tied to heavier meeting loads, shorter sleep, and rising food-delivery spend. ${energyMonths.length > 0 ? `${monthFullName(energyMonths[0].month)} was your strongest month.` : ''}`
    : 'There is not enough contrast between months to name a hardest stretch yet. Add more records to sharpen the picture.';

  return {
    summary,
    insights: fin.hasFinanceSchema ? insights : insights.slice(0, 6),
    thin_evidence: thin,
    engine: 'local',
    createdAt: Date.now(),
  };
}

function turningPoint(
  records: YearRecord[],
  stats: { month: string; avgMood?: number; entries: number; drainScore?: number }[]
): Insight | null {
  const withMood = stats.filter((s) => s.avgMood != null && s.entries >= 2);
  if (withMood.length < 7) return null;
  let best = -1;
  let bestI = -1;
  for (let i = 3; i < withMood.length - 3; i++) {
    const before = withMood.slice(0, i).map((s) => s.avgMood!);
    const after = withMood.slice(i).map((s) => s.avgMood!);
    const diff = Math.abs(
      after.reduce((a, b) => a + b, 0) / after.length -
      before.reduce((a, b) => a + b, 0) / before.length
    );
    if (diff > best) {
      best = diff;
      bestI = i;
    }
  }
  if (bestI < 0 || best < 0.35) return null;
  const boundary = withMood[bestI].month;
  const ev = records
    .filter((r) => r.date.startsWith(boundary) || r.date.startsWith(withMood[bestI - 1].month))
    .slice(0, 6)
    .map((r) => r.id);
  return {
    title: `Your mood shifted around ${monthLabel(boundary)}`,
    type: 'turning_point',
    finding: `Average mood before ${monthLabel(boundary)} differs from after it by ${best.toFixed(1)} points on the 5-point scale — the largest step change of the year.`,
    stat: `${best.toFixed(1)} pts`,
    statLabel: `Shift at ${monthLabel(boundary)}`,
    evidence: ev,
    confidence: 'high',
    caveat: 'A step change in monthly averages highlights timing, not root cause. Compare surrounding calendar and project events.',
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
  const energyMonths = stats.filter((s) => (s.drainScore ?? 0) < -0.5).sort((a, b) => (a.drainScore ?? 0) - (b.drainScore ?? 0)).slice(0, 3);

  const exclusionNote = excluded.length > 0
    ? `\n\nNote: ${excluded.length} record${excluded.length === 1 ? '' : 's'} excluded by your correction ("${corrections[corrections.length - 1]?.text ?? ''}"): ${evIds(excluded).join(', ')}.`
    : '';

  const fin = computeFinanceSummary(active);
  const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

  if (fin.hasFinanceSchema && /saving|sip|invest/.test(q)) {
    const sipRows = active.filter((r) => r.direction === 'investment');
    return {
      text: `Net savings rate is ${fin.savingsRate.toFixed(1)}% (${inr(fin.totalIncome - fin.netSpending)} retained out of ${inr(fin.totalIncome)} income, after ${inr(fin.netSpending)} net spending). Mutual fund SIP investments total ${inr(fin.investmentTotal)} (${fin.investmentRate.toFixed(1)}% of income), excluded from spending.${exclusionNote}`,
      evidence: evIds(sipRows.slice(0, 6)),
    };
  }
  if (fin.hasFinanceSchema && /burn|runway|balance/.test(q)) {
    const balRows = active.filter((r) => r.balance_inr != null).slice(-5);
    return {
      text: `Monthly burn rate averages ${inr(fin.monthlyBurnRate)}/mo (${inr(fin.personalBurnRate)}/mo personal, ${inr(fin.businessBurnRate)}/mo business; ${inr(fin.grossExpense)} expenses minus ${inr(fin.refundTotal)} refunds). ` +
        (fin.latestBalanceInr != null && fin.runwayMonths != null
          ? `Latest HDFC Savings balance (${fin.latestBalanceDate}) is ${inr(fin.latestBalanceInr)}, giving ~${fin.runwayMonths.toFixed(1)} months of runway.${exclusionNote}`
          : exclusionNote),
      evidence: evIds(balRows),
    };
  }
  if (fin.hasFinanceSchema && /recurring|one-?off|income|salary|grant|prize|run-?rate/.test(q)) {
    const incRows = active.filter((r) => r.direction === 'income');
    return {
      text: `Total income is ${inr(fin.totalIncome)}: ${inr(fin.recurringIncome)} recurring/operating (${inr(fin.monthlyRecurringRunRate)}/mo run-rate) and ${inr(fin.oneOffIncome)} one-offs excluded from run-rate (${fin.oneOffRecords.map((r) => `${r.subcategory ?? r.category}: ${inr(r.amount_inr ?? 0)}`).join(', ') || 'none'}).${exclusionNote}`,
      evidence: evIds([...fin.oneOffRecords, ...incRows.slice(0, 4)].slice(0, 6)),
    };
  }
  if (fin.hasFinanceSchema && /interest|card|finance charge|partial/.test(q)) {
    if (fin.cardInterestRecords.length === 0) {
      return { text: `No credit card interest charges found in these records.${exclusionNote}`, evidence: [] };
    }
    const related = active.filter((r) => r.link_id === 'EVT-CARDBILL');
    const ev = related.length > 0 ? related : fin.cardInterestRecords;
    return {
      text: `Credit card interest paid: ${inr(fin.cardInterestTotal)} across ${fin.cardInterestCount} charge(s), linked to a partial credit card bill payment (${ev.map((r) => `${r.date}: ${r.description}`).join('; ')}).${exclusionNote}`,
      evidence: evIds(ev.slice(0, 6)),
    };
  }
  if (/link_id|linked|evt-|join|event/.test(q)) {
    const groups = groupLinkedEvents(active);
    if (groups.length === 0) {
      return { text: `No linked events (link_id) found in this dataset.${exclusionNote}`, evidence: [] };
    }
    const lines = groups.slice(0, 6).map(
      (g) => `• ${g.linkId} (${g.dateRange}): ${g.records.length} rows across ${g.sources.join(', ')}${g.totalSpend > 0 ? `, spend ${inr(g.totalSpend)}` : ''}${g.totalIncome > 0 ? `, income ${inr(g.totalIncome)}` : ''}`
    );
    return {
      text: `Found ${groups.length} linked events joining finance, calendar, and journal rows via link_id:\n${lines.join('\n')}${exclusionNote}`,
      evidence: evIds(groups.slice(0, 3).flatMap((g) => g.records.slice(0, 2))),
    };
  }

  if (/meeting|calendar|call/.test(q)) {
    const rM = correlation(stats.map((s) => s.meetings), stats.map((s) => s.avgMood));
    const top = [...stats].sort((a, b) => b.meetings - a.meetings).slice(0, 3);
    const ev = active.filter((r) => isMeeting(r) && top.some((t) => r.date.startsWith(t.month))).slice(0, 6);
    return {
      text: `Busiest meeting months: ${top.map((s) => `${monthFullName(s.month)} (${s.meetings} meetings${s.avgMood != null ? `, mood ${s.avgMood.toFixed(1)}/5` : ''})`).join('; ')}.` +
        (rM != null ? ` Meetings correlate with mood at r = ${rM.toFixed(2)}.` : '') +
        exclusionNote,
      evidence: evIds(ev),
    };
  }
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

  const words = q.split(/\W+/).filter((w) => w.length > 3);
  const scored = active.map((r) => ({ r, s: words.filter((w) => r.description.toLowerCase().includes(w)).length }))
    .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 5);
  if (scored.length < 3) {
    return { text: `I could not find strong evidence for that in your records — only ${scored.length} matching entr${scored.length === 1 ? 'y' : 'ies'}. Try asking about your months, meetings, sleep, spending or energy.${exclusionNote}`, evidence: evIds(scored.map((x) => x.r)) };
  }
  return { text: `Here is what your records mention on that:\n${scored.map((x) => `• ${x.r.date}: ${x.r.description.slice(0, 90)} [${x.r.id}]`).join('\n')}${exclusionNote}`, evidence: evIds(scored.map((x) => x.r)) };
}

/** Generate a Stop / Start / Continue plan tied directly to insights. */
export function localPlan(
  records: YearRecord[],
  corrections: Correction[],
  insights: Insight[]
): PlanResult {
  const { active, excluded } = applyDrainExclusions(records, corrections);
  const drainIns = insights.find((i) => i.type === 'drain');
  const energyIns = insights.find((i) => i.type === 'energy');
  const meetingIns = insights.find((i) => /meeting/i.test(i.title));
  const sleepIns = insights.find((i) => /sleep/i.test(i.title));
  const deliveryIns = insights.find((i) => i.type === 'blind_spot');
  const exIns = insights.find((i) => /exercise/i.test(i.title));

  const drainMonths = [...new Set(
    insights
      .filter((i) => i.type === 'drain')
      .flatMap((i) => `${i.title} ${i.finding}`.match(/January|February|March|April|May|June|July|August|September|October|November|December/g) ?? [])
  )];
  const energyMonths = [...new Set(
    insights
      .filter((i) => i.type === 'energy')
      .flatMap((i) => `${i.title} ${i.finding}`.match(/January|February|March|April|May|June|July|August|September|October|November|December/g) ?? [])
  )];
  const thin = insights.filter((i) => i.confidence === 'low' || i.type === 'blind_spot');

  const stop: PlanActionItem[] = [
    {
      title: 'Back-to-back meeting stacking in peak weeks',
      detail: 'Cap recurring meetings at 5–6 per week and reject un-agenda’d calls before drain months build up.',
      insightTitle: meetingIns?.title ?? 'Meeting-heavy months track lower mood',
      evidence: (meetingIns?.evidence ?? []).slice(0, 4),
    },
    {
      title: 'Unchecked late-night food delivery spikes',
      detail: 'Notice when delivery orders cluster — treat a second order in a week as an early burnout warning signal.',
      insightTitle: deliveryIns?.title ?? 'Food delivery spend spikes during drain months',
      evidence: (deliveryIns?.evidence ?? []).slice(0, 4),
    },
  ];

  const start: PlanActionItem[] = [
    {
      title: 'A hard 7-hour sleep floor on weeknights',
      detail: 'Set a wind-down alarm 45 minutes before lights out and pause late-night work once sleep dips under 6h.',
      insightTitle: sleepIns?.title ?? 'Sleep duration is your strongest mood signal',
      evidence: (sleepIns?.evidence ?? []).slice(0, 4),
    },
    {
      title: 'Pre-drain buffer weeks in your calendar',
      detail: `Block lighter sprint load ahead of historically heavy months${drainMonths.length > 0 ? ` (${drainMonths.join(', ')})` : ''}.`,
      insightTitle: drainIns?.title ?? 'Hardest stretch of the year',
      evidence: (drainIns?.evidence ?? []).slice(0, 4),
    },
  ];

  const continueItems: PlanActionItem[] = [
    {
      title: 'Replicating your calm-month rhythm',
      detail: `Protect the pacing and recovery windows that defined ${energyMonths[0] ?? 'your strongest month'}.`,
      insightTitle: energyIns?.title ?? 'Strongest high-energy month',
      evidence: (energyIns?.evidence ?? []).slice(0, 4),
    },
    {
      title: 'Consistent movement and gym sessions',
      detail: 'Keep exercise as a steady anchor — even short walks protect mood momentum during busy stretches.',
      insightTitle: exIns?.title ?? 'Exercise tracks brighter mood months',
      evidence: (exIns?.evidence ?? []).slice(0, 4),
    },
  ];

  const goals = insights.slice(0, 3).map((ins, i) => ({
    title: [
      'Protect sleep above 7h in busy months',
      'Keep meeting load calm and intentional',
      'Replicate high-energy month rhythms',
    ][i] ?? ins.title,
    why: `Linked to: "${ins.title}"`,
    evidence: ins.evidence.slice(0, 3),
    firstStep: [
      'Set a consistent 11:00 PM wind-down trigger on weekdays and log sleep every morning.',
      'Audit recurring calendar invites and decline or convert 2 meetings into async updates.',
      'Schedule one recovery block per week ahead of busy project milestones.',
    ][i] ?? 'Pick one concrete habit and log it weekly.',
    check: [
      'Average sleep >= 7.0h in historically heavy months.',
      'Keep monthly meeting count <= 6 across the year.',
      'Track energy >= 3.8/5 across at least 9 of 12 months.',
    ][i] ?? 'Verify trend in next year’s logs.',
    lighterMonths: drainMonths.length > 0 ? drainMonths.join(', ') : 'the months with highest logged hours',
  }));

  return {
    capacity: `Your records show ${active.length} usable entries this year.` +
      (drainMonths.length > 0 ? ` ${drainMonths.join(', ')} were your hardest stretch.` : ' Month-to-month contrast is still small.') +
      (energyMonths.length > 0 ? ` ${energyMonths.join(', ')} were your strongest — plan similar conditions next year.` : '') +
      (excluded.length > 0 ? ` ${excluded.length} record${excluded.length === 1 ? '' : 's'} excluded by your corrections.` : ''),
    capacityEvidence: (drainIns?.evidence ?? []).slice(0, 3),
    goals,
    quarters: [
      { q: 'Q1', text: `Start lighter than feels necessary${drainMonths.length > 0 ? ` — buffer around ${drainMonths[0]}-type load` : ''}.` },
      { q: 'Q2', text: 'Build on the habits that stuck in Q1; add one new commitment at most.' },
      { q: 'Q3', text: `Reduce meeting load ahead of historically heavy months${drainMonths.length > 0 ? ` (${drainMonths.join(', ')})` : ''}.` },
      { q: 'Q4', text: 'Protect sleep and recovery; keep only the commitments that survived Q3.' },
    ],
    stops: stop.map((s) => `${s.title} — ${s.detail}`),
    risks: [
      ...(thin.length > 0 ? [`Evidence is thin or correlational on: ${thin.map((t) => t.title).join('; ')}.`] : []),
      'Assumes next year resembles this year; a role change or major life event shifts drain patterns.',
      'Self-reported mood and energy are subjective; focus on multi-week trends, not single entries.',
    ],
    stopStartContinue: {
      stop,
      start,
      continue: continueItems,
    },
    engine: 'local',
    createdAt: Date.now(),
  };
}

/** Local template year story built strictly from public records only. */
export function localStory(publicRecordsList: YearRecord[], tone: Tone, excludedPrivateCount = 0): StoryResult {
  const stats = monthlyStats(publicRecordsList);
  computeDrainScores(stats);
  const moodMonths = stats.filter((s) => s.avgMood != null);
  const best = moodMonths.slice().sort((a, b) => (b.avgMood ?? 0) - (a.avgMood ?? 0))[0];
  const hardest = moodMonths.slice().sort((a, b) => (a.avgMood ?? 5) - (b.avgMood ?? 5))[0];
  const turning = publicRecordsList.filter(isTurningRecord).slice(0, 3);
  const highlights = publicRecordsList
    .filter((r) => (r.mood ?? 0) >= 4 || /win|award|promot|finish|launch|complete|shipped/i.test(r.description))
    .slice(0, 5);

  const openers: Record<Tone, string> = {
    warm: 'If this year had a texture, it would be woven from small, ordinary days — with a few bright threads running through.',
    professional: 'This year, in summary: steady delivery, measurable progress, and clear inflection points in workload and recovery.',
    playful: 'Another trip around the sun, another 300-odd entries in a ledger about my own life. Honestly, worth it.',
  };

  const body = [
    openers[tone],
    `This story reflects ${publicRecordsList.length} shareable moments I chose to include.`,
    '',
    'Highlights',
    highlights.length > 0
      ? highlights.map((h) => `• ${h.date.slice(5)}: ${h.description.slice(0, 100)}`).join('\n')
      : 'The records hold more steady days than trophy moments — and that is its own kind of good.',
    '',
    'The turning point',
    turning.length > 0
      ? turning.map((t) => `${t.date}: ${t.description.slice(0, 120)}`).join('\n')
      : 'No single dramatic pivot stands out — more of a gradual drift toward calmer weeks.',
    '',
    'What I learned',
    best && hardest
      ? `${monthFullName(best.month)} was my brightest month (${best.avgMood!.toFixed(1)}/5 avg mood) and ${monthFullName(hardest.month)} was the hardest (${hardest.avgMood!.toFixed(1)}/5). The clearest separators were sleep, meeting load, and pacing.`
      : 'Patterns need more data — next year, keep logging consistently.',
    '',
    'Looking ahead',
    'Protect sleep before the calendar fills up, treat sudden spending spikes as early signals, and leave more white space than feels comfortable.',
  ].join('\n');

  return {
    title: tone === 'playful' ? 'My Year, According to My Own Logs' : tone === 'professional' ? 'A Year in Review' : 'The Year, Honestly',
    body,
    createdAt: Date.now(),
    tone,
    publicCount: publicRecordsList.length,
    privateCount: excludedPrivateCount,
    engine: 'local',
  };
}
