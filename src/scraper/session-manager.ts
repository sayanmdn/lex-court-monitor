import { BrowserContext, Page } from 'playwright';
import { BrowserManager } from './browser-manager';
import { createLogger } from '@/lib/logger';

const logger = createLogger('session-manager');

export interface Session {
  context: BrowserContext;
  page: Page;
  sessionId: string;
  createdAt: Date;
}

export class SessionManager {
  private static readonly SESSION_TTL_MS = 10 * 60 * 1000; // 10 minutes

  async createSession(): Promise<Session> {
    const context = await BrowserManager.getInstance().newContext();
    const page = await context.newPage();

    // Intercept and block unnecessary resources to speed up scraping
    await page.route('**/*.{png,jpg,jpeg,gif,svg,woff,woff2,ttf,css}', async (route) => {
      const url = route.request().url();
      // Allow captcha image through
      if (url.includes('securimage')) {
        await route.continue();
      } else {
        await route.abort();
      }
    });

    const sessionId = `session_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    logger.debug({ sessionId }, 'New session created');

    return {
      context,
      page,
      sessionId,
      createdAt: new Date(),
    };
  }

  async destroySession(session: Session): Promise<void> {
    try {
      await session.page.close();
      await session.context.close();
      logger.debug({ sessionId: session.sessionId }, 'Session destroyed');
    } catch (err) {
      logger.error({ err }, 'Error destroying session');
    }
  }

  isExpired(session: Session): boolean {
    return Date.now() - session.createdAt.getTime() > SessionManager.SESSION_TTL_MS;
  }
}
