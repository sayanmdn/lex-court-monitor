import { chromium, Browser, BrowserContext } from 'playwright';
import { ECOURTS } from '@/config/ecourts';
import { createLogger } from '@/lib/logger';

const logger = createLogger('browser-manager');

export class BrowserManager {
  private static instance: BrowserManager;
  private browser: Browser | null = null;

  private constructor() {}

  static getInstance(): BrowserManager {
    if (!BrowserManager.instance) {
      BrowserManager.instance = new BrowserManager();
    }
    return BrowserManager.instance;
  }

  async initialize(): Promise<void> {
    if (this.browser?.isConnected()) return;

    logger.info('Launching Chromium browser...');
    this.browser = await chromium.launch({
      ...ECOURTS.BROWSER_OPTIONS,
      args: [...ECOURTS.BROWSER_OPTIONS.args],
    });

    this.browser.on('disconnected', () => {
      logger.warn('Browser disconnected. Will re-launch on next use.');
      this.browser = null;
    });

    logger.info('Browser launched successfully');
  }

  async ensureReady(): Promise<Browser> {
    if (!this.browser || !this.browser.isConnected()) {
      await this.initialize();
    }
    return this.browser!;
  }

  async newContext(): Promise<BrowserContext> {
    const browser = await this.ensureReady();

    return browser.newContext({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      viewport: { width: 1280, height: 720 },
      locale: 'en-IN',
      timezoneId: 'Asia/Kolkata',
      ignoreHTTPSErrors: true,
    });
  }

  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      logger.info('Browser closed');
    }
  }
}
