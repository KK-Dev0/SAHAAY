import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Capabilities, CaseRecord, LanguageCode } from '../shared/schemas.js';
import { UI_STRINGS } from '../shared/i18n.js';
import { REPLAY_DEMO_META, type ReplayDemoId } from '../shared/replayDemoMeta.js';
import { evaluateDeterministicTriage } from '../shared/triage.js';
import {
  ATTACH_MENU_LABELS,
  COMPOSER_PLACEHOLDERS,
  createSyntheticCase,
  DEFAULT_CAPABILITIES,
  HASH_TO_TAB,
  PROGRESS_STAGES,
  TAB_TO_HASH,
  type TabKey,
} from './constants/workspaceConfig.js';
import { AmbientBackdrop } from './components/AmbientBackdrop.js';
import { BrandMark } from './components/BrandMark.js';
import { ComposerView } from './components/ComposerView.js';
import { NavigationRail } from './components/NavigationRail.js';
import { CloseIcon, MenuIcon } from './components/NavIcons.js';
import { ActionPlanView } from './components/ActionPlanView.js';
import { PrivacySettingsView } from './components/PrivacySettingsView.js';
import { SummaryShareView } from './components/SummaryShareView.js';
import { UnderstandingView } from './components/UnderstandingView.js';
import { VerificationView } from './components/VerificationView.js';
import type { VoiceRecorderHandle } from './components/VoiceRecorder.js';
import {
  prepareAttachmentForUpload,
  type PreparedFile,
} from './utils/imageResize.js';
import { copyTextToClipboard } from './utils/localActions.js';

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
  const [isVerifying, setIsVerifying] = useState(false);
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
  const attachTriggerRef = useRef<HTMLButtonElement | null>(null);
  const desktopRailToggleRef = useRef<HTMLButtonElement | null>(null);
  const mobileMenuBtnRef = useRef<HTMLButtonElement | null>(null);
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

  // Sync browser Back/Forward history with active section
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

  // Dismiss slide-out drawers or attachment popover cleanly on Escape with focus restoration
  useEffect(() => {
    if (!railExpanded && !mobileDrawerOpen && !attachMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const wasAttachOpen = attachMenuOpen;
      const wasMobileOpen = mobileDrawerOpen;
      const wasRailExpanded = railExpanded;
      setRailExpanded(false);
      setMobileDrawerOpen(false);
      setAttachMenuOpen(false);
      if (wasAttachOpen) {
        attachTriggerRef.current?.focus();
      } else if (wasMobileOpen) {
        mobileMenuBtnRef.current?.focus();
      } else if (wasRailExpanded) {
        desktopRailToggleRef.current?.focus();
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

  // Restore locally saved drafts when an analyzed case becomes active
  useEffect(() => {
    if (!caseRecord) {
      setDraftEdits({});
      return;
    }

    try {
      const saved = sessionStorage.getItem(`sahaay:drafts:${caseRecord.caseId}`);
      setDraftEdits(saved ? (JSON.parse(saved) as Record<string, string>) : {});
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

  // Auto-size compact dock textarea cleanly up to 140px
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

  const updateFileCaption = (id: string, caption: string) => {
    setFiles((prev) =>
      prev.map((item) => (item.id === id ? { ...item, caption } : item))
    );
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
        const retryAfterNum =
          retryAfterRaw && /^\d+$/.test(retryAfterRaw.trim()) ? Number(retryAfterRaw.trim()) : null;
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
        const data = (await res.json().catch(() => ({}))) as {
          caseRecord?: CaseRecord;
          error?: string;
        };
        if (!res.ok || !data.caseRecord) {
          setErrorMsg(
            data.error ||
              (res.status === 404
                ? 'Session expired or case not found. Start a new case or reload a Replay Demo.'
                : res.status === 504
                  ? 'Official source verification timed out. Please try again shortly.'
                  : 'Could not complete verification.')
          );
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

  const handleVoiceReady = (voiceFile: PreparedFile): boolean => {
    setErrorMsg(null);
    if (files.length >= capabilities.limits.maxAttachments) {
      if (voiceFile.previewUrl && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(voiceFile.previewUrl);
      }
      setErrorMsg(`Maximum ${capabilities.limits.maxAttachments} files allowed per case.`);
      return false;
    }
    setFiles((prev) => [...prev, voiceFile]);
    return true;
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
          // Continue clearing the rest of the session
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

  const handleLoadDevSyntheticCase = () => {
    const syntheticCase = createSyntheticCase();
    setCaseRecord(syntheticCase);
    setDraftEdits({});
    setSessionNotice('Development-only synthetic case loaded. No Gemini request was made.');
    navigateToTab('ACTION_PLAN');
  };

  const handleCloseMobileDrawer = () => {
    setMobileDrawerOpen(false);
    mobileMenuBtnRef.current?.focus();
  };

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

        <NavigationRail
          activeTab={activeTab}
          caseRecord={caseRecord}
          capabilities={capabilities}
          strings={strings}
          railExpanded={railExpanded}
          mobileDrawerOpen={mobileDrawerOpen}
          isAnalyzing={isAnalyzing}
          isLoadingReplay={isLoadingReplay}
          isCalmSafetyContext={isCalmSafetyContext}
          desktopToggleRef={desktopRailToggleRef}
          onNavigateTab={navigateToTab}
          onToggleRailExpanded={() => setRailExpanded((v) => !v)}
          onCloseMobileDrawer={handleCloseMobileDrawer}
          onTabListKeyDown={handleTabListKeyDown}
          onModeShortcut={handleModeShortcut}
          onLoadDevSyntheticCase={import.meta.env.DEV ? handleLoadDevSyntheticCase : undefined}
        />

        <div className="app-stage-column">
          {/* Compact Mobile Bar (<= 960px) + Always-Accessible Top Utility Strip */}
          <div className="stage-top-bar no-print">
            <div className="mobile-bar-left">
              <button
                ref={mobileMenuBtnRef}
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
                <ComposerView
                  selectedLanguage={selectedLanguage}
                  strings={strings}
                  composerPlaceholder={composerPlaceholder}
                  attachLabels={attachLabels}
                  capabilities={capabilities}
                  clientPreTriage={clientPreTriage}
                  text={text}
                  files={files}
                  adultConfirmed={adultConfirmed}
                  pilotConsentConfirmed={pilotConsentConfirmed}
                  pilotInviteCode={pilotInviteCode}
                  isAnalyzing={isAnalyzing}
                  stageIndex={stageIndex}
                  errorMsg={errorMsg}
                  isLoadingReplay={isLoadingReplay}
                  isVoiceRecording={isVoiceRecording}
                  isCalmSafetyContext={isCalmSafetyContext}
                  attachMenuOpen={attachMenuOpen}
                  attachMenuWrapRef={attachMenuWrapRef}
                  attachTriggerRef={attachTriggerRef}
                  composerFormRef={composerFormRef}
                  composerTextareaRef={composerTextareaRef}
                  imageInputRef={imageInputRef}
                  cameraInputRef={cameraInputRef}
                  pdfInputRef={pdfInputRef}
                  voiceRecorderRef={voiceRecorderRef}
                  onTextChange={setText}
                  onAdultConfirmedChange={setAdultConfirmed}
                  onPilotConsentChange={setPilotConsentConfirmed}
                  onPilotInviteCodeChange={setPilotInviteCode}
                  onSetAttachMenuOpen={setAttachMenuOpen}
                  onFilesSelected={(e, kind) => void handleFilesSelected(e, kind)}
                  onRemoveFile={removeFile}
                  onUpdateFileCaption={updateFileCaption}
                  onVoiceReady={handleVoiceReady}
                  onVoiceError={(msg) => setErrorMsg(msg)}
                  onVoiceRecordingChange={setIsVoiceRecording}
                  onAnalyze={(e) => void handleAnalyze(e)}
                  onCancelAnalyze={handleCancelAnalyze}
                  onLoadReplayDemo={(demoId) => void handleLoadReplayDemo(demoId)}
                />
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
                      return copyTextToClipboard(res.content);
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
                  Ephemeral session workspace — navigation aid only (not medical, legal, or
                  emergency dispatch advice).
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
