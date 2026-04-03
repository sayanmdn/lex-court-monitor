import { format } from 'date-fns';

export interface MessageTemplate {
  subject?: string;    // For email
  body: string;        // Plain text
  bodyHtml?: string;   // HTML for email
}

interface CaseInfo {
  cnrNumber: string;
  caseTitle?: string | null;
  nextHearingDate?: Date | null;
  currentStage?: string | null;
  judgeName?: string | null;
  courtNumber?: string | null;
}

interface ChangeInfo {
  changeType: string;
  oldValue?: string | null;
  newValue?: string | null;
}

function formatDate(date: Date | string | null | undefined): string {
  if (!date) return 'N/A';
  const d = typeof date === 'string' ? new Date(date) : date;
  return format(d, 'dd MMM yyyy');
}

function caseRef(c: CaseInfo): string {
  return c.caseTitle ? `${c.cnrNumber} (${c.caseTitle})` : c.cnrNumber;
}

// ─── English Templates ───────────────────────────────────────────────────────

export function hearingDateChangedEn(
  caseInfo: CaseInfo,
  change: ChangeInfo
): MessageTemplate {
  const ref = caseRef(caseInfo);
  const newDate = change.newValue ? formatDate(new Date(change.newValue)) : 'Not set';
  const oldDate = change.oldValue ? formatDate(new Date(change.oldValue)) : 'N/A';

  const body = `🏛️ Case Update: ${ref}
📅 Next Hearing: ${newDate} (was ${oldDate})
📋 Stage: ${caseInfo.currentStage ?? 'N/A'}
👨‍⚖️ Judge: ${caseInfo.judgeName ?? 'N/A'}${caseInfo.courtNumber ? `, Court No. ${caseInfo.courtNumber}` : ''}`;

  return {
    subject: `Court date changed: ${caseInfo.cnrNumber} — Now ${newDate}`,
    body,
    bodyHtml: body.replace(/\n/g, '<br>'),
  };
}

export function stagChangedEn(caseInfo: CaseInfo, change: ChangeInfo): MessageTemplate {
  const ref = caseRef(caseInfo);
  const body = `🏛️ Case Update: ${ref}
Stage changed from "${change.oldValue ?? 'N/A'}" to "${change.newValue ?? 'N/A'}"
📅 Next Hearing: ${formatDate(caseInfo.nextHearingDate)}
👨‍⚖️ Judge: ${caseInfo.judgeName ?? 'N/A'}`;

  return {
    subject: `Case stage changed: ${caseInfo.cnrNumber}`,
    body,
    bodyHtml: body.replace(/\n/g, '<br>'),
  };
}

export function caseDisposedEn(caseInfo: CaseInfo, change: ChangeInfo): MessageTemplate {
  const ref = caseRef(caseInfo);
  const body = `🏛️ Case Disposed: ${ref}
✅ Decision Date: ${change.newValue ? formatDate(new Date(change.newValue)) : 'N/A'}

Your case has been disposed. Please check the court website for full details.`;

  return {
    subject: `Case disposed: ${caseInfo.cnrNumber}`,
    body,
    bodyHtml: body.replace(/\n/g, '<br>'),
  };
}

export function hearingReminderEn(
  caseInfo: CaseInfo,
  daysAway: number
): MessageTemplate {
  const ref = caseRef(caseInfo);
  const body = `⏰ Hearing Reminder: ${ref}
📅 Hearing: ${formatDate(caseInfo.nextHearingDate)} (${daysAway} day${daysAway !== 1 ? 's' : ''} away)
📋 Stage: ${caseInfo.currentStage ?? 'N/A'}
👨‍⚖️ Judge: ${caseInfo.judgeName ?? 'N/A'}${caseInfo.courtNumber ? `, Court No. ${caseInfo.courtNumber}` : ''}`;

  return {
    subject: `Hearing in ${daysAway} day${daysAway !== 1 ? 's' : ''}: ${caseInfo.cnrNumber}`,
    body,
    bodyHtml: body.replace(/\n/g, '<br>'),
  };
}

// ─── Hindi Templates ─────────────────────────────────────────────────────────

export function hearingDateChangedHi(
  caseInfo: CaseInfo,
  change: ChangeInfo
): MessageTemplate {
  const ref = caseRef(caseInfo);
  const newDate = change.newValue ? formatDate(new Date(change.newValue)) : 'नहीं बताया गया';
  const oldDate = change.oldValue ? formatDate(new Date(change.oldValue)) : 'N/A';

  const body = `🏛️ केस अपडेट: ${ref}
📅 अगली तारीख: ${newDate} (पहले ${oldDate} थी)
📋 स्टेज: ${caseInfo.currentStage ?? 'N/A'}
👨‍⚖️ न्यायाधीश: ${caseInfo.judgeName ?? 'N/A'}`;

  return {
    subject: `अदालत की तारीख बदली: ${caseInfo.cnrNumber} — अब ${newDate}`,
    body,
    bodyHtml: body.replace(/\n/g, '<br>'),
  };
}

export function hearingReminderHi(
  caseInfo: CaseInfo,
  daysAway: number
): MessageTemplate {
  const ref = caseRef(caseInfo);
  const body = `⏰ सुनवाई याद दिलाना: ${ref}
📅 सुनवाई: ${formatDate(caseInfo.nextHearingDate)} (${daysAway} दिन बाद)
📋 स्टेज: ${caseInfo.currentStage ?? 'N/A'}
👨‍⚖️ न्यायाधीश: ${caseInfo.judgeName ?? 'N/A'}`;

  return {
    subject: `${daysAway} दिन में सुनवाई: ${caseInfo.cnrNumber}`,
    body,
    bodyHtml: body.replace(/\n/g, '<br>'),
  };
}

// ─── Template dispatcher ─────────────────────────────────────────────────────

export function buildTemplate(
  changeType: string,
  caseInfo: CaseInfo,
  change: ChangeInfo,
  lang: 'en' | 'hi' = 'en'
): MessageTemplate {
  if (lang === 'hi') {
    switch (changeType) {
      case 'HEARING_DATE_CHANGED':
        return hearingDateChangedHi(caseInfo, change);
      case 'HEARING_REMINDER':
        return hearingReminderHi(caseInfo, Number(change.newValue ?? 1));
      default:
        return hearingDateChangedHi(caseInfo, change);
    }
  }

  switch (changeType) {
    case 'HEARING_DATE_CHANGED':
      return hearingDateChangedEn(caseInfo, change);
    case 'STAGE_CHANGED':
      return stagChangedEn(caseInfo, change);
    case 'CASE_DISPOSED':
      return caseDisposedEn(caseInfo, change);
    case 'HEARING_REMINDER':
      return hearingReminderEn(caseInfo, Number(change.newValue ?? 1));
    default:
      return hearingDateChangedEn(caseInfo, change);
  }
}
