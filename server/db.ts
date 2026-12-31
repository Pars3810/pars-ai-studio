import { DatabaseSync } from 'node:sqlite';
import { belongsToSeries, SeriesEpisodeConflict } from '../src/lib/series.ts';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AnalyticsDay,
  AutomationSettings,
  CharacterProfile,
  PublishRecord,
  QualityCheckItem,
  SceneItem,
  SocialAccount,
  VideoProject,
} from '../src/types.ts';

const DATA_DIR = path.resolve(process.env.PARS_DATA_DIR || 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'pars_studio.db');
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    payload TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS characters (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    series_name TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS videos (
    id TEXT PRIMARY KEY,
    idempotency_hash TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    status TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS social_accounts (
    platform TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS publish_logs (
    id TEXT PRIMARY KEY,
    video_id TEXT NOT NULL,
    platform TEXT NOT NULL,
    idempotency_key TEXT UNIQUE NOT NULL,
    payload TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS analytics_daily (
    date TEXT PRIMARY KEY,
    payload TEXT NOT NULL
  );
`);

export function formatSrtTime(sec: number): string {
  const totalMs = Math.max(0, Math.round(sec * 1000));
  const hours = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function buildSrtFromScenes(scenes: SceneItem[]): string {
  return scenes
    .map((scene, idx) => {
      const start = formatSrtTime(scene.startSec);
      const end = formatSrtTime(scene.endSec);
      return `${idx + 1}\n${start} --> ${end}\n${scene.narrationTr.trim()}\n`;
    })
    .join('\n');
}

export function evaluateQualityChecks(video: VideoProject): QualityCheckItem[] {
  const minTarget = Math.max(60, video.targetDurationSec - 25);
  const maxTarget = video.targetDurationSec + 45;
  const durationOk = video.actualDurationSec >= minTarget && video.actualDurationSec <= maxTarget;
  const hasNarration = video.scenes.length > 0 && video.scenes.every((s) => s.narrationTr.trim().length > 10);
  const hasSrt = video.srtContent.trim().length > 40 && video.srtContent.includes('-->');
  const ordered = video.scenes.length > 0 && video.scenes.every((scene, index) =>
    scene.sceneNumber === index + 1 && scene.endSec > scene.startSec &&
    Math.abs(scene.startSec - (video.scenes[index - 1]?.endSec ?? 0)) < 0.01
  );
  const hasAudioMix = video.scenes.every((s) => s.sfx.trim().length > 0 && s.musicCue.trim().length > 0);
  const aiLabelsOk =
    video.platformCopies.youtube.aiDisclosureLabel &&
    video.platformCopies.instagram.aiDisclosureLabel &&
    video.platformCopies.tiktok.aiDisclosureLabel;
  const aspectFormatOk =
    video.targetDurationSec > 180 ? video.aspectRatio === '16:9' : video.aspectRatio === '9:16';

  return [
    {
      id: 'qc_container',
      label: 'Montaj planında yeterli sahne var',
      passed: video.scenes.length >= 6,
      autoFixable: false,
      detail:
        video.scenes.length >= 6
          ? `Montaj planında ${video.scenes.length} sahne var.`
          : 'En az 6 sahne planlanmalıdır.',
    },
    {
      id: 'qc_duration',
      label: 'Video uzunluğu hedef aralıkta',
      passed: durationOk,
      autoFixable: true,
      detail: durationOk
        ? `Toplam süre ${video.actualDurationSec} sn (Hedef: ${video.targetDurationSec} sn).`
        : `Süre ${video.actualDurationSec} sn, hedef aralık dışında (${minTarget}-${maxTarget} sn).`,
    },
    {
      id: 'qc_black_freeze',
      label: 'Sahne görsel yönergeleri tanımlı',
      passed: video.scenes.length > 0 && video.scenes.every((s) => s.visualPromptEn.trim().length > 15),
      autoFixable: false,
      detail: 'Her sahne için ayrıntılı bir görsel yönerge gerekir.',
    },
    {
      id: 'qc_narration',
      label: 'Türkçe seslendirme metni eksiksiz',
      passed: hasNarration,
      autoFixable: false,
      detail: hasNarration
        ? 'Tüm sahnelerde duygusal tonlamalı Türkçe anlatım/diyalog mevcut.'
        : 'Bazı sahnelerde seslendirme metni eksik veya çok kısa.',
    },
    {
      id: 'qc_subtitles',
      label: 'Türkçe altyazı taslağı (SRT) mevcut',
      passed: hasSrt,
      autoFixable: true,
      detail: hasSrt
        ? 'SRT taslağı sahne planındaki zaman kodlarını kullanır.'
        : 'SRT altyazı zaman kodları eksik — otomatik oluşturulabilir.',
    },
    {
      id: 'qc_continuity',
      label: 'Karakter profili veya konuşmacı tanımlı',
      passed: video.characterIds.length > 0 ||
        (video.scenes.length > 0 && video.scenes.every((scene) => scene.speaker.trim().length > 0)),
      autoFixable: false,
      detail:
        video.characterIds.length > 0
          ? `${video.characterIds.length} karakter profili projeye bağlı.`
          : 'Bağlı karakter profili yoksa her sahnede bir konuşmacı adı gerekir.',
    },
    {
      id: 'qc_order',
      label: 'Sahne sıralaması ve senaryo akışı tutarlılığı',
      passed: ordered,
      autoFixable: true,
      detail: ordered
        ? 'Sahne numaraları ve zaman çizelgesi kesintisiz ilerliyor.'
        : 'Sahne zaman damgalarında çakışma veya boşluk tespit edildi.',
    },
    {
      id: 'qc_audio_balance',
      label: 'Müzik ve ses efekti yönergeleri tanımlı',
      passed: hasAudioMix,
      autoFixable: true,
      detail: hasAudioMix
        ? 'Her sahnede ses efekti ve arka plan müzik yönergesi var.'
        : 'Eksik müzik veya efekt işareti var — otomatik doldurulabilir.',
    },
    {
      id: 'qc_copyright_ai',
      label: 'Yapay zekâ içerik etiketi planlandı',
      passed: aiLabelsOk,
      autoFixable: true,
      detail: aiLabelsOk
        ? 'Üç platformun paylaşım taslağında yapay zekâ bildirimi açık.'
        : 'Platformlardan en az birinde yapay zekâ içerik etiketi kapalı.',
    },
    {
      id: 'qc_platform_specs',
      label: 'Planlanan süreye uygun görüntü oranı',
      passed: aspectFormatOk,
      autoFixable: true,
      detail: aspectFormatOk
        ? video.targetDurationSec > 180
          ? 'Üç dakikayı aşan video için 16:9 yatay kadraj seçili.'
          : 'Kısa video için 9:16 dikey kadraj seçili.'
        : 'Süre ile görüntü oranı uyumsuz — otomatik hizalanabilir.',
    },
  ];
}

function seedDatabase(): void {
  const now = new Date().toISOString();

  const hasSettings = db.prepare('SELECT id FROM settings WHERE id = 1').get();
  if (!hasSettings) {
    const defaultSettings: AutomationSettings = {
      automationEnabled: true,
      dailyVideoTarget: 2,
      publishSlot1: '12:00',
      publishSlot2: '20:00',
      publishMode: 'manual_approval',
      productionProfile: 'google_ai_pro_hybrid',
      maxDailyFlowCredits: 40,
      flowCreditBalance: 1020,
      videoModel: 'Hibrit: Flow Veo 3.1 Lite (Hero) + Yerel ComfyUI Wan2.1 / LTX',
      ttsEngine: 'Gemini 3.8 Flash TTS (Canlı) + Yerel Edge-TTS / Piper',
      defaultDurationMin: 2,
      autoRetryLimit: 3,
      requireAiDisclosure: true,
      cinematicMotion: false,
      videoOutputQuality: 'hd',
    };
    db.prepare('INSERT INTO settings (id, payload, updated_at) VALUES (1, ?, ?)').run(
      JSON.stringify(defaultSettings),
      now
    );
  }

  const charCount = (db.prepare('SELECT COUNT(*) as c FROM characters').get() as { c: number }).c;
  if (charCount === 0) {
    const initialChars: CharacterProfile[] = [
      {
        id: 'char_defne_kaya',
        name: 'Defne Kaya',
        seriesName: 'Son Sinyal: Boğazın Altındaki Şehir',
        role: 'Baş Akustik Mühendisi',
        age: 32,
        appearancePromptEn:
          '32-year-old Turkish woman, dark wavy hair neatly tied back in a low bun, sharp observant brown eyes, natural skin texture with light freckles, wearing a matte charcoal weatherproof technical parka over a dark charcoal knit sweater',
        wardrobeFixed: 'Mat antrasit teknik parka, koyu gri örgü kazak, boyunda taşınabilir akustik kayıt cihazı',
        voiceName: 'Kore',
        voiceStyleTr: 'Sakin, kararlı, hafif meraklı belgesel/gerilim tonu',
        backstoryTr:
          'İstanbul Boğazı deniz altı fiber hatlarını izleyen ekipte çalışan akustik mühendisi. 3 yıl önce kaybolan hocasının ses kayıtlarını araştırıyor.',
        relationshipsTr: 'Kerem Aras ile saha ortağı; İstanbul Su Altı Gözlem Merkezi ile resmî veri protokolü var.',
        portraitUrl: '/src/assets/images/char_defne_kaya_1795338296169.jpg',
        createdAt: now,
      },
      {
        id: 'char_kerem_aras',
        name: 'Kerem Aras',
        seriesName: 'Son Sinyal: Boğazın Altındaki Şehir',
        role: 'Deniz Arkeoloğu',
        age: 44,
        appearancePromptEn:
          '44-year-old Turkish man, short salt-and-pepper beard, subtle gray hair at the temples, weathered olive canvas field jacket over a navy knit crew neck, thoughtful grounded expression, 35mm documentary realism',
        wardrobeFixed: 'Yıpranmış zeytin yeşili saha ceketi, lacivert kazak, deri kaplı saha defteri',
        voiceName: 'Charon',
        voiceStyleTr: 'Derin, güven veren, ölçülü ve hikâye anlatıcısı tonunda erkek sesi',
        backstoryTr:
          'Marmara ve Boğaz tabanındaki Bizans dönemi su tünellerini haritalayan kıdemli arkeolog. Kayıp sarnıç haritalarının tek uzman ismi.',
        relationshipsTr: 'Defne Kaya’nın eski hocasının yakın dostu; ona yer altı geçitlerinde rehberlik ediyor.',
        portraitUrl: '/src/assets/images/char_kerem_aras_1795338296029.jpg',
        createdAt: now,
      },
    ];

    const insertChar = db.prepare(
      'INSERT INTO characters (id, name, series_name, payload, created_at) VALUES (?, ?, ?, ?, ?)'
    );
    for (const ch of initialChars) {
      insertChar.run(ch.id, ch.name, ch.seriesName, JSON.stringify(ch), now);
    }
  }

  const videoCount = (db.prepare('SELECT COUNT(*) as c FROM videos').get() as { c: number }).c;
  const videoSamplesInitialized = db.prepare("SELECT 1 FROM app_meta WHERE key = 'video_samples_initialized'").get();
  if (!videoSamplesInitialized && videoCount === 0) {
    const pilotScenes: SceneItem[] = [
      {
        sceneNumber: 1,
        startSec: 0,
        endSec: 12,
        location: 'Boğaz Gözlem Terası, İstanbul — Alacakaranlık',
        cameraAngle: 'Orta boy yavaş dolly-in, 35mm anamorfik',
        lighting: 'Yağmur sonrası serin mavi akşam ışığı, ıslak camda sıcak tungsten yansımalar',
        action: 'Defne yağmur damlalarıyla kaplı cam korkuluğun yanında durur, elindeki akustik kayıt cihazında beklenmedik ritmik bir darbe görür.',
        narrationTr:
          'Her gece saat tam üçü on yedi geçe, İstanbul Boğazı’nın kırk metre altından bir ses yükseliyor. Ne bir gemi motoru, ne de bir fay hareketi...',
        speaker: 'Defne Kaya',
        emotion: 'Gizemli ve dikkat çekici açılış',
        sfx: 'Uzak vapur düdüğü, hafif yağmur, düşük frekanslı sonar vuruşu',
        musicCue: 'Derin çello drone + minimal piyano darbesi (-18 dB)',
        visualPromptEn:
          '32-year-old Turkish woman acoustic engineer in matte charcoal parka standing on rain-slicked Bosphorus glass observation terrace at dusk, slow cinematic dolly-in, fog over strait, moody 35mm cinema lighting',
        renderTier: 'flow_hero',
        estimatedCredits: 10,
        previewImageUrl: '/src/assets/images/pilot_scene_01_istanbul_1795338296168.jpg',
      },
      {
        sceneNumber: 2,
        startSec: 12,
        endSec: 25,
        location: 'Deniz Altı Akustik İzleme İstasyonu',
        cameraAngle: 'Yakın plan omuz üstü, ekrana doğru odak geçişi (rack focus)',
        lighting: 'Koyu slate oda, monitörden yüze vuran kehribar dalga formu ışığı',
        action: 'Defne kulaklığını takar ve sonar ekranındaki altın sarısı frekans tepe noktalarını yakınlaştırır.',
        narrationTr:
          'Üç haftadır bu kaydı teknik bir arıza sanıyorduk. Ta ki aynı ritmin, tam on yedi saniye arayla kendini kusursuz bir matematikle tekrarladığını fark edene kadar.',
        speaker: 'Defne Kaya',
        emotion: 'Odaklanmış ve gergin',
        sfx: 'Kulaklık tıkırtısı, ritmik 42 Hz akustik nabız',
        musicCue: 'Nabız gibi işleyen yumuşak sentezleyici alt yapı',
        visualPromptEn:
          'Close-up of Turkish woman engineer Defne in charcoal technical parka studying glowing amber acoustic sonar waveform monitor in dark subterranean control room, shallow depth of field, 35mm film grain',
        renderTier: 'flow_hero',
        estimatedCredits: 10,
        previewImageUrl: '/src/assets/images/pilot_scene_03_signal_1795338296364.jpg',
      },
      {
        sceneNumber: 3,
        startSec: 25,
        endSec: 39,
        location: 'Yer Altı Bizans Sarnıcı — Kapalı Bölüm',
        cameraAngle: 'Geniş açı yavaş ileri kaydırma (tracking shot)',
        lighting: 'Suya yansıyan sıcak kehribar yer lambaları, sütunlar arasında sis derinliği',
        action: 'Defne ve Kerem el fenerleriyle ıslak taş yürüyüş yolunda ilerler, sütunların arasından yankılanan su damlaları duyulur.',
        narrationTr:
          'Deniz arkeoloğu Kerem Aras, sinyalin geldiği koordinatı görünce tek bir kelime söyledi: Bu nokta, haritalardan silinmiş yedinci su kemerinin tam altı.',
        speaker: 'Defne Kaya',
        emotion: 'Hayret ve merak',
        sfx: 'Islak taşta yankılanan ayak sesleri, su damlaları',
        musicCue: 'Yaylılarda yükselen gizem gerilimi',
        visualPromptEn:
          'Wide cinematic tracking shot inside vast ancient subterranean Byzantine stone cistern beneath Istanbul, misty dark water reflecting warm amber inspection lights, two figures walking slowly down wet stone walkway',
        renderTier: 'comfy_local',
        estimatedCredits: 0,
        previewImageUrl: '/src/assets/images/pilot_scene_02_tunnel_1795338295922.jpg',
      },
      {
        sceneNumber: 4,
        startSec: 39,
        endSec: 53,
        location: 'Arkeoloji Atölyesi — Harita Masası',
        cameraAngle: 'Orta yakın plan, hafif el kamerası hareketi',
        lighting: 'Yandan gelen doğal pencere ışığı, sıcak gölge geçişleri',
        action: 'Kerem eski el yazması sarnıç planını masaya açar ve mürekkeple çizilmiş kapalı bir geçidi işaret eder.',
        narrationTr:
          'Kerem defterini açtı: "Altıncı yüzyılda bu geçit bir gecede duvarla örüldü Defne. Resmi kayıtlarda tek satır yok; sadece suya bırakılan bronz bir mühürden söz ediliyor."',
        speaker: 'Kerem Aras',
        emotion: 'Ağırbaşlı ve düşündürücü',
        sfx: 'Eski parşömen hışırtısı, kalem ucu sesi',
        musicCue: 'Düşük perdeli keman ve hafif perküsyon',
        visualPromptEn:
          '44-year-old Turkish marine archaeologist Kerem in weathered olive field jacket pointing to an ancient hand-drawn cistern blueprint on a dark wooden table, warm side window light, Leica 35mm realism',
        renderTier: 'comfy_local',
        estimatedCredits: 0,
        previewImageUrl: '/src/assets/images/char_kerem_aras_1795338296029.jpg',
      },
      {
        sceneNumber: 5,
        startSec: 53,
        endSec: 68,
        location: 'Sarnıç Derin Koridoru — Su Hattı',
        cameraAngle: 'Alçak açı su yüzeyinden sütunlara doğru tilt-up',
        lighting: 'Karanlık sular üzerinde kırılan soğuk fener hüzmesi',
        action: 'Su yüzeyi görünmez bir titreşimle halka halka dalgalanır; fener ışığı taş duvardaki oyma sembolü aydınlatır.',
        narrationTr:
          'Saat üçe yaklaşırken sarnıcın durgun suyu aniden titremeye başladı. Rüzgâr yoktu. Üstümüzden geçen bir tren yoktu. Ama taşlar nefes alıyor gibiydi.',
        speaker: 'Defne Kaya',
        emotion: 'Tırmanan gerilim',
        sfx: 'Su yüzeyinde rezonans titreşimi, derinden gelen metalik uğultu',
        musicCue: 'Kademeli yükselen bas nabzı',
        visualPromptEn:
          'Low-angle shot just above dark misty cistern water showing concentric acoustic ripples illuminated by a warm amber beam against ancient carved stone arches, realistic volumetric mist',
        renderTier: 'animated_still',
        estimatedCredits: 0,
        previewImageUrl: '/src/assets/images/pilot_scene_02_tunnel_1795338295922.jpg',
      },
      {
        sceneNumber: 6,
        startSec: 68,
        endSec: 82,
        location: 'Akustik Kontrol İstasyonu — Spektrum Analizi',
        cameraAngle: 'Ekran detayı ve Defne’nin yüzüne kesme',
        lighting: 'Karanlık istasyonda monitör yansıması',
        action: 'Defne ses dalgasını ters çevirerek spektrum filtresinden geçirir; ekranda düzenli geometrik bloklar belirir.',
        narrationTr:
          'Kaydı spektrum analizine soktuğumda kanım dondu. Bu rastgele bir doğa olayı değildi. Frekans aralıkları, su basıncıyla çalışan devasa bir akustik odanın imzasını taşıyordu.',
        speaker: 'Defne Kaya',
        emotion: 'Şaşkınlık ve keşif anı',
        sfx: 'Klavye tuşları, dijital filtre temizleme sesi, netleşen rezonans tonu',
        musicCue: 'Keskin ve temiz elektronik nabız',
        visualPromptEn:
          'Extreme close-up of acoustic engineer Defne eyes reflecting glowing amber sonar chart, dramatic dark control station, realistic human tension, 35mm cinema lens',
        renderTier: 'comfy_local',
        estimatedCredits: 0,
        previewImageUrl: '/src/assets/images/pilot_scene_03_signal_1795338296364.jpg',
      },
      {
        sceneNumber: 7,
        startSec: 82,
        endSec: 96,
        location: 'Boğaz Kıyısı — Sisli Gece',
        cameraAngle: 'Geniş drone benzeri yavaş yükselme',
        lighting: 'Sisli Boğaz ışıkları, soğuk mavi-kehribar kontrastı',
        action: 'Boğaz’ın karanlık suları üzerinde uzak şehir ışıkları titrerken kamera suyun karanlığına doğru eğilir.',
        narrationTr:
          'Peki bin beş yüz yıl önce bu şehrin altına neden böyle bir oda inşa edildi? Bir su deposu mu, yoksa akıntı değiştiğinde şehri uyaran antik bir erken uyarı sistemi mi?',
        speaker: 'Kerem Aras',
        emotion: 'Sorgulayıcı ve sinematik',
        sfx: 'Gece dalgaları, hafif rüzgâr uğultusu',
        musicCue: 'Epik ama sade yaylı akorları',
        visualPromptEn:
          'Atmospheric wide shot of foggy Bosphorus strait at night with distant warm Istanbul city lights reflecting on dark water, cinematic thriller color grade, 35mm film',
        renderTier: 'animated_still',
        estimatedCredits: 0,
        previewImageUrl: '/src/assets/images/pilot_scene_01_istanbul_1795338296168.jpg',
      },
      {
        sceneNumber: 8,
        startSec: 96,
        endSec: 110,
        location: 'Sarnıç Kapalı Geçit Kapısı',
        cameraAngle: 'Orta plan, fener ışığıyla taş kapıyı tarama',
        lighting: 'Koyu gölgeler içinde sıcak taş dokusu',
        action: 'Defne kayıt cihazını taş kapıya yaklaştırır; sinyal seviyesi maksimuma çıkar ve iç taraftan tok bir yankı gelir.',
        narrationTr:
          'Kayıt cihazını örülü taş duvara yasladığım anda ibre sona dayandı. Sinyal artık yalnızca on yedi saniyede bir değil... bizim adımlarımıza cevap veriyordu.',
        speaker: 'Defne Kaya',
        emotion: 'Yüksek gerilim doruk noktası',
        sfx: 'Yükselen sonar bip sesi, taşın içinden gelen derin yankı',
        musicCue: 'Kısa sessizlik öncesi yükselen sinematik kreşendo',
        visualPromptEn:
          'Medium shot inside ancient wet stone tunnel beneath Istanbul, warm inspection lantern revealing hidden sealed stone arch, dense atmospheric fog, hyper-realistic cinema lighting',
        renderTier: 'flow_hero',
        estimatedCredits: 10,
        previewImageUrl: '/src/assets/images/pilot_scene_02_tunnel_1795338295922.jpg',
      },
      {
        sceneNumber: 9,
        startSec: 110,
        endSec: 124,
        location: 'Kontrol İstasyonu — Final Kaydı',
        cameraAngle: 'Yavaş yakınlaşma portre',
        lighting: 'Sıcak monitör ışığı ve karanlık arka plan',
        action: 'Defne monitöre bakarken ikinci bir sinyal kanalı daha açılır; ekranda tarih damgası 3 yıl önceki kayıp kayıtla eşleşir.',
        narrationTr:
          'Ve ekranda beliren ikinci frekans, üç yıl önce kaybolan hocamın son ses kaydıyla birebir aynıydı. Boğaz’ın altında hâlâ çalışan bir şey var.',
        speaker: 'Defne Kaya',
        emotion: 'Çarpıcı final vurgusu',
        sfx: 'Keskin veri eşleşme sesi, ardından derin sessizlik',
        musicCue: 'Tek bir düşük piyano notası',
        visualPromptEn:
          'Dramatic slow zoom-in on Turkish woman acoustic engineer Defne in dark monitoring room, subtle shock on her face as warm amber light illuminates her profile, 35mm cinema still',
        renderTier: 'comfy_local',
        estimatedCredits: 0,
        previewImageUrl: '/src/assets/images/pilot_scene_03_signal_1795338296364.jpg',
      },
      {
        sceneNumber: 10,
        startSec: 124,
        endSec: 136,
        location: 'Kapanış Karesi — Boğaz Silüeti',
        cameraAngle: 'Sabit geniş sinematik kadraj, hafif sis akışı',
        lighting: 'Gece mavisi ve uzaktan altın ışıklar',
        action: 'Sis Boğaz’ın üzerinden yavaşça süzülür; ekranda sade bölüm kapanışı belirir.',
        narrationTr:
          'İkinci bölümde kapalı geçidin ardına iniyoruz. Sence bu sinyalin kaynağı ne? Yorumlarda tahminini yaz, serinin devamı için takipte kal.',
        speaker: 'Defne Kaya',
        emotion: 'Etkileşim daveti, sakin kapanış',
        sfx: 'Uzak su sesi ve hafif kapanış yankısı',
        musicCue: 'Yavaşça sönen çello kapanışı',
        visualPromptEn:
          'Cinematic closing frame of Istanbul Bosphorus at dusk in soft fog, dark calm water and distant warm city glow, balanced headroom for minimal Turkish end-card typography',
        renderTier: 'animated_still',
        estimatedCredits: 0,
        previewImageUrl: '/src/assets/images/pilot_scene_01_istanbul_1795338296168.jpg',
      },
    ];

    const pilotDraft: VideoProject = {
      id: 'vid_pilot_001',
      idempotencyHash: crypto
        .createHash('sha256')
        .update('Son Sinyal: Boğazın Altındaki Şehir::1')
        .digest('hex')
        .slice(0, 16),
      seriesName: 'Son Sinyal: Boğazın Altındaki Şehir',
      episodeNumber: 1,
      title: 'Boğazın 40 Metre Altından Gelen Sinyal — Bölüm 1',
      category: 'Sinematik Kısa Dizi',
      targetDurationSec: 135,
      actualDurationSec: 136,
      aspectRatio: '9:16',
      isFictional: true,
      factSources: ['Özgün kurgu bilim kurgu-gizem kısa dizisi (gerçek haber değildir, yapay zekâ destekli kurgu etiketi aktiftir).'],
      status: 'yayina_hazir',
      pipelineStep: 9,
      estimatedFlowCredits: 30,
      estimatedUsdCost: 0.0,
      coverImageUrl: '/src/assets/images/pilot_scene_01_istanbul_1795338296168.jpg',
      characterIds: ['char_defne_kaya', 'char_kerem_aras'],
      synopsis:
        'Akustik mühendisi Defne Kaya, her gece 03:17’de İstanbul Boğazı tabanından yükselen 17 saniyelik kusursuz bir akustik sinyali tespit eder. Deniz arkeoloğu Kerem Aras ile birlikte haritalardan silinmiş Bizans sarnıcının altına indiklerinde, sinyalin adımlarına tepki verdiğini keşfederler.',
      scenes: pilotScenes,
      srtContent: buildSrtFromScenes(pilotScenes),
      platformCopies: {
        youtube: {
          title: 'Boğazın 40 Metre Altından Gelen Sinyal | Son Sinyal Bölüm 1',
          description:
            'Her gece 03:17’de İstanbul Boğazı’nın derinliklerinden gelen gizemli akustik sinyal... Akustik mühendisi Defne Kaya ve deniz arkeoloğu Kerem Aras haritalardan silinmiş geçidin peşinde.\n\nNot: Bu içerik özgün bir kurgu hikâyedir ve yapay zekâ görsel/ses araçlarıyla üretilmiştir.',
          hashtags: ['#SonSinyal', '#KısaDizi', '#Gizem', '#İstanbul', '#BilimKurgu', '#Shorts'],
          formatTarget: 'YouTube Shorts (9:16 • 2 dk 16 sn)',
          aiDisclosureLabel: true,
        },
        instagram: {
          title: 'Boğazın Altındaki Gizemli Sinyal — Bölüm 1',
          description:
            'Her gece 03:17’de tekrarlanan 17 saniyelik frekansın sırrı ne? Son Sinyal 1. Bölüm yayında. Devam bölümü için kaydetmeyi unutma.\n(Kurgu dizi • Yapay zekâ destekli prodüksiyon)',
          hashtags: ['#SonSinyal', '#ReelsTürkiye', '#SinematikKısaFilm', '#GizemHikayesi', '#İstanbul'],
          formatTarget: 'Instagram Reels (9:16 • 1080×1920 H.264)',
          aiDisclosureLabel: true,
        },
        tiktok: {
          title: 'İstanbul Boğazı’nın 40 metre altından her gece 03:17’de gelen sinyal... (Bölüm 1)',
          description:
            'Sence kapalı geçidin ardında ne var? Tahminini yoruma yaz, 2. bölüm yarın 20:00’de. #SonSinyal #Gizem #KısaDizi #BilimKurgu',
          hashtags: ['#SonSinyal', '#Gizem', '#KısaDizi', '#BilimKurgu', '#Keşfet'],
          formatTarget: 'TikTok Dikey Video (9:16 • is_aigc=true)',
          aiDisclosureLabel: true,
        },
      },
      qcChecks: [],
      qcPassed: true,
      createdAt: now,
      updatedAt: now,
    };

    pilotDraft.qcChecks = evaluateQualityChecks(pilotDraft);
    pilotDraft.qcPassed = pilotDraft.qcChecks.every((c) => c.passed);

    db.prepare(
      'INSERT INTO videos (id, idempotency_hash, title, category, status, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      pilotDraft.id,
      pilotDraft.idempotencyHash,
      pilotDraft.title,
      pilotDraft.category,
      pilotDraft.status,
      JSON.stringify(pilotDraft),
      now,
      now
    );
  }

  // Idempotent seed for Viral Cinematic Image-Story Pilot (Hamam Böceği Formatı) + Kâzım Bey
  const hasKazim = db.prepare('SELECT id FROM characters WHERE id = ?').get('char_kazim_bocek');
  if (!hasKazim) {
    const kazim: CharacterProfile = {
      id: 'char_kazim_bocek',
      name: 'Kâzım Bey (Mutfak Filozofu)',
      seriesName: 'Gece 03:00 Mutfak Konseyi',
      role: 'Karizmatik İnsansı Hamam Böceği',
      age: 42,
      appearancePromptEn:
        'Charismatic photorealistic humanoid cockroach wearing a tailored miniature vintage charcoal trench coat and dark waistcoat, glossy chitin shell catching warm Rembrandt lamp light, deadpan serious mafia-movie expression, Leica 35mm macro cinema lens',
      wardrobeFixed: 'Özel dikim minyatür antrasit trençkot, yelek ve ince yaka detayı',
      voiceName: 'Fenrir',
      voiceStyleTr: 'Ağırbaşlı, ciddi sinema mafyası / derin filozof tonu (absürt kontrast)',
      backstoryTr:
        'İstanbul’da 5 katlı eski bir apartmanın mutfak süpürgeliğinde yaşayan, insan ekonomisini ve ev kiralarını gece 03:00’te çay eşliğinde analiz eden bilge hamam böceği.',
      relationshipsTr: 'Ev sahibi insanla sessiz bir ateşkes anlaşması var; gece ışığı açılınca diplomasi bozuluyor.',
      portraitUrl: '/src/assets/images/char_kazim_bocek_1795339800578.jpg',
      createdAt: now,
    };
    db.prepare(
      'INSERT OR IGNORE INTO characters (id, name, series_name, payload, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(kazim.id, kazim.name, kazim.seriesName, JSON.stringify(kazim), now);
  }

  const hasViralRoach = db.prepare('SELECT id FROM videos WHERE id = ?').get('vid_viral_roach_001');
  if (!videoSamplesInitialized && !hasViralRoach) {
    const roachScenes: SceneItem[] = [
      {
        sceneNumber: 1,
        startSec: 0,
        endSec: 12,
        location: 'İstanbul Apartman Mutfağı — Saat 03:00',
        cameraAngle: 'Yavaş Ken Burns yakınlaşma (%12 zoom-in), 35mm sinema karesi',
        lighting: 'Sıcak masa lambası, koyu ahşap gölgeleri, çay buharında kehribar parıltı',
        action: 'Kâzım Bey trençkotuyla ahşap masada ince belli çayın yanında ciddi biçimde oturur.',
        narrationTr:
          'Saat gecenin üçü. Sen su içmeye indiğinde beni masada görünce çığlık atıyorsun... Oysa ben bu evin kirasını senden daha çok düşünüyorum.',
        speaker: 'Kâzım Bey (Mutfak Filozofu)',
        emotion: 'Ağırbaşlı, karanlık sinema açılışı (absürt kontrast)',
        sfx: 'Derin sub-bass darbesi, gece saati tıkırtısı, hafif çay kaşığı sesi',
        musicCue: 'Baba filmi tarzı ağır, dramatik keman ve piyano (-16 dB)',
        visualPromptEn:
          'Photorealistic cinematic film still of charismatic humanoid cockroach wearing tailored miniature vintage charcoal trench coat sitting at dark wooden Istanbul kitchen table at 3 AM beside steaming Turkish tea glass, warm amber lamp light, 35mm anamorphic --ar 9:16',
        renderTier: 'flow_hero',
        estimatedCredits: 10,
        previewImageUrl: '/src/assets/images/roach_scene_01_kitchen_1795339798679.jpg',
      },
      {
        sceneNumber: 2,
        startSec: 12,
        endSec: 25,
        location: 'Mutfak Tezgâhı — Rembrandt Işığı',
        cameraAngle: 'Makro yakın plan, yavaş sağa yatay kaydırma (pan right)',
        lighting: 'Yandan keskin kehribar ışık, havada uçuşan toz zerreleri',
        action: 'Kâzım Bey minik bir ekmek kırıntısını mücevher inceler gibi ışığa tutar.',
        narrationTr:
          'Şu küçücük ekmek kırıntısına bak. Senin gözünde çöp. Bizim konseyde buna “üç günlük makroekonomik rezerv” derler.',
        speaker: 'Kâzım Bey (Mutfak Filozofu)',
        emotion: 'Ciddi, bilge ve hafif sitemkâr',
        sfx: 'Yumuşak geçiş whoosh, hafif çıtırtı',
        musicCue: 'Dramatik çello melodisi devam',
        visualPromptEn:
          'Dramatic cinematic close-up still of humanoid cockroach in miniature charcoal trench coat holding glowing bread crumb like a precious diamond on dark kitchen counter, Rembrandt side lighting, dust motes, 35mm film --ar 9:16',
        renderTier: 'animated_still',
        estimatedCredits: 0,
        previewImageUrl: '/src/assets/images/roach_scene_02_monologue_1795339798247.jpg',
      },
      {
        sceneNumber: 3,
        startSec: 25,
        endSec: 38,
        location: 'Süpürgelik Hattı — Gece Nöbeti',
        cameraAngle: 'Alçak açı yavaş geri çekilme (zoom-out %10)',
        lighting: 'Pencereden sızan soğuk ay ışığı ve sıcak mutfak kontrasti',
        action: 'Kâzım Bey ceviz süpürgeliğin önünde kollarını kavuşturmuş kameraya bakar.',
        narrationTr:
          'Geçen ay ev sahibi kiraya yüzde altmış zam yaptı, bütün gece uyuyamadın. Peki o gece buzdolabının arkasında kimin stresini dinledim? Yine benim.',
        speaker: 'Kâzım Bey (Mutfak Filozofu)',
        emotion: 'Samimi dertleşme ama sinematik ciddiyet',
        sfx: 'Buzdolabı motoru uğultusu, hafif saat tıkırtısı',
        musicCue: 'Hafif hüzünlü piyano akorları',
        visualPromptEn:
          'Documentary cinema still of humanoid cockroach in charcoal waistcoat and trench coat standing solemnly beside dark walnut kitchen baseboard, warm side light, Leica 35mm realism --ar 9:16',
        renderTier: 'animated_still',
        estimatedCredits: 0,
        previewImageUrl: '/src/assets/images/char_kazim_bocek_1795339800578.jpg',
      },
      {
        sceneNumber: 4,
        startSec: 38,
        endSec: 52,
        location: 'Mutfak Kapısı — Işık Anahtarı Krizi',
        cameraAngle: 'Dramatik yer seviyesi makro çekim, ani odak sarsıntısı',
        lighting: 'Kapı aralığından patlayan sıcak ışık ve dev insan eli gölgesi',
        action: 'Kapı aralanır, dev bir insan elinin gölgesi tezgâha düşer; Kâzım Bey kıpırdamadan yukarı bakar.',
        narrationTr:
          'Ama diplomatik ilişkilerimizin tek bir kırmızı çizgisi var: Mutfak ışığını haber vermeden açmak. O an terlik havaya kalktığında yüz milyon yıllık evrim devreye girer.',
        speaker: 'Kâzım Bey (Mutfak Filozofu)',
        emotion: 'Yüksek gerilim aksiyon fragmanı tonu',
        sfx: 'Elektrik düğmesi klik sesi, sert sinematik boom, nefes tutma',
        musicCue: 'Gerilimli yaylı kreşendo',
        visualPromptEn:
          'High-tension cinematic macro low-angle still on dark kitchen counter, humanoid cockroach in miniature trench coat looking up calmly while massive shadow of human hand looms in warm backlit doorway, teal and amber blockbuster grading --ar 9:16',
        renderTier: 'animated_still',
        estimatedCredits: 0,
        previewImageUrl: '/src/assets/images/roach_scene_03_escape_1795339798443.jpg',
      },
      {
        sceneNumber: 5,
        startSec: 52,
        endSec: 66,
        location: 'Mutfak Masası — Ateşkes Masası',
        cameraAngle: 'Orta boy yavaş yakınlaşma',
        lighting: 'Sıcak masa lambası ve koyu arka plan',
        action: 'Kâzım Bey çay bardağının yanına geri oturur, sakin bir duruş sergiler.',
        narrationTr:
          'Bize “davetsiz misafir” diyorsun. Arkadaşım, bu bina yapılırken benim büyük dedem harcın içinde şantiye şefiydi. Biz burada kiracı değil, kadim komşuyuz.',
        speaker: 'Kâzım Bey (Mutfak Filozofu)',
        emotion: 'Vakurlu ve ironik mizah',
        sfx: 'Hafif porselen fincan tıkırtısı, yumuşak whoosh',
        musicCue: 'Ağırbaşlı sinematik gitar ve yaylılar',
        visualPromptEn:
          'Photorealistic cinematic still of wise humanoid cockroach in charcoal trench coat sitting at wooden kitchen table beside Turkish tea glass, composed ironic dignity, moody warm amber lighting, 35mm --ar 9:16',
        renderTier: 'animated_still',
        estimatedCredits: 0,
        previewImageUrl: '/src/assets/images/roach_scene_01_kitchen_1795339798679.jpg',
      },
      {
        sceneNumber: 6,
        startSec: 66,
        endSec: 80,
        location: 'Tezgâh — Kırıntı Ekonomisi',
        cameraAngle: 'Yakın plan kırıntıdan gözlere doğru yumuşak dikey kaydırma',
        lighting: 'Altın sarısı nokta ışık',
        action: 'Kâzım Bey elindeki ekmek kırıntısını tezgâhın kenarına özenle bırakır.',
        narrationTr:
          'Üstelik dikkat et: Ne zaman diyete başlasan mutfakta sıfır kırıntı kalıyor. Senin iraden güçlendikçe bizim mahallede resesyon başlıyor.',
        speaker: 'Kâzım Bey (Mutfak Filozofu)',
        emotion: 'Kuru mizah, ciddi ses tonu',
        sfx: 'Hafif komik dramatik yaylı pizzicato, tıkırtı',
        musicCue: 'Minimal gerilim-komedi ritmi',
        visualPromptEn:
          'Close-up cinematic still of humanoid cockroach in vintage charcoal coat inspecting a glowing bread crumb under dramatic amber beam, deadpan philosophical expression, 35mm macro --ar 9:16',
        renderTier: 'animated_still',
        estimatedCredits: 0,
        previewImageUrl: '/src/assets/images/roach_scene_02_monologue_1795339798247.jpg',
      },
      {
        sceneNumber: 7,
        startSec: 80,
        endSec: 95,
        location: 'Mutfak Kapısı — Gölge Çekiliyor',
        cameraAngle: 'Geniş makro kadraj, yavaş yukarı eğim',
        lighting: 'Işık kapanıp tekrar gece mavisine döner',
        action: 'İnsan gölgesi kapıdan çekilir; mutfak yeniden sessizliğe gömülür.',
        narrationTr:
          'Bak, şimdi ışığı kapattın ve uykuna döndün. Aferin. Barış antlaşması bir gece daha uzatıldı. Yarın sabah o kahve fincanının yanına bir susam bırakırsan vergimiz ödenmiş sayılır.',
        speaker: 'Kâzım Bey (Mutfak Filozofu)',
        emotion: 'Rahatlamış ve karizmatik',
        sfx: 'Işık kapanma tık sesi, uzak kapı kapanışı',
        musicCue: 'Sakinleşen lo-fi sinematik piyano',
        visualPromptEn:
          'Moody macro cinematic still of humanoid cockroach in trench coat standing victorious yet calm on quiet dark kitchen counter as doorway light fades to deep slate night --ar 9:16',
        renderTier: 'animated_still',
        estimatedCredits: 0,
        previewImageUrl: '/src/assets/images/roach_scene_03_escape_1795339798443.jpg',
      },
      {
        sceneNumber: 8,
        startSec: 95,
        endSec: 110,
        location: 'Süpürgelik — Gece Öğüdü',
        cameraAngle: 'Portre yakınlaşma (%15 slow zoom)',
        lighting: 'Sıcak Rembrandt yan ışığı',
        action: 'Kâzım Bey doğrudan izleyiciye bakarak son öğüdünü verir.',
        narrationTr:
          'Hayatta panik yapma insan. Dinozorlar gitti, imparatorluklar yıkıldı... Biz hâlâ tezgâhın kenarında çayımızı içiyoruz. Sırrımız ne biliyor musun? Küçük şeylerle yetinip karanlıkta sabretmek.',
        speaker: 'Kâzım Bey (Mutfak Filozofu)',
        emotion: 'Derin felsefi final',
        sfx: 'Derin sinematik nefes, düşük bas yankısı',
        musicCue: 'Epik ama sade keman final akoru',
        visualPromptEn:
          'Cinematic portrait still of charismatic humanoid cockroach Kazim in charcoal waistcoat looking straight into lens with wise calm eyes, warm Rembrandt lighting, 35mm lens --ar 9:16',
        renderTier: 'animated_still',
        estimatedCredits: 0,
        previewImageUrl: '/src/assets/images/char_kazim_bocek_1795339800578.jpg',
      },
      {
        sceneNumber: 9,
        startSec: 110,
        endSec: 124,
        location: 'Mutfak Masası — Kapanış & Etkileşim',
        cameraAngle: 'Sabit sinematik kadraj, hafif buhar hissi',
        lighting: 'Loş kehribar masa lambası',
        action: 'Kâzım Bey çay bardağının yanında bekler; ekranda 2. bölüm sorusu belirir.',
        narrationTr:
          'Peki senin evdeki gizli komşun mutfaktan ne isterdi? Yorumlara yaz. İkinci bölümde Kâzım Bey elektrik süpürgesine karşı savunma planını açıklıyor.',
        speaker: 'Kâzım Bey (Mutfak Filozofu)',
        emotion: 'Merak uyandıran kapanış çağrısı',
        sfx: 'Kısa kapanış zili, çay bardağı sesi',
        musicCue: 'Yavaşça sönen piyano notası',
        visualPromptEn:
          'Closing cinematic still of humanoid cockroach in trench coat sitting beside steaming glass of Turkish tea on dark Istanbul kitchen table, calm dusk atmosphere, clean composition for Turkish captions --ar 9:16',
        renderTier: 'animated_still',
        estimatedCredits: 0,
        previewImageUrl: '/src/assets/images/roach_scene_01_kitchen_1795339798679.jpg',
      },
    ];

    const viralRoach: VideoProject = {
      id: 'vid_viral_roach_001',
      idempotencyHash: crypto
        .createHash('sha256')
        .update('Gece 03:00 Mutfak Konseyi::1')
        .digest('hex')
        .slice(0, 16),
      seriesName: 'Gece 03:00 Mutfak Konseyi',
      episodeNumber: 1,
      title: 'Kâzım Bey’in Gece 03:00 Kira ve Kırıntı İsyanı — Bölüm 1',
      category: 'Viral Absürt Sinema (Hamam Böceği vb.)',
      targetDurationSec: 124,
      actualDurationSec: 124,
      aspectRatio: '9:16',
      visualStyleMode: 'cinematic_still_motion',
      isFictional: true,
      factSources: ['Özgün absürt sinematik kurgu (Sinematik Görsel Hikâye + Ken Burns + Foley SFX formatı; yapay zekâ içerik etiketi aktiftir).'],
      status: 'yayina_hazir',
      pipelineStep: 9,
      estimatedFlowCredits: 10,
      estimatedUsdCost: 0.0,
      coverImageUrl: '/src/assets/images/roach_scene_01_kitchen_1795339798679.jpg',
      characterIds: ['char_kazim_bocek'],
      synopsis:
        'Viral sinematik görsel hikâye formatında (9 sahne yüksek kontrastlı 35mm kare + Ken Burns hareketi + Foley ses efektleri + yalnızca 1 açılış Flow kancası = 10 kredi): Gece 03:00’te İstanbul’da bir mutfak masasında çayını yudumlayan trençkotlu hamam böceği Kâzım Bey, ev kiraları, kırıntı ekonomisi ve ani mutfak ışığı krizi üzerine ciddi bir sinema monoloğu yapar.',
      scenes: roachScenes,
      srtContent: buildSrtFromScenes(roachScenes),
      platformCopies: {
        youtube: {
          title: 'Gece 03:00’te Mutfakta Çay İçen Hamam Böceği: Kâzım Bey’in Kira İsyanı (Bölüm 1)',
          description:
            'Gece su içmeye indiğinizde masada oturan Kâzım Bey’in size söyleyecekleri var... Sinematik görsel hikâye serisi 1. Bölüm.\n\nNot: Özgün mizahi kurgudur; yapay zekâ görsel ve ses araçlarıyla üretilmiştir.',
          hashtags: ['#KâzımBey', '#MutfakKonseyi', '#HamamBöceği', '#YapayZekaHikaye', '#Shorts', '#SinematikKomedi'],
          formatTarget: 'YouTube Shorts (9:16 • Sinematik Görsel Hikâye • 2 dk 04 sn)',
          aiDisclosureLabel: true,
        },
        instagram: {
          title: 'Gece 03:00’te Mutfak Masasında Kira Pazarlığı — Kâzım Bey Bölüm 1',
          description:
            'Sen diyete girince bizim mahallede resesyon başlıyor... Kâzım Bey 1. Bölüm yayında. 2. bölümde elektrik süpürgesi savunma planı geliyor, kaydetmeyi unutma. (YZ destekli kurgu)',
          hashtags: ['#MutfakKonseyi', '#ReelsTürkiye', '#YapayZekaVideo', '#AbsürtSinema', '#Komedi'],
          formatTarget: 'Instagram Reels (9:16 • Ken Burns + Foley SFX)',
          aiDisclosureLabel: true,
        },
        tiktok: {
          title: 'Saat 03:00’te mutfakta çay içen Kâzım Bey’in kira ve susam vergisi açıklaması (Bölüm 1)',
          description:
            'Senin evdeki gizli komşun mutfaktan ne isterdi? Yoruma yaz, 2. bölüm yarın 20:00’de. #KâzımBey #HamamBöceği #YapayZeka #SinematikHikaye #TikTokTürkiye',
          hashtags: ['#KâzımBey', '#HamamBöceği', '#YapayZeka', '#SinematikHikaye', '#Keşfet'],
          formatTarget: 'TikTok Dikey Video (9:16 • is_aigc=true)',
          aiDisclosureLabel: true,
        },
      },
      qcChecks: [],
      qcPassed: true,
      createdAt: now,
      updatedAt: now,
    };

    viralRoach.qcChecks = evaluateQualityChecks(viralRoach);
    viralRoach.qcPassed = viralRoach.qcChecks.every((c) => c.passed);

    db.prepare(
      'INSERT OR IGNORE INTO videos (id, idempotency_hash, title, category, status, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      viralRoach.id,
      viralRoach.idempotencyHash,
      viralRoach.title,
      viralRoach.category,
      viralRoach.status,
      JSON.stringify(viralRoach),
      now,
      now
    );
  }

  db.prepare("INSERT OR IGNORE INTO app_meta (key, value) VALUES ('video_samples_initialized', '1')").run();

  const socialCount = (db.prepare('SELECT COUNT(*) as c FROM social_accounts').get() as { c: number }).c;
  if (socialCount === 0) {
    const accounts: SocialAccount[] = [
      {
        platform: 'youtube',
        displayName: 'YouTube Shorts & Normal Kanal',
        accountType: 'Google OAuth 2.0 / YouTube Data API v3',
        oauthStatus: 'not_configured',
        apiName: 'YouTube Data API v3 (Resumable Upload)',
        requiredScopes: ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly'],
        publishPolicyNote:
          '3 dakikaya kadar dikey (9:16) videolar Shorts olarak, 3 dakikadan uzun bölümler otomatik olarak 16:9 normal YouTube videosu olarak planlanır. Sentetik içerik bildirimi zorunludur.',
        lastCheckedAt: now,
      },
      {
        platform: 'instagram',
        displayName: 'Instagram Reels Profesyonel Hesap',
        accountType: 'Instagram Business / Creator + Meta Sayfası',
        oauthStatus: 'not_configured',
        apiName: 'Meta Graph API (Asenkron Reels Konteyner)',
        requiredScopes: ['instagram_business_basic', 'instagram_business_content_publish'],
        publishPolicyNote:
          'Kişisel hesaplar desteklenmez. Herkese açık HTTPS video URL’si ile konteyner oluşturulur, durum FINISHED olana kadar sorgulanır, ardından media_publish çağrılır (is_ai_generated=true).',
        lastCheckedAt: now,
      },
      {
        platform: 'tiktok',
        displayName: 'TikTok İçerik Yayın Hesabı',
        accountType: 'TikTok Content Posting API',
        oauthStatus: 'draft_only',
        apiName: 'TikTok Content Posting API v2 (Direct Post / Inbox)',
        requiredScopes: ['video.upload', 'video.publish'],
        publishPolicyNote:
          'TikTok geliştirici uygulama denetimi tamamlanana kadar Direct Post yalnızca gizli (SELF_ONLY) çalışır. Denetim öncesi güvenli yöntem: Taslak Kutusu (Inbox Upload) + manuel onay ve is_aigc=true.',
        lastCheckedAt: now,
      },
    ];
    const insertAcc = db.prepare(
      'INSERT INTO social_accounts (platform, payload, updated_at) VALUES (?, ?, ?)'
    );
    for (const acc of accounts) {
      insertAcc.run(acc.platform, JSON.stringify(acc), now);
    }
  }

  const logCount = (db.prepare('SELECT COUNT(*) as c FROM publish_logs').get() as { c: number }).c;
  if (logCount === 0) {
    const initialLogs: PublishRecord[] = [
      {
        id: 'pub_pilot_yt',
        videoId: 'vid_pilot_001',
        videoTitle: 'Boğazın 40 Metre Altından Gelen Sinyal — Bölüm 1',
        platform: 'youtube',
        format: 'YouTube Shorts (9:16)',
        scheduledFor: '12:00 TSİ',
        status: 'onay_bekliyor',
        idempotencyKey: 'vid_pilot_001::youtube::v1',
        retryCount: 0,
        verificationNote: 'Kalite kontrol 10/10 geçti. YouTube OAuth yetkilendirmesi sonrası yüklenebilir.',
        createdAt: now,
      },
      {
        id: 'pub_pilot_ig',
        videoId: 'vid_pilot_001',
        videoTitle: 'Boğazın 40 Metre Altından Gelen Sinyal — Bölüm 1',
        platform: 'instagram',
        format: 'Instagram Reels (9:16)',
        scheduledFor: '12:00 TSİ',
        status: 'onay_bekliyor',
        idempotencyKey: 'vid_pilot_001::instagram::v1',
        retryCount: 0,
        verificationNote: 'Meta Business API izni ve HTTPS medya konteyner URL’si bekleniyor.',
        createdAt: now,
      },
      {
        id: 'pub_pilot_tt',
        videoId: 'vid_pilot_001',
        videoTitle: 'Boğazın 40 Metre Altından Gelen Sinyal — Bölüm 1',
        platform: 'tiktok',
        format: 'TikTok Taslak Kutusu (is_aigc=true)',
        scheduledFor: '12:00 TSİ',
        status: 'onay_bekliyor',
        idempotencyKey: 'vid_pilot_001::tiktok::v1',
        retryCount: 0,
        verificationNote: 'Uygulama denetimi öncesi güvenli Taslak Yükleme modu aktif.',
        createdAt: now,
      },
    ];
    const insertLog = db.prepare(
      'INSERT INTO publish_logs (id, video_id, platform, idempotency_key, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const log of initialLogs) {
      insertLog.run(log.id, log.videoId, log.platform, log.idempotencyKey, JSON.stringify(log), now);
    }
  }

  const analyticsCount = (db.prepare('SELECT COUNT(*) as c FROM analytics_daily').get() as { c: number }).c;
  if (analyticsCount === 0) {
    const baselineDays: AnalyticsDay[] = [
      { date: '16 Kas', youtubeViews: 1420, instagramViews: 980, tiktokViews: 2340, avgRetentionPct: 58, likes: 312, shares: 44 },
      { date: '17 Kas', youtubeViews: 1890, instagramViews: 1210, tiktokViews: 2890, avgRetentionPct: 62, likes: 425, shares: 61 },
      { date: '18 Kas', youtubeViews: 2150, instagramViews: 1480, tiktokViews: 3420, avgRetentionPct: 65, likes: 518, shares: 79 },
      { date: '19 Kas', youtubeViews: 1760, instagramViews: 1320, tiktokViews: 2610, avgRetentionPct: 59, likes: 388, shares: 52 },
      { date: '20 Kas', youtubeViews: 2840, instagramViews: 1960, tiktokViews: 4510, avgRetentionPct: 69, likes: 742, shares: 118 },
      { date: '21 Kas', youtubeViews: 3290, instagramViews: 2340, tiktokViews: 5180, avgRetentionPct: 71, likes: 894, shares: 146 },
      { date: '22 Kas', youtubeViews: 3680, instagramViews: 2590, tiktokViews: 5720, avgRetentionPct: 73, likes: 1020, shares: 169 },
    ];
    const insertDay = db.prepare('INSERT INTO analytics_daily (date, payload) VALUES (?, ?)');
    for (const d of baselineDays) {
      insertDay.run(d.date, JSON.stringify(d));
    }
  }
}

seedDatabase();

function readVideo(payload: string): VideoProject {
  const video = JSON.parse(payload) as VideoProject;
  if (video.id === 'vid_pilot_001' || video.id === 'vid_viral_roach_001') return video;
  const isDemo = (url?: string) =>
    Boolean(url && /^\/src\/assets\/images\/(pilot_scene_|roach_scene_)/.test(url));
  return {
    ...video,
    coverImageUrl: isDemo(video.coverImageUrl) ? '' : video.coverImageUrl,
    scenes: video.scenes.map((scene) => isDemo(scene.previewImageUrl)
      ? { ...scene, previewImageUrl: undefined } : scene),
  };
}

export const studioDb = {
  getMeta(key: string): string | null {
    const row = db.prepare('SELECT value FROM app_meta WHERE key = ?').get(key) as { value: string } | undefined;
    return row ? row.value : null;
  },

  setMeta(key: string, value: string): void {
    db.prepare(
      'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    ).run(key, value);
  },

  setMetaIfAbsent(key: string, value: string): boolean {
    const res = db
      .prepare('INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?)')
      .run(key, value);
    return res.changes > 0;
  },

  getSettings(): AutomationSettings {
    const row = db.prepare('SELECT payload FROM settings WHERE id = 1').get() as { payload: string };
    const parsed = JSON.parse(row.payload) as Partial<AutomationSettings>;
    const safeQuality =
      parsed.videoOutputQuality === 'draft' ||
      parsed.videoOutputQuality === 'hd' ||
      parsed.videoOutputQuality === '4k'
        ? parsed.videoOutputQuality
        : 'hd';
    return {
      ...(parsed as AutomationSettings),
      cinematicMotion: Boolean(parsed.cinematicMotion),
      videoOutputQuality: safeQuality,
    };
  },

  saveSettings(settings: AutomationSettings): AutomationSettings {
    const now = new Date().toISOString();
    db.prepare('UPDATE settings SET payload = ?, updated_at = ? WHERE id = 1').run(
      JSON.stringify(settings),
      now
    );
    return settings;
  },

  listCharacters(): CharacterProfile[] {
    const rows = db.prepare('SELECT payload FROM characters ORDER BY created_at DESC').all() as { payload: string }[];
    return rows.map((r) => JSON.parse(r.payload) as CharacterProfile);
  },

  upsertCharacter(char: CharacterProfile): CharacterProfile {
    db.prepare(
      `INSERT INTO characters (id, name, series_name, payload, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, series_name = excluded.series_name, payload = excluded.payload`
    ).run(char.id, char.name, char.seriesName, JSON.stringify(char), char.createdAt);
    return char;
  },

  deleteCharacter(id: string): boolean {
    const res = db.prepare('DELETE FROM characters WHERE id = ?').run(id);
    return res.changes > 0;
  },

  listVideos(): VideoProject[] {
    const rows = db.prepare('SELECT payload FROM videos ORDER BY created_at DESC').all() as { payload: string }[];
    return rows.map((r) => {
      const video = readVideo(r.payload);
      const qcChecks = evaluateQualityChecks(video);
      return { ...video, qcChecks, qcPassed: qcChecks.every((check) => check.passed) };
    });
  },

  getVideo(id: string): VideoProject | null {
    const row = db.prepare('SELECT payload FROM videos WHERE id = ?').get(id) as { payload: string } | undefined;
    return row ? readVideo(row.payload) : null;
  },

  findVideoByHash(hash: string): VideoProject | null {
    const row = db.prepare('SELECT payload FROM videos WHERE idempotency_hash = ?').get(hash) as
      | { payload: string }
      | undefined;
    return row ? readVideo(row.payload) : null;
  },

  saveVideo(video: VideoProject): VideoProject {
    const now = new Date().toISOString();
    const updated: VideoProject = { ...video, updatedAt: now };
    db.prepare(
      `INSERT INTO videos (id, idempotency_hash, title, category, status, payload, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title,
         category = excluded.category,
         status = excluded.status,
         payload = excluded.payload,
         updated_at = excluded.updated_at`
    ).run(
      updated.id,
      updated.idempotencyHash,
      updated.title,
      updated.category,
      updated.status,
      JSON.stringify(updated),
      updated.createdAt,
      updated.updatedAt
    );
    return updated;
  },

  saveGeneratedVideo(video: VideoProject, reserveFlowCredits: boolean) {
    db.exec('BEGIN IMMEDIATE');
    try {
      if (video.storyMode === 'series' && this.listVideos().some((episode) =>
        belongsToSeries(episode, video.seriesName) && episode.episodeNumber === video.episodeNumber)) {
        throw new SeriesEpisodeConflict('Bu bölüm numarası kullanıldı. Yeni bölüm için tekrar deneyin.');
      }
      const saved = this.saveVideo(video);
      let settings = this.getSettings();
      if (reserveFlowCredits && saved.estimatedFlowCredits > 0) {
        settings = this.saveSettings({
          ...settings,
          flowCreditBalance: Math.max(0, settings.flowCreditBalance - saved.estimatedFlowCredits),
        });
      }
      db.exec('COMMIT');
      return { video: saved, settings };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  },

  setSceneImage(videoId: string, sceneNumber: number, imageUrl: string): VideoProject | null {
    const video = this.getVideo(videoId);
    if (!video?.scenes.some((scene) => scene.sceneNumber === sceneNumber)) return null;
    return this.saveVideo({
      ...video,
      coverImageUrl: sceneNumber === 1 ? imageUrl : video.coverImageUrl,
      scenes: video.scenes.map((scene) =>
        scene.sceneNumber === sceneNumber ? { ...scene, previewImageUrl: imageUrl } : scene
      ),
    });
  },

  deleteVideo(id: string): boolean {
    const res = db.prepare('DELETE FROM videos WHERE id = ?').run(id);
    return res.changes > 0;
  },

  listSocialAccounts(): SocialAccount[] {
    const rows = db.prepare('SELECT payload FROM social_accounts').all() as { payload: string }[];
    return rows.map((r) => JSON.parse(r.payload) as SocialAccount);
  },

  updateSocialAccount(account: SocialAccount): SocialAccount {
    const now = new Date().toISOString();
    const next = { ...account, lastCheckedAt: now };
    db.prepare('UPDATE social_accounts SET payload = ?, updated_at = ? WHERE platform = ?').run(
      JSON.stringify(next),
      now,
      account.platform
    );
    return next;
  },

  listPublishLogs(): PublishRecord[] {
    const rows = db.prepare('SELECT payload FROM publish_logs ORDER BY created_at DESC').all() as {
      payload: string;
    }[];
    return rows.map((r) => JSON.parse(r.payload) as PublishRecord);
  },

  getPublishLog(id: string): PublishRecord | null {
    const row = db.prepare('SELECT payload FROM publish_logs WHERE id = ?').get(id) as
      { payload: string } | undefined;
    return row ? JSON.parse(row.payload) as PublishRecord : null;
  },

  findPublishByKey(idempotencyKey: string): PublishRecord | null {
    const row = db
      .prepare('SELECT payload FROM publish_logs WHERE idempotency_key = ?')
      .get(idempotencyKey) as { payload: string } | undefined;
    return row ? (JSON.parse(row.payload) as PublishRecord) : null;
  },

  savePublishLog(record: PublishRecord): PublishRecord {
    db.prepare(
      `INSERT INTO publish_logs (id, video_id, platform, idempotency_key, payload, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET payload = excluded.payload`
    ).run(
      record.id,
      record.videoId,
      record.platform,
      record.idempotencyKey,
      JSON.stringify(record),
      record.createdAt
    );
    return record;
  },

  listAnalytics(): AnalyticsDay[] {
    const rows = db.prepare('SELECT payload FROM analytics_daily').all() as { payload: string }[];
    return rows.map((r) => JSON.parse(r.payload) as AnalyticsDay);
  },
};
