import { getCredentialSource, getProviderCredential } from './providerCredentials.ts';
import { isLocalSceneImageReady } from './localSceneImages.ts';
import { GoogleGenAI } from '@google/genai';
import { EdgeTTS } from '@travisvn/edge-tts';
import type {
  ExternalProviderInfo,
  OpenSourceRepoInfo,
  ProviderRoutingConfig,
  SceneBrollSuggestion,
  SceneItem,
  StockVideoItem,
  VideoOutputQuality,
  VideoProject,
} from '../src/types.ts';

// Öncelik: ÜCRETSİZ ($0) → Ücretsiz Kota → En Ucuz Ücretli
export const DEFAULT_PROVIDER_ROUTING: ProviderRoutingConfig = {
  llm: 'gemini_hydrogen',
  image: 'pollinations_free',
  video: 'local_framepack',
  tts: 'edge_tts_free',
  stock: 'pexels_free',
};

export const EDGE_TURKISH_VOICES = [
  {
    id: 'tr-TR-AhmetNeural',
    name: 'Ahmet (Ücretsiz Neural)',
    descriptionTr: 'Erkek · $0 Ücretsiz Sinematik Belgesel & Hikâye Anlatıcısı',
  },
  {
    id: 'tr-TR-EmelNeural',
    name: 'Emel (Ücretsiz Neural)',
    descriptionTr: 'Kadın · $0 Ücretsiz Doğal & Akıcı Türkçe Seslendirme',
  },
] as const;

export const VERIFIED_GITHUB_REPOS: OpenSourceRepoInfo[] = [
  {
    id: 'gh_framepack',
    category: 'video',
    name: 'FramePack (6 GB VRAM Uzun Video)',
    repoSlug: 'lllyasviel/FramePack',
    githubUrl: 'https://github.com/lllyasviel/FramePack',
    license: 'Apache 2.0',
    hardwareRequirement: '6–8 GB NVIDIA GPU (RTX 3060 / 4060)',
    turkishSupport: 'İngilizce görsel istemi (otomatik çevrilir)',
    summaryTr:
      'Girdi bağlamını sabit boyuta sıkıştırarak sadece 6 GB VRAM ile 60 saniyeye kadar kesintisiz, tutarlı hareketli video üretir.',
    integrationStatus: 'Windows Kitinde + Yerel $0 Öncelikli',
  },
  {
    id: 'gh_wan21',
    category: 'video',
    name: 'Wan 2.1 (Alibaba Açık Video Modeli)',
    repoSlug: 'Wan-Video/Wan2.1',
    githubUrl: 'https://github.com/Wan-Video/Wan2.1',
    license: 'Apache 2.0 (%100 Ticari)',
    hardwareRequirement: '8 GB VRAM (1.3B) · 24 GB VRAM (14B FP8)',
    turkishSupport: 'T2V & I2V · Görselden sinematik hareket',
    summaryTr:
      'Açık ağırlıklı en güçlü fizik ve insan hareketi kalitesi. 1.3B sürümü ev tipi RTX kartlarda yerel $0 çalışır.',
    integrationStatus: 'ComfyUI + Replicate / SiliconFlow / fal.ai Entegre',
  },
  {
    id: 'gh_ltx_video',
    category: 'video',
    name: 'LTX-Video / LTX-2 (Lightricks)',
    repoSlug: 'Lightricks/LTX-Video',
    githubUrl: 'https://github.com/Lightricks/LTX-Video',
    license: 'Açık Ağırlık (Ticari Kullanım Destekli)',
    hardwareRequirement: '8–12 GB VRAM (FP8 + CPU Offload)',
    turkishSupport: 'Çoklu sahne & hızlı sinematik kamera hareketi',
    summaryTr:
      'DiT mimarisi ve FP8 sıkıştırma sayesinde tüketici ekran kartlarında en hızlı gerçek zamanlıya yakın yerel video motoru.',
    integrationStatus: 'ComfyUI + fal.ai LTX Fast Entegre',
  },
  {
    id: 'gh_comfyui',
    category: 'orchestration',
    name: 'ComfyUI (Yerel GPU İş Akışı Motoru)',
    repoSlug: 'comfyanonymous/ComfyUI',
    githubUrl: 'https://github.com/comfyanonymous/ComfyUI',
    license: 'GPL-3.0 (Çıktılar Ticari Serbest)',
    hardwareRequirement: '8 GB+ VRAM (--lowvram ile RAM paylaşımı)',
    turkishSupport: 'HTTP API (127.0.0.1:8188) tam otomatik köprü',
    summaryTr:
      'FramePack, Wan2.1, LTX-Video ve FLUX düğümlerini tek yerel API üzerinden $0 maliyetle sıraya alıp MP4 üretir.',
    integrationStatus: 'local_video_comfyui.py ile Tam Entegre',
  },
  {
    id: 'gh_edge_tts',
    category: 'tts',
    name: 'Edge-TTS (Microsoft Neural $0)',
    repoSlug: 'rany2/edge-tts',
    githubUrl: 'https://github.com/rany2/edge-tts',
    license: 'LGPL-3.0 (API Anahtarsız)',
    hardwareRequirement: 'GPU Gerekmez (CPU / Sunucu / Windows)',
    turkishSupport: 'Doğrudan tr-TR-AhmetNeural & tr-TR-EmelNeural',
    summaryTr:
      'Hiçbir API anahtarı veya ücret gerektirmeden doğal Türkçe sinirsel seslendirme üretir. Sistemde #1 ücretsiz ses önceliğidir.',
    integrationStatus: 'Sunucuda + Windows Kitinde Canlı Entegre',
  },
  {
    id: 'gh_piper',
    category: 'tts',
    name: 'Piper TTS (Çevrimdışı Hızlı CPU)',
    repoSlug: 'rhasspy/piper',
    githubUrl: 'https://github.com/rhasspy/piper',
    license: 'MIT (%100 Ticari)',
    hardwareRequirement: 'Sadece CPU (İnternetsiz $0)',
    turkishSupport: 'Topluluk Türkçe ONNX modelleri (dfki / fahrettin)',
    summaryTr:
      'İnternet kesilse bile bilgisayar işlemcisinde saniyeler içinde sıfır maliyetle Türkçe ses üreten hafif ONNX motoru.',
    integrationStatus: 'Windows voice_elevenlabs.py Yedeğinde Entegre',
  },
  {
    id: 'gh_ahenk_trnorm',
    category: 'tts',
    name: 'Ahenk Türkçe TTS + trnorm',
    repoSlug: 'ozguradmin/ahenk-turkish-tts',
    githubUrl: 'https://github.com/ozguradmin/ahenk-turkish-tts',
    license: 'Açık Kaynak',
    hardwareRequirement: 'Sadece CPU (8.6M ultra hafif model)',
    turkishSupport: 'Türkçe sayı, tarih, TL, kısaltma normalleştirme (trnorm)',
    summaryTr:
      'Türkçe metinlerdeki sayıları, tarihleri ve kısaltmaları seslendirmeden önce doğal konuşma diline çevirir.',
    integrationStatus: 'Türkçe Metin Ön İşleme Kılavuzu Entegre',
  },
  {
    id: 'gh_turkish_tts',
    category: 'tts',
    name: 'Turkish-TTS (Özel Türkçe Fonetik)',
    repoSlug: 'Boran-Sert/Turkish-TTS',
    githubUrl: 'https://github.com/Boran-Sert/Turkish-TTS',
    license: 'Açık Kaynak',
    hardwareRequirement: 'NVIDIA GPU (Düşük Gecikmeli Akış)',
    turkishSupport: 'Türkçe ğ, ı, ç, ş ve ünlü uyumu özel eğitimi',
    summaryTr:
      'Çok dilli modellerin Türkçe telaffuz aksaklıklarını gidermek için doğrudan Türkçe fonetik üzerine eğitilmiş açık kaynak depo.',
    integrationStatus: 'Harici Yerel Sunucu Opsiyonu',
  },
  {
    id: 'gh_fish_speech',
    category: 'tts',
    name: 'Fish Speech (Ücretsiz Ses Klonlama)',
    repoSlug: 'fishaudio/fish-speech',
    githubUrl: 'https://github.com/fishaudio/fish-speech',
    license: 'Apache 2.0 / BSD',
    hardwareRequirement: '8–12 GB NVIDIA GPU',
    turkishSupport: 'Çok dilli sıfır-atış (zero-shot) Türkçe ses klonlama',
    summaryTr:
      'Kısa bir referans ses kaydıyla kendi dizi karakterlerinize sabit, ücretsiz ve doğal Türkçe ses klonlamanızı sağlar.',
    integrationStatus: 'Fish Audio API + Yerel Klonlama Entegre',
  },
  {
    id: 'gh_wan22',
    category: 'video',
    name: 'Wan 2.2 (Alibaba MoE Sinema Video)',
    repoSlug: 'Wan-Video/Wan2.2',
    githubUrl: 'https://github.com/Wan-Video/Wan2.2',
    license: 'Apache 2.0 (%100 Ticari)',
    hardwareRequirement: '12–24 GB VRAM (MoE 5B / A14B)',
    turkishSupport: 'Sinematik ışık, kamera kontrolü & yüksek hareket tutarlılığı',
    summaryTr:
      'Mixture-of-Experts (MoE) mimarisiyle sinematik ışık ve fizik kalitesini film seviyesine çıkaran en güncel açık ağırlıklı video modeli.',
    integrationStatus: 'ComfyUI + Bulut Sağlayıcılarla Uyumlu',
  },
  {
    id: 'gh_kokoro',
    category: 'tts',
    name: 'Kokoro-82M (Ultra Hafif Açık TTS)',
    repoSlug: 'hexgrad/kokoro',
    githubUrl: 'https://github.com/hexgrad/kokoro',
    license: 'Apache 2.0 (%100 Ticari)',
    hardwareRequirement: 'Sadece CPU veya 2 GB VRAM (Ultra Hızlı)',
    turkishSupport: 'Çok dilli hafif mimari · İngilizce/küresel kanallar için ideal',
    summaryTr:
      'Sadece 82M parametre ile gerçek zamanlıdan kat kat hızlı doğal ses üreten açık kaynak motor; uluslararası Shorts kanalları için $0 maliyet sunar.',
    integrationStatus: 'Yerel CPU / Uluslararası Kanal Opsiyonu',
  },
];

interface ProviderCatalogSeed {
  id: string;
  stage: ExternalProviderInfo['stage'];
  name: string;
  modelLabel: string;
  envVar: string | null;
  requiresKey: boolean;
  isLocalOnly?: boolean;
  costTier: ExternalProviderInfo['costTier'];
  priorityRank: number;
  pricingSummary: string;
  freeTierNote: string;
  commercialNote: string;
  estimatedUnitUsd: number;
  unitLabel: string;
  docsUrl: string;
  apiKeyUrl: string;
  githubUrl?: string;
  recommended?: boolean;
}

