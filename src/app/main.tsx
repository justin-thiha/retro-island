import { mountRetroIsland } from '../embed';

const el = document.getElementById('root');
if (!el) throw new Error('index.html is missing #root');

if (import.meta.env.DEV && location.hash === '#/dev/character') {
  void Promise.all([import('react-dom/client'), import('../world/character/CharacterLab')]).then(([{ createRoot }, { CharacterLab }]) => createRoot(el).render(<CharacterLab />));
} else {
  mountRetroIsland(el);
}
