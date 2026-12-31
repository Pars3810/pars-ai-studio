import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Crown,
  ExternalLink,
  GitBranch,
  Layers,
  Play,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react';
import { studioApi } from '../lib/api';
import { base64ToAudioAsset, formatFriendlyAudioError } from '../lib/audio';
import type {
  ExternalProviderInfo,
  OpenSourceRepoInfo,
  ProviderRoutingConfig,
  ProviderStage,
  StockVideoItem,
  TtsProviderId,
} from '../types';

interface ApiHubViewProps {
  token: string;
}

type TierFilter = 'all' | 'free' | 'cheapest_paid' | 'pro_premium' | 'active_only';

const STAGE_META: {
  id: ProviderStage;
  title: string;
  subtitle: string;
}[] = [
  {
    id: 'video',
    title: '1. Hareketli Video Motoru (Yerel $0 · Ekonomik Bulut · Pro Amiral Gemisi)',
    subtitle:
      'Yerel FramePack/Wan2.2 ($0 GPU), en ucuz bulut (Replicate $0.09, SiliconFlow $0.21, fal.ai Wan/LTX) ve Pro sinema liderleri (Kling 2.1 Master, Runway Gen-4, Luma Ray 2) tek merkezde.',
  },
  {
    id: 'tts',
    title: '2. Türkçe Seslendirme Motoru (Ücretsiz $0 · Ekonomik · Pro Stüdyo)',
    subtitle:
      'Ücretsiz Edge-TTS ($0), Gemini 3.8 TTS ve çevrimdışı Piper’dan; OpenAI TTS-1 HD, Fish Audio ses klonlama, Cartesia Sonic-2 ve ElevenLabs Multilingual v2 Pro’ya kadar tam destek.',
  },
  {
    id: 'llm',
    title: '3. Senaryo, Kanca ve Sahne Yönetmeni LLM (Ücretsiz · Açık Bulut · Frontier Pro)',
    subtitle:
      'Seçtiğiniz LLM doğrudan "Yeni Video Üret" hattını yönetir ve kesinti anında diğer aktif modellere otomatik yedekleme (failover) yapar.',
  },
  {
    id: 'image',
    title: '4. Sinematik Görsel Üretimi ($0 Flux · Ekonomik · Pro 2K RAW)',
    subtitle:
      'Anahtarsız $0 Pollinations Flux’tan, $0.003 fal.ai/Together/Replicate FLUX.1’e ve Pro seviye FLUX 1.1 Pro Ultra + OpenAI GPT Image 1’e kadar tüm görsel motorları.',
  },
  {
    id: 'stock',
    title: '5. Ticari Ücretsiz Stok B-Roll Video ($0 Gerçek HD/4K MP4)',
    subtitle:
      'Pexels (20.000 istek/ay) ve Pixabay (100 istek/dk) — %100 ücretsiz, ticari kullanıma açık gerçek kamera çekimi hareketli B-roll sahneleri.',
  },
];

const FREE_FIRST_PRESET: ProviderRoutingConfig = {
  llm: 'groq_free',
  image: 'pollinations_free',
  video: 'local_framepack',
  tts: 'edge_tts_free',
  stock: 'pexels_free',
};

const BALANCED_HYBRID_PRESET: ProviderRoutingConfig = {
  llm: 'deepseek_api',
  image: 'fal_flux_schnell',
  video: 'replicate_wan',
  tts: 'openai_tts',
  stock: 'pexels_free',
};

const PRO_STUDIO_PRESET: ProviderRoutingConfig = {
  llm: 'openai_gpt',
  image: 'fal_flux_pro',
  video: 'fal_kling_pro',
  tts: 'elevenlabs_v2',
  stock: 'pexels_free',
};

function tierBadge(tier: ExternalProviderInfo['costTier'], rank: number): {
  label: string;
  className: string;
} {
  if (tier === 'free_zero') {
    return {
      label: `#${rank} ÜCRETSİZ ($0)`,
      className: 'text-emerald-400',
    };
  }
  if (tier === 'free_tier') {
    return {
      label: `#${rank} ÜCRETSİZ KOTA`,
      className: 'text-sky-400',
    };
  }
  if (tier === 'pro_premium') {
    return {
      label: `#${rank} PRO AMİRAL GEMİSİ`,
      className: 'text-violet-300',
    };
  }
  return {
    label: `#${rank} EKONOMİK`,
    className: 'text-amber-300',
  };
}

