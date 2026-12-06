import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { loadServerConfig, validateConfiguredModelNames } from '../src/server/config/env.js';
import { createApp } from '../src/server/app.js';
import { GeminiLlmClient } from '../src/server/services/llmClient.js';
import { CaseSchema } from '../src/shared/schemas.js';

function makeSyntheticCivicPdfBase64(): string {
  const body =
    `%PDF-1.4\n` +
    `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n` +
    `2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n` +
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n` +
    `4 0 obj\n<< /Length 97 >>\nstream\nBT /F1 12 Tf 50 720 Td (SYNTHETIC MUNICIPAL TAX NOTICE REF-2026-909 DUE 2026-12-28) Tj ET\nendstream\nendobj\n` +
    `5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`;
  const pad10 = (n: number) => String(n).padStart(10, '0');
  const xrefOffset = Buffer.byteLength(body, 'utf8');
  const xref =
    `xref\n0 6\n` +
    `0000000000 65535 f \n` +
    `${pad10(body.indexOf('1 0 obj'))} 00000 n \n` +
    `${pad10(body.indexOf('2 0 obj'))} 00000 n \n` +
    `${pad10(body.indexOf('3 0 obj'))} 00000 n \n` +
    `${pad10(body.indexOf('4 0 obj'))} 00000 n \n` +
    `${pad10(body.indexOf('5 0 obj'))} 00000 n \n` +
    `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(body + xref, 'utf8').toString('base64');
}

async function main() {
  const config = loadServerConfig();
  if (!config.geminiApiKey) {
    console.log(JSON.stringify({ ok: false, skipped: true, reason: 'GEMINI_API_KEY not set' }));
    process.exitCode = 1;
    return;
  }

  const llmClient = new GeminiLlmClient({
    apiKey: config.geminiApiKey,
    modelFast: config.modelFast,
    modelStrong: config.modelStrong,
  });

  // 1. Validate live models.list() fail-closed check
  const availableModels = await llmClient.listAvailableModels();
  validateConfiguredModelNames([config.modelFast, config.modelStrong], availableModels);

  const ctx = createApp({ config, llmClient });
  const server = http.createServer(ctx.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Bind failed');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 2. Verify /api/capabilities
    const capRes = await fetch(`${baseUrl}/api/capabilities`);
    const capBody = (await capRes.json()) as Record<string, unknown>;

    // 3. Submit synthetic civic notice (text + synthetic PDF) to live Gemini via Express
    const analyzeRes = await fetch(`${baseUrl}/api/cases/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        selectedLanguage: 'en-IN',
        jurisdiction: 'India',
        text: 'I received a synthetic municipal notice REF-2026-909 asking for payment or reply by 2026-12-28. Contact phone +91 9876543210.',
        adultConfirmed: true,
        attachments: [
          {
            filename: 'synthetic-notice.pdf',
            declaredMime: 'application/pdf',
            base64Data: makeSyntheticCivicPdfBase64(),
          },
        ],
      }),
    });

    const cookie = analyzeRes.headers.get('set-cookie') ?? '';
    const analyzeJson = (await analyzeRes.json()) as {
      caseRecord?: unknown;
      error?: string;
    };

    if (analyzeRes.status !== 200 || !analyzeJson.caseRecord) {
      console.log(
        JSON.stringify(
          {
            ok: false,
            status: analyzeRes.status,
            error: analyzeJson.error,
          },
          null,
          2
        )
      );
      process.exitCode = 1;
      return;
    }

    const parsed = CaseSchema.parse(analyzeJson.caseRecord);

    // 4. Verify copy_text redaction tool on live case
    const toolRes = await fetch(`${baseUrl}/api/cases/${parsed.caseId}/tools/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie.split(';')[0],
      },
      body: JSON.stringify({ toolId: 'copy_text', redact: true }),
    });
    const toolJson = (await toolRes.json()) as { ok?: boolean; content?: string };

    // 5. Verify DELETE /api/session cleanup
    const delRes = await fetch(`${baseUrl}/api/session`, {
      method: 'DELETE',
      headers: { Cookie: cookie.split(';')[0] },
    });

    // 6. Verify built dist/client has no API key or GEMINI_API_KEY string
    const clientAssetsDir = path.resolve(process.cwd(), 'dist', 'client', 'assets');
    let bundleLeakDetected = false;
    if (fs.existsSync(clientAssetsDir)) {
      for (const file of fs.readdirSync(clientAssetsDir)) {
        const content = fs.readFileSync(path.join(clientAssetsDir, file), 'utf8');
        if (
          content.includes(config.geminiApiKey) ||
          content.includes('GEMINI_API_KEY')
        ) {
          bundleLeakDetected = true;
        }
      }
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          modelFast: capBody.modelFast,
          modelStrong: capBody.modelStrong,
          groundingAvailable: capBody.groundingAvailable,
          caseId: parsed.caseId,
          groundingState: parsed.groundingState,
          domains: parsed.domains,
          urgencyLevel: parsed.urgency.level,
          attachmentStatuses: parsed.attachments.map((a) => ({
            filename: a.filename,
            status: a.status,
            error: a.error,
          })),
          factsCount: parsed.facts.length,
          actionsCount: parsed.actions.length,
          redactedPhoneRemoved: toolJson.content
            ? !toolJson.content.includes('9876543210')
            : false,
          sessionDeletedStatus: delRes.status,
          bundleLeakDetected,
        },
        null,
        2
      )
    );
  } finally {
    ctx.stop();
    await new Promise<void>((resolve, reject) =>
      server.close((e) => (e ? reject(e) : resolve()))
    );
  }
}

main().catch((err) => {
  console.error('PHASE1_SMOKE_FATAL:', (err as Error).message);
  process.exitCode = 1;
});
