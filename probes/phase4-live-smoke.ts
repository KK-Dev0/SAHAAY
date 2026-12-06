import http from 'node:http';
import { loadServerConfig } from '../src/server/config/env.js';
import { createApp } from '../src/server/app.js';
import { GeminiLlmClient } from '../src/server/services/llmClient.js';
import { CaseSchema } from '../src/shared/schemas.js';

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function runWithOneRetry<T>(fn: () => Promise<T>): Promise<{ result?: T; error?: string; attempts: number }> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const result = await fn();
      return { result, attempts: attempt };
    } catch (err) {
      const msg = (err as Error).message || String(err);
      const is503 = msg.includes('503') || msg.includes('UNAVAILABLE');
      if (attempt === 1 && is503) {
        await sleep(5000);
        continue;
      }
      return { error: msg, attempts: attempt };
    }
  }
  return { error: 'Unknown failure', attempts: 2 };
}

async function main() {
  const config = loadServerConfig();
  if (!config.geminiApiKey) {
    console.log(JSON.stringify({ ok: false, blocked: true, reason: 'GEMINI_API_KEY missing' }, null, 2));
    process.exitCode = 1;
    return;
  }

  const llm = new GeminiLlmClient({
    apiKey: config.geminiApiKey,
    modelFast: config.modelFast,
    modelStrong: config.modelStrong,
  });

  const ctx = createApp({ config, llmClient: llm });
  const server = http.createServer(ctx.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1) Synthetic Healthcare lab note probe (no real personal/medical data)
    const healthCall = await runWithOneRetry(async () => {
      const res = await fetch(`${baseUrl}/api/cases/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selectedLanguage: 'en-IN',
          jurisdiction: 'India',
          adultConfirmed: true,
          text: 'SYNTHETIC TEST LAB RECORD ONLY: Test HbA1c 7.4 percent, printed reference range 4.0 to 5.6 percent, report date 2026-11-28. No patient name.',
        }),
      });
      const body = (await res.json()) as { caseRecord?: unknown; error?: string };
      if (!res.ok || !body.caseRecord) {
        throw new Error(`HTTP ${res.status}: ${body.error ?? 'Unknown'}`);
      }
      return {
        cookie: res.headers.get('set-cookie') ?? '',
        caseRecord: CaseSchema.parse(body.caseRecord),
      };
    });

    // Respect 5 RPM Free Tier pacing
    await sleep(14_000);

    // 2) Synthetic Emergency flood drill probe + location PATCH + open_phone_link audit test
    const emergencyCall = await runWithOneRetry(async () => {
      const res = await fetch(`${baseUrl}/api/cases/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selectedLanguage: 'en-IN',
          jurisdiction: 'India',
          adultConfirmed: true,
          text: 'SYNTHETIC EMERGENCY DRILL ONLY: Flood water rising inside the ground floor hall right now.',
        }),
      });
      const body = (await res.json()) as { caseRecord?: unknown; error?: string };
      if (!res.ok || !body.caseRecord) {
        throw new Error(`HTTP ${res.status}: ${body.error ?? 'Unknown'}`);
      }
      return {
        cookie: res.headers.get('set-cookie') ?? '',
        caseRecord: CaseSchema.parse(body.caseRecord),
      };
    });

    let emergencyPostChecks: Record<string, unknown> | null = null;
    if (emergencyCall.result) {
      const cid = emergencyCall.result.caseRecord.caseId;
      const cookie = emergencyCall.result.cookie;
      const locRes = await fetch(`${baseUrl}/api/cases/${cid}/location`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ location: 'Synthetic Civic Hall, Ward 1' }),
      });
      const okPhoneRes = await fetch(`${baseUrl}/api/cases/${cid}/tools/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ toolId: 'open_phone_link', targetNumber: '112', userConfirmedOpen: true }),
      });
      const badPhoneRes = await fetch(`${baseUrl}/api/cases/${cid}/tools/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ toolId: 'open_phone_link', targetNumber: '+91 9999999999', userConfirmedOpen: true }),
      });
      emergencyPostChecks = {
        locationPatchStatus: locRes.status,
        verifiedPhoneToolStatus: okPhoneRes.status,
        verifiedPhoneContent: ((await okPhoneRes.json()) as { content?: string }).content ?? null,
        fabricatedPhoneToolStatus: badPhoneRes.status,
      };
    }

    console.log(
      JSON.stringify(
        {
          ok: Boolean(healthCall.result || emergencyCall.result),
          model: config.modelFast,
          healthcareLive: healthCall.result
            ? {
                ok: true,
                attempts: healthCall.attempts,
                domains: healthCall.result.caseRecord.domains,
                hasHealthcareSummary: Boolean(healthCall.result.caseRecord.healthcareSummary),
                documentedFactsCount:
                  healthCall.result.caseRecord.healthcareSummary?.documentedFacts.length ?? 0,
                verificationProposalsCount:
                  healthCall.result.caseRecord.verificationProposals?.length ?? 0,
              }
            : { ok: false, attempts: healthCall.attempts, error: healthCall.error },
          emergencyLive: emergencyCall.result
            ? {
                ok: true,
                attempts: emergencyCall.attempts,
                urgencyLevel: emergencyCall.result.caseRecord.urgency.level,
                guidanceScenarios:
                  emergencyCall.result.caseRecord.emergencyGuidance?.map((g) => g.scenarioId) ?? [],
                confirmedLocationBeforePatch: emergencyCall.result.caseRecord.confirmedLocation,
                postChecks: emergencyPostChecks,
              }
            : { ok: false, attempts: emergencyCall.attempts, error: emergencyCall.error },
        },
        null,
        2
      )
    );
  } finally {
    ctx.stop();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

main().catch((err) => {
  console.error('PHASE4_LIVE_ERROR:', (err as Error).message);
  process.exitCode = 1;
});
