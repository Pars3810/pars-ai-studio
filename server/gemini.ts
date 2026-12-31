import { getProviderCredential } from './providerCredentials.ts';
import { getSceneVoiceRole } from '../src/lib/speechCast.ts';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import crypto from 'crypto';
import type {
  CharacterProfile,
  ContentCategory,
  SceneItem,
  TopicSuggestion,
  VideoProject,
} from '../src/types.ts';
import { buildSrtFromScenes, evaluateQualityChecks } from './db.ts';
import { callExternalLlmText, isExternalLlmConfigured } from './providers.ts';

const TEXT_MODEL_CHAIN = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
let primaryModelCooldownUntil = 0;

function isModelOverloadOrTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? err.name : '';
  return (
    name === 'AbortError' ||
    name === 'TimeoutError' ||
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('429') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('fetch failed') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('aborted') ||
    msg.includes('timed out') ||
    msg.includes('JSON')
  );
}

async function runAcrossTextModels<T>(
  runner: (model: (typeof TEXT_MODEL_CHAIN)[number], abortSignal?: AbortSignal) => Promise<T>,
  contextLabel: string
): Promise<T> {
  let lastErr: unknown;
  const modelsToTry =
    Date.now() < primaryModelCooldownUntil
      ? (['gemini-3.1-flash-lite', 'gemini-4-hydrogen'] as const)
      : TEXT_MODEL_CHAIN;

  for (let mIdx = 0; mIdx < modelsToTry.length; mIdx += 1) {
    const model = modelsToTry[mIdx];
    const maxAttempts = mIdx === 0 ? 1 : 2;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const timeoutMs = mIdx === 0 ? 18_000 : 35_000;
      const signal =
        typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(timeoutMs)
          : undefined;
      try {
        return await runner(model, signal);
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const name = err instanceof Error ? err.name : '';
        if (
          model === 'gemini-4-hydrogen' &&
          (name === 'AbortError' ||
            name === 'TimeoutError' ||
            msg.includes('503') ||
            msg.includes('UNAVAILABLE') ||
            msg.includes('high demand') ||
            msg.includes('aborted') ||
            msg.includes('timed out'))
        ) {
          primaryModelCooldownUntil = Date.now() + 3 * 60 * 1000;
        }
        const transient = isModelOverloadOrTransientError(err);
        if (!transient) {
          throw new Error(formatFriendlyGeminiError(err, contextLabel));
        }
        if (attempt + 1 < maxAttempts) {
          await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
        }
      }
    }
  }
  throw new Error(formatFriendlyGeminiError(lastErr, contextLabel));
}

function getClient(apiVersion?: string): GoogleGenAI {
  const apiKey = getProviderCredential('GEMINI_API_KEY');
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY tanımlı değil. Lütfen AI Studio Settings > Secrets panelinden API anahtarınızı doğrulayın.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function suggestVerifiedTopics(
  preferredCategory: string,
  existingTitles: string[]
): Promise<{ topics: TopicSuggestion[]; sources: { title: string; uri: string }[] }> {
  const ai = getClient();

  const prompt = `Sen PARS AI STUDIO'nun baş içerik stratejistisin.
Bugün Türkiye izleyicisi için yüksek tutma (retention) potansiyeline sahip, özgün, kopya olmayan 3 farklı video konusu öner.

Tercih edilen odak kategori: ${preferredCategory || 'Karışık (yüksek performanslı kategoriler)'}
Daha önce üretilen videolar (bunlarla çakışmasın): ${existingTitles.join(' | ') || 'Henüz yok'}

Kurallar:
1. Gerçek bilgi veya güncel gelişme içeren konuları Google Arama ile doğrula; kurgu hikâyeleri gerçek haber gibi sunma.
2. Her konu en az 2 dakikalık (120-160 sn) sinematik anlatıma uygun olsun.
3. Görüntü üretim maliyetini düşük tutmak için kredi tahmini ver (hibrit modda 20-40 Flow kredisi arası).
4. Sadece aşağıdaki geçerli JSON biçiminde yanıt ver (başka açıklama metni veya markdown bloğu ekleme):
[
  {
    "title": "Başlık",
    "category": "Sinematik Kısa Dizi | Gizem ve Gerilim | Bilim Kurgu | Tarih ve Medeniyetler | Teknoloji ve Yapay Zekâ | İlginç Bilimsel Bilgiler | Gizemli Olaylar | Doğa ve Uzay | Özgün Mini Belgesel | Duygusal ve Dramatik Hikâye | Fantastik Hikâye | Eğitici ve Merak Uyandıran",
    "hookTr": "İlk 3 saniyelik güçlü Türkçe açılış cümlesi",
    "seriesPotential": "Devam bölümü potansiyeli açıklaması",
    "originalityNote": "Özgünlük ve telif güvenliği notu",
    "estimatedCredits": 30,
    "isFactBased": true,
    "verificationNote": "Doğrulama durumu veya kurgu beyanı",
    "recommendedDurationMin": 2
  }
]`;

  const response = await runAcrossTextModels(
    (model, abortSignal) =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          abortSignal,
          thinkingConfig: {
            thinkingLevel: model === 'gemini-3.1-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
          },
          tools: [{ googleSearch: {} }],
        },
      }),
    'Konu önerisi'
  );

  const rawText = (response.text ?? '').trim();
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let topics: TopicSuggestion[] = [];
  try {
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed)) {
      topics = parsed as TopicSuggestion[];
    }
  } catch {
    const startIdx = cleaned.indexOf('[');
    const endIdx = cleaned.lastIndexOf(']');
    if (startIdx >= 0 && endIdx > startIdx) {
      topics = JSON.parse(cleaned.slice(startIdx, endIdx + 1)) as TopicSuggestion[];
    } else {
      throw new Error('Konu önerileri JSON biçiminde ayrıştırılamadı. Lütfen tekrar deneyin.');
    }
  }

  const groundingChunks =
    response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const sources: { title: string; uri: string }[] = [];
  for (const chunk of groundingChunks) {
    const web = (chunk as { web?: { title?: string; uri?: string } }).web;
    if (web?.uri) {
      sources.push({
        title: web.title || web.uri,
        uri: web.uri,
      });
    }
  }

  return { topics: topics.slice(0, 3), sources };
}

