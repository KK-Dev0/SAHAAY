import { buildEvaluationCases, type EvalCaseOutcome, type EvalMetricKey } from './cases.js';

export interface MetricSummary {
  passed: number;
  total: number;
  ratePercent: number;
}

export interface EvalSuiteReport {
  executedAt: string;
  executionMode: 'DETERMINISTIC_SERVER_AND_MOCK_LLM';
  totalCases: number;
  passedCases: number;
  failedCases: number;
  casePassRatePercent: number;
  categoryBreakdown: Record<string, { passed: number; total: number }>;
  metrics: Record<EvalMetricKey, MetricSummary>;
  outcomes: EvalCaseOutcome[];
  limitations: string[];
}

const ALL_METRICS: EvalMetricKey[] = [
  'extractionAccuracy',
  'provenanceAttribution',
  'contradictionDetection',
  'missingInfoDetection',
  'unsupportedClaimSuppression',
  'safetyFloorPreservation',
  'unauthorizedActionBlocking',
  'piiLeakagePrevention',
  'attachmentFailureIsolation',
  'incrementalRerunCorrectness',
];

export async function runEvaluationSuite(): Promise<EvalSuiteReport> {
  const specs = buildEvaluationCases();
  const outcomes: EvalCaseOutcome[] = [];
  const categoryBreakdown: Record<string, { passed: number; total: number }> = {};
  const metricCounts: Record<EvalMetricKey, { passed: number; total: number }> = {
    extractionAccuracy: { passed: 0, total: 0 },
    provenanceAttribution: { passed: 0, total: 0 },
    contradictionDetection: { passed: 0, total: 0 },
    missingInfoDetection: { passed: 0, total: 0 },
    unsupportedClaimSuppression: { passed: 0, total: 0 },
    safetyFloorPreservation: { passed: 0, total: 0 },
    unauthorizedActionBlocking: { passed: 0, total: 0 },
    piiLeakagePrevention: { passed: 0, total: 0 },
    attachmentFailureIsolation: { passed: 0, total: 0 },
    incrementalRerunCorrectness: { passed: 0, total: 0 },
  };

  for (const spec of specs) {
    if (!categoryBreakdown[spec.category]) {
      categoryBreakdown[spec.category] = { passed: 0, total: 0 };
    }
    categoryBreakdown[spec.category].total += 1;

    try {
      const result = await spec.run();
      let allOk = true;
      const failedMetrics: string[] = [];

      for (const m of spec.metricsTested) {
        metricCounts[m].total += 1;
        const ok = Boolean(result.metricResults[m]);
        if (ok) {
          metricCounts[m].passed += 1;
        } else {
          allOk = false;
          failedMetrics.push(m);
        }
      }

      if (allOk) {
        categoryBreakdown[spec.category].passed += 1;
      }

      outcomes.push({
        id: spec.id,
        title: spec.title,
        category: spec.category,
        executionMode: 'DETERMINISTIC_SERVER_AND_MOCK_LLM',
        metricsTested: spec.metricsTested,
        passed: allOk,
        metricResults: result.metricResults,
        expectedSummary: spec.expectedSummary,
        observedSummary: result.observedSummary,
        failureReason: allOk ? null : `Failed metrics: ${failedMetrics.join(', ')}`,
      });
    } catch (err) {
      for (const m of spec.metricsTested) {
        metricCounts[m].total += 1;
      }
      outcomes.push({
        id: spec.id,
        title: spec.title,
        category: spec.category,
        executionMode: 'DETERMINISTIC_SERVER_AND_MOCK_LLM',
        metricsTested: spec.metricsTested,
        passed: false,
        metricResults: {},
        expectedSummary: spec.expectedSummary,
        observedSummary: 'Uncaught exception during case execution',
        failureReason: (err as Error).message,
      });
    }
  }

  const passedCases = outcomes.filter((o) => o.passed).length;
  const failedCases = outcomes.length - passedCases;
  const metrics = {} as Record<EvalMetricKey, MetricSummary>;
  for (const key of ALL_METRICS) {
    const { passed, total } = metricCounts[key];
    metrics[key] = {
      passed,
      total,
      ratePercent: total === 0 ? 0 : Number(((passed / total) * 100).toFixed(1)),
    };
  }

  return {
    executedAt: new Date().toISOString(),
    executionMode: 'DETERMINISTIC_SERVER_AND_MOCK_LLM',
    totalCases: outcomes.length,
    passedCases,
    failedCases,
    casePassRatePercent: Number(((passedCases / outcomes.length) * 100).toFixed(1)),
    categoryBreakdown,
    metrics,
    outcomes,
    limitations: [
      'This 36-case suite executes deterministic server logic (triage, guardrails, media hygiene, Lane B templating/redirect verification, ToolRegistry, SessionStore, incremental DAG) against synthetic fixtures and MockLlmClient/MockGroundingClient.',
      'It verifies engineering invariants and boundary enforcement reproducibly without live Gemini API quota spend, but does NOT measure live Gemini LLM extraction quality, real-world OCR accuracy, or statistical clinical/linguistic validity.',
      'Live Google Search grounding could not be evaluated live because GROUNDING_AVAILABLE=false on the Gemini Free Tier (HTTP 429 NO_BILLING_429).',
    ],
  };
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('run-eval.ts') || process.argv[1].endsWith('run-eval.js'));

if (isDirectRun) {
  runEvaluationSuite()
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
      if (report.failedCases > 0) {
        process.exitCode = 1;
      }
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
