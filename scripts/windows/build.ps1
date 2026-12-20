# Build from a committed checkout with Windows PowerShell, Git and Node 24 x64.
$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSEdition -eq 'Desktop') {
    Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1"
}
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
Set-Location -LiteralPath $root
if ((node -p "process.platform+'-'+process.arch+'-'+process.versions.node.split('.')[0]") -ne 'win32-x64-24') {
    throw 'Use Node.js 24 x64 on Windows to match the native SQLite module.'
}
$release = Join-Path $root 'release'
$work = Join-Path $release ('build-' + [Guid]::NewGuid().ToString('N').Substring(0,10))
$payload = Join-Path $work 'payload'
New-Item -ItemType Directory -Path $payload -Force | Out-Null
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$node = 'node-v24.24.0-win-x64'
$runtime = Join-Path $release ($node + '.zip')
if (!(Test-Path -LiteralPath $runtime)) {
    Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/v24.24.0/$node.zip" -OutFile $runtime
}
if ((Get-FileHash -LiteralPath $runtime -Algorithm SHA256).Hash -ne '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc') {
    throw 'Node.js distribution checksum mismatch'
}
$archive = [IO.Compression.ZipFile]::OpenRead($runtime)
try {
    foreach ($file in 'node.exe','LICENSE') {
        [IO.Compression.ZipFileExtensions]::ExtractToFile($archive.GetEntry("$node/$file"), (Join-Path $payload $file))
    }
} finally { $archive.Dispose() }

# Restrict build inputs to committed source files. Never package data, exports, or local dependencies.
$source = Join-Path $work 'src.zip'
git archive --format=zip "--output=$source" HEAD -- server/src server/tests server/package.json server/package-lock.json server/tsconfig.json web/src web/index.html web/package.json web/package-lock.json web/tsconfig.json web/postcss.config.js web/tailwind.config.js web/vite.config.ts ico/dt.ico
if ($LASTEXITCODE) { throw 'git archive failed' }
[IO.Compression.ZipFile]::ExtractToDirectory($source, $work)
Push-Location -LiteralPath $work
try {
    foreach ($project in 'server','web') {
        npm.cmd --prefix $project ci --include=dev --no-audit --no-fund
        if ($LASTEXITCODE) { throw 'Dependency installation failed' }
        npm.cmd --prefix $project run build
        if ($LASTEXITCODE) { throw 'Build failed' }
    }
    & "$payload\node.exe" --test 'server/tests/*.cjs'
    if ($LASTEXITCODE) { throw 'Tests failed' }
    node "$PSScriptRoot\collect.cjs"
    if ($LASTEXITCODE) { throw 'Payload assembly failed' }
    Copy-Item -LiteralPath "$PSScriptRoot\desktop.cjs" -Destination $payload
    $zip = Join-Path $work 'mixia.zip'
    [IO.Compression.ZipFile]::CreateFromDirectory($payload, $zip, [IO.Compression.CompressionLevel]::Optimal, $false)
    $id = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.Substring(0,24)
    ('internal static class Payload { internal const string Id = "' + $id + '"; }') | Set-Content -Encoding Ascii Payload.cs
    $exe = Join-Path $release 'Mixia-Windows-x64.exe'
    & $compiler /nologo /target:winexe /platform:x64 /codepage:65001 /optimize+ /debug- /win32icon:ico\dt.ico /resource:mixia.zip,mixia.zip /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "/out:$exe" "$PSScriptRoot\Mixia.cs" Payload.cs
    if ($LASTEXITCODE) { throw 'Launcher compilation failed' }
    $digest = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLowerInvariant()
    ($digest + '  ' + (Split-Path -Leaf $exe)) | Set-Content -Encoding Ascii ($exe + '.sha256')
    Write-Output "Built $exe"
    Write-Output "SHA256 $digest"
} finally { Pop-Location }