const CATALOG_SEEDS: ProviderCatalogSeed[] = [
  {
    id: 'local_sd', stage: 'image', name: 'Stable Diffusion (Yerel)', modelLabel: 'Stable Diffusion 1.5',
    envVar: null, requiresKey: false, isLocalOnly: true, costTier: 'free_zero', priorityRank: 0,
    pricingSummary: 'Yerel üretim · API ücreti yok',
    freeTierNote: 'Sahne isteminden yerelde görsel üretir.',
    commercialNote: 'Model kullanımı CreativeML Open RAIL-M lisansına tabidir.',
    estimatedUnitUsd: 0, unitLabel: 'görsel',
    docsUrl: 'https://github.com/leejet/stable-diffusion.cpp',
    apiKeyUrl: 'https://huggingface.co/stable-diffusion-v1-5/stable-diffusion-v1-5',
  },
  {
    id: 'ema_local', stage: 'tts', name: 'EMA Türkçe (Çevrimdışı)', modelLabel: 'EMA Lightning 1.1',
    envVar: null, requiresKey: false, isLocalOnly: true, costTier: 'free_zero', priorityRank: 0,
    pricingSummary: 'Yerel üretim · API ücreti yok',
    freeTierNote: 'Türkçe seslendirme ve ayarlanabilir anlatım hızı.',
    commercialNote: 'EMA Lightning lisansı Apache-2.0.',
    estimatedUnitUsd: 0, unitLabel: 'seslendirme',
    docsUrl: 'https://github.com/canberk7/ema-lightning', apiKeyUrl: 'https://pypi.org/project/ema-lightning/',
  },
  {
    id: 'ornith_local', stage: 'llm', name: 'Ornith 9B (Yerel)', modelLabel: 'Ornith 1.5 / 9B · Ollama',
    envVar: null, requiresKey: false, isLocalOnly: true, costTier: 'free_zero', priorityRank: 0,
    pricingSummary: 'Yerel çıkarım · API ücreti yok',
    freeTierNote: 'Ollama çalışmalı. Kurulu Ornith 1.5 9B modeli tercih edilir.',
    commercialNote: 'Ornith model lisansı MIT.', estimatedUnitUsd: 0, unitLabel: 'senaryo',
    docsUrl: 'https://github.com/ornith-ai/Ornith-1', apiKeyUrl: 'https://ollama.com/library/ornith:9b',
  },
  {
    id: 'ollama_local',
    stage: 'llm',
    name: 'Ollama (Yerel)',
    modelLabel: 'qwen3.5:4b',
    envVar: null,
    requiresKey: false,
    isLocalOnly: true,
    costTier: 'free_zero',
    priorityRank: 0,
    pricingSummary: 'Yerel çıkarım · API ücreti yok',
    freeTierNote: 'Ollama çalışmalı ve seçilen model bilgisayarda kurulu olmalı.',
    commercialNote: 'Kullanım koşulları kurulu modelin lisansına bağlıdır.',
    estimatedUnitUsd: 0,
    unitLabel: 'senaryo',
    docsUrl: 'https://docs.ollama.com/api/chat',
    apiKeyUrl: 'https://ollama.com/download',
  },
  // 1. Senaryo & Prompt LLM (Ücretsiz → Ekonomik → Pro Amiral Gemisi)
  {
    id: 'groq_free',
    stage: 'llm',
    name: 'Groq Cloud (Ücretsiz LPU)',
    modelLabel: 'llama-3.3-70b-versatile',
    envVar: 'GROQ_API_KEY',
    requiresKey: true,
    costTier: 'free_zero',
    priorityRank: 1,
    pricingSummary: '$0 (Kredi kartsız sürekli ücretsiz geliştirici katmanı)',
    freeTierNote: '~30 istek/dk, yüzlerce token/sn ultra hızlı LPU çıkarım.',
    commercialNote: 'Llama 3.3 açık ağırlık lisansı, ticari kullanıma uygun.',
    estimatedUnitUsd: 0.0,
    unitLabel: 'senaryo',
    docsUrl: 'https://console.groq.com/docs/quickstart',
    apiKeyUrl: 'https://console.groq.com/keys',
    recommended: true,
  },
  {
    id: 'gemini_hydrogen',
    stage: 'llm',
    name: 'Google Gemini (Dahili Ücretsiz Kota)',
    modelLabel: 'gemini-4-hydrogen (+ 3.1 Flash Lite otomatik yedek)',
    envVar: 'GEMINI_API_KEY',
    requiresKey: true,
    costTier: 'free_tier',
    priorityRank: 2,
    pricingSummary: '$0 Ücretsiz geliştirici katmanı + AI Pro uyumlu',
    freeTierNote: 'Gerçek zamanlı Google Arama doğrulaması, otomatik 503 yedekleme ve yapısal JSON senaryo.',
    commercialNote: 'Ticari içerik üretimine uygun.',
    estimatedUnitUsd: 0.0,
    unitLabel: 'senaryo',
    docsUrl: 'https://ai.google.dev/gemini-api/docs',
    apiKeyUrl: 'https://aistudio.google.com/apikey',
    recommended: true,
  },
  {
    id: 'openrouter_free',
    stage: 'llm',
    name: 'OpenRouter (:free Yönlendirici)',
    modelLabel: 'openrouter/free (Gemma / Nemotron / Qwen)',
    envVar: 'OPENROUTER_API_KEY',
    requiresKey: true,
    costTier: 'free_zero',
    priorityRank: 3,
    pricingSummary: '$0 / token (:free modeller)',
    freeTierNote: '20 istek/dk · 50 istek/gün ücretsiz (tek seferlik $10 bakiye ile 1.000 istek/gün).',
    commercialNote: 'Tek OpenAI uyumlu API altında yüzlerce ücretsiz ve ücretli model.',
    estimatedUnitUsd: 0.0,
    unitLabel: 'senaryo',
    docsUrl: 'https://openrouter.ai/docs/quickstart',
    apiKeyUrl: 'https://openrouter.ai/settings/keys',
  },
  {
    id: 'deepseek_api',
    stage: 'llm',
    name: 'DeepSeek API (En Ucuz Ücretli LLM)',
    modelLabel: 'deepseek-chat (V3 · Cache & Off-Peak)',
    envVar: 'DEEPSEEK_API_KEY',
    requiresKey: true,
    costTier: 'cheapest_paid',
    priorityRank: 4,
    pricingSummary: '~$0.15 / 1M giriş, ~$0.60 / 1M çıkış (<$0.003/senaryo)',
    freeTierNote: 'Uzun 10–15 dk bölümler için piyasadaki en agresif fiyat/kalite oranı.',
    commercialNote: 'Ticari ölçekte düşük maliyetli senaryo motoru.',
    estimatedUnitUsd: 0.003,
    unitLabel: 'senaryo',
    docsUrl: 'https://api-docs.deepseek.com/',
    apiKeyUrl: 'https://platform.deepseek.com/api_keys',
    githubUrl: 'https://github.com/deepseek-ai/DeepSeek-V3',
  },
  {
    id: 'together_ai',
    stage: 'llm',
    name: 'Together AI (Açık Model Bulutu)',
    modelLabel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    envVar: 'TOGETHER_API_KEY',
    requiresKey: true,
    costTier: 'cheapest_paid',
    priorityRank: 5,
    pricingSummary: '~$0.88 / 1M token (~$0.005/senaryo)',
    freeTierNote: 'Tek anahtarla hem Llama 3.3 / DeepSeek / Qwen LLM hem de FLUX görsel üretimi.',
    commercialNote: 'Yüksek SLA, üretim ortamı için ölçeklenebilir açık ağırlık API.',
    estimatedUnitUsd: 0.005,
    unitLabel: 'senaryo',
    docsUrl: 'https://docs.together.ai/docs/quickstart',
    apiKeyUrl: 'https://api.together.xyz/settings/api-keys',
  },
  {
    id: 'fireworks_ai',
    stage: 'llm',
    name: 'Fireworks AI (Ultra Düşük Gecikme)',
    modelLabel: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
    envVar: 'FIREWORKS_API_KEY',
    requiresKey: true,
    costTier: 'cheapest_paid',
    priorityRank: 6,
    pricingSummary: '~$0.90 / 1M token (~$0.005/senaryo)',
    freeTierNote: 'FireAttention motoruyla yüksek hacimli paralel senaryo ve JSON şema üretimi.',
    commercialNote: 'Kurumsal ölçekte ticari kullanım destekli.',
    estimatedUnitUsd: 0.005,
    unitLabel: 'senaryo',
    docsUrl: 'https://docs.fireworks.ai/getting-started/quickstart',
    apiKeyUrl: 'https://fireworks.ai/account/api-keys',
  },
  {
    id: 'openai_gpt',
    stage: 'llm',
    name: 'OpenAI GPT-4o (Pro Amiral Gemisi)',
    modelLabel: 'gpt-4o (Structured JSON + Türkçe Ustalığı)',
    envVar: 'OPENAI_API_KEY',
    requiresKey: true,
    costTier: 'pro_premium',
    priorityRank: 7,
    pricingSummary: '~$2.50 / 1M giriş · ~$10 / 1M çıkış (~$0.03/senaryo)',
    freeTierNote: 'Tek OPENAI_API_KEY ile aynı anda GPT-4o senaryo, gpt-image-1 görsel ve TTS-1 HD Türkçe seslendirme.',
    commercialNote: 'Kurumsal düzey güvenilirlik ve keskin JSON/senaryo tutarlılığı.',
    estimatedUnitUsd: 0.03,
    unitLabel: 'senaryo',
    docsUrl: 'https://platform.openai.com/docs/overview',
    apiKeyUrl: 'https://platform.openai.com/api-keys',
    recommended: true,
  },
  {
    id: 'anthropic_claude',
    stage: 'llm',
    name: 'Anthropic Claude Sonnet 4 (Pro Senarist)',
    modelLabel: 'claude-sonnet-4-20250514 (Sinematik Hikâye)',
    envVar: 'ANTHROPIC_API_KEY',
    requiresKey: true,
    costTier: 'pro_premium',
    priorityRank: 8,
    pricingSummary: '~$3 / 1M giriş · ~$15 / 1M çıkış (~$0.04/senaryo)',
    freeTierNote: 'Doğal, edebi, robotik olmayan Türkçe diyalog ve uzun seri devamlılığında en yüksek kalite.',
    commercialNote: 'Anthropic ticari kullanım koşullarına tam uyumlu.',
    estimatedUnitUsd: 0.04,
    unitLabel: 'senaryo',
    docsUrl: 'https://docs.anthropic.com/en/api/getting-started',
    apiKeyUrl: 'https://console.anthropic.com/settings/keys',
    recommended: true,
  },

  // 2. Sinematik Görsel Üretimi (Ücretsiz → Ekonomik → Pro Stüdyo)
  {
    id: 'pollinations_free',
    stage: 'image',
    name: 'Pollinations.ai (FLUX Schnell)',
    modelLabel: 'black-forest-labs/flux.1-schnell',
    envVar: 'POLLINATIONS_API_KEY',
    requiresKey: true,
    costTier: 'free_tier',
    priorityRank: 1,
    pricingSummary: 'Pollinations hesap kotasına ve seçilen modele bağlı',
    freeTierNote: 'Sunucu tarafında Pollinations API anahtarı gerekir.',
    commercialNote: 'Üretilen içeriğin kullanım koşulları model lisansına bağlıdır.',
    estimatedUnitUsd: 0.0,
    unitLabel: 'görsel',
    docsUrl: 'https://pollinations.ai/',
    apiKeyUrl: 'https://enter.pollinations.ai/keys',
    githubUrl: 'https://github.com/pollinations/pollinations',
    recommended: true,
  },
  {
    id: 'fal_flux_schnell',
    stage: 'image',
    name: 'fal.ai — FLUX.1 Schnell (En Ucuz Ücretli)',
    modelLabel: 'fal-ai/flux/schnell (4 adım · <1 sn)',
    envVar: 'FAL_KEY',
    requiresKey: true,
    costTier: 'cheapest_paid',
    priorityRank: 2,
    pricingSummary: '~$0.003 / görsel (10 sahne = $0.03)',
    freeTierNote: 'Sabit aylık ücret yok, yalnızca başarılı görsel başına ödeme.',
    commercialNote: 'Apache 2.0 FLUX.1 Schnell — %100 ticari kullanıma ve yüksek hacme uygun.',
    estimatedUnitUsd: 0.003,
    unitLabel: 'görsel',
    docsUrl: 'https://fal.ai/models/fal-ai/flux/schnell',
    apiKeyUrl: 'https://fal.ai/dashboard/keys',
    githubUrl: 'https://github.com/black-forest-labs/flux',
    recommended: true,
  },
  {
    id: 'together_flux',
    stage: 'image',
    name: 'Together AI — FLUX.1 Schnell',
    modelLabel: 'black-forest-labs/FLUX.1-schnell',
    envVar: 'TOGETHER_API_KEY',
    requiresKey: true,
    costTier: 'cheapest_paid',
    priorityRank: 3,
    pricingSummary: '~$0.003 / görsel (Tek Together anahtarıyla)',
    freeTierNote: 'LLM için eklediğiniz TOGETHER_API_KEY ile ek hesap açmadan hızlı 9:16 / 16:9 kareler.',
    commercialNote: 'Apache 2.0 açık ağırlık — ticari kullanıma tam uygun.',
    estimatedUnitUsd: 0.003,
    unitLabel: 'görsel',
    docsUrl: 'https://docs.together.ai/docs/images-overview',
    apiKeyUrl: 'https://api.together.xyz/settings/api-keys',
  },
  {
    id: 'replicate_flux',
    stage: 'image',
    name: 'Replicate — FLUX.1 Schnell',
    modelLabel: 'black-forest-labs/flux-schnell',
    envVar: 'REPLICATE_API_TOKEN',
    requiresKey: true,
    costTier: 'cheapest_paid',
    priorityRank: 4,
    pricingSummary: '~$0.003 / görsel (Replicate bakiyesiyle)',
    freeTierNote: 'Tek REPLICATE_API_TOKEN ile hem Wan 2.1 video hem FLUX görsel üretimi.',
    commercialNote: 'Sunucusuz, aylık sabit aboneliksiz ticari kullanım.',
    estimatedUnitUsd: 0.003,
    unitLabel: 'görsel',
    docsUrl: 'https://replicate.com/black-forest-labs/flux-schnell',
    apiKeyUrl: 'https://replicate.com/account/api-tokens',
  },
  {
    id: 'fal_flux_pro',
    stage: 'image',
    name: 'fal.ai — FLUX 1.1 Pro Ultra (Pro Sinema)',
    modelLabel: 'fal-ai/flux-pro/v1.1-ultra (RAW 2K Foto-Gerçekçi)',
    envVar: 'FAL_KEY',
    requiresKey: true,
    costTier: 'pro_premium',
    priorityRank: 5,
    pricingSummary: '~$0.06 / görsel (Sinema afişi & RAW kamera dokusu)',
    freeTierNote: 'En yüksek foto-gerçekçilik, insan yüzü devamlılığı ve 2K ham 35mm film dokusu.',
    commercialNote: 'Black Forest Labs ticari Pro lisans dahildir.',
    estimatedUnitUsd: 0.06,
    unitLabel: 'görsel',
    docsUrl: 'https://fal.ai/models/fal-ai/flux-pro/v1.1-ultra',
    apiKeyUrl: 'https://fal.ai/dashboard/keys',
    recommended: true,
  },
  {
    id: 'openai_image',
    stage: 'image',
    name: 'OpenAI GPT Image 1 (Pro Amiral Gemisi)',
    modelLabel: 'gpt-image-1 (Doğru Metin & Sahne Kompozisyonu)',
    envVar: 'OPENAI_API_KEY',
    requiresKey: true,
    costTier: 'pro_premium',
    priorityRank: 6,
    pricingSummary: '~$0.04–$0.08 / görsel (Yüksek istem sadakati)',
    freeTierNote: 'Karmaşık çok karakterli sahnelerde ve Türkçe tabela/kapak yazılarında en yüksek doğruluk.',
    commercialNote: 'OpenAI ticari kullanım haklarına tam uyumlu.',
    estimatedUnitUsd: 0.06,
    unitLabel: 'görsel',
    docsUrl: 'https://platform.openai.com/docs/guides/image-generation',
    apiKeyUrl: 'https://platform.openai.com/api-keys',
  },

  // 3. Hareketli Video Üretimi (Yerel $0 → Ekonomik Bulut → Pro Amiral Gemisi)
  {
    id: 'local_framepack',
    stage: 'video',
    name: 'Yerel FramePack + Wan2.1 / LTX ($0 GPU)',
    modelLabel: 'lllyasviel/FramePack + ComfyUI (6–12 GB VRAM)',
    envVar: null,
    requiresKey: false,
    isLocalOnly: true,
    costTier: 'free_zero',
    priorityRank: 1,
    pricingSummary: '$0.00 / saniye (6 GB VRAM ile 60 sn yerel MP4!)',
    freeTierNote:
      'Windows bilgisayarınızda tamamen ücretsiz gerçek hareketli video. ComfyUI (127.0.0.1:8188) veya FramePack ile çalışır.',
    commercialNote: 'Apache 2.0 açık ağırlıklar (FramePack + Wan2.1 + LTX-Video) — %100 ticari serbest.',
    estimatedUnitUsd: 0.0,
    unitLabel: 'video (2 dk)',
    docsUrl: 'https://github.com/lllyasviel/FramePack',
    apiKeyUrl: 'https://github.com/lllyasviel/FramePack',
    githubUrl: 'https://github.com/lllyasviel/FramePack',
    recommended: true,
  },
  {
    id: 'local_comfyui',
    stage: 'video',
    name: 'Yerel ComfyUI (Wan 2.1 / Wan 2.2 / LTX)',
    modelLabel: 'http://127.0.0.1:8188 (Windows GPU Otomasyon)',
    envVar: null,
    requiresKey: false,
    isLocalOnly: true,
    costTier: 'free_zero',
    priorityRank: 2,
    pricingSummary: '$0.00 / saniye (Tamamen yerel Windows GPU)',
    freeTierNote: '8–12 GB+ NVIDIA GPU ile sınırsız hareketli MP4 (local_video_comfyui.py).',
    commercialNote: 'Apache 2.0 açık ağırlıklar — %100 ticari güvenli.',
    estimatedUnitUsd: 0.0,
    unitLabel: 'video (2 dk)',
    docsUrl: 'https://github.com/comfyanonymous/ComfyUI',
    apiKeyUrl: 'https://github.com/comfyanonymous/ComfyUI',
    githubUrl: 'https://github.com/comfyanonymous/ComfyUI',
  },
  {
    id: 'replicate_wan',
    stage: 'video',
    name: 'Replicate — WaveSpeed Wan 2.1 (En Ucuz Klip)',
    modelLabel: 'wavespeedai/wan-2.1-t2v-480p / 720p',
    envVar: 'REPLICATE_API_TOKEN',
    requiresKey: true,
    costTier: 'cheapest_paid',
    priorityRank: 3,
    pricingSummary: '~$0.09 / klip (GPU yoksa en ucuz bulut AI MP4!)',
    freeTierNote: 'Kullandıkça öde, aylık sabit abonelik yok; 4K Premium modda otomatik 720p Pro modele geçer.',
    commercialNote: 'Wan 2.1 Apache 2.0 ağırlıkları — ticari kullanıma tam uygun.',
    estimatedUnitUsd: 0.09,
    unitLabel: '5 sn klip',
    docsUrl: 'https://replicate.com/wavespeedai/wan-2.1-t2v-480p',
    apiKeyUrl: 'https://replicate.com/account/api-tokens',
    githubUrl: 'https://github.com/Wan-Video/Wan2.1',
    recommended: true,
  },
  {
    id: 'siliconflow_wan',
    stage: 'video',
    name: 'SiliconFlow — Wan 2.1 14B Turbo (Sabit Fiyat)',
    modelLabel: 'Wan-AI/Wan2.1-T2V-14B-Turbo (720p)',
    envVar: 'SILICONFLOW_API_KEY',
    requiresKey: true,
    costTier: 'cheapest_paid',
    priorityRank: 4,
    pricingSummary: '~$0.21 / klip sabit fiyat (14B ağır modelde en ucuz!)',
    freeTierNote: 'Yeni hesaplara başlangıç deneme kredisi + sabit klip başına en agresif 14B 720p fiyat.',
    commercialNote: 'Apache 2.0 Wan2.1 14B — yüksek sinematik kalite & ticari kullanım.',
    estimatedUnitUsd: 0.21,
    unitLabel: '5 sn 720p klip',
    docsUrl: 'https://docs.siliconflow.com/en/api-reference/videos/videos_submit',
    apiKeyUrl: 'https://cloud.siliconflow.com/account/ak',
    githubUrl: 'https://github.com/Wan-Video/Wan2.1',
  },
  {
    id: 'fal_wan_flash',
    stage: 'video',
    name: 'fal.ai — Wan 2.1 Flash (Saniye Bazlı)',
    modelLabel: 'fal-ai/wan-t2v (480p/720p · High-Motion)',
    envVar: 'FAL_KEY',
    requiresKey: true,
    costTier: 'cheapest_paid',
    priorityRank: 5,
    pricingSummary: '~$0.05 / saniye (5 sn klip ≈ $0.20)',
    freeTierNote: 'Saniye hassasiyetinde ödeme; tek FAL_KEY ile FLUX + Wan + LTX + Kling erişimi.',
    commercialNote: 'Sunucusuz, aylık aboneliksiz, ticari lisanslı.',
    estimatedUnitUsd: 0.2,
    unitLabel: '5 sn klip',
    docsUrl: 'https://fal.ai/models/fal-ai/wan-t2v',
    apiKeyUrl: 'https://fal.ai/dashboard/keys',
    githubUrl: 'https://github.com/Wan-Video/Wan2.1',
  },
  {
    id: 'fal_ltx_fast',
    stage: 'video',
    name: 'fal.ai — LTX Video Fast (1080p)',
    modelLabel: 'fal-ai/ltx-video (24 FPS Akıcı)',
    envVar: 'FAL_KEY',
    requiresKey: true,
    costTier: 'cheapest_paid',
    priorityRank: 6,
    pricingSummary: '~$0.06 / saniye (5 sn klip ≈ $0.30)',
    freeTierNote: 'Çok hızlı çıkarım süresi, net sinematik kamera hareketleri.',
    commercialNote: 'Ticari kullanıma tam uygun.',
    estimatedUnitUsd: 0.3,
    unitLabel: '5 sn klip',
    docsUrl: 'https://fal.ai/models/fal-ai/ltx-video',
    apiKeyUrl: 'https://fal.ai/dashboard/keys',
    githubUrl: 'https://github.com/Lightricks/LTX-Video',
  },
  {
    id: 'fal_kling_pro',
    stage: 'video',
    name: 'Kling 2.1 Master (fal.ai Pro Amiral Gemisi)',
    modelLabel: 'fal-ai/kling-video/v2.1/master/text-to-video',
    envVar: 'FAL_KEY',
    requiresKey: true,
    costTier: 'pro_premium',
    priorityRank: 7,
    pricingSummary: '~$0.45–$1.40 / 5 sn (Sinema düzeyi insan & fizik)',
    freeTierNote: 'Mevcut FAL_KEY ile doğrudan Kling Master kalitesi: yüz ifadesi, aksiyon ve sinematik hareket.',
    commercialNote: 'Stüdyo kalitesinde ticari reklam ve dizi sahneleri için en üst seviye.',
    estimatedUnitUsd: 0.7,
    unitLabel: '5 sn Pro klip',
    docsUrl: 'https://fal.ai/models/fal-ai/kling-video/v2.1/master/text-to-video',
    apiKeyUrl: 'https://fal.ai/dashboard/keys',
    recommended: true,
  },
  {
    id: 'luma_ray2',
    stage: 'video',
    name: 'Luma Dream Machine Ray 2 (Pro Resmi API)',
    modelLabel: 'ray-2 / ray-flash-2 (Doğal Fizik & 1080p)',
    envVar: 'LUMA_API_KEY',
    requiresKey: true,
    costTier: 'pro_premium',
    priorityRank: 8,
    pricingSummary: '~$0.35–$0.75 / 5 sn klip (Resmi Luma Labs API)',
    freeTierNote: 'Doğal fizik simülasyonu, kesintisiz kamera kaydırmaları ve yüksek tutarlılık.',
    commercialNote: 'Resmi Luma Dream Machine ticari API lisansı.',
    estimatedUnitUsd: 0.5,
    unitLabel: '5 sn Pro klip',
    docsUrl: 'https://docs.lumalabs.ai/docs/video-generation',
    apiKeyUrl: 'https://lumalabs.ai/dream-machine/api/keys',
  },
  {
    id: 'runway_gen4',
    stage: 'video',
    name: 'Runway Gen-4 Turbo / Aleph (Pro Resmi API)',
    modelLabel: 'gen4_turbo (Hollywood Yönetmen Kontrolü)',
    envVar: 'RUNWAYML_API_SECRET',
    requiresKey: true,
    costTier: 'pro_premium',
    priorityRank: 9,
    pricingSummary: '~$0.25–$0.50 / 5 sn klip (5 kredi/sn Gen-4 Turbo)',
    freeTierNote: 'Resmi Runway Developer API ile sinematik renk derecelendirme ve yüksek hareket kararlılığı.',
    commercialNote: 'Resmi Runway API — tam ticari yayın ve reklam hakları.',
    estimatedUnitUsd: 0.35,
    unitLabel: '5 sn Pro klip',
    docsUrl: 'https://docs.dev.runwayml.com/',
    apiKeyUrl: 'https://dev.runwayml.com/',
    recommended: true,
  },

  // 4. Türkçe Seslendirme (TTS) — Ücretsiz → Ekonomik → Pro Stüdyo
  {
    id: 'edge_tts_free',
    stage: 'tts',
    name: 'Edge-TTS Neural Türkçe (%100 Ücretsiz)',
    modelLabel: 'tr-TR-AhmetNeural & tr-TR-EmelNeural (rany2/edge-tts)',
    envVar: null,
    requiresKey: false,
    costTier: 'free_zero',
    priorityRank: 1,
    pricingSummary: '$0.00 / sınırsız (API anahtarı gerekmez!)',
    freeTierNote:
      'Öncelik #1 ücretsiz ses motoru. Bulutta kısıtlanırsa otomatik olarak #2 Gemini 3.8 TTS ücretsiz kotasına geçer.',
    commercialNote: 'Windows yerel kitinde ve sunucuda doğrudan entegre; sıfır bütçeli başlangıç için ideal.',
    estimatedUnitUsd: 0.0,
    unitLabel: 'video (2 dk)',
    docsUrl: 'https://github.com/rany2/edge-tts',
    apiKeyUrl: 'https://github.com/rany2/edge-tts',
    githubUrl: 'https://github.com/rany2/edge-tts',
    recommended: true,
  },
  {
    id: 'gemini_tts',
    stage: 'tts',
    name: 'Gemini 3.8 Flash Lite TTS (Ücretsiz Kota)',
    modelLabel: 'gemini-3.8-flash-lite-tts / Çift Konuşmacı Diyalog',
    envVar: 'GEMINI_API_KEY',
    requiresKey: true,
    costTier: 'free_tier',
    priorityRank: 2,
    pricingSummary: '$0 Ücretsiz API kotası (Canlı WAV + diyalog destekli)',
    freeTierNote: 'Edge-TTS erişilemediğinde otomatik devreye giren canlı v1beta yüksek kaliteli Türkçe motor.',
    commercialNote: 'Google AI API koşullarına uygun.',
    estimatedUnitUsd: 0.0,
    unitLabel: 'video (2 dk)',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/speech-generation',
    apiKeyUrl: 'https://aistudio.google.com/apikey',
    recommended: true,
  },
  {
    id: 'piper_local_tr',
    stage: 'tts',
    name: 'Piper TTS + trnorm (Çevrimdışı $0 CPU)',
    modelLabel: 'rhasspy/piper + ozguradmin/ahenk-turkish-tts',
    envVar: null,
    requiresKey: false,
    isLocalOnly: true,
    costTier: 'free_zero',
    priorityRank: 3,
    pricingSummary: '$0.00 (İnternetsiz, GPU olmadan sadece CPU)',
    freeTierNote:
      'Windows bilgisayarınızda trnorm Türkçe sayı/tarih normalleştirici ile 100% çevrimdışı sınırsız seslendirme.',
    commercialNote: 'MIT Lisansı — %100 ticari kullanım serbest.',
    estimatedUnitUsd: 0.0,
    unitLabel: 'video (2 dk)',
    docsUrl: 'https://github.com/rhasspy/piper',
    apiKeyUrl: 'https://github.com/rhasspy/piper',
    githubUrl: 'https://github.com/rhasspy/piper',
  },
  {
    id: 'openai_tts',
    stage: 'tts',
    name: 'OpenAI TTS-1 HD (Ekonomik Pro Türkçe)',
    modelLabel: 'tts-1-hd (Onyx / Nova / Alloy · $15 / 1M kr)',
    envVar: 'OPENAI_API_KEY',
    requiresKey: true,
    costTier: 'cheapest_paid',
    priorityRank: 4,
    pricingSummary: '~$0.03 / 2 dk video ($15–$30 / 1M karakter)',
    freeTierNote: 'ElevenLabs maliyetinin ~1/10’u fiyatına pürüzsüz, stüdyo netliğinde Türkçe MP3 anlatım.',
    commercialNote: 'Tam ticari kullanım dahil; tek OPENAI_API_KEY ile hemen çalışır.',
    estimatedUnitUsd: 0.03,
    unitLabel: 'video (2 dk)',
    docsUrl: 'https://platform.openai.com/docs/guides/text-to-speech',
    apiKeyUrl: 'https://platform.openai.com/api-keys',
    recommended: true,
  },
  {
    id: 'fish_audio',
    stage: 'tts',
    name: 'Fish Audio S1 / Speech (Ses Klonlama & Türkçe)',
    modelLabel: 'speech-1.6 (Çok Dilli Türkçe + Klonlama)',
    envVar: 'FISH_AUDIO_API_KEY',
    requiresKey: true,
    costTier: 'cheapest_paid',
    priorityRank: 5,
    pricingSummary: '~$15 / 1M UTF-8 byte (~$0.03 / 2 dk video)',
    freeTierNote: 'Açık kaynak Fish Speech tabanlı ultra doğal Türkçe vurgular ve özel karakter ses klonlama.',
    commercialNote: 'Ticari içerik ve dizi karakter seslendirmesi için ekonomik bulut API.',
    estimatedUnitUsd: 0.03,
    unitLabel: 'video (2 dk)',
    docsUrl: 'https://docs.fish.audio/api-reference/endpoint/openapi-v1/text-to-speech',
    apiKeyUrl: 'https://fish.audio/go-api/',
    githubUrl: 'https://github.com/fishaudio/fish-speech',
  },
  {
    id: 'cartesia_sonic',
    stage: 'tts',
    name: 'Cartesia Sonic-2 (Ultra Düşük Gecikme Pro)',
    modelLabel: 'sonic-2 (Türkçe tr · <90ms Gecikme)',
    envVar: 'CARTESIA_API_KEY',
    requiresKey: true,
    costTier: 'pro_premium',
    priorityRank: 6,
    pricingSummary: 'Ücretsiz 20k kredi · Pro $5/ay (~$0.06 / 2 dk video)',
    freeTierNote: 'Gerçek zamanlıya yakın ultra hızlı üretim, doğal Türkçe tonlama ve yüksek ses tutarlılığı.',
    commercialNote: 'Ticari yayın ve ölçekli üretim için Pro API.',
    estimatedUnitUsd: 0.06,
    unitLabel: 'video (2 dk)',
    docsUrl: 'https://docs.cartesia.ai/api-reference/tts/bytes',
    apiKeyUrl: 'https://play.cartesia.ai/keys',
  },
  {
    id: 'elevenlabs_v2',
    stage: 'tts',
    name: 'ElevenLabs Multilingual v2 (Pro Stüdyo)',
    modelLabel: 'eleven_multilingual_v2 (Sinematik Duygu & Klonlama)',
    envVar: 'ELEVENLABS_API_KEY',
    requiresKey: true,
    costTier: 'pro_premium',
    priorityRank: 7,
    pricingSummary: 'Aylık 10k kr Ücretsiz · Starter $5/ay · Creator $22/ay',
    freeTierNote: 'En yüksek sinematik Türkçe duygu tonlaması, nefes doğallığı ve profesyonel ses klonlama.',
    commercialNote: 'Starter ve üstü planlarda tam ticari lisans dahildir.',
    estimatedUnitUsd: 0.37,
    unitLabel: 'video (2 dk)',
    docsUrl: 'https://elevenlabs.io/docs/api-reference/text-to-speech/convert',
    apiKeyUrl: 'https://elevenlabs.io/app/settings/api-keys',
    recommended: true,
  },

  // 5. Ticari Ücretsiz Stok B-Roll Video & Müzik
  {
    id: 'pexels_free',
    stage: 'stock',
    name: 'Pexels Video API (%100 Ücretsiz)',
    modelLabel: 'HD / 4K Dikey (9:16) Gerçek B-Roll MP4',
    envVar: 'PEXELS_API_KEY',
    requiresKey: true,
    costTier: 'free_zero',
    priorityRank: 1,
    pricingSummary: '$0.00 (200 istek/saat · 20.000 istek/ay ücretsiz)',
    freeTierNote: 'Gerçek kamera çekimli 9:16 hareketli sahneleri $0 maliyetle projeye bağlar.',
    commercialNote: 'Pexels Lisansı: %100 ticari kullanım serbest, atıf zorunlu değil.',
    estimatedUnitUsd: 0.0,
    unitLabel: 'klip',
    docsUrl: 'https://www.pexels.com/api/documentation/',
    apiKeyUrl: 'https://www.pexels.com/api/',
    recommended: true,
  },
  {
    id: 'pixabay_free',
    stage: 'stock',
    name: 'Pixabay Video & Ses API (%100 Ücretsiz)',
    modelLabel: 'HD Video + Telifsiz Müzik/Efekt Arşivi',
    envVar: 'PIXABAY_API_KEY',
    requiresKey: true,
    costTier: 'free_zero',
    priorityRank: 2,
    pricingSummary: '$0.00 (100 istek/dk · ücretli katman yok)',
    freeTierNote: '24 saat önbellekleme kuralıyla sınırsız ticari stok B-roll desteği.',
    commercialNote: 'Pixabay Lisansı: %100 ticari kullanım serbest (Freesound aksine kısıtsız).',
    estimatedUnitUsd: 0.0,
    unitLabel: 'klip',
    docsUrl: 'https://pixabay.com/api/docs/',
    apiKeyUrl: 'https://pixabay.com/api/docs/',
  },
];

