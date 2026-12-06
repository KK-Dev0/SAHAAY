import dotenv from 'dotenv';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { GoogleGenAI } from '@google/genai';
import * as z from 'zod';

// Load .env cleanly without ever printing the key
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const CANDIDATE_MODELS = [
  'gemini-4-hydrogen',
  'gemini-4-carbon',
  'gemini-3.5-flash-lite',
] as const;

const BANNED_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-4-argon',
] as const;

function assertValidStartupModels(availableModelIds: Set<string>, configured: string[]) {
  for (const m of configured) {
    if ((BANNED_MODELS as readonly string[]).includes(m)) {
      throw new Error(`STARTUP_FAIL_CLOSED: Configured model "${m}" is in BANNED_MODELS.`);
    }
    if (!availableModelIds.has(m)) {
      throw new Error(`STARTUP_FAIL_CLOSED: Configured model "${m}" not found in live models.list().`);
    }
  }
}

function createMinimalPdfBuffer(targetBytes = 1024): Buffer {
  // Valid minimal single-page PDF with Helvetica text "SAHAAY Phase 0 Probe PDF"
  const paddingNeeded = Math.max(0, targetBytes - 520);
  const commentPad = paddingNeeded > 0 ? `% ${'A'.repeat(paddingNeeded)}\n` : '';
  const body =
    `%PDF-1.4\n` +
    commentPad +
    `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n` +
    `2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n` +
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n` +
    `4 0 obj\n<< /Length 55 >>\nstream\nBT /F1 18 Tf 72 720 Td (SAHAAY Phase 0 Probe PDF) Tj ET\nendstream\nendobj\n` +
    `5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`;
  const offset1 = body.indexOf('1 0 obj');
  const offset2 = body.indexOf('2 0 obj');
  const offset3 = body.indexOf('3 0 obj');
  const offset4 = body.indexOf('4 0 obj');
  const offset5 = body.indexOf('5 0 obj');
  const xrefOffset = Buffer.byteLength(body, 'utf8');
  const pad10 = (n: number) => String(n).padStart(10, '0');
  const xref =
    `xref\n0 6\n` +
    `0000000000 65535 f \n` +
    `${pad10(offset1)} 00000 n \n` +
    `${pad10(offset2)} 00000 n \n` +
    `${pad10(offset3)} 00000 n \n` +
    `${pad10(offset4)} 00000 n \n` +
    `${pad10(offset5)} 00000 n \n` +
    `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(body + xref, 'utf8');
}

function createSilentWavBuffer(durationSec = 1, sampleRate = 16000): Buffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const numSamples = durationSec * sampleRate;
  const dataSize = numSamples * numChannels * (bitsPerSample / 8);
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(numChannels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * numChannels * (bitsPerSample / 8), 28);
  buf.writeUInt16LE(numChannels * (bitsPerSample / 8), 32);
  buf.writeUInt16LE(bitsPerSample, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}

