// Effetti di scorrimento della pagina iniziale. Senza questo script (o con «riduci movimento»)
// la pagina resta completa e statica: lo script aggiunge solo l'animazione.
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const radice = document.documentElement;
  radice.classList.add('animato');

  // Comparsa delle sezioni quando entrano nella finestra.
  const elementi = document.querySelectorAll('.rivela');
  if ('IntersectionObserver' in window) {
    const osservatore = new IntersectionObserver(
      (voci) => {
        for (const voce of voci) {
          if (voce.isIntersecting) {
            voce.target.classList.add('visibile');
            osservatore.unobserve(voce.target);
          }
        }
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    elementi.forEach((el) => osservatore.observe(el));
  } else {
    elementi.forEach((el) => el.classList.add('visibile'));
  }

  // Avanzamento (--p da 0 a 1) delle sezioni che si compongono con lo scorrimento.
  const racconti = document.querySelectorAll('.racconto, .manifesto');
  const limita = (n) => Math.min(1, Math.max(0, n));
  let inAttesa = false;

  const aggiorna = () => {
    inAttesa = false;
    const h = window.innerHeight;
    racconti.forEach((el) => {
      const r = el.getBoundingClientRect();
      let p;
      if (el.classList.contains('racconto')) {
        // Parte quando la sezione è a metà schermo, finisce prima che il palco smetta di restare fermo.
        const inizio = h * 0.6;
        const corsa = inizio + Math.max(0, r.height - h) * 0.75;
        p = (inizio - r.top) / corsa;
      } else {
        p = (h * 0.85 - r.top) / (r.height + h * 0.3);
      }
      el.style.setProperty('--p', limita(p).toFixed(4));
    });
  };

  const pianifica = () => {
    if (!inAttesa) {
      inAttesa = true;
      requestAnimationFrame(aggiorna);
    }
  };

  window.addEventListener('scroll', pianifica, { passive: true });
  window.addEventListener('resize', pianifica);
  aggiorna();
})();
