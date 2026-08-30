/**
 * Public surface.
 *
 * The pipeline runs in one direction and every stage is a pure function, so it can be used whole
 * or a piece at a time:
 *
 *   parseSpecFile          source text            -> test blocks
 *   analyseSpecFiles       test blocks            -> can each test fail?
 *   findDuplicateCoverage  case text              -> measured duplicate pairs
 *   scoreAllRisk           areas + run counts     -> risk scores and bands
 *   collectSignals         all of the above       -> one record per case
 *   classifyCase           one record             -> one verdict and one action
 *   buildReport            verdicts + scores      -> the report
 *
 * Nothing here reads a file, calls an API, or looks at the clock. `now` is always a parameter.
 */

export {
  parseSpecFile,
  classifyMatcher,
  MATCHER_STRENGTH,
  type AssertionInfo,
  type MatcherStrength,
  type TestBlock,
} from './parseSpec';

export {
  analyseSpecFile,
  analyseSpecFiles,
  analyseTestBlock,
  indexAnalyses,
  testKey,
  NO_AUTOMATION_ASSERTION_STATE,
  type CannotFailCode,
  type SpecFile,
  type TestAssertionAnalysis,
} from './detectUnfailableAssertions';

export {
  findDuplicateCoverage,
  toDuplicateGroups,
  candidateFromTestCase,
  COMMON_TERM_RATIO,
  DUPLICATE_SIMILARITY_THRESHOLD,
  type DuplicateCandidate,
  type DuplicatePair,
  type FindDuplicateOptions,
} from './findDuplicateCoverage';

export {
  scoreRisk,
  scoreAllRisk,
  toRiskBands,
  compareByRisk,
  frequencyFactor,
  BLOCKING_MULTIPLIER,
  DEFAULT_AREA_WEIGHT,
  HIGH_AREA_WEIGHT,
  LOW_AREA_WEIGHT,
  SUGGESTED_AREA_WEIGHTS,
  type AreaWeightConfig,
  type RiskFactors,
  type RiskInput,
  type RiskScore,
} from './riskWeight';

export {
  collectSignals,
  findUnlinkedTests,
  DEFAULT_RISK_BAND,
  type CaseExecutionInput,
  type CollectionResult,
  type CollectionWarning,
  type CollectionWarningCode,
  type CollectSignalsInput,
  type TestCaseInput,
} from './collectSignals';

export {
  classifyCase,
  summariseSuiteHealth,
  daysSince,
  COLD_MINIMUM_RUNS,
  SUPPRESSION_ALARM_DAYS,
  type AssertionState,
  type CaseHealth,
  type CaseVerdict,
  type ExecutionHistory,
  type RecommendedAction,
  type RiskBand,
  type SuiteCaseRecord,
  type SuiteHealthSummary,
  type SuppressionState,
  type TraceabilityState,
  type VerdictReason,
} from './classify';

export {
  buildReport,
  renderReportMarkdown,
  NOT_CHECKED,
  type BuildReportInput,
  type ReportHeadline,
  type ReportRow,
  type SuiteHealthReport,
  type SuppressedRow,
} from './buildReport';

export type { QuarantineRecord, TestCaseDetail, TraceabilityLink } from './types';
