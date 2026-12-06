import { useEffect, useState } from 'react';
import type { LanguageCode } from '../../shared/schemas.js';

export function findVoiceForLanguage(
  voices: readonly SpeechSynthesisVoice[],
  targetLang: LanguageCode
): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;
  const exact = targetLang.toLowerCase();
  const base = exact.split('-')[0];

  const exactMatch = voices.find((v) => v.lang.toLowerCase() === exact);
  if (exactMatch) return exactMatch;

  // Match same base language (e.g. en-US for en-IN); never fall back across unrelated languages (hi/bn -> en)
  const baseMatch = voices.find(
    (v) => v.lang.toLowerCase() === base || v.lang.toLowerCase().startsWith(`${base}-`)
  );
  return baseMatch ?? null;
}

function readVoicesSync(enabled: boolean): SpeechSynthesisVoice[] {
  if (
    !enabled ||
    typeof window === 'undefined' ||
    !('speechSynthesis' in window) ||
    typeof window.speechSynthesis.getVoices !== 'function'
  ) {
    return [];
  }
  return window.speechSynthesis.getVoices();
}

export function useSpeechVoiceAvailability(
  selectedLanguage: LanguageCode,
  enabled: boolean
): { hasVoice: boolean; voice: SpeechSynthesisVoice | null } {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => readVoicesSync(enabled));

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setVoices([]);
      return;
    }

    const synth = window.speechSynthesis;
    const refresh = () => {
      if (typeof synth.getVoices === 'function') {
        setVoices(synth.getVoices());
      }
    };

    refresh();
    if ('onvoiceschanged' in synth) {
      synth.addEventListener?.('voiceschanged', refresh);
      return () => {
        synth.removeEventListener?.('voiceschanged', refresh);
      };
    }
    return undefined;
  }, [enabled]);

  if (!enabled) {
    return { hasVoice: false, voice: null };
  }
  const voice = findVoiceForLanguage(voices, selectedLanguage);
  return { hasVoice: voice !== null, voice };
}

export function speakPlainText(
  text: string,
  lang: LanguageCode,
  voice: SpeechSynthesisVoice | null,
  onEnd?: () => void
): boolean {
  if (
    typeof window === 'undefined' ||
    !('speechSynthesis' in window) ||
    typeof SpeechSynthesisUtterance === 'undefined' ||
    !voice
  ) {
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voice.lang || lang;
    utterance.voice = voice;
    if (onEnd) {
      utterance.onend = onEnd;
      utterance.onerror = onEnd;
    }
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function pauseSpeaking(): boolean {
  if (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.speechSynthesis.pause === 'function'
  ) {
    window.speechSynthesis.pause();
    return true;
  }
  return false;
}

export function resumeSpeaking(): boolean {
  if (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.speechSynthesis.resume === 'function'
  ) {
    window.speechSynthesis.resume();
    return true;
  }
  return false;
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}
