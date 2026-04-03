import 'dotenv/config';
import { BrowserManager } from '../src/scraper/browser-manager';
import { initTesseract, terminateTesseract, solveCaptchaFromBuffer } from '../src/scraper/captcha-solver';
import { ECOURTS } from '../src/config/ecourts';
import type { Response } from 'playwright';
import * as cheerio from 'cheerio';

async function main() {
  await BrowserManager.getInstance().initialize();
  await initTesseract();
  const ctx = await BrowserManager.getInstance().newContext();
  const page = await ctx.newPage();
  await page.goto(ECOURTS.BASE_URL + ECOURTS.ENDPOINTS.cnrSearch, { waitUntil: 'networkidle', timeout: 30000 });
  await page.fill('#cino', 'WBWM020004612012');

  for (let attempt = 0; attempt < 8; attempt++) {
    await page.evaluate(() => {
      const img = document.querySelector('#captcha_image') as HTMLImageElement;
      if (img) { const s = img.src.split('?')[0]; img.src = s + '?' + Math.random().toString(36).slice(2); }
    });
    await page.waitForTimeout(800);

    const imgSrc = await page.evaluate(() => (document.querySelector('#captcha_image') as HTMLImageElement)?.src ?? null);
    const b64 = await page.evaluate(async (url: string) => {
      const r = await fetch(url, { credentials: 'include' });
      const buf = await r.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let s = '';
      for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
      return btoa(s);
    }, imgSrc!);

    const captcha = await solveCaptchaFromBuffer(Buffer.from(b64, 'base64'));
    if (!captcha) continue;

    await page.locator('#fcaptcha_code').fill(captcha);

    let html = '';
    const p = new Promise<void>(resolve => {
      const h = async (res: Response) => {
        if (res.url().includes('searchByCNR')) {
          page.off('response', h);
          try { const j = await res.json() as Record<string, unknown>; html = j['casetype_list'] as string ?? ''; } catch {}
          resolve();
        }
      };
      page.on('response', h);
      setTimeout(resolve, 10000);
    });

    await page.evaluate(() => { (window as unknown as Record<string, () => void>)['funViewCinoHistory']?.(); });
    await page.waitForTimeout(4000);
    await p;

    if (html.length > 100) {
      const $ = cheerio.load(html);
      $('table.order_table tr').each((i, row) => {
        if (i === 0) return;
        const link = $(row).find('a').first();
        console.log(`row ${i} | href="${link.attr('href')}" | onclick="${link.attr('onclick')}" | text="${link.text().trim()}"`);
      });
      break;
    }
    console.log(`attempt ${attempt} - no html`);
  }

  await terminateTesseract();
  await ctx.close();
  await BrowserManager.getInstance().close();
}

main().catch(e => { console.error(e); process.exit(1); });
