import React, { useEffect, useRef } from 'react';
import type { Capabilities, LanguageCode } from '../../shared/schemas.js';
import type { UiStrings } from '../../shared/i18n.js';
import { REPLAY_DEMO_META, type ReplayDemoId } from '../../shared/replayDemoMeta.js';
import type { TriageEvaluationResult } from '../../shared/triage.js';
import {
  DEMO_TAGS,
  PROGRESS_STAGES,
  type AttachMenuLabels,
} from '../constants/workspaceConfig.js';
import type { PreparedFile } from '../utils/imageResize.js';
import { BrandMark } from './BrandMark.js';
import { SafetyBanner } from './SafetyBanner.js';
import { VoiceRecorder, type VoiceRecorderHandle } from './VoiceRecorder.js';
import {
  ArrowUpIcon,
  AudioFileIcon,
  CameraIcon,
  CloseIcon,
  DocumentIcon,
  EmergencyIcon,
  HealthcareIcon,
  ImageIcon,
  MicIcon,
  PaperclipIcon,
} from './NavIcons.js';

export interface ComposerViewProps {
  selectedLanguage: LanguageCode;
  strings: UiStrings;
  composerPlaceholder: string;
  attachLabels: AttachMenuLabels;
  capabilities: Capabilities;
  clientPreTriage: TriageEvaluationResult;
  text: string;
  files: PreparedFile[];
  adultConfirmed: boolean;
  pilotConsentConfirmed: boolean;
  pilotInviteCode: string;
  isAnalyzing: boolean;
  stageIndex: number;
  errorMsg: string | null;
  isLoadingReplay: boolean;
  isVoiceRecording: boolean;
  isCalmSafetyContext: boolean;
  attachMenuOpen: boolean;
  attachMenuWrapRef: React.RefObject<HTMLDivElement | null>;
  attachTriggerRef: React.RefObject<HTMLButtonElement | null>;
  composerFormRef: React.RefObject<HTMLFormElement | null>;
  composerTextareaRef: React.RefObject<HTMLTextAreaElement | null>;
  imageInputRef: React.RefObject<HTMLInputElement | null>;
  cameraInputRef: React.RefObject<HTMLInputElement | null>;
  pdfInputRef: React.RefObject<HTMLInputElement | null>;
  voiceRecorderRef: React.RefObject<VoiceRecorderHandle | null>;
  onTextChange: (next: string) => void;
  onAdultConfirmedChange: (checked: boolean) => void;
  onPilotConsentChange: (checked: boolean) => void;
  onPilotInviteCodeChange: (code: string) => void;
  onSetAttachMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onFilesSelected: (e: React.ChangeEvent<HTMLInputElement>, kind: 'IMAGE' | 'PDF') => void;
  onRemoveFile: (id: string) => void;
  onUpdateFileCaption: (id: string, caption: string) => void;
  onVoiceReady: (file: PreparedFile) => boolean | void;
  onVoiceError: (msg: string) => void;
  onVoiceRecordingChange: (recording: boolean) => void;
  onAnalyze: (e: React.FormEvent) => void;
  onCancelAnalyze: () => void;
  onLoadReplayDemo: (demoId: ReplayDemoId) => void;
}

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

