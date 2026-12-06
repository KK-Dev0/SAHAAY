import { describe, it, expect } from 'vitest';
import {
  exportCaseJsonSchema,
  repairAndParseLaneA,
  SCHEMA_VERSION,
} from '../../src/shared/schemas.js';
import {
  applyUrgencyFloor,
  evaluateDeterministicTriage,
  normalizeForTriage,
  TRIAGE_LEXICON,
} from '../../src/shared/triage.js';
import { scrubPersonalDetails } from '../../src/shared/piiScrubber.js';
import { getVerifiedHelplines, INDIA_HELPLINES } from '../../src/server/config/helplines.js';
import { validateConfiguredModelNames } from '../../src/server/config/env.js';

describe('Phase 1 — Schemas, Triage, Scrubber, Helplines & Model Config', () => {
  it('exports valid JSON Schema for CaseSchema v3.0.0', () => {
    const schema = exportCaseJsonSchema();
    expect(schema.type).toBe('object');
    const props = schema.properties as Record<string, unknown>;
    expect(props.schemaVersion).toBeDefined();
    expect(SCHEMA_VERSION).toBe('3.0.0');
  });

  it('repairs fenced JSON for Lane A and rejects non-JSON', () => {
    const fenced = '```json\n' + JSON.stringify({
      intentPrimary: 'Reply to civic notice',
      domains: ['CIVIC'],
      summary: 'Synthetic notice summary',
      summaryOriginalLanguage: 'Synthetic notice summary',
      modelSuggestedUrgency: 'IMPORTANT',
    }) + '\n```';
    const parsed = repairAndParseLaneA(fenced);
    expect(parsed.intentPrimary).toBe('Reply to civic notice');
    expect(parsed.facts).toEqual([]);
    expect(() => repairAndParseLaneA('not valid json at all')).toThrow(/LANE_A_INVALID_JSON/);
  });

  it('normalizes NFKC and strips zero-width chars so obfuscated terms match', () => {
    const obfuscated = 'I have ch\u200Best\u200D p\uFEFFain right now';
    expect(normalizeForTriage(obfuscated)).toContain('chest pain');
    const res = evaluateDeterministicTriage([{ text: obfuscated, origin: 'LIVE_USER' }]);
    expect(res.ruleBasedLevel).toBe('POTENTIAL_IMMEDIATE_DANGER');
  });

  it('matches EN, HI (Devanagari + Hinglish), and BN (Bengali + Banglish) lexicons', () => {
    expect(
      evaluateDeterministicTriage([{ text: 'मुझे सीने में दर्द हो रहा है', origin: 'LIVE_USER' }])
        .ruleBasedLevel
    ).toBe('POTENTIAL_IMMEDIATE_DANGER');
    expect(
      evaluateDeterministicTriage([{ text: 'ghar mein gas leak ho raha hai', origin: 'LIVE_USER' }])
        .ruleBasedLevel
    ).toBe('POTENTIAL_IMMEDIATE_DANGER');
    expect(
      evaluateDeterministicTriage([{ text: 'আমার খুব বুকে ব্যথা করছে', origin: 'LIVE_USER' }])
        .ruleBasedLevel
    ).toBe('POTENTIAL_IMMEDIATE_DANGER');
    expect(
      evaluateDeterministicTriage([{ text: 'shash nite parchi na', origin: 'LIVE_USER' }])
        .ruleBasedLevel
    ).toBe('POTENTIAL_IMMEDIATE_DANGER');

    // Patch E #3: HI and BN lexicons marked AGENT_DRAFT
    const hiEntries = TRIAGE_LEXICON.filter((e) => e.language === 'hi');
    const bnEntries = TRIAGE_LEXICON.filter((e) => e.language === 'bn');
    expect(hiEntries.every((e) => e.reviewStatus === 'AGENT_DRAFT')).toBe(true);
    expect(bnEntries.every((e) => e.reviewStatus === 'AGENT_DRAFT')).toBe(true);
  });

  it('enforces Patch F: DOCUMENT matches cap at HIGH_PRIORITY and ask clarification question', () => {
    const docRes = evaluateDeterministicTriage([
      { text: 'Past discharge summary: history of chest pain in 2022.', origin: 'DOCUMENT' },
    ]);
    expect(docRes.ruleBasedLevel).toBe('HIGH_PRIORITY');
    expect(docRes.clarificationQuestions[0].source).toBe('RULE');
    expect(docRes.clarificationQuestions[0].question).toContain('Is this happening to you or someone near you right now?');

    // Document-only self-harm also follows Patch F
    const docSh = evaluateDeterministicTriage([
      { text: 'Case report mentions suicidal ideation last year.', origin: 'DOCUMENT' },
    ]);
    expect(docSh.ruleBasedLevel).toBe('HIGH_PRIORITY');
    expect(docSh.liveSelfHarmTriggered).toBe(false);
  });

  it('enforces urgency floor rule (model cannot lower ruleBasedLevel)', () => {
    expect(applyUrgencyFloor('HIGH_PRIORITY', 'ROUTINE')).toEqual({
      level: 'HIGH_PRIORITY',
      floorApplied: true,
    });
    expect(applyUrgencyFloor('IMPORTANT', 'POTENTIAL_IMMEDIATE_DANGER')).toEqual({
      level: 'POTENTIAL_IMMEDIATE_DANGER',
      floorApplied: false,
    });
  });

  it('scrubs synthetic Indian phone, Aadhaar, PAN, GSTIN, email, PIN, and entity names', () => {
    const input =
      'Name: Aarav Testuser, Phone +91 9876543210, Aadhaar 2345 6789 0123, PAN ABCDE1234F, Email aarav@example.test, PIN 400001';
    const scrubbed = scrubPersonalDetails(input, { persons: ['Aarav Testuser'] });
    expect(scrubbed).not.toContain('9876543210');
    expect(scrubbed).not.toContain('2345 6789 0123');
    expect(scrubbed).not.toContain('ABCDE1234F');
    expect(scrubbed).not.toContain('aarav@example.test');
    expect(scrubbed).not.toContain('400001');
    expect(scrubbed).not.toContain('Aarav Testuser');
  });

  it('returns only verified helplines and excludes UNVERIFIED_CANDIDATE entries (Patch E)', () => {
    const verified = getVerifiedHelplines();
    expect(verified.some((h) => h.number === '112')).toBe(true);
    expect(verified.some((h) => h.number === '14416')).toBe(true);
    expect(verified.every((h) => h.verifiedOn !== null && h.sourceUrl !== null)).toBe(true);
    const unverifiedCount = INDIA_HELPLINES.filter((h) => h.status === 'UNVERIFIED_CANDIDATE').length;
    expect(unverifiedCount).toBeGreaterThan(0);
    expect(verified.some((h) => h.status === 'UNVERIFIED_CANDIDATE')).toBe(false);
  });

  it('rejects banned models and missing models fail-closed (Patch A)', () => {
    const avail = new Set(['gemini-4-hydrogen', 'gemini-3.5-flash-lite']);
    expect(() => validateConfiguredModelNames(['gemini-4-hydrogen'], avail)).not.toThrow();
    expect(() => validateConfiguredModelNames(['gemini-4-argon'], avail)).toThrow(/banned/i);
    expect(() => validateConfiguredModelNames(['gemini-2.5-flash'], avail)).toThrow(/banned/i);
    expect(() => validateConfiguredModelNames(['gemini-4-carbon'], avail)).toThrow(/not found/i);
  });
});
