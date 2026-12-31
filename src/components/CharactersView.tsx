import React, { useState } from 'react';
import { Plus, Trash2, UserCheck, Volume2 } from 'lucide-react';
import { studioApi } from '../lib/api';
import type { CharacterProfile } from '../types';

interface CharactersViewProps {
  token: string;
  characters: CharacterProfile[];
  onCharactersChanged: (next: CharacterProfile[]) => void;
}

const VOICE_OPTIONS: { value: CharacterProfile['voiceName']; label: string }[] = [
  { value: 'Kore', label: 'Kore — Doğal ve net kadın anlatıcı' },
  { value: 'Charon', label: 'Charon — Derin, sakin erkek sesi' },
  { value: 'Fenrir', label: 'Fenrir — Dramatik ve güçlü erkek sesi' },
  { value: 'Puck', label: 'Puck — Enerjik, merak uyandıran ton' },
  { value: 'Zephyr', label: 'Zephyr — Yumuşak ve duygusal ton' },
];

const PORTRAIT_PRESETS = [
  { label: 'Kâzım Bey (Viral Hamam Böceği) Portresi', url: '/src/assets/images/char_kazim_bocek_1795339800578.jpg' },
  { label: 'Defne Referans Portre', url: '/src/assets/images/char_defne_kaya_1795338296169.jpg' },
  { label: 'Kerem Referans Portre', url: '/src/assets/images/char_kerem_aras_1795338296029.jpg' },
];

