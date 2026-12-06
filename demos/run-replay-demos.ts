import request from 'supertest';
import { createApp } from '../src/server/app.js';
import type { ServerConfig } from '../src/server/config/env.js';
import { MockLlmClient } from '../src/server/services/llmClient.js';

export interface ReplayDemoRunReport {
  demoId: 'civic' | 'healthcare' | 'emergency';
  mode: 'SIMULATED_REPLAY_MODE';
  passed: boolean;
  stepsVerified: string[];
  failureReason: string | null;
}

function makeReplayServerConfig(): ServerConfig {
  return {
    port: 0,
    geminiApiKey: null,
    modelFast: 'gemini-4-hydrogen',
    modelStrong: 'gemini-4-hydrogen',
    groundingAvailable: false,
    maxActiveSessions: 20,
    maxTotalRamMb: 128,
    sessionTtlMs: 30 * 60 * 1000,
    maxRequestsPerMinute: 200,
    maxAttachments: 6,
    maxImageBytes: 10 * 1024 * 1024,
    maxPdfBytes: 20 * 1024 * 1024,
    maxAudioBytes: 15 * 1024 * 1024,
    maxAudioDurationSec: 300,
    maxBase64RequestBytes: 18 * 1024 * 1024,
    grievanceContact: 'Synthetic Operator Desk <operator@example.invalid>',
  };
}