export function listProviderCredentialFields() {
  const fields = new Map<string, { name: string; label: string; url: string; stages: ExternalProviderInfo['stage'][] }>();
  for (const { envVar, name, stage, apiKeyUrl } of CATALOG_SEEDS) {
    if (!envVar) continue;
    const field = fields.get(envVar);
    if (!field) {
      fields.set(envVar, { name: envVar, label: name, url: apiKeyUrl, stages: [stage] });
    } else if (!field.stages.includes(stage)) {
      field.stages.push(stage);
    }
  }
  return [...fields.values()];
}

export function isValidRouting(candidate: unknown): candidate is ProviderRoutingConfig {
  if (!candidate || typeof candidate !== 'object') return false;
  const obj = candidate as Record<string, unknown>;
  const stages: (keyof ProviderRoutingConfig)[] = ['llm', 'image', 'video', 'tts', 'stock'];
  return stages.every((st) => {
    const val = obj[st];
    return typeof val === 'string' && CATALOG_SEEDS.some((p) => p.stage === st && p.id === val);
  });
}

export function getProvidersSnapshot(savedRouting?: ProviderRoutingConfig | null): {
  providers: ExternalProviderInfo[];
  routing: ProviderRoutingConfig;
  githubRepos: OpenSourceRepoInfo[];
} {
  const providers: ExternalProviderInfo[] = CATALOG_SEEDS.map((seed) => {
    const hasKey = seed.envVar ? getCredentialSource(seed.envVar) !== 'missing' : false;
    let statusLabel: ExternalProviderInfo['statusLabel'];
    let configured: boolean;
    if (seed.isLocalOnly) {
      statusLabel = 'Yerel Motor';
      configured = seed.id === 'local_sd' ? isLocalSceneImageReady() : true;
    } else if (!seed.requiresKey) {
      statusLabel = hasKey ? 'Aktif' : 'Anahtarsız Ücretsiz';
      configured = true;
    } else if (hasKey) {
      statusLabel = 'Aktif';
      configured = true;
    } else {
      statusLabel = 'Secret Bekleniyor';
      configured = false;
    }

    return {
      id: seed.id,
      stage: seed.stage,
      name: seed.name,
      modelLabel: seed.id === 'ollama_local' ? getOllamaModel() : seed.modelLabel,
      envVar: seed.envVar,
      requiresKey: seed.requiresKey,
      configured,
      statusLabel,
      costTier: seed.costTier,
      priorityRank: seed.priorityRank,
      pricingSummary: seed.pricingSummary,
      freeTierNote: seed.freeTierNote,
      commercialNote: seed.commercialNote,
      estimatedUnitUsd: seed.estimatedUnitUsd,
      unitLabel: seed.unitLabel,
      docsUrl: seed.docsUrl,
      apiKeyUrl: seed.apiKeyUrl,
      githubUrl: seed.githubUrl,
      recommended: seed.recommended,
    };
  });

  const routing = isValidRouting(savedRouting) ? savedRouting : DEFAULT_PROVIDER_ROUTING;
  return { providers, routing, githubRepos: VERIFIED_GITHUB_REPOS };
}

