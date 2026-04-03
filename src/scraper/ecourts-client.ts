import { Page, Response } from 'playwright';
import path from 'path';
import fs from 'fs/promises';
import { ECOURTS } from '@/config/ecourts';
import { CaseData, ScraperError } from './types';
import { SessionManager } from './session-manager';
import { solveCaptchaFromBuffer } from './captcha-solver';
import { parseCaseDetailsHTML } from './html-parser';
import { downloadOrderPdf } from './pdf-downloader';
import { createLogger } from '@/lib/logger';

const logger = createLogger('ecourts-client');
const sessionManager = new SessionManager();

// ── Captcha helpers ────────────────────────────────────────────────────────

/**
 * Fetch the captcha image buffer by reading #captcha_image src and fetching
 * it in-page (preserves the same session cookie so the answer is valid).
 */
async function fetchCaptchaBuffer(page: Page): Promise<Buffer | null> {
  try {
    const imgSrc = await page.evaluate(() => {
      const img = document.querySelector('#captcha_image') as HTMLImageElement | null;
      return img?.src ?? null;
    });
    if (!imgSrc) return null;

    const base64Data = await page.evaluate(async (url) => {
      const res = await fetch(url, { credentials: 'include' });
      const buf = await res.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      return btoa(binary);
    }, imgSrc);

    return Buffer.from(base64Data, 'base64');
  } catch (err) {
    logger.warn({ err }, 'Failed to fetch captcha buffer');
    return null;
  }
}

/**
 * Reload the captcha image by appending a random query param to its src,
 * which forces securimage to generate a fresh code tied to this session.
 */
async function refreshCaptcha(page: Page): Promise<void> {
  await page.evaluate(() => {
    const img = document.querySelector('#captcha_image') as HTMLImageElement | null;
    if (img) {
      const base = img.src.split('?')[0];
      img.src = base + '?' + Math.random().toString(36).slice(2);
    }
  });
  await page.waitForTimeout(800);
}

// ── CNR search ─────────────────────────────────────────────────────────────

/**
 * Submit the CNR form. The portal POSTs to cnr_status/searchByCNR/ and
 * returns JSON: { casetype_list: "<html>", status: 1, div_captcha: "..." }
 * on success, or { errormsg: "Invalid Captcha...", div_captcha: "..." }
 * on captcha failure.
 */
async function submitCNRForm(page: Page, cnrNumber: string): Promise<string | null> {
  const maxAttempts = ECOURTS.RATE_LIMIT.captchaMaxAttempts;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    logger.debug({ attempt }, 'Attempting CNR captcha solve');

    // Re-fill CNR on every attempt — the portal clears the input after a failed submission.
    await page.evaluate(({ sel, val }: { sel: string; val: string }) => {
      const el = document.querySelector(sel) as HTMLInputElement | null;
      if (el) { el.value = val; el.dispatchEvent(new Event('input', { bubbles: true })); }
    }, { sel: ECOURTS.SELECTORS.cnrInput, val: cnrNumber });

    await refreshCaptcha(page);

    const captchaBuffer = await fetchCaptchaBuffer(page);
    if (!captchaBuffer) {
      logger.warn({ attempt }, 'Could not fetch captcha image');
      continue;
    }

    const captchaText = await solveCaptchaFromBuffer(captchaBuffer);
    if (!captchaText) {
      logger.warn({ attempt }, 'OCR returned empty result');
      continue;
    }

    // Set captcha value via JS to bypass Playwright's visibility check —
    // after a failed attempt the portal may hide the input behind an overlay.
    await page.evaluate(({ sel, val }: { sel: string; val: string }) => {
      const el = document.querySelector(sel) as HTMLInputElement | null;
      if (el) {
        el.value = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }, { sel: ECOURTS.SELECTORS.cnrCaptchaInput, val: captchaText });

    // Intercept the searchByCNR AJAX response
    const responsePromise = new Promise<Record<string, unknown>>((resolve) => {
      const handler = async (res: Response) => {
        if (res.url().includes('cnr_status/searchByCNR') || res.url().includes('searchByCNR')) {
          page.off('response', handler);
          try {
            const json = await res.json() as Record<string, unknown>;
            resolve(json);
          } catch {
            resolve({});
          }
        }
      };
      page.on('response', handler);
      setTimeout(() => { page.off('response', handler); resolve({}); }, 10_000);
    });

    // Trigger the search
    await page.evaluate(() => {
      const fn = (window as unknown as Record<string, unknown>)['funViewCinoHistory'];
      if (typeof fn === 'function') (fn as () => void)();
    });

    await page.waitForTimeout(3000);

    const json = await responsePromise;
    logger.debug({ attempt, captchaText, keys: Object.keys(json) }, 'Got CNR response');

    // Success: portal returns case HTML in `casetype_list`
    if (json['casetype_list'] && typeof json['casetype_list'] === 'string' && json['casetype_list'].length > 100) {
      logger.info({ attempt }, 'Got CNR case details');
      return json['casetype_list'];
    }

    // Check for "no record found" type errors
    const errormsg = String(json['errormsg'] ?? '').toLowerCase();
    if (errormsg && !errormsg.includes('captcha')) {
      if (errormsg.includes('no record') || errormsg.includes('not found') || errormsg.includes('invalid cnr')) {
        throw new ScraperError('Case not found for this CNR number', 'CASE_NOT_FOUND');
      }
      logger.warn({ attempt, errormsg }, 'Unknown error from portal');
      continue;
    }

    if (errormsg.includes('captcha')) {
      logger.warn({ attempt, captchaText }, 'Captcha was incorrect');
      // Update captcha image from response if portal returned new one
      if (json['div_captcha'] && typeof json['div_captcha'] === 'string') {
        await page.evaluate((html: string) => {
          const div = document.querySelector('#div_captcha_cnr');
          if (div) div.innerHTML = html;
        }, json['div_captcha']);
      }
      continue;
    }

    logger.warn({ attempt, json: JSON.stringify(json).slice(0, 200) }, 'Unexpected response');
  }

  throw new ScraperError(
    `Captcha solving failed after ${maxAttempts} attempts`,
    'CAPTCHA_FAILED'
  );
}

