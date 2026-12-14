import { defineConfig, devices } from '@playwright/test';

// 画面を操作する自動テスト（作成機能が壊れていないかを公開前に確かめる）。
// 先に npm run build しておくこと。ビルド済みのサイトを vite preview で開いて操作する。
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'list' : 'line',
  use: { baseURL: 'http://localhost:4310', acceptDownloads: true },
  webServer: { command: 'npx vite preview --port 4310 --strictPort', url: 'http://localhost:4310', reuseExistingServer: !process.env.CI },
  projects: [
    { name: 'スマホ', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 } } },
    { name: 'PC', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
});
