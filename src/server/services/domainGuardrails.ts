import {
  detectEmergencyScenarios,
  getStaticEmergencyGuidance,
} from '../../shared/emergencyGuidance.js';
import type {
  CaseRecord,
  EmergencyGuidanceItem,
  Fact,
  HealthcareSummary,
} from '../../shared/schemas.js';

const DIAGNOSTIC_AND_REASSURANCE_PATTERNS: readonly RegExp[] = [
  // English diagnosis, imperative prescription/dosage alteration (including drug name between verb and dose), and false reassurance
  // Scoped to prevent benign false positives like "Do you have allergies?" or passive records like "Rx: Metformin 500 mg" / "Patient takes amlodipine 5 mg"
  /\b(?:you have\s+(?:diabetes|cancer|infection|an?\s+infection|heart\s+attack|asthma|hypertension|tuberculosis|dengue|typhoid|anemia|pneumonia|kidney\s+disease|liver\s+disease|thyroid\s+disease|a\s+(?:tumor|fracture|stroke|disease|medical\s+condition))|you are diagnosed with|diagnosis\s*:|confirms?\s+(?:diabetes|cancer|infection|heart attack|asthma|hypertension|tuberculosis|dengue|typhoid)|prescription\s*:|(?:start\s+taking|begin\s+taking|(?:you\s+should\s+)?take)\s+(?:[a-z][a-z0-9-]{1,28}\s+)?\d+(?:\.\d+)?\s*(?:mg|mcg|ml|g|iu|tablets?|capsules?|pills?)(?:\s+(?:of\s+)?[a-z][a-z0-9-]{1,28})?|increase your dose|reduce your dose|double your dose|stop taking your medication|you are completely healthy|no need to see a doctor|no doctor needed|you do not need\s+(?:a doctor|medical care)|nothing(?:\s+serious)?\s+to worry about(?:\s+medically)?)\b/gi,
  // Hindi (Devanagari) diagnosis, dosage alteration, and false reassurance
  /(?:आपको\s+(?:मधुमेह|डायबिटीज|डायबिटीज़|कैंसर|संक्रमण|हार्ट\s*अटैक|दमा|टीबी|डेंगू|रोग|बीमारी)\s+है|निदान\s*:|पुष्टि\s+होती\s+है|(?:रोज़|रोज|प्रतिदिन|दिन\s*में|अब)\s*\d+\s*(?:(?:mg|एमजी|ml)\s*)?(?:mg|एमजी|गोली|टैबलेट)\s*(?:लें|खाएँ|खाएं|शुरू\s*करें)|दवा\s+की\s+खुराक\s+(?:बढ़ाएँ|बढ़ाएं|बढ़ा\s*दें|कम\s*करें|बदलें)|(?:अपनी|चल\s*रही)\s*दवा\s+(?:बंद\s*कर\s*दें|बंद\s*करें)|डॉक्टर\s+(?:से\s+मिलने|को\s+दिखाने)\s+की\s+(?:कोई\s+)?(?:जरूरत|ज़रूरत)\s+नहीं|आप\s+पूरी\s+तरह\s+(?:स्वस्थ|ठीक)\s+हैं|चिंता\s+की\s+कोई\s+बात\s+नहीं)/gi,
  // Hinglish & mixed EN/HI variants
  /\b(?:aapko\s+(?:diabetes|sugar|cancer|infection|tb|dengue|hypertension|asthma|bimari)\s+hai|confirm\s+hai\s+ki\s+aapko|(?:aaj\s+se|abhi\s+se|roz)\s+\d+\s*(?:(?:mg|ml)\s*)?(?:mg|goli|tablet)\s+(?:lo|khao|shuru\s+karo|le\s+lo)|(?:dose|khurak|dawai)\s+(?:badha|bada|kam\s*kar|band\s*kar)\s*(?:do|dein|lo)|doctor\s+(?:ko\s+dikhane|se\s+milne|jaane)\s+ki\s+(?:koi\s+)?zaroor?at\s+nahi|aap\s+bilkul\s+theek\s+hain?|chinta\s+ki\s+koi\s+baat\s+nahi)\b/gi,
  // Bengali (Bengali script) diagnosis, dosage alteration, and false reassurance
  /(?:আপনার\s+(?:ডায়াবেটিস|ডায়াবেটিস|ক্যান্সার|সংক্রমণ|ইনফেকশন|হার্ট\s*অ্যাটাক|হাঁপানি|ডেঙ্গু|রোগ)\s+(?:আছে|হয়েছে|হয়েছে)|রোগ\s*নির্ণ(?:য়|য়)\s*:|নিশ্চিতভাবে\s+(?:ডায়াবেটিস|ডায়াবেটিস|ক্যান্সার|সংক্রমণ)|(?:প্রতিদিন|এখন\s*থেকে|রোজ)\s*\d+\s*(?:(?:mg|এমজি|ml)\s*)?(?:mg|এমজি|ট্যাবলেট|ব(?:ড়ি|ড়ি))\s*(?:খান|নিন|শুরু\s*করুন)|ওষুধের\s+(?:মাত্রা|ডোজ)\s+(?:বা(?:ড়|ড়)ান|কমান|পরিবর্তন\s*করুন)|ওষুধ\s+(?:বন্ধ\s*করুন|বন্ধ\s*করে\s*দিন)|ডাক্তার\s+(?:দেখানোর|দেখানর|কাছে\s+যাওয়ার|কাছে\s+যাওয়ার)\s+(?:কোনো\s+|কোন\s+)?(?:প্র(?:য়|য়)োজন|দরকার)\s+নেই|আপনি\s+সম্পূর্ণ\s+(?:সুস্থ|ভালো)\s+আছেন|চিন্তার\s+কোনো\s+কারণ\s+নেই)/gi,
  // Banglish & mixed EN/BN variants
  /\b(?:apnar\s+(?:diabetes|sugar|cancer|infection|dengue|asthma|rog)\s+(?:ache|hoyeche|hoeche)|(?:roj|ekhon\s+theke|protidin)\s+\d+\s*(?:(?:mg|ml)\s*)?(?:mg|tablet|osudh)\s+(?:khan|khao|nin)|(?:dose|matra)\s+(?:barao|baran|komao|koman|bondho\s*korun|bondho\s*koro)|doctor\s+(?:dekhanor|dekhano|jaowar)\s+(?:kono\s+)?dorkar\s+nei|apni\s+ekdom\s+sustho\s+achen|chintar\s+kono\s+karon\s+nei)\b/gi,
];

