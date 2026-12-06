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
  const server = app.listen(config.port, '127.0.0.1', () => {
    console.log(
      `SAHAAY server listening on http://127.0.0.1:${config.port} (llmMode=${llmClient.mode}, fast=${config.modelFast}, strong=${config.modelStrong}, groundingAvailable=${groundingClient.available})`
    );
  });

  const shutdown = () => {
    stop();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('SAHAAY_STARTUP_ERROR:', (err as Error).message);
  process.exit(1);
});
