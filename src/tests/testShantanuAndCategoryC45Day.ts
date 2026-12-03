import assert from 'node:assert';
import * as XLSX from 'xlsx';
import { parseAssignedDoctorsExcel, parseDailyReportExcel } from '../services/excelParser';
import { analyzeReport } from '../analysis/analyzeReport';
import { generateComplianceExcelWorkbook } from '../services/excelExporter';
import { AssignedDoctor, NormalizedActivity } from '../types/analyzer';
import { normalizeDoctorName } from '../analysis/normalizeDoctorName';

console.log('================================================================');
console.log('SHANTANU FIXES & CATEGORY C 45-DAY LOOKBACK VERIFICATION');
console.log('================================================================\n');

// =========================================================================
// PART 1: Shantanu October Dataset (Mixed Dates + FREQUENCY MCL + Cat B/C)
// =========================================================================
const mclCsv = `Doctor Name,CITY,Speciality,FREQUENCY
DR.K.M.MANDANA,KOLKATA,CTVS,A
DR.SUSAN MUKHOPADHYAY,KOLKATA,CTVS,B
DR.TAMASHISH MUKHERJEE,KOLKATA,CTVS,B
DR.SAPTARSHI ROY,KOLKATA,CTVS,B
DR.KUNAL SARKAR,KOLKATA,CTVS,B
DR.SANDIP SARDAR,KOLKATA,CTVS,C
DR.MONOJ DAGA,KOLKATA,CTVS,B
DR.AMANUL HAQUE,KOLKATA,CTVS,B
DR.KAUSHIK MUKHERJEE,KOLKATA,CTVS,C
DR.Siddharth Mukherjee,KOLKATA,CTVS,C
Atanu Saha,KOLKATA,CTVS,A
Dr Ratan Das,KOLKATA,CTVS,B
Dr N R Naiya,KOLKATA,CTVS,C
Dr Saroj Mondol,KOLKATA,CTVS,C
Dr Sujoy Chatterjee,KOLKATA,CTVS,C
Dr Arup Kr Ghosh,KOLKATA,CTVS,B
Dr Mrinalendu Das,KOLKATA,CTVS,B
Dr Dipayan Ghosh,KOLKATA,CTVS,C
Dr Shivam Gupta,KOLKATA,CTVS,C
Dr Sanjoy Singh,KOLKATA,CTVS,B
Dr Sankhyadip Pramanik,KOLKATA,CTVS,C
Dr Sanjay Sengupta,KOLKATA,CTVS,C
DEV RAJ KUMAR,KOLKATA,CTVS,C
Dr Lalit Kapoor,KOLKATA,CTVS,A
Dr Arnab Maity,KOLKATA,CTVS,B
Dr Rashid Ayub,KOLKATA,CTVS,C
Dr Soumya Guha,KOLKATA,CTVS,A
Dr Jayati Rakshit,KOLKATA,CTVS,B
YASH KUMAR,KOLKATA,CTVS,C
Kiran Kalappa,KOLKATA,CTVS,C
Dr Amarnath Ghosh,KOLKATA,CTVS,C
Dr Javid V Sadique,KOLKATA,CTVS,C
DEBABRATA BISWAS,KOLKATA,CTVS,C
SOUMEN KR PAL,KOLKATA,CTVS,C
MINHAJUDDIN KHURAM(V.S),KOLKATA,CTVS,B
ABHISHEK DAS,KOLKATA,CTVS,C
DEBASHIS DAS,KOLKATA,CTVS,A
ARUNANSU DHOLE,KOLKATA,CTVS,C
PRADEEP NARAYAN,KOLKATA,CTVS,C
BINAYAK CHANDA,KOLKATA,CTVS,B
N ARORA,KOLKATA,CTVS,B
SOUMYA GHOSH,KOLKATA,CTVS,A
TASLIM KHAN,KOLKATA,CTVS,C
ASHOK BANDOPADHAYA,KOLKATA,CTVS,C
KUNAL SINGH,PATNA,CTVS,C
DR GOYEL,PATNA,CTVS,C
DR MANMOHAN,PATNA,CTVS,C
ANUJ KUMAR,PATNA,CTVS,C
PRABIR SINHA,PATNA,CTVS,C
AMIR KAZMI,PATNA,CTVS,C
SONTOSH  PANDEY,PATNA,CTVS,C
AKHILESH ARUMULLA,KALYANI,CTVS,B
KUMAR ADITYA,PATNA,CTVS,C
SASHI PRAKASH,PATNA,CTVS,C
PRASANTA DAS,RANCHI,CTVS,C
WAHID SULTAN,RANCHI,CTVS,C
DR UJJAL,RANCHI,CTVS,C
KUNAL HAZARE,RANCHI,CTVS,C
MILAN KUNDU,RANCHI,CTVS,C
BALA MURlI,RANCHI,CTVS,C
ANSUL KUMAR,RANCHI,CTVS,C
DR RAKESH,RANCHI,CTVS,C`;

