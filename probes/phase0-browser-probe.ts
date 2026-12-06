import dotenv from 'dotenv';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
import { GoogleGenAI } from '@google/genai';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

async function main() {
  const result: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
  };

  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/', (_req, res) => {
    res.setHeader('Set-Cookie', 'sahaay_probe=tok_local_123; HttpOnly; SameSite=Strict; Path=/');
    res.type('html').send(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>SAHAAY Phase 0 Browser Probe</title></head>
<body>
  <main><h1>Phase 0 Probe</h1></main>
  <script>
    window.runProbe = async () => {
      const cookieRes = await fetch('/api/cookie-check', { credentials: 'include' });
      const cookieData = await cookieRes.json();

      // Voices
      let voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
      if (window.speechSynthesis && voices.length === 0) {
        await new Promise((resolve) => {
          const t = setTimeout(resolve, 1200);
          window.speechSynthesis.onvoiceschanged = () => {
            clearTimeout(t);
            resolve();
          };
        });
        voices = window.speechSynthesis.getVoices();
      }
      const simplifiedVoices = voices.map(v => ({ name: v.name, lang: v.lang, localService: v.localService }));
      const targetVoices = {
        'en-IN': simplifiedVoices.filter(v => v.lang.toLowerCase() === 'en-in'),
        'hi-IN': simplifiedVoices.filter(v => v.lang.toLowerCase() === 'hi-in'),
        'bn-IN': simplifiedVoices.filter(v => v.lang.toLowerCase() === 'bn-in'),
        allMatchingPrefixCount: simplifiedVoices.filter(v => /^(en|hi|bn)/i.test(v.lang)).length,
        totalVoices: simplifiedVoices.length,
      };

      // MediaRecorder MIME support
      const mimeSupport = {
        'audio/webm;codecs=opus': typeof MediaRecorder !== 'undefined' ? MediaRecorder.isTypeSupported('audio/webm;codecs=opus') : false,
        'audio/webm': typeof MediaRecorder !== 'undefined' ? MediaRecorder.isTypeSupported('audio/webm') : false,
        'audio/mp4': typeof MediaRecorder !== 'undefined' ? MediaRecorder.isTypeSupported('audio/mp4') : false,
        'audio/mp4;codecs=mp4a.40.2': typeof MediaRecorder !== 'undefined' ? MediaRecorder.isTypeSupported('audio/mp4;codecs=mp4a.40.2') : false,
      };

      // Record real short WebM/Opus and MP4 clips via AudioContext
      async function recordClip(mimeType) {
        const ctx = new AudioContext();
        await ctx.resume();
        const osc = ctx.createOscillator();
        osc.frequency.value = 440;
        const gain = ctx.createGain();
        gain.gain.value = 0.2;
        const dest = ctx.createMediaStreamDestination();
        osc.connect(gain);
        gain.connect(dest);
        osc.start();
        const rec = new MediaRecorder(dest.stream, { mimeType });
        const chunks = [];
        rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
        const done = new Promise((resolve) => { rec.onstop = resolve; });
        rec.start(250);
        await new Promise((r) => setTimeout(r, 1500));
        rec.stop();
        await done;
        osc.stop();
        await ctx.close();
        const blob = new Blob(chunks, { type: rec.mimeType || mimeType });
        const buf = await blob.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return { mime: blob.type, base64: btoa(bin), bytes: bytes.length };
      }

      let recordedWebmBase64 = null;
      let recordedMime = null;
      let recordError = null;
      try {
        const recMime = mimeSupport['audio/webm;codecs=opus'] ? 'audio/webm;codecs=opus' : 'audio/webm';
        const out = await recordClip(recMime);
        recordedMime = out.mime;
        recordedWebmBase64 = out.base64;
      } catch (e) {
        recordError = String(e);
      }

      let recordedMp4Base64 = null;
      let recordedMp4Mime = null;
      let recordMp4Error = null;
      if (mimeSupport['audio/mp4']) {
        try {
          const outMp4 = await recordClip('audio/mp4');
          recordedMp4Mime = outMp4.mime;
          recordedMp4Base64 = outMp4.base64;
        } catch (e) {
          recordMp4Error = String(e);
        }
      }

      return {
        cookieData,
        targetVoices,
        mimeSupport,
        recordedMime,
        recordedWebmBytes: recordedWebmBase64 ? Math.floor(recordedWebmBase64.length * 3 / 4) : 0,
        recordedWebmBase64,
        recordError,
        recordedMp4Mime,
        recordedMp4Bytes: recordedMp4Base64 ? Math.floor(recordedMp4Base64.length * 3 / 4) : 0,
        recordedMp4Base64,
        recordMp4Error,
      };
    };
  </script>
</body>
</html>`);
  });

  app.get('/api/cookie-check', (req, res) => {
    const cookieHeader = req.headers.cookie ?? '';
    res.json({
      cookieHeaderReceived: cookieHeader.includes('sahaay_probe=tok_local_123'),
    });
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Bind failed');

  let browser;
  try {
    try {
      browser = await chromium.launch({ headless: true });
      result.playwrightLaunch = { ok: true, mode: 'bundled-chromium' };
    } catch (bundledErr) {
      browser = await chromium.launch({ headless: true, channel: 'chrome' });
      result.playwrightLaunch = { ok: true, mode: 'system-chrome', bundledErr: (bundledErr as Error).message };
    }

    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${addr.port}/`, { waitUntil: 'load' });
    const browserData = (await page.evaluate(() => (window as unknown as { runProbe: () => Promise<Record<string, unknown>> }).runProbe())) as Record<string, unknown>;

    const webmBase64 = browserData.recordedWebmBase64 as string | null;
    const mp4Base64 = browserData.recordedMp4Base64 as string | null;
    delete browserData.recordedWebmBase64;
    delete browserData.recordedMp4Base64;
    result.browserData = browserData;

    // Test recorded Chromium audio/webm;codecs=opus and audio/mp4 directly against Gemini if available
    if ((webmBase64 || mp4Base64) && process.env.GEMINI_API_KEY) {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      // Find fast model from models.list
      const ids: string[] = [];
      for await (const m of await ai.models.list({ config: { pageSize: 100 } })) {
        if (m.name) ids.push(m.name.replace(/^models\//, ''));
      }
      const model = ids.includes('gemini-4-hydrogen')
        ? 'gemini-4-hydrogen'
        : ids.includes('gemini-3.5-flash-lite')
          ? 'gemini-3.5-flash-lite'
          : null;

      if (model) {
        const callWith503Retry = async (mime: string, b64: string) => {
          for (let attempt = 1; attempt <= 2; attempt++) {
            try {
              const resp = await ai.models.generateContent({
                model,
                contents: [
                  { inlineData: { data: b64, mimeType: mime } },
                  'Confirm if you can decode this audio clip. Reply with 1 short sentence.',
                ],
              });
              return { ok: true, attempt, model, mimeSent: mime, responseSnippet: (resp.text ?? '').trim().slice(0, 120) };
            } catch (err) {
              const msg = (err as Error).message;
              if (attempt === 1 && msg.includes('503')) {
                await new Promise((r) => setTimeout(r, 5000));
                continue;
              }
              return { ok: false, attempt, model, mimeSent: mime, error: msg };
            }
          }
        };

        if (webmBase64) {
          result.geminiWebmOpusProbe = await callWith503Retry('audio/webm;codecs=opus', webmBase64);
          await new Promise((r) => setTimeout(r, 13000));
          result.geminiWebmPlainProbe = await callWith503Retry('audio/webm', webmBase64);
        }

        if (mp4Base64) {
          await new Promise((r) => setTimeout(r, 13000));
          result.geminiMp4Probe = await callWith503Retry('audio/mp4', mp4Base64);
        }
      }
    }
  } finally {
    if (browser) await browser.close();
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  }

  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error('BROWSER_PROBE_FATAL:', (err as Error).message);
  process.exitCode = 1;
});
