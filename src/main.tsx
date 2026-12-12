import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { initStore } from '@/store/db';
import { generateSeed } from '@/data/seed';
import { startBackground } from '@/api/system';

void initStore(generateSeed).then(() => startBackground());

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
