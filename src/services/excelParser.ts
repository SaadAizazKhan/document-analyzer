import * as XLSX from 'xlsx';
import { AssignedDoctor, DoctorCategory, NormalizedActivity, ReportingPeriod } from '../types/analyzer';
import { normalizeDoctorName } from '../analysis/normalizeDoctorName';
import { normalizeDailyActivities } from '../analysis/activityNormalizer';

export interface ParseDoctorsResult {
  doctors: AssignedDoctor[];
  errors: string[];
  warnings: string[];
}

export interface ParseDailyReportResult {
  activities: NormalizedActivity[];
  detectedPeriod?: ReportingPeriod;
  errors: string[];
  warnings: string[];
}

export { parseExcelDate } from '../utils/dateUtils';

/**
 * Parses Master Assigned Doctors Excel
 */
export function parseAssignedDoctorsExcel(data: ArrayBuffer | Uint8Array | Buffer): ParseDoctorsResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const doctors: AssignedDoctor[] = [];

  try {
    const workbook = XLSX.read(data, { type: 'buffer' });
    if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
      return { doctors: [], errors: ['Excel file does not contain any sheets.'], warnings: [] };
    }

    // Find the sheet that looks like the master list
    let targetSheetName = workbook.SheetNames[0];
    let sheet = workbook.Sheets[targetSheetName];
    let headerRowIndex = 0;

    for (const name of workbook.SheetNames) {
      const s = workbook.Sheets[name];
      const rows = XLSX.utils.sheet_to_json(s, { header: 1 }) as any[][];
      if (rows && rows.length > 0) {
        for (let r = 0; r < Math.min(15, rows.length); r++) {
          const candidateRow = (rows[r] || []).map((h: any) => String(h || '').trim());
          const hasDoctor = candidateRow.some((h: any) => /doctor|name|surgeon|physician|consultant/i.test(h));
          const hasCategory = candidateRow.some((h: any) => /category|categrey|class|frequency|fov|f\/visit/i.test(h));
          if (hasDoctor && hasCategory) {
            targetSheetName = name;
            sheet = s;
            headerRowIndex = r;
            break;
          }
        }
      }
      if (headerRowIndex > 0) break;
    }

    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as any[][];
    if (rows.length === 0) {
      return { doctors: [], errors: ['Target sheet is empty.'], warnings: [] };
    }

    if (headerRowIndex === 0) {
      for (let r = 0; r < Math.min(15, rows.length); r++) {
        const candidateRow = (rows[r] || []).map((h: any) => String(h || '').trim());
        const hasDoctor = candidateRow.some((h: any) => /doctor|name|surgeon|physician|consultant/i.test(h));
        const hasCategory = candidateRow.some((h: any) => /category|categrey|class|frequency|fov|f\/visit/i.test(h));
        if (hasDoctor && hasCategory) {
          headerRowIndex = r;
          break;
        }
      }
    }

    const headers = (rows[headerRowIndex] || []).map((h: any) => String(h || '').trim());

    // Map column indices
    let colSr = -1;
    let colCity = -1;
    let colDoctor = -1;
    let colHospital = -1;
    let colCategory = -1;
    let colFOV = -1;

    const categoryCandidateCols: number[] = [];
    headers.forEach((h, idx) => {
      const lower = h.toLowerCase();
      if (/sr(\.|\s)?no/i.test(lower) || lower === 'sr') colSr = idx;
      else if (/city|location|hq/i.test(lower)) colCity = idx;
      else if (/name(\s+of)?(\s+the)?\s*doctor|doctor\s*name|surgeon|physician|consultant/i.test(lower)) colDoctor = idx;
      else if (/hospital/i.test(lower)) colHospital = idx;
      else if (/f\/visit|fov|frequency/i.test(lower)) colFOV = idx;
      if (/^(cat|category|categrey|class)$|categor|categrey|class|\bcat\b/i.test(lower.trim())) categoryCandidateCols.push(idx);
    });

    // Check candidate category columns to find the one containing 'A', 'B', 'C' (rather than 'MCL')
    if (categoryCandidateCols.length > 0) {
      let bestCatCol = categoryCandidateCols[0];
      for (const colIdx of categoryCandidateCols) {
        let abcCount = 0;
        for (let r = headerRowIndex + 1; r < Math.min(rows.length, headerRowIndex + 11); r++) {
          const val = String(rows[r]?.[colIdx] || '').trim().toUpperCase();
          if (['A', 'B', 'C'].includes(val)) abcCount++;
        }
        if (abcCount > 0) {
          bestCatCol = colIdx;
          break;
        }
      }
      colCategory = bestCatCol;
    }

    // If an explicit 'Class' column exists (containing A/B/C tier), prioritize it over a generic 'Category' column (which may contain 'MCL')
    const classColIdx = headers.findIndex(h => /^class$/i.test(h.trim()));
    if (classColIdx !== -1) {
      colCategory = classColIdx;
    }

    // If F/VISIT is present, only overwrite colCategory if FOV contains A/B/C or colCategory is missing/invalid
    if (colFOV !== -1 && rows[headerRowIndex + 1]) {
      const fovVal = String(rows[headerRowIndex + 1][colFOV] || '').trim().toUpperCase();
      const catVal = colCategory !== -1 ? String(rows[headerRowIndex + 1][colCategory] || '').trim().toUpperCase() : '';
      if (['A', 'B', 'C'].includes(fovVal) && !['A', 'B', 'C'].includes(catVal)) {
        colCategory = colFOV;
      }
    }
    if (colCategory === -1 && colFOV !== -1) {
      colCategory = colFOV;
    }

    // Fallbacks if doctor column name is just "NAME"
    if (colDoctor === -1) {
      colDoctor = headers.findIndex(h => /name/i.test(h) && !/hospital|joint/i.test(h));
    }

    if (colDoctor === -1) {
      errors.push('Unable to identify the Doctor Name column (Expected: "NAME OF THE DOCTOR"). Detected columns: ' + headers.join(', '));
    }
    if (colCategory === -1) {
      errors.push('Unable to identify the Category column (Expected: "Category"). Detected columns: ' + headers.join(', '));
    }

    if (errors.length > 0) {
      return { doctors: [], errors, warnings };
    }

    let currentSectionCity = '';

    // Parse records starting from row after header
    for (let r = headerRowIndex + 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row || row.length === 0) continue;

      // Check if this row is a city section banner (e.g. "JAIPUR", "JODHPUR", "UDAIPUR")
      const nonBlankCells = row.map(c => String(c || '').trim()).filter(Boolean);
      if (nonBlankCells.length === 1 && colCity === -1) {
        currentSectionCity = nonBlankCells[0];
        continue;
      }

      const rawDoctor = String(row[colDoctor] || '').trim();
      const rawCategory = String(row[colCategory] || '').trim().toUpperCase();

      if (!rawDoctor) continue;

      let category: DoctorCategory = 'B';
      if (rawCategory === 'A' || rawCategory === 'B' || rawCategory === 'C') {
        category = rawCategory as DoctorCategory;
      } else {
        warnings.push(`Row ${r + 1}: Doctor "${rawDoctor}" has invalid or missing Category "${rawCategory}". Defaulted to B.`);
      }

      const srNo = colSr !== -1 && row[colSr] !== undefined ? row[colSr] : r;
      const city = colCity !== -1 ? String(row[colCity] || '').trim() : currentSectionCity;
      const hospital = colHospital !== -1 ? String(row[colHospital] || '').trim() : '';

      doctors.push({
        id: `doc_${r}_${normalizeDoctorName(rawDoctor).replace(/\s+/g, '_')}`,
        srNo,
        city,
        rawName: rawDoctor,
        normalizedName: normalizeDoctorName(rawDoctor),
        hospital,
        category,
      });
    }

    if (doctors.length === 0) {
      errors.push('No valid doctor rows found in assigned doctor list.');
    }

  } catch (err: any) {
    errors.push(`Failed to parse Assigned Doctor Excel: ${err.message || String(err)}`);
  }

  return { doctors, errors, warnings };
}

