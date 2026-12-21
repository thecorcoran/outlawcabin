import '@fontsource/national-park/latin-600.css';
import '@fontsource/national-park/latin-800.css';
import './style.css';
import { Game } from './ui/game';

void document.fonts.ready.then(() => new Game());
