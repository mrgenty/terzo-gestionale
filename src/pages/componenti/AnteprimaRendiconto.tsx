// SPDX-License-Identifier: EUPL-1.2
/** Anteprima a schermo del rendiconto, con la stessa struttura del PDF. Le voci sono cliccabili. */
import type { DocumentoRendiconto, Riga } from '@/domain/rendiconto/documento';
import { formatImporto } from '@/domain/money';
import { cn } from '@/ui/cn';
import { NOTA_PROVVISORIO } from '@/lib/pdf/documenti';

function Etichetta({ r, onVoce }: { r: Riga | null; onVoce: (r: Riga) => void }) {
  if (!r) return <td className="border px-2 py-1" />;
  const cliccabile = !!r.voci?.length;
  const cls = cn(
    'border px-2 py-1 align-top',
    (r.stile === 'titolo' || r.stile === 'totaleGenerale') && 'font-semibold',
    r.destra && 'text-right',
    r.stile === 'totaleGenerale' && 'bg-muted/60',
  );
  return (
    <td className={cls}>
      {cliccabile ? (
        <button
          type="button"
          onClick={() => onVoce(r)}
          className={cn('text-left hover:text-primary hover:underline', r.destra && 'text-right')}
          title="Mostra i movimenti"
        >
          {r.etichetta}
        </button>
      ) : (
        r.etichetta
      )}
    </td>
  );
}

function Valore({
  v,
  r,
  mostra = true,
  onVoce,
}: {
  v: number | null | undefined;
  r: Riga | null;
  mostra?: boolean;
  onVoce: (r: Riga) => void;
}) {
  const cls = cn(
    'w-28 whitespace-nowrap border px-2 py-1 text-right tabular align-top',
    r && r.stile !== 'voce' && 'font-semibold',
    r?.stile === 'totaleGenerale' && 'bg-muted/60',
    v != null && v < 0 && 'text-uscita',
  );
  if (!r || v == null || !mostra) return <td className={cls} />;
  if (r.voci?.length && v !== 0)
    return (
      <td className={cls}>
        <button type="button" onClick={() => onVoce(r)} className="hover:text-primary hover:underline">
          {formatImporto(v)}
        </button>
      </td>
    );
  return <td className={cls}>{formatImporto(v)}</td>;
}

export function AnteprimaRendiconto({
  doc,
  intestazione,
  onVoce,
  testiAggiuntivi,
}: {
  doc: DocumentoRendiconto;
  intestazione: React.ReactNode;
  onVoce: (r: Riga) => void;
  testiAggiuntivi?: Record<string, string>;
}) {
  const p = doc.conPrecedente;
  const th = 'border bg-muted px-2 py-1 font-semibold';
  return (
    <div
      className="mx-auto max-w-[1000px] rounded-xl border bg-card p-8 text-[0.8125rem] leading-snug text-card-foreground shadow-sm"
      data-testid="anteprima-rendiconto"
    >
      {intestazione}
      {doc.stato === 'provvisorio' && (
        <div
          className="mb-3 rounded-md border border-avviso/40 bg-avviso-soft px-3 py-2 text-sm font-medium"
          role="note"
        >
          PROVVISORIO – {NOTA_PROVVISORIO}
        </div>
      )}
      {doc.modello === 'E' && <div className="text-right text-xs text-muted-foreground">ALLEGATO</div>}
      <div className="mt-2 font-bold underline">{doc.intestazione}</div>
      <div className="mt-2 text-center text-base font-bold">{doc.titolo}</div>
      <div className="mb-3 mt-1">{doc.sottotitolo}</div>
      {doc.tabelle.map((t, i) =>
        t.tipo === 'doppia' ? (
          <table key={i} className="mb-4 w-full border-collapse">
            <thead>
              <tr>
                <th className={cn(th, 'text-left')}>{t.intestazioneSx}</th>
                <th className={th}>{doc.colonne[0]}</th>
                <th className={th}>{doc.colonne[1]}</th>
                <th className={cn(th, 'text-left')}>{t.intestazioneDx}</th>
                <th className={th}>{doc.colonne[0]}</th>
                <th className={th}>{doc.colonne[1]}</th>
              </tr>
            </thead>
            <tbody>
              {t.righe.map(([sx, dx], j) => (
                <tr key={j}>
                  <Etichetta r={sx} onVoce={onVoce} />
                  <Valore v={sx?.t} r={sx} onVoce={onVoce} />
                  <Valore v={sx?.t1} r={sx} mostra={p} onVoce={onVoce} />
                  <Etichetta r={dx} onVoce={onVoce} />
                  <Valore v={dx?.t} r={dx} onVoce={onVoce} />
                  <Valore v={dx?.t1} r={dx} mostra={p} onVoce={onVoce} />
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table key={i} className="mb-4 w-full border-collapse">
            <thead>
              <tr>
                <th className={cn(th, 'bg-transparent')} />
                <th className={th}>{doc.colonne[0]}</th>
                <th className={th}>{doc.colonne[1]}</th>
              </tr>
            </thead>
            <tbody>
              {t.righe.map((r, j) => (
                <tr key={j}>
                  <Etichetta r={{ ...r, destra: false }} onVoce={onVoce} />
                  <Valore v={r.t} r={r} onVoce={onVoce} />
                  <Valore v={r.t1} r={r} mostra={p} onVoce={onVoce} />
                </tr>
              ))}
            </tbody>
          </table>
        ),
      )}
      <div className="mb-1 mt-2 font-semibold">
        {doc.titoloFigurativi}
        <sup>1</sup>
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={cn(th, 'text-left')}>{doc.figurativi.intestazioneSx}</th>
            <th className={th}>{doc.colonne[0]}</th>
            <th className={th}>{doc.colonne[1]}</th>
            <th className={cn(th, 'text-left')}>{doc.figurativi.intestazioneDx}</th>
            <th className={th}>{doc.colonne[0]}</th>
            <th className={th}>{doc.colonne[1]}</th>
          </tr>
        </thead>
        <tbody>
          {doc.figurativi.righe.map(([sx, dx], j) => (
            <tr key={j}>
              <Etichetta r={sx} onVoce={onVoce} />
              <Valore v={sx?.t} r={sx} onVoce={onVoce} />
              <Valore v={sx?.t1} r={sx} mostra={p} onVoce={onVoce} />
              <Etichetta r={dx} onVoce={onVoce} />
              <Valore v={dx?.t} r={dx} onVoce={onVoce} />
              <Valore v={dx?.t1} r={dx} mostra={p} onVoce={onVoce} />
            </tr>
          ))}
        </tbody>
      </table>
      {doc.sezioniTesto.map((s) => (
        <div key={s.titolo} className="mt-4 border p-3">
          <div className="mb-1">{s.titolo}</div>
          <div>{s.testo}</div>
          {testiAggiuntivi?.[s.titolo] && (
            <div className="mt-2 whitespace-pre-wrap">{testiAggiuntivi[s.titolo]}</div>
          )}
        </div>
      ))}
      <p className="mt-4 text-xs text-muted-foreground">
        <sup>1</sup> {doc.notaFigurativi}
      </p>
    </div>
  );
}
