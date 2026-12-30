// SPDX-License-Identifier: EUPL-1.2
/**
 * Percorsi principali nell'interfaccia: ente demo, spesa registrata in pochi secondi,
 * rendiconti D ed E esportati in PDF e XLSX (salvati in docs/esempi/).
 */
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const ESEMPI = path.resolve('docs/esempi');

async function apriDemo(page: Page) {
  await page.addInitScript(() => localStorage.setItem('tema', 'chiaro'));
  await page.goto('/');
  await page.getByRole('button', { name: /Prova con dati di esempio/ }).click();
  await expect(page.getByRole('heading', { name: 'Associazione Demo APS' })).toBeVisible({ timeout: 30_000 });
}

test('registrare una spesa dalla home in pochi passi', async ({ page }) => {
  await apriDemo(page);
  const inizio = Date.now();
  await page.getByTestId('home-uscita').click();
  await page.keyboard.type('48,90');
  await page.getByPlaceholder(/Bolletta luce/).fill('Bolletta Enel ottobre');
  await expect(page.getByText(/Utenze \(luce, gas, acqua, telefono\)/).first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByText(/Uscita di 48,90\s€ registrata/)).toBeVisible();
  expect(Date.now() - inizio).toBeLessThan(10_000);
  await page.getByRole('navigation').getByRole('link', { name: 'Prima nota' }).click();
  await expect(page.getByTestId('tabella-movimenti').getByText('Bolletta Enel ottobre')).toBeVisible();
});

test('un rimborso riduce la categoria di spesa a cui si riferisce', async ({ page }) => {
  await apriDemo(page);
  await page
    .getByRole('button', { name: /^Entrata/ })
    .first()
    .click();
  await page.keyboard.type('12,30');
  await page.getByPlaceholder(/Offerte festa/).fill('Rimborso bolletta pagata due volte');
  await page.getByRole('switch', { name: /rimborso o uno storno/ }).click();
  const categoria = page.getByRole('button', { name: 'Categoria di uscita da ridurre' });
  await expect(categoria).toContainText('Utenze (luce, gas, acqua, telefono)');
  await page.getByRole('button', { name: 'Salva' }).click();
  await expect(page.getByText(/Entrata di 12,30\s€ registrata/)).toBeVisible();
  await page.goto('/#/prima-nota?filtro=storni');
  const tabella = page.getByTestId('tabella-movimenti');
  await expect(tabella.getByText('Rimborso bolletta pagata due volte')).toBeVisible();
  await expect(tabella.getByText('· storno')).toHaveCount(1);
});

test('rendiconti Modello D ed E in PDF ed Excel', async ({ page }) => {
  fs.mkdirSync(ESEMPI, { recursive: true });
  await apriDemo(page);
  // assegna la categoria ai due movimenti lasciati da sistemare nei dati demo
  await page.goto('/#/prima-nota?filtro=senza-categoria');
  for (let i = 0; i < 2; i++) {
    await page
      .getByRole('button', { name: /Da categorizzare/ })
      .first()
      .click();
    await page.getByRole('option').first().click();
    await expect(page.getByText(/^Categoria: /).first()).toBeVisible();
  }
  await page.goto('/#/rendiconti');
  await expect(page.getByTestId('anteprima-rendiconto')).toBeVisible();
  await expect(page.getByText('movimenti senza categoria bloccano')).toHaveCount(0);

  for (const modello of ['E', 'D'] as const) {
    const scheda = page.locator('div.rounded-lg.border', { hasText: `Modello ${modello} –` }).first();
    const bottone = scheda.getByRole('button', { name: /Usa questo|Selezionato/ });
    if ((await bottone.textContent())?.includes('Usa questo')) await bottone.click();
    await expect(page.getByTestId('anteprima-rendiconto')).toContainText(`MOD. ${modello}`);
    await expect(page.getByTestId('anteprima-rendiconto')).toContainText('Es. 2025');
    const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByTestId('esporta-pdf').click()]);
    await pdf.saveAs(path.join(ESEMPI, `Modello-${modello}-2026-Associazione-Demo-APS.pdf`));
    const [xlsx] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Excel' }).first().click(),
    ]);
    await xlsx.saveAs(path.join(ESEMPI, `Modello-${modello}-2026-Associazione-Demo-APS.xlsx`));
    const dimensione = fs.statSync(
      path.join(ESEMPI, `Modello-${modello}-2026-Associazione-Demo-APS.pdf`),
    ).size;
    expect(dimensione).toBeGreaterThan(10_000);
  }
});

test('libro soci, registro volontari e ricevuta in PDF', async ({ page }) => {
  await apriDemo(page);
  await page.goto('/#/soci');
  const [libro] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Stampa libro soci/ }).click(),
  ]);
  await libro.saveAs(path.join(ESEMPI, 'Libro-soci-Associazione-Demo-APS.pdf'));
  await page.goto('/#/volontari');
  const [reg] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Stampa registro/ }).click(),
  ]);
  await reg.saveAs(path.join(ESEMPI, 'Registro-volontari-Associazione-Demo-APS.pdf'));
  await page.goto('/#/donazioni');
  await page.getByRole('button', { name: 'Azioni' }).first().click();
  const [ric] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: /Scarica ricevuta/ }).click(),
  ]);
  await ric.saveAs(path.join(ESEMPI, 'Ricevuta-erogazione-liberale.pdf'));
});

test('palette comandi con Ctrl+K', async ({ page }) => {
  await apriDemo(page);
  await page.keyboard.press('Control+k');
  await page.keyboard.type('genera rendiconto 2025');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Cambia esercizio')).toContainText('2025');
  await expect(page.getByTestId('anteprima-rendiconto')).toBeVisible();
});
