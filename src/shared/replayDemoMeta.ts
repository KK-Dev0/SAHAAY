export const REPLAY_DEMO_IDS = ['civic', 'healthcare', 'emergency'] as const;
export type ReplayDemoId = (typeof REPLAY_DEMO_IDS)[number];

export interface ReplayDemoMetadata {
  id: ReplayDemoId;
  title: string;
  buttonLabel: string;
  summaryNote: string;
  simulatedNotice: string;
}

export const REPLAY_SIMULATED_NOTICE =
  'REPLAY MODE (SIMULATED SYNTHETIC DATA): Loaded a deterministic synthetic demonstration case. No live Gemini API or live Google Search call was performed.';

export const REPLAY_DEMO_META: Record<ReplayDemoId, ReplayDemoMetadata> = {
  civic: {
    id: 'civic',
    title: 'Demo 1: Civic Notice (Conflicting Dates, Isolated Corrupt Attachment & Draft Reply)',
    buttonLabel: 'Replay Demo 1: Civic Notice',
    summaryNote:
      'Synthetic GST/civic notice with conflicting deadlines, one isolated unreadable/corrupt sibling file, explicit Lane B query preview (unverified offline), and local draft reply.',
    simulatedNotice: REPLAY_SIMULATED_NOTICE,
  },
  healthcare: {
    id: 'healthcare',
    title: 'Demo 2: Healthcare Navigation (3-Section Summary, Duplicate Lab Check & No-Diagnosis Guardrail)',
    buttonLabel: 'Replay Demo 2: Healthcare Navigation',
    summaryNote:
      'Synthetic HbA1c lab report demonstrating strict DOCUMENTED FACTS / POSSIBLE INTERPRETATIONS / NEEDS PROFESSIONAL REVIEW separation, duplicate report flagging, and zero diagnosis or patient Lane B searches.',
    simulatedNotice: REPLAY_SIMULATED_NOTICE,
  },
  emergency: {
    id: 'emergency',
    title: 'Demo 3: Emergency & Flood Assistance (Deterministic Floor, Static Steps & Verified tel:)',
    buttonLabel: 'Replay Demo 3: Emergency & Flood',
    summaryNote:
      'Synthetic rising floodwater emergency showing deterministic POTENTIAL_IMMEDIATE_DANGER safety floor, explicit location confirmation prompt (never inferred from photos), static reviewed flood steps, and tap-only verified helplines.',
    simulatedNotice: REPLAY_SIMULATED_NOTICE,
  },
};