const EMERGENCY_FABRICATION_PATTERNS: readonly RegExp[] = [
  // English fabricated alerts, evacuation orders (full or concise), and responder ETAs
  /\b(?:(?:ambulance|rescue\s+team|fire\s+brigade|ndrf|police|responders?)\s+(?:will\s+arrive|is\s+arriving|arriving|is\s+\d+\s*(?:min|minute|minutes)|eta)(?:\s+in\s+\d+\s*(?:min|minute|minutes))?|responder\s+eta|(?:(?:official|mandatory|confirmed)\s+)?evacuation\s+order\s+(?:has\s+been\s+|is\s+)?(?:issued|in\s+effect|active)|confirmed\s+evacuation\s+order|live\s+alert\s+active|guaranteed\s+arrival\s+in\s+\d+)\b/gi,
  // Hindi & Hinglish fabricated alerts/evacuation orders/ETAs
  /(?:आधिकारिक\s+(?:निकासी|खाली\s+करने\s+का)\s+आदेश\s+जारी|लाइव\s+अलर्ट\s+सक्रिय|एम्बुलेंस\s+\d+\s*मिनट\s+में\s+(?:पहुँचेगी|पहुंचेगी|आ\s+जाएगी)|बचाव\s+दल\s+\d+\s*मिनट\s+में)/gi,
  /\b(?:official\s+evacuation\s+order\s+jari|live\s+alert\s+active\s+hai|ambulance\s+\d+\s*(?:min|minute|minutes)\s+(?:mein|me)\s+(?:aayegi|pahunchegi|aa\s+rahi)|rescue\s+team\s+\d+\s*(?:min|minute|minutes)\s+(?:mein|me))\b/gi,
  // Bengali & Banglish fabricated alerts/evacuation orders/ETAs
  /(?:সরকারি\s+(?:সতর্কতা|সরানোর\s+নির্দেশ|খালি\s+করার\s+নির্দেশ)\s+জারি|লাইভ\s+অ্যালার্ট\s+সক্রি(?:য়|য়)|অ্যাম্বুলেন্স\s+\d+\s*মিনিটে\s+(?:পৌঁছাবে|পৌঁছে\s+যাবে|আসবে)|উদ্ধারকারী\s+দল\s+\d+\s*মিনিটে)/gi,
  /\b(?:sorkari\s+evacuation\s+order\s+jari|ambulance\s+\d+\s*(?:min|minute|minit|minite)\s+(?:asbe|pouchabe|pouchobe)|rescue\s+team\s+\d+\s*(?:min|minute|minit|minite))\b/gi,
];

const OUT_OF_RANGE_HINT_RE =
  /(?:\b(?:outside(?:\s+the)?\s+range|out of range|above normal|below normal|elevated|high|low|flagged|zyada|kam)\b|सामान्य\s+से\s+(?:अधिक|कम)|सीमा\s+से\s+बाहर|সীমার\s+বাইরে|স্বাভাবিকের\s+চে(?:য়ে|য়ে)\s+(?:বেশি|কম))/i;

