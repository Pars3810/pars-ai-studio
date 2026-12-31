import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Film, KeyRound, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import { ApiError, studioApi } from '../lib/api';

interface AuthGateProps {
  needsSetup: boolean;
  configuredViaEnv: boolean;
  initialError?: string | null;
  onRetryStatus?: () => void;
  onAuthModeSync?: (next: { needsSetup: boolean; configuredViaEnv: boolean }) => void;
  onAuthenticated: (token: string) => void;
}

export function AuthGate({
  needsSetup,
  configuredViaEnv,
  initialError,
  onRetryStatus,
  onAuthModeSync,
  onAuthenticated,
}: AuthGateProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError || null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [showRecoveryHelp, setShowRecoveryHelp] = useState(false);

  useEffect(() => {
    if (initialError) {
      setError(initialError);
    }
  }, [initialError]);

  useEffect(() => {
    setConfirmPassword('');
    setShowRecoveryHelp(false);
  }, [needsSetup]);

  function handleKeyEvent(e: React.KeyboardEvent<HTMLInputElement>) {
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoNotice(null);

    const normalizedPassword = password.trim();
    const normalizedConfirm = confirmPassword.trim();

    if (!normalizedPassword) {
      setError('Lütfen yönetici şifrenizi girin.');
      return;
    }

    if (needsSetup) {
      if (normalizedPassword.length < 6) {
        setError('Yönetici şifresi en az 6 karakter olmalıdır.');
        return;
      }
      if (normalizedPassword !== normalizedConfirm) {
        setError('Girilen şifreler eşleşmiyor. Lütfen iki alanın da aynı olduğundan emin olun.');
        return;
      }
    }

    setLoading(true);
    try {
      const res = needsSetup
        ? await studioApi.setupAdmin(normalizedPassword)
        : await studioApi.login(normalizedPassword);
      onAuthenticated(res.token);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        if (err.code === 'SETUP_REQUIRED') {
          onAuthModeSync?.({ needsSetup: true, configuredViaEnv: false });
          setInfoNotice(
            'Sunucu yeni başlatıldığı için henüz yönetici şifresi tanımlanmamış. Lütfen aşağıdan şifrenizi onaylayıp kaydedin.'
          );
          setError(null);
          return;
        }
        if (err.code === 'ALREADY_CONFIGURED') {
          const viaEnv = Boolean(err.data?.configuredViaEnv);
          onAuthModeSync?.({ needsSetup: false, configuredViaEnv: viaEnv });
          setInfoNotice(
            'Yönetici şifresi zaten oluşturulmuş. Mevcut şifrenizle doğrudan giriş yapabilirsiniz.'
          );
          setError(null);
          return;
        }
      }
      setError(err instanceof Error ? err.message : 'Kimlik doğrulama başarısız.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0B0E14] text-[#EDF0F7] flex flex-col lg:flex-row">
      {/* Sol Sinematik Görsel Panel */}
      <div className="relative lg:w-1/2 min-h-[260px] lg:min-h-screen overflow-hidden border-b lg:border-b-0 lg:border-r border-white/[0.08]">
        <img
          src="/src/assets/images/pilot_scene_01_istanbul_1795338296168.jpg"
          alt="PARS AI STUDIO sinematik pilot prodüksiyon karesi"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0E14] via-[#0B0E14]/65 to-[#0B0E14]/35" />
        <div className="relative z-10 h-full flex flex-col justify-between p-8 lg:p-14">
          <div className="flex items-center gap-3">
            <Film className="w-5 h-5 text-amber-400" />
            <span className="font-display text-lg font-semibold tracking-tight text-white">
              PARS AI STUDIO
            </span>
          </div>

          <div className="max-w-lg space-y-4">
            <p className="text-xs font-mono text-amber-400/90 tracking-wide">
              SİNEMATİK VİDEO ÜRETİM VE OTOMASYON MERKEZİ
            </p>
            <h1 className="text-3xl lg:text-4xl font-semibold text-white leading-tight">
              Günlük iki özgün sinematik yapım, tek bir güvenli kontrol merkezinde.
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Senaryo, karakter devamlılığı, doğal Türkçe seslendirme, FFmpeg montaj, 10 adımlı
              kalite kontrol ve resmi sosyal medya API kuyruğu yerel SQLite veritabanıyla
              yönetilir.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400 font-mono tabular-nums">
              <span>Pilot Bölüm: 136 sn Hazır</span>
              <span aria-hidden="true">·</span>
              <span>Başlangıç Kredisi: 1.020 Flow</span>
              <span aria-hidden="true">·</span>
              <span>Hedef: 12:00 / 20:00 TSİ</span>
            </div>
          </div>
        </div>
      </div>

      {/* Sağ Yönetici Erişim Formu */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-8">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-amber-400 text-xs font-medium">
              {needsSetup ? <ShieldCheck className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              <span>{needsSetup ? 'İlk Kurulum Güvenliği' : 'Yetkili Yönetici Erişimi'}</span>
            </div>
            <h2 className="text-2xl font-semibold text-white">
              {needsSetup ? 'Yönetici Şifresini Oluştur' : 'Stüdyo Paneline Giriş Yap'}
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              {needsSetup
                ? 'Panel yalnızca yetkili kullanıcı erişimine açıktır. Belirlediğiniz şifre sunucuda tuzlanmış scrypt özeti olarak saklanır.'
                : configuredViaEnv
                  ? 'Erişim sunucu ortam değişkeni (PARS_ADMIN_PASSCODE) üzerinden doğrulanmaktadır.'
                  : 'PARS AI STUDIO yönetim paneline devam etmek için yönetici şifrenizi girin.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-1.5">
              <label htmlFor="admin-password" className="block text-xs font-medium text-slate-300">
                {needsSetup ? 'Yeni Yönetici Şifresi (en az 6 karakter)' : 'Yönetici Şifresi'}
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyUp={handleKeyEvent}
                  onKeyDown={handleKeyEvent}
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  placeholder="••••••••"
                  required
                  className="w-full pl-10 pr-11 py-2.5 bg-[#12161F] border border-white/[0.1] rounded-lg text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-500/70"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {capsLockOn && (
                <p className="text-[11px] text-amber-300">
                  Caps Lock (Büyük Harf) açık görünüyor.
                </p>
              )}
            </div>

            {needsSetup && (
              <div className="space-y-1.5">
                <label htmlFor="confirm-password" className="block text-xs font-medium text-slate-300">
                  Şifreyi Onayla
                </label>
                <div className="relative">
                  <input
                    id="confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    onKeyUp={handleKeyEvent}
                    onKeyDown={handleKeyEvent}
                    autoComplete="new-password"
                    placeholder="••••••••"
                    required
                    className="w-full pl-4 pr-11 py-2.5 bg-[#12161F] border border-white/[0.1] rounded-lg text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-500/70"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Onay şifresini gizle' : 'Onay şifresini göster'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 transition-colors"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {infoNotice && (
              <div
                role="status"
                className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200"
              >
                {infoNotice}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300 space-y-2"
              >
                <p>{error}</p>
                {onRetryStatus && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      onRetryStatus();
                    }}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-300 hover:text-amber-200"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Durumu Yenile</span>
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#0B0E14] font-semibold text-sm transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              {loading
                ? 'Doğrulanıyor...'
                : needsSetup
                  ? 'Şifreyi Kaydet ve Stüdyoyu Aç'
                  : 'Oturum Aç'}
            </button>
          </form>

          {!needsSetup && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowRecoveryHelp((prev) => !prev)}
                className="text-xs text-amber-400/90 hover:text-amber-300 transition-colors"
              >
                {showRecoveryHelp ? 'Kurtarma bilgisini gizle' : 'Şifrenizi mi unuttunuz?'}
              </button>
              {showRecoveryHelp && (
                <div className="p-3.5 rounded-lg bg-[#12161F] border border-white/[0.08] text-xs text-slate-300 leading-relaxed space-y-1.5">
                  <p className="font-medium text-white">Güvenli Şifre Kurtarma</p>
                  <p>
                    Yetkisiz erişimi engellemek için dışarıdan tek tıkla sıfırlama kapalıdır.
                    Sağ üst <span className="font-mono text-amber-300">Settings → Secrets</span>{' '}
                    panelinden{' '}
                    <span className="font-mono text-amber-300">PARS_ADMIN_PASSCODE</span>{' '}
                    değişkenine yeni şifrenizi tanımlayarak anında giriş yapabilirsiniz.
                  </p>
                </div>
              )}
            </div>
          )}

          <p className="text-xs text-slate-500 leading-relaxed pt-2 border-t border-white/[0.06]">
            API anahtarları ve oturum imzaları yalnızca sunucu belleğinde işlenir; tarayıcı
            depolamasında anahtar tutulmaz.
          </p>
        </div>
      </div>
    </div>
  );
}
