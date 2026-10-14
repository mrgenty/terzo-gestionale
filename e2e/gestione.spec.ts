// SPDX-License-Identifier: EUPL-1.2
/**
 * Moduli di gestione: raccolte fondi, 5 per mille, turni, budget, archivio documenti e chiusura
 * guidata, sull'ente demo nel browser. I PDF generati vanno in docs/esempi/.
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

async function scarica(page: Page, azione: () => Promise<void>, nome: string) {
  fs.mkdirSync(ESEMPI, { recursive: true });
  const [d] = await Promise.all([page.waitForEvent('download'), azione()]);
  const file = path.join(ESEMPI, nome);
  await d.saveAs(file);
  return fs.statSync(file).size;
}

test('rendiconto della raccolta fondi occasionale in PDF', async ({ page }) => {
  await apriDemo(page);
  await page.getByRole('navigation').getByRole('link', { name: 'Raccolte fondi' }).click();
  await page.getByText("Raccolta fondi Festa d'estate 2025").click();
  const rendiconto = page.getByTestId('rendiconto-raccolta');
  await expect(rendiconto).toContainText('RENDICONTO DELLA SINGOLA RACCOLTA FONDI OCCASIONALE');
  await expect(rendiconto).toContainText('2.590,00');
  const dim = await scarica(
    page,
    () => page.getByRole('button', { name: 'Rendiconto PDF' }).click(),
    'Rendiconto-raccolta-fondi-occasionale.pdf',
  );
  expect(dim).toBeGreaterThan(5_000);
});

test('5 per mille: Mod. A, relazione e scadenze', async ({ page }) => {
  await apriDemo(page);
  await page.getByRole('navigation').getByRole('link', { name: '5 per mille' }).click();
  await page.getByRole('button', { name: /2023/ }).click();
  const modA = page.getByTestId('rendiconto-5x1000');
  await expect(modA).toContainText('1.845,20');
  await expect(page.getByText('Il totale deve coincidere')).toHaveCount(0);
  expect(
    await scarica(page, () => page.getByRole('button', { name: 'Mod. A' }).click(), 'Mod-A-5x1000.pdf'),
  ).toBeGreaterThan(5_000);
  expect(
    await scarica(page, () => page.getByRole('button', { name: 'Mod. B' }).click(), 'Mod-B-5x1000.pdf'),
  ).toBeGreaterThan(5_000);
  await page.getByRole('tab', { name: 'Adempimenti' }).click();
  await expect(page.getByText(/Rendiconto e relazione/).first()).toBeVisible();
});

test('la sezione 5 per mille si nasconde dalle impostazioni', async ({ page }) => {
  await apriDemo(page);
  const nav = page.getByRole('navigation');
  await expect(nav.getByRole('link', { name: '5 per mille' })).toBeVisible();
  await page.goto('/#/impostazioni');
  await page.getByRole('tab', { name: 'Moduli' }).click();
  await page.getByRole('switch', { name: '5 per mille' }).click();
  await expect(nav.getByRole('link', { name: '5 per mille' })).toHaveCount(0);
  await page.goto('/#/cinque-per-mille');
  await expect(page.getByText('Sezione 5 per mille non attiva')).toBeVisible();
});

test('turno con volontario assegnato e ore', async ({ page }) => {
  await apriDemo(page);
  await page.getByRole('navigation').getByRole('link', { name: 'Turni volontari' }).click();
  await page.getByRole('button', { name: 'Nuovo turno' }).first().click();
  await page.getByPlaceholder('Es. Allestimento stand').fill('Apertura sede');
  await page.getByRole('button', { name: 'Salva' }).click();
  await expect(page.getByText('0 di 2 posti coperti')).toBeVisible();
  await page.getByRole('combobox', { name: 'Volontario da aggiungere' }).click();
  await page.getByRole('option').first().click();
  await page.getByRole('button', { name: 'Assegna' }).click();
  await expect(page.getByText('1 di 2 posti coperti')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('turno').filter({ hasText: 'Apertura sede' })).toContainText('1/2');
  await page.getByRole('tab', { name: 'Ore per volontario' }).click();
  await expect(page.getByTestId('ore-volontari')).toBeVisible();
});

test('budget, archivio documenti e chiusura guidata', async ({ page }) => {
  await apriDemo(page);
  await page.getByRole('navigation').getByRole('link', { name: 'Budget' }).click();
  await expect(page.getByTestId('indicatori')).toContainText('Autofinanziamento');
  await page.getByRole('navigation').getByRole('link', { name: 'Documenti' }).click();
  await expect(page.getByTestId('tabella-documenti')).toContainText('Contratto di locazione della sede');
  await page.getByRole('navigation').getByRole('link', { name: 'Chiusura esercizio' }).click();
  const controlli = page.getByTestId('controlli-chiusura');
  await expect(controlli).toContainText('movimenti senza categoria');
  await expect(page.getByRole('button', { name: /Chiudi l'esercizio/ })).toBeDisabled();
});
