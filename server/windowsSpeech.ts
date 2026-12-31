import { execFile } from 'node:child_process';
import path from 'node:path';

const speechScript = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$request = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd())) | ConvertFrom-Json
$text = $request.text
$synthesizer = [Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
$streamType = [Windows.Media.SpeechSynthesis.SpeechSynthesisStream,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
$voice = $synthesizer::AllVoices | Where-Object {
    $_.Language -eq 'tr-TR' -and (!$request.gender -or $_.Gender.ToString() -eq $request.gender)
} | Select-Object -First 1
if (!$voice) { exit 2 }
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and
    $_.GetGenericArguments().Length -eq 1 -and $_.GetParameters().Length -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name.StartsWith('IAsyncOperation')
} | Select-Object -First 1
$speech = $synthesizer::new()
$audio = [IO.MemoryStream]::new()
try {
    $speech.Voice = $voice
    $speech.Options.SpeakingRate = [double]$request.speed
    $operation = $speech.SynthesizeTextToStreamAsync($text)
    $task = $asTask.MakeGenericMethod($streamType).Invoke($null, @($operation))
    $task.GetAwaiter().GetResult() | Out-Null
    $stream = $task.Result
    $reader = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream.GetInputStreamAt(0))
    try { $reader.CopyTo($audio) } finally { $reader.Dispose(); $stream.Dispose() }
    [Console]::Write([Convert]::ToBase64String($audio.ToArray()))
} finally {
    $speech.Dispose()
    $audio.Dispose()
}
`;

export function synthesizeWindowsSpeech(text: string, gender?: 'Male' | 'Female', speed = 1) {
  if (process.platform !== 'win32') {
    throw new Error('Yerel Türkçe seslendirme Windows üzerinde kullanılabilir.');
  }

  const executable = path.join(process.env.SystemRoot || 'C:\\Windows',
    'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = Buffer.from(speechScript, 'utf16le').toString('base64');
  return new Promise<{
    base64Audio: string;
    mimeType: 'audio/wav';
    provider: 'windows_local';
    modelUsed: string;
    voiceLabel: string;
  }>((resolve, reject) => {
    const child = execFile(executable, ['-NoProfile', '-NonInteractive', '-EncodedCommand', script],
      { windowsHide: true, timeout: 30_000, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout) => {
        if (error?.code === 2) {
          reject(new Error(gender === 'Male'
            ? 'Windows’ta Türkçe erkek sesi bulunamadı. Tolga sesini yükleyin.'
            : 'Windows Ayarları üzerinden Türkçe metin okuma sesi yükleyin.'));
          return;
        }
        const base64Audio = stdout.trim();
        const audio = Buffer.from(base64Audio, 'base64');
        if (error || audio.length <= 44 || audio.toString('ascii', 0, 4) !== 'RIFF') {
          reject(new Error('Windows Türkçe ses motoru WAV üretemedi.'));
          return;
        }
        resolve({
          base64Audio,
          mimeType: 'audio/wav',
          provider: 'windows_local',
          modelUsed: 'Windows Speech Synthesis',
          voiceLabel: gender === 'Male' ? 'Windows Türkçe · Erkek' : 'Windows Türkçe',
        });
      });
    child.stdin?.on('error', reject);
    child.stdin?.end(Buffer.from(JSON.stringify({ text, gender, speed }), 'utf8').toString('base64'));
  });
}
