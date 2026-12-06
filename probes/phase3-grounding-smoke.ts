import { loadServerConfig } from '../src/server/config/env.js';
import { GeminiGroundingClient } from '../src/server/services/groundingClient.js';

async function main() {
  const config = loadServerConfig();
  if (!config.geminiApiKey) {
    console.log(JSON.stringify({ ok: false, reason: 'GEMINI_API_KEY missing' }, null, 2));
    process.exitCode = 1;
    return;
  }

  // Probe live Gemini google_search grounding explicitly (without responseJsonSchema)
  const liveProbeClient = new GeminiGroundingClient({
    apiKey: config.geminiApiKey,
    model: config.modelFast,
    available: true,
  });

  const liveSearchResult = await liveProbeClient.searchClaim(
    'official deadline to reply DRC-01 GST Act India official'
  );

  // Also test configured graceful degradation mode (available: config.groundingAvailable)
  const configuredClient = new GeminiGroundingClient({
    apiKey: config.geminiApiKey,
    model: config.modelFast,
    available: config.groundingAvailable,
  });
  const degradedResult = await configuredClient.searchClaim(
    'official deadline to reply DRC-01 GST Act India official'
  );

  console.log(
    JSON.stringify(
      {
        configuredGroundingAvailable: config.groundingAvailable,
        liveSearchAttempt: {
          ok: liveSearchResult.ok,
          errorCode: liveSearchResult.errorCode ?? null,
          errorMessage: liveSearchResult.errorMessage ?? null,
          chunkCount: liveSearchResult.chunks.length,
          supportCount: liveSearchResult.supports.length,
        },
        configuredDegradationCheck: {
          ok: degradedResult.ok,
          errorCode: degradedResult.errorCode ?? null,
          errorMessage: degradedResult.errorMessage ?? null,
        },
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('PHASE3_PROBE_ERROR:', (err as Error).message);
  process.exitCode = 1;
});
