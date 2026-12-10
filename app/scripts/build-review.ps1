[CmdletBinding()]
param(
    [string]$GradleCommand = '',
    [string]$Architectures = 'arm64-v8a,x86_64',
    [string]$OutputDirectory = ''
)
$ErrorActionPreference = 'Stop'
$appDir = (Resolve-Path "$PSScriptRoot\..").Path
if (-not $OutputDirectory) { $OutputDirectory = Join-Path $appDir '..\dist' }
if (-not $GradleCommand) { $GradleCommand = Join-Path $appDir 'android\gradlew.bat' }
if (-not $env:JAVA_HOME -or -not $env:ANDROID_HOME) { throw 'Set JAVA_HOME and ANDROID_HOME before building.' }
$signer = Get-ChildItem -Path "$env:ANDROID_HOME\build-tools\*\apksigner.bat" | Sort-Object FullName -Descending | Select-Object -First 1
if (-not $signer) { throw 'Android SDK Build Tools with apksigner must be installed.' }
$keystore = (Resolve-Path -LiteralPath $env:PH_RELEASE_KEYSTORE).Path
$passwordFile = (Resolve-Path -LiteralPath $env:PH_RELEASE_PASSWORD_FILE).Path
$secure = (Get-Content -Raw -LiteralPath $passwordFile).Trim() | ConvertTo-SecureString
$credential = [PSCredential]::new('poolhandover', $secure)
$expected = (Get-Content -Raw (Join-Path $PSScriptRoot 'release-cert.sha256')).Trim()
$settings = @{
    'android.injected.signing.store.file' = $keystore
    'android.injected.signing.key.alias' = 'poolhandover'
    'android.injected.signing.store.password' = $credential.GetNetworkCredential().Password
    'android.injected.signing.key.password' = $credential.GetNetworkCredential().Password
}
Push-Location "$appDir\android"
try {
    foreach ($item in $settings.GetEnumerator()) {
        [Environment]::SetEnvironmentVariable(('ORG_GRADLE_PROJECT_' + $item.Key), $item.Value, 'Process')
    }
    $options = @(':app:assembleRelease', "-PreactNativeArchitectures=$Architectures", '--max-workers=2', '--no-daemon')
    if ($env:PH_CMAKE_STAGING) { $options += @('-I', (Join-Path $PSScriptRoot 'windows-cmake.gradle')) }
    & $GradleCommand @options
    if ($LASTEXITCODE -ne 0) { throw 'Release compilation failed.' }
    $apk = 'app\build\outputs\apk\release\app-release.apk'
    & $signer.FullName verify --verbose --print-certs $apk
    if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed.' }
    $cert = & $signer.FullName verify --print-certs $apk
    if ($LASTEXITCODE -ne 0 -or -not ($cert -match "certificate SHA-256 digest: ${expected}$")) { throw 'Release certificate fingerprint mismatch.' }
    New-Item -Type Directory -Force $OutputDirectory | Out-Null
    $target = Join-Path $OutputDirectory 'PoolHandover.apk'
    Copy-Item -LiteralPath $apk -Destination $target -Force
    $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $target).Hash.ToLowerInvariant()
    [IO.File]::WriteAllText((Join-Path (Resolve-Path $OutputDirectory) 'SHA256SUMS'), "$hash  PoolHandover.apk`n", [Text.UTF8Encoding]::new($false))
} finally {
    Pop-Location
    foreach ($key in $settings.Keys) { [Environment]::SetEnvironmentVariable(('ORG_GRADLE_PROJECT_' + $key), $null, 'Process') }
    $secure.Dispose()
}
