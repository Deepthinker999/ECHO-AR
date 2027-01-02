import './styles/main.css';
import './styles/hud.css';
import './styles/panels.css';
import { Game } from './core/Game';

const app = document.getElementById('app');
if (app) {
  const game = new Game(app);
  void game.init();

  // Development-only hook so the world clock and state can be inspected in the console.
  if (import.meta.env.DEV) {
    (window as unknown as { __echoGame?: Game }).__echoGame = game;
  }
}
