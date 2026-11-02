import { AssignedDoctor, NormalizedActivity } from '../types/analyzer';
import { analyzeReport } from '../analysis/analyzeReport';
import { normalizeDoctorName } from '../analysis/normalizeDoctorName';
import { matchDoctorCandidateName } from '../analysis/matchDoctor';
import { parseExcelDate } from '../utils/dateUtils';

function assert(condition: boolean, msg: string) {
  if (!condition) {
    throw new Error(`FAIL: ${msg}`);
  }
  console.log(`✓ PASS: ${msg}`);
}

export function runTests() {
  console.log('=====================================================');
  console.log('TESTING PENDING DOCTORS RECONCILIATION & TOKEN MATCH');
  console.log('=====================================================\n');

  // Test 1: Date parsing (Indian DD/MM/YYYY vs MM/DD/YYYY)
  console.log('--- 1. DATE PARSER VERIFICATION ---');
  const d1 = parseExcelDate('1/4/2026').date; // Should be 1st April 2026, not 4th Jan
  assert(d1 !== null, 'd1 parsed');
  assert(d1!.getMonth() === 3, `1/4/2026 is April (month index 3, got ${d1!.getMonth()})`);
  assert(d1!.getDate() === 1, `1/4/2026 day is 1 (got ${d1!.getDate()})`);

  const d2 = parseExcelDate('12/9/2026').date; // Should be 12th Sept 2026, not 9th Dec
  assert(d2 !== null, 'd2 parsed');
  assert(d2!.getMonth() === 8, `12/9/2026 is September (month index 8, got ${d2!.getMonth()})`);
  assert(d2!.getDate() === 12, `12/9/2026 day is 12 (got ${d2!.getDate()})`);

  // Test 2: Token match ("Dr Gagan" -> "Gagan Malhotra")
  console.log('\n--- 2. FIRST-NAME TOKEN MATCHING ---');
  const docGagan: AssignedDoctor = {
    id: 'DOC_GAGAN',
    srNo: 1,
    city: 'Delhi',
    rawName: 'Dr Gagan Malhotra',
    normalizedName: normalizeDoctorName('Dr Gagan Malhotra'),
    hospital: 'Fortis',
    category: 'A',
  };

  const docPriyank: AssignedDoctor = {
    id: 'DOC_PRIYANK',
    srNo: 2,
    city: 'Delhi',
    rawName: 'Dr Priyank Sharma',
    normalizedName: normalizeDoctorName('Dr Priyank Sharma'),
    hospital: 'Max',
    category: 'B',
  };

  const docUntouched: AssignedDoctor = {
    id: 'DOC_UNTOUCHED',
    srNo: 3,
    city: 'Delhi',
    rawName: 'Dr Rajesh Kumar',
    normalizedName: normalizeDoctorName('Dr Rajesh Kumar'),
    hospital: 'AIIMS',
    category: 'A',
  };

  const masterList = [docGagan, docPriyank, docUntouched];

  // Match "Dr Gagan"
  const matchResult = matchDoctorCandidateName('Dr Gagan', 'Fortis', 'Delhi', masterList);
  assert(matchResult.matchedDoctor !== null, 'Dr Gagan matched successfully');
  assert(matchResult.matchedDoctor?.id === 'DOC_GAGAN', `Matched to Gagan Malhotra (id: ${matchResult.matchedDoctor?.id})`);
  assert(matchResult.score >= 90, `Score >= 90 (got ${matchResult.score})`);

  // Test 3: Reconciliation (Assigned = Met + Pending)
  console.log('\n--- 3. PENDING DOCTOR RECONCILIATION ---');
  // Scenario:
  // - Gagan (Cat A): Visited 1 time (partial visit, quota requires 2/month)
  // - Priyank (Cat B): Visited 1 time (quota requires 1/month)
  // - Rajesh (Cat A): Visited 0 times (untouched)
  // Total assigned: 3 doctors (2 Cat A, 1 Cat B)
  // Doctors met: 2 (Gagan + Priyank)
  // Pending doctors (0 visits): 1 (Rajesh)
  // Math must strictly hold: Assigned (3) = Met (2) + Pending (1)
  // For Cat A: Assigned (2) = Met (1, Gagan) + Pending (1, Rajesh)
  // For Cat B: Assigned (1) = Met (1, Priyank) + Pending (0)

  const activities: NormalizedActivity[] = [
    {
      id: 'act1',
      date: '2026-04-10',
      parsedDate: new Date('2026-04-10'),
      customerNames: ['Dr Gagan'],
      originalCustomerText: 'Dr Gagan',
      activityType: 'DOCTOR_VISIT',
      sourceRowNumber: 1,
    },
    {
      id: 'act2',
      date: '2026-04-12',
      parsedDate: new Date('2026-04-12'),
      customerNames: ['Dr Priyank'],
      originalCustomerText: 'Dr Priyank',
      activityType: 'DOCTOR_VISIT',
      sourceRowNumber: 2,
    },
  ];

  // A. Single Month Mode
  console.log('\nTesting Single Month Mode:');
  const singleResult = analyzeReport(masterList, activities, { month: 'April', year: 2026 }, 'Febsin', {}, 'single');
  const catASingle = singleResult.categorySummaries.find(c => c.category === 'A')!;
  const catBSingle = singleResult.categorySummaries.find(c => c.category === 'B')!;

  assert(catASingle.assignedDoctors === 2, `Cat A assignedDoctors = 2`);
  assert(catASingle.drsMet === 1, `Cat A drsMet = 1 (Gagan)`);
  assert(catASingle.pendingDrs === 1, `Cat A pendingDrs = 1 (Rajesh, 0 visits)`);
  assert(catASingle.assignedDoctors === catASingle.drsMet + catASingle.pendingDrs, 'Cat A: Assigned == Met + Pending (2 == 1 + 1)');

  assert(catBSingle.assignedDoctors === 1, `Cat B assignedDoctors = 1`);
  assert(catBSingle.drsMet === 1, `Cat B drsMet = 1 (Priyank)`);
  assert(catBSingle.pendingDrs === 0, `Cat B pendingDrs = 0`);
  assert(catBSingle.assignedDoctors === catBSingle.drsMet + catBSingle.pendingDrs, 'Cat B: Assigned == Met + Pending (1 == 1 + 0)');

  const totalSingle = singleResult.overallSummary;
  assert(totalSingle.totalAssigned === 3, `Total assigned = 3`);
  assert(totalSingle.totalDrsMet === 2, `Total doctors met = 2`);
  assert(totalSingle.totalPendingDrs === 1, `Total pending doctors = 1`);
  assert(totalSingle.totalAssigned === totalSingle.totalDrsMet + totalSingle.totalPendingDrs, 'Total: Assigned == Met + Pending (3 == 2 + 1)');

  // B. Six Month Mode
  console.log('\nTesting Six Month Mode:');
  const multiResult = analyzeReport(masterList, activities, { month: 'April', year: 2026 }, 'Febsin', {}, 'six_months');
  const catAMulti = multiResult.categorySummaries.find(c => c.category === 'A')!;
  const catBMulti = multiResult.categorySummaries.find(c => c.category === 'B')!;
  const totalMulti = multiResult.overallSummary;

  assert(catAMulti.assignedDoctors === 2, `Multi Cat A assignedDoctors = 2`);
  assert(catAMulti.drsMet === 1, `Multi Cat A drsMet = 1`);
  assert(catAMulti.pendingDrs === 1, `Multi Cat A pendingDrs = 1 (Rajesh with 0 visits across 6 months)`);
  assert(catAMulti.assignedDoctors === catAMulti.drsMet + catAMulti.pendingDrs, 'Multi Cat A: Assigned == Met + Pending (2 == 1 + 1)');

  assert(catBMulti.assignedDoctors === 1, `Multi Cat B assignedDoctors = 1`);
  assert(catBMulti.drsMet === 1, `Multi Cat B drsMet = 1`);
  assert(catBMulti.pendingDrs === 0, `Multi Cat B pendingDrs = 0`);
  assert(catBMulti.assignedDoctors === catBMulti.drsMet + catBMulti.pendingDrs, 'Multi Cat B: Assigned == Met + Pending (1 == 1 + 0)');

  assert(totalMulti.totalAssigned === 3, `Multi Total assigned = 3`);
  assert(totalMulti.totalDrsMet === 2, `Multi Total doctors met = 2`);
  assert(totalMulti.totalPendingDrs === 1, `Multi Total pending doctors = 1`);
  assert(totalMulti.totalAssigned === totalMulti.totalDrsMet + totalMulti.totalPendingDrs, 'Multi Total: Assigned == Met + Pending (3 == 2 + 1)');

  console.log('\n=====================================================');
  console.log('ALL PENDING & TOKEN MATCHING VERIFICATIONS PASSED!');
  console.log('=====================================================\n');
}

runTests();
