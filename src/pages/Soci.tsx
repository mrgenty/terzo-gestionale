// SPDX-License-Identifier: EUPL-1.2
import { useSearchParams } from 'react-router-dom';
import { BookUser, FileSpreadsheet, Printer, UserPlus } from 'lucide-react';
import { elencoSoci, aggiornaPersona, type SocioEsteso } from '@/data/repo/soci';
import { ETICHETTE_STATO_SOCIO } from '@/domain/soci';
import { formatData } from '@/domain/date';
import { emailValida } from '@/domain/validazione';
import { Button } from '@/ui/button';
import { Badge, PageHeader, StatoVuoto } from '@/ui/misc';
import { Tabella, type ColonnaTabella } from '@/ui/tabella';
import { useApp, useDati } from '@/app/stato';
import { useAzioni } from '@/app/Azioni';
import { salvaPdf } from '@/lib/salva';
import { pdfLibroSoci } from '@/lib/pdf/documenti';
import { ErroreUtente } from '@/data/repo/comune';

export function Soci() {
  const { db, ente } = useApp();
  const azioni = useAzioni();
  const [params] = useSearchParams();
  const { dati, caricamento } = useDati((d) => elencoSoci(d));

  const colonne: ColonnaTabella<SocioEsteso>[] = [
    {
      id: 'tessera',
      titolo: 'Tessera',
      valore: (s) => s.numeroTessera,
      tipo: 'numero',
      larghezza: '6rem',
      cella: (s) =>
        s.numeroTessera ? (
          <span className="tabular font-medium">{s.numeroTessera}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      id: 'nome',
      titolo: 'Socio',
      valore: (s) => s.nominativo,
      cella: (s) => (
        <div>
          <div className="font-medium">{s.nominativo}</div>
          {s.qualifica !== 'Ordinario' && <div className="text-sm text-muted-foreground">{s.qualifica}</div>}
        </div>
      ),
    },
    {
      id: 'cf',
      titolo: 'Codice fiscale',
      valore: (s) => s.persona.codiceFiscale,
      cella: (s) => <span className="font-mono text-sm">{s.persona.codiceFiscale}</span>,
      nascondiSotto: 'xl',
    },
    {
      id: 'email',
      titolo: 'Email',
      valore: (s) => s.persona.email,
      cella: (s) => (
        <span className="text-sm">{s.persona.email ?? <span className="text-muted-foreground">—</span>}</span>
      ),
      modifica: {
        testo: (s) => s.persona.email ?? '',
        salva: async (s, v) => {
          if (v && !emailValida(v)) throw new ErroreUtente('Email non valida');
          await aggiornaPersona(db, s.personaId, { email: v || null });
        },
      },
      nascondiSotto: 'lg',
    },
    {
      id: 'telefono',
      titolo: 'Telefono',
      valore: (s) => s.persona.telefono,
      cella: (s) => (
        <span className="text-sm tabular">
          {s.persona.telefono ?? <span className="text-muted-foreground">—</span>}
        </span>
      ),
      modifica: {
        testo: (s) => s.persona.telefono ?? '',
        salva: (s, v) => aggiornaPersona(db, s.personaId, { telefono: v || null }),
      },
      nascondiSotto: 'xl',
    },
    {
      id: 'ammissione',
      titolo: 'Ammesso il',
      valore: (s) => s.dataAmmissione,
      tipo: 'data',
      cella: (s) => <span className="tabular">{formatData(s.dataAmmissione)}</span>,
    },
    {
      id: 'stato',
      titolo: 'Stato',
      valore: (s) => ETICHETTE_STATO_SOCIO[s.stato],
      cella: (s) => (
        <Badge tono={s.stato === 'attivo' ? 'entrata' : s.stato === 'in_attesa' ? 'avviso' : 'neutro'}>
          {ETICHETTE_STATO_SOCIO[s.stato]}
        </Badge>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        titolo="Libro soci"
        descrizione="Il registro obbligatorio dei soci (art. 15 CTS), con numero di tessera progressivo"
        azioni={
          <>
            <Button
              variant="outline"
              onClick={() =>
                dati && void salvaPdf(`Libro soci - ${ente.denominazione}`, pdfLibroSoci(ente, dati))
              }
              disabled={!dati?.length}
            >
              <Printer /> Stampa libro soci
            </Button>
            <Button onClick={azioni.nuovoSocio}>
              <UserPlus /> Nuovo socio
            </Button>
          </>
        }
      />
      <Tabella
        testId="tabella-soci"
        dati={dati}
        caricamento={caricamento}
        colonne={colonne}
        segnapostoCerca="Cerca nome, tessera, codice fiscale…"
        nomeExport="Soci"
        onRiga={(s) => azioni.modificaSocio(s.id)}
        ordinamentoIniziale={[{ id: 'tessera', desc: false }]}
        filtroIniziale={params.get('filtro')}
        filtri={[
          { id: 'attivi', etichetta: 'Attivi', test: (s) => s.stato === 'attivo' },
          { id: 'attesa', etichetta: 'In attesa', test: (s) => s.stato === 'in_attesa' },
          {
            id: 'cessati',
            etichetta: 'Cessati',
            test: (s) => s.stato === 'cessato' || s.stato === 'respinto',
          },
        ]}
        vuoto={
          <StatoVuoto
            icona={BookUser}
            titolo="Non hai ancora soci"
            testo="Aggiungi il primo socio oppure importa l'elenco che hai già in Excel."
            azione={
              <>
                <Button onClick={azioni.nuovoSocio}>
                  <UserPlus /> Aggiungi il primo socio
                </Button>
                <Button variant="outline" asChild>
                  <a href="#/importa?tipo=soci">
                    <FileSpreadsheet /> Importa da Excel
                  </a>
                </Button>
              </>
            }
          />
        }
      />
    </div>
  );
}
