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

  it('preserves ordinary scholarship, educational, civic, medical, and institutional prose without false-positive address redaction', () => {
    const negativeCases = [
      'I need help understanding the documents required to apply for a student scholarship.',
      'Required documents: State domicile certificate, household income certificate, aptitude test scorecard, and bank statement.',
      'Apply through the State Scholarship Portal for standard post-matric studies.',
      "St. Xavier's College and St. Stephen's College admission status and staff verification step.",
      'Road accident emergency response; block your lost debit card at your public sector bank.',
      'Flat fee waiver, house rent allowance, and hospital ward staff follow-up.',
      'Submit Block Development Officer income certificate for 2026 State Road Transport scheme.',
      'Urine culture shows bacterial colony count within normal range.',
      'Municipal property tax issued by Nagar Palika office.',
    ];

    for (const sentence of negativeCases) {
      const scrubbed = scrubPersonalDetails(sentence);
      expect(scrubbed, `Unexpected redaction on: ${sentence}`).toBe(sentence);
      expect(scrubbed).not.toContain('[REDACTED_ADDRESS]');
    }
  });

  it('redacts genuine Indian prefix, postfix street, and locality addresses (including lowercase) while preserving surrounding wording and scholarship text in exact order', () => {
    const positiveCases: Array<{
      input: string;
      expected: string;
      forbiddenFragments: string[];
    }> = [
      {
        input: 'Flat 4B, 12 MG Road, Sector 15, Indiranagar Colony',
        expected: '[REDACTED_ADDRESS], [REDACTED_ADDRESS], [REDACTED_ADDRESS], [REDACTED_ADDRESS]',
        forbiddenFragments: ['Flat 4B', '12 MG Road', 'Sector 15', 'Indiranagar Colony'],
      },
      {
        input: 'House No. 42, Gandhi Nagar, Lane 3',
        expected: '[REDACTED_ADDRESS], [REDACTED_ADDRESS], [REDACTED_ADDRESS]',
        forbiddenFragments: ['House No. 42', 'Gandhi Nagar', 'Lane 3'],
      },
      {
        input: 'H.No. 14-2/A, 45 Park Street, Ward 7',
        expected: '[REDACTED_ADDRESS], [REDACTED_ADDRESS], [REDACTED_ADDRESS]',
        forbiddenFragments: ['H.No. 14-2/A', '45 Park Street', 'Ward 7'],
      },
      {
        input: 'Plot 19, Rd. 5, Nehru Nagar',
        expected: '[REDACTED_ADDRESS], [REDACTED_ADDRESS], [REDACTED_ADDRESS]',
        forbiddenFragments: ['Plot 19', 'Rd. 5', 'Nehru Nagar'],
      },
      {
        input: 'Apt 302, 221B Baker St.',
        expected: '[REDACTED_ADDRESS], [REDACTED_ADDRESS]',
        forbiddenFragments: ['Apt 302', '221B Baker St.'],
      },
      {
        input: 'Door No 18/4, Anna Nagar, Block C',
        expected: '[REDACTED_ADDRESS], [REDACTED_ADDRESS], [REDACTED_ADDRESS]',
        forbiddenFragments: ['Door No 18/4', 'Anna Nagar', 'Block C'],
      },
      {
        input: 'flat 4b, 12 mg road, residing in gandhi nagar near nehru vihar',
        expected:
          '[REDACTED_ADDRESS], [REDACTED_ADDRESS], residing in [REDACTED_ADDRESS] near [REDACTED_ADDRESS]',
        forbiddenFragments: ['flat 4b', '12 mg road', 'gandhi nagar', 'nehru vihar'],
      },
      {
        input:
          'Please deliver the scholarship notice to House No. 42, Gandhi Nagar, Lane 3 before Friday.',
        expected:
          'Please deliver the scholarship notice to [REDACTED_ADDRESS], [REDACTED_ADDRESS], [REDACTED_ADDRESS] before Friday.',
        forbiddenFragments: ['House No. 42', 'Gandhi Nagar', 'Lane 3'],
      },
      {
        input: 'Office records show H.No. 14-2/A, 45 Park Street, Ward 7 on the civic form.',
        expected:
          'Office records show [REDACTED_ADDRESS], [REDACTED_ADDRESS], [REDACTED_ADDRESS] on the civic form.',
        forbiddenFragments: ['H.No. 14-2/A', '45 Park Street', 'Ward 7'],
      },
      {
        input:
          'Mail receipt to Flat 4B, 12 MG Road, Sector 15, Indiranagar Colony after verification.',
        expected:
          'Mail receipt to [REDACTED_ADDRESS], [REDACTED_ADDRESS], [REDACTED_ADDRESS], [REDACTED_ADDRESS] after verification.',
        forbiddenFragments: ['Flat 4B', '12 MG Road', 'Sector 15', 'Indiranagar Colony'],
      },
    ];

    for (const { input, expected, forbiddenFragments } of positiveCases) {
      const scrubbed = scrubPersonalDetails(input);
      expect(scrubbed, `Exact output mismatch for "${input}"`).toBe(expected);
      for (const fragment of forbiddenFragments) {
        expect(scrubbed, `Expected "${fragment}" to be redacted in "${scrubbed}"`).not.toContain(
          fragment
        );
      }
    }

    // Mixed-content case: exact output verifies scholarship wording survives in order while genuine PII is redacted
    const mixed =
      'Student scholarship application for Aarav Testuser residing at Flat 4B, 12 MG Road, PIN 400001, phone +91 9876543210.';
    const mixedScrubbed = scrubPersonalDetails(mixed, { persons: ['Aarav Testuser'] });
    expect(mixedScrubbed).toBe(
      'Student scholarship application for [REDACTED_NAME] residing at [REDACTED_ADDRESS], [REDACTED_ADDRESS], PIN [REDACTED_PIN], phone [REDACTED_PHONE].'
    );
  });

  it('distinguishes genuine residential localities from descriptive colony/enclave phrases and preserves surrounding wording (Rule 7d)', () => {
    // 1. Genuine residential localities -> MUST be redacted
    const genuineLocalities = [
      'Gandhi Nagar',
      'Nehru Vihar',
      'Indiranagar Colony',
      'Anna Nagar',
      'New Town Enclave',
    ];
    for (const locality of genuineLocalities) {
      expect(scrubPersonalDetails(locality), `Expected "${locality}" to be redacted`).toBe(
        '[REDACTED_ADDRESS]'
      );
    }

    // Lowercase colony inside explicit address context -> MUST still be redacted
    expect(scrubPersonalDetails('flat 4b, 12 mg road, sector 15, indiranagar colony')).toBe(
      '[REDACTED_ADDRESS], [REDACTED_ADDRESS], [REDACTED_ADDRESS], [REDACTED_ADDRESS]'
    );

    // 2. Ordinary descriptive and institutional phrases -> MUST survive unchanged
    const descriptivePhrases = [
      'bacterial colony',
      'public health colony',
      'student housing colony',
      'government employees colony',
      'residential colony development',
      'Nagar Palika',
      'bacterial growth in a colony',
    ];
    for (const phrase of descriptivePhrases) {
      expect(scrubPersonalDetails(phrase), `Unexpected redaction on "${phrase}"`).toBe(phrase);
    }

    // 3. Surrounding language preserved cleanly
    expect(scrubPersonalDetails('residing in Gandhi Nagar')).toBe('residing in [REDACTED_ADDRESS]');
    expect(scrubPersonalDetails('district hospital near Gandhi Nagar')).toBe(
      'district hospital near [REDACTED_ADDRESS]'
    );

    // 4. Scholarship and civic language preserved cleanly
    const civicPhrases = [
      'State Student Scholarship Portal',
      'National Scholarship Scheme',
      'State domicile certificate',
      'household income certificate',
    ];
    for (const phrase of civicPhrases) {
      expect(scrubPersonalDetails(phrase), `Unexpected redaction on "${phrase}"`).toBe(phrase);
    }

    // 5. Layer 2 knownEntities.exactLocations still catches exact locations even when generic-sounding
    expect(
      scrubPersonalDetails('Applicant resides at Government Employees Colony, Sector 4.', {
        exactLocations: ['Government Employees Colony'],
      })
    ).toBe('Applicant resides at [REDACTED_LOCATION], [REDACTED_ADDRESS].');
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
