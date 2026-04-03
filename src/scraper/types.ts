export interface CnrQuery {
  cnrNumber: string;
}

export interface ScrapedParty {
  name: string;
  role: 'PETITIONER' | 'RESPONDENT' | 'PLAINTIFF' | 'DEFENDANT';
  advocateName: string | null;
  partyIndex: number;
}

export interface ScrapedHearing {
  judgeName: string | null;
  businessDate: Date;
  hearingDate: Date;
  purpose: string;
}

export interface ScrapedOrder {
  orderDate: Date;
  orderDetails: string | null;
  pdfUrl: string | null;
  /** Parsed args from displayPdf(...) onclick — used during scraping to download PDF */
  pdfOnclickArgs?: string[];
}

export interface ScrapedIA {
  iaNumber: string;
  iaStatus: string;
  filingDate: Date | null;
}

export interface CaseData {
  cnrNumber: string | null;
  caseTitle: string | null;
  currentStage: string | null;
  nextHearingDate: Date | null;
  lastHearingDate: Date | null;
  judgeName: string | null;
  courtNumber: string | null;
  decisionDate: Date | null;
  caseDisposition: string | null;
  filingNumber: string | null;
  filingDate: Date | null;
  registrationNumber: string | null;
  registrationDate: Date | null;
  parties: ScrapedParty[];
  hearings: ScrapedHearing[];
  orders: ScrapedOrder[];
  ias: ScrapedIA[];
}

export interface DropdownOption {
  code: string;
  label: string;
}

export interface CourtHierarchy {
  stateCode: string;
  stateName: string;
  districtCode: string;
  districtName: string;
  courtComplexCode: string;
  courtComplexName: string;
  establishmentCode: string;
  establishmentName: string;
  caseTypes: DropdownOption[];
}

export class ScraperError extends Error {
  constructor(
    message: string,
    public readonly code:
      | 'CAPTCHA_FAILED'
      | 'PORTAL_DOWN'
      | 'SESSION_EXPIRED'
      | 'CASE_NOT_FOUND'
      | 'PARSE_ERROR'
      | 'NETWORK_ERROR'
  ) {
    super(message);
    this.name = 'ScraperError';
  }
}
