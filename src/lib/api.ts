import type {
  AnalyticsDay,
  AutomationSettings,
  CharacterProfile,
  ContentCategory,
  PublishRecord,
  SocialAccount,
  TopicSuggestion,
  VideoProject,
} from '../types';

export interface BootstrapData {
  settings: AutomationSettings;
  videos: VideoProject[];
  characters: CharacterProfile[];
  socialAccounts: SocialAccount[];
  publishLogs: PublishRecord[];
  analytics: AnalyticsDay[];
}

export class ApiError extends Error {
  status: number;
  code?: string;
  data?: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, data?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

export async function apiRequest<T>(
  url: string,
  token: string | null,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    if (contentType.includes('application/json')) {
      const errData = (await res.json()) as {
        error?: string;
        code?: string;
        [key: string]: unknown;
      };
      throw new ApiError(
        errData.error || `Sunucu hatası (${res.status})`,
        res.status,
        typeof errData.code === 'string' ? errData.code : undefined,
        errData
      );
    }
    throw new ApiError(`Sunucu hatası (${res.status})`, res.status);
  }
  return (await res.json()) as T;
}

export const studioApi = {
  getProviderCredentials: (token: string) =>
    apiRequest<import('../types').ProviderCredentialField[]>('/api/settings/credentials', token, { cache: 'no-store' }),

  saveProviderCredential: (token: string, name: string, value: string | null) =>
    apiRequest<import('../types').ProviderCredentialField>(
      `/api/settings/credentials/${encodeURIComponent(name)}`, token,
      { method: 'PUT', body: JSON.stringify({ value }) }
    ),

  getAuthStatus: () =>
    apiRequest<{ needsSetup: boolean; configuredViaEnv: boolean }>('/api/auth/status', null, {
      cache: 'no-store',
    }),

  setupAdmin: (password: string) =>
    apiRequest<{ token: string; message: string }>('/api/auth/setup', null, {
      method: 'POST',
      cache: 'no-store',
      body: JSON.stringify({ password }),
    }),

  login: (password: string) =>
    apiRequest<{ token: string }>('/api/auth/login', null, {
      method: 'POST',
      cache: 'no-store',
      body: JSON.stringify({ password }),
    }),

  getBootstrap: (token: string) => apiRequest<BootstrapData>('/api/studio/bootstrap', token),

  attachSceneImage: (token: string, videoId: string, sceneNumber: number, imageUrl: string) =>
    apiRequest<VideoProject>(`/api/videos/${encodeURIComponent(videoId)}/scenes/${sceneNumber}/image`, token, {
      method: 'PUT',
      body: JSON.stringify({ imageUrl }),
    }),

  saveSettings: (token: string, settings: Partial<AutomationSettings>) =>
    apiRequest<AutomationSettings>('/api/settings', token, {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  saveCharacter: (token: string, char: Partial<CharacterProfile>) =>
    apiRequest<CharacterProfile>('/api/characters', token, {
      method: 'POST',
      body: JSON.stringify(char),
    }),

  deleteCharacter: (token: string, id: string) =>
    apiRequest<{ deleted: boolean }>(`/api/characters/${encodeURIComponent(id)}`, token, {
      method: 'DELETE',
    }),

  updateVideo: (token: string, id: string, data: Partial<VideoProject>) =>
    apiRequest<VideoProject>(`/api/videos/${encodeURIComponent(id)}`, token, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  qcAutoFix: (token: string, id: string) =>
    apiRequest<VideoProject>(`/api/videos/${encodeURIComponent(id)}/qc-autofix`, token, {
      method: 'POST',
    }),

  deleteVideo: (token: string, id: string) =>
    apiRequest<{ deleted: boolean }>(`/api/videos/${encodeURIComponent(id)}`, token, {
      method: 'DELETE',
    }),

  queuePublish: (token: string, videoId: string, platforms: string[]) =>
    apiRequest<{ created: PublishRecord[]; skipped: string[] }>('/api/publish/queue', token, {
      method: 'POST',
      body: JSON.stringify({ videoId, platforms }),
    }),

  recordManualPublish: (token: string, id: string, publishedUrl: string) =>
    apiRequest<PublishRecord>(`/api/publish/${encodeURIComponent(id)}/manual`, token, {
      method: 'PUT',
      body: JSON.stringify({ publishedUrl }),
    }),

  updateSocialAccount: (token: string, platform: string, data: Partial<SocialAccount>) =>
    apiRequest<SocialAccount>(`/api/social/${encodeURIComponent(platform)}`, token, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  suggestTopics: (token: string, category: string, signal?: AbortSignal) =>
    apiRequest<{ topics: TopicSuggestion[]; sources: { title: string; uri: string }[] }>(
      '/api/ai/suggest-topics',
      token,
      {
        method: 'POST',
        body: JSON.stringify({ category }),
        signal,
      }
    ),

  generateVideo: (
    token: string,
    payload: {
      topic: string;
      category: ContentCategory;
      durationMin: number;
      seriesName?: string;
      episodeNumber?: number;
      storyMode?: 'standalone' | 'series';
      isFictional: boolean;
      characterIds: string[];
      visualStyleMode?: 'cinematic_video_hybrid' | 'cinematic_still_motion';
    },
    signal?: AbortSignal
  ) =>
    apiRequest<{ video: VideoProject; settings: AutomationSettings; llmUsed?: string }>(
      '/api/ai/generate-video',
      token,
      {
        method: 'POST',
        body: JSON.stringify(payload),
        signal,
      }
    ),

  getAudioProviders: (token: string) =>
    apiRequest<import('../types').AudioProvidersInfo>('/api/audio/providers', token),

  synthesizeSpeech: (
    token: string,
    payload: {
      text: string;
      provider?: 'auto' | import('../types').TtsProviderId;
      speed?: number;
      voiceRole?: 'female' | 'male';
      edgeVoiceId?: string;
      elevenlabsVoiceId?: string;
      geminiVoiceName?: 'Kore' | 'Charon' | 'Fenrir' | 'Puck' | 'Zephyr';
      style?: string;
      secondSpeakerText?: string;
      secondVoiceName?: 'Kore' | 'Charon' | 'Fenrir' | 'Puck' | 'Zephyr';
    },
    signal?: AbortSignal
  ) =>
    apiRequest<import('../types').SynthesizedAudioResult>('/api/audio/synthesize', token, {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),

  generateTts: (
    token: string,
    payload: {
      text: string;
      voiceName: 'Kore' | 'Charon' | 'Fenrir' | 'Puck' | 'Zephyr';
      style: string;
      secondSpeakerText?: string;
      secondVoiceName?: 'Kore' | 'Charon' | 'Fenrir' | 'Puck' | 'Zephyr';
    },
    signal?: AbortSignal
  ) =>
    apiRequest<{ base64Wav: string; mimeType: string; modelUsed: string }>(
      '/api/ai/tts',
      token,
      {
        method: 'POST',
        body: JSON.stringify(payload),
        signal,
      }
    ),

  getProvidersStatus: (token: string) =>
    apiRequest<import('../types').ProvidersStatusResponse>('/api/providers/status', token),

  saveProviderRouting: (token: string, routing: import('../types').ProviderRoutingConfig) =>
    apiRequest<import('../types').ProvidersStatusResponse>('/api/providers/routing', token, {
      method: 'PUT',
      body: JSON.stringify(routing),
    }),

  testExternalLlm: (token: string, providerId: string, promptTr?: string) =>
    apiRequest<{ provider: string; model: string; outputText: string; latencyMs: number }>(
      '/api/providers/test-llm',
      token,
      {
        method: 'POST',
        body: JSON.stringify({ providerId, promptTr }),
      }
    ),

  generateSceneImageExternal: (
    token: string,
    payload: {
      providerId?: string;
      promptEn: string;
      aspectRatio: '9:16' | '16:9';
      videoId?: string;
      sceneNumber?: number;
    }
  ) =>
    apiRequest<{
      dataUrl: string;
      provider: string;
      modelUsed: string;
      estimatedUsd: number;
      video?: VideoProject;
    }>('/api/providers/generate-image', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateSceneVideoExternal: (
    token: string,
    payload: {
      providerId?: string;
      promptEn: string;
      aspectRatio: '9:16' | '16:9';
      videoId?: string;
      sceneNumber?: number;
      cinematicMotion?: boolean;
      outputQuality?: import('../types').VideoOutputQuality;
    }
  ) =>
    apiRequest<{
      videoUrl: string;
      provider: string;
      modelUsed: string;
      estimatedUsd: number;
      motionProfile?: 'high_motion' | 'standard';
      outputQuality?: import('../types').VideoOutputQuality;
      motionParamsSummary?: string;
      video?: VideoProject;
    }>('/api/providers/generate-video', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  searchStockVideos: (
    token: string,
    payload: {
      providerId: 'pexels_free' | 'pixabay_free';
      query: string;
      orientation: 'portrait' | 'landscape';
    }
  ) =>
    apiRequest<{ items: import('../types').StockVideoItem[] }>('/api/providers/search-stock', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  suggestPexelsBroll: (
    token: string,
    payload: {
      videoId: string;
      sceneNumber?: number;
      perScene?: number;
    }
  ) =>
    apiRequest<import('../types').PexelsBrollSuggestResponse>('/api/providers/pexels-suggest', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  autoFetchPexelsBroll: (
    token: string,
    payload: {
      videoId: string;
      overwriteExisting?: boolean;
      sceneNumbers?: number[];
    }
  ) =>
    apiRequest<import('../types').PexelsAutoFetchResponse>('/api/providers/pexels-autofetch', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateStrategy: (token: string) =>
    apiRequest<{
      summary: string;
      continuationIdeas: { title: string; reason: string; targetSlot: string }[];
      retentionActions: string[];
    }>('/api/ai/channel-strategy', token, { method: 'POST' }),

  async downloadKitFile(token: string, fileId: string, filename: string): Promise<void> {
    const res = await fetch(`/api/export/kit/${encodeURIComponent(fileId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      throw new Error('Dosya indirilemedi.');
    }
    const text = await res.text();
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
