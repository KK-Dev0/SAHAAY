import fs from 'node:fs';
import { loadServerConfig } from '../src/server/config/env.js';
import { GeminiLlmClient } from '../src/server/services/llmClient.js';
import { AudioSttOutputSchema } from '../src/shared/schemas.js';

async function main() {
  const config = loadServerConfig();
  if (!config.geminiApiKey) throw new Error('GEMINI_API_KEY missing');
  const llm = new GeminiLlmClient({
    apiKey: config.geminiApiKey,
    modelFast: config.modelFast,
    modelStrong: config.modelStrong,
  });

  const spokenMp3Path =
    'C:/Users/Toton Karmakar/.gemini/antigravity/brain/91f9b1bf-f847-47ef-9ecf-b1d498a2da8e/scratch/synthetic_spoken.mp3';
  if (!fs.existsSync(spokenMp3Path)) {
    throw new Error(`Synthetic spoken fixture missing at ${spokenMp3Path}`);
  }

  const audioBase64 = fs.readFileSync(spokenMp3Path).toString('base64');
  const res = await llm.transcribeAudio({
    selectedLanguage: 'en-IN',
    filename: 'synthetic-spoken-notice.mp3',
    mime: 'audio/mpeg',
    base64Data: audioBase64,
  });
  const validated = AudioSttOutputSchema.parse(res);
  console.log(JSON.stringify({ ok: true, stt: validated }, null, 2));
}

main().catch((err) => {
  console.error('STT_SMOKE_ERR:', (err as Error).message);
  process.exitCode = 1;
});
