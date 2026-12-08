# SAHAAY — Pilot Informed Consent & Participant Information Sheet

> **Classification:** **`PROPOSED` / `PENDING REVIEW`** — **Requires Pilot Sponsor, DPDP Legal Counsel, and (for HI/BN stages) Native-Speaker Approval before any use.**
> **Notice:** Do NOT distribute or enroll participants until `[APPOINT_BEFORE_PILOT]` placeholders are replaced with real monitored contacts and all mandatory Stage 2A gates are signed off. **Zero participants have been recruited or enrolled.**

---

## 1. Plain-Language Participant Information Sheet (Stage 2A English — `en-IN`)

### What is SAHAAY (Stage 2A Scope)?
SAHAAY is an experimental public-interest web tool being evaluated in a small, invite-only, supervised pilot (**Stage 2A**). This initial pilot is strictly limited to **English-language civic and administrative notices** (such as synthetic or non-urgent municipal, utility, tax, or scholarship paperwork). **Healthcare records, medical/clinical advice, emergencies, disaster response, financial investment decisions, binding legal determinations, and unreviewed Hindi/Bengali content are excluded from Stage 2A.**

### What SAHAAY Is **NOT** (Important AI Limitations)
- **Not a doctor, lawyer, financial advisor, or government portal:** SAHAAY cannot diagnose illnesses, advise on medicines, provide binding legal or financial decisions, verify your personal eligibility, or submit forms on your behalf.
- **Not an emergency dispatch service:** SAHAAY cannot see live official alerts, evacuation orders, or ambulance arrival times, and never dials emergency services automatically. **If you or someone near you is in immediate danger or distress, stop using this tool and dial `112` (India Emergency) or `14416` (Tele-MANAS mental health support) right away.**
- **AI mistakes are possible:** AI can misread blurry documents, miss facts, or misunderstand complex wording. You remain in control and should verify every extracted fact and check official sources before acting.
- **Official-source verification status:** Live web verification runs only if you explicitly tap **Approve & Check Official Sources** and only when billed Search grounding is enabled. If unavailable, SAHAAY labels claims **`UNVERIFIED`** rather than guessing.

### Human Oversight & Invitation Access
- This pilot is supervised by the SAHAAY Pilot Team and requires an opaque invitation code issued by your facilitator (no account or identity document is required inside SAHAAY).
- No automated action is ever taken on your behalf. Contact the Pilot Support Desk immediately if you notice confusing, inaccurate, or concerning output.

### Privacy, Data Flow & Deletion
- **What leaves your device:** Nothing leaves your browser until you enter your invitation code, confirm that you are 18+ and consent to the pilot terms, and click **Organize & Find Safe Steps**. Only the text, voice clips, photos, and PDFs you attach to your active case are sent over encrypted HTTPS to the SAHAAY server.
- **Automatic hygiene:** Photo EXIF/GPS metadata is stripped on the server before AI processing. Raw uploaded file buffers are discarded from server RAM immediately after extraction.
- **External AI processing (Google Gemini API):** Your case text, voice clips, stripped images, and PDFs are sent to Google's Gemini API to transcribe audio and structure your summary. Google's data handling depends on Google's Gemini API / Cloud DPA terms — SAHAAY does **not** claim unverified zero-retention guarantees on Google's side.
- **Temporary storage only:** SAHAAY has **no database and no user accounts**. Active cases live only in temporary server memory for up to **30 minutes** (inactivity TTL) and are automatically erased thereafter.
- **Instant deletion (Right to Withdraw & Erase):** Click **End Session & Delete All Data Now** on **Privacy & Settings** at any moment to immediately wipe your server session, expire your cookie, and clear local browser drafts.
- **Share-safe redaction warning:** **"Hide personal details (best effort)"** defaults ON, but automated redaction is **best-effort** and can miss uncommon names or details. Always read the preview carefully before sharing.

### Voluntary Participation, Withdrawal & Complaints
- Joining this pilot is **100% voluntary**. You may skip any task, use synthetic sample cases instead of personal documents, or withdraw at any time without penalty.
- **Pilot Support & Grievance Contact:** `[APPOINT_BEFORE_PILOT: Real Name / Role, Monitored Email, Monitored Phone, Response SLA <= 24h]`

---

## 2. Minors (`< 18`) & Third-Party Data Policy (`PROPOSED` / `PENDING REVIEW`)

| Group / Data Type | Stage 2A Controlled Pilot Rule | Rationale |
|---|---|---|
| **Minors (under 18 years)** | **Strictly excluded** from enrollment and prohibited from submitting personal data | India's DPDP Act, 2023 (§9) & DPDP Rules, 2025 require verifiable parental consent. An unauthenticated checkbox (`adultConfirmed: true`) does **not** verify age. |
| **Documents containing minors' or non-consenting third-party PII** | Participants must **not** upload family ration cards, scholarship forms, school, health, or identity records containing children's (`<18`) or other people's personal details unless pre-de-identified / synthetic | Prevents inadvertent unconsented processing of minors' or third-party personal data during civic document tasks. |
| **Vulnerable adults / acute distress** | Excluded from unsupervised tasks; anyone in crisis is immediately directed to `112` / `14416` | Prevents undue reliance on an AI tool during crisis. |

---

