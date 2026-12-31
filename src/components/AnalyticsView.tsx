import React, { useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RefreshCw, TrendingUp } from 'lucide-react';
import { MONETIZATION_RULES } from '../data/studioKnowledge';
import { studioApi } from '../lib/api';
import type { AnalyticsDay, VideoProject } from '../types';

interface AnalyticsViewProps {
  token: string;
  analytics: AnalyticsDay[];
  videos: VideoProject[];
}

export function AnalyticsView({ token, analytics }: AnalyticsViewProps) {
  const [loadingStrategy, setLoadingStrategy] = useState(false);
  const [strategyError, setStrategyError] = useState<string | null>(null);
  const [strategy, setStrategy] = useState<{
    summary: string;
    continuationIdeas: { title: string; reason: string; targetSlot: string }[];
    retentionActions: string[];
  } | null>(null);

  const totalYt = analytics.reduce((s, d) => s + d.youtubeViews, 0);
  const totalIg = analytics.reduce((s, d) => s + d.instagramViews, 0);
  const totalTt = analytics.reduce((s, d) => s + d.tiktokViews, 0);
  const avgRetention =
    analytics.length > 0
      ? Math.round(analytics.reduce((s, d) => s + d.avgRetentionPct, 0) / analytics.length)
      : 0;

  async function handleGenerateStrategy() {
    setLoadingStrategy(true);
    setStrategyError(null);
    try {
      const res = await studioApi.generateStrategy(token);
      setStrategy(res);
    } catch (err) {
      setStrategyError(err instanceof Error ? err.message : 'Strateji analizi alınamadı.');
    } finally {
      setLoadingStrategy(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-white">Analiz, Gelir Kuralları ve Büyüme</h1>
          <p className="text-sm text-slate-400">
            İzlenme, tutma oranı (retention) ve platform para kazanma şartları. İzlenme veya gelir
            garantisi verilmez; öneriler veri ve içerik prensiplerine dayanır.
          </p>
        </div>

        <button
          type="button"
          disabled={loadingStrategy}
          onClick={handleGenerateStrategy}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#0B0E14] text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingStrategy ? 'animate-spin' : ''}`} />
          <span>{loadingStrategy ? 'Analiz Ediliyor...' : 'Devam Bölümü & Strateji Önerisi Al'}</span>
        </button>
      </div>

      {/* Dürüst Veri Kaynağı Bildirimi */}
      <div className="p-3.5 rounded-lg bg-[#12161F] border border-white/[0.08] text-xs text-slate-300">
        Aşağıdaki 7 günlük grafik ve özet kartları örnek veri gösterir.
      </div>

      {/* KPI Özeti */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-1">
          <div className="text-xs text-slate-400">YouTube (7 Gün · Simülasyon)</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-white">
            {totalYt.toLocaleString('tr-TR')}
          </div>
        </div>
        <div className="p-5 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-1">
          <div className="text-xs text-slate-400">Instagram Reels (7 Gün)</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-white">
            {totalIg.toLocaleString('tr-TR')}
          </div>
        </div>
        <div className="p-5 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-1">
          <div className="text-xs text-slate-400">TikTok (7 Gün)</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-white">
            {totalTt.toLocaleString('tr-TR')}
          </div>
        </div>
        <div className="p-5 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-1">
          <div className="text-xs text-slate-400">Ort. İzlenme Tutma Oranı</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-amber-400">
            %{avgRetention}
          </div>
        </div>
      </div>

      {/* Canlı Gemini Strateji & Devam Bölümü Önerileri */}
      {strategyError && (
        <div className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
          {strategyError}
        </div>
      )}

      {strategy && (
        <section className="p-6 rounded-xl bg-[#12161F] border border-amber-500/35 space-y-5">
          <div className="flex items-center gap-2 text-amber-300 text-sm font-semibold">
            <TrendingUp className="w-4 h-4" />
            <span>Canlı Gemini Kanal Büyüme ve Devam Bölümü Analizi</span>
          </div>
          <p className="text-sm text-slate-200 leading-relaxed">{strategy.summary}</p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-white/[0.06]">
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-white">Önerilen Devam Bölümleri</h3>
              <div className="space-y-2.5">
                {strategy.continuationIdeas.map((idea, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-lg bg-[#0B0E14] border border-white/[0.06] space-y-1"
                  >
                    <div className="text-xs font-medium text-white">{idea.title}</div>
                    <p className="text-xs text-slate-400">{idea.reason}</p>
                    <div className="text-[11px] font-mono text-amber-300/90">Önerilen slot: {idea.targetSlot}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-white">İzlenme Süresini Artıracak Kurgu Adımları</h3>
              <ul className="space-y-2 text-xs text-slate-300 list-disc pl-4 leading-relaxed">
                {strategy.retentionActions.map((act, idx) => (
                  <li key={idx}>{act}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Grafikler */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-4">
          <h2 className="text-base font-semibold text-white">Platformlara Göre Günlük İzlenme</h2>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F131B',
                    borderColor: 'rgba(255,255,255,0.12)',
                    fontSize: '12px',
                    color: '#EDF0F7',
                  }}
                />
                <Bar dataKey="youtubeViews" name="YouTube" fill="#F59E0B" radius={[3, 3, 0, 0]} />
                <Bar dataKey="instagramViews" name="Instagram" fill="#64748B" radius={[3, 3, 0, 0]} />
                <Bar dataKey="tiktokViews" name="TikTok" fill="#10B981" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-4">
          <h2 className="text-base font-semibold text-white">Ortalama İzleyici Tutma Eğrisi (%)</h2>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={analytics} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
                <YAxis domain={[40, 100]} stroke="#94a3b8" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F131B',
                    borderColor: 'rgba(255,255,255,0.12)',
                    fontSize: '12px',
                    color: '#EDF0F7',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="avgRetentionPct"
                  name="Tutma %"
                  stroke="#F59E0B"
                  fill="#F59E0B"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Güncel Para Kazanma, Özgünlük ve Yapay Zekâ Etiketi Kuralları */}
      <section className="p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-4">
        <div>
          <h2 className="text-base font-semibold text-white">
            Güncel Para Kazanma, Özgünlük ve C2PA / Yapay Zekâ Bildirim Kuralları
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Resmi platform politikalarından doğrulanmıştır. Doğru YZ etiketi kullanmak para kazanmayı
            engellemez; gizlemek veya kopya şablon üretmek kısıtlamaya yol açar.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {MONETIZATION_RULES.map((rule) => (
            <div
              key={rule.platform}
              className="p-4 rounded-lg bg-[#0B0E14] border border-white/[0.06] space-y-2.5 text-xs"
            >
              <div className="text-sm font-semibold text-white">{rule.platform}</div>
              <div>
                <span className="text-slate-500">Para Kazanma Şartı: </span>
                <span className="text-slate-300">{rule.monetizationThreshold}</span>
              </div>
              <div>
                <span className="text-slate-500">YZ Etiketi & C2PA: </span>
                <span className="text-slate-300">{rule.aiLabelRule}</span>
              </div>
              <div>
                <span className="text-slate-500">Özgünlük Kuralı: </span>
                <span className="text-slate-300">{rule.originalityRule}</span>
              </div>
              <div>
                <span className="text-slate-500">API Gerçeği: </span>
                <span className="text-amber-300/90">{rule.apiReality}</span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
