import {
  AssignedDoctor,
  DailyActivity,
  DoctorAnalysisRecord,
  DoctorCategory,
  DoctorComplianceStatus,
  DoctorVisitGap,
  MonthComplianceRecord,
  NormalizedActivity,
  OverallDoctorStatus,
  SixMonthDoctorRecord,
  SpacingStatus,
  TargetStatus,
} from '../types/analyzer';

/**
 * Calculates day differences between consecutive sorted dates
 */
export function calculateVisitGaps(dates: Date[]): {
  gaps: number[];
  gapDetails: DoctorVisitGap[];
  avgGap: number | null;
  minGap: number | null;
  maxGap: number | null;
  formatted: string;
} {
  if (dates.length <= 1) {
    return {
      gaps: [],
      gapDetails: [],
      avgGap: null,
      minGap: null,
      maxGap: null,
      formatted: '—',
    };
  }

  // Sort dates ascending
  const sorted = [...dates].sort((a, b) => a.getTime() - b.getTime());
  const gaps: number[] = [];
  const gapDetails: DoctorVisitGap[] = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const d1 = sorted[i];
    const d2 = sorted[i + 1];
    const diffTime = Math.abs(d2.getTime() - d1.getTime());
    const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));
    gaps.push(diffDays);
    gapDetails.push({
      fromDate: d1.toISOString().split('T')[0],
      toDate: d2.toISOString().split('T')[0],
      days: diffDays,
    });
  }

  const sum = gaps.reduce((acc, g) => acc + g, 0);
  const avg = Number((sum / gaps.length).toFixed(1));
  const min = Math.min(...gaps);
  const max = Math.max(...gaps);

  const formatted = min === max
    ? `Avg: ${avg} Days (${min}d)`
    : `Avg: ${avg} Days (${min}–${max}d)`;

  return {
    gaps,
    gapDetails,
    avgGap: avg,
    minGap: min,
    maxGap: max,
    formatted,
  };
}

/**
 * Evaluates monthly target requirements based on category
 */
export function calculateMonthlyTarget(
  category: DoctorCategory,
  visitCount: number
): { requiredVisits: number; targetStatus: TargetStatus } {
  switch (category) {
    case 'A': {
      const requiredVisits = 2;
      return {
        requiredVisits,
        targetStatus: visitCount >= requiredVisits ? 'Achieved' : 'Pending',
      };
    }
    case 'B': {
      const requiredVisits = 1;
      return {
        requiredVisits,
        targetStatus: visitCount >= requiredVisits ? 'Achieved' : 'Pending',
      };
    }
    case 'C': {
      // C-Class rotational: 45-day cycle (no fixed 1-month quota)
      const requiredVisits = 0;
      return {
        requiredVisits,
        targetStatus: visitCount >= 1 ? 'Achieved' : 'Pending',
      };
    }
    default:
      return {
        requiredVisits: 1,
        targetStatus: visitCount >= 1 ? 'Achieved' : 'Pending',
      };
  }
}

/**
 * Evaluates visit spacing independently from monthly visit counts
 */
export function calculateSpacingStatus(
  category: DoctorCategory,
  visitCount: number,
  gaps: number[],
  lastVisitDate?: Date | null,
  periodEndDate?: Date | null
): {
  spacingStatus: SpacingStatus;
  overdueDays: number | null;
  hasPrematureRepeat: boolean;
} {
  let overdueDays: number | null = null;

  if (category === 'A') {
    if (visitCount < 2) {
      return { spacingStatus: 'N/A', overdueDays: null, hasPrematureRepeat: false };
    }
    // Check if any gap between consecutive visits is < 15 days
    const hasViolation = gaps.some(gap => gap < 15);
    return {
      spacingStatus: hasViolation ? 'Spacing Violation' : 'Compliant',
      overdueDays: null,
      hasPrematureRepeat: false,
    };
  }

  if (category === 'B') {
    if (visitCount <= 1) {
      return { spacingStatus: 'Compliant', overdueDays: null, hasPrematureRepeat: false };
    }
    // For 2+ visits in B-Class, norm is 30 days gap
    const shortestGap = Math.min(...gaps);
    if (shortestGap < 30) {
      return {
        spacingStatus: 'Spacing Violation',
        overdueDays: null,
        hasPrematureRepeat: true,
      };
    }
    return { spacingStatus: 'Compliant', overdueDays: null, hasPrematureRepeat: false };
  }

  if (category === 'C') {
    // C-Class 45-day rotational logic
    if (visitCount === 0) {
      return { spacingStatus: 'Pending Rotation', overdueDays: null, hasPrematureRepeat: false };
    }

    // Check gaps if multiple visits
    const maxGap = gaps.length > 0 ? Math.max(...gaps) : 0;
    if (maxGap > 45) {
      overdueDays = maxGap - 45;
      return { spacingStatus: 'Overdue', overdueDays, hasPrematureRepeat: false };
    }

    // Check overdue relative to period end date if provided
    if (lastVisitDate && periodEndDate) {
      const diffTime = periodEndDate.getTime() - lastVisitDate.getTime();
      const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));
      if (diffDays > 45) {
        overdueDays = diffDays - 45;
        return { spacingStatus: 'Overdue', overdueDays, hasPrematureRepeat: false };
      }
    }

    return { spacingStatus: 'Rotation Compliant', overdueDays: 0, hasPrematureRepeat: false };
  }

  return { spacingStatus: 'Compliant', overdueDays: null, hasPrematureRepeat: false };
}

