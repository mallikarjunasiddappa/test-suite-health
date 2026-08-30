/**
 * Runnable end-to-end example: `npm run demo`.
 *
 * Four test cases with deliberately awkward properties - a placebo assertion, a skipped test with
 * no recorded start date, a duplicated pair, and a link pointing at a spec file that has been
 * deleted. Every input is inline, so the whole pipeline runs with no configuration, no API keys
 * and no network.
 */

import {
  buildReport,
  collectSignals,
  findDuplicateCoverage,
  findUnlinkedTests,
  renderReportMarkdown,
  scoreAllRisk,
  toDuplicateGroups,
  toRiskBands,
  DEFAULT_AREA_WEIGHT,
  SUGGESTED_AREA_WEIGHTS,
  type RiskInput,
  type SpecFile,
  type TraceabilityLink,
} from '../src/index';

// A fixed clock, so the numbers in this example never change under you.
const NOW = new Date('2026-08-30T09:00:00.000Z');

const areaWeights = { weights: { ...SUGGESTED_AREA_WEIGHTS }, defaultWeight: DEFAULT_AREA_WEIGHT };

const specs: SpecFile[] = [
  {
    path: 'tests/refund.spec.ts',
    content: `import { test, expect } from '@playwright/test';

test('refund over 30 days is rejected', async ({ page }) => {
  await page.goto('/orders/1');
  await page.getByRole('button', { name: 'Refund' }).click();
  expect(true).toBe(true);
});
`,
  },
  {
    path: 'tests/login.spec.ts',
    content: `import { test, expect } from '@playwright/test';

test.skip('login with an expired password', async ({ page }) => {
  await expect(page.locator('#error')).toHaveText('Your password has expired');
});
`,
  },
  {
    path: 'tests/about.spec.ts',
    content: `import { test, expect } from '@playwright/test';

test('about page renders', async ({ page }) => {
  await expect(page.locator('#about')).toBeVisible();
});
`,
  },
  {
    path: 'tests/orphan.spec.ts',
    content: `import { test, expect } from '@playwright/test';

test('nothing links to this test', async ({ page }) => {
  await expect(page.locator('#total')).toHaveText('120 kr');
});
`,
  },
];

const link = (
  externalCaseId: string,
  testFilePath: string,
  testTitle: string,
  syncState: TraceabilityLink['syncState'] = 'IN_SYNC',
): TraceabilityLink => ({
  requirementKey: 'PROJ-101',
  externalCaseId,
  testFilePath,
  testTitle,
  syncState,
});

const traceability: TraceabilityLink[] = [
  link('C-1', 'tests/refund.spec.ts', 'refund over 30 days is rejected'),
  link('C-2', 'tests/login.spec.ts', 'login with an expired password'),
  link('C-3', 'tests/about.spec.ts', 'about page renders'),
  // Points at a file somebody deleted. The case must still appear in the report.
  link('C-4', 'tests/refund-duplicate.spec.ts', 'refund over thirty days is rejected'),
];

const riskInputs: RiskInput[] = [
  {
    caseId: 'C-1',
    areas: ['payments'],
    blocksRelease: true,
    execution: { totalRuns: 412, failedRuns: 0, lastRunAt: '2026-08-29T00:00:00.000Z' },
  },
  {
    caseId: 'C-2',
    areas: ['auth'],
    blocksRelease: true,
    execution: { totalRuns: 0, failedRuns: 0, lastRunAt: null },
  },
  {
    caseId: 'C-3',
    areas: ['about'],
    blocksRelease: false,
    execution: { totalRuns: 900, failedRuns: 2, lastRunAt: '2026-08-29T00:00:00.000Z' },
  },
  {
    caseId: 'C-4',
    areas: ['payments'],
    blocksRelease: true,
    execution: { totalRuns: 88, failedRuns: 3, lastRunAt: '2026-08-29T00:00:00.000Z' },
  },
];

const duplicatePairs = findDuplicateCoverage([
  {
    caseId: 'C-1',
    title: 'Refund over 30 days is rejected',
    body: [
      'Open an order older than 30 days',
      'Choose refund',
      'The refund is rejected with an explanation',
    ],
  },
  {
    caseId: 'C-4',
    title: 'Refund over thirty days is rejected',
    body: [
      'Open an order older than 30 days',
      'Choose refund',
      'The refund is rejected with an explanation',
    ],
  },
  {
    caseId: 'C-3',
    title: 'About page renders',
    body: ['Open the about page', 'The company description is shown'],
  },
]);

const riskScores = scoreAllRisk(riskInputs, areaWeights);

const collected = collectSignals({
  cases: [
    { caseId: 'C-1', title: 'Refund over 30 days is rejected' },
    { caseId: 'C-2', title: 'Login with an expired password' },
    { caseId: 'C-3', title: 'About page renders' },
    { caseId: 'C-4', title: 'Refund over thirty days is rejected' },
  ],
  traceability,
  quarantine: [],
  specs,
  execution: riskInputs.map((input) => ({ caseId: input.caseId, ...input.execution })),
  duplicateGroups: toDuplicateGroups(duplicatePairs),
  riskBands: toRiskBands(riskScores),
  now: NOW,
});

const report = buildReport({
  records: collected.records,
  riskScores,
  analysisByCaseId: collected.analysisByCaseId,
  duplicatePairs,
  warnings: collected.warnings,
  unlinkedTests: findUnlinkedTests(specs, traceability),
  now: NOW,
});

console.log(renderReportMarkdown(report));
