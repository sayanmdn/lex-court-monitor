/**
 * Inspection script — captures the eCourts portal page source to discover actual selectors.
 * Run with: tsx scripts/inspect-portal.ts
 */
import 'dotenv/config';
import { chromium } from 'playwright';
import * as fs from 'fs';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  });
  const page = await context.newPage();

  // Collect all XHR/fetch requests
  const requests: string[] = [];
  page.on('request', (req) => {
    if (['xhr', 'fetch'].includes(req.resourceType())) {
      requests.push(`${req.method()} ${req.url()}`);
    }
  });
  page.on('response', async (res) => {
    if (['xhr', 'fetch'].includes(res.request().resourceType())) {
      try {
        const body = await res.text();
        requests.push(`  RESP ${res.status()} ${res.url().slice(0, 100)}: ${body.slice(0, 200)}`);
      } catch {}
    }
  });

  console.log('Navigating to eCourts case status page...');
  await page.goto('https://services.ecourts.gov.in/ecourtindia_v6/?p=casestatus/index', {
    waitUntil: 'networkidle',
    timeout: 30_000,
  });

  console.log('Page title:', await page.title());
  console.log('Current URL:', page.url());

  // Save full HTML
  const html = await page.content();
  fs.writeFileSync('/tmp/ecourts_page.html', html);
  console.log('\nFull page HTML saved to /tmp/ecourts_page.html');
  console.log('HTML length:', html.length);

  // Find all select elements
  const selects = await page.$$eval('select', (els) =>
    els.map((el) => ({
      id: el.id,
      name: el.getAttribute('name'),
      class: el.className,
      optionCount: el.options.length,
      firstOption: el.options[0]?.text,
    }))
  );
  console.log('\n=== SELECT ELEMENTS ===');
  console.dir(selects, { depth: null });

  // Find all input elements
  const inputs = await page.$$eval('input', (els) =>
    els.map((el) => ({
      id: el.id,
      name: el.getAttribute('name'),
      type: el.type,
      placeholder: el.getAttribute('placeholder'),
    }))
  );
  console.log('\n=== INPUT ELEMENTS ===');
  console.dir(inputs, { depth: null });

  // Find all forms
  const forms = await page.$$eval('form', (els) =>
    els.map((el) => ({
      id: el.id,
      action: el.action,
      method: el.method,
    }))
  );
  console.log('\n=== FORMS ===');
  console.dir(forms, { depth: null });

  // Find tabs / nav links
  const tabs = await page.$$eval('a, li, [role="tab"]', (els) =>
    els
      .filter((el) => el.textContent?.toLowerCase().includes('case') || el.textContent?.toLowerCase().includes('number'))
      .map((el) => ({
        tag: el.tagName,
        id: (el as HTMLElement).id,
        class: (el as HTMLElement).className,
        text: el.textContent?.trim().slice(0, 50),
        href: (el as HTMLAnchorElement).href,
        'data-id': el.getAttribute('data-id'),
      }))
      .slice(0, 20)
  );
  console.log('\n=== CASE-RELATED TABS/LINKS ===');
  console.dir(tabs, { depth: null });

  console.log('\n=== XHR REQUESTS CAPTURED ===');
  requests.slice(0, 30).forEach((r) => console.log(r));

  await browser.close();
}

main().catch((err) => {
  console.error('Inspection failed:', err);
  process.exit(1);
});
