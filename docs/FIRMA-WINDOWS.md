# Firma del codice per Windows (Azure Artifact Signing)

Il workflow di rilascio (`.github/workflows/release.yml`, job `build-windows`) firma l'eseguibile
dell'app e i due installatori (MSI e NSIS) con [Azure Artifact Signing](https://learn.microsoft.com/azure/artifact-signing/).

## Come funziona

- Tauri chiama `scripts/firma-windows.ps1` tramite `bundle > windows > signCommand` per ogni file da
  firmare, **dopo** le modifiche che il bundler fa al binario: per questo non si firma a posteriori.
- Lo script usa il modulo PowerShell ufficiale `ArtifactSigning` (versione fissata nel workflow, la stessa
  usata da `azure/artifact-signing-action`), con digest SHA-256 e marca temporale di Microsoft.
- L'accesso ad Azure avviene con OIDC (`azure/login`, credenziale federata): nel repository **non** c'è
  nessun segreto. Lo script accetta solo la credenziale Azure CLI creata dal login.
- Il job fallisce se un `.exe` o `.msi` prodotto non ha una firma valida con marca temporale.

## Configurazione una tantum

### In Azure

1. Crea un account **Artifact Signing**, completa la **convalida dell'identità** e crea un **profilo di
   certificato** (tipo *Public Trust*). Annota l'endpoint dell'area (per esempio
   `https://weu.codesigning.azure.net/` per l'Europa occidentale), il nome dell'account e quello del profilo.
2. Crea un'identità per GitHub Actions: una *App registration* in Microsoft Entra ID (o un'identità gestita
   assegnata dall'utente).
3. Aggiungi all'identità una **credenziale federata** per GitHub Actions:
   - emittente: `https://token.actions.githubusercontent.com`
   - soggetto: `repo:mrgenty@51083221/terzo-gestionale@1419518012:environment:release`

     Il repository usa il formato del soggetto con gli ID immutabili di proprietario e repository
     (`use_immutable_subject`). Per vedere il prefisso corretto:
     `gh api repos/mrgenty/terzo-gestionale/actions/oidc/customization/sub` (campo `sub_claim_prefix`).
     Con il formato classico `repo:mrgenty/terzo-gestionale:…` il login fallisce con `AADSTS700213`.
   - destinatari: `api://AzureADTokenExchange`
4. Assegna all'identità il ruolo **Artifact Signing Certificate Profile Signer** sul profilo di certificato
   (solo quello: non serve alcun ruolo sulla sottoscrizione).

### In GitHub (Settings → Environments)

1. Crea l'ambiente **`release`**. Consigliato: in *Deployment branches and tags* consenti solo i tag `v*`
   e, se vuoi un controllo manuale prima di ogni firma, aggiungi te stesso tra i *Required reviewers*.
2. Aggiungi queste **variabili** (non segreti: non sono confidenziali) all'ambiente `release`:

| Variabile | Valore |
| --- | --- |
| `AZURE_CLIENT_ID` | ID applicazione (client) dell'identità del punto 2 |
| `AZURE_TENANT_ID` | ID del tenant Entra |
| `ARTIFACT_SIGNING_ENDPOINT` | endpoint dell'area, es. `https://weu.codesigning.azure.net/` |
| `ARTIFACT_SIGNING_ACCOUNT` | nome dell'account Artifact Signing |
| `ARTIFACT_SIGNING_PROFILE` | nome del profilo di certificato |

Se una variabile manca, il job Windows si ferma subito con un messaggio che indica quale.

## Verifica

Su Windows, nelle proprietà del file → *Firme digitali*, oppure in PowerShell:

```powershell
Get-AuthenticodeSignature .\Terzo.Gestionale_0.3.0_x64-setup.exe | Format-List Status, SignerCertificate, TimeStamperCertificate
```
