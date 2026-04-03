import { Page } from 'playwright';
import { ECOURTS } from '@/config/ecourts';
import { createLogger } from '@/lib/logger';

const logger = createLogger('pdf-downloader');

function isPdfBytes(buf: Buffer): boolean {
  return buf.length > 4 && buf.toString('ascii', 0, 4) === '%PDF';
}

async function fetchWithSessionCookies(page: Page, url: string): Promise<Buffer | null> {
  const cookies = await page.context().cookies();
  const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
  try {
    const resp = await fetch(url, { headers: { Cookie: cookieHeader } });
    if (!resp.ok) return null;
    const buf = Buffer.from(await resp.arrayBuffer());
    return isPdfBytes(buf) ? buf : null;
  } catch {
    return null;
  }
}

/**
 * Trigger displayPdf(...args) within the active Playwright session and capture
 * the resulting PDF bytes.
 *
 * Strategy:
 *  1. Invoke displayPdf() in the page, confirm it exists.
 *  2. Only then listen for network responses — avoids catching unrelated traffic
 *     that fires before the call and contains short "pdf"-named URLs.
 *  3. Validate response body starts with %PDF magic bytes — not just size/URL.
 *  4. Also handle popup case (displayPdf opens a new tab).
 */
export async function downloadOrderPdf(page: Page, args: string[]): Promise<Buffer | null> {
  // Step 1: invoke displayPdf and confirm it exists
  let invoked: boolean;
  try {
    const result = await page.evaluate((a: string[]) => {
      const fn = (window as unknown as Record<string, unknown>)['displayPdf'];
      if (typeof fn !== 'function') return false;
      (fn as (...fnArgs: string[]) => void)(...a);
      return true;
    }, args);
    invoked = result;
  } catch (err) {
    logger.warn({ err }, 'displayPdf invocation threw an error');
    return null;
  }

  if (!invoked) {
    logger.warn('displayPdf not found on window — PDF cannot be downloaded this way');
    return null;
  }

  // Step 2: now wait for either a response or a popup, with a 15s window
  return new Promise((resolve) => {
    let done = false;
    const finish = (buf: Buffer | null) => {
      if (done) return;
      done = true;
      page.off('response', responseHandler);
      resolve(buf);
    };

    const timeoutId = setTimeout(() => {
      logger.warn('PDF download timed out — no capturable response after displayPdf');
      finish(null);
    }, 25_000);

    const responseHandler = async (res: import('playwright').Response) => {
      const url = res.url();
      const ct = res.headers()['content-type'] ?? '';
      // Always read the display_pdf response — eCourts returns text/html content-type
      // even when serving actual PDF bytes (server-side misconfiguration).
      const isDisplayPdf = url.includes('display_pdf') || url.includes('displayPdf');
      if (!isDisplayPdf) return;
      logger.debug({ url, ct }, 'display_pdf response received');
      try {
        const body = await res.body();
        if (isPdfBytes(body)) {
          // Server returned raw PDF bytes directly
          logger.info({ bytes: body.length }, 'PDF bytes received directly');
          clearTimeout(timeoutId);
          finish(body);
          return;
        }
        // eCourts returns JSON: {"order":"reports/filename.pdf"}
        const json = JSON.parse(body.toString('utf8')) as Record<string, unknown>;
        if (typeof json.order === 'string') {
          const pdfUrl = ECOURTS.BASE_URL + json.order;
          logger.info({ pdfUrl }, 'Fetching PDF from resolved URL');
          const pdfBuf = await fetchWithSessionCookies(page, pdfUrl);
          if (pdfBuf) {
            logger.info({ bytes: pdfBuf.length }, 'PDF downloaded successfully');
            clearTimeout(timeoutId);
            finish(pdfBuf);
          } else {
            logger.warn({ pdfUrl }, 'PDF fetch returned no valid bytes');
            clearTimeout(timeoutId);
            finish(null);
          }
        } else {
          logger.warn({ body: body.toString('utf8', 0, 200) }, 'display_pdf returned unexpected response');
          clearTimeout(timeoutId);
          finish(null);
        }
      } catch (err) {
        logger.warn({ err }, 'Failed to process display_pdf response');
        clearTimeout(timeoutId);
        finish(null);
      }
    };
    page.on('response', responseHandler);

    // Also handle popup case
    page.once('popup', async (popup) => {
      try {
        await popup.waitForLoadState('load', { timeout: 10_000 });
        const url = popup.url();
        logger.info({ url }, 'Popup opened after displayPdf');
        if (url && url !== 'about:blank' && !done) {
          const buf = await fetchWithSessionCookies(page, url);
          if (buf) {
            clearTimeout(timeoutId);
            finish(buf);
          }
        }
        await popup.close().catch(() => {});
      } catch (err) {
        logger.warn({ err }, 'Popup PDF handling failed');
        await popup.close().catch(() => {});
      }
    });
  });
}
