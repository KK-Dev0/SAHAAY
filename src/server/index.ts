import { loadServerConfig, validateConfiguredModelNames } from './config/env.js';
import { createApp } from './app.js';
import {
  GeminiGroundingClient,
  UnconfiguredGroundingClient,
  type GroundingClient,
} from './services/groundingClient.js';
import {
  GeminiLlmClient,
  UnconfiguredLlmClient,
  type LlmClient,
} from './services/llmClient.js';

async function start() {
  const config = loadServerConfig();
  const host = process.env.HOST?.trim() || '0.0.0.0';
  let llmClient: LlmClient;
  let groundingClient: GroundingClient;

  if (config.geminiApiKey) {
    const gemini = new GeminiLlmClient({
      apiKey: config.geminiApiKey,
      modelFast: config.modelFast,
      modelStrong: config.modelStrong,
    });
    // Patch A #2: Verify configured models exist in live models.list() and fail closed if missing
    const available = await gemini.listAvailableModels();
    validateConfiguredModelNames([config.modelFast, config.modelStrong], available);
    llmClient = gemini;
    groundingClient = new GeminiGroundingClient({
      apiKey: config.geminiApiKey,
      model: config.modelFast,
      available: config.groundingAvailable,
    });
  } else {
    llmClient = new UnconfiguredLlmClient();
    groundingClient = new UnconfiguredGroundingClient();
  }

  const { app, stop } = createApp({ config, llmClient, groundingClient });
  const server = app.listen(config.port, host, () => {
    console.log(
      `SAHAAY server listening on http://${host}:${config.port} (llmMode=${llmClient.mode}, fast=${config.modelFast}, strong=${config.modelStrong}, groundingAvailable=${groundingClient.available})`
    );
  });

  // Render reverse-proxy compatibility: keep-alive timeout above proxy idle window
  server.keepAliveTimeout = 120_000;
  server.headersTimeout = 125_000;

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`SAHAAY shutting down gracefully (${signal})...`);
    stop();
    const forceExitTimer = setTimeout(() => {
      process.exit(0);
    }, 10_000);
    forceExitTimer.unref();
    server.close(() => {
      clearTimeout(forceExitTimer);
      process.exit(0);
    });
    server.closeIdleConnections?.();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((err) => {
  console.error('SAHAAY_STARTUP_ERROR:', (err as Error).message);
  process.exit(1);
});
