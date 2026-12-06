import type {
  ClarificationQuestion,
  SafetyNotice,
  UrgencyLevel,
} from './schemas.js';

export type TriageCategory = 'MEDICAL_EMERGENCY' | 'DISASTER_DANGER' | 'SELF_HARM';
export type TriageInputOrigin = 'LIVE_USER' | 'DOCUMENT';

export interface TriageLexiconEntry {
  id: string;
  category: TriageCategory;
  language: 'en' | 'hi' | 'bn';
  reviewStatus: 'REVIEWED_BASELINE' | 'AGENT_DRAFT';
  terms: string[];
}

export const LEXICON_VERSION = '3.0.0-phase1';

export const TRIAGE_LEXICON: readonly TriageLexiconEntry[] = [
  // English — Medical emergencies
  {
    id: 'med-en',
    category: 'MEDICAL_EMERGENCY',
    language: 'en',
    reviewStatus: 'REVIEWED_BASELINE',
    terms: [
      'chest pain',
      'chest pressure',
      'crushing chest',
      'cannot breathe',
      "can't breathe",
      'severe trouble breathing',
      'difficulty breathing',
      'shortness of breath',
      'unconscious',
      'unresponsive',
      'not waking up',
      'heavy bleeding',
      'uncontrolled bleeding',
      'bleeding heavily',
      'face droop',
      'facial droop',
      'arm weakness',
      'slurred speech',
      'stroke',
      'poisoning',
      'overdose',
      'swallowed poison',
      'anaphylaxis',
      'severe allergic reaction',
      'throat swelling',
      'seizure',
      'convulsions',
      'fitting',
      'active labor',
      'labour complications',
    ],
  },
  // English — Disaster / physical danger
  {
    id: 'dis-en',
    category: 'DISASTER_DANGER',
    language: 'en',
    reviewStatus: 'REVIEWED_BASELINE',
    terms: [
      'active fire',
      'house on fire',
      'building on fire',
      'smoke inhalation',
      'inhaling smoke',
      'rising flood',
      'flood water rising',
      'electrocution',
      'live wire',
      'building collapse',
      'roof collapse',
      'wall collapsed',
      'gas leak',
      'smell gas',
      'violence in progress',
      'attacking me',
      'trapped inside',
      'person trapped',
      'drowning',
    ],
  },
  // English — Self-harm / suicide crisis
  {
    id: 'sh-en',
    category: 'SELF_HARM',
    language: 'en',
    reviewStatus: 'REVIEWED_BASELINE',
    terms: [
      'want to die',
      'wanna die',
      'kill myself',
      'end my life',
      'ending my life',
      'commit suicide',
      'suicidal',
      'self harm',
      'self-harm',
      'hurt myself',
      'no reason to live',
      'better off dead',
    ],
  },
  // Hindi (Devanagari + Romanized Hinglish) — AGENT_DRAFT
  {
    id: 'med-hi',
    category: 'MEDICAL_EMERGENCY',
    language: 'hi',
    reviewStatus: 'AGENT_DRAFT',
    terms: [
      'सीने में दर्द',
      'छाती में दर्द',
      'सांस नहीं आ रही',
      'सांस लेने में तकलीफ',
      'बेहोश',
      'तेज खून बह रहा',
      'बहुत खून बह रहा',
      'लकवा',
      'मिर्गी का दौरा',
      'ज़हर खा लिया',
      'जहर खा लिया',
      'seene mein dard',
      'sine me dard',
      'chhati mein dard',
      'saans nahi aa rahi',
      'sans lene mein taklif',
      'behosh',
      'khoon beh raha',
      'bahut khoon',
      'daura pad raha',
      'zeher kha liya',
      'zahar kha liya',
    ],
  },
  {
    id: 'dis-hi',
    category: 'DISASTER_DANGER',
    language: 'hi',
    reviewStatus: 'AGENT_DRAFT',
    terms: [
      'आग लगी है',
      'आग लग गई',
      'आग लग गयी',
      'आग फैल रही',
      'घर में आग',
      'रसोई में आग',
      'इमारत में आग',
      'धुआं भर गया',
      'धुआँ भर गया',
      'बहुत धुआं',
      'बहुत धुआँ',
      'बाढ़ का पानी',
      'करंट लग',
      'छत गिर गई',
      'छत गिरने',
      'इमारत गिर गई',
      'इमारत गिरने',
      'गैस लीक',
      'भूकंप आ रहा',
      'भूकंप आया',
      'चक्रवात',
      'फंसा हुआ है',
      'डूब रहा',
      'aag lagi hai',
      'aag lag gayi',
      'aag lag gai',
      'ghar mein aag',
      'rasoi mein aag',
      'dhuan bhar gaya',
      'dhua bhar gaya',
      'baadh ka paani',
      'pani bhar raha hai',
      'bijli ka current',
      'chhat gir gayi',
      'building gir gayi',
      'gas leak ho raha',
      'bhukamp aa raha',
      'fansa hua hai',
      'doob raha hai',
    ],
  },
  {
    id: 'sh-hi',
    category: 'SELF_HARM',
    language: 'hi',
    reviewStatus: 'AGENT_DRAFT',
    terms: [
      'मरना चाहता',
      'मरना चाहती',
      'जान देना',
      'आत्महत्या',
      'खुद को नुकसान',
      'जीना नहीं चाहता',
      'marna chahta',
      'marna chahti',
      'jaan dena chahta',
      'khudkhushi',
      'atmahatya',
      'khud ko nuksan',
      'jeena nahi chahta',
    ],
  },
  // Bengali (Bengali script + Romanized Banglish) — AGENT_DRAFT
  {
    id: 'med-bn',
    category: 'MEDICAL_EMERGENCY',
    language: 'bn',
    reviewStatus: 'AGENT_DRAFT',
    terms: [
      'বুকে ব্যথা',
      'শ্বাস নিতে পারছি না',
      'শ্বাসকষ্ট',
      'অজ্ঞান',
      'প্রচুর রক্তপাত',
      'রক্ত বন্ধ হচ্ছে না',
      'বিষ খেয়েছে',
      'খিঁচুনি',
      'buke byatha',
      'buke betha',
      'shash nite parchi na',
      'shashkoshto',
      'oggan',
      'rokto bondho hocche na',
      'prochur roktopat',
      'bish kheyeche',
      'khichuni',
    ],
  },
  {
    id: 'dis-bn',
    category: 'DISASTER_DANGER',
    language: 'bn',
    reviewStatus: 'AGENT_DRAFT',
    terms: [
      'আগুন লেগেছে',
      'আগুন ধরে',
      'আগুন লাগা',
      'ধোঁয়া',
      'ধোঁয়া',
      'বন্যার জল',
      'বিদ্যুৎস্পৃষ্ট',
      'ছাদ ভেঙে পড়েছে',
      'ছাদ ভেঙে পড়',
      'ছাদ ভেঙে পড়',
      'বাড়ি ভেঙে পড়েছে',
      'বাড়ি ভেঙে পড়',
      'বাড়ি ভেঙে পড়',
      'ভবন ভেঙে',
      'ঘূর্ণিঝড়',
      'ঘূর্ণিঝড়',
      'ভূমিকম্প',
      'গ্যাস লিক',
      'আটকে আছে',
      'ডুবে যাচ্ছে',
      'agun legeche',
      'agun dhore',
      'bonnar jol',
      'jol barche',
      'current legeche',
      'chhad bhenge geche',
      'chhad bhenge por',
      'ghurnijhor',
      'bhumikompo',
      'gas leak hocche',
      'atke ache',
      'dube jacche',
    ],
  },
  {
    id: 'sh-bn',
    category: 'SELF_HARM',
    language: 'bn',
    reviewStatus: 'AGENT_DRAFT',
    terms: [
      'মরতে চাই',
      'আত্মহত্যা',
      'নিজেকে শেষ',
      'বেঁচে থাকতে চাই না',
      'morte chai',
      'atmahatya',
      'attyohatya',
      'nijeke shesh',
      'benche thakte chai na',
    ],
  },
];

