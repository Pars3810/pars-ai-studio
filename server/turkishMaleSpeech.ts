import { execFile } from 'node:child_process';

export async function synthesizeTurkishMaleSpeech(text: string, speed: number) {
  const rate = Math.round((speed * 0.95 - 1) * 100);
  const audio = await new Promise<Buffer>((resolve, reject) => {
    const child = execFile('uvx', [
      '--from', 'edge-tts==7.4.1', 'edge-tts', '--file', '-',
      '--voice', 'tr-TR-AhmetNeural', `--rate=${rate >= 0 ? '+' : ''}${rate}%`,
      '--no-progress',
    ], {
      encoding: 'buffer',
      env: { ...process.env, PYTHONUTF8: '1' },
      maxBuffer: 8 * 1024 * 1024,
      timeout: 30_000,
      windowsHide: true,
    }, (error, stdout) => {
      if (error || stdout.length < 400) {
        reject(new Error('Ahmet Neural erkek sesi üretilemedi. İnternet bağlantısını ve uvx kurulumunu kontrol edip tekrar deneyin.'));
        return;
      }
      resolve(stdout);
    });
    child.stdin?.on('error', () => {
      // execFile reports command failures through its callback.
    });
    child.stdin?.end(text, 'utf8');
  });
  return {
    base64Audio: audio.toString('base64'),
    mimeType: 'audio/mpeg',
    provider: 'edge_tts' as const,
    modelUsed: 'Microsoft Edge Neural TTS',
    voiceLabel: 'Ahmet Neural · Türkçe',
  };
}
