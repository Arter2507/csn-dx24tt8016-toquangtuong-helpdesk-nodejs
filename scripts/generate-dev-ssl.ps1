param([string]$Directory = "$PSScriptRoot/../docker/tls")
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $Directory | Out-Null
$folder = (Resolve-Path -LiteralPath $Directory).Path
if ((Test-Path -LiteralPath (Join-Path $folder 'fullchain.pem')) -or
    (Test-Path -LiteralPath (Join-Path $folder 'privkey.pem'))) {
    throw 'Chọn thư mục TLS mới để tránh ghi đè chứng chỉ đang dùng.'
}
$ssl = (Get-Command openssl -ErrorAction SilentlyContinue).Source
if (!$ssl -and ($git = Get-Command git -ErrorAction SilentlyContinue)) {
    $candidate = Join-Path (Split-Path (Split-Path $git.Source)) 'usr/bin/openssl.exe'
    if (Test-Path -LiteralPath $candidate) { $ssl = $candidate }
}
$req = @('req','-x509','-newkey','rsa:2048','-sha256','-nodes','-days','30',
    '-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1,IP:::1')
if ($ssl) {
    & $ssl @req -out (Join-Path $folder 'fullchain.pem') -keyout (Join-Path $folder 'privkey.pem')
} else {
    docker run --rm --mount "type=bind,source=$folder,target=/tls" alpine:3.23 sh -ec `
        'apk add --no-cache openssl >/dev/null; umask 077; exec openssl "$@"' openssl @req `
        -out /tls/fullchain.pem -keyout /tls/privkey.pem
}
if ($LASTEXITCODE -ne 0) { throw 'Không tạo được chứng chỉ TLS.' }
