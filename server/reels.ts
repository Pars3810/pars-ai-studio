import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { constants, existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { synthesizeEmaSpeech } from './emaSpeech.ts';
import { synthesizeWindowsSpeech } from './windowsSpeech.ts';
import { synthesizeEdgeTts } from './providers.ts';

const execute = promisify(execFile);
const adapter = fileURLToPath(new URL('./reelsMotion.py', import.meta.url));
const comfy = process.env.PARS_COMFYUI_DIR?.trim() ||
  path.join(os.homedir(), 'Documents', 'Codex', '2026-11-30', 'skyre', 'work', 'ComfyUI');
const python = path.join(comfy, '.venv', 'Scripts', 'python.exe');
const edgePython = process.env.PARS_EDGE_PYTHON?.trim() ||
  path.join(os.homedir(), 'Documents', 'Codex', '2026-11-21',
    'https-github-com-chamanrajragu-purffle-shorts', 'work', 'purffle-shorts', '.venv', 'Scripts', 'python.exe');
const videoFormats = 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpegts,mpeg';
const localInput = ['-protocol_whitelist', 'file'];
let busy = false;

export class ReelsError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function stamp(seconds: number) {
  const ms = Math.round(seconds * 1000);
  return new Date(ms).toISOString().slice(11, 23).replace('.', ',');
}

export async function renderReels(media: Buffer, source: string, text: string, prompt: string, voice: string) {
  if (busy) throw new ReelsError('Stüdyo başka bir MP4 hazırlıyor. İş bitince tekrar deneyin.', 409);
  if (!media.length || !['image', 'video'].includes(source) || !text || text.length > 1200 ||
      !['ema', 'tolga', 'emel'].includes(voice) || (source === 'image' && (!prompt || prompt.length > 1800))) {
    throw new ReelsError('Medya, Türkçe anlatım ve seçilen kaynağın hareket tarifini kontrol edin.', 400);
  }
  if (source === 'image' && !existsSync(python)) {
    throw new ReelsError('SkyReels ortamı bulunamadı. PARS_COMFYUI_DIR ayarını kontrol edin.', 503);
  }

  busy = true;
  let workspace: string | undefined;
  let step = 'Çalışma klasörü';
  try {
    workspace = await mkdtemp(path.join(os.tmpdir(), 'pars-reels-'));
    const cwd = workspace;
    const run = (program: string, args: string[], timeout = 180_000) =>
      execute(program, args, { cwd, timeout, windowsHide: true });
    const probe = async (file: string, selector: string) => {
      const { stdout } = await run('ffprobe', ['-v', 'error', ...localInput,
        '-format_whitelist', selector === 'v:0' ? videoFormats : 'wav,mp3,aac', '-select_streams', selector,
        '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', file]);
      const result = JSON.parse(stdout);
      return result.streams?.length ? Number(result.format?.duration) : NaN;
    };

    const input = source === 'image' ? 'source.png' : 'source.mp4';
    await writeFile(path.join(cwd, input), media);
    step = 'Türkçe ses';
    if (voice === 'emel' && existsSync(edgePython)) {
      await run(edgePython, ['-B', '-m', 'edge_tts', '--voice', 'tr-TR-EmelNeural',
        '--text', text, '--write-media', 'narration'], 45_000);
    } else {
      const audio = voice === 'ema' ? await synthesizeEmaSpeech(text, 1)
        : voice === 'tolga' ? await synthesizeWindowsSpeech(text, 'Male', 1)
        : await synthesizeEdgeTts(text, 'tr-TR-EmelNeural');
      await writeFile(path.join(cwd, 'narration'), Buffer.from(audio.base64Audio, 'base64'));
    }
    const duration = await probe('narration', 'a:0');
    if (!Number.isFinite(duration) || duration <= 0 || duration > 90) {
      throw new ReelsError('Anlatım süresi 90 saniyeyi aşmamalı.', 400);
    }

    let clip = input;
    if (source === 'image') {
      step = 'SkyReels hareket üretimi';
      if (duration > 97 / 24 * 1.6) {
        throw new ReelsError('SkyReels için bu cümle uzun. Anlatımı kısa planlara bölün veya hazır klip seçin.', 400);
      }
      const frames = Math.min(97, Math.max(49, Math.ceil((duration * 24 - 1) / 4) * 4 + 1));
      await run(python, ['-B', adapter, comfy, cwd, prompt, String(frames)], 600_000);
      clip = 'movement_00001_.mp4';
    }
    step = 'Hareketli klip doğrulaması';
    const clipDuration = await probe(clip, 'v:0');
    if (!Number.isFinite(clipDuration) || clipDuration <= 0) {
      throw new ReelsError('Okunabilir bir hareketli video seçin.', 400);
    }
    if (duration > clipDuration * 1.6) {
      throw new ReelsError('Klip anlatıma göre kısa. Daha uzun klip seçin veya anlatımı kısa sahnelere bölün.', 400);
    }

    step = 'Altyazı ve FFmpeg montajı';
    const chunks = text.match(/\S+(?:\s+\S+){0,5}/g) ?? [text];
    const weight = chunks.reduce((sum, part) => sum + part.length, 0);
    let elapsed = 0;
    const srt = chunks.map((part, index) => {
      const start = elapsed;
      elapsed += duration * part.length / weight;
      return [String(index + 1), stamp(start), stamp(elapsed), part.replace(/[<>]/g, '')];
    }).map(([index, start, end, part]) => index + '\n' + start + ' --> ' + end + '\n' + part + '\n').join('\n');
    await writeFile(path.join(cwd, 'reels.srt'), srt, 'utf8');
    const videoFilter = 'setpts=' + Math.max(1, duration / clipDuration).toFixed(5) +
      '*PTS,fps=30,scale=1080:1920:force_original_aspect_ratio=increase:force_divisible_by=2,' +
      'crop=1080:1920,setsar=1,tpad=stop_mode=clone:stop_duration=0.1,' +
      "subtitles=reels.srt:force_style='Fontname=Arial,Fontsize=18,Bold=-1,Outline=2,MarginV=50'";
    await run('ffmpeg', ['-nostdin', '-v', 'error', ...localInput,
      '-format_whitelist', videoFormats, '-i', clip, ...localInput,
      '-format_whitelist', 'wav,mp3,aac', '-i', 'narration',
      '-map', '0:v:0', '-map', '1:a:0', '-vf', videoFilter, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=7',
      '-t', duration.toFixed(3), '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-ar', '48000', '-b:a', '160k', '-movflags', '+faststart', 'reels.mp4']);
    return await readFile(path.join(cwd, 'reels.mp4'));
  } catch (error) {
    if (error instanceof ReelsError) throw error;
    console.error('PARS Reels:', step, (error as NodeJS.ErrnoException).code);
    throw new ReelsError(step + ' tamamlanamadı. Kaynağı ve yerel araçların çalıştığını kontrol edin.', 422);
  } finally {
    busy = false;
    if (workspace) await rm(workspace, { recursive: true, force: true }).catch(() => {});
  }
}



export async function assembleReels(payload: Buffer, lengths: unknown) {
  if (!Array.isArray(lengths) || lengths.length < 2 || lengths.length > 20 ||
      !lengths.every((length) => Number.isSafeInteger(length) && length > 0) ||
      lengths.reduce((total, length) => total + length, 0) !== payload.length) {
    throw new ReelsError('Birleştirmek için 2–20 geçerli sahne seçin.', 400);
  }
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'pars-reels-'));
  try {
    let offset = 0;
    const manifest: string[] = [];
    for (const [index, length] of lengths.entries()) {
      const filename = 'scene-' + index + '.mp4';
      await writeFile(path.join(cwd, filename), payload.subarray(offset, offset + length));
      offset += length;
      manifest.push("file '" + filename + "'");
    }
    await writeFile(path.join(cwd, 'scenes.txt'), manifest.join('\n') + '\n');
    await execute('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'concat', '-safe', '1',
      '-format_whitelist', 'concat,mov,mp4,m4a,3gp,3g2,mj2', '-protocol_whitelist', 'file',
      '-i', 'scenes.txt', '-map', '0:v:0', '-map', '0:a:0', '-c', 'copy',
      '-movflags', '+faststart', 'joined.mp4'], { cwd, timeout: 120_000, windowsHide: true });
    return await readFile(path.join(cwd, 'joined.mp4'));
  } catch {
    throw new ReelsError('Sahneler birleştirilemedi. MP4’leri bu panelde yeniden hazırlayın.', 422);
  } finally {
    await rm(cwd, { recursive: true, force: true }).catch(() => {});
  }
}


