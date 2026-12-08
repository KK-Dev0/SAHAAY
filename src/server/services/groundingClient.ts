import { GoogleGenAI } from '@google/genai';
import { withTransientRetry } from './llmClient.js';

export interface RawGroundingChunk {
  uri: string;
  title: string;
  domain?: string;
}

export interface RawGroundingSupport {
  segmentText: string;
  chunkIndices: number[];
}

export interface GroundingSearchResponse {
  ok: boolean;
  errorCode?: 'NO_BILLING_429' | 'PROVIDER_UNAVAILABLE' | 'NETWORK_ERROR' | 'TIMEOUT' | 'UNCONFIGURED';
  errorMessage?: string;
  groundedProse: string;
  webSearchQueries: string[];
  chunks: RawGroundingChunk[];
  supports: RawGroundingSupport[];
  publishedAt?: string | null;
  updatedAt?: string | null;
}

export interface GroundingClient {
  readonly mode: 'LIVE' | 'MOCK' | 'UNCONFIGURED';
  readonly available: boolean;
  searchClaim(query: string, signal?: AbortSignal): Promise<GroundingSearchResponse>;
}

export interface GroundingGenerateContentLike {
  generateContent(params: {
    model: string;
    contents: string;
    config: {
      tools: Array<{ googleSearch: Record<string, never> }>;
      temperature: number;
      abortSignal?: AbortSignal;
    };
  }): Promise<unknown>;
}

/**
 * Live Lane B Step B1 grounded retrieval via @google/genai.
 * Uses tools: [{ googleSearch: {} }] WITHOUT responseJsonSchema so Gemini
 * never suppresses groundingMetadata (groundingChunks / groundingSupports).
 */
export class GeminiGroundingClient implements GroundingClient {
  public readonly mode = 'LIVE' as const;
  public readonly available: boolean;
  private readonly modelsApi: GroundingGenerateContentLike;
  private readonly model: string;
  private readonly retryBackoffMs: number;

  constructor(options: {
    apiKey: string;
    model: string;
    available: boolean;
    modelsClient?: GroundingGenerateContentLike;
    retryBackoffMs?: number;
  }) {
    if (options.modelsClient) {
      this.modelsApi = options.modelsClient;
    } else {
      const ai = new GoogleGenAI({
        apiKey: options.apiKey,
        httpOptions: { timeout: 25_000 },
      });
      this.modelsApi = ai.models as unknown as GroundingGenerateContentLike;
    }
    this.model = options.model;
    this.available = options.available;
    this.retryBackoffMs = options.retryBackoffMs ?? 800;
  }