export interface GenerateProjectInput {
  topic: string;
  category: ContentCategory;
  durationMin: number;
  seriesName?: string;
  episodeNumber?: number;
  storyMode?: VideoProject['storyMode'];
  previousEpisodes?: VideoProject[];
  isFictional: boolean;
  characters: CharacterProfile[];
  productionProfile: 'free_local' | 'google_ai_pro_hybrid' | 'premium_api';
  visualStyleMode?: 'cinematic_video_hybrid' | 'cinematic_still_motion';
  preferredLlmProvider?: string;
}

const dialogueDirection = 'Her sahnede tek bir kişi konuşsun. Karşılıklı diyalog varsa replikleri ayrı sahneler halinde, doğru konuşmacı adıyla ver. speaker alanı kişinin adı, voiceRole alanı female veya male olsun. Aynı kişi tüm sahnelerde aynı adı ve ses rolünü korusun. narrationTr yalnızca o kişinin okunacak sözleri olsun; başka kişinin repliğini, isim etiketini veya sahne yönergesini içine ekleme. "Belki" kelimesini tüm videoda en fazla iki kez kullan ve aynı cümleyi farklı sahnelerde tekrarlama.';

type RawGeneratedScript = {
  title?: string;
  seriesName?: string;
  synopsis?: string;
  factSources?: string[];
  scenes?: Partial<SceneItem>[];
  platformCopies?: {
    youtube?: { title?: string; description?: string; hashtags?: string[] };
    instagram?: { title?: string; description?: string; hashtags?: string[] };
    tiktok?: { title?: string; description?: string; hashtags?: string[] };
  };
};

