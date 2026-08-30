/**
 * The shapes this project needs from the surrounding pipeline.
 *
 * Structural interfaces on purpose. In the pipeline this came from, these are zod schemas shared
 * across a dozen modules; here they are plain types, so the library has exactly one
 * runtime dependency (ts-morph, for the parser) and drops into a codebase that models these things
 * differently. Anything satisfying the shape works.
 */

/** How a case's automation relates to the requirement it came from. */
export type TraceabilityState =
  /** The requirement and the test both match the approved baseline. */
  | 'IN_SYNC'
  /** The test-management case changed after the baseline was approved. */
  | 'CASE_DRIFTED'
  /** The spec file changed after the baseline was approved. */
  | 'TEST_DRIFTED'
  /** Both changed. */
  | 'BOTH_DRIFTED'
  /** The case is gone; automation still points at it. */
  | 'ORPHANED_CASE'
  /** The automation is gone; the case still points at it. */
  | 'ORPHANED_TEST'
  /** No link record exists at all. */
  | 'UNLINKED';

/** One recorded link between a requirement, a test-management case and a spec file. */
export interface TraceabilityLink {
  /** The tracker key the case came from, e.g. a Jira issue key. */
  requirementKey: string;
  /** The test management tool's case id. */
  externalCaseId: string;
  testFilePath: string;
  /**
   * Which `test(...)` block within the file, when the file holds more than one.
   *
   * Optional because a file with exactly one test is unambiguous without it. Where a file holds
   * several and this is absent, the link is refused rather than guessed - see `collectSignals`.
   */
  testTitle?: string;
  syncState: Exclude<TraceabilityState, 'UNLINKED'>;
}

/** One test suppressed for flakiness, with the date the suppression began. */
export interface QuarantineRecord {
  testFilePath: string;
  /** Absent for a file-scoped quarantine, which suppresses every test in the file. */
  testTitle?: string;
  /** ISO date. The duration is the finding, which is why this is required here. */
  quarantinedAt: string;
}

/** One test-management case's text, for duplicate detection. */
export interface TestCaseDetail {
  id: string;
  title: string;
  description?: string | null;
  preconditions?: string | null;
  steps: Array<{ action: string; expectedResult?: string }>;
}