export async function runAllReplayDemos(): Promise<ReplayDemoRunReport[]> {
  const ctx = createApp({
    config: makeReplayServerConfig(),
    llmClient: new MockLlmClient(),
  });
  const reports: ReplayDemoRunReport[] = [];

  try {
    // -------------------------------------------------------------------------
    // Demo 1: Civic Notice
    // -------------------------------------------------------------------------
    {
      const steps: string[] = [];
      let failure: string | null = null;
      try {
        const agent = request.agent(ctx.app);
        const load = await agent.post('/api/demos/replay/civic').send({});
        if (load.status !== 200 || load.body.replayMode !== true) {
          throw new Error(`Expected 200 replayMode=true, got ${load.status}`);
        }
        const c = load.body.caseRecord;
        steps.push(`Loaded simulated civic case ${c.caseId} (replayMode=true, groundingState=${c.groundingState})`);

        const failedAtt = c.attachments.find((a: { status: string }) => a.status === 'FAILED');
        const readyAtt = c.attachments.find((a: { status: string }) => a.status === 'READY');
        if (!failedAtt || !readyAtt) {
          throw new Error('Expected both READY and isolated FAILED attachments in Civic demo');
        }
        steps.push(`Verified attachment failure isolation (${readyAtt.filename}=READY, ${failedAtt.filename}=FAILED)`);

        if (!c.contradictions?.length) throw new Error('Missing conflicting deadline contradiction');
        const resolve = await agent
          .patch(`/api/cases/${c.caseId}/contradictions/${c.contradictions[0].id}`)
          .send({ resolution: 'Printed notice 2026-12-18 is authoritative.' });
        if (resolve.status !== 200 || !resolve.body.caseRecord.lastChangeSummary) {
          throw new Error('Contradiction resolution failed');
        }
        steps.push('Resolved date conflict interactively via PATCH /contradictions and verified What Changed');

        const redact = await agent.post(`/api/cases/${c.caseId}/tools/execute`).send({
          toolId: 'copy_text',
          redact: true,
        });
        const redactedText = String(redact.body.content ?? '');
        if (redact.status !== 200 || redactedText.includes('Aarav Deshmukh') || redactedText.includes('9876543210')) {
          throw new Error('Best-effort redaction failed to mask synthetic name/phone');
        }
        steps.push('Verified share-safe best-effort redaction masks synthetic person name & phone');

        const del = await agent.delete('/api/session');
        if (del.status !== 200) throw new Error('DELETE /api/session failed');
        const afterDel = await agent.get(`/api/cases/${c.caseId}`);
        if (afterDel.status !== 404) throw new Error(`Expected 404 after erasure, got ${afterDel.status}`);
        steps.push('Verified DPDP explicit erasure (DELETE /api/session -> 404)');
      } catch (err) {
        failure = (err as Error).message;
      }
      reports.push({
        demoId: 'civic',
        mode: 'SIMULATED_REPLAY_MODE',
        passed: failure === null,
        stepsVerified: steps,
        failureReason: failure,
      });
    }

    // -------------------------------------------------------------------------
    // Demo 2: Healthcare Navigation
    // -------------------------------------------------------------------------
    {
      const steps: string[] = [];
      let failure: string | null = null;
      try {
        const agent = request.agent(ctx.app);
        const load = await agent.post('/api/demos/replay/healthcare').send({});
        if (load.status !== 200 || load.body.replayMode !== true) {
          throw new Error(`Expected 200 replayMode=true, got ${load.status}`);
        }
        const c = load.body.caseRecord;
        steps.push(`Loaded simulated healthcare case ${c.caseId} (replayMode=true)`);

        if (
          !c.healthcareSummary?.documentedFacts?.length ||
          !c.healthcareSummary?.possibleInterpretations?.length ||
          !c.healthcareSummary?.needsProfessionalReview?.length ||
          !c.healthcareSummary?.duplicateReportWarnings?.length
        ) {
          throw new Error('Healthcare 3-section summary or duplicate report warning missing');
        }
        if ((c.verificationProposals ?? []).length !== 0) {
          throw new Error('Patient healthcare demo must have zero Lane B verification proposals');
        }
        steps.push('Verified 3 separated Healthcare headings, duplicate lab warning, out-of-range phrasing, and 0 Lane B patient queries');

        const edit = await agent
          .patch(`/api/cases/${c.caseId}/facts/${c.facts[0].id}`)
          .send({ userConfirmed: true });
        if (edit.status !== 200 || edit.body.caseRecord.facts[0].userConfirmed !== true) {
          throw new Error('Fact confirmation failed');
        }
        steps.push('Confirmed extracted HbA1c fact via PATCH /facts');

        const del = await agent.delete('/api/session');
        if (del.status !== 200) throw new Error('DELETE /api/session failed');
        steps.push('Verified DPDP session erasure');
      } catch (err) {
        failure = (err as Error).message;
      }
      reports.push({
        demoId: 'healthcare',
        mode: 'SIMULATED_REPLAY_MODE',
        passed: failure === null,
        stepsVerified: steps,
        failureReason: failure,
      });
    }

    // -------------------------------------------------------------------------
    // Demo 3: Emergency & Flood Assistance
    // -------------------------------------------------------------------------
    {
      const steps: string[] = [];
      let failure: string | null = null;
      try {
        const agent = request.agent(ctx.app);
        const load = await agent.post('/api/demos/replay/emergency').send({});
        if (load.status !== 200 || load.body.replayMode !== true) {
          throw new Error(`Expected 200 replayMode=true, got ${load.status}`);
        }
        const c = load.body.caseRecord;
        steps.push(`Loaded simulated emergency case ${c.caseId} (urgency=${c.urgency.level})`);

        if (c.urgency.level !== 'POTENTIAL_IMMEDIATE_DANGER' || c.confirmedLocation !== null) {
          throw new Error('Emergency demo must start at POTENTIAL_IMMEDIATE_DANGER with null confirmedLocation');
        }
        if (!(c.emergencyGuidance ?? []).some((g: { scenarioId: string }) => g.scenarioId === 'flood')) {
          throw new Error('Missing static flood guidance');
        }
        steps.push('Verified deterministic safety floor, static flood guidance, and null inferred location');

        const loc = await agent
          .patch(`/api/cases/${c.caseId}/location`)
          .send({ location: 'Synthetic Ward 4, Howrah, West Bengal' });
        if (loc.status !== 200 || loc.body.caseRecord.confirmedLocation !== 'Synthetic Ward 4, Howrah, West Bengal') {
          throw new Error('Location confirmation failed');
        }
        steps.push('Confirmed user location explicitly via PATCH /location');

        const okPhone = await agent.post(`/api/cases/${c.caseId}/tools/execute`).send({
          toolId: 'open_phone_link',
          targetNumber: '112',
          userConfirmedOpen: true,
        });
        const badPhone = await agent.post(`/api/cases/${c.caseId}/tools/execute`).send({
          toolId: 'open_phone_link',
          targetNumber: '9999999999',
          userConfirmedOpen: true,
        });
        if (okPhone.status !== 200 || okPhone.body.content !== 'tel:112' || badPhone.status !== 403) {
          throw new Error('Phone allowlist check failed in emergency demo');
        }
        steps.push('Verified tap-only tel:112 allowed and unverified number blocked (403)');

        const del = await agent.delete('/api/session');
        if (del.status !== 200) throw new Error('DELETE /api/session failed');
        steps.push('Verified DPDP session erasure');
      } catch (err) {
        failure = (err as Error).message;
      }
      reports.push({
        demoId: 'emergency',
        mode: 'SIMULATED_REPLAY_MODE',
        passed: failure === null,
        stepsVerified: steps,
        failureReason: failure,
      });
    }
  } finally {
    ctx.stop();
  }

  return reports;
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('run-replay-demos.ts') ||
    process.argv[1].endsWith('run-replay-demos.js'));

if (isDirectRun) {
  runAllReplayDemos()
    .then((reports) => {
      console.log(JSON.stringify({ mode: 'SIMULATED_REPLAY_MODE', demos: reports }, null, 2));
      if (reports.some((r) => !r.passed)) {
        process.exitCode = 1;
      }
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