export async function generateFullVideoProject(
  input: GenerateProjectInput
): Promise<{ project: VideoProject; llmUsed: string }> {
  const targetDurationSec = Math.max(120, Math.round(input.durationMin * 60));
  const aspectRatio: '9:16' | '16:9' = targetDurationSec > 180 ? '16:9' : '9:16';
  const isStillCinema =
    input.visualStyleMode === 'cinematic_still_motion' ||
    input.category === 'Viral Absürt Sinema (Hamam Böceği vb.)';
  const sceneCount = isStillCinema
    ? targetDurationSec <= 180
      ? 12
      : 15
    : targetDurationSec <= 180
      ? 10
      : targetDurationSec <= 360
        ? 12
        : 14;

  const characterContext =
    input.characters.length > 0
      ? input.characters
          .map(
            (c) =>
              `- ${c.name} (${c.role}, ${c.age} yaş): Görünüm [EN]: ${c.appearancePromptEn}. Kıyafet: ${c.wardrobeFixed}. Ses: ${c.voiceName} (${c.voiceStyleTr}). Geçmiş: ${c.backstoryTr}`
          )
          .join('\n')
      : 'Sabit karakter verilmedi; anlatıcı veya sahneye uygun özgün gerçekçi karakter oluştur.';

  const styleDirective = isStillCinema
    ? `ÖZEL VİRAL SİNEMATİK GÖRSEL HİKÂYE FORMATI (Hamam Böceği / Absürt Sinema & Yüksek Tutma Formülü):
- Videolar yüksek kontrastlı, sinematik 35mm fotoğraf karelerinin yavaş Ken Burns (zoom-in / pan / odak geçişi), ritmik Foley ses efektleri (sub-bass boom, whoosh, tıkırtı, fincan sesi) ve güçlü Türkçe seslendirmeyle birleştirilmesiyle hazırlanır.
- Absürt mizah veya çarpıcı hikâye ciddi bir sinema filmi tonuyla (Rembrandt ışığı, derin gölgeler, 35mm anamorfik doku) kontrast oluşturur.
- İlk 3 saniyede kaydırmayı durduran şaşırtıcı bir açılış kancası ve her sahne sonunda izleyiciyi sonraki kareye taşıyan açık merak döngüsü (open loop) kur.
- Kredi Tasarrufu: Yalnızca Sahne 1 (açılış kancası) için isteğe bağlı renderTier = "flow_hero" (estimatedCredits = 10), diğer tüm sahnelerde renderTier = "animated_still" (estimatedCredits = 0) kullan! (Eğer free_local ise tüm sahneler 0 kredi olsun.)`
    : `Kredi Optimizasyon Kuralı:
- Sadece en kritik 2-3 kahraman sahneye renderTier = "flow_hero" (estimatedCredits = 10, Veo 3.1 Lite) ata.
- Diğer hareketli sahnelere renderTier = "comfy_local" (estimatedCredits = 0, yerel Wan2.1/LTX) veya atmosfer geçişlerine "animated_still" (estimatedCredits = 0) ata.
- Eğer üretim profili "free_local" ise tüm sahnelerde estimatedCredits = 0 olsun.`;

  const previous = input.previousEpisodes ?? [];
  const lastEpisode = previous.at(-1);
  const storyDirection = input.storyMode === 'series'
    ? `Format: "${input.seriesName}", Bölüm ${input.episodeNumber}.
Bu bölüme dizinin adını tekrar eden bir başlık yerine olayına özgü bir başlık ver. Başkarakterin somut bir hedefi, karşısına çıkan engel ve sonucu değiştiren bir kararı olsun. Bölümün ana çatışmasına karşılık ver, finalde dizinin ana hikâyesinde tek bir açık soru bırak.
${lastEpisode ? `Önceki bölümler (değişmez geçmiş):\n${previous.map((episode) =>
      `Bölüm ${episode.episodeNumber}: "${episode.title}" — ${episode.synopsis.slice(0, 420)}`).join('\n')}
Son bölümün kapanışı: ${lastEpisode.scenes.at(-1)?.narrationTr.slice(0, 350) || lastEpisode.synopsis.slice(0, 350)}
İlk bilinen bölümün karakter ve dünya görseli: ${previous[0].scenes[0]?.visualPromptEn.slice(0, 240) || ''}
Görsel devamlılık referansı: ${lastEpisode.scenes[0]?.visualPromptEn.slice(0, 270) || ''}
Son olayın sonucundan ilerle. Önceki sahneleri tekrar etme. İsimleri, ilişkileri, karakter görünümünü ve hikâye dünyasını koru.`
      : 'İlk bölümde ana karakteri eylem içinde tanıt, dizinin çatışmasını başlat.'}`
    : input.storyMode === 'standalone'
      ? 'Format: Tek video. Kurulumu, çatışmayı ve çözümü bu videoda tamamla. Sonunu başka bir bölüme bırakma.'
      : `Seri: ${input.seriesName || input.topic.slice(0, 42)}, bölüm ${input.episodeNumber || 1}`;

  const storytelling = 'Sahneler neden-sonuç zinciri kursun. Başkarakter ne istiyor, ne engelliyor, neyi göze alıyor? Bunları eylem ve somut ayrıntıyla göster. Her sahnede yeni bir bilgi, karar veya sonuç olsun. Açılışta doğrudan olayın içine gir. Brif belirli bir final istiyorsa son sahnede o olay açıkça gerçekleşsin; finali yalnızca vaat etme. Özeti sahnelerle tutarlı tut.';
  const prompt = `Sen PARS AI STUDIO'nun sinematik senarist, yönetmen ve sosyal medya prodüksiyon motorusun.
Aşağıdaki parametrelere göre eksiksiz, sıradan slayt olmayan, gerçekçi sinematik bir Türkçe video projesi üret:

- Konu / Fikir: ${input.topic}
- Kategori: ${input.category}
- Hedef Süre: ${targetDurationSec} saniye (${input.durationMin} dakika)
- Görüntü Oranı: ${aspectRatio} (${aspectRatio === '9:16' ? 'Shorts/Reels/TikTok dikey' : 'YouTube uzun 16:9 yatay'})
${storyDirection}
${storytelling}
${dialogueDirection}
- Tür Beyanı: ${input.isFictional ? 'Özgün Kurgu (gerçek haber gibi sunulmamalı)' : 'Doğrulanmış Bilgi / Belgesel'}
- Üretim Profili: ${input.productionProfile}
- Planlanacak Sahne Sayısı: tam olarak ${sceneCount} sahne (toplam süre ${targetDurationSec} saniyeye yakın olacak şekilde ardışık startSec ve endSec değerleriyle!)

Karakter Hafızası (devamlılık için birebir koru):
${characterContext}

${styleDirective}

Dil ve Kalite Kuralları:
- Tüm anlatım/diyalog metinleri doğal, akıcı, robotik olmayan, duygulu Türkçe olsun.
- visualPromptEn alanları sinematik İngilizce (35mm lens, ışık, kamera/Ken Burns hareketi, karakter görünüm devamlılığı dahil) olsun.
- 3 platform (youtube, instagram, tiktok) için ayrı, spam olmayan başlık, açıklama ve hashtagler üret; yapay zekâ içerik etiketi zorunlu olsun.`;

  const externalJsonFormatInstruction = `

ÇIKTI KURALI: Yalnızca geçerli tek bir JSON nesnesi döndür (markdown veya ek açıklama yazma). Tam olarak şu anahtarları kullan:
{
  "title": "Başlık",
  "seriesName": "Seri Adı",
  "synopsis": "2-3 cümlelik özet",
  "factSources": ["Kaynak veya kurgu beyanı"],
  "scenes": [
    {
      "sceneNumber": 1,
      "startSec": 0,
      "endSec": 10,
      "location": "Mekân",
      "cameraAngle": "Kamera açısı",
      "lighting": "Işık",
      "action": "Sahne aksiyonu",
      "narrationTr": "Doğal Türkçe anlatım",
      "speaker": "Anlatıcı",
      "voiceRole": "female veya male",
      "emotion": "Duygu",
      "sfx": "Ses efekti",
      "musicCue": "Müzik",
      "visualPromptEn": "Cinematic 35mm English visual prompt...",
      "renderTier": "flow_hero | comfy_local | animated_still",
      "estimatedCredits": 0
    }
  ],
  "platformCopies": {
    "youtube": { "title": "...", "description": "...", "hashtags": ["#Shorts"] },
    "instagram": { "title": "...", "description": "...", "hashtags": ["#Reels"] },
    "tiktok": { "title": "...", "description": "...", "hashtags": ["#TikTokTurkiye"] }
  }
}`;

  let ollamaError: unknown;
  let scriptProvider = 'gemini_hydrogen';
  const localScriptPrompt = `Konu: ${input.topic}
Kategori: ${input.category}
${storyDirection}
Tür: ${input.isFictional ? 'Özgün kurgu' : 'Kaynakları ayrıca doğrulanacak belgesel taslağı'}
Görüntü oranı: ${aspectRatio}
Karakterler: ${characterContext}

Yukarıdaki Konu satırı yapım brifidir. Ana kişi, mekân, olay, istenen tarz ve diğer ayrıntıları koru. Konuyu başka bir şablon hikâyeye dönüştürme. Her sahne brifteki ana olayın ilerlemesine hizmet etsin. Brif belgesel ya da tanıtım istiyorsa türü değiştirme.
${storytelling}
${dialogueDirection}
Konuşma dilinde Türkçe yaz: doğal kısa ve uzun cümleleri karıştır, olayları somut ayrıntılarla anlat, yapay klişeleri ve tekrarları çıkar. Nefes ve vurgu için yerinde nokta ve virgül kullan. Anlatım alanında sahne yönergesi veya konuşmacı adı yazma.
${sceneCount} farklı sahne ve sahne başına yaklaşık ${Math.round(targetDurationSec * 2.15 / sceneCount)} Türkçe anlatım kelimesi yaz.
Her görsel istemini İngilizce ve kendi başına anlaşılır yaz. Aynı karakter tekrar ediyorsa görünümünü ve kıyafetini aynı ifadelerle tarif et. Cümle o sahnenin anlatımındaki kişi, mekân, önemli nesne ve eylemi doğrudan göstermeli. Soyut duygu yerine fiziksel ayrıntılar, bakış açısı ve ışık yaz.
Yalnızca aşağıdaki yapıdaki tek JSON nesnesini döndür. Örnek sahneyi ${sceneCount} gerçek sahneyle değiştir:
{"title":"Türkçe başlık","synopsis":"Kısa Türkçe özet","scenes":[{"location":"Mekân","speaker":"Konuşmacı","voiceRole":"female veya male","emotion":"sakin, meraklı veya heyecanlı","narrationTr":"Anlatım","visualPromptEn":"Cinematic English shot description"}]}`;
  const tryExternalLlm = async (
    providerId: string
  ): Promise<{ data: RawGeneratedScript; llmUsed: string } | null> => {
    if (!providerId || providerId === 'gemini_hydrogen' || !isExternalLlmConfigured(providerId)) {
      return null;
    }
    try {
      const useLocal = providerId === 'ollama_local' || providerId === 'ornith_local';
      const res = await callExternalLlmText(
        providerId,
        'Sen PARS AI STUDIO sinematik video senaryo ve prodüksiyon motorusun. Yalnızca geçerli JSON döndür.',
        useLocal ? localScriptPrompt : `${prompt}${externalJsonFormatInstruction}`,
        { maxTokens: useLocal ? Math.min(6200, 2250 + Math.ceil(targetDurationSec * 4.2)) : 4500,
          temperature: 0.55, jsonMode: true }
      );
      const parsedObj = parseJsonObject<RawGeneratedScript>(res.outputText);
      if (Array.isArray(parsedObj.scenes) && parsedObj.scenes.length >= (useLocal ? 6 : 1) &&
          parsedObj.scenes.every((scene) => scene && typeof scene === 'object' &&
            (!useLocal || (typeof scene.narrationTr === 'string' && scene.narrationTr.trim().length > 10 &&
              typeof scene.visualPromptEn === 'string' && scene.visualPromptEn.trim().length > 15)))) {
        scriptProvider = providerId;
        return { data: parsedObj, llmUsed: `${res.provider} (${res.model})` };
      }
      throw new Error('Senaryo motoru geçerli bir sahne listesi döndürmedi.');
    } catch (error) {
      if (providerId === 'ollama_local' || providerId === 'ornith_local') {
        ollamaError = error;
        if (providerId === input.preferredLlmProvider) throw error;
      }
      // Fail over cleanly to Gemini or next configured LLM
    }
    return null;
  };

  let parsed: RawGeneratedScript | null = null;
  let llmUsed = 'Google Gemini';

  // 1. Honor user's selected external LLM from Harici API Merkezi first (OpenAI, Anthropic, Groq, DeepSeek, Together, Fireworks, OpenRouter)
  if (input.preferredLlmProvider && input.preferredLlmProvider !== 'gemini_hydrogen') {
    const ext = await tryExternalLlm(input.preferredLlmProvider);
    if (ext) {
      parsed = ext.data;
      llmUsed = ext.llmUsed;
    }
  }

  // 2. Primary / Fallback Gemini Engine (gemini-4-hydrogen -> gemini-3.1-flash-lite)
  if (!parsed && (getProviderCredential('GEMINI_API_KEY') || '').trim()) {
    try {
      const ai = getClient();
      const gemResult = await runAcrossTextModels(async (model, abortSignal) => {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            abortSignal,
            thinkingConfig: {
              thinkingLevel:
                model === 'gemini-3.1-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
            },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                seriesName: { type: Type.STRING },
                synopsis: { type: Type.STRING },
                factSources: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                scenes: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      sceneNumber: { type: Type.INTEGER },
                      startSec: { type: Type.INTEGER },
                      endSec: { type: Type.INTEGER },
                      location: { type: Type.STRING },
                      cameraAngle: { type: Type.STRING },
                      lighting: { type: Type.STRING },
                      action: { type: Type.STRING },
                      narrationTr: { type: Type.STRING },
                      speaker: { type: Type.STRING },
                      voiceRole: { type: Type.STRING, enum: ['female', 'male'] },
                      emotion: { type: Type.STRING },
                      sfx: { type: Type.STRING },
                      musicCue: { type: Type.STRING },
                      visualPromptEn: { type: Type.STRING },
                      renderTier: { type: Type.STRING },
                      estimatedCredits: { type: Type.INTEGER },
                    },
                    required: [
                      'sceneNumber',
                      'startSec',
                      'endSec',
                      'location',
                      'cameraAngle',
                      'lighting',
                      'action',
                      'narrationTr',
                      'speaker',
                      'emotion',
                      'sfx',
                      'musicCue',
                      'visualPromptEn',
                      'renderTier',
                      'estimatedCredits',
                    ],
                  },
                },
                platformCopies: {
                  type: Type.OBJECT,
                  properties: {
                    youtube: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING },
                        description: { type: Type.STRING },
                        hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
                      },
                      required: ['title', 'description', 'hashtags'],
                    },
                    instagram: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING },
                        description: { type: Type.STRING },
                        hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
                      },
                      required: ['title', 'description', 'hashtags'],
                    },
                    tiktok: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING },
                        description: { type: Type.STRING },
                        hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
                      },
                      required: ['title', 'description', 'hashtags'],
                    },
                  },
                  required: ['youtube', 'instagram', 'tiktok'],
                },
              },
              required: ['title', 'seriesName', 'synopsis', 'factSources', 'scenes', 'platformCopies'],
            },
          },
        });

        const data = parseJsonObject<RawGeneratedScript>(response.text ?? '');
        if (!Array.isArray(data.scenes) || data.scenes.length === 0) {
          throw new Error('503: Model boş sahne listesi döndürdü; yedek modele geçiliyor.');
        }
        return { data, model };
      }, 'Video senaryo üretimi');
      parsed = gemResult.data;
      llmUsed = `Google Gemini (${gemResult.model})`;
    } catch (gemErr) {
      // 3. Universal Failover: try any other configured LLM before surfacing error
      const fallbackOrder = [
        'ollama_local',
        'openai_gpt',
        'anthropic_claude',
        'groq_free',
        'deepseek_api',
        'together_ai',
        'fireworks_ai',
        'openrouter_free',
      ].filter((id) => id !== input.preferredLlmProvider);
      for (const fallbackId of fallbackOrder) {
        const ext = await tryExternalLlm(fallbackId);
        if (ext) {
          parsed = ext.data;
          llmUsed = ext.llmUsed;
          break;
        }
      }
      if (!parsed) {
        throw gemErr;
      }
    }
  }

  // 4. If GEMINI_API_KEY was unset, try any configured external LLM
  if (!parsed) {
    const fallbackOrder = [
      'ollama_local',
      'groq_free',
      'openai_gpt',
      'anthropic_claude',
      'deepseek_api',
      'together_ai',
      'fireworks_ai',
      'openrouter_free',
    ];
    for (const fallbackId of fallbackOrder) {
      const ext = await tryExternalLlm(fallbackId);
      if (ext) {
        parsed = ext.data;
        llmUsed = ext.llmUsed;
        break;
      }
    }
  }

  if (!parsed) {
    if (ollamaError instanceof Error) throw ollamaError;
    throw new Error(
      'Senaryo motoruna ulaşılamadı. Ollama sunucusunu ve yerel modelinizi kontrol edin veya bir bulut anahtarı tanımlayın.'
    );
  }

  let cursorSec = 0;
  const rawScenes = Array.isArray(parsed.scenes) ? parsed.scenes : [];
  const fromOllama = llmUsed.startsWith('Ollama (') || llmUsed.startsWith('Ornith (');
  const knownRoles = new Map<string, SceneItem['voiceRole']>();
  for (const episode of previous) {
    for (const scene of episode.scenes) {
      if (scene.voiceRole) knownRoles.set(scene.speaker.trim().toLocaleLowerCase('tr-TR'), scene.voiceRole);
    }
  }
  const normalizedScenes: SceneItem[] = rawScenes.map((sc, idx) => {
    const rawLen = fromOllama
      ? Math.round((idx + 1) * targetDurationSec / rawScenes.length) -
        Math.round(idx * targetDurationSec / rawScenes.length)
      : Math.max(8, (Number(sc.endSec) || 10) - (Number(sc.startSec) || 0));
    const startSec = cursorSec;
    const endSec = cursorSec + rawLen;
    cursorSec = endSec;
    const tier =
      input.productionProfile === 'free_local'
        ? isStillCinema
          ? 'animated_still'
          : sc.renderTier === 'animated_still'
            ? 'animated_still'
            : 'comfy_local'
        : isStillCinema
          ? idx === 0
            ? 'flow_hero'
            : 'animated_still'
          : sc.renderTier === 'flow_hero' || sc.renderTier === 'comfy_local' || sc.renderTier === 'animated_still'
            ? sc.renderTier
            : idx < 3
              ? 'flow_hero'
              : 'comfy_local';
    const credits =
      input.productionProfile === 'free_local'
        ? 0
        : tier === 'flow_hero'
          ? 10
          : 0;
    const speaker = String(sc.speaker || 'Anlatıcı').trim() || 'Anlatıcı';
    const speakerKey = speaker.toLocaleLowerCase('tr-TR');
    const suggestedRole = sc.voiceRole === 'female' || sc.voiceRole === 'male' ? sc.voiceRole : undefined;
    const character = input.characters.find((item) => item.name.trim().toLocaleLowerCase('tr-TR') === speakerKey);
    const explicitLabel = getSceneVoiceRole({ speaker }, character);
    const role = explicitLabel ?? knownRoles.get(speakerKey) ?? suggestedRole;
    if (role) knownRoles.set(speakerKey, role);
    return {
      sceneNumber: idx + 1,
      startSec,
      endSec,
      location: String(sc.location || `Sahne ${idx + 1}`).trim(),
      cameraAngle: String(sc.cameraAngle || '35mm orta sinematik plan').trim(),
      lighting: String(sc.lighting || 'Yüksek kontrastlı sinematik ışık').trim(),
      action: String(sc.action || 'Yavaş sinematik kamera hareketi').trim(),
      narrationTr: String(sc.narrationTr || `${input.topic} — Sahne ${idx + 1} anlatımı.`).trim(),
      speaker,
      voiceRole: role,
      emotion: String(sc.emotion || 'Dramatik ve doğal').trim(),
      sfx: String(sc.sfx || 'Doğal ortam ambiyansı').trim(),
      musicCue: String(sc.musicCue || 'Minimal sinematik arka plan (-18 dB)').trim(),
      visualPromptEn: String(
        sc.visualPromptEn ||
          `Cinematic 35mm film still of ${input.topic}, dramatic volumetric lighting, realistic texture, shallow depth of field`
      ).trim(),
      renderTier: tier,
      estimatedCredits: credits,
    };
  });
  await reviseRepeatedSpeech(normalizedScenes, input.topic, scriptProvider);

  const totalCredits = normalizedScenes.reduce((acc, s) => acc + s.estimatedCredits, 0);
  const estimatedUsdCost =
    input.productionProfile === 'free_local'
      ? 0
      : input.productionProfile === 'google_ai_pro_hybrid'
        ? Number((totalCredits * 0.015).toFixed(2))
        : Number((isStillCinema ? 0.45 : cursorSec * 0.08 + 0.35).toFixed(2));

  const resolvedTitle = String(parsed.title || input.topic).trim() || input.topic;
  const resolvedSeries =
    String(parsed.seriesName || input.seriesName || input.topic.slice(0, 48)).trim() ||
    input.topic.slice(0, 48);
  const resolvedSynopsis = String(parsed.synopsis || `${resolvedTitle} için sinematik yapım.`).trim();

  const normalizeCopy = (
    copy: { title?: string; description?: string; hashtags?: string[] } | undefined,
    defaultHashtags: string[]
  ) => ({
    title: String(copy?.title || resolvedTitle).trim(),
    description: String(copy?.description || resolvedSynopsis).trim(),
    hashtags:
      Array.isArray(copy?.hashtags) && copy.hashtags.length > 0
        ? copy.hashtags.map((h) => String(h).trim()).filter(Boolean)
        : defaultHashtags,
  });

  const now = new Date().toISOString();
  const id = `vid_${crypto.randomUUID()}`;
  const hash = crypto
    .createHash('sha256')
    .update(id)
    .digest('hex')
    .slice(0, 16);

  const project: VideoProject = {
    id,
    idempotencyHash: hash,
    seriesName: input.storyMode === 'series' ? input.seriesName || resolvedSeries : resolvedSeries,
    episodeNumber: input.episodeNumber || 1,
    storyMode: input.storyMode,
    previousEpisodeId: lastEpisode?.id,
    title: resolvedTitle,
    category: input.category,
    targetDurationSec,
    actualDurationSec: cursorSec,
    aspectRatio,
    visualStyleMode: isStillCinema ? 'cinematic_still_motion' : 'cinematic_video_hybrid',
    isFictional: input.isFictional,
    factSources:
      Array.isArray(parsed.factSources) && parsed.factSources.length > 0
        ? parsed.factSources.map((s) => String(s).trim()).filter(Boolean)
        : [input.isFictional ? 'Özgün kurgu yapım — YZ içerik etiketi aktif' : 'Gemini bilgi doğrulaması'],
    status: 'kalite_kontrol',
    pipelineStep: 8,
    estimatedFlowCredits: totalCredits,
    estimatedUsdCost,
    coverImageUrl: '',
    sourceTopic: input.topic,
    characterIds: input.characters.map((c) => c.id),
    synopsis: resolvedSynopsis,
    scenes: normalizedScenes,
    srtContent: buildSrtFromScenes(normalizedScenes),
    platformCopies: {
      youtube: {
        ...normalizeCopy(parsed.platformCopies?.youtube, ['#Shorts', '#Sinematik', '#ParsAIStudio']),
        formatTarget:
          targetDurationSec > 180
            ? `YouTube Normal Video (16:9 • ${Math.round(cursorSec / 60)} dk)`
            : `YouTube Shorts (9:16 • ${cursorSec} sn)`,
        aiDisclosureLabel: true,
      },
      instagram: {
        ...normalizeCopy(parsed.platformCopies?.instagram, ['#Reels', '#Sinema', '#YapayZeka']),
        formatTarget: 'Instagram Reels (9:16 • H.264/AAC)',
        aiDisclosureLabel: true,
      },
      tiktok: {
        ...normalizeCopy(parsed.platformCopies?.tiktok, ['#TikTokTurkiye', '#Hikaye', '#Sinematik']),
        formatTarget: 'TikTok Dikey Video (9:16 • is_aigc=true)',
        aiDisclosureLabel: true,
      },
    },
    qcChecks: [],
    qcPassed: false,
    createdAt: now,
    updatedAt: now,
  };

  project.qcChecks = evaluateQualityChecks(project);
  project.qcPassed = project.qcChecks.every((c) => c.passed);
  project.status = project.qcPassed ? 'yayina_hazir' : 'inceleme_gerekli';
  project.pipelineStep = project.qcPassed ? 9 : 8;

  return { project, llmUsed };
}

