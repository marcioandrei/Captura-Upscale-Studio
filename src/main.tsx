import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { App } from './App';
import { CaptureOverlay } from './components/CaptureOverlay';
import { SeriesToast } from './components/SeriesToast';

const rawParams = window.location.hash
  ? window.location.hash.replace(/^#/, '')
  : window.location.search;
const params = new URLSearchParams(rawParams);
const windowMode = params.get('window');

function RootView() {
  if (windowMode === 'overlay') {
    return <CaptureOverlay />;
  }
  if (windowMode === 'toast') {
    return <SeriesToast />;
  }
  return <App />;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootView />
  </React.StrictMode>
);