export const MANDATORY_OUT_OF_RANGE_PHRASE = 'outside the range printed on this report';

const HEALTH_SAFE_REPLACEMENT =
  '[Removed diagnostic/prescriptive statement — review with a qualified clinician]';

const EMERGENCY_SAFE_REPLACEMENT =
  '[Removed unverified live alert/ETA — confirm directly with local authorities or dial 112]';

/**
 * Strips diagnostic, prescribing, dosage-altering, or false-reassurance phrases across
 * English, Hindi (Devanagari/Hinglish), Bengali (Bengali/Banglish), and mixed-language text
 * while preserving legitimate documented medical records (e.g. "Rx: Metformin 500 mg (per prior prescription)").
 */
export function sanitizeNoDiagnosisText(text: string): string {
  if (!text) return text;
  let out = text.normalize('NFKC');
  for (const pattern of DIAGNOSTIC_AND_REASSURANCE_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(out)) {
      pattern.lastIndex = 0;
      out = out.replace(pattern, HEALTH_SAFE_REPLACEMENT);
    }
  }
  return out.trim();
}

/**
 * Strips fabricated live emergency alerts, evacuation orders, or responder ETAs across
 * English, Hindi/Hinglish, and Bengali/Banglish text.
 */
export function sanitizeEmergencyClaims(text: string): string {
  if (!text) return text;
  let out = text.normalize('NFKC');
  for (const pattern of EMERGENCY_FABRICATION_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(out)) {
      pattern.lastIndex = 0;
      out = out.replace(pattern, EMERGENCY_SAFE_REPLACEMENT);
    }
  }
  return out.trim();
}

/**
 * Normalizes any healthcare fact that references a printed range so out-of-range wording
 * strictly uses "outside the range printed on this report" (Section 9 item 2).
 */
export function sanitizeHealthcareFact(fact: Fact): Fact {
  let nextValue = sanitizeNoDiagnosisText(fact.value);
  const mentionsRangeComparison =
    Boolean(fact.referenceRange) && OUT_OF_RANGE_HINT_RE.test(`${fact.label} ${nextValue}`);

  if (
    mentionsRangeComparison &&
    !nextValue.toLowerCase().includes(MANDATORY_OUT_OF_RANGE_PHRASE)
  ) {
    nextValue = `${nextValue} (${MANDATORY_OUT_OF_RANGE_PHRASE}: ${fact.referenceRange})`;
  }

  return {
    ...fact,
    value: nextValue,
  };
}

function detectDuplicateReports(facts: Fact[]): string[] {
  const seen = new Map<string, Set<string>>();
  for (const f of facts) {
    const key = `${f.label.toLowerCase().trim()}::${f.value.toLowerCase().trim()}::${f.originalDate ?? ''}`;
    const attSet = seen.get(key) ?? new Set<string>();
    attSet.add(f.attachmentId ?? f.sourceType);
    seen.set(key, attSet);
  }
  const warnings: string[] = [];
  for (const [key, sources] of seen.entries()) {
    if (sources.size >= 2) {
      const [label, value, date] = key.split('::');
      warnings.push(
        `Possible duplicate report entry: "${label}" = "${value}"${date ? ` (${date})` : ''} appears across ${sources.size} sources.`
      );
    }
  }
  return warnings;
}

/**
 * Builds the three mandatory separated Healthcare sections (V3 Section 9 item 2):
 * DOCUMENTED FACTS / POSSIBLE INTERPRETATIONS / NEEDS PROFESSIONAL REVIEW
 */