function ensureWavBase64(base64Audio: string, mimeType?: string): { base64Wav: string; mimeType: string } {
  const raw = Buffer.from(base64Audio, 'base64');
  // If already a valid RIFF WAV or MP3/OGG container, return as-is
  if (raw.length >= 4 && raw.subarray(0, 4).toString('ascii') === 'RIFF') {
    return { base64Wav: base64Audio, mimeType: 'audio/wav' };
  }
  const lowerMime = (mimeType || '').toLowerCase();
  if (lowerMime.includes('mpeg') || lowerMime.includes('mp3') || lowerMime.includes('ogg')) {
    return { base64Wav: base64Audio, mimeType: mimeType || 'audio/mpeg' };
  }
  // Otherwise wrap headerless 24kHz 16-bit mono PCM (audio/L16) in a 44-byte RIFF WAV header
  const sampleRateMatch = lowerMime.match(/rate=(\d+)/);
  const sampleRate = sampleRateMatch ? Number(sampleRateMatch[1]) : 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + raw.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(raw.length, 40);
  return {
    base64Wav: Buffer.concat([header, raw]).toString('base64'),
    mimeType: 'audio/wav',
  };
}

function speechRepetition(lines: string[], topic: string): boolean {
  const joined = lines.join(' ');
  const countBelki = (text: string) => (text.match(/\bbelki\b/giu) ?? []).length;
  if (countBelki(joined) > Math.max(2, countBelki(topic))) return true;
  const seen = new Map<string, number>();
  for (const line of lines) {
    for (const sentence of line.toLocaleLowerCase('tr-TR').split(/[.!?…]+/u)) {
      const key = sentence.trim().replace(/\s+/g, ' ');
      if (key.length < 22) continue;
      const count = (seen.get(key) ?? 0) + 1;
      if (count > 2) return true;
      seen.set(key, count);
    }
  }
  return false;
}

