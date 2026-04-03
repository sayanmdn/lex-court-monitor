/**
 * Manual test script for the eCourts scraper.
 * Run with: npm run test:scraper
 *
 * Tests CNR-based fetch against WBWM020004612012 (T.S. 28/2012, Paschim Medinipur).
 */

import 'dotenv/config';
import { BrowserManager } from '../src/scraper/browser-manager';
import { initTesseract, terminateTesseract } from '../src/scraper/captcha-solver';
import { fetchCaseStatusByCNR } from '../src/scraper/ecourts-client';

const TEST_CNR = 'WBWM020004612012'; // T.S. 28/2012, Paschim Medinipur

async function main() {
  console.log('Initializing browser and OCR...');
  await BrowserManager.getInstance().initialize();
  await initTesseract();

  console.log(`\nFetching case by CNR: ${TEST_CNR}`);
  console.log('(This may take 30-60 seconds due to captcha solving)\n');

  try {
    const result = await fetchCaseStatusByCNR(TEST_CNR);

    if (!result) {
      console.log('No result returned — case may not exist.');
    } else {
      console.log('\n=== CASE DATA ===');
      console.log(JSON.stringify(result, null, 2));

      console.log('\n=== SUMMARY ===');
      console.log(`CNR Number: ${result.cnrNumber ?? 'N/A'}`);
      console.log(`Case Title: ${result.caseTitle ?? 'N/A'}`);
      console.log(`Next Hearing: ${result.nextHearingDate?.toDateString() ?? 'N/A'}`);
      console.log(`Current Stage: ${result.currentStage ?? 'N/A'}`);
      console.log(`Judge: ${result.judgeName ?? 'N/A'}`);
      console.log(`Parties: ${result.parties.length}`);
      console.log(`Hearings: ${result.hearings.length}`);
      console.log(`Orders: ${result.orders.length}`);
    }
  } catch (err) {
    console.error('Scraper error:', err);
  }

  await terminateTesseract();
  await BrowserManager.getInstance().close();
}

main().catch((err) => {
  console.error('Test script failed:', err);
  process.exit(1);
});