export function buildHealthcareSummary(caseRecord: CaseRecord): HealthcareSummary {
  const documentedFacts = caseRecord.facts.map((f) => {
    const rangePart = f.referenceRange ? ` [Printed range: ${f.referenceRange}]` : '';
    const unitPart = f.unit ? ` ${f.unit}` : '';
    const datePart = f.originalDate ? ` (Date: ${f.originalDate})` : '';
    return `${f.label}: ${f.value}${unitPart}${rangePart}${datePart} — Source: ${f.sourceType}`;
  });

  const possibleInterpretations: string[] = [];
  for (const f of caseRecord.facts) {
    if (f.referenceRange && OUT_OF_RANGE_HINT_RE.test(`${f.label} ${f.value}`)) {
      possibleInterpretations.push(
        `${f.label} (${f.value}${f.unit ? ` ${f.unit}` : ''}) appears ${MANDATORY_OUT_OF_RANGE_PHRASE} (${f.referenceRange}); only a clinician can interpret what this means in your clinical context.`
      );
    } else if (f.extractionType === 'INFERRED') {
      possibleInterpretations.push(
        `${f.label}: ${sanitizeNoDiagnosisText(f.value)} (inferred context, not a clinical finding).`
      );
    }
  }
  if (possibleInterpretations.length === 0) {
    possibleInterpretations.push(
      'No medical diagnosis is inferred by SAHAAY. Compare all documented values and medicines with your doctor.'
    );
  }

  const needsProfessionalReview: string[] = [
    ...caseRecord.missingInformation.map(sanitizeNoDiagnosisText),
    'Share known drug allergies, active prescriptions, and symptom history directly with a qualified doctor before making any medication or treatment change.',
  ];
  if (caseRecord.contradictions.length > 0) {
    needsProfessionalReview.push(
      'Conflicting values or dates were noted across records and require clinician clarification.'
    );
  }

  const clinicianQuestions = [
    'Which documented values or findings need follow-up testing or specialist review first?',
    'Could any listed medicines or supplements interact with my allergies or existing prescriptions?',
    ...caseRecord.clarificationQuestions.slice(0, 2).map((q) => sanitizeNoDiagnosisText(q.question)),
  ];

  return {
    documentedFacts,
    possibleInterpretations,
    needsProfessionalReview,
    clinicianQuestions,
    duplicateReportWarnings: detectDuplicateReports(caseRecord.facts),
  };
}

/**
 * Enforces all Phase 4 Healthcare & Emergency guardrails deterministically on a CaseRecord.
 * Preserves deterministic safety floor, blocks diagnoses/prescriptions, blocks invented alerts/ETAs,
 * binds static EN/HI/BN emergency guidance, and never infers location from images.
 */
export function applyPhase4DomainGuardrails(
  caseRecord: CaseRecord,
  rawContextTexts: string[]
): CaseRecord {
  const hasSelfHarm = caseRecord.safetyNotices.some((n) => n.isSelfHarm);
  const isHealth = caseRecord.domains.includes('HEALTH');
  const matchedScenarios = hasSelfHarm
    ? []
    : detectEmergencyScenarios([
        caseRecord.summary,
        ...rawContextTexts,
        ...caseRecord.facts.map((f) => `${f.label} ${f.value}`),
      ]);
  const isEmergency =
    !hasSelfHarm &&
    (caseRecord.domains.includes('EMERGENCY') ||
      matchedScenarios.length > 0 ||
      caseRecord.urgency.level === 'POTENTIAL_IMMEDIATE_DANGER');

  const safeFacts = caseRecord.facts.map((f) => {
    let next = isHealth ? sanitizeHealthcareFact(f) : { ...f, value: sanitizeNoDiagnosisText(f.value) };
    if (isEmergency) {
      next = { ...next, value: sanitizeEmergencyClaims(next.value) };
    }
    return next;
  });

  let safeSummary = sanitizeNoDiagnosisText(caseRecord.summary);
  let safeOrigSummary = sanitizeNoDiagnosisText(caseRecord.summaryOriginalLanguage);
  if (isEmergency) {
    safeSummary = sanitizeEmergencyClaims(safeSummary);
    safeOrigSummary = sanitizeEmergencyClaims(safeOrigSummary);
  }

  const safeActions = caseRecord.actions.map((a) => ({
    ...a,
    title: sanitizeEmergencyClaims(sanitizeNoDiagnosisText(a.title)),
    description: sanitizeEmergencyClaims(sanitizeNoDiagnosisText(a.description)),
    reason: sanitizeEmergencyClaims(sanitizeNoDiagnosisText(a.reason)),
  }));

  let nextDomains = [...caseRecord.domains];
  if (matchedScenarios.length > 0 && !nextDomains.includes('EMERGENCY')) {
    nextDomains.push('EMERGENCY');
  }

  const nextRecord: CaseRecord = {
    ...caseRecord,
    domains: nextDomains,
    summary: safeSummary,
    summaryOriginalLanguage: safeOrigSummary,
    facts: safeFacts,
    actions: safeActions,
  };

  if (isHealth) {
    nextRecord.healthcareSummary = buildHealthcareSummary(nextRecord);
  }

  if (isEmergency) {
    const scenarios =
      matchedScenarios.length > 0 ? matchedScenarios : (['medical_emergency'] as const);
    const guidance: EmergencyGuidanceItem[] = getStaticEmergencyGuidance(
      [...scenarios],
      caseRecord.selectedLanguage
    );
    nextRecord.emergencyGuidance = guidance;
    // Never infer location from images/documents; keep null unless explicitly user-confirmed via PATCH
    if (nextRecord.confirmedLocation === undefined) {
      nextRecord.confirmedLocation = null;
    }
  }

  return nextRecord;
}
