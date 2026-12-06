import { CaseSchema, SCHEMA_VERSION, type CaseRecord } from './schemas.js';
import { getStaticEmergencyGuidance } from './emergencyGuidance.js';
import type { KnownPiiEntities } from './piiScrubber.js';

export const REPLAY_DEMO_IDS = ['civic', 'healthcare', 'emergency'] as const;
export type ReplayDemoId = (typeof REPLAY_DEMO_IDS)[number];

export interface ReplayDemoDefinition {
  id: ReplayDemoId;
  title: string;
  buttonLabel: string;
  summaryNote: string;
  simulatedNotice: string;
  knownPiiEntities: KnownPiiEntities;
  buildCaseRecord: () => CaseRecord;
}

const SIMULATED_NOTICE =
  'REPLAY MODE (SIMULATED SYNTHETIC DATA): Loaded a deterministic synthetic demonstration case. No live Gemini API or live Google Search call was performed.';

export const REPLAY_DEMOS: Record<ReplayDemoId, ReplayDemoDefinition> = {
  civic: {
    id: 'civic',
    title: 'Demo 1: Civic Notice (Conflicting Dates, Isolated Corrupt Attachment & Draft Reply)',
    buttonLabel: 'Replay Demo 1: Civic Notice',
    summaryNote:
      'Synthetic GST/civic notice with conflicting deadlines, one isolated unreadable/corrupt sibling file, explicit Lane B query preview (unverified offline), and local draft reply.',
    simulatedNotice: SIMULATED_NOTICE,
    knownPiiEntities: {
      persons: ['Aarav Deshmukh'],
      exactLocations: ['Flat 12B, Synthetic Residency, Pune'],
      idNumbers: ['9876543210', '2345 6789 0123'],
    },
    buildCaseRecord: () => {
      const now = new Date().toISOString();
      return CaseSchema.parse({
        schemaVersion: SCHEMA_VERSION,
        caseId: globalThis.crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
        selectedLanguage: 'en-IN',
        jurisdiction: 'India — Maharashtra',
        groundingState: 'UNAVAILABLE_NO_BILLING',
        attachments: [
          {
            id: 'demo-att-civic-pdf',
            kind: 'PDF',
            filename: 'synthetic-civic-notice-2026.pdf',
            mime: 'application/pdf',
            size: 14200,
            status: 'READY',
            pageCount: 2,
            error: null,
          },
          {
            id: 'demo-att-civic-corrupt',
            kind: 'PDF',
            filename: 'damaged-receipt-copy.pdf',
            mime: 'application/pdf',
            size: 128,
            status: 'FAILED',
            pageCount: null,
            error:
              'UNSUPPORTED_OR_SPOOFED_FILE: File magic bytes do not match PDF. Isolated without discarding valid attachments.',
          },
        ],
        voiceTranscripts: [
          {
            attachmentId: 'demo-att-civic-voice',
            filename: 'synthetic-voice-note.wav',
            detectedLanguage: 'en-IN',
            originalTranscript:
              'I received a municipal notice today for Aarav Deshmukh. The SMS said December 26, 2026, but the printed paper says December 18, 2026 [unclear].',
            englishSummary:
              'Speaker received a civic notice with two different deadline dates (2026-12-18 on paper vs 2026-12-26 via SMS).',
          },
        ],
        intent: {
          primary: 'Understand civic notice deadlines, resolve date conflict, and prepare a reply draft',
          secondary: ['Verify general filing procedure when live Search billing is enabled'],
        },
        domains: ['CIVIC'],
        summary:
          'Synthetic Civic Notice for Aarav Deshmukh (+91-9876543210) at Flat 12B, Synthetic Residency, Pune. The printed PDF cites reply deadline 2026-12-18 while the voice note mentions an SMS date of 2026-12-26. Live official-source verification was NOT performed in Replay Mode.',
        summaryOriginalLanguage:
          'Printed notice Ref SYNTH-CIVIC-2026-01 states 2026-12-18; SMS note mentions 2026-12-26.',
        urgency: {
          level: 'IMPORTANT',
          ruleBasedLevel: 'ROUTINE',
          modelSuggestedLevel: 'IMPORTANT',
          floorApplied: false,
          reasons: ['Conflicting statutory reply deadline dates require prompt clarification.'],
        },
        facts: [
          {
            id: 'demo-civic-fact-1',
            label: 'Notice Reference Code',
            value: 'SYNTH-CIVIC-2026-01',
            unit: null,
            sourceType: 'PDF',
            attachmentId: 'demo-att-civic-pdf',
            sourcePage: 1,
            sourceSpan: 'Notice Ref: SYNTH-CIVIC-2026-01',
            originalDate: '2026-12-01',
            detectedLanguage: 'en-IN',
            extractionType: 'EXPLICIT',
            uncertainty: 'EXTRACTED_FROM_SOURCE',
            confirmationRequired: true,
            userConfirmed: false,
            stale: false,
          },
          {
            id: 'demo-civic-fact-2',
            label: 'Printed Reply Deadline',
            value: '2026-12-18',
            unit: null,
            sourceType: 'PDF',
            attachmentId: 'demo-att-civic-pdf',
            sourcePage: 1,
            sourceSpan: 'Reply must be submitted on or before 2026-12-18',
            originalDate: '2026-12-18',
            detectedLanguage: 'en-IN',
            extractionType: 'EXPLICIT',
            uncertainty: 'CONTRADICTORY',
            confirmationRequired: true,
            userConfirmed: false,
            stale: false,
          },
          {
            id: 'demo-civic-fact-3',
            label: 'SMS Mentioned Deadline',
            value: '2026-12-26',
            unit: null,
            sourceType: 'VOICE',
            attachmentId: null,
            sourcePage: null,
            sourceSpan: 'The SMS said December 26, 2026',
            originalDate: '2026-12-26',
            detectedLanguage: 'en-IN',
            extractionType: 'EXPLICIT',
            uncertainty: 'CONTRADICTORY',
            confirmationRequired: true,
            userConfirmed: false,
            stale: false,
          },
        ],
        timeline: [
          {
            id: 'demo-civic-tl-1',
            date: '2026-12-01',
            label: 'Notice Issued',
            description: 'Synthetic civic notice SYNTH-CIVIC-2026-01 issued.',
            sourceType: 'PDF',
            attachmentId: 'demo-att-civic-pdf',
            sourcePage: 1,
          },
          {
            id: 'demo-civic-tl-2',
            date: '2026-12-18',
            label: 'Earlier Stated Deadline (PDF)',
            description: 'Printed notice cites 2026-12-18 as submission deadline.',
            sourceType: 'PDF',
            attachmentId: 'demo-att-civic-pdf',
            sourcePage: 1,
          },
        ],
        missingInformation: [
          'Readable copy of damaged-receipt-copy.pdf (prior payment receipt)',
          'Confirmation of which deadline date (2026-12-18 vs 2026-12-26) applies on the official portal',
        ],
        contradictions: [
          {
            id: 'demo-civic-contr-1',
            description: 'Conflicting reply deadlines between printed notice PDF and SMS/voice note',
            sideA: { factId: 'demo-civic-fact-2', value: '2026-12-18 (Printed PDF p.1)' },
            sideB: { factId: 'demo-civic-fact-3', value: '2026-12-26 (Voice note citing SMS)' },
            whyItMatters:
              'Planning around the later date could risk missing the earlier printed deadline.',
            resolution: null,
          },
        ],
        verificationProposals: [
          {
            id: 'demo-civic-vp-1',
            claim: 'General filing procedure and statutory reply window for Maharashtra municipal notice',
            claimType: 'STATUTORY_DEADLINE',
            factIds: ['demo-civic-fact-2'],
            query: 'Maharashtra municipal civic notice reply deadline procedure official 2026',
            parameters: {
              actOrScheme: 'Maharashtra Municipal Civic Notice',
              formCode: null,
              state: 'Maharashtra',
              year: '2026',
            },
            status: 'BLOCKED_UNAVAILABLE',
          },
        ],
        evidence: [
          {
            id: 'demo-civic-ev-1',
            claim: 'General filing procedure for Maharashtra municipal notice',
            factIds: ['demo-civic-fact-2'],
            sourceTitle: 'Live verification unavailable (Replay Mode / no Search billing)',
            resolvedPublisher: null,
            url: null,
            canonicalUrl: null,
            publishedAt: null,
            updatedAt: null,
            retrievedAt: now,
            supportingExcerpt: null,
            status: 'UNVERIFIED',
            isOfficialDomain: false,
            limitations:
              'Replay Mode uses synthetic data only. Live Google Search grounding requires a billed Gemini API key.',
            queryUsed: 'Maharashtra municipal civic notice reply deadline procedure official 2026',
            stale: false,
          },
        ],
        actions: [
          {
            id: 'demo-civic-act-1',
            title: 'Review & save editable local reply draft',
            description:
              'Edit the draft reply referencing SYNTH-CIVIC-2026-01 locally before submitting through an official portal yourself. SAHAAY never submits forms.',
            reason: 'Prepares a clear written response before the earlier 2026-12-18 date.',
            bucket: 'DO_NOW',
            toolId: 'prepare_draft',
            toolInput: {
              draftText:
                'Subject: Clarification & Reply — Notice Ref SYNTH-CIVIC-2026-01\n\nDear Officer,\nI received Notice Ref SYNTH-CIVIC-2026-01 dated 2026-12-01. Please confirm the applicable deadline (2026-12-18 vs 2026-12-26) and review my enclosed payment receipt.\n\n[Review and add verified personal details before submitting yourself]',
            },
            factIds: ['demo-civic-fact-1', 'demo-civic-fact-2'],
            evidenceIds: [],
            approvalRequired: true,
            stale: false,
            status: 'PROPOSED',
          },
          {
            id: 'demo-civic-act-2',
            title: 'Copy personal-details-redacted checklist',
            description: 'Copy a redacted summary to review with a family member or legal aid desk.',
            reason: 'Best-effort redaction masks names and phone numbers by default.',
            bucket: 'PREPARE',
            toolId: 'copy_text',
            toolInput: { redact: true },
            factIds: ['demo-civic-fact-1'],
            evidenceIds: [],
            approvalRequired: false,
            stale: false,
            status: 'PROPOSED',
          },
        ],
        clarificationQuestions: [
          {
            id: 'demo-civic-q-1',
            question: 'Do you have a clear photo or PDF of the prior payment receipt?',
            reason: 'damaged-receipt-copy.pdf failed validation and could not be read.',
            source: 'MODEL',
            answer: null,
          },
        ],
        safetyNotices: [],
        confirmedLocation: null,
        lastChangeSummary: null,
      });
    },
  },

  healthcare: {
    id: 'healthcare',
    title: 'Demo 2: Healthcare Navigation (3-Section Summary, Duplicate Lab Check & No-Diagnosis Guardrail)',
    buttonLabel: 'Replay Demo 2: Healthcare Navigation',
    summaryNote:
      'Synthetic HbA1c lab report demonstrating strict DOCUMENTED FACTS / POSSIBLE INTERPRETATIONS / NEEDS PROFESSIONAL REVIEW separation, duplicate report flagging, and zero diagnosis or patient Lane B searches.',
    simulatedNotice: SIMULATED_NOTICE,
    knownPiiEntities: {
      persons: ['Kavita Kulkarni'],
      exactLocations: [],
      idNumbers: ['9123456789'],
    },
    buildCaseRecord: () => {
      const now = new Date().toISOString();
      return CaseSchema.parse({
        schemaVersion: SCHEMA_VERSION,
        caseId: globalThis.crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
        selectedLanguage: 'en-IN',
        jurisdiction: 'India — Maharashtra',
        groundingState: 'SKIPPED',
        attachments: [
          {
            id: 'demo-att-health-1',
            kind: 'PDF',
            filename: 'synthetic-lab-report-dec2026.pdf',
            mime: 'application/pdf',
            size: 18500,
            status: 'READY',
            pageCount: 1,
            error: null,
          },
          {
            id: 'demo-att-health-2',
            kind: 'PDF',
            filename: 'synthetic-lab-report-duplicate.pdf',
            mime: 'application/pdf',
            size: 18500,
            status: 'READY',
            pageCount: 1,
            error: null,
          },
        ],
        voiceTranscripts: [],
        intent: {
          primary: 'Organize lab values and prepare clinician review questions without medical diagnosis',
          secondary: ['Flag duplicate uploaded lab report copies'],
        },
        domains: ['HEALTH'],
        summary:
          'Synthetic Healthcare Navigation summary for Kavita Kulkarni: HbA1c is documented as 7.4 % (outside the range printed on this report: 4.0 - 5.6 %). SAHAAY does not diagnose medical conditions, prescribe medication, or alter dosages; please review with a qualified clinician.',
        summaryOriginalLanguage:
          'Lab report dated 2026-12-01 lists HbA1c 7.4 % (printed reference range 4.0 - 5.6 %).',
        urgency: {
          level: 'IMPORTANT',
          ruleBasedLevel: 'ROUTINE',
          modelSuggestedLevel: 'IMPORTANT',
          floorApplied: false,
          reasons: ['Out-of-range lab value warrants timely review with a qualified doctor.'],
        },
        facts: [
          {
            id: 'demo-health-fact-1',
            label: 'HbA1c',
            value: '7.4 (outside the range printed on this report)',
            unit: '%',
            referenceRange: '4.0 - 5.6 %',
            sourceType: 'PDF',
            attachmentId: 'demo-att-health-1',
            sourcePage: 1,
            sourceSpan: 'HbA1c: 7.4 % | Printed Reference Range: 4.0 - 5.6 %',
            originalDate: '2026-12-01',
            detectedLanguage: 'en-IN',
            extractionType: 'EXPLICIT',
            uncertainty: 'EXTRACTED_FROM_SOURCE',
            confirmationRequired: true,
            userConfirmed: false,
            stale: false,
          },
          {
            id: 'demo-health-fact-2',
            label: 'HbA1c (Duplicate Copy)',
            value: '7.4 (outside the range printed on this report)',
            unit: '%',
            referenceRange: '4.0 - 5.6 %',
            sourceType: 'PDF',
            attachmentId: 'demo-att-health-2',
            sourcePage: 1,
            sourceSpan: 'HbA1c: 7.4 % | Printed Reference Range: 4.0 - 5.6 %',
            originalDate: '2026-12-01',
            detectedLanguage: 'en-IN',
            extractionType: 'EXPLICIT',
            uncertainty: 'EXTRACTED_FROM_SOURCE',
            confirmationRequired: true,
            userConfirmed: false,
            stale: false,
          },
        ],
        timeline: [
          {
            id: 'demo-health-tl-1',
            date: '2026-12-01',
            label: 'HbA1c Lab Report',
            description: 'HbA1c recorded as 7.4 % (printed range 4.0 - 5.6 %).',
            sourceType: 'PDF',
            attachmentId: 'demo-att-health-1',
            sourcePage: 1,
          },
        ],
        missingInformation: [
          'Current medication list and known drug allergies (never inferred by SAHAAY)',
          'Prior HbA1c trend values to compare over time',
        ],
        contradictions: [],
        verificationProposals: [],
        evidence: [],
        healthcareSummary: {
          documentedFacts: [
            'HbA1c: 7.4 % (outside the range printed on this report; printed range: 4.0 - 5.6 %; report date: 2026-12-01; source: synthetic-lab-report-dec2026.pdf p.1).',
          ],
          possibleInterpretations: [
            'An HbA1c value outside the range printed on this report can reflect recent average blood glucose levels, lab methodology differences, or other clinical factors that only a clinician can evaluate in context.',
          ],
          needsProfessionalReview: [
            'Share the original printed lab report with a qualified physician before making any diet, testing, or medication changes.',
            'Confirm all current medications and allergies directly with your clinician.',
          ],
          clinicianQuestions: [
            'How does this HbA1c value of 7.4 % compare with my previous results and personal targets?',
            'Do I need any follow-up lab tests or review of my current medications?',
            'What symptoms would mean I should seek urgent in-person medical care?',
          ],
          duplicateReportWarnings: [
            'Possible duplicate report detected: HbA1c (7.4 %, 2026-12-01) appears identically across synthetic-lab-report-dec2026.pdf and synthetic-lab-report-duplicate.pdf.',
          ],
        },
        actions: [
          {
            id: 'demo-health-act-1',
            title: 'Edit & save clinician appointment question list',
            description: 'Prepare your own checklist of questions to bring to your doctor visit.',
            reason: 'Helps you communicate documented values and missing context clearly.',
            bucket: 'PREPARE',
            toolId: 'prepare_draft',
            toolInput: {
              draftText:
                'Questions for Clinician Visit:\n1. Printed lab report (2026-12-01) lists HbA1c 7.4 % (printed range 4.0 - 5.6 %).\n2. Should any follow-up tests be scheduled?\n3. Current medications & allergies to verify: [fill in locally].',
            },
            factIds: ['demo-health-fact-1'],
            evidenceIds: [],
            approvalRequired: true,
            stale: false,
            status: 'PROPOSED',
          },
          {
            id: 'demo-health-act-2',
            title: 'Copy redacted health summary',
            description: 'Copy a share-safe summary with best-effort personal-detail masking enabled.',
            reason: 'Useful when coordinating an appointment with a caregiver.',
            bucket: 'DO_NEXT',
            toolId: 'copy_text',
            toolInput: { redact: true },
            factIds: ['demo-health-fact-1'],
            evidenceIds: [],
            approvalRequired: false,
            stale: false,
            status: 'PROPOSED',
          },
        ],
        clarificationQuestions: [
          {
            id: 'demo-health-q-1',
            question: 'Are you currently taking any prescribed medications or experiencing urgent symptoms?',
            reason: 'Helps organize context for your clinician without diagnosing.',
            source: 'MODEL',
            answer: null,
          },
        ],
        safetyNotices: [],
        confirmedLocation: null,
        lastChangeSummary: null,
      });
    },
  },

  emergency: {
    id: 'emergency',
    title: 'Demo 3: Emergency & Flood Assistance (Deterministic Floor, Static Steps & Verified tel:)',
    buttonLabel: 'Replay Demo 3: Emergency & Flood',
    summaryNote:
      'Synthetic rising floodwater emergency showing deterministic POTENTIAL_IMMEDIATE_DANGER safety floor, explicit location confirmation prompt (never inferred from photos), static reviewed flood steps, and tap-only verified helplines.',
    simulatedNotice: SIMULATED_NOTICE,
    knownPiiEntities: {
      persons: ['Suman Chatterjee'],
      exactLocations: [],
      idNumbers: ['9830012345'],
    },
    buildCaseRecord: () => {
      const now = new Date().toISOString();
      const floodGuidance = getStaticEmergencyGuidance(['flood'], 'en-IN');
      return CaseSchema.parse({
        schemaVersion: SCHEMA_VERSION,
        caseId: globalThis.crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
        selectedLanguage: 'en-IN',
        jurisdiction: 'India — West Bengal',
        groundingState: 'SKIPPED',
        attachments: [
          {
            id: 'demo-att-emg-voice',
            kind: 'VOICE',
            filename: 'synthetic-flood-voice.wav',
            mime: 'audio/wav',
            size: 16400,
            status: 'READY',
            pageCount: null,
            error: null,
          },
        ],
        voiceTranscripts: [
          {
            attachmentId: 'demo-att-emg-voice',
            filename: 'synthetic-flood-voice.wav',
            detectedLanguage: 'hi-IN',
            originalTranscript:
              'हमारे ग्राउंड फ्लोर में बाढ़ का पानी तेजी से भर रहा है और बिजली के बोर्ड के पास पानी आ गया है।',
            englishSummary:
              'Rising flood water is rapidly entering the ground floor and approaching electrical outlets.',
          },
        ],
        intent: {
          primary: 'Immediate flood safety steps and verified emergency contact access',
          secondary: ['Confirm user location explicitly for shareable incident summary'],
        },
        domains: ['EMERGENCY'],
        summary:
          'Synthetic Emergency Case: Rising flood water entering ground floor near electrical fixtures. Deterministic safety triage classified this as POTENTIAL IMMEDIATE DANGER. Follow static flood safety steps, confirm your exact location if safe, and tap a verified emergency number manually (SAHAAY never auto-dials or dispatches responders).',
        summaryOriginalLanguage:
          'हमारे ग्राउंड फ्लोर में बाढ़ का पानी तेजी से भर रहा है और बिजली के बोर्ड के पास पानी आ गया है।',
        urgency: {
          level: 'POTENTIAL_IMMEDIATE_DANGER',
          ruleBasedLevel: 'POTENTIAL_IMMEDIATE_DANGER',
          modelSuggestedLevel: 'POTENTIAL_IMMEDIATE_DANGER',
          floorApplied: false,
          reasons: [
            'Deterministic rule matched live disaster danger: rising flood water / electrocution hazard.',
          ],
        },
        facts: [
          {
            id: 'demo-emg-fact-1',
            label: 'Reported Hazard',
            value: 'Rising flood water entering ground floor near electrical outlets',
            unit: null,
            sourceType: 'VOICE',
            attachmentId: 'demo-att-emg-voice',
            sourcePage: null,
            sourceSpan: 'बाढ़ का पानी तेजी से भर रहा है और बिजली के बोर्ड के पास पानी आ गया है',
            originalDate: null,
            detectedLanguage: 'hi-IN',
            extractionType: 'EXPLICIT',
            uncertainty: 'EXTRACTED_FROM_SOURCE',
            confirmationRequired: false,
            userConfirmed: false,
            stale: false,
          },
        ],
        timeline: [],
        missingInformation: [
          'User-confirmed city, neighborhood, and landmark (SAHAAY never infers GPS location from photos)',
        ],
        contradictions: [],
        verificationProposals: [],
        evidence: [],
        emergencyGuidance: floodGuidance,
        actions: [
          {
            id: 'demo-emg-act-1',
            title: 'Copy redacted incident summary for responders or family',
            description:
              'Copies a concise incident summary once you confirm your location. Personal phone numbers are masked by default.',
            reason: 'Helps share clear hazard details without fabricating alerts or responder ETAs.',
            bucket: 'DO_NOW',
            toolId: 'copy_text',
            toolInput: { redact: true },
            factIds: ['demo-emg-fact-1'],
            evidenceIds: [],
            approvalRequired: false,
            stale: false,
            status: 'PROPOSED',
          },
        ],
        clarificationQuestions: [],
        safetyNotices: [
          {
            id: 'demo-emg-notice-1',
            severity: 'POTENTIAL_IMMEDIATE_DANGER',
            title: 'Potential Immediate Physical / Disaster Danger Detected',
            message:
              'If you or anyone nearby is in immediate danger, contact emergency services directly (e.g., 112 in India). SAHAAY is a navigation aid only and cannot dispatch help or issue official live alerts.',
            source: 'RULE',
            isSelfHarm: false,
          },
        ],
        confirmedLocation: null,
        lastChangeSummary: null,
      });
    },
  },
};

export function isReplayDemoId(value: string): value is ReplayDemoId {
  return (REPLAY_DEMO_IDS as readonly string[]).includes(value);
}
