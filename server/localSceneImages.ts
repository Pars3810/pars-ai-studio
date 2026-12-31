import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'PARS AI Studio', 'diffusion');
const executable = process.env.PARS_SD_CLI || (root && path.join(root, 'sd-cli.exe'));
const checkpoint = process.env.PARS_SD_MODEL || (root && path.join(root, 'sd15.safetensors'));
export const sceneImageDirectory = path.resolve(process.env.PARS_DATA_DIR || 'data', 'generated-scenes');
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
let queue: Promise<unknown> = Promise.resolve();

export function isLocalSceneImageReady() {
  return Boolean(executable && checkpoint && existsSync(executable) && existsSync(checkpoint));
}

export function generateLocalSceneImage(prompt: string, aspectRatio: '9:16' | '16:9') {
  if (!executable || !checkpoint || !isLocalSceneImageReady()) {
    throw new Error('Yerel görsel motoru veya Stable Diffusion modeli bulunamadı.');
  }
  const cli = executable;
  const model = checkpoint;
  const result = queue.then(async () => {
    await mkdir(sceneImageDirectory, { recursive: true });
    const filename = randomUUID() + '.png';
    const output = path.join(sceneImageDirectory, filename);
    const vertical = aspectRatio === '9:16';
    try {
      await run(cli, [
        '-m', model, '-o', output,
        '-p', prompt + ', cinematic film still, natural lighting, coherent composition',
        '-n', 'text, captions, watermark, blurry, distorted anatomy, duplicate people',
        '-W', vertical ? '448' : '768', '-H', vertical ? '768' : '448',
        '--steps', '18', '--cfg-scale', '6.5',
      ], { windowsHide: true, timeout: 180_000, maxBuffer: 2 * 1024 * 1024 });
      const image = await readFile(output);
      if (!image.subarray(0, 8).equals(pngSignature) || image.length < 1024) throw new Error('Invalid PNG');
      return {
        dataUrl: `/generated-scenes/${filename}`, provider: 'Yerel Stable Diffusion',
        modelUsed: 'Stable Diffusion 1.5', estimatedUsd: 0,
      };
    } catch (error) {
      await rm(output, { force: true }).catch(() => {});
      console.error('Yerel sahne görseli üretilemedi:', (error as NodeJS.ErrnoException).code || (error as Error).name);
      throw new Error('Yerel görsel üretilemedi. GPU belleğini boşaltıp tekrar deneyin.');
    }
  });
  queue = result.catch(() => {});
  return result;
}