export async function reviseRepeatedSpeech(scenes: SceneItem[], topic: string, provider: string) {
  const original = scenes.map((scene) => scene.narrationTr);
  if (!speechRepetition(original, topic)) return;
  // Give the editor a draft that cannot copy the same filler word over and over.
  const alternatives = ['sanırım', 'galiba', 'muhtemelen', 'herhalde', 'büyük ihtimalle'];
  let occurrences = 0;
  const draft = scenes.map((scene) => ({
    ...scene,
    narrationTr: scene.narrationTr.replace(/\bbelki\b(?:[ \t]+de\b)?/giu, (word) => {
      const index = occurrences++;
      if (index < 2) return word;
      const replacement = alternatives[(index - 2) % alternatives.length];
      return /^[A-Z]/.test(word) ? replacement[0].toLocaleUpperCase('tr-TR') + replacement.slice(1) : replacement;
    }),
  }));
  let edited = await editSpeechLines(draft, provider).catch(() => null);
  if ((!edited || speechRepetition(edited, topic)) && provider === 'ornith_local' &&
      isExternalLlmConfigured('ollama_local')) {
    // Keep the revision local if Ornith cannot satisfy the editing constraints.
    edited = await editSpeechLines(draft, 'ollama_local').catch(() => null);
  }
  if (!edited || speechRepetition(edited, topic)) {
    throw new Error('Senaryo editörü tekrarlanan replikleri temizleyemedi. Üretimi tekrar deneyin.');
  }
  const lines = edited;
  scenes.forEach((scene, index) => { scene.narrationTr = lines[index]; });
}

