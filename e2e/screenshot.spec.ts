// SPDX-License-Identifier: EUPL-1.2
/** Screenshot di tutte le schermate principali in tema chiaro e scuro, per la revisione e il manuale. */
import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

const DIR = path.resolve('docs/screenshot');

const PAGINE: { nome: string; url: string; attesa?: string; azione?: (p: Page) => Promise<void> }[] = [
  { nome: '02-home', url: '/#/' },
  { nome: '03-prima-nota', url: '/#/prima-nota' },
  {
    nome: '04-nuova-uscita',
    url: '/#/prima-nota',
    azione: async (p) => {
      await p.getByTestId('nuova-uscita').click();
      await p.keyboard.type('48,90');
      await p.getByPlaceholder(/Bolletta luce/).fill('Bolletta Enel ottobre');
      await p.waitForTimeout(300);
    },
  },
  { nome: '05-rendiconti', url: '/#/rendiconti', attesa: 'anteprima-rendiconto' },
  {
    nome: '06-rendiconti-anteprima',
    url: '/#/rendiconti',
    attesa: 'anteprima-rendiconto',
    azione: async (p) => p.getByTestId('anteprima-rendiconto').scrollIntoViewIfNeeded(),
  },
  {
    nome: '07-rendiconti-quadratura',
    url: '/#/rendiconti',
    azione: async (p) => {
      await p.getByRole('tab', { name: /Quadratura/ }).click();
    },
  },
  {
    nome: '08-rendiconti-checklist',
    url: '/#/rendiconti',
    azione: async (p) => {
      await p.getByRole('tab', { name: /Pronto per l'approvazione/ }).click();
    },
  },
  { nome: '09-soci', url: '/#/soci' },
  {
    nome: '10-scheda-socio',
    url: '/#/soci',
    azione: async (p) => {
      await p.getByTestId('tabella-soci').getByText('Rossi Giulia').click();
    },
  },
  { nome: '11-quote', url: '/#/quote' },
  { nome: '12-volontari', url: '/#/volontari' },
  { nome: '13-donazioni', url: '/#/donazioni' },
  { nome: '14-verbali', url: '/#/verbali' },
  { nome: '15-nuovo-verbale', url: '/#/verbali/nuovo' },
  { nome: '16-scadenze', url: '/#/scadenze' },
  { nome: '17-privacy', url: '/#/privacy' },
  { nome: '18-backup', url: '/#/backup' },
  { nome: '19-importa', url: '/#/importa' },
  { nome: '20-piano-dei-conti', url: '/#/piano-dei-conti' },
  { nome: '21-impostazioni', url: '/#/impostazioni' },
  {
    nome: '22-palette-comandi',
    url: '/#/',
    azione: async (p) => {
      await p.keyboard.press('Control+k');
      await p.keyboard.type('nuova');
    },
  },
  {
    nome: '23-menu-nuovo',
    url: '/#/',
    azione: async (p) => {
      await p.getByTestId('nuovo').click();
    },
  },
  { nome: '24-eventi', url: '/#/eventi' },
  { nome: '25-scheda-evento', url: '/#/eventi/1' },
  { nome: '26-raccolta-fondi', url: '/#/raccolte/1', attesa: 'rendiconto-raccolta' },
  { nome: '27-cinque-per-mille', url: '/#/cinque-per-mille/1', attesa: 'rendiconto-5x1000' },
  { nome: '28-turni', url: '/#/turni?evento=1' },
  { nome: '29-budget', url: '/#/budget', attesa: 'indicatori' },
  { nome: '30-documenti', url: '/#/documenti' },
  { nome: '31-chiusura', url: '/#/chiusura', attesa: 'controlli-chiusura' },
];

for (const tema of ['chiaro', 'scuro'] as const) {
  test(`screenshot tema ${tema}`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.addInitScript((t) => localStorage.setItem('tema', t), tema);
    await page.goto('/');
    await page.screenshot({ path: path.join(DIR, tema, '00-benvenuto.png') });
    await page.getByRole('button', { name: /Configura la tua associazione/ }).click();
    await expect(page.getByText('Come si chiama la tua associazione?')).toBeVisible();
    await page.screenshot({ path: path.join(DIR, tema, '01-primo-avvio.png') });
    await page.getByRole('button', { name: 'Annulla' }).click();
    await page.getByRole('button', { name: /Prova con dati di esempio/ }).click();
    await expect(page.getByRole('heading', { name: 'Associazione Demo APS' })).toBeVisible({
      timeout: 30_000,
    });
    for (const p of PAGINE) {
      await page.goto(p.url);
      await page.waitForLoadState('networkidle');
      if (p.attesa) await expect(page.getByTestId(p.attesa)).toBeVisible();
      await page.waitForTimeout(400);
      if (p.azione) await p.azione(page);
      await page.waitForTimeout(350);
      await page.screenshot({ path: path.join(DIR, tema, `${p.nome}.png`) });
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
    }
  });
}
