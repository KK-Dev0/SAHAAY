import React, { useEffect, useState } from 'react';
import type { LanguageCode } from '../../shared/schemas.js';
import type { UiStrings } from '../../shared/i18n.js';
import {
  pauseSpeaking,
  resumeSpeaking,
  speakPlainText,
  stopSpeaking,
  useSpeechVoiceAvailability,
} from '../utils/speechVoices.js';

export interface ReadAloudControlsProps {
  text: string;
  language: LanguageCode;
  enabled: boolean;
  strings: UiStrings;
}

export const ReadAloudControls: React.FC<ReadAloudControlsProps> = ({
  text,
  language,
  enabled,
  strings,
}) => {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const { hasVoice, voice } = useSpeechVoiceAvailability(language, enabled);

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, [text, language]);

  if (!enabled) return null;
  if (!hasVoice) {
    return (
      <span className="limits-note" role="note">
        {strings.readAloudUnavailableNote}
      </span>
    );
  }

  const handlePlayOrStop = () => {
    if (isSpeaking) {
      stopSpeaking();
      setIsSpeaking(false);
      setIsPaused(false);
      return;
    }
    const started = speakPlainText(text, language, voice, () => {
      setIsSpeaking(false);
      setIsPaused(false);
    });
    setIsSpeaking(started);
    setIsPaused(false);
  };

  const handlePauseOrResume = () => {
    if (isPaused) {
      if (resumeSpeaking()) setIsPaused(false);
    } else {
      if (pauseSpeaking()) setIsPaused(true);
    }
  };

  return (
    <div className="intake-controls-row">
      <button type="button" className="btn" aria-pressed={isSpeaking} onClick={handlePlayOrStop}>
        {isSpeaking ? strings.stopReadingLabel : strings.readAloudLabel}
      </button>
      {isSpeaking && (
        <button type="button" className="btn" aria-pressed={isPaused} onClick={handlePauseOrResume}>
          {isPaused ? 'Resume' : 'Pause'}
        </button>
      )}
    </div>
  );
};
