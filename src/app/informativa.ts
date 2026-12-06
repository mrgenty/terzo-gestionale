// SPDX-License-Identifier: EUPL-1.2
/** Informativa privacy del programma e del cloud, pubblicata sul sito. */
import { piattaforma } from '@/platform';

export const INFORMATIVA_PRIVACY = 'https://terzogestionale.app/privacy';

export async function apriInformativaPrivacy() {
  if (piattaforma.tipo === 'desktop') {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(INFORMATIVA_PRIVACY);
  } else {
    window.open(INFORMATIVA_PRIVACY, '_blank', 'noopener,noreferrer');
  }
}
