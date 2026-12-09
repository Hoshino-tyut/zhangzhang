param(
    [Parameter(Mandatory)][string]$JavaHome,
    [Parameter(Mandatory)][string]$Platform,
    [Parameter(Mandatory)][string]$BuildTools,
    [string]$OutDir = (Join-Path $PSScriptRoot 'build\manual-preview')
)
$ErrorActionPreference = 'Stop'
function Run([string]$Tool, [string[]]$Arguments) {
    & $Tool @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Tool failed with code $LASTEXITCODE : $Tool" }
}
$env:JAVA_HOME = (Resolve-Path -LiteralPath $JavaHome).Path
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
$androidJar = Join-Path $Platform 'android.jar'
$aapt = Join-Path $BuildTools 'aapt2.exe'
$apkEditor = Join-Path $BuildTools 'aapt.exe'
$d8 = Join-Path $BuildTools 'd8.bat'
$align = Join-Path $BuildTools 'zipalign.exe'
$signer = Join-Path $BuildTools 'apksigner.bat'
$javac = Join-Path $env:JAVA_HOME 'bin\javac.exe'
$jar = Join-Path $env:JAVA_HOME 'bin\jar.exe'
$java = Join-Path $env:JAVA_HOME 'bin\java.exe'
$keytool = Join-Path $env:JAVA_HOME 'bin\keytool.exe'
foreach ($tool in @($androidJar, $aapt, $apkEditor, $d8, $align, $signer, $javac, $jar, $java, $keytool)) {
    if (-not (Test-Path -LiteralPath $tool -PathType Leaf)) { throw "Missing build prerequisite: $tool" }
}
[IO.Directory]::CreateDirectory([IO.Path]::GetFullPath($OutDir)) | Out-Null
$apk = Join-Path ([IO.Path]::GetFullPath($OutDir)) 'zhangzhang-android-preview.apk'
$work = Join-Path ([IO.Path]::GetTempPath()) ('zhangzhang-android-' + [guid]::NewGuid())
[IO.Directory]::CreateDirectory($work) | Out-Null
$source = Join-Path $PSScriptRoot 'app\src\main'
$server = Join-Path $source 'java\app\zhangzhang\mobile\ServerAddress.java'
$test = Join-Path $PSScriptRoot 'tests\ServerAddressTest.java'
$signing = Join-Path $env:LOCALAPPDATA 'ZhangzhangAndroidPreview'
try {
    $classes = Join-Path $work 'classes'
    $dex = Join-Path $work 'dex'
    $tests = Join-Path $work 'tests'
    foreach ($dir in @($classes, $dex, $tests, $signing)) { [IO.Directory]::CreateDirectory($dir) | Out-Null }
    Run $javac @('--release','8','-encoding','UTF-8','-d',$tests,$server,$test)
    Run $java @('-cp',$tests,'app.zhangzhang.mobile.ServerAddressTest')
    $manifest = Join-Path $work 'AndroidManifest.xml'
    $raw = [IO.File]::ReadAllText((Join-Path $source 'AndroidManifest.xml'))
    $raw = $raw.Replace('<manifest xmlns:android="http://schemas.android.com/apk/res/android">', '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="app.zhangzhang.mobile">')
    $raw = $raw.Replace(('$' + '{usesCleartextTraffic}'), 'true')
    [IO.File]::WriteAllText($manifest,$raw,[Text.UTF8Encoding]::new($false))
    $res = Join-Path $work 'resources.zip'
    $unsigned = Join-Path $work 'unsigned.apk'
    $aligned = Join-Path $work 'aligned.apk'
    $classesJar = Join-Path $work 'classes.jar'
    Run $aapt @('compile','--dir',(Join-Path $source 'res'),'-o',$res)
    Run $aapt @('link','-o',$unsigned,'-I',$androidJar,'--manifest',$manifest,'--min-sdk-version','26','--target-sdk-version','35','--version-code','2','--version-name','0.2.0','--rename-manifest-package','app.zhangzhang.mobile.preview',$res)
    # Windows aapt2 -A can encode backslashes in nested asset names, which Android cannot open.
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [IO.Compression.ZipFile]::Open($unsigned, [IO.Compression.ZipArchiveMode]::Update)
    try {
        foreach ($asset in Get-ChildItem -LiteralPath (Join-Path $source 'assets') -Recurse -File) {
            $entryName = $asset.FullName.Substring($source.Length + 1).Replace('\', '/')
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $asset.FullName, $entryName) | Out-Null
        }
    } finally { $archive.Dispose() }
    $javaFiles = @(Get-ChildItem -LiteralPath (Join-Path $source 'java') -Filter '*.java' -File -Recurse | ForEach-Object FullName)
    Run $javac (@('--release','8','-encoding','UTF-8','-cp',$androidJar,'-d',$classes) + $javaFiles)
    Run $jar @('cf',$classesJar,'-C',$classes,'.')
    Run $d8 @('--min-api','26','--lib',$androidJar,'--output',$dex,$classesJar)
    $dexFiles = @(Get-ChildItem -LiteralPath $dex -Filter '*.dex' -File | ForEach-Object Name)
    if ($dexFiles.Length -lt 1) { throw 'Build produced no DEX bytecode' }
    Push-Location $dex
    try { Run $apkEditor (@('add',$unsigned) + $dexFiles) } finally { Pop-Location }
    Run $align @('-f','4',$unsigned,$aligned)
    # Standard development credentials only; this certificate is not for public release signing.
    $key = Join-Path $signing 'debug.keystore'
    if (-not (Test-Path -LiteralPath $key)) {
        Run $keytool @('-genkeypair','-noprompt','-keystore',$key,'-storepass','android','-keypass','android','-alias','androiddebugkey','-dname','CN=Android Debug,O=Android,C=US','-keyalg','RSA','-keysize','2048','-validity','10000')
    }
    Run $signer @('sign','--ks',$key,'--ks-pass','pass:android','--key-pass','pass:android','--ks-key-alias','androiddebugkey','--out',$apk,$aligned)
    Run $signer @('verify','--verbose',$apk)
    Get-FileHash -LiteralPath $apk -Algorithm SHA256
} finally {
    if (Test-Path -LiteralPath $work -PathType Container) {
        $resolved = (Resolve-Path -LiteralPath $work).Path
        if ($resolved -eq [IO.Path]::GetFullPath($work) -and (Split-Path -Leaf $resolved) -match '^zhangzhang-android-[0-9a-f-]{36}$') {
            Remove-Item -LiteralPath $resolved -Recurse -Force
        }
    }
}