// 0. Live $0 Free Turkish Neural TTS via Edge-TTS (fast 2.2s probe + 15m cooldown on blocked cloud IPs)
let edgeTtsBlockedUntil = 0;

export async function synthesizeEdgeTts(
  text: string,
  requestedVoiceId?: string,
  forceRetry = false
): Promise<{
  base64Audio: string;
  mimeType: string;
  provider: 'edge_tts';
  modelUsed: string;
  voiceLabel: string;
}> {
  if (!forceRetry && Date.now() < edgeTtsBlockedUntil) {
    throw new Error('Edge-TTS bulut sunucu IP kısıtı nedeniyle geçici olarak atlandı.');
  }

  const voiceObj =
    EDGE_TURKISH_VOICES.find((v) => v.id === requestedVoiceId) || EDGE_TURKISH_VOICES[0];
  const tts = new EdgeTTS(text.trim(), voiceObj.id);
  const synthPromise = tts.synthesize();
  // Prevent unhandled rejection if timeout wins the race
  synthPromise.catch(() => {});

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      synthPromise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error('Edge-TTS sunucu ağı zaman aşımı (bulut IP kısıtı).')),
          2200
        );
      }),
    ]);
    if (timer) clearTimeout(timer);
    const buf = Buffer.from(await result.audio.arrayBuffer());
    if (buf.length < 400) {
      throw new Error('Edge-TTS boş ses verisi döndürdü.');
    }
    edgeTtsBlockedUntil = 0;
    return {
      base64Audio: buf.toString('base64'),
      mimeType: 'audio/mpeg',
      provider: 'edge_tts',
      modelUsed: 'rany2/edge-tts ($0 Neural)',
      voiceLabel: `Edge-TTS ${voiceObj.name}`,
    };
  } catch (err) {
    if (timer) clearTimeout(timer);
    edgeTtsBlockedUntil = Date.now() + 15 * 60 * 1000; // 15 min cooldown on cloud datacenter IP
    throw err;
  }
}

// 0b. Pro Paid & Budget Cloud TTS Adapters (OpenAI TTS-1 HD, Cartesia Sonic-2, Fish Audio)
export async function synthesizeOpenAiTts(
  text: string,
  voice: 'onyx' | 'nova' | 'alloy' | 'echo' | 'fable' | 'shimmer' = 'onyx'
): Promise<{
  base64Audio: string;
  mimeType: string;
  provider: 'openai';
  modelUsed: string;
  voiceLabel: string;
}> {
  const apiKey = (getProviderCredential('OPENAI_API_KEY') || '').trim();
  if (!apiKey) {
    throw new Error(
      'OPENAI_API_KEY tanımlı değil. platform.openai.com/api-keys adresinden anahtar alıp Settings → Secrets paneline ekleyin.'
    );
  }
  const safeVoice = ['onyx', 'nova', 'alloy', 'echo', 'fable', 'shimmer'].includes(voice)
    ? voice
    : 'onyx';
  const res = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'tts-1-hd',
      voice: safeVoice,
      input: text.trim(),
      response_format: 'mp3',
    }),
  });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`OpenAI TTS hatası (HTTP ${res.status}): ${errTxt.slice(0, 180)}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 400) {
    throw new Error('OpenAI TTS boş ses verisi döndürdü.');
  }
  return {
    base64Audio: buf.toString('base64'),
    mimeType: 'audio/mpeg',
    provider: 'openai',
    modelUsed: 'tts-1-hd',
    voiceLabel: `OpenAI ${safeVoice.charAt(0).toUpperCase() + safeVoice.slice(1)} HD`,
  };
}

export async function synthesizeCartesiaTts(text: string): Promise<{
  base64Audio: string;
  mimeType: string;
  provider: 'cartesia';
  modelUsed: string;
  voiceLabel: string;
}> {
  const apiKey = (getProviderCredential('CARTESIA_API_KEY') || '').trim();
  if (!apiKey) {
    throw new Error(
      'CARTESIA_API_KEY tanımlı değil. play.cartesia.ai/keys adresinden anahtar alıp Settings → Secrets paneline ekleyin.'
    );
  }
  // Default Cartesia Sonic-2 multilingual voice (supports Turkish with language: "tr")
  const voiceId = 'a0e99841-438c-4a64-b679-ae501e7d6091';
  const res = await fetch('https://api.cartesia.ai/tts/bytes', {
    method: 'POST',
    headers: {
      'X-API-Key': apiKey,
      'Cartesia-Version': '2024-06-10',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model_id: 'sonic-2',
      transcript: text.trim(),
      voice: { mode: 'id', id: voiceId },
      language: 'tr',
      output_format: {
        container: 'mp3',
        bit_rate: 128000,
        sample_rate: 44100,
      },
    }),
  });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`Cartesia Sonic-2 hatası (HTTP ${res.status}): ${errTxt.slice(0, 180)}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 400) {
    throw new Error('Cartesia Sonic-2 boş ses verisi döndürdü.');
  }
  return {
    base64Audio: buf.toString('base64'),
    mimeType: 'audio/mpeg',
    provider: 'cartesia',
    modelUsed: 'sonic-2 (tr)',
    voiceLabel: 'Cartesia Sonic-2 Türkçe',
  };
}

