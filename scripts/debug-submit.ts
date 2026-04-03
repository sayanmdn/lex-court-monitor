/**
 * Debug script — saves the full HTML response after a successful captcha solve.
 * Run: npx tsx scripts/debug-submit.ts
 * Saves HTML to /tmp/ecourts_result.html
 */
import 'dotenv/config';
import { chromium } from 'playwright';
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

  // Allow all resources
  const page = await context.newPage();

  console.log('Navigating...');
  await page.goto('https://services.ecourts.gov.in/ecourtindia_v6/?p=casestatus/index', { waitUntil: 'networkidle' });

  // Fill dropdowns
  await page.selectOption('#sess_state_code', '16');
  await page.waitForTimeout(2000);
  await page.selectOption('#sess_dist_code', '7').catch(() => console.warn('dist failed'));
  await page.waitForTimeout(2000);
  await page.selectOption('#court_complex_code', '1160022@2,3,4,5@N').catch(() => console.warn('complex failed'));
  await page.waitForTimeout(2000);

  // Click Case Number tab
  await page.click('#casenumber-tabMenu').catch(() => console.warn('tab click failed'));
  await page.waitForTimeout(1000);

  // Wait for case type dropdown
  await page.waitForFunction(() => {
    const el = document.querySelector('#case_type') as HTMLSelectElement | null;
    return el && el.options.length > 1;
  }, undefined, { timeout: 10000 }).catch(() => console.warn('case type dropdown not populated'));

  // Fill case form
  await page.selectOption('#case_type', '49^5').catch(() => console.warn('case type select failed'));
  await page.fill('#search_case_no', '28');
  await page.fill('#rgyear', '2012');

  // Save form state screenshot
  const formShot = await page.screenshot({ fullPage: false });
  fs.writeFileSync('/tmp/ecourts_form.png', formShot);
  console.log('Form screenshot saved to /tmp/ecourts_form.png');

  // Captcha solve loop
  for (let attempt = 0; attempt < 5; attempt++) {
    console.log(`\n=== Attempt ${attempt + 1} ===`);

    // Intercept captcha image
    let captchaBuffer: Buffer | null = null;
    const captchaPromise = new Promise<Buffer | null>((resolve) => {
      const timeout = setTimeout(() => { page.off('response', h); resolve(null); }, 8000);
      const h = async (res: import('playwright').Response) => {
        if (res.url().includes('securimage_show.php')) {
          clearTimeout(timeout);
          page.off('response', h);
          try { resolve(Buffer.from(await res.body())); } catch { resolve(null); }
        }
      };
      page.on('response', h);
    });

    // Trigger fresh captcha
    await page.evaluate(() => {
      const img = document.querySelector('#captcha_image') as HTMLImageElement | null;
      if (img) { const src = img.src.split('?')[0]; img.src = src + '?' + Date.now(); }
    });

    captchaBuffer = await captchaPromise;
    if (!captchaBuffer) {
      // Fallback: fetch directly
      const imgSrc = await page.evaluate(() => (document.querySelector('#captcha_image') as HTMLImageElement | null)?.src ?? null);
      if (imgSrc) {
        const b64 = await page.evaluate(async (url) => {
          const r = await fetch(url, { credentials: 'include' });
          const buf = await r.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let s = '';
          for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
          return btoa(s);
        }, imgSrc);
        captchaBuffer = Buffer.from(b64, 'base64');
      }
    }

    if (!captchaBuffer) { console.log('No captcha buffer'); continue; }

    fs.writeFileSync(`/tmp/ecourts_captcha_${attempt}.png`, captchaBuffer);
    const captchaText = await solveCaptcha(captchaBuffer);
    if (!captchaText) { console.log('OCR empty'); continue; }

    await page.fill('#case_captcha_code', captchaText);

    // Check what's in captcha input
    const inputVal = await page.inputValue('#case_captcha_code');
    console.log(`  Captcha input value: "${inputVal}"`);

    // Submit
    const submitResult = await page.evaluate(() => {
      const win = window as unknown as Record<string, unknown>;
      if (typeof win['submitCaseNo'] === 'function') {
        (win['submitCaseNo'] as () => void)();
        return 'called_submitCaseNo';
      }
      const btn = document.querySelector('button[onclick*="submitCaseNo"], input[onclick*="submitCaseNo"]') as HTMLElement | null;
      if (btn) { btn.click(); return 'clicked_button'; }
      return 'function_not_found';
    });
    console.log(`  Submit result: ${submitResult}`);

    await page.waitForTimeout(4000);

    // Save screenshot and HTML
    const shot = await page.screenshot({ fullPage: true });
    fs.writeFileSync(`/tmp/ecourts_after_submit_${attempt}.png`, shot);
    console.log(`  Screenshot saved to /tmp/ecourts_after_submit_${attempt}.png`);

    const html = await page.content();
    fs.writeFileSync(`/tmp/ecourts_result_${attempt}.html`, html);
    console.log(`  HTML saved to /tmp/ecourts_result_${attempt}.html (${html.length} bytes)`);

    // Check page text for results/errors
    const bodyText = await page.evaluate(() => document.body.innerText);
    const lines = bodyText.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 30);
    console.log('  Page text (first 30 lines):');
    lines.forEach(l => console.log('    ' + l));

    // Check for results
    const hasResults = await page.evaluate(() => {
      const els = ['#res_caseNo', '#case_no_res', '#caseno_results', '#caseNoRes'];
      for (const sel of els) {
        const el = document.querySelector(sel);
        if (el && el.innerHTML.trim().length > 50) return { selector: sel, len: el.innerHTML.length };
      }
      return null;
    });
    console.log(`  Results element: ${JSON.stringify(hasResults)}`);

    const isCaptchaWrong = bodyText.toLowerCase().includes('invalid captcha') ||
      bodyText.toLowerCase().includes('captcha does not match') ||
      bodyText.toLowerCase().includes('wrong captcha') ||
      bodyText.toLowerCase().includes('captcha mismatch');
    console.log(`  Captcha wrong: ${isCaptchaWrong}`);

    if (!isCaptchaWrong && hasResults) {
      console.log('\n✓ SUCCESS - results found!');

      // Look for view link
      const viewLinks = await page.evaluate(() => {
        const links = document.querySelectorAll('a, button');
        const found: string[] = [];
        links.forEach(l => {
          const onclick = l.getAttribute('onclick') ?? '';
          const cls = l.className ?? '';
          const text = l.textContent?.trim() ?? '';
          if (onclick.includes('view') || onclick.includes('View') || cls.includes('view') || text.toLowerCase().includes('view')) {
            found.push(`<${l.tagName} onclick="${onclick}" class="${cls}">${text}</${l.tagName}>`);
          }
        });
        return found.slice(0, 10);
      });
      console.log('  View links found:', viewLinks);
      break;
    }
  }

  await browser.close();
  console.log('\nDone. Check /tmp/ecourts_*.html and /tmp/ecourts_*.png for details.');
}

main().catch(err => { console.error(err); process.exit(1); });
