export type ContentCategory =
  | 'Sinematik Kısa Dizi'
  | 'Viral Absürt Sinema (Hamam Böceği vb.)'
  | 'Gizem ve Gerilim'
  | 'Bilim Kurgu'
  | 'Tarih ve Medeniyetler'
  | 'Teknoloji ve Yapay Zekâ'
  | 'İlginç Bilimsel Bilgiler'
  | 'Gizemli Olaylar'
  | 'Doğa ve Uzay'
  | 'Özgün Mini Belgesel'
  | 'Duygusal ve Dramatik Hikâye'
  | 'Fantastik Hikâye'
  | 'Eğitici ve Merak Uyandıran';

export const CONTENT_CATEGORIES: ContentCategory[] = [
  'Sinematik Kısa Dizi',
  'Viral Absürt Sinema (Hamam Böceği vb.)',
  'Gizem ve Gerilim',
  'Bilim Kurgu',
  'Tarih ve Medeniyetler',
  'Teknoloji ve Yapay Zekâ',
  'İlginç Bilimsel Bilgiler',
  'Gizemli Olaylar',
  'Doğa ve Uzay',
  'Özgün Mini Belgesel',
  'Duygusal ve Dramatik Hikâye',
  'Fantastik Hikâye',
  'Eğitici ve Merak Uyandıran',
];

export type VideoStatus =
  | 'taslak'
  | 'uretimde'
  | 'kalite_kontrol'
  | 'yayina_hazir'
  | 'inceleme_gerekli'
  | 'yayimlandi';

export type SceneRenderTier = 'flow_hero' | 'comfy_local' | 'animated_still';

export interface SceneItem {
  sceneNumber: number;
  startSec: number;
  endSec: number;
  location: string;
  cameraAngle: string;
  lighting: string;
  action: string;
  narrationTr: string;
  speaker: string;
  voiceRole?: 'female' | 'male';
  emotion: string;
  sfx: string;
  musicCue: string;
  visualPromptEn: string;
  renderTier: SceneRenderTier;
  estimatedCredits: number;
  previewImageUrl?: string;
  videoClipUrl?: string;
}

export interface PlatformCopy {
  title: string;
  description: string;
  hashtags: string[];
  formatTarget: string;
  aiDisclosureLabel: boolean;
}

export interface QualityCheckItem {
  id: string;
  label: string;
  passed: boolean;
  autoFixable: boolean;
  detail: string;
}

