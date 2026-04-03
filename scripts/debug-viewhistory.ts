/**
 * Debug viewHistory — captures the JSON data_list from viewHistory AJAX response.
 * Run: npx tsx scripts/debug-viewhistory.ts
 */
import 'dotenv/config';
import { chromium, Response } from 'playwright';
import sharp from 'sharp';
import { createWorker } from 'tesseract.js';
import * as fs from 'fs';

async function solveCaptcha(buf: Buffer): Promise<string | null> {
  const worker = await createWorker('eng', 1, { logger: () => {} });
  await worker.setParameters({
    tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
    // @ts-expect-error
    tessedit_pageseg_mode: '7',
  });
  const processed = await sharp(buf).grayscale().threshold(128).resize({ width: 450, kernel: 'nearest' }).png().toBuffer();
  const result = await worker.recognize(processed);
  await worker.terminate();
  const text = result.data.text.trim().replace(/\s+/g, '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6);
  console.log(`  OCR: "${text}" (conf: ${Math.round(result.data.confidence)}%)`);
  return text.length >= 3 ? text : null;
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  });
  const page = await context.newPage();

  console.log('Navigating...');
  await page.goto('https://services.ecourts.gov.in/ecourtindia_v6/?p=casestatus/index', { waitUntil: 'networkidle' });
  await page.selectOption('#sess_state_code', '16'); await page.waitForTimeout(2000);
  await page.selectOption('#sess_dist_code', '7').catch(() => {}); await page.waitForTimeout(2000);
  await page.selectOption('#court_complex_code', '1160022@2,3,4,5@N').catch(() => {}); await page.waitForTimeout(2000);
  await page.click('#casenumber-tabMenu').catch(() => {}); await page.waitForTimeout(1000);
  await page.waitForFunction(() => { const el = document.querySelector('#case_type') as HTMLSelectElement | null; return el && el.options.length > 1; }, undefined, { timeout: 10000 }).catch(() => {});
  await page.selectOption('#case_type', '49^5').catch(() => {});
  await page.fill('#search_case_no', '28');
  await page.fill('#rgyear', '2012');

  for (let attempt = 0; attempt < 8; attempt++) {
    let buf: Buffer | null = null;
    const p = new Promise<Buffer | null>((resolve) => {
      const t = setTimeout(() => { page.off('response', h); resolve(null); }, 8000);
      const h = async (res: Response) => {
        if (res.url().includes('securimage_show.php')) {
          clearTimeout(t); page.off('response', h);
          try { resolve(Buffer.from(await res.body())); } catch { resolve(null); }
        }
      };
      page.on('response', h);
    });
    await page.evaluate(() => {
      const img = document.querySelector('#captcha_image') as HTMLImageElement | null;
      if (img) { const src = img.src.split('?')[0]; img.src = src + '?' + Date.now(); }
    });
    buf = await p;
    if (!buf) continue;
    const text = await solveCaptcha(buf);
    if (!text) continue;
    await page.fill('#case_captcha_code', text);
    await page.evaluate(() => {
      const w = window as unknown as Record<string, unknown>;
      if (typeof w['submitCaseNo'] === 'function') (w['submitCaseNo'] as () => void)();
    });
    await page.waitForTimeout(3000);
    const hasResults = await page.evaluate(() => {
      const el = document.querySelector('#case_no_res');
      return el && el.innerHTML.trim().length > 50;
    });
    if (hasResults) { console.log('Got results on attempt', attempt + 1); break; }
  }

  // Intercept viewHistory response
  let dataList = '';
  const responsePromise = new Promise<string>((resolve) => {
    const timeout = setTimeout(() => resolve(''), 8000);
    page.on('response', async (res) => {
      if (res.url().includes('home/viewHistory')) {
        clearTimeout(timeout);
        try {
          const json = await res.json() as { data_list?: string };
          resolve(json.data_list ?? '');
        } catch {
          try { resolve(await res.text()); } catch { resolve(''); }
        }
      }
    });
  });

  // Call viewHistory directly
  console.log('\nCalling viewHistory...');
  await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    if (typeof w['viewHistory'] === 'function') {
      (w['viewHistory'] as (...args: unknown[]) => void)(
        204916000282012, 'WBWM020004612012', 5, '', 'CScaseNumber', 16, 7, 1160022, 'CScaseNumber'
      );
    } else {
      console.log('viewHistory not found');
    }
  });

  dataList = await responsePromise;
  if (dataList) {
    fs.writeFileSync('/tmp/ecourts_case_details.html', dataList);
    console.log('\nCase details HTML saved to /tmp/ecourts_case_details.html (' + dataList.length + ' bytes)');
    console.log('\nFirst 2000 chars:');
    console.log(dataList.slice(0, 2000));
  } else {
    console.log('No data_list received. Trying modal body...');
    await page.waitForTimeout(2000);
    const modalBody = await page.evaluate(() => document.querySelector('#modal_est_trans_body')?.innerHTML ?? '');
    console.log('Modal body length:', modalBody.length);
    if (modalBody) {
      fs.writeFileSync('/tmp/ecourts_case_details.html', modalBody);
      console.log(modalBody.slice(0, 2000));
    }
  }

  await browser.close();
}

main().catch(e => { console.error(e); process.exit(1); });
