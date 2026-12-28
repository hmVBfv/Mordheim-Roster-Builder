import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
import { startStill } from './art/still.ts';
import { startTrail } from './bugs/trail.ts';
import { applyTheme, watchSystemTheme } from './theme/theme.ts';
import { startTouch } from './ui/swipe/boot.ts';
import './theme/base.css';

startTrail();
applyTheme();
watchSystemTheme();
startStill();
startTouch();

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
