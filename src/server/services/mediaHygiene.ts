import sharp from 'sharp';
import type { AttachmentKind } from '../../shared/schemas.js';

export type SupportedCleanMime =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'application/pdf'
  | 'audio/webm'
  | 'audio/mp4'
  | 'audio/wav'
  | 'audio/ogg'
  | 'audio/mpeg';

export interface MediaValidationLimits {
  maxImageBytes: number;
  maxPdfBytes: number;
  maxAudioBytes?: number;
  maxBase64RequestBytes: number;
}

export interface SanitizedAttachmentPayload {
  kind: AttachmentKind;
  mime: SupportedCleanMime;
  /** Exact MIME sent to Gemini (preserves codecs like audio/webm;codecs=opus if valid) */
  geminiMime: string;
  cleanBase64: string;
  rawSize: number;
  sanitizedSize: number;
  base64Bytes: number;
}

const AUDIO_MIMES = new Set<SupportedCleanMime>([
  'audio/webm',
  'audio/mp4',
  'audio/wav',
  'audio/ogg',
  'audio/mpeg',
]);

/**
 * Inspects file magic bytes independently of user-supplied filename or Content-Type.
 */
export function detectMagicMime(buf: Buffer): SupportedCleanMime | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  // Audio magic bytes
  // WebM / Matroska EBML header: 1A 45 DF A3
  if (
    buf.length >= 4 &&
    buf[0] === 0x1a &&
    buf[1] === 0x45 &&
    buf[2] === 0xdf &&
    buf[3] === 0xa3
  ) {
    return 'audio/webm';
  }
  // WAV: RIFF....WAVE
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    return 'audio/wav';
  }
  // MP4 / M4A: ....ftyp at bytes 4..7
  if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    return 'audio/mp4';
  }
  // Ogg: OggS
  if (buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === 'OggS') {
    return 'audio/ogg';
  }
  // MP3: ID3 tag or MPEG audio frame sync (FF FB / FF F3 / FF F2)
  if (
    (buf.length >= 3 && buf.subarray(0, 3).toString('ascii') === 'ID3') ||
    (buf.length >= 2 &&
      buf[0] === 0xff &&
      (buf[1] === 0xfb || buf[1] === 0xf3 || buf[1] === 0xf2))
  ) {
    return 'audio/mpeg';
  }
  return null;
}

function baseMimeType(mime: string): string {
  return mime.split(';')[0].trim().toLowerCase();
}