/**
 * Parses Daily Field Report Excel supporting Format A (Flat) and Format B (Date Header + Meetings)
 */
export function parseDailyReportExcel(data: ArrayBuffer | Uint8Array | Buffer, fileName: string = 'Daily Report'): ParseDailyReportResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  let activities: NormalizedActivity[] = [];
  let detectedPeriod: ReportingPeriod | undefined;

  try {
    const workbook = XLSX.read(data, { type: 'buffer' });
    if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
      return { activities: [], errors: ['Excel file does not contain any sheets.'], warnings: [] };
    }

    // Scan all sheets to find candidate daily calling sheets (supporting multi-month workbooks like Suresh's)
    const candidateSheets: { sheetName: string; headerRowIndex: number; rows: any[][]; headers: string[] }[] = [];

    for (const name of workbook.SheetNames) {
      // Skip non-activity summary grids like "Daily Dr.Calling list", "JUNE '2026 TRACKER", "MAY"2026 IMPLANT"
      if (/calling\s*list|tracker|implant/i.test(name)) continue;

      const s = workbook.Sheets[name];
      const rows = XLSX.utils.sheet_to_json(s, { header: 1 }) as any[][];
      if (!rows || rows.length === 0) continue;

      for (let r = 0; r < Math.min(15, rows.length); r++) {
        const candidateRow = (rows[r] || []).map((h: any) => String(h || '').trim());
        const hasCustomer = candidateRow.some((h: any) => /consultant|customer|doctor|dr'?s?\s*met|physician|client/i.test(h));
        const hasDateOrCity = candidateRow.some((h: any) => /date|month|town|city|station|hospital/i.test(h));
        if (hasCustomer || (hasDateOrCity && candidateRow.filter(Boolean).length >= 4)) {
          candidateSheets.push({
            sheetName: name,
            headerRowIndex: r,
            rows,
            headers: candidateRow,
          });
          break;
        }
      }
    }

    if (candidateSheets.length > 0) {
      for (const cs of candidateSheets) {
        const sourceRef = `${fileName} ${cs.sheetName}`;
        const sheetActs = normalizeDailyActivities(cs.rows, cs.headers, sourceRef, cs.headerRowIndex + 1);
        activities.push(...sheetActs);
      }
    } else {
      // Fallback: scan first sheet if candidate check found nothing
      const firstSheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[firstSheetName];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as any[][];
      if (rows && rows.length > 0) {
        let dailyHeaderRowIndex = 0;
        for (let r = 0; r < Math.min(15, rows.length); r++) {
          const candidateRow = (rows[r] || []).map((h: any) => String(h || '').trim());
          const hasCustomer = candidateRow.some((h: any) => /consultant|customer|doctor|dr'?s?\s*met/i.test(h));
          if (hasCustomer) {
            dailyHeaderRowIndex = r;
            break;
          }
        }
        const headers = (rows[dailyHeaderRowIndex] || []).map((h: any) => String(h || '').trim());
        const sourceRef = `${fileName} ${firstSheetName}`;
        activities = normalizeDailyActivities(rows, headers, sourceRef, dailyHeaderRowIndex + 1);
      } else {
        return { activities: [], errors: [`File has no readable daily sheets.`], warnings: [] };
      }
    }

    // Auto-detect reporting period from activities
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const monthCounts = new Map<string, number>();

    activities.forEach(act => {
      if (act.parsedDate) {
        const mName = monthNames[act.parsedDate.getMonth()];
        const key = `${mName}_${act.parsedDate.getFullYear()}`;
        monthCounts.set(key, (monthCounts.get(key) || 0) + 1);
      }
    });

    if (monthCounts.size > 0) {
      let maxMonth = '';
      let maxCount = 0;
      monthCounts.forEach((count, key) => {
        if (count > maxCount) {
          maxCount = count;
          maxMonth = key;
        }
      });
      if (maxMonth) {
        const [m, y] = maxMonth.split('_');
        detectedPeriod = { month: m, year: parseInt(y, 10) };
      }
    }

  } catch (err: any) {
    errors.push(`Failed to parse Daily Report Excel: ${err.message || String(err)}`);
  }

  return { activities, detectedPeriod, errors, warnings };
}

