export const ECOURTS = {
  BASE_URL: 'https://services.ecourts.gov.in/ecourtindia_v6/',

  ENDPOINTS: {
    cnrSearch: '?p=home/index',
  },

  CAPTCHA_URL: 'vendor/securimage/securimage_show.php',

  // Verified CSS selectors from live portal inspection (March 2026)
  SELECTORS: {
    // CNR search form (on the home/index page)
    cnrInput: '#cino',
    cnrCaptchaInput: '#fcaptcha_code',
    // Captcha image id (same on this page)
    captchaImage: '#captcha_image',
  },

  RATE_LIMIT: {
    concurrency: 1,
    minDelayMs: 10_000,
    maxRetries: 5,
    captchaMaxAttempts: 5,
    backoffMs: 30_000,
  },

  BROWSER_OPTIONS: {
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--no-first-run',
      '--no-zygote',
      '--disable-gpu',
    ],
  },

  TESSERACT: {
    charWhitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
    psm: 7,
    expectedLength: 6,
  },
} as const;
