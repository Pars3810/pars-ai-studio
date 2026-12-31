import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const script = fileURLToPath(new URL('./emaSpeech.py', import.meta.url));
const localAppData = process.env.LOCALAPPDATA;
const python = process.env.PARS_EMA_PYTHON?.trim() ||
  (localAppData && path.join(localAppData, 'PARS AI Studio', 'ema', 'Scripts', 'python.exe'));
let pending: Promise<unknown> = Promise.resolve();
let worker: { child: ChildProcessWithoutNullStreams; lines: ReturnType<typeof createInterface> } | undefined;
let idleTimer: ReturnType<typeof setTimeout> | undefined;

export function isEmaAvailable(): boolean {
  return Boolean(python && existsSync(python));
}

export function synthesizeEmaSpeech(text: string, speed: number) {
  if (!python || !isEmaAvailable()) throw new Error('EMA Lightning çalışma ortamı bulunamadı.');
  const executable = python;
  const result = pending.then(() => new Promise<string>((resolve, reject) => {
    clearTimeout(idleTimer);
    if (!worker) {
      const child = spawn(executable, [script], {
        windowsHide: true,
        env: { ...process.env, HF_HUB_DISABLE_TELEMETRY: '1', HF_HUB_DISABLE_XET: '1', PYTHONUTF8: '1', OMP_NUM_THREADS: '4' },
      });
      const current = { child, lines: createInterface({ input: child.stdout }) };
      worker = current;
      child.stderr.resume();
      child.stdin.on('error', () => {});
      child.once('close', () => {
        if (worker === current) worker = undefined;
      });
    }
    const current = worker;
    const { child, lines } = current;
    function cleanup() {
      clearTimeout(timer);
      child.off('error', fail);
      child.off('close', fail);
      lines.off('line', onLine);
    }
    function fail() {
      cleanup();
      if (worker === current) worker = undefined;
      child.kill();
      reject(new Error('EMA Lightning Türkçe WAV üretemedi. Python ortamını ve model kurulumunu kontrol edin.'));
    }
    function onLine(line: string) {
      try {
        const { audio } = JSON.parse(line) as { audio?: string };
        if (!audio || !audio.startsWith('UklGR')) return fail();
        cleanup();
        idleTimer = setTimeout(() => {
          if (worker === current) worker = undefined;
          child.stdin.end();
        }, 90_000).unref();
        resolve(audio);
      } catch {
        fail();
      }
    }
    const timer = setTimeout(fail, 120_000);
    child.once('error', fail);
    child.once('close', fail);
    lines.once('line', onLine);
    child.stdin.write(JSON.stringify({ text, speed }) + '\n', 'utf8', (error) => {
      if (error) fail();
    });
  }));
  pending = result.catch(() => {});
  return result.then((base64Audio) => ({
    base64Audio, mimeType: 'audio/wav', provider: 'ema_local' as const,
    modelUsed: 'EMA Lightning 1.1', voiceLabel: 'EMA Türkçe',
  }));
}