  public async searchClaim(
    query: string,
    signal?: AbortSignal
  ): Promise<GroundingSearchResponse> {
    if (!this.available) {
      return {
        ok: false,
        errorCode: 'NO_BILLING_429',
        errorMessage:
          'Live verification was not performed (Search grounding is disabled / unavailable without API billing).',
        groundedProse: '',
        webSearchQueries: [],
        chunks: [],
        supports: [],
      };
    }

    if (signal?.aborted) {
      return {
        ok: false,
        errorCode: 'TIMEOUT',
        errorMessage: 'Search grounding request timed out or was cancelled.',
        groundedProse: '',
        webSearchQueries: [],
        chunks: [],
        supports: [],
      };
    }

    try {
      const rawResponse = await withTransientRetry(
        () =>
          this.modelsApi.generateContent({
            model: this.model,
            contents: `Check current official Indian public rules/procedures for: ${query}. Cite authoritative sources.`,
            config: {
              tools: [{ googleSearch: {} }],
              temperature: 0.1,
              abortSignal: signal,
            },
          }),
        {
          signal,
          model: this.model,
          maxAttempts: 2,
          backoffMs: this.retryBackoffMs,
          maxBackoffMs: 3000,
          jitterRatio: 0.25,
          retryOn429: false,
        }
      );

      if (!rawResponse || typeof rawResponse !== 'object') {
        return {
          ok: false,
          errorCode: 'NETWORK_ERROR',
          errorMessage: 'Search grounding provider returned an invalid or empty response.',
          groundedProse: '',
          webSearchQueries: [],
          chunks: [],
          supports: [],
        };
      }

      const response = rawResponse as {
        text?: unknown;
        candidates?: unknown;
      };
      const firstCandidate =
        Array.isArray(response.candidates) &&
        response.candidates.length > 0 &&
        response.candidates[0] &&
        typeof response.candidates[0] === 'object'
          ? (response.candidates[0] as { groundingMetadata?: unknown })
          : null;
      const meta =
        firstCandidate?.groundingMetadata &&
        typeof firstCandidate.groundingMetadata === 'object'
          ? (firstCandidate.groundingMetadata as {
              groundingChunks?: unknown;
              groundingSupports?: unknown;
              webSearchQueries?: unknown;
            })
          : null;

      const chunks: RawGroundingChunk[] = [];
      for (const ch of Array.isArray(meta?.groundingChunks) ? meta.groundingChunks : []) {
        const web =
          ch && typeof ch === 'object' && 'web' in ch && (ch as { web?: unknown }).web && typeof (ch as { web?: unknown }).web === 'object'
            ? ((ch as { web: { uri?: unknown; title?: unknown; domain?: unknown } }).web)
            : null;
        if (web && typeof web.uri === 'string' && web.uri.trim().length > 0) {
          chunks.push({
            uri: web.uri.trim(),
            title:
              typeof web.title === 'string' && web.title.trim().length > 0
                ? web.title.trim()
                : 'External source',
            domain:
              typeof web.domain === 'string' && web.domain.trim().length > 0
                ? web.domain.trim()
                : undefined,
          });
        }
      }

      const supports: RawGroundingSupport[] = [];
      for (const sup of Array.isArray(meta?.groundingSupports) ? meta.groundingSupports : []) {
        if (!sup || typeof sup !== 'object') continue;
        const supObj = sup as {
          segment?: unknown;
          groundingChunkIndices?: unknown;
        };
        const seg =
          supObj.segment && typeof supObj.segment === 'object'
            ? (supObj.segment as { text?: unknown })
            : null;
        const segmentText = typeof seg?.text === 'string' ? seg.text.trim() : '';
        const chunkIndices = Array.isArray(supObj.groundingChunkIndices)
          ? supObj.groundingChunkIndices.filter(
              (n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0
            )
          : [];
        if (segmentText && chunkIndices.length > 0) {
          supports.push({ segmentText, chunkIndices });
        }
      }

      const rawQueries = Array.isArray(meta?.webSearchQueries)
        ? meta.webSearchQueries.filter(
            (q): q is string => typeof q === 'string' && q.trim().length > 0
          )
        : [];

      return {
        ok: true,
        groundedProse: typeof response.text === 'string' ? response.text : '',
        webSearchQueries: rawQueries.length > 0 ? rawQueries : [query],
        chunks,
        supports,
      };
    } catch (err) {
      const errObj = err && typeof err === 'object' ? (err as { name?: unknown; message?: unknown; status?: unknown }) : null;
      const errName = typeof errObj?.name === 'string' ? errObj.name : '';
      const msg = typeof errObj?.message === 'string' ? errObj.message : String(err ?? '');
      const status = typeof errObj?.status === 'number' ? errObj.status : null;

      if (status === 429 || /\b429\b|RESOURCE_EXHAUSTED/i.test(msg)) {
        return {
          ok: false,
          errorCode: 'NO_BILLING_429',
          errorMessage:
            'Google Search grounding returned HTTP 429 (Search billing or quota required).',
          groundedProse: '',
          webSearchQueries: [],
          chunks: [],
          supports: [],
        };
      }
      if (
        signal?.aborted ||
        errName === 'AbortError' ||
        errName === 'TimeoutError' ||
        /abort|timeout|timed out|ETIMEDOUT/i.test(msg)
      ) {
        return {
          ok: false,
          errorCode: 'TIMEOUT',
          errorMessage: 'Search grounding request timed out or was cancelled.',
          groundedProse: '',
          webSearchQueries: [],
          chunks: [],
          supports: [],
        };
      }
      if (
        status === 503 ||
        status === 502 ||
        status === 504 ||
        /\b50[234]\b|UNAVAILABLE/i.test(msg)
      ) {
        return {
          ok: false,
          errorCode: 'PROVIDER_UNAVAILABLE',
          errorMessage: 'Search grounding provider is temporarily unavailable.',
          groundedProse: '',
          webSearchQueries: [],
          chunks: [],
          supports: [],
        };
      }
      return {
        ok: false,
        errorCode: 'NETWORK_ERROR',
        errorMessage: 'Search grounding request failed due to network or upstream service error.',
        groundedProse: '',
        webSearchQueries: [],
        chunks: [],
        supports: [],
      };
    }
  }
}

export class UnconfiguredGroundingClient implements GroundingClient {
  public readonly mode = 'UNCONFIGURED' as const;
  public readonly available = false;

  public async searchClaim(): Promise<GroundingSearchResponse> {
    return {
      ok: false,
      errorCode: 'UNCONFIGURED',
      errorMessage:
        'Live verification was not performed (Gemini API key or Search grounding is not configured).',
      groundedProse: '',
      webSearchQueries: [],
      chunks: [],
      supports: [],
    };
  }
}

export class MockGroundingClient implements GroundingClient {
  public readonly mode = 'MOCK' as const;
  public readonly available: boolean;
  private readonly handler: (query: string) => Promise<GroundingSearchResponse> | GroundingSearchResponse;

  constructor(
    handler: (query: string) => Promise<GroundingSearchResponse> | GroundingSearchResponse,
    options?: { available?: boolean }
  ) {
    this.handler = handler;
    this.available = options?.available ?? true;
  }

  public async searchClaim(
    query: string,
    signal?: AbortSignal
  ): Promise<GroundingSearchResponse> {
    if (signal?.aborted) {
      return {
        ok: false,
        errorCode: 'TIMEOUT',
        errorMessage: 'Aborted.',
        groundedProse: '',
        webSearchQueries: [],
        chunks: [],
        supports: [],
      };
    }
    return this.handler(query);
  }
}
