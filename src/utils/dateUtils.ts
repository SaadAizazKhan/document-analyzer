/**
 * Converts Excel serial date or string date to JS Date and formatted string (YYYY-MM-DD)
 */
export function parseExcelDate(val: any): { date: Date | null; dateStr: string } {
  if (val === undefined || val === null || val === '') {
    return { date: null, dateStr: '' };
  }

  // 1. Handle number or 5-digit numeric string (Excel serial date)
  let numVal: number = NaN;
  if (typeof val === 'number') {
    numVal = val;
  } else if (typeof val === 'string' && /^\d{5}$/.test(val.trim())) {
    numVal = Number(val.trim());
  }

  if (!isNaN(numVal) && numVal > 30000 && numVal < 60000) {
    // Excel base date: 1899-12-30 (handling the 1900 leap year bug)
    // 25569 is the number of days between 1899-12-30 and 1970-01-01
    const msSinceEpoch = Math.round((numVal - 25569) * 86400 * 1000);
    const date = new Date(msSinceEpoch);

    const yyyy = date.getUTCFullYear();
    const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(date.getUTCDate()).padStart(2, '0');

    return {
      date: new Date(yyyy, date.getUTCMonth(), date.getUTCDate()),
      dateStr: `${yyyy}-${mm}-${dd}`,
    };
  }

  // 2. Handle Date object
  if (val instanceof Date) {
    const yyyy = val.getFullYear();
    const mm = String(val.getMonth() + 1).padStart(2, '0');
    const dd = String(val.getDate()).padStart(2, '0');
    return { date: val, dateStr: `${yyyy}-${mm}-${dd}` };
  }

  // 3. Handle string dates
  const str = String(val).trim();

  // If string contains non-date words (e.g. "Meeting -1", "Office", "Admin"), do NOT parse
  if (/\b(meeting|admin|office|purchase|holiday|sunday|review|cme)\b/i.test(str)) {
    return { date: null, dateStr: str };
  }

  // Check standard formatted date strings: YYYY-MM-DD or DD/MM/YYYY or MM/DD/YYYY
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = parseInt(isoMatch[2], 10);
    const d = parseInt(isoMatch[3], 10);
    const date = new Date(y, m - 1, d);
    return { date, dateStr: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
  }

  const slashMatch = str.match(/^(\d{1,2})[-/._\s]+(\d{1,2})[-/._\s]+(\d{2,4})$/);
  if (slashMatch) {
    const p1 = parseInt(slashMatch[1], 10);
    const p2 = parseInt(slashMatch[2], 10);
    let y = parseInt(slashMatch[3], 10);
    if (y < 100) y += 2000;
    if (y === 2027) y = 2026;

    let d = p1;
    let m = p2;

    if (p1 <= 12 && p2 > 12) {
      // Explicit MM/DD/YYYY (e.g. 05/24/2026 where day is 24)
      m = p1;
      d = p2;
    } else {
      // Standard Indian pharma format: DD/MM/YYYY (e.g. 01/04/2026 or 12/09/2026)
      d = p1;
      m = p2;
    }

    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const date = new Date(y, m - 1, d);
      return { date, dateStr: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
    }
  }

  // Handle typo strings like "4/42026" (missing slash before year) or "28/5/52026" (extra digit before year)
  const typoSlashMatch = str.match(/^(\d{1,2})[-/._\s]+(\d{1,2})[-/._\s]*\d?(202[67])$/);
  if (typoSlashMatch) {
    const d = parseInt(typoSlashMatch[1], 10);
    const m = parseInt(typoSlashMatch[2], 10);
    const y = 2026;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const date = new Date(y, m - 1, d);
      return { date, dateStr: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
    }
  }

  // Handle typo strings like "10-06026" or "14-06026" (missing hyphen between month and year)
  const fusedMatch = str.match(/^(\d{1,2})[-/._\s]+0?([1-9]|1[0-2])0?(20?26|026|226)$/);
  if (fusedMatch) {
    const d = parseInt(fusedMatch[1], 10);
    const m = parseInt(fusedMatch[2], 10);
    const y = 2026;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const date = new Date(y, m - 1, d);
      return { date, dateStr: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
    }
  }

  // Handle typo year like "28-06-226" or "28-06-026"
  const typoYearMatch = str.match(/^(\d{1,2})[-/._\s]+(\d{1,2})[-/._\s]+(226|026)$/);
  if (typoYearMatch) {
    const d = parseInt(typoYearMatch[1], 10);
    const m = parseInt(typoYearMatch[2], 10);
    const y = 2026;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const date = new Date(y, m - 1, d);
      return { date, dateStr: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
    }
  }

  const parsedTimestamp = Date.parse(str);
  if (!isNaN(parsedTimestamp)) {
    const date = new Date(parsedTimestamp);
    if (date.getFullYear() >= 2020 && date.getFullYear() <= 2035) {
      const yyyy = date.getFullYear();
      const mm = String(date.getMonth() + 1).padStart(2, '0');
      const dd = String(date.getDate()).padStart(2, '0');
      return { date, dateStr: `${yyyy}-${mm}-${dd}` };
    }
  }

  return { date: null, dateStr: str };
}
