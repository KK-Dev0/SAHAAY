import { HelplineEntrySchema, type HelplineEntry } from '../../shared/schemas.js';

/**
 * India helpline configuration (Patch E).
 * Every entry starts as UNVERIFIED_CANDIDATE unless an official gov.in page was
 * directly fetched and confirmed, with sourceUrl and verifiedOn recorded.
 * Unverified entries remain excluded from getVerifiedHelplines().
 */
const RAW_INDIA_HELPLINES: HelplineEntry[] = [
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
  {
    id: 'in-1800-891-4416',
    number: '1800-891-4416',
    label: 'Tele-MANAS Alternate Toll-Free Number',
    category: 'MENTAL_HEALTH',
    stateDependent: false,
    note: 'Secondary toll-free number; direct TLS fetch to telemanas.mohfw.gov.in failed in Node verification.',
    status: 'UNVERIFIED_CANDIDATE',
    sourceUrl: null,
    verifiedOn: null,
  },
  {
    id: 'in-101',
    number: '101',
    label: 'Fire Service',
    category: 'EMERGENCY',
    stateDependent: true,
    note: 'May vary by state; 112 also connects to emergency dispatch.',
    status: 'VERIFIED',
    sourceUrl: 'https://www.india.gov.in/directory/helpline',
    verifiedOn: '2026-12-05',
  },
  {
    id: 'in-102',
    number: '102',
    label: 'Ambulance Service',
    category: 'EMERGENCY',
    stateDependent: true,
    note: 'May vary by state (102 / 108 / 112 depending on state ambulance network).',
    status: 'VERIFIED',
    sourceUrl: 'https://www.india.gov.in/directory/helpline',
    verifiedOn: '2026-12-05',
  },
  {
    id: 'in-108',
    number: '108',
    label: 'Emergency / Disaster Response Ambulance',
    category: 'DISASTER',
    stateDependent: true,
    note: 'May vary by state.',
    status: 'VERIFIED',
    sourceUrl: 'https://www.india.gov.in/directory/helpline',
    verifiedOn: '2026-12-05',
  },
  {
    id: 'in-1070',
    number: '1070',
    label: 'Relief Commissioner for Natural Calamities',
    category: 'DISASTER',
    stateDependent: true,
    note: 'May vary by state.',
    status: 'VERIFIED',
    sourceUrl: 'https://www.india.gov.in/directory/helpline',
    verifiedOn: '2026-12-05',
  },
  {
    id: 'in-1078',
    number: '1078',
    label: 'NDMA Disaster Management Control Room',
    category: 'DISASTER',
    stateDependent: true,
    note: 'May vary by state; direct official page fetch did not resolve in Phase 1 check.',
    status: 'UNVERIFIED_CANDIDATE',
    sourceUrl: null,
    verifiedOn: null,
  },
  {
    id: 'in-1098',
    number: '1098',
    label: 'Child Helpline',
    category: 'CHILD',
    stateDependent: false,
    note: null,
    status: 'VERIFIED',
    sourceUrl: 'https://www.india.gov.in/directory/helpline',
    verifiedOn: '2026-12-05',
  },
  {
    id: 'in-181',
    number: '181',
    label: 'Women Helpline',
    category: 'WOMEN',
    stateDependent: false,
    note: null,
    status: 'VERIFIED',
    sourceUrl: 'https://www.india.gov.in/directory/helpline',
    verifiedOn: '2026-12-05',
  },
  {
    id: 'in-1930',
    number: '1930',
    label: 'National Cyber Crime Helpline',
    category: 'CYBER',
    stateDependent: false,
    note: null,
    status: 'VERIFIED',
    sourceUrl: 'https://www.india.gov.in/directory/helpline',
    verifiedOn: '2026-12-05',
  },
];

export const INDIA_HELPLINES: readonly HelplineEntry[] = RAW_INDIA_HELPLINES.map((entry) =>
  HelplineEntrySchema.parse(entry)
);

/**
 * Patch E: UI may only display entries with status === 'VERIFIED' and verifiedOn != null.
 */
export function getVerifiedHelplines(): HelplineEntry[] {
  return INDIA_HELPLINES.filter(
    (h) => h.status === 'VERIFIED' && h.verifiedOn !== null && h.sourceUrl !== null
  );
}
