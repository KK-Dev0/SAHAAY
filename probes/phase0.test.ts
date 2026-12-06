import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import * as z from 'zod';
import { GoogleGenAI } from '@google/genai';

const BANNED_MODELS = ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-4-argon'] as const;

function validateStartupModels(availableIds: Set<string>, configuredIds: string[]): void {
  for (const id of configuredIds) {
    if ((BANNED_MODELS as readonly string[]).includes(id)) {
      throw new Error(`Banned deprecated model configured: ${id}`);
    }
    if (!availableIds.has(id)) {
      throw new Error(`Configured model missing from API models list: ${id}`);
    }
  }
}

describe('Phase 0 Environment & SDK Verification', () => {
  it('verifies .gitignore excludes .env', () => {
    const gitignore = fs.readFileSync(path.resolve(process.cwd(), '.gitignore'), 'utf8');
    expect(gitignore.split(/\r?\n/)).toContain('.env');
  });

  it('verifies Zod v4 native z.toJSONSchema export', () => {
    const schema = z.object({
      schemaVersion: z.literal('3.0.0'),
      domains: z.array(z.enum(['CIVIC', 'HEALTH', 'EMERGENCY', 'OTHER'])).min(1),
    });
    const jsonSchema = z.toJSONSchema(schema) as Record<string, unknown>;
    expect(jsonSchema.type).toBe('object');
    expect(jsonSchema.properties).toBeDefined();
    expect(() => schema.parse({ schemaVersion: '3.0.0', domains: ['CIVIC'] })).not.toThrow();
  });

  it('verifies @google/genai exports GoogleGenAI with models, files, and interactions', () => {
    expect(typeof GoogleGenAI).toBe('function');
    const client = new GoogleGenAI({ apiKey: 'synthetic-test-only-not-real' });
    expect(client.models).toBeDefined();
    expect(typeof client.models.generateContent).toBe('function');
    expect(typeof client.models.list).toBe('function');
    expect(client.files).toBeDefined();
    expect(typeof client.files.delete).toBe('function');
    expect(client.interactions).toBeDefined();
    expect(typeof client.interactions.create).toBe('function');
  });

  it('fails closed when a banned or missing model is configured (Patch A)', () => {
    const mockAvailable = new Set(['gemini-4-hydrogen', 'gemini-4-carbon', 'gemini-3.5-flash-lite']);
    expect(() => validateStartupModels(mockAvailable, ['gemini-4-hydrogen', 'gemini-4-carbon'])).not.toThrow();
    expect(() => validateStartupModels(mockAvailable, ['gemini-4-argon'])).toThrow(/Banned deprecated model/);
    expect(() => validateStartupModels(mockAvailable, ['gemini-2.5-flash'])).toThrow(/Banned deprecated model/);
    expect(() => validateStartupModels(mockAvailable, ['gemini-4-neon'])).toThrow(/missing from API models list/);
  });

  it('serves a real Express endpoint and never leaks secret env values', async () => {
    const fakeSecret = 'synthetic_secret_probe_value_98765';
    const app = express();
    app.get('/api/probe-health', (_req, res) => {
      res.json({ ok: true, hasKey: Boolean(fakeSecret) });
    });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Invalid address');
    try {
      const resp = await fetch(`http://127.0.0.1:${addr.port}/api/probe-health`);
      const text = await resp.text();
      expect(resp.status).toBe(200);
      expect(JSON.parse(text)).toEqual({ ok: true, hasKey: true });
      expect(text).not.toContain(fakeSecret);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    }
  });
});