const dailyCsv = `Month,Day,City,Doctor Name,Hospital
2026-01-10,THURSDAY,KOLKATA,DR KUNAL SARKAR,MANIPAL
,,,DR N ARORA,MANIPAL
,,,DR SANDEEP SARDAR,MANIPAL
2026-02-10,FRIDAY,KOLKATA,DR ARUNANSHU DHOLE,MANIPAL
,,,DR TASLIM KHAN,OHIO
,,,DR K M MANDANA,FORTIS
2026-03-10,SATURDAY,KOLKATA,DR MANOJ DAGA,B M BIRLA HOSPITAL
,,,DR AMANUL HAQUE,B M BIRLA HOSPITAL
,,,DR SOUMYA GUHS,B M BIRLA HOSPITAL
,,,DR RATAN DAS,B M BIRLA HOSPITAL
,,,DR DEBABRATA BISWAS,B M BIRLA HOSPITAL
2026-04-10,SUNDAY,,,
2026-05-10,MONDAY,KOLKATA,DR ARUP KR GHOSH,RTI
,,,DR ATANU SAHA,RTI
,,,DR LALIT KAPOOR,RTI
,,,DR MRINALENDU DAS,RTI
2026-06-10,TUESDAY,HOWRAH,DR DEBASHIS DAS,NH 
,,,DR SANJOY SENGUPTA,FORTIS
,,,DR SAPTARSHI ROY,CHARNOCK
2026-07-10,WEDNESDAY,KOLKATA,DR SHIVAM GUPTA,RTI
,,,DR PRADEEP NARAYAN,RTI
,,,DR JAYATI RAKSIT,OHI
2026-08-10,THURSDAY,KOLKATA,DR KOUSHIK MUKHERJEE,MANIPAL
,,,DR SOUMYA GHOSH,DESUN
,,,DR ARNAB MAITY,JIMS
2026-09-10,FRIDAY,KOLKATA,DR SANJAY SINGH,RUBY
,,,DR SANKHADEEP PRAMANICK,RUBY
,,,DR SOUMEN KR PAL,FORTIS
2026-10-10,SATURDAY,KOLKATA,DR MINHAJUDDIN KHURAM,DAFODIL
,,,DR ABHISHEK DAS,DAFODIL
2026-11-10,SUNDAY,MUMBAI,TRANSIT,
2026-12-10,MONDAY,MUMBAI,MEETING,
13-10-2026,TUESDAY,MUMBAI,MEETING,
14-10-2026,WEDNESDAY,KOLKATA,TRANSIT,
15-10-2026,THURSDAY,KOLKATA,DR SUSHAN MUKHOPADHAYA,APOLLO
,,,DR SUJOY CHATTERJEE,MANIPAL
,,,DR SIDDHARTHA MUKHERJEE,MANIPAL
16-10-2026,FRIDAY,KOLKATA,DR DIPAYAN GHOSH,MANIPAL
,,,DR DEV RAJ KUMAR,B P PODDER
,,,DR RASHID AYUBEE,B P PODDER
17-10-2026,SATURDAY,,HOLIDAY,
18-10-2026,SUNDAY,,,
19-10-2026,MONDAY,,HOLIDAY,
20-10-2026,TUESDAY,,HOLIDAY,
21-10-2026,WEDNESDAY,,DR JAVED SIDDIQUE,JIMS
,,,DR N R NAIYA,HEART HOSPITAL
22-10-2026,THURSDAY,,DR YASH KUMAR,COMMAND
,,,DR KIRAN COLAPPA,COMMAND
,,,DR SAROJ MONDOL,WOODLAND
23-10-2026,FRIDAY,KALYANI,DR AKHILESH ARUMULLA,AIIMS
24-10-2026,SATURDAY,HOWRAH,DR DEBASHIS DAS,NH
,,,DR TASLIM KHAN,OHIO
,,,DR RASHID AYUBI,B P PODDER
25-10-2026,SUNDAY,,,
26-10-2026,MONDAY,KOLKATA,DR ASHOK BANDOPADHYAY,PEERLESS
,,,DR AMARNATH GHOSH,APOLLO
,,,DR SOUMYA GUHA,B M BIRLA
27-10-2026,TUESDAY,KOLKATA,DR ATANU SHA,RTI
,,,DR LALIT KAPOOR,RTI
,,,DR ARUP KR GHOSH,RTI
,,,DR MRINALENDU DAS,RTI
,,,DR RATAN DAS,B M BIRLA
28-10-2026,WEDNESDAY,PATNA,DR PRAGATI KAPOOR,AIIMS
,,,DR SANJEEV KUMAR,AIIMS
,,,DR KUNAL SINGH,4A
,,,DR MANMOHAN,PARAS
,,,DR SANTOSH PANDEY,PANCARDIA
29-10-2026,THURSDAY,PATNA,DR ARVIND GOYEL,MEDANTA
,,,DR ANUJ KUMAR,MEDANTA
,,,DR PRABIR SINHA,MEDANTA
,,,DR AMIR KAZMI,HEART HOPITAL
,,,DR KUMAR ADITYA,PARAS
,,,DR SASHI KUMAR,RUBAN
30-10-2026,FRIDAY,RANCHI,DR PRASANTA DAS,HEART HOPITAL
,,,DR KUNAL HAZARI,PARAS
,,,DR MILAN KUNDU,MANIPAL
31-10-2026,SATURDAY,RANCHI,DR ANSUL KUMAR,RIMS
,,,DR RAKESH CHOWDHURY,RIMS`;

