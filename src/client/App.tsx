import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Capabilities, CaseRecord, LanguageCode } from '../shared/schemas.js';
import { UI_STRINGS } from '../shared/i18n.js';
import { REPLAY_DEMO_META, type ReplayDemoId } from '../shared/replayDemoMeta.js';
import { evaluateDeterministicTriage } from '../shared/triage.js';
import { SafetyBanner } from './components/SafetyBanner.js';
import { VoiceRecorder, type VoiceRecorderHandle } from './components/VoiceRecorder.js';
import { AmbientBackdrop } from './components/AmbientBackdrop.js';
import { BrandMark } from './components/BrandMark.js';
import {
  ActionPlanIcon,
  ArrowUpIcon,
  AudioFileIcon,
  CameraIcon,
  CloseIcon,
  DocumentIcon,
  EmergencyIcon,
  HealthcareIcon,
  ImageIcon,
  MenuIcon,
  MicIcon,
  PanelToggleIcon,
  PaperclipIcon,
  PrivacyIcon,
  StartIcon,
  SummaryIcon,
  UnderstandingIcon,
  VerificationIcon,
} from './components/NavIcons.js';
import {
  ActionPlanView,
  PrivacySettingsView,
  SummaryShareView,
  UnderstandingView,
} from './components/CaseViews.js';
import { VerificationView } from './components/VerificationView.js';
import {
  prepareAttachmentForUpload,
  type PreparedFile,
} from './utils/imageResize.js';

type TabKey = 'COMPOSER' | 'UNDERSTANDING' | 'VERIFICATION' | 'ACTION_PLAN' | 'SUMMARY' | 'PRIVACY';

const TAB_TO_HASH: Record<TabKey, string> = {
  COMPOSER: '#start',
  UNDERSTANDING: '#understanding',
  VERIFICATION: '#verification',
  ACTION_PLAN: '#action-plan',
  SUMMARY: '#summary',
  PRIVACY: '#privacy',
};

const HASH_TO_TAB: Record<string, TabKey> = {
  '#start': 'COMPOSER',
  '#understanding': 'UNDERSTANDING',
  '#verification': 'VERIFICATION',
  '#action-plan': 'ACTION_PLAN',
  '#summary': 'SUMMARY',
  '#privacy': 'PRIVACY',
};
const createSyntheticCase = (): CaseRecord => {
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
    summary: 'SYNTHETIC TEST CASE: A fictional property-tax notice requires clarification. No real notice or personal information is involved.',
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
          draftText: 'SYNTHETIC TEST DRAFT\n\nSubject: Request for clarification regarding property-tax assessment\n\nTo: The Revenue / Assessment Officer\n\nDear Sir/Madam,\n\nI am writing to request clarification regarding a fictional property-tax assessment. Please provide the calculation breakdown and explain the process for requesting a reassessment, if applicable.\n\nThis is fictional test content. Replace it with verified details before using any real correspondence.\n\nSincerely,\n[Your Name]',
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
    lastChangeSummary: 'Development-only synthetic test case. No Gemini analysis or external verification was performed.',
  };
};

