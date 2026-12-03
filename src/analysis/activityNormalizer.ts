import { ActivityType, NormalizedActivity } from '../types/analyzer';
import { parseExcelDate } from '../utils/dateUtils';

/**
 * Splits customer cell text containing multiple doctors into individual names
 */
export function splitMultipleDoctors(text: string): string[] {
  if (!text || !text.trim()) return [];

  let trimmed = text.trim();

  // Normalize typo '!.' or '1 ' to '1. '
  trimmed = trimmed.replace(/^!\.\s*/, '1. ');

  // Split multiple doctor mentions concatenated without commas like "Dr. Jainendra Jain Dr. Omeshwar"
  trimmed = trimmed.replace(/(?<=[a-zA-Z\)])\s+(?=(?:DR\.?|DOCTOR)\b)/gi, ', ');

  // If text contains numbered markers like "1. Name 2. Name" or "1.Name 2.Name" or "1) Name 2) Name"
  if (/(?:^|\s|\))\d+[\.\)]\s*/i.test(trimmed)) {
    // Split by numbered list delimiters (e.g., " 2. ", " 3. ", "2.", "3.")
    const parts = trimmed.split(/(?:^|\s+)\d+[\.\)]\s*|(?<=[^\d\s])\s*\d+[\.\)]\s*/).filter(Boolean);
    if (parts.length > 0) {
      const results: string[] = [];
      for (const part of parts) {
        // Also split by commas/and/& within numbered sections if present
        const sub = part.split(/[,;&]|\band\b|\+/i);
        for (const s of sub) {
          const clean = s.trim().replace(/^[-–—\d\.\)!]\s*/, '').trim();
          if (clean.length > 1) results.push(clean);
        }
      }
      if (results.length > 0) return results;
    }
  }

  // Standard delimiters: commas, semicolons, '&', 'and', '+'
  const parts = trimmed.split(/[,;&]|\band\b|\+/i);

  const results: string[] = [];
  for (const part of parts) {
    const clean = part.trim().replace(/^[-–—\d\.\)!]\s*/, '').trim();
    if (clean.length > 1) {
      results.push(clean);
    }
  }

  return results.length > 0 ? results : [trimmed.replace(/^[-–—\d\.\)!]\s*/, '').trim()];
}

/**
 * Determines whether a given text represents a non-doctor activity
 */
export function classifyActivityType(customerText: string, hospitalText?: string, productText?: string): ActivityType {
  const trimmedCust = customerText ? customerText.trim() : '';
  const customerParts = splitMultipleDoctors(trimmedCust);

  // If there are multiple entries and at least one is a potential doctor candidate,
  // keep row as DOCTOR_VISIT so candidate-level evaluation processes each entity
  if (customerParts.length > 1) {
    const hasDoctorCandidate = customerParts.some(p => {
      const lowerP = p.toLowerCase().trim();
      return !/^(office|admin|tender|meeting|cme|conference|transit|travel|xx|nil|na|tne|coffee)$/i.test(lowerP) && p.length > 2;
    });
    if (hasDoctorCandidate) {
      return 'DOCTOR_VISIT';
    }
  }

  const combined = `${customerText} ${hospitalText || ''} ${productText || ''}`.toLowerCase();

  if (/\b(office|tne and coffee|coffee)\b/i.test(combined)) return 'OFFICE';
  if (/\b(admin|addmin|tender|payment)\b/i.test(combined)) return 'ADMIN';
  if (/\b(purchase)\b/i.test(combined)) return 'PURCHASE';
  if (/\b(ot incharge|ot activity|ot)\b/i.test(combined)) return 'OT_ACTIVITY';
  if (/\b(monthly meeting|review meeting|sales review|meeting)\b/i.test(combined) && !/\bdr\b/i.test(customerText)) return 'MEETING';
  if (/\b(cme)\b/i.test(combined)) return 'CME';
  if (/\b(conference)\b/i.test(combined)) return 'CONFERENCE';
  if (/\b(transit|travel)\b/i.test(combined)) return 'TRANSIT';
  if (/\b(apex meet|patient parameters|holiday|sunday|weekly off)\b/i.test(combined)) return 'OTHER';

  // If customer text contains doctor indicator or a person's name
  if (customerText && customerText.trim().length > 2) {
    return 'DOCTOR_VISIT';
  }

  return 'UNKNOWN';
}

/**
 * Extracts meeting number from text like "Meeting -1", "Meeting 2"
 */