export async function synthesizeFishAudioTts(text: string): Promise<{
  base64Audio: string;
  mimeType: string;
  provider: 'fish_audio';
  modelUsed: string;
  voiceLabel: string;
}> {
  const apiKey = (getProviderCredential('FISH_AUDIO_API_KEY') || '').trim();
  if (!apiKey) {
    throw new Error(
      'FISH_AUDIO_API_KEY tanımlı değil. fish.audio/go-api adresinden anahtar alıp Settings → Secrets paneline ekleyin.'
    );
  }
  const res = await fetch('https://api.fish.audio/v1/tts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      model: 'speech-1.6',
    },
    body: JSON.stringify({
      text: text.trim(),
      format: 'mp3',
      mp3_bitrate: 128,
      normalize: true,
    }),
  });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`Fish Audio TTS hatası (HTTP ${res.status}): ${errTxt.slice(0, 180)}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 400) {
    throw new Error('Fish Audio boş ses verisi döndürdü.');
  }
  return {
    base64Audio: buf.toString('base64'),
    mimeType: 'audio/mpeg',
    provider: 'fish_audio',
    modelUsed: 'speech-1.6',
    voiceLabel: 'Fish Audio S1 Türkçe',
  };
}

// 1. Universal Multi-Provider LLM Runner (Free + Budget + Pro Frontier)
export function isExternalLlmConfigured(providerId: string): boolean {
  if (providerId === 'ornith_local') return true;
  if (providerId === 'ollama_local') return Boolean(getOllamaModel());
  const seed = CATALOG_SEEDS.find((p) => p.stage === 'llm' && p.id === providerId);
  if (!seed || !seed.envVar) return false;
  return Boolean((getProviderCredential(seed.envVar) || '').trim());
}

function getOllamaModel(): string {
  return (process.env.OLLAMA_MODEL ?? 'qwen3.5:4b').trim();
}

async function getOrnithModel(baseUrl: string): Promise<string> {
  const configured = process.env.ORNITH_MODEL?.trim();
  if (configured) return configured;
  try {
    const response = await fetch(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(2_000) });
    if (response.ok) {
      const { models } = await response.json() as { models?: { name: string }[] };
      if (models?.some(({ name }) => name === 'ornith-1.5:9b')) return 'ornith-1.5:9b';
    }
  } catch {
    // The chat call reports connection errors with a user-facing message.
  }
  return 'ornith:9b';
}

export async function callExternalLlmText(
  providerId: string,
  systemPrompt: string,
  userPrompt: string,
  options: { maxTokens?: number; temperature?: number; jsonMode?: boolean; jsonSchema?: Record<string, unknown> } = {}
): Promise<{ provider: string; model: string; outputText: string; latencyMs: number }> {
  const started = Date.now();
  const maxTokens = options.maxTokens ?? 4096;
  const temperature = options.temperature ?? 0.7;

  if (providerId === 'ollama_local' || providerId === 'ornith_local') {
    const baseUrl = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
    const model = providerId === 'ornith_local' ? await getOrnithModel(baseUrl) : getOllamaModel();
    if (!model) throw new Error('OLLAMA_MODEL ile bir yerel model seçin.');
    let response: Response;
    try {
      response = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(Math.max(240_000, maxTokens * 100)),
        body: JSON.stringify({
          model,
          stream: false,
          think: false,
          keep_alive: options.jsonMode ? 0 : undefined,
          format: options.jsonSchema ?? (options.jsonMode ? 'json' : undefined),
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          options: { num_predict: maxTokens, num_ctx: 8192, temperature },
        }),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new Error('Yerel model senaryoyu süre sınırında tamamlayamadı. Daha kısa süre veya daha hızlı model seçin.');
      }
      throw new Error('Ollama yanıt vermedi. Yerel sunucuyu ve OLLAMA_URL ayarını kontrol edin.');
    }
    if (!response.ok) {
      const details = await response.json().catch(() => null) as { error?: string } | null;
      if (details?.error?.includes('llama-server binary not found')) {
        throw new Error('Ollama kurulumu eksik. Windows dağıtımındaki llama-server bileşeni bulunamadı.');
      }
      throw new Error(response.status === 404
        ? `Ollama modeli kurulu değil: ${model}`
        : `Ollama senaryo isteğini işleyemedi (HTTP ${response.status}).`);
    }
    const result = await response.json() as { message?: { content?: string } };
    const outputText = result.message?.content?.trim();
    if (!outputText) throw new Error('Ollama boş yanıt döndürdü.');
    return { provider: providerId === 'ornith_local' ? 'Ornith' : 'Ollama', model, outputText, latencyMs: Date.now() - started };
  }

  if (providerId === 'gemini_hydrogen') {
    const apiKey = (getProviderCredential('GEMINI_API_KEY') || '').trim();
    if (!apiKey) throw new Error('GEMINI_API_KEY tanımlı değil.');
    const ai = new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
    const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
    let lastErr: unknown;
    for (const model of models) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: `${systemPrompt}\n\n${userPrompt}`,
        });
        return {
          provider: 'Google Gemini',
          model,
          outputText: (res.text || '').trim() || 'Yanıt alındı.',
          latencyMs: Date.now() - started,
        };
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('Gemini API yanıt vermedi.');
  }

  // Anthropic Messages API (Claude Sonnet 4)
  if (providerId === 'anthropic_claude') {
    const apiKey = (getProviderCredential('ANTHROPIC_API_KEY') || '').trim();
    if (!apiKey) {
      throw new Error(
        'ANTHROPIC_API_KEY tanımlı değil. console.anthropic.com/settings/keys adresinden anahtar alıp Settings → Secrets paneline ekleyin.'
      );
    }
    const model = 'claude-sonnet-4-20250514';
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      throw new Error(`Anthropic Claude hata döndürdü (HTTP ${res.status}): ${errTxt.slice(0, 180)}`);
    }
    const data = (await res.json()) as {
      model?: string;
      content?: { type?: string; text?: string }[];
    };
    const textPart = data.content?.find((c) => c.type === 'text')?.text?.trim();
    return {
      provider: 'Anthropic Claude',
      model: data.model || model,
      outputText: textPart || 'Bağlantı başarılı.',
      latencyMs: Date.now() - started,
    };
  }

  // OpenAI-Compatible Providers (Strict Hardcoded Allowlist)
  let endpoint = '';
  let apiKey = '';
  let model = '';
  let label = '';
  let supportsJsonObject = true;
  const extraHeaders: Record<string, string> = {};

  if (providerId === 'groq_free') {
    endpoint = 'https://api.groq.com/openai/v1/chat/completions';
    apiKey = (getProviderCredential('GROQ_API_KEY') || '').trim();
    model = 'llama-3.3-70b-versatile';
    label = 'Groq Cloud (Ücretsiz LPU)';
    if (!apiKey) throw new Error('GROQ_API_KEY tanımlı değil. console.groq.com/keys adresinden ücretsiz alın.');
  } else if (providerId === 'openrouter_free') {
    endpoint = 'https://openrouter.ai/api/v1/chat/completions';
    apiKey = (getProviderCredential('OPENROUTER_API_KEY') || '').trim();
    model = 'openrouter/free';
    label = 'OpenRouter (:free)';
    supportsJsonObject = false;
    extraHeaders['HTTP-Referer'] = process.env.APP_URL || 'https://pars-ai-studio.local';
    extraHeaders['X-Title'] = 'PARS AI STUDIO';
    if (!apiKey) throw new Error('OPENROUTER_API_KEY tanımlı değil. openrouter.ai/settings/keys adresinden alın.');
  } else if (providerId === 'deepseek_api') {
    endpoint = 'https://api.deepseek.com/chat/completions';
    apiKey = (getProviderCredential('DEEPSEEK_API_KEY') || '').trim();
    model = 'deepseek-chat';
    label = 'DeepSeek API';
    if (!apiKey) throw new Error('DEEPSEEK_API_KEY tanımlı değil. platform.deepseek.com/api_keys adresinden alın.');
  } else if (providerId === 'together_ai') {
    endpoint = 'https://api.together.xyz/v1/chat/completions';
    apiKey = (getProviderCredential('TOGETHER_API_KEY') || '').trim();
    model = 'meta-llama/Llama-3.3-70B-Instruct-Turbo';
    label = 'Together AI';
    if (!apiKey) throw new Error('TOGETHER_API_KEY tanımlı değil. api.together.xyz/settings/api-keys adresinden alın.');
  } else if (providerId === 'fireworks_ai') {
    endpoint = 'https://api.fireworks.ai/inference/v1/chat/completions';
    apiKey = (getProviderCredential('FIREWORKS_API_KEY') || '').trim();
    model = 'accounts/fireworks/models/llama-v3p3-70b-instruct';
    label = 'Fireworks AI';
    if (!apiKey) throw new Error('FIREWORKS_API_KEY tanımlı değil. fireworks.ai/account/api-keys adresinden alın.');
  } else if (providerId === 'openai_gpt') {
    endpoint = 'https://api.openai.com/v1/chat/completions';
    apiKey = (getProviderCredential('OPENAI_API_KEY') || '').trim();
    model = 'gpt-4o';
    label = 'OpenAI GPT-4o';
    if (!apiKey) throw new Error('OPENAI_API_KEY tanımlı değil. platform.openai.com/api-keys adresinden alın.');
  } else {
    throw new Error('Geçersiz LLM sağlayıcı kimliği.');
  }

  const bodyObj: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    max_tokens: maxTokens,
    temperature,
  };
  if (options.jsonMode && supportsJsonObject) {
    bodyObj.response_format = { type: 'json_object' };
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
    body: JSON.stringify(bodyObj),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`${label} hata döndürdü (HTTP ${res.status}): ${errText.slice(0, 180)}`);
  }

  const data = (await res.json()) as {
    model?: string;
    choices?: { message?: { content?: string } }[];
  };
  const outputText = data.choices?.[0]?.message?.content?.trim() || 'Bağlantı başarılı.';
  return {
    provider: label,
    model: data.model || model,
    outputText,
    latencyMs: Date.now() - started,
  };
}

// 1b. Live LLM Test / Hook Generator (All 8 Free + Budget + Pro LLMs)
export async function testExternalLlm(
  providerId: string,
  promptTr: string
): Promise<{ provider: string; model: string; outputText: string; latencyMs: number }> {
  const cleanPrompt =
    promptTr.trim() ||
    'İstanbul Boğazı altında keşfedilen gizemli sinyal hakkında 2 cümlelik çarpıcı Türkçe Shorts açılış kancası yaz.';
  return callExternalLlmText(
    providerId,
    'Sen sinematik Türkçe kısa video senaristisin. Kısa, güçlü ve doğal Türkçe yaz.',
    cleanPrompt,
    { maxTokens: 240, temperature: 0.8 }
  );
}

// 2. Live Image Generation (Ücretsiz Pollinations → Ekonomik fal/Together/Replicate → Pro FLUX Ultra & OpenAI)
export async function generateSceneImageExternal(
  providerId: string,
  promptEn: string,
  aspectRatio: '9:16' | '16:9'
): Promise<{ dataUrl: string; provider: string; modelUsed: string; estimatedUsd: number }> {
  const cleanPrompt = `${promptEn.trim()}, ultra-detailed 35mm cinema still, realistic lighting, no text, no watermark`;
  const width = aspectRatio === '9:16' ? 768 : 1280;
  const height = aspectRatio === '9:16' ? 1344 : 720;

  if (providerId === 'fal_flux_schnell' || providerId === 'fal_flux_pro') {
    const falKey = (getProviderCredential('FAL_KEY') || '').trim();
    if (!falKey) {
      throw new Error('FAL_KEY tanımlı değil. fal.ai/dashboard/keys adresinden anahtar alıp Secrets paneline ekleyin.');
    }
    const isUltra = providerId === 'fal_flux_pro';
    const endpoint = isUltra
      ? 'https://fal.run/fal-ai/flux-pro/v1.1-ultra'
      : 'https://fal.run/fal-ai/flux/schnell';
    const payload = isUltra
      ? {
          prompt: cleanPrompt,
          aspect_ratio: aspectRatio,
          num_images: 1,
          raw: true,
          enable_safety_checker: true,
        }
      : {
          prompt: cleanPrompt,
          image_size: aspectRatio === '9:16' ? 'portrait_16_9' : 'landscape_16_9',
          num_inference_steps: 4,
          num_images: 1,
          enable_safety_checker: true,
        };
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Key ${falKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      throw new Error(`fal.ai FLUX hatası (HTTP ${res.status}): ${errTxt.slice(0, 180)}`);
    }
    const json = (await res.json()) as { images?: { url?: string }[] };
    const imgUrl = json.images?.[0]?.url;
    if (!imgUrl) throw new Error('fal.ai görsel URL döndürmedi.');
    const imgRes = await fetch(imgUrl);
    if (!imgRes.ok) throw new Error('fal.ai görseli indirilemedi.');
    const mime = imgRes.headers.get('content-type') || 'image/jpeg';
    const b64 = Buffer.from(await imgRes.arrayBuffer()).toString('base64');
    return {
      dataUrl: `data:${mime};base64,${b64}`,
      provider: isUltra ? 'fal.ai Pro' : 'fal.ai',
      modelUsed: isUltra ? 'fal-ai/flux-pro/v1.1-ultra' : 'fal-ai/flux/schnell',
      estimatedUsd: isUltra ? 0.06 : 0.003,
    };
  }

  if (providerId === 'openai_image') {
    const apiKey = (getProviderCredential('OPENAI_API_KEY') || '').trim();
    if (!apiKey) {
      throw new Error(
        'OPENAI_API_KEY tanımlı değil. platform.openai.com/api-keys adresinden anahtar alıp Settings → Secrets paneline ekleyin.'
      );
    }
    const size = aspectRatio === '9:16' ? '1024x1536' : '1536x1024';
    const res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-image-1',
        prompt: cleanPrompt,
        n: 1,
        size,
        quality: 'medium',
      }),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      throw new Error(`OpenAI Image hatası (HTTP ${res.status}): ${errTxt.slice(0, 180)}`);
    }
    const json = (await res.json()) as { data?: { b64_json?: string; url?: string }[] };
    const first = json.data?.[0];
    if (first?.b64_json) {
      return {
        dataUrl: `data:image/png;base64,${first.b64_json}`,
        provider: 'OpenAI Pro',
        modelUsed: 'gpt-image-1',
        estimatedUsd: 0.06,
      };
    }
    if (first?.url) {
      const imgRes = await fetch(first.url);
      if (imgRes.ok) {
        const mime = imgRes.headers.get('content-type') || 'image/png';
        const b64 = Buffer.from(await imgRes.arrayBuffer()).toString('base64');
        return {
          dataUrl: `data:${mime};base64,${b64}`,
          provider: 'OpenAI Pro',
          modelUsed: 'gpt-image-1',
          estimatedUsd: 0.06,
        };
      }
    }
    throw new Error('OpenAI Image geçerli görsel verisi döndürmedi.');
  }

  if (providerId === 'together_flux') {
    const apiKey = (getProviderCredential('TOGETHER_API_KEY') || '').trim();
    if (!apiKey) {
      throw new Error(
        'TOGETHER_API_KEY tanımlı değil. api.together.xyz/settings/api-keys adresinden anahtar alıp Secrets paneline ekleyin.'
      );
    }
    const res = await fetch('https://api.together.xyz/v1/images/generations', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'black-forest-labs/FLUX.1-schnell',
        prompt: cleanPrompt,
        width,
        height,
        steps: 4,
        n: 1,
        response_format: 'b64_json',
      }),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      throw new Error(`Together FLUX hatası (HTTP ${res.status}): ${errTxt.slice(0, 180)}`);
    }
    const json = (await res.json()) as { data?: { b64_json?: string }[] };
    const b64 = json.data?.[0]?.b64_json;
    if (!b64) throw new Error('Together FLUX görsel verisi döndürmedi.');
    return {
      dataUrl: `data:image/jpeg;base64,${b64}`,
      provider: 'Together AI',
      modelUsed: 'FLUX.1-schnell',
      estimatedUsd: 0.003,
    };
  }

  if (providerId === 'replicate_flux') {
    const repToken = (getProviderCredential('REPLICATE_API_TOKEN') || '').trim();
    if (!repToken) {
      throw new Error(
        'REPLICATE_API_TOKEN tanımlı değil. replicate.com/account/api-tokens adresinden anahtar alıp Secrets paneline ekleyin.'
      );
    }
    const res = await fetch('https://api.replicate.com/v1/models/black-forest-labs/flux-schnell/predictions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${repToken}`,
        'Content-Type': 'application/json',
        Prefer: 'wait=60',
      },
      body: JSON.stringify({
        input: {
          prompt: cleanPrompt,
          aspect_ratio: aspectRatio,
          num_outputs: 1,
          output_format: 'webp',
        },
      }),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      throw new Error(`Replicate FLUX hatası (HTTP ${res.status}): ${errTxt.slice(0, 180)}`);
    }
    const json = (await res.json()) as { output?: string | string[] };
    const imgUrl = Array.isArray(json.output) ? json.output[0] : json.output;
    if (!imgUrl || typeof imgUrl !== 'string') {
      throw new Error('Replicate FLUX görsel URL döndürmedi.');
    }
    const imgRes = await fetch(imgUrl);
    if (!imgRes.ok) throw new Error('Replicate FLUX görseli indirilemedi.');
    const mime = imgRes.headers.get('content-type') || 'image/webp';
    const b64 = Buffer.from(await imgRes.arrayBuffer()).toString('base64');
    return {
      dataUrl: `data:${mime};base64,${b64}`,
      provider: 'Replicate',
      modelUsed: 'black-forest-labs/flux-schnell',
      estimatedUsd: 0.003,
    };
  }

  const pollKey = (getProviderCredential('POLLINATIONS_API_KEY') || '').trim();
  if (!pollKey) throw new Error('Pollinations görsel üretimi için POLLINATIONS_API_KEY tanımlayın.');
  const model = 'black-forest-labs/flux.1-schnell';
  const pollUrl = new URL(`https://gen.pollinations.ai/image/${encodeURIComponent(cleanPrompt)}`);
  pollUrl.search = new URLSearchParams({
    width: String(width),
    height: String(height),
    model,
  }).toString();
  const res = await fetch(pollUrl, {
    headers: { Authorization: `Bearer ${pollKey}` },
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) {
    if (res.status === 401) throw new Error('Pollinations API anahtarı geçersiz veya yetkisiz.');
    if (res.status === 402) throw new Error('Pollinations hesap kotası veya bakiyesi yetersiz.');
    throw new Error(`Pollinations görsel üretemedi (HTTP ${res.status}).`);
  }
  const mime = res.headers.get('content-type')?.split(';')[0] || '';
  const buf = Buffer.from(await res.arrayBuffer());
  if (!/^image\/(png|jpeg|webp)$/.test(mime) || buf.length < 1000) {
    throw new Error('Pollinations.ai geçerli bir görsel döndürmedi.');
  }
  return {
    dataUrl: `data:${mime};base64,${buf.toString('base64')}`,
    provider: 'Pollinations.ai',
    modelUsed: model,
    estimatedUsd: 0.0,
  };
}

export interface VideoGenerationOptions {
  cinematicMotion?: boolean;
  outputQuality?: VideoOutputQuality;
}

export interface VideoMotionPayloadSpec {
  provider:
    | 'fal_wan_flash'
    | 'fal_ltx_fast'
    | 'fal_kling_pro'
    | 'replicate_wan'
    | 'siliconflow_wan'
    | 'luma_ray2'
    | 'runway_gen4';
  motionProfile: 'high_motion' | 'standard';
  outputQuality: VideoOutputQuality;
  qualityLabel: string;
  modelName: string;
  endpointUrl: string;
  estimatedUsd: number;
  motionParamsSummary: string;
  payload: Record<string, unknown>;
}

