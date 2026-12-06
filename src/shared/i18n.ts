import type { LanguageCode } from './schemas.js';

export interface UiStrings {
  htmlLang: 'en' | 'hi' | 'bn';
  languageLabel: string;
  headline: string;
  subheading: string;
  countryLabel: string;
  textPlaceholder: string;
  addImagesLabel: string;
  addPdfsLabel: string;
  readAloudLabel: string;
  stopReadingLabel: string;
  readAloudUnavailableNote: string;
  voiceRecordButton: string;
  voiceRerecordButton: string;
  voiceStopButtonPrefix: string;
  voiceCancelButton: string;
  voiceUploadButton: string;
  voiceUnsupportedText: string;
  voiceRecordingStatusPrefix: string;
  voiceRecordedUploadNote: string;
  voicePermissionDeniedBanner: string;
  voiceStartError: string;
  voiceDeletePreviewButton: string;
  voicePreviewAriaLabel: string;
  privacyDataFlowPrefix: string;
  privacyDataFlowText: string;
  limitsNote: string;
  consentHeading: string;
  consentLeavesDevice: string;
  consentPurpose: string;
  adultConfirmLabel: string;
  analyzeButton: string;
  cancelButton: string;
  understandingTab: string;
  verificationTab: string;
  verificationHeading: string;
  verificationEligibilityDisclaimer: string;
  verificationPromptHeading: string;
  verificationApproveButton: string;
  verificationCheckingLabel: string;
  verificationNoQueriesNote: string;
  verificationUnavailableBanner: string;
  verificationQueryUsedLabel: string;
  verificationRetrievedAtLabel: string;
  verificationOpenSiteButton: string;
  verificationConfirmUrlPrompt: string;
  verificationConfirmOpenButton: string;
  verificationCancelOpenButton: string;
  actionPlanTab: string;
  summaryShareTab: string;
  privacyTab: string;
  redactToggleLabel: string;
  redactPreviewWarning: string;
  copyButton: string;
  downloadTxtButton: string;
  downloadMdButton: string;
  printButton: string;
  endSessionButton: string;
  urgencyDisclaimer: string;
  groundingDisabledNote: string;
  healthDocumentedFactsHeading: string;
  healthPossibleInterpretationsHeading: string;
  healthNeedsReviewHeading: string;
  healthClinicianQuestionsHeading: string;
  healthNoDiagnosisDisclaimer: string;
  emergencyHeading: string;
  emergencyLocationPromptLabel: string;
  emergencyLocationPlaceholder: string;
  emergencyConfirmLocationBtn: string;
  emergencyLocationSavedPrefix: string;
  emergencyNoImageLocationNote: string;
  emergencyNoFabricatedAlertsNote: string;
  emergencyStaticGuidanceNote: string;
  emergencyTapHelplineHeading: string;
  emergencyCopySummaryBtn: string;
}

