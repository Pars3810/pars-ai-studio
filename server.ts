import { assembleReels, generateSceneMotion, ReelsError, renderReels, sceneMotionDirectory } from './server/reels.ts';
import './server/env.ts';
import { belongsToSeries, seriesKey, SeriesEpisodeConflict } from './src/lib/series.ts';
import { generateLocalSceneImage, isLocalSceneImageReady, sceneImageDirectory } from './server/localSceneImages.ts';
import { isEmaAvailable, synthesizeEmaSpeech } from './server/emaSpeech.ts';
import { synthesizeTurkishMaleSpeech } from './server/turkishMaleSpeech.ts';
import { getCredentialSource, getProviderCredential, removeProviderCredential, saveProviderCredential } from './server/providerCredentials.ts';
import { synthesizeWindowsSpeech } from './server/windowsSpeech.ts';
import crypto from 'crypto';
import express from 'express';
import path from 'path';
import { unlink } from 'node:fs/promises';
import {
  buildSrtFromScenes,
  evaluateQualityChecks,
  studioDb,
} from './server/db.ts';
import {
  generateChannelStrategy,
  generateFullVideoProject,
  generateTurkishVoiceover,
  suggestVerifiedTopics,
} from './server/gemini.ts';
import {
  autoFetchPexelsBrollForProject,
  EDGE_TURKISH_VOICES,
  generateSceneImageExternal,
  generateSceneVideoExternal,
  getProvidersSnapshot,
  isValidRouting,
  listProviderCredentialFields,
  normalizeVideoOutputQuality,
  searchCommercialStockVideos,
  suggestPexelsBrollForScript,
  synthesizeCartesiaTts,
  synthesizeEdgeTts,
  synthesizeFishAudioTts,
  synthesizeOpenAiTts,
  testExternalLlm,
} from './server/providers.ts';
import { WINDOWS_KIT_FILES } from './src/data/studioKnowledge.ts';
import type {
  AutomationSettings,
  CharacterProfile,
  ContentCategory,
  ProviderRoutingConfig,
  PublishRecord,
  SocialAccount,
  VideoProject,
} from './src/types.ts';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.PARS_HOST || '127.0.0.1';
const SESSION_SECRET =
  process.env.PARS_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyScryptHash(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function verifyEnvPasscode(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const MAX_FAILED_LOGINS = 15;
const failedLoginBuckets = new Map<string, { count: number; resetAt: number }>();

function getClientKey(req: express.Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function checkLoginThrottle(key: string): { blocked: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = failedLoginBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    failedLoginBuckets.delete(key);
    return { blocked: false, retryAfterSec: 0 };
  }
  if (entry.count >= MAX_FAILED_LOGINS) {
    return { blocked: true, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  return { blocked: false, retryAfterSec: 0 };
}

function recordFailedLogin(key: string): void {
  const now = Date.now();
  const entry = failedLoginBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    failedLoginBuckets.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearFailedLogin(key: string): void {
  failedLoginBuckets.delete(key);
}

function createSessionToken(): string {
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ role: 'admin', exp })).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expSigBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expSigBuf.length || !crypto.timingSafeEqual(sigBuf, expSigBuf)) {
    return false;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === 'admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

function getAuthMode(): { configuredViaEnv: boolean; claimedInDb: boolean; needsSetup: boolean } {
  const envPass = (process.env.PARS_ADMIN_PASSCODE || '').trim();
  const dbHash = studioDb.getMeta('admin_password_hash');
  const configuredViaEnv = envPass.length > 0;
  const claimedInDb = Boolean(dbHash);
  return {
    configuredViaEnv,
    claimedInDb,
    needsSetup: !configuredViaEnv && !claimedInDb,
  };
}

function requireAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Yetkisiz erişim. Lütfen yönetici oturumu açın.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!verifySessionToken(token)) {
    res.status(401).json({ error: 'Oturum süresi doldu veya geçersiz. Tekrar giriş yapın.' });
    return;
  }
  next();
}

function parsePublishUrl(value: unknown, platform: PublishRecord['platform']): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const host = url.hostname.replace(/^(www|m)\./, '');
  const valid = platform === 'youtube'
    ? (host === 'youtu.be' && /^\/[\w-]{11}\/?$/.test(url.pathname)) ||
      (host === 'youtube.com' && (
        (url.pathname === '/watch' && /^[\w-]{11}$/.test(url.searchParams.get('v') || '')) ||
        /^\/(shorts|live)\/[\w-]{11}\/?$/.test(url.pathname)
      ))
    : platform === 'instagram'
      ? host === 'instagram.com' && /^\/(p|reel|reels|tv)\/[\w-]+\/?$/.test(url.pathname)
      : (host === 'tiktok.com' && /^\/@[\w.-]+\/video\/\d+\/?$/.test(url.pathname)) ||
        (['vm.tiktok.com', 'vt.tiktok.com'].includes(host) && /^\/[\w-]+\/?$/.test(url.pathname));
  if (!valid) return null;
  const videoId = url.searchParams.get('v');
  url.search = '';
  url.hash = '';
  if (platform === 'youtube' && url.pathname === '/watch' && videoId) url.searchParams.set('v', videoId);
  return url.href;
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.get('/generated-scenes/:filename', (req, res) => {
    const filename = String(req.params.filename);
    if (!/^[a-f0-9-]{36}\.png$/.test(filename)) {
      res.sendStatus(404);
      return;
    }
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(filename, { root: sceneImageDirectory }, (error) => {
      if (error && !res.headersSent) res.sendStatus(404);
    });
  });

  // Auth status (public, never cached so client always reflects live DB/env state)
  app.get('/api/auth/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const mode = getAuthMode();
    res.json({
      needsSetup: mode.needsSetup,
      configuredViaEnv: mode.configuredViaEnv,
    });
  });

  // One-time first-run admin setup (atomically locked once claimed or env passcode configured)
  app.post('/api/auth/setup', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const mode = getAuthMode();
    if (!mode.needsSetup) {
      res.status(409).json({
        error: 'Yönetici şifresi zaten oluşturulmuş. Giriş ekranına yönlendiriliyorsunuz.',
        code: 'ALREADY_CONFIGURED',
        needsSetup: false,
        configuredViaEnv: mode.configuredViaEnv,
      });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (password.length < 6) {
      res.status(400).json({ error: 'Yönetici şifresi en az 6 karakter olmalıdır.' });
      return;
    }
    const hashed = hashPassword(password);
    const claimed = studioDb.setMetaIfAbsent('admin_password_hash', hashed);
    if (!claimed) {
      res.status(409).json({
        error: 'Yönetici şifresi zaten oluşturulmuş. Giriş ekranına yönlendiriliyorsunuz.',
        code: 'ALREADY_CONFIGURED',
        needsSetup: false,
        configuredViaEnv: false,
      });
      return;
    }
    const token = createSessionToken();
    res.json({ token, message: 'Yönetici erişimi güvenle oluşturuldu.' });
  });

  // Login (public)
  app.post('/api/auth/login', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const mode = getAuthMode();
    if (mode.needsSetup) {
      res.status(409).json({
        error: 'Henüz yönetici şifresi tanımlanmamış. İlk kurulum ekranına geçildi; yeni şifrenizi oluşturun.',
        code: 'SETUP_REQUIRED',
        needsSetup: true,
        configuredViaEnv: false,
      });
      return;
    }

    const clientKey = getClientKey(req);
    const throttle = checkLoginThrottle(clientKey);
    if (throttle.blocked) {
      res.status(429).json({
        error: `Çok fazla hatalı deneme yapıldı. Lütfen ${throttle.retryAfterSec} saniye sonra tekrar deneyin.`,
        code: 'RATE_LIMITED',
      });
      return;
    }

    const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
    const trimmedPassword = rawPassword.trim();
    if (!trimmedPassword) {
      res.status(400).json({ error: 'Şifre gereklidir.' });
      return;
    }

    let valid = false;
    if (mode.configuredViaEnv) {
      const expectedEnvPass = (process.env.PARS_ADMIN_PASSCODE || '').trim();
      valid = verifyEnvPasscode(trimmedPassword, expectedEnvPass);
    } else {
      const storedHash = studioDb.getMeta('admin_password_hash');
      if (storedHash) {
        valid =
          verifyScryptHash(trimmedPassword, storedHash) ||
          (rawPassword !== trimmedPassword && verifyScryptHash(rawPassword, storedHash));
      }
    }

    if (!valid) {
      recordFailedLogin(clientKey);
      res.status(401).json({
        error: 'Hatalı yönetici şifresi. Büyük/küçük harf veya boşluk kontrolü yaparak tekrar deneyin.',
        code: 'INVALID_PASSWORD',
      });
      return;
    }

    clearFailedLogin(clientKey);
    const token = createSessionToken();
    res.json({ token });
  });

  // Protected studio bootstrap payload
  app.get('/api/studio/bootstrap', requireAuth, (_req, res) => {
    const settings = studioDb.getSettings();
    const videos = studioDb.listVideos();
    const characters = studioDb.listCharacters();
    const socialAccounts = studioDb.listSocialAccounts();
    const publishLogs = studioDb.listPublishLogs();
    const analytics = studioDb.listAnalytics();
    res.json({
      settings,
      videos,
      characters,
      socialAccounts,
      publishLogs,
      analytics,
    });
  });

  // Settings CRUD
  app.put('/api/settings', requireAuth, (req, res) => {
    const current = studioDb.getSettings();
    const body = req.body as Partial<AutomationSettings>;
    const updated: AutomationSettings = {
      ...current,
      automationEnabled:
        typeof body.automationEnabled === 'boolean' ? body.automationEnabled : current.automationEnabled,
      dailyVideoTarget:
        typeof body.dailyVideoTarget === 'number'
          ? Math.min(10, Math.max(1, Math.round(body.dailyVideoTarget)))
          : current.dailyVideoTarget,
      publishSlot1:
        typeof body.publishSlot1 === 'string' && /^\d{2}:\d{2}$/.test(body.publishSlot1)
          ? body.publishSlot1
          : current.publishSlot1,
      publishSlot2:
        typeof body.publishSlot2 === 'string' && /^\d{2}:\d{2}$/.test(body.publishSlot2)
          ? body.publishSlot2
          : current.publishSlot2,
      publishMode:
        body.publishMode === 'manual_approval' || body.publishMode === 'auto_when_verified'
          ? body.publishMode
          : current.publishMode,
      productionProfile:
        body.productionProfile === 'free_local' ||
        body.productionProfile === 'google_ai_pro_hybrid' ||
        body.productionProfile === 'premium_api'
          ? body.productionProfile
          : current.productionProfile,
      maxDailyFlowCredits:
        typeof body.maxDailyFlowCredits === 'number'
          ? Math.min(1000, Math.max(0, Math.round(body.maxDailyFlowCredits)))
          : current.maxDailyFlowCredits,
      flowCreditBalance:
        typeof body.flowCreditBalance === 'number'
          ? Math.max(0, Math.round(body.flowCreditBalance))
          : current.flowCreditBalance,
      videoModel: typeof body.videoModel === 'string' && body.videoModel.trim() ? body.videoModel.trim() : current.videoModel,
      ttsEngine: typeof body.ttsEngine === 'string' && body.ttsEngine.trim() ? body.ttsEngine.trim() : current.ttsEngine,
      defaultDurationMin:
        typeof body.defaultDurationMin === 'number'
          ? Math.min(30, Math.max(2, Math.round(body.defaultDurationMin)))
          : current.defaultDurationMin,
      autoRetryLimit:
        typeof body.autoRetryLimit === 'number'
          ? Math.min(5, Math.max(1, Math.round(body.autoRetryLimit)))
          : current.autoRetryLimit,
      requireAiDisclosure:
        typeof body.requireAiDisclosure === 'boolean'
          ? body.requireAiDisclosure
          : current.requireAiDisclosure,
      cinematicMotion:
        typeof body.cinematicMotion === 'boolean'
          ? body.cinematicMotion
          : Boolean(current.cinematicMotion),
      videoOutputQuality:
        body.videoOutputQuality === 'draft' ||
        body.videoOutputQuality === 'hd' ||
        body.videoOutputQuality === '4k'
          ? body.videoOutputQuality
          : current.videoOutputQuality || 'hd',
    };
    studioDb.saveSettings(updated);
    res.json(updated);
  });

  // Characters CRUD
  app.post('/api/characters', requireAuth, (req, res) => {
    const body = req.body as Partial<CharacterProfile>;
    if (!body.name || !body.seriesName) {
      res.status(400).json({ error: 'Karakter adı ve seri adı zorunludur.' });
      return;
    }
    const id = body.id && typeof body.id === 'string' ? body.id : `char_${Date.now().toString(36)}`;
    const safeVoice =
      body.voiceName && ['Kore', 'Charon', 'Fenrir', 'Puck', 'Zephyr'].includes(body.voiceName)
        ? body.voiceName
        : 'Kore';
    const char: CharacterProfile = {
      id,
      name: String(body.name).trim(),
      seriesName: String(body.seriesName).trim(),
      role: String(body.role || 'Ana Karakter').trim(),
      age: Number(body.age) || 30,
      appearancePromptEn: String(body.appearancePromptEn || '').trim(),
      wardrobeFixed: String(body.wardrobeFixed || '').trim(),
      voiceName: safeVoice,
      voiceStyleTr: String(body.voiceStyleTr || 'Doğal ve dengeli Türkçe ses').trim(),
      backstoryTr: String(body.backstoryTr || '').trim(),
      relationshipsTr: String(body.relationshipsTr || '').trim(),
      portraitUrl:
        typeof body.portraitUrl === 'string' && body.portraitUrl.startsWith('/src/assets/images/')
          ? body.portraitUrl
          : '/src/assets/images/char_defne_kaya_1795338296169.jpg',
      createdAt: body.createdAt || new Date().toISOString(),
    };
    studioDb.upsertCharacter(char);
    res.json(char);
  });

  app.delete('/api/characters/:id', requireAuth, (req, res) => {
    const ok = studioDb.deleteCharacter(String(req.params.id));
    if (!ok) {
      res.status(404).json({ error: 'Karakter bulunamadı.' });
      return;
    }
    res.json({ deleted: true });
  });

  // Videos CRUD & Quality Control
  app.put('/api/videos/:id/scenes/:scene/image', requireAuth, (req, res) => {
    const imageUrl: unknown = req.body?.imageUrl;
    const sceneNumber = Number(req.params.scene);
    const prefix = 'data:image/jpeg;base64,';
    if (!Number.isSafeInteger(sceneNumber) || sceneNumber < 1 ||
        typeof imageUrl !== 'string' || !imageUrl.startsWith(prefix) ||
        imageUrl.length > 2_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(imageUrl.slice(prefix.length))) {
      res.status(400).json({ error: 'Geçerli bir sahne ve en fazla 1,5 MB JPEG görsel yükleyin.' });
      return;
    }
    const image = Buffer.from(imageUrl.slice(prefix.length), 'base64');
    if (image.length < 4 || image[0] !== 0xff || image[1] !== 0xd8 ||
        image.at(-2) !== 0xff || image.at(-1) !== 0xd9) {
      res.status(400).json({ error: 'JPEG dosyası okunamadı.' });
      return;
    }
    const video = studioDb.setSceneImage(String(req.params.id), sceneNumber, imageUrl);
    if (!video) {
      res.status(404).json({ error: 'Video projesi veya sahne bulunamadı.' });
      return;
    }
    res.json(video);
  });

  app.put('/api/videos/:id', requireAuth, (req, res) => {
    const existing = studioDb.getVideo(String(req.params.id));
    if (!existing) {
      res.status(404).json({ error: 'Video projesi bulunamadı.' });
      return;
    }
    const incoming = req.body as Partial<VideoProject>;
    const merged: VideoProject = {
      ...existing,
      ...incoming,
      id: existing.id,
      idempotencyHash: existing.idempotencyHash,
    };
    merged.qcChecks = evaluateQualityChecks(merged);
    merged.qcPassed = merged.qcChecks.every((c) => c.passed);
    if (merged.status !== 'yayimlandi') {
      merged.status = merged.qcPassed ? 'yayina_hazir' : 'inceleme_gerekli';
    }
    const saved = studioDb.saveVideo(merged);
    res.json(saved);
  });

  app.post('/api/videos/:id/qc-autofix', requireAuth, (req, res) => {
    const existing = studioDb.getVideo(String(req.params.id));
    if (!existing) {
      res.status(404).json({ error: 'Video bulunamadı.' });
      return;
    }
    // Auto-fix timeline order, SRT, music/sfx gaps, AI disclosure, and aspect ratio
    const durations = existing.scenes.map((scene) => Math.max(1, scene.endSec - scene.startSec || 12));
    const total = durations.reduce((sum, duration) => sum + duration, 0);
    const target = Math.max(existing.scenes.length, existing.targetDurationSec);
    let elapsed = 0;
    let cursor = 0;
    const fixedScenes = existing.scenes.map((sc, idx) => {
      elapsed += durations[idx];
      const startSec = cursor;
      const endSec = idx + 1 + Math.round(elapsed / total * (target - existing.scenes.length));
      cursor = endSec;
      return {
        ...sc,
        sceneNumber: idx + 1,
        startSec,
        endSec,
        sfx: sc.sfx?.trim() || 'Doğal ortam ambiyansı',
        musicCue: sc.musicCue?.trim() || 'Minimal sinematik arka plan (-18 dB)',
      };
    });

    const aspectRatio: '9:16' | '16:9' = existing.targetDurationSec > 180 ? '16:9' : '9:16';
    const fixed: VideoProject = {
      ...existing,
      actualDurationSec: cursor,
      aspectRatio,
      scenes: fixedScenes,
      srtContent: buildSrtFromScenes(fixedScenes),
      platformCopies: {
        youtube: { ...existing.platformCopies.youtube, aiDisclosureLabel: true },
        instagram: { ...existing.platformCopies.instagram, aiDisclosureLabel: true },
        tiktok: { ...existing.platformCopies.tiktok, aiDisclosureLabel: true },
      },
    };
    fixed.qcChecks = evaluateQualityChecks(fixed);
    fixed.qcPassed = fixed.qcChecks.every((c) => c.passed);
    fixed.status = fixed.qcPassed ? 'yayina_hazir' : 'inceleme_gerekli';
    fixed.pipelineStep = fixed.qcPassed ? 9 : 8;
    const saved = studioDb.saveVideo(fixed);
    res.json(saved);
  });

  app.delete('/api/videos/:id', requireAuth, (req, res) => {
    const ok = studioDb.deleteVideo(String(req.params.id));
    if (!ok) {
      res.status(404).json({ error: 'Video bulunamadı.' });
      return;
    }
    res.json({ deleted: true });
  });

  // Queue video for social publishing (with duplicate prevention + QC gate!)
  app.post('/api/publish/queue', requireAuth, (req, res) => {
    const videoId = String(req.body?.videoId || '');
    const platforms: unknown[] = Array.isArray(req.body?.platforms)
      ? [...new Set<unknown>(req.body.platforms)]
      : ['youtube', 'instagram', 'tiktok'];
    if (platforms.length === 0 || platforms.some((platform) =>
      platform !== 'youtube' && platform !== 'instagram' && platform !== 'tiktok')) {
      res.status(400).json({ error: 'En az bir geçerli yayın platformu seçin.' });
      return;
    }
    const video = studioDb.getVideo(videoId);
    if (!video) {
      res.status(404).json({ error: 'Video bulunamadı.' });
      return;
    }
    if (!evaluateQualityChecks(video).every((check) => check.passed)) {
      res.status(400).json({
        error: 'Sahne planı kalite kontrolünden geçmeden yayın planı oluşturulamaz.',
      });
      return;
    }

    const settings = studioDb.getSettings();
    const created: PublishRecord[] = [];
    const skipped: string[] = [];

    for (const rawPlatform of platforms) {
      if (rawPlatform !== 'youtube' && rawPlatform !== 'instagram' && rawPlatform !== 'tiktok') {
        continue;
      }
      const idempotencyKey = `${video.id}::${rawPlatform}::v1`;
      const existing = studioDb.findPublishByKey(idempotencyKey);
      if (existing) {
        skipped.push(rawPlatform);
        continue;
      }
      const format =
        rawPlatform === 'youtube'
          ? video.targetDurationSec > 180
            ? 'YouTube Normal Video (16:9)'
            : 'YouTube Shorts (9:16)'
          : rawPlatform === 'instagram'
            ? 'Instagram Reels (9:16)'
            : 'TikTok (9:16 • is_aigc=true)';

      const record: PublishRecord = {
        id: `pub_${crypto.randomUUID()}`,
        videoId: video.id,
        videoTitle: video.title,
        platform: rawPlatform,
        format,
        scheduledFor: `${settings.publishSlot1} TSİ`,
        status: 'onay_bekliyor',
        idempotencyKey,
        retryCount: 0,
        verificationNote: 'Yerel yayın planına kaydedildi. Video dosyasını dışa aktararak platforma yükleyin.',
        createdAt: new Date().toISOString(),
      };
      studioDb.savePublishLog(record);
      created.push(record);
    }

    res.json({ created, skipped });
  });

  app.put('/api/publish/:id/manual', requireAuth, (req, res) => {
    const log = studioDb.getPublishLog(String(req.params.id));
    if (!log) {
      res.status(404).json({ error: 'Yayın planı kaydı bulunamadı.' });
      return;
    }
    if (log.status === 'dogrulandi') {
      res.status(409).json({ error: 'Platform tarafından doğrulanmış yayın kaydı düzenlenemez.' });
      return;
    }
    const publishedUrl = parsePublishUrl(req.body?.publishedUrl, log.platform);
    if (!publishedUrl) {
      res.status(400).json({ error: 'Bu platforma ait geçerli bir video paylaşım bağlantısı girin.' });
      return;
    }
    res.json(studioDb.savePublishLog({
      ...log,
      publishedUrl,
      status: 'elle_yayimlandi',
      verificationNote: 'Yayın bağlantısı yönetici tarafından eklendi.',
    }));
  });

  app.put('/api/social/:platform', requireAuth, (req, res) => {
    const platform = String(req.params.platform);
    if (platform !== 'youtube' && platform !== 'instagram' && platform !== 'tiktok') {
      res.status(400).json({ error: 'Geçersiz platform.' });
      return;
    }
    const accounts = studioDb.listSocialAccounts();
    const existing = accounts.find((a) => a.platform === platform);
    if (!existing) {
      res.status(404).json({ error: 'Hesap kaydı bulunamadı.' });
      return;
    }
    const body = req.body as Partial<SocialAccount>;
    const updated = studioDb.updateSocialAccount({
      ...existing,
      displayName: typeof body.displayName === 'string' && body.displayName.trim() ? body.displayName.trim() : existing.displayName,
      oauthStatus:
        body.oauthStatus === 'not_configured' ||
        body.oauthStatus === 'draft_only' ||
        body.oauthStatus === 'connected'
          ? body.oauthStatus
          : existing.oauthStatus,
    });
    res.json(updated);
  });

  // Live Gemini AI routes
  app.post('/api/ai/suggest-topics', requireAuth, async (req, res) => {
    try {
      const category = typeof req.body?.category === 'string' ? req.body.category : '';
      const existingTitles = studioDb.listVideos().map((v) => v.title);
      const result = await suggestVerifiedTopics(category, existingTitles);
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Konu önerisi alınırken hata oluştu.';
      res.status(500).json({ error: msg });
    }
  });

  const seriesInProgress = new Set<string>();
  app.post('/api/ai/generate-video', requireAuth, async (req, res) => {
    let seriesLock: string | undefined;
    try {
      const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
      if (topic.length < 4 || topic.length > 2500) {
        res.status(400).json({ error: 'Video konusu 4 ile 2500 karakter arasında olmalı.' });
        return;
      }
      const category = (req.body?.category || 'Sinematik Kısa Dizi') as ContentCategory;
      const durationMin = Math.min(20, Math.max(2, Number(req.body?.durationMin) || 2));
      const isFictional = Boolean(req.body?.isFictional);
      const storyMode = req.body?.storyMode;
      if (storyMode !== undefined && storyMode !== 'series' && storyMode !== 'standalone') {
        res.status(400).json({ error: 'Tek video veya dizi bölümü seçin.' });
        return;
      }
      const requestedName = typeof req.body?.seriesName === 'string' ? req.body.seriesName.trim().replace(/\s+/g, ' ') : '';
      if (storyMode === 'series' && (!requestedName || requestedName.length > 100)) {
        res.status(400).json({ error: 'Dizi adı 1 ile 100 karakter arasında olmalı.' });
        return;
      }
      if (storyMode === 'series') {
        const key = seriesKey(requestedName);
        if (seriesInProgress.has(key)) {
          res.status(409).json({ error: 'Bu dizi için bir bölüm zaten hazırlanıyor.' });
          return;
        }
        seriesInProgress.add(key);
        seriesLock = key;
      }
      const previousEpisodes = storyMode === 'series'
        ? studioDb.listVideos().filter((video) => belongsToSeries(video, requestedName))
          .sort((a, b) => b.episodeNumber - a.episodeNumber)
        : [];
      const latest = previousEpisodes[0];
      const seriesName = storyMode === 'standalone' ? '' : latest?.seriesName || requestedName;
      const requestedEpisode = Number(req.body?.episodeNumber);
      const episodeNumber = storyMode === 'series' ? (latest?.episodeNumber ?? 0) + 1
        : storyMode === 'standalone' || !Number.isSafeInteger(requestedEpisode) ? 1 : Math.max(1, requestedEpisode);
      const continuity = previousEpisodes.length > 3
        ? [previousEpisodes.at(-1)!, previousEpisodes[1], previousEpisodes[0]]
        : previousEpisodes.slice().reverse();
      const selectedCharacterIds = Array.isArray(req.body?.characterIds)
        ? (req.body.characterIds as string[])
        : [];
      const visualStyleMode =
        req.body?.visualStyleMode === 'cinematic_still_motion'
          ? 'cinematic_still_motion'
          : 'cinematic_video_hybrid';

      const allChars = studioDb.listCharacters();
      const continuingCharacterIds = new Set(previousEpisodes.flatMap((video) => video.characterIds));
      const chosenChars = allChars.filter((c) => selectedCharacterIds.includes(c.id) || continuingCharacterIds.has(c.id));
      const settings = studioDb.getSettings();

      const savedRouting = getSavedRouting();
      const { project, llmUsed } = await generateFullVideoProject({
        topic,
        category,
        durationMin,
        seriesName: seriesName || undefined,
        episodeNumber,
        storyMode,
        previousEpisodes: continuity,
        isFictional,
        characters: chosenChars,
        productionProfile: settings.productionProfile,
        visualStyleMode,
        preferredLlmProvider: savedRouting?.llm,
      });

      const saved = studioDb.saveGeneratedVideo(project, settings.productionProfile === 'google_ai_pro_hybrid');
      res.json({ ...saved, llmUsed });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Video senaryosu üretilirken hata oluştu.';
      res.status(err instanceof SeriesEpisodeConflict ? 409 : 500).json({ error: msg });
    } finally {
      if (seriesLock) seriesInProgress.delete(seriesLock);
    }
  });

  const ELEVENLABS_VOICES = [
    {
      id: 'pNInz6obpgDQGcFmaJgB',
      name: 'Adam',
      descriptionTr: 'Erkek · Derin / Sinematik Belgesel ve Anlatıcı',
    },
    {
      id: 'ErXwobaYiN019PkySvjV',
      name: 'Antoni',
      descriptionTr: 'Erkek · Doğal / Akıcı Hikâye Anlatıcısı',
    },
    {
      id: '21m00Tcm4TlvDq8ikWAM',
      name: 'Rachel',
      descriptionTr: 'Kadın · Net / Dramatik Dizi Sesi',
    },
    {
      id: 'EXAVITQu4vr4xnSDxMaL',
      name: 'Bella',
      descriptionTr: 'Kadın · Sıcak / Duygusal Tonlama',
    },
    {
      id: 'N2lVS1w4EtoT3dr4eOWO',
      name: 'Callum',
      descriptionTr: 'Erkek · Gizem, Gerilim ve Absürt Karakter',
    },
    {
      id: 'TX3LPaxmHKxFdv7VOQHJ',
      name: 'Liam',
      descriptionTr: 'Erkek · Genç / Dinamik Shorts Ritmi',
    },
  ] as const;

  const ALLOWED_ELEVENLABS_VOICE_IDS = new Set<string>(ELEVENLABS_VOICES.map((v) => v.id));

  function resolveSafeElevenLabsVoiceId(requested?: unknown): { id: string; label: string } {
    const envVoice = (process.env.ELEVENLABS_VOICE_ID || '').trim();
    if (typeof requested === 'string' && ALLOWED_ELEVENLABS_VOICE_IDS.has(requested)) {
      const match = ELEVENLABS_VOICES.find((v) => v.id === requested);
      return { id: requested, label: match ? `ElevenLabs ${match.name}` : 'ElevenLabs' };
    }
    if (/^[A-Za-z0-9]{10,40}$/.test(envVoice)) {
      const match = ELEVENLABS_VOICES.find((v) => v.id === envVoice);
      return { id: envVoice, label: match ? `ElevenLabs ${match.name}` : 'ElevenLabs Özel Ses' };
    }
    return { id: ELEVENLABS_VOICES[0].id, label: `ElevenLabs ${ELEVENLABS_VOICES[0].name}` };
  }

  async function callElevenLabsTts(text: string, requestedVoiceId?: unknown) {
    const apiKey = (getProviderCredential('ELEVENLABS_API_KEY') || '').trim();
    if (!apiKey) {
      throw new Error(
        'ELEVENLABS_API_KEY sunucu ortamında tanımlı değil. AI Studio Settings > Secrets panelinden ELEVENLABS_API_KEY ekleyin.'
      );
    }
    const voice = resolveSafeElevenLabsVoiceId(requestedVoiceId);
    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice.id)}`,
      {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text,
          model_id: 'eleven_multilingual_v2',
          voice_settings: {
            stability: 0.45,
            similarity_boost: 0.78,
            style: 0.35,
            use_speaker_boost: true,
          },
        }),
      }
    );

    if (!response.ok) {
      let detail = `HTTP ${response.status}`;
      try {
        const errJson = (await response.json()) as { detail?: { message?: string } | string };
        if (typeof errJson.detail === 'string') {
          detail = errJson.detail;
        } else if (errJson.detail?.message) {
          detail = errJson.detail.message;
        }
      } catch {
        // ignore JSON parse failure on error body
      }
      throw new Error(`ElevenLabs seslendirme hatası: ${detail}`);
    }

    const arrayBuf = await response.arrayBuffer();
    const base64Audio = Buffer.from(arrayBuf).toString('base64');
    return {
      base64Audio,
      mimeType: 'audio/mpeg',
      provider: 'elevenlabs' as const,
      modelUsed: 'eleven_multilingual_v2',
      voiceLabel: voice.label,
    };
  }

  app.get('/api/audio/providers', requireAuth, (_req, res) => {
    const defaultVoice = resolveSafeElevenLabsVoiceId();
    res.json({
      edgeTtsAvailable: true,
      emaAvailable: isEmaAvailable(),
      windowsSpeechSupported: process.platform === 'win32',
      edgeVoices: EDGE_TURKISH_VOICES,
      elevenlabsConfigured: Boolean((getProviderCredential('ELEVENLABS_API_KEY') || '').trim()),
      geminiTtsAvailable: Boolean((getProviderCredential('GEMINI_API_KEY') || '').trim()),
      openaiTtsConfigured: Boolean((getProviderCredential('OPENAI_API_KEY') || '').trim()),
      cartesiaConfigured: Boolean((getProviderCredential('CARTESIA_API_KEY') || '').trim()),
      fishAudioConfigured: Boolean((getProviderCredential('FISH_AUDIO_API_KEY') || '').trim()),
      defaultElevenlabsVoiceId: defaultVoice.id,
      elevenlabsVoices: ELEVENLABS_VOICES,
    });
  });

  app.post('/api/audio/elevenlabs', requireAuth, async (req, res) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (!text || text.length > 2500) {
        res.status(400).json({ error: 'Seslendirilecek metin 1 ile 2500 karakter arasında olmalıdır.' });
        return;
      }
      const result = await callElevenLabsTts(text, req.body?.voiceId);
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ElevenLabs seslendirme üretilemedi.';
      const status = msg.includes('tanımlı değil') ? 400 : 502;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/audio/synthesize', requireAuth, async (req, res) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (!text || text.length > 2500) {
        res.status(400).json({ error: 'Seslendirilecek metin 1 ile 2500 karakter arasında olmalıdır.' });
        return;
      }

      const providerReq =
        req.body?.provider === 'edge_tts' ||
        req.body?.provider === 'ema_local' ||
        req.body?.provider === 'windows_local' ||
        req.body?.provider === 'elevenlabs' ||
        req.body?.provider === 'gemini' ||
        req.body?.provider === 'openai' ||
        req.body?.provider === 'cartesia' ||
        req.body?.provider === 'fish_audio'
          ? (req.body.provider as
              | 'edge_tts'
              | 'ema_local'
              | 'windows_local'
              | 'elevenlabs'
              | 'gemini'
              | 'openai'
              | 'cartesia'
              | 'fish_audio')
          : 'auto';
      const hasElevenLabs = Boolean((getProviderCredential('ELEVENLABS_API_KEY') || '').trim());
      const hasGemini = Boolean((getProviderCredential('GEMINI_API_KEY') || '').trim());
      const hasOpenAi = Boolean((getProviderCredential('OPENAI_API_KEY') || '').trim());
      const hasCartesia = Boolean((getProviderCredential('CARTESIA_API_KEY') || '').trim());
      const hasFishAudio = Boolean((getProviderCredential('FISH_AUDIO_API_KEY') || '').trim());
      const edgeVoiceId =
        typeof req.body?.edgeVoiceId === 'string' ? req.body.edgeVoiceId : undefined;
      const geminiVoiceName =
        typeof req.body?.geminiVoiceName === 'string' &&
        ['Kore', 'Charon', 'Fenrir', 'Puck', 'Zephyr'].includes(req.body.geminiVoiceName)
          ? (req.body.geminiVoiceName as 'Kore' | 'Charon' | 'Fenrir' | 'Puck' | 'Zephyr')
          : 'Kore';
      const style =
        typeof req.body?.style === 'string' ? req.body.style : 'Doğal Türkçe sinematik anlatım';
      const secondSpeakerText =
        typeof req.body?.secondSpeakerText === 'string' && req.body.secondSpeakerText.trim()
          ? req.body.secondSpeakerText.trim()
          : undefined;
      const secondVoiceName =
        typeof req.body?.secondVoiceName === 'string' &&
        ['Kore', 'Charon', 'Fenrir', 'Puck', 'Zephyr'].includes(req.body.secondVoiceName)
          ? (req.body.secondVoiceName as 'Kore' | 'Charon' | 'Fenrir' | 'Puck' | 'Zephyr')
          : undefined;

      const speed = typeof req.body?.speed === 'number' && Number.isFinite(req.body.speed)
        ? Math.max(0.75, Math.min(1.35, req.body.speed)) : 1;
      const voiceRole = req.body?.voiceRole;
      if (!secondSpeakerText && (providerReq === 'auto' || providerReq === 'ema_local') && voiceRole === 'male') {
        res.json(await synthesizeTurkishMaleSpeech(text, speed));
        return;
      }
      if (!secondSpeakerText && providerReq === 'auto' && voiceRole === 'female') {
        if (isEmaAvailable()) {
          try {
            res.json(await synthesizeEmaSpeech(text, speed));
            return;
          } catch {
            // Keep the requested voice role on fallback.
          }
        }
        res.json(await synthesizeEdgeTts(text, 'tr-TR-EmelNeural'));
        return;
      }
      if (providerReq === 'ema_local') {
        if (secondSpeakerText) {
          res.status(400).json({ error: 'EMA Lightning tek konuşmacı destekler.' });
          return;
        }
        res.json(await synthesizeEmaSpeech(text, speed));
        return;
      }

      // Explicit provider selections (Pro Paid + Budget + Free)
      if (providerReq === 'windows_local') {
        if (secondSpeakerText) {
          res.status(400).json({ error: 'Windows Türkçe ses tek konuşmacı destekler.' });
          return;
        }
        res.json(await synthesizeWindowsSpeech(text,
          voiceRole === 'male' ? 'Male' : voiceRole === 'female' ? 'Female' : undefined, speed));
        return;
      }

      if (providerReq === 'elevenlabs') {
        const el = await callElevenLabsTts(text, req.body?.elevenlabsVoiceId);
        res.json(el);
        return;
      }

      if (providerReq === 'openai') {
        const oa = await synthesizeOpenAiTts(text);
        res.json(oa);
        return;
      }

      if (providerReq === 'cartesia') {
        const ct = await synthesizeCartesiaTts(text);
        res.json(ct);
        return;
      }

      if (providerReq === 'fish_audio') {
        const fa = await synthesizeFishAudioTts(text);
        res.json(fa);
        return;
      }

      if (providerReq === 'edge_tts') {
        try {
          const edge = await synthesizeEdgeTts(text, edgeVoiceId);
          res.json(edge);
          return;
        } catch (edgeErr) {
          if (hasGemini) {
            const fallback = await generateTurkishVoiceover({
              text,
              voiceName: geminiVoiceName,
              style,
            });
            res.json({
              base64Audio: fallback.base64Wav,
              mimeType: fallback.mimeType,
              provider: 'gemini',
              modelUsed: fallback.modelUsed,
              voiceLabel: `Gemini ${geminiVoiceName}`,
              fallbackNotice: `Edge-TTS bulut ağında yanıt vermedi (${edgeErr instanceof Error ? edgeErr.message : 'zaman aşımı'}), otomatik ücretsiz kota Gemini 3.8 TTS devreye alındı.`,
            });
            return;
          }
          throw edgeErr;
        }
      }

      if (providerReq === 'gemini') {
        const geminiAudio = await generateTurkishVoiceover({
          text,
          voiceName: geminiVoiceName,
          style,
          secondSpeakerText,
          secondVoiceName,
        });
        res.json({
          base64Audio: geminiAudio.base64Wav,
          mimeType: geminiAudio.mimeType,
          provider: 'gemini',
          modelUsed: geminiAudio.modelUsed,
          voiceLabel: `Gemini ${geminiVoiceName}`,
        });
        return;
      }

      // providerReq === 'auto': HONOR USER'S ROUTING CHOICE FIRST, THEN FREE-FIRST -> PRO PAID WATERFALL
      const savedRouting = getSavedRouting();
      if (!secondSpeakerText) {
        if (savedRouting?.tts === 'elevenlabs_v2' && hasElevenLabs) {
          try {
            res.json(await callElevenLabsTts(text, req.body?.elevenlabsVoiceId));
            return;
          } catch {
            // Fall through
          }
        }
        if (savedRouting?.tts === 'cartesia_sonic' && hasCartesia) {
          try {
            res.json(await synthesizeCartesiaTts(text));
            return;
          } catch {
            // Fall through
          }
        }
        if (savedRouting?.tts === 'openai_tts' && hasOpenAi) {
          try {
            res.json(await synthesizeOpenAiTts(text));
            return;
          } catch {
            // Fall through
          }
        }
        if (savedRouting?.tts === 'fish_audio' && hasFishAudio) {
          try {
            res.json(await synthesizeFishAudioTts(text));
            return;
          } catch {
            // Fall through
          }
        }
      }

      if (!secondSpeakerText && isEmaAvailable() && (savedRouting?.tts !== 'gemini_tts' || !hasGemini)) {
        try {
          res.json(await synthesizeEmaSpeech(text, speed));
          return;
        } catch {
          // Continue through the existing speech providers.
        }
      }

      // Tier #1 ($0 FREE, Zero Key): Edge-TTS Neural Turkish (single speaker)
      let edgeNotice: string | undefined;
      if (!secondSpeakerText && savedRouting?.tts !== 'gemini_tts') {
        try {
          const edge = await synthesizeEdgeTts(text, edgeVoiceId);
          res.json(edge);
          return;
        } catch {
          edgeNotice = 'Edge-TTS yanıt vermedi. Alternatif ses motoru kullanıldı.';
        }
      }

      if (!secondSpeakerText && process.platform === 'win32' &&
          (savedRouting?.tts !== 'gemini_tts' || !hasGemini)) {
        try {
          res.json({ ...await synthesizeWindowsSpeech(text), fallbackNotice: edgeNotice });
          return;
        } catch (error) {
          if (!hasGemini && !hasOpenAi && !hasFishAudio && !hasCartesia && !hasElevenLabs) throw error;
        }
      }

      // Tier #2 ($0 Free Tier): Gemini 3.8 Flash Lite TTS
      if (hasGemini) {
        try {
          const geminiAudio = await generateTurkishVoiceover({
            text,
            voiceName: geminiVoiceName,
            style,
            secondSpeakerText,
            secondVoiceName,
          });
          res.json({
            base64Audio: geminiAudio.base64Wav,
            mimeType: geminiAudio.mimeType,
            provider: 'gemini',
            modelUsed: geminiAudio.modelUsed,
            voiceLabel: `Gemini ${geminiVoiceName}`,
            fallbackNotice: edgeNotice,
          });
          return;
        } catch (gemErr) {
          const gemMsg = gemErr instanceof Error ? gemErr.message : 'kota';
          if (hasOpenAi) {
            const oa = await synthesizeOpenAiTts(text);
            res.json({
              ...oa,
              fallbackNotice: `Ücretsiz katmanlar yanıt vermedi (${gemMsg}), otomatik OpenAI TTS-1 HD devreye alındı.`,
            });
            return;
          }
          if (hasFishAudio) {
            const fa = await synthesizeFishAudioTts(text);
            res.json({
              ...fa,
              fallbackNotice: `Ücretsiz katmanlar yanıt vermedi (${gemMsg}), otomatik Fish Audio devreye alındı.`,
            });
            return;
          }
          if (hasCartesia) {
            const ct = await synthesizeCartesiaTts(text);
            res.json({
              ...ct,
              fallbackNotice: `Ücretsiz katmanlar yanıt vermedi (${gemMsg}), otomatik Cartesia Sonic-2 devreye alındı.`,
            });
            return;
          }
          if (hasElevenLabs) {
            const el = await callElevenLabsTts(text, req.body?.elevenlabsVoiceId);
            res.json({
              ...el,
              fallbackNotice: `Ücretsiz katmanlar yanıt vermedi (${gemMsg}), otomatik ElevenLabs devreye alındı.`,
            });
            return;
          }
          throw gemErr;
        }
      }

      // Tier #3+ (Configured Budget -> Pro Paid Cloud TTS)
      if (hasOpenAi) {
        res.json(await synthesizeOpenAiTts(text));
        return;
      }
      if (hasFishAudio) {
        res.json(await synthesizeFishAudioTts(text));
        return;
      }
      if (hasCartesia) {
        res.json(await synthesizeCartesiaTts(text));
        return;
      }
      if (hasElevenLabs) {
        res.json(await callElevenLabsTts(text, req.body?.elevenlabsVoiceId));
        return;
      }

      throw new Error(
        'Aktif ses motoruna ulaşılamadı. GEMINI_API_KEY, OPENAI_API_KEY, CARTESIA_API_KEY, FISH_AUDIO_API_KEY veya ELEVENLABS_API_KEY tanımlayın.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Türkçe seslendirme üretilirken hata oluştu.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/ai/tts', requireAuth, async (req, res) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (!text || text.length > 2500) {
        res.status(400).json({ error: 'Seslendirilecek metin 1 ile 2500 karakter arasında olmalıdır.' });
        return;
      }
      const voiceName = req.body?.voiceName || 'Kore';
      const style = typeof req.body?.style === 'string' ? req.body.style : '';
      const secondSpeakerText =
        typeof req.body?.secondSpeakerText === 'string' ? req.body.secondSpeakerText : undefined;
      const secondVoiceName = req.body?.secondVoiceName || undefined;

      const audio = await generateTurkishVoiceover({
        text,
        voiceName,
        style,
        secondSpeakerText,
        secondVoiceName,
      });
      res.json(audio);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Türkçe seslendirme üretilirken hata oluştu.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/ai/channel-strategy', requireAuth, async (_req, res) => {
    try {
      const videos = studioDb.listVideos();
      const strategy = await generateChannelStrategy(videos);
      res.json(strategy);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Strateji analizi oluşturulamadı.';
      res.status(500).json({ error: msg });
    }
  });

  // External Free & Cheapest Multi-Provider API Hub (Server-side secrets only)
  function getSavedRouting(): ProviderRoutingConfig | null {
    const raw = studioDb.getMeta('provider_routing');
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as unknown;
      return isValidRouting(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  const credentialFields = listProviderCredentialFields();
  app.get('/api/settings/credentials', requireAuth, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(credentialFields.map((field) => ({
      ...field, source: getCredentialSource(field.name),
    })));
  });

  app.put('/api/settings/credentials/:name', requireAuth, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const field = credentialFields.find(({ name }) => name === req.params.name);
    if (!field) {
      res.status(404).json({ error: 'API sağlayıcısı bulunamadı.' });
      return;
    }
    const value = typeof req.body?.value === 'string' ? req.body.value.trim() : '';
    if (req.body?.value === null) {
      removeProviderCredential(field.name);
    } else if (value.length >= 4 && value.length <= 2048 && !/\s|[\x00-\x1f\x7f]/.test(value)) {
      saveProviderCredential(field.name, value);
    } else {
      res.status(400).json({ error: 'Sağlayıcıdan aldığınız API anahtarını tek satır olarak girin.' });
      return;
    }
    res.json({ ...field, source: getCredentialSource(field.name) });
  });

  app.get('/api/providers/status', requireAuth, (_req, res) => {
    res.json(getProvidersSnapshot(getSavedRouting()));
  });

  app.put('/api/providers/routing', requireAuth, (req, res) => {
    const body = req.body as unknown;
    if (!isValidRouting(body)) {
      res.status(400).json({ error: 'Geçersiz sağlayıcı yönlendirme yapılandırması.' });
      return;
    }
    studioDb.setMeta('provider_routing', JSON.stringify(body));
    res.json(getProvidersSnapshot(body));
  });

  app.post('/api/providers/test-llm', requireAuth, async (req, res) => {
    try {
      const providerId = typeof req.body?.providerId === 'string' ? req.body.providerId : 'gemini_hydrogen';
      const promptTr = typeof req.body?.promptTr === 'string' ? req.body.promptTr.slice(0, 600) : '';
      const result = await testExternalLlm(providerId, promptTr);
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'LLM bağlantı testi başarısız oldu.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/providers/generate-image', requireAuth, async (req, res) => {
    try {
      const saved = getSavedRouting();
      const providerId =
        typeof req.body?.providerId === 'string' && req.body.providerId.trim()
          ? req.body.providerId.trim()
          : saved?.image && saved.image !== 'pollinations_free'
            ? saved.image
            : isLocalSceneImageReady() && !getProviderCredential('POLLINATIONS_API_KEY')
              ? 'local_sd' : 'pollinations_free';
      const promptEn = typeof req.body?.promptEn === 'string' ? req.body.promptEn.trim() : '';
      if (promptEn.length < 4 || promptEn.length > 1200) {
        res.status(400).json({ error: 'Görsel istemi 4 ile 1200 karakter arasında olmalıdır.' });
        return;
      }
      const aspectRatio = req.body?.aspectRatio === '16:9' ? '16:9' : '9:16';
      const generated = providerId === 'local_sd'
        ? await generateLocalSceneImage(promptEn, aspectRatio)
        : await generateSceneImageExternal(providerId, promptEn, aspectRatio);

      // Optionally persist onto a project scene if videoId & sceneNumber are provided
      let updatedVideo: VideoProject | undefined;
      if (typeof req.body?.videoId === 'string' && typeof req.body?.sceneNumber === 'number') {
        updatedVideo = studioDb.setSceneImage(req.body.videoId, req.body.sceneNumber, generated.dataUrl) ?? undefined;
      }

      res.json({ ...generated, video: updatedVideo });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Harici görsel üretimi başarısız oldu.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/providers/generate-video', requireAuth, async (req, res) => {
    try {
      const saved = getSavedRouting();
      const providerId =
        typeof req.body?.providerId === 'string' && req.body.providerId.trim()
          ? req.body.providerId.trim()
          : saved?.video || 'auto_cheapest';
      const promptEn = typeof req.body?.promptEn === 'string' ? req.body.promptEn.trim() : '';
      if (promptEn.length < 4 || promptEn.length > 1200) {
        res.status(400).json({ error: 'Video istemi 4 ile 1200 karakter arasında olmalıdır.' });
        return;
      }
      const aspectRatio = req.body?.aspectRatio === '16:9' ? '16:9' : '9:16';
      const persistedSettings = studioDb.getSettings();
      const cinematicMotion =
        typeof req.body?.cinematicMotion === 'boolean'
          ? req.body.cinematicMotion
          : Boolean(persistedSettings.cinematicMotion);
      const outputQuality =
        req.body?.outputQuality === 'draft' ||
        req.body?.outputQuality === 'hd' ||
        req.body?.outputQuality === '4k'
          ? req.body.outputQuality
          : normalizeVideoOutputQuality(persistedSettings.videoOutputQuality);
      const generated = await generateSceneVideoExternal(providerId, promptEn, aspectRatio, {
        cinematicMotion,
        outputQuality,
      });

      let updatedVideo: VideoProject | undefined;
      if (
        typeof req.body?.videoId === 'string' &&
        typeof req.body?.sceneNumber === 'number' &&
        generated.videoUrl.startsWith('https://')
      ) {
        const existing = studioDb.getVideo(req.body.videoId);
        if (existing) {
          const nextScenes = existing.scenes.map((sc) =>
            sc.sceneNumber === req.body.sceneNumber
              ? { ...sc, videoClipUrl: generated.videoUrl }
              : sc
          );
          updatedVideo = studioDb.saveVideo({ ...existing, scenes: nextScenes });
        }
      }

      res.json({ ...generated, video: updatedVideo });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Harici hareketli video üretilemedi.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/providers/search-stock', requireAuth, async (req, res) => {
    try {
      const providerId =
        req.body?.providerId === 'pixabay_free' ? 'pixabay_free' : 'pexels_free';
      const query = typeof req.body?.query === 'string' ? req.body.query.slice(0, 120) : 'city night';
      const orientation = req.body?.orientation === 'landscape' ? 'landscape' : 'portrait';
      const items = await searchCommercialStockVideos(providerId, query, orientation);
      res.json({ items });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ücretsiz stok video araması başarısız.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/providers/pexels-suggest', requireAuth, async (req, res) => {
    try {
      const videoId = typeof req.body?.videoId === 'string' ? req.body.videoId.trim() : '';
      if (!videoId) {
        res.status(400).json({ error: 'Geçerli bir videoId gereklidir.' });
        return;
      }
      const existing = studioDb.getVideo(videoId);
      if (!existing) {
        res.status(404).json({ error: 'Video projesi bulunamadı.' });
        return;
      }
      const sceneNumber =
        typeof req.body?.sceneNumber === 'number' && Number.isInteger(req.body.sceneNumber)
          ? req.body.sceneNumber
          : undefined;
      const perScene =
        typeof req.body?.perScene === 'number'
          ? Math.min(6, Math.max(1, Math.round(req.body.perScene)))
          : 4;
      const result = await suggestPexelsBrollForScript(existing, { sceneNumber, perScene });
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Pexels B-roll önerileri alınamadı.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/providers/pexels-autofetch', requireAuth, async (req, res) => {
    try {
      const videoId = typeof req.body?.videoId === 'string' ? req.body.videoId.trim() : '';
      if (!videoId) {
        res.status(400).json({ error: 'Geçerli bir videoId gereklidir.' });
        return;
      }
      const existing = studioDb.getVideo(videoId);
      if (!existing) {
        res.status(404).json({ error: 'Video projesi bulunamadı.' });
        return;
      }
      const overwriteExisting = Boolean(req.body?.overwriteExisting);
      const sceneNumbers = Array.isArray(req.body?.sceneNumbers)
        ? (req.body.sceneNumbers as unknown[]).filter(
            (n): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0
          )
        : undefined;

      const result = await autoFetchPexelsBrollForProject(existing, {
        overwriteExisting,
        sceneNumbers,
      });
      const saved = studioDb.saveVideo({
        ...existing,
        scenes: result.updatedScenes,
      });
      res.json({
        video: saved,
        attachedCount: result.attachedCount,
        skippedCount: result.skippedCount,
        sceneMatches: result.sceneMatches,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Pexels otomatik B-roll eşleştirmesi başarısız.';
      res.status(400).json({ error: msg });
    }
  });

  // Safe allowlisted download endpoint for Windows Python / PowerShell automation kit files
  app.get('/generated-motion/:filename', (req, res) => {
    const filename = String(req.params.filename);
    if (!/^[a-f0-9-]{36}\.mp4$/.test(filename)) {
      res.sendStatus(404);
      return;
    }
    res.set('Cache-Control', 'private, max-age=86400');
    res.sendFile(filename, { root: sceneMotionDirectory }, (error) => {
      if (error && !res.headersSent) res.sendStatus(404);
    });
  });

  app.post('/api/reels/:id/scenes/:sceneNumber/motion', requireAuth,
    express.raw({ type: 'application/octet-stream', limit: '20mb' }), async (req, res) => {
      const id = String(req.params.id);
      const sceneNumber = Number(req.params.sceneNumber);
      const project = studioDb.getVideo(id);
      const scene = project?.scenes.find((item) => item.sceneNumber === sceneNumber);
      if (!project || !scene || !Buffer.isBuffer(req.body)) {
        res.status(400).json({ error: 'Sahneyi ve görsel dosyasını kontrol edin.' });
        return;
      }
      const submittedPrompt = scene.visualPromptEn;
      let filename: string | undefined;
      try {
        filename = await generateSceneMotion(req.body, submittedPrompt, project.aspectRatio);
        const latest = studioDb.getVideo(id);
        const latestScene = latest?.scenes.find((item) => item.sceneNumber === sceneNumber);
        if (!latest || !latestScene || latestScene.visualPromptEn !== submittedPrompt ||
            latestScene.videoClipUrl !== scene.videoClipUrl || latestScene.previewImageUrl !== scene.previewImageUrl) {
          throw new ReelsError('Sahne işlem sırasında değişti. Yeniden deneyin.', 409);
        }
        const scenes = latest.scenes.map((item) => item.sceneNumber === sceneNumber
          ? { ...item, videoClipUrl: '/generated-motion/' + filename }
          : item);
        res.json({ video: studioDb.saveVideo({ ...latest, scenes }) });
      } catch (error) {
        if (filename) await unlink(path.join(sceneMotionDirectory, filename)).catch(() => {});
        if (error instanceof ReelsError) res.status(error.status).json({ error: error.message });
        else res.status(500).json({ error: 'Sahne projeye kaydedilemedi.' });
      }
    });


  app.post('/api/reels/render', requireAuth, express.raw({ type: 'application/octet-stream', limit: '80mb' }), async (req, res) => {
    let options;
    try {
      options = JSON.parse(decodeURIComponent(req.get('X-Reels-Options') || ''));
    } catch {
      res.status(400).json({ error: 'Video üretim seçenekleri okunamadı.' });
      return;
    }
    if (!options || !Buffer.isBuffer(req.body)) {
      res.status(400).json({ error: 'Kaynak dosya ve üretim seçenekleri gerekli.' });
      return;
    }
    const option = (name: string) => typeof options[name] === 'string' ? options[name].trim() as string : '';
    try {
      const video = await renderReels(req.body, option('source'), option('text'), option('prompt'), option('voice'));
      res.set('Cache-Control', 'no-store').type('mp4').send(video);
    } catch (error) {
      if (error instanceof ReelsError) res.status(error.status).json({ error: error.message });
      else res.status(500).json({ error: 'MP4 hazırlanamadı.' });
    }
  });


  app.post('/api/reels/assemble', requireAuth, express.raw({ type: 'application/octet-stream', limit: '80mb' }), async (req, res) => {
    const lengths = (req.get('X-Reels-Lengths') || '').split(',').map(Number);
    if (!Buffer.isBuffer(req.body)) {
      res.status(400).json({ error: 'Birleştirilecek sahneler gerekli.' });
      return;
    }
    try {
      const video = await assembleReels(req.body, lengths);
      res.set('Cache-Control', 'no-store').type('mp4').send(video);
    } catch (error) {
      if (error instanceof ReelsError) res.status(error.status).json({ error: error.message });
      else res.status(500).json({ error: 'MP4 birleştirilemedi.' });
    }
  });


  app.get('/api/export/kit/:fileId', requireAuth, (req, res) => {
    const fileId = String(req.params.fileId);
    const kitFile = WINDOWS_KIT_FILES.find((f) => f.id === fileId);
    if (!kitFile) {
      res.status(404).json({ error: 'Dosya bulunamadı.' });
      return;
    }
    const safeFilename = path.basename(kitFile.filename);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.send(kitFile.content);
  });

  // Vite middleware in dev, static dist in production
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API adresi bulunamadı.' });
  });
  app.use('/api', (error: Error & { status?: number }, _req: express.Request,
    res: express.Response, _next: express.NextFunction) => {
    const status = error.status === 400 || error.status === 413 ? error.status : 500;
    if (status === 500) console.error('API isteği başarısız:', error.name);
    res.status(status).json({
      error: status === 413 ? 'İstek boyutu sınırı aşıldı.'
        : status === 400 ? 'Geçersiz JSON isteği.' : 'İstek işlenemedi.',
    });
  });

  if (process.env.NODE_ENV !== 'production' && !process.argv.includes('--production')) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`PARS AI STUDIO sunucusu http://${HOST}:${PORT} üzerinde çalışıyor.`);
  });
}

startServer().catch((err) => {
  console.error('Sunucu başlatma hatası:', err);
  process.exit(1);
});