export interface VideoProject {
  id: string;
  idempotencyHash: string;
  seriesName: string;
  episodeNumber: number;
  storyMode?: 'standalone' | 'series';
  previousEpisodeId?: string;
  title: string;
  category: ContentCategory;
  targetDurationSec: number;
  actualDurationSec: number;
  aspectRatio: '9:16' | '16:9';
  visualStyleMode?: 'cinematic_video_hybrid' | 'cinematic_still_motion';
  isFictional: boolean;
  factSources: string[];
  status: VideoStatus;
  pipelineStep: number;
  estimatedFlowCredits: number;
  estimatedUsdCost: number;
  coverImageUrl: string;
  sourceTopic?: string;
  characterIds: string[];
  synopsis: string;
  scenes: SceneItem[];
  srtContent: string;
  platformCopies: {
    youtube: PlatformCopy;
    instagram: PlatformCopy;
    tiktok: PlatformCopy;
  };
  qcChecks: QualityCheckItem[];
  qcPassed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CharacterProfile {
  id: string;
  name: string;
  seriesName: string;
  role: string;
  age: number;
  appearancePromptEn: string;
  wardrobeFixed: string;
  voiceName: 'Kore' | 'Charon' | 'Fenrir' | 'Puck' | 'Zephyr';
  voiceStyleTr: string;
  backstoryTr: string;
  relationshipsTr: string;
  portraitUrl: string;
  createdAt: string;
}

export type VideoOutputQuality = 'draft' | 'hd' | '4k';

export interface AutomationSettings {
  automationEnabled: boolean;
  dailyVideoTarget: number;
  publishSlot1: string;
  publishSlot2: string;
  publishMode: 'manual_approval' | 'auto_when_verified';
  productionProfile: 'free_local' | 'google_ai_pro_hybrid' | 'premium_api';
  maxDailyFlowCredits: number;
  flowCreditBalance: number;
  videoModel: string;
  ttsEngine: string;
  defaultDurationMin: number;
  autoRetryLimit: number;
  requireAiDisclosure: boolean;
  cinematicMotion: boolean;
  videoOutputQuality: VideoOutputQuality;
}

export interface SocialAccount {
  platform: 'youtube' | 'instagram' | 'tiktok';
  displayName: string;
  accountType: string;
  oauthStatus: 'not_configured' | 'draft_only' | 'connected';
  apiName: string;
  requiredScopes: string[];
  publishPolicyNote: string;
  lastCheckedAt: string;
}

export interface PublishRecord {
  id: string;
  videoId: string;
  videoTitle: string;
  platform: 'youtube' | 'instagram' | 'tiktok';
  format: string;
  scheduledFor: string;
  status: 'kuyrukta' | 'onay_bekliyor' | 'taslak_yuklendi' | 'dogrulandi' | 'elle_yayimlandi' | 'hata';
  publishedUrl?: string;
  idempotencyKey: string;
  retryCount: number;
  verificationNote: string;
  createdAt: string;
}

export interface TopicSuggestion {
  title: string;
  category: ContentCategory;
  hookTr: string;
  seriesPotential: string;
  originalityNote: string;
  estimatedCredits: number;
  isFactBased: boolean;
  verificationNote: string;
  recommendedDurationMin: number;
}

export interface AnalyticsDay {
  date: string;
  youtubeViews: number;
  instagramViews: number;
  tiktokViews: number;
  avgRetentionPct: number;
  likes: number;
  shares: number;
}

export interface ElevenLabsVoiceOption {
  id: string;
  name: string;
  descriptionTr: string;
}

export type TtsProviderId =
  | 'ema_local'
  | 'windows_local'
  | 'edge_tts'
  | 'elevenlabs'
  | 'gemini'
  | 'openai'
  | 'cartesia'
  | 'fish_audio';

export interface AudioProvidersInfo {
  emaAvailable?: boolean;
  windowsSpeechSupported: boolean;
  edgeTtsAvailable: boolean;
  edgeVoices: { id: string; name: string; descriptionTr: string }[];
  elevenlabsConfigured: boolean;
  geminiTtsAvailable: boolean;
  openaiTtsConfigured: boolean;
  cartesiaConfigured: boolean;
  fishAudioConfigured: boolean;
  defaultElevenlabsVoiceId: string;
  elevenlabsVoices: ElevenLabsVoiceOption[];
}

export interface SynthesizedAudioResult {
  base64Audio: string;
  mimeType: string;
  provider: TtsProviderId;
  modelUsed: string;
  voiceLabel: string;
  fallbackNotice?: string;
}

export type ProviderStage = 'llm' | 'image' | 'video' | 'tts' | 'stock';

export interface ProviderCredentialField {
  name: string;
  label: string;
  url: string;
  stages: ProviderStage[];
  source: 'panel' | 'environment' | 'missing';
}

export interface ExternalProviderInfo {
  id: string;
  stage: ProviderStage;
  name: string;
  modelLabel: string;
  envVar: string | null;
  requiresKey: boolean;
  configured: boolean;
  statusLabel: 'Aktif' | 'Anahtarsız Ücretsiz' | 'Yerel Motor' | 'Secret Bekleniyor';
  costTier: 'free_zero' | 'free_tier' | 'cheapest_paid' | 'pro_premium';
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

export interface OpenSourceRepoInfo {
  id: string;
  category: 'video' | 'tts' | 'orchestration';
  name: string;
  repoSlug: string;
  githubUrl: string;
  license: string;
  hardwareRequirement: string;
  turkishSupport: string;
  summaryTr: string;
  integrationStatus: string;
}

export interface ProviderRoutingConfig {
  llm: string;
  image: string;
  video: string;
  tts: string;
  stock: string;
}

export interface ProvidersStatusResponse {
  providers: ExternalProviderInfo[];
  routing: ProviderRoutingConfig;
  githubRepos: OpenSourceRepoInfo[];
}

export interface StockVideoItem {
  id: string;
  provider: 'pexels' | 'pixabay';
  title: string;
  durationSec: number;
  width: number;
  height: number;
  thumbnailUrl: string;
  videoUrl: string;
  author: string;
  sourceUrl: string;
}

export interface SceneBrollSuggestion {
  sceneNumber: number;
  location: string;
  primaryQuery: string;
  fallbackQuery: string;
  keywords: string[];
  clips: StockVideoItem[];
}

export interface PexelsBrollSuggestResponse {
  pexelsConfigured: boolean;
  orientation: 'portrait' | 'landscape';
  suggestions: SceneBrollSuggestion[];
  notice?: string;
}

export interface PexelsAutoFetchResponse {
  video: VideoProject;
  attachedCount: number;
  skippedCount: number;
  sceneMatches: {
    sceneNumber: number;
    queryUsed: string;
    clipTitle: string;
    author: string;
    videoUrl: string;
  }[];
}

export type ActiveTab =
  | 'write_video'
  | 'overview'
  | 'production'
  | 'api_hub'
  | 'characters'
  | 'automation'
  | 'social'
  | 'analytics'
  | 'architecture';
