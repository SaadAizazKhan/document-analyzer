import fs from 'fs';
import path from 'path';
import * as XLSX from 'xlsx';
import { parseAssignedDoctorsExcel, parseDailyReportExcel } from '../src/services/excelParser';
import { analyzeReport } from '../src/analysis/analyzeReport';
import { generateComplianceExcelWorkbook } from '../src/services/excelExporter';

interface EmployeeFolderResult {
  employeeName: string;
  folderPath: string;
  mclFile: string;
  dailyFiles: string[];
  totalAssigned: number;
  totalMet: number;
  totalPending: number;
  totalVisits: number;
  achievementPct: string;
  reconciled: boolean;
  outputExcelPath: string;
  error?: string;
}

/**
 * Checks if an Excel file is an Assigned Doctor Master list
 */
function isDoctorMasterFile(filePath: string): boolean {
  const fileName = path.basename(filePath).toLowerCase();
  if (fileName.includes('summary') || fileName.includes('consolidated') || fileName.includes('compliance_report')) {
    return false;
  }
  if (fileName.includes('mcl') || fileName.includes('master') || fileName.includes('doctor list') || fileName.includes('doctor') || fileName.includes('doctors')) {
    return true;
  }
  try {
    const buf = fs.readFileSync(filePath);
    const wb = XLSX.read(buf, { type: 'buffer' });
    for (const sheetName of wb.SheetNames) {
      const sheet = wb.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as any[][];
      if (rows && rows.length > 0) {
        const headerRow = (rows[0] || []).map((h: any) => String(h || '').toLowerCase());
        const hasDoctor = headerRow.some(h => /doctor|name|surgeon/i.test(h));
        const hasCategory = headerRow.some(h => /category|categrey|class|frequency/i.test(h));
        if (hasDoctor && hasCategory) return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Finds all candidate employee folders in a root directory
 */
function findEmployeeFolders(dir: string): string[] {
  const employeeFolders: string[] = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  const hasExcel = entries.some(e => e.isFile() && e.name.endsWith('.xlsx') && !e.name.startsWith('~$'));
  const hasSubdirs = entries.some(e => e.isDirectory());

  if (hasExcel) {
    // Check if this folder has an MCL or Doctor list
    const excelFiles = entries.filter(e => e.isFile() && e.name.endsWith('.xlsx') && !e.name.startsWith('~$'));
    const hasMcl = excelFiles.some(e => isDoctorMasterFile(path.join(dir, e.name)));
    if (hasMcl && excelFiles.length > 1) {
      employeeFolders.push(dir);
    }
  }

  if (hasSubdirs) {
    for (const entry of entries) {
      if (entry.isDirectory() && !['node_modules', 'dist', '.git', 'Output_Reports'].includes(entry.name)) {
        employeeFolders.push(...findEmployeeFolders(path.join(dir, entry.name)));
      }
    }
  }

  return employeeFolders;
}

export function runBatchAnalysis(baseDir: string, outputDir?: string) {
  console.log('================================================================');
  console.log('BATCH 6-MONTH COMPLIANCE ANALYZER FOR ALL EMPLOYEES');
  console.log('================================================================\n');

  const resolvedBase = path.resolve(baseDir);
  if (!fs.existsSync(resolvedBase)) {
    console.error(`ERROR: Directory not found: ${resolvedBase}`);
    process.exit(1);
  }

  const outDir = outputDir ? path.resolve(outputDir) : path.resolve(resolvedBase, 'Output_Reports');
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  console.log(`Scanning directory: ${resolvedBase}`);
  console.log(`Reports destination: ${outDir}\n`);

  const empFolders = findEmployeeFolders(resolvedBase);
  if (empFolders.length === 0) {
    console.log('No employee folders with doctor master list and daily reports were found.');
    console.log('Ensure each employee folder contains:');
    console.log('  1. Master Doctor list (*MCL* or doctor file)');
    console.log('  2. Monthly daily report files (.xlsx)\n');
    return;
  }

  console.log(`Found ${empFolders.length} employee folder(s) ready for processing.\n`);

  const results: EmployeeFolderResult[] = [];

  empFolders.forEach((folder, idx) => {
    const folderName = path.basename(folder);
    console.log(`[${idx + 1}/${empFolders.length}] Processing: ${folderName}...`);

    try {
      const files = fs.readdirSync(folder).filter(f => f.endsWith('.xlsx') && !f.startsWith('~$'));
      let mclFile = files.find(f => isDoctorMasterFile(path.join(folder, f)));

      if (!mclFile) {
        // Fallback: check files in parent folder if MCL is stored there
        const parentFiles = fs.readdirSync(path.dirname(folder)).filter(f => f.endsWith('.xlsx') && !f.startsWith('~$'));
        const parentMcl = parentFiles.find(f => f.toLowerCase().includes(folderName.toLowerCase()) && isDoctorMasterFile(path.join(path.dirname(folder), f)));
        if (parentMcl) {
          mclFile = path.relative(folder, path.join(path.dirname(folder), parentMcl));
        }
      }

      if (!mclFile) {
        console.warn(`  ⚠ Warning: Could not locate Doctor List for ${folderName}. Skipping.`);
        results.push({
          employeeName: folderName,
          folderPath: folder,
          mclFile: 'None',
          dailyFiles: [],
          totalAssigned: 0,
          totalMet: 0,
          totalPending: 0,
          totalVisits: 0,
          achievementPct: '0%',
          reconciled: false,
          outputExcelPath: '',
          error: 'No Doctor Master List identified',
        });
        return;
      }

      const mclFullPath = path.resolve(folder, mclFile);
      const mclBuf = fs.readFileSync(mclFullPath);
      const mclResult = parseAssignedDoctorsExcel(mclBuf);

      if (mclResult.doctors.length === 0) {
        console.warn(`  ⚠ Warning: 0 doctors parsed from ${mclFile}.`);
      }

      const dailyFiles = files.filter(f => {
        const full = path.resolve(folder, f);
        if (full === mclFullPath) return false;
        const lower = f.toLowerCase();
        if (lower.includes('consolidated') || lower.includes('summary') || lower.includes('compliance_report') || lower.includes('doctor_analysis') || lower.includes('analysis_')) return false;
        return true;
      });
      if (dailyFiles.length === 0) {
        console.warn(`  ⚠ Warning: No daily report files found for ${folderName}.`);
      }

      const allActivities: any[] = [];
      dailyFiles.forEach(df => {
        const dBuf = fs.readFileSync(path.join(folder, df));
        const dRes = parseDailyReportExcel(dBuf, df);
        dRes.activities.forEach(a => {
          a.sourceFile = df;
          allActivities.push(a);
        });
      });

      // Run 6-month compliance analysis
      const analysis = analyzeReport(
        mclResult.doctors,
        allActivities,
        { month: 'September', year: 2026 },
        folderName,
        {},
        'six_months'
      );

      // Export individual compliance Excel
      const wb = generateComplianceExcelWorkbook(analysis);
      const safeEmpName = folderName.replace(/[^a-zA-Z0-9_-]/g, '_');
      let outFileName = `${safeEmpName}_6Month_Compliance_Report.xlsx`;
      let outFilePath = path.join(outDir, outFileName);
      try {
        XLSX.writeFile(wb, outFilePath);
      } catch (e: any) {
        if (e.code === 'EBUSY') {
          outFileName = `${safeEmpName}_6Month_Compliance_Report_v2.xlsx`;
          outFilePath = path.join(outDir, outFileName);
          XLSX.writeFile(wb, outFilePath);
        } else {
          throw e;
        }
      }

      const totalAssigned = analysis.overallSummary.totalAssigned;
      const totalMet = analysis.overallSummary.totalDrsMet;
      const totalPending = analysis.overallSummary.totalPendingDrs;
      const totalVisits = analysis.overallSummary.totalVisitsDone;
      const reconciled = totalAssigned === totalMet + totalPending;

      const totalRow = analysis.managementSummaryRows?.find(r => r.categoryKey === 'Total Assigned List');
      const achievementPct = totalRow?.targetAchievementFormatted || `${analysis.overallSummary.overallCoveragePct}%`;

      console.log(`  ✓ Completed: ${totalAssigned} Assigned = ${totalMet} Met + ${totalPending} Pending | Achievement: ${achievementPct}`);
      console.log(`  ✓ Saved: ${outFileName}`);

      results.push({
        employeeName: folderName,
        folderPath: folder,
        mclFile: path.basename(mclFullPath),
        dailyFiles,
        totalAssigned,
        totalMet,
        totalPending,
        totalVisits,
        achievementPct,
        reconciled,
        outputExcelPath: outFilePath,
      });

    } catch (err: any) {
      console.error(`  ✕ Error processing ${folderName}: ${err.stack || err.message}`);
      results.push({
        employeeName: folderName,
        folderPath: folder,
        mclFile: 'Error',
        dailyFiles: [],
        totalAssigned: 0,
        totalMet: 0,
        totalPending: 0,
        totalVisits: 0,
        achievementPct: '0%',
        reconciled: false,
        outputExcelPath: '',
        error: err.message,
      });
    }
  });

  // Generate Team Summary Master Sheet for management
  console.log('\nGenerating Combined Team Executive Summary...');
  const masterWb = XLSX.utils.book_new();
  const summaryHeaders = [
    'Sr No',
    'Employee Name',
    'Assigned Doctors',
    'Doctors Met',
    'Pending Doctors (0 Visits)',
    'Total Visits Done',
    'Coverage / Achievement %',
    'Math Reconciled (Assigned = Met + Pending)',
    'Generated Report File',
  ];

  const summaryData = results.map((r, i) => [
    i + 1,
    r.employeeName,
    r.totalAssigned,
    r.totalMet,
    r.totalPending,
    r.totalVisits,
    r.achievementPct,
    r.reconciled ? 'YES (100% Match)' : 'MISMATCH',
    path.basename(r.outputExcelPath || 'N/A'),
  ]);

  const ws = XLSX.utils.aoa_to_sheet([summaryHeaders, ...summaryData]);
  ws['!cols'] = [
    { wch: 8 },
    { wch: 25 },
    { wch: 18 },
    { wch: 15 },
    { wch: 25 },
    { wch: 18 },
    { wch: 22 },
    { wch: 38 },
    { wch: 35 },
  ];

  XLSX.utils.book_append_sheet(masterWb, ws, 'Team Executive Summary');
  const masterOutPath = path.join(outDir, '00_ALL_18_EMPLOYEES_EXECUTIVE_SUMMARY.xlsx');
  XLSX.writeFile(masterWb, masterOutPath);
  console.log(`✓ Master Team Summary saved: ${path.basename(masterOutPath)}\n`);

  console.log('================================================================');
  console.log('ALL EMPLOYEES PROCESSED SUCCESSFULLY!');
  console.log(`Total Employees: ${results.length}`);
  console.log(`Reconciled:      ${results.filter(r => r.reconciled).length} / ${results.length}`);
  console.log(`Output Folder:   ${outDir}`);
  console.log('================================================================\n');
}

// Allow CLI execution: tsx scripts/batchAnalyzeEmployees.ts [dirPath]
if (process.argv[1]?.includes('batchAnalyzeEmployees')) {
  const targetDir = process.argv[2] || 'Docs';
  runBatchAnalysis(targetDir);
}
