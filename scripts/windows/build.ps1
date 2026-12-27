# Build from a committed checkout with Windows PowerShell, Git and Node 24 x64.
param([switch]$Preview)
$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSEdition -eq 'Desktop') {
    Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1"
}
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
Set-Location -LiteralPath $root
if ((node -p "process.platform+'-'+process.arch+'-'+process.versions.node.split('.')[0]") -ne 'win32-x64-24') {
    throw 'Use Node.js 24 x64 on Windows to match the native SQLite module.'
}
# Release builds require a clean checkout. A preview explicitly uses the staged snapshot.
$dirty = git status --porcelain --untracked-files=normal
if ($LASTEXITCODE -or (!$Preview -and $dirty)) { throw 'Commit the source before building a release.' }
if ($Preview) {
    git diff --quiet -- scripts/windows
    if ($LASTEXITCODE) { throw 'Stage desktop preview changes first.' }
    $revision = git write-tree
} else {
    $revision = git rev-parse HEAD
}
if ($LASTEXITCODE -or $revision -notmatch '^[a-f0-9]{40}$') { throw 'Invalid build revision' }
$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
$launcher = Get-Content -Raw -Encoding UTF8 "$PSScriptRoot\Mixia.cs"
if (!$launcher.Contains('AssemblyVersion("' + $version + '.0")') -or
    !$launcher.Contains('AssemblyInformationalVersion("' + $version + '")')) {
    throw 'Launcher and package versions must match.'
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

# WebView2 uses the system Evergreen runtime. Bundle the SDK loader and managed bindings.
$sdk = 'microsoft.web.webview2.1.0.3650.58.nupkg'
$package = Join-Path $release $sdk
if (!(Test-Path -LiteralPath $package)) {
    Invoke-WebRequest -UseBasicParsing -Uri "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3650.58/$sdk" -OutFile $package
}
if ((Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash -ne '911A472128C82AC8BAA0C486C23342CC9DD6E7DC50D754E676726642CA065C60') {
    throw 'WebView2 SDK checksum mismatch'
}
$archive = [IO.Compression.ZipFile]::OpenRead($package)
try {
    foreach ($file in 'lib/net462/Microsoft.Web.WebView2.Core.dll','lib/net462/Microsoft.Web.WebView2.WinForms.dll','runtimes/win-x64/native/WebView2Loader.dll','LICENSE.txt','NOTICE.txt') {
        $name = Split-Path -Leaf $file
        if ($name.EndsWith('.txt')) { $name = 'WebView2-' + $name }
        [IO.Compression.ZipFileExtensions]::ExtractToFile($archive.GetEntry($file), (Join-Path $payload $name))
    }
} finally { $archive.Dispose() }

# Restrict build inputs to committed source files. Never package data, exports, or local dependencies.
$source = Join-Path $work 'src.zip'
git archive --format=zip "--output=$source" $revision -- scripts/windows package.json server/src server/tests server/package.json server/package-lock.json server/tsconfig.json web/src web/index.html web/package.json web/package-lock.json web/tsconfig.json web/postcss.config.js web/tailwind.config.js web/vite.config.ts ico/dt.ico
if ($LASTEXITCODE) { throw 'git archive failed' }
[IO.Compression.ZipFile]::ExtractToDirectory($source, $work)
Push-Location -LiteralPath $work
try {
    foreach ($project in 'server','web') {
        if ((Get-Content -Raw "$project/package.json" | ConvertFrom-Json).version -ne $version) {
            throw 'Server, web and launcher versions must match.'
        }
        npm.cmd --prefix $project ci --include=dev --no-audit --no-fund
        if ($LASTEXITCODE) { throw 'Dependency installation failed' }
        npm.cmd --prefix $project run build
        if ($LASTEXITCODE) { throw 'Build failed' }
    }
    & "$payload\node.exe" --test 'server/tests/*.cjs'
    if ($LASTEXITCODE) { throw 'Tests failed' }
    node "$work\scripts\windows\collect.cjs"
    if ($LASTEXITCODE) { throw 'Payload assembly failed' }
    $buildScripts = Join-Path $work 'scripts\windows'
    if ($Preview) {
        $sourceFile = Join-Path $buildScripts 'Mixia.cs'
        $previewSource = (Get-Content -Raw -Encoding UTF8 $sourceFile).Replace('AssemblyInformationalVersion("' + $version + '")', 'AssemblyInformationalVersion("' + $version + '-preview")')
        Set-Content -LiteralPath $sourceFile -Value $previewSource -Encoding UTF8
    }
    Copy-Item -LiteralPath "$buildScripts\desktop.cjs","$buildScripts\vault.cjs" -Destination $payload
    $zip = Join-Path $work 'mixia.zip'
    [IO.Compression.ZipFile]::CreateFromDirectory($payload, $zip, [IO.Compression.CompressionLevel]::Optimal, $false)
    $id = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.Substring(0,24)
    ('internal static class Payload { internal const string Id = "' + $id + '"; internal const string Source = "' + $revision.Substring(0,10) + '"; }') | Set-Content -Encoding Ascii Payload.cs
    $exe = Join-Path $release $(if ($Preview) { 'Mixia-preview.exe' } else { 'Mixia-Windows-x64.exe' })
    & "$buildScripts\pack-icon.ps1" -Source (Join-Path $work 'ico\dt.ico') -Output (Join-Path $work 'desktop.ico')
    & $compiler /nologo /target:winexe /platform:x64 /codepage:65001 /optimize+ /debug- /win32icon:desktop.ico "/win32manifest:$buildScripts\app.manifest" /r:payload\Microsoft.Web.WebView2.Core.dll /r:payload\Microsoft.Web.WebView2.WinForms.dll /resource:mixia.zip,mixia.zip /resource:desktop.ico,Mixia.ico /r:System.Net.Http.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "/out:$exe" "$buildScripts\Mixia.cs" "$buildScripts\VaultWindow.cs" "$buildScripts\FolderPicker.cs" "$buildScripts\DesktopUpdate.cs" "$buildScripts\UpdateMonitor.cs" "$buildScripts\Portable.cs" Payload.cs
    if ($LASTEXITCODE) { throw 'Launcher compilation failed' }
    $digest = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLowerInvariant()
    ($digest + '  ' + (Split-Path -Leaf $exe)) | Set-Content -Encoding Ascii ($exe + '.sha256')
    Write-Output "Built $exe"
    Write-Output "SHA256 $digest"
} finally { Pop-Location }
