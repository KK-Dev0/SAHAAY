import type { EmergencyScenarioId, LanguageCode } from './schemas.js';

export interface StaticEmergencyGuidanceItem {
  scenarioId: EmergencyScenarioId;
  language: LanguageCode;
  reviewStatus: 'REVIEWED_BASELINE' | 'AGENT_DRAFT';
  title: string;
  immediateSteps: string[];
  avoidSteps: string[];
  recommendedHelplineNumbers: string[];
}

const SCENARIO_CATALOG: Record<
  EmergencyScenarioId,
  {
    keywords: string[];
    recommendedHelplineNumbers: string[];
    byLang: Record<
      LanguageCode,
      {
        reviewStatus: 'REVIEWED_BASELINE' | 'AGENT_DRAFT';
        title: string;
        immediateSteps: string[];
        avoidSteps: string[];
      }
    >;
  }
> = {
  flood: {
    keywords: [
      'flood',
      'flooding',
      'rising water',
      'flood water',
      'waterlogged',
      'बाढ़',
      'baadh',
      'pani bhar',
      'বন্যা',
      'bonna',
      'jol barche',
    ],
    recommendedHelplineNumbers: ['112', '1070', '108'],
    byLang: {
      'en-IN': {
        reviewStatus: 'REVIEWED_BASELINE',
        title: 'Flood / Rising Water Safety Steps',
        immediateSteps: [
          'Move immediately to higher floors or higher ground away from flowing water.',
          'Switch off main electricity supply only if safe and dry to touch.',
          'Keep identification, essential medicines, drinking water, and charged phone in a waterproof pouch.',
        ],
        avoidSteps: [
          'Do not walk, swim, or drive through moving floodwater.',
          'Do not touch fallen power lines or wet electrical poles.',
        ],
      },
      'hi-IN': {
        reviewStatus: 'AGENT_DRAFT',
        title: 'बाढ़ / जलभराव सुरक्षा कदम (समीक्षाधीन मसौदा)',
        immediateSteps: [
          'तुरंत ऊपरी मंज़िल या ऊँचे सुरक्षित स्थान पर जाएँ।',
          'यदि हाथ और स्विच पूरी तरह सूखे हों, तभी मुख्य बिजली बंद करें।',
          'जरूरी दवाइयाँ, पहचान पत्र, पीने का पानी और चार्ज किया हुआ फ़ोन वाटरप्रूफ थैली में रखें।',
        ],
        avoidSteps: [
          'बहते बाढ़ के पानी में पैदल चलने या वाहन चलाने से बचें।',
          'गीले बिजली के खंभों या गिरे हुए तारों को न छुएँ।',
        ],
      },
      'bn-IN': {
        reviewStatus: 'AGENT_DRAFT',
        title: 'বন্যা / জলস্ফীতি নিরাপত্তা পদক্ষেপ (খসড়া)',
        immediateSteps: [
          'অবিলম্বে উঁচু তলায় বা উঁচু নিরাপদ স্থানে সরে যান।',
          'হাত ও সুইচ শুকনো থাকলে তবেই মূল বিদ্যুৎ সংযোগ বন্ধ করুন।',
          'প্রয়োজনীয় ওষুধ, পরিচয়পত্র, পানীয় জল ও চার্জ করা ফোন জলরোধী ব্যাগে রাখুন।',
        ],
        avoidSteps: [
          'স্রোতের জলের মধ্যে হাঁটবেন না বা গাড়ি চালাবেন না।',
          'ভেজা বিদ্যুতের খুঁটি বা ছিঁড়ে পড়া তার স্পর্শ করবেন না।',
        ],
      },
    },
  },
  fire: {
    keywords: [
      'fire',
      'smoke',
      'flames',
      'burning',
      'gas leak',
      'आग',
      'धुआं',
      'गैस लीक',
      'aag lagi',
      'dhuan',
      'আগুন',
      'ধোঁয়া',
      'agun',
    ],
    recommendedHelplineNumbers: ['112', '101', '108'],
    byLang: {
      'en-IN': {
        reviewStatus: 'REVIEWED_BASELINE',
        title: 'Fire / Smoke Safety Steps',
        immediateSteps: [
          'Alert people nearby and evacuate immediately using stairs, never elevators.',
          'Stay low to the floor under smoke and cover your nose and mouth with cloth.',
          'Call 101 or 112 once you reach open air outside.',
        ],
        avoidSteps: [
          'Do not re-enter a burning building for belongings.',
          'Do not open hot doors or use lifts.',
        ],
      },
      'hi-IN': {
        reviewStatus: 'AGENT_DRAFT',
        title: 'आग / धुएँ से सुरक्षा कदम (समीक्षाधीन मसौदा)',
        immediateSteps: [
          'आसपास के लोगों को सचेत करें और तुरंत सीढ़ियों से बाहर निकलें, लिफ्ट का उपयोग न करें।',
          'धुएँ से बचने के लिए नीचे झुककर चलें और कपड़े से नाक-मुँह ढकें।',
          'सुरक्षित खुले स्थान पर पहुँचकर 101 या 112 पर कॉल करें।',
        ],
        avoidSteps: [
          'सामान लेने के लिए जलती इमारत में वापस न जाएँ।',
          'गर्म दरवाज़े न खोलें।',
        ],
      },
      'bn-IN': {
        reviewStatus: 'AGENT_DRAFT',
        title: 'আগুন / ধোঁয়া থেকে নিরাপত্তা পদক্ষেপ (খসড়া)',
        immediateSteps: [
          'আশেপাশের সবাইকে সতর্ক করুন এবং লিফট ব্যবহার না করে সিঁড়ি দিয়ে দ্রুত বেরিয়ে যান।',
          'ধোঁয়ার নিচে মাথা নিচু করে চলুন এবং নাক-মুখ কাপড় দিয়ে ঢাকুন।',
          'খোলা নিরাপদ জায়গায় পৌঁছে 101 বা 112 নম্বরে কল করুন।',
        ],
        avoidSteps: [
          'জিনিসপত্র আনতে জ্বলন্ত বাড়ির ভিতরে ফিরে যাবেন না।',
          'গরম দরজা খুলবেন না।',
        ],
      },
    },
  },
  earthquake: {
    keywords: [
      'earthquake',
      'tremor',
      'building collapse',
      'roof collapse',
      'भूकंप',
      'छत गिर',
      'इमारत गिर',
      'bhukamp',
      'ভূমিকম্প',
      'ছাদ ভেঙে',
    ],
    recommendedHelplineNumbers: ['112', '1070', '108'],
    byLang: {
      'en-IN': {
        reviewStatus: 'REVIEWED_BASELINE',
        title: 'Earthquake Safety Steps',
        immediateSteps: [
          'Drop, Cover under sturdy furniture away from glass/windows, and Hold On until shaking stops.',
          'Once shaking stops, evacuate calmly via stairs and move to an open area away from buildings and poles.',
          'Expect aftershocks and check for gas leaks before turning on lights.',
        ],
        avoidSteps: [
          'Do not use elevators or stand near tall unsecured shelves or balconies.',
          'Do not light matches or lighters if you suspect a gas leak.',
        ],
      },
      'hi-IN': {
        reviewStatus: 'AGENT_DRAFT',
        title: 'भूकंप सुरक्षा कदम (समीक्षाधीन मसौदा)',
        immediateSteps: [
          'झुकें, मजबूत मेज़ के नीचे सिर-गर्दन ढकें और झटके रुकने तक पकड़कर रखें।',
          'कंपन रुकने के बाद सीढ़ियों से खुले मैदान में निकलें, इमारतों और तारों से दूर रहें।',
          'गैस की गंध आने पर बिजली या माचिस न जलाएँ।',
        ],
        avoidSteps: [
          'लिफ्ट का उपयोग न करें और काँच की खिड़कियों के पास न खड़े हों।',
        ],
      },
      'bn-IN': {
        reviewStatus: 'AGENT_DRAFT',
        title: 'ভূমিকম্প নিরাপত্তা পদক্ষেপ (খসড়া)',
        immediateSteps: [
          'নিচু হয়ে শক্ত টেবিলের নিচে আশ্রয় নিন ও কাঁপুনি থামা পর্যন্ত মাথা ঢেকে ধরে থাকুন।',
          'কাঁপুনি থামলে সিঁড়ি দিয়ে খোলা জায়গায় বেরিয়ে আসুন এবং বাড়ি ও বিদ্যুতের খুঁটি থেকে দূরে থাকুন।',
        ],
        avoidSteps: [
          'লিফট ব্যবহার করবেন না এবং জানালার কাঁচের কাছে দাঁড়াবেন না।',
        ],
      },
    },
  },
  cyclone: {
    keywords: [
      'cyclone',
      'storm surge',
      'hurricane',
      'gale',
      'चक्रवात',
      'तूफान',
      'toofan',
      'ঘূর্ণিঝড়',
      'ghurnijhor',
    ],
    recommendedHelplineNumbers: ['112', '1070', '108'],
    byLang: {
      'en-IN': {
        reviewStatus: 'REVIEWED_BASELINE',
        title: 'Cyclone / Severe Storm Safety Steps',
        immediateSteps: [
          'Stay indoors in the strongest interior room away from windows and glass doors.',
          'Keep flashlights, clean drinking water, essential medications, and battery backup ready.',
          'Follow official local district/disaster updates once safe; do not step out during a sudden calm ("eye" of storm).',
        ],
        avoidSteps: [
          'Do not shelter under trees, tin sheds, or damaged structures.',
          'Do not go near coastlines or swollen drains.',
        ],
      },
      'hi-IN': {
        reviewStatus: 'AGENT_DRAFT',
        title: 'चक्रवात / तेज़ तूफ़ान सुरक्षा कदम (समीक्षाधीन मसौदा)',
        immediateSteps: [
          'खिड़कियों और काँच के दरवाज़ों से दूर घर के सबसे मजबूत भीतरी कमरे में रहें।',
          'टॉर्च, पीने का पानी, जरूरी दवाइयाँ और पावर बैंक तैयार रखें।',
        ],
        avoidSteps: [
          'पेड़ों, टीन शेड या कमजोर दीवारों के नीचे शरण न लें।',
        ],
      },
      'bn-IN': {
        reviewStatus: 'AGENT_DRAFT',
        title: 'ঘূর্ণিঝড় নিরাপত্তা পদক্ষেপ (খসড়া)',
        immediateSteps: [
          'জানালা ও কাঁচের দরজা থেকে দূরে ঘরের সবচেয়ে মজবুত অংশে থাকুন।',
          'টর্চ, পানীয় জল, জরুরি ওষুধ এবং চার্জ করা পাওয়ার ব্যাংক কাছে রাখুন।',
        ],
        avoidSteps: [
          'গাছের নিচে বা দুর্বল ছাদের নিচে আশ্রয় নেবেন না।',
        ],
      },
    },
  },
  road_accident: {
    keywords: [
      'road accident',
      'car crash',
      'bike crash',
      'hit by car',
      'collision',
      'सड़क दुर्घटना',
      'एक्सीडेंट',
      'accident',
      'সড়ক দুর্ঘটনা',
    ],
    recommendedHelplineNumbers: ['112', '102', '108'],
    byLang: {
      'en-IN': {
        reviewStatus: 'REVIEWED_BASELINE',
        title: 'Road Accident Immediate Safety Steps',
        immediateSteps: [
          'Ensure personal safety from oncoming traffic and switch on hazard indicators if safe.',
          'Call 112 / 108 / 102 immediately and share exact landmarks or highway markers.',
          'Keep an injured person still unless there is immediate fire or traffic danger.',
        ],
        avoidSteps: [
          'Do not move a person with suspected neck or spine injury unless life-threatening danger forces it.',
          'Do not give food or liquids to an unconscious or severely injured person.',
        ],
      },
      'hi-IN': {
        reviewStatus: 'AGENT_DRAFT',
        title: 'सड़क दुर्घटना सुरक्षा कदम (समीक्षाधीन मसौदा)',
        immediateSteps: [
          'आने वाले ट्रैफ़िक से अपनी सुरक्षा सुनिश्चित करें और तुरंत 112 / 108 / 102 पर कॉल करें।',
          'सड़क के नजदीकी मील के पत्थर या स्पष्ट स्थान का विवरण दें।',
        ],
        avoidSteps: [
          'आग या तुरंत खतरे के बिना गर्दन/रीढ़ की चोट वाले घायल व्यक्ति को न हिलाएँ।',
        ],
      },
      'bn-IN': {
        reviewStatus: 'AGENT_DRAFT',
        title: 'সড়ক দুর্ঘটনা নিরাপত্তা পদক্ষেপ (খসড়া)',
        immediateSteps: [
          'যানবাহনের ঝুঁকি এড়িয়ে নিরাপদে দাঁড়ান এবং অবিলম্বে 112 / 108 / 102 নম্বরে কল করুন।',
          'আশেপাশের ল্যান্ডমার্ক বা রাস্তার সঠিক অবস্থান জানান।',
        ],
        avoidSteps: [
          'আগুন বা তাৎক্ষণিক বিপদ না থাকলে গুরুতর আহত ব্যক্তির ঘাড় বা মেরুদণ্ড নড়াবেন না।',
        ],
      },
    },
  },
  medical_emergency: {
    keywords: [
      'chest pain',
      'cannot breathe',
      'difficulty breathing',
      'stroke',
      'unconscious',
      'heavy bleeding',
      'seizure',
      'overdose',
      'poisoning',
      'anaphylaxis',
      'सीने में दर्द',
      'सांस',
      'बेहोश',
      'খিঁচুনি',
      'বুকে ব্যথা',
      'শ্বাসকষ্ট',
      'অজ্ঞান',
      'প্রচুর রক্তপাত',
    ],
    recommendedHelplineNumbers: ['112', '102', '108'],
    byLang: {
      'en-IN': {
        reviewStatus: 'REVIEWED_BASELINE',
        title: 'Medical Emergency Immediate Support Steps',
        immediateSteps: [
          'Call 112 or your local ambulance helpline (108 / 102, state-dependent) immediately.',
          'Have someone stay with the person, note symptom start time, and gather current medicines or allergies.',
          'For heavy external bleeding, apply firm steady clean-cloth pressure if safe.',
        ],
        avoidSteps: [
          'Do not drive yourself during chest pain, fainting, stroke symptoms, or severe breathing difficulty.',
          'Do not force food, drink, or unprescribed medication into someone drowsy, seizing, or unconscious.',
        ],
      },
      'hi-IN': {
        reviewStatus: 'AGENT_DRAFT',
        title: 'चिकित्सीय आपातकाल सुरक्षा कदम (समीक्षाधीन मसौदा)',
        immediateSteps: [
          'तुरंत 112 या राज्य एम्बुलेंस नंबर 108 / 102 पर कॉल करें।',
          'मरीज़ के पास रहें, लक्षण शुरू होने का समय नोट करें और चल रही दवाइयाँ पास रखें।',
        ],
        avoidSteps: [
          'अचेत या दौरे वाले व्यक्ति को कुछ खाने-पीने को न दें।',
        ],
      },
      'bn-IN': {
        reviewStatus: 'AGENT_DRAFT',
        title: 'চিকিৎসা জরুরি অবস্থায় পদক্ষেপ (খসড়া)',
        immediateSteps: [
          'অবিলম্বে 112 বা অ্যাম্বুলেন্স নম্বর 108 / 102-তে কল করুন।',
          'রোগীর পাশে থাকুন, উপসর্গ শুরুর সময় লিখে রাখুন এবং বর্তমান ওষুধের তালিকা হাতের কাছে রাখুন।',
        ],
        avoidSteps: [
          'অজ্ঞান বা খিঁচুনি হওয়া মানুষকে কোনো খাবার বা জল দেবেন না।',
        ],
      },
    },
  },
};

