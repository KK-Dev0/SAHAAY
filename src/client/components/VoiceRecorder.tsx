import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { UiStrings } from '../../shared/i18n.js';
import { prepareAttachmentForUpload, type PreparedFile } from '../utils/imageResize.js';

export interface VoiceRecorderHandle {
  startRecording: () => void;
  stopRecording: () => void;
  toggleRecording: () => void;
  openAudioUpload: () => void;
}

interface VoiceRecorderProps {
  strings: UiStrings;
  maxAudioBytes: number;
  maxAudioDurationSec: number;
  maxBase64RequestBytes: number;
  disabled?: boolean;
  onVoiceReady: (file: PreparedFile) => boolean | void;
  onError: (msg: string) => void;
  onRecordingChange?: (recording: boolean) => void;
}

function detectPreferredAudioMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const VoiceRecorder = forwardRef<VoiceRecorderHandle, VoiceRecorderProps>(
  (
    {
      strings,
      maxAudioBytes,
      maxAudioDurationSec,
      maxBase64RequestBytes,
      disabled,
      onVoiceReady,
      onError,
      onRecordingChange,
    },
    ref
  ) => {
    const supportsMediaRecorder =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined';

    const [isRecording, setIsRecording] = useState(false);
    const [elapsedSec, setElapsedSec] = useState(0);
    const [permissionDenied, setPermissionDenied] = useState(false);
    const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
    const [lastRecordedFile, setLastRecordedFile] = useState<PreparedFile | null>(null);

    const recorderRef = useRef<MediaRecorder | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const chunksRef = useRef<Blob[]>([]);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const cancelledRef = useRef(false);
    const audioInputRef = useRef<HTMLInputElement | null>(null);
    const onVoiceReadyRef = useRef(onVoiceReady);
    onVoiceReadyRef.current = onVoiceReady;

    useEffect(() => {
      onRecordingChange?.(isRecording);
    }, [isRecording, onRecordingChange]);

    // Clean up active timer and microphone tracks strictly on component unmount
    useEffect(() => {
      return () => {
        if (timerRef.current) clearInterval(timerRef.current);
        streamRef.current?.getTracks().forEach((t) => t.stop());
      };
    }, []);

    const stopRecording = () => {
      cancelledRef.current = false;
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      setIsRecording(false);
    };

    const cancelRecording = () => {
      cancelledRef.current = true;
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      chunksRef.current = [];
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      } else {
        streamRef.current?.getTracks().forEach((t) => t.stop());
      }
      setIsRecording(false);
      setElapsedSec(0);
    };

    const startRecording = async () => {
      setPermissionDenied(false);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        const mimeType = detectPreferredAudioMime();
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);

        chunksRef.current = [];
        recorderRef.current = recorder;

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          if (cancelledRef.current) {
            cancelledRef.current = false;
            chunksRef.current = [];
            return;
          }
          const actualMime = recorder.mimeType || mimeType || 'audio/webm';
          const ext = actualMime.includes('mp4')
            ? 'm4a'
            : actualMime.includes('ogg')
              ? 'ogg'
              : 'webm';
          const blob = new Blob(chunksRef.current, { type: actualMime });
          const file = new File([blob], `voice-note-${Date.now()}.${ext}`, {
            type: actualMime,
          });

          try {
            const prepared = await prepareAttachmentForUpload(file, 'VOICE', {
              maxImageBytes: 10 * 1024 * 1024,
              maxPdfBytes: 20 * 1024 * 1024,
              maxAudioBytes,
              maxBase64RequestBytes,
            });
            const accepted = onVoiceReadyRef.current(prepared);
            if (accepted !== false) {
              setLocalPreviewUrl(prepared.previewUrl);
              setLastRecordedFile(prepared);
            }
          } catch (err) {
            onError((err as Error).message);
          }
        };

        setElapsedSec(0);
        setIsRecording(true);
        recorder.start(250);

        timerRef.current = setInterval(() => {
          setElapsedSec((prev) => {
            const next = prev + 1;
            if (next >= maxAudioDurationSec) {
              stopRecording();
            }
            return next;
          });
        }, 1000);
      } catch (err) {
        const name = (err as Error).name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setPermissionDenied(true);
        } else {
          onError(strings.voiceStartError);
        }
        setIsRecording(false);
      }
    };

    const handleClearPreview = () => {
      setLocalPreviewUrl(null);
      setLastRecordedFile(null);
      setElapsedSec(0);
    };

    const handleAudioFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const prepared = await prepareAttachmentForUpload(file, 'VOICE', {
          maxImageBytes: 10 * 1024 * 1024,
          maxPdfBytes: 20 * 1024 * 1024,
          maxAudioBytes,
          maxBase64RequestBytes,
        });
        const accepted = onVoiceReadyRef.current(prepared);
        if (accepted !== false) {
          setLocalPreviewUrl(prepared.previewUrl);
          setLastRecordedFile(prepared);
        }
      } catch (err) {
        onError((err as Error).message);
      }
    };

    useImperativeHandle(ref, () => ({
      startRecording: () => {
        if (disabled) return;
        if (supportsMediaRecorder) {
          void startRecording();
        } else {
          audioInputRef.current?.click();
        }
      },
      stopRecording: () => {
        stopRecording();
      },
      toggleRecording: () => {
        if (disabled) return;
        if (isRecording) {
          stopRecording();
        } else if (supportsMediaRecorder) {
          void startRecording();
        } else {
          audioInputRef.current?.click();
        }
      },
      openAudioUpload: () => {
        if (disabled || isRecording) return;
        audioInputRef.current?.click();
      },
    }));

    return (
      <div className="voice-panel">
        <div className="intake-controls-row">
          {supportsMediaRecorder ? (
            isRecording ? (
              <>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={stopRecording}
                  disabled={disabled}
                >
                  {strings.voiceStopButtonPrefix} ({formatTimer(elapsedSec)})
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={cancelRecording}
                  disabled={disabled}
                >
                  {strings.voiceCancelButton}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn"
                onClick={startRecording}
                disabled={disabled}
              >
                {lastRecordedFile ? strings.voiceRerecordButton : strings.voiceRecordButton}
              </button>
            )
          ) : (
            <span className="badge badge-warn" role="status">
              {strings.voiceUnsupportedText}
            </span>
          )}

          <label className="file-label">
            <span>{strings.voiceUploadButton}</span>
            <input
              ref={audioInputRef}
              className="sr-only-input"
              type="file"
              accept="audio/webm,audio/mp4,audio/wav,audio/ogg,audio/mpeg,.webm,.mp4,.m4a,.wav,.ogg,.mp3"
              onChange={handleAudioFileSelected}
              disabled={disabled || isRecording}
            />
          </label>
        </div>

        {isRecording && (
          <div role="status" aria-live="polite" style={{ marginTop: 8, fontWeight: 700 }}>
            {strings.voiceRecordingStatusPrefix} {formatTimer(elapsedSec)} /{' '}
            {formatTimer(maxAudioDurationSec)} {strings.voiceRecordedUploadNote}
          </div>
        )}

        {permissionDenied && (
          <div className="banner banner-warn" role="alert" style={{ marginTop: 10, marginBottom: 0 }}>
            {strings.voicePermissionDeniedBanner}
          </div>
        )}

        {localPreviewUrl && !isRecording && (
          <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <audio controls src={localPreviewUrl} aria-label={strings.voicePreviewAriaLabel} />
            <button type="button" className="btn" onClick={handleClearPreview}>
              {strings.voiceDeletePreviewButton}
            </button>
          </div>
        )}
      </div>
    );
  }
);

VoiceRecorder.displayName = 'VoiceRecorder';
