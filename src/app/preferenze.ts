// SPDX-License-Identifier: EUPL-1.2
/** Preferenze dell'interfaccia salvate nel computer (tema e zoom), non nel database dell'ente. */
import * as React from 'react';

export type Tema = 'chiaro' | 'scuro' | 'auto';

const leggi = (k: string, d: string) => {
  try {
    return localStorage.getItem(k) ?? d;
  } catch {
    return d;
  }
};
const scrivi = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* ignora */
  }
};

export function applicaTema(t: Tema) {
  const scuro = t === 'scuro' || (t === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', scuro);
}

export function applicaZoom(z: number) {
  document.documentElement.style.setProperty('--zoom', String(z));
}

export const ZOOM_MIN = 0.8;
export const ZOOM_MAX = 1.5;

export function inizializzaPreferenze() {
  applicaTema(leggi('tema', 'auto') as Tema);
  applicaZoom(Number(leggi('zoom', '1')) || 1);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (leggi('tema', 'auto') === 'auto') applicaTema('auto');
  });
  // Ctrl/Cmd + / − / 0 : zoom di tutta l'interfaccia (persistente)
  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    let z = Number(leggi('zoom', '1')) || 1;
    if (e.key === '+' || e.key === '=') z = Math.min(ZOOM_MAX, Math.round((z + 0.1) * 10) / 10);
    else if (e.key === '-') z = Math.max(ZOOM_MIN, Math.round((z - 0.1) * 10) / 10);
    else if (e.key === '0') z = 1;
    else return;
    e.preventDefault();
    scrivi('zoom', String(z));
    applicaZoom(z);
    window.dispatchEvent(new CustomEvent('zoom', { detail: z }));
  });
}

export function useTema(): [Tema, (t: Tema) => void] {
  const [t, setT] = React.useState<Tema>(() => leggi('tema', 'auto') as Tema);
  return [
    t,
    (nuovo) => {
      scrivi('tema', nuovo);
      applicaTema(nuovo);
      setT(nuovo);
    },
  ];
}

export function useZoom(): [number, (z: number) => void] {
  const [z, setZ] = React.useState(() => Number(leggi('zoom', '1')) || 1);
  React.useEffect(() => {
    const h = (e: Event) => setZ((e as CustomEvent<number>).detail);
    window.addEventListener('zoom', h);
    return () => window.removeEventListener('zoom', h);
  }, []);
  return [
    z,
    (nuovo) => {
      const v = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, nuovo));
      scrivi('zoom', String(v));
      applicaZoom(v);
      setZ(v);
    },
  ];
}

export const preferenza = { leggi, scrivi };
