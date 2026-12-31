import { useEffect, useState, type FormEvent } from 'react';
import { Download, Film } from 'lucide-react';

interface Props {
  token: string;
  narration: string;
  motionPrompt: string;
  imageUrl?: string;
  clipUrl?: string;
  readyClip?: Blob;
  onReady: (clip: Blob) => void;
}

const field = 'w-full rounded-lg border border-white/15 bg-[#0B0E14] px-3 py-2 text-sm text-slate-100';

export function LocalReelsPanel({ token, narration, motionPrompt, imageUrl, clipUrl, readyClip, onReady }: Props) {
  const [source, setSource] = useState<'image' | 'video'>(clipUrl ? 'video' : 'image');
  const [voice, setVoice] = useState('ema');
  const [file, setFile] = useState<File>();
  const [text, setText] = useState(narration);
  const [prompt, setPrompt] = useState(motionPrompt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  useEffect(() => {
    if (!readyClip) return;
    const url = URL.createObjectURL(readyClip);
    setResult(url);
    return () => URL.revokeObjectURL(url);
  }, [readyClip]);

  async function render(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const existing = source === 'image' ? imageUrl : clipUrl;
      const media = file ?? await (async () => {
        if (!existing) throw new Error('Bir kaynak dosya seçin.');
        const response = await fetch(existing);
        if (!response.ok) throw new Error('Sahnedeki medya okunamadı. Dosyayı seçerek tekrar deneyin.');
        return response.blob();
      })();
      if (media.size > 80 * 1024 * 1024) throw new Error('Kaynak dosya 80 MB sınırını aşıyor.');
      const response = await fetch('/api/reels/render', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/octet-stream',
          'X-Reels-Options': encodeURIComponent(JSON.stringify({ source, voice, text, prompt })),
        },
        body: media,
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => null);
        throw new Error(detail?.error || 'MP4 hazırlanamadı.');
      }
      const clip = await response.blob();
      onReady(clip);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'MP4 hazırlanamadı.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="rounded-xl border border-emerald-500/30 bg-[#0B0E14] p-4">
      <summary className="cursor-pointer text-sm font-semibold text-emerald-200">
        Altyazılı Reels / Shorts MP4
      </summary>
      <form onSubmit={render} className="mt-4 space-y-3">
        <fieldset disabled={busy} className="space-y-3 disabled:opacity-70">
          <label className="block space-y-1 text-xs text-slate-300">
            <span>Görüntü kaynağı</span>
            <select className={field} value={source} onChange={(event) => {
              setSource(event.target.value === 'video' ? 'video' : 'image');
              setFile(undefined);
            }}>
              <option value="image">SkyReels · Görselden hareket</option>
              <option value="video">Hazır hareketli klip</option>
            </select>
          </label>
          <label className="block space-y-1 text-xs text-slate-300">
            <span>{(source === 'image' ? imageUrl : clipUrl) ? 'Sahnedeki medyayı kullan veya dosya seç' : 'Kaynak dosyayı seç'}</span>
            <input key={source} className={field} type="file"
              accept={source === 'image' ? 'image/png,image/jpeg,image/webp' : 'video/*'}
              required={!(source === 'image' ? imageUrl : clipUrl)}
              onChange={(event) => setFile(event.target.files?.[0])} />
          </label>
          {source === 'image' && <label className="block space-y-1 text-xs text-slate-300">
            <span>Hareket tarifi</span>
            <textarea className={field} rows={2} required maxLength={1200} value={prompt}
              onChange={(event) => setPrompt(event.target.value)} />
          </label>}
          <label className="block space-y-1 text-xs text-slate-300">
            <span>Türkçe ses</span>
            <select className={field} value={voice} onChange={(event) => setVoice(event.target.value)}>
              <option value="ema">EMA Türkçe · Çevrimdışı</option>
              <option value="tolga">Windows Tolga · Çevrimdışı</option>
              <option value="emel">Emel Neural · İnternet gerekli</option>
            </select>
          </label>
          <label className="block space-y-1 text-xs text-slate-300">
            <span>Anlatım ve altyazı metni</span>
            <textarea className={field} rows={3} required maxLength={600} value={text}
              onChange={(event) => setText(event.target.value)} />
          </label>
          <p className="text-xs text-slate-300">{source === 'image'
            ? 'SkyReels kısa planlar üretir. Bu kaynak için tek kısa cümle kullan.'
            : 'Kendi çekimini, stok görüntüyü veya Flow’dan indirdiğin klibi kullan.'}</p>
          <button type="submit" className="inline-flex items-center gap-2 rounded-lg bg-emerald-300 px-4 py-2 text-sm font-semibold text-slate-950">
            <Film className="h-4 w-4" aria-hidden="true" /> {busy ? 'MP4 hazırlanıyor' : 'MP4 hazırla'}
          </button>
        </fieldset>
        <p role="status" className="text-xs text-slate-300">
          {busy ? 'Ses, görüntü ve altyazı hazırlanıyor. SkyReels birkaç dakika sürebilir.' : result ? '1080 × 1920 MP4 hazır.' : ''}
        </p>
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        {result && <div className="space-y-2">
          <video aria-label="Altyazılı MP4 önizlemesi" controls playsInline src={result} className="max-h-72 rounded-lg bg-black" />
          <a className="inline-flex items-center gap-2 text-sm text-emerald-200 underline" href={result} download="PARS-Reels.mp4">
            <Download className="h-4 w-4" aria-hidden="true" /> MP4 indir
          </a>
        </div>}
      </form>
    </details>
  );
}