export interface DailyReportFileItem {
  name: string;
  buffer: ArrayBuffer;
}

/**
 * Parses multiple Daily Field Report Excels, combining and tagging their activities
 */
export function parseMultipleDailyReportExcels(files: DailyReportFileItem[]): ParseDailyReportResult {
  const allActivities: NormalizedActivity[] = [];
  const allErrors: string[] = [];
  const allWarnings: string[] = [];
  const monthCounts = new Map<string, number>();
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  files.forEach(file => {
    try {
      const res = parseDailyReportExcel(file.buffer, file.name);
      // Tag source file name
      res.activities.forEach(act => {
        act.sourceFile = file.name;
        allActivities.push(act);

        if (act.parsedDate) {
          const mName = monthNames[act.parsedDate.getMonth()];
          const key = `${mName}_${act.parsedDate.getFullYear()}`;
          monthCounts.set(key, (monthCounts.get(key) || 0) + 1);
        }
      });

      if (res.errors.length > 0) {
        allErrors.push(`[${file.name}] ${res.errors.join(', ')}`);
      }
      if (res.warnings.length > 0) {
        allWarnings.push(`[${file.name}] ${res.warnings.join(', ')}`);
      }
    } catch (err: any) {
      allErrors.push(`Failed to process ${file.name}: ${err.message || String(err)}`);
    }
  });

  let detectedPeriod: ReportingPeriod | undefined;
  if (monthCounts.size > 0) {
    let maxMonth = '';
    let maxCount = 0;
    monthCounts.forEach((count, key) => {
      if (count > maxCount) {
        maxCount = count;
        maxMonth = key;
      }
    });
    if (maxMonth) {
      const [m, y] = maxMonth.split('_');
      detectedPeriod = { month: m, year: parseInt(y, 10) };
    }
  }

  return {
    activities: allActivities,
    detectedPeriod,
    errors: allErrors,
    warnings: allWarnings,
  };
}
