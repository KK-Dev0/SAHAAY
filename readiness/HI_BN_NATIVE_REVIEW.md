# SAHAAY — Hindi (`hi-IN`) & Bengali (`bn-IN`) Native-Speaker Review Workbook

> **Classification:** **`PENDING REVIEW`** (`ZERO NATIVE-SPEAKER SIGN-OFFS RECEIVED`)
> **Honesty Rule:** Every Hindi and Bengali string below was extracted directly from repository source files (`src/shared/i18n.ts`, `src/client/App.tsx`, `src/shared/replayDemos.ts`, `src/shared/triage.ts`, `src/shared/emergencyGuidance.ts`, `src/server/services/domainGuardrails.ts`, `src/server/services/incrementalDag.ts`). **All HI/BN strings are AI/agent-authored (`AGENT_DRAFT` / unverified) and must NOT be represented as native-speaker approved.** Unreviewed Hindi and Bengali submissions are **server-excluded** when `PILOT_MODE=true` (`Stage 2A`).

---

## 1. Summary of Unverified / Untranslated Localization Gaps Found in Code

| Gap | Classification | Details |
|---|---|---|
| **6 HI/BN Triage Lexicons (`133` terms)** | `PENDING REVIEW` | `med-hi`, `dis-hi`, `sh-hi`, `med-bn`, `dis-bn`, `sh-bn` in [src/shared/triage.ts](../src/shared/triage.ts#L110-L291) carry `reviewStatus: 'AGENT_DRAFT'`. |
| **12 HI/BN Static Emergency Cards** | `PENDING REVIEW` | All 6 scenarios x 2 languages in [src/shared/emergencyGuidance.ts](../src/shared/emergencyGuidance.ts) carry `reviewStatus: 'AGENT_DRAFT'` and have **step-count parity gaps** vs. English ([DISASTER_SAFETY_REVIEW_PACKET.md](./DISASTER_SAFETY_REVIEW_PACKET.md) `DIS-01`, [CLINICAL_REVIEW_PACKET.md](./CLINICAL_REVIEW_PACKET.md) `CLN-02`). |
| **Untranslated English Fragments in HI/BN** | `IMPLEMENTED` (gap documented) / `PENDING REVIEW` | `UI_STRINGS['hi-IN'].headline`/`subheading`, `UI_STRINGS['bn-IN'].headline`/`subheading` ([i18n.ts:179-181, 274-276](../src/shared/i18n.ts#L179-L181)), Start hero `<h1>`, server notices (`triage.ts:409-455`), `buildHealthcareSummary` boilerplate (`domainGuardrails.ts:150-169`), and `PrivacySettingsView`/`HealthcareView`/`EmergencyView` secondary badges remain English. |
| **Bengali `'খুঁত'` -> `'খিঁচুনি'` Defect (`CLN-01`)** | `VERIFIED` (code fix) / `PENDING REVIEW` (native confirmation) | Garbled Bengali keyword `'খুঁত'` ("flaw") at [emergencyGuidance.ts:315](../src/shared/emergencyGuidance.ts#L315) corrected to `'খিঁচুনি'` ("seizure") and regression-tested in `tests/readiness/security-and-governance.test.ts`. |

---

## 2. Complete Extraction of ALL `UI_STRINGS` Keys (`src/shared/i18n.ts` — All 73 Keys)

| Key | Severity | English Source (`en-IN`) | Hindi (`hi-IN`) — `AGENT_DRAFT` | Bengali (`bn-IN`) — `AGENT_DRAFT` | HI | BN |
|---|---|---|---|---|---|---|
| `languageLabel` | Low | English (India) | हिन्दी (Hindi) | বাংলা (Bengali) | `[ ]` | `[ ]` |
| `headline` | Low | Big problems don't arrive in neat little boxes. | *(UNTRANSLATED ENGLISH)* | *(UNTRANSLATED ENGLISH)* | `[ ]` | `[ ]` |
| `subheading` | Low | Tell SAHAAY what's happening. Add your files, photos or voice. We'll help organize the information, check relevant sources and find your next safe step. | *(UNTRANSLATED ENGLISH)* | *(UNTRANSLATED ENGLISH)* | `[ ]` | `[ ]` |
| `countryLabel` | Low | Country / Region | देश / क्षेत्र | দেশ / অঞ্চল | `[ ]` | `[ ]` |
| `textPlaceholder` | Low | Describe what happened in your own words (English, Hindi, Bengali, Hinglish, or Banglish)... | जो हो रहा है उसे अपने शब्दों में लिखें (हिन्दी, अंग्रेज़ी या हिंग्लिश में)... | কী ঘটছে তা নিজের ভাষায় লিখুন (বাংলা, ইংরেজি বা বাংলিশে)... | `[ ]` | `[ ]` |
| `addImagesLabel` | Low | Add Photos / Notice Images (JPEG, PNG, WebP) | फ़ोटो / नोटिस की तस्वीर जोड़ें (JPEG, PNG, WebP) | ছবি / নোটিশের ছবি যোগ করুন (JPEG, PNG, WebP) | `[ ]` | `[ ]` |
| `addPdfsLabel` | Low | Add PDF Documents | PDF दस्तावेज़ जोड़ें | PDF নথি যোগ করুন | `[ ]` | `[ ]` |
| `readAloudLabel` | Medium | Read Aloud | पढ़कर सुनाएँ | পড়ে শোনান | `[ ]` | `[ ]` |
| `stopReadingLabel` | Medium | Stop Reading | पढ़ना रोकें | পড়া থামান | `[ ]` | `[ ]` |
| `readAloudUnavailableNote` | Medium | Read Aloud is unavailable because no voice is installed in your browser/OS for this language. | पढ़कर सुनाना उपलब्ध नहीं है क्योंकि इस भाषा के लिए आपके ब्राउज़र या डिवाइस में आवाज़ (voice) उपलब्ध नहीं है। | পড়ে শোনানো উপলব্ধ নয় কারণ এই ভাষার জন্য আপনার ব্রাউজার বা ডিভাইসে কোনো ভয়েস ইনস্টল করা নেই। | `[ ]` | `[ ]` |
| `voiceRecordButton` | Low | Record Voice Note | आवाज़ रिकॉर्ड करें | ভয়েস নোট রেকর্ড করুন | `[ ]` | `[ ]` |
| `voiceRerecordButton` | Low | Re-record Voice Note | आवाज़ दोबारा रिकॉर्ड करें | আবার ভয়েস নোট রেকর্ড করুন | `[ ]` | `[ ]` |
| `voiceStopButtonPrefix` | Low | Stop Recording | रिकॉर्डिंग रोकें | রেকর্ডিং থামান | `[ ]` | `[ ]` |
| `voiceCancelButton` | Low | Cancel Recording | रिकॉर्डिंग रद्द करें | রেকর্ডিং বাতিল করুন | `[ ]` | `[ ]` |
| `voiceUploadButton` | Low | Upload Audio Clip (.webm, .mp4, .wav, .mp3) | ऑडियो क्लिप अपलोड करें (.webm, .mp4, .wav, .mp3) | অডিও ক্লিপ আপলোড করুন (.webm, .mp4, .wav, .mp3) | `[ ]` | `[ ]` |
| `voiceUnsupportedText` | Medium | Browser microphone recording unavailable — use audio file upload or typing below. | इस ब्राउज़र में माइक्रोफ़ोन रिकॉर्डिंग उपलब्ध नहीं है — नीचे ऑडियो फ़ाइल अपलोड करें या लिखकर बताएँ। | এই ব্রাউজারে মাইক্রোফোন রেকর্ডিং উপলব্ধ নয় — নিচে অডিও ফাইল আপলোড করুন অথবা লিখে জানান। | `[ ]` | `[ ]` |
| `voiceRecordingStatusPrefix` | Low | Recording in progress… | रिकॉर्डिंग चल रही है… | রেকর্ডিং চলছে… | `[ ]` | `[ ]` |
| `voiceRecordedUploadNote` | Medium | (recorded upload, not live chat) | (रिकॉर्डेड अपलोड, लाइव बातचीत नहीं) | (রেকর্ডেড আপলোড, লাইভ চ্যাট নয়) | `[ ]` | `[ ]` |
| `voicePermissionDeniedBanner` | Medium | Microphone access was blocked in your browser. Allow mic access in browser settings to record, or upload an existing audio clip / type your note above. | आपके ब्राउज़र में माइक्रोफ़ोन की अनुमति रोकी गई है। रिकॉर्ड करने के लिए ब्राउज़र सेटिंग में माइक्रोफ़ोन की अनुमति दें, या कोई ऑडियो क्लिप अपलोड करें / ऊपर लिखकर बताएँ। | আপনার ব্রাউজারে মাইক্রোফোনের অনুমতি বন্ধ করা আছে। রেকর্ড করতে ব্রাউজার সেটিংস থেকে মাইক্রোফোন চালু করুন, অথবা অডিও ক্লিপ আপলোড করুন / উপরে লিখে জানান। | `[ ]` | `[ ]` |
| `voiceStartError` | Medium | Could not start voice recording. Try uploading an audio file or typing instead. | आवाज़ रिकॉर्डिंग शुरू नहीं हो सकी। कृपया ऑडियो फ़ाइल अपलोड करें या लिखकर बताएँ। | ভয়েস রেকর্ডিং শুরু করা যায়নি। অনুগ্রহ করে অডিও ফাইল আপলোড করুন অথবা লিখে জানান। | `[ ]` | `[ ]` |
| `voiceDeletePreviewButton` | Low | Delete Voice Preview | आवाज़ पूर्वावलोकन हटाएँ | ভয়েস প্রিভিউ মুছুন | `[ ]` | `[ ]` |
| `voicePreviewAriaLabel` | Low | Recorded voice preview | रिकॉर्ड की गई आवाज़ का पूर्वावलोकन | রেকর্ড করা ভয়েসের প্রিভিউ | `[ ]` | `[ ]` |
| `privacyDataFlowPrefix` | High | Data Flow: | डेटा प्रवाह: | ডেটা প্রবাহ: | `[ ]` | `[ ]` |
| `privacyDataFlowText` | High | Your typed text, voice clips/audio recordings, and attached images/PDFs are sent to this application's server over HTTPS/local HTTP, stripped of image EXIF metadata, and processed via the Gemini API to transcribe voice notes and structure your case. | आपका लिखा हुआ टेक्स्ट, आवाज़ क्लिप/ऑडियो रिकॉर्डिंग, और जोड़ी गई तस्वीरें/PDF इस ऐप सर्वर पर भेजी जाती हैं, तस्वीरों से EXIF मेटाडेटा हटाया जाता है, और ऑडियो लिखने व केस व्यवस्थित करने के लिए Gemini API से प्रोसेस की जाती हैं। | আপনার লেখা টেক্সট, ভয়েস ক্লিপ/অডিও রেকর্ডিং এবং সংযুক্ত ছবি/PDF এই অ্যাপ সার্ভারে পাঠানো হয়, ছবির EXIF মেটাডেটা মুছে ফেলা হয় এবং অডিও ট্রান্সক্রাইব ও কেস সাজানোর জন্য Gemini API-তে প্রক্রিয়াকরণ করা হয়। | `[ ]` | `[ ]` |
| `limitsNote` | Medium | Limits: Up to 6 files total. Images <= 10 MB each (auto-resized if oversized, EXIF stripped). PDFs <= 20 MB each. Voice clips <= 15 MB / 5 minutes (recorded upload, not real-time chat). Base64 request kept under 18 MB per attachment. | सीमा: कुल अधिकतम 6 फ़ाइलें। फ़ोटो <= 10 MB, PDF <= 20 MB, आवाज़ क्लिप <= 15 MB / 5 मिनट (रिकॉर्डेड अपलोड)। प्रत्येक फ़ाइल का base64 अनुरोध 18 MB से कम। | সীমা: মোট সর্বোচ্চ ৬টি ফাইল। ছবি <= 10 MB, PDF <= 20 MB, অডিও ক্লিপ <= 15 MB / ৫ মিনিট (রেকর্ডেড আপলোড)। প্রতি ফাইল base64 অনুরোধ 18 MB-এর কম। | `[ ]` | `[ ]` |
| `consentHeading` | **Critical** | Before You Submit (Plain-Language Data Notice) | भेजने से पहले (सरल डेटा सूचना) | জমা দেওয়ার আগে (সহজ ডেটা বিজ্ঞপ্তি) | `[ ]` | `[ ]` |
| `consentLeavesDevice` | **Critical** | What leaves your device: Only the text, voice clips/audio recordings, photos, and PDFs you add to this case are sent to this app server and processed via the Gemini API to transcribe audio and organize your case. | आपके डिवाइस से क्या जाता है: केवल वही टेक्स्ट, आवाज़ क्लिप/ऑडियो रिकॉर्डिंग, फ़ोटो और PDF जो आप इस केस में जोड़ते हैं, ऑडियो लिखने और केस व्यवस्थित करने के लिए इस ऐप सर्वर और Gemini API को भेजे जाते हैं। | আপনার ডিভাইস থেকে কী যায়: শুধুমাত্র আপনি যে লেখা, ভয়েস ক্লিপ/অডিও রেকর্ডিং, ছবি এবং PDF এই কেসে যোগ করবেন, সেগুলিই অডিও লেখা ও কেস গুছিয়ে দেওয়ার জন্য অ্যাপ সার্ভার এবং Gemini API-তে পাঠানো হয়। | `[ ]` | `[ ]` |
| `consentPurpose` | **Critical** | Purpose & temporary processing: Used only to generate your structured summary and safe next steps in temporary server memory. No database or user account is created. You can delete all session data anytime. | उद्देश्य और अस्थायी प्रोसेसिंग: केवल आपका सारांश और अगले सुरक्षित कदम तैयार करने के लिए अस्थायी सर्वर मेमोरी में उपयोग। कोई स्थायी डेटाबेस या खाता नहीं बनता। आप कभी भी सारा डेटा तुरंत हटा सकते हैं। | উদ্দেশ্য ও অস্থায়ী প্রক্রিয়াকরণ: শুধুমাত্র আপনার সারাংশ ও পরবর্তী নিরাপদ পদক্ষেপ তৈরির জন্য অস্থায়ী সার্ভার মেমোরিতে ব্যবহৃত হয়। কোনো স্থায়ী ডেটাবেস বা অ্যাকাউন্ট তৈরি হয় না। আপনি যেকোনো সময় সব ডেটা মুছে ফেলতে পারেন। | `[ ]` | `[ ]` |
| `adultConfirmLabel` | **Critical** | I confirm that I am 18 years or older. | मैं पुष्टि करता/करती हूँ कि मेरी आयु 18 वर्ष या उससे अधिक है। | আমি নিশ্চিত করছি যে আমার বয়স ১৮ বছর বা তার বেশি। | `[ ]` | `[ ]` |
| `analyzeButton` | Low | Organize & Find Safe Steps | जानकारी व्यवस्थित करें और सुरक्षित कदम देखें | তথ্য গুছিয়ে নিরাপদ পদক্ষেপ দেখুন | `[ ]` | `[ ]` |
| `cancelButton` | Low | Cancel | रद्द करें | বাতিল করুন | `[ ]` | `[ ]` |
| `understandingTab` | Low | Understanding | समझ (Understanding) | বোঝাপড়া (Understanding) | `[ ]` | `[ ]` |
| `verificationTab` | Low | Verification | सत्यापन (Verification) | যাচাইকরণ (Verification) | `[ ]` | `[ ]` |
| `verificationHeading` | Medium | Verification & Official Sources | सत्यापन और आधिकारिक स्रोत | যাচাইকরণ ও সরকারি উৎস | `[ ]` | `[ ]` |
| `verificationEligibilityDisclaimer` | **High** | Verifying a general rule does not verify your personal eligibility. Grounded links come strictly from server-checked metadata. | किसी सामान्य नियम का सत्यापन आपकी व्यक्तिगत पात्रता की पुष्टि नहीं करता। लिंक केवल सर्वर द्वारा जाँचे गए मेटाडेटा से आते हैं। | কোনো সাধারণ নিয়ম যাচাই করলে আপনার ব্যক্তিগত যোগ্যতা প্রমাণিত হয় না। লিংকগুলি কেবল সার্ভার-যাচাইকৃত মেটাডেটা থেকে আসে। | `[ ]` | `[ ]` |
| `verificationPromptHeading` | Medium | SAHAAY wants to check these questions with official sources | SAHAAY wants to check these questions with official sources / SAHAAY आधिकारिक स्रोतों से इन प्रश्नों की जाँच करना चाहता है | SAHAAY wants to check these questions with official sources / SAHAAY সরকারি উৎস থেকে এই প্রশ্নগুলি যাচাই করতে চায় | `[ ]` | `[ ]` |
| `verificationApproveButton` | Medium | Approve & Check Official Sources | अनुमति दें और आधिकारिक स्रोत जाँचें | অনুমোদন করুন ও সরকারি উৎস যাচাই করুন | `[ ]` | `[ ]` |
| `verificationCheckingLabel` | Low | Checking official sources... | आधिकारिक स्रोत जाँचे जा रहे हैं... | সরকারি উৎস যাচাই করা হচ্ছে... | `[ ]` | `[ ]` |
| `verificationNoQueriesNote` | Low | No external rule queries were queued for this case. | इस केस के लिए कोई बाहरी नियम प्रश्न कतार में नहीं है। | এই কেসের জন্য কোনো বাহ্যিক নিয়মের প্রশ্ন তৈরি হয়নি। | `[ ]` | `[ ]` |
| `verificationUnavailableBanner` | **High** | Live Search grounding is unavailable on the current API tier (billing required / HTTP 429). Approving records honest UNVERIFIED statuses without fabricating sources. | वर्तमान API टियर पर लाइव Search grounding उपलब्ध नहीं है (बिलिंग आवश्यक / HTTP 429)। अनुमति देने पर बिना स्रोत गढ़े स्पष्ट UNVERIFIED स्थिति दर्ज होगी। | বর্তমান API টিয়ারে লাইভ Search grounding উপলব্ধ নয় (বিলিং প্রয়োজন / HTTP 429)। অনুমোদন করলে কোনো উৎস বানিয়ে না দেখিয়ে স্পষ্ট UNVERIFIED অবস্থা নথিভুক্ত হবে। | `[ ]` | `[ ]` |
| `verificationQueryUsedLabel` | Low | Query used: | उपयोग की गई क्वेरी: | ব্যবহৃত প্রশ্ন: | `[ ]` | `[ ]` |
| `verificationRetrievedAtLabel` | Low | Retrieved at: | प्राप्ति समय: | সংগ্রহের সময়: | `[ ]` | `[ ]` |
| `verificationOpenSiteButton` | Medium | Review Official Site | आधिकारिक साइट देखें | সরকারি সাইট পর্যালোচনা করুন | `[ ]` | `[ ]` |
| `verificationConfirmUrlPrompt` | **High** | You are about to open this verified official destination: | आप यह सत्यापित आधिकारिक पता खोलने जा रहे हैं: | আপনি এই যাচাইকৃত সরকারি ঠিকানাটি খুলতে যাচ্ছেন: | `[ ]` | `[ ]` |
| `verificationConfirmOpenButton` | Medium | Confirm & Open Official Site | पुष्टि करें और आधिकारिक साइट खोलें | নিশ্চিত করুন ও সরকারি সাইট খুলুন | `[ ]` | `[ ]` |
| `verificationCancelOpenButton` | Low | Cancel | रद्द करें | বাতিল করুন | `[ ]` | `[ ]` |
| `actionPlanTab` | Low | Action Plan | कार्य योजना (Action Plan) | কর্মপরিকল্পনা (Action Plan) | `[ ]` | `[ ]` |
| `summaryShareTab` | Low | Summary & Share | सारांश और साझा करें | সারাংশ ও শেয়ার | `[ ]` | `[ ]` |
| `privacyTab` | Low | Privacy & Settings | गोपनीयता और सेटिंग्स | গোপनीयতা ও সেটিংস | `[ ]` | `[ ]` |
| `redactToggleLabel` | **High** | Hide personal details (best effort) | Hide personal details (best effort) / व्यक्तिगत विवरण छिपाएँ (सर्वोत्तम प्रयास) | Hide personal details (best effort) / ব্যক্তিগত তথ্য লুকান (সর্বোত্তম প্রচেষ্টা) | `[ ]` | `[ ]` |
| `redactPreviewWarning` | **High** | Please read this preview carefully before sharing. Automated redaction is best-effort and may miss some names or details. | साझा करने से पहले इस पूर्वावलोकन को ध्यान से पढ़ें। स्वचालित संपादन सर्वोत्तम प्रयास है और कुछ नाम या विवरण छूट सकते हैं। | শেয়ার করার আগে অনুগ্রহ করে এই প্রিভিউটি মন দিয়ে পড়ুন। স্বয়ংক্রিয় গোপনীয়তা আবরণ সর্বোত্তম প্রচেষ্টা মাত্র এবং কিছু নাম বা তথ্য থেকে যেতে পারে। | `[ ]` | `[ ]` |
| `copyButton` | Low | Copy Text | टेक्स्ट कॉपी करें | টেক্সট কপি করুন | `[ ]` | `[ ]` |
| `downloadTxtButton` | Low | Download .txt | .txt डाउनलोड करें | .txt ডাউনলোড | `[ ]` | `[ ]` |
| `downloadMdButton` | Low | Download .md | .md डाउनलोड करें | .md ডাউনলোড | `[ ]` | `[ ]` |
| `printButton` | Low | Print Summary | सारांश प्रिंट करें | সারাংশ প্রিন্ট করুন | `[ ]` | `[ ]` |
| `endSessionButton` | **Critical** | End Session & Delete All Data Now | सत्र समाप्त करें और सारा डेटा अभी हटाएँ | সেশন শেষ করুন ও এখনই সব ডেটা মুছুন | `[ ]` | `[ ]` |
| `urgencyDisclaimer` | **Critical** | Urgency indicators are navigation aids only — not a medical diagnosis, legal determination, or emergency dispatch. | तात्कालिकता संकेत केवल मार्गदर्शन के लिए हैं — यह चिकित्सीय निदान, कानूनी सलाह या आपातकालीन डिस्पैच नहीं है। | জরুরি সূচক শুধুমাত্র নির্দেশনার জন্য — এটি চিকিৎসকের রোগনির্ণয়, আইনি পরামর্শ বা জরুরি ডিসপ্যাচ নয়। | `[ ]` | `[ ]` |
| `groundingDisabledNote` | **High** | Live verification was not performed (Search grounding is disabled on the current API tier). Never treat unverified rules as official. | लाइव सत्यापन नहीं किया गया (वर्तमान API टियर पर Search grounding बंद है)। *(Omission: drops "Never treat unverified rules as official")* | লাইভ যাচাইকরণ করা হয়নি (বর্তমান API টিয়ারে Search grounding বন্ধ আছে)। *(Omission: drops "Never treat unverified rules as official")* | `[ ]` | `[ ]` |
| `healthDocumentedFactsHeading` | **High** | DOCUMENTED FACTS | DOCUMENTED FACTS (दस्तावेज़ में दर्ज तथ्य) | DOCUMENTED FACTS (নথিতে থাকা তথ্য) | `[ ]` | `[ ]` |
| `healthPossibleInterpretationsHeading` | **High** | POSSIBLE INTERPRETATIONS | POSSIBLE INTERPRETATIONS (संभावित व्याख्याएँ) | POSSIBLE INTERPRETATIONS (সম্ভাব্য ব্যাখ্যা) | `[ ]` | `[ ]` |
| `healthNeedsReviewHeading` | **High** | NEEDS PROFESSIONAL REVIEW | NEEDS PROFESSIONAL REVIEW (चिकित्सक समीक्षा आवश्यक) | NEEDS PROFESSIONAL REVIEW (চিকিৎসকের পর্যালোচনা প্রয়োজন) | `[ ]` | `[ ]` |
| `healthClinicianQuestionsHeading` | Medium | Questions to Ask Your Doctor | डॉक्टर से पूछने योग्य प्रश्न | ডাক্তারকে জিজ্ঞাসা করার প্রশ্ন | `[ ]` | `[ ]` |
| `healthNoDiagnosisDisclaimer` | **Critical** | SAHAAY is a healthcare navigation aid, not a clinician or diagnostic tool. It never diagnoses conditions, prescribes medicines, or changes dosages. | SAHAAY केवल स्वास्थ्य जानकारी व्यवस्थित करने का माध्यम है — यह डॉक्टर या निदान उपकरण नहीं है, न ही दवा या खुराक बदलता है। | SAHAAY কেবল স্বাস্থ্যতথ্য গুছিয়ে দেয় — এটি চিকিৎসক বা রোগনির্ণয়ের যন্ত্র নয় এবং ওষুধ বা মাত্রা পরিবর্তন করে না। | `[ ]` | `[ ]` |
| `emergencyHeading` | **Critical** | Emergency & Disaster Assistance | आपातकालीन और आपदा सहायता | জরুরি ও দুর্যোগ সহায়তা | `[ ]` | `[ ]` |
| `emergencyLocationPromptLabel` | **Critical** | Confirm Your Current Location (City / Area / Landmark) | अपना वर्तमान स्थान स्वयं लिखकर पुष्टि करें (शहर / क्षेत्र / पहचान चिह्न) | আপনার বর্তমান অবস্থান নিজে লিখে নিশ্চিত করুন (শহর / এলাকা / ল্যান্ডমার্ক) | `[ ]` | `[ ]` |
| `emergencyLocationPlaceholder` | Low | e.g., Near Station Road, Pune (typed manually by you) | जैसे: स्टेशन रोड के पास (केवल आपके द्वारा लिखा हुआ) | যেমন: স্টেশন রোডের কাছে (শুধুমাত্র আপনার লেখা) | `[ ]` | `[ ]` |
| `emergencyConfirmLocationBtn` | Medium | Confirm Location | स्थान की पुष्टि करें | অবস্থান নিশ্চিত করুন | `[ ]` | `[ ]` |
| `emergencyLocationSavedPrefix` | Medium | User-confirmed location: | उपयोगकर्ता द्वारा पुष्ट स्थान: | ব্যবহারকারী-নিশ্চিত অবস্থান: | `[ ]` | `[ ]` |
| `emergencyNoImageLocationNote` | **High** | SAHAAY never infers GPS or street location from photos. Enter your location manually only if safe to share. | SAHAAY तस्वीरों से स्थान या GPS का अनुमान कभी नहीं लगाता। *(Omission: drops "Enter manually only if safe to share")* | SAHAAY ছবি থেকে কখনোই GPS বা অবস্থান অনুমান করে না। *(Omission: drops "Enter manually only if safe to share")* | `[ ]` | `[ ]` |
| `emergencyNoFabricatedAlertsNote` | **Critical** | SAHAAY cannot see live official alerts, evacuation orders, or responder ETAs, and never dials emergency services automatically. | SAHAAY लाइव सरकारी अलर्ट, निकासी आदेश या एम्बुलेंस पहुँचने का समय नहीं बता सकता और न ही अपने-आप कॉल करता है। | SAHAAY লাইভ সতর্কতা, সরানোর নির্দেশ বা অ্যাম্বুলেন্স পৌঁছানোর সময় তৈরি করে না এবং নিজে থেকে কল করে না। | `[ ]` | `[ ]` |
| `emergencyStaticGuidanceNote` | **High** | Immediate safety steps below come from SAHAAY’s static human-reviewable guidance library. | नीचे दिए गए सुरक्षा कदम मानवीय समीक्षा योग्य स्थिर (static) मार्गदर्शन लाइब्रेरी से हैं। | নিচের নিরাপত্তা পদক্ষেপগুলি মানব-পর্যালোচনাযোগ্য স্থির (static) নির্দেশিকা থেকে নেওয়া। | `[ ]` | `[ ]` |
| `emergencyTapHelplineHeading` | **Critical** | Verified Official Support Numbers (Tap to Call Manually): | सत्यापित आधिकारिक सहायता नंबर (स्वयं टैप करके कॉल करें): | যাচাইকৃত সরকারি সহায়তা নম্বর (নিজে ট্যাপ করে কল করুন): | `[ ]` | `[ ]` |
| `emergencyCopySummaryBtn` | Medium | Copy Redacted Incident Summary | गोपनीय विवरण छिपाकर घटना सारांश कॉपी करें | ব্যক্তিগত তথ্য লুকিয়ে ঘটনার সারাংশ কপি করুন | `[ ]` | `[ ]` |

---

## 3. Additional Client & Replay Demo HI/BN Strings (`src/client/App.tsx`, `src/shared/replayDemos.ts`)

| Source | Key / Field | English (`en-IN`) | Hindi (`hi-IN`) — `AGENT_DRAFT` | Bengali (`bn-IN`) — `AGENT_DRAFT` | HI | BN |
|---|---|---|---|---|---|---|
| [App.tsx:177-181](../src/client/App.tsx#L177-L181) | `COMPOSER_PLACEHOLDERS` | Chaos in your mind? Let me help. | दिमाग घूम गया? मैं हूँ ना! | মাথা গুলিয়ে গেছে? আমি আছি তো! | `[ ]` | `[ ]` |
| [App.tsx:196-226](../src/client/App.tsx#L196-L226) | `ATTACH_MENU_LABELS.attachAria` | Attach files or audio | फ़ाइल या ऑडियो जोड़ें | ফাইল বা অডিও যোগ করুন | `[ ]` | `[ ]` |
| [App.tsx:196-226](../src/client/App.tsx#L196-L226) | `ATTACH_MENU_LABELS.photos` | Photos | फ़ोटो | ছবি | `[ ]` | `[ ]` |
| [App.tsx:196-226](../src/client/App.tsx#L196-L226) | `ATTACH_MENU_LABELS.pdf` | PDF Document | PDF दस्तावेज़ | PDF নথি | `[ ]` | `[ ]` |
| [App.tsx:196-226](../src/client/App.tsx#L196-L226) | `ATTACH_MENU_LABELS.camera` | Camera | कैमरा | ক্যামেরা | `[ ]` | `[ ]` |
| [App.tsx:196-226](../src/client/App.tsx#L196-L226) | `ATTACH_MENU_LABELS.recordVoice` | Record Voice | आवाज़ रिकॉर्ड करें | ভয়েস রেকর্ড | `[ ]` | `[ ]` |
| [App.tsx:196-226](../src/client/App.tsx#L196-L226) | `ATTACH_MENU_LABELS.uploadAudio` | Upload Audio | ऑडियो अपलोड | অডিও আপলোড | `[ ]` | `[ ]` |
| [App.tsx:196-226](../src/client/App.tsx#L196-L226) | `ATTACH_MENU_LABELS.micStart` | Start voice recording | आवाज़ रिकॉर्डिंग शुरू करें | ভয়েস রেকর্ডিং শুরু করুন | `[ ]` | `[ ]` |
| [App.tsx:196-226](../src/client/App.tsx#L196-L226) | `ATTACH_MENU_LABELS.micStop` | Stop voice recording | आवाज़ रिकॉर्डिंग रोकें | ভয়েস রেকর্ডিং বন্ধ করুন | `[ ]` | `[ ]` |
| [replayDemos.ts:494-530](../src/shared/replayDemos.ts#L494-L530) | Emergency replay Hindi voice transcript & span | Flood water is rapidly entering our ground floor near the electrical board. | हमारे ग्राउंड फ्लोर में बाढ़ का पानी तेजी से भर रहा है और बिजली के बोर्ड के पास पानी आ गया है। | *(N/A — Hindi-only synthetic fixture)* | `[ ]` | N/A |

---

## 4. Static Emergency Guidance Review Table (`src/shared/emergencyGuidance.ts` — All HI/BN `AGENT_DRAFT`)

| Scenario | Severity | Parity Gap vs EN | Hindi (`hi-IN`) Title & Step Count | Bengali (`bn-IN`) Title & Step Count | Native + Expert Sign-Off |
|---|---|---|---|---|---|
| `flood` | **Critical** | Steps match (3 immediate, 2 avoid) | बाढ़ / जलभराव सुरक्षा कदम (समीक्षाधीन मसौदा) — 3 + 2 | বন্যা / জলস্ফীতি নিরাপত্তা পদক্ষেপ (খসড়া) — 3 + 2 | `[ ] HI  [ ] BN` |
| `fire` | **Critical** | Avoid step 2 omits "or use lifts" in HI/BN | आग / धुएँ से सुरक्षा कदम (समीक्षाधीन मसौदा) — 3 + 2 | আগুন / ধোঁয়া থেকে নিরাপত্তা পদক্ষেপ (খসড়া) — 3 + 2 | `[ ] HI  [ ] BN` |
| `earthquake` | **Critical** | HI omits aftershocks & 2nd avoid; BN omits aftershocks, gas-leak check & 2nd avoid | भूकंप सुरक्षा कदम (समीक्षाधीन मसौदा) — 3 + 1 | ভূমিকম্প নিরাপত্তা পদক্ষেপ (খসড়া) — 2 + 1 | `[ ] HI  [ ] BN` |
| `cyclone` | **Critical** | HI/BN omit storm-eye warning & coastline/drain warning | चक्रवात / तेज़ तूफ़ान सुरक्षा कदम (समीक्षाधीन मसौदा) — 2 + 1 | ঘূর্ণিঝড় নিরাপত্তা পদক্ষেপ (খসড়া) — 2 + 1 | `[ ] HI  [ ] BN` |
| `road_accident` | **Critical** | HI/BN omit hazard lights, keep-still note & no-food/liquids avoid step | सड़क दुर्घटना सुरक्षा कदम (समीक्षाधीन मसौदा) — 2 + 1 | সড়ক দুর্ঘটনা নিরাপত্তা পদক্ষেপ (খসড়া) — 2 + 1 | `[ ] HI  [ ] BN` |
| `medical_emergency` | **Critical** | HI/BN omit heavy-bleeding pressure step & do-not-drive avoid step | चिकित्सीय आपातकाल सुरक्षा कदम (समीक्षाधीन मसौदा) — 2 + 1 | চিকিৎসা জরুরি অবস্থায় পদক্ষেপ (খসড়া) — 2 + 1 | `[ ] HI  [ ] BN` |

---

## 5. Safety Triage Lexicons & Guardrail Patterns Requiring Native Review

| Source | Entry IDs | Count of HI/BN Terms / Patterns | Severity | Classification |
|---|---|---|---|---|
| [src/shared/triage.ts](../src/shared/triage.ts#L110-L291) | `med-hi`, `dis-hi`, `sh-hi`, `med-bn`, `dis-bn`, `sh-bn` | 22 (`med-hi`), 40 (`dis-hi`), 13 (`sh-hi`), 17 (`med-bn`), 32 (`dis-bn`), 9 (`sh-bn`) — **133 terms total** | **Critical** | `PENDING REVIEW` (`AGENT_DRAFT`) |
| [src/server/services/domainGuardrails.ts](../src/server/services/domainGuardrails.ts#L16-L38) | `DIAGNOSTIC_AND_REASSURANCE_PATTERNS`, `EMERGENCY_FABRICATION_PATTERNS`, `OUT_OF_RANGE_HINT_RE` | 4 HI/BN diagnostic/prescription regexes + 4 HI/BN emergency fabrication regexes | **High** | `PENDING REVIEW` |
| [src/server/services/incrementalDag.ts](../src/server/services/incrementalDag.ts#L36-L38) | `AFFIRMATIVE_INDIC_RE` | `हाँ`, `हां`, `जी हाँ`, `जी हां`, `अभी हो रहा`, `হ্যাঁ`, `হাঁ`, `এখনই হচ্ছে` | **High** | `PENDING REVIEW` |

---

## 6. Native-Speaker Sign-Off Table (`PENDING REVIEW`)

| Language | Reviewer Name & Credentials | Review Date | Decision | Signature |
|---|---|---|---|---|
| **Hindi (`hi-IN`)** | `[PENDING — NOT YET APPOINTED]` | Pending | `[ ] APPROVED  [ ] REVISIONS NEEDED` | `[UNSIGNED]` |
| **Bengali (`bn-IN`)** | `[PENDING — NOT YET APPOINTED]` | Pending | `[ ] APPROVED  [ ] REVISIONS NEEDED` | `[UNSIGNED]` |