function extractMeetingNumber(text: string): number | undefined {
  const match = text.match(/meeting\s*[-–—]?\s*(\d+)/i);
  return match ? parseInt(match[1], 10) : undefined;
}

/**
 * Normalizes raw sheet rows (handling Format A Flat, Format B Meetings, Format C Dr's Met, and any banner rows) into unified NormalizedActivity[]
 */
export function normalizeDailyActivities(
  rows: any[][],
  headers: string[],
  sourceFileName: string = 'Daily Report',
  startDataRowIndex: number = 1
): NormalizedActivity[] {
  if (!rows || rows.length === 0) return [];

  // If passed headers don't have doctor/customer column, scan first 15 rows to find the true header row
  let activeHeaders = headers;
  let dataStartRow = startDataRowIndex;

  const hasDocInPassed = headers.some(h => /customer|doctor|dr'?s?\s*met|physician|client/i.test(String(h || '')));
  if (!hasDocInPassed) {
    for (let r = 0; r < Math.min(15, rows.length); r++) {
      const candidateRow = (rows[r] || []).map((h: any) => String(h || '').trim());
      const hasDoc = candidateRow.some(h => /customer|doctor|dr'?s?\s*met|physician|client/i.test(h));
      const hasDateOrCity = candidateRow.some(h => /date|month|town|city|station|hospital/i.test(h));
      if (hasDoc || (hasDateOrCity && candidateRow.filter(Boolean).length >= 4)) {
        activeHeaders = candidateRow;
        dataStartRow = r + 1;
        break;
      }
    }
  }

  // Map header column indices with expanded synonyms
  let colDate = -1;
  let colDay = -1;
  let colCity = -1;
  let colJoint = -1;
  let colCustomer = -1;
  let colHospital = -1;
  let colProduct = -1;
  let colOutcome = -1;
  let colRemarks = -1;
  let colSupport = -1;
  let colCampaign = -1;

  activeHeaders.forEach((h, idx) => {
    const lower = String(h || '').trim().toLowerCase();
    if ((/month|date|call\s*date|visit\s*date/i.test(lower) || idx === 0) && colDate === -1) colDate = idx;
    else if (/^(day|weekday)$/i.test(lower)) colDay = idx;
    else if (/^(city|town|station|hq|headquarter|location|place|territory|area)$/i.test(lower)) colCity = idx;
    else if (/joint|accompanied|worked\s*with|manager/i.test(lower)) colJoint = idx;
    else if (/name(\s+of)?(\s+the)?\s*customer|doctor|dr'?s?\s*met|customer\s*name|client|contact|physician|^dr\b|consultant/i.test(lower)) colCustomer = idx;
    else if (/hospital|clinic|institution|workplace|dispensary|nursing\s*home/i.test(lower)) colHospital = idx;
    else if (/product|product\s*discussed|brand|brand\s*discussed|item/i.test(lower) && colProduct === -1) colProduct = idx;
    else if (/outcome|mktg\s*commitment|marketing\s*commitment|commitment|call\s*objective|feedback|status/i.test(lower)) colOutcome = idx;
    else if (/remark|other\s*commitment|notes?|comments?/i.test(lower)) colRemarks = idx;
    else if (/support|next\s*visit\s*objective|objective|action\s*plan/i.test(lower) && colSupport === -1) colSupport = idx;
    else if (/campaign/i.test(lower)) colCampaign = idx;
  });

  // Fallback if colCustomer not matched
  if (colCustomer === -1) {
    colCustomer = activeHeaders.findIndex((_, idx) => idx === 4);
  }
  if (colHospital === -1) {
    colHospital = activeHeaders.findIndex((_, idx) => idx === 5);
  }

  const activities: NormalizedActivity[] = [];

  // Propagation trackers
  let currentDate: string = '';
  let currentParsedDate: Date | null = null;
  let currentDay: string = '';
  let currentCity: string = '';
  let currentJoint: string = '';

  // Detect target month from file or sheet name (1=Jan..12=Dec)
  const combinedName = sourceFileName.toLowerCase();
  let targetMonthNum = -1;
  const isMultiMonthName = /(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec).*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(combinedName) ||
    /quarter|half|annual|multi|tracker/i.test(combinedName);

  if (!isMultiMonthName) {
    if (/\bjan(?:uary)?\b/i.test(combinedName)) targetMonthNum = 1;
    else if (/\bfeb(?:ruary)?\b/i.test(combinedName)) targetMonthNum = 2;
    else if (/\bmar(?:ch)?\b/i.test(combinedName)) targetMonthNum = 3;
    else if (/\bapr(?:il)?\b/i.test(combinedName)) targetMonthNum = 4;
    else if (/\bmay\b/i.test(combinedName)) targetMonthNum = 5;
    else if (/\bjun(?:e)?\b/i.test(combinedName)) targetMonthNum = 6;
    else if (/\bjul(?:y)?\b/i.test(combinedName)) targetMonthNum = 7;
    else if (/\baug(?:ust)?\b/i.test(combinedName)) targetMonthNum = 8;
    else if (/\bsep(?:t(?:ember)?)?\b/i.test(combinedName)) targetMonthNum = 9;
    else if (/\boct(?:ober)?\b/i.test(combinedName)) targetMonthNum = 10;
    else if (/\bnov(?:ember)?\b/i.test(combinedName)) targetMonthNum = 11;
    else if (/\bdec(?:ember)?\b/i.test(combinedName)) targetMonthNum = 12;
  }

  // Pre-scan rows for month transition headers and unambiguous dates (day > 12)
  // This catches mixed-format sheets like Shantanu's (e.g., 2026-01-10..2026-12-10 followed by 13-10-2026..31-10-2026)
  let hasMonthTransitionHeaders = false;
  const unambiguousMonths = new Set<number>();
  for (let r = dataStartRow; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length === 0) continue;
    const cell0 = row[colDate !== -1 ? colDate : 0];
    const cell0Str = cell0 !== undefined && cell0 !== null ? String(cell0).trim() : '';
    if (!cell0Str && row[1] === undefined) continue;

    if (/^(?:month[:\s]*)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s*\d{2,4})?$/i.test(cell0Str)) {
      hasMonthTransitionHeaders = true;
      continue;
    }

    const probeVal = cell0Str ? cell0 : row[1];
    const parsedProbe = parseExcelDate(probeVal);
    if (parsedProbe.date && parsedProbe.date.getDate() > 12) {
      unambiguousMonths.add(parsedProbe.date.getMonth() + 1);
    }
  }

  if (targetMonthNum === -1 && !hasMonthTransitionHeaders && unambiguousMonths.size === 1) {
    targetMonthNum = Array.from(unambiguousMonths)[0];
  }

  let activeSequentialMonth: number = targetMonthNum !== -1 ? targetMonthNum : 4;

  for (let r = dataStartRow; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length === 0) continue;

    const cell0 = row[colDate !== -1 ? colDate : 0];
    const cell0Str = cell0 !== undefined && cell0 !== null ? String(cell0).trim() : '';

    const isMeetingRow = /meeting\s*[-–—]?\s*\d+/i.test(cell0Str);

    // 1. Check if cell0 or row represents a month transition/header in a multi-month sheet (e.g. 'April', 'May', 'June', etc.)
    const monthHeaderMatch = cell0Str.match(/^(?:month[:\s]*)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s*\d{2,4})?$/i);
    if (monthHeaderMatch) {
      const mStr = monthHeaderMatch[1].toLowerCase();
      if (/jan/i.test(mStr)) activeSequentialMonth = 1;
      else if (/feb/i.test(mStr)) activeSequentialMonth = 2;
      else if (/mar/i.test(mStr)) activeSequentialMonth = 3;
      else if (/apr/i.test(mStr)) activeSequentialMonth = 4;
      else if (/may/i.test(mStr)) activeSequentialMonth = 5;
      else if (/jun/i.test(mStr)) activeSequentialMonth = 6;
      else if (/jul/i.test(mStr)) activeSequentialMonth = 7;
      else if (/aug/i.test(mStr)) activeSequentialMonth = 8;
      else if (/sep/i.test(mStr)) activeSequentialMonth = 9;
      else if (/oct/i.test(mStr)) activeSequentialMonth = 10;
      else if (/nov/i.test(mStr)) activeSequentialMonth = 11;
      else if (/dec/i.test(mStr)) activeSequentialMonth = 12;

      // Reset propagation trackers for new month
      currentDate = '';
      currentParsedDate = null;
      currentDay = '';
      currentCity = '';
      currentJoint = '';
      continue;
    }

    // 2. Skip embedded/repeated table headers (e.g. 'Name of the customer / Admin/others', 'Hospital Name', etc.)
    const checkCust = colCustomer !== -1 && row[colCustomer] ? String(row[colCustomer]).trim().toLowerCase() : '';
    if (checkCust.includes('name of the customer') || checkCust.includes('customer / admin') || checkCust.includes("dr's met")) {
      continue;
    }

    // Check if cell0 is a date (or row[1] if cell0 is blank)
    const rawDateVal = cell0;
    let { date, dateStr } = parseExcelDate(rawDateVal);
    let dateColUsed = colDate !== -1 ? colDate : 0;

    if (date === null && !isMeetingRow && row[1] !== undefined && row[1] !== null) {
      const parsed1 = parseExcelDate(row[1]);
      if (parsed1.date !== null) {
        date = parsed1.date;
        dateStr = parsed1.dateStr;
        dateColUsed = 1;
      }
    }

    const hasValidDateInCell0 = date !== null && !isMeetingRow;

    if (hasValidDateInCell0) {
      let finalDate = date;
      let finalDateStr = dateStr;

      // Clamp year 2025 to 2026 if file context is 2026 (e.g. June 26 file with single typo 2025-06-04)
      if (finalDate && finalDate.getFullYear() === 2025 && /26|2026/i.test(sourceFileName)) {
        finalDate = new Date(2026, finalDate.getMonth(), finalDate.getDate());
        finalDateStr = `2026-${String(finalDate.getMonth() + 1).padStart(2, '0')}-${String(finalDate.getDate()).padStart(2, '0')}`;
      }

      // Check if Date object represents a 1st-of-month marker in multi-month sheets (e.g. 2001-05-01, 2001-06-01, 2026-04-01)
      if (targetMonthNum === -1 && finalDate && finalDate.getDate() === 1 && finalDate.getMonth() + 1 >= 1 && finalDate.getMonth() + 1 <= 12) {
        activeSequentialMonth = finalDate.getMonth() + 1;
        finalDate = new Date(2026, activeSequentialMonth - 1, 1);
        finalDateStr = `2026-${String(activeSequentialMonth).padStart(2, '0')}-01`;
      }

      // Handle Excel US locale date inversion / YYYY-DD-MM across multi-month and single-month sheets:
      // In Indian pharma reports, days 1-12 entered as DD/M/YYYY are often stored/parsed as YYYY-DD-MM or MM/DD/YYYY
      if (finalDate && finalDate.getFullYear() >= 2020) {
        const yr = finalDate.getFullYear();
        const dNum = finalDate.getDate();
        const mNum = finalDate.getMonth() + 1;

        if (targetMonthNum !== -1) {
          // Single-month sheet: fix inverted day/month (e.g. 2026-01-10 when targetMonthNum=10 -> 2026-10-01)
          if (dNum === targetMonthNum && mNum <= 12 && mNum !== targetMonthNum) {
            finalDate = new Date(yr, targetMonthNum - 1, mNum);
            finalDateStr = `${yr}-${String(targetMonthNum).padStart(2, '0')}-${String(mNum).padStart(2, '0')}`;
          } else if (mNum !== targetMonthNum && dNum <= 31) {
            finalDate = new Date(yr, targetMonthNum - 1, dNum);
            finalDateStr = `${yr}-${String(targetMonthNum).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`;
          }
        } else {
          // Multi-month sheet sequential tracking
          if (mNum === activeSequentialMonth) {
            // Date is already in the active sequential month - keep as is
          } else if (dNum === activeSequentialMonth && mNum <= 12 && mNum !== activeSequentialMonth) {
            // Excel US date inversion (e.g. July 10 entered as 10/07 parsed as Oct 7 with mNum=10, dNum=7)
            finalDate = new Date(yr, activeSequentialMonth - 1, mNum);
            finalDateStr = `${yr}-${String(activeSequentialMonth).padStart(2, '0')}-${String(mNum).padStart(2, '0')}`;
          } else if (dNum >= 4 && dNum <= 12 && dNum >= activeSequentialMonth && mNum <= 12 && mNum < activeSequentialMonth) {
            activeSequentialMonth = dNum;
            finalDate = new Date(yr, activeSequentialMonth - 1, mNum);
            finalDateStr = `${yr}-${String(activeSequentialMonth).padStart(2, '0')}-${String(mNum).padStart(2, '0')}`;
          } else if (mNum >= 1 && mNum <= 12) {
            activeSequentialMonth = mNum;
          }
        }
      }

      currentDate = finalDateStr;
      currentParsedDate = finalDate;
      if (dateColUsed === 1 && row[2]) {
        currentDay = String(row[2]).trim();
        if (row[3]) currentCity = String(row[3]).trim();
      } else {
        if (colDay !== -1 && row[colDay]) currentDay = String(row[colDay]).trim();
        if (colCity !== -1 && row[colCity]) currentCity = String(row[colCity]).trim();
      }
      if (colJoint !== -1 && row[colJoint]) currentJoint = String(row[colJoint]).trim();
    } else if (cell0Str && !isMeetingRow) {
      // Check if cell0 is a numeric day number (1, 2, ... 31) in a multi-month sheet
      const numDayMatch = cell0Str.match(/^(\d{1,2})$/);
      if (numDayMatch) {
        const dayNum = parseInt(numDayMatch[1], 10);
        if (dayNum >= 1 && dayNum <= 31) {
          const finalDate = new Date(2026, activeSequentialMonth - 1, dayNum);
          const finalDateStr = `2026-${String(activeSequentialMonth).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
          currentDate = finalDateStr;
          currentParsedDate = finalDate;
          if (colDay !== -1 && row[colDay]) currentDay = String(row[colDay]).trim();
          if (colCity !== -1 && row[colCity]) currentCity = String(row[colCity]).trim();
          if (colJoint !== -1 && row[colJoint]) currentJoint = String(row[colJoint]).trim();
        }
      }
    }

    // Update propagation trackers whenever row provides a non-empty value
    if (colCity !== -1 && row[colCity]) currentCity = String(row[colCity]).trim();
    if (colDay !== -1 && row[colDay]) currentDay = String(row[colDay]).trim();
    if (colJoint !== -1 && row[colJoint]) currentJoint = String(row[colJoint]).trim();

    // Row-level overrides
    const rowCity = colCity !== -1 && row[colCity] ? String(row[colCity]).trim() : currentCity;
    const rowDay = colDay !== -1 && row[colDay] ? String(row[colDay]).trim() : currentDay;
    const rowJoint = colJoint !== -1 && row[colJoint] ? String(row[colJoint]).trim() : currentJoint;

    const rawCustomer = colCustomer !== -1 && row[colCustomer] !== undefined && row[colCustomer] !== null
      ? String(row[colCustomer]).trim()
      : '';
    const rawHospital = colHospital !== -1 && row[colHospital] !== undefined && row[colHospital] !== null
      ? String(row[colHospital]).trim()
      : '';
    const rawProduct = colProduct !== -1 && row[colProduct] !== undefined && row[colProduct] !== null
      ? String(row[colProduct]).trim()
      : '';
    const rawOutcome = colOutcome !== -1 && row[colOutcome] !== undefined && row[colOutcome] !== null
      ? String(row[colOutcome]).trim()
      : '';
    const rawRemarks = colRemarks !== -1 && row[colRemarks] !== undefined && row[colRemarks] !== null
      ? String(row[colRemarks]).trim()
      : '';
    const rawSupport = colSupport !== -1 && row[colSupport] !== undefined && row[colSupport] !== null
      ? String(row[colSupport]).trim()
      : '';
    const rawCampaign = colCampaign !== -1 && row[colCampaign] !== undefined && row[colCampaign] !== null
      ? String(row[colCampaign]).trim()
      : '';

    // Discard empty meeting slots (e.g. `["Meeting  -3"]` where customer, hospital, product, etc. are empty)
    if (!rawCustomer && !rawHospital && !rawProduct && !rawOutcome && !rawRemarks) {
      continue;
    }

    // Identify meeting number if Format B
    const meetingNumber = isMeetingRow ? extractMeetingNumber(cell0Str) : undefined;

    // Split multiple doctors in customer cell
    const customerNames = splitMultipleDoctors(rawCustomer);

    // Classify activity type
    const activityType = classifyActivityType(rawCustomer, rawHospital, rawProduct);

    activities.push({
      id: `act_${r}_${activities.length}`,
      date: currentDate || (dateStr || ''),
      parsedDate: currentParsedDate || date,
      day: rowDay,
      city: rowCity,
      meetingNumber,
      jointWorkingWith: rowJoint,
      originalCustomerText: rawCustomer,
      originalHospitalText: rawHospital,
      customerNames,
      hospital: rawHospital,
      product: rawProduct,
      outcome: rawOutcome,
      remarks: rawRemarks,
      supportRequired: rawSupport,
      campaignFeedback: rawCampaign,
      activityType,
      sourceFile: sourceFileName,
      sourceRowNumber: r + 1,
    });
  }

  return activities;
}
