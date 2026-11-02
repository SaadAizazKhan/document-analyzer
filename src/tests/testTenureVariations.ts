import { AssignedDoctor, NormalizedActivity } from '../types/analyzer';
import { analyzeReport } from '../analysis/analyzeReport';
import { normalizeDoctorName } from '../analysis/normalizeDoctorName';
import { generateComplianceExcelWorkbook } from '../services/excelExporter';

function assert(condition: boolean, msg: string) {
  if (!condition) {
    throw new Error(`FAIL: ${msg}`);
  }
  console.log(`✓ PASS: ${msg}`);
}

export function testTenureVariations() {
  console.log('================================================================');
  console.log('TESTING EMPLOYEES WITH LESS THAN 6 MONTHS (3 & 4 MONTHS)');
  console.log('================================================================\n');

  const doc1: AssignedDoctor = {
    id: 'DOC_1',
    srNo: 1,
    city: 'Mumbai',
    rawName: 'Dr Sharma',
    normalizedName: normalizeDoctorName('Dr Sharma'),
    hospital: 'Lilavati',
    category: 'A', // Requires 2 visits/month
  };

  const doc2: AssignedDoctor = {
    id: 'DOC_2',
    srNo: 2,
    city: 'Mumbai',
    rawName: 'Dr Mehta',
    normalizedName: normalizeDoctorName('Dr Mehta'),
    hospital: 'Hinduja',
    category: 'B', // Requires 1 visit/month
  };

  const doctors = [doc1, doc2];

  // -------------------------------------------------------------
  // Test Case 1: 3-Month Employee (Joined in July: Jul, Aug, Sep)
  // -------------------------------------------------------------
  console.log('--- TEST 1: 3-MONTH EMPLOYEE (July to September) ---');
  const activities3Mos: NormalizedActivity[] = [
    // July
    { id: '1', date: '2026-07-05', parsedDate: new Date('2026-07-05'), customerNames: ['Dr Sharma'], originalCustomerText: 'Dr Sharma', activityType: 'DOCTOR_VISIT', sourceRowNumber: 1 },
    { id: '2', date: '2026-07-20', parsedDate: new Date('2026-07-20'), customerNames: ['Dr Sharma'], originalCustomerText: 'Dr Sharma', activityType: 'DOCTOR_VISIT', sourceRowNumber: 2 },
    { id: '3', date: '2026-07-15', parsedDate: new Date('2026-07-15'), customerNames: ['Dr Mehta'], originalCustomerText: 'Dr Mehta', activityType: 'DOCTOR_VISIT', sourceRowNumber: 3 },
    // August
    { id: '4', date: '2026-08-05', parsedDate: new Date('2026-08-05'), customerNames: ['Dr Sharma'], originalCustomerText: 'Dr Sharma', activityType: 'DOCTOR_VISIT', sourceRowNumber: 4 },
    { id: '5', date: '2026-08-20', parsedDate: new Date('2026-08-20'), customerNames: ['Dr Sharma'], originalCustomerText: 'Dr Sharma', activityType: 'DOCTOR_VISIT', sourceRowNumber: 5 },
    { id: '6', date: '2026-08-15', parsedDate: new Date('2026-08-15'), customerNames: ['Dr Mehta'], originalCustomerText: 'Dr Mehta', activityType: 'DOCTOR_VISIT', sourceRowNumber: 6 },
    // September
    { id: '7', date: '2026-09-05', parsedDate: new Date('2026-09-05'), customerNames: ['Dr Sharma'], originalCustomerText: 'Dr Sharma', activityType: 'DOCTOR_VISIT', sourceRowNumber: 7 },
    { id: '8', date: '2026-09-20', parsedDate: new Date('2026-09-20'), customerNames: ['Dr Sharma'], originalCustomerText: 'Dr Sharma', activityType: 'DOCTOR_VISIT', sourceRowNumber: 8 },
    { id: '9', date: '2026-09-15', parsedDate: new Date('2026-09-15'), customerNames: ['Dr Mehta'], originalCustomerText: 'Dr Mehta', activityType: 'DOCTOR_VISIT', sourceRowNumber: 9 },
  ];

  const res3 = analyzeReport(
    doctors,
    activities3Mos,
    { month: 'September', year: 2026 },
    'NewJoiner_3Months',
    {},
    'six_months'
  );

  console.log(`Detected Months: ${res3.monthsList?.join(', ')}`);
  console.log(`Period Display: ${res3.periodDisplay}`);
  assert(res3.monthsList?.length === 3, 'Exactly 3 months detected');
  assert(Boolean(res3.periodDisplay?.includes('3 Months')), 'Period display reflects (3 Months)');

  const rowA3 = res3.managementSummaryRows?.find(r => r.categoryKey === 'Class A')!;
  const rowB3 = res3.managementSummaryRows?.find(r => r.categoryKey === 'Class B')!;
  const rowTotal3 = res3.managementSummaryRows?.find(r => r.categoryKey === 'Total Assigned List')!;

  assert(rowA3.visitsRequired === 6, `Class A visits required = 6 (1 doc * 3 mos * 2 visits) [got ${rowA3.visitsRequired}]`);
  assert(rowA3.visitsCompleted === 6, `Class A visits completed = 6 [got ${rowA3.visitsCompleted}]`);
  assert(rowA3.fullyCompliant === 1, `Class A fully compliant = 1`);

  assert(rowB3.visitsRequired === 3, `Class B visits required = 3 (1 doc * 3 mos * 1 visit) [got ${rowB3.visitsRequired}]`);
  assert(rowB3.visitsCompleted === 3, `Class B visits completed = 3 [got ${rowB3.visitsCompleted}]`);
  assert(rowB3.fullyCompliant === 1, `Class B fully compliant = 1`);

  assert(rowTotal3.visitsRequired === 9, `Total visits required = 9 (6 + 3) [got ${rowTotal3.visitsRequired}]`);
  assert(rowTotal3.targetAchievementFormatted === '100.0%', `Total achievement is 100.0%`);

  // -------------------------------------------------------------
  // Test Case 2: 4-Month Employee (Joined in June: Jun, Jul, Aug, Sep)
  // -------------------------------------------------------------
  console.log('\n--- TEST 2: 4-MONTH EMPLOYEE (June to September) ---');
  const activities4Mos: NormalizedActivity[] = [
    // June
    { id: '10', date: '2026-06-05', parsedDate: new Date('2026-06-05'), customerNames: ['Dr Sharma'], originalCustomerText: 'Dr Sharma', activityType: 'DOCTOR_VISIT', sourceRowNumber: 10 },
    { id: '11', date: '2026-06-20', parsedDate: new Date('2026-06-20'), customerNames: ['Dr Sharma'], originalCustomerText: 'Dr Sharma', activityType: 'DOCTOR_VISIT', sourceRowNumber: 11 },
    { id: '12', date: '2026-06-15', parsedDate: new Date('2026-06-15'), customerNames: ['Dr Mehta'], originalCustomerText: 'Dr Mehta', activityType: 'DOCTOR_VISIT', sourceRowNumber: 12 },
    ...activities3Mos,
  ];

  const res4 = analyzeReport(
    doctors,
    activities4Mos,
    { month: 'September', year: 2026 },
    'NewJoiner_4Months',
    {},
    'six_months'
  );

  console.log(`Detected Months: ${res4.monthsList?.join(', ')}`);
  console.log(`Period Display: ${res4.periodDisplay}`);
  assert(res4.monthsList?.length === 4, 'Exactly 4 months detected');
  assert(Boolean(res4.periodDisplay?.includes('4 Months')), 'Period display reflects (4 Months)');

  const rowA4 = res4.managementSummaryRows?.find(r => r.categoryKey === 'Class A')!;
  const rowB4 = res4.managementSummaryRows?.find(r => r.categoryKey === 'Class B')!;
  const rowTotal4 = res4.managementSummaryRows?.find(r => r.categoryKey === 'Total Assigned List')!;

  assert(rowA4.visitsRequired === 8, `Class A visits required = 8 (1 doc * 4 mos * 2 visits) [got ${rowA4.visitsRequired}]`);
  assert(rowA4.visitsCompleted === 8, `Class A visits completed = 8 [got ${rowA4.visitsCompleted}]`);
  assert(rowB4.visitsRequired === 4, `Class B visits required = 4 (1 doc * 4 mos * 1 visit) [got ${rowB4.visitsRequired}]`);
  assert(rowB4.visitsCompleted === 4, `Class B visits completed = 4 [got ${rowB4.visitsCompleted}]`);
  assert(rowTotal4.visitsRequired === 12, `Total visits required = 12 (8 + 4) [got ${rowTotal4.visitsRequired}]`);
  assert(rowTotal4.targetAchievementFormatted === '100.0%', `Total achievement is 100.0%`);

  // Verify Excel generation does not throw
  const wb3 = generateComplianceExcelWorkbook(res3);
  const wb4 = generateComplianceExcelWorkbook(res4);
  assert(wb3.SheetNames.includes('Executive Summary'), '3-Month Excel workbook generated with Executive Summary');
  assert(wb3.SheetNames.includes('Doctor Analysis'), '3-Month Excel workbook generated with Doctor Analysis');
  assert(wb3.SheetNames.includes('Pending Doctors'), '3-Month Excel workbook generated with Pending Doctors');
  assert(wb4.SheetNames.includes('Executive Summary'), '4-Month Excel workbook generated with Executive Summary');

  console.log('\n================================================================');
  console.log('ALL TENURE VARIATION TESTS (3 & 4 MONTHS) PASSED PERFECTLY!');
  console.log('================================================================\n');
}

testTenureVariations();
