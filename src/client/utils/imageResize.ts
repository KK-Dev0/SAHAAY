export interface PreparedFile {
  id: string;
  kind: 'IMAGE' | 'PDF' | 'VOICE';
  filename: string;
  declaredMime: string;
  base64Data: string;
  sizeBytes: number;
  previewUrl: string | null;
  caption: string;
}

function readFileAsBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Resizes oversized images on a <canvas> (max 2048px edge) to save mobile bandwidth
 * and strip client EXIF early. Falls back to raw base64 in environments without canvas (e.g. jsdom).
 */
export async function prepareAttachmentForUpload(
  file: File,
  kind: 'IMAGE' | 'PDF' | 'VOICE',
  limits: {
    maxImageBytes: number;
    maxPdfBytes: number;
    maxAudioBytes?: number;
    maxBase64RequestBytes: number;
  }
): Promise<PreparedFile> {
  const id = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;

  if (kind === 'VOICE') {
    const maxAudio = limits.maxAudioBytes ?? 15 * 1024 * 1024;
    if (file.size > maxAudio) {
      throw new Error(`"${file.name}" exceeds the 15 MB audio clip limit.`);
    }
    const base64Data = await readFileAsBase64(file);
    if (base64Data.length >= limits.maxBase64RequestBytes) {
      throw new Error(`"${file.name}" exceeds the 18 MB encoded per-request limit.`);
    }
    const previewUrl =
      typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(file)
        : null;
    return {
      id,
      kind: 'VOICE',
      filename: file.name,
      declaredMime: file.type || 'audio/webm',
      base64Data,
      sizeBytes: file.size,
      previewUrl,
      caption: '',
    };
  }

  if (kind === 'PDF') {
    if (file.size > limits.maxPdfBytes) {
      throw new Error(`"${file.name}" exceeds the 20 MB PDF limit.`);
    }
    const base64Data = await readFileAsBase64(file);
    if (base64Data.length >= limits.maxBase64RequestBytes) {
      throw new Error(`"${file.name}" exceeds the 18 MB encoded per-request limit.`);
    }
    return {
      id,
      kind: 'PDF',
      filename: file.name,
      declaredMime: file.type || 'application/pdf',
      base64Data,
      sizeBytes: file.size,
      previewUrl: null,
      caption: '',
    };
  }

  if (file.size > limits.maxImageBytes) {
    throw new Error(`"${file.name}" exceeds the 10 MB image limit.`);
  }

  let base64Data = await readFileAsBase64(file);
  let outMime = file.type || 'image/jpeg';

  // Optional client-side <canvas> resize & EXIF strip when running in a real browser with createImageBitmap
  if (typeof createImageBitmap === 'function' && typeof document !== 'undefined') {
    try {
      const bmp = await createImageBitmap(file);
      const maxEdge = Math.max(bmp.width, bmp.height);
      if (maxEdge > 2048 || file.size > 2 * 1024 * 1024) {
        const scale = maxEdge > 2048 ? 2048 / maxEdge : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bmp.width * scale));
        canvas.height = Math.max(1, Math.round(bmp.height * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
          const targetMime = outMime === 'image/png' ? 'image/png' : 'image/jpeg';
          const blob = await new Promise<Blob | null>((res) =>
            canvas.toBlob(res, targetMime, 0.88)
          );
          if (blob) {
            base64Data = await readFileAsBase64(blob);
            outMime = targetMime;
          }
        }
      }
      bmp.close();
    } catch {
      // Fall back to original bytes; server sharp will still strip EXIF and resize
    }
  }

  if (base64Data.length >= limits.maxBase64RequestBytes) {
    throw new Error(`"${file.name}" exceeds the 18 MB encoded per-request limit.`);
  }

  const previewUrl =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(file)
      : null;

  return {
    id,
    kind: 'IMAGE',
    filename: file.name,
    declaredMime: outMime,
    base64Data,
    sizeBytes: file.size,
    previewUrl,
    caption: '',
  };
}