const QUALITY_LABELS: Record<VideoOutputQuality, string> = {
  draft: 'Draft (Fast)',
  hd: 'HD (Standard)',
  '4k': '4K (Premium)',
};

export function normalizeVideoOutputQuality(raw?: unknown): VideoOutputQuality {
  if (raw === 'draft' || raw === 'hd' || raw === '4k') return raw;
  return 'hd';
}

/**
 * Builds provider-specific request payloads for Fal.ai, Replicate, and SiliconFlow
 * combining both `outputQuality` ('draft' | 'hd' | '4k') and `cinematicMotion` (high-motion).
 */
export function buildVideoMotionPayload(
  providerId:
    | 'fal_wan_flash'
    | 'fal_ltx_fast'
    | 'fal_kling_pro'
    | 'replicate_wan'
    | 'siliconflow_wan'
    | 'luma_ray2'
    | 'runway_gen4',
  promptEn: string,
  aspectRatio: '9:16' | '16:9',
  cinematicMotion: boolean,
  outputQuality: VideoOutputQuality = 'hd'
): VideoMotionPayloadSpec {
  const highMotion = Boolean(cinematicMotion);
  const quality = normalizeVideoOutputQuality(outputQuality);
  const qualityLabel = QUALITY_LABELS[quality];

  const qualityPromptSuffix =
    quality === '4k'
      ? ', 4K UHD cinema master, razor-sharp optical clarity, fine 35mm film grain, rich HDR lighting'
      : quality === 'hd'
        ? ', crisp HD 35mm film quality, clean cinematic lighting'
        : ', fast preview render, clean framing';

  const motionPrompt = highMotion
    ? `${promptEn.trim()}, dynamic high-motion cinematic tracking shot, fluid 24fps camera movement, natural motion blur, kinetic energy, realistic physics${qualityPromptSuffix}`
    : `${promptEn.trim()}, smooth cinematic camera movement, natural physics${qualityPromptSuffix}`;

  if (providerId === 'fal_wan_flash') {
    const fps = quality === '4k' || highMotion ? 24 : 16;
    const numFrames =
      quality === '4k' ? 100 : quality === 'draft' ? (highMotion ? 81 : 65) : highMotion ? 100 : 81;
    const steps =
      quality === '4k' ? 40 : quality === 'draft' ? (highMotion ? 22 : 18) : highMotion ? 32 : 26;
    const shift =
      quality === '4k'
        ? highMotion
          ? 8.0
          : 6.0
        : quality === 'draft'
          ? highMotion
            ? 6.0
            : 3.5
          : highMotion
            ? 7.0
            : 5.0;
    const resolution = quality === 'draft' ? '480p' : '720p';
    const estimatedUsd = quality === '4k' ? 0.32 : quality === 'draft' ? 0.14 : 0.2;

    return {
      provider: 'fal_wan_flash',
      motionProfile: highMotion ? 'high_motion' : 'standard',
      outputQuality: quality,
      qualityLabel,
      modelName: 'fal-ai/wan-t2v',
      endpointUrl: 'https://fal.run/fal-ai/wan-t2v',
      estimatedUsd,
      motionParamsSummary: `${qualityLabel} · ${resolution} · ${fps} FPS · ${numFrames} kare · shift ${shift.toFixed(1)} · ${steps} adım`,
      payload: {
        prompt: motionPrompt,
        negative_prompt:
          highMotion || quality === '4k'
            ? 'static, frozen, low fps, choppy, slideshow, blurry, compression artifacts, watermark, distorted'
            : 'static, frozen, blurry, watermark, distorted',
        aspect_ratio: aspectRatio,
        resolution,
        frames_per_second: fps,
        num_frames: numFrames,
        num_inference_steps: steps,
        shift,
        ...(highMotion || quality === '4k' ? { enable_prompt_expansion: true } : {}),
      },
    };
  }

  if (providerId === 'fal_ltx_fast') {
    const fps = quality === '4k' || highMotion ? 24 : quality === 'hd' ? 24 : 16;
    const numFrames =
      quality === '4k' ? 121 : quality === 'draft' ? (highMotion ? 97 : 65) : highMotion ? 121 : 97;
    const steps =
      quality === '4k' ? 44 : quality === 'draft' ? 18 : highMotion ? 36 : 28;
    const guidanceScale = quality === '4k' ? 4.0 : quality === 'draft' ? 3.0 : 3.5;
    const estimatedUsd = quality === '4k' ? 0.42 : quality === 'draft' ? 0.2 : 0.3;

    return {
      provider: 'fal_ltx_fast',
      motionProfile: highMotion ? 'high_motion' : 'standard',
      outputQuality: quality,
      qualityLabel,
      modelName: 'fal-ai/ltx-video',
      endpointUrl: 'https://fal.run/fal-ai/ltx-video',
      estimatedUsd,
      motionParamsSummary: `${qualityLabel} · ${fps} FPS · ${numFrames} kare · ${steps} adım · CFG ${guidanceScale.toFixed(1)}`,
      payload: {
        prompt: motionPrompt,
        negative_prompt:
          highMotion || quality === '4k'
            ? 'static, slideshow, choppy, low fps, blurry, artifacts, watermark, low quality'
            : 'static, slideshow, blurry, watermark, low quality',
        aspect_ratio: aspectRatio,
        fps,
        num_frames: numFrames,
        num_inference_steps: steps,
        guidance_scale: guidanceScale,
        ...(highMotion || quality === '4k' ? { expand_prompt: true } : {}),
      },
    };
  }

  if (providerId === 'replicate_wan') {
    const isPremium720 = quality === '4k';
    const modelName = isPremium720
      ? 'wavespeedai/wan-2.1-t2v-720p'
      : 'wavespeedai/wan-2.1-t2v-480p';
    const endpointUrl = `https://api.replicate.com/v1/models/${modelName}/predictions`;
    const fps = isPremium720 || highMotion ? 24 : 16;
    const numFrames =
      isPremium720 ? 100 : quality === 'draft' ? (highMotion ? 81 : 65) : highMotion ? 100 : 81;
    const sampleSteps =
      isPremium720 ? 40 : quality === 'draft' ? 18 : highMotion ? 32 : 26;
    const sampleShift =
      isPremium720
        ? highMotion
          ? 8
          : 6
        : quality === 'draft'
          ? highMotion
            ? 6
            : 3
          : highMotion
            ? 7
            : 5;
    const fastMode =
      isPremium720 || highMotion ? 'Off' : quality === 'draft' ? 'Fast' : 'Balanced';
    const sampleGuideScale = isPremium720 ? 6.0 : highMotion ? 5.5 : 5.0;
    const estimatedUsd = isPremium720 ? 0.24 : quality === 'draft' ? 0.06 : 0.09;

    return {
      provider: 'replicate_wan',
      motionProfile: highMotion ? 'high_motion' : 'standard',
      outputQuality: quality,
      qualityLabel,
      modelName,
      endpointUrl,
      estimatedUsd,
      motionParamsSummary: `${qualityLabel} · ${isPremium720 ? '720p Pro' : '480p'} · ${fps} FPS · ${numFrames} kare · shift ${sampleShift} · ${sampleSteps} adım · fast_mode ${fastMode}`,
      payload: {
        input: {
          prompt: motionPrompt,
          aspect_ratio: aspectRatio,
          frames_per_second: fps,
          num_frames: numFrames,
          sample_shift: sampleShift,
          sample_steps: sampleSteps,
          sample_guide_scale: sampleGuideScale,
          fast_mode: fastMode,
        },
      },
    };
  }

  if (providerId === 'fal_kling_pro') {
    const duration = quality === '4k' ? '10' : '5';
    const cfgScale = quality === '4k' ? 0.65 : highMotion ? 0.55 : 0.5;
    const estimatedUsd = duration === '10' ? 1.4 : 0.7;

    return {
      provider: 'fal_kling_pro',
      motionProfile: highMotion ? 'high_motion' : 'standard',
      outputQuality: quality,
      qualityLabel,
      modelName: 'fal-ai/kling-video/v2.1/master/text-to-video',
      endpointUrl: 'https://fal.run/fal-ai/kling-video/v2.1/master/text-to-video',
      estimatedUsd,
      motionParamsSummary: `${qualityLabel} · Kling 2.1 Master · ${duration} sn · CFG ${cfgScale.toFixed(2)} · ${highMotion ? 'High-Motion' : 'Standart'}`,
      payload: {
        prompt: motionPrompt,
        negative_prompt:
          'blurry, low quality, distorted faces, static slideshow, choppy frame rate, watermark, text',
        aspect_ratio: aspectRatio,
        duration,
        cfg_scale: cfgScale,
      },
    };
  }

  if (providerId === 'luma_ray2') {
    const model = quality === 'draft' ? 'ray-flash-2' : 'ray-2';
    const resolution = quality === '4k' ? '1080p' : quality === 'draft' ? '540p' : '720p';
    const duration = quality === '4k' ? '9s' : '5s';
    const estimatedUsd = quality === '4k' ? 0.85 : quality === 'draft' ? 0.25 : 0.5;

    return {
      provider: 'luma_ray2',
      motionProfile: highMotion ? 'high_motion' : 'standard',
      outputQuality: quality,
      qualityLabel,
      modelName: model,
      endpointUrl: 'https://api.lumalabs.ai/dream-machine/v1/generations',
      estimatedUsd,
      motionParamsSummary: `${qualityLabel} · Luma ${model} · ${resolution} · ${duration} · ${highMotion ? 'High-Motion' : 'Standart'}`,
      payload: {
        prompt: motionPrompt,
        model,
        resolution,
        duration,
        aspect_ratio: aspectRatio,
        loop: false,
      },
    };
  }

  if (providerId === 'runway_gen4') {
    const ratio = aspectRatio === '9:16' ? '720:1280' : '1280:720';
    const duration = quality === '4k' ? 10 : 5;
    const estimatedUsd = duration === 10 ? 0.7 : 0.35;

    return {
      provider: 'runway_gen4',
      motionProfile: highMotion ? 'high_motion' : 'standard',
      outputQuality: quality,
      qualityLabel,
      modelName: 'gen4_turbo',
      endpointUrl: 'https://api.dev.runwayml.com/v1/text_to_video',
      estimatedUsd,
      motionParamsSummary: `${qualityLabel} · Runway Gen-4 Turbo · ${ratio} · ${duration} sn · ${highMotion ? 'High-Motion' : 'Standart'}`,
      payload: {
        model: 'gen4_turbo',
        promptText: motionPrompt.slice(0, 990),
        ratio,
        duration,
      },
    };
  }

  const sfSize =
    quality === 'draft'
      ? aspectRatio === '9:16'
        ? '480x832'
        : '832x480'
      : aspectRatio === '9:16'
        ? '720x1280'
        : '1280x720';
  const sfUsd = quality === 'draft' ? 0.16 : 0.21;

  return {
    provider: 'siliconflow_wan',
    motionProfile: highMotion ? 'high_motion' : 'standard',
    outputQuality: quality,
    qualityLabel,
    modelName: 'Wan-AI/Wan2.1-T2V-14B-Turbo',
    endpointUrl: 'https://api.siliconflow.com/v1/video/submit',
    estimatedUsd: sfUsd,
    motionParamsSummary: `${qualityLabel} · ${sfSize} · ${highMotion ? 'High-Motion' : 'Standart'}`,
    payload: {
      model: 'Wan-AI/Wan2.1-T2V-14B-Turbo',
      prompt: motionPrompt,
      image_size: sfSize,
    },
  };
}

// Helper: SiliconFlow Wan2.1 14B Turbo ($0.21 flat per clip)
async function callSiliconFlowVideo(
  promptEn: string,
  aspectRatio: '9:16' | '16:9',
  cinematicMotion = false,
  outputQuality: VideoOutputQuality = 'hd'
): Promise<{
  videoUrl: string;
  provider: string;
  modelUsed: string;
  estimatedUsd: number;
  motionProfile: 'high_motion' | 'standard';
  outputQuality: VideoOutputQuality;
  motionParamsSummary: string;
}> {
  const apiKey = (getProviderCredential('SILICONFLOW_API_KEY') || '').trim();
  if (!apiKey) {
    throw new Error(
      'SILICONFLOW_API_KEY tanımlı değil. cloud.siliconflow.com/account/ak adresinden anahtar alıp Secrets paneline ekleyin.'
    );
  }
  const spec = buildVideoMotionPayload(
    'siliconflow_wan',
    promptEn,
    aspectRatio,
    cinematicMotion,
    outputQuality
  );
  const submitRes = await fetch(spec.endpointUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(spec.payload),
  });
  if (!submitRes.ok) {
    const errTxt = await submitRes.text().catch(() => '');
    throw new Error(`SiliconFlow video gönderim hatası (HTTP ${submitRes.status}): ${errTxt.slice(0, 180)}`);
  }
  const submitData = (await submitRes.json()) as { requestId?: string };
  const requestId = submitData.requestId;
  if (!requestId) {
    throw new Error('SiliconFlow requestId döndürmedi.');
  }

  // Poll up to ~48 seconds for video completion
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await new Promise((r) => setTimeout(r, 4000));
    const statusRes = await fetch('https://api.siliconflow.com/v1/video/status', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requestId }),
    });
    if (!statusRes.ok) continue;
    const statusJson = (await statusRes.json()) as {
      status?: string;
      results?: { videos?: { url?: string }[] };
      reason?: string;
    };
    if (statusJson.status === 'Succeed') {
      const videoUrl = statusJson.results?.videos?.[0]?.url;
      if (videoUrl) {
        return {
          videoUrl,
          provider: 'SiliconFlow',
          modelUsed: spec.modelName,
          estimatedUsd: spec.estimatedUsd,
          motionProfile: spec.motionProfile,
          outputQuality: spec.outputQuality,
          motionParamsSummary: spec.motionParamsSummary,
        };
      }
    }
    if (statusJson.status === 'Failed') {
      throw new Error(`SiliconFlow video üretimi başarısız: ${statusJson.reason || 'bilinmeyen hata'}`);
    }
  }
  throw new Error('SiliconFlow video işlemi zaman aşımına uğradı; lütfen birkaç saniye sonra tekrar deneyin.');
}