export function CharactersView({ token, characters, onCharactersChanged }: CharactersViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [seriesName, setSeriesName] = useState('Son Sinyal: Boğazın Altındaki Şehir');
  const [role, setRole] = useState('');
  const [age, setAge] = useState(32);
  const [appearancePromptEn, setAppearancePromptEn] = useState('');
  const [wardrobeFixed, setWardrobeFixed] = useState('');
  const [voiceName, setVoiceName] = useState<CharacterProfile['voiceName']>('Kore');
  const [voiceStyleTr, setVoiceStyleTr] = useState('Sakin, gerçekçi ve duygulu Türkçe sinema tonu');
  const [backstoryTr, setBackstoryTr] = useState('');
  const [relationshipsTr, setRelationshipsTr] = useState('');
  const [portraitUrl, setPortraitUrl] = useState(PORTRAIT_PRESETS[0].url);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const saved = await studioApi.saveCharacter(token, {
        name,
        seriesName,
        role,
        age,
        appearancePromptEn,
        wardrobeFixed,
        voiceName,
        voiceStyleTr,
        backstoryTr,
        relationshipsTr,
        portraitUrl,
      });
      onCharactersChanged([saved, ...characters.filter((c) => c.id !== saved.id)]);
      setName('');
      setRole('');
      setAppearancePromptEn('');
      setWardrobeFixed('');
      setBackstoryTr('');
      setRelationshipsTr('');
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Karakter kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await studioApi.deleteCharacter(token, id);
      onCharactersChanged(characters.filter((c) => c.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Silme işlemi başarısız.');
    }
  }

  async function handleVoiceTest(char: CharacterProfile) {
    setPreviewLoadingId(char.id);
    setError(null);
    try {
      const res = await studioApi.generateTts(token, {
        text: `Merhaba, ben ${char.name}. ${char.seriesName} dizisinde ${char.role} olarak karşınızdayım.`,
        voiceName: char.voiceName,
        style: char.voiceStyleTr,
      });
      setPreviewAudioUrl(`data:${res.mimeType};base64,${res.base64Wav}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ses testi başarısız.');
    } finally {
      setPreviewLoadingId(null);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-white">Karakter ve Hikâye Hafızası</h1>
          <p className="text-sm text-slate-400">
            Kısa dizilerde yüz, saç, kıyafet, ses profili ve hikâye devamlılığını tüm bölümlerde
            otomatik sabitleyen SQLite karakter veritabanı.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#0B0E14] font-semibold text-xs transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{showForm ? 'Formu Kapat' : 'Yeni Karakter Ekle'}</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
          {error}
        </div>
      )}

      {previewAudioUrl && (
        <div className="p-4 rounded-xl bg-[#12161F] border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-amber-200 font-medium">
            Canlı Gemini 3.8 Türkçe Karakter Ses Testi Hazır
          </div>
          <audio controls autoPlay src={previewAudioUrl} className="h-9 w-full sm:w-80" />
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSave}
          className="p-6 rounded-xl bg-[#12161F] border border-white/[0.1] space-y-5"
        >
          <h2 className="text-base font-semibold text-white">Yeni Karakter Referans Kartı</h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-300 block">Karakter Adı</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Örn. Selin Demir"
                className="w-full px-3.5 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white focus:outline-none focus:border-amber-500/70"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-slate-300 block">Bağlı Olduğu Seri</label>
              <input
                required
                value={seriesName}
                onChange={(e) => setSeriesName(e.target.value)}
                className="w-full px-3.5 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white focus:outline-none focus:border-amber-500/70"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2 space-y-1.5">
                <label className="text-xs text-slate-300 block">Rolü</label>
                <input
                  required
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="Tarihçi / Dedektif"
                  className="w-full px-3 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white focus:outline-none focus:border-amber-500/70"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-slate-300 block">Yaş</label>
                <input
                  type="number"
                  min={18}
                  max={90}
                  value={age}
                  onChange={(e) => setAge(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm font-mono tabular-nums text-white focus:outline-none focus:border-amber-500/70"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-300 block">
                Sabit Fiziksel Görünüm Promptu (İngilizce — Flow / ComfyUI kilidi)
              </label>
              <textarea
                required
                rows={3}
                value={appearancePromptEn}
                onChange={(e) => setAppearancePromptEn(e.target.value)}
                placeholder="34-year-old Turkish man, short dark hair, subtle scar above eyebrow, dark wool overcoat, Leica 35mm realism"
                className="w-full px-3.5 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white focus:outline-none focus:border-amber-500/70"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-slate-300 block">Sabit Kıyafet ve Aksesuarlar</label>
              <textarea
                required
                rows={3}
                value={wardrobeFixed}
                onChange={(e) => setWardrobeFixed(e.target.value)}
                placeholder="Koyu gri yün palto, gümüş saat, deri çanta"
                className="w-full px-3.5 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white focus:outline-none focus:border-amber-500/70"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-300 block">Gemini TTS Ses Kimliği</label>
              <select
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value as CharacterProfile['voiceName'])}
                className="w-full px-3 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white focus:outline-none focus:border-amber-500/70"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.value} value={v.value}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-slate-300 block">Konuşma Üslubu</label>
              <input
                value={voiceStyleTr}
                onChange={(e) => setVoiceStyleTr(e.target.value)}
                className="w-full px-3.5 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white focus:outline-none focus:border-amber-500/70"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-slate-300 block">Referans Portre</label>
              <select
                value={portraitUrl}
                onChange={(e) => setPortraitUrl(e.target.value)}
                className="w-full px-3 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white focus:outline-none focus:border-amber-500/70"
              >
                {PORTRAIT_PRESETS.map((p) => (
                  <option key={p.url} value={p.url}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-300 block">Karakter Geçmişi</label>
              <textarea
                rows={2}
                value={backstoryTr}
                onChange={(e) => setBackstoryTr(e.target.value)}
                className="w-full px-3.5 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white focus:outline-none focus:border-amber-500/70"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-slate-300 block">Hikâye İlişkileri</label>
              <textarea
                rows={2}
                value={relationshipsTr}
                onChange={(e) => setRelationshipsTr(e.target.value)}
                className="w-full px-3.5 py-2 bg-[#0B0E14] border border-white/[0.1] rounded-lg text-sm text-white focus:outline-none focus:border-amber-500/70"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-white/[0.05]"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-[#0B0E14] disabled:opacity-50"
            >
              {saving ? 'Kaydediliyor...' : 'Karakteri Veritabanına Kaydet'}
            </button>
          </div>
        </form>
      )}

      {/* Karakter Kartları */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {characters.map((ch) => (
          <article
            key={ch.id}
            className="p-6 rounded-xl bg-[#12161F] border border-white/[0.08] flex flex-col gap-5"
          >
            <div className="flex items-start gap-4">
              <div className="w-20 h-20 rounded-lg overflow-hidden bg-[#0B0E14] border border-white/[0.08] shrink-0">
                <img
                  src={ch.portraitUrl}
                  alt={ch.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-lg font-semibold text-white truncate">{ch.name}</h3>
                  <button
                    type="button"
                    onClick={() => handleDelete(ch.id)}
                    className="p-1.5 text-slate-500 hover:text-red-400 rounded-md transition-colors"
                    aria-label={`${ch.name} karakterini sil`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="text-xs text-slate-400">
                  {ch.role} · <span className="font-mono tabular-nums">{ch.age} yaş</span> · {ch.seriesName}
                </div>
                <div className="text-xs text-amber-300/90 flex items-center gap-1.5 pt-1">
                  <UserCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Ses Kilidi: {ch.voiceName} ({ch.voiceStyleTr})</span>
                </div>
              </div>
            </div>

            <div className="space-y-3 text-xs border-t border-white/[0.06] pt-4">
              <div>
                <div className="text-slate-500 mb-1">Sabit Görünüm Promptu (İngilizce)</div>
                <p className="font-mono text-[11px] text-slate-300 bg-[#0B0E14] p-3 rounded-lg border border-white/[0.06] leading-relaxed">
                  {ch.appearancePromptEn}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="text-slate-500 mb-0.5">Kıyafet Devamlılığı</div>
                  <p className="text-slate-300 leading-relaxed">{ch.wardrobeFixed}</p>
                </div>
                <div>
                  <div className="text-slate-500 mb-0.5">Hikâye İlişkileri</div>
                  <p className="text-slate-300 leading-relaxed">{ch.relationshipsTr || 'Belirtilmedi'}</p>
                </div>
              </div>
              <div>
                <div className="text-slate-500 mb-0.5">Karakter Geçmişi</div>
                <p className="text-slate-300 leading-relaxed">{ch.backstoryTr}</p>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end">
              <button
                type="button"
                disabled={previewLoadingId === ch.id}
                onClick={() => handleVoiceTest(ch)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-slate-200 transition-colors disabled:opacity-50"
              >
                <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  {previewLoadingId === ch.id ? 'Türkçe Ses Üretiliyor...' : 'Karakter Sesini Canlı Dinle'}
                </span>
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
