import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Menu, Plus } from 'lucide-react';
import { ApiHubView } from './components/ApiHubView';
import { ArchitectureSetupView } from './components/ArchitectureSetupView';
import { AuthGate } from './components/AuthGate';
import { AutomationView } from './components/AutomationView';
import { CharactersView } from './components/CharactersView';
import { OverviewView } from './components/OverviewView';
import { Sidebar } from './components/Sidebar';
import { SocialAccountsView } from './components/SocialAccountsView';
import { studioApi, type BootstrapData } from './lib/api';
import type { ActiveTab, VideoProject } from './types';

const AnalyticsView = lazy(() => import('./components/AnalyticsView')
  .then(({ AnalyticsView }) => ({ default: AnalyticsView })));
const ProductionStudioView = lazy(() => import('./components/ProductionStudioView')
  .then(({ ProductionStudioView }) => ({ default: ProductionStudioView })));

const TAB_TITLES: Record<ActiveTab, string> = {
  overview: 'Ana Ekran',
  production: 'Video Üretimi',
  write_video: 'Yazarak Video',
  api_hub: 'Harici API Merkezi',
  characters: 'Karakter Hafızası',
  automation: 'Otomasyon Ayarları',
  social: 'Sosyal Medya',
  analytics: 'Analiz & Büyüme',
  architecture: 'Maliyet & Windows Kurulum',
};