export const UI_STRINGS: Record<LanguageCode, UiStrings> = {
  'en-IN': {
    htmlLang: 'en',
    languageLabel: 'English (India)',
    headline: "Big problems don't arrive in neat little boxes.",
    subheading:
      "Tell SAHAAY what's happening. Add your files, photos or voice. We'll help organize the information, check relevant sources and find your next safe step.",
    countryLabel: 'Country / Region',
    textPlaceholder:
      'Describe what happened in your own words (English, Hindi, Bengali, Hinglish, or Banglish)...',
    addImagesLabel: 'Add Photos / Notice Images (JPEG, PNG, WebP)',
    addPdfsLabel: 'Add PDF Documents',
    readAloudLabel: 'Read Aloud',
    stopReadingLabel: 'Stop Reading',
    readAloudUnavailableNote:
      'Read Aloud is unavailable because no voice is installed in your browser/OS for this language.',
    voiceRecordButton: 'Record Voice Note',
    voiceRerecordButton: 'Re-record Voice Note',
    voiceStopButtonPrefix: 'Stop Recording',
    voiceCancelButton: 'Cancel Recording',
    voiceUploadButton: 'Upload Audio Clip (.webm, .mp4, .wav, .mp3)',
    voiceUnsupportedText:
      'Browser microphone recording unavailable — use audio file upload or typing below.',
    voiceRecordingStatusPrefix: 'Recording in progress…',
    voiceRecordedUploadNote: '(recorded upload, not live chat)',
    voicePermissionDeniedBanner:
      'Microphone access was blocked in your browser. Allow mic access in browser settings to record, or upload an existing audio clip / type your note above.',
    voiceStartError:
      'Could not start voice recording. Try uploading an audio file or typing instead.',
    voiceDeletePreviewButton: 'Delete Voice Preview',
    voicePreviewAriaLabel: 'Recorded voice preview',
    privacyDataFlowPrefix: 'Data Flow:',
    privacyDataFlowText:
      "Your typed text, voice clips/audio recordings, and attached images/PDFs are sent to this application's server over HTTPS/local HTTP, stripped of image EXIF metadata, and processed via the Gemini API to transcribe voice notes and structure your case.",
    limitsNote:
      'Limits: Up to 6 files total. Images <= 10 MB each (auto-resized if oversized, EXIF stripped). PDFs <= 20 MB each. Voice clips <= 15 MB / 5 minutes (recorded upload, not real-time chat). Base64 request kept under 18 MB per attachment.',
    consentHeading: 'Before You Submit (Plain-Language Data Notice)',
    consentLeavesDevice:
      'What leaves your device: Only the text, voice clips/audio recordings, photos, and PDFs you add to this case are sent to this app server and processed via the Gemini API to transcribe audio and organize your case.',
    consentPurpose:
      'Purpose & temporary processing: Used only to generate your structured summary and safe next steps in temporary server memory. No database or user account is created. You can delete all session data anytime.',
    adultConfirmLabel: 'I confirm that I am 18 years or older.',
    analyzeButton: 'Organize & Find Safe Steps',
    cancelButton: 'Cancel',
    understandingTab: 'Understanding',
    verificationTab: 'Verification',
    verificationHeading: 'Verification & Official Sources',
    verificationEligibilityDisclaimer:
      'Verifying a general rule does not verify your personal eligibility. Grounded links come strictly from server-checked metadata.',
    verificationPromptHeading: 'SAHAAY wants to check these questions with official sources',
    verificationApproveButton: 'Approve & Check Official Sources',
    verificationCheckingLabel: 'Checking official sources...',
    verificationNoQueriesNote: 'No external rule queries were queued for this case.',
    verificationUnavailableBanner:
      'Live Search grounding is unavailable on the current API tier (billing required / HTTP 429). Approving records honest UNVERIFIED statuses without fabricating sources.',
    verificationQueryUsedLabel: 'Query used:',
    verificationRetrievedAtLabel: 'Retrieved at:',
    verificationOpenSiteButton: 'Review Official Site',
    verificationConfirmUrlPrompt: 'You are about to open this verified official destination:',
    verificationConfirmOpenButton: 'Confirm & Open Official Site',
    verificationCancelOpenButton: 'Cancel',
    actionPlanTab: 'Action Plan',
    summaryShareTab: 'Summary & Share',
    privacyTab: 'Privacy & Settings',
    redactToggleLabel: 'Hide personal details (best effort)',
    redactPreviewWarning:
      'Please read this preview carefully before sharing. Automated redaction is best-effort and may miss some names or details.',
    copyButton: 'Copy Text',
    downloadTxtButton: 'Download .txt',
    downloadMdButton: 'Download .md',
    printButton: 'Print Summary',
    endSessionButton: 'End Session & Delete All Data Now',
    urgencyDisclaimer:
      'Urgency indicators are navigation aids only — not a medical diagnosis, legal determination, or emergency dispatch.',
    groundingDisabledNote:
      'Live verification was not performed (Search grounding is disabled on the current API tier). Never treat unverified rules as official.',
    healthDocumentedFactsHeading: 'DOCUMENTED FACTS',
    healthPossibleInterpretationsHeading: 'POSSIBLE INTERPRETATIONS',
    healthNeedsReviewHeading: 'NEEDS PROFESSIONAL REVIEW',
    healthClinicianQuestionsHeading: 'Questions to Ask Your Doctor',
    healthNoDiagnosisDisclaimer:
      'SAHAAY is a healthcare navigation aid, not a clinician or diagnostic tool. It never diagnoses conditions, prescribes medicines, or changes dosages.',
    emergencyHeading: 'Emergency & Disaster Assistance',
    emergencyLocationPromptLabel: 'Confirm Your Current Location (City / Area / Landmark)',
    emergencyLocationPlaceholder: 'e.g., Near Station Road, Pune (typed manually by you)',
    emergencyConfirmLocationBtn: 'Confirm Location',
    emergencyLocationSavedPrefix: 'User-confirmed location:',
    emergencyNoImageLocationNote:
      'SAHAAY never infers GPS or street location from photos. Enter your location manually only if safe to share.',
    emergencyNoFabricatedAlertsNote:
      'SAHAAY cannot see live official alerts, evacuation orders, or responder ETAs, and never dials emergency services automatically.',
    emergencyStaticGuidanceNote:
      'Immediate safety steps below come from SAHAAY’s static human-reviewable guidance library.',
    emergencyTapHelplineHeading: 'Verified Official Support Numbers (Tap to Call Manually):',
    emergencyCopySummaryBtn: 'Copy Redacted Incident Summary',
  },
  'hi-IN': {
    htmlLang: 'hi',
    languageLabel: 'हिन्दी (Hindi)',
    headline: "Big problems don't arrive in neat little boxes.",
    subheading:
      "Tell SAHAAY what's happening. Add your files, photos or voice. We'll help organize the information, check relevant sources and find your next safe step.",
    countryLabel: 'देश / क्षेत्र',
    textPlaceholder:
      'जो हो रहा है उसे अपने शब्दों में लिखें (हिन्दी, अंग्रेज़ी या हिंग्लिश में)...',
    addImagesLabel: 'फ़ोटो / नोटिस की तस्वीर जोड़ें (JPEG, PNG, WebP)',
    addPdfsLabel: 'PDF दस्तावेज़ जोड़ें',
    readAloudLabel: 'पढ़कर सुनाएँ',
    stopReadingLabel: 'पढ़ना रोकें',
    readAloudUnavailableNote:
      'पढ़कर सुनाना उपलब्ध नहीं है क्योंकि इस भाषा के लिए आपके ब्राउज़र या डिवाइस में आवाज़ (voice) उपलब्ध नहीं है।',
    voiceRecordButton: 'आवाज़ रिकॉर्ड करें',
    voiceRerecordButton: 'आवाज़ दोबारा रिकॉर्ड करें',
    voiceStopButtonPrefix: 'रिकॉर्डिंग रोकें',
    voiceCancelButton: 'रिकॉर्डिंग रद्द करें',
    voiceUploadButton: 'ऑडियो क्लिप अपलोड करें (.webm, .mp4, .wav, .mp3)',
    voiceUnsupportedText:
      'इस ब्राउज़र में माइक्रोफ़ोन रिकॉर्डिंग उपलब्ध नहीं है — नीचे ऑडियो फ़ाइल अपलोड करें या लिखकर बताएँ।',
    voiceRecordingStatusPrefix: 'रिकॉर्डिंग चल रही है…',
    voiceRecordedUploadNote: '(रिकॉर्डेड अपलोड, लाइव बातचीत नहीं)',
    voicePermissionDeniedBanner:
      'आपके ब्राउज़र में माइक्रोफ़ोन की अनुमति रोकी गई है। रिकॉर्ड करने के लिए ब्राउज़र सेटिंग में माइक्रोफ़ोन की अनुमति दें, या कोई ऑडियो क्लिप अपलोड करें / ऊपर लिखकर बताएँ।',
    voiceStartError:
      'आवाज़ रिकॉर्डिंग शुरू नहीं हो सकी। कृपया ऑडियो फ़ाइल अपलोड करें या लिखकर बताएँ।',
    voiceDeletePreviewButton: 'आवाज़ पूर्वावलोकन हटाएँ',
    voicePreviewAriaLabel: 'रिकॉर्ड की गई आवाज़ का पूर्वावलोकन',
    privacyDataFlowPrefix: 'डेटा प्रवाह:',
    privacyDataFlowText:
      'आपका लिखा हुआ टेक्स्ट, आवाज़ क्लिप/ऑडियो रिकॉर्डिंग, और जोड़ी गई तस्वीरें/PDF इस ऐप सर्वर पर भेजी जाती हैं, तस्वीरों से EXIF मेटाडेटा हटाया जाता है, और ऑडियो लिखने व केस व्यवस्थित करने के लिए Gemini API से प्रोसेस की जाती हैं।',
    limitsNote:
      'सीमा: कुल अधिकतम 6 फ़ाइलें। फ़ोटो <= 10 MB, PDF <= 20 MB, आवाज़ क्लिप <= 15 MB / 5 मिनट (रिकॉर्डेड अपलोड)। प्रत्येक फ़ाइल का base64 अनुरोध 18 MB से कम।',
    consentHeading: 'भेजने से पहले (सरल डेटा सूचना)',
    consentLeavesDevice:
      'आपके डिवाइस से क्या जाता है: केवल वही टेक्स्ट, आवाज़ क्लिप/ऑडियो रिकॉर्डिंग, फ़ोटो और PDF जो आप इस केस में जोड़ते हैं, ऑडियो लिखने और केस व्यवस्थित करने के लिए इस ऐप सर्वर और Gemini API को भेजे जाते हैं।',
    consentPurpose:
      'उद्देश्य और अस्थायी प्रोसेसिंग: केवल आपका सारांश और अगले सुरक्षित कदम तैयार करने के लिए अस्थायी सर्वर मेमोरी में उपयोग। कोई स्थायी डेटाबेस या खाता नहीं बनता। आप कभी भी सारा डेटा तुरंत हटा सकते हैं।',
    adultConfirmLabel: 'मैं पुष्टि करता/करती हूँ कि मेरी आयु 18 वर्ष या उससे अधिक है।',
    analyzeButton: 'जानकारी व्यवस्थित करें और सुरक्षित कदम देखें',
    cancelButton: 'रद्द करें',
    understandingTab: 'समझ (Understanding)',
    verificationTab: 'सत्यापन (Verification)',
    verificationHeading: 'सत्यापन और आधिकारिक स्रोत',
    verificationEligibilityDisclaimer:
      'किसी सामान्य नियम का सत्यापन आपकी व्यक्तिगत पात्रता की पुष्टि नहीं करता। लिंक केवल सर्वर द्वारा जाँचे गए मेटाडेटा से आते हैं।',
    verificationPromptHeading: 'SAHAAY wants to check these questions with official sources / SAHAAY आधिकारिक स्रोतों से इन प्रश्नों की जाँच करना चाहता है',
    verificationApproveButton: 'अनुमति दें और आधिकारिक स्रोत जाँचें',
    verificationCheckingLabel: 'आधिकारिक स्रोत जाँचे जा रहे हैं...',
    verificationNoQueriesNote: 'इस केस के लिए कोई बाहरी नियम प्रश्न कतार में नहीं है।',
    verificationUnavailableBanner:
      'वर्तमान API टियर पर लाइव Search grounding उपलब्ध नहीं है (बिलिंग आवश्यक / HTTP 429)। अनुमति देने पर बिना स्रोत गढ़े स्पष्ट UNVERIFIED स्थिति दर्ज होगी।',
    verificationQueryUsedLabel: 'उपयोग की गई क्वेरी:',
    verificationRetrievedAtLabel: 'प्राप्ति समय:',
    verificationOpenSiteButton: 'आधिकारिक साइट देखें',
    verificationConfirmUrlPrompt: 'आप यह सत्यापित आधिकारिक पता खोलने जा रहे हैं:',
    verificationConfirmOpenButton: 'पुष्टि करें और आधिकारिक साइट खोलें',
    verificationCancelOpenButton: 'रद्द करें',
    actionPlanTab: 'कार्य योजना (Action Plan)',
    summaryShareTab: 'सारांश और साझा करें',
    privacyTab: 'गोपनीयता और सेटिंग्स',
    redactToggleLabel: 'Hide personal details (best effort) / व्यक्तिगत विवरण छिपाएँ (सर्वोत्तम प्रयास)',
    redactPreviewWarning:
      'साझा करने से पहले इस पूर्वावलोकन को ध्यान से पढ़ें। स्वचालित संपादन सर्वोत्तम प्रयास है और कुछ नाम या विवरण छूट सकते हैं।',
    copyButton: 'टेक्स्ट कॉपी करें',
    downloadTxtButton: '.txt डाउनलोड करें',
    downloadMdButton: '.md डाउनलोड करें',
    printButton: 'सारांश प्रिंट करें',
    endSessionButton: 'सत्र समाप्त करें और सारा डेटा अभी हटाएँ',
    urgencyDisclaimer:
      'तात्कालिकता संकेत केवल मार्गदर्शन के लिए हैं — यह चिकित्सीय निदान, कानूनी सलाह या आपातकालीन डिस्पैच नहीं है।',
    groundingDisabledNote:
      'लाइव सत्यापन नहीं किया गया (वर्तमान API टियर पर Search grounding बंद है)।',
    healthDocumentedFactsHeading: 'DOCUMENTED FACTS (दस्तावेज़ में दर्ज तथ्य)',
    healthPossibleInterpretationsHeading: 'POSSIBLE INTERPRETATIONS (संभावित व्याख्याएँ)',
    healthNeedsReviewHeading: 'NEEDS PROFESSIONAL REVIEW (चिकित्सक समीक्षा आवश्यक)',
    healthClinicianQuestionsHeading: 'डॉक्टर से पूछने योग्य प्रश्न',
    healthNoDiagnosisDisclaimer:
      'SAHAAY केवल स्वास्थ्य जानकारी व्यवस्थित करने का माध्यम है — यह डॉक्टर या निदान उपकरण नहीं है, न ही दवा या खुराक बदलता है।',
    emergencyHeading: 'आपातकालीन और आपदा सहायता',
    emergencyLocationPromptLabel: 'अपना वर्तमान स्थान स्वयं लिखकर पुष्टि करें (शहर / क्षेत्र / पहचान चिह्न)',
    emergencyLocationPlaceholder: 'जैसे: स्टेशन रोड के पास (केवल आपके द्वारा लिखा हुआ)',
    emergencyConfirmLocationBtn: 'स्थान की पुष्टि करें',
    emergencyLocationSavedPrefix: 'उपयोगकर्ता द्वारा पुष्ट स्थान:',
    emergencyNoImageLocationNote:
      'SAHAAY तस्वीरों से स्थान या GPS का अनुमान कभी नहीं लगाता।',
    emergencyNoFabricatedAlertsNote:
      'SAHAAY लाइव सरकारी अलर्ट, निकासी आदेश या एम्बुलेंस पहुँचने का समय नहीं बता सकता और न ही अपने-आप कॉल करता है।',
    emergencyStaticGuidanceNote:
      'नीचे दिए गए सुरक्षा कदम मानवीय समीक्षा योग्य स्थिर (static) मार्गदर्शन लाइब्रेरी से हैं।',
    emergencyTapHelplineHeading: 'सत्यापित आधिकारिक सहायता नंबर (स्वयं टैप करके कॉल करें):',
    emergencyCopySummaryBtn: 'गोपनीय विवरण छिपाकर घटना सारांश कॉपी करें',
  },
  'bn-IN': {
    htmlLang: 'bn',
    languageLabel: 'বাংলা (Bengali)',
    headline: "Big problems don't arrive in neat little boxes.",
    subheading:
      "Tell SAHAAY what's happening. Add your files, photos or voice. We'll help organize the information, check relevant sources and find your next safe step.",
    countryLabel: 'দেশ / অঞ্চল',
    textPlaceholder:
      'কী ঘটছে তা নিজের ভাষায় লিখুন (বাংলা, ইংরেজি বা বাংলিশে)...',
    addImagesLabel: 'ছবি / নোটিশের ছবি যোগ করুন (JPEG, PNG, WebP)',
    addPdfsLabel: 'PDF নথি যোগ করুন',
    readAloudLabel: 'পড়ে শোনান',
    stopReadingLabel: 'পড়া থামান',
    readAloudUnavailableNote:
      'পড়ে শোনানো উপলব্ধ নয় কারণ এই ভাষার জন্য আপনার ব্রাউজার বা ডিভাইসে কোনো ভয়েস ইনস্টল করা নেই।',
    voiceRecordButton: 'ভয়েস নোট রেকর্ড করুন',
    voiceRerecordButton: 'আবার ভয়েস নোট রেকর্ড করুন',
    voiceStopButtonPrefix: 'রেকর্ডিং থামান',
    voiceCancelButton: 'রেকর্ডিং বাতিল করুন',
    voiceUploadButton: 'অডিও ক্লিপ আপলোড করুন (.webm, .mp4, .wav, .mp3)',
    voiceUnsupportedText:
      'এই ব্রাউজারে মাইক্রোফোন রেকর্ডিং উপলব্ধ নয় — নিচে অডিও ফাইল আপলোড করুন অথবা লিখে জানান।',
    voiceRecordingStatusPrefix: 'রেকর্ডিং চলছে…',
    voiceRecordedUploadNote: '(রেকর্ডেড আপলোড, লাইভ চ্যাট নয়)',
    voicePermissionDeniedBanner:
      'আপনার ব্রাউজারে মাইক্রোফোনের অনুমতি বন্ধ করা আছে। রেকর্ড করতে ব্রাউজার সেটিংস থেকে মাইক্রোফোন চালু করুন, অথবা অডিও ক্লিপ আপলোড করুন / উপরে লিখে জানান।',
    voiceStartError:
      'ভয়েস রেকর্ডিং শুরু করা যায়নি। অনুগ্রহ করে অডিও ফাইল আপলোড করুন অথবা লিখে জানান।',
    voiceDeletePreviewButton: 'ভয়েস প্রিভিউ মুছুন',
    voicePreviewAriaLabel: 'রেকর্ড করা ভয়েসের প্রিভিউ',
    privacyDataFlowPrefix: 'ডেটা প্রবাহ:',
    privacyDataFlowText:
      'আপনার লেখা টেক্সট, ভয়েস ক্লিপ/অডিও রেকর্ডিং এবং সংযুক্ত ছবি/PDF এই অ্যাপ সার্ভারে পাঠানো হয়, ছবির EXIF মেটাডেটা মুছে ফেলা হয় এবং অডিও ট্রান্সক্রাইব ও কেস সাজানোর জন্য Gemini API-তে প্রক্রিয়াকরণ করা হয়।',
    limitsNote:
      'সীমা: মোট সর্বোচ্চ ৬টি ফাইল। ছবি <= 10 MB, PDF <= 20 MB, অডিও ক্লিপ <= 15 MB / ৫ মিনিট (রেকর্ডেড আপলোড)। প্রতি ফাইল base64 অনুরোধ 18 MB-এর কম।',
    consentHeading: 'জমা দেওয়ার আগে (সহজ ডেটা বিজ্ঞপ্তি)',
    consentLeavesDevice:
      'আপনার ডিভাইস থেকে কী যায়: শুধুমাত্র আপনি যে লেখা, ভয়েস ক্লিপ/অডিও রেকর্ডিং, ছবি এবং PDF এই কেসে যোগ করবেন, সেগুলিই অডিও লেখা ও কেস গুছিয়ে দেওয়ার জন্য অ্যাপ সার্ভার এবং Gemini API-তে পাঠানো হয়।',
    consentPurpose:
      'উদ্দেশ্য ও অস্থায়ী প্রক্রিয়াকরণ: শুধুমাত্র আপনার সারাংশ ও পরবর্তী নিরাপদ পদক্ষেপ তৈরির জন্য অস্থায়ী সার্ভার মেমোরিতে ব্যবহৃত হয়। কোনো স্থায়ী ডেটাবেস বা অ্যাকাউন্ট তৈরি হয় না। আপনি যেকোনো সময় সব ডেটা মুছে ফেলতে পারেন।',
    adultConfirmLabel: 'আমি নিশ্চিত করছি যে আমার বয়স ১৮ বছর বা তার বেশি।',
    analyzeButton: 'তথ্য গুছিয়ে নিরাপদ পদক্ষেপ দেখুন',
    cancelButton: 'বাতিল করুন',
    understandingTab: 'বোঝাপড়া (Understanding)',
    verificationTab: 'যাচাইকরণ (Verification)',
    verificationHeading: 'যাচাইকরণ ও সরকারি উৎস',
    verificationEligibilityDisclaimer:
      'কোনো সাধারণ নিয়ম যাচাই করলে আপনার ব্যক্তিগত যোগ্যতা প্রমাণিত হয় না। লিংকগুলি কেবল সার্ভার-যাচাইকৃত মেটাডেটা থেকে আসে।',
    verificationPromptHeading: 'SAHAAY wants to check these questions with official sources / SAHAAY সরকারি উৎস থেকে এই প্রশ্নগুলি যাচাই করতে চায়',
    verificationApproveButton: 'অনুমোদন করুন ও সরকারি উৎস যাচাই করুন',
    verificationCheckingLabel: 'সরকারি উৎস যাচাই করা হচ্ছে...',
    verificationNoQueriesNote: 'এই কেসের জন্য কোনো বাহ্যিক নিয়মের প্রশ্ন তৈরি হয়নি।',
    verificationUnavailableBanner:
      'বর্তমান API টিয়ারে লাইভ Search grounding উপলব্ধ নয় (বিলিং প্রয়োজন / HTTP 429)। অনুমোদন করলে কোনো উৎস বানিয়ে না দেখিয়ে স্পষ্ট UNVERIFIED অবস্থা নথিভুক্ত হবে।',
    verificationQueryUsedLabel: 'ব্যবহৃত প্রশ্ন:',
    verificationRetrievedAtLabel: 'সংগ্রহের সময়:',
    verificationOpenSiteButton: 'সরকারি সাইট পর্যালোচনা করুন',
    verificationConfirmUrlPrompt: 'আপনি এই যাচাইকৃত সরকারি ঠিকানাটি খুলতে যাচ্ছেন:',
    verificationConfirmOpenButton: 'নিশ্চিত করুন ও সরকারি সাইট খুলুন',
    verificationCancelOpenButton: 'বাতিল করুন',
    actionPlanTab: 'কর্মপরিকল্পনা (Action Plan)',
    summaryShareTab: 'সারাংশ ও শেয়ার',
    privacyTab: 'গোপনীয়তা ও সেটিংস',
    redactToggleLabel: 'Hide personal details (best effort) / ব্যক্তিগত তথ্য লুকান (সর্বোত্তম প্রচেষ্টা)',
    redactPreviewWarning:
      'শেয়ার করার আগে অনুগ্রহ করে এই প্রিভিউটি মন দিয়ে পড়ুন। স্বয়ংক্রিয় গোপনীয়তা আবরণ সর্বোত্তম প্রচেষ্টা মাত্র এবং কিছু নাম বা তথ্য থেকে যেতে পারে।',
    copyButton: 'টেক্সট কপি করুন',
    downloadTxtButton: '.txt ডাউনলোড',
    downloadMdButton: '.md ডাউনলোড',
    printButton: 'সারাংশ প্রিন্ট করুন',
    endSessionButton: 'সেশন শেষ করুন ও এখনই সব ডেটা মুছুন',
    urgencyDisclaimer:
      'জরুরি সূচক শুধুমাত্র নির্দেশনার জন্য — এটি চিকিৎসকের রোগনির্ণয়, আইনি পরামর্শ বা জরুরি ডিসপ্যাচ নয়।',
    groundingDisabledNote:
      'লাইভ যাচাইকরণ করা হয়নি (বর্তমান API টিয়ারে Search grounding বন্ধ আছে)।',
    healthDocumentedFactsHeading: 'DOCUMENTED FACTS (নথিতে থাকা তথ্য)',
    healthPossibleInterpretationsHeading: 'POSSIBLE INTERPRETATIONS (সম্ভাব্য ব্যাখ্যা)',
    healthNeedsReviewHeading: 'NEEDS PROFESSIONAL REVIEW (চিকিৎসকের পর্যালোচনা প্রয়োজন)',
    healthClinicianQuestionsHeading: 'ডাক্তারকে জিজ্ঞাসা করার প্রশ্ন',
    healthNoDiagnosisDisclaimer:
      'SAHAAY কেবল স্বাস্থ্যতথ্য গুছিয়ে দেয় — এটি চিকিৎসক বা রোগনির্ণয়ের যন্ত্র নয় এবং ওষুধ বা মাত্রা পরিবর্তন করে না।',
    emergencyHeading: 'জরুরি ও দুর্যোগ সহায়তা',
    emergencyLocationPromptLabel: 'আপনার বর্তমান অবস্থান নিজে লিখে নিশ্চিত করুন (শহর / এলাকা / ল্যান্ডমার্ক)',
    emergencyLocationPlaceholder: 'যেমন: স্টেশন রোডের কাছে (শুধুমাত্র আপনার লেখা)',
    emergencyConfirmLocationBtn: 'অবস্থান নিশ্চিত করুন',
    emergencyLocationSavedPrefix: 'ব্যবহারকারী-নিশ্চিত অবস্থান:',
    emergencyNoImageLocationNote:
      'SAHAAY ছবি থেকে কখনোই GPS বা অবস্থান অনুমান করে না।',
    emergencyNoFabricatedAlertsNote:
      'SAHAAY লাইভ সতর্কতা, সরানোর নির্দেশ বা অ্যাম্বুলেন্স পৌঁছানোর সময় তৈরি করে না এবং নিজে থেকে কল করে না।',
    emergencyStaticGuidanceNote:
      'নিচের নিরাপত্তা পদক্ষেপগুলি মানব-পর্যালোচনাযোগ্য স্থির (static) নির্দেশিকা থেকে নেওয়া।',
    emergencyTapHelplineHeading: 'যাচাইকৃত সরকারি সহায়তা নম্বর (নিজে ট্যাপ করে কল করুন):',
    emergencyCopySummaryBtn: 'ব্যক্তিগত তথ্য লুকিয়ে ঘটনার সারাংশ কপি করুন',
  },
};
