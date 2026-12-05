// Il modulo di accesso anticipato resta chiuso finché non si preme «Richiedi l'accesso anticipato».
// Senza questo script il modulo è sempre visibile.
(() => {
  const beta = document.getElementById('accesso-anticipato');
  const modulo = document.getElementById('modulo-accesso');
  const pulsante = beta?.querySelector('.beta-apri');
  if (!beta || !modulo || !pulsante) return;

  const apri = (sposta) => {
    beta.classList.remove('chiuso');
    modulo.hidden = false;
    pulsante.setAttribute('aria-expanded', 'true');
    if (sposta) {
      const ridotto = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (matchMedia('(max-width: 59.99rem)').matches) {
        modulo.scrollIntoView({ block: 'start', behavior: ridotto ? 'auto' : 'smooth' });
      }
      modulo.querySelector('input:not([type="hidden"])')?.focus({ preventScroll: true });
    }
  };

  beta.classList.add('modulo-js', 'chiuso');
  modulo.hidden = true;
  pulsante.hidden = false;
  pulsante.addEventListener('click', () => apri(true));

  const daIndirizzo = () => {
    if (location.hash === '#accesso-anticipato') apri(false);
  };
  window.addEventListener('hashchange', daIndirizzo);
  daIndirizzo();
})();
