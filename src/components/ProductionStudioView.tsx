import { LocalReelsPanel } from './LocalReelsPanel';
import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
  Volume2,
  Wrench,
} from 'lucide-react';
import { studioApi } from '../lib/api';
import { getSceneVoiceRole } from '../lib/speechCast';
import { belongsToSeries, seriesKey } from '../lib/series';
import { VideoPreviewPlayer } from './VideoPreviewPlayer';
import {
  base64ToAudioAsset,
  formatFriendlyAudioError,
  getSilentWavBlobUrl,
  joinDialogueClips,
} from '../lib/audio';
import {
  CONTENT_CATEGORIES,
  type AudioProvidersInfo,
  type AutomationSettings,
  type CharacterProfile,
  type ContentCategory,
  type PublishRecord,
  type SceneBrollSuggestion,
  type SceneItem,
  type StockVideoItem,
  type TopicSuggestion,
  type TtsProviderId,
  type VideoOutputQuality,
  type VideoProject,
} from '../types';

interface ProductionStudioViewProps {
  token: string;
  videos: VideoProject[];
  characters: CharacterProfile[];
  settings: AutomationSettings;
  selectedVideoId: string;
  simple: boolean;
  writtenVideoId: string;
  onWrittenVideo: (id: string) => void;
  onOpenDetails: () => void;
  onSelectVideo: (id: string) => void;
  onVideosChanged: (next: VideoProject[]) => void;
  onDeleteVideo: (video: VideoProject) => void;
  onSettingsChanged: (next: AutomationSettings) => void;
  onPublishLogsAdded: (records: PublishRecord[]) => void;
}

type StudioSubTab = 'preview' | 'voice_srt' | 'qc' | 'social_copy';

const VIDEO_QUALITY_OPTIONS: {
  id: VideoOutputQuality;
  label: string;
  badge: string;
  summary: string;
  falSummary: (highMotion: boolean) => string;
  replicateSummary: (highMotion: boolean) => string;
  exportSummary: string;
}[] = [
  {
    id: 'draft',
    label: 'Draft (Fast)',
    badge: '480p · Hızlı',
    summary: 'Hızlı önizleme, en düşük maliyet ve kısa oluşturma süresi.',
    falSummary: (hi) => `480p · ${hi ? '24' : '16'} FPS · ${hi ? '81' : '65'} kare · ${hi ? '22' : '18'} adım (~$0.14)`,
    replicateSummary: (hi) => `wan-2.1-480p · ${hi ? '24' : '16'} FPS · 18 adım · fast_mode ${hi ? 'Off' : 'Fast'} (~$0.06)`,
    exportSummary: '540p · 1.8 Mbps WebM · Pexels SD/HD',
  },
  {
    id: 'hd',
    label: 'HD (Standard)',
    badge: '720p / 1080p',
    summary: 'Sosyal medya için dengeli keskinlik, akıcı hareket ve fiyat/performans.',
    falSummary: (hi) => `720p · ${hi ? '24' : '16'} FPS · ${hi ? '100' : '81'} kare · ${hi ? '32' : '26'} adım (~$0.20)`,
    replicateSummary: (hi) => `wan-2.1-480p · ${hi ? '24' : '16'} FPS · ${hi ? '32' : '26'} adım · fast_mode ${hi ? 'Off' : 'Balanced'} (~$0.09)`,
    exportSummary: '720p · 3.2 Mbps WebM · Pexels HD',
  },
  {
    id: '4k',
    label: '4K (Premium)',
    badge: 'Master · 24 FPS',
    summary: 'Maksimum çözünürlük, tam örnekleme adımı ve sinema mastering kalitesi.',
    falSummary: (hi) => `720p Master · 24 FPS · 100–121 kare · 40–44 adım · shift ${hi ? '8.0' : '6.0'} (~$0.32)`,
    replicateSummary: (hi) => `wan-2.1-720p Pro · 24 FPS · 100 kare · 40 adım · shift ${hi ? '8' : '6'} · Off (~$0.24)`,
    exportSummary: '1080p Full HD · 6.0 Mbps WebM · Pexels 4K UHD',
  },
];

function waitForExportMedia(
  element: HTMLVideoElement | HTMLImageElement,
  readyEvent: 'loadeddata' | 'load',
  url: string
): Promise<boolean> {
  return new Promise((resolve) => {
    const finish = (loaded: boolean) => {
      window.clearTimeout(timeout);
      element.removeEventListener(readyEvent, onLoad);
      element.removeEventListener('error', onError);
      if (!loaded) element.removeAttribute('src');
      resolve(loaded);
    };
    const onLoad = () => finish(true);
    const onError = () => finish(false);
    const timeout = window.setTimeout(onError, 10_000);
    element.addEventListener(readyEvent, onLoad);
    element.addEventListener('error', onError);
    element.src = url;
  });
}

function createExportRecorder(stream: MediaStream, videoBitsPerSecond: number) {
  const mimeType = [
    'video/mp4;codecs=avc1.420034,mp4a.40.2',
    'video/webm;codecs=vp9,opus',
    'video/webm',
  ].find((type) => MediaRecorder.isTypeSupported(type));
  if (!mimeType) throw new Error('Tarayıcı MP4 veya WebM video kaydını desteklemiyor.');

  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond });
  const extension = mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
  const chunks: Blob[] = [];
  let recordingFailed = false;
  recorder.addEventListener('error', () => { recordingFailed = true; });
  recorder.addEventListener('dataavailable', (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  });
  const done = new Promise<Blob>((resolve) => {
    recorder.addEventListener('stop', () => {
      resolve(new Blob(recordingFailed ? [] : chunks, { type: mimeType.split(';')[0] }));
    }, { once: true });
  });
  return { recorder, extension, done };
}

async function prepareExportMedia(clipUrl?: string, imageUrl?: string) {
  if (clipUrl) {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.preload = 'auto';
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    if (await waitForExportMedia(video, 'loadeddata', clipUrl)) {
      return { video, image: null };
    }
  }
  if (imageUrl) {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    if (await waitForExportMedia(image, 'load', imageUrl)) {
      return { video: null, image };
    }
  }
  return { video: null, image: null };
}

function prepareExportCaptions(ctx: CanvasRenderingContext2D, scene: SceneItem) {
  const { width, height } = ctx.canvas;
  const fontSize = Math.max(18, Math.round(width * 0.032));
  const lineHeight = Math.round(fontSize * 1.3);
  const bodyFont = `700 ${fontSize}px sans-serif`;
  const captionBottom = height * 0.88;
  const gradient = ctx.createLinearGradient(0, height * 0.58, 0, height);
  gradient.addColorStop(0, 'rgba(0,0,0,0)');
  gradient.addColorStop(1, 'rgba(0,0,0,0.88)');
  ctx.font = bodyFont;

  const lines: string[] = [];
  let line = '';
  for (const word of scene.narrationTr.trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width * 0.84) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);

  const pages: { lines: string[]; end: number }[] = [];
  let totalCharacters = 0;
  for (let i = 0; i < lines.length; i += 2) {
    const pageLines = lines.slice(i, i + 2);
    totalCharacters += pageLines.join(' ').length;
    pages.push({ lines: pageLines, end: totalCharacters });
  }

  return (voiceProgress: number) => {
    const page = pages.find(({ end }) => end >= voiceProgress * totalCharacters);
    if (!page) return;
    ctx.fillStyle = gradient;
    ctx.fillRect(0, height * 0.58, width, height * 0.42);
    ctx.textAlign = 'center';
    ctx.font = `600 ${Math.round(fontSize * 0.8)}px sans-serif`;
    ctx.fillStyle = '#FCD34D';
    ctx.fillText(scene.speaker, width / 2, captionBottom - lineHeight * 2, width * 0.84);
    ctx.font = bodyFont;
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    ctx.lineWidth = Math.max(3, fontSize * 0.18);
    ctx.fillStyle = '#FFFFFF';
    page.lines.forEach((text, idx) => {
      const y = captionBottom - lineHeight * (1 - idx);
      ctx.strokeText(text, width / 2, y, width * 0.84);
      ctx.fillText(text, width / 2, y, width * 0.84);
    });
  };
}

function getWebmExportProfile(quality: VideoOutputQuality, isVertical: boolean) {
  if (quality === '4k') {
    return {
      width: isVertical ? 1080 : 1920,
      height: isVertical ? 1920 : 1080,
      videoBitsPerSecond: 6_000_000,
    };
  }
  if (quality === 'hd') {
    return {
      width: isVertical ? 720 : 1280,
      height: isVertical ? 1280 : 720,
      videoBitsPerSecond: 3_200_000,
    };
  }
  return {
    width: isVertical ? 540 : 960,
    height: isVertical ? 960 : 540,
    videoBitsPerSecond: 1_800_000,
  };
}

function getExportSceneDurationMs(scene: SceneItem, audioDurationSec: number, minimumMs: number) {
  const plannedMs = Math.round((scene.endSec - scene.startSec) * 1000);
  return Math.max(minimumMs, Number.isFinite(plannedMs) ? plannedMs : 0,
    Math.ceil(audioDurationSec * 1000) + 200);
}

function getNarrationSpeed(scene: SceneItem, base: number) {
  const tone = scene.emotion.toLocaleLowerCase('tr-TR');
  if (/heyecan|neşe|acele/.test(tone)) return base * 1.04;
  if (/sakin|hüzün|gerilim|merak/.test(tone)) return base * 0.91;
  return base * 0.96;
}

