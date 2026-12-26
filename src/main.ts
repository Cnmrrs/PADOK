import '@fontsource-variable/archivo/wdth.css';
import './styles/main.css';
import './styles/game.css';
import { App } from './app/app';

const root = document.getElementById('app')!;
void new App(root).start();
