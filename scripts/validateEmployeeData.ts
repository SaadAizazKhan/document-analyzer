import fs from 'fs';
import path from 'path';
import * as XLSX from 'xlsx';
import { parseAssignedDoctorsExcel, parseDailyReportExcel } from '../src/services/excelParser';

interface FileAudit {
  fileName: string;
  type: 'MASTER_DOCTOR_LIST' | 'DAILY_REPORT' | 'UNKNOWN';
  status: 'VALID' | 'WARNING' | 'ERROR';
  details: string[];
  recordsCount: number;
  detectedMonth?: string;
}

interface EmployeeAudit {
  employeeName: string;
  folderPath: string;
  mclStatus: 'READY' | 'MISSING' | 'INVALID';
  mclFileName: string;
  totalDoctors: number;
  categoriesBreakdown: { A: number; B: number; C: number };
  dailyReportsCount: number;
  detectedMonths: string[];
  totalActivities: number;
  overallStatus: '100% READY' | 'NEEDS ATTENTION' | 'ERROR';
  filesAudit: FileAudit[];
  actionRequired?: string;
}

function auditFolder(folderPath: string): EmployeeAudit {
  const employeeName = path.basename(folderPath);
  const files = fs.readdirSync(folderPath).filter(f => f.endsWith('.xlsx') && !f.startsWith('~$'));

  const filesAudit: FileAudit[] = [];
  let mclFile: string | undefined;
  let totalDoctors = 0;
  const categoriesBreakdown = { A: 0, B: 0, C: 0 };
  let mclStatus: 'READY' | 'MISSING' | 'INVALID' = 'MISSING';
  let mclFileName = 'None';

  // 1. First pass: identify Master Doctor file
  for (const f of files) {
    const fPath = path.join(folderPath, f);
    const fLower = f.toLowerCase();
    const isMclName = fLower.includes('mcl') || fLower.includes('master') || fLower.includes('doctor list') || fLower.includes('dr list') || fLower.includes('doctor') || fLower.includes('doctors');

    let isMaster = isMclName;
    if (!isMaster) {
      try {
        const buf = fs.readFileSync(fPath);
        const wb = XLSX.read(buf, { type: 'buffer' });
        for (const sName of wb.SheetNames) {
          const rows = XLSX.utils.sheet_to_json(wb.Sheets[sName], { header: 1 }) as any[][];
          for (let r = 0; r < Math.min(10, rows.length); r++) {
            const rowStr = (rows[r] || []).join(' ').toLowerCase();
            if ((rowStr.includes('doctor') || rowStr.includes('name') || rowStr.includes('surgeon')) && (rowStr.includes('category') || rowStr.includes('categrey') || rowStr.includes('class') || rowStr.includes('frequency'))) {
              isMaster = true;
              break;
            }
          }
          if (isMaster) break;
        }
      } catch {
        // ignore
      }
    }

    if (isMaster && !mclFile) {
      mclFile = f;
      mclFileName = f;
      try {
        const buf = fs.readFileSync(fPath);
        const res = parseAssignedDoctorsExcel(buf);
        totalDoctors = res.doctors.length;
        res.doctors.forEach(d => {
          if (d.category === 'A') categoriesBreakdown.A++;
          else if (d.category === 'B') categoriesBreakdown.B++;
          else if (d.category === 'C') categoriesBreakdown.C++;
        });

        const details: string[] = [];
        if (totalDoctors > 0) {
          details.push(`Loaded ${totalDoctors} doctors (A: ${categoriesBreakdown.A}, B: ${categoriesBreakdown.B}, C: ${categoriesBreakdown.C})`);
          mclStatus = 'READY';
        } else {
          details.push('0 valid doctors found.');
          mclStatus = 'INVALID';
        }

        if (res.errors.length > 0) details.push(...res.errors);
        if (res.warnings.length > 0) details.push(...res.warnings.slice(0, 3));

        filesAudit.push({
          fileName: f,
          type: 'MASTER_DOCTOR_LIST',
          status: res.errors.length > 0 || totalDoctors === 0 ? 'ERROR' : (res.warnings.length > 0 ? 'WARNING' : 'VALID'),
          details,
          recordsCount: totalDoctors,
        });
      } catch (err: any) {
        mclStatus = 'INVALID';
        filesAudit.push({
          fileName: f,
          type: 'MASTER_DOCTOR_LIST',
          status: 'ERROR',
          details: [`Failed to read file: ${err.message}`],
          recordsCount: 0,
        });
      }
    }
  }

  // 2. Second pass: audit Daily Report files
  const detectedMonthsSet = new Set<string>();
  let totalActivities = 0;

  for (const f of files) {
    if (f === mclFile) continue;
    const fPath = path.join(folderPath, f);
    try {
      const buf = fs.readFileSync(fPath);
      const res = parseDailyReportExcel(buf, f);
      const details: string[] = [];

      let monthInfo = res.detectedPeriod ? `${res.detectedPeriod.month} ${res.detectedPeriod.year}` : 'Date parsing pending';
      if (res.detectedPeriod) {
        detectedMonthsSet.add(monthInfo);
      }

      totalActivities += res.activities.length;

      if (res.activities.length > 0) {
        details.push(`Parsed ${res.activities.length} activities | Detected: ${monthInfo}`);
      } else {
        details.push('No activities or doctor visits could be parsed from this sheet.');
      }

      if (res.errors.length > 0) details.push(...res.errors);
      if (res.warnings.length > 0) details.push(...res.warnings.slice(0, 3));

      filesAudit.push({
        fileName: f,
        type: 'DAILY_REPORT',
        status: res.errors.length > 0 || res.activities.length === 0 ? 'ERROR' : 'VALID',
        details,
        recordsCount: res.activities.length,
        detectedMonth: monthInfo,
      });

    } catch (err: any) {
      filesAudit.push({
        fileName: f,
        type: 'DAILY_REPORT',
        status: 'ERROR',
        details: [`File read failure: ${err.message}`],
        recordsCount: 0,
      });
    }
  }

  // Evaluate overall status
  const hasErrors = filesAudit.some(fa => fa.status === 'ERROR') || mclStatus !== 'READY';
  const hasWarnings = filesAudit.some(fa => fa.status === 'WARNING') || filesAudit.filter(fa => fa.type === 'DAILY_REPORT').length === 0;

  let overallStatus: '100% READY' | 'NEEDS ATTENTION' | 'ERROR' = '100% READY';
  let actionRequired: string | undefined;

  if (mclStatus === 'MISSING') {
    overallStatus = 'ERROR';
    actionRequired = 'Missing Master Doctor List file (*MCL*.xlsx). Please add their assigned doctor list.';
  } else if (hasErrors) {
    overallStatus = 'ERROR';
    actionRequired = 'One or more files have format/parsing errors. Check details below.';
  } else if (hasWarnings) {
    overallStatus = 'NEEDS ATTENTION';
    if (filesAudit.filter(fa => fa.type === 'DAILY_REPORT').length === 0) {
      actionRequired = 'No daily report files found in folder.';
    } else {
      actionRequired = 'Files parsed with minor warnings (e.g. unassigned categories defaulted to B).';
    }
  }

  return {
    employeeName,
    folderPath,
    mclStatus,
    mclFileName,
    totalDoctors,
    categoriesBreakdown,
    dailyReportsCount: filesAudit.filter(fa => fa.type === 'DAILY_REPORT').length,
    detectedMonths: Array.from(detectedMonthsSet),
    totalActivities,
    overallStatus,
    filesAudit,
    actionRequired,
  };
}