const DEFAULT_CAPABILITIES: Capabilities = {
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

const PROGRESS_STAGES = [
  'Uploading & Securing',
  'Safety Check',
  'Understanding',
  'Building Safe Steps',
] as const;

const COMPOSER_PLACEHOLDERS: Record<string, string> = {
  'en-IN': 'Chaos in your mind? Let me help.',
  'hi-IN': 'दिमाग घूम गया? मैं हूँ ना!',
  'bn-IN': 'মাথা গুলিয়ে গেছে? আমি আছি তো!',
};

const ATTACH_MENU_LABELS: Record<
  string,
  {
    attachAria: string;
    photos: string;
    pdf: string;
    camera: string;
    recordVoice: string;
    uploadAudio: string;
    micStart: string;
    micStop: string;
  }
> = {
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

export const App: React.FC = () => {
  const [capabilities, setCapabilities] = useState<Capabilities>(DEFAULT_CAPABILITIES);
  const [activeTab, setActiveTab] = useState<TabKey>(() => {
    if (typeof window !== 'undefined' && import.meta.env.MODE !== 'test') {
      const initial = HASH_TO_TAB[window.location.hash];
      if (initial === 'PRIVACY' || initial === 'COMPOSER') return initial;
    }
    return 'COMPOSER';
  });
  const [railExpanded, setRailExpanded] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [isVoiceRecording, setIsVoiceRecording] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState<LanguageCode>('en-IN');
  const [jurisdiction, setJurisdiction] = useState('India');
  const [text, setText] = useState('');
  const [files, setFiles] = useState<PreparedFile[]>([]);
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const [pilotConsentConfirmed, setPilotConsentConfirmed] = useState(false);
  const [pilotInviteCode, setPilotInviteCode] = useState('');
  const [largeFont, setLargeFont] = useState(false);
  const [plainLanguage, setPlainLanguage] = useState(true);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [caseRecord, setCaseRecord] = useState<CaseRecord | null>(null);
  const [replayBanner, setReplayBanner] = useState<string | null>(null);
  const [replayToastDismissed, setReplayToastDismissed] = useState<boolean>(() => {
    try {
      return (
        typeof sessionStorage !== 'undefined' &&
        sessionStorage.getItem('sahaay:replayToastDismissed') === '1'
      );
    } catch {
      return false;
    }
  });
  const [isLoadingReplay, setIsLoadingReplay] = useState(false);
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});
  const [grievanceContact, setGrievanceContact] = useState(
    'Operator Grievance Desk (not yet configured for public launch)'
  );

  const abortRef = useRef<AbortController | null>(null);
  const analyzingLockRef = useRef(false);
  const verifyingLockRef = useRef(false);
  const prevCalmSafetyRef = useRef(false);
  const stageFocusRef = useRef<HTMLDivElement | null>(null);
  const shouldMoveFocusRef = useRef(false);
  const attachMenuWrapRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const voiceRecorderRef = useRef<VoiceRecorderHandle | null>(null);
  const composerFormRef = useRef<HTMLFormElement | null>(null);
  const composerTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const strings = UI_STRINGS[selectedLanguage];
  const composerPlaceholder = COMPOSER_PLACEHOLDERS[selectedLanguage] ?? strings.textPlaceholder;
  const attachLabels = ATTACH_MENU_LABELS[selectedLanguage] ?? ATTACH_MENU_LABELS['en-IN'];

  const navigateToTab = useCallback(
    (nextTab: TabKey, pushHistory = true) => {
      setRailExpanded(false);
      setMobileDrawerOpen(false);
      setActiveTab((prev) => {
        if (prev === nextTab) return prev;
        setErrorMsg(null);
        shouldMoveFocusRef.current = true;
        if (pushHistory && typeof window !== 'undefined' && window.history?.pushState) {
          try {
            const targetHash = TAB_TO_HASH[nextTab];
            if (window.location.hash !== targetHash) {
              window.history.pushState({ tab: nextTab }, '', targetHash);
            }
          } catch {
            // Ignore history restrictions in sandboxed/jsdom environments
          }
        }
        return nextTab;
      });
    },
    []
  );

  // Sync browser Back/Forward history with active section (deduplicated popstate listener)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePop = () => {
      const fromHash = HASH_TO_TAB[window.location.hash] ?? 'COMPOSER';
      const requiresCase =
        fromHash === 'UNDERSTANDING' ||
        fromHash === 'VERIFICATION' ||
        fromHash === 'ACTION_PLAN' ||
        fromHash === 'SUMMARY';
      shouldMoveFocusRef.current = true;
      if (requiresCase && !caseRecord) {
        setActiveTab('COMPOSER');
        return;
      }
      if (fromHash === 'VERIFICATION' && !capabilities.featureFlags.verificationUiEnabled) {
        setActiveTab(caseRecord ? 'UNDERSTANDING' : 'COMPOSER');
        return;
      }
      setActiveTab(fromHash);
    };
    window.addEventListener('popstate', handlePop);
    return () => {
      window.removeEventListener('popstate', handlePop);
    };
  }, [caseRecord, capabilities.featureFlags.verificationUiEnabled]);

  // Dismiss expanded slide-out drawer or attachment popover cleanly on Escape
  useEffect(() => {
    if (!railExpanded && !mobileDrawerOpen && !attachMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRailExpanded(false);
        setMobileDrawerOpen(false);
        setAttachMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [railExpanded, mobileDrawerOpen, attachMenuOpen]);

  // Dismiss attachment popover on outside pointer interaction
  useEffect(() => {
    if (!attachMenuOpen) return;
    const onOutsideMouseDown = (e: MouseEvent) => {
      if (
        attachMenuWrapRef.current &&
        !attachMenuWrapRef.current.contains(e.target as Node)
      ) {
        setAttachMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideMouseDown);
    return () => document.removeEventListener('mousedown', onOutsideMouseDown);
  }, [attachMenuOpen]);

  // WAI-ARIA Tablist roving keyboard navigation (ArrowUp/Down/Left/Right/Home/End)
  const handleTabListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(e.key)) return;
    const tabs = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)')
    );
    if (tabs.length === 0) return;
    const currentIndex = tabs.indexOf(document.activeElement as HTMLButtonElement);
    if (currentIndex < 0) return;

    e.preventDefault();
    let nextIndex = currentIndex;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % tabs.length;
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = tabs.length - 1;
    }
    tabs[nextIndex]?.focus();
  };

  // Restore locally saved drafts when an analyzed case becomes active.
  useEffect(() => {
    if (!caseRecord) {
      setDraftEdits({});
      return;
    }

    try {
      const saved = sessionStorage.getItem(`sahaay:drafts:${caseRecord.caseId}`);
      setDraftEdits(saved ? JSON.parse(saved) as Record<string, string> : {});
    } catch {
      setDraftEdits({});
    }
  }, [caseRecord?.caseId]);

  useEffect(() => {
    document.documentElement.lang = strings.htmlLang;
  }, [strings.htmlLang]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
    }
    if (shouldMoveFocusRef.current) {
      shouldMoveFocusRef.current = false;
      stageFocusRef.current?.focus({ preventScroll: true });
    }
  }, [activeTab, caseRecord?.caseId]);

  // Auto-size compact dock textarea cleanly up to 140px with zero native scrollbar arrows
  useEffect(() => {
    const el = composerTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 36), 140)}px`;
  }, [text]);

  useEffect(() => {
    let active = true;
    fetch('/api/capabilities', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) {
          setCapabilities(data);
          if (data?.pilotScope?.enabled) {
            setSelectedLanguage('en-IN');
          }
        }
      })
      .catch(() => {
        // Keep safe defaults if offline during test mount
      });
    return () => {
      active = false;
    };
  }, []);

  // Execution Point 1: Instant client-side pre-submit deterministic safety triage
  const clientPreTriage = useMemo(
    () =>
      evaluateDeterministicTriage(
        text.trim() ? [{ text, origin: 'LIVE_USER' }] : []
      ),
    [text]
  );

  const handleFilesSelected = async (
    event: React.ChangeEvent<HTMLInputElement>,
    kind: 'IMAGE' | 'PDF'
  ) => {
    setErrorMsg(null);
    const chosen = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (chosen.length === 0) return;

    const remainingSlots = capabilities.limits.maxAttachments - files.length;
    if (remainingSlots <= 0) {
      setErrorMsg(`Maximum ${capabilities.limits.maxAttachments} files allowed per case.`);
      return;
    }

    const added: PreparedFile[] = [];
    for (const file of chosen.slice(0, remainingSlots)) {
      try {
        const prepared = await prepareAttachmentForUpload(file, kind, capabilities.limits);
        added.push(prepared);
      } catch (err) {
        setErrorMsg((err as Error).message);
      }
    }
    if (added.length > 0) {
      setFiles((prev) => [...prev, ...added]);
    }
  };

  const removeFile = (id: string) => {
    setFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  const handleCancelAnalyze = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    analyzingLockRef.current = false;
    setIsAnalyzing(false);
    setErrorMsg('Analysis cancelled. Your draft and files were kept intact.');
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (analyzingLockRef.current || isAnalyzing) return;
    setErrorMsg(null);
    setSessionNotice(null);

    if (!adultConfirmed) {
      setErrorMsg('Please confirm that you are 18 years or older before submitting.');
      return;
    }
    const isPilotActive = Boolean(capabilities.pilotScope?.enabled);
    if (isPilotActive && !pilotInviteCode.trim()) {
      setErrorMsg('Please enter your pilot invitation code before submitting.');
      return;
    }
    if (isPilotActive && !pilotConsentConfirmed) {
      setErrorMsg(
        'Please confirm your controlled-pilot consent (English civic notices only; excludes healthcare and emergencies).'
      );
      return;
    }
    if (!text.trim() && files.length === 0) {
      setErrorMsg('Please describe what is happening or attach an image or PDF.');
      return;
    }

    analyzingLockRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    setIsAnalyzing(true);
    setStageIndex(0);

    const stageTimer = setInterval(() => {
      setStageIndex((idx) => (idx < PROGRESS_STAGES.length - 1 ? idx + 1 : idx));
    }, 1200);

    try {
      const requestHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (isPilotActive && pilotInviteCode.trim()) {
        requestHeaders['X-Pilot-Invite-Code'] = pilotInviteCode.trim();
      }
      const response = await fetch('/api/cases/analyze', {
        method: 'POST',
        credentials: 'include',
        headers: requestHeaders,
        signal: controller.signal,
        body: JSON.stringify({
          selectedLanguage,
          jurisdiction: jurisdiction.trim() || 'India',
          text,
          adultConfirmed: true,
          ...(isPilotActive ? { pilotConsentConfirmed: true } : {}),
          attachments: files.map((f) => ({
            filename: f.filename,
            declaredMime: f.declaredMime,
            base64Data: f.base64Data,
            caption: f.caption || undefined,
          })),
        }),
      });

      const body = (await response.json().catch(() => ({}))) as {
        caseRecord?: CaseRecord;
        grievanceContact?: string;
        error?: string;
      };

      if (!response.ok || !body.caseRecord) {
        const retryAfterRaw = response.headers?.get?.('retry-after');
        const retryAfterNum = retryAfterRaw && /^\d+$/.test(retryAfterRaw.trim()) ? Number(retryAfterRaw.trim()) : null;
        const retryHint =
          retryAfterNum && retryAfterNum > 0 && retryAfterNum <= 120
            ? ` Try again in about ${retryAfterNum}s.`
            : '';
        const fallbackMessage =
          response.status === 503
            ? `The AI analysis service is temporarily busy (503). Your draft and files have been preserved.${retryHint}`
            : response.status === 429
              ? `Gemini API rate limit or quota reached (429). Your draft and files have been preserved.${retryHint}`
              : response.status === 504
                ? 'The analysis timed out before finishing. Your draft and files have been preserved.'
                : 'Could not process your request. Your draft has been preserved.';
        setErrorMsg(body.error ? `${body.error}${retryHint}` : fallbackMessage);
        return;
      }

      setCaseRecord(body.caseRecord);
      setReplayBanner(null);
      if (body.grievanceContact) setGrievanceContact(body.grievanceContact);
      navigateToTab('UNDERSTANDING');
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setErrorMsg('Analysis cancelled. Your draft has been preserved.');
      } else {
        setErrorMsg('Network or server error. Your draft has been preserved.');
      }
    } finally {
      clearInterval(stageTimer);
      abortRef.current = null;
      analyzingLockRef.current = false;
      setIsAnalyzing(false);
    }
  };

  const handleDraftChange = (actionId: string, value: string) => {
    setDraftEdits((previous) => ({ ...previous, [actionId]: value }));
  };

  const handleSaveDraft = (actionId: string, value: string): boolean => {
    if (!caseRecord) return false;

    try {
      const updated = { ...draftEdits, [actionId]: value };
      sessionStorage.setItem(
        `sahaay:drafts:${caseRecord.caseId}`,
        JSON.stringify(updated)
      );
      setDraftEdits(updated);
      return true;
    } catch {
      return false;
    }
  };

  const executeTool = useCallback(
    async (payload: {
      toolId:
        | 'copy_text'
        | 'download_summary'
        | 'print_summary'
        | 'prepare_draft'
        | 'open_official_site'
        | 'open_phone_link';
      actionId?: string;
      redact?: boolean;
      format?: 'txt' | 'md';
      draftText?: string;
      evidenceId?: string;
      targetUrl?: string;
      targetNumber?: string;
      userConfirmedOpen?: boolean;
    }) => {
      if (!caseRecord) return { ok: false, error: 'No active case.' };
      try {
        const res = await fetch(`/api/cases/${caseRecord.caseId}/tools/execute`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          content?: string;
          filename?: string;
          mimeType?: string;
          error?: string;
        };
        if (!res.ok) {
          return {
            ok: false,
            error:
              data.error ||
              (res.status === 404
                ? 'Session expired or case not found. Start a new case or reload a Replay Demo.'
                : 'Could not complete this action. Please try again.'),
          };
        }
        return { ok: Boolean(data.ok), ...data };
      } catch {
        return { ok: false, error: 'Network or server error while completing this action.' };
      }
    },
    [caseRecord]
  );

  const [isVerifying, setIsVerifying] = useState(false);

  const handleApproveVerify = useCallback(
    async (queryIds?: string[]) => {
      if (!caseRecord || verifyingLockRef.current || isVerifying) return;
      verifyingLockRef.current = true;
      setErrorMsg(null);
      setIsVerifying(true);
      try {
        const res = await fetch(`/api/cases/${caseRecord.caseId}/verify`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ approve: true, queryIds }),
        });
        const data = (await res.json()) as { caseRecord?: CaseRecord; error?: string };
        if (!res.ok || !data.caseRecord) {
          setErrorMsg(data.error || 'Could not complete verification.');
          return;
        }
        setCaseRecord(data.caseRecord);
      } catch {
        setErrorMsg('Network or server error while checking official sources.');
      } finally {
        verifyingLockRef.current = false;
        setIsVerifying(false);
      }
    },
    [caseRecord, isVerifying]
  );

  const handleCasePatch = useCallback(
    async (subPath: string, payload: unknown) => {
      if (!caseRecord) return;
      setErrorMsg(null);
      try {
        const res = await fetch(`/api/cases/${caseRecord.caseId}${subPath}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await res.json().catch(() => ({}))) as {
          caseRecord?: CaseRecord;
          error?: string;
        };
        if (!res.ok || !data.caseRecord) {
          setErrorMsg(
            data.error ||
              (res.status === 404
                ? 'Session expired or case not found. Please start a new case or reload a Replay Demo.'
                : 'Could not update case. Please try again.')
          );
          return;
        }
        setCaseRecord(data.caseRecord);
      } catch {
        setErrorMsg('Network or server error while saving your update. Please try again.');
      }
    },
    [caseRecord]
  );

  const handleVoiceReady = (voiceFile: PreparedFile) => {
    setErrorMsg(null);
    if (files.length >= capabilities.limits.maxAttachments) {
      setErrorMsg(`Maximum ${capabilities.limits.maxAttachments} files allowed per case.`);
      return;
    }
    setFiles((prev) => [...prev, voiceFile]);
  };

  const handleEndSession = async () => {
    try {
      await fetch('/api/session', { method: 'DELETE', credentials: 'include' });
    } finally {
      for (const f of files) {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      }
      setFiles([]);
      setText('');
      if (caseRecord) {
        try {
          sessionStorage.removeItem(`sahaay:drafts:${caseRecord.caseId}`);
        } catch {
          // Continue clearing the rest of the session.
        }
      }
      setDraftEdits({});
      setCaseRecord(null);
      setReplayBanner(null);
      setReplayToastDismissed(false);
      try {
        sessionStorage.removeItem('sahaay:replayToastDismissed');
      } catch {
        // Ignore storage restrictions
      }
      setAdultConfirmed(false);
      setPilotConsentConfirmed(false);
      setPilotInviteCode('');
      setErrorMsg(null);
      setSessionNotice('All session data has been deleted from server memory and this page.');
      navigateToTab('COMPOSER');
    }
  };

  const handleLoadReplayDemo = async (demoId: ReplayDemoId) => {
    setErrorMsg(null);
    setSessionNotice(null);
    setIsLoadingReplay(true);
    try {
      const replayHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (capabilities.pilotScope?.enabled && pilotInviteCode.trim()) {
        replayHeaders['X-Pilot-Invite-Code'] = pilotInviteCode.trim();
      }
      const resp = await fetch(`/api/demos/replay/${demoId}`, {
        method: 'POST',
        credentials: 'include',
        headers: replayHeaders,
        body: '{}',
      });
      const data = (await resp.json().catch(() => ({}))) as {
        caseRecord?: CaseRecord;
        simulatedNotice?: string;
        grievanceContact?: string;
        error?: string;
      };
      if (!resp.ok || !data.caseRecord) {
        setErrorMsg(data.error || 'Could not load synthetic replay demonstration.');
        return;
      }
      setCaseRecord(data.caseRecord);
      setReplayBanner(data.simulatedNotice || REPLAY_DEMO_META[demoId].simulatedNotice);
      if (data.grievanceContact) setGrievanceContact(data.grievanceContact);
      navigateToTab('UNDERSTANDING');
    } catch {
      setErrorMsg('Network error loading synthetic replay demonstration.');
    } finally {
      setIsLoadingReplay(false);
    }
  };

  const handleDismissReplayToast = () => {
    setReplayToastDismissed(true);
    try {
      sessionStorage.setItem('sahaay:replayToastDismissed', '1');
    } catch {
      // Ignore storage restrictions
    }
  };

  const isCalmSafetyContext =
    clientPreTriage.ruleBasedLevel === 'POTENTIAL_IMMEDIATE_DANGER' ||
    (activeTab === 'UNDERSTANDING' &&
      (caseRecord?.urgency.level === 'POTENTIAL_IMMEDIATE_DANGER' ||
        Boolean(caseRecord?.healthcareSummary || caseRecord?.emergencyGuidance?.length))) ||
    (activeTab === 'ACTION_PLAN' && caseRecord?.urgency.level === 'POTENTIAL_IMMEDIATE_DANGER');

  const suppressViewMotion = isCalmSafetyContext || prevCalmSafetyRef.current;

  useEffect(() => {
    prevCalmSafetyRef.current = isCalmSafetyContext;
  }, [isCalmSafetyContext]);

  const DEMO_TAGS: Record<ReplayDemoId, string> = {
    civic: 'Civic & Notices',
    healthcare: 'Healthcare Navigation',
    emergency: 'Emergency & Disaster',
  };

  const handleModeShortcut = (mode: 'healthcare' | 'emergency') => {
    setRailExpanded(false);
    setMobileDrawerOpen(false);
    shouldMoveFocusRef.current = true;
    if (mode === 'healthcare' && caseRecord?.healthcareSummary) {
      navigateToTab('UNDERSTANDING');
      return;
    }
    if (mode === 'emergency' && caseRecord?.emergencyGuidance?.length) {
      navigateToTab('UNDERSTANDING');
      return;
    }
    void handleLoadReplayDemo(mode);
  };

  const SYNTHETIC_SUGGESTIONS: Array<{
    id: ReplayDemoId;
    label: string;
    ariaLabel: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'civic',
      label: 'Civic notice conflict',
      ariaLabel: 'Load synthetic civic notice case with conflicting dates',
      icon: <DocumentIcon size={13} />,
    },
    {
      id: 'healthcare',
      label: 'Lab report review',
      ariaLabel: 'Load synthetic lab report review case',
      icon: <HealthcareIcon size={13} />,
    },
    {
      id: 'emergency',
      label: 'Floodwater safety',
      ariaLabel: 'Load synthetic rising floodwater emergency safety case',
      icon: <EmergencyIcon size={13} />,
    },
  ];

  const isDrawerOpen = railExpanded || mobileDrawerOpen;

  return (
    <div
      className={`app-shell ${largeFont ? 'font-large' : ''}${
        isCalmSafetyContext ? ' app-shell--calm' : ''
      }`}
      lang={strings.htmlLang}
    >
      <AmbientBackdrop
        calmMode={isCalmSafetyContext}
        isProcessing={isAnalyzing}
        viewKey={activeTab}
      />

      {isDrawerOpen && (
        <div
          className="rail-scrim"
          aria-hidden="true"
          onClick={() => {
            setRailExpanded(false);
            setMobileDrawerOpen(false);
          }}
        />
      )}

      <div className="app-layout">
        <a className="skip-link" href="#main-content">
          Skip to main content
        </a>

        {/* Sleek Icon Left Rail (68px Compact -> 244px Slide-Out Drawer on Expand / Mobile) */}
        <header
          id="nav-rail-drawer"
          className={`app-header${railExpanded ? ' app-header--expanded' : ''}${
            mobileDrawerOpen ? ' app-header--mobile-open' : ''
          }`}
        >
          <div className="rail-inner">
            <div className="rail-top-area">
              <div className="rail-brand-row">
                <button
                  type="button"
                  className="brand-trigger"
                  onClick={() => navigateToTab('COMPOSER')}
                  aria-label="SAHAAY — go to Start"
                  title="SAHAAY — Start"
                >
                  <BrandMark size={24} animated={isAnalyzing} calmMode={isCalmSafetyContext} />
                  <span className="brand-wordmark rail-label-text">SAHAAY</span>
                </button>
                <button
                  type="button"
                  className="rail-toggle-btn rail-toggle-btn--desktop"
                  aria-expanded={railExpanded}
                  aria-controls="nav-rail-drawer"
                  aria-label={railExpanded ? 'Collapse navigation rail' : 'Expand navigation rail'}
                  title={railExpanded ? 'Collapse navigation' : 'Expand navigation'}
                  onClick={() => setRailExpanded((v) => !v)}
                >
                  <PanelToggleIcon size={17} />
                </button>
                <button
                  type="button"
                  className="rail-toggle-btn rail-toggle-btn--mobile-close"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileDrawerOpen(false)}
                >
                  <CloseIcon size={18} />
                </button>
              </div>

              <nav aria-label="Case navigation" className="rail-group">
                <span className="rail-group-label rail-label-text">Workspace</span>
                <div
                  className="nav-tabs"
                  role="tablist"
                  aria-label="Case views"
                  onKeyDown={handleTabListKeyDown}
                >
                  <button
                    id="tab-composer"
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'COMPOSER'}
                    aria-controls="panel-composer"
                    className="tab-btn"
                    title="Start / Input"
                    onClick={() => navigateToTab('COMPOSER')}
                  >
                    <StartIcon size={18} />
                    <span className="rail-item-label">Start / Input</span>
                  </button>
                  {caseRecord && (
                    <>
                      <button
                        id="tab-understanding"
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'UNDERSTANDING'}
                        aria-controls="panel-understanding"
                        className="tab-btn"
                        title={strings.understandingTab}
                        onClick={() => navigateToTab('UNDERSTANDING')}
                      >
                        <UnderstandingIcon size={18} />
                        <span className="rail-item-label">{strings.understandingTab}</span>
                      </button>
                      <button
                        id="tab-action-plan"
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'ACTION_PLAN'}
                        aria-controls="panel-action-plan"
                        className="tab-btn"
                        title={strings.actionPlanTab}
                        onClick={() => navigateToTab('ACTION_PLAN')}
                      >
                        <ActionPlanIcon size={18} />
                        <span className="rail-item-label">{strings.actionPlanTab}</span>
                      </button>
                      {capabilities.featureFlags.verificationUiEnabled && (
                        <button
                          id="tab-verification"
                          type="button"
                          role="tab"
                          aria-selected={activeTab === 'VERIFICATION'}
                          aria-controls="panel-verification"
                          className="tab-btn"
                          title={strings.verificationTab}
                          onClick={() => navigateToTab('VERIFICATION')}
                        >
                          <VerificationIcon size={18} />
                          <span className="rail-item-label">{strings.verificationTab}</span>
                        </button>
                      )}
                      <button
                        id="tab-summary"
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'SUMMARY'}
                        aria-controls="panel-summary"
                        className="tab-btn"
                        title={strings.summaryShareTab}
                        onClick={() => navigateToTab('SUMMARY')}
                      >
                        <SummaryIcon size={18} />
                        <span className="rail-item-label">{strings.summaryShareTab}</span>
                      </button>
                    </>
                  )}
                  <button
                    id="tab-privacy"
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'PRIVACY'}
                    aria-controls="panel-privacy"
                    className="tab-btn"
                    title={strings.privacyTab}
                    onClick={() => navigateToTab('PRIVACY')}
                  >
                    <PrivacyIcon size={18} />
                    <span className="rail-item-label">{strings.privacyTab}</span>
                  </button>
                </div>
              </nav>

              <div className="rail-group" aria-label="Modes and safety shortcuts">
                <span className="rail-group-label rail-label-text">Modes &amp; Safety</span>
                <div className="rail-modes-row">
                  {capabilities.featureFlags.healthcareModuleEnabled && (
                    <button
                      type="button"
                      className={`rail-mode-btn${
                        activeTab === 'UNDERSTANDING' && Boolean(caseRecord?.healthcareSummary)
                          ? ' rail-mode-btn--active'
                          : ''
                      }`}
                      title="Healthcare Navigation"
                      disabled={isLoadingReplay || isAnalyzing}
                      onClick={() => handleModeShortcut('healthcare')}
                    >
                      <HealthcareIcon size={18} />
                      <span className="rail-item-label">Healthcare</span>
                    </button>
                  )}
                  {capabilities.featureFlags.emergencyModuleEnabled && (
                    <button
                      type="button"
                      className={`rail-mode-btn${
                        activeTab === 'UNDERSTANDING' && Boolean(caseRecord?.emergencyGuidance?.length)
                          ? ' rail-mode-btn--active'
                          : ''
                      }`}
                      title="Emergency & Disaster"
                      disabled={isLoadingReplay || isAnalyzing}
                      onClick={() => handleModeShortcut('emergency')}
                    >
                      <EmergencyIcon size={18} />
                      <span className="rail-item-label">Emergency</span>
                    </button>
                  )}
                  {import.meta.env.DEV && (
                    <button
                      type="button"
                      className="rail-mode-btn"
                      title="Synthetic Case"
                      onClick={() => {
                        const syntheticCase = createSyntheticCase();
                        setCaseRecord(syntheticCase);
                        setDraftEdits({});
                        setSessionNotice(
                          'Development-only synthetic case loaded. No Gemini request was made.'
                        );
                        navigateToTab('ACTION_PLAN');
                      }}
                    >
                      <DocumentIcon size={18} />
                      <span className="rail-item-label">Synthetic Case</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="rail-footer">
              <div className="rail-session-pill" title="Ephemeral RAM Session">
                <span className="rail-session-dot" aria-hidden="true" />
                <span className="rail-label-text">Ephemeral RAM Session</span>
              </div>
            </div>
          </div>
        </header>

        <div className="app-stage-column">
          {/* Compact Mobile Bar (<= 960px) + Always-Accessible Top Utility Strip */}
          <div className="stage-top-bar no-print">
            <div className="mobile-bar-left">
              <button
                type="button"
                className="mobile-menu-btn"
                aria-expanded={mobileDrawerOpen}
                aria-controls="nav-rail-drawer"
                aria-label="Open navigation menu"
                onClick={() => setMobileDrawerOpen(true)}
              >
                <MenuIcon size={18} />
              </button>
              <button
                type="button"
                className="mobile-brand-btn"
                onClick={() => navigateToTab('COMPOSER')}
                aria-label="SAHAAY — go to Start"
              >
                <BrandMark size={22} animated={isAnalyzing} calmMode={isCalmSafetyContext} />
                <span className="brand-wordmark">SAHAAY</span>
              </button>
            </div>

            <div className="utility-controls-row">
              <div className="utility-select-wrap">
                <label className="sr-only-input" htmlFor="language-select">
                  Working Language
                </label>
                <select
                  id="language-select"
                  className="utility-select tabular"
                  value={selectedLanguage}
                  onChange={(e) => setSelectedLanguage(e.target.value as LanguageCode)}
                >
                  <option value="en-IN">English (en-IN)</option>
                  {!capabilities.pilotScope?.enabled && (
                    <>
                      <option value="hi-IN">हिन्दी / Hindi (hi-IN)</option>
                      <option value="bn-IN">বাংলা / Bengali (bn-IN)</option>
                    </>
                  )}
                </select>
              </div>

              <div className="utility-select-wrap">
                <label className="sr-only-input" htmlFor="country-select">
                  {strings.countryLabel}
                </label>
                <select
                  id="country-select"
                  className="utility-select"
                  value={jurisdiction}
                  onChange={(e) => setJurisdiction(e.target.value)}
                >
                  <option value="India">India</option>
                  <option value="India — Maharashtra">India — Maharashtra</option>
                  <option value="India — West Bengal">India — West Bengal</option>
                  <option value="India — Delhi">India — Delhi</option>
                </select>
              </div>

              <div className="utility-session-badge">
                <span className="rail-session-dot" aria-hidden="true" />
                <span>Ephemeral RAM</span>
              </div>
            </div>
          </div>

          <main id="main-content" className="main-container">
            {sessionNotice && activeTab !== 'COMPOSER' && (
              <div
                className="banner banner-info"
                role="status"
                style={{ marginBottom: 16, maxWidth: 920, marginInline: 'auto' }}
              >
                {sessionNotice}
              </div>
            )}

            {errorMsg && activeTab !== 'COMPOSER' && (
              <div
                className="banner banner-danger"
                role="alert"
                style={{
                  marginBottom: 16,
                  maxWidth: 920,
                  marginInline: 'auto',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <span>{errorMsg}</span>
                <button
                  type="button"
                  className="btn btn-ghost"
                  aria-label="Dismiss error"
                  onClick={() => setErrorMsg(null)}
                >
                  Dismiss
                </button>
              </div>
            )}

            <div
              ref={stageFocusRef}
              tabIndex={-1}
              key={activeTab}
              className={`view-stage ${suppressViewMotion ? 'view-stage--static' : 'view-stage--animated'}`}
            >
              {activeTab === 'COMPOSER' && (
                <div
                  id="panel-composer"
                  role="tabpanel"
                  aria-labelledby="tab-composer"
                  className="obsidian-home"
                >
                  <form ref={composerFormRef} onSubmit={handleAnalyze} noValidate>
                    {/* Centered Balanced Obsidian Hero + 3 Synthetic Suggestions + Sleek Input Capsule */}
                    <section className="obsidian-hero-stage" aria-labelledby="hero-heading">
                      <div className="hero-header-block">
                        <p className="hero-descriptor" lang={selectedLanguage !== 'en-IN' ? 'en' : undefined}>
                          PUBLIC-INTEREST CASE NAVIGATOR
                        </p>
                        <h1
                          id="hero-heading"
                          className="hero-display"
                          lang={selectedLanguage !== 'en-IN' ? 'en' : undefined}
                        >
                          <span className="hero-weight-semi">From messy information</span>{' '}
                          <span className="hero-weight-light">to your next safe step.</span>
                        </h1>
                        <h2
                          className="hero-v3-subtitle"
                          lang={selectedLanguage !== 'en-IN' ? 'en' : undefined}
                        >
                          {strings.headline}
                        </h2>
                      </div>

                      {/* Instant client-side pre-submit safety banner */}
                      <SafetyBanner
                        urgencyLevel={clientPreTriage.ruleBasedLevel}
                        notices={clientPreTriage.safetyNotices}
                        helplines={capabilities.verifiedHelplines}
                        disclaimer={strings.urgencyDisclaimer}
                      />

                      {/* 3 Compact Icon-Prefixed Synthetic Case Suggestions */}
                      <div
                        className="suggestion-chips-row"
                        role="group"
                        aria-label="Synthetic sample cases"
                      >
                        {(capabilities.pilotScope?.enabled
                          ? SYNTHETIC_SUGGESTIONS.filter((item) => item.id === 'civic')
                          : SYNTHETIC_SUGGESTIONS
                        ).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            className="suggestion-chip"
                            disabled={isLoadingReplay || isAnalyzing}
                            aria-label={item.ariaLabel}
                            onClick={() => void handleLoadReplayDemo(item.id)}
                          >
                            {item.icon}
                            <span>{item.label}</span>
                          </button>
                        ))}
                      </div>

                      {/* Hidden file pickers driven by the WhatsApp-style attachment popover */}
                      <input
                        ref={imageInputRef}
                        className="sr-only-input"
                        tabIndex={-1}
                        aria-hidden="true"
                        aria-label={attachLabels.photos}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        onChange={(e) => handleFilesSelected(e, 'IMAGE')}
                      />
                      <input
                        ref={cameraInputRef}
                        className="sr-only-input"
                        tabIndex={-1}
                        aria-hidden="true"
                        aria-label={attachLabels.camera}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        capture="environment"
                        onChange={(e) => handleFilesSelected(e, 'IMAGE')}
                      />
                      <input
                        ref={pdfInputRef}
                        className="sr-only-input"
                        tabIndex={-1}
                        aria-hidden="true"
                        aria-label={attachLabels.pdf}
                        type="file"
                        accept="application/pdf"
                        multiple
                        onChange={(e) => handleFilesSelected(e, 'PDF')}
                      />

                      {/* Sleek Compact Chat/Case Input Dock */}
                      <div className="intake-dock">
                        {files.length > 0 && (
                          <div className="dock-file-strip" aria-label="Attached files">
                            {files.map((f) => (
                              <span key={f.id} className="dock-file-chip">
                                <span className="dock-file-name">{f.filename}</span>
                                <button
                                  type="button"
                                  className="dock-file-remove"
                                  aria-label={`Remove ${f.filename}`}
                                  onClick={() => removeFile(f.id)}
                                >
                                  <CloseIcon size={12} />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}

                        {isAnalyzing ? (
                          <div className="inline-loader-bar" aria-live="polite">
                            <div className="inline-loader-status">
                              <BrandMark size={24} animated calmMode={isCalmSafetyContext} />
                              <span>{PROGRESS_STAGES[stageIndex]}</span>
                            </div>
                            <button
                              type="button"
                              className="dock-cancel-btn"
                              onClick={handleCancelAnalyze}
                            >
                              {strings.cancelButton}
                            </button>
                          </div>
                        ) : (
                          <div className="dock-input-row">
                            {/* Left Side: Compact Paperclip Icon + WhatsApp-Style Floating Attachment Menu */}
                            <div className="dock-attach-anchor" ref={attachMenuWrapRef}>
                              <button
                                type="button"
                                className={`dock-icon-btn${
                                  attachMenuOpen ? ' dock-icon-btn--active' : ''
                                }`}
                                aria-expanded={attachMenuOpen}
                                aria-haspopup="menu"
                                aria-controls="dock-attach-popover"
                                aria-label={attachLabels.attachAria}
                                title={attachLabels.attachAria}
                                onClick={() => setAttachMenuOpen((v) => !v)}
                              >
                                <PaperclipIcon size={16} />
                                {files.length > 0 && (
                                  <span className="dock-attach-count" aria-hidden="true">
                                    {files.length}
                                  </span>
                                )}
                              </button>

                              {attachMenuOpen && (
                                <div
                                  id="dock-attach-popover"
                                  role="menu"
                                  aria-label={attachLabels.attachAria}
                                  className="attach-popover"
                                >
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="attach-menu-item"
                                    onClick={() => {
                                      setAttachMenuOpen(false);
                                      imageInputRef.current?.click();
                                    }}
                                  >
                                    <span className="attach-menu-badge attach-menu-badge--photos">
                                      <ImageIcon size={14} />
                                    </span>
                                    <span>{attachLabels.photos}</span>
                                  </button>

                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="attach-menu-item"
                                    onClick={() => {
                                      setAttachMenuOpen(false);
                                      pdfInputRef.current?.click();
                                    }}
                                  >
                                    <span className="attach-menu-badge attach-menu-badge--pdf">
                                      <DocumentIcon size={14} />
                                    </span>
                                    <span>{attachLabels.pdf}</span>
                                  </button>

                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="attach-menu-item"
                                    onClick={() => {
                                      setAttachMenuOpen(false);
                                      cameraInputRef.current?.click();
                                    }}
                                  >
                                    <span className="attach-menu-badge attach-menu-badge--camera">
                                      <CameraIcon size={14} />
                                    </span>
                                    <span>{attachLabels.camera}</span>
                                  </button>

                                  {capabilities.featureFlags.voiceEnabled && (
                                    <>
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="attach-menu-item"
                                        onClick={() => {
                                          setAttachMenuOpen(false);
                                          voiceRecorderRef.current?.startRecording();
                                        }}
                                      >
                                        <span className="attach-menu-badge attach-menu-badge--voice">
                                          <MicIcon size={14} />
                                        </span>
                                        <span>{attachLabels.recordVoice}</span>
                                      </button>

                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="attach-menu-item"
                                        onClick={() => {
                                          setAttachMenuOpen(false);
                                          voiceRecorderRef.current?.openAudioUpload();
                                        }}
                                      >
                                        <span className="attach-menu-badge attach-menu-badge--audio">
                                          <AudioFileIcon size={14} />
                                        </span>
                                        <span>{attachLabels.uploadAudio}</span>
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Center: Compact Auto-Sized Text Area with Language-Reactive Placeholder */}
                            <label className="sr-only-input" htmlFor="case-text">
                              What is happening?
                            </label>
                            <textarea
                              ref={composerTextareaRef}
                              id="case-text"
                              rows={1}
                              className="dock-textarea"
                              placeholder={composerPlaceholder}
                              value={text}
                              onChange={(e) => setText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                                  e.preventDefault();
                                  if (!isAnalyzing) {
                                    const form = composerFormRef.current;
                                    if (form?.requestSubmit) {
                                      form.requestSubmit();
                                    } else {
                                      form?.dispatchEvent(
                                        new Event('submit', { bubbles: true, cancelable: true })
                                      );
                                    }
                                  }
                                }
                              }}
                            />

                            {/* Right Side: Compact Microphone Icon + Specular Submit Action */}
                            <div className="dock-right-controls">
                              {capabilities.featureFlags.voiceEnabled && (
                                <button
                                  type="button"
                                  className={`dock-icon-btn${
                                    isVoiceRecording ? ' dock-icon-btn--recording' : ''
                                  }`}
                                  aria-label={
                                    isVoiceRecording
                                      ? attachLabels.micStop
                                      : attachLabels.micStart
                                  }
                                  title={
                                    isVoiceRecording
                                      ? attachLabels.micStop
                                      : attachLabels.micStart
                                  }
                                  onClick={() => voiceRecorderRef.current?.toggleRecording()}
                                >
                                  <MicIcon size={16} />
                                </button>
                              )}

                              <button
                                type="submit"
                                className="dock-submit-btn"
                                aria-label={strings.analyzeButton}
                                title={strings.analyzeButton}
                              >
                                <ArrowUpIcon size={16} />
                              </button>
                            </div>
                          </div>
                        )}

                        {errorMsg && (
                          <div className="banner banner-danger dock-error" role="alert">
                            {errorMsg}
                          </div>
                        )}
                      </div>

                      <label className="checkbox-label checkbox-label--centered checkbox-label--compact">
                        <input
                          type="checkbox"
                          checked={adultConfirmed}
                          onChange={(e) => setAdultConfirmed(e.target.checked)}
                        />
                        <span>{strings.adultConfirmLabel}</span>
                      </label>

                      {capabilities.pilotScope?.enabled && (
                        <div className="banner banner-info" role="status" style={{ marginTop: 12 }}>
                          <p style={{ margin: '0 0 8px' }}>
                            <strong>Controlled Pilot Mode (Stage 2A):</strong> Invite-only English
                            civic &amp; administrative notices. Healthcare, emergencies, financial
                            decisions, and unreviewed Hindi/Bengali content are excluded.
                          </p>
                          <label htmlFor="pilot-invite-code" style={{ display: 'block', marginBottom: 8 }}>
                            <span>Pilot Invitation Code</span>
                            <input
                              id="pilot-invite-code"
                              type="password"
                              autoComplete="off"
                              className="text-input"
                              placeholder="Enter invitation code from facilitator"
                              value={pilotInviteCode}
                              onChange={(e) => setPilotInviteCode(e.target.value)}
                              style={{ marginTop: 4 }}
                            />
                          </label>
                          <label className="checkbox-label checkbox-label--compact">
                            <input
                              type="checkbox"
                              checked={pilotConsentConfirmed}
                              onChange={(e) => setPilotConsentConfirmed(e.target.checked)}
                            />
                            <span>
                              I have reviewed the pilot information sheet and confirm my submission
                              is an English civic/administrative notice (not healthcare or an active
                              emergency).
                            </span>
                          </label>
                        </div>
                      )}
                    </section>

                    {/* Compact Secondary Section Below the Fold: Voice Controls & Attachment Details */}
                    <section
                      className="secondary-stage-section"
                      aria-labelledby="group-multimodal-heading"
                    >
                      <div className="secondary-stage-header">
                        <h3 id="group-multimodal-heading" className="secondary-stage-title">
                          Voice &amp; Attachments
                        </h3>
                        <span className="secondary-stage-meta">
                          {files.length} / {capabilities.limits.maxAttachments} attached
                        </span>
                      </div>

                      {capabilities.featureFlags.voiceEnabled && (
                        <VoiceRecorder
                          ref={voiceRecorderRef}
                          strings={strings}
                          maxAudioBytes={capabilities.limits.maxAudioBytes}
                          maxAudioDurationSec={capabilities.limits.maxAudioDurationSec}
                          maxBase64RequestBytes={capabilities.limits.maxBase64RequestBytes}
                          disabled={isAnalyzing}
                          onVoiceReady={handleVoiceReady}
                          onError={(msg) => setErrorMsg(msg)}
                          onRecordingChange={setIsVoiceRecording}
                        />
                      )}

                      <p className="limits-note">
                        Max {capabilities.limits.maxAttachments} files · Images, PDFs, or audio ·
                        Ephemeral RAM only
                      </p>

                      {files.length > 0 && (
                        <ul className="attachment-list" aria-label="Selected attachments">
                          {files.map((f) => (
                            <li key={f.id} className="attachment-item">
                              <div
                                style={{
                                  display: 'flex',
                                  flex: '1 1 220px',
                                  minWidth: 0,
                                  alignItems: 'center',
                                  gap: 12,
                                }}
                              >
                                {f.kind === 'IMAGE' && f.previewUrl && (
                                  <img
                                    src={f.previewUrl}
                                    alt={`Preview of ${f.filename}`}
                                    className="attachment-thumb"
                                  />
                                )}
                                {f.kind === 'VOICE' && f.previewUrl && (
                                  <audio
                                    controls
                                    src={f.previewUrl}
                                    aria-label={`Audio preview of ${f.filename}`}
                                  />
                                )}
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <strong className="tabular">{f.filename}</strong>{' '}
                                  <span className="muted-text tabular">
                                    ({f.kind}, {Math.max(1, Math.round(f.sizeBytes / 1024))} KB)
                                  </span>
                                  <div style={{ marginTop: 8 }}>
                                    <label className="sr-only-input" htmlFor={`caption-${f.id}`}>
                                      Optional note for {f.filename}
                                    </label>
                                    <input
                                      id={`caption-${f.id}`}
                                      type="text"
                                      className="text-input"
                                      placeholder="Optional note (e.g., Voice note explains this photo)"
                                      value={f.caption}
                                      onChange={(e) =>
                                        setFiles((prev) =>
                                          prev.map((item) =>
                                            item.id === f.id
                                              ? { ...item, caption: e.target.value }
                                              : item
                                          )
                                        )
                                      }
                                    />
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                className="btn btn-ghost"
                                onClick={() => removeFile(f.id)}
                              >
                                Remove
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>

                    {/* Breathable Secondary Section: Plain-Language Data Notice */}
                    <section
                      className="secondary-stage-section"
                      aria-labelledby="group-privacy-heading"
                    >
                      <div className="secondary-stage-header">
                        <h3 id="group-privacy-heading" className="secondary-stage-title">
                          {strings.consentHeading}
                        </h3>
                        <span className="secondary-stage-meta">RAM-only · Instant erasure</span>
                      </div>

                      <div className="privacy-notice-grid">
                        <div>
                          <span className="privacy-notice-label">What leaves your device</span>
                          <p className="secondary-text" style={{ fontSize: '0.88rem' }}>
                            {strings.consentLeavesDevice}
                          </p>
                        </div>
                        <div>
                          <span className="privacy-notice-label">Purpose &amp; temporary processing</span>
                          <p className="muted-text" style={{ fontSize: '0.88rem' }}>
                            {strings.consentPurpose}
                          </p>
                        </div>
                      </div>
                    </section>
                  </form>

                  {/* Breathable Secondary Section: Synthetic Replay Samples */}
                  <section
                    className="secondary-stage-section"
                    aria-labelledby="replay-demos-heading"
                  >
                    <div className="secondary-stage-header">
                      <h2 id="replay-demos-heading">
                        Interactive Replay Demos (Simulated Synthetic Data)
                      </h2>
                      <span className="badge">Simulated · Zero Live API Calls</span>
                    </div>
                    <p className="limits-note">
                      Explore three reproducible synthetic demonstrations without a live Gemini API
                      key or Search billing. Replay Mode uses pre-built synthetic data only and
                      never represents live model execution or live official-source verification.
                    </p>

                    <div className="replay-list">
                      {(capabilities.pilotScope?.enabled
                        ? (['civic'] as const)
                        : (['civic', 'healthcare', 'emergency'] as const)
                      ).map((demoId) => (
                        <article key={demoId} className="replay-row">
                          <div className="replay-row-info">
                            <span className="replay-row-tag">{DEMO_TAGS[demoId]}</span>
                            <p className="replay-row-desc">{REPLAY_DEMO_META[demoId].summaryNote}</p>
                          </div>
                          <button
                            type="button"
                            className="btn"
                            disabled={isLoadingReplay || isAnalyzing}
                            onClick={() => void handleLoadReplayDemo(demoId)}
                          >
                            {REPLAY_DEMO_META[demoId].buttonLabel}
                          </button>
                        </article>
                      ))}
                    </div>
                  </section>
                </div>
              )}

        {activeTab === 'UNDERSTANDING' && caseRecord && (
          <div id="panel-understanding" role="tabpanel" aria-labelledby="tab-understanding">
          <UnderstandingView
            caseRecord={caseRecord}
            strings={strings}
            helplines={capabilities.verifiedHelplines}
            factEditingEnabled={capabilities.featureFlags.factEditingEnabled}
            readAloudEnabled={capabilities.featureFlags.readAloudEnabled}
            healthcareModuleEnabled={capabilities.featureFlags.healthcareModuleEnabled}
            emergencyModuleEnabled={capabilities.featureFlags.emergencyModuleEnabled}
            plainLanguage={plainLanguage}
            isReplayMode={Boolean(replayBanner)}
            onEditFact={(factId, patch) =>
              handleCasePatch(`/facts/${factId}`, patch)
            }
            onResolveContradiction={(contradictionId, resolution) =>
              handleCasePatch(`/contradictions/${contradictionId}`, { resolution })
            }
            onAnswerClarification={(questionId, answer) =>
              handleCasePatch(`/clarifications/${questionId}`, { answer })
            }
            onConfirmLocation={(location) =>
              handleCasePatch('/location', { location })
            }
            onCopyIncidentSummary={async () => {
              const res = await executeTool({ toolId: 'copy_text', redact: true });
              if (!res.ok || !res.content) return false;
              if (navigator.clipboard?.writeText) {
                try {
                  await navigator.clipboard.writeText(res.content);
                  return true;
                } catch {
                  return false;
                }
              }
              return true;
            }}
            onAuthorizePhoneLink={(targetNumber) =>
              executeTool({
                toolId: 'open_phone_link',
                targetNumber,
                userConfirmedOpen: true,
              })
            }
          />
          </div>
        )}

        {activeTab === 'VERIFICATION' &&
          caseRecord &&
          capabilities.featureFlags.verificationUiEnabled && (
            <div id="panel-verification" role="tabpanel" aria-labelledby="tab-verification">
            <VerificationView
              caseRecord={caseRecord}
              strings={strings}
              groundingAvailable={capabilities.groundingAvailable}
              isVerifying={isVerifying}
              onApproveVerify={handleApproveVerify}
              onOpenOfficialSite={({ evidenceId, targetUrl }) =>
                executeTool({
                  toolId: 'open_official_site',
                  evidenceId,
                  targetUrl,
                  userConfirmedOpen: true,
                })
              }
            />
            </div>
          )}

        {activeTab === 'ACTION_PLAN' && caseRecord && (
          <div id="panel-action-plan" role="tabpanel" aria-labelledby="tab-action-plan">
          <ActionPlanView
            caseRecord={caseRecord}
            strings={strings}
            readAloudEnabled={capabilities.featureFlags.readAloudEnabled}
            onExecuteTool={executeTool}
            draftEdits={draftEdits}
            onDraftChange={handleDraftChange}
            onSaveDraft={handleSaveDraft}
          />
          </div>
        )}

        {activeTab === 'SUMMARY' && caseRecord && (
          <div id="panel-summary" role="tabpanel" aria-labelledby="tab-summary">
          <SummaryShareView
            caseRecord={caseRecord}
            strings={strings}
            onExecuteTool={executeTool}
          />
          </div>
        )}

            {activeTab === 'PRIVACY' && (
              <div id="panel-privacy" role="tabpanel" aria-labelledby="tab-privacy">
                <PrivacySettingsView
                  strings={strings}
                  grievanceContact={grievanceContact}
                  largeFont={largeFont}
                  plainLanguage={plainLanguage}
                  onToggleLargeFont={() => setLargeFont((v) => !v)}
                  onTogglePlainLanguage={() => setPlainLanguage((v) => !v)}
                  onEndSession={handleEndSession}
                />
              </div>
            )}
          </div>
        </main>

        <footer className="app-footer no-print">
          <div className="app-footer-inner">
            <div className="app-footer-meta">
              <strong className="app-footer-brand">SAHAAY</strong>
              <span>
                Ephemeral session workspace — navigation aid only (not medical, legal, or emergency
                dispatch advice).
              </span>
            </div>
            <button
              type="button"
              className="app-footer-link"
              onClick={() => navigateToTab('PRIVACY')}
            >
              {strings.privacyTab}
            </button>
          </div>
        </footer>
        </div>
      </div>

      {/* Compact Dismissible Bottom-Right Toast for Synthetic Replay Mode (never shown on #start) */}
      {replayBanner && !replayToastDismissed && activeTab !== 'COMPOSER' && (
        <aside
          className="replay-toast no-print"
          role="note"
          aria-label="Replay Mode notice"
        >
          <span className="replay-toast-dot" aria-hidden="true" />
          <div className="replay-toast-body">
            <span className="replay-toast-title">REPLAY MODE (SIMULATED SYNTHETIC DATA)</span>
            <span className="replay-toast-sub">
              Deterministic synthetic demo · No live Gemini or Search call.
            </span>
          </div>
          <button
            type="button"
            className="replay-toast-close"
            aria-label="Dismiss replay mode notice"
            onClick={handleDismissReplayToast}
          >
            <CloseIcon size={13} />
          </button>
        </aside>
      )}
    </div>
  );
};
