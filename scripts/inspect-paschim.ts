/**
 * Inspect Paschim Medinipur courts and find T.S. case type code
 */
import 'dotenv/config';
import { chromium } from 'playwright';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  });
  const page = await context.newPage();

  await page.goto('https://services.ecourts.gov.in/ecourtindia_v6/?p=casestatus/index', {
    waitUntil: 'networkidle',
    timeout: 30_000,
  });

  // West Bengal = 16
  await page.selectOption('#sess_state_code', '16');
  await page.waitForTimeout(2000);
  await page.waitForFunction(() => (document.querySelector('#sess_dist_code') as HTMLSelectElement)?.options.length > 1, { timeout: 10_000 });

  // Get all districts to find the right code
  const allDistricts = await page.$$eval('#sess_dist_code option', (opts) =>
    opts.map((o) => ({ value: o.value, text: o.textContent?.trim() }))
  );
  console.log('All districts:', JSON.stringify(allDistricts));

  // Paschim Medinpur = 7
  const distCode = '7';
  console.log('\nSelecting Paschim Medinpur (7)...');
  await page.selectOption('#sess_dist_code', distCode);
  await page.waitForTimeout(2000);
  await page.waitForFunction(() => (document.querySelector('#court_complex_code') as HTMLSelectElement)?.options.length > 1, { timeout: 10_000 });

  const complexes = await page.$$eval('#court_complex_code option', (opts) =>
    opts.map((o) => ({ value: o.value, text: o.textContent?.trim() }))
  );
  console.log('\nCourt Complexes:');
  complexes.forEach((c) => console.log(`  "${c.value}" => ${c.text}`));

  // Select Medinipur complex
  const medComplex = complexes.find((c) => c.text?.toLowerCase().includes('medinipur') || c.text?.toLowerCase().includes('medinpur'));
  if (!medComplex) {
    console.log('Could not find Medinipur complex, selecting first non-empty...');
  }
  const selectedComplex = medComplex ?? complexes[1];
  console.log(`\nSelecting complex: ${JSON.stringify(selectedComplex)}`);
  await page.selectOption('#court_complex_code', selectedComplex.value);
  await page.waitForTimeout(2000);

  // Check establishment dropdown
  const ests = await page.$$eval('#court_est_code option', (opts) =>
    opts.map((o) => ({ value: o.value, text: o.textContent?.trim() }))
  );
  console.log('\nEstablishments:');
  ests.forEach((e) => console.log(`  "${e.value}" => ${e.text}`));

  // Click Case Number tab
  console.log('\nClicking Case Number tab...');
  await page.click('#casenumber-tabMenu').catch(async () => {
    console.log('Tab click failed, trying JS click');
    await page.evaluate(() => (document.querySelector('#casenumber-tabMenu') as HTMLElement)?.click());
  });
  await page.waitForTimeout(1500);

  const caseTypes = await page.$$eval('#case_type option', (opts) =>
    opts.map((o) => ({ value: o.value, text: o.textContent?.trim() }))
  );
  console.log('\nCase Types:');
  caseTypes.forEach((ct) => console.log(`  "${ct.value}" => ${ct.text}`));

  const tsType = caseTypes.find((ct) => ct.text?.toUpperCase().includes('T.S') || ct.text?.toUpperCase().includes('TITLE SUIT'));
  console.log('\nT.S. case type:', tsType);

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