export async function sanitizeAttachment(
  rawBuffer: Buffer,
  declaredMime: string,
  limits: MediaValidationLimits
): Promise<SanitizedAttachmentPayload> {
  const detectedMime = detectMagicMime(rawBuffer);
  if (!detectedMime) {
    throw new Error(
      'UNSUPPORTED_OR_SPOOFED_FILE: File magic bytes do not match JPEG, PNG, WebP, PDF, or supported audio.'
    );
  }

  const normalizedDeclared = baseMimeType(declaredMime);
  if (normalizedDeclared && normalizedDeclared !== detectedMime) {
    const isJpgAlias = normalizedDeclared === 'image/jpg' && detectedMime === 'image/jpeg';
    const isMp4Alias =
      (normalizedDeclared === 'audio/x-m4a' ||
        normalizedDeclared === 'audio/m4a' ||
        normalizedDeclared === 'video/mp4') &&
      detectedMime === 'audio/mp4';
    const isWavAlias =
      (normalizedDeclared === 'audio/x-wav' || normalizedDeclared === 'audio/wave') &&
      detectedMime === 'audio/wav';
    const isMp3Alias = normalizedDeclared === 'audio/mp3' && detectedMime === 'audio/mpeg';
    if (!isJpgAlias && !isMp4Alias && !isWavAlias && !isMp3Alias) {
      throw new Error(
        `MIME_MISMATCH: Declared MIME "${declaredMime}" does not match file signature "${detectedMime}".`
      );
    }
  }

  if (AUDIO_MIMES.has(detectedMime)) {
    const maxAudio = limits.maxAudioBytes ?? 15 * 1024 * 1024;
    if (rawBuffer.byteLength > maxAudio) {
      throw new Error(
        `AUDIO_TOO_LARGE: Audio exceeds ${Math.round(maxAudio / (1024 * 1024))} MB limit.`
      );
    }
    const cleanBase64 = rawBuffer.toString('base64');
    const base64Bytes = Buffer.byteLength(cleanBase64, 'utf8');
    if (base64Bytes >= limits.maxBase64RequestBytes) {
      throw new Error(
        `PAYLOAD_EXCEEDS_INLINE_CAP: Encoded audio exceeds ${Math.round(
          limits.maxBase64RequestBytes / (1024 * 1024)
        )} MB per-request cap.`
      );
    }
    const trimmedDeclared = declaredMime.trim().toLowerCase();
    const geminiMime =
      trimmedDeclared.startsWith('audio/webm') || trimmedDeclared.startsWith('audio/mp4')
        ? trimmedDeclared
        : detectedMime;

    return {
      kind: 'VOICE',
      mime: detectedMime,
      geminiMime,
      cleanBase64,
      rawSize: rawBuffer.byteLength,
      sanitizedSize: rawBuffer.byteLength,
      base64Bytes,
    };
  }

  if (detectedMime === 'application/pdf') {
    if (rawBuffer.byteLength > limits.maxPdfBytes) {
      throw new Error(
        `PDF_TOO_LARGE: PDF exceeds ${Math.round(limits.maxPdfBytes / (1024 * 1024))} MB limit.`
      );
    }
    const cleanBase64 = rawBuffer.toString('base64');
    const base64Bytes = Buffer.byteLength(cleanBase64, 'utf8');
    if (base64Bytes >= limits.maxBase64RequestBytes) {
      throw new Error(
        `PAYLOAD_EXCEEDS_INLINE_CAP: Encoded PDF exceeds ${Math.round(
          limits.maxBase64RequestBytes / (1024 * 1024)
        )} MB per-request cap.`
      );
    }
    return {
      kind: 'PDF',
      mime: 'application/pdf',
      geminiMime: 'application/pdf',
      cleanBase64,
      rawSize: rawBuffer.byteLength,
      sanitizedSize: rawBuffer.byteLength,
      base64Bytes,
    };
  }

  if (rawBuffer.byteLength > limits.maxImageBytes) {
    throw new Error(
      `IMAGE_TOO_LARGE: Image exceeds ${Math.round(limits.maxImageBytes / (1024 * 1024))} MB limit.`
    );
  }

  // Mandatory server-side EXIF/metadata stripping & max-2048px safe resize
  let pipeline = sharp(rawBuffer, { failOn: 'error' })
    .rotate()
    .resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true });

  let strippedBuf: Buffer;
  if (detectedMime === 'image/jpeg') {
    strippedBuf = await pipeline.jpeg({ quality: 88 }).toBuffer();
  } else if (detectedMime === 'image/png') {
    strippedBuf = await pipeline.png().toBuffer();
  } else {
    strippedBuf = await pipeline.webp({ quality: 88 }).toBuffer();
  }

  const cleanBase64 = strippedBuf.toString('base64');
  const base64Bytes = Buffer.byteLength(cleanBase64, 'utf8');
  if (base64Bytes >= limits.maxBase64RequestBytes) {
    throw new Error(
      `PAYLOAD_EXCEEDS_INLINE_CAP: Encoded image exceeds ${Math.round(
        limits.maxBase64RequestBytes / (1024 * 1024)
      )} MB per-request cap.`
    );
  }

  return {
    kind: 'IMAGE',
    mime: detectedMime,
    geminiMime: detectedMime,
    cleanBase64,
    rawSize: rawBuffer.byteLength,
    sanitizedSize: strippedBuf.byteLength,
    base64Bytes,
  };
}
