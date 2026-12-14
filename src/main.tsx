import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { initStore } from '@/store/db';
import { generateSeed } from '@/data/seed';
import { startBackground } from '@/api/system';
import { useLang } from '@/i18n/lang';
import { initLanguage } from '@/i18n/runtime';

void initStore(generateSeed).then(() => startBackground());

/** A language switch remounts the app so every screen renders again in the new language. */
function Root() {
  const lang = useLang();
  return <App key={lang} />;
}

void initLanguage().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <Root />
    </React.StrictMode>,
  );
});