export function validateAllEmployees(targetDir: string) {
  console.log('================================================================');
  console.log('PRE-FLIGHT DATA FORMAT & COMPLIANCE HEALTH CHECK');
  console.log('================================================================\n');

  const resolved = path.resolve(targetDir);
  if (!fs.existsSync(resolved)) {
    console.error(`ERROR: Directory not found: ${resolved}`);
    process.exit(1);
  }

  console.log(`Scanning: ${resolved}\n`);

  // Check if targetDir itself contains files directly or has subfolders
  const entries = fs.readdirSync(resolved, { withFileTypes: true });
  const subdirs = entries.filter(e => e.isDirectory() && !['node_modules', 'dist', '.git', 'Output_Reports'].includes(e.name));

  const employeeFolders: string[] = [];

  if (subdirs.length > 0) {
    subdirs.forEach(sd => employeeFolders.push(path.join(resolved, sd.name)));
  } else {
    // Single folder mode
    employeeFolders.push(resolved);
  }

  const audits: EmployeeAudit[] = employeeFolders.map(f => auditFolder(f));

  console.log('----------------------------------------------------------------');
  console.log('EMPLOYEE DATA SUMMARY');
  console.log('----------------------------------------------------------------\n');

  let readyCount = 0;
  let attentionCount = 0;
  let errorCount = 0;

  audits.forEach((aud, i) => {
    if (aud.overallStatus === '100% READY') readyCount++;
    else if (aud.overallStatus === 'NEEDS ATTENTION') attentionCount++;
    else errorCount++;

    const icon = aud.overallStatus === '100% READY' ? '✓' : (aud.overallStatus === 'NEEDS ATTENTION' ? '⚠' : '✕');
    console.log(`[${i + 1}] ${icon} Employee: ${aud.employeeName} [${aud.overallStatus}]`);
    console.log(`    • Doctor List:    ${aud.mclFileName} (${aud.totalDoctors} doctors: A=${aud.categoriesBreakdown.A}, B=${aud.categoriesBreakdown.B}, C=${aud.categoriesBreakdown.C})`);
    console.log(`    • Daily Files:    ${aud.dailyReportsCount} file(s) | Detected Months: ${aud.detectedMonths.length > 0 ? aud.detectedMonths.join(', ') : 'None'}`);
    console.log(`    • Total Calls:    ${aud.totalActivities} customer entries`);

    if (aud.actionRequired) {
      console.log(`    ➤ ACTION:         ${aud.actionRequired}`);
    }

    // Detail any file-specific issues
    aud.filesAudit.forEach(fa => {
      if (fa.status !== 'VALID') {
        console.log(`      - [${fa.status}] File: ${fa.fileName}`);
        fa.details.forEach(d => console.log(`          ↳ ${d}`));
      }
    });
    console.log('');
  });

  console.log('================================================================');
  console.log(`TOTAL AUDITED:   ${audits.length} employee(s)`);
  console.log(`100% READY:      ${readyCount}`);
  console.log(`NEEDS ATTENTION: ${attentionCount}`);
  console.log(`ERRORS:          ${errorCount}`);
  console.log('================================================================\n');

  if (errorCount === 0 && attentionCount === 0) {
    console.log('🎉 ALL FILES ARE 100% VALID! You can run "npm run batch" anytime.');
  } else {
    console.log('Please review any flagged files above and re-run this check.');
  }
}

if (process.argv[1]?.includes('validateEmployeeData')) {
  const dir = process.argv[2] || 'Docs';
  validateAllEmployees(dir);
}
