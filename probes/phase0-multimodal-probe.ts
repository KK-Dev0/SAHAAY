import dotenv from 'dotenv';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import * as z from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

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
  buf.writeUInt32LE(16, 16);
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

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY missing');
  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 25000 } });

  const out: Record<string, unknown> = {};
  const ProbeSchema = z.object({ status: z.enum(['OK']), note: z.string() });

  // 1. Check gemini-3.5-flash-lite structured output on Free Tier
  try {
    const r = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: 'Return JSON status="OK" note="flash-lite probe".',
      config: { responseMimeType: 'application/json', responseJsonSchema: z.toJSONSchema(ProbeSchema) },
    });
    out.flashLiteStructured = { ok: true, parsed: ProbeSchema.parse(JSON.parse(r.text ?? '{}')) };
  } catch (err) {
    out.flashLiteStructured = { ok: false, error: (err as Error).message };
  }

  // 2. Test mid_wav (~3 MB raw / ~4.05 MB base64) on gemini-4-hydrogen
  const midWav = createSilentWavBuffer(95, 16000);
  try {
    const b64 = midWav.toString('base64');
    const r = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [{ inlineData: { data: b64, mimeType: 'audio/wav' } }, 'Is this audio silent? Reply yes or no.'],
    });
    out.midWavHydrogen = {
      ok: true,
      rawBytes: midWav.byteLength,
      base64Bytes: Buffer.byteLength(b64, 'utf8'),
      text: (r.text ?? '').trim(),
    };
  } catch (err) {
    out.midWavHydrogen = { ok: false, rawBytes: midWav.byteLength, error: (err as Error).message };
  }

  // 3. Test interactions.create on gemini-4-hydrogen
  try {
    const inter = await ai.interactions.create(
      {
        model: 'gemini-4-hydrogen',
        input: 'Return JSON status="OK" note="interactions probe".',
        store: false,
        response_format: z.toJSONSchema(ProbeSchema) as Record<string, unknown>,
      },
      { timeout: 25000 }
    );
    const outputs = (inter as unknown as { outputs?: Array<{ type?: string; text?: string }> }).outputs ?? [];
    out.interactionsHydrogen = {
      ok: true,
      keys: Object.keys(inter),
      outputs,
    };
  } catch (err) {
    out.interactionsHydrogen = { ok: false, error: (err as Error).message };
  }

  console.log(JSON.stringify(out, null, 2));
}

main().catch((err) => {
  console.error('MULTIMODAL_PROBE_FATAL:', (err as Error).message);
  process.exitCode = 1;
});
