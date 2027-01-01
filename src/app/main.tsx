import { mountRetroIsland } from '../embed';
import { startInstallHint } from './install';
import { startServiceWorker } from './serviceWorker';

const el = document.getElementById('root');
if (!el) throw new Error('index.html is missing #root');

if (import.meta.env.DEV && location.hash === '#/dev/character') {
  void Promise.all([import('react-dom/client'), import('../world/character/CharacterLab')]).then(([{ createRoot }, { CharacterLab }]) => createRoot(el).render(<CharacterLab />));
} else {
  startInstallHint();
  mountRetroIsland(el);
  startServiceWorker();
}