{
  console.log('--- 1. Testing Shantanu Mixed Dates & Combined Workbook MCL Discovery ---');
  const wbMcl = XLSX.read(mclCsv, { type: 'string' });
  const mclBuffer = XLSX.write(wbMcl, { type: 'buffer', bookType: 'xlsx' });

  const wbDaily = XLSX.read(dailyCsv, { type: 'string' });
  const dailyBuffer = XLSX.write(wbDaily, { type: 'buffer', bookType: 'xlsx' });

  // Also test combined workbook where Sheet1=Daily Report and Sheet2=MCL (with FREQUENCY column)
  const wbCombined = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wbCombined, wbDaily.Sheets[wbDaily.SheetNames[0]], 'Daily Report');
  XLSX.utils.book_append_sheet(wbCombined, wbMcl.Sheets[wbMcl.SheetNames[0]], 'MCL');
  const combinedBuf = XLSX.write(wbCombined, { type: 'buffer', bookType: 'xlsx' });
  const combinedMclRes = parseAssignedDoctorsExcel(combinedBuf);
  assert.strictEqual(combinedMclRes.doctors.length, 62, 'Combined workbook MCL with FREQUENCY header must load all 62 doctors');

  const mclRes = parseAssignedDoctorsExcel(mclBuffer);
  const dailyRes = parseDailyReportExcel(dailyBuffer, 'Shantanu_Daily.xlsx');

  assert.strictEqual(dailyRes.detectedPeriod?.month, 'October', 'Detected period must be October');
  assert.strictEqual(dailyRes.detectedPeriod?.year, 2026, 'Detected year must be 2026');

  const uniqueMonths = new Set(dailyRes.activities.map(a => a.date.substring(0, 7)));
  assert.deepStrictEqual(Array.from(uniqueMonths), ['2026-10'], 'All inverted dates 2026-01-10..2026-12-10 must normalize into 2026-10');

  const res = analyzeReport(mclRes.doctors, dailyRes.activities, dailyRes.detectedPeriod!, 'Shantanu', {}, 'single');

  assert.strictEqual(res.analysisMode, 'single', 'Must stay in single-month mode');
  assert.strictEqual(res.monthsList.length, 1, 'Months list must have 1 month (Oct 2026)');
  assert.strictEqual(res.sixMonthRecords, undefined, 'sixMonthRecords must not be generated in single-month mode');

  const binayak = res.doctorRecords.find(r => r.doctor.rawName === 'BINAYAK CHANDA')!;
  const tamashish = res.doctorRecords.find(r => r.doctor.rawName === 'DR.TAMASHISH MUKHERJEE')!;
  assert.strictEqual(binayak.actualVisits, 0, 'BINAYAK CHANDA must have 0 visits');
  assert.strictEqual(binayak.overallStatus, 'PENDING', 'BINAYAK CHANDA must be PENDING');
  assert.strictEqual(tamashish.actualVisits, 0, 'DR.TAMASHISH MUKHERJEE must have 0 visits');
  assert.strictEqual(tamashish.overallStatus, 'PENDING', 'DR.TAMASHISH MUKHERJEE must be PENDING');

  const catB = res.categorySummaries.find(c => c.category === 'B')!;
  assert.strictEqual(catB.assignedDoctors, 16, 'Cat B assigned = 16');
  assert.strictEqual(catB.drsMet, 14, 'Cat B met = 14');
  assert.strictEqual(catB.pendingDrs, 2, 'Cat B pending = 2 (Binayak + Tamashish)');

  const catC = res.categorySummaries.find(c => c.category === 'C')!;
  assert.strictEqual(catC.assignedDoctors, 40, 'Cat C assigned = 40');
  assert.strictEqual(catC.drsMet, 36, 'Cat C visited in Oct = 36');
  assert.strictEqual(catC.pendingDrs, 0, 'Cat C pendingDrs = 0 without previous month (not falsely penalized as 1-mo defaulter)');
  assert.strictEqual(catC.pendingRotationDrs, 4, 'Cat C unvisited rotation count = 4');

  assert.strictEqual(res.overallSummary.totalPendingDrs, 2, 'Total Pending Drs (1-mo only) = 2 (Binayak + Tamashish)');
  console.log('✓ Part 1 Passed: Shantanu Oct dates fixed, Binayak & Tamashish flagged Pending, C-Class excluded from 1-mo defaulters.');
}

