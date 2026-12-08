import type { Capabilities, CaseRecord } from '../../shared/schemas.js';
import type { ReplayDemoId } from '../../shared/replayDemoMeta.js';

export type TabKey =
  | 'COMPOSER'
  | 'UNDERSTANDING'
  | 'VERIFICATION'
  | 'ACTION_PLAN'
  | 'SUMMARY'
  | 'PRIVACY';

export const TAB_TO_HASH: Record<TabKey, string> = {
  COMPOSER: '#start',
  UNDERSTANDING: '#understanding',
  VERIFICATION: '#verification',
  ACTION_PLAN: '#action-plan',
  SUMMARY: '#summary',
  PRIVACY: '#privacy',
};

export const HASH_TO_TAB: Record<string, TabKey> = {
  '#start': 'COMPOSER',
  '#understanding': 'UNDERSTANDING',
  '#verification': 'VERIFICATION',
  '#action-plan': 'ACTION_PLAN',
  '#summary': 'SUMMARY',
  '#privacy': 'PRIVACY',
};

export const DEMO_TAGS: Record<ReplayDemoId, string> = {
  civic: 'Civic & Notices',
  healthcare: 'Healthcare Navigation',
  emergency: 'Emergency & Disaster',
};

export const PROGRESS_STAGES = [
  'Uploading & Securing',
  'Safety Check',
  'Understanding',
  'Building Safe Steps',
] as const;

export const COMPOSER_PLACEHOLDERS: Record<string, string> = {
  'en-IN': 'Chaos in your mind? Let me help.',
  'hi-IN': 'दिमाग घूम गया? मैं हूँ ना!',
  'bn-IN': 'মাথা গুলিয়ে গেছে? আমি আছি তো!',
};

export interface AttachMenuLabels {
  attachAria: string;
  photos: string;
  pdf: string;
  camera: string;
  recordVoice: string;
  uploadAudio: string;
  micStart: string;
  micStop: string;
}

export const ATTACH_MENU_LABELS: Record<string, AttachMenuLabels> = {
  'en-IN': {
    attachAria: 'Attach files or audio',
    photos: 'Photos',
    pdf: 'PDF Document',
    camera: 'Camera',
    recordVoice: 'Record Voice',
    uploadAudio: 'Upload Audio',
    micStart: 'Start voice recording',
    micStop: 'Stop voice recording',
  },
  'hi-IN': {
    attachAria: 'फ़ाइल या ऑडियो जोड़ें',
    photos: 'फ़ोटो',
    pdf: 'PDF दस्तावेज़',
    camera: 'कैमरा',
    recordVoice: 'आवाज़ रिकॉर्ड करें',
    uploadAudio: 'ऑडियो अपलोड',
    micStart: 'आवाज़ रिकॉर्डिंग शुरू करें',
    micStop: 'आवाज़ रिकॉर्डिंग रोकें',
  },
  'bn-IN': {
    attachAria: 'ফাইল বা অডিও যোগ করুন',
    photos: 'ছবি',
    pdf: 'PDF নথি',
    camera: 'ক্যামেরা',
    recordVoice: 'ভয়েস রেকর্ড',
    uploadAudio: 'অডিও আপলোড',
    micStart: 'ভয়েস রেকর্ডিং শুরু করুন',
    micStop: 'ভয়েস রেকর্ডিং বন্ধ করুন',
  },
};

export const DEFAULT_CAPABILITIES: Capabilities = {
  phase: 4,
  llmMode: 'LIVE',
  modelFast: 'gemini-3.5-flash-lite',
  modelStrong: 'gemini-3.5-flash-lite',
  groundingAvailable: false,
  featureFlags: {
    voiceEnabled: true,
    factEditingEnabled: true,
    readAloudEnabled: true,
    verificationUiEnabled: true,
    healthcareModuleEnabled: true,
    emergencyModuleEnabled: true,
    videoEnabled: false,
  },
  limits: {
    maxAttachments: 6,
    maxImageBytes: 10 * 1024 * 1024,
    maxPdfBytes: 20 * 1024 * 1024,
    maxAudioBytes: 15 * 1024 * 1024,
    maxAudioDurationSec: 300,
    maxBase64RequestBytes: 18 * 1024 * 1024,
  },
  verifiedHelplines: [
    {
      id: 'in-112',
      number: '112',
      label: 'National Emergency Number (Police / Fire / Emergency)',
      category: 'EMERGENCY',
      stateDependent: false,
      note: 'Unified Emergency Response Support System (ERSS).',
      status: 'VERIFIED',
      sourceUrl: 'https://www.india.gov.in/directory/helpline',
      verifiedOn: '2026-12-05',
    },
    {
      id: 'in-14416',
      number: '14416',
      label: 'Tele-MANAS (24x7 Multilingual Mental Health & Crisis Support)',
      category: 'MENTAL_HEALTH',
      stateDependent: false,
      note: 'Ministry of Health & Family Welfare toll-free mental health helpline.',
      status: 'VERIFIED',
      sourceUrl: 'https://www.pib.gov.in/PressNoteDetails.aspx?NoteId=153277&ModuleId=3',
      verifiedOn: '2026-12-05',
    },
  ],
};

export const createSyntheticCase = (): CaseRecord => {
  const now = new Date().toISOString();

  return {
    schemaVersion: '3.0.0',
    caseId: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
    selectedLanguage: 'en-IN',
    jurisdiction: 'India',
    groundingState: 'SKIPPED',
    attachments: [],
    voiceTranscripts: [],
    intent: {
      primary: 'Request clarification about a property-tax notice',
      secondary: ['Civic assistance', 'Draft preparation'],
    },
    domains: ['CIVIC'],
    summary:
      'SYNTHETIC TEST CASE: A fictional property-tax notice requires clarification. No real notice or personal information is involved.',
    summaryOriginalLanguage: 'Synthetic test case for draft editor verification.',
    urgency: {
      level: 'ROUTINE',
      ruleBasedLevel: 'ROUTINE',
      modelSuggestedLevel: 'ROUTINE',
      floorApplied: false,
      reasons: ['Synthetic test data; no real-world urgency assessment has been performed.'],
    },
    facts: [],
    timeline: [],
    missingInformation: [
      'Actual notice reference number',
      'Property details',
      'Official payment deadline',
    ],
    contradictions: [],
    evidence: [],
    actions: [
      {
        id: 'synthetic-property-tax-draft',
        title: 'Prepare a property-tax clarification request',
        description: 'Edit and save this fictional draft locally to test the editor.',
        reason: 'Development-only test of the editable local draft feature.',
        bucket: 'DO_NEXT',
        toolId: 'prepare_draft',
        toolInput: {
          draftText:
            'SYNTHETIC TEST DRAFT\n\nSubject: Request for clarification regarding property-tax assessment\n\nTo: The Revenue / Assessment Officer\n\nDear Sir/Madam,\n\nI am writing to request clarification regarding a fictional property-tax assessment. Please provide the calculation breakdown and explain the process for requesting a reassessment, if applicable.\n\nThis is fictional test content. Replace it with verified details before using any real correspondence.\n\nSincerely,\n[Your Name]',
        },
        factIds: [],
        evidenceIds: [],
        approvalRequired: false,
        stale: false,
        status: 'PROPOSED',
      },
    ],
    clarificationQuestions: [],
    safetyNotices: [],
    lastChangeSummary:
      'Development-only synthetic test case. No Gemini analysis or external verification was performed.',
  };
};
