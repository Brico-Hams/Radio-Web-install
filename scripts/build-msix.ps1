# Builds RadiCodex (desktop client) or RadiCodex Station (remote station agent only) as an MSIX package
# (Windows, needs the Windows SDK and Git Bash), plus the .appinstaller that lets Windows update it (OTA):
#   pwsh scripts/build-msix.ps1 -Version v0.10.0 -NodeVersion 22.21.1 [-Flavor client|station] [-Output dist/installers]
#        [-CertThumbprint <SHA1 of a code-signing cert in Cert:\CurrentUser\My> | -DevCert] [-UpdateBase <https URL/>]
# Fixed file names (radicodex[-station]-windows-x64.msix) so the .appinstaller can point at releases/latest/download/.
# Same app files as the ZIP (scripts/stage-app.sh) and the same Node.js runtime, checked against nodejs.org SHA256SUMS.
# -DevCert creates (or reuses) a self-signed test certificate in the current user's store and exports its .cer next to
# the package; Windows installs the MSIX only after that .cer is trusted. Without a certificate the MSIX is unsigned.
[CmdletBinding()]
param(
  [Parameter(Mandatory)] [string] $Version,
  [Parameter(Mandatory)] [string] $NodeVersion,
  [string] $Output = (Join-Path $PSScriptRoot "..\dist\installers"),
  [ValidateSet("client", "station")] [string] $Flavor = "client",
  [string] $UpdateBase = "https://github.com/Brico-Hams/Radio-Web-install/releases/latest/download/",
  [string] $CertThumbprint,
  [switch] $DevCert
)
$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

if ($Version -notmatch '^v?(\d+)\.(\d+)\.(\d+)$') { throw "Version must be vX.Y.Z (got $Version)." }
$msixVersion = "$($Matches[1]).$($Matches[2]).$($Matches[3]).0"
if ($NodeVersion -notmatch '^\d+\.\d+\.\d+$') { throw "NodeVersion must be X.Y.Z (got $NodeVersion)." }
if ($UpdateBase -notmatch '^https://[^\s"<>]+/$') { throw "UpdateBase must be an https URL ending in /." }
$product = if ($Flavor -eq "station") { @{ File = "radicodex-station"; Manifest = "AppxManifest.station.xml"; Entry = "station-launch.cjs" } }
           else { @{ File = "radicodex"; Manifest = "AppxManifest.xml"; Entry = "launch.cjs" } }

$kit = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\makeappx.exe" -ErrorAction SilentlyContinue |
  Sort-Object FullName | Select-Object -Last 1
