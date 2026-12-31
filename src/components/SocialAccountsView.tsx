import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, ShieldCheck } from 'lucide-react';
import { studioApi } from '../lib/api';
import type { PublishRecord, SocialAccount } from '../types';

const UPLOAD_PAGES = {
  youtube: 'https://studio.youtube.com/',
  instagram: 'https://www.instagram.com/',
  tiktok: 'https://www.tiktok.com/tiktokstudio/upload',
};

const PUBLISH_LABELS: Record<PublishRecord['status'], string> = {
  onay_bekliyor: 'Yükleme bekliyor',
  taslak_yuklendi: 'Eski kayıt · durum teyidi gerekli',
  kuyrukta: 'Yerel kuyruk',
  dogrulandi: 'Platformda doğrulandı',
  elle_yayimlandi: 'Yayın bağlantısı kaydedildi',
  hata: 'Hata',
};

interface SocialAccountsViewProps {
  token: string;
  accounts: SocialAccount[];
  publishLogs: PublishRecord[];
  onAccountsChanged: (next: SocialAccount[]) => void;
  onPublishChanged: (next: PublishRecord) => void;
}

export function SocialAccountsView({
  token,
  accounts,
  publishLogs,
  onAccountsChanged,
  onPublishChanged,
}: SocialAccountsViewProps) {
  const [updatingPlatform, setUpdatingPlatform] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [publishedUrl, setPublishedUrl] = useState('');
  const [savingPublish, setSavingPublish] = useState(false);

  async function handleSavePublish(event: React.FormEvent, id: string) {
    event.preventDefault();
    setSavingPublish(true);
    setNotice(null);
    try {
      onPublishChanged(await studioApi.recordManualPublish(token, id, publishedUrl));
      setEditingLogId(null);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Yayın bağlantısı kaydedilemedi.');
    } finally {
      setSavingPublish(false);
    }
  }

  async function handleStatusChange(
    platform: SocialAccount['platform'],
    oauthStatus: SocialAccount['oauthStatus']
  ) {
    setUpdatingPlatform(platform);
    setNotice(null);
    try {
      const updated = await studioApi.updateSocialAccount(token, platform, { oauthStatus });
      onAccountsChanged(accounts.map((a) => (a.platform === platform ? updated : a)));
      setNotice(
        `${updated.displayName} durumu güncellendi. Gerçek yükleme için yerel Windows motorundaki OAuth kimlik dosyasının tanımlı olması gerekir.`
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Hesap durumu güncellenemedi.');
    } finally {
      setUpdatingPlatform(null);
    }
  }

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold text-white">Sosyal Medya Hesapları ve Yayın Kuyruğu</h1>
        <p className="text-sm text-slate-400">
          Yerel yayın planınızı takip edin. Videoyu üretim stüdyosundan indirin ve ilgili platformun yükleme sayfasını açın.
        </p>
      </div>

      {notice && (
        <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
          {notice}
        </div>
      )}

      {/* 3 Resmi Platform Kartı */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {accounts.map((acc) => {
          const statusLabel =
            acc.oauthStatus === 'connected'
              ? 'Yerel OAuth Hazır İşaretlendi'
              : acc.oauthStatus === 'draft_only'
                ? 'Taslak Kutusu Modu (Denetim Öncesi)'
                : 'OAuth Yetkilendirmesi Bekliyor';

          return (
            <section
              key={acc.platform}
              className="p-5 rounded-xl bg-[#12161F] border border-white/[0.08] flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="space-y-1">
                  <div className="text-base font-semibold text-white">{acc.displayName}</div>
                  <div className="text-xs text-slate-400">{acc.accountType}</div>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  {acc.oauthStatus === 'connected' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : acc.oauthStatus === 'draft_only' ? (
                    <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <span
                    className={
                      acc.oauthStatus === 'connected'
                        ? 'text-emerald-300 font-medium'
                        : acc.oauthStatus === 'draft_only'
                          ? 'text-amber-300 font-medium'
                          : 'text-slate-300'
                    }
                  >
                    {statusLabel}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] text-slate-500">Gerekli Minimum OAuth İzinleri (Scopes)</div>
                  <div className="font-mono text-[11px] text-slate-300 bg-[#0B0E14] p-2.5 rounded-lg border border-white/[0.06] space-y-1">
                    {acc.requiredScopes.map((sc) => (
                      <div key={sc} className="truncate" title={sc}>
                        {sc}
                      </div>
                    ))}
                  </div>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">{acc.publishPolicyNote}</p>
              </div>

              <div className="pt-3 border-t border-white/[0.06] space-y-2">
                <label className="text-[11px] text-slate-500 block">Yerel OAuth Kurulum Durumu</label>
                <select
                  disabled={updatingPlatform === acc.platform}
                  value={acc.oauthStatus}
                  onChange={(e) =>
                    handleStatusChange(
                      acc.platform,
                      e.target.value as SocialAccount['oauthStatus']
                    )
                  }
                  className="w-full px-3 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-xs text-white"
                >
                  <option value="not_configured">OAuth Henüz Yapılandırılmadı</option>
                  <option value="draft_only">Taslak Yükleme / Manuel Onay Modu</option>
                  <option value="connected">Yerel OAuth Hazır Olarak İşaretle</option>
                </select>
                <a href={UPLOAD_PAGES[acc.platform]} target="_blank" rel="noreferrer"
                  className="inline-block text-xs font-medium text-amber-300 hover:underline">
                  {acc.displayName} yükleme sayfasını aç
                </a>
              </div>
            </section>
          );
        })}
      </div>

      {/* Yayın Geçmişi ve Mükerrer Yayın Koruması */}
      <section className="p-6 rounded-xl bg-[#12161F] border border-white/[0.08] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white">Yayın Kuyruğu ve Doğrulama Günlüğü</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Her video ve platform için tek bir yerel plan kaydı tutulur.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
            <ShieldCheck className="w-4 h-4" />
            <span>Mükerrer Plan Kaydı Engellenir</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Video</th>
                <th className="py-2.5 pr-4 font-medium">Platform & Format</th>
                <th className="py-2.5 pr-4 font-medium">Planlanan Saat</th>
                <th className="py-2.5 pr-4 font-medium">Durum</th>
                <th className="py-2.5 pr-4 font-medium">Anahtar (Idempotency)</th>
                <th className="py-2.5 font-medium">Doğrulama Notu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {publishLogs.map((log) => (
                <tr key={log.id} className="hover:bg-white/[0.02]">
                  <td className="py-3 pr-4 font-medium text-white max-w-[220px] truncate">
                    {log.videoTitle}
                  </td>
                  <td className="py-3 pr-4 text-slate-300 whitespace-nowrap">{log.format}</td>
                  <td className="py-3 pr-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                    {log.scheduledFor}
                  </td>
                  <td className="py-3 pr-4 whitespace-nowrap">
                    <span
                      className={
                        log.status === 'dogrulandi' || log.status === 'elle_yayimlandi'
                          ? 'text-emerald-400 font-medium'
                          : log.status === 'hata'
                            ? 'text-red-400 font-medium'
                            : 'text-amber-300 font-medium'
                      }
                    >
                      {PUBLISH_LABELS[log.status]}
                    </span>
                  </td>
                  <td className="py-3 pr-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                    {log.idempotencyKey}
                  </td>
                  <td className="py-3 text-slate-400 min-w-[240px]">
                    <div>{log.verificationNote}</div>
                    {log.publishedUrl && (
                      <a href={log.publishedUrl} target="_blank" rel="noreferrer"
                        className="mt-1 inline-block text-amber-300 hover:underline">Yayını aç</a>
                    )}
                    {editingLogId === log.id ? (
                      <form className="mt-2 flex gap-2" onSubmit={(event) => handleSavePublish(event, log.id)}>
                        <input type="url" required maxLength={2048} value={publishedUrl}
                          aria-label="Yayın bağlantısı" placeholder="https://"
                          className="min-w-0 rounded bg-[#0B0E14] px-2 py-1 text-slate-200"
                          onChange={(event) => setPublishedUrl(event.target.value)} />
                        <button type="submit" disabled={savingPublish} className="text-amber-300">
                          Kaydet
                        </button>
                        <button type="button" disabled={savingPublish} onClick={() => setEditingLogId(null)}>
                          İptal
                        </button>
                      </form>
                    ) : log.status !== 'dogrulandi' && (
                      <button type="button" disabled={savingPublish}
                        className="mt-1 block text-amber-300 hover:underline"
                        onClick={() => { setEditingLogId(log.id); setPublishedUrl(log.publishedUrl ?? ''); }}>
                        {log.publishedUrl ? 'Bağlantıyı düzenle' : 'Yayın bağlantısı ekle'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