export const ComposerView: React.FC<ComposerViewProps> = ({
  selectedLanguage,
  strings,
  composerPlaceholder,
  attachLabels,
  capabilities,
  clientPreTriage,
  text,
  files,
  adultConfirmed,
  pilotConsentConfirmed,
  pilotInviteCode,
  isAnalyzing,
  stageIndex,
  errorMsg,
  isLoadingReplay,
  isVoiceRecording,
  isCalmSafetyContext,
  attachMenuOpen,
  attachMenuWrapRef,
  attachTriggerRef,
  composerFormRef,
  composerTextareaRef,
  imageInputRef,
  cameraInputRef,
  pdfInputRef,
  voiceRecorderRef,
  onTextChange,
  onAdultConfirmedChange,
  onPilotConsentChange,
  onPilotInviteCodeChange,
  onSetAttachMenuOpen,
  onFilesSelected,
  onRemoveFile,
  onUpdateFileCaption,
  onVoiceReady,
  onVoiceError,
  onVoiceRecordingChange,
  onAnalyze,
  onCancelAnalyze,
  onLoadReplayDemo,
}) => {
  const attachMenuRef = useRef<HTMLDivElement | null>(null);

  // Move focus to the first menuitem whenever the attachment menu opens (WAI-ARIA Menu Button APG)
  useEffect(() => {
    if (!attachMenuOpen) return;
    const firstItem = attachMenuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
    firstItem?.focus();
  }, [attachMenuOpen]);

  const handleAttachMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')
    );
    if (items.length === 0) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onSetAttachMenuOpen(false);
      attachTriggerRef.current?.focus();
      return;
    }

    if (e.key === 'Tab') {
      onSetAttachMenuOpen(false);
      return;
    }

    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(currentIndex + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  return (
    <div
      id="panel-composer"
      role="tabpanel"
      aria-labelledby="tab-composer"
      className="obsidian-home"
    >
      <form ref={composerFormRef} onSubmit={onAnalyze} noValidate>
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
                onClick={() => onLoadReplayDemo(item.id)}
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
            onChange={(e) => onFilesSelected(e, 'IMAGE')}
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
            onChange={(e) => onFilesSelected(e, 'IMAGE')}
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
            onChange={(e) => onFilesSelected(e, 'PDF')}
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
                      onClick={() => onRemoveFile(f.id)}
                    >
                      <CloseIcon size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {isAnalyzing ? (
              <div className="inline-loader-bar" aria-live="polite" aria-busy="true">
                <div className="inline-loader-status">
                  <BrandMark size={24} animated calmMode={isCalmSafetyContext} />
                  <span>{PROGRESS_STAGES[stageIndex]}</span>
                </div>
                <button
                  type="button"
                  className="dock-cancel-btn"
                  onClick={onCancelAnalyze}
                >
                  {strings.cancelButton}
                </button>
              </div>
            ) : (
              <div className="dock-input-row">
                {/* Left Side: Compact Paperclip Icon + Floating Attachment Menu */}
                <div className="dock-attach-anchor" ref={attachMenuWrapRef}>
                  <button
                    ref={attachTriggerRef}
                    type="button"
                    className={`dock-icon-btn${
                      attachMenuOpen ? ' dock-icon-btn--active' : ''
                    }`}
                    aria-expanded={attachMenuOpen}
                    aria-haspopup="menu"
                    aria-controls="dock-attach-popover"
                    aria-label={attachLabels.attachAria}
                    title={attachLabels.attachAria}
                    onClick={() => onSetAttachMenuOpen((v) => !v)}
                    onKeyDown={(e) => {
                      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !attachMenuOpen) {
                        e.preventDefault();
                        onSetAttachMenuOpen(true);
                      }
                    }}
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
                      ref={attachMenuRef}
                      id="dock-attach-popover"
                      role="menu"
                      aria-label={attachLabels.attachAria}
                      className="attach-popover"
                      onKeyDown={handleAttachMenuKeyDown}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        className="attach-menu-item"
                        onClick={() => {
                          onSetAttachMenuOpen(false);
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
                          onSetAttachMenuOpen(false);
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
                          onSetAttachMenuOpen(false);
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
                              onSetAttachMenuOpen(false);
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
                              onSetAttachMenuOpen(false);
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
                  aria-describedby={errorMsg ? 'composer-error' : undefined}
                  aria-invalid={Boolean(errorMsg && !text.trim() && files.length === 0)}
                  value={text}
                  onChange={(e) => onTextChange(e.target.value)}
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
                      aria-pressed={isVoiceRecording}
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
              <div id="composer-error" className="banner banner-danger dock-error" role="alert">
                {errorMsg}
              </div>
            )}
          </div>

          <label className="checkbox-label checkbox-label--centered checkbox-label--compact">
            <input
              type="checkbox"
              checked={adultConfirmed}
              aria-required="true"
              aria-invalid={Boolean(errorMsg && !adultConfirmed)}
              aria-describedby={errorMsg && !adultConfirmed ? 'composer-error' : undefined}
              onChange={(e) => onAdultConfirmedChange(e.target.checked)}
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
                  onChange={(e) => onPilotInviteCodeChange(e.target.value)}
                  style={{ marginTop: 4 }}
                />
              </label>
              <label className="checkbox-label checkbox-label--compact">
                <input
                  type="checkbox"
                  checked={pilotConsentConfirmed}
                  onChange={(e) => onPilotConsentChange(e.target.checked)}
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
              onVoiceReady={onVoiceReady}
              onError={onVoiceError}
              onRecordingChange={onVoiceRecordingChange}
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
                          onChange={(e) => onUpdateFileCaption(f.id, e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => onRemoveFile(f.id)}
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
                onClick={() => onLoadReplayDemo(demoId)}
              >
                {REPLAY_DEMO_META[demoId].buttonLabel}
              </button>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
};