if (-not $kit) { throw "makeappx.exe not found: install the Windows 10/11 SDK." }
$makeappx = $kit.FullName
$signtool = Join-Path $kit.DirectoryName "signtool.exe"
# Git Bash, not WSL's bash.exe (it would see C:\ as /mnt/c and the Windows node as a foreign binary).
$bash = @("$env:ProgramFiles\Git\bin\bash.exe", "${env:ProgramFiles(x86)}\Git\bin\bash.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $bash) { throw "Git Bash not found: install Git for Windows." }

$work = Join-Path ([IO.Path]::GetTempPath()) ("radicodex-msix-" + [Guid]::NewGuid())
$package = Join-Path $work "package"
New-Item -ItemType Directory -Path $package, (Join-Path $package "runtime"), (Join-Path $package "assets") -Force | Out-Null
New-Item -ItemType Directory -Path $Output -Force | Out-Null
$Output = (Resolve-Path $Output).Path
try {
  # Same preparation as build-installers.sh, then the shared app staging.
  Push-Location $root
  try {
    foreach ($script in "fetch-studio.cjs", "build-help.cjs", "fetch-firmware-fallback.cjs") {
      & node (Join-Path "scripts" $script)
      if ($LASTEXITCODE -ne 0) { throw "scripts/$script failed." }
    }
    $env:RADICODEX_VERSION = $Version  # stamped into package.json, as in build-installers.sh
    & $bash scripts/stage-app.sh ($package + "\app").Replace("\", "/")
    if ($LASTEXITCODE -ne 0) { throw "scripts/stage-app.sh failed." }
  } finally { Pop-Location }

  # Node.js runtime, verified against the published checksums.
  $base = "node-v$NodeVersion-win-x64"
  $zip = Join-Path $work "$base.zip"
  Invoke-WebRequest "https://nodejs.org/dist/v$NodeVersion/$base.zip" -OutFile $zip -UseBasicParsing
  $sums = (Invoke-WebRequest "https://nodejs.org/dist/v$NodeVersion/SHASUMS256.txt" -UseBasicParsing).Content
  $expected = ($sums -split "`n" | Where-Object { $_ -match "\s$([regex]::Escape("$base.zip"))$" } | ForEach-Object { ($_ -split '\s+')[0] })
  if (-not $expected) { throw "No published checksum for $base.zip." }
  if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $expected.ToUpper()) { throw "Checksum mismatch for $base.zip." }
  Expand-Archive $zip -DestinationPath $work
  Copy-Item (Join-Path $work "$base\node.exe") (Join-Path $package "runtime\node.exe")
  Copy-Item (Join-Path $work "$base\LICENSE") (Join-Path $package "runtime\LICENSE")

  Copy-Item (Join-Path $root "installers\windows\msix\$($product.Entry)") (Join-Path $package $product.Entry)

  # Tile and store logos from the BricoHams logo, centred on a transparent square.
  Add-Type -AssemblyName System.Drawing
  $logo = [System.Drawing.Image]::FromFile((Join-Path $root "bricohams-logo.png"))
  try {
    foreach ($asset in @{ "Square150x150Logo.png" = 150; "Square44x44Logo.png" = 44; "StoreLogo.png" = 50 }.GetEnumerator()) {
      $size = $asset.Value
      $bitmap = New-Object System.Drawing.Bitmap $size, $size
      $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
      $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $scale = [Math]::Min($size / $logo.Width, $size / $logo.Height)
      $w = [int]($logo.Width * $scale); $h = [int]($logo.Height * $scale)
      $graphics.DrawImage($logo, [int](($size - $w) / 2), [int](($size - $h) / 2), $w, $h)
      $bitmap.Save((Join-Path $package "assets\$($asset.Key)"), [System.Drawing.Imaging.ImageFormat]::Png)
      $graphics.Dispose(); $bitmap.Dispose()
    }
  } finally { $logo.Dispose() }

  # Signing certificate: its subject must be the manifest Publisher.
  $cert = $null
  if ($CertThumbprint) {
    $cert = Get-Item "Cert:\CurrentUser\My\$CertThumbprint" -ErrorAction Stop
  } elseif ($DevCert) {
    $subject = "CN=BricoHams RadiCodex Dev"
    $cert = Get-ChildItem Cert:\CurrentUser\My | Where-Object { $_.Subject -eq $subject -and $_.NotAfter -gt (Get-Date).AddDays(7) } |
      Sort-Object NotAfter | Select-Object -Last 1
    if (-not $cert) {
      $cert = New-SelfSignedCertificate -Type Custom -Subject $subject -KeyUsage DigitalSignature -FriendlyName "RadiCodex MSIX test" `
        -CertStoreLocation Cert:\CurrentUser\My -NotAfter (Get-Date).AddYears(2) `
        -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.3", "2.5.29.19={text}")
    }
  }
  $publisher = if ($cert) { $cert.Subject } else { "CN=BricoHams" }

  $manifest = Get-Content (Join-Path $root "installers\windows\msix\$($product.Manifest)") -Raw -Encoding UTF8
  $manifest = $manifest.Replace("__VERSION__", $msixVersion).Replace("__PUBLISHER__", [Security.SecurityElement]::Escape($publisher))
  [IO.File]::WriteAllText((Join-Path $package "AppxManifest.xml"), $manifest, (New-Object System.Text.UTF8Encoding $false))

  $msix = Join-Path $Output "$($product.File)-windows-x64.msix"
  & $makeappx pack /o /h SHA256 /d $package /p $msix | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "makeappx pack failed." }

  if ($cert) {
    & $signtool sign /fd SHA256 /sha1 $cert.Thumbprint /s My $msix | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "signtool sign failed." }
    if ($DevCert) {
      $cer = Join-Path $Output "radicodex-msix-test.cer"
      Export-Certificate -Cert $cert -FilePath $cer -Type CERT | Out-Null
      Write-Output "Test certificate (public part only): $cer"
    } else {
      # Published next to the MSIX: Windows refuses the package until this certificate is trusted (docs/DEPLOYMENT.md).
      Export-Certificate -Cert $cert -FilePath (Join-Path $Output "BricoHams.cer") -Type CERT | Out-Null
    }
  } else {
    Write-Warning "Unsigned MSIX: sign it (-CertThumbprint or -DevCert) before installing."
  }
  # Windows checks this file at every launch (and daily in the background) and installs a newer MSIX from the same URL.
  $identity = ([xml]$manifest).Package.Identity
  $appInstaller = @"
<?xml version="1.0" encoding="utf-8"?>
<AppInstaller xmlns="http://schemas.microsoft.com/appx/appinstaller/2018" Version="$msixVersion" Uri="$UpdateBase$($product.File).appinstaller">
  <MainPackage Name="$($identity.Name)" Publisher="$([Security.SecurityElement]::Escape($publisher))" Version="$msixVersion" ProcessorArchitecture="x64" Uri="$UpdateBase$($product.File)-windows-x64.msix" />
  <UpdateSettings>
    <OnLaunch HoursBetweenUpdateChecks="0" />
    <AutomaticBackgroundTask />
  </UpdateSettings>
</AppInstaller>
"@
  [IO.File]::WriteAllText((Join-Path $Output "$($product.File).appinstaller"), $appInstaller, (New-Object System.Text.UTF8Encoding $false))
  Write-Output "MSIX: $msix ($msixVersion, publisher $publisher)"
} finally {
  Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
}
