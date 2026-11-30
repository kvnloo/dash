import army from './e2e/mbp-army/playwright.config';
import { defineConfig } from 'playwright/test';
export default defineConfig({ ...army, reporter: 'list', testDir: './e2e/mbp-army', workers: 1, projects: [
  { name: 'phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { name: 'desktop', use: { viewport: { width: 480, height: 780 } } },
], use: { ...army.use, launchOptions: { executablePath: '/usr/bin/google-chrome-stable', args: ['--use-angle=vulkan', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'] }, video: 'off', trace: 'retain-on-failure' } });
