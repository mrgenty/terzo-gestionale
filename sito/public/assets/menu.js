// Menu a tendina per gli schermi stretti. Senza questo script i collegamenti restano visibili come elenco.
(() => {
  const testata = document.querySelector('.testata');
  const pulsante = testata?.querySelector('.apri-menu');
  const menu = testata?.querySelector('.menu');
  if (!testata || !pulsante || !menu) return;

  testata.classList.add('menu-js');
  pulsante.hidden = false;
  const stretto = matchMedia('(max-width: 47.99rem)');

  const imposta = (aperto) => {
    testata.classList.toggle('aperto', aperto);
    pulsante.setAttribute('aria-expanded', String(aperto));
    pulsante.querySelector('.visivamente-nascosto').textContent = aperto ? 'Chiudi il menu' : 'Menu';
  };

  pulsante.addEventListener('click', () => imposta(!testata.classList.contains('aperto')));
  menu.addEventListener('click', (e) => {
    if (e.target.closest('a')) imposta(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && testata.classList.contains('aperto')) {
      imposta(false);
      pulsante.focus();
    }
  });
  document.addEventListener('click', (e) => {
    if (testata.classList.contains('aperto') && !testata.contains(e.target)) imposta(false);
  });
  stretto.addEventListener('change', () => imposta(false));
})();
