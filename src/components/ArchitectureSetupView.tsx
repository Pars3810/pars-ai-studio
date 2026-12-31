import React, { useState } from 'react';
import { Check, Copy, Download, Terminal } from 'lucide-react';
import {
  COST_SCENARIOS,
  GOOGLE_FLOW_FACTS,
  OPEN_SOURCE_TOOLS,
  VIRAL_STILL_CINEMA_GUIDE,
  WINDOWS_KIT_FILES,
} from '../data/studioKnowledge';
import { studioApi } from '../lib/api';

interface ArchitectureSetupViewProps {
  token: string;
}

type SetupSubTab = 'flow_costs' | 'open_source' | 'windows_kit';

export function ArchitectureSetupView({ token }: ArchitectureSetupViewProps) {
  const [subTab, setSubTab] = useState<SetupSubTab>('flow_costs');
  const [selectedFileId, setSelectedFileId] = useState(WINDOWS_KIT_FILES[0].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [heroScenesPerVideo, setHeroScenesPerVideo] = useState<number>(2);
  const [videosPerDay, setVideosPerDay] = useState<number>(2);
  const [downloadErr, setDownloadErr] = useState<string | null>(null);

  const selectedFile =
    WINDOWS_KIT_FILES.find((f) => f.id === selectedFileId) || WINDOWS_KIT_FILES[0];

  // Interactive Hybrid Flow Credit math (Veo 3.1 Lite = 10 credits/scene)
  const creditsPerVideo = heroScenesPerVideo * 10;
  const dailyCredits = creditsPerVideo * videosPerDay;
  const monthlyCredits = dailyCredits * 30;
  const initialPoolCoversDays = dailyCredits > 0 ? Math.floor(1020 / dailyCredits) : 999;

  function handleCopyCode(id: string, content: string) {
    navigator.clipboard.writeText(content);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1600);
  }

  async function handleDownload(fileId: string, filename: string) {
    setDownloadErr(null);
    try {
      await studioApi.downloadKitFile(token, fileId, filename);
    } catch (err) {
      setDownloadErr(err instanceof Error ? err.message : 'Dosya indirilemedi.');
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-white">
            Maliyet Raporu, Google Flow ve Windows Kurulum Merkezi
          </h1>
          <p className="text-sm text-slate-400">
            Resmi belgelerle doğrulanmış Google AI Pro / Flow sınırları, A–B–C maliyet hesapları, açık
            kaynak değerlendirmesi ve Windows bilgisayarınızda hemen çalıştırılabilir Python/FFmpeg
            kaynak kodları.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#12161F] rounded-lg border border-white/[0.08] shrink-0 overflow-x-auto">
          {(
            [
              { id: 'flow_costs', label: 'Flow & Maliyet Raporu' },
              { id: 'open_source', label: 'Açık Kaynak Matrisi' },
              { id: 'windows_kit', label: 'Windows Kurulum & Kodlar' },
            ] as { id: SetupSubTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                subTab === tab.id
                  ? 'bg-amber-500 text-[#0B0E14] font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Sekme 1: Google Flow Doğrulaması + A/B/C Maliyet Raporu */}
      {subTab === 'flow_costs' && (
        <div className="space-y-8">
          {/* 1.020 Kredi Simülatörü */}
          <section className="p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">
                  1.020 Başlangıç Kredisi Optimizasyon Hesaplayıcısı (Veo 3.1 Lite = 10 Kredi/Sahne)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Aylık 60 adet 2 dakikalık videonun tamamı yalnızca Flow ile üretilemez (10.800 kredi
                  gerekir). Kahraman sahne sayısını ayarlayarak bütçenizi dengeleyin.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">Video Başına Flow Hero Sahnesi (10 kr/sahne)</span>
                  <span className="font-mono tabular-nums text-amber-300">{heroScenesPerVideo} sahne</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={10}
                  value={heroScenesPerVideo}
                  onChange={(e) => setHeroScenesPerVideo(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </div>
              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">Günlük Video Hedefi</span>
                  <span className="font-mono tabular-nums text-amber-300">{videosPerDay} video/gün</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={4}
                  value={videosPerDay}
                  onChange={(e) => setVideosPerDay(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-white/[0.06]">
              <div>
                <div className="text-xs text-slate-400">1 Video Flow Tüketimi</div>
                <div className="text-xl font-mono tabular-nums font-semibold text-white mt-1">
                  {creditsPerVideo} kredi
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Günlük ({videosPerDay} Video)</div>
                <div className="text-xl font-mono tabular-nums font-semibold text-white mt-1">
                  {dailyCredits} kredi
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Aylık ({videosPerDay * 30} Video)</div>
                <div className="text-xl font-mono tabular-nums font-semibold text-amber-400 mt-1">
                  {monthlyCredits.toLocaleString('tr-TR')} kredi
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">1.020 Kredi Ömrü (Günlük +50 Hariç)</div>
                <div className="text-xl font-mono tabular-nums font-semibold text-emerald-400 mt-1">
                  {dailyCredits === 0 ? 'Sınırsız' : `${initialPoolCoversDays} gün`}
                </div>
              </div>
            </div>
          </section>

          {/* Viral Sinematik Görsel Hikâye (Hamam Böceği Formatı) Araştırma Özeti */}
          <section className="p-6 rounded-xl bg-[#12161F] border border-amber-500/35 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-white">
                Viral Sinematik Görsel Hikâye Modu (Hamam Böceği / Absürt Sinema Araştırması)
              </h2>
              <p className="text-xs text-slate-400">
                TikTok, Instagram Reels ve YouTube Shorts’ta yüksek izlenme tutma oranına ulaşan
                sinematik kare + Ken Burns + Foley SFX formatı, kredi maliyetini video başına 0–10
                krediye indirir.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {VIRAL_STILL_CINEMA_GUIDE.map((item) => (
                <div
                  key={item.title}
                  className="p-4 rounded-lg bg-[#0B0E14] border border-white/[0.06] space-y-1.5"
                >
                  <div className="text-xs font-semibold text-amber-300">{item.title}</div>
                  <p className="text-xs text-slate-300 leading-relaxed">{item.detail}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Seçilen Mimari Özeti: Ücretsiz Yerel Hareketli Video + ElevenLabs Türkçe Ses */}
          <section className="p-6 rounded-xl bg-[#12161F] border border-emerald-500/35 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-white">
                  Önerilen Mimari: Ücretsiz Yerel Hareketli Video ($0) + ElevenLabs Türkçe Seslendirme
                </h2>
                <p className="text-xs text-slate-400">
                  Sıfır slayt görünümü: Her sahne Windows bilgisayarınızda ComfyUI (LTX-Video 2B veya
                  Wan 2.1 1.3B) ile gerçek hareketli MP4 olarak üretilir; seslendirme ElevenLabs
                  Multilingual v2 üzerinden stüdyo kalitesinde alınır.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSubTab('windows_kit');
                  setSelectedFileId('local_video_comfyui_py');
                }}
                className="px-3.5 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Python Kodlarını Aç (ComfyUI + ElevenLabs)
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-3.5 rounded-lg bg-[#0B0E14] border border-white/[0.06] space-y-1">
                <div className="font-semibold text-white">1. Yerel Hareketli Video ($0)</div>
                <p className="text-slate-400 leading-relaxed">
                  <span className="font-mono text-amber-300">local_video_comfyui.py</span> yerel
                  ComfyUI (127.0.0.1:8188) ile LTX-Video 2B (8 GB VRAM) veya Wan 2.1 1.3B (8–12 GB
                  VRAM) kullanarak her sahneyi gerçek hareketli MP4 olarak kaydeder.
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#0B0E14] border border-white/[0.06] space-y-1">
                <div className="font-semibold text-white">2. ElevenLabs Türkçe Ses</div>
                <p className="text-slate-400 leading-relaxed">
                  Başlangıç testi için <span className="text-emerald-300 font-mono">Starter $6/ay</span>{' '}
                  (30.000 kredi ≈ 15 video); aylık 60×2 dk hedefi için{' '}
                  <span className="text-emerald-300 font-mono">Creator $22/ay</span> (121.000 kredi,
                  ticari lisans + ses klonlama).
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#0B0E14] border border-white/[0.06] space-y-1">
                <div className="font-semibold text-white">3. Panelde Canlı Bağlantı</div>
                <p className="text-slate-400 leading-relaxed">
                  AI Studio <span className="text-slate-200">Settings → Secrets</span> paneline{' '}
                  <span className="font-mono text-amber-300">ELEVENLABS_API_KEY</span> eklediğinizde
                  stüdyo oynatıcısı otomatik ElevenLabs kullanır; ekli değilse canlı Gemini 3.8 TTS
                  devreye girer.
                </p>
              </div>
            </div>
          </section>

          {/* A / B / C Maliyet Karşılaştırma Raporu */}
          <section className="space-y-4">
            <h2 className="text-base font-semibold text-white">
              Üç Üretim Senaryosu — Maliyet ve Kalite Karşılaştırması (2 dk Video / Günlük 2 / Aylık 60)
            </h2>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {COST_SCENARIOS.map((sc) => (
                <article
                  key={sc.id}
                  className={`p-5 rounded-xl bg-[#12161F] border space-y-4 ${
                    sc.id === 'B' ? 'border-amber-500/45' : 'border-white/[0.08]'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-white">{sc.title}</div>
                    <p className="text-xs text-slate-400">{sc.subtitle}</p>
                  </div>

                  <div className="grid grid-cols-3 gap-2 py-3 border-y border-white/[0.06] text-center">
                    <div>
                      <div className="text-[11px] text-slate-500">1 Video (2 dk)</div>
                      <div className="text-sm font-mono tabular-nums font-semibold text-white mt-0.5">
                        ${sc.perVideoUsd.toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Günlük (2)</div>
                      <div className="text-sm font-mono tabular-nums font-semibold text-white mt-0.5">
                        ${sc.daily2VideosUsd.toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Aylık (60)</div>
                      <div className="text-sm font-mono tabular-nums font-semibold text-amber-400 mt-0.5">
                        ${sc.monthly60VideosUsd.toFixed(2)}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs text-slate-300 leading-relaxed">
                    <div>
                      <span className="text-slate-500">Video: </span>
                      {sc.videoTools}
                    </div>
                    <div>
                      <span className="text-slate-500">Seslendirme: </span>
                      {sc.voiceTools}
                    </div>
                    <div>
                      <span className="text-slate-500">Donanım: </span>
                      {sc.hardwareNeed}
                    </div>
                    <div>
                      <span className="text-slate-500">Beklenen Kalite: </span>
                      {sc.expectedQuality}
                    </div>
                    <div>
                      <span className="text-slate-500">Manuel Adımlar: </span>
                      <span className="text-amber-200/90">{sc.manualSteps}</span>
                    </div>
                    <div className="pt-2 border-t border-white/[0.06] text-[11px] text-slate-400">
                      {sc.priceBasis}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>

          {/* Google AI Pro & Flow Resmi Doğrulama Cevapları */}
          <section className="p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-4">
            <h2 className="text-base font-semibold text-white">
              Google AI Pro ve Google Flow Resmi Doğrulama Raporu
            </h2>
            <div className="divide-y divide-white/[0.06]">
              {GOOGLE_FLOW_FACTS.map((fact) => (
                <div key={fact.question} className="py-4 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-medium text-white">{fact.question}</h3>
                    <span
                      className={`text-[11px] font-medium ${
                        fact.verificationTag.includes('Uyarı')
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                      }`}
                    >
                      {fact.verificationTag}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{fact.answer}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Sekme 2: Açık Kaynak Araç Değerlendirme Matrisi */}
      {subTab === 'open_source' && (
        <section className="p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-5">
          <div>
            <h2 className="text-base font-semibold text-white">
              Ücretsiz ve Açık Kaynak Araç Değerlendirmesi (Windows & Ticari Lisans Uyumlu)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Güncelliğini yitirmiş veya güvenilmez projeler elenmiştir. Her aracın donanım gereksinimi
              ve otomasyon hattındaki gerçek görevi aşağıdadır.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Araç</th>
                  <th className="py-2.5 pr-4 font-medium">Kullanım Amacı</th>
                  <th className="py-2.5 pr-4 font-medium">Sistem Gereksinimi</th>
                  <th className="py-2.5 pr-4 font-medium">Windows / Zorluk</th>
                  <th className="py-2.5 pr-4 font-medium">Ticari Lisans</th>
                  <th className="py-2.5 font-medium">İş Akışı Bağlantısı</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {OPEN_SOURCE_TOOLS.map((tool) => (
                  <tr key={tool.name} className="hover:bg-white/[0.02] align-top">
                    <td className="py-3.5 pr-4 font-semibold text-white whitespace-nowrap">
                      {tool.name}
                      <div className="text-[11px] font-normal text-emerald-400 mt-0.5">
                        {tool.freeStatus}
                      </div>
                    </td>
                    <td className="py-3.5 pr-4 text-slate-300 min-w-[200px]">{tool.purpose}</td>
                    <td className="py-3.5 pr-4 text-slate-300 min-w-[180px]">{tool.hardwareReq}</td>
                    <td className="py-3.5 pr-4 text-slate-300 min-w-[160px]">
                      <div>{tool.windowsCompat}</div>
                      <div className="text-slate-500 mt-0.5">Kurulum: {tool.setupDifficulty}</div>
                    </td>
                    <td className="py-3.5 pr-4 text-slate-300 min-w-[150px]">{tool.commercialLicense}</td>
                    <td className="py-3.5 text-slate-400 min-w-[210px]">{tool.pipelineRole}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Sekme 3: Windows Donanım Tespiti ve İndirilebilir Gerçek Kod Paketi */}
      {subTab === 'windows_kit' && (
        <div className="space-y-6">
          {/* Donanım Seviyesine Göre Alternatif Yol Haritası */}
          <section className="p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-4">
            <h2 className="text-base font-semibold text-white">
              Donanım Yeterliliğine Göre Uygulanabilir Windows Alternatifleri
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-lg bg-[#0B0E14] border border-white/[0.06] space-y-1.5">
                <div className="font-semibold text-emerald-400">Seviye 1: NVIDIA 16 GB+ VRAM (RTX 4060 Ti 16G / 4080 / 4090)</div>
                <p className="text-slate-300 leading-relaxed">
                  ComfyUI + Wan 2.1 / LTX-Video yerel olarak akıcı çalışır. Senaryo A (%100 ücretsiz)
                  veya Senaryo B (Flow Hero + Yerel) tam performansla yürütülür.
                </p>
              </div>
              <div className="p-4 rounded-lg bg-[#0B0E14] border border-white/[0.06] space-y-1.5">
                <div className="font-semibold text-amber-400">Seviye 2: NVIDIA 8–12 GB VRAM (RTX 3060 / 4060)</div>
                <p className="text-slate-300 leading-relaxed">
                  GGUF Q4 nicemlenmiş Wan 2.1 1.3B ve LTX-Video 2B kullanılır; kalan geçiş sahneleri
                  FFmpeg hareketli kare + Flow Hero ile desteklenir.
                </p>
              </div>
              <div className="p-4 rounded-lg bg-[#0B0E14] border border-white/[0.06] space-y-1.5">
                <div className="font-semibold text-slate-200">Seviye 3: Harici NVIDIA GPU Yok / 8 GB Altı VRAM</div>
                <p className="text-slate-300 leading-relaxed">
                  Yerel video modeli çalıştırılmaz. Python + FFmpeg + Faster-Whisper + Piper TTS
                  bilgisayarınızda sorunsuz çalışır; görüntüler Google Flow Hero (2–3 sahne) + yüksek
                  çözünürlüklü derinlik/Ken Burns FFmpeg animasyonuyla üretilir.
                </p>
              </div>
            </div>
          </section>

          {downloadErr && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
              {downloadErr}
            </div>
          )}

          {/* İndirilebilir Gerçek Windows Otomasyon Dosyaları */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4 p-4 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-1.5">
              <div className="px-2 py-1.5 text-xs font-semibold text-white flex items-center gap-2">
                <Terminal className="w-4 h-4 text-amber-400" />
                <span>Windows Yerel Proje Dosyaları ({WINDOWS_KIT_FILES.length})</span>
              </div>
              {WINDOWS_KIT_FILES.map((file) => {
                const active = file.id === selectedFile.id;
                return (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => setSelectedFileId(file.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors ${
                      active
                        ? 'bg-amber-500/12 text-amber-200'
                        : 'text-slate-300 hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="font-mono text-xs font-medium">{file.filename}</div>
                    <div className="text-[11px] text-slate-500 truncate">{file.folder}</div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-8 p-5 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.06]">
                <div className="space-y-0.5">
                  <div className="font-mono text-sm font-semibold text-white">
                    {selectedFile.folder}
                    {selectedFile.filename}
                  </div>
                  <p className="text-xs text-slate-400">{selectedFile.description}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopyCode(selectedFile.id, selectedFile.content)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-slate-200 whitespace-nowrap"
                  >
                    {copiedId === selectedFile.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Kopyalandı</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Kopyala</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(selectedFile.id, selectedFile.filename)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#0B0E14] text-xs font-semibold whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Dosyayı İndir</span>
                  </button>
                </div>
              </div>

              <pre className="p-4 rounded-lg bg-[#0B0E14] border border-white/[0.06] text-xs font-mono text-slate-200 overflow-x-auto max-h-[480px] leading-relaxed">
                <code>{selectedFile.content}</code>
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
