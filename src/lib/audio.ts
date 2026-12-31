// Pure browser audio helpers: convert base64 TTS payloads into lightweight Blob URLs
// and ArrayBuffers without relying on fragile multi-megabyte data: URIs.

const SILENT_WAV_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x26, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45,
  0x66, 0x6d, 0x74, 0x20, 0x10, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00,
  0x40, 0x1f, 0x00, 0x00, 0x80, 0x3e, 0x00, 0x00, 0x02, 0x00, 0x10, 0x00,
  0x64, 0x61, 0x74, 0x61, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00,
]);

let cachedSilentWavUrl: string | null = null;

export function getSilentWavBlobUrl(): string {
  if (!cachedSilentWavUrl) {
    cachedSilentWavUrl = URL.createObjectURL(
      new Blob([SILENT_WAV_BYTES], { type: 'audio/wav' })
    );
  }
  return cachedSilentWavUrl;
}

export async function joinDialogueClips(clips: Uint8Array[]) {
  const context = new AudioContext({ sampleRate: 48_000 });
  try {
    const decoded = await Promise.all(clips.map((clip) => context.decodeAudioData(clip.slice().buffer)));
    const gap = Math.round(context.sampleRate * 0.16);
    const length = decoded.reduce((sum, clip) => sum + clip.length, 0) + gap * (decoded.length - 1);
    const wav = new ArrayBuffer(44 + length * 2);
    const view = new DataView(wav);
    for (const [offset, label] of [[0, 'RIFF'], [8, 'WAVE'], [12, 'fmt '], [36, 'data']] as const) {
      for (let i = 0; i < label.length; i++) view.setUint8(offset + i, label.charCodeAt(i));
    }
    view.setUint32(4, wav.byteLength - 8, true);
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, context.sampleRate, true);
    view.setUint32(28, context.sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    view.setUint32(40, length * 2, true);
    let offset = 44;
    for (const clip of decoded) {
      for (const value of clip.getChannelData(0)) {
        view.setInt16(offset, Math.round(Math.max(-1, Math.min(1, value)) * 32767), true);
        offset += 2;
      }
      offset += gap * 2;
    }
    return URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
  } finally {
    await context.close();
  }
}

export function base64ToBytes(base64: string): Uint8Array {
  const cleaned = base64.includes(',')
    ? base64.slice(base64.indexOf(',') + 1)
    : base64;
  const binary = atob(cleaned.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToBlobUrl(bytes: Uint8Array, mimeType: string): string {
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy], { type: mimeType || 'audio/wav' });
  return URL.createObjectURL(blob);
}

export function base64ToAudioAsset(
  base64: string,
  mimeType: string
): { rawBytes: Uint8Array; blobUrl: string } {
  const rawBytes = base64ToBytes(base64);
  const blobUrl = bytesToBlobUrl(rawBytes, mimeType);
  return { rawBytes, blobUrl };
}

export function formatFriendlyAudioError(err: unknown, fallback: string): string {
  if (err instanceof DOMException && err.name === 'NotAllowedError') {
    return 'Tarayıcı otomatik ses başlatmayı engelledi. Ses hazırlandı; "Sesli Oynat" düğmesine bir kez daha tıklayın.';
  }
  const raw = err instanceof Error ? err.message : String(err || '');
  if (!raw) return fallback;
  if (/NotAllowedError|user didn't interact/i.test(raw)) {
    return 'Tarayıcı otomatik ses başlatmayı engelledi. Ses hazırlandı; "Sesli Oynat" düğmesine bir kez daha tıklayın.';
  }
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: { message?: string }; message?: string };
      const msg = parsed.error?.message || parsed.message;
      if (msg) return `Seslendirme hatası: ${msg}`;
    } catch {
      // fall through
    }
  }
  return raw;
}
