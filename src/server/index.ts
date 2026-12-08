import type http from 'node:http';
import { pathToFileURL } from 'node:url';
import {
  isGrievanceContactConfigured,
  loadServerConfig,
  validateConfiguredModelNames,
  validatePilotStartupConfig,
} from './config/env.js';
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

export function attachGracefulShutdown(
  server: http.Server,
  stop: () => void,
  options?: {
    forceExitTimeoutMs?: number;
    onExit?: (code: number) => void;
  }
): (signal: string) => void {
  const forceExitTimeoutMs = options?.forceExitTimeoutMs ?? 10_000;
  const onExit = options?.onExit ?? ((code: number) => process.exit(code));
  let shuttingDown = false;

  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`SAHAAY shutting down gracefully (${signal})...`);
    stop();
    const forceExitTimer = setTimeout(() => {
      onExit(0);
    }, forceExitTimeoutMs);
    forceExitTimer.unref();
    server.close(() => {
      clearTimeout(forceExitTimer);
      onExit(0);
    });
    server.closeIdleConnections?.();
  };

  return shutdown;
}

export async function start() {
  const config = loadServerConfig();
  // Fail closed before binding socket if PILOT_MODE is enabled with missing/invalid safeguards
  validatePilotStartupConfig(config);
  const host = process.env.HOST?.trim() || '0.0.0.0';
  let llmClient: LlmClient;
  let groundingClient: GroundingClient;

  if (config.geminiApiKey) {
    const gemini = new GeminiLlmClient({
      apiKey: config.geminiApiKey,
      modelFast: config.modelFast,
      modelStrong: config.modelStrong,
      modelFallback: config.modelFallback ?? null,
    });
    // Patch A #2: Verify configured models exist in live models.list() and fail closed if missing
    const available = await gemini.listAvailableModels();
    const modelsToCheck = [
      config.modelFast,
      config.modelStrong,
      ...(config.modelFallback ? [config.modelFallback] : []),
    ];
    validateConfiguredModelNames(modelsToCheck, available);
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
      `SAHAAY server listening on http://${host}:${config.port} (llmMode=${llmClient.mode}, fast=${config.modelFast}, strong=${config.modelStrong}, fallback=${config.modelFallback ?? 'none'}, groundingAvailable=${groundingClient.available}, pilotMode=${Boolean(config.pilotMode)}, grievanceContactConfigured=${isGrievanceContactConfigured(config.grievanceContact)})`
    );
  });

  // Render reverse-proxy compatibility: keep-alive timeout above proxy idle window
  server.keepAliveTimeout = 120_000;
  server.headersTimeout = 125_000;

  const shutdown = attachGracefulShutdown(server, stop);
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  return { server, stop, shutdown };
}

const isDirectEntrypoint =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectEntrypoint) {
  start().catch((err) => {
    console.error('SAHAAY_STARTUP_ERROR:', (err as Error).message);
    process.exit(1);
  });
}
