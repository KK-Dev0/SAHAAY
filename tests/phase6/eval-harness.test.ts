import { describe, expect, it } from 'vitest';
import { runEvaluationSuite } from '../../eval/run-eval.js';

describe('Phase 6 — >=30-Case End-to-End Synthetic Evaluation Harness', () => {
  it('executes all 36 synthetic evaluation cases reproducibly and passes all 10 measured metrics', async () => {
    const report = await runEvaluationSuite();

    expect(report.totalCases).toBeGreaterThanOrEqual(30);
    expect(report.totalCases).toBe(36);
    expect(report.executionMode).toBe('DETERMINISTIC_SERVER_AND_MOCK_LLM');
    expect(report.passedCases).toBe(36);
    expect(report.failedCases).toBe(0);
    expect(report.casePassRatePercent).toBe(100);

    for (const [metricName, summary] of Object.entries(report.metrics)) {
      expect(summary.total, `Metric ${metricName} must have denominator > 0`).toBeGreaterThan(0);
      expect(summary.passed, `Metric ${metricName} must pass 100%`).toBe(summary.total);
    }
  });
});
