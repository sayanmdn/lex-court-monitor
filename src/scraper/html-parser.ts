import * as cheerio from 'cheerio';
import type { Element as CheerioElement } from 'domhandler';
import { parse, isValid } from 'date-fns';
import { CaseData, ScrapedHearing, ScrapedIA, ScrapedOrder, ScrapedParty } from './types';
import { createLogger } from '@/lib/logger';

const logger = createLogger('html-parser');

function parseECourtsDate(str: string | null | undefined): Date | null {
  if (!str) return null;
  const cleaned = str.trim().replace(/&nbsp;/g, '').replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned === '-' || cleaned.toLowerCase() === 'n.a.' || cleaned === '') return null;

  // Try formats in order: dd-MM-yyyy, dd/MM/yyyy, do MMMM yyyy (18th June 2012)
  const formats = ['dd-MM-yyyy', 'dd/MM/yyyy', 'yyyy-MM-dd', 'do MMMM yyyy', 'd MMMM yyyy'];
  for (const fmt of formats) {
    const d = parse(cleaned, fmt, new Date());
    if (isValid(d)) return d;
  }

  logger.warn({ date: cleaned }, 'Could not parse date');
  return null;
}

function cleanText(el: cheerio.Cheerio<CheerioElement>): string {
  return el.text().replace(/\s+/g, ' ').replace(/&nbsp;/g, ' ').trim();
}

/**
 * Parse case_details_table and case_status_table which have <th> labels.
 * Row patterns:
 *   <tr><th>Label</th><td>Value</td></tr>
 *   <tr><th>Label1</th><td>Val1</td><th>Label2</th><td>Val2</td></tr>
 *   <tr><td>Label</td><td>Value</td></tr>  (case_status_table uses td for labels too)
 */
function parseCaseDetails($: cheerio.CheerioAPI): Partial<CaseData> {
  const result: Partial<CaseData> = {};

  // Only process the specific case detail tables — skip history/order tables
  // to avoid false matches on "Judge" in history headers etc.
  const targetTables = $('table.case_details_table, table.case_status_table');

  targetTables.each((_, table) => {
    $(table).find('tr').each((_, row) => {
      // Collect all th and td in the row (preserving order)
      const cells = $(row).find('th, td');
      if (cells.length < 2) return;

      // Process pairs: [label, value, label, value, ...]
      for (let i = 0; i < cells.length - 1; i++) {
        const cell = cells.eq(i);
        const nextCell = cells.eq(i + 1);

        // Label is typically in <th> or <td>; value is the next <td>
        const isThLabel = cell.get(0)?.tagName === 'th';
        const isTdLabel = !isThLabel && cell.get(0)?.tagName === 'td';

        if (!isThLabel && !isTdLabel) continue;

        // Skip label pairs where the next cell is also a <th> (i.e., both are labels)
        if (nextCell.get(0)?.tagName === 'th') continue;

        const label = cell.text().replace(/\s+/g, ' ').trim().toLowerCase().replace(/[:\s]+$/, '');

        // For CNR: value is in <span> inside the <td>
        let value = '';
        if (label.includes('cnr')) {
          const span = nextCell.find('span.text-danger, span.fw-bold').first();
          value = span.length ? cleanText(span) : cleanText(nextCell);
          // Remove any "(Note the CNR number...)" suffix
          value = value.split('(')[0].trim();
        } else {
          value = cleanText(nextCell);
        }

        if (!value || value === '-' || value === 'N.A.' || value === 'N/A') continue;

        if (label.includes('cnr number') || label === 'cnr no') {
          result.cnrNumber = value;
        } else if (label.includes('filing number') || label === 'filing no') {
          result.filingNumber = value;
        } else if (label.includes('filing date')) {
          result.filingDate = parseECourtsDate(value);
        } else if (label.includes('registration number') || label === 'reg. no') {
          result.registrationNumber = value;
        } else if (label.includes('registration date')) {
          result.registrationDate = parseECourtsDate(value);
        } else if (label.includes('next hearing date') || label.includes('next date')) {
          result.nextHearingDate = parseECourtsDate(value);
        } else if (label.includes('case stage') || label === 'stage') {
          result.currentStage = value;
        } else if (label.includes('court number and judge') || label.includes('court no. and judge')) {
          // Format: "16-Civil Judge Sr Div III" — extract just the judge name
          const parts = value.split('-');
          result.courtNumber = parts[0]?.trim() ?? null;
          result.judgeName = parts.slice(1).join('-').trim() || value;
        } else if (label.includes('court number') || label.includes('court no')) {
          result.courtNumber = value;
        } else if (label.includes('judge') && !label.includes('court')) {
          result.judgeName = value;
        } else if (label.includes('decision date') || label.includes('disposal date')) {
          result.decisionDate = parseECourtsDate(value);
        } else if (label.includes('nature of disposal') || label.includes('case disposition')) {
          result.caseDisposition = value;
        } else if (label.includes('case status')) {
          result.currentStage = value;
        }

        // Skip next cell since we consumed it as value
        i++;
      }
    });
  });

  return result;
}