async function editSpeechLines(scenes: SceneItem[], provider: string): Promise<string[]> {
  const { outputText } = await callExternalLlmText(
    provider,
    'Sen Türkçe dizi diyalog editörüsün. Yalnızca JSON nesnesi döndür.',
    `Aşağıdaki ${scenes.length} repliği sırayla doğal Türkçeye düzelt. Her repliğin konuşmacısını, mekânını, bilgilerini, olayını ve finalini koru. Aynı cümleleri doğal ve farklı söyleyişlerle ifade et. "Belki" sözcüğünü kullanma. Konuşmacı adını repliğin başına ekleme. Tam ${scenes.length} metin döndür. JSON biçimi: {"lines":["ilk düzeltilen replik","ikinci düzeltilen replik"]}.\n${JSON.stringify(scenes.map(({ speaker, narrationTr }) => ({ speaker, narrationTr })))}`,
    {
      jsonMode: true, temperature: 0.35, maxTokens: Math.min(6200, Math.max(1500, Math.ceil(scenes.reduce((n, s) => n + s.narrationTr.length, 0) / 2))),
      jsonSchema: {
        type: 'object', required: ['lines'], additionalProperties: false,
        properties: { lines: { type: 'array', minItems: scenes.length, maxItems: scenes.length, items: { type: 'string', minLength: 11 } } },
      },
    }
  );
  const { lines } = parseJsonObject<{ lines?: unknown[] }>(outputText);
  if (!Array.isArray(lines) || lines.length !== scenes.length ||
      !lines.every((line): line is string => typeof line === 'string' && line.trim().length > 10 && line.length <= 2500)) {
    throw new Error('Senaryo editörü geçerli bir replik listesi döndürmedi.');
  }
  return lines.map((line) => line.trim());
}

