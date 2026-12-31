import React, { useEffect, useState } from 'react';
import { Film, Save } from 'lucide-react';
import { studioApi } from '../lib/api';
import { ProviderCredentialsSettings } from './ProviderCredentialsSettings';
import type { AutomationSettings } from '../types';

interface AutomationViewProps {
  token: string;
  settings: AutomationSettings;
  onSettingsChanged: (next: AutomationSettings) => void;
}

export function AutomationView({ token, settings, onSettingsChanged }: AutomationViewProps) {
  const [form, setForm] = useState<AutomationSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setError(null);
    try {
      const updated = await studioApi.saveSettings(token, form);
      onSettingsChanged(updated);
      setForm(updated);
      setSavedMsg('Otomasyon ayarları SQLite veritabanına kaydedildi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ayarlar kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-4xl space-y-8">
    <form onSubmit={handleSubmit} className="space-y-8 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-white">Otomasyon ve Kredi Ayarları</h1>
          <a href="#api-anahtarlari" className="inline-block text-xs font-medium text-amber-300 hover:underline">API Anahtarlarına Git</a>
          <p className="text-sm text-slate-400">
            Günlük üretim adedi, Türkiye saati yayın takvimi, Google Flow kredi sınırı ve video/ses
            model seçimleri.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#0B0E14] text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Kaydediliyor...' : 'Ayarları Kaydet'}</span>
        </button>
      </div>

      {savedMsg && (
        <div className="p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
          {savedMsg}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Ana Anahtar & Zamanlayıcı */}
      <section className="p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-6">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/[0.06]">
          <div>
            <h2 className="text-base font-semibold text-white">Günlük Üretim Planı</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Bu ayarlar stüdyodaki yerel üretim planına kaydedilir. Windows zamanlayıcısı ayrı kurulur.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setForm((f) => ({ ...f, automationEnabled: !f.automationEnabled }))}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              form.automationEnabled
                ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
                : 'bg-white/[0.06] border border-white/[0.1] text-slate-300'
            }`}
          >
            {form.automationEnabled ? 'Plan etkin' : 'Plan duraklatıldı'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs text-slate-300 block">Günlük Video Sayısı</label>
            <input
              type="number"
              min={1}
              max={6}
              value={form.dailyVideoTarget}
              onChange={(e) => setForm((f) => ({ ...f, dailyVideoTarget: Number(e.target.value) }))}
              className="w-full px-3.5 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm font-mono tabular-nums text-white"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-slate-300 block">1. Video Saati (TSİ)</label>
            <input
              type="time"
              value={form.publishSlot1}
              onChange={(e) => setForm((f) => ({ ...f, publishSlot1: e.target.value }))}
              className="w-full px-3.5 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm font-mono tabular-nums text-white"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-slate-300 block">2. Video Saati (TSİ)</label>
            <input
              type="time"
              value={form.publishSlot2}
              onChange={(e) => setForm((f) => ({ ...f, publishSlot2: e.target.value }))}
              className="w-full px-3.5 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm font-mono tabular-nums text-white"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-slate-300 block">Varsayılan Süre (dk)</label>
            <select
              value={form.defaultDurationMin}
              onChange={(e) => setForm((f) => ({ ...f, defaultDurationMin: Number(e.target.value) }))}
              className="w-full px-3 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm font-mono text-white"
            >
              <option value={2}>2 dk (Varsayılan Shorts)</option>
              <option value={3}>3 dk (Uzun Shorts)</option>
              <option value={5}>5 dk (YouTube Normal)</option>
              <option value={10}>10 dk (Uzun Bölüm)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs text-slate-300 block">Yayın Onay Politikası</label>
            <select
              value={form.publishMode}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  publishMode: e.target.value as AutomationSettings['publishMode'],
                }))
              }
              className="w-full px-3 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white"
            >
              <option value="manual_approval">Manuel Onaylı Yayın (Önerilen — İlk Testler İçin)</option>
              <option value="auto_when_verified">Harici yayın işçisi için otomatik yayın tercihi</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-slate-300 block">Başarısız Paylaşım Yeniden Deneme Sınırı</label>
            <input
              type="number"
              min={1}
              max={5}
              value={form.autoRetryLimit}
              onChange={(e) => setForm((f) => ({ ...f, autoRetryLimit: Number(e.target.value) }))}
              className="w-full px-3.5 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm font-mono tabular-nums text-white"
            />
          </div>
        </div>
      </section>

      {/* Üretim Profili & Kredi Kontrolü */}
      <section className="p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-5">
        <div>
          <h2 className="text-base font-semibold text-white">Üretim Profili ve Google Flow Kredi Limiti</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            1.020 başlangıç kredinizi en verimli şekilde korumak için günlük kredi tavanı belirleyin.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(
            [
              {
                id: 'free_local',
                title: 'A · %100 Ücretsiz Yerel',
                desc: 'ComfyUI (LTX-Video / Wan 2.1) + FFmpeg + Piper TTS. $0 maliyet.',
              },
              {
                id: 'google_ai_pro_hybrid',
                title: 'B · Yerel Ücretsiz Video + ElevenLabs (Önerilen)',
                desc: 'Hareketli sahneler yerel ComfyUI ($0) + ElevenLabs Türkçe ses ($22/ay Creator).',
              },
              {
                id: 'premium_api',
                title: 'C · Tam Bulut API (GPU Yok)',
                desc: 'Bulut video API (Veo) + ElevenLabs ses. Ekran kartı gerektirmez.',
              },
            ] as const
          ).map((p) => {
            const active = form.productionProfile === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setForm((f) => ({ ...f, productionProfile: p.id }))}
                className={`text-left p-4 rounded-xl border transition-colors space-y-1.5 ${
                  active
                    ? 'bg-amber-500/10 border-amber-500/50 text-white'
                    : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:border-white/20'
                }`}
              >
                <div className="text-xs font-semibold">{p.title}</div>
                <p className="text-[11px] text-slate-400 leading-relaxed">{p.desc}</p>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs text-slate-300 block">Mevcut Flow Kredi Bakiyesi (Manuel Senkron)</label>
            <input
              type="number"
              min={0}
              value={form.flowCreditBalance}
              onChange={(e) => setForm((f) => ({ ...f, flowCreditBalance: Number(e.target.value) }))}
              className="w-full px-3.5 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm font-mono tabular-nums text-white"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-slate-300 block">Maksimum Günlük Flow Kredi Tüketimi</label>
            <input
              type="number"
              min={0}
              max={500}
              value={form.maxDailyFlowCredits}
              onChange={(e) => setForm((f) => ({ ...f, maxDailyFlowCredits: Number(e.target.value) }))}
              className="w-full px-3.5 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm font-mono tabular-nums text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs text-slate-300 block">Video Üretim Modeli</label>
            <select
              value={form.videoModel}
              onChange={(e) => setForm((f) => ({ ...f, videoModel: e.target.value }))}
              className="w-full px-3 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white"
            >
              <option value="Yerel görsel hikâye (Ken Burns)">Yerel görsel hikâye (Ken Burns)</option>
              <option value="Yalnızca Yerel ComfyUI (LTX-Video 2B / Wan 2.1 1.3B — $0 Hareketli Video)">
                Yalnızca Yerel ComfyUI (LTX-Video 2B / Wan 2.1 1.3B — $0 Hareketli Video)
              </option>
              <option value="Hibrit: Flow Veo 3.1 Lite (Hero) + Yerel ComfyUI Wan2.1 / LTX">
                Hibrit: Flow Veo 3.1 Lite (Hero) + Yerel ComfyUI Wan2.1 / LTX
              </option>
              <option value="GPU Yok Modu: Flow Veo 3.1 Lite + FFmpeg Paralaks">
                GPU Yok Modu: Flow Veo 3.1 Lite + FFmpeg Paralaks
              </option>
              <option value="Premium API: Vertex AI Veo 3.1 Lite">
                Premium API: Vertex AI Veo 3.1 Lite
              </option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-slate-300 block">Türkçe Seslendirme Motoru</label>
            <select
              value={form.ttsEngine}
              onChange={(e) => setForm((f) => ({ ...f, ttsEngine: e.target.value }))}
              className="w-full px-3 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white"
            >
              <option value="EMA Lightning (Yerel Türkçe)">EMA Lightning (Yerel Türkçe)</option>
              <option value="ElevenLabs Multilingual v2 (Ana) + Gemini 3.8 TTS (Canlı Yedek)">
                ElevenLabs Multilingual v2 (Ana) + Gemini 3.8 TTS (Canlı Yedek)
              </option>
              <option value="Gemini 3.8 Flash TTS (Canlı) + Yerel Edge-TTS / Piper">
                Gemini 3.8 Flash TTS (Canlı) + Yerel Edge-TTS / Piper
              </option>
              <option value="Yalnızca Çevrimdışı Açık Kaynak Piper TTS (tr_TR)">
                Yalnızca Çevrimdışı Açık Kaynak Piper TTS (tr_TR)
              </option>
            </select>
          </div>
        </div>

        {/* Sinematik Motion (High-Motion) Video Pipeline Ayarı */}
        <div className="pt-4 border-t border-white/[0.06] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Film className="w-4 h-4 text-amber-400 shrink-0" />
                <h3 className="text-sm font-semibold text-white">
                  Sinematik Motion (High-Motion Video Pipeline)
                </h3>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Aktif edildiğinde Fal.ai ve Replicate video üretim motorlarına varsayılan düşük kare hızı
                (16 FPS) yerine yüksek hareketli <span className="font-mono text-slate-200">high-motion</span>{' '}
                parametreleri gönderilir.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(form.cinematicMotion)}
              onClick={() => setForm((f) => ({ ...f, cinematicMotion: !f.cinematicMotion }))}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                form.cinematicMotion
                  ? 'bg-amber-500/20 border border-amber-500/50 text-amber-200'
                  : 'bg-white/[0.06] border border-white/[0.1] text-slate-300 hover:border-white/20'
              }`}
            >
              {form.cinematicMotion ? 'Sinematik Motion: Aktif (High-Motion)' : 'Sinematik Motion: Kapalı (Standart 16 FPS)'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
            <div className="p-3 rounded-lg bg-[#0B0E14] border border-white/[0.06] space-y-1">
              <div className="font-semibold text-slate-200">Fal.ai (Wan 2.1 / LTX-Video)</div>
              <div className="font-mono text-slate-400">
                {form.cinematicMotion
                  ? 'frames_per_second: 24 · num_frames: 100–121 · shift: 7.0 · steps: 32–36 · 720p'
                  : 'frames_per_second: 16 · num_frames: 81 · shift: 4.0 · steps: 24 · 480p'}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#0B0E14] border border-white/[0.06] space-y-1">
              <div className="font-semibold text-slate-200">Replicate (WaveSpeed Wan 2.1)</div>
              <div className="font-mono text-slate-400">
                {form.cinematicMotion
                  ? 'frames_per_second: 24 · num_frames: 100 · sample_shift: 7 · sample_steps: 32 · fast_mode: Off'
                  : 'frames_per_second: 16 · num_frames: 81 · sample_shift: 3 · sample_steps: 24 · fast_mode: Balanced'}
              </div>
            </div>
          </div>
        </div>
      </section>
    </form>
    <ProviderCredentialsSettings token={token} />
    </div>
  );
}