export function ProductionStudioView({
  token,
  videos,
  characters,
  settings,
  selectedVideoId,
  simple,
  writtenVideoId,
  onWrittenVideo,
  onOpenDetails,
  onSelectVideo,
  onVideosChanged,
  onDeleteVideo,
  onSettingsChanged,
  onPublishLogsAdded,
}: ProductionStudioViewProps) {
  const writtenVideo = videos.find((video) => video.id === writtenVideoId) ??
    videos.find((video) => video.id !== 'vid_pilot_001' && video.id !== 'vid_viral_roach_001');
  const activeVideo = simple ? writtenVideo ?? null : videos.find((video) => video.id === selectedVideoId) ?? videos[0] ?? null;
  const requiresMotion = Boolean(simple || activeVideo?.storyMode);
  const [subTab, setSubTab] = useState<StudioSubTab>('preview');
  const [showCreator, setShowCreator] = useState(false);

  // Generator form state
  const [topic, setTopic] = useState('');
  const [writtenTopic, setWrittenTopic] = useState('');
  const [writtenMode, setWrittenMode] = useState<VideoProject['storyMode']>();
  const [writtenSeriesName, setWrittenSeriesName] = useState('');
  const [visualProgress, setVisualProgress] = useState('');
  const [visualError, setVisualError] = useState('');
  const writtenTopicRef = useRef<HTMLTextAreaElement>(null);
  const [category, setCategory] = useState<ContentCategory>('Sinematik Kısa Dizi');
  const [durationMin, setDurationMin] = useState<number>(settings.defaultDurationMin || 2);
  const [seriesName, setSeriesName] = useState('');
  const [episodeNumber, setEpisodeNumber] = useState<number>(1);
  const [isFictional, setIsFictional] = useState(true);
  const [visualStyleMode, setVisualStyleMode] = useState<
    'cinematic_still_motion' | 'cinematic_video_hybrid'
  >('cinematic_still_motion');
  const [selectedCharIds, setSelectedCharIds] = useState<string[]>(
    characters.slice(0, 2).map((c) => c.id)
  );
  const [generating, setGenerating] = useState(false);
  const [genElapsedSec, setGenElapsedSec] = useState(0);
  const [genError, setGenError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const creatorSectionRef = useRef<HTMLElement | null>(null);
  const topicInputRef = useRef<HTMLInputElement | null>(null);
  const videosRef = useRef<VideoProject[]>(videos);

  useEffect(() => {
    videosRef.current = videos;
  }, [videos]);

  useEffect(() => {
    if (!generating) {
      setGenElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setGenElapsedSec((sec) => sec + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [generating]);

  // Topic search state
  const [searchingTopics, setSearchingTopics] = useState(false);
  const [suggestedTopics, setSuggestedTopics] = useState<TopicSuggestion[]>([]);
  const [topicSources, setTopicSources] = useState<{ title: string; uri: string }[]>([]);

  // Audio provider status (Free-First -> Budget -> Pro: Edge-TTS, Gemini, OpenAI, Fish, Cartesia, ElevenLabs)
  const [audioProviders, setAudioProviders] = useState<AudioProvidersInfo | null>(null);
  const [ttsProviderPref, setTtsProviderPref] = useState<'auto' | TtsProviderId>('auto');
  const [emaSpeed, setEmaSpeed] = useState(1);
  const [elevenLabsVoiceId, setElevenLabsVoiceId] = useState<string>('pNInz6obpgDQGcFmaJgB');

  // Interactive 9:16 cinema player state (real audio + local ComfyUI MP4 + cinema SFX)
  const [activeSceneIdx, setActiveSceneIdx] = useState(0);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [isLoadingSceneAudio, setIsLoadingSceneAudio] = useState(false);
  const [activeAudioMeta, setActiveAudioMeta] = useState<{
    provider: TtsProviderId;
    voiceLabel: string;
    fallbackNotice?: string;
  } | null>(null);
  const [audioProgressPct, setAudioProgressPct] = useState(0);
  const [audioCurrentSec, setAudioCurrentSec] = useState(0);
  const [audioDurationSec, setAudioDurationSec] = useState(0);
  const [isPlayerMuted, setIsPlayerMuted] = useState(false);
  const isPlayerMutedRef = useRef(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const playbackRateRef = useRef(1);
  const [ambientSfxEnabled, setAmbientSfxEnabled] = useState(true);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [copiedSceneNum, setCopiedSceneNum] = useState<number | null>(null);

  const [reelsScenes, setReelsScenes] = useState<Record<string, Blob>>({});
  const [assemblingReels, setAssemblingReels] = useState(false);
  const [reelsError, setReelsError] = useState('');
  const readyReels = activeVideo?.scenes.map((scene) => reelsScenes[activeVideo.id + ':' + scene.sceneNumber]) ?? [];

  async function handleAssembleReels() {
    if (readyReels.length < 2 || readyReels.some((clip) => !clip)) return;
    setAssemblingReels(true);
    setReelsError('');
    try {
      const body = new Blob(readyReels);
      if (body.size > 80 * 1024 * 1024) throw new Error('Birleşik sahneler 80 MB sınırını aşıyor.');
      const response = await fetch('/api/reels/assemble', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/octet-stream',
          'X-Reels-Lengths': readyReels.map((clip) => clip.size).join(','),
        },
        body,
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => null);
        throw new Error(detail?.error || 'Sahneler birleştirilemedi.');
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await response.blob());
      link.download = 'PARS-Reels-tam-video.mp4';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
    } catch (error) {
      setReelsError(error instanceof Error ? error.message : 'Sahneler birleştirilemedi.');
    } finally {
      setAssemblingReels(false);
    }
  }


  // Attached local ComfyUI MP4 clips (key: `${videoId}:${sceneNumber}`)
  const [localClips, setLocalClips] = useState<Record<string, string>>({});
  const localClipsRef = useRef<Record<string, string>>({});
  const [exportingWebm, setExportingWebm] = useState(false);
  const [exportProgressLabel, setExportProgressLabel] = useState<string | null>(null);

  // External free/cheapest media generation & script-driven Pexels B-roll state
  const [busySceneMedia, setBusySceneMedia] = useState<string | null>(null);
  const [showStockDrawer, setShowStockDrawer] = useState(false);
  const [stockProvider, setStockProvider] = useState<'pexels_free' | 'pixabay_free'>('pexels_free');
  const [stockQuery, setStockQuery] = useState('cinematic night city rain');
  const [stockLoading, setStockLoading] = useState(false);
  const [stockResults, setStockResults] = useState<StockVideoItem[]>([]);
  const [sceneBrollSuggestion, setSceneBrollSuggestion] = useState<SceneBrollSuggestion | null>(null);
  const [pexelsConfigured, setPexelsConfigured] = useState<boolean | null>(null);
  const [brollSuggestNotice, setBrollSuggestNotice] = useState<string | null>(null);
  const [autoFetchingBroll, setAutoFetchingBroll] = useState(false);
  const [autoFetchBrollAfterGen, setAutoFetchBrollAfterGen] = useState(true);

  // Audio playback & caching refs
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const playbackSessionRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const droneNodesRef = useRef<{ osc: OscillatorNode; gain: GainNode } | null>(null);
  const sceneAudioCacheRef = useRef<
    Map<
      string,
      {
        blobUrl: string;
        rawBytes: Uint8Array;
        mimeType: string;
        provider: TtsProviderId;
        voiceLabel: string;
        modelUsed: string;
        fallbackNotice?: string;
      }
    >
  >(new Map());

  // Live Turkish TTS Studio tab state
  const [ttsSceneIndex, setTtsSceneIndex] = useState<number>(0);
  const [ttsVoice, setTtsVoice] = useState<'Kore' | 'Charon' | 'Fenrir' | 'Puck' | 'Zephyr'>('Kore');
  const [ttsDualMode, setTtsDualMode] = useState(false);
  const [ttsSecondVoice, setTtsSecondVoice] = useState<'Kore' | 'Charon' | 'Fenrir' | 'Puck' | 'Zephyr'>('Charon');
  const [ttsLoading, setTtsLoading] = useState(false);
  const [ttsAudioUrl, setTtsAudioUrl] = useState<string | null>(null);
  const ttsAudioUrlRef = useRef<string | null>(null);
  const [ttsAudioExt, setTtsAudioExt] = useState<'mp3' | 'wav'>('mp3');
  const [ttsModelUsed, setTtsModelUsed] = useState<string | null>(null);
  const [ttsFallbackNote, setTtsFallbackNote] = useState<string | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);

  // Action feedback
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [togglingMotion, setTogglingMotion] = useState(false);
  const [savingQuality, setSavingQuality] = useState(false);

  const activeOutputQuality: VideoOutputQuality =
    settings.videoOutputQuality === 'draft' ||
    settings.videoOutputQuality === 'hd' ||
    settings.videoOutputQuality === '4k'
      ? settings.videoOutputQuality
      : 'hd';
  const activeQualityMeta =
    VIDEO_QUALITY_OPTIONS.find((q) => q.id === activeOutputQuality) || VIDEO_QUALITY_OPTIONS[1];

  useEffect(() => {
    let active = true;
    studioApi
      .getAudioProviders(token)
      .then((info) => {
        if (!active) return;
        setAudioProviders(info);
        if (info.defaultElevenlabsVoiceId) {
          setElevenLabsVoiceId(info.defaultElevenlabsVoiceId);
        }
      })
      .catch(() => {
        // Non-blocking: player still falls back cleanly
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    localClipsRef.current = localClips;
  }, [localClips]);

  useEffect(() => {
    return () => {
      stopCinemaPlayback();
      Object.values(localClipsRef.current).forEach((url) => URL.revokeObjectURL(url));
      sceneAudioCacheRef.current.forEach((entry) => URL.revokeObjectURL(entry.blobUrl));
      sceneAudioCacheRef.current.clear();
      if (ttsAudioUrlRef.current?.startsWith('blob:')) {
        URL.revokeObjectURL(ttsAudioUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    stopCinemaPlayback();
    setActiveSceneIdx(0);
    setTtsSceneIndex(0);
    if (ttsAudioUrlRef.current?.startsWith('blob:')) {
      URL.revokeObjectURL(ttsAudioUrlRef.current);
      ttsAudioUrlRef.current = null;
    }
    setTtsAudioUrl(null);
    setPlayerError(null);
    setSceneBrollSuggestion(null);
    setStockResults([]);
    setBrollSuggestNotice(null);
  }, [activeVideo?.id]);

  // Auto-suggest relevant Pexels B-roll queries & clips for the focused scene whenever the drawer opens or scene changes
  useEffect(() => {
    if (!activeVideo) return;
    const sc = activeVideo.scenes[activeSceneIdx] || activeVideo.scenes[0];
    if (!sc) return;

    let cancelled = false;
    if (showStockDrawer) {
      setStockLoading(true);
    }
    studioApi
      .suggestPexelsBroll(token, {
        videoId: activeVideo.id,
        sceneNumber: sc.sceneNumber,
        perScene: showStockDrawer ? 6 : 3,
      })
      .then((res) => {
        if (cancelled) return;
        setPexelsConfigured(res.pexelsConfigured);
        setBrollSuggestNotice(res.notice || null);
        const match = res.suggestions[0] || null;
        setSceneBrollSuggestion(match);
        if (match) {
          setStockQuery(match.primaryQuery);
          if (showStockDrawer && stockProvider === 'pexels_free') {
            setStockResults(match.clips);
          }
        }
      })
      .catch(() => {
        // Non-blocking: manual search still works
      })
      .finally(() => {
        if (!cancelled && showStockDrawer) {
          setStockLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token, activeVideo?.id, activeSceneIdx, showStockDrawer]);

  function getOrCreateAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }

  function startAmbientDrone() {
    if (!ambientSfxEnabled) return;
    const ctx = getOrCreateAudioContext();
    if (!ctx || droneNodesRef.current) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 55;
    filter.type = 'lowpass';
    filter.frequency.value = 140;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.025, ctx.currentTime + 0.8);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    droneNodesRef.current = { osc, gain };
  }

  function stopAmbientDrone() {
    const nodes = droneNodesRef.current;
    const ctx = audioCtxRef.current;
    if (!nodes) return;
    droneNodesRef.current = null;
    try {
      if (ctx) {
        nodes.gain.gain.cancelScheduledValues(ctx.currentTime);
        nodes.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
      }
      window.setTimeout(() => {
        try {
          nodes.osc.stop();
          nodes.osc.disconnect();
        } catch {
          // already stopped
        }
      }, 220);
    } catch {
      // ignore cleanup error
    }
  }

  function playTransitionWhoosh() {
    if (!ambientSfxEnabled) return;
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.28);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  function resolveVoiceForSpeaker(speaker: string, role?: SceneItem['voiceRole']): {
    edgeVoiceId: string;
    elevenlabsVoiceId: string;
    geminiVoiceName: 'Kore' | 'Charon' | 'Fenrir' | 'Puck' | 'Zephyr';
  } {
    const lower = speaker.toLowerCase();
    if (role === 'female' || (!role && (lower.includes('defne') || lower.includes('kadın') || lower.includes('emel')))) {
      return {
        edgeVoiceId: 'tr-TR-EmelNeural',
        elevenlabsVoiceId: '21m00Tcm4TlvDq8ikWAM',
        geminiVoiceName: 'Kore',
      };
    }
    if (lower.includes('kâzım') || lower.includes('kazim')) {
      return {
        edgeVoiceId: 'tr-TR-AhmetNeural',
        elevenlabsVoiceId: 'N2lVS1w4EtoT3dr4eOWO',
        geminiVoiceName: 'Fenrir',
      };
    }
    if (lower.includes('kerem')) {
      return {
        edgeVoiceId: 'tr-TR-AhmetNeural',
        elevenlabsVoiceId: 'pNInz6obpgDQGcFmaJgB',
        geminiVoiceName: 'Charon',
      };
    }
    return {
      edgeVoiceId: 'tr-TR-AhmetNeural',
      elevenlabsVoiceId: elevenLabsVoiceId,
      geminiVoiceName: ttsVoice,
    };
  }

  async function fetchSceneAudio(videoId: string, scene: SceneItem) {
    const role = getSceneVoiceRole(scene, characters.find((item) => item.name === scene.speaker));
    const resolved = resolveVoiceForSpeaker(scene.speaker, role);
    const cacheKey = JSON.stringify([
      videoId, scene.sceneNumber, scene.narrationTr, scene.emotion, ttsProviderPref, emaSpeed, role,
      resolved.edgeVoiceId, resolved.elevenlabsVoiceId, resolved.geminiVoiceName,
    ]);
    const cached = sceneAudioCacheRef.current.get(cacheKey);
    if (cached) return cached;

    const res = await studioApi.synthesizeSpeech(token, {
      text: scene.narrationTr,
      provider: ttsProviderPref,
      voiceRole: role,
      speed: getNarrationSpeed(scene, emaSpeed),
      edgeVoiceId: resolved.edgeVoiceId,
      elevenlabsVoiceId: resolved.elevenlabsVoiceId,
      geminiVoiceName: resolved.geminiVoiceName,
      style: `${scene.emotion} — Doğal, akıcı Türkçe sinematik seslendirme`,
    });
    const { rawBytes, blobUrl } = base64ToAudioAsset(res.base64Audio, res.mimeType);
    const entry = {
      blobUrl,
      rawBytes,
      mimeType: res.mimeType,
      provider: res.provider,
      voiceLabel: res.voiceLabel,
      modelUsed: res.modelUsed,
      fallbackNotice: res.fallbackNotice,
    };
    sceneAudioCacheRef.current.set(cacheKey, entry);
    return entry;
  }

  function stopCinemaPlayback() {
    playbackSessionRef.current += 1;
    setIsPlayingPreview(false);
    setIsLoadingSceneAudio(false);
    setAudioProgressPct(0);
    setAudioCurrentSec(0);
    setAudioDurationSec(0);
    stopAmbientDrone();
    const el = audioElRef.current;
    if (el) {
      el.onended = null;
      el.ontimeupdate = null;
      el.onloadedmetadata = null;
      el.onerror = null;
      el.pause();
      el.currentTime = 0;
    }
  }

  async function playSceneAtIndex(startIdx: number) {
    if (!activeVideo || activeVideo.scenes.length === 0) return;
    const sessionId = playbackSessionRef.current + 1;
    playbackSessionRef.current = sessionId;

    setPlayerError(null);
    setActiveSceneIdx(startIdx);
    setIsPlayingPreview(true);
    setIsLoadingSceneAudio(true);
    setAudioProgressPct(0);
    setAudioCurrentSec(0);
    setAudioDurationSec(0);
    startAmbientDrone();
    playTransitionWhoosh();

    const scene = activeVideo.scenes[startIdx];
    const nextScene = activeVideo.scenes[startIdx + 1];

    try {
      const audioEntry = await fetchSceneAudio(activeVideo.id, scene);
      if (playbackSessionRef.current !== sessionId) return;

      setIsLoadingSceneAudio(false);
      setActiveAudioMeta({
        provider: audioEntry.provider,
        voiceLabel: audioEntry.voiceLabel,
        fallbackNotice: audioEntry.fallbackNotice,
      });

      // Pre-fetch next scene audio in the background so scene transitions stay smooth
      if (nextScene) {
        fetchSceneAudio(activeVideo.id, nextScene).catch(() => {});
      }

      const el = audioElRef.current;
      if (!el) return;
      el.onended = null;
      el.ontimeupdate = null;
      el.onloadedmetadata = null;
      el.onerror = null;
      el.pause();
      el.muted = isPlayerMutedRef.current;
      el.src = audioEntry.blobUrl;
      el.playbackRate = playbackRateRef.current;
      el.currentTime = 0;
      el.onloadedmetadata = () => {
        if (el.duration && Number.isFinite(el.duration)) {
          setAudioDurationSec(el.duration);
        }
      };
      el.ontimeupdate = () => {
        if (el.duration && Number.isFinite(el.duration)) {
          setAudioDurationSec(el.duration);
          setAudioCurrentSec(el.currentTime);
          setAudioProgressPct(Math.min(100, Math.round((el.currentTime / el.duration) * 100)));
        }
      };
      el.onended = () => {
        if (playbackSessionRef.current !== sessionId) return;
        setAudioProgressPct(100);
        if (startIdx + 1 < activeVideo.scenes.length) {
          void playSceneAtIndex(startIdx + 1);
        } else {
          stopCinemaPlayback();
          setActiveSceneIdx(0);
        }
      };
      el.onerror = () => {
        if (playbackSessionRef.current !== sessionId) return;
        setPlayerError('Ses dosyası tarayıcıda oynatılamadı. Tekrar deneyin.');
        stopCinemaPlayback();
      };
      await el.play();
    } catch (err) {
      if (playbackSessionRef.current !== sessionId) return;
      setIsLoadingSceneAudio(false);
      setIsPlayingPreview(false);
      stopAmbientDrone();
      setPlayerError(formatFriendlyAudioError(err, 'Sesli oynatma başlatılamadı.'));
    }
  }

  function handleToggleCinemaPlay() {
    if (isPlayingPreview) {
      stopCinemaPlayback();
    } else {
      getOrCreateAudioContext();
      // Synchronously unlock the <audio> element during the user click gesture so
      // playback stays authorized even if TTS synthesis takes a few seconds.
      const el = audioElRef.current;
      if (el) {
        el.onended = null;
        el.ontimeupdate = null;
        el.onloadedmetadata = null;
        el.onerror = null;
        el.muted = true;
        el.src = getSilentWavBlobUrl();
        el.play().catch(() => {});
      }
      void playSceneAtIndex(activeSceneIdx);
    }
  }

  function handleSeekAudioPct(pct: number) {
    const clamped = Math.min(100, Math.max(0, pct));
    setAudioProgressPct(clamped);
    const el = audioElRef.current;
    if (el && el.duration && Number.isFinite(el.duration)) {
      const targetTime = (clamped / 100) * el.duration;
      el.currentTime = targetTime;
      setAudioCurrentSec(targetTime);
    }
  }

  function handleTogglePlayerMute() {
    setIsPlayerMuted((prev) => {
      const next = !prev;
      isPlayerMutedRef.current = next;
      const el = audioElRef.current;
      if (el && !isLoadingSceneAudio) {
        el.muted = next;
      }
      return next;
    });
  }

  function handleChangePlaybackRate(rate: number) {
    setPlaybackRate(rate);
    playbackRateRef.current = rate;
    const el = audioElRef.current;
    if (el) {
      el.playbackRate = rate;
    }
  }

  function handlePlayerSelectScene(index: number) {
    if (!activeVideo) return;
    const clamped = Math.min(activeVideo.scenes.length - 1, Math.max(0, index));
    if (isPlayingPreview) {
      void playSceneAtIndex(clamped);
    } else {
      setActiveSceneIdx(clamped);
      setAudioProgressPct(0);
      setAudioCurrentSec(0);
      setAudioDurationSec(0);
    }
  }

  function handleToggleAmbientSfx() {
    setAmbientSfxEnabled((prev) => {
      if (prev) stopAmbientDrone();
      return !prev;
    });
  }

  function handleAttachLocalClip(sceneNumber: number, file: File | null) {
    if (!activeVideo || !file) return;
    const key = `${activeVideo.id}:${sceneNumber}`;
    const prevUrl = localClips[key];
    if (prevUrl) URL.revokeObjectURL(prevUrl);
    const nextUrl = URL.createObjectURL(file);
    setLocalClips((prev) => ({ ...prev, [key]: nextUrl }));
    setActionMsg(
      `Sahne ${sceneNumber} için yerel hareketli video klibi (${file.name}) bağlandı. Şimdi "Sesli Oynat" ile izleyebilirsiniz.`
    );
  }

  async function handleExportSceneWebm() {
    if (!activeVideo || !currentScene) return;
    if (typeof MediaRecorder === 'undefined') {
      setPlayerError('Bu tarayıcı yerleşik video kaydını (MediaRecorder) desteklemiyor.');
      return;
    }

    stopCinemaPlayback();
    setExportingWebm(true);
    setPlayerError(null);
    setActionMsg(null);

    let audioContext: AudioContext | undefined;
    let exportStream: MediaStream | undefined;
    let playingVideo: HTMLVideoElement | null = null;
    try {
      // 1. Ensure Turkish voiceover audio for the current scene is ready
      const audioEntry = await fetchSceneAudio(activeVideo.id, currentScene);
      const audioArrayBuf = audioEntry.rawBytes.slice().buffer;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const exportAudioCtx = new AudioCtx();
      audioContext = exportAudioCtx;
      const decodedAudio = await exportAudioCtx.decodeAudioData(audioArrayBuf);
      const destNode = exportAudioCtx.createMediaStreamDestination();
      const voiceSource = exportAudioCtx.createBufferSource();
      voiceSource.buffer = decodedAudio;
      voiceSource.connect(destNode);

      // 2. Prepare 30fps offscreen canvas scaled to selected Video Output Quality
      const isVertical = activeVideo.aspectRatio === '9:16';
      const exportProfile = getWebmExportProfile(activeOutputQuality, isVertical);
      const canvas = document.createElement('canvas');
      canvas.width = exportProfile.width;
      canvas.height = exportProfile.height;
      const ctx2d = canvas.getContext('2d');
      if (!ctx2d) throw new Error('Canvas bağlamı oluşturulamadı.');

      // Load attached local MP4 clip OR cloud/stock MP4 OR preview image
      const clipKey = `${activeVideo.id}:${currentScene.sceneNumber}`;
      const attachedClipUrl = localClips[clipKey] || currentScene.videoClipUrl;
      const { video: videoSourceEl, image: imgSourceEl } = await prepareExportMedia(
        attachedClipUrl,
        requiresMotion ? undefined : currentScene.previewImageUrl
      );
      if (requiresMotion && !videoSourceEl) {
        throw new Error('Bu sahne için hareketli klip oynatılamadı. Yeni bir klip ekleyin.');
      }
      playingVideo = videoSourceEl;
      await videoSourceEl?.play();
      await exportAudioCtx.resume();

      // Combine canvas video stream + decoded audio stream
      const canvasStream = canvas.captureStream(30);
      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...destNode.stream.getAudioTracks(),
      ]);
      exportStream = combinedStream;

      const { recorder, extension, done } = createExportRecorder(
        combinedStream, exportProfile.videoBitsPerSecond
      );

      const durationMs = getExportSceneDurationMs(currentScene, decodedAudio.duration, 2500);
      const drawCaptions = prepareExportCaptions(ctx2d, currentScene);
      const startedAt = performance.now();

      let rafId = 0;
      const renderFrame = (now: number) => {
        const progress = Math.min(1, (now - startedAt) / durationMs);
        ctx2d.fillStyle = '#07090D';
        ctx2d.fillRect(0, 0, canvas.width, canvas.height);

        if (videoSourceEl && videoSourceEl.readyState >= 2) {
          const vw = videoSourceEl.videoWidth || canvas.width;
          const vh = videoSourceEl.videoHeight || canvas.height;
          const scale = Math.max(canvas.width / vw, canvas.height / vh);
          const dw = vw * scale;
          const dh = vh * scale;
          ctx2d.drawImage(videoSourceEl, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
        } else if (imgSourceEl && imgSourceEl.naturalWidth > 0) {
          // Smooth real-time Ken Burns camera motion
          const zoom = 1.0 + progress * 0.14;
          const panX = (progress - 0.5) * 28;
          const baseScale = Math.max(
            canvas.width / imgSourceEl.naturalWidth,
            canvas.height / imgSourceEl.naturalHeight
          );
          const dw = imgSourceEl.naturalWidth * baseScale * zoom;
          const dh = imgSourceEl.naturalHeight * baseScale * zoom;
          ctx2d.drawImage(
            imgSourceEl,
            (canvas.width - dw) / 2 + panX,
            (canvas.height - dh) / 2,
            dw,
            dh
          );
        }

        drawCaptions(Math.min(1, (now - startedAt) / Math.max(1, decodedAudio.duration * 1000)));
        if (now - startedAt < durationMs) {
          rafId = requestAnimationFrame(renderFrame);
        }
      };


      recorder.start(200);
      voiceSource.start();
      rafId = requestAnimationFrame(renderFrame);

      await new Promise((r) => window.setTimeout(r, durationMs));
      cancelAnimationFrame(rafId);
      if (recorder.state !== 'inactive') recorder.stop();
      const file = await done;
      if (!file.size) throw new Error('Video kaydı boş veya başarısız.');
      const dlUrl = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = `${activeVideo.id}_sahne_${currentScene.sceneNumber}_sesli.${extension}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(dlUrl);
      setActionMsg(
        `Sahne ${currentScene.sceneNumber} sesli ve altyazılı video dosyası (.${extension}) olarak indirildi.`
      );
    } catch (err) {
      setPlayerError(formatFriendlyAudioError(err, 'Sesli video dışa aktarılamadı.'));
    } finally {
      playingVideo?.pause();
      exportStream?.getTracks().forEach((track) => track.stop());
      if (audioContext && audioContext.state !== 'closed') await audioContext.close().catch(() => {});
      setExportingWebm(false);
    }
  }

  async function handleExportFullMovieWebm() {
    if (!activeVideo || activeVideo.scenes.length === 0) return;
    if (typeof MediaRecorder === 'undefined') {
      setPlayerError('Bu tarayıcı yerleşik video kaydını desteklemiyor.');
      return;
    }

    stopCinemaPlayback();
    setExportingWebm(true);
    setPlayerError(null);
    setActionMsg(null);

    let audioContext: AudioContext | undefined;
    let exportStream: MediaStream | undefined;
    const videosToPause: HTMLVideoElement[] = [];
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const exportAudioCtx = new AudioCtx();
      audioContext = exportAudioCtx;
      const destNode = exportAudioCtx.createMediaStreamDestination();

      const isVertical = activeVideo.aspectRatio === '9:16';
      const exportProfile = getWebmExportProfile(activeOutputQuality, isVertical);
      const canvas = document.createElement('canvas');
      canvas.width = exportProfile.width;
      canvas.height = exportProfile.height;
      const ctx2d = canvas.getContext('2d');
      if (!ctx2d) throw new Error('Canvas bağlamı oluşturulamadı.');

      const canvasStream = canvas.captureStream(30);
      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...destNode.stream.getAudioTracks(),
      ]);
      exportStream = combinedStream;

      const { recorder, extension, done } = createExportRecorder(
        combinedStream, exportProfile.videoBitsPerSecond
      );

      // Preload audio for all scenes before recording starts so timing is gapless
      const prepared: {
        scene: SceneItem;
        audioBuffer: AudioBuffer;
        imgEl: HTMLImageElement | null;
        vidEl: HTMLVideoElement | null;
      }[] = [];

      for (let i = 0; i < activeVideo.scenes.length; i += 1) {
        const sc = activeVideo.scenes[i];
        setExportProgressLabel(`Ses & medya hazırlanıyor (${i + 1}/${activeVideo.scenes.length})...`);
        const audioEntry = await fetchSceneAudio(activeVideo.id, sc);
        const decoded = await exportAudioCtx.decodeAudioData(audioEntry.rawBytes.slice().buffer);

        const clipUrl = localClips[`${activeVideo.id}:${sc.sceneNumber}`] || sc.videoClipUrl;
        const { video: vidEl, image: imgEl } = await prepareExportMedia(clipUrl, requiresMotion ? undefined : sc.previewImageUrl);
        if (requiresMotion && !vidEl) {
          throw new Error('Sahne ' + sc.sceneNumber + ' için hareketli klip oynatılamadı. Yeni bir klip ekleyin.');
        }
        if (vidEl) videosToPause.push(vidEl);
        prepared.push({ scene: sc, audioBuffer: decoded, imgEl, vidEl });
      }

      await exportAudioCtx.resume();
      recorder.start(250);

      for (let i = 0; i < prepared.length; i += 1) {
        const item = prepared[i];
        setExportProgressLabel(`Tam film kaydediliyor: Sahne ${i + 1}/${prepared.length}`);
        if (item.vidEl) {
          item.vidEl.currentTime = 0;
          if (requiresMotion) await item.vidEl.play();
          else await item.vidEl.play().catch(() => {});
        }
        const voiceSrc = exportAudioCtx.createBufferSource();
        voiceSrc.buffer = item.audioBuffer;
        voiceSrc.connect(destNode);
        voiceSrc.start();

        const durationMs = getExportSceneDurationMs(item.scene, item.audioBuffer.duration, 2200);
        const drawCaptions = prepareExportCaptions(ctx2d, item.scene);
        const startedAt = performance.now();

        await new Promise<void>((resolve) => {
          const tick = (now: number) => {
            const progress = Math.min(1, (now - startedAt) / durationMs);
            ctx2d.fillStyle = '#07090D';
            ctx2d.fillRect(0, 0, canvas.width, canvas.height);

            if (item.vidEl && item.vidEl.readyState >= 2) {
              const vw = item.vidEl.videoWidth || canvas.width;
              const vh = item.vidEl.videoHeight || canvas.height;
              const scale = Math.max(canvas.width / vw, canvas.height / vh);
              const dw = vw * scale;
              const dh = vh * scale;
              ctx2d.drawImage(item.vidEl, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
            } else if (item.imgEl && item.imgEl.naturalWidth > 0) {
              const zoom = i % 2 === 0 ? 1.0 + progress * 0.14 : 1.14 - progress * 0.12;
              const panX = (i % 2 === 0 ? 1 : -1) * (progress - 0.5) * 32;
              const baseScale = Math.max(
                canvas.width / item.imgEl.naturalWidth,
                canvas.height / item.imgEl.naturalHeight
              );
              const dw = item.imgEl.naturalWidth * baseScale * zoom;
              const dh = item.imgEl.naturalHeight * baseScale * zoom;
              ctx2d.drawImage(
                item.imgEl,
                (canvas.width - dw) / 2 + panX,
                (canvas.height - dh) / 2,
                dw,
                dh
              );
            }

            drawCaptions(Math.min(1, (now - startedAt) / Math.max(1, item.audioBuffer.duration * 1000)));

            if (now - startedAt < durationMs) {
              requestAnimationFrame(tick);
            } else {
              resolve();
            }
          };
          requestAnimationFrame(tick);
        });

        if (item.vidEl) item.vidEl.pause();
      }

      if (recorder.state !== 'inactive') recorder.stop();
      const file = await done;
      if (!file.size) throw new Error('Video kaydı boş veya başarısız.');
      const dlUrl = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = `${activeVideo.id}_tam_film_sesli.${extension}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(dlUrl);
      setActionMsg(
        `Tüm ${prepared.length} sahne sesli ve altyazılı tek video (.${extension}) olarak indirildi.`
      );
    } catch (err) {
      setPlayerError(formatFriendlyAudioError(err, 'Tam video dışa aktarılamadı.'));
    } finally {
      videosToPause.forEach((video) => video.pause());
      exportStream?.getTracks().forEach((track) => track.stop());
      if (audioContext && audioContext.state !== 'closed') await audioContext.close().catch(() => {});
      setExportingWebm(false);
      setExportProgressLabel(null);
    }
  }

  async function handleAttachSceneImage(scene: SceneItem, file: File) {
    if (!activeVideo) return;
    setBusySceneMedia(`img:${scene.sceneNumber}`);
    setPlayerError(null);
    setActionMsg(null);
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('En fazla 20 MB görsel seçin.');
      const bitmap = await createImageBitmap(file);
      try {
        const scale = Math.min(1, 1440 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext('2d', { alpha: false });
        if (!context) throw new Error('Görsel işlenemedi.');
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const saved = await studioApi.attachSceneImage(
          token, activeVideo.id, scene.sceneNumber, canvas.toDataURL('image/jpeg', 0.85)
        );
        onVideosChanged(videos.map((video) => video.id === saved.id ? saved : video));
        setActionMsg(`Sahne ${scene.sceneNumber} görseli projeye kaydedildi.`);
      } finally {
        bitmap.close();
      }
    } catch (error) {
      setPlayerError(error instanceof Error ? error.message : 'Sahne görseli eklenemedi.');
    } finally {
      setBusySceneMedia(null);
    }
  }

  async function handleGenerateExternalImage(scene: SceneItem) {
    if (!activeVideo) return;
    setBusySceneMedia(`img:${scene.sceneNumber}`);
    setPlayerError(null);
    setActionMsg(null);
    try {
      const res = await studioApi.generateSceneImageExternal(token, {
        promptEn: scene.visualPromptEn,
        aspectRatio: activeVideo.aspectRatio,
        videoId: activeVideo.id,
        sceneNumber: scene.sceneNumber,
      });
      if (res.video) {
        onVideosChanged(videos.map((v) => (v.id === res.video!.id ? res.video! : v)));
      }
      setActionMsg(
        `Sahne ${scene.sceneNumber} için yeni görsel üretildi (${res.provider} · $${res.estimatedUsd.toFixed(3)}).`
      );
    } catch (err) {
      setPlayerError(err instanceof Error ? err.message : 'Görsel üretilemedi.');
    } finally {
      setBusySceneMedia(null);
    }
  }

  async function handleToggleCinematicMotion() {
    setTogglingMotion(true);
    setPlayerError(null);
    try {
      const nextVal = !settings.cinematicMotion;
      const updated = await studioApi.saveSettings(token, {
        ...settings,
        cinematicMotion: nextVal,
      });
      onSettingsChanged(updated);
      setActionMsg(
        nextVal
          ? 'Sinematik Motion aktif edildi: Fal.ai ve Replicate artık 24 FPS high-motion parametreleriyle (100–121 kare, shift 7) video üretecek.'
          : 'Sinematik Motion kapatıldı: Standart 16 FPS düşük maliyetli hareket profiline dönüldü.'
      );
    } catch (err) {
      setPlayerError(err instanceof Error ? err.message : 'Sinematik Motion ayarı güncellenemedi.');
    } finally {
      setTogglingMotion(false);
    }
  }

  async function handleSelectOutputQuality(nextQuality: VideoOutputQuality) {
    if (nextQuality === activeOutputQuality) return;
    setSavingQuality(true);
    setPlayerError(null);
    try {
      const updated = await studioApi.saveSettings(token, {
        ...settings,
        videoOutputQuality: nextQuality,
      });
      onSettingsChanged(updated);
      const label =
        VIDEO_QUALITY_OPTIONS.find((q) => q.id === nextQuality)?.label || nextQuality;
      setActionMsg(
        `Video Çıktı Kalitesi "${label}" olarak güncellendi. Fal.ai, Replicate, Pexels ve WebM dışa aktarım parametreleri otomatik uyarlandı.`
      );
    } catch (err) {
      setPlayerError(
        err instanceof Error ? err.message : 'Video çıktı kalitesi ayarı kaydedilemedi.'
      );
    } finally {
      setSavingQuality(false);
    }
  }

  async function handleGenerateExternalVideo(scene: SceneItem) {
    if (!activeVideo) return;
    setBusySceneMedia(`vid:${scene.sceneNumber}`);
    setPlayerError(null);
    setActionMsg(null);
    try {
      const res = await studioApi.generateSceneVideoExternal(token, {
        promptEn: scene.visualPromptEn,
        aspectRatio: activeVideo.aspectRatio,
        videoId: activeVideo.id,
        sceneNumber: scene.sceneNumber,
        cinematicMotion: Boolean(settings.cinematicMotion),
        outputQuality: activeOutputQuality,
      });
      if (res.video) {
        onVideosChanged(videos.map((v) => (v.id === res.video!.id ? res.video! : v)));
      }
      const motionNote = res.motionParamsSummary ? ` · ${res.motionParamsSummary}` : '';
      setActionMsg(
        `Sahne ${scene.sceneNumber} için gerçek hareketli MP4 bağlandı (${res.provider} · ${res.modelUsed}${motionNote} · ~$${res.estimatedUsd.toFixed(2)}).`
      );
    } catch (err) {
      setPlayerError(err instanceof Error ? err.message : 'Bulut video üretilemedi.');
    } finally {
      setBusySceneMedia(null);
    }
  }

  async function handleSearchStockBroll(overrideQuery?: string) {
    if (!activeVideo) return;
    const q = (overrideQuery ?? stockQuery).trim();
    if (overrideQuery !== undefined) {
      setStockQuery(overrideQuery);
    }
    setStockLoading(true);
    setPlayerError(null);
    try {
      const res = await studioApi.searchStockVideos(token, {
        providerId: stockProvider,
        query: q || 'cinematic night city',
        orientation: activeVideo.aspectRatio === '9:16' ? 'portrait' : 'landscape',
      });
      setStockResults(res.items);
      if (res.items.length === 0) {
        setPlayerError('Bu arama kelimesi için video bulunamadı. Önerilen senaryo kelimelerinden birini seçin.');
      }
    } catch (err) {
      setPlayerError(err instanceof Error ? err.message : 'Stok video aranamadı.');
    } finally {
      setStockLoading(false);
    }
  }

  async function handleAutoFetchPexelsBroll(
    overwriteExisting = false,
    sceneNumbers?: number[]
  ) {
    if (!activeVideo) return;
    setAutoFetchingBroll(true);
    setPlayerError(null);
    setActionMsg(null);
    try {
      const res = await studioApi.autoFetchPexelsBroll(token, {
        videoId: activeVideo.id,
        overwriteExisting,
        sceneNumbers,
      });
      onVideosChanged(videos.map((v) => (v.id === res.video.id ? res.video : v)));
      if (res.attachedCount > 0) {
        const sampleQueries = res.sceneMatches
          .slice(0, 3)
          .map((m) => `S${m.sceneNumber}: "${m.queryUsed}"`)
          .join(', ');
        setActionMsg(
          `${res.attachedCount} sahneye senaryoya uygun %100 ücretsiz Pexels HD B-roll otomatik eşleştirildi (${sampleQueries}${res.sceneMatches.length > 3 ? '...' : ''}).`
        );
      } else {
        setActionMsg(
          'Tüm sahnelerde zaten hareketli video klibi mevcut. Yeniden eşleştirmek için "Tümünü Yenile" seçeneğini kullanabilirsiniz.'
        );
      }
    } catch (err) {
      setPlayerError(err instanceof Error ? err.message : 'Pexels otomatik B-roll eşleştirmesi başarısız.');
    } finally {
      setAutoFetchingBroll(false);
    }
  }

  async function handleAttachStockClip(clip: StockVideoItem) {
    if (!activeVideo || !currentScene) return;
    setBusySceneMedia(`stock:${currentScene.sceneNumber}`);
    setPlayerError(null);
    try {
      const nextScenes = activeVideo.scenes.map((sc) =>
        sc.sceneNumber === currentScene.sceneNumber ? { ...sc, videoClipUrl: clip.videoUrl } : sc
      );
      const saved = await studioApi.updateVideo(token, activeVideo.id, { scenes: nextScenes });
      onVideosChanged(videos.map((v) => (v.id === saved.id ? saved : v)));
      setActionMsg(
        `Sahne ${currentScene.sceneNumber} için %100 ticari ücretsiz ${clip.provider.toUpperCase()} HD hareketli klibi bağlandı.`
      );
      setShowStockDrawer(false);
    } catch (err) {
      setPlayerError(err instanceof Error ? err.message : 'Stok klibi sahneye kaydedilemedi.');
    } finally {
      setBusySceneMedia(null);
    }
  }

  async function handleSuggestTopics() {
    setSearchingTopics(true);
    setGenError(null);
    try {
      const res = await studioApi.suggestTopics(token, category);
      setSuggestedTopics(res.topics);
      setTopicSources(res.sources);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Konu önerileri alınamadı.');
    } finally {
      setSearchingTopics(false);
    }
  }

  async function prepareWrittenMotion(video: VideoProject, sampleOnly = false) {
    const remaining = video.scenes.filter((scene) => !scene.videoClipUrl &&
      !localClips[video.id + ':' + scene.sceneNumber]);
    const missing = sampleOnly ? remaining.slice(0, 1) : remaining;
    setVisualError('');
    setActionMsg(null);
    const update = (updated: VideoProject) => {
      const next = videosRef.current.map((item) => item.id === updated.id ? updated : item);
      videosRef.current = next;
      onVideosChanged(next);
    };
    try {
      for (const [index, scene] of missing.entries()) {
        let imageUrl = scene.previewImageUrl;
        const progress = (stage: string) => setVisualProgress(
          stage + ' · ' + (index + 1) + '/' + missing.length + ' · Sahne ' + scene.sceneNumber
        );
        if (!imageUrl) {
          progress('Başlangıç görseli hazırlanıyor');
          const response = await studioApi.generateSceneImageExternal(token, {
            providerId: 'local_sd',
            promptEn: scene.visualPromptEn.slice(0, 1200),
            aspectRatio: video.aspectRatio,
            videoId: video.id,
            sceneNumber: scene.sceneNumber,
          });
          if (!response.video) throw new Error('Sahne görseli kaydedilemedi.');
          update(response.video);
          imageUrl = response.video.scenes.find((item) => item.sceneNumber === scene.sceneNumber)?.previewImageUrl;
        }
        if (!imageUrl) throw new Error('Sahne ' + scene.sceneNumber + ' için başlangıç görseli yok.');
        const image = await fetch(imageUrl);
        if (!image.ok) throw new Error('Sahne ' + scene.sceneNumber + ' görseli okunamadı.');
        const payload = await image.blob();
        progress('SkyReels hareketli klip üretiyor');
        const response = await fetch('/api/reels/' + encodeURIComponent(video.id) +
          '/scenes/' + scene.sceneNumber + '/motion', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/octet-stream' },
          body: payload,
        });
        const detail = await response.json().catch(() => null) as { error?: string; video?: VideoProject } | null;
        if (!response.ok || !detail?.video) {
          throw new Error('Sahne ' + scene.sceneNumber + ' · ' + (detail?.error || 'Klip kaydedilemedi.'));
        }
        update(detail.video);
      }
      setActionMsg(sampleOnly ? 'Örnek hareketli sahne hazır ve projeye kaydedildi.' : 'Hareketli klipler projeye kaydedildi.');
    } catch (error) {
      setVisualError(error instanceof Error ? error.message : 'Hareketli sahneler tamamlanamadı.');
    } finally {
      setVisualProgress('');
    }
  }


  async function handleGenerateVideo(e?: React.FormEvent, overrideTopic?: string, fromText = false) {
    if (e) e.preventDefault();
    if (abortRef.current) return;
    if (fromText && (!writtenMode || (writtenMode === 'series' && !writtenSeriesName.trim()))) {
      setGenError('Video biçimini seçin ve dizi bölümü için dizi adını yazın.');
      return;
    }
    const targetTopic = (fromText ? writtenTopic : overrideTopic ?? topic).trim();
    if (targetTopic.length < 4) {
      setGenError('Lütfen en az 4 karakterlik bir video konusu yazın.');
      (fromText ? writtenTopicRef : topicInputRef).current?.focus();
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;

    setGenerating(true);
    setGenError(null);
    setActionMsg(null);
    setPlayerError(null);
    setVisualError('');
    try {
      const res = await studioApi.generateVideo(
        token,
        {
          topic: targetTopic,
          category: fromText ? 'Sinematik Kısa Dizi' : category,
          durationMin: fromText ? settings.defaultDurationMin || 2 : durationMin,
          seriesName: fromText ? writtenSeriesName.trim() : seriesName,
          episodeNumber: fromText ? 1 : episodeNumber,
          storyMode: fromText ? writtenMode : undefined,
          isFictional: fromText || isFictional,
          characterIds: fromText ? [] : selectedCharIds,
          visualStyleMode: fromText ? 'cinematic_video_hybrid' : visualStyleMode,
        },
        controller.signal
      );

      const createdVideo = res.video;
      const nextList = [createdVideo, ...videosRef.current.filter((v) => v.id !== createdVideo.id)];
      videosRef.current = nextList;
      onVideosChanged(nextList);
      onSettingsChanged(res.settings);
      onSelectVideo(createdVideo.id);
      if (fromText) onWrittenVideo(createdVideo.id);
      setSubTab('preview');
      setActiveSceneIdx(0);
      setShowCreator(false);
      setTopic('');
      if (fromText) setActionMsg("Hikâye hazır. Hareketli sahneleri üretmek için aşağıdaki düğmeyi kullan.");
      const llmNote = res.llmUsed ? ` · Motor: ${res.llmUsed}` : '';
      if (!fromText) setActionMsg(
        `"${createdVideo.title}" başarıyla üretildi (${createdVideo.scenes.length} sahne · ${createdVideo.actualDurationSec} sn${llmNote}) ve veritabanına kaydedildi.`
      );

      // Run Pexels auto-fetch in the background so the newly generated video opens immediately
      if (!fromText && autoFetchBrollAfterGen) {
        studioApi
          .autoFetchPexelsBroll(token, {
            videoId: createdVideo.id,
            overwriteExisting: false,
          })
          .then((brollRes) => {
            if (brollRes.attachedCount > 0) {
              onVideosChanged(
                videosRef.current.map((v) => (v.id === brollRes.video.id ? brollRes.video : v))
              );
              setActionMsg(
                `"${brollRes.video.title}" hazır — ${brollRes.attachedCount} sahneye Pexels HD B-roll otomatik bağlandı.`
              );
            }
          })
          .catch(() => {
            // Non-blocking if PEXELS_API_KEY is not configured
          });
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setGenError('Video üretimi kullanıcı tarafından durduruldu.');
      } else {
        setGenError(err instanceof Error ? err.message : 'Video üretimi başarısız oldu.');
      }
    } finally {
      setGenerating(false);
      abortRef.current = null;
    }
  }

  function handleStopGeneration() {
    abortRef.current?.abort();
  }

  async function handleSynthesizeVoice() {
    if (!activeVideo || activeVideo.scenes.length === 0) return;
    setTtsLoading(true);
    setTtsError(null);
    setTtsFallbackNote(null);
    try {
      const currentSc = activeVideo.scenes[ttsSceneIndex] || activeVideo.scenes[0];
      const nextSc = activeVideo.scenes[ttsSceneIndex + 1];
      if (ttsDualMode && nextSc && ttsProviderPref !== 'gemini') {
        const clips = await Promise.all([
          fetchSceneAudio(activeVideo.id, currentSc), fetchSceneAudio(activeVideo.id, nextSc),
        ]);
        const url = await joinDialogueClips(clips.map((clip) => clip.rawBytes));
        if (ttsAudioUrlRef.current) URL.revokeObjectURL(ttsAudioUrlRef.current);
        ttsAudioUrlRef.current = url;
        setTtsAudioUrl(url);
        setTtsAudioExt('wav');
        setTtsModelUsed(`${currentSc.speaker}: ${clips[0].voiceLabel} · ${nextSc.speaker}: ${clips[1].voiceLabel}`);
        return;
      }
      const role = getSceneVoiceRole(currentSc, characters.find((item) => item.name === currentSc.speaker));
      const resolved = resolveVoiceForSpeaker(currentSc.speaker, role);
      const useGeminiDialogue = ttsDualMode && Boolean(nextSc) && ttsProviderPref === 'gemini';
      const res = await studioApi.synthesizeSpeech(token, {
        text: currentSc.narrationTr,
        provider: ttsProviderPref,
        voiceRole: useGeminiDialogue ? undefined : role,
        edgeVoiceId: resolved.edgeVoiceId,
        speed: getNarrationSpeed(currentSc, emaSpeed),
        elevenlabsVoiceId: elevenLabsVoiceId,
        geminiVoiceName: ttsVoice,
        style: `${currentSc.emotion} — Doğal, robotik olmayan Türkçe sinematik seslendirme`,
        secondSpeakerText: useGeminiDialogue ? nextSc?.narrationTr : undefined,
        secondVoiceName: useGeminiDialogue ? ttsSecondVoice : undefined,
      });
      const { blobUrl } = base64ToAudioAsset(res.base64Audio, res.mimeType);
      if (ttsAudioUrlRef.current?.startsWith('blob:')) {
        URL.revokeObjectURL(ttsAudioUrlRef.current);
      }
      ttsAudioUrlRef.current = blobUrl;
      setTtsAudioUrl(blobUrl);
      setTtsAudioExt(res.mimeType.includes('mpeg') ? 'mp3' : 'wav');
      setTtsModelUsed(`${res.voiceLabel} · ${res.modelUsed}`);
      if (res.fallbackNotice) {
        setTtsFallbackNote(res.fallbackNotice);
      }
    } catch (err) {
      setTtsError(formatFriendlyAudioError(err, 'Seslendirme üretilemedi.'));
    } finally {
      setTtsLoading(false);
    }
  }

  function handleDownloadSrt() {
    if (!activeVideo) return;
    const blob = new Blob([activeVideo.srtContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeVideo.id}_tr_altyazi.srt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function handleQcAutoFix() {
    if (!activeVideo) return;
    setBusyAction(true);
    setActionMsg(null);
    try {
      const fixed = await studioApi.qcAutoFix(token, activeVideo.id);
      onVideosChanged(videos.map((v) => (v.id === fixed.id ? fixed : v)));
      setActionMsg('Otomatik düzeltilebilen kalite kontrol maddeleri onarıldı ve tekrar test edildi.');
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Kalite kontrol onarımı başarısız.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleQueueToSocial() {
    if (!activeVideo) return;
    setBusyAction(true);
    setActionMsg(null);
    setGenError(null);
    try {
      const res = await studioApi.queuePublish(token, activeVideo.id, [
        'youtube',
        'instagram',
        'tiktok',
      ]);
      if (res.created.length > 0) {
        onPublishLogsAdded(res.created);
        setActionMsg(
          `${res.created.length} platform yayın kuyruğuna eklendi${res.skipped.length ? ` (${res.skipped.length} mükerrer kayıt korundu)` : ''}.`
        );
      } else {
        setActionMsg('Bu video zaten 3 platformun yayın kuyruğunda mevcut (mükerrer yayın koruması aktif).');
      }
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Yayın kuyruğuna eklenemedi.');
    } finally {
      setBusyAction(false);
    }
  }

  function handleCopyPrompt(sceneNumber: number, promptEn: string) {
    navigator.clipboard.writeText(promptEn);
    setCopiedSceneNum(sceneNumber);
    window.setTimeout(() => setCopiedSceneNum(null), 1600);
  }

  const currentScene = activeVideo?.scenes[activeSceneIdx] || activeVideo?.scenes[0];

  if (simple) {
    const needsMotion = writtenVideo?.scenes.some((scene) =>
      !scene.videoClipUrl && !localClips[writtenVideo.id + ':' + scene.sceneNumber]);
    const motionPreview = writtenVideo?.scenes.find((scene) => scene.videoClipUrl)?.videoClipUrl;
    const busy = generating || exportingWebm || Boolean(visualProgress);
    const seriesNames = [...new Map(videos
      .filter((video) => video.storyMode !== 'standalone' && video.seriesName.trim())
      .map((video) => [seriesKey(video.seriesName), video.seriesName])).values()];
    const nextEpisode = 1 + videos.reduce((latest, video) =>
      belongsToSeries(video, writtenSeriesName) ? Math.max(latest, video.episodeNumber) : latest, 0);
    return (
      <div className="mx-auto max-w-3xl space-y-6 py-4 sm:py-10">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Yazarak Video</h1>
          <p className="text-sm leading-relaxed text-slate-300">Fikrini yaz. Stüdyo sahneleri ve Türkçe anlatımı hazırlasın.</p>
        </div>
        <form className="space-y-4 rounded-xl border border-white/10 bg-[#12161F] p-4 sm:p-6"
          onSubmit={(event) => void handleGenerateVideo(event, undefined, true)}
          action="/api/ai/generate-video" method="post">
          <fieldset disabled={busy} className="space-y-2">
            <legend className="text-sm font-medium text-white">Tek video mu, dizi bölümü mü?</legend>
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border border-white/20 px-3 text-sm text-white has-checked:border-amber-400">
                <input type="radio" name="story-mode" value="standalone" required
                  checked={writtenMode === 'standalone'} onChange={() => { setWrittenMode('standalone'); setGenError(null); }}
                  className="accent-amber-400" />
                Tek video
              </label>
              <label className="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border border-white/20 px-3 text-sm text-white has-checked:border-amber-400">
                <input type="radio" name="story-mode" value="series" required
                  checked={writtenMode === 'series'} onChange={() => { setWrittenMode('series'); setGenError(null); }}
                  className="accent-amber-400" />
                Dizi bölümü
              </label>
            </div>
          </fieldset>
          {writtenMode === 'series' && (
            <div className="space-y-2">
              <label htmlFor="written-series-name" className="block text-sm font-medium text-white">Dizi adı</label>
              <input id="written-series-name" name="seriesName" list="available-series" required maxLength={100}
                value={writtenSeriesName} readOnly={busy} aria-describedby="written-series-episode"
                onChange={(event) => { setWrittenSeriesName(event.target.value); setGenError(null); }}
                placeholder="Yeni bir ad yaz veya mevcut diziyi seç"
                className="min-h-12 w-full rounded-lg border border-white/20 bg-[#0B0E14] px-3 text-base text-white focus-visible:outline-2 focus-visible:outline-amber-400" />
              <datalist id="available-series">{seriesNames.map((name) => <option key={name} value={name} />)}</datalist>
              <p id="written-series-episode" className="text-xs text-slate-400">
                {nextEpisode > 1 ? `Bölüm ${nextEpisode} önceki hikâyeden devam edecek.` : 'Yeni dizi 1. bölümle başlayacak.'}
              </p>
            </div>
          )}
          <div className="space-y-2">
            <label htmlFor="written-video-topic" className="block text-sm font-medium text-white">Video fikrin</label>
            <textarea ref={writtenTopicRef} id="written-video-topic" name="topic" required minLength={4} maxLength={2500} rows={5}
              value={writtenTopic} readOnly={generating || exportingWebm || Boolean(visualProgress)}
              onChange={(event) => { setWrittenTopic(event.target.value); setGenError(null); }}
              placeholder="Örneğin, gece yarısı son vapurda gizemli bir mektup bulan bir yolcunun hikâyesi."
              className="w-full resize-y rounded-lg border border-white/20 bg-[#0B0E14] p-3 text-base leading-relaxed text-white placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400" />
          </div>
          {genError && <p role="alert" className="text-sm text-red-300">{genError}</p>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-400">Yaklaşık {settings.defaultDurationMin || 2} dakika</p>
            <button type="submit" disabled={generating || exportingWebm || Boolean(visualProgress)}
              className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-amber-400 px-5 text-sm font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-60">
              <Sparkles aria-hidden="true" className="h-4 w-4" />
              {generating ? 'Hazırlanıyor…' : writtenMode === 'series' ? 'Bölümü Oluştur' : 'Video Oluştur'}
            </button>
          </div>
          {generating && !visualProgress && <p role="status" className="text-sm text-slate-300">Senaryo ve sahneler hazırlanıyor · {genElapsedSec} sn</p>}
        </form>
        {writtenVideo && (
          <section aria-label="Oluşturulan video" className="space-y-4 rounded-xl border border-white/10 bg-[#12161F] p-4 sm:p-6">
            <div className="space-y-1" aria-live="polite">
              <h2 className="text-xl font-semibold text-white">{writtenVideo.title}</h2>
              {writtenVideo.storyMode === 'series' && (
                <p className="text-sm text-amber-200">{writtenVideo.seriesName} · Bölüm {writtenVideo.episodeNumber}</p>
              )}
              <p className="text-sm text-slate-400">{writtenVideo.scenes.filter((scene) => scene.videoClipUrl || localClips[writtenVideo.id + ':' + scene.sceneNumber]).length}/{writtenVideo.scenes.length} hareketli sahne hazır</p>
            </div>
            {motionPreview ? <video className="max-h-72 max-w-full rounded-lg bg-black" src={motionPreview}
              aria-label="Hareketli sahne önizlemesi" controls muted playsInline preload="metadata" /> : writtenVideo.coverImageUrl && (
              <img src={writtenVideo.coverImageUrl} alt="İlk sahnenin görseli" className="max-h-64 max-w-full rounded-lg object-contain" />
            )}
            <div className="flex flex-wrap gap-3">
              {needsMotion ? (
                <button type="button" disabled={generating || Boolean(visualProgress)}
                  onClick={() => void prepareWrittenMotion(writtenVideo)}
                  className="min-h-12 rounded-lg bg-amber-400 px-5 text-sm font-semibold text-slate-950 disabled:opacity-60">
                  Eksik Hareketli Sahneleri Üret
                </button>
              ) : <button type="button" disabled={generating || exportingWebm || !writtenVideo.scenes.length}
                onClick={() => void handleExportFullMovieWebm()}
                className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-amber-400 px-5 text-sm font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-60">
                <Download aria-hidden="true" className="h-4 w-4" />
                {exportingWebm ? 'Video hazırlanıyor…' : 'Hareketli Videoyu İndir'}
              </button>}
              {needsMotion && !motionPreview && (
                <button type="button" disabled={busy} onClick={() => void prepareWrittenMotion(writtenVideo, true)}
                  className="min-h-12 rounded-lg border border-white/20 px-4 text-sm font-medium text-white hover:bg-white/5 disabled:opacity-60">
                  Önce Bir Sahne Dene
                </button>
              )}
              <button type="button" disabled={exportingWebm} onClick={() => { onSelectVideo(writtenVideo.id); onOpenDetails(); }}
                className="min-h-12 rounded-lg border border-white/20 px-4 text-sm font-medium text-white hover:bg-white/5 disabled:opacity-60">
                Sahne Ayrıntıları
              </button>
              <button type="button" disabled={busy} onClick={() => onDeleteVideo(writtenVideo)}
                className="inline-flex min-h-12 items-center gap-2 rounded-lg px-4 text-sm font-medium text-red-300 hover:bg-red-500/10 disabled:opacity-60">
                <Trash2 aria-hidden="true" className="h-4 w-4" />
                Videoyu Sil
              </button>
              {writtenVideo.storyMode === 'series' && (
                <button type="button" disabled={busy}
                  onClick={() => {
                    setWrittenMode('series');
                    setWrittenSeriesName(writtenVideo.seriesName);
                    setWrittenTopic('');
                    setGenError(null);
                    writtenTopicRef.current?.focus();
                  }}
                  className="min-h-12 rounded-lg border border-white/20 px-4 text-sm font-medium text-white hover:bg-white/5 disabled:opacity-60">
                  Sonraki Bölümü Yaz
                </button>
              )}
            </div>
            {needsMotion && <p className="text-xs text-slate-400">SkyReels sahneleri sırayla üretir. Yerel kısa klipler anlatım boyunca yeniden oynatılır.</p>}
            {visualProgress && <p role="status" className="text-sm text-slate-300">{visualProgress}</p>}
            {visualError && <p role="alert" className="text-sm text-red-300">{visualError}</p>}
            {exportProgressLabel && <p role="status" className="text-sm text-slate-300">{exportProgressLabel}</p>}
            {playerError && <p role="alert" className="text-sm text-red-300">{playerError}</p>}
            {actionMsg && !generating && !exportingWebm && <p role="status" className="text-sm text-slate-300">{actionMsg}</p>}
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Üst Başlık ve Yeni Video Üret Düğmesi */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-white">Video Üretim Stüdyosu</h1>
          <p className="text-sm text-slate-400">
            Canlı Gemini konu doğrulama, sinematik senaryo/sahne planlama, doğal Türkçe WAV seslendirme
            ve 10 kriterli kalite kontrol kapısı.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {generating && (
            <button
              type="button"
              onClick={handleStopGeneration}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-red-500/15 border border-red-500/35 text-red-300 hover:bg-red-500/25 text-xs font-medium whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Üretimi Durdur</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCreator((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#0B0E14] text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{showCreator ? 'Üretim Formunu Gizle' : 'Yeni Video Oluştur'}</span>
          </button>
        </div>
      </div>

      {genError && (
        <div className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
          {genError}
        </div>
      )}

      {actionMsg && (
        <div className="p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
          {actionMsg}
        </div>
      )}

      {/* Yeni Video Üretim Paneli */}
      {showCreator && (
        <section
          ref={creatorSectionRef}
          className="p-6 rounded-xl bg-[#12161F] border border-amber-500/30 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">Yeni Sinematik Video Üret (Canlı Gemini API)</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                3 dakikaya kadar 9:16 dikey (Shorts/Reels/TikTok), 3 dakikadan uzun bölümler otomatik
                16:9 YouTube Normal formatında planlanır.
              </p>
            </div>
            <button
              type="button"
              disabled={searchingTopics}
              onClick={handleSuggestTopics}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-white/[0.12] bg-[#0B0E14] hover:bg-white/[0.06] text-xs font-medium text-amber-300 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{searchingTopics ? 'Google Arama ile Doğrulanıyor...' : 'Güncel Konu Öner (Doğrulamalı)'}</span>
            </button>
          </div>

          {/* Gemini Google Search Grounding Konu Önerileri */}
          {suggestedTopics.length > 0 && (
            <div className="space-y-3 border-y border-white/[0.08] py-4">
              <div className="text-xs font-medium text-slate-300">
                Önerilen Özgün Video Konuları (Seçmek için tıklayın)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {suggestedTopics.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setTopic(item.title);
                      if (CONTENT_CATEGORIES.includes(item.category)) {
                        setCategory(item.category);
                      }
                      setIsFictional(!item.isFactBased);
                      setDurationMin(item.recommendedDurationMin || 2);
                    }}
                    className="text-left p-3.5 rounded-lg bg-[#0B0E14] border border-white/[0.08] hover:border-amber-500/50 transition-colors space-y-1.5"
                  >
                    <div className="text-xs font-semibold text-white leading-snug">{item.title}</div>
                    <div className="text-[11px] text-amber-300/90">
                      {item.category} · <span className="font-mono tabular-nums">~{item.estimatedCredits} kredi</span>
                    </div>
                    <p className="text-[11px] text-slate-400 line-clamp-2">{item.hookTr}</p>
                    <p className="text-[11px] text-slate-500">{item.verificationNote}</p>
                  </button>
                ))}
              </div>
              {topicSources.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                  <span>Doğrulama kaynakları:</span>
                  {topicSources.slice(0, 4).map((src, i) => (
                    <a
                      key={i}
                      href={src.uri}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-amber-400/90 hover:underline"
                    >
                      <span className="truncate max-w-[200px]">{src.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleGenerateVideo} noValidate className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-6 space-y-1.5">
                <label className="text-xs text-slate-300 block">Video Konusu / Hikâye Fikri</label>
                <input
                  ref={topicInputRef}
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Örn. Son Sinyal Bölüm 2: Kapalı Bizans Geçidinin Ardındaki Akustik Oda"
                  className="w-full px-3.5 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-500/70"
                />
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[10px] text-slate-500">Hızlı fikir:</span>
                  {[
                    'Son Sinyal Bölüm 2: Kapalı Bizans Geçidindeki Akustik Oda',
                    'Kâzım Bey’in Gece 04:00 Buzdolabı Operasyonu',
                    'Göbeklitepe Taşlarının Çözülemeyen Akustik Sırrı',
                  ].map((idea) => (
                    <button
                      key={idea}
                      type="button"
                      onClick={() => {
                        setTopic(idea);
                        setGenError(null);
                      }}
                      className="text-[10px] px-2 py-0.5 rounded bg-white/[0.04] hover:bg-amber-500/15 border border-white/[0.08] hover:border-amber-500/40 text-slate-300 hover:text-amber-200 transition-colors"
                    >
                      {idea}
                    </button>
                  ))}
                </div>
              </div>

              <div className="md:col-span-3 space-y-1.5">
                <label className="text-xs text-slate-300 block">İçerik Kategorisi</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ContentCategory)}
                  className="w-full px-3 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white focus:outline-none focus:border-amber-500/70"
                >
                  {CONTENT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3 space-y-1.5">
                <label className="text-xs text-slate-300 block">Hedef Video Süresi</label>
                <select
                  value={durationMin}
                  onChange={(e) => setDurationMin(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm font-mono text-white focus:outline-none focus:border-amber-500/70"
                >
                  <option value={2}>2 Dakika (9:16 Shorts / Reels / TikTok)</option>
                  <option value={3}>3 Dakika (9:16 Maksimum Shorts)</option>
                  <option value={5}>5 Dakika (16:9 YouTube Normal)</option>
                  <option value={10}>10 Dakika (16:9 YouTube Uzun Bölüm)</option>
                  <option value={15}>15 Dakika (16:9 Mini Belgesel)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-5 space-y-1.5">
                <label className="text-xs text-slate-300 block">Seri Adı</label>
                <input
                  value={seriesName}
                  onChange={(e) => setSeriesName(e.target.value)}
                  className="w-full px-3.5 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white focus:outline-none focus:border-amber-500/70"
                />
              </div>

              <div className="md:col-span-2 space-y-1.5">
                <label className="text-xs text-slate-300 block">Bölüm No</label>
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={episodeNumber}
                  onChange={(e) => setEpisodeNumber(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm font-mono tabular-nums text-white focus:outline-none focus:border-amber-500/70"
                />
              </div>

              <div className="md:col-span-5 space-y-1.5">
                <label className="text-xs text-slate-300 block">İçerik Gerçeklik Beyanı</label>
                <div className="flex items-center gap-1 p-1 bg-[#0B0E14] border border-white/[0.08] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setIsFictional(true)}
                    className={`flex-1 py-1.5 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      isFictional ? 'bg-amber-500 text-[#0B0E14]' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Özgün Kurgu / Dizi
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsFictional(false)}
                    className={`flex-1 py-1.5 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      !isFictional ? 'bg-amber-500 text-[#0B0E14]' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Doğrulanmış Bilgi / Belgesel
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs text-slate-300">Görsel Üretim Tarzı ve Kredi Modu</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setVisualStyleMode('cinematic_still_motion')}
                  className={`text-left p-3 rounded-lg border transition-colors ${
                    visualStyleMode === 'cinematic_still_motion'
                      ? 'bg-amber-500/12 border-amber-500/50 text-white'
                      : 'bg-[#0B0E14] border-white/[0.08] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="text-xs font-semibold">
                    Sinematik Görsel Hikâye (0–10 Kredi · Viral Hamam Böceği / Ken Burns)
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    35mm yüksek kontrastlı kareler + yavaş zoom/pan + Foley SFX + 1 opsiyonel Flow
                    açılış kancası. Harici GPU gerekmez.
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setVisualStyleMode('cinematic_video_hybrid')}
                  className={`text-left p-3 rounded-lg border transition-colors ${
                    visualStyleMode === 'cinematic_video_hybrid'
                      ? 'bg-amber-500/12 border-amber-500/50 text-white'
                      : 'bg-[#0B0E14] border-white/[0.08] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="text-xs font-semibold">
                    Sinematik Hareketli Video (20–30 Kredi · Flow Hero + ComfyUI)
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    2–3 Flow Veo 3.1 Lite kahraman sahne + yerel ComfyUI Wan2.1/LTX hareketli sahneler.
                  </div>
                </button>
              </div>
            </div>

            {/* Sinematik Motion + Pexels B-Roll Otomatik Eşleştirme Seçenekleri */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg bg-[#0B0E14] border border-white/[0.08]">
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <Film className="w-3.5 h-3.5 text-amber-400" />
                    <span>Sinematik Motion (High-Motion · Fal.ai &amp; Replicate)</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Açıkken bulut video pipeline&apos;ına düşük 16 FPS yerine{' '}
                    <span className="font-mono text-slate-200">24 FPS · 100–121 kare · shift 7</span>{' '}
                    parametreleri gönderilir.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(settings.cinematicMotion)}
                  disabled={togglingMotion}
                  onClick={() => void handleToggleCinematicMotion()}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
                    settings.cinematicMotion
                      ? 'bg-amber-500/20 border border-amber-500/50 text-amber-200'
                      : 'bg-white/[0.06] border border-white/[0.1] text-slate-300 hover:border-white/20'
                  }`}
                >
                  {settings.cinematicMotion ? 'Açık (24 FPS)' : 'Kapalı (16 FPS)'}
                </button>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg bg-[#0B0E14] border border-white/[0.08]">
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Pexels B-Roll Otomatik Eşleştir ($0)</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Senaryo üretildiğinde her sahnenin konusuna göre Pexels API&apos;den ücretsiz HD B-roll klipleri otomatik bağlar.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoFetchBrollAfterGen}
                  onClick={() => setAutoFetchBrollAfterGen((v) => !v)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    autoFetchBrollAfterGen
                      ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-200'
                      : 'bg-white/[0.06] border border-white/[0.1] text-slate-300 hover:border-white/20'
                  }`}
                >
                  {autoFetchBrollAfterGen ? 'Otomatik: Açık' : 'Otomatik: Kapalı'}
                </button>
              </div>
            </div>

            {characters.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs text-slate-300">Karakter Devamlılığı Bağlantısı (İsteğe Bağlı)</div>
                <div className="flex flex-wrap gap-2">
                  {characters.map((ch) => {
                    const checked = selectedCharIds.includes(ch.id);
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() =>
                          setSelectedCharIds((prev) =>
                            checked ? prev.filter((id) => id !== ch.id) : [...prev, ch.id]
                          )
                        }
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                          checked
                            ? 'bg-amber-500/15 border-amber-500/45 text-amber-200'
                            : 'bg-[#0B0E14] border-white/[0.08] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {ch.name} ({ch.voiceName})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {generating && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200">
                <div className="flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-amber-400 shrink-0" />
                  <span>
                    Senaryo motoru sahneleri, Türkçe anlatım metnini, SRT taslağını ve paylaşım metinlerini hazırlıyor…
                    <span className="ml-2 font-mono tabular-nums text-amber-300">({genElapsedSec} sn)</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleStopGeneration}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-500/20 hover:bg-red-500/30 text-red-200 text-[11px] font-medium"
                >
                  <Square className="w-3 h-3" />
                  <span>Durdur</span>
                </button>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="submit"
                disabled={generating}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#0B0E14] text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
                <span>
                  {generating
                    ? `Üretiliyor... (${genElapsedSec} sn)`
                    : 'Tam Senaryo & Sahne Planını Üret'}
                </span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Proje Seçici Şerit */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {videos.map((v) => {
          const selected = v.id === activeVideo?.id;
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => onSelectVideo(v.id)}
              className={`px-3.5 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                selected
                  ? 'bg-[#1A202D] border-amber-500/50 text-white'
                  : 'bg-[#12161F] border-white/[0.08] text-slate-400 hover:text-slate-200'
              }`}
            >
              {v.title} · <span className="font-mono tabular-nums">{v.actualDurationSec} sn</span>
            </button>
          );
        })}
      </div>

      {/* Aktif Video Çalışma Alanı */}
      {activeVideo && (
        <div className="space-y-6">
          {/* Proje Üst Bilgi & Sekme Çubuğu */}
          <div className="p-5 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="text-xs text-slate-400">
                  {activeVideo.storyMode === 'standalone'
                    ? 'Tek video'
                    : `${activeVideo.seriesName} · Bölüm ${activeVideo.episodeNumber}`} ·{' '}
                  {activeVideo.category}
                </div>
                <h2 className="text-xl font-semibold text-white">{activeVideo.title}</h2>
                <p className="text-xs text-slate-400 leading-relaxed max-w-3xl">
                  {activeVideo.synopsis}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => handleGenerateVideo(undefined, activeVideo.title)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-slate-200 whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Yeniden Üret</span>
                </button>
                <button
                  type="button"
                  disabled={!activeVideo.qcPassed || busyAction}
                  onClick={handleQueueToSocial}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-[#0B0E14] text-xs font-semibold whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {activeVideo.qcPassed ? 'Yayın Kuyruğuna Gönder' : 'Önce QC Onayı Gerekli'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={generating || exportingWebm || busyAction || Boolean(visualProgress)}
                  onClick={() => onDeleteVideo(activeVideo)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-xs font-medium text-red-300 hover:bg-red-500/10 disabled:opacity-60"
                >
                  <Trash2 aria-hidden="true" className="w-4 h-4" />
                  Videoyu Sil
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-white/[0.06]">
              <div className="flex items-center gap-1 p-1 bg-[#0B0E14] rounded-lg border border-white/[0.06] overflow-x-auto">
                {(
                  [
                    { id: 'preview', label: 'Önizleme & Sahneler' },
                    { id: 'voice_srt', label: 'Türkçe Seslendirme & SRT' },
                    { id: 'qc', label: `Kalite Kontrol (${activeVideo.qcChecks.filter((c) => c.passed).length}/10)` },
                    { id: 'social_copy', label: 'Platform Metinleri' },
                  ] as { id: StudioSubTab; label: string }[]
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSubTab(t.id)}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      subTab === t.id
                        ? 'bg-[#1E2534] text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="text-xs text-slate-400 font-mono tabular-nums">
                {activeVideo.actualDurationSec} sn · {activeVideo.aspectRatio} ·{' '}
                {activeVideo.estimatedFlowCredits} Flow kredi · ${activeVideo.estimatedUsdCost.toFixed(2)}
              </div>
            </div>
          </div>

          {/* Gizli senkron ses oynatıcı öğesi */}
          <audio ref={audioElRef} className="hidden" />

          {/* Alt Sekme 1: 9:16 Dikey Sesli Sinematik Önizleme & Yerel MP4 Montaj Sahne Planı */}
          {subTab === 'preview' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* Duyarlı Video Önizleme Oynatıcısı (Kontroller, Tam Ekran & Teknik Meta Veriler) */}
              <div className="xl:col-span-4 p-5 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-4">
                <VideoPreviewPlayer
                  video={activeVideo}
                  currentScene={currentScene}
                  activeSceneIdx={activeSceneIdx}
                  localClipUrl={
                    currentScene
                      ? localClips[`${activeVideo.id}:${currentScene.sceneNumber}`]
                      : undefined
                  }
                  isPlaying={isPlayingPreview}
                  isLoadingAudio={isLoadingSceneAudio}
                  audioProgressPct={audioProgressPct}
                  audioCurrentSec={audioCurrentSec}
                  audioDurationSec={audioDurationSec}
                  isMuted={isPlayerMuted}
                  playbackRate={playbackRate}
                  ambientSfxEnabled={ambientSfxEnabled}
                  cinematicMotion={Boolean(settings.cinematicMotion)}
                  outputQuality={activeOutputQuality}
                  activeAudioMeta={activeAudioMeta}
                  playerError={playerError}
                  exportProgressLabel={exportProgressLabel}
                  onTogglePlay={handleToggleCinemaPlay}
                  onSelectScene={handlePlayerSelectScene}
                  onSeekPct={handleSeekAudioPct}
                  onToggleMute={handleTogglePlayerMute}
                  onChangePlaybackRate={handleChangePlaybackRate}
                  onToggleAmbientSfx={handleToggleAmbientSfx}
                />

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleToggleCinemaPlay}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#0B0E14] text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    {isPlayingPreview ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>
                      {isLoadingSceneAudio
                        ? 'Ses Yükleniyor...'
                        : isPlayingPreview
                          ? 'Sesli Oynatmayı Durdur'
                          : 'Sesli Oynat (Türkçe)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadSrt}
                    className="inline-flex items-center gap-1.5 py-2.5 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs font-medium text-slate-200 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.SRT</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Yerel MP4 Bağla</span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm"
                      className="hidden"
                      onChange={(e) => {
                        if (currentScene) {
                          handleAttachLocalClip(currentScene.sceneNumber, e.target.files?.[0] || null);
                        }
                        e.currentTarget.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowStockDrawer((v) => !v)}
                    className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors ${
                      showStockDrawer
                        ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-200'
                        : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.08] text-emerald-300'
                    }`}
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Pexels B-Roll Öner ($0)</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={exportingWebm}
                    onClick={handleExportSceneWebm}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-slate-200 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Film className="w-3.5 h-3.5 text-amber-400" />
                    <span>Bu Sahneyi İndir</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportingWebm}
                    onClick={handleExportFullMovieWebm}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs font-semibold text-emerald-300 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{exportingWebm ? 'Kaydediliyor...' : 'Tam Filmi İndir'}</span>
                  </button>
                </div>

                {currentScene && (
                  <LocalReelsPanel
                    key={activeVideo.id + ':' + currentScene.sceneNumber}
                    token={token}
                    narration={currentScene.narrationTr}
                    motionPrompt={currentScene.visualPromptEn || ''}
                    readyClip={reelsScenes[activeVideo.id + ':' + currentScene.sceneNumber]}
                    onReady={(clip) => setReelsScenes((previous) => ({ ...previous, [activeVideo.id + ':' + currentScene.sceneNumber]: clip }))}
                    imageUrl={currentScene.previewImageUrl}
                    clipUrl={localClips[activeVideo.id + ':' + currentScene.sceneNumber] || currentScene.videoClipUrl}
                  />
                )}


                <div className="space-y-2">
                  <button type="button" onClick={() => void handleAssembleReels()}
                    disabled={assemblingReels || readyReels.length < 2 || readyReels.some((clip) => !clip)}
                    className="rounded-lg border border-emerald-500/40 px-3 py-2 text-xs font-semibold text-emerald-200 disabled:opacity-50">
                    {assemblingReels ? 'Sahneler birleştiriliyor' : 'Tüm sahneleri MP4 indir'}
                  </button>
                  <p className="text-xs text-slate-300" role="status">
                    {readyReels.filter(Boolean).length}/{readyReels.length} sahne hazır. Her sahneyi yukarıdaki panelde hazırla. Sayfayı yenilemeden tam videoyu indir.
                  </p>
                  {reelsError && <p className="text-xs text-red-300" role="alert">{reelsError}</p>}
                </div>


                {/* Senaryo Tabanlı Pexels / Pixabay B-Roll Öneri & Otomatik Eşleştirme Çekmecesi */}
                {showStockDrawer && (
                  <div className="p-3.5 rounded-lg bg-[#0B0E14] border border-emerald-500/30 space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-emerald-300">
                        Senaryoya Göre B-Roll (Sahne {currentScene?.sceneNumber})
                      </span>
                      <select
                        value={stockProvider}
                        onChange={(e) =>
                          setStockProvider(e.target.value as 'pexels_free' | 'pixabay_free')
                        }
                        className="bg-[#12161F] border border-white/[0.1] rounded px-2 py-0.5 text-[11px] text-white"
                      >
                        <option value="pexels_free">Pexels ($0)</option>
                        <option value="pixabay_free">Pixabay ($0)</option>
                      </select>
                    </div>

                    {/* Senaryodan Otomatik Çıkarılan Anahtar Kelimeler */}
                    {sceneBrollSuggestion && sceneBrollSuggestion.keywords.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] text-slate-400">
                          Senaryodan çıkarılan arama önerileri (tıklayıp anında çekin):
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {sceneBrollSuggestion.keywords.map((kw) => (
                            <button
                              key={kw}
                              type="button"
                              disabled={stockLoading}
                              onClick={() => void handleSearchStockBroll(kw)}
                              className={`px-2 py-1 rounded text-[11px] font-mono border transition-colors ${
                                stockQuery.toLowerCase() === kw.toLowerCase()
                                  ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                                  : 'bg-[#12161F] border-white/[0.08] text-slate-300 hover:border-emerald-400/50'
                              }`}
                            >
                              {kw}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex gap-1.5">
                      <input
                        value={stockQuery}
                        onChange={(e) => setStockQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleSearchStockBroll();
                          }
                        }}
                        placeholder="Örn. dark rain street, futuristic tunnel"
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-[#12161F] border border-white/[0.1] text-xs text-white"
                      />
                      <button
                        type="button"
                        disabled={stockLoading}
                        onClick={() => void handleSearchStockBroll()}
                        className="px-3 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-[#0B0E14] text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                      >
                        {stockLoading ? '...' : 'Ara'}
                      </button>
                    </div>

                    {/* Tüm Senaryo Sahnelerine Tek Tıkla Pexels Otomatik Eşleştirme */}
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/[0.06]">
                      <button
                        type="button"
                        disabled={autoFetchingBroll}
                        onClick={() => void handleAutoFetchPexelsBroll(false)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-[11px] font-semibold text-emerald-200 disabled:opacity-50 whitespace-nowrap"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>
                          {autoFetchingBroll
                            ? 'Pexels Eşleştiriliyor...'
                            : 'Tüm Boş Sahnelere Otomatik B-Roll Çek'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={autoFetchingBroll}
                        onClick={() => void handleAutoFetchPexelsBroll(true)}
                        className="px-2.5 py-1.5 rounded bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[11px] text-slate-300 disabled:opacity-50 whitespace-nowrap"
                      >
                        Tümünü Yenile
                      </button>
                    </div>

                    {pexelsConfigured === false && brollSuggestNotice && (
                      <div className="p-2.5 rounded bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 space-y-1.5">
                        <p>{brollSuggestNotice}</p>
                        <a
                          href="https://www.pexels.com/api/new/"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-amber-300 hover:underline"
                        >
                          <span>Ücretsiz PEXELS_API_KEY Al (pexels.com/api/new)</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    )}

                    {stockResults.length > 0 && (
                      <div className="grid grid-cols-2 gap-2 max-h-60 overflow-y-auto">
                        {stockResults.map((clip) => (
                          <button
                            key={clip.id}
                            type="button"
                            onClick={() => void handleAttachStockClip(clip)}
                            className="text-left p-1.5 rounded bg-[#12161F] border border-white/[0.08] hover:border-emerald-400/60 space-y-1 transition-colors"
                          >
                            {clip.thumbnailUrl && (
                              <img
                                src={clip.thumbnailUrl}
                                alt={clip.title}
                                className="w-full h-20 object-cover rounded"
                              />
                            )}
                            <div className="text-[10px] font-medium text-emerald-300 truncate">
                              Sahne {currentScene?.sceneNumber}&apos;e Bağla
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {clip.author} · {clip.durationSec}s · {clip.width}×{clip.height}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Harici API Merkezi üzerinden <span className="font-mono text-slate-200">FAL_KEY</span>{' '}
                  (en ucuz bulut Wan/LTX MP4), <span className="font-mono text-slate-200">PEXELS_API_KEY</span>{' '}
                  ($0 ticari B-roll) veya yerel <span className="font-mono text-slate-200">ComfyUI</span>{' '}
                  kliplerini bağlayıp tek tıkla tam filmi indirebilirsiniz.
                </p>
              </div>

              {/* Sahne-Sahne Senaryo, Harici API Medya Üretimi ve Prompt Listesi */}
              <div className="xl:col-span-8 p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-white">
                      Sinematik Sahne Planı — Ücretsiz / En Ucuz Harici API &amp; Yerel ComfyUI Akışı
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Her sahne için $0 Pollinations görsel, en ucuz fal.ai/Replicate hareketli MP4 veya
                      yerel ComfyUI MP4 bağlayabilirsiniz.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={autoFetchingBroll}
                      onClick={() => void handleAutoFetchPexelsBroll(false)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs font-semibold text-emerald-200 transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                      <span>
                        {autoFetchingBroll
                          ? 'Pexels Eşleştiriliyor...'
                          : 'Senaryodan Pexels B-Roll Doldur ($0)'}
                      </span>
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(settings.cinematicMotion)}
                      disabled={togglingMotion}
                      onClick={() => void handleToggleCinematicMotion()}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50 ${
                        settings.cinematicMotion
                          ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                          : 'bg-[#0B0E14] border-white/[0.1] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <Film className="w-3.5 h-3.5 text-amber-400" />
                      <span>
                        {settings.cinematicMotion
                          ? 'Sinematik Motion: High-Motion (24 FPS)'
                          : 'Sinematik Motion: Kapalı (16 FPS)'}
                      </span>
                    </button>
                    <span className="text-xs font-mono tabular-nums text-slate-400">
                      {activeVideo.scenes.length} sahne
                    </span>
                  </div>
                </div>

                {/* Video Output Quality Configuration Panel (Draft / HD / 4K) */}
                <div className="p-4 rounded-xl bg-[#0B0E14] border border-white/[0.08] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="text-xs font-semibold text-white">
                        Video Output Quality — Render Kalite Modu
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Seçilen mod Fal.ai, Replicate, SiliconFlow, Pexels ve tarayıcı WebM dışa aktarım
                        parametrelerini otomatik ayarlar.
                      </p>
                    </div>
                    <span className="text-[11px] font-mono text-amber-300">
                      Aktif: {activeQualityMeta.label}
                    </span>
                  </div>

                  <div
                    role="radiogroup"
                    aria-label="Video Output Quality"
                    className="grid grid-cols-1 md:grid-cols-3 gap-2.5"
                  >
                    {VIDEO_QUALITY_OPTIONS.map((opt) => {
                      const selected = activeOutputQuality === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={savingQuality}
                          onClick={() => void handleSelectOutputQuality(opt.id)}
                          className={`text-left p-3 rounded-lg border transition-colors space-y-1.5 disabled:opacity-60 ${
                            selected
                              ? 'bg-amber-500/12 border-amber-500/55 text-white'
                              : 'bg-[#12161F] border-white/[0.08] text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold">{opt.label}</span>
                            <span
                              className={`text-[10px] font-mono ${
                                selected ? 'text-amber-300' : 'text-slate-400'
                              }`}
                            >
                              {opt.badge}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 leading-snug">{opt.summary}</p>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-2 pt-1 border-t border-white/[0.06] text-[11px]">
                    <div className="space-y-0.5">
                      <div className="text-slate-500">Fal.ai Parametreleri</div>
                      <div className="font-mono text-slate-300">
                        {activeQualityMeta.falSummary(Boolean(settings.cinematicMotion))}
                      </div>
                    </div>
                    <div className="space-y-0.5">
                      <div className="text-slate-500">Replicate Parametreleri</div>
                      <div className="font-mono text-slate-300">
                        {activeQualityMeta.replicateSummary(Boolean(settings.cinematicMotion))}
                      </div>
                    </div>
                    <div className="space-y-0.5">
                      <div className="text-slate-500">WebM &amp; Pexels Çıktısı</div>
                      <div className="font-mono text-slate-300">{activeQualityMeta.exportSummary}</div>
                    </div>
                  </div>
                </div>

                <div className="divide-y divide-white/[0.06]">
                  {activeVideo.scenes.map((sc, idx) => {
                    const isFocused = idx === activeSceneIdx;
                    const hasLocalClip = Boolean(localClips[`${activeVideo.id}:${sc.sceneNumber}`]);
                    const hasCloudClip = Boolean(sc.videoClipUrl);
                    return (
                      <div
                        key={sc.sceneNumber}
                        onClick={() => {
                          if (isPlayingPreview) {
                            void playSceneAtIndex(idx);
                          } else {
                            setActiveSceneIdx(idx);
                          }
                        }}
                        className={`py-4 px-3 -mx-3 rounded-lg cursor-pointer transition-colors space-y-2.5 ${
                          isFocused ? 'bg-white/[0.04]' : 'hover:bg-white/[0.02]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-semibold text-white">
                            Sahne {sc.sceneNumber} · {sc.location}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-slate-400">
                            <span>
                              {sc.startSec}s–{sc.endSec}s
                            </span>
                            <span
                              className={
                                hasLocalClip || hasCloudClip ? 'text-emerald-400' : 'text-amber-300'
                              }
                            >
                              {hasLocalClip
                                ? 'Yerel MP4'
                                : hasCloudClip
                                  ? 'Hareketli MP4'
                                  : 'Yerel ComfyUI ($0)'}
                            </span>
                            <button
                              type="button"
                              disabled={busySceneMedia === `img:${sc.sceneNumber}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleGenerateExternalImage(sc);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] font-sans text-[11px] text-slate-200 disabled:opacity-50 whitespace-nowrap"
                            >
                              <ImageIcon className="w-3 h-3 text-amber-300" />
                              <span>
                                {busySceneMedia === `img:${sc.sceneNumber}`
                                  ? 'Üretiliyor...'
                                  : 'Yapay Zekâ Görseli'}
                              </span>
                            </button>
                            <label
                              onClick={(event) => event.stopPropagation()}
                              className="inline-flex cursor-pointer items-center gap-1 rounded bg-white/[0.06] px-2 py-1 font-sans text-[11px] text-slate-200 focus-within:ring-1 focus-within:ring-amber-400"
                            >
                              <Upload className="h-3 w-3 text-emerald-400" />
                              <span>Görsel Yükle</span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                disabled={Boolean(busySceneMedia)}
                                className="sr-only"
                                onChange={(event) => {
                                  const file = event.currentTarget.files?.[0];
                                  if (file) void handleAttachSceneImage(sc, file);
                                  event.currentTarget.value = '';
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              disabled={busySceneMedia === `vid:${sc.sceneNumber}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleGenerateExternalVideo(sc);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] font-sans text-[11px] text-amber-200 disabled:opacity-50 whitespace-nowrap"
                            >
                              <Video className="w-3 h-3 text-amber-400" />
                              <span>
                                {busySceneMedia === `vid:${sc.sceneNumber}`
                                  ? 'MP4 Üretiliyor...'
                                  : 'MP4 ($0→Ucuz)'}
                              </span>
                            </button>
                            <label
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] font-sans text-[11px] text-slate-200 cursor-pointer whitespace-nowrap"
                            >
                              <Upload className="w-3 h-3 text-emerald-400" />
                              <span>{hasLocalClip ? 'MP4 Değiştir' : 'MP4 Bağla'}</span>
                              <input
                                type="file"
                                accept="video/mp4,video/webm"
                                className="hidden"
                                onChange={(e) => {
                                  handleAttachLocalClip(sc.sceneNumber, e.target.files?.[0] || null);
                                  e.currentTarget.value = '';
                                }}
                              />
                            </label>
                          </div>
                        </div>

                        <p className="text-sm text-slate-200 leading-relaxed">
                          <span className="text-amber-300/90 font-medium">{sc.speaker}:</span> “{sc.narrationTr}”
                        </p>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-slate-400">
                          <div>Kamera: {sc.cameraAngle}</div>
                          <div>Işık: {sc.lighting}</div>
                          <div>Ses Efekti: {sc.sfx}</div>
                          <div>Müzik: {sc.musicCue}</div>
                        </div>

                        <div className="flex items-start justify-between gap-3 bg-[#0B0E14] border border-white/[0.06] rounded-lg p-2.5">
                          <p className="text-[11px] font-mono text-slate-300 leading-relaxed">
                            {sc.visualPromptEn}
                          </p>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopyPrompt(sc.sceneNumber, sc.visualPromptEn);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-slate-200 whitespace-nowrap shrink-0"
                          >
                            {copiedSceneNum === sc.sceneNumber ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" />
                                <span>Kopyalandı</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>ComfyUI Prompt</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Alt Sekme 2: ElevenLabs Multilingual v2 & Gemini 3.8 TTS Seslendirme Stüdyosu + SRT */}
          {subTab === 'voice_srt' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-5">
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-white">
                    Türkçe Seslendirme Stüdyosu (Önce Ücretsiz $0 → Sonra En Ucuz)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Varsayılan olarak #1 Edge-TTS ($0) → #2 Gemini 3.8 Ücretsiz Kota → #3 ElevenLabs
                    Multilingual v2 sırasıyla Türkçe ses üretir.
                  </p>
                </div>

                <div className="p-3.5 rounded-lg border bg-emerald-500/10 border-emerald-500/30 text-xs text-emerald-200 leading-relaxed flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>Ücretsiz Öncelik Aktif:</strong> Önce anahtarsız{' '}
                    <span className="font-mono">Edge-TTS ($0)</span> ve{' '}
                    <span className="font-mono">Gemini 3.8 TTS</span> kullanılır. Pro ses için{' '}
                    <span className="font-mono text-white">ELEVENLABS_API_KEY</span>{' '}
                    {audioProviders?.elevenlabsConfigured ? '(Aktif)' : '(Opsiyonel)'}.
                  </span>
                  <a
                    href="https://elevenlabs.io/app/settings/api-keys"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-amber-300 hover:underline font-medium whitespace-nowrap"
                  >
                    ElevenLabs API Sitesine Git ↗
                  </a>
                </div>

                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs text-slate-300 block">
                      Ses Sağlayıcı Tercihi (Ücretsiz & Pro Motorlar)
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-[#0B0E14] rounded-lg border border-white/[0.08]">
                      {(
                        [
                          { id: 'auto', label: 'Otomatik ($0→Pro)' },
                          ...(audioProviders?.emaAvailable
                            ? [{ id: 'ema_local' as const, label: 'EMA Türkçe (çevrimdışı)' }]
                            : []),
                          ...(audioProviders?.windowsSpeechSupported
                            ? [{ id: 'windows_local' as const, label: 'Windows Türkçe (yerel)' }]
                            : []),
                          { id: 'edge_tts', label: 'Edge-TTS ($0)' },
                          { id: 'gemini', label: 'Gemini 3.8 ($0)' },
                          {
                            id: 'openai',
                            label: audioProviders?.openaiTtsConfigured
                              ? 'OpenAI HD ✓'
                              : 'OpenAI HD',
                          },
                          {
                            id: 'fish_audio',
                            label: audioProviders?.fishAudioConfigured
                              ? 'Fish Audio ✓'
                              : 'Fish Audio',
                          },
                          {
                            id: 'cartesia',
                            label: audioProviders?.cartesiaConfigured
                              ? 'Cartesia Pro ✓'
                              : 'Cartesia Pro',
                          },
                          {
                            id: 'elevenlabs',
                            label: audioProviders?.elevenlabsConfigured
                              ? 'ElevenLabs ✓'
                              : 'ElevenLabs Pro',
                          },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setTtsProviderPref(opt.id)}
                          className={`py-1.5 px-2 rounded-md text-[11px] font-medium transition-colors truncate ${
                            ttsProviderPref === opt.id
                              ? 'bg-amber-500 text-[#0B0E14] font-semibold'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs text-slate-300 block">Seslendirilecek Sahne</label>
                    <select
                      value={ttsSceneIndex}
                      onChange={(e) => setTtsSceneIndex(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white"
                    >
                      {activeVideo.scenes.map((sc, i) => (
                        <option key={sc.sceneNumber} value={i}>
                          Sahne {sc.sceneNumber} ({sc.speaker}) — {sc.narrationTr.slice(0, 56)}...
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-300 block">ElevenLabs Multilingual v2 Sesi</label>
                      <select
                        value={elevenLabsVoiceId}
                        onChange={(e) => setElevenLabsVoiceId(e.target.value)}
                        className="w-full px-3 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white"
                      >
                        {(
                          audioProviders?.elevenlabsVoices || [
                            { id: 'pNInz6obpgDQGcFmaJgB', name: 'Adam', descriptionTr: 'Erkek · Derin Sinematik' },
                            { id: 'ErXwobaYiN019PkySvjV', name: 'Antoni', descriptionTr: 'Erkek · Hikâye Anlatıcısı' },
                            { id: '21m00Tcm4TlvDq8ikWAM', name: 'Rachel', descriptionTr: 'Kadın · Dramatik' },
                            { id: 'EXAVITQu4vr4xnSDxMaL', name: 'Bella', descriptionTr: 'Kadın · Sıcak' },
                            { id: 'N2lVS1w4EtoT3dr4eOWO', name: 'Callum', descriptionTr: 'Erkek · Gizem / Absürt' },
                          ]
                        ).map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name} ({v.descriptionTr})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-300 block">Gemini 3.8 Yedek / Diyalog Sesi</label>
                      <select
                        value={ttsVoice}
                        onChange={(e) => setTtsVoice(e.target.value as typeof ttsVoice)}
                        className="w-full px-3 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white"
                      >
                        <option value="Kore">Kore (Kadın — Net / Sinematik)</option>
                        <option value="Charon">Charon (Erkek — Derin / Belgesel)</option>
                        <option value="Fenrir">Fenrir (Erkek — Dramatik)</option>
                        <option value="Puck">Puck (Enerjik / Akıcı)</option>
                        <option value="Zephyr">Zephyr (Yumuşak / Duygusal)</option>
                      </select>
                    </div>
                  </div>

                  {audioProviders?.emaAvailable && (ttsProviderPref === 'auto' || ttsProviderPref === 'ema_local') && !ttsDualMode && (
                    <label className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                      EMA anlatım hızı
                      <select value={emaSpeed} onChange={(event) => setEmaSpeed(Number(event.target.value))}
                        className="rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 text-white">
                        <option value={0.85}>Yavaş · 0,85×</option>
                        <option value={1}>Normal · 1×</option>
                        <option value={1.15}>Hızlı · 1,15×</option>
                      </select>
                    </label>
                  )}
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setTtsDualMode((d) => !d)}
                      className={`flex-1 py-2 px-3 rounded-lg border text-xs font-medium transition-colors ${
                        ttsDualMode
                          ? 'bg-amber-500/15 border-amber-500/45 text-amber-200'
                          : 'bg-[#0B0E14] border-white/[0.1] text-slate-400'
                      }`}
                    >
                      {ttsDualMode
                        ? 'Etkin: Ardışık iki sahnenin diyaloğu'
                        : 'Tek sahnenin sesi'}
                    </button>
                    {ttsDualMode && ttsProviderPref === 'gemini' && (
                      <select
                        value={ttsSecondVoice}
                        onChange={(e) => setTtsSecondVoice(e.target.value as typeof ttsSecondVoice)}
                        className="px-3 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-xs text-white"
                      >
                        <option value="Charon">2. Ses: Charon</option>
                        <option value="Kore">2. Ses: Kore</option>
                        <option value="Fenrir">2. Ses: Fenrir</option>
                        <option value="Zephyr">2. Ses: Zephyr</option>
                        <option value="Puck">2. Ses: Puck</option>
                      </select>
                    )}
                  </div>

                  <div className="p-3.5 rounded-lg bg-[#0B0E14] border border-white/[0.06] text-xs text-slate-300 leading-relaxed">
                    <div className="text-slate-500 mb-1">
                      Seçili Metin ({activeVideo.scenes[ttsSceneIndex]?.emotion})
                    </div>
                    {activeVideo.scenes[ttsSceneIndex]?.narrationTr}
                  </div>

                  {ttsError && (
                    <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                      {ttsError}
                    </div>
                  )}

                  {ttsFallbackNote && (
                    <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
                      {ttsFallbackNote}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={ttsLoading}
                    onClick={handleSynthesizeVoice}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#0B0E14] text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    <Volume2 className="w-4 h-4" />
                    <span>
                      {ttsLoading
                        ? 'Türkçe Seslendirme Üretiliyor...'
                        : 'Gerçek Türkçe Seslendirme Üret'}
                    </span>
                  </button>

                  {ttsAudioUrl && (
                    <div className="p-4 rounded-lg bg-[#0B0E14] border border-emerald-500/30 space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-emerald-300 font-medium">
                          Ses Hazır ({ttsModelUsed})
                        </span>
                        <a
                          href={ttsAudioUrl}
                          download={`${activeVideo.id}_sahne_${ttsSceneIndex + 1}.${ttsAudioExt}`}
                          className="inline-flex items-center gap-1 text-amber-400 hover:underline"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>.{ttsAudioExt.toUpperCase()} İndir</span>
                        </a>
                      </div>
                      <audio controls src={ttsAudioUrl} className="w-full h-9" />
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-6 p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-white">Otomatik Türkçe Altyazı (SRT)</h3>
                    <p className="text-xs text-slate-400">
                      Yerel ComfyUI klipleri + ElevenLabs sesiyle FFmpeg montajına doğrudan beslenir.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadSrt}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs text-slate-200"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>SRT İndir</span>
                  </button>
                </div>

                <pre className="p-4 rounded-lg bg-[#0B0E14] border border-white/[0.06] text-xs font-mono text-slate-300 overflow-y-auto max-h-[420px] whitespace-pre-wrap leading-relaxed">
                  {activeVideo.srtContent}
                </pre>
              </div>
            </div>
          )}

          {/* Alt Sekme 3: 10 Maddelik Kalite Kontrol */}
          {subTab === 'qc' && (
            <div className="p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-white">
                    Sahne Planı Kalite Kontrolü
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Testten geçmeyen videoların yayın kuyruğuna gönderilmesi sistem tarafından engellenir.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleQcAutoFix}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-amber-300 whitespace-nowrap shrink-0"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Otomatik Onar & Yeniden Test Et</span>
                </button>
              </div>

              <div className="divide-y divide-white/[0.06]">
                {activeVideo.qcChecks.map((check, i) => (
                  <div
                    key={check.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <div className="text-sm font-medium text-white flex items-center gap-2">
                        {check.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                        )}
                        <span>
                          {i + 1}. {check.label}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 pl-6">{check.detail}</p>
                    </div>
                    <div className="pl-6 sm:pl-0 text-xs font-medium shrink-0">
                      {check.passed ? (
                        <span className="text-emerald-400">Geçti</span>
                      ) : (
                        <span className="text-amber-400">
                          {check.autoFixable ? 'Otomatik Düzeltilebilir' : 'İnceleme Gerekli'}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Alt Sekme 4: Platformlara Özel Başlık, Açıklama, Hashtag ve YZ Etiketi */}
          {subTab === 'social_copy' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {(
                [
                  { key: 'youtube', name: 'YouTube' },
                  { key: 'instagram', name: 'Instagram Reels' },
                  { key: 'tiktok', name: 'TikTok' },
                ] as const
              ).map(({ key, name }) => {
                const copy = activeVideo.platformCopies[key];
                return (
                  <div
                    key={key}
                    className="p-5 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-white">{name}</h3>
                      <span className="text-[11px] font-mono text-amber-300">
                        {copy.aiDisclosureLabel ? 'YZ Etiketi: Açık' : 'YZ Etiketi: Kapalı'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">{copy.formatTarget}</div>
                    <div className="space-y-1">
                      <div className="text-[11px] text-slate-500">Başlık</div>
                      <div className="text-xs font-medium text-white bg-[#0B0E14] p-2.5 rounded-lg border border-white/[0.06]">
                        {copy.title}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[11px] text-slate-500">Açıklama</div>
                      <div className="text-xs text-slate-300 bg-[#0B0E14] p-2.5 rounded-lg border border-white/[0.06] whitespace-pre-wrap leading-relaxed">
                        {copy.description}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[11px] text-slate-500">Hashtagler</div>
                      <div className="text-xs font-mono text-amber-300/90">
                        {copy.hashtags.join(' ')}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
