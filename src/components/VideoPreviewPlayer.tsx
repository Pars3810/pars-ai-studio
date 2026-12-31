import React, { useEffect, useRef, useState } from 'react';
import {
  Captions,
  Film,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { SceneItem, TtsProviderId, VideoOutputQuality, VideoProject } from '../types';

export interface VideoPreviewPlayerProps {
  video: VideoProject;
  currentScene: SceneItem | undefined;
  activeSceneIdx: number;
  localClipUrl?: string;
  isPlaying: boolean;
  isLoadingAudio: boolean;
  audioProgressPct: number;
  audioCurrentSec: number;
  audioDurationSec: number;
  isMuted: boolean;
  playbackRate: number;
  ambientSfxEnabled: boolean;
  cinematicMotion: boolean;
  outputQuality: VideoOutputQuality;
  activeAudioMeta: {
    provider: TtsProviderId;
    voiceLabel: string;
    fallbackNotice?: string;
  } | null;
  playerError: string | null;
  exportProgressLabel: string | null;
  onTogglePlay: () => void;
  onSelectScene: (index: number) => void;
  onSeekPct: (pct: number) => void;
  onToggleMute: () => void;
  onChangePlaybackRate: (rate: number) => void;
  onToggleAmbientSfx: () => void;
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function getTargetResolutionLabel(
  aspectRatio: '9:16' | '16:9',
  quality: VideoOutputQuality
): string {
  const vertical = aspectRatio === '9:16';
  if (quality === '4k') return vertical ? '1080×1920 (Master)' : '1920×1080 (Master)';
  if (quality === 'hd') return vertical ? '720×1280 (HD)' : '1280×720 (HD)';
  return vertical ? '540×960 (Draft)' : '960×540 (Draft)';
}

function getQualityBadgeLabel(quality: VideoOutputQuality): string {
  if (quality === '4k') return '4K (Premium)';
  if (quality === 'draft') return 'Draft (Fast)';
  return 'HD (Standard)';
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5] as const;

export function VideoPreviewPlayer({
  video,
  currentScene,
  activeSceneIdx,
  localClipUrl,
  isPlaying,
  isLoadingAudio,
  audioProgressPct,
  audioCurrentSec,
  audioDurationSec,
  isMuted,
  playbackRate,
  ambientSfxEnabled,
  cinematicMotion,
  outputQuality,
  activeAudioMeta,
  playerError,
  exportProgressLabel,
  onTogglePlay,
  onSelectScene,
  onSeekPct,
  onToggleMute,
  onChangePlaybackRate,
  onToggleAmbientSfx,
}: VideoPreviewPlayerProps) {
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);

  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isTheaterExpanded, setIsTheaterExpanded] = useState(false);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [detectedDims, setDetectedDims] = useState<{ w: number; h: number } | null>(null);
  const [detectedVideoDuration, setDetectedVideoDuration] = useState<number | null>(null);

  const isFullscreenActive = isNativeFullscreen || isTheaterExpanded;
  const activeMediaUrl = localClipUrl || currentScene?.videoClipUrl || null;
  const hasVideoClip = Boolean(activeMediaUrl);

  // Reset detected stream metadata when switching scene or clip source
  useEffect(() => {
    setDetectedDims(null);
    setDetectedVideoDuration(null);
  }, [activeMediaUrl, currentScene?.sceneNumber, video.id]);

  // Keep <video> element synchronized with play/pause and playback speed
  useEffect(() => {
    const vid = videoElRef.current;
    if (!vid) return;
    vid.playbackRate = playbackRate;
    if (isPlaying) {
      vid.play().catch(() => {});
    } else if (!vid.paused) {
      vid.pause();
    }
  }, [isPlaying, playbackRate, activeMediaUrl]);

  // Listen to native fullscreen exit (Esc key or browser UI)
  useEffect(() => {
    const onFsChange = () => {
      const fsEl = document.fullscreenElement;
      setIsNativeFullscreen(Boolean(fsEl && fsEl === playerContainerRef.current));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Support Esc key when in fallback theater full-screen mode
  useEffect(() => {
    if (!isTheaterExpanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsTheaterExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isTheaterExpanded]);

  async function handleToggleFullscreen() {
    if (isNativeFullscreen) {
      await document.exitFullscreen().catch(() => {});
      setIsNativeFullscreen(false);
      return;
    }
    if (isTheaterExpanded) {
      setIsTheaterExpanded(false);
      return;
    }
    const el = playerContainerRef.current;
    if (el && typeof el.requestFullscreen === 'function') {
      try {
        await el.requestFullscreen();
        setIsNativeFullscreen(true);
        return;
      } catch {
        // Iframe policy may block native Fullscreen API; seamlessly use viewport theater fullscreen
      }
    }
    setIsTheaterExpanded(true);
  }

  function handleCycleSpeed() {
    const idx = SPEED_OPTIONS.indexOf(playbackRate as (typeof SPEED_OPTIONS)[number]);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    onChangePlaybackRate(next);
  }

  function handleScrubClick(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
    onSeekPct(pct);
    const vid = videoElRef.current;
    if (vid && vid.duration && Number.isFinite(vid.duration)) {
      vid.currentTime = (pct / 100) * vid.duration;
    }
  }

  function handleKeyControls(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.key === ' ' || e.key === 'k') {
      e.preventDefault();
      onTogglePlay();
    } else if (e.key === 'ArrowLeft' && activeSceneIdx > 0) {
      e.preventDefault();
      onSelectScene(activeSceneIdx - 1);
    } else if (e.key === 'ArrowRight' && activeSceneIdx < video.scenes.length - 1) {
      e.preventDefault();
      onSelectScene(activeSceneIdx + 1);
    } else if (e.key.toLowerCase() === 'm') {
      e.preventDefault();
      onToggleMute();
    } else if (e.key.toLowerCase() === 'f') {
      e.preventDefault();
      void handleToggleFullscreen();
    }
  }

  const scenePlannedSec = currentScene ? Math.max(1, currentScene.endSec - currentScene.startSec) : 0;
  const effectiveSceneTotalSec =
    audioDurationSec > 0 ? audioDurationSec : detectedVideoDuration || scenePlannedSec;
  const effectiveSceneElapsedSec =
    audioDurationSec > 0
      ? audioCurrentSec
      : (audioProgressPct / 100) * effectiveSceneTotalSec;

  const resolutionDisplay = detectedDims
    ? `${detectedDims.w}×${detectedDims.h}`
    : getTargetResolutionLabel(video.aspectRatio, outputQuality);

  const fpsDisplay = cinematicMotion || outputQuality === '4k' ? '24 FPS · High-Motion' : '30 FPS · Standart';
  const sourceKindLabel = localClipUrl
    ? 'Yerel ComfyUI MP4'
    : currentScene?.videoClipUrl
      ? 'Harici API / Pexels MP4'
      : 'Sinematik Kare (Ken Burns)';

  const canGoPrev = activeSceneIdx > 0;
  const canGoNext = activeSceneIdx < video.scenes.length - 1;

  return (
    <div
      ref={playerContainerRef}
      tabIndex={0}
      onKeyDown={handleKeyControls}
      className={`outline-none focus-visible:ring-1 focus-visible:ring-amber-500/60 ${
        isTheaterExpanded
          ? 'fixed inset-0 z-50 bg-[#06080D]/98 backdrop-blur-md p-4 sm:p-6 flex flex-col justify-between overflow-y-auto'
          : isNativeFullscreen
            ? 'bg-[#06080D] p-4 sm:p-6 flex flex-col justify-between h-full w-full'
            : 'space-y-3.5'
      }`}
    >
      {/* Üst Başlık & Sahne Sayacı */}
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Film className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="font-semibold text-white truncate">
            {hasVideoClip ? 'Video Önizleme Oynatıcı (MP4 + Ses)' : 'Sinematik Video Önizleme'}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono tabular-nums text-slate-400">
            Sahne {currentScene?.sceneNumber || 1}/{video.scenes.length}
          </span>
          {isFullscreenActive && (
            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/[0.08] hover:bg-white/[0.15] text-slate-200 text-[11px] font-medium"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Tam Ekrandan Çık</span>
            </button>
          )}
        </div>
      </div>

      {/* Aktif Ses Motoru & Sinema SFX Durum Satırı */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 border-b border-white/[0.06] pb-2.5">
        <span className="truncate">
          Ses:{' '}
          <span className="text-amber-300 font-medium">
            {activeAudioMeta
              ? activeAudioMeta.voiceLabel
              : 'Önce Ücretsiz ($0 Edge / Gemini) → En Ucuz'}
          </span>
        </span>
        <button
          type="button"
          onClick={onToggleAmbientSfx}
          className="inline-flex items-center gap-1 text-slate-300 hover:text-white whitespace-nowrap"
        >
          {ambientSfxEnabled ? (
            <>
              <Sparkles className="w-3 h-3 text-emerald-400" />
              <span>Sinema SFX</span>
            </>
          ) : (
            <>
              <VolumeX className="w-3 h-3 text-slate-500" />
              <span>SFX Kapalı</span>
            </>
          )}
        </button>
      </div>

      {/* Duyarlı Video Çerçevesi (9:16 Dikey / 16:9 Yatay / Tam Ekran) */}
      <div
        className={`relative mx-auto overflow-hidden rounded-xl bg-[#07090D] border border-white/[0.1] select-none ${
          isFullscreenActive
            ? video.aspectRatio === '9:16'
              ? 'aspect-[9/16] h-[68vh] max-h-[760px] w-auto'
              : 'aspect-video w-full max-w-5xl max-h-[70vh]'
            : video.aspectRatio === '9:16'
              ? 'aspect-[9/16] w-full max-w-[300px]'
              : 'aspect-video w-full'
        }`}
      >
        {hasVideoClip && activeMediaUrl ? (
          <video
            ref={videoElRef}
            key={`vid-${video.id}-${currentScene?.sceneNumber}-${activeMediaUrl}`}
            src={activeMediaUrl}
            autoPlay={isPlaying}
            loop
            muted
            playsInline
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              if (el.videoWidth > 0 && el.videoHeight > 0) {
                setDetectedDims({ w: el.videoWidth, h: el.videoHeight });
              }
              if (el.duration && Number.isFinite(el.duration)) {
                setDetectedVideoDuration(el.duration);
              }
            }}
            onClick={onTogglePlay}
            className="w-full h-full object-cover cursor-pointer"
          />
        ) : (
          currentScene?.previewImageUrl && (
            <img
              key={`${video.id}-${currentScene.sceneNumber}`}
              src={currentScene.previewImageUrl}
              alt={currentScene.location}
              referrerPolicy="no-referrer"
              onClick={onTogglePlay}
              className={`w-full h-full object-cover cursor-pointer transition-transform duration-[6000ms] ease-linear ${
                isPlaying
                  ? activeSceneIdx % 2 === 0
                    ? 'scale-[1.15] translate-x-2'
                    : 'scale-110 -translate-x-2'
                  : 'scale-100'
              }`}
            />
          )
        )}

        {/* Sinematik Kontrast Katmanı */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-black/45 pointer-events-none" />

        {/* Üst Zaman & Kaynak Şeridi */}
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-200/90 pointer-events-none">
          <span className="bg-black/55 px-2 py-0.5 rounded">
            {currentScene?.startSec ?? 0}s–{currentScene?.endSec ?? 0}s
          </span>
          <span className="bg-black/55 px-2 py-0.5 rounded truncate max-w-[175px]">
            {sourceKindLabel}
          </span>
        </div>

        {/* Merkez Oynatma İkonu (Duraklatıldığında) */}
        {!isPlaying && !isLoadingAudio && (
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label="Videoyu sesli oynat"
            className="absolute inset-0 m-auto w-12 h-12 rounded-full bg-amber-500/90 hover:bg-amber-400 text-[#0B0E14] flex items-center justify-center shadow-lg transition-transform hover:scale-105"
          >
            <Play className="w-5 h-5 ml-0.5" />
          </button>
        )}

        {/* Ses Yükleniyor Göstergesi */}
        {isLoadingAudio && (
          <div className="absolute inset-x-4 top-12 bg-black/80 border border-amber-500/40 rounded-lg px-3 py-2 text-center text-[11px] text-amber-300">
            Türkçe seslendirme hazırlanıyor...
          </div>
        )}

        {/* Mobil Güvenli Alanda Türkçe Altyazı */}
        {showSubtitles && currentScene && (
          <div className="absolute bottom-16 left-3 right-3 text-center space-y-1 pointer-events-none">
            <div className="text-[11px] font-medium text-amber-300 drop-shadow">
              {currentScene.speaker}
            </div>
            <p className="text-xs sm:text-sm font-semibold text-white leading-snug drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] bg-black/55 px-2.5 py-1.5 rounded-md">
              {currentScene.narrationTr}
            </p>
          </div>
        )}

        {/* Etkileşimli Alt Oynatıcı Kontrol Çubuğu */}
        <div className="absolute inset-x-0 bottom-0 px-3 pb-2.5 pt-4 bg-gradient-to-t from-black/95 to-transparent space-y-2">
          {/* Etkileşimli Zaman Çizelgesi (Scrubber) */}
          <div
            role="slider"
            aria-label="Sahne oynatma konumu"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(audioProgressPct)}
            onClick={handleScrubClick}
            className="group relative h-2 flex items-center cursor-pointer"
          >
            <div className="w-full h-1 group-hover:h-1.5 transition-all bg-white/20 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-100"
                style={{ width: `${Math.min(100, Math.max(0, audioProgressPct))}%` }}
              />
            </div>
          </div>

          {/* Kontrol Düğmeleri */}
          <div className="flex items-center justify-between gap-1.5 text-slate-200">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!canGoPrev}
                onClick={() => canGoPrev && onSelectScene(activeSceneIdx - 1)}
                aria-label="Önceki sahne"
                className="p-1.5 rounded hover:bg-white/15 disabled:opacity-35 transition-colors"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Duraklat' : 'Oynat'}
                className="p-1.5 rounded bg-amber-500 hover:bg-amber-400 text-[#0B0E14] transition-colors"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                disabled={!canGoNext}
                onClick={() => canGoNext && onSelectScene(activeSceneIdx + 1)}
                aria-label="Sonraki sahne"
                className="p-1.5 rounded hover:bg-white/15 disabled:opacity-35 transition-colors"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
              <span className="ml-1 text-[10px] font-mono tabular-nums text-slate-300">
                {formatClock(effectiveSceneElapsedSec)} / {formatClock(effectiveSceneTotalSec)}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleCycleSpeed}
                title="Oynatma hızı"
                className="px-1.5 py-0.5 rounded hover:bg-white/15 text-[10px] font-mono tabular-nums text-slate-200"
              >
                {playbackRate}x
              </button>
              <button
                type="button"
                onClick={() => setShowSubtitles((v) => !v)}
                aria-label={showSubtitles ? 'Altyazıyı gizle' : 'Altyazıyı göster'}
                title={showSubtitles ? 'Altyazı açık' : 'Altyazı kapalı'}
                className={`p-1.5 rounded hover:bg-white/15 transition-colors ${
                  showSubtitles ? 'text-amber-300' : 'text-slate-400'
                }`}
              >
                <Captions className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={isMuted ? 'Sesi aç' : 'Sesi kapat'}
                className="p-1.5 rounded hover:bg-white/15 transition-colors"
              >
                {isMuted ? (
                  <VolumeX className="w-3.5 h-3.5 text-red-300" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-slate-200" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleToggleFullscreen()}
                aria-label={isFullscreenActive ? 'Tam ekrandan çık' : 'Tam ekran'}
                title={isFullscreenActive ? 'Tam ekrandan çık (Esc)' : 'Tam ekran (F)'}
                className="p-1.5 rounded hover:bg-white/15 transition-colors"
              >
                {isFullscreenActive ? (
                  <Minimize2 className="w-3.5 h-3.5 text-amber-300" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5 text-slate-200" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Üretilen Video Teknik Meta Veri Şeridi (Çözünürlük, Süre, Oran, Kalite, FPS) */}
      <div className="grid grid-cols-2 gap-2 p-3 rounded-lg bg-[#0B0E14] border border-white/[0.07] text-[11px]">
        <div className="space-y-0.5">
          <div className="text-[10px] text-slate-500">Çözünürlük &amp; Oran</div>
          <div className="font-mono tabular-nums text-slate-200 truncate">
            {resolutionDisplay} · {video.aspectRatio}
          </div>
        </div>
        <div className="space-y-0.5">
          <div className="text-[10px] text-slate-500">Toplam / Sahne Süresi</div>
          <div className="font-mono tabular-nums text-slate-200">
            {formatClock(video.actualDurationSec)} ({video.actualDurationSec} sn) · S{currentScene?.sceneNumber || 1}: {scenePlannedSec} sn
          </div>
        </div>
        <div className="space-y-0.5">
          <div className="text-[10px] text-slate-500">Render Kalitesi</div>
          <div className="font-mono text-amber-300 truncate">{getQualityBadgeLabel(outputQuality)}</div>
        </div>
        <div className="space-y-0.5">
          <div className="text-[10px] text-slate-500">Kare Hızı &amp; Hareket</div>
          <div className="font-mono text-slate-200 truncate">{fpsDisplay}</div>
        </div>
      </div>

      {/* Hata & Dışa Aktarım Bildirimleri */}
      {playerError && (
        <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-[11px] text-red-300">
          {playerError}
        </div>
      )}

      {exportProgressLabel && (
        <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
          {exportProgressLabel}
        </div>
      )}
    </div>
  );
}
