import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));

// Dev 版を置くパス。推測されにくい名前にしている（Release 版のトップから辿れない）。
export const DEV_PATH = 'dev-pgpe3cwhin';

// Dev 試作版（ライブラリを作って試す版）を置くパス。Dev 版の下に置く
export const NEXT_PATH = `${DEV_PATH}/next`;

export default defineConfig(({ mode }) => {
  const app = mode === 'dev' ? 'dev' : mode === 'next' ? 'next' : 'release';
  return {
    root: resolve(here, 'apps', app),
    base: './',
    publicDir: resolve(here, 'public'),
    build: {
      outDir: resolve(here, 'dist', app === 'dev' ? DEV_PATH : app === 'next' ? NEXT_PATH : ''),
      // Release → Dev → 試作版の順にビルドするので、あとのビルドで前の出力を消さない
      emptyOutDir: app === 'release',
    },
    define: {
      __APP_EDITION__: JSON.stringify(app),
    },
  };
});
