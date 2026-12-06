# Nebula — сборка APK без Gradle.
# Использует только Android SDK (aapt2, d8, zipalign, apksigner) и JDK.
# Запуск:  powershell -ExecutionPolicy Bypass -File android\build-apk.ps1
#
# Инструменты Android SDK не понимают кириллицу в пути, поэтому сборка
# идёт во временной папке с ASCII-путём, а готовый APK копируется в dist.
$ErrorActionPreference = 'Stop'

$androidDir = $PSScriptRoot
$root = Split-Path -Parent $androidDir
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$buildTools = Join-Path $sdk 'build-tools\35.0.0'
$androidJar = Join-Path $sdk 'platforms\android-35\android.jar'
if (-not (Test-Path $androidJar)) {
  $androidJar = Join-Path $sdk 'platforms\android-34\android.jar'
}

foreach ($tool in @('aapt2.exe', 'zipalign.exe')) {
  if (-not (Test-Path (Join-Path $buildTools $tool))) { throw "Не найден $tool в $buildTools" }
}
if (-not (Test-Path $androidJar)) { throw "Не найден android.jar в $sdk\platforms" }

$work = Join-Path $env:TEMP 'nebula-android-build'
if (Test-Path $work) { Remove-Item $work -Recurse -Force }
$assets = Join-Path $work 'assets'
$app = Join-Path $work 'app'
$classes = Join-Path $work 'classes'
$dexDir = Join-Path $work 'dex'
$gen = Join-Path $work 'gen'
New-Item -ItemType Directory -Force -Path $assets, $classes, $dexDir, $gen | Out-Null

Write-Host '1/6  Копирую интерфейс и ресурсы…'
Copy-Item (Join-Path $root 'renderer\*') $assets -Recurse -Force
Copy-Item (Join-Path $androidDir 'app') $app -Recurse -Force

Write-Host '2/6  Компилирую ресурсы (aapt2)…'
& (Join-Path $buildTools 'aapt2.exe') compile --dir (Join-Path $app 'src\main\res') -o (Join-Path $work 'res.zip')
if ($LASTEXITCODE -ne 0) { throw 'aapt2 compile завершился с ошибкой' }

$baseApk = Join-Path $work 'base.apk'
& (Join-Path $buildTools 'aapt2.exe') link `
  -o $baseApk `
  -I $androidJar `
  --manifest (Join-Path $app 'src\main\AndroidManifest.xml') `
  -A $assets `
  --java $gen `
  --min-sdk-version 23 --target-sdk-version 34 `
  --version-code 2 --version-name 2.0.0 `
  --auto-add-overlay `
  (Join-Path $work 'res.zip')
if ($LASTEXITCODE -ne 0) { throw 'aapt2 link завершился с ошибкой' }

Write-Host '3/6  Компилирую Java (javac)…'
$sources = @(Get-ChildItem (Join-Path $app 'src\main\java') -Recurse -Filter '*.java' | ForEach-Object { $_.FullName })
$sources += Get-ChildItem $gen -Recurse -Filter 'R.java' | ForEach-Object { $_.FullName }
& javac -encoding UTF-8 -source 8 -target 8 -bootclasspath $androidJar -d $classes @sources
if ($LASTEXITCODE -ne 0) { throw 'javac завершился с ошибкой' }

Write-Host '4/6  Перевожу классы в DEX (d8)…'
$classFiles = Get-ChildItem $classes -Recurse -Filter '*.class' | ForEach-Object { $_.FullName }
& (Join-Path $buildTools 'd8.bat') --lib $androidJar --min-api 23 --output $dexDir @classFiles
if ($LASTEXITCODE -ne 0) { throw 'd8 завершился с ошибкой' }
$dex = Join-Path $dexDir 'classes.dex'
if (-not (Test-Path $dex)) { throw 'd8 не создал classes.dex' }

Write-Host '5/6  Упаковываю classes.dex…'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($baseApk, 'Update')
try {
  $old = $zip.GetEntry('classes.dex')
  if ($old) { $old.Delete() }
  $entry = $zip.CreateEntry('classes.dex', [System.IO.Compression.CompressionLevel]::NoCompression)
  $stream = $entry.Open()
  try {
    $bytes = [System.IO.File]::ReadAllBytes($dex)
    $stream.Write($bytes, 0, $bytes.Length)
  } finally { $stream.Dispose() }
} finally { $zip.Dispose() }

$aligned = Join-Path $work 'aligned.apk'
& (Join-Path $buildTools 'zipalign.exe') -p -f 4 $baseApk $aligned
if ($LASTEXITCODE -ne 0) { throw 'zipalign завершился с ошибкой' }

Write-Host '6/6  Подписываю APK (apksigner)…'
$keystoreSource = Join-Path $androidDir 'nebula.keystore'
$keystore = Join-Path $work 'nebula.keystore'
$pass = 'nebula-local'
if (Test-Path $keystoreSource) {
  Copy-Item $keystoreSource $keystore -Force
} else {
  Write-Host '      Создаю локальный ключ подписи…'
  & keytool -genkeypair -v `
    -keystore $keystore -storetype PKCS12 -alias nebula `
    -keyalg RSA -keysize 2048 -validity 10000 `
    -storepass $pass -keypass $pass `
    -dname 'CN=Nebula, OU=Nebula, O=Nebula, L=Local, ST=Local, C=RU'
  if ($LASTEXITCODE -ne 0) { throw 'keytool завершился с ошибкой' }
  Copy-Item $keystore $keystoreSource -Force
}

$outTemp = Join-Path $work 'Nebula-2.0.0.apk'
& (Join-Path $buildTools 'apksigner.bat') sign `
  --ks $keystore --ks-key-alias nebula `
  --ks-pass "pass:$pass" --key-pass "pass:$pass" `
  --out $outTemp $aligned
if ($LASTEXITCODE -ne 0) { throw 'apksigner завершился с ошибкой' }

& (Join-Path $buildTools 'apksigner.bat') verify --print-certs $outTemp | Out-Host
if ($LASTEXITCODE -ne 0) { throw 'Подпись APK не прошла проверку' }

$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force -Path $dist | Out-Null
$out = Join-Path $dist 'Nebula-2.0.0.apk'
Copy-Item $outTemp $out -Force

$sizeMb = [math]::Round((Get-Item $out).Length / 1MB, 2)
Write-Host ''
Write-Host "Готово: $out ($sizeMb МБ)"