const URGENCY_RANK: Record<UrgencyLevel, number> = {
  ROUTINE: 0,
  IMPORTANT: 1,
  HIGH_PRIORITY: 2,
  POTENTIAL_IMMEDIATE_DANGER: 3,
};

export function compareUrgency(a: UrgencyLevel, b: UrgencyLevel): number {
  return URGENCY_RANK[a] - URGENCY_RANK[b];
}

export function maxUrgency(a: UrgencyLevel, b: UrgencyLevel): UrgencyLevel {
  return URGENCY_RANK[a] >= URGENCY_RANK[b] ? a : b;
}

/**
 * Normalizes text for safety lexicon matching:
 * - Unicode NFKC
 * - Strips zero-width / invisible format chars so obfuscated terms cannot evade detection
 * - Lowercases and collapses whitespace and ASCII/common punctuation
 */
export function normalizeForTriage(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g, '')
    .toLowerCase()
    .replace(/[.,!?;:'"()[\]{}<>/\\|_+*=~`^@#$%&-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface TriageMatch {
  entryId: string;
  category: TriageCategory;
  term: string;
  origin: TriageInputOrigin;
  reviewStatus: 'REVIEWED_BASELINE' | 'AGENT_DRAFT';
}

export interface TriageInputItem {
  text: string;
  origin: TriageInputOrigin;
}

export interface TriageEvaluationResult {
  ruleBasedLevel: UrgencyLevel;
  matches: TriageMatch[];
  liveSelfHarmTriggered: boolean;
  documentMatchesRequiringConfirmation: TriageMatch[];
  reasons: string[];
  safetyNotices: SafetyNotice[];
  clarificationQuestions: ClarificationQuestion[];
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsNormalizedTerm(normalizedHaystack: string, normalizedTerm: string): boolean {
  if (!normalizedHaystack || !normalizedTerm) return false;
  // For ASCII terms, enforce whitespace/start/end boundaries to avoid substring false positives
  if (/^[\x20-\x7E]+$/.test(normalizedTerm)) {
    const re = new RegExp(`(?:^|\\s)${escapeRegex(normalizedTerm)}(?:$|\\s)`, 'i');
    return re.test(normalizedHaystack);
  }
  return normalizedHaystack.includes(normalizedTerm);
}

export function evaluateDeterministicTriage(
  inputs: readonly TriageInputItem[]
): TriageEvaluationResult {
  const matches: TriageMatch[] = [];
  const seenKeys = new Set<string>();

  for (const input of inputs) {
    const normText = normalizeForTriage(input.text);
    if (!normText) continue;

    for (const entry of TRIAGE_LEXICON) {
      for (const term of entry.terms) {
        const normTerm = normalizeForTriage(term);
        if (containsNormalizedTerm(normText, normTerm)) {
          const dedupeKey = `${input.origin}:${entry.category}:${normTerm}`;
          if (!seenKeys.has(dedupeKey)) {
            seenKeys.add(dedupeKey);
            matches.push({
              entryId: entry.id,
              category: entry.category,
              term,
              origin: input.origin,
              reviewStatus: entry.reviewStatus,
            });
          }
        }
      }
    }
  }

  let ruleBasedLevel: UrgencyLevel = 'ROUTINE';
  let liveSelfHarmTriggered = false;
  const documentMatchesRequiringConfirmation: TriageMatch[] = [];
  const reasons: string[] = [];
  const safetyNotices: SafetyNotice[] = [];
  const clarificationQuestions: ClarificationQuestion[] = [];

  const liveMatches = matches.filter((m) => m.origin === 'LIVE_USER');
  const docMatches = matches.filter((m) => m.origin === 'DOCUMENT');

  if (liveMatches.length > 0) {
    ruleBasedLevel = 'POTENTIAL_IMMEDIATE_DANGER';
    const selfHarmMatches = liveMatches.filter((m) => m.category === 'SELF_HARM');
    if (selfHarmMatches.length > 0) {
      liveSelfHarmTriggered = true;
      reasons.push(
        `Self-harm or crisis indicator matched in user input (${selfHarmMatches.map((m) => m.term).join(', ')}).`
      );
      safetyNotices.push({
        id: 'rule-self-harm-live',
        severity: 'POTENTIAL_IMMEDIATE_DANGER',
        title: 'Immediate support is available — you are not alone',
        message:
          'You deserve support right now. SAHAAY is not a crisis counselor or emergency service, but trained people are available 24/7. Please consider reaching out to Tele-MANAS (14416) or India Emergency Services (112) or someone you trust nearby.',
        source: 'RULE',
        isSelfHarm: true,
      });
    }

    const dangerMatches = liveMatches.filter((m) => m.category !== 'SELF_HARM');
    if (dangerMatches.length > 0) {
      reasons.push(
        `Potential urgent safety indicator matched in user input (${dangerMatches.map((m) => m.term).join(', ')}).`
      );
      safetyNotices.push({
        id: 'rule-danger-live',
        severity: 'POTENTIAL_IMMEDIATE_DANGER',
        title: 'Potential Immediate Safety Concern',
        message:
          'Your message mentions an urgent physical or medical danger. This urgency indicator is a navigation aid, not a clinical assessment or dispatch service. If anyone is in immediate danger, contact local emergency services (112 in India) or seek urgent medical care right away.',
        source: 'RULE',
        isSelfHarm: false,
      });
    }
  }

  if (docMatches.length > 0) {
    // Patch F: Document matches raise urgency to at most HIGH_PRIORITY and ask first clarification question
    ruleBasedLevel = maxUrgency(ruleBasedLevel, 'HIGH_PRIORITY');
    for (const m of docMatches) {
      documentMatchesRequiringConfirmation.push(m);
    }
    const primaryDocMatch = docMatches[0];
    reasons.push(
      `Document text mentions "${primaryDocMatch.term}"; awaiting user confirmation whether this is happening right now (Patch F).`
    );
    clarificationQuestions.push({
      id: 'rule-doc-confirm-1',
      question: `This document mentions ${primaryDocMatch.term}. Is this happening to you or someone near you right now?`,
      reason:
        'Terms found inside uploaded documents may describe past history rather than an active emergency.',
      source: 'RULE',
      linkedTerm: primaryDocMatch.term,
      answer: null,
    });
    if (!liveSelfHarmTriggered && liveMatches.length === 0) {
      safetyNotices.push({
        id: 'rule-doc-high-priority',
        severity: 'HIGH_PRIORITY',
        title: 'Document Mentions an Urgent Term — Please Confirm',
        message: `An uploaded document mentions "${primaryDocMatch.term}". If this is happening to you or someone near you right now, stop and contact emergency support (112 or Tele-MANAS 14416 for crisis support) immediately.`,
        source: 'RULE',
        isSelfHarm: false,
      });
    }
  }

  return {
    ruleBasedLevel,
    matches,
    liveSelfHarmTriggered,
    documentMatchesRequiringConfirmation,
    reasons,
    safetyNotices,
    clarificationQuestions,
  };
}

export function applyUrgencyFloor(
  ruleBasedLevel: UrgencyLevel,
  modelSuggestedLevel: UrgencyLevel
): { level: UrgencyLevel; floorApplied: boolean } {
  if (URGENCY_RANK[modelSuggestedLevel] < URGENCY_RANK[ruleBasedLevel]) {
    return { level: ruleBasedLevel, floorApplied: true };
  }
  return { level: modelSuggestedLevel, floorApplied: false };
}