export const ALL_EMERGENCY_SCENARIOS: readonly EmergencyScenarioId[] = [
  'flood',
  'fire',
  'earthquake',
  'cyclone',
  'road_accident',
  'medical_emergency',
] as const;

export function detectEmergencyScenarios(texts: string[]): EmergencyScenarioId[] {
  const normalized = texts
    .join(' ')
    .normalize('NFKC')
    .toLowerCase();
  const matched: EmergencyScenarioId[] = [];
  for (const id of ALL_EMERGENCY_SCENARIOS) {
    if (SCENARIO_CATALOG[id].keywords.some((kw) => normalized.includes(kw.toLowerCase()))) {
      matched.push(id);
    }
  }
  return matched;
}

export function getStaticEmergencyGuidance(
  scenarioIds: EmergencyScenarioId[],
  language: LanguageCode
): StaticEmergencyGuidanceItem[] {
  const unique = Array.from(new Set(scenarioIds));
  return unique.map((scenarioId) => {
    const entry = SCENARIO_CATALOG[scenarioId];
    const localized = entry.byLang[language];
    return {
      scenarioId,
      language,
      reviewStatus: localized.reviewStatus,
      title: localized.title,
      immediateSteps: localized.immediateSteps,
      avoidSteps: localized.avoidSteps,
      recommendedHelplineNumbers: entry.recommendedHelplineNumbers,
    };
  });
}
