import { defineConfig } from '@playwright/test';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

// Use any fully installed headless shell from the shared browser cache.
function pickExe() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const root = join(homedir(), 'Library/Caches/ms-playwright');
  if (!existsSync(root)) return undefined;
  for (const d of readdirSync(root).filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse()) {
    const exe = join(root, d, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell');
    if (existsSync(join(root, d, 'INSTALLATION_COMPLETE')) && existsSync(exe)) return exe;
  }
}

const PORT = 8340;
export default defineConfig({
  testDir: 'e2e',
  timeout: 60000,
  use: { baseURL: process.env.BASE || `http://127.0.0.1:${PORT}`, launchOptions: { executablePath: pickExe() } },
  webServer: process.env.BASE ? undefined : {
    command: `DEV=true DATABASE_URL=sqlite:///e2e_mm.db DATABASE_PATH=e2e_mm.db .venv/bin/uvicorn main_fastapi:app --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/ping`,
    reuseExistingServer: true,
  },
  projects: [
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: 'desktop', use: { viewport: { width: 1366, height: 800 } } },
  ],
});