export const sceneMotionDirectory = path.resolve(process.env.PARS_DATA_DIR || 'data', 'generated-motion');

export async function generateSceneMotion(image: Buffer, prompt: string, aspectRatio: string) {
  if (!image.length || !prompt.trim()) throw new ReelsError('Sahne görseli ve hareket tarifi gerekli.', 400);
  if (!existsSync(python)) throw new ReelsError('Yerel SkyReels ortamı bulunamadı.', 503);
  if (busy) throw new ReelsError('Başka bir video hazırlanıyor. İş bitince tekrar deneyin.', 409);

  busy = true;
  let cwd: string | undefined;
  try {
    cwd = await mkdtemp(path.join(os.tmpdir(), 'pars-reels-'));
    await writeFile(path.join(cwd, 'source.png'), image);
    const motion = 'Preserve the composition, palette, and identity of the source image. ' + prompt.trim().slice(0, 1300) +
      ', continuous real movement within the scene, keep character identity and background stable, no cuts';
    await execute(python, ['-B', adapter, comfy, cwd, motion, '57', aspectRatio],
      { cwd, timeout: 600_000, windowsHide: true });
    const filename = randomUUID() + '.mp4';
    await mkdir(sceneMotionDirectory, { recursive: true });
    await copyFile(path.join(cwd, 'movement_00001_.mp4'), path.join(sceneMotionDirectory, filename), constants.COPYFILE_EXCL);
    return filename;
  } catch (error) {
    console.error('PARS SkyReels:', (error as NodeJS.ErrnoException).code);
    throw new ReelsError('SkyReels sahneyi üretemedi. Görseli ve yerel video motorunu kontrol edin.', 422);
  } finally {
    busy = false;
    if (cwd) await rm(cwd, { recursive: true, force: true }).catch(() => {});
  }
}