/**
 * Combines Target Status and Spacing Status into Overall Status per Section 28 & Final Rule
 */
export function calculateOverallStatus(
  category: DoctorCategory,
  targetStatus: TargetStatus,
  spacingStatus: SpacingStatus
): OverallDoctorStatus {
  if (category === 'C') {
    if (spacingStatus === 'Overdue') return 'OVERDUE';
    if (spacingStatus === 'Rotation Compliant') return 'ROTATION COMPLIANT';
    return targetStatus === 'Achieved' ? 'ROTATION COMPLIANT' : 'PENDING ROTATION';
  }

  // Non-negotiable rule:
  // Target NOT achieved => PENDING
  if (targetStatus === 'Pending') {
    return 'PENDING';
  }

  // Target achieved + Spacing Violation => SPACING VIOLATION
  if (spacingStatus === 'Spacing Violation') {
    return 'SPACING VIOLATION';
  }

  // Target achieved + Spacing Compliant => COMPLIANT
  return 'COMPLIANT';
}

function toCalendarDateStr(d: Date, existingStr?: string): string {
  if (existingStr && /^\d{4}-\d{2}-\d{2}$/.test(existingStr)) {
    return existingStr;
  }
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function calendarDaysBetween(earlier: Date, later: Date, earlierStr?: string, laterStr?: string): number {
  const toUtcMs = (d: Date, str?: string) => {
    if (str && /^\d{4}-\d{2}-\d{2}$/.test(str)) {
      const [y, m, day] = str.split('-').map(Number);
      return Date.UTC(y, m - 1, day);
    }
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  };
  return Math.round((toUtcMs(later, laterStr) - toUtcMs(earlier, earlierStr)) / (1000 * 60 * 60 * 24));
}

/**
 * Evaluates individual doctor compliance record based on category rules
 */
export function evaluateDoctorCompliance(
  doctor: AssignedDoctor,
  doctorVisits: DailyActivity[],
  monthDisplay: string = 'August 2026',
  periodEndDate?: Date | null,
  previousVisits: DailyActivity[] = [],
  hasPreviousMonthHistory: boolean = false
): DoctorAnalysisRecord {
  const visitCount = doctorVisits.length;
  const visitDates: Date[] = [];
  const visitDatesFormatted: string[] = [];

  doctorVisits.forEach(v => {
    if (v.parsedDate) {
      visitDates.push(v.parsedDate);
      visitDatesFormatted.push(toCalendarDateStr(v.parsedDate, v.date));
    } else if (v.date) {
      visitDatesFormatted.push(v.date);
    }
  });

  // Sort formatted dates
  visitDatesFormatted.sort();

  const gapAnalysis = calculateVisitGaps(visitDates);
  let targetEval = calculateMonthlyTarget(doctor.category, visitCount);

  // Last visit date from current month
  const sortedDates = [...visitDates].sort((a, b) => a.getTime() - b.getTime());
  const lastCurrDateObj = sortedDates.length > 0 ? sortedDates[sortedDates.length - 1] : null;
  const lastCurrDateStr = visitDatesFormatted.length > 0
    ? visitDatesFormatted[visitDatesFormatted.length - 1]
    : (lastCurrDateObj ? toCalendarDateStr(lastCurrDateObj) : null);

  let lastVisitDate: string | null = lastCurrDateStr;
  let lastVisitFromPreviousMonth = false;
  let daysSinceLastVisit: number | null =
    lastCurrDateObj && periodEndDate
      ? calendarDaysBetween(lastCurrDateObj, periodEndDate, lastCurrDateStr || undefined)
      : null;

  let spacingEval = calculateSpacingStatus(
    doctor.category,
    visitCount,
    gapAnalysis.gaps,
    lastCurrDateObj,
    periodEndDate
  );

  let overallStatus = calculateOverallStatus(
    doctor.category,
    targetEval.targetStatus,
    spacingEval.spacingStatus
  );

  let coverageStatus: 'Covered' | 'Pending' = visitCount > 0 ? 'Covered' : 'Pending';
  let frequencyStatus: DoctorComplianceStatus;
  let complianceRemarks = '';

  if (doctor.category === 'A') {
    if (targetEval.targetStatus === 'Achieved') {
      frequencyStatus = 'Target Met';
      complianceRemarks = spacingEval.spacingStatus === 'Spacing Violation'
        ? `Target achieved (2/2) but spacing violated (${gapAnalysis.formatted})`
        : `Target achieved (2/2) with compliant spacing (${gapAnalysis.formatted})`;
    } else if (visitCount === 1) {
      frequencyStatus = 'Frequency Short';
      complianceRemarks = '1/2 visits completed (Pending 1 visit per 15-day rule)';
    } else {
      frequencyStatus = 'Pending';
      complianceRemarks = 'Pending (0/2 visits completed)';
    }
  } else if (doctor.category === 'B') {
    if (visitCount === 0) {
      frequencyStatus = 'Pending';
      complianceRemarks = 'Pending (0/1 visits completed)';
    } else if (visitCount === 1) {
      frequencyStatus = 'Target Met';
      complianceRemarks = 'Target achieved (1/1 visit completed)';
    } else {
      if (spacingEval.hasPrematureRepeat) {
        frequencyStatus = 'Premature Repeat';
        complianceRemarks = `Target achieved (${visitCount} visits) with premature repeat (${gapAnalysis.minGap}d vs 30d norm)`;
      } else {
        frequencyStatus = 'Target Met';
        complianceRemarks = `Target achieved (${visitCount} visits, compliant spacing)`;
      }
    }
  } else {
    // C-Class: 45-Day Rotational Coverage
    if (hasPreviousMonthHistory) {
      // Collect previous month visit dates for true 45-day rolling lookback
      const prevPairs: { date: Date; str: string }[] = [];
      previousVisits.forEach(v => {
        if (v.parsedDate) {
          prevPairs.push({ date: v.parsedDate, str: toCalendarDateStr(v.parsedDate, v.date) });
        } else if (v.date && /^\d{4}-\d{2}-\d{2}$/.test(v.date)) {
          const [y, m, d] = v.date.split('-').map(Number);
          prevPairs.push({ date: new Date(y, m - 1, d), str: v.date });
        }
      });
      prevPairs.sort((a, b) => a.str.localeCompare(b.str));
      const latestPrev = prevPairs.length > 0 ? prevPairs[prevPairs.length - 1] : null;

      if (visitCount > 0) {
        // Visited in current month -> Rotation Compliant as of period end
        coverageStatus = 'Covered';
        frequencyStatus = 'Covered';
        targetEval = { requiredVisits: 0, targetStatus: 'Achieved' };
        spacingEval = { spacingStatus: 'Rotation Compliant', overdueDays: 0, hasPrematureRepeat: false };
        overallStatus = 'ROTATION COMPLIANT';

        if (latestPrev && lastCurrDateObj) {
          const firstCurrDateObj = sortedDates[0];
          const firstCurrStr = visitDatesFormatted[0];
          const gapFromPrev = calendarDaysBetween(latestPrev.date, firstCurrDateObj, latestPrev.str, firstCurrStr);
          complianceRemarks = gapFromPrev > 45
            ? `Visited in ${monthDisplay} (${visitCount} visit${visitCount > 1 ? 's' : ''}; ${gapFromPrev}d gap from prior visit on ${latestPrev.str})`
            : `Rotational coverage compliant (${visitCount} visit${visitCount > 1 ? 's' : ''} in ${monthDisplay}; prior visit ${latestPrev.str})`;
        } else {
          complianceRemarks = `Rotational coverage compliant (${visitCount} visit${visitCount > 1 ? 's' : ''} in ${monthDisplay})`;
        }
      } else if (latestPrev) {
        // 0 visits in current month, but visited in previous month -> check 45-day window relative to periodEndDate
        lastVisitDate = latestPrev.str;
        lastVisitFromPreviousMonth = true;
        const diffDays = periodEndDate
          ? calendarDaysBetween(latestPrev.date, periodEndDate, latestPrev.str)
          : null;
        daysSinceLastVisit = diffDays;

        if (diffDays !== null && diffDays <= 45) {
          coverageStatus = 'Covered';
          frequencyStatus = 'Covered';
          targetEval = { requiredVisits: 0, targetStatus: 'Achieved' };
          spacingEval = { spacingStatus: 'Rotation Compliant', overdueDays: 0, hasPrematureRepeat: false };
          overallStatus = 'ROTATION COMPLIANT';
          complianceRemarks = `Within 45-day cycle (Last visited ${latestPrev.str}, ${diffDays}d as of month end)`;
        } else {
          const overdue = diffDays !== null ? diffDays - 45 : null;
          coverageStatus = 'Pending';
          frequencyStatus = 'Current Month Not Covered';
          targetEval = { requiredVisits: 0, targetStatus: 'Pending' };
          spacingEval = { spacingStatus: 'Overdue', overdueDays: overdue, hasPrematureRepeat: false };
          overallStatus = 'OVERDUE';
          complianceRemarks = overdue !== null
            ? `Overdue by ${overdue} days (${diffDays}d since ${latestPrev.str} vs 45d norm)`
            : `Overdue beyond 45-day cycle (Last visited ${latestPrev.str})`;
        }
      } else {
        // 0 visits across BOTH previous and current month
        coverageStatus = 'Pending';
        frequencyStatus = 'Current Month Not Covered';
        targetEval = { requiredVisits: 0, targetStatus: 'Pending' };
        spacingEval = { spacingStatus: 'Overdue', overdueDays: null, hasPrematureRepeat: false };
        overallStatus = 'OVERDUE';
        daysSinceLastVisit = null;
        complianceRemarks = 'Overdue: 0 visits across previous & current months (>45-day rotational limit)';
      }
    } else {
      // Single-month only (no previous month history provided)
      if (visitCount > 0) {
        frequencyStatus = 'Covered';
        complianceRemarks = spacingEval.spacingStatus === 'Overdue'
          ? `Covered (${visitCount} visit${visitCount > 1 ? 's' : ''}), but ${spacingEval.overdueDays} days overdue`
          : `Rotational coverage compliant (${visitCount} visit${visitCount > 1 ? 's' : ''})`;
      } else {
        frequencyStatus = 'Current Month Not Covered';
        complianceRemarks = 'Not visited in current month (45-day cycle — upload previous month to verify overdue status)';
      }
    }
  }

  return {
    doctor,
    month: monthDisplay,
    requiredVisits: targetEval.requiredVisits,
    actualVisits: visitCount,
    visitCount,
    visits: doctorVisits,
    visitDatesFormatted,
    gaps: gapAnalysis.gaps,
    gapDetails: gapAnalysis.gapDetails,
    avgGap: gapAnalysis.avgGap,
    minGap: gapAnalysis.minGap,
    maxGap: gapAnalysis.maxGap,
    gapSummaryFormatted: gapAnalysis.formatted,
    targetStatus: targetEval.targetStatus,
    spacingStatus: spacingEval.spacingStatus,
    overallStatus,
    lastVisitDate,
    overdueDays: spacingEval.overdueDays,
    daysSinceLastVisit,
    lastVisitFromPreviousMonth,
    coverageStatus,
    frequencyStatus,
    hasPrematureRepeat: spacingEval.hasPrematureRepeat,
    complianceRemarks,
  };
}

/**
 * Builds the month compliance record for a doctor within a specific calendar month
 */
export function evaluateDoctorMonthRecord(
  doctor: AssignedDoctor,
  monthVisits: DailyActivity[],
  monthKey: string,
  monthName: string,
  year: number
): MonthComplianceRecord {
  const monthDisplay = `${monthName} ${year}`;
  const evalRecord = evaluateDoctorCompliance(doctor, monthVisits, monthDisplay);
  const required = doctor.category === 'C' ? 0 : evalRecord.requiredVisits;
  const actual = evalRecord.actualVisits;

  // Build cell display: e.g. "2/2 ✓", "1/2 🔴", "0/1 🔴", "2/1 🟡"
  let symbol = '✓';
  let hasViolation = false;

  if (doctor.category === 'C') {
    symbol = actual > 0 ? '✓' : '—';
  } else if (evalRecord.targetStatus === 'Pending') {
    symbol = 'P';
    hasViolation = true;
  } else if (evalRecord.spacingStatus === 'Spacing Violation') {
    symbol = '✓';
    hasViolation = true;
  }

  const cellDisplay = doctor.category === 'C'
    ? (actual > 0 ? `${actual} ✓` : `—`)
    : `${actual}/${required} ${symbol}`;

  return {
    monthKey,
    monthName,
    monthDisplay,
    year,
    requiredVisits: required,
    actualVisits: actual,
    visitDates: evalRecord.visitDatesFormatted,
    gaps: evalRecord.gaps,
    targetStatus: evalRecord.targetStatus,
    spacingStatus: evalRecord.spacingStatus,
    overallStatus: evalRecord.overallStatus,
    cellDisplay,
    hasViolation,
  };
}

/**
 * Calculates six-month matrix analysis across multiple calendar months
 */
export function calculateSixMonthDoctorMatrix(
  assignedDoctors: AssignedDoctor[],
  monthlyActivitiesMap: Map<string, NormalizedActivity[]>,
  monthKeys: { key: string; name: string; year: number }[]
): SixMonthDoctorRecord[] {
  // Sort monthKeys chronologically
  const sortedMonths = [...monthKeys].sort((a, b) => a.key.localeCompare(b.key));

  return assignedDoctors.map(doctor => {
    const monthlyRecords: Record<string, MonthComplianceRecord> = {};
    let totalVisits = 0;
    let monthsAchieved = 0;
    let monthsPending = 0;
    let spacingViolations = 0;
    const allVisitDates: string[] = [];

    sortedMonths.forEach(m => {
      const monthActs = monthlyActivitiesMap.get(m.key) || [];
      // Filter activities for this doctor
      const docVisits = monthActs.filter(act => {
        // We match by docId if populated or name
        return (act as any).matchedDoctorId === doctor.id;
      });

      const mRecord = evaluateDoctorMonthRecord(doctor, docVisits, m.key, m.name, m.year);
      monthlyRecords[m.key] = mRecord;

      totalVisits += mRecord.actualVisits;
      if (doctor.category === 'C') {
        if (mRecord.actualVisits > 0) {
          monthsAchieved++;
        }
      } else {
        if (mRecord.targetStatus === 'Achieved') {
          monthsAchieved++;
        } else {
          monthsPending++;
        }
      }

      if (mRecord.spacingStatus === 'Spacing Violation') {
        spacingViolations++;
      }

      allVisitDates.push(...mRecord.visitDates);
    });

    const numMonths = sortedMonths.length;
    let requiredVisits = 0;
    if (doctor.category === 'A') {
      requiredVisits = numMonths * 2;
    } else if (doctor.category === 'B') {
      requiredVisits = numMonths * 1;
    } else {
      // C-Class 45-day rotation: rotational coverage, not fixed monthly target
      requiredVisits = 0;
    }

    const visitShortfall = Math.max(0, requiredVisits - totalVisits);
    const visitSurplus = Math.max(0, totalVisits - requiredVisits);

    // Section 12: Overall Status: Fully Compliant, Partially Compliant, Pending
    let overallEvaluation: 'Fully Compliant' | 'Partially Compliant' | 'Pending' = 'Fully Compliant';
    if (doctor.category === 'C') {
      overallEvaluation = totalVisits > 0 ? 'Fully Compliant' : 'Pending';
    } else {
      if (monthsPending === 0) {
        overallEvaluation = 'Fully Compliant';
      } else if (totalVisits > 0) {
        overallEvaluation = 'Partially Compliant';
      } else {
        overallEvaluation = 'Pending';
      }
    }

    allVisitDates.sort();
    const lastVisitDate = allVisitDates.length > 0 ? allVisitDates[allVisitDates.length - 1] : null;

    let overdueDays: number | null = null;
    if (doctor.category === 'C') {
      if (!lastVisitDate) {
        overdueDays = null;
      } else {
        const lastD = new Date(lastVisitDate);
        const now = new Date();
        const diff = Math.round((now.getTime() - lastD.getTime()) / (1000 * 60 * 60 * 24));
        if (diff > 45) {
          overdueDays = diff - 45;
        }
      }
    }

    return {
      doctor,
      monthlyRecords,
      requiredVisits,
      totalVisits,
      visitShortfall,
      visitSurplus,
      monthsAchieved,
      monthsPending,
      spacingViolations,
      overallEvaluation,
      lastVisitDate,
      overdueDays,
    };
  });
}
