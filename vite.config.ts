import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));

// Dev 版を置くパス。推測されにくい名前にしている（Release 版のトップから辿れない）。
export const DEV_PATH = 'dev-pgpe3cwhin';

export default defineConfig(({ mode }) => {
  const isDev = mode === 'dev';
  return {
    root: resolve(here, 'apps', isDev ? 'dev' : 'release'),
    base: './',
    publicDir: resolve(here, 'public'),
    build: {
      outDir: resolve(here, 'dist', isDev ? DEV_PATH : ''),
      // Release を先にビルドするので、Dev のビルドで Release の出力を消さない
      emptyOutDir: !isDev,
    },
    define: {
      __APP_EDITION__: JSON.stringify(isDev ? 'dev' : 'release'),
    },
  };
});