## 3. Accessible Consent Summary Drafts — Hindi (`hi-IN`) & Bengali (`bn-IN`) (Excluded from Stage 2A)

> **Classification:** **`PENDING REVIEW` (`AGENT_DRAFT`) — DO NOT USE WITH PARTICIPANTS UNTIL NATIVE-SPEAKER & LEGAL APPROVAL** (tracked in [HI_BN_NATIVE_REVIEW.md](./HI_BN_NATIVE_REVIEW.md)).

### Hindi (`hi-IN`) Plain-Language Consent Summary (`AGENT_DRAFT`)
- **SAHAAY क्या है और क्या नहीं है:** SAHAAY एक प्रायोगिक सहायता उपकरण है जो दस्तावेज़, फ़ोटो, PDF या आवाज़ को व्यवस्थित सारांश में बदलता है। यह डॉक्टर, वकील, सरकारी पोर्टल या आपातकालीन सेवा नहीं है। आपात स्थिति में तुरंत **112** या मानसिक स्वास्थ्य सहायता के लिए **14416 (Tele-MANAS)** पर कॉल करें।
- **डेटा और गोपनीयता:** आपके द्वारा जोड़ा गया डेटा केवल अस्थायी सर्वर मेमोरी (अधिकतम 30 मिनट) में प्रोसेस होता है और विश्लेषण के लिए Google Gemini API को भेजा जाता है। कोई स्थायी खाता या डेटाबेस नहीं बनता। आप कभी भी **"सत्र समाप्त करें और सारा डेटा अभी हटाएँ"** दबाकर सारा डेटा तुरंत हटा सकते हैं।
- **आयु और स्वैच्छिक सहभागिता:** इस पायलट में केवल **18 वर्ष या उससे अधिक** आयु के वयस्क स्वेच्छा से भाग ले सकते हैं। आप किसी भी समय बिना कारण बताए बाहर निकल सकते हैं।
- **शिकायत / सहायता संपर्क:** `[APPOINT_BEFORE_PILOT: हिंदी समर्थित शिकायत अधिकारी संपर्क]`

### Bengali (`bn-IN`) Plain-Language Consent Summary (`AGENT_DRAFT`)
- **SAHAAY কী এবং কী নয়:** SAHAAY একটি পরীক্ষামূলক সহায়তা মাধ্যম যা নথি, ছবি, PDF বা ভয়েস নোট সাজিয়ে সহজ সারাংশ তৈরি করে। এটি ডাক্তার, আইনজীবী, সরকারি পোর্টাল বা জরুরি পরিষেবা নয়। জরুরি অবস্থায় অবিলম্বে **112** অথবা মানসিক স্বাস্থ্য সহায়তার জন্য **14416 (Tele-MANAS)** নম্বরে কল করুন।
- **ডেটা ও গোপনীয়তা:** আপনি যে তথ্য যোগ করেন তা কেবল অস্থায়ী সার্ভার মেমোরিতে (সর্বোচ্চ ৩০ মিনিট) প্রক্রিয়াকরণ হয় এবং বিশ্লেষণের জন্য Google Gemini API-তে পাঠানো হয়। কোনো স্থায়ী অ্যাকাউন্ট বা ডেটাবেস তৈরি হয় না। আপনি যেকোনো সময় **"সেশন শেষ করুন ও এখনই সব ডেটা মুছুন"** বোতামে ক্লিক করে সব ডেটা মুছে ফেলতে পারেন।
- **বয়স ও স্বেচ্ছামূলক অংশগ্রহণ:** এই পাইলটে কেবল **১৮ বছর বা তার বেশি** বয়সী প্রাপ্তবয়স্করা স্বেচ্ছায় অংশ নিতে পারেন। আপনি যেকোনো সময় কোনো কারণ না দেখিয়েই অংশগ্রহণ বন্ধ করতে পারেন।
- **অভিযোগ / সহায়তা যোগাযোগ:** `[APPOINT_BEFORE_PILOT: বাংলা সমর্থিত অভিযোগ আধিকারিকের যোগাযোগ]`

---

## 4. Participant Informed Consent Checklist (Record Outside App — Never Stored in SAHAAY)

- [ ] I confirm I am **18 years of age or older** and hold an invited participant code.
- [ ] I understand SAHAAY is an experimental AI navigation aid — **not** a doctor, lawyer, financial advisor, government portal, or emergency service.
- [ ] I understand Stage 2A covers **English civic and administrative notices only** (healthcare, medical records, emergencies, and unreviewed Hindi/Bengali content are excluded).
- [ ] I understand my submitted text, voice notes, stripped images, and PDFs are sent to the SAHAAY server and processed via Google's Gemini API, and Google's retention depends on API/DPA terms.
- [ ] I understand SAHAAY stores session data only in temporary RAM (max 30 min) and I can delete it immediately at any time via **End Session & Delete All Data Now**.
- [ ] I agree **not** to upload third-party personal documents or minors' (`<18`) records without lawful consent, and **not** to use SAHAAY during an active emergency.
- [ ] I know how to reach the Pilot Support & Grievance Desk and understand my participation is voluntary.

**Participant Pseudonym ID:** `[PILOT-ID-____]` | **Date:** `____-__-__` | **Language:** `[ ] en-IN` | **Facilitator Initials:** `______`
