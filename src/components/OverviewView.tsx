import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  PauseCircle,
  PlayCircle,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
import type {
  ActiveTab,
  AutomationSettings,
  PublishRecord,
  SocialAccount,
  VideoProject,
} from '../types';

interface OverviewViewProps {
  settings: AutomationSettings;
  videos: VideoProject[];
  socialAccounts: SocialAccount[];
  publishLogs: PublishRecord[];
  onNavigate: (tab: ActiveTab) => void;
  onSelectVideo: (videoId: string) => void;
  onDeleteVideo: (video: VideoProject) => void;
  onToggleAutomation: () => void;
}

const PIPELINE_STEPS = [
  '1. Zamanlayıcı',
  '2. Konu Seçimi',
  '3. Senaryo',
  '4. Karakter & Sahne',
  '5. Görüntü Üretimi',
  '6. Türkçe Ses',
  '7. SRT Altyazı',
  '8. FFmpeg Montaj',
  '9. Kalite Kontrol',
  '10. Yayın Kuyruğu',
  '11. Sosyal Paylaşım',
  '12. Analiz',
];

export function OverviewView({
  settings,
  videos,
  socialAccounts,
  publishLogs,
  onNavigate,
  onSelectVideo,
  onDeleteVideo,
  onToggleAutomation,
}: OverviewViewProps) {
  const readyVideos = videos.filter((v) => v.status === 'yayina_hazir');
  const todayStr = new Date().toISOString().slice(0, 10);
  const producedToday = videos.filter((v) => v.createdAt.slice(0, 10) === todayStr).length;
  const dailyCostUsd = videos
    .filter((v) => v.createdAt.slice(0, 10) === todayStr)
    .reduce((sum, v) => sum + v.estimatedUsdCost, 0);

  const activeVideo = videos[0];
  const activeStep = activeVideo ? activeVideo.pipelineStep : 0;

  const profileLabel =
    settings.productionProfile === 'free_local'
      ? 'A · Tamamen Ücretsiz Yerel'
      : settings.productionProfile === 'google_ai_pro_hybrid'
        ? 'B · Google AI Pro Hibrit'
        : 'C · Premium Bulut API';

  return (
    <div className="space-y-8">
      {/* Üst Özet Başlık & Hızlı Otomasyon Kontrolü */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-white">Stüdyo Kontrol Özeti</h1>
          <p className="text-sm text-slate-400">
            Aktif profil: <span className="text-slate-200">{profileLabel}</span>
            <span className="mx-2 text-slate-600">·</span>
            Günlük hedef:{' '}
            <span className="font-mono tabular-nums text-slate-200">
              {settings.dailyVideoTarget} video / {settings.dailyVideoTarget * 3} platform paylaşımı
            </span>
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleAutomation}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/[0.1] bg-[#12161F] hover:bg-[#191F2C] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
          >
            {settings.automationEnabled ? (
              <>
                <PauseCircle className="w-4 h-4 text-amber-400" />
                <span>Planı Duraklat</span>
              </>
            ) : (
              <>
                <PlayCircle className="w-4 h-4 text-emerald-400" />
                <span>Planı Etkinleştir</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 4 Kolonlu KPI Şeridi */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-2">
          <div className="text-xs text-slate-400">Yerel Üretim Planı</div>
          <div className="text-xl font-semibold text-white flex items-center gap-2">
            <span className={settings.automationEnabled ? 'text-emerald-400' : 'text-amber-400'}>
              {settings.automationEnabled ? 'Etkin' : 'Duraklatıldı'}
            </span>
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            Planlanan saatler {settings.publishSlot1} ve {settings.publishSlot2} TSİ
          </div>
        </div>

        <div className="p-5 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-2">
          <div className="text-xs text-slate-400">Bugün Üretilen Video</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-white">
            {producedToday} <span className="text-base text-slate-500">/ {settings.dailyVideoTarget}</span>
          </div>
          <div className="text-xs text-slate-400">
            Yayına hazır toplam: <span className="font-mono tabular-nums text-slate-200">{readyVideos.length}</span>
          </div>
        </div>

        <div className="p-5 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-2">
          <div className="text-xs text-slate-400">Google Flow Kredi Bakiyesi</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-amber-400">
            {settings.flowCreditBalance.toLocaleString('tr-TR')}
          </div>
          <div className="text-xs text-slate-400">
            Günlük tavan: <span className="font-mono tabular-nums text-slate-200">{settings.maxDailyFlowCredits} kredi</span> · Yerel takip
          </div>
        </div>

        <div className="p-5 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-2">
          <div className="text-xs text-slate-400">Bugünkü Tahmini Maliyet</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-white">
            ${dailyCostUsd.toFixed(2)}
          </div>
          <div className="text-xs text-slate-400">
            Yayın tercihi {settings.publishMode === 'manual_approval' ? 'manuel onay' : 'harici yayın işçisi'}
          </div>
        </div>
      </div>

      {/* 12 Adımlı Otomasyon Hattı Durumu */}
      <section className="p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white">
              12 Adımlı Modüler Otomasyon Hattı (Kaldığı Yerden Devam Destekli)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Son proje: <span className="text-slate-200">{activeVideo ? activeVideo.title : 'Henüz proje yok'}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('production')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 hover:text-amber-300 whitespace-nowrap"
          >
            <span>Üretim Stüdyosunu Aç</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {PIPELINE_STEPS.map((label, idx) => {
            const stepNum = idx + 1;
            const done = stepNum <= activeStep;
            const current = stepNum === activeStep + 1;
            return (
              <div
                key={label}
                className={`px-3 py-2.5 rounded-lg border text-xs transition-colors ${
                  done
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
                    : current
                      ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                      : 'bg-[#0D1017] border-white/[0.06] text-slate-500'
                }`}
              >
                <div className="font-medium truncate">{label}</div>
                <div className="mt-1 text-[11px] font-mono tabular-nums opacity-80">
                  {done ? 'Tamamlandı' : current ? 'Sırada' : 'Bekliyor'}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* İki Sütunlu Alt Bölüm: Yayına Hazır Videolar + Platform Paylaşım Durumları */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Yayına Hazır / Üretilen Videolar */}
        <section className="xl:col-span-7 p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Video Kuyruğu ve Pilot Yapım</h2>
            <span className="text-xs font-mono tabular-nums text-slate-400">{videos.length} kayıt</span>
          </div>

          <div className="divide-y divide-white/[0.06]">
            {videos.length === 0 && <p className="py-3 text-sm text-slate-400">Henüz kayıtlı video yok.</p>}
            {videos.map((v) => (
              <div
                key={v.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-16 rounded-md overflow-hidden bg-[#0B0E14] border border-white/[0.08] shrink-0">
                    <img
                      src={v.coverImageUrl || undefined}
                      alt={v.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="text-sm font-medium text-white truncate">{v.title}</div>
                    <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{v.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{v.actualDurationSec} sn ({v.aspectRatio})</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{v.estimatedFlowCredits} Flow kredi</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs">
                      {v.qcPassed ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="text-emerald-300">Kalite Kontrol 10/10 · Yayına Hazır</span>
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span className="text-amber-300">İnceleme Gerekli (Yayın Kilitli)</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                <button
                  type="button"
                  onClick={() => {
                    onSelectVideo(v.id);
                    onNavigate('production');
                  }}
                  className="px-3.5 py-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  İncele & Önizle
                </button>
                <button type="button" onClick={() => onDeleteVideo(v)}
                  aria-label={`${v.title} videosunu sil`}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-red-300 hover:bg-red-500/10">
                  <Trash2 aria-hidden="true" className="h-4 w-4" />
                  Sil
                </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Platform Bağlantı ve Yayın Durumları */}
        <section className="xl:col-span-5 p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Platform Paylaşım Durumu</h2>
            <button
              type="button"
              onClick={() => onNavigate('social')}
              className="text-xs font-medium text-amber-400 hover:text-amber-300 whitespace-nowrap"
            >
              Hesapları Yönet
            </button>
          </div>

          <div className="divide-y divide-white/[0.06]">
            {socialAccounts.map((acc) => {
              const platformLogs = publishLogs.filter((l) => l.platform === acc.platform);
              const statusText =
                acc.oauthStatus === 'connected'
                  ? 'Resmi OAuth Bağlı'
                  : acc.oauthStatus === 'draft_only'
                    ? 'Taslak Modu (Denetim Öncesi)'
                    : 'OAuth Kurulumu Bekliyor';
              const statusColor =
                acc.oauthStatus === 'connected'
                  ? 'text-emerald-400'
                  : acc.oauthStatus === 'draft_only'
                    ? 'text-amber-400'
                    : 'text-slate-400';

              return (
                <div key={acc.platform} className="py-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-white">{acc.displayName}</span>
                    <span className={`text-xs font-medium ${statusColor}`}>{statusText}</span>
                  </div>
                  <div className="text-xs text-slate-400">
                    {acc.apiName} · Kuyrukta <span className="font-mono tabular-nums text-slate-200">{platformLogs.length}</span> gönderi
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t border-white/[0.06] flex items-start gap-2.5 text-xs text-slate-400">
            <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <p>
              Yayın saatleri <span className="font-mono text-slate-200">{settings.publishSlot1}</span> ve{' '}
              <span className="font-mono text-slate-200">{settings.publishSlot2}</span> (Türkiye saati).
              Google Flow resmi otomasyon API’si sunmadığı için yalnızca kahraman sahneler manuel
              üretilir; geri kalan 11 adım otomatiktir.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
