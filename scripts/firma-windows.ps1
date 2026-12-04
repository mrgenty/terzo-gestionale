# SPDX-License-Identifier: EUPL-1.2
# Firma un file Windows con Azure Artifact Signing. Lo chiama Tauri (bundle > windows > signCommand)
# per l'eseguibile e per ogni installatore, DOPO le modifiche che il bundler fa al binario: cosi' la
# firma resta valida. Usato solo dal workflow di rilascio (.github/workflows/release.yml).
#
# Variabili d'ambiente richieste (impostate dal workflow):
#   ARTIFACT_SIGNING_ENDPOINT    es. https://weu.codesigning.azure.net/
#   ARTIFACT_SIGNING_ACCOUNT     nome dell'account Artifact Signing
#   ARTIFACT_SIGNING_PROFILE     nome del profilo di certificato
# L'accesso ad Azure e' quello di `azure/login` (OIDC, nessun segreto): si usa solo la credenziale
# Azure CLI, tutte le altre sono escluse.
param(
  [Parameter(Mandatory = $true, Position = 0)]
  [string]$File
)
$ErrorActionPreference = 'Stop'

foreach ($v in 'ARTIFACT_SIGNING_ENDPOINT', 'ARTIFACT_SIGNING_ACCOUNT', 'ARTIFACT_SIGNING_PROFILE') {
  if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($v))) {
    throw "Variabile $v mancante: la firma non puo' essere eseguita."
  }
}
if (-not (Test-Path -LiteralPath $File -PathType Leaf)) { throw "File da firmare inesistente: $File" }

$params = @{
  Endpoint                            = $env:ARTIFACT_SIGNING_ENDPOINT
  CodeSigningAccountName              = $env:ARTIFACT_SIGNING_ACCOUNT
  CertificateProfileName              = $env:ARTIFACT_SIGNING_PROFILE
  Files                               = (Resolve-Path -LiteralPath $File).Path
  FileDigest                          = 'SHA256'
  TimestampRfc3161                    = 'http://timestamp.acs.microsoft.com'
  TimestampDigest                     = 'SHA256'
  Description                         = 'Terzo Gestionale'
  DescriptionUrl                      = 'https://github.com/mrgenty/terzo-gestionale'
  ExcludeEnvironmentCredential        = $true
  ExcludeWorkloadIdentityCredential   = $true
  ExcludeManagedIdentityCredential    = $true
  ExcludeSharedTokenCacheCredential   = $true
  ExcludeVisualStudioCredential       = $true
  ExcludeVisualStudioCodeCredential   = $true
  ExcludeAzureCliCredential           = $false
  ExcludeAzurePowerShellCredential    = $true
  ExcludeAzureDeveloperCliCredential  = $true
  ExcludeInteractiveBrowserCredential = $true
}
Invoke-ArtifactSigning @params

$firma = Get-AuthenticodeSignature -LiteralPath $File
if ($firma.Status -ne 'Valid') {
  throw "Firma non valida per ${File}: $($firma.Status) $($firma.StatusMessage)"
}
Write-Host "Firmato: $File ($($firma.SignerCertificate.Subject))"
