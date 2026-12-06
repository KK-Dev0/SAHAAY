import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { chromium } from 'playwright';
import { GoogleGenAI } from '@google/genai';
import { loadServerConfig, validateConfiguredModelNames } from '../src/server/config/env.js';
import { createApp } from '../src/server/app.js';
import { GeminiLlmClient, type LlmClient } from '../src/server/services/llmClient.js';
import { CaseSchema } from '../src/shared/schemas.js';

function makeToneWavBase64(durationSec = 1, sampleRate = 16000): string {
  const numSamples = durationSec * sampleRate;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 8000);
    buf.writeInt16LE(sample, 44 + i * 2);
  }
  return buf.toString('base64');
}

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
    console.log(JSON.stringify({ ok: false, reason: 'GEMINI_API_KEY missing' }));
    process.exitCode = 1;
    return;
  }

  // 1. Check current google_search grounding billing status honestly
  let groundingCheck: { available: boolean; status?: string };
  try {
    const ai = new GoogleGenAI({ apiKey: config.geminiApiKey, httpOptions: { timeout: 15_000 } });
    await ai.models.generateContent({
      model: config.modelFast,
      contents: 'India national emergency number',
      config: { tools: [{ googleSearch: {} }] },
    });
    groundingCheck = { available: true };
  } catch (err) {
    const msg = (err as Error).message;
    groundingCheck = {
      available: false,
      status: msg.includes('429') ? 'HTTP_429_NO_BILLING' : msg.slice(0, 120),
    };
  }

  const rawLlm = new GeminiLlmClient({
    apiKey: config.geminiApiKey,
    modelFast: config.modelFast,
    modelStrong: config.modelStrong,
  });
  const avail = await rawLlm.listAvailableModels();
  validateConfiguredModelNames([config.modelFast, config.modelStrong], avail);

  const callErrors: string[] = [];
  const withBounded503Retry = async <T>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      const msg = (e as Error).message;
      if (msg.includes('503')) {
        await new Promise((r) => setTimeout(r, 4000));
        return await fn();
      }
      throw e;
    }
  };

  const llmClient: LlmClient = {
    mode: rawLlm.mode,
    listAvailableModels: () => rawLlm.listAvailableModels(),
    transcribeAudio: async (req, sig) => {
      try {
        return await withBounded503Retry(() => rawLlm.transcribeAudio(req, sig));
      } catch (e) {
        callErrors.push(`STT: ${(e as Error).message}`);
        throw e;
      }
    },
    extractLaneA: async (req, sig) => {
      try {
        // Space attachment calls cleanly within Free Tier 5 RPM
        await new Promise((r) => setTimeout(r, 13_000));
        return await withBounded503Retry(() => rawLlm.extractLaneA(req, sig));
      } catch (e) {
        callErrors.push(`LaneA(${req.attachment?.filename || req.voiceTranscriptContext?.filename || 'text'}): ${(e as Error).message}`);
        throw e;
      }
    },
    recomputeDownstream: async (req, sig) => {
      try {
        await new Promise((r) => setTimeout(r, 13_000));
        return await withBounded503Retry(() => rawLlm.recomputeDownstream(req, sig));
      } catch (e) {
        callErrors.push(`Recompute: ${(e as Error).message}`);
        throw e;
      }
    },
  };

  const ctx = createApp({
    config,
    llmClient,
    staticClientDir: path.resolve(process.cwd(), 'dist', 'client'),
  });
  const server = http.createServer(ctx.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Bind failed');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 2. Playwright UI render & screenshot check against built dist/client
    const browser = await chromium.launch({ headless: true });
    let playwrightUiCheck: Record<string, unknown>;
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await page.goto(baseUrl, { waitUntil: 'networkidle' });
      const headline = await page.locator('h1').textContent();
      const hasRecordVoiceBtn = await page.getByRole('button', { name: /Record Voice Note/i }).isVisible();
      await page.fill('#case-text', 'I have severe chest pain right now');
      const alertText = await page.getByRole('alert').textContent();
      const shotPath = path.resolve(
        'C:/Users/Toton Karmakar/.gemini/antigravity/brain/91f9b1bf-f847-47ef-9ecf-b1d498a2da8e/scratch/phase2_composer_triage.png'
      );
      await page.screenshot({ path: shotPath, fullPage: true });
      playwrightUiCheck = {
        ok: true,
        headline,
        hasRecordVoiceBtn,
        instantTriageTriggered: Boolean(alertText?.includes('POTENTIAL IMMEDIATE DANGER')),
        screenshotPath: shotPath,
      };
    } finally {
      await browser.close();
    }

    // 3. Live mixed voice + image + PDF request via Express
    const imgBuf = await sharp({
      create: { width: 64, height: 64, channels: 3, background: '#1e4d6b' },
    })
      .png()
      .toBuffer();

    const spokenMp3Path =
      'C:/Users/Toton Karmakar/.gemini/antigravity/brain/91f9b1bf-f847-47ef-9ecf-b1d498a2da8e/scratch/synthetic_spoken.mp3';
    const hasSpokenMp3 = fs.existsSync(spokenMp3Path) && fs.statSync(spokenMp3Path).size > 2000;
    const voicePayload = hasSpokenMp3
      ? {
          filename: 'synthetic-spoken-notice.mp3',
          declaredMime: 'audio/mpeg',
          base64Data: fs.readFileSync(spokenMp3Path).toString('base64'),
        }
      : {
          filename: 'voice-probe.wav',
          declaredMime: 'audio/wav',
          base64Data: makeToneWavBase64(1),
        };

    const analyzeRes = await fetch(`${baseUrl}/api/cases/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        selectedLanguage: 'en-IN',
        jurisdiction: 'India',
        text: 'Received synthetic municipal notice REF-2026-909 due 2026-12-28. Attaching voice note, image, and PDF.',
        adultConfirmed: true,
        attachments: [
          voicePayload,
          {
            filename: 'notice-photo.png',
            declaredMime: 'image/png',
            base64Data: imgBuf.toString('base64'),
          },
          {
            filename: 'notice-doc.pdf',
            declaredMime: 'application/pdf',
            base64Data: makeSyntheticCivicPdfBase64(),
          },
        ],
      }),
    });

    const cookie = (analyzeRes.headers.get('set-cookie') ?? '').split(';')[0];
    const analyzeBody = (await analyzeRes.json()) as { caseRecord?: unknown; error?: string };

    let liveMixedSummary: Record<string, unknown>;
    if (analyzeRes.status === 200 && analyzeBody.caseRecord) {
      const c = CaseSchema.parse(analyzeBody.caseRecord);
      let patchSummary: Record<string, unknown> = { skipped: true };
      if (c.facts.length > 0) {
        const patchRes = await fetch(
          `${baseUrl}/api/cases/${c.caseId}/facts/${c.facts[0].id}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Cookie: cookie },
            body: JSON.stringify({ value: `${c.facts[0].value} (Verified)`, userConfirmed: true }),
          }
        );
        const patchJson = (await patchRes.json()) as { caseRecord?: unknown };
        if (patchRes.status === 200 && patchJson.caseRecord) {
          const updated = CaseSchema.parse(patchJson.caseRecord);
          patchSummary = {
            status: patchRes.status,
            lastChangeSummary: updated.lastChangeSummary,
          };
        } else {
          patchSummary = { status: patchRes.status };
        }
      }

      liveMixedSummary = {
        status: analyzeRes.status,
        attachments: c.attachments.map((a) => ({
          kind: a.kind,
          status: a.status,
          error: a.error,
        })),
        voiceTranscriptsCount: c.voiceTranscripts.length,
        factsCount: c.facts.length,
        patchSummary,
      };
    } else {
      liveMixedSummary = {
        status: analyzeRes.status,
        error: analyzeBody.error,
      };
    }

    await fetch(`${baseUrl}/api/session`, {
      method: 'DELETE',
      headers: { Cookie: cookie },
    });

    console.log(
      JSON.stringify(
        {
          ok: true,
          groundingCheck,
          playwrightUiCheck,
          liveMixedSummary,
          callErrors,
        },
        null,
        2
      )
    );
  } finally {
    ctx.stop();
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  }
}

main().catch((err) => {
  console.error('PHASE2_SMOKE_FATAL:', (err as Error).message);
  process.exitCode = 1;
});
