/**
 * Debug captcha pipeline — captures live captcha from eCourts and tests OCR.
 * Run: npx tsx scripts/debug-captcha.ts
 * Saves captcha images to /tmp/captcha_*.png for manual inspection.
 */
import 'dotenv/config';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { createWorker } from 'tesseract.js';
import * as fs from 'fs';

async function preprocessImage(buf: Buffer): Promise<Buffer> {
  return sharp(buf)
    .grayscale()
    .normalize()
    .threshold(128)
    .resize({ width: 450, kernel: 'nearest' })
    .png()
    .toBuffer();
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  });
  const page = await context.newPage();

  console.log('Loading eCourts page...');
  await page.goto('https://services.ecourts.gov.in/ecourtindia_v6/?p=casestatus/index', {
    waitUntil: 'networkidle',
  });

  // Initialize Tesseract
  console.log('Initializing Tesseract...');
  const worker = await createWorker('eng', 1, { logger: () => {} });
  await worker.setParameters({
    tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
    // @ts-expect-error
    tessedit_pageseg_mode: '7',
  });

  // Select state to trigger captcha load
  await page.selectOption('#sess_state_code', '16');
  await page.waitForTimeout(2000);
  await page.selectOption('#sess_dist_code', '7').catch(() => {});
  await page.waitForTimeout(2000);
  await page.selectOption('#court_complex_code', '1160022@2,3,4,5@N').catch(() => {});
  await page.waitForTimeout(1500);
  await page.click('#casenumber-tabMenu').catch(() => {});
  await page.waitForTimeout(1000);

  // Get the captcha image
  for (let i = 0; i < 3; i++) {
    console.log(`\n=== Captcha attempt ${i + 1} ===`);

    // Get current captcha src
    const imgSrc = await page.evaluate(() => {
      const img = document.querySelector('#captcha_image') as HTMLImageElement | null;
      return img?.src ?? null;
    });
    console.log('Captcha image URL:', imgSrc);

    if (!imgSrc) {
      console.log('No captcha image found');
      continue;
    }

    // Fetch the image with session cookies
    const base64Data = await page.evaluate(async (url) => {
      const res = await fetch(url, { credentials: 'include' });
      const buf = await res.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      return btoa(binary);
    }, imgSrc);

    const rawBuf = Buffer.from(base64Data, 'base64');
    console.log('Raw image size:', rawBuf.length, 'bytes');

    // Save raw image
    const rawPath = `/tmp/captcha_raw_${i}.png`;
    fs.writeFileSync(rawPath, rawBuf);
    console.log('Raw saved to:', rawPath);

    // Try different preprocessing approaches
    const approaches = [
      { name: 'grayscale+threshold(128)', fn: () => sharp(rawBuf).grayscale().threshold(128).resize({ width: 450, kernel: 'nearest' }).png().toBuffer() },
      { name: 'grayscale+normalize+threshold(100)', fn: () => sharp(rawBuf).grayscale().normalize().threshold(100).resize({ width: 450, kernel: 'nearest' }).png().toBuffer() },
      { name: 'negate+grayscale+threshold', fn: () => sharp(rawBuf).negate().grayscale().threshold(128).resize({ width: 450, kernel: 'nearest' }).png().toBuffer() },
      { name: 'raw grayscale 3x', fn: () => sharp(rawBuf).grayscale().resize({ width: 450, kernel: 'lanczos3' }).png().toBuffer() },
      { name: 'sharpen+grayscale+threshold', fn: () => sharp(rawBuf).sharpen().grayscale().threshold(128).resize({ width: 450, kernel: 'nearest' }).png().toBuffer() },
    ];

    for (const approach of approaches) {
      try {
        const processed = await approach.fn();
        const processedPath = `/tmp/captcha_proc_${i}_${approach.name.replace(/[^a-z0-9]/g, '_')}.png`;
        fs.writeFileSync(processedPath, processed);

        const result = await worker.recognize(processed);
        const text = result.data.text.trim().replace(/\s+/g, '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6);
        console.log(`  ${approach.name}: "${text}" (conf: ${Math.round(result.data.confidence)}%)`);
      } catch (err) {
        console.log(`  ${approach.name}: ERROR -`, (err as Error).message);
      }
    }

    // Also try screenshot approach
    const captchaEl = await page.$('#captcha_image');
    if (captchaEl) {
      const screenshotBuf = Buffer.from(await captchaEl.screenshot());
      const ssPath = `/tmp/captcha_screenshot_${i}.png`;
      fs.writeFileSync(ssPath, screenshotBuf);

      const processed = await sharp(screenshotBuf).grayscale().normalize().threshold(128).resize({ width: 450, kernel: 'nearest' }).png().toBuffer();
      const result = await worker.recognize(processed);
      const text = result.data.text.trim().replace(/\s+/g, '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6);
      console.log(`  screenshot method: "${text}" (conf: ${Math.round(result.data.confidence)}%)`);
      console.log('  Screenshot saved to:', ssPath);
    }

    // Reload captcha for next iteration
    if (i < 2) {
      await page.evaluate(() => {
        const img = document.querySelector('#captcha_image') as HTMLImageElement | null;
        if (img) {
          const src = img.src.split('?')[0];
          img.src = src + '?' + Date.now();
        }
      });
      await page.waitForTimeout(1000);
    }
  }

  await worker.terminate();
  await browser.close();
  console.log('\nDone. Open the saved images to visually inspect the captcha quality.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