export default function App() {
  const [authStatus, setAuthStatus] = useState<{
    loading: boolean;
    needsSetup: boolean;
    configuredViaEnv: boolean;
    statusError: string | null;
  }>({ loading: true, needsSetup: false, configuredViaEnv: false, statusError: null });

  // Session token lives strictly in React memory (never persisted to localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [data, setData] = useState<BootstrapData | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [selectedVideoId, setSelectedVideoId] = useState<string>('vid_pilot_001');
  const [writtenVideoId, setWrittenVideoId] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const [deleteTarget, setDeleteTarget] = useState<VideoProject | null>(null);
  const [deletingVideo, setDeletingVideo] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function requestVideoDeletion(video: VideoProject) {
    setDeleteTarget(video);
    setDeleteError(null);
    deleteDialog.current?.showModal();
  }

  async function confirmVideoDeletion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !deleteTarget || deletingVideo) return;
    const { id } = deleteTarget;
    setDeletingVideo(true);
    setDeleteError(null);
    try {
      await studioApi.deleteVideo(token, id);
      deleteDialog.current?.close();
      setData((current) => current && { ...current, videos: current.videos.filter((video) => video.id !== id) });
      setSelectedVideoId((current) => current === id ? '' : current);
      setWrittenVideoId((current) => current === id ? '' : current);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Video silinemedi.');
    } finally {
      setDeletingVideo(false);
    }
  }

  async function refreshAuthStatus(retryCount = 1) {
    setAuthStatus((prev) => ({ ...prev, loading: true, statusError: null }));
    try {
      const res = await studioApi.getAuthStatus();
      setAuthStatus({
        loading: false,
        needsSetup: res.needsSetup,
        configuredViaEnv: res.configuredViaEnv,
        statusError: null,
      });
    } catch {
      if (retryCount > 0) {
        window.setTimeout(() => {
          void refreshAuthStatus(retryCount - 1);
        }, 1200);
        return;
      }
      setAuthStatus((prev) => ({
        ...prev,
        loading: false,
        statusError: 'Sunucu bağlantı durumu alınamadı. Lütfen yeniden deneyin.',
      }));
    }
  }

  useEffect(() => {
    void refreshAuthStatus(1);
  }, []);

  useEffect(() => {
    if (!token) {
      setData(null);
      return;
    }
    setLoadingData(true);
    setLoadError(null);
    studioApi
      .getBootstrap(token)
      .then((boot) => {
        setData(boot);
        if (boot.videos[0]) {
          setSelectedVideoId(boot.videos[0].id);
        }
      })
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : 'Stüdyo verileri yüklenemedi.');
        setToken(null);
        void refreshAuthStatus(0);
      })
      .finally(() => setLoadingData(false));
  }, [token]);

  async function handleQuickToggleAutomation() {
    if (!token || !data) return;
    const updated = await studioApi.saveSettings(token, {
      automationEnabled: !data.settings.automationEnabled,
    });
    setData({ ...data, settings: updated });
  }

  if (authStatus.loading) {
    return (
      <div className="min-h-screen bg-[#0B0E14] text-slate-300 flex items-center justify-center text-sm">
        PARS AI STUDIO başlatılıyor...
      </div>
    );
  }

  if (!token) {
    return (
      <AuthGate
        needsSetup={authStatus.needsSetup}
        configuredViaEnv={authStatus.configuredViaEnv}
        initialError={authStatus.statusError || loadError}
        onRetryStatus={() => void refreshAuthStatus(0)}
        onAuthModeSync={(next) => {
          setAuthStatus((prev) => ({
            ...prev,
            loading: false,
            needsSetup: next.needsSetup,
            configuredViaEnv: next.configuredViaEnv,
            statusError: null,
          }));
        }}
        onAuthenticated={(newToken) => {
          setLoadError(null);
          setAuthStatus((prev) => ({ ...prev, needsSetup: false, statusError: null }));
          setToken(newToken);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0E14] text-[#EDF0F7] flex">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onLogout={() => {
          setToken(null);
          setLoadError(null);
          void refreshAuthStatus(0);
        }}
        automationEnabled={data?.settings.automationEnabled ?? true}
        flowCredits={data?.settings.flowCreditBalance ?? 1020}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Üst Çubuk: Sol Breadcrumb, Sağ Tek Ana Aksiyon */}
        <header className="h-16 px-4 sm:px-8 border-b border-white/[0.08] bg-[#0B0E14]/95 backdrop-blur-sm sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-400 hover:text-white rounded-lg"
              aria-label="Menüyü aç"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 whitespace-nowrap hidden sm:inline">PARS AI STUDIO</span>
              <span className="text-slate-600 hidden sm:inline">/</span>
              <span className="font-medium text-white truncate">{TAB_TITLES[activeTab]}</span>
            </div>
          </div>

          {activeTab !== 'write_video' && <button
            type="button"
            onClick={() => setActiveTab('write_video')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#0B0E14] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Yeni Video Üret</span>
          </button>}
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto">
          {loadingData && !data ? (
            <div className="space-y-4">
              <div className="h-8 w-64 bg-white/[0.04] rounded-lg animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-28 bg-white/[0.04] rounded-xl animate-pulse" />
                ))}
              </div>
            </div>
          ) : loadError ? (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-300">
              {loadError}
            </div>
          ) : data ? (
            <Suspense fallback={<p role="status" className="text-sm text-slate-400">Panel yükleniyor…</p>}>
              {activeTab === 'overview' && (
                <OverviewView
                  settings={data.settings}
                  videos={data.videos}
                  socialAccounts={data.socialAccounts}
                  publishLogs={data.publishLogs}
                  onNavigate={setActiveTab}
                  onSelectVideo={setSelectedVideoId}
                  onDeleteVideo={requestVideoDeletion}
                  onToggleAutomation={handleQuickToggleAutomation}
                />
              )}

              {(activeTab === 'production' || activeTab === 'write_video') && (
                <ProductionStudioView
                  token={token}
                  videos={data.videos}
                  characters={data.characters}
                  settings={data.settings}
                  selectedVideoId={selectedVideoId}
                  simple={activeTab === 'write_video'}
                  writtenVideoId={writtenVideoId}
                  onWrittenVideo={setWrittenVideoId}
                  onOpenDetails={() => setActiveTab('production')}
                  onSelectVideo={setSelectedVideoId}
                  onDeleteVideo={requestVideoDeletion}
                  onVideosChanged={(videos) => setData((current) => current && { ...current, videos })}
                  onSettingsChanged={(settings) => setData((current) => current && { ...current, settings })}
                  onPublishLogsAdded={(created) =>
                    setData((current) => current && { ...current, publishLogs: [...created, ...current.publishLogs] })
                  }
                />
              )}

              {activeTab === 'api_hub' && <ApiHubView token={token} />}

              {activeTab === 'characters' && (
                <CharactersView
                  token={token}
                  characters={data.characters}
                  onCharactersChanged={(characters) => setData({ ...data, characters })}
                />
              )}

              {activeTab === 'automation' && (
                <AutomationView
                  token={token}
                  settings={data.settings}
                  onSettingsChanged={(settings) => setData({ ...data, settings })}
                />
              )}

              {activeTab === 'social' && (
                <SocialAccountsView
                  token={token}
                  accounts={data.socialAccounts}
                  publishLogs={data.publishLogs}
                  onAccountsChanged={(socialAccounts) => setData({ ...data, socialAccounts })}
                  onPublishChanged={(log) => setData((current) => current && {
                    ...current,
                    publishLogs: current.publishLogs.map((item) => item.id === log.id ? log : item),
                  })}
                />
              )}

              {activeTab === 'analytics' && (
                <AnalyticsView
                  token={token}
                  analytics={data.analytics}
                  videos={data.videos}
                />
              )}

              {activeTab === 'architecture' && <ArchitectureSetupView token={token} />}
            </Suspense>
          ) : null}
        </main>
      </div>
      <dialog ref={deleteDialog} aria-labelledby="delete-video-title" aria-describedby="delete-video-description"
        onCancel={(event) => { if (deletingVideo) event.preventDefault(); }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-white/15 bg-[#12161F] p-5 text-white overscroll-contain backdrop:bg-black/70 backdrop:overflow-hidden backdrop:overscroll-contain sm:p-6">
        <form onSubmit={confirmVideoDeletion} className="space-y-4">
          <h1 id="delete-video-title" className="text-lg font-semibold">Video silinsin mi?</h1>
          <p id="delete-video-description" className="break-words text-sm text-slate-300">
            “{deleteTarget?.title}” stüdyodan kalıcı olarak silinecek.
          </p>
          {deleteError && <p role="alert" className="text-sm text-red-300">{deleteError}</p>}
          {deletingVideo && <p role="status" className="text-sm text-slate-300">Video siliniyor…</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" autoFocus disabled={deletingVideo} onClick={() => deleteDialog.current?.close()}
              className="min-h-11 rounded-lg border border-white/20 px-4 text-sm hover:bg-white/10 disabled:opacity-60">
              Vazgeç
            </button>
            <button type="submit" disabled={deletingVideo}
              className="min-h-11 rounded-lg bg-red-700 px-4 text-sm font-semibold hover:bg-red-600 disabled:opacity-60">
              Videoyu Sil
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