async function runExpressProbe(): Promise<{
  serverStarted: boolean;
  healthPayload: Record<string, unknown>;
  keyIsolated: boolean;
  restartHandled: boolean;
}> {
  const app = express();
  app.get('/api/health', (_req, res) => {
    const key = process.env.GEMINI_API_KEY;
    res.json({
      ok: true,
      runtime: 'node-express',
      expressVersion: '5.x',
      geminiKeyPresent: typeof key === 'string' && key.trim().length > 0,
    });
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind probe port');

  const res = await fetch(`http://127.0.0.1:${addr.port}/api/health`);
  const healthPayload = (await res.json()) as Record<string, unknown>;
  const rawBody = JSON.stringify(healthPayload);
  const actualKey = process.env.GEMINI_API_KEY ?? '';
  const keyIsolated = actualKey.length > 0 && !rawBody.includes(actualKey);

  await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));

  // Verify clean child-process restart picks up updated env cleanly
  const restartHandled = await new Promise<boolean>((resolve) => {
    const child = spawn(
      process.execPath,
      ['-e', "console.log(JSON.stringify({ok: Boolean(process.env.PHASE0_SECRET_TEST === 'restarted')}))"],
      { env: { ...process.env, PHASE0_SECRET_TEST: 'restarted' }, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    let out = '';
    child.stdout.on('data', (d) => (out += d.toString()));
    child.on('close', (code) => {
      resolve(code === 0 && out.includes('"ok":true'));
    });
  });

  return {
    serverStarted: res.status === 200,
    healthPayload,
    keyIsolated,
    restartHandled,
  };
}

async function main() {
  const report: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    nodeVersion: process.version,
    platform: process.platform,
    arch: process.arch,
  };

  // 1. Live Express + Secret Injection
  const expressProbe = await runExpressProbe();
  report.expressProbe = expressProbe;

  if (!expressProbe.serverStarted || !expressProbe.healthPayload.geminiKeyPresent || !expressProbe.keyIsolated) {
    console.log(JSON.stringify({ HARD_STOP: true, report }, null, 2));
    process.exitCode = 1;
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY!;
  const ai = new GoogleGenAI({ apiKey });

  // 2. Live models.list() + Patch A validation
  const allModelIds: string[] = [];
  const pager = await ai.models.list({ config: { pageSize: 100 } });
  for await (const m of pager) {
    if (m.name) {
      allModelIds.push(m.name.replace(/^models\//, ''));
    }
  }
  const modelSet = new Set(allModelIds);
  const candidateStatus = Object.fromEntries(
    CANDIDATE_MODELS.map((id) => [id, modelSet.has(id)])
  );
  const bannedPresence = Object.fromEntries(
    BANNED_MODELS.map((id) => [id, modelSet.has(id)])
  );

  // Verify fail-closed logic with a nonexistent model
  let failClosedVerified = false;
  try {
    assertValidStartupModels(modelSet, ['nonexistent-model-probe']);
  } catch (err) {
    failClosedVerified = (err as Error).message.startsWith('STARTUP_FAIL_CLOSED');
  }

  const relevantModels = allModelIds.filter((id) => /gemini-(3|4)|flash-lite/i.test(id));
  report.modelsProbe = {
    totalModelsListed: allModelIds.length,
    relevantModels,
    candidateStatus,
    bannedPresence,
    failClosedVerified,
  };

  const fastModel = modelSet.has('gemini-4-hydrogen')
    ? 'gemini-4-hydrogen'
    : modelSet.has('gemini-3.5-flash-lite')
      ? 'gemini-3.5-flash-lite'
      : null;

  const strongModel = modelSet.has('gemini-4-carbon') ? 'gemini-4-carbon' : fastModel;

  if (!fastModel) {
    report.apiProbeSkipped = 'No candidate fast model found in models.list()';
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = 1;
    return;
  }

  // 3. Schema export + generateContent vs Interactions API
  const ProbeSchema = z.object({
    status: z.enum(['OK', 'PARTIAL']),
    note: z.string().min(1).max(100),
  });
  const jsonSchema = z.toJSONSchema(ProbeSchema);

  let generateContentStructured: Record<string, unknown>;
  try {
    const resp = await ai.models.generateContent({
      model: fastModel,
      contents: 'Return JSON with status="OK" and note="Phase 0 structured probe".',
      config: {
        responseMimeType: 'application/json',
        responseJsonSchema: jsonSchema,
      },
    });
    const parsed = ProbeSchema.parse(JSON.parse(resp.text ?? '{}'));
    generateContentStructured = { ok: true, model: fastModel, parsed };
  } catch (err) {
    generateContentStructured = { ok: false, model: fastModel, error: (err as Error).message };
  }

  let interactionsStructured: Record<string, unknown>;
  try {
    const inter = await ai.interactions.create({
      model: fastModel,
      input: 'Return JSON with status="OK" and note="Phase 0 interactions probe".',
      store: false,
      response_format: jsonSchema as Record<string, unknown>,
    });
    const outputs = (inter as unknown as { outputs?: Array<{ type?: string; text?: string }> }).outputs ?? [];
    const steps = (inter as unknown as { steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }> }).steps ?? [];
    const textFromOutputs = outputs.find((o) => o.type === 'text')?.text;
    const textFromSteps = steps
      .filter((s) => s.type === 'model_output')
      .flatMap((s) => s.content ?? [])
      .find((c) => c.type === 'text')?.text;
    const rawText = textFromOutputs ?? textFromSteps ?? '';
    const parsed = ProbeSchema.parse(JSON.parse(rawText));
    interactionsStructured = {
      ok: true,
      model: fastModel,
      responseKeys: Object.keys(inter),
      parsed,
    };
  } catch (err) {
    interactionsStructured = {
      ok: false,
      model: fastModel,
      error: (err as Error).message,
    };
  }

  report.structuredOutputProbe = {
    zodToJsonSchemaKeys: Object.keys(jsonSchema),
    generateContentStructured,
    interactionsStructured,
  };

  // 4. Inline Multimodal Probes (small WAV, mid-size PDF ~4MB, mid-size WAV ~3MB)
  const smallPdf = createMinimalPdfBuffer(2048);
  const midPdf = createMinimalPdfBuffer(4 * 1024 * 1024); // ~4 MB binary (~5.33 MB base64)
  const smallWav = createSilentWavBuffer(1, 16000); // ~32 KB
  const midWav = createSilentWavBuffer(95, 16000); // ~3.04 MB binary (~4.05 MB base64)

  const multimodalResults: Record<string, unknown> = {};

  for (const [label, buf, mimeType, prompt, model] of [
    ['small_pdf', smallPdf, 'application/pdf', 'Read the text in this PDF and reply with the exact phrase only.', strongModel!],
    ['mid_pdf_4mb', midPdf, 'application/pdf', 'Read the text in this PDF and reply with the exact phrase only.', strongModel!],
    ['small_wav', smallWav, 'audio/wav', 'Describe what you hear in 5 words or less. If silent, say "silent audio".', fastModel],
    ['mid_wav_3mb', midWav, 'audio/wav', 'Describe what you hear in 5 words or less. If silent, say "silent audio".', fastModel],
  ] as const) {
    try {
      const b64 = buf.toString('base64');
      const r = await ai.models.generateContent({
        model,
        contents: [
          { inlineData: { data: b64, mimeType } },
          prompt,
        ],
      });
      multimodalResults[label] = {
        ok: true,
        model,
        mimeType,
        rawBytes: buf.byteLength,
        base64Bytes: Buffer.byteLength(b64, 'utf8'),
        responseSnippet: (r.text ?? '').trim().slice(0, 120),
      };
    } catch (err) {
      multimodalResults[label] = {
        ok: false,
        model,
        mimeType,
        rawBytes: buf.byteLength,
        error: (err as Error).message,
      };
    }
  }
  report.multimodalProbe = multimodalResults;

  // 5. Grounding + Vertex Redirect Inspection Probe
  let groundingProbe: Record<string, unknown>;
  try {
    const gResp = await ai.models.generateContent({
      model: fastModel,
      contents: 'What is the official India national emergency number ERSS website?',
      config: {
        tools: [{ googleSearch: {} }],
      },
    });
    const gm = gResp.candidates?.[0]?.groundingMetadata;
    const chunks = gm?.groundingChunks ?? [];
    const supports = gm?.groundingSupports ?? [];
    const firstUri = chunks.find((c) => c.web?.uri)?.web?.uri ?? null;

    let redirectProbe: Record<string, unknown> | null = null;
    if (firstUri && firstUri.startsWith('https://vertexaisearch.cloud.google.com/grounding-api-redirect/')) {
      const headRes = await fetch(firstUri, {
        method: 'HEAD',
        redirect: 'manual',
        signal: AbortSignal.timeout(3000),
      });
      const headLocation = headRes.headers.get('location');
      let getStatus: number | null = null;
      let getLocation: string | null = null;
      if (!headLocation) {
        const getRes = await fetch(firstUri, {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(3000),
        });
        getStatus = getRes.status;
        getLocation = getRes.headers.get('location');
        await getRes.body?.cancel();
      }
      redirectProbe = {
        testedPrefix: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/...',
        headStatus: headRes.status,
        headLocation,
        getStatus,
        getLocation,
      };
    }

    groundingProbe = {
      GROUNDING_AVAILABLE: true,
      method: 'generateContent',
      model: fastModel,
      webSearchQueries: gm?.webSearchQueries ?? [],
      chunkCount: chunks.length,
      supportCount: supports.length,
      sampleTitles: chunks.slice(0, 3).map((c) => c.web?.title ?? null),
      redirectProbe,
    };
  } catch (err) {
    const msg = (err as Error).message;
    groundingProbe = {
      GROUNDING_AVAILABLE: false,
      is429: msg.includes('429') || /RESOURCE_EXHAUSTED|quota|billing/i.test(msg),
      error: msg,
    };
  }
  report.groundingProbe = groundingProbe;

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error('PROBE_FATAL:', (err as Error).message);
  process.exitCode = 1;
});
