import React, { useEffect, useState } from 'react';
import { ExternalLink, KeyRound } from 'lucide-react';
import { studioApi } from '../lib/api';
import type { ProviderCredentialField, ProviderStage } from '../types';

const stageLabels: Record<ProviderStage, string> = {
  llm: 'Senaryo', image: 'Görsel', video: 'Video', tts: 'Seslendirme', stock: 'Stok medya',
};
const sourceLabels = { panel: 'Panelde kayıtlı', environment: 'Ortamdan yükleniyor', missing: 'Eklenmedi' };
const priority = ['GEMINI_API_KEY', 'POLLINATIONS_API_KEY', 'PIXABAY_API_KEY', 'ELEVENLABS_API_KEY'];
const socialLinks = [
  { label: 'YouTube · Google Cloud', url: 'https://console.cloud.google.com/apis/credentials' },
  { label: 'Instagram · Meta for Developers', url: 'https://developers.facebook.com/apps/' },
  { label: 'TikTok for Developers', url: 'https://developers.tiktok.com/apps/' },
];

export function ProviderCredentialsSettings({ token }: { token: string }) {
  const [fields, setFields] = useState<ProviderCredentialField[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    studioApi.getProviderCredentials(token).then((result) => {
      if (!active) return;
      const rank = (name: string) => priority.includes(name) ? priority.indexOf(name) : priority.length;
      setFields(result.sort((a, b) => rank(a.name) - rank(b.name) || a.label.localeCompare(b.label, 'tr')));
    }).catch((error) => {
      if (active) setNotice({ text: error.message, error: true });
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [token]);

  async function save(name: string, value: string | null) {
    setSaving(true);
    setNotice(null);
    try {
      const updated = await studioApi.saveProviderCredential(token, name, value);
      setFields((current) => current.map((field) => field.name === name ? updated : field));
      setEditing(null);
      setNotice({ text: value === null ? 'Paneldeki anahtar silindi.' : 'API anahtarı kaydedildi ve kullanıma alındı.', error: false });
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : 'Anahtar kaydedilemedi.', error: true });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section id="api-anahtarlari" className="scroll-mt-20 space-y-5 rounded-xl border border-white/[0.08] bg-[#12161F] p-5 sm:p-6">
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold text-white">
          <KeyRound className="h-4 w-4 text-amber-300" /> API Anahtarları
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Sağlayıcının sitesinden aldığınız anahtarı ekleyin. Panelde kaydedilen anahtar, ortam ayarının önüne geçer.
        </p>
      </div>
      {loading && <p role="status" className="text-sm text-slate-400">Sağlayıcılar yükleniyor…</p>}
      {notice && <p role={notice.error ? 'alert' : 'status'} className={notice.error ? 'text-sm text-red-300' : 'text-sm text-emerald-300'}>{notice.text}</p>}
      <ul className="divide-y divide-white/[0.08]">
        {fields.map((field) => (
          <li key={field.name} className="space-y-3 py-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-white">{field.label}</p>
                <p className="mt-0.5 text-xs text-slate-400">
                  {field.stages.map((stage) => stageLabels[stage]).join(' · ')} · {sourceLabels[field.source]}
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <a href={field.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-amber-300 hover:underline">
                  Anahtar sayfası <ExternalLink className="h-3 w-3" />
                </a>
                <button type="button" disabled={saving} onClick={() => { setEditing(field.name); setNotice(null); }}
                  className="rounded-md border border-white/15 px-2.5 py-1.5 text-slate-100 hover:bg-white/10 disabled:opacity-50">
                  {field.source === 'missing' ? 'Anahtar ekle' : 'Anahtarı değiştir'}
                </button>
              </div>
            </div>
            {editing === field.name && (
              <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => {
                event.preventDefault();
                void save(field.name, String(new FormData(event.currentTarget).get('credential')));
              }}>
                <input name="credential" type="password" autoComplete="new-password" required maxLength={2048}
                  aria-label={field.name} placeholder={field.name} disabled={saving}
                  className="min-w-48 flex-1 rounded-md border border-white/15 bg-[#0B0E14] px-3 py-2 text-sm text-white" />
                <button type="submit" disabled={saving} className="rounded-md bg-amber-400 px-3 py-2 text-xs font-semibold text-[#0B0E14] disabled:opacity-50">
                  {saving ? 'Kaydediliyor…' : 'Kaydet'}
                </button>
                {field.source === 'panel' && (
                  <button type="button" disabled={saving} onClick={() => void save(field.name, null)} className="px-2 py-2 text-xs text-red-300">
                    Panelden sil
                  </button>
                )}
                <button type="button" disabled={saving} onClick={() => setEditing(null)} className="px-2 py-2 text-xs text-slate-300">
                  İptal
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
      <div className="space-y-2 border-t border-white/[0.08] pt-4">
        <h3 className="text-sm font-medium text-white">Sosyal medya geliştirici portalları</h3>
        <p className="text-xs text-slate-400">Otomatik yayın hesabı bağlamak için ayrı bir OAuth entegrasyonu gerekir.</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-2">
          {socialLinks.map(({ label, url }) => (
            <li key={url}><a href={url} target="_blank" rel="noreferrer" className="text-xs text-amber-300 hover:underline">{label}</a></li>
          ))}
        </ul>
      </div>
    </section>
  );
}