/**
 * Parse parties from <ul> lists with class Petitioner_Advocate_table / Respondent_Advocate_table.
 * Each <li> contains party info like: "1) Subhas Chandra Masanta\n Advocate: ..."
 */
function parseParties($: cheerio.CheerioAPI): ScrapedParty[] {
  const parties: ScrapedParty[] = [];

  function parsePartyList(ulClass: string, role: 'PETITIONER' | 'RESPONDENT'): void {
    const ul = $(`ul.${ulClass}`).first();
    if (!ul.length) return;

    let index = 0;
    ul.find('li').each((_, li) => {
      // Full text may be: "1) Subhas Chandra Masanta\n    Advocate: Some Name"
      const fullText = $(li).text().replace(/\s+/g, ' ').trim();
      if (!fullText) return;

      // Remove leading "N) " numbering
      const nameText = fullText.replace(/^\d+\)\s*/, '').trim();
      if (!nameText) return;

      // Split on "Advocate:" or similar
      const parts = nameText.split(/advocate\s*:/i);
      const name = parts[0].trim();
      const advocateName = parts[1]?.trim() || null;

      if (!name) return;

      parties.push({ name, role, advocateName, partyIndex: index++ });
    });
  }

  parsePartyList('Petitioner_Advocate_table', 'PETITIONER');

  // Respondents can be in Respondent_Advocate_table — but the <li> may have multiple names separated by <br>
  const respondentUl = $('ul.Respondent_Advocate_table').first();
  if (respondentUl.length) {
    // The portal puts all respondents in a single <li> separated by <br>
    let index = 0;
    const liHtml = respondentUl.html() ?? '';
    // Split on <br>, <br/>, or numbered list patterns
    const lines = liHtml
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .split('\n')
      .map(l => l.replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    for (const line of lines) {
      // Remove leading "N) " numbering
      const nameText = line.replace(/^\d+\)\s*/, '').trim();
      if (!nameText) continue;

      const parts = nameText.split(/advocate\s*:/i);
      const name = parts[0].trim();
      const advocateName = parts[1]?.trim() || null;

      if (!name) continue;
      parties.push({ name, role: 'RESPONDENT', advocateName, partyIndex: index++ });
    }
  }

  // Fallback: try parsing from tables if <ul> approach found nothing
  if (parties.length === 0) {
    $('table').each((_, table) => {
      const tableText = $(table).text().toLowerCase();
      const isPetitionerTable = tableText.includes('petitioner') || tableText.includes('plaintiff');
      const isRespondentTable = tableText.includes('respondent') || tableText.includes('defendant');
      if (!isPetitionerTable && !isRespondentTable) return;
      const role: 'PETITIONER' | 'RESPONDENT' = isPetitionerTable ? 'PETITIONER' : 'RESPONDENT';
      let index = 0;
      $(table).find('tr').each((_, row) => {
        const cells = $(row).find('td');
        if (cells.length < 1) return;
        const name = cleanText(cells.eq(0));
        if (!name || name.toLowerCase().includes('petitioner') || name.toLowerCase().includes('respondent')) return;
        const advocateName = cells.length > 1 ? cleanText(cells.eq(1)) : null;
        parties.push({ name, role, advocateName: advocateName || null, partyIndex: index++ });
      });
    });
  }

  return parties;
}

/**
 * Parse case history from history_table.
 * Columns: Judge | Business on Date | Hearing Date | Purpose of Hearing
 */
function parseHearings($: cheerio.CheerioAPI): ScrapedHearing[] {
  const hearings: ScrapedHearing[] = [];

  const historyTable = $('table.history_table').first();
  if (!historyTable.length) return hearings;

  historyTable.find('tbody tr').each((_, row) => {
    const cells = $(row).find('td');
    if (cells.length < 3) return;

    const judgeName = cleanText(cells.eq(0)) || null;
    // Business date is a link or plain text
    const businessDateStr = cells.eq(1).text().trim();
    const businessDate = parseECourtsDate(businessDateStr);
    const hearingDate = parseECourtsDate(cleanText(cells.eq(2)));
    const purpose = cells.length > 3 ? cleanText(cells.eq(3)) : cleanText(cells.eq(2));

    if (!businessDate && !hearingDate) return;

    hearings.push({
      judgeName,
      businessDate: businessDate ?? hearingDate ?? new Date(),
      hearingDate: hearingDate ?? businessDate ?? new Date(),
      purpose: purpose || 'Unknown',
    });
  });

  return hearings;
}