// =========================================================================
// PART 2: Option A - October + November (A & B = Nov only, C = Oct + Nov 45d)
// =========================================================================
{
  console.log('\n--- 2. Testing Option A: 2-Month Lookback (Oct + Nov, Primary = Nov) ---');
  const mkDoc = (id: string, name: string, category: 'A' | 'B' | 'C'): AssignedDoctor => ({
    id,
    srNo: id,
    city: 'KOLKATA',
    rawName: name,
    normalizedName: normalizeDoctorName(name),
    hospital: 'APOLLO',
    category,
  });

  const mkAct = (id: string, date: string, name: string): NormalizedActivity => {
    const [y, m, d] = date.split('-').map(Number);
    return {
      id,
      date,
      parsedDate: new Date(y, m - 1, d),
      city: 'KOLKATA',
      originalCustomerText: name,
      customerNames: [name],
      activityType: 'DOCTOR_VISIT',
      sourceRowNumber: 1,
    };
  };

  const doctors: AssignedDoctor[] = [
    mkDoc('A1', 'Dr Alpha', 'A'),   // Visited 2x in Oct, 0x in Nov -> MUST be PENDING in Nov
    mkDoc('B1', 'Dr Beta', 'B'),    // Visited 1x in Oct, 0x in Nov -> MUST be PENDING in Nov
    mkDoc('B2', 'Dr Gamma', 'B'),   // Visited 1x in Oct, 1x in Nov -> MUST be COMPLIANT (1 visit, NOT repeated)
    mkDoc('C1', 'Dr C_Nov', 'C'),   // Visited in Nov -> ROTATION COMPLIANT
    mkDoc('C2', 'Dr C_OctRecent', 'C'), // 0 in Nov, visited Oct 20 (41d before Nov 30 <= 45) -> ROTATION COMPLIANT
    mkDoc('C3', 'Dr C_OctOld', 'C'),    // 0 in Nov, visited Oct 10 (51d before Nov 30 > 45) -> OVERDUE (6d overdue)
    mkDoc('C4', 'Dr C_Untouched', 'C'), // 0 in Oct, 0 in Nov -> OVERDUE
  ];

  const octActivities: NormalizedActivity[] = [
    mkAct('o1', '2026-10-05', 'Dr Alpha'),
    mkAct('o2', '2026-10-22', 'Dr Alpha'),
    mkAct('o3', '2026-10-12', 'Dr Beta'),
    mkAct('o4', '2026-10-15', 'Dr Gamma'),
    mkAct('o5', '2026-10-20', 'Dr C_OctRecent'),
    mkAct('o6', '2026-10-10', 'Dr C_OctOld'),
  ];

  const novActivities: NormalizedActivity[] = [
    mkAct('n1', '2026-11-18', 'Dr Gamma'),
    mkAct('n2', '2026-11-10', 'Dr C_Nov'),
  ];

  // Test 2A: Explicit previousMonthActivities parameter (Option A UI flow)
  const resExplicit = analyzeReport(
    doctors,
    novActivities,
    { month: 'November', year: 2026 },
    'Shantanu',
    {},
    'single',
    octActivities
  );

  // Check A & B strictly use November ONLY
  const recA1 = resExplicit.doctorRecords.find(r => r.doctor.id === 'A1')!;
  const recB1 = resExplicit.doctorRecords.find(r => r.doctor.id === 'B1')!;
  const recB2 = resExplicit.doctorRecords.find(r => r.doctor.id === 'B2')!;

  assert.strictEqual(recA1.actualVisits, 0, 'A1 must have 0 Nov visits (Oct visits ignored)');
  assert.strictEqual(recA1.overallStatus, 'PENDING', 'A1 must be PENDING in Nov');
  assert.strictEqual(recB1.actualVisits, 0, 'B1 must have 0 Nov visits (Oct visit ignored)');
  assert.strictEqual(recB1.overallStatus, 'PENDING', 'B1 must be PENDING in Nov');
  assert.strictEqual(recB2.actualVisits, 1, 'B2 must have 1 Nov visit (not 2)');
  assert.strictEqual(recB2.overallStatus, 'COMPLIANT', 'B2 must be COMPLIANT');

  // Check C uses Oct + Nov 45-day rolling window relative to 2026-11-30
  const recC1 = resExplicit.doctorRecords.find(r => r.doctor.id === 'C1')!;
  const recC2 = resExplicit.doctorRecords.find(r => r.doctor.id === 'C2')!;
  const recC3 = resExplicit.doctorRecords.find(r => r.doctor.id === 'C3')!;
  const recC4 = resExplicit.doctorRecords.find(r => r.doctor.id === 'C4')!;

  assert.strictEqual(recC1.overallStatus, 'ROTATION COMPLIANT', 'C1 visited in Nov -> ROTATION COMPLIANT');
  assert.strictEqual(recC2.overallStatus, 'ROTATION COMPLIANT', 'C2 visited Oct 20 (41d <= 45d) -> ROTATION COMPLIANT');
  assert.strictEqual(recC2.lastVisitFromPreviousMonth, true, 'C2 flagged as covered from previous month');
  assert.strictEqual(recC2.daysSinceLastVisit, 41, 'C2 daysSinceLastVisit = 41');

  assert.strictEqual(recC3.overallStatus, 'OVERDUE', 'C3 visited Oct 10 (51d > 45d) -> OVERDUE');
  assert.strictEqual(recC3.overdueDays, 6, 'C3 overdueDays = 51 - 45 = 6');

  assert.strictEqual(recC4.overallStatus, 'OVERDUE', 'C4 untouched in Oct & Nov -> OVERDUE');

  // Check Summaries & Exceptions
  assert.strictEqual(resExplicit.hasPreviousMonthHistory, true);
  assert.strictEqual(resExplicit.previousMonthPeriod, 'October 2026');
  const sumC = resExplicit.categorySummaries.find(c => c.category === 'C')!;
  assert.strictEqual(sumC.drsMet, 2, 'Cat C 45d compliant = 2 (C1 + C2)');
  assert.strictEqual(sumC.pendingDrs, 2, 'Cat C overdue = 2 (C3 + C4)');
  assert.strictEqual(resExplicit.overallSummary.totalPendingDrs, 4, 'Total Pending = A1 + B1 + C3 + C4 = 4');

  const overdueExceptions = resExplicit.exceptions.filter(e => e.exceptionType === 'C-Class Overdue (>45 Days)');
  assert.strictEqual(overdueExceptions.length, 2, 'Exceptions must include C3 & C4 as C-Class Overdue (>45 Days)');

  // Check Excel export
  const wb = generateComplianceExcelWorkbook(resExplicit);
  const pendingSheetRows = XLSX.utils.sheet_to_json(wb.Sheets['Pending Doctors'], { header: 1 }) as any[][];
  const pendingNames = pendingSheetRows.slice(1).map(r => r[0]);
  assert.ok(pendingNames.includes('Dr Alpha'), 'Excel Pending Doctors includes Dr Alpha');
  assert.ok(pendingNames.includes('Dr Beta'), 'Excel Pending Doctors includes Dr Beta');
  assert.ok(pendingNames.includes('Dr C_OctOld'), 'Excel Pending Doctors includes overdue Dr C_OctOld');
  assert.ok(pendingNames.includes('Dr C_Untouched'), 'Excel Pending Doctors includes untouched Dr C_Untouched');
  assert.ok(!pendingNames.includes('Dr C_OctRecent'), 'Excel Pending Doctors excludes compliant Dr C_OctRecent');

  // Test 2B: Combined activities in single mode also isolates Nov for A/B and routes Oct to C lookback
  const resCombined = analyzeReport(
    doctors,
    [...octActivities, ...novActivities],
    { month: 'November', year: 2026 },
    'Shantanu',
    {},
    'single'
  );
  assert.strictEqual(resCombined.doctorRecords.find(r => r.doctor.id === 'A1')!.actualVisits, 0);
  assert.strictEqual(resCombined.doctorRecords.find(r => r.doctor.id === 'C2')!.overallStatus, 'ROTATION COMPLIANT');
  assert.strictEqual(resCombined.doctorRecords.find(r => r.doctor.id === 'C3')!.overallStatus, 'OVERDUE');

  console.log('✓ Part 2 Passed: A & B strictly analyzed from November only; C analyzed across Oct + Nov 45-day rolling rule!');
}

console.log('\n================================================================');
console.log('ALL SHANTANU & CATEGORY C 45-DAY LOOKBACK TESTS PASSED!');
console.log('================================================================\n');