function parseJsonObject<T>(rawText: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) {
    throw new Error('503: Model boş yanıt döndürdü.');
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const startIdx = cleaned.indexOf('{');
    const endIdx = cleaned.lastIndexOf('}');
    if (startIdx >= 0 && endIdx > startIdx) {
      return JSON.parse(cleaned.slice(startIdx, endIdx + 1)) as T;
    }
    throw new Error('503: Yapay zekâ çıktısı JSON olarak ayrıştırılamadı.');
  }
}

function formatFriendlyGeminiError(err: unknown, contextLabel = 'Gemini API'): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as { error?: { code?: number; message?: string; status?: string } };
    if (parsed?.error?.message) {
      if (parsed.error.code === 503 || parsed.error.status === 'UNAVAILABLE') {
        return `${contextLabel} sunucularında geçici yoğunluk var. Lütfen birkaç saniye sonra tekrar deneyin.`;
      }
      if (parsed.error.code === 429 || parsed.error.status === 'RESOURCE_EXHAUSTED') {
        return `${contextLabel} anlık hız sınırına ulaştı. Birkaç saniye bekleyip tekrar deneyin (veya Settings → Secrets panelinden faturalı bir API anahtarı seçin).`;
      }
      if (
        parsed.error.code === 403 ||
        parsed.error.status === 'PERMISSION_DENIED' ||
        parsed.error.message.includes('API_KEY_INVALID')
      ) {
        return 'GEMINI_API_KEY yetkisi doğrulanamadı. Settings → Secrets panelinden API anahtarınızı kontrol edin.';
      }
      return `${contextLabel} hatası (${parsed.error.code || 'API'}): ${parsed.error.message}`;
    }
  } catch {
    // not JSON
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return `${contextLabel} anlık kota/hız sınırına ulaştı. Birkaç saniye sonra tekrar deneyin.`;
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return 'GEMINI_API_KEY geçersiz veya eksik. Settings → Secrets panelinden anahtarınızı kontrol edin.';
  }
  return raw;
}

async function withGeminiRetry<T>(
  fn: () => Promise<T>,
  contextLabel = 'Gemini API',
  maxRetries = 2
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const retryable =
        msg.includes('429') ||
        msg.includes('500') ||
        msg.includes('503') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('fetch failed') ||
        msg.includes('ETIMEDOUT') ||
        msg.includes('JSON');
      if (!retryable || attempt === maxRetries) {
        throw new Error(formatFriendlyGeminiError(err, contextLabel));
      }
      await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
    }
  }
  throw new Error(formatFriendlyGeminiError(lastErr, contextLabel));
}

async function withTtsRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  return withGeminiRetry(fn, 'Seslendirme API', maxRetries);
}