// ── Public API ─────────────────────────────────────────────────────────────

export async function fetchCaseStatusByCNR(cnrNumber: string): Promise<CaseData | null> {
  const session = await sessionManager.createSession();

  try {
    const page = session.page;

    logger.info({ cnrNumber }, 'Starting eCourts CNR fetch');

    const response = await page.goto(
      `${ECOURTS.BASE_URL}${ECOURTS.ENDPOINTS.cnrSearch}`,
      { waitUntil: 'networkidle', timeout: 30_000 }
    );

    if (!response || response.status() >= 500) {
      throw new ScraperError('eCourts portal returned server error', 'PORTAL_DOWN');
    }

    const bodyText = await page.evaluate(() => document.body.innerText);
    if (bodyText.toLowerCase().includes('session expired')) {
      throw new ScraperError('Portal session expired', 'SESSION_EXPIRED');
    }

    // Wait for CNR input to be present before entering the retry loop
    await page.waitForSelector(ECOURTS.SELECTORS.cnrInput, { timeout: 10_000 });

    // Solve captcha and submit
    const html = await submitCNRForm(page, cnrNumber);
    if (!html) return null;

    const caseData = parseCaseDetailsHTML(html);
    logger.info({ cnrNumber, stage: caseData.currentStage }, 'Case data parsed');

    // Download order PDFs while the browser session is still active.
    // PDFs are stored at storage/pdfs/{cnrNumber}/{YYYY-MM-DD}.pdf and
    // pdfUrl is set to /api/orders/pdf/{cnrNumber}/{YYYY-MM-DD} for serving.
    const ordersWithArgs = caseData.orders.filter(o => o.pdfOnclickArgs?.length);
    logger.info(
      { cnrNumber, totalOrders: caseData.orders.length, ordersWithPdfArgs: ordersWithArgs.length },
      'Order PDF download summary'
    );
    let downloaded = 0, skipped = 0, failed = 0;
    for (const order of caseData.orders) {
      if (!order.pdfOnclickArgs?.length) continue;

      const dateKey = order.orderDate.toISOString().split('T')[0]; // YYYY-MM-DD
      const storageDir = path.join(process.cwd(), 'storage', 'pdfs', cnrNumber);
      const filePath = path.join(storageDir, `${dateKey}.pdf`);

      // Skip if already downloaded from a previous scrape
      const alreadyExists = await fs.access(filePath).then(() => true).catch(() => false);
      if (alreadyExists) {
        order.pdfUrl = `/api/orders/pdf/${cnrNumber}/${dateKey}`;
        skipped++;
        continue;
      }

      const pdfBuffer = await downloadOrderPdf(page, order.pdfOnclickArgs);
      if (pdfBuffer && pdfBuffer.length > 100) {
        await fs.mkdir(storageDir, { recursive: true });
        await fs.writeFile(filePath, pdfBuffer);
        order.pdfUrl = `/api/orders/pdf/${cnrNumber}/${dateKey}`;
        downloaded++;
      } else {
        logger.warn({ cnrNumber, dateKey }, 'PDF download failed or empty');
        failed++;
      }
    }
    logger.info({ cnrNumber, downloaded, skipped, failed }, 'Order PDF downloads complete');

    return caseData;
  } catch (err) {
    if (err instanceof ScraperError) {
      logger.warn({ code: err.code, message: err.message }, 'Scraper error');
      throw err;
    }
    logger.error({ err }, 'Unexpected scraper error');
    throw new ScraperError(`Unexpected error: ${(err as Error).message}`, 'NETWORK_ERROR');
  } finally {
    await sessionManager.destroySession(session);
  }
}
