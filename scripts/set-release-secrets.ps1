# Loads the existing release signing keys into the GitHub Actions secrets used by release-installers.yml.
# Run it yourself; it never prints a key or a password:
#   pwsh -File scripts/set-release-secrets.ps1 [-Secrets <folder outside the repo>] [-Repo owner/name]
# It refuses an OTA key whose public half differs from the one embedded in the apps (ota.js / Ota.kt),
# because installed apps would then reject every update.
param(
  [string] $Secrets = (Join-Path $env:USERPROFILE 'Documents\rt950-satelite\secrets'),
  [string] $Repo = 'Brico-Hams/Radio-Web-install'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$ota = Join-Path $Secrets 'radicodex-ota-ed25519.pem'
$pfx = Join-Path $Secrets 'BricoHams-CodeSigning.pfx'
foreach ($file in $ota, $pfx) { if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "No existe: $file" } }
foreach ($file in $ota, $pfx) {
  if ((Resolve-Path -LiteralPath $file).Path.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) { throw 'Las claves no deben estar dentro del repositorio.' }
}
gh auth status 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Inicia sesión antes con: gh auth login' }

# OTA key: only its public half is derived and compared.
$expected = [regex]::Match((Get-Content -Raw (Join-Path $root 'ota.js')), 'PUBLIC_KEY_HEX = "([0-9a-f]{64})"').Groups[1].Value
$derive = "const c=require('crypto');const k=c.createPrivateKey(require('fs').readFileSync(process.argv[1],'utf8'));if(k.asymmetricKeyType!=='ed25519')process.exit(2);process.stdout.write(c.createPublicKey(k).export({type:'spki',format:'der'}).subarray(-32).toString('hex'))"
$actual = node -e $derive $ota
if ($LASTEXITCODE -ne 0 -or $actual -ne $expected) { throw 'La clave OTA no coincide con la pública de las apps (ota.js): no se sube nada.' }

# Code-signing certificate: the password must open it and it must carry a private key and the Code Signing usage.
$password = Read-Host 'Contraseña del certificado BricoHams-CodeSigning.pfx' -AsSecureString
$plain = [Net.NetworkCredential]::new('', $password).Password
try { $cert = [Security.Cryptography.X509Certificates.X509Certificate2]::new($pfx, $plain) }
catch { throw 'La contraseña no abre el .pfx: no se sube nada.' }
$eku = ($cert.Extensions | Where-Object { $_.Oid.Value -eq '2.5.29.37' }).EnhancedKeyUsages.Value
if (-not $cert.HasPrivateKey -or $eku -notcontains '1.3.6.1.5.5.7.3.3') { throw 'El .pfx no sirve para firmar código.' }
if ($cert.NotAfter -lt (Get-Date)) { throw "El certificado caducó el $($cert.NotAfter)." }

Get-Content -Raw -LiteralPath $ota | gh secret set RADICODEX_OTA_PRIVATE_KEY --repo $Repo
if ($LASTEXITCODE -ne 0) { throw 'No se pudo guardar RADICODEX_OTA_PRIVATE_KEY.' }
[Convert]::ToBase64String([IO.File]::ReadAllBytes($pfx)) | gh secret set MSIX_PFX --repo $Repo
if ($LASTEXITCODE -ne 0) { throw 'No se pudo guardar MSIX_PFX.' }
# --body keeps the password without a trailing newline; it is only on this PC's command line for the call.
gh secret set MSIX_PFX_PASSWORD --repo $Repo --body $plain
if ($LASTEXITCODE -ne 0) { throw 'No se pudo guardar MSIX_PFX_PASSWORD.' }
$plain = $null
Write-Output "Listo: RADICODEX_OTA_PRIVATE_KEY, MSIX_PFX y MSIX_PFX_PASSWORD guardados en $Repo (firma de $($cert.Subject), válida hasta $($cert.NotAfter.ToString('yyyy-MM-dd')))."
