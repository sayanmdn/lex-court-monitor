/**
 * Inspect actual dropdown values and AJAX flow via Playwright
 * Run: npx tsx scripts/inspect-dropdowns.ts
 */
import 'dotenv/config';
import { chromium } from 'playwright';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  });
  const page = await context.newPage();

  // Collect AJAX requests
  const ajaxLog: string[] = [];
  page.on('request', (req) => {
    if (['xhr', 'fetch'].includes(req.resourceType())) {
      ajaxLog.push(`REQ ${req.method()} ${req.url()}\n  BODY: ${req.postData()?.slice(0, 200) ?? ''}`);
    }
  });
  page.on('response', async (res) => {
    if (['xhr', 'fetch'].includes(res.request().resourceType())) {
      try {
        const body = await res.text();
        ajaxLog.push(`  RESP ${res.status()} ${res.url().slice(-60)}: ${body.slice(0, 300)}`);
      } catch {}
    }
  });

  await page.goto('https://services.ecourts.gov.in/ecourtindia_v6/?p=casestatus/index', {
    waitUntil: 'networkidle',
    timeout: 30_000,
  });

  console.log('=== STATE OPTIONS (checking West Bengal code) ===');
  const stateOptions = await page.$$eval('#sess_state_code option', (opts) =>
    opts.map((o) => ({ value: o.value, text: o.textContent?.trim() }))
  );
  const wb = stateOptions.find((o) => o.text?.toLowerCase().includes('west bengal'));
  console.log('West Bengal:', wb);

  // Select West Bengal
  console.log('\nSelecting West Bengal...');
  await page.selectOption('#sess_state_code', wb!.value);
  await page.waitForTimeout(2000);

  // Wait for districts to load
  await page.waitForFunction(() => {
    const sel = document.querySelector('#sess_dist_code') as HTMLSelectElement;
    return sel && sel.options.length > 1;
  }, { timeout: 10_000 }).catch(() => console.log('Districts did not load'));

  const distOptions = await page.$$eval('#sess_dist_code option', (opts) =>
    opts.map((o) => ({ value: o.value, text: o.textContent?.trim() }))
  );
  console.log('\n=== DISTRICT OPTIONS (West Bengal) ===');
  distOptions.slice(0, 5).forEach((d) => console.log(d));
  const pm = distOptions.find((o) => o.text?.toLowerCase().includes('medinipur') && o.text?.toLowerCase().includes('paschim'));
  const mw = distOptions.find((o) => o.text?.toLowerCase().includes('paschim') || o.text?.toLowerCase().includes('medinipur'));
  console.log('Paschim Medinipur match:', pm ?? mw);
  console.log('All districts:', distOptions.map(d => `${d.value}: ${d.text}`).join(', '));

  // Select Paschim Medinipur
  const pmDistrict = pm ?? mw ?? distOptions[1];
  if (pmDistrict) {
    console.log(`\nSelecting district: ${pmDistrict.text} (${pmDistrict.value})...`);
    await page.selectOption('#sess_dist_code', pmDistrict.value);
    await page.waitForTimeout(2000);

    await page.waitForFunction(() => {
      const sel = document.querySelector('#court_complex_code') as HTMLSelectElement;
      return sel && sel.options.length > 1;
    }, { timeout: 10_000 }).catch(() => console.log('Court complexes did not load'));

    const complexOptions = await page.$$eval('#court_complex_code option', (opts) =>
      opts.map((o) => ({ value: o.value, text: o.textContent?.trim() }))
    );
    console.log('\n=== COURT COMPLEX OPTIONS ===');
    complexOptions.forEach((c) => console.log(`  "${c.value}" => ${c.text}`));

    const medComplex = complexOptions.find((o) => o.text?.toLowerCase().includes('medinipur'));
    if (medComplex) {
      console.log(`\nSelecting Medinipur complex: ${medComplex.text} (${medComplex.value})...`);
      await page.selectOption('#court_complex_code', medComplex.value);
      await page.waitForTimeout(2000);

      // Check establishment dropdown
      const estOptions = await page.$$eval('#court_est_code option', (opts) =>
        opts.map((o) => ({ value: o.value, text: o.textContent?.trim() }))
      );
      console.log('\n=== ESTABLISHMENT OPTIONS ===');
      estOptions.forEach((e) => console.log(`  "${e.value}" => ${e.text}`));

      // Click case number tab and check case types
      console.log('\nClicking Case Number tab...');
      await page.click('#casenumber-tabMenu').catch(() => console.log('Could not click tab'));
      await page.waitForTimeout(1000);

      const caseTypeOptions = await page.$$eval('#case_type option', (opts) =>
        opts.map((o) => ({ value: o.value, text: o.textContent?.trim() }))
      );
      console.log('\n=== CASE TYPE OPTIONS (Case Number form) ===');
      caseTypeOptions.forEach((ct) => console.log(`  "${ct.value}" => ${ct.text}`));
    }
  }

  console.log('\n=== AJAX LOG ===');
  ajaxLog.forEach((l) => console.log(l));

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