export async function generateTurkishVoiceover(params: {
  text: string;
  voiceName: 'Kore' | 'Charon' | 'Fenrir' | 'Puck' | 'Zephyr';
  style: string;
  secondSpeakerText?: string;
  secondVoiceName?: 'Kore' | 'Charon' | 'Fenrir' | 'Puck' | 'Zephyr';
}): Promise<{ base64Wav: string; mimeType: string; modelUsed: string }> {
  // Gemini 3.8 TTS speechConfig & speechMetadata require v1beta on @google/genai v3+
  const ai = getClient('v1beta');
  const safeVoice = ['Kore', 'Charon', 'Fenrir', 'Puck', 'Zephyr'].includes(params.voiceName)
    ? params.voiceName
    : 'Kore';
  const cleanText = params.text.replace(/\s+/g, ' ').trim();

  if (params.secondSpeakerText && params.secondSpeakerText.trim().length > 0) {
    const cleanSecond = params.secondSpeakerText.replace(/\s+/g, ' ').trim();
    const secondVoice =
      params.secondVoiceName && ['Kore', 'Charon', 'Fenrir', 'Puck', 'Zephyr'].includes(params.secondVoiceName)
        ? params.secondVoiceName
        : 'Charon';

    const callDualSpeaker = async (includeSpeechMetadata: boolean) =>
      ai.models.generateContent({
        model: 'gemini-3.8-flash-tts',
        contents: [
          {
            role: 'user',
            parts: includeSpeechMetadata
              ? [
                  {
                    text: `AnlaticiA: ${cleanText}`,
                    speechMetadata: {
                      speaker: 'AnlaticiA',
                      style: params.style || 'Doğal, duygulu ve akıcı Türkçe sinematik seslendirme',
                    },
                  },
                  {
                    text: `AnlaticiB: ${cleanSecond}`,
                    speechMetadata: {
                      speaker: 'AnlaticiB',
                      style: 'Derin, sakin ve gerçekçi Türkçe diyalog tonu',
                    },
                  },
                ]
              : [
                  {
                    text: `AnlaticiA: ${cleanText}\nAnlaticiB: ${cleanSecond}`,
                  },
                ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            multiSpeakerVoiceConfig: {
              speakerVoiceConfigs: [
                {
                  speaker: 'AnlaticiA',
                  voiceConfig: { prebuiltVoiceConfig: { voiceName: safeVoice } },
                },
                {
                  speaker: 'AnlaticiB',
                  voiceConfig: { prebuiltVoiceConfig: { voiceName: secondVoice } },
                },
              ],
            },
          },
        },
      });

    const response = await withTtsRetry(async () => {
      try {
        return await callDualSpeaker(true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('speechMetadata')) {
          return await callDualSpeaker(false);
        }
        throw err;
      }
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    const inlineMime = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.mimeType;
    if (!base64Audio) {
      throw new Error('Ses verisi üretilemedi. Metni kısaltıp tekrar deneyin.');
    }
    const normalized = ensureWavBase64(base64Audio, inlineMime);
    return {
      base64Wav: normalized.base64Wav,
      mimeType: normalized.mimeType,
      modelUsed: 'gemini-3.8-flash-tts',
    };
  }

  const callSingleSpeaker = async (includeSpeechMetadata: boolean) =>
    ai.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            includeSpeechMetadata
              ? {
                  text: cleanText,
                  speechMetadata: {
                    style:
                      params.style || 'Doğal, sıcak, robotik olmayan sinematik Türkçe anlatıcı',
                  },
                }
              : {
                  text: cleanText,
                },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: safeVoice },
          },
        },
      },
    });

  const response = await withTtsRetry(async () => {
    try {
      return await callSingleSpeaker(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('speechMetadata')) {
        return await callSingleSpeaker(false);
      }
      throw err;
    }
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  const inlineMime = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.mimeType;
  if (!base64Audio) {
    throw new Error('Türkçe seslendirme çıktısı alınamadı. Lütfen tekrar deneyin.');
  }
  const normalized = ensureWavBase64(base64Audio, inlineMime);
  return {
    base64Wav: normalized.base64Wav,
    mimeType: normalized.mimeType,
    modelUsed: 'gemini-3.8-flash-lite-tts',
  };
}

export async function generateChannelStrategy(
  videos: VideoProject[]
): Promise<{
  summary: string;
  continuationIdeas: { title: string; reason: string; targetSlot: string }[];
  retentionActions: string[];
}> {
  const ai = getClient();
  const catalog = videos
    .slice(0, 8)
    .map((v) => `- "${v.title}" (${v.category}, ${v.actualDurationSec} sn, seri: ${v.seriesName} #${v.episodeNumber})`)
    .join('\n');

  const response = await runAcrossTextModels(
    (model, abortSignal) =>
      ai.models.generateContent({
        model,
        contents: `Sen PARS AI STUDIO kanal büyüme analistisin. İzlenme veya gelir garantisi vermeden, yalnızca içerik yapısı ve izleyici tutma prensiplerine dayalı gerçekçi Türkçe öneriler sun.

Mevcut Video Kataloğu:
${catalog || 'Henüz yalnızca pilot video mevcut.'}

Özgünlük, yeniden kullanılan içerik kurallarına uyum ve yüksek ilk-3-saniye kancası odağında analiz yap.`,
        config: {
          abortSignal,
          thinkingConfig: {
            thinkingLevel: model === 'gemini-3.1-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              continuationIdeas: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    reason: { type: Type.STRING },
                    targetSlot: { type: Type.STRING },
                  },
                  required: ['title', 'reason', 'targetSlot'],
                },
              },
              retentionActions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['summary', 'continuationIdeas', 'retentionActions'],
          },
        },
      }),
    'Kanal stratejisi'
  );

  return parseJsonObject<{
    summary: string;
    continuationIdeas: { title: string; reason: string; targetSlot: string }[];
    retentionActions: string[];
  }>(response.text ?? '{}');
}