// 3. Live Moving Video Generation — ÖNCE ÜCRETSİZ ($0) → SONRA EN UCUZ BULUT MP4
export async function generateSceneVideoExternal(
  providerId: string,
  promptEn: string,
  aspectRatio: '9:16' | '16:9',
  options: VideoGenerationOptions = {}
): Promise<{
  videoUrl: string;
  provider: string;
  modelUsed: string;
  estimatedUsd: number;
  motionProfile: 'high_motion' | 'standard';
  outputQuality: VideoOutputQuality;
  motionParamsSummary: string;
}> {
  const cinematicMotion = Boolean(options.cinematicMotion);
  const outputQuality = normalizeVideoOutputQuality(options.outputQuality);

  // Automatic Free-First → Cheapest Cloud Waterfall
  if (providerId === 'auto_cheapest' || providerId === 'local_framepack' || providerId === 'local_comfyui') {
    const orientation = aspectRatio === '9:16' ? 'portrait' : 'landscape';
    const stockQuery = promptEn
      .replace(/[^a-zA-Z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 3)
      .slice(0, 4)
      .join(' ') || 'cinematic night city';

    // Tier 1 ($0 FREE): Pexels Commercial HD/4K Stock MP4 (when not forcing AI high-motion/4k or when no paid video key exists)
    const hasCloudAiVideoKey = Boolean(
      (getProviderCredential('REPLICATE_API_TOKEN') || '').trim() ||
        (getProviderCredential('FAL_KEY') || '').trim() ||
        (getProviderCredential('SILICONFLOW_API_KEY') || '').trim() ||
        (getProviderCredential('LUMA_API_KEY') || '').trim() ||
        (getProviderCredential('RUNWAYML_API_SECRET') || '').trim()
    );

    if ((!cinematicMotion && outputQuality !== '4k') || !hasCloudAiVideoKey) {
      if ((getProviderCredential('PEXELS_API_KEY') || '').trim()) {
        try {
          const clips = await searchCommercialStockVideos(
            'pexels_free',
            stockQuery,
            orientation,
            outputQuality
          );
          if (clips.length > 0) {
            return {
              videoUrl: clips[0].videoUrl,
              provider: 'Pexels B-Roll ($0 Ücretsiz)',
              modelUsed: `Pexels ${outputQuality.toUpperCase()} · ${clips[0].author}`,
              estimatedUsd: 0.0,
              motionProfile: cinematicMotion ? 'high_motion' : 'standard',
              outputQuality,
              motionParamsSummary: `${QUALITY_LABELS[outputQuality]} · ${clips[0].width}×${clips[0].height} MP4`,
            };
          }
        } catch {
          // Fall through to next tier
        }
      }

      if ((getProviderCredential('PIXABAY_API_KEY') || '').trim()) {
        try {
          const clips = await searchCommercialStockVideos(
            'pixabay_free',
            stockQuery,
            orientation,
            outputQuality
          );
          if (clips.length > 0) {
            return {
              videoUrl: clips[0].videoUrl,
              provider: 'Pixabay HD B-Roll ($0 Ücretsiz)',
              modelUsed: `Pixabay HD · ${clips[0].author}`,
              estimatedUsd: 0.0,
              motionProfile: cinematicMotion ? 'high_motion' : 'standard',
              outputQuality,
              motionParamsSummary: `${QUALITY_LABELS[outputQuality]} · ${clips[0].width}×${clips[0].height} MP4`,
            };
          }
        } catch {
          // Fall through to cheapest cloud AI video
        }
      }
    }

    // Tier 3 (Cheapest Paid Cloud AI): Replicate WaveSpeed Wan 2.1
    if ((getProviderCredential('REPLICATE_API_TOKEN') || '').trim()) {
      return generateSceneVideoExternal('replicate_wan', promptEn, aspectRatio, {
        cinematicMotion,
        outputQuality,
      });
    }

    // Tier 4: fal.ai Wan Flash
    if ((getProviderCredential('FAL_KEY') || '').trim()) {
      return generateSceneVideoExternal('fal_wan_flash', promptEn, aspectRatio, {
        cinematicMotion,
        outputQuality,
      });
    }

    // Tier 5: SiliconFlow Wan 2.1 Turbo
    if ((getProviderCredential('SILICONFLOW_API_KEY') || '').trim()) {
      return callSiliconFlowVideo(promptEn, aspectRatio, cinematicMotion, outputQuality);
    }

    // Tier 6 (Pro Flagship Paid): Runway Gen-4 Turbo or Luma Ray 2
    if ((getProviderCredential('RUNWAYML_API_SECRET') || '').trim()) {
      return generateSceneVideoExternal('runway_gen4', promptEn, aspectRatio, {
        cinematicMotion,
        outputQuality,
      });
    }

    if ((getProviderCredential('LUMA_API_KEY') || '').trim()) {
      return generateSceneVideoExternal('luma_ray2', promptEn, aspectRatio, {
        cinematicMotion,
        outputQuality,
      });
    }

    throw new Error(
      'Bulutta hareketli MP4 üretmek için henüz anahtar eklenmedi. Önce $0 ücretsiz PEXELS_API_KEY veya AI video için REPLICATE_API_TOKEN / FAL_KEY / SILICONFLOW_API_KEY / RUNWAYML_API_SECRET / LUMA_API_KEY ekleyin; ya da Windows bilgisayarınızda FramePack/ComfyUI ($0) kullanın.'
    );
  }

  if (providerId === 'siliconflow_wan') {
    return callSiliconFlowVideo(promptEn, aspectRatio, cinematicMotion, outputQuality);
  }

  if (
    providerId === 'fal_wan_flash' ||
    providerId === 'fal_ltx_fast' ||
    providerId === 'fal_kling_pro'
  ) {
    const falKey = (getProviderCredential('FAL_KEY') || '').trim();
    if (!falKey) {
      throw new Error(
        'FAL_KEY tanımlı değil. fal.ai/dashboard/keys adresinden anahtar alıp Settings → Secrets paneline ekleyin.'
      );
    }
    const spec = buildVideoMotionPayload(
      providerId,
      promptEn,
      aspectRatio,
      cinematicMotion,
      outputQuality
    );

    const res = await fetch(spec.endpointUrl, {
      method: 'POST',
      headers: {
        Authorization: `Key ${falKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(spec.payload),
    });

    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      throw new Error(`fal.ai video üretimi hatası (HTTP ${res.status}): ${errTxt.slice(0, 200)}`);
    }

    const data = (await res.json()) as { video?: { url?: string } };
    const videoUrl = data.video?.url;
    if (!videoUrl) {
      throw new Error('fal.ai video URL döndürmedi.');
    }
    return {
      videoUrl,
      provider: providerId === 'fal_kling_pro' ? 'Kling 2.1 Master (fal.ai)' : 'fal.ai',
      modelUsed: spec.modelName,
      estimatedUsd: spec.estimatedUsd,
      motionProfile: spec.motionProfile,
      outputQuality: spec.outputQuality,
      motionParamsSummary: spec.motionParamsSummary,
    };
  }

  if (providerId === 'luma_ray2') {
    const apiKey = (getProviderCredential('LUMA_API_KEY') || '').trim();
    if (!apiKey) {
      throw new Error(
        'LUMA_API_KEY tanımlı değil. lumalabs.ai/dream-machine/api/keys adresinden anahtar alıp Settings → Secrets paneline ekleyin.'
      );
    }
    const spec = buildVideoMotionPayload(
      'luma_ray2',
      promptEn,
      aspectRatio,
      cinematicMotion,
      outputQuality
    );
    const submitRes = await fetch(spec.endpointUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(spec.payload),
    });
    if (!submitRes.ok) {
      const errTxt = await submitRes.text().catch(() => '');
      throw new Error(`Luma Ray 2 hatası (HTTP ${submitRes.status}): ${errTxt.slice(0, 200)}`);
    }
    const job = (await submitRes.json()) as { id?: string; state?: string; assets?: { video?: string } };
    if (job.assets?.video) {
      return {
        videoUrl: job.assets.video,
        provider: 'Luma Dream Machine',
        modelUsed: spec.modelName,
        estimatedUsd: spec.estimatedUsd,
        motionProfile: spec.motionProfile,
        outputQuality: spec.outputQuality,
        motionParamsSummary: spec.motionParamsSummary,
      };
    }
    const jobId = job.id;
    if (!jobId || !/^[a-zA-Z0-9_-]{6,80}$/.test(jobId)) {
      throw new Error('Luma Ray 2 geçerli bir görev kimliği döndürmedi.');
    }
    for (let attempt = 0; attempt < 15; attempt += 1) {
      await new Promise((r) => setTimeout(r, 4000));
      const pollRes = await fetch(
        `https://api.lumalabs.ai/dream-machine/v1/generations/${encodeURIComponent(jobId)}`,
        {
          headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        }
      );
      if (!pollRes.ok) continue;
      const pollData = (await pollRes.json()) as {
        state?: string;
        failure_reason?: string;
        assets?: { video?: string };
      };
      if (pollData.state === 'completed' && pollData.assets?.video) {
        return {
          videoUrl: pollData.assets.video,
          provider: 'Luma Dream Machine',
          modelUsed: spec.modelName,
          estimatedUsd: spec.estimatedUsd,
          motionProfile: spec.motionProfile,
          outputQuality: spec.outputQuality,
          motionParamsSummary: spec.motionParamsSummary,
        };
      }
      if (pollData.state === 'failed') {
        throw new Error(`Luma Ray 2 üretimi başarısız: ${pollData.failure_reason || 'bilinmeyen hata'}`);
      }
    }
    throw new Error('Luma Ray 2 video üretimi zaman aşımına uğradı; lütfen birkaç saniye sonra tekrar deneyin.');
  }

  if (providerId === 'runway_gen4') {
    const apiKey = (getProviderCredential('RUNWAYML_API_SECRET') || '').trim();
    if (!apiKey) {
      throw new Error(
        'RUNWAYML_API_SECRET tanımlı değil. dev.runwayml.com adresinden anahtar alıp Settings → Secrets paneline ekleyin.'
      );
    }
    const spec = buildVideoMotionPayload(
      'runway_gen4',
      promptEn,
      aspectRatio,
      cinematicMotion,
      outputQuality
    );
    const submitRes = await fetch(spec.endpointUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'X-Runway-Version': '2024-11-06',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(spec.payload),
    });
    if (!submitRes.ok) {
      const errTxt = await submitRes.text().catch(() => '');
      throw new Error(`Runway Gen-4 hatası (HTTP ${submitRes.status}): ${errTxt.slice(0, 200)}`);
    }
    const created = (await submitRes.json()) as { id?: string };
    const taskId = created.id;
    if (!taskId || !/^[a-zA-Z0-9_-]{6,80}$/.test(taskId)) {
      throw new Error('Runway Gen-4 geçerli bir görev kimliği döndürmedi.');
    }
    for (let attempt = 0; attempt < 15; attempt += 1) {
      await new Promise((r) => setTimeout(r, 4000));
      const pollRes = await fetch(
        `https://api.dev.runwayml.com/v1/tasks/${encodeURIComponent(taskId)}`,
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'X-Runway-Version': '2024-11-06',
          },
        }
      );
      if (!pollRes.ok) continue;
      const pollData = (await pollRes.json()) as {
        status?: string;
        failure?: string;
        output?: string[];
      };
      if (pollData.status === 'SUCCEEDED' && Array.isArray(pollData.output) && pollData.output[0]) {
        return {
          videoUrl: pollData.output[0],
          provider: 'Runway Gen-4',
          modelUsed: spec.modelName,
          estimatedUsd: spec.estimatedUsd,
          motionProfile: spec.motionProfile,
          outputQuality: spec.outputQuality,
          motionParamsSummary: spec.motionParamsSummary,
        };
      }
      if (pollData.status === 'FAILED') {
        throw new Error(`Runway Gen-4 üretimi başarısız: ${pollData.failure || 'bilinmeyen hata'}`);
      }
    }
    throw new Error('Runway Gen-4 video üretimi zaman aşımına uğradı; lütfen birkaç saniye sonra tekrar deneyin.');
  }

  if (providerId === 'replicate_wan') {
    const repToken = (getProviderCredential('REPLICATE_API_TOKEN') || '').trim();
    if (!repToken) {
      throw new Error(
        'REPLICATE_API_TOKEN tanımlı değil. replicate.com/account/api-tokens adresinden anahtar alıp Secrets paneline ekleyin.'
      );
    }
    const spec = buildVideoMotionPayload(
      'replicate_wan',
      promptEn,
      aspectRatio,
      cinematicMotion,
      outputQuality
    );
    const res = await fetch(spec.endpointUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${repToken}`,
        'Content-Type': 'application/json',
        Prefer: 'wait=60',
      },
      body: JSON.stringify(spec.payload),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      throw new Error(`Replicate Wan 2.1 hatası (HTTP ${res.status}): ${errTxt.slice(0, 200)}`);
    }
    const pred = (await res.json()) as { output?: string | string[]; status?: string };
    const videoUrl = Array.isArray(pred.output) ? pred.output[0] : pred.output;
    if (!videoUrl || typeof videoUrl !== 'string') {
      throw new Error(
        `Replicate görevi henüz tamamlanmadı (durum: ${pred.status || 'processing'}). Birkaç saniye sonra tekrar deneyin.`
      );
    }
    return {
      videoUrl,
      provider: 'Replicate',
      modelUsed: spec.modelName,
      estimatedUsd: spec.estimatedUsd,
      motionProfile: spec.motionProfile,
      outputQuality: spec.outputQuality,
      motionParamsSummary: spec.motionParamsSummary,
    };
  }

  throw new Error('Desteklenmeyen video sağlayıcısı seçildi.');
}

// 4. Commercial-Safe 100% Free Stock B-Roll Search (Pexels & Pixabay)
export async function searchCommercialStockVideos(
  providerId: 'pexels_free' | 'pixabay_free',
  query: string,
  orientation: 'portrait' | 'landscape',
  outputQuality: VideoOutputQuality = 'hd'
): Promise<StockVideoItem[]> {
  const q = query.trim() || 'cinematic night city rain';

  if (providerId === 'pexels_free') {
    const key = (getProviderCredential('PEXELS_API_KEY') || '').trim();
    if (!key) {
      throw new Error(
        'PEXELS_API_KEY tanımlı değil. pexels.com/api/new adresinden ücretsiz anahtar alıp Settings → Secrets paneline ekleyin.'
      );
    }
    const url = `https://api.pexels.com/videos/search?query=${encodeURIComponent(
      q
    )}&orientation=${orientation}&per_page=6`;
    const res = await fetch(url, { headers: { Authorization: key } });
    if (!res.ok) {
      throw new Error(`Pexels API hatası (HTTP ${res.status}).`);
    }
    const data = (await res.json()) as {
      videos?: {
        id: number;
        url: string;
        image: string;
        duration: number;
        width: number;
        height: number;
        user?: { name?: string };
        video_files?: { link: string; quality: string; width: number; height: number; file_type: string }[];
      }[];
    };
    return (data.videos || [])
      .map((v): StockVideoItem | null => {
        const mp4s = (v.video_files || []).filter((f) => f.file_type === 'video/mp4');
        const sortedByArea = [...mp4s].sort(
          (a, b) => (b.width || 0) * (b.height || 0) - (a.width || 0) * (a.height || 0)
        );
        let best = mp4s[0];
        if (outputQuality === '4k') {
          best = sortedByArea[0] || mp4s[0];
        } else if (outputQuality === 'draft') {
          best =
            mp4s.find((f) => f.quality === 'sd') ||
            sortedByArea[sortedByArea.length - 1] ||
            mp4s[0];
        } else {
          best =
            mp4s.find((f) => f.quality === 'hd' && Math.max(f.width || 0, f.height || 0) <= 1920) ||
            mp4s.find((f) => f.quality === 'hd') ||
            mp4s[0];
        }
        if (!best) return null;
        return {
          id: `pexels_${v.id}`,
          provider: 'pexels',
          title: `Pexels #${v.id} (${q})`,
          durationSec: v.duration || 8,
          width: best.width || v.width,
          height: best.height || v.height,
          thumbnailUrl: v.image,
          videoUrl: best.link,
          author: v.user?.name || 'Pexels Creator',
          sourceUrl: v.url,
        };
      })
      .filter((x): x is StockVideoItem => x !== null);
  }

  const key = (getProviderCredential('PIXABAY_API_KEY') || '').trim();
  if (!key) {
    throw new Error(
      'PIXABAY_API_KEY tanımlı değil. pixabay.com/api/docs adresinden ücretsiz anahtar alıp Settings → Secrets paneline ekleyin.'
    );
  }
  const url = `https://pixabay.com/api/videos/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(
    q
  )}&per_page=6&safesearch=true`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Pixabay API hatası (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as {
    hits?: {
      id: number;
      pageURL: string;
      tags: string;
      duration: number;
      user: string;
      videos?: {
        medium?: { url: string; width: number; height: number; thumbnail: string };
        small?: { url: string; width: number; height: number; thumbnail: string };
      };
    }[];
  };
  return (data.hits || [])
    .map((h): StockVideoItem | null => {
      const vid = h.videos?.medium || h.videos?.small;
      if (!vid?.url) return null;
      return {
        id: `pixabay_${h.id}`,
        provider: 'pixabay',
        title: h.tags || `Pixabay #${h.id}`,
        durationSec: h.duration || 10,
        width: vid.width || 1280,
        height: vid.height || 720,
        thumbnailUrl: vid.thumbnail || '',
        videoUrl: vid.url,
        author: h.user || 'Pixabay',
        sourceUrl: h.pageURL,
      };
    })
    .filter((x): x is StockVideoItem => x !== null);
}

