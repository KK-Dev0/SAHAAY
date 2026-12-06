import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export const BANNED_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-4-argon',
] as const;

export const FREE_TIER_ZERO_QUOTA_MODELS = ['gemini-4-carbon'] as const;

export interface ServerConfig {
  port: number;
  geminiApiKey: string | null;
  modelFast: string;
  modelStrong: string;
  groundingAvailable: boolean;
  maxActiveSessions: number;
  maxTotalRamMb: number;
  sessionTtlMs: number;
  maxRequestsPerMinute: number;
  maxAttachments: number;
  maxImageBytes: number;
  maxPdfBytes: number;
  maxAudioBytes: number;
  maxAudioDurationSec: number;
  maxBase64RequestBytes: number;
  grievanceContact: string;
}

export function loadServerConfig(): ServerConfig {
  const rawKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  const modelFast = process.env.GEMINI_MODEL_FAST?.trim() || 'gemini-4-hydrogen';
  // Condition 2: Use gemini-4-hydrogen as verified primary model; never silently default to gemini-4-carbon (Free Tier limit: 0).
  const modelStrong = process.env.GEMINI_MODEL_STRONG?.trim() || 'gemini-4-hydrogen';

  validateConfiguredModelNames([modelFast, modelStrong]);

  return {
    port: Number(process.env.PORT || 3001),
    geminiApiKey: rawKey.length > 0 ? rawKey : null,
    modelFast,
    modelStrong,
    // Keep GROUNDING_AVAILABLE=false until Phase 3 / billing enabled.
    groundingAvailable: false,
    maxActiveSessions: Number(process.env.MAX_ACTIVE_SESSIONS || 100),
    maxTotalRamMb: Number(process.env.MAX_TOTAL_RAM_MB || 256),
    sessionTtlMs: Number(process.env.SESSION_TTL_MS || 30 * 60 * 1000),
    maxRequestsPerMinute: Number(process.env.MAX_REQUESTS_PER_MINUTE || 30),
    maxAttachments: 6,
    maxImageBytes: 10 * 1024 * 1024,
    maxPdfBytes: 20 * 1024 * 1024,
    maxAudioBytes: 15 * 1024 * 1024,
    maxAudioDurationSec: 300,
    // Patch D: keep per-request base64-encoded payload under 18 MB (within 20 MB inline limit)
    maxBase64RequestBytes: 18 * 1024 * 1024,
    grievanceContact:
      process.env.GRIEVANCE_CONTACT?.trim() ||
      'Operator Grievance Desk (configure GRIEVANCE_CONTACT before public launch)',
  };
}

export function validateConfiguredModelNames(
  models: string[],
  availableModelIds?: Set<string>
): void {
  for (const model of models) {
    if ((BANNED_MODELS as readonly string[]).includes(model)) {
      throw new Error(
        `STARTUP_FAIL_CLOSED: Configured model "${model}" is in the banned deprecated list.`
      );
    }
    if (availableModelIds && !availableModelIds.has(model)) {
      throw new Error(
        `STARTUP_FAIL_CLOSED: Configured model "${model}" was not found in Gemini models.list().`
      );
    }
  }
}
