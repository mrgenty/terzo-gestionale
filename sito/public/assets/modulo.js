// Il modulo di accesso anticipato resta chiuso finché non si preme «Richiedi l'accesso anticipato».
// Senza questo script il modulo è sempre visibile.
(() => {
  const box = document.getElementById('accesso-anticipato');
  const modulo = document.getElementById('modulo-accesso');
  const pulsante = box?.querySelector('.apri-modulo');
  if (!box || !modulo || !pulsante) return;

  const apri = (sposta) => {
    box.classList.remove('chiuso');
    modulo.hidden = false;
    pulsante.setAttribute('aria-expanded', 'true');
    if (sposta) {
      const ridotto = matchMedia('(prefers-reduced-motion: reduce)').matches;
      modulo.scrollIntoView({ block: 'nearest', behavior: ridotto ? 'auto' : 'smooth' });
      modulo.querySelector('input:not([type="hidden"])')?.focus({ preventScroll: true });
    }
  };

  box.classList.add('modulo-js', 'chiuso');
  modulo.hidden = true;
  pulsante.hidden = false;
  pulsante.addEventListener('click', () => apri(true));

  const daIndirizzo = () => {
    if (location.hash === '#accesso-anticipato') apri(false);
  };
  window.addEventListener('hashchange', daIndirizzo);
  daIndirizzo();
})();