// 5. Script-Driven Pexels B-Roll Query Extraction, Suggestion & Auto-Fetch Engine
const PROMPT_STOP_WORDS = new Set([
  'the', 'and', 'with', 'from', 'into', 'over', 'under', 'near', 'that', 'this', 'very',
  'shot', 'wide', 'close', 'closeup', 'medium', 'angle', 'camera', 'tracking', 'dolly',
  'pan', 'zoom', 'slow', 'motion', 'cinematic', 'film', '35mm', 'anamorphic', 'lens',
  'lighting', 'light', 'dramatic', 'moody', 'realistic', 'photorealistic', 'ultra',
  'detailed', 'high', 'contrast', 'color', 'grading', 'depth', 'field', 'bokeh', 'frame',
  'still', 'scene', 'style', 'quality', 'natural', 'physics', 'movement', 'smooth',
  'dynamic', 'ambient', 'shadows', 'glow', 'tone', 'tones', 'shoton', 'render', '8k', '4k',
  'vertical', 'portrait', 'landscape', 'aspect', 'ratio', 'wearing', 'looking', 'towards',
  'background', 'foreground', 'slightly', 'soft', 'hard', 'warm', 'cool', 'sharp', 'focus',
]);

const TR_TO_EN_VISUAL_CUES: [RegExp, string][] = [
  [/boğaz|bogaz|deniz|su altı|sualtı|okyanus|dalga|gemi/i, 'ocean night water'],
  [/yağmur|yagmur|fırtına|firtina|ıslak|islak/i, 'rain night street'],
  [/tünel|tunel|yeraltı|yeralti|mağara|magara|geçit|gecit|mahzen/i, 'dark underground tunnel'],
  [/mutfak|masa|tezgah|ev|daire|oda|salon/i, 'moody kitchen interior'],
  [/laboratuvar|bilim|mikroskop|ekran|veri|radar|sinyal|akustik|frekans/i, 'science laboratory screen'],
  [/uzay|gezegen|yıldız|yildiz|galaksi|evren|astronot/i, 'outer space nebula'],
  [/orman|doğa|doga|ağaç|agac|dağ|dag|sis/i, 'misty dark forest'],
  [/şehir|sehir|istanbul|sokak|cadde|köprü|kopru|trafik|bina/i, 'city night street'],
  [/tarih|antik|bizans|osmanlı|osmanli|tapınak|tapinak|kale|harabe/i, 'ancient stone architecture'],
  [/ofis|toplantı|toplanti|bilgisayar|teknoloji|kod|yapay zeka|robot/i, 'futuristic technology office'],
  [/böcek|bocek|hamam böceği|mikro|yakın çekim/i, 'macro insect dark'],
  [/gece|karanlık|karanlik|gölge|golge/i, 'dark moody night'],
];

const CATEGORY_FALLBACK_QUERY: Record<string, string> = {
  'Sinematik Kısa Dizi': 'cinematic city night',
  'Viral Absürt Sinema (Hamam Böceği vb.)': 'dark apartment night',
  'Gizem ve Gerilim': 'dark foggy street',
  'Bilim Kurgu': 'futuristic neon city',
  'Tarih ve Medeniyetler': 'ancient ruins architecture',
  'Teknoloji ve Yapay Zekâ': 'futuristic technology server',
  'İlginç Bilimsel Bilgiler': 'science laboratory macro',
  'Gizemli Olaylar': 'mysterious fog night',
  'Doğa ve Uzay': 'nature space stars',
  'Özgün Mini Belgesel': 'aerial city documentary',
  'Duygusal ve Dramatik Hikâye': 'rain window silhouette',
  'Fantastik Hikâye': 'mystical forest light',
  'Eğitici ve Merak Uyandıran': 'modern library study',
};

export function extractPexelsQueriesForScene(
  scene: SceneItem,
  projectContext: { title: string; category: string }
): { primaryQuery: string; fallbackQuery: string; keywords: string[] } {
  const promptWords = (scene.visualPromptEn || '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !PROMPT_STOP_WORDS.has(w));

  const uniquePromptWords: string[] = [];
  for (const w of promptWords) {
    if (!uniquePromptWords.includes(w)) {
      uniquePromptWords.push(w);
    }
    if (uniquePromptWords.length >= 6) break;
  }

  const trSource = `${scene.location || ''} ${scene.action || ''} ${scene.narrationTr || ''}`;
  const trMappedPhrases: string[] = [];
  for (const [pattern, enPhrase] of TR_TO_EN_VISUAL_CUES) {
    if (pattern.test(trSource) && !trMappedPhrases.includes(enPhrase)) {
      trMappedPhrases.push(enPhrase);
    }
    if (trMappedPhrases.length >= 3) break;
  }

  const categoryFallback = CATEGORY_FALLBACK_QUERY[projectContext.category] || 'cinematic night city';

  const primaryQuery =
    uniquePromptWords.length >= 2
      ? uniquePromptWords.slice(0, 3).join(' ')
      : trMappedPhrases[0] || categoryFallback;

  const fallbackQuery =
    trMappedPhrases.find((p) => p !== primaryQuery) ||
    (uniquePromptWords.length >= 4 ? uniquePromptWords.slice(2, 4).join(' ') : categoryFallback);

  const keywords: string[] = [];
  const pushUnique = (q: string) => {
    const norm = q.trim().toLowerCase();
    if (norm.length >= 3 && !keywords.includes(norm)) {
      keywords.push(norm);
    }
  };

  pushUnique(primaryQuery);
  if (uniquePromptWords.length >= 2) {
    pushUnique(uniquePromptWords.slice(0, 2).join(' '));
  }
  for (const phrase of trMappedPhrases) {
    pushUnique(phrase);
  }
  pushUnique(fallbackQuery);
  pushUnique(categoryFallback);

  return {
    primaryQuery,
    fallbackQuery,
    keywords: keywords.slice(0, 5),
  };
}

function isSafePexelsVideoUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'videos.pexels.com' ||
      host.endsWith('.pexels.com') ||
      host === 'player.vimeo.com' ||
      host.endsWith('.vimeo.com')
    );
  } catch {
    return false;
  }
}

export async function suggestPexelsBrollForScript(
  video: VideoProject,
  options: { sceneNumber?: number; perScene?: number } = {}
): Promise<{
  pexelsConfigured: boolean;
  orientation: 'portrait' | 'landscape';
  suggestions: SceneBrollSuggestion[];
  notice?: string;
}> {
  const orientation: 'portrait' | 'landscape' =
    video.aspectRatio === '16:9' ? 'landscape' : 'portrait';
  const perScene = Math.min(6, Math.max(1, Number(options.perScene) || 4));
  const targetScenes =
    typeof options.sceneNumber === 'number'
      ? video.scenes.filter((sc) => sc.sceneNumber === options.sceneNumber)
      : video.scenes;

  const pexelsConfigured = Boolean((getProviderCredential('PEXELS_API_KEY') || '').trim());
  const queryCache = new Map<string, StockVideoItem[]>();
  const suggestions: SceneBrollSuggestion[] = [];

  for (const scene of targetScenes) {
    const extracted = extractPexelsQueriesForScene(scene, {
      title: video.title,
      category: video.category,
    });

    if (!pexelsConfigured) {
      suggestions.push({
        sceneNumber: scene.sceneNumber,
        location: scene.location,
        primaryQuery: extracted.primaryQuery,
        fallbackQuery: extracted.fallbackQuery,
        keywords: extracted.keywords,
        clips: [],
      });
      continue;
    }

    const fetchCached = async (q: string): Promise<StockVideoItem[]> => {
      const key = `${orientation}:${q.toLowerCase()}`;
      if (queryCache.has(key)) return queryCache.get(key)!;
      const items = await searchCommercialStockVideos('pexels_free', q, orientation);
      const safeItems = items.filter((item) => isSafePexelsVideoUrl(item.videoUrl));
      queryCache.set(key, safeItems);
      return safeItems;
    };

    let clips: StockVideoItem[] = [];
    try {
      clips = await fetchCached(extracted.primaryQuery);
      if (clips.length === 0 && extracted.fallbackQuery !== extracted.primaryQuery) {
        clips = await fetchCached(extracted.fallbackQuery);
      }
    } catch {
      clips = [];
    }

    suggestions.push({
      sceneNumber: scene.sceneNumber,
      location: scene.location,
      primaryQuery: extracted.primaryQuery,
      fallbackQuery: extracted.fallbackQuery,
      keywords: extracted.keywords,
      clips: clips.slice(0, perScene),
    });
  }

  return {
    pexelsConfigured,
    orientation,
    suggestions,
    notice: pexelsConfigured
      ? undefined
      : 'Senaryodan sahne bazlı Pexels arama önerileri çıkarıldı. Gerçek HD klipleri otomatik çekmek için pexels.com/api/new adresinden ücretsiz PEXELS_API_KEY alıp Settings → Secrets paneline ekleyin.',
  };
}

export async function autoFetchPexelsBrollForProject(
  video: VideoProject,
  options: { overwriteExisting?: boolean; sceneNumbers?: number[] } = {}
): Promise<{
  updatedScenes: SceneItem[];
  attachedCount: number;
  skippedCount: number;
  sceneMatches: {
    sceneNumber: number;
    queryUsed: string;
    clipTitle: string;
    author: string;
    videoUrl: string;
  }[];
}> {
  if (!(getProviderCredential('PEXELS_API_KEY') || '').trim()) {
    throw new Error(
      'PEXELS_API_KEY tanımlı değil. pexels.com/api/new adresinden %100 ücretsiz anahtar alıp Settings → Secrets paneline ekleyin.'
    );
  }

  const orientation: 'portrait' | 'landscape' =
    video.aspectRatio === '16:9' ? 'landscape' : 'portrait';
  const overwriteExisting = Boolean(options.overwriteExisting);
  const targetSet =
    Array.isArray(options.sceneNumbers) && options.sceneNumbers.length > 0
      ? new Set(options.sceneNumbers)
      : null;

  const queryCache = new Map<string, StockVideoItem[]>();
  const usedClipIds = new Set<string>();
  const sceneMatches: {
    sceneNumber: number;
    queryUsed: string;
    clipTitle: string;
    author: string;
    videoUrl: string;
  }[] = [];

  let attachedCount = 0;
  let skippedCount = 0;

  const fetchCached = async (q: string): Promise<StockVideoItem[]> => {
    const key = `${orientation}:${q.toLowerCase()}`;
    if (queryCache.has(key)) return queryCache.get(key)!;
    const items = await searchCommercialStockVideos('pexels_free', q, orientation);
    const safeItems = items.filter((item) => isSafePexelsVideoUrl(item.videoUrl));
    queryCache.set(key, safeItems);
    return safeItems;
  };

  const updatedScenes: SceneItem[] = [];

  for (const scene of video.scenes) {
    const inTarget = !targetSet || targetSet.has(scene.sceneNumber);
    if (!inTarget || (!overwriteExisting && scene.videoClipUrl)) {
      skippedCount += 1;
      updatedScenes.push(scene);
      continue;
    }

    const extracted = extractPexelsQueriesForScene(scene, {
      title: video.title,
      category: video.category,
    });

    let chosen: StockVideoItem | null = null;
    let queryUsed = extracted.primaryQuery;

    for (const candidateQuery of [extracted.primaryQuery, extracted.fallbackQuery]) {
      const results = await fetchCached(candidateQuery);
      if (results.length === 0) continue;
      const unused = results.find((r) => !usedClipIds.has(r.id)) || results[0];
      if (unused) {
        chosen = unused;
        queryUsed = candidateQuery;
        break;
      }
    }

    if (chosen) {
      usedClipIds.add(chosen.id);
      attachedCount += 1;
      sceneMatches.push({
        sceneNumber: scene.sceneNumber,
        queryUsed,
        clipTitle: chosen.title,
        author: chosen.author,
        videoUrl: chosen.videoUrl,
      });
      updatedScenes.push({
        ...scene,
        videoClipUrl: chosen.videoUrl,
      });
    } else {
      skippedCount += 1;
      updatedScenes.push(scene);
    }
  }

  return {
    updatedScenes,
    attachedCount,
    skippedCount,
    sceneMatches,
  };
}
