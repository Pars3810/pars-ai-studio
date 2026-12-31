param([switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
$studioUrl = 'http://127.0.0.1:3000'
$studioDirectory = $PSScriptRoot

function Test-StudioReady {
    try {
        $status = Invoke-RestMethod "$studioUrl/api/auth/status" -TimeoutSec 2
        return ($status.needsSetup -is [bool] -and $status.configuredViaEnv -is [bool])
    } catch {
        return $false
    }
}

try {
    $ollama = Get-Command ollama.exe -ErrorAction SilentlyContinue
    if ($ollama) {
        try {
            Invoke-RestMethod 'http://127.0.0.1:11434/api/version' -TimeoutSec 2 | Out-Null
        } catch {
            Start-Process -FilePath $ollama.Source -ArgumentList 'serve' -WindowStyle Hidden
        }
    }

    if (-not (Test-StudioReady)) {
        if (-not (Test-Path -LiteralPath (Join-Path $studioDirectory 'dist/index.html'))) {
            throw 'Stüdyo derlemesi bulunamadı. Proje klasöründe npm run build çalıştırın.'
        }
        $node = Get-Command node.exe
        $server = Start-Process -FilePath $node.Source -ArgumentList '--import', 'tsx', 'server.ts', '--production' `
            -WorkingDirectory $studioDirectory -WindowStyle Hidden -PassThru
        $ready = $false
        for ($attempt = 0; $attempt -lt 30; $attempt++) {
            if (Test-StudioReady) {
                $ready = $true
                break
            }
            if ($server.HasExited) { break }
            Start-Sleep -Milliseconds 500
        }
        if (-not $ready) {
            throw 'Stüdyo 3000 numaralı portta başlatılamadı. Proje klasöründe npm start ile hata çıktısını görebilirsiniz.'
        }
    }

    if (-not $NoBrowser) { Start-Process $studioUrl }
} catch {
    if (-not $NoBrowser) {
        Add-Type -AssemblyName System.Windows.Forms
        [System.Windows.Forms.MessageBox]::Show($_.Exception.Message, 'PARS AI Studio', 'OK', 'Error') | Out-Null
    }
    Write-Error $_
}
