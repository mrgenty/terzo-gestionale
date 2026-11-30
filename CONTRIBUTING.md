# Contribuire a Terzo Gestionale

Grazie per l'interesse! Il progetto è giovane (versione alpha): ogni segnalazione è utile.

## Segnalare un problema

Apri una [issue](https://github.com/mrgenty/terzo-gestionale/issues) indicando:

- versione del programma e sistema operativo;
- cosa hai fatto, cosa ti aspettavi e cosa è successo;
- se possibile, i passaggi per riprodurlo con l'ente di esempio «Associazione Demo APS».

**Non allegare mai dati reali dei soci** o file `.sqlite` della tua associazione: contengono dati personali.

## Correzioni normative

Le regole (soglie, date, scelte interpretative) stanno in `src/domain/config/normativa.ts`, gli schemi dei
modelli in `src/domain/config/`. Se una regola è sbagliata o superata, indica sempre la fonte ufficiale
(Gazzetta Ufficiale, Ministero del Lavoro, Agenzia delle Entrate, Normattiva) con data e riferimento.

## Pull request

1. Prepara l'ambiente come descritto nella sezione «Sviluppo» del [README](README.md).
2. Lavora su un branch dedicato e mantieni le modifiche piccole e mirate.
3. Prima di aprire la PR esegui:

   ```bash
   npm run lint
   npm run typecheck
   npm run test
   ```

4. Aggiungi o aggiorna i test per la logica in `src/domain` e una voce nel [CHANGELOG](CHANGELOG.md).

Codice, commenti e interfaccia sono in italiano. Importi sempre in centesimi interi, date come stringhe ISO.

## Licenza dei contributi

Inviando un contributo accetti che sia distribuito con la licenza del progetto, [EUPL-1.2](LICENSE).