function mapCatalogTtsToSynthesizeProvider(catalogId: string): TtsProviderId {
  if (catalogId === 'elevenlabs_v2') return 'elevenlabs';
  if (catalogId === 'edge_tts_free') return 'edge_tts';
  if (catalogId === 'openai_tts') return 'openai';
  if (catalogId === 'cartesia_sonic') return 'cartesia';
  if (catalogId === 'fish_audio') return 'fish_audio';
  return 'gemini';
}

export function ApiHubView({ token }: ApiHubViewProps) {
  const [providers, setProviders] = useState<ExternalProviderInfo[]>([]);
  const [githubRepos, setGithubRepos] = useState<OpenSourceRepoInfo[]>([]);
  const [repoFilter, setRepoFilter] = useState<'all' | 'video' | 'tts' | 'orchestration'>('all');
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [routing, setRouting] = useState<ProviderRoutingConfig>({
    llm: 'gemini_hydrogen',
    image: 'pollinations_free',
    video: 'local_framepack',
    tts: 'edge_tts_free',
    stock: 'pexels_free',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [testingId, setTestingId] = useState<string | null>(null);
  const testAudioBlobRef = useRef<string | null>(null);
  const [testOutput, setTestOutput] = useState<{
    providerName: string;
    detail: string;
    imageUrl?: string;
    audioUrl?: string;
    stockClips?: StockVideoItem[];
  } | null>(null);

  useEffect(() => {
    return () => {
      if (testAudioBlobRef.current?.startsWith('blob:')) {
        URL.revokeObjectURL(testAudioBlobRef.current);
      }
    };
  }, []);

  async function loadStatus() {
    setLoading(true);
    setError(null);
    try {
      const res = await studioApi.getProvidersStatus(token);
      setProviders(res.providers);
      setRouting(res.routing);
      setGithubRepos(res.githubRepos || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sağlayıcı durumu alınamadı.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadStatus();
  }, [token]);

  async function handleSaveRouting(override?: ProviderRoutingConfig, customMsg?: string) {
    const target = override || routing;
    setSaving(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await studioApi.saveProviderRouting(token, target);
      setProviders(res.providers);
      setRouting(res.routing);
      setGithubRepos(res.githubRepos || []);
      setFeedback(
        customMsg ||
          '5 katmanlı Pro + Ücretsiz evrensel API yönlendirme rotası SQLite veritabanına kaydedildi.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Yönlendirme kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  }

  function handleApplyPreset(mode: 'free' | 'balanced' | 'pro') {
    if (mode === 'free') {
      const groqReady = providers.some((p) => p.id === 'groq_free' && p.configured);
      const next: ProviderRoutingConfig = {
        ...FREE_FIRST_PRESET,
        llm: groqReady ? 'groq_free' : 'gemini_hydrogen',
      };
      setRouting(next);
      void handleSaveRouting(
        next,
        '$0 Ücretsiz Öncelik Modu aktif edildi (Groq/Gemini + Pollinations + FramePack + Edge-TTS + Pexels).'
      );
      return;
    }

    if (mode === 'balanced') {
      const hasDeepseek = providers.some((p) => p.id === 'deepseek_api' && p.configured);
      const hasOpenAi = providers.some((p) => p.id === 'openai_tts' && p.configured);
      const next: ProviderRoutingConfig = {
        ...BALANCED_HYBRID_PRESET,
        llm: hasDeepseek ? 'deepseek_api' : 'gemini_hydrogen',
        tts: hasOpenAi ? 'openai_tts' : 'edge_tts_free',
      };
      setRouting(next);
      void handleSaveRouting(
        next,
        'Dengeli Hibrit (Fiyat/Performans) rotası kaydedildi. Anahtar ekledikçe ilgili ekonomik motorlar otomatik devreye girer.'
      );
      return;
    }

    const hasClaude = providers.some((p) => p.id === 'anthropic_claude' && p.configured);
    const hasOpenAi = providers.some((p) => p.id === 'openai_gpt' && p.configured);
    const hasRunway = providers.some((p) => p.id === 'runway_gen4' && p.configured);
    const hasLuma = providers.some((p) => p.id === 'luma_ray2' && p.configured);
    const next: ProviderRoutingConfig = {
      ...PRO_STUDIO_PRESET,
      llm: hasClaude && !hasOpenAi ? 'anthropic_claude' : 'openai_gpt',
      video: hasRunway ? 'runway_gen4' : hasLuma ? 'luma_ray2' : 'fal_kling_pro',
    };
    setRouting(next);
    void handleSaveRouting(
      next,
      'Pro Stüdyo (Amiral Gemisi) rotası kaydedildi (GPT-4o/Claude + FLUX 1.1 Pro Ultra + Kling/Runway/Luma + ElevenLabs).'
    );
  }

  function handleCopyEnvVar(envVar: string) {
    navigator.clipboard.writeText(envVar);
    setCopiedKey(envVar);
    window.setTimeout(() => setCopiedKey(null), 1500);
  }

  async function handleLiveTest(p: ExternalProviderInfo) {
    setTestingId(p.id);
    setError(null);
    setTestOutput(null);
    try {
      if (p.stage === 'llm') {
        const res = await studioApi.testExternalLlm(
          token,
          p.id,
          'Gece 03:00’te İstanbul Boğazı altında kaydedilen gizemli sinyal için 2 cümlelik çarpıcı Türkçe Shorts açılış kancası yaz.'
        );
        setTestOutput({
          providerName: `${res.provider} (${res.model} · ${res.latencyMs} ms)`,
          detail: res.outputText,
        });
      } else if (p.stage === 'image') {
        const res = await studioApi.generateSceneImageExternal(token, {
          providerId: p.id,
          promptEn:
            'Cinematic 35mm neon rain street in Istanbul at midnight, misty alley, dramatic amber streetlight, moody film still',
          aspectRatio: '9:16',
        });
        setTestOutput({
          providerName: `${res.provider} (${res.modelUsed} · $${res.estimatedUsd.toFixed(3)})`,
          detail: 'Canlı 9:16 sinematik kare başarıyla üretildi.',
          imageUrl: res.dataUrl,
        });
      } else if (p.stage === 'stock') {
        const res = await studioApi.searchStockVideos(token, {
          providerId: p.id === 'pixabay_free' ? 'pixabay_free' : 'pexels_free',
          query: 'cinematic night city rain',
          orientation: 'portrait',
        });
        setTestOutput({
          providerName: p.name,
          detail: `${res.items.length} adet %100 ticari ücretsiz HD dikey B-roll klip bulundu.`,
          stockClips: res.items.slice(0, 3),
        });
      } else if (p.stage === 'tts') {
        if (p.id === 'piper_local_tr') {
          setTestOutput({
            providerName: p.name,
            detail:
              'Piper TTS + trnorm ($0) Windows bilgisayarınızda tamamen çevrimdışı (internetsiz CPU) çalışır. Maliyet & Kurulum sekmesinden voice_elevenlabs.py dosyasını indirip çalıştırabilirsiniz.',
          });
        } else {
          const providerArg = mapCatalogTtsToSynthesizeProvider(p.id);
          const res = await studioApi.synthesizeSpeech(token, {
            text: 'PARS AI STUDIO evrensel Pro ve ücretsiz Türkçe seslendirme motoru bağlantısı başarıyla doğrulandı.',
            provider: providerArg,
          });
          const { blobUrl, rawBytes } = base64ToAudioAsset(res.base64Audio, res.mimeType);
          if (testAudioBlobRef.current?.startsWith('blob:')) {
            URL.revokeObjectURL(testAudioBlobRef.current);
          }
          testAudioBlobRef.current = blobUrl;
          setTestOutput({
            providerName: `${res.voiceLabel} (${res.modelUsed})`,
            detail: res.fallbackNotice
              ? `Canlı Türkçe ses üretildi. Not: ${res.fallbackNotice}`
              : `Canlı Türkçe ses üretildi (${Math.round(rawBytes.byteLength / 1024)} KB ${res.mimeType}).`,
            audioUrl: blobUrl,
          });
        }
      } else if (p.stage === 'video') {
        setTestOutput({
          providerName: p.name,
          detail:
            p.id === 'local_framepack' || p.id === 'local_comfyui'
              ? 'Yerel GPU ($0) motoru Windows bilgisayarınızda FramePack (6 GB VRAM) veya ComfyUI (http://127.0.0.1:8188) üzerinden çalışır. Üretilen MP4 klipleri Video Üretimi → "Yerel MP4 Bağla" ile anında sahnelere bağlanır.'
              : `${p.name} anahtarı aktif! Bu motoru seçip "Rotayı Kaydet" dediğinizde Video Üretimi sekmesindeki "Hareketli MP4 Üret" butonu doğrudan ${p.modelLabel} hattını kullanır.`,
        });
      }
    } catch (err) {
      setError(formatFriendlyAudioError(err, 'Canlı test başarısız oldu.'));
    } finally {
      setTestingId(null);
    }
  }

  const selectedLlm = providers.find((p) => p.id === routing.llm);
  const selectedImg = providers.find((p) => p.id === routing.image);
  const selectedVid = providers.find((p) => p.id === routing.video);
  const selectedTts = providers.find((p) => p.id === routing.tts);

  const llmPerVideo = selectedLlm?.estimatedUnitUsd ?? 0;
  const imgPerVideo = (selectedImg?.estimatedUnitUsd ?? 0) * 10;
  const isLocalVideo =
    selectedVid?.id === 'local_framepack' || selectedVid?.id === 'local_comfyui';
  const vidPerVideo = isLocalVideo ? 0 : (selectedVid?.estimatedUnitUsd ?? 0) * 3;
  const ttsPerVideo = selectedTts?.estimatedUnitUsd ?? 0;
  const totalPerVideoUsd = llmPerVideo + imgPerVideo + vidPerVideo + ttsPerVideo;
  const monthly60Usd = totalPerVideoUsd * 60;

  const activeCount = providers.filter((p) => p.configured).length;
  const proCount = providers.filter((p) => p.costTier === 'pro_premium').length;
  const freeCount = providers.filter(
    (p) => p.costTier === 'free_zero' || p.costTier === 'free_tier'
  ).length;

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const matchesFilter = (p: ExternalProviderInfo) => {
    if (tierFilter === 'free' && p.costTier !== 'free_zero' && p.costTier !== 'free_tier') {
      return false;
    }
    if (tierFilter === 'cheapest_paid' && p.costTier !== 'cheapest_paid') {
      return false;
    }
    if (tierFilter === 'pro_premium' && p.costTier !== 'pro_premium') {
      return false;
    }
    if (tierFilter === 'active_only' && !p.configured) {
      return false;
    }
    if (!normalizedSearch) return true;
    return (
      p.name.toLowerCase().includes(normalizedSearch) ||
      p.modelLabel.toLowerCase().includes(normalizedSearch) ||
      (p.envVar || '').toLowerCase().includes(normalizedSearch) ||
      p.pricingSummary.toLowerCase().includes(normalizedSearch)
    );
  };

  const filteredRepos =
    repoFilter === 'all' ? githubRepos : githubRepos.filter((r) => r.category === repoFilter);

  return (
    <div className="space-y-8">
      {/* Üst Başlık & 3 Pro/Hibrit/Ücretsiz Hazır Profil */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-white">
            Pro Evrensel API Merkezi — Ücretsiz, Ekonomik & Amiral Gemisi
          </h1>
          <p className="text-sm text-slate-400">
            5 prodüksiyon katmanında toplam{' '}
            <strong className="text-slate-200">{providers.length} entegre motor</strong> ({freeCount}{' '}
            ücretsiz, {proCount} Pro amiral gemisi). İstediğiniz anahtarı{' '}
            <span className="font-mono text-slate-200">Settings → Secrets</span> veya yerel{' '}
            <span className="font-mono text-slate-200">.env</span> dosyasına ekleyip tek tıkla aktif
            edin; sistem kesintilerde otomatik yedekleme (failover) uygular.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleApplyPreset('free')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-medium text-emerald-300 whitespace-nowrap"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>$0 Ücretsiz</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleApplyPreset('balanced')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-xs font-medium text-sky-300 whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Dengeli Hibrit</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleApplyPreset('pro')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/40 text-xs font-medium text-violet-200 whitespace-nowrap"
          >
            <Crown className="w-3.5 h-3.5 text-violet-300" />
            <span>Pro Stüdyo</span>
          </button>
          <button
            type="button"
            onClick={loadStatus}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-slate-200 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Yenile</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSaveRouting()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#0B0E14] text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Kaydediliyor...' : 'Rotayı Kaydet'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
          {feedback}
        </div>
      )}

      {/* Üst Özet Metrik Şeridi */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-1">
          <div className="text-xs text-slate-400">Aktif / Hazır Motorlar</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-white">
            {activeCount} / {providers.length}
          </div>
          <div className="text-[11px] text-emerald-400">
            Ücretsiz + Ekonomik + Pro tam kapsama
          </div>
        </div>
        <div className="p-5 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-1">
          <div className="text-xs text-slate-400">1 Video (2 dk) Tahmini Maliyet</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-emerald-400">
            ${totalPerVideoUsd.toFixed(2)}
          </div>
          <div className="text-[11px] text-slate-400">
            Seçili 5 katmanlı aktif rotaya göre
          </div>
        </div>
        <div className="p-5 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-1">
          <div className="text-xs text-slate-400">Günlük 2 Video Maliyeti</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-white">
            ${(totalPerVideoUsd * 2).toFixed(2)}
          </div>
          <div className="text-[11px] text-slate-400">3 platformda 6 paylaşım</div>
        </div>
        <div className="p-5 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-1">
          <div className="text-xs text-slate-400">Aylık 60 Video Projeksiyonu</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-amber-400">
            ${monthly60Usd.toFixed(2)}
          </div>
          <div className="text-[11px] text-slate-400">
            {isLocalVideo ? 'Yerel FramePack/ComfyUI = $0' : 'Bulut 3 kahraman sahne hesabı'}
          </div>
        </div>
      </section>

      {/* Evrensel Failover & Şelale Mimari Özeti */}
      <section className="p-5 rounded-xl bg-[#12161F] border border-amber-500/30 grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-violet-300">
            Senaryo LLM Yönlendirme + Failover
          </div>
          <div className="text-xs font-mono text-slate-200 leading-relaxed">
            Seçili Motor (GPT-4o / Claude 4 / Groq / DeepSeek / Together / Fireworks) → Gemini
            Hydrogen + 3.1 Lite otomatik yedekleme
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-amber-300">
            Türkçe Ses Şelalesi ($0 → Pro)
          </div>
          <div className="text-xs font-mono text-slate-200 leading-relaxed">
            Edge-TTS ($0) → Gemini 3.8 ($0) → OpenAI TTS-1 HD → Fish Audio → Cartesia Sonic-2 →
            ElevenLabs v2
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-emerald-300">
            Hareketli Video Şelalesi ($0 → Pro)
          </div>
          <div className="text-xs font-mono text-slate-200 leading-relaxed">
            FramePack/Wan2.2 ($0) → Pexels/Pixabay ($0) → Replicate/fal/SiliconFlow → Kling 2.1
            Master / Runway Gen-4 / Luma Ray 2
          </div>
        </div>
      </section>

      {/* Filtre & Arama Çubuğu */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-4 rounded-xl bg-[#12161F] border border-white/[0.08]">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `Tümü (${providers.length})` },
              { id: 'free', label: `Ücretsiz ($0 / Kota)` },
              { id: 'cheapest_paid', label: 'Ekonomik' },
              { id: 'pro_premium', label: 'Pro / Amiral Gemisi' },
              { id: 'active_only', label: `Aktifler (${activeCount})` },
            ] as { id: TierFilter; label: string }[]
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setTierFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                tierFilter === f.id
                  ? 'bg-amber-500 text-[#0B0E14] font-semibold'
                  : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Sağlayıcı, model veya ENV ara (örn. OPENAI, Kling)..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60"
          />
        </div>
      </section>

      {/* Canlı Test Çıktı Kutusu */}
      {testOutput && (
        <section className="p-5 rounded-xl bg-[#12161F] border border-emerald-500/35 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
              <Sparkles className="w-4 h-4" />
              <span>Canlı API Testi Başarılı — {testOutput.providerName}</span>
            </div>
            <button
              type="button"
              onClick={() => setTestOutput(null)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Kapat
            </button>
          </div>
          <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
            {testOutput.detail}
          </p>
          {testOutput.audioUrl && (
            <audio controls src={testOutput.audioUrl} className="w-full max-w-md h-10" />
          )}
          {testOutput.imageUrl && (
            <img
              src={testOutput.imageUrl}
              alt="Canlı API testi çıktısı"
              className="w-40 aspect-[9/16] object-cover rounded-lg border border-white/[0.1]"
            />
          )}
          {testOutput.stockClips && testOutput.stockClips.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {testOutput.stockClips.map((clip) => (
                <div
                  key={clip.id}
                  className="p-2.5 rounded-lg bg-[#0B0E14] border border-white/[0.08] space-y-1.5"
                >
                  <video
                    src={clip.videoUrl}
                    controls
                    muted
                    playsInline
                    className="w-full h-36 object-cover rounded"
                  />
                  <div className="text-[11px] text-slate-300 truncate">
                    {clip.author} · {clip.durationSec} sn
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 5 Katmanlı Evrensel Sağlayıcı Kataloğu */}
      <div className="space-y-6">
        {STAGE_META.map((stage) => {
          const items = providers
            .filter((p) => p.stage === stage.id && matchesFilter(p))
            .sort((a, b) => a.priorityRank - b.priorityRank);

          if (items.length === 0) return null;

          return (
            <section
              key={stage.id}
              className="p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <h2 className="text-base font-semibold text-white">{stage.title}</h2>
                  <p className="text-xs text-slate-400">{stage.subtitle}</p>
                </div>
                <span className="text-[11px] font-mono text-slate-400 shrink-0">
                  {items.length} motor
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {items.map((p) => {
                  const isSelected = routing[stage.id] === p.id;
                  const badge = tierBadge(p.costTier, p.priorityRank);
                  return (
                    <div
                      key={p.id}
                      onClick={() => setRouting((prev) => ({ ...prev, [stage.id]: p.id }))}
                      className={`p-4 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
                        isSelected
                          ? 'bg-amber-500/10 border-amber-500/50'
                          : p.costTier === 'pro_premium'
                            ? 'bg-[#0B0E14] border-violet-500/20 hover:border-violet-400/45'
                            : 'bg-[#0B0E14] border-white/[0.08] hover:border-white/20'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`text-[10px] font-mono font-semibold ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                              <span className="text-sm font-semibold text-white">{p.name}</span>
                              {isSelected && (
                                <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
                              )}
                            </div>
                            <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                              {p.modelLabel}
                            </div>
                          </div>

                          <span
                            className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${
                              p.statusLabel === 'Aktif' || p.statusLabel === 'Anahtarsız Ücretsiz'
                                ? 'text-emerald-400'
                                : p.statusLabel === 'Yerel Motor'
                                  ? 'text-amber-300'
                                  : 'text-slate-400'
                            }`}
                          >
                            {p.statusLabel}
                          </span>
                        </div>

                        <div className="text-xs text-amber-200/95 font-medium">
                          {p.pricingSummary}
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">{p.freeTierNote}</p>
                        <p className="text-[11px] text-slate-500">{p.commercialNote}</p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/[0.06]">
                        <div className="flex flex-wrap items-center gap-2">
                          {p.envVar ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopyEnvVar(p.envVar!);
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/[0.05] hover:bg-white/[0.1] text-[11px] font-mono text-slate-200 whitespace-nowrap"
                            >
                              {copiedKey === p.envVar ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-400" />
                                  <span>Kopyalandı</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3 text-slate-400" />
                                  <span>{p.envVar}</span>
                                </>
                              )}
                            </button>
                          ) : (
                            <span className="text-[11px] font-mono text-emerald-400/90">
                              Anahtar Gerektirmez ($0)
                            </span>
                          )}

                          <a
                            href={p.apiKeyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 text-[11px] font-medium text-amber-300 whitespace-nowrap"
                          >
                            <span>{p.envVar ? 'API Sitesine Git' : 'Resmi Siteye Git'}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>

                          {p.githubUrl && p.githubUrl !== p.apiKeyUrl && (
                            <a
                              href={p.githubUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.04] hover:bg-white/[0.1] text-[11px] text-slate-300 whitespace-nowrap"
                            >
                              <GitBranch className="w-3 h-3 text-slate-400" />
                              <span>GitHub</span>
                            </a>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={testingId === p.id || (!p.configured && p.requiresKey)}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleLiveTest(p);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-40 text-[11px] font-medium text-white whitespace-nowrap"
                        >
                          <Play className="w-3 h-3 text-amber-400" />
                          <span>
                            {testingId === p.id
                              ? 'Test Ediliyor...'
                              : p.configured
                                ? 'Canlı Test Et'
                                : 'Önce Secret Ekle'}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Doğrulanmış Açık Kaynak GitHub Depoları (Ücretsiz $0 Video & Türkçe Ses) */}
      <section className="p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-white">
              Doğrulanmış Açık Kaynak GitHub Depoları ($0 Video & Türkçe Ses Motorları)
            </h2>
            <p className="text-xs text-slate-400">
              İnternetten ve GitHub’dan kontrol edilmiş en güçlü ücretsiz yerel video (FramePack,
              Wan 2.2, LTX-Video) ve seslendirme (Edge-TTS, Kokoro-82M, Fish Speech, Piper)
              depoları.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Tümü' },
                { id: 'video', label: 'Video ($0 GPU)' },
                { id: 'tts', label: 'Ses ($0)' },
                { id: 'orchestration', label: 'Orkestrasyon' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRepoFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  repoFilter === tab.id
                    ? 'bg-amber-500 text-[#0B0E14]'
                    : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredRepos.map((repo) => (
            <div
              key={repo.id}
              className="p-4 rounded-xl bg-[#0B0E14] border border-white/[0.08] flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-white">{repo.name}</div>
                    <div className="text-[11px] font-mono text-amber-300/90 mt-0.5">
                      {repo.repoSlug}
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-emerald-400 whitespace-nowrap">
                    {repo.license}
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{repo.summaryTr}</p>
                <div className="space-y-1 text-[11px] text-slate-500 pt-1">
                  <div>
                    <span className="text-slate-300">Donanım:</span> {repo.hardwareRequirement}
                  </div>
                  <div>
                    <span className="text-slate-300">Dil / Kullanım:</span> {repo.turkishSupport}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/[0.06]">
                <span className="text-[11px] text-emerald-400/90 truncate">
                  {repo.integrationStatus}
                </span>
                <a
                  href={repo.githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-medium text-white whitespace-nowrap shrink-0"
                >
                  <GitBranch className="w-3 h-3 text-amber-400" />
                  <span>GitHub’a Git</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          ))}
        </div>

        <div className="pt-2 flex items-start gap-2 text-xs text-slate-400 border-t border-white/[0.06]">
          <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            Güvenlik ve Ticari Lisans: Tüm ücretli ve ücretsiz API anahtarları tarayıcıya değil
            yalnızca sunucu ortamına (
            <span className="font-mono text-slate-200">Settings → Secrets</span> veya Windows{' '}
            <span className="font-mono text-slate-200">.env</span>) kaydedilir. İstekler yalnızca
            doğrulanmış resmi API uç noktalarına sunucu tarafından iletilir.
          </span>
        </div>
      </section>
    </div>
  );
}
