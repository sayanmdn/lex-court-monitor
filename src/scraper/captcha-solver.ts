import sharp from 'sharp';
import fs from 'fs/promises';
import path from 'path';
import { createWorker, Worker as TesseractWorker } from 'tesseract.js';
import { ECOURTS } from '@/config/ecourts';
import { createLogger } from '@/lib/logger';

const logger = createLogger('captcha-solver');

let tesseractWorker: TesseractWorker | null = null;

export async function initTesseract(): Promise<void> {
  if (tesseractWorker) return;

  logger.info('Initializing Tesseract.js worker...');
  // OEM 1 = LSTM neural net (more accurate than legacy for short strings)
  tesseractWorker = await createWorker('eng', 1, {
    logger: () => {},
  });

  await tesseractWorker.setParameters({
    tessedit_char_whitelist: ECOURTS.TESSERACT.charWhitelist,
    // @ts-expect-error — tesseract.js accepts string for PSM
    tessedit_pageseg_mode: String(ECOURTS.TESSERACT.psm),
  });

  logger.info('Tesseract worker ready');
}

export async function terminateTesseract(): Promise<void> {
  if (tesseractWorker) {
    await tesseractWorker.terminate();
    tesseractWorker = null;
    logger.info('Tesseract worker terminated');
  }
}

/**
 * Preprocessing variant A: median denoise → normalize → high contrast → threshold
 */
async function preprocessVariantA(imageBuffer: Buffer): Promise<Buffer> {
  return sharp(imageBuffer)
    .grayscale()
    .median(3)              // Remove salt-and-pepper / line noise
    .normalize()            // Stretch histogram to full dynamic range
    .linear(1.8, -40)       // Boost contrast: output = 1.8*input - 40
    .threshold(140)         // Binarize
    .resize({ width: 600, kernel: 'nearest' })
    .png()
    .toBuffer();
}

/**
 * Preprocessing variant B: blur to merge noise → sharpen edges → lower threshold
 * Works better when lines/dots form a thick background.
 */
async function preprocessVariantB(imageBuffer: Buffer): Promise<Buffer> {
  return sharp(imageBuffer)
    .grayscale()
    .blur(0.6)              // Slightly blur to merge thin noise lines with background
    .normalize()
    .sharpen({ sigma: 2, m1: 0, m2: 3 })   // Sharpen text edges
    .threshold(120)
    .resize({ width: 600, kernel: 'nearest' })
    .png()
    .toBuffer();
}

/**
 * Preprocessing variant C: gamma correction before threshold
 * Helps when the text is faint relative to the background.
 */
async function preprocessVariantC(imageBuffer: Buffer): Promise<Buffer> {
  return sharp(imageBuffer)
    .grayscale()
    .median(3)
    .gamma(1.5)             // Brighten midtones so text stands out more
    .normalize()
    .threshold(150)
    .resize({ width: 600, kernel: 'nearest' })
    .png()
    .toBuffer();
}

const PREPROCESSORS: Array<{ name: string; fn: (buf: Buffer) => Promise<Buffer> }> = [
  { name: 'A', fn: preprocessVariantA },
  { name: 'B', fn: preprocessVariantB },
  { name: 'C', fn: preprocessVariantC },
];

const isDev = process.env.NODE_ENV !== 'production';
const SAMPLE_DIR = path.join(process.cwd(), 'storage', 'captcha-samples');

async function saveSamples(
  raw: Buffer,
  variants: Array<{ name: string; processed: Buffer; text: string; confidence: number }>,
  chosen: string,
): Promise<void> {
  const ts = Date.now();
  const dir = path.join(SAMPLE_DIR, String(ts));
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'raw.png'), raw);
  for (const v of variants) {
    const label = `variant-${v.name}_${v.text}_conf${Math.round(v.confidence)}.png`;
    await fs.writeFile(path.join(dir, label), v.processed);
  }
  await fs.writeFile(
    path.join(dir, 'result.txt'),
    `chosen: ${chosen}\n` +
      variants.map(v => `variant ${v.name}: "${v.text}" (conf ${Math.round(v.confidence)})`).join('\n'),
  );
}

/**
 * Solve a captcha given its image buffer.
 * Tries three preprocessing pipelines and returns the result with highest
 * Tesseract confidence. Falls back to the longest plausible result.
 * In development, saves raw + processed images to storage/captcha-samples/.
 */
export async function solveCaptchaFromBuffer(imageBuffer: Buffer): Promise<string | null> {
  if (!tesseractWorker) {
    throw new Error('Tesseract worker not initialized. Call initTesseract() first.');
  }

  const results: Array<{ name: string; processed: Buffer; text: string; confidence: number }> = [];

  for (const { name, fn } of PREPROCESSORS) {
    try {
      const processed = await fn(imageBuffer);
      const result = await tesseractWorker.recognize(processed);
      const text = result.data.text
        .trim()
        .replace(/\s+/g, '')
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, ECOURTS.TESSERACT.expectedLength);

      if (text.length >= 3) {
        results.push({ name, processed, text, confidence: result.data.confidence });
      }
    } catch (err) {
      logger.warn({ err }, `Preprocessing variant ${name} failed`);
    }
  }

  if (results.length === 0) {
    logger.warn('All captcha variants produced no usable result');
    if (isDev) await saveSamples(imageBuffer, [], 'none').catch(() => {});
    return null;
  }

  // Prefer results at the expected length, then highest confidence
  const atExpectedLength = results.filter(r => r.text.length === ECOURTS.TESSERACT.expectedLength);
  const pool = atExpectedLength.length > 0 ? atExpectedLength : results;
  pool.sort((a, b) => b.confidence - a.confidence);

  const best = pool[0];
  logger.info(`Captcha solved: "${best.text}" (conf ${Math.round(best.confidence)}, variant ${best.name})`);

  if (isDev) await saveSamples(imageBuffer, results, best.text).catch(() => {});

  return best.text;
}

/**
 * @deprecated Use solveCaptchaFromBuffer directly.
 */
export async function solveCaptcha(_page: unknown): Promise<string | null> {
  logger.warn('solveCaptcha(page) called — use solveCaptchaFromBuffer(buffer) instead');
  return null;
}