/**
 * Parse orders from order_table tables.
 * Columns: Order Number | Order Date | Order Details
 */
function parseOrders($: cheerio.CheerioAPI): ScrapedOrder[] {
  const orders: ScrapedOrder[] = [];

  $('table.order_table').each((_, table) => {
    $(table).find('tr').each((_, row) => {
      const cells = $(row).find('td');
      if (cells.length < 2) return;

      // Column 1: Order Number (skip header rows)
      const col0 = cleanText(cells.eq(0));
      if (col0.toLowerCase().includes('order number') || col0.toLowerCase().includes('order no')) return;

      // Column 1 (index 1): Order Date
      const orderDateStr = cleanText(cells.eq(1));
      const orderDate = parseECourtsDate(orderDateStr);
      if (!orderDate) return;

      // Column 2: Order Details (link or text)
      const detailsCell = cells.length > 2 ? cells.eq(2) : cells.eq(1);
      const orderDetails = cleanText(detailsCell) || null;

      // eCourts uses session-encrypted displayPdf() onclick tokens — href is always "#".
      // Extract the args so the scraper can call displayPdf() and download the PDF
      // while the browser session is still active.
      const link = $(row).find('a').first();
      const onclick = link.attr('onclick') ?? '';
      const onclickMatch = onclick.match(/displayPdf\(([^)]+)\)/);
      const pdfOnclickArgs = onclickMatch
        ? onclickMatch[1].split(',').map((a) => a.trim().replace(/^['"]|['"]$/g, ''))
        : undefined;

      orders.push({ orderDate, orderDetails, pdfUrl: null, pdfOnclickArgs });
    });
  });

  return orders;
}

function parseIAs($: cheerio.CheerioAPI): ScrapedIA[] {
  const ias: ScrapedIA[] = [];

  // eCourts typically doesn't list IAs separately in viewHistory response
  // but try anyway
  $('table').each((_, table) => {
    if (!$(table).text().toLowerCase().includes('interlocutory')) return;

    $(table).find('tr').each((i, row) => {
      if (i === 0) return;
      const cells = $(row).find('td');
      if (cells.length < 2) return;
      const iaNumber = cleanText(cells.eq(0));
      if (!iaNumber) return;
      const iaStatus = cleanText(cells.eq(1)) || 'Unknown';
      const filingDate = cells.length > 2 ? parseECourtsDate(cleanText(cells.eq(2))) : null;
      ias.push({ iaNumber, iaStatus, filingDate });
    });
  });

  return ias;
}

export function parseCaseDetailsHTML(html: string): CaseData {
  const $ = cheerio.load(html);

  const details = parseCaseDetails($);
  const hearings = parseHearings($);
  const orders = parseOrders($);
  const ias = parseIAs($);
  const parties = parseParties($);

  // Derive lastHearingDate from hearing history
  const sortedHearings = [...hearings].sort(
    (a, b) => b.hearingDate.getTime() - a.hearingDate.getTime()
  );
  const lastHearingDate =
    sortedHearings.length > 0 ? sortedHearings[0].hearingDate : null;

  // Build case title from parties
  let caseTitle: string | null = null;
  const petitioners = parties.filter((p) => p.role === 'PETITIONER' || p.role === 'PLAINTIFF');
  const respondents = parties.filter((p) => p.role === 'RESPONDENT' || p.role === 'DEFENDANT');
  if (petitioners.length > 0 && respondents.length > 0) {
    const vs = respondents.length > 1 ? `${respondents[0].name} & Ors.` : respondents[0].name;
    caseTitle = `${petitioners[0].name} vs. ${vs}`;
  }

  return {
    cnrNumber: details.cnrNumber ?? null,
    caseTitle,
    currentStage: details.currentStage ?? null,
    nextHearingDate: details.nextHearingDate ?? null,
    lastHearingDate,
    judgeName: details.judgeName ?? null,
    courtNumber: details.courtNumber ?? null,
    decisionDate: details.decisionDate ?? null,
    caseDisposition: details.caseDisposition ?? null,
    filingNumber: details.filingNumber ?? null,
    filingDate: details.filingDate ?? null,
    registrationNumber: details.registrationNumber ?? null,
    registrationDate: details.registrationDate ?? null,
    parties,
    hearings,
    orders,
    ias,
  };
}
