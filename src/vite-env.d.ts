/// <reference types="vite/client" />

import type { CapturaApi } from '../electron/preload';

declare global {
  interface Window {
    capturaApi: CapturaApi;
  }
}

export {};
