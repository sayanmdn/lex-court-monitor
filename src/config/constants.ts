export enum ChangeType {
  HEARING_DATE_CHANGED = 'HEARING_DATE_CHANGED',
  STAGE_CHANGED = 'STAGE_CHANGED',
  CASE_DISPOSED = 'CASE_DISPOSED',
  NEW_ORDER = 'NEW_ORDER',
  NEW_IA = 'NEW_IA',
  JUDGE_CHANGED = 'JUDGE_CHANGED',
  NEW_HEARING_ADDED = 'NEW_HEARING_ADDED',
}

export enum NotificationChannel {
  WHATSAPP = 'WHATSAPP',
  EMAIL = 'EMAIL',
  PUSH = 'PUSH',
  SMS = 'SMS',
}

export enum NotificationType {
  HEARING_REMINDER = 'HEARING_REMINDER',
  STATUS_CHANGE = 'STATUS_CHANGE',
  NEW_ORDER = 'NEW_ORDER',
  WEEKLY_SUMMARY = 'WEEKLY_SUMMARY',
}

export enum NotificationStatus {
  PENDING = 'PENDING',
  SENT = 'SENT',
  FAILED = 'FAILED',
}

export enum CheckFrequency {
  DAILY = 'DAILY',
  TWICE_DAILY = 'TWICE_DAILY',
  WEEKLY = 'WEEKLY',
}

export enum JobName {
  CASE_CHECK = 'case-check',
  NOTIFICATION = 'notification',
  COURT_METADATA = 'court-metadata',
}

export enum QueueName {
  CASE_CHECK = 'case-check',
  NOTIFICATION = 'notification',
  COURT_METADATA = 'court-metadata',
  TRANSCRIPT_SYNC = 'transcript-sync',
}

export enum PartyRole {
  PETITIONER = 'PETITIONER',
  RESPONDENT = 'RESPONDENT',
  PLAINTIFF = 'PLAINTIFF',
  DEFENDANT = 'DEFENDANT',
}

// Subscription tiers
export const SUBSCRIPTION_PLANS = {
  FREE: {
    name: 'Free',
    maxCases: 1,
    priceINR: 0,
    features: ['1 case', 'Daily checks', 'Email notifications'],
  },
  BASIC: {
    name: 'Basic',
    maxCases: 5,
    priceINR: 299,
    features: ['5 cases', 'Daily checks', 'WhatsApp + Email notifications', 'Hearing reminders'],
  },
  PRO: {
    name: 'Pro',
    maxCases: Infinity,
    priceINR: 599,
    features: [
      'Unlimited cases',
      'Twice-daily checks',
      'WhatsApp + Email + Push notifications',
      'Hearing reminders',
      'Weekly summary',
    ],
  },
} as const;
