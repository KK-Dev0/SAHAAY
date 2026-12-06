import { GoogleGenAI } from '@google/genai';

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
  errorCode?: 'NO_BILLING_429' | 'NETWORK_ERROR' | 'TIMEOUT' | 'UNCONFIGURED';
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

/**
 * Live Lane B Step B1 grounded retrieval via @google/genai.
 * Uses tools: [{ googleSearch: {} }] WITHOUT responseJsonSchema so Gemini
 * never suppresses groundingMetadata (groundingChunks / groundingSupports).
 */
export class GeminiGroundingClient implements GroundingClient {
  public readonly mode = 'LIVE' as const;
  public readonly available: boolean;
  private readonly ai: GoogleGenAI;
  private readonly model: string;

  constructor(options: { apiKey: string; model: string; available: boolean }) {
    this.ai = new GoogleGenAI({
      apiKey: options.apiKey,
      httpOptions: { timeout: 25_000 },
    });
    this.model = options.model;
    this.available = options.available;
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

    try {
      const response = await this.ai.models.generateContent({
        model: this.model,
        contents: `Check current official Indian public rules/procedures for: ${query}. Cite authoritative sources.`,
        config: {
          tools: [{ googleSearch: {} }],
          temperature: 0.1,
          abortSignal: signal,
        },
      });

      const meta = response.candidates?.[0]?.groundingMetadata;
      const chunks: RawGroundingChunk[] = [];
      for (const ch of meta?.groundingChunks ?? []) {
        if (ch.web?.uri) {
          chunks.push({
            uri: ch.web.uri,
            title: ch.web.title || 'External source',
            domain: ch.web.domain,
          });
        }
      }

      const supports: RawGroundingSupport[] = [];
      for (const sup of meta?.groundingSupports ?? []) {
        const segmentText = sup.segment?.text?.trim() ?? '';
        const chunkIndices = sup.groundingChunkIndices ?? [];
        if (segmentText && chunkIndices.length > 0) {
          supports.push({ segmentText, chunkIndices });
        }
      }

      return {
        ok: true,
        groundedProse: response.text ?? '',
        webSearchQueries: meta?.webSearchQueries ?? [query],
        chunks,
        supports,
      };
    } catch (err) {
      const msg = (err as Error).message || '';
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        return {
          ok: false,
          errorCode: 'NO_BILLING_429',
          errorMessage:
            'Google Search grounding returned HTTP 429 (Search billing is required on Gemini 3+ models).',
          groundedProse: '',
          webSearchQueries: [],
          chunks: [],
          supports: [],
        };
      }
      if (signal?.aborted || msg.includes('Abort')) {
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
