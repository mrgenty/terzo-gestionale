# Sicurezza

Terzo Gestionale gestisce dati personali dei soci e dati contabili delle associazioni: le segnalazioni di
sicurezza sono prese sul serio.

## Versioni supportate

Durante la fase alpha viene corretta solo l'ultima versione pubblicata.

## Segnalare una vulnerabilità

**Non aprire una issue pubblica.** Usa la segnalazione privata di GitHub
([Security → Report a vulnerability](https://github.com/mrgenty/terzo-gestionale/security/advisories/new))
oppure scrivi a hello@genty.me (chiave OpenPGP su [genty.me/pgp](https://genty.me/pgp)).

Indica la versione, il sistema operativo, i passaggi per riprodurre il problema e l'impatto. Riceverai una
risposta il prima possibile; la correzione verrà pubblicata con una nota nel CHANGELOG e il riconoscimento
del segnalatore, se lo desidera.

## Ambito

- L'app è offline: non ha server, account né telemetria. I dati restano in un file SQLite per ente sul computer.
- La password dell'ente blocca l'apertura dal programma ma non cifra il file; i backup cifrati usano
  AES-256-GCM con chiave derivata dalla password (PBKDF2-SHA256).
- I permessi del file system sono limitati alla cartella dati dell'app, alla cartella dei backup e ai file
  scelti esplicitamente dall'utente.
