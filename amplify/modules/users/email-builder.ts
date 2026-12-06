/**
 * Shared branded HTML email builder for CosplayResources.
 *
 * Used by:
 *   - amplify/modules/users/functions/custom-message/src/handler.ts (Cognito CustomMessage trigger — returns inline HTML)
 *   - amplify/modules/users/functions/notify-password-changed/src/handler.ts (Lambda → SES SendTemplatedEmail)
 *
 * Design decisions (locked):
 *   - Force-light: meta color-scheme=light to override dark-mode rendering in email clients
 *   - Text-only wordmark header in brand terracotta #B5502F
 *   - Olive accent #5C6B3C for secondary elements
 *   - Simple <a> CTA button — no VML/MSO bulletproof technique (Outlook desktop not supported)
 *   - Minimal localized footer for Dutch and English
 *   - Codes wrapped in <span> to prevent iOS from auto-linking as phone numbers
 */

export interface EmailButton {
    label: string;
    url: string;
    primary?: boolean;
}

export interface BuildEmailOptions {
    subject: string;
    preheader?: string;
    bodyHtml: string;
    buttons?: EmailButton[];
    language?: 'en' | 'nl';
}

export function emailLanguage(value: string | undefined): 'en' | 'nl' {
    return value === 'en' ? 'en' : 'nl';
}

const BRAND_PRIMARY = '#B5502F';
const BRAND_SECONDARY = '#5C6B3C';
const BRAND_PRIMARY_DARK = '#9C4527';
const BG_COLOR = '#F5F0EB';
const CARD_BG = '#FFFFFF';
const TEXT_COLOR = '#1A1A1A';
const TEXT_MUTED = '#6B6B6B';
const DISPLAY_FONT_STACK = "'Fraunces', 'Iowan Old Style', ui-serif, serif";
const BODY_FONT_STACK = "'Work Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

function renderButton(btn: EmailButton): string {
    const bg = btn.primary !== false ? BRAND_PRIMARY : BRAND_SECONDARY;
    const bgHover = btn.primary !== false ? BRAND_PRIMARY_DARK : '#4C5A30';
    return `
      <tr>
        <td align="center" style="padding: 8px 0;">
          <a href="${btn.url}"
             style="display:inline-block;background-color:${bg};color:#ffffff;font-family:${BODY_FONT_STACK};font-size:15px;font-weight:600;line-height:1;text-decoration:none;padding:14px 32px;border-radius:8px;mso-padding-alt:0;background:${bg};"
             onmouseover="this.style.backgroundColor='${bgHover}'"
             onmouseout="this.style.backgroundColor='${bg}'"
          >${btn.label}</a>
        </td>
      </tr>`;
}

export function buildEmail(opts: BuildEmailOptions): string {
    const {subject, preheader = '', bodyHtml, buttons = [], language = 'en'} = opts;

    const preheaderHtml = preheader
        ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${preheader}&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>`
        : '';

    const buttonsHtml = buttons.length > 0
        ? `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
        ${buttons.map(renderButton).join('')}
      </table>`
        : '';

    return `<!DOCTYPE html>
<html lang="${language}" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <meta name="color-scheme" content="light"/>
  <meta name="supported-color-schemes" content="light"/>
  <meta http-equiv="X-UA-Compatible" content="IE=edge"/>
  <title>${subject}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com"/>
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,600;0,9..144,700;1,9..144,500&family=Work+Sans:wght@400;500;600;700&display=swap"/>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,600;0,9..144,700;1,9..144,500&family=Work+Sans:wght@400;500;600;700&display=swap');
    :root { color-scheme: light only; }
    body { margin: 0; padding: 0; background-color: ${BG_COLOR}; -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table { border-spacing: 0; }
    img { border: 0; }
    a { color: ${BRAND_PRIMARY}; }
    @media only screen and (max-width: 600px) {
      .email-wrapper { width: 100% !important; padding: 16px !important; }
      .email-card { padding: 24px 20px !important; }
    }
  </style>
</head>
<body bgcolor="${BG_COLOR}" style="margin:0;padding:0;background-color:${BG_COLOR};">
${preheaderHtml}

<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="${BG_COLOR}" style="background-color:${BG_COLOR};">
  <tr>
    <td align="center" style="padding: 40px 16px;">

      <!-- Header wordmark -->
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;">
        <tr>
          <td align="center" style="padding-bottom: 24px;">
            <span style="font-family:${DISPLAY_FONT_STACK};font-size:28px;font-weight:700;color:${TEXT_COLOR};letter-spacing:-0.4px;text-decoration:none;">
              <span style="color:${BRAND_PRIMARY};">Cosplay</span><span style="color:${TEXT_COLOR};">Resources</span>
            </span>
          </td>
        </tr>
      </table>

      <!-- Card -->
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" class="email-wrapper" style="max-width:560px;">
        <tr>
          <td bgcolor="${CARD_BG}" class="email-card" style="background-color:${CARD_BG};border-radius:12px;padding:40px 40px 32px;box-shadow:0 2px 8px rgba(0,0,0,0.08);">

            <!-- Body content -->
            <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
              <tr>
                <td style="font-family:${BODY_FONT_STACK};font-size:15px;line-height:1.6;color:${TEXT_COLOR};">
                  ${bodyHtml}
                </td>
              </tr>
              ${buttonsHtml ? `<tr><td style="padding-top:24px;">${buttonsHtml}</td></tr>` : ''}
            </table>

          </td>
        </tr>
      </table>

      <!-- Footer -->
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;">
        <tr>
          <td align="center" style="padding-top: 24px; font-family:${BODY_FONT_STACK};font-size:12px;color:${TEXT_MUTED};line-height:1.5;">
            CosplayResources &middot; ${language === 'nl' ? 'Dit is een automatisch bericht, beantwoord deze e-mail niet.' : 'This is an automated message, please do not reply.'}
          </td>
        </tr>
      </table>

    </td>
  </tr>
</table>

</body>
</html>`;
}

/** Convenience: wrap a 6-digit OTP code in a styled display block, preventing iOS phone-number auto-linking. */
export function renderCode(code: string): string {
    return `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin:24px 0;">
  <tr>
    <td align="center">
      <span style="display:inline-block;font-family:'Courier New',Courier,monospace;font-size:36px;font-weight:700;letter-spacing:8px;color:${BRAND_PRIMARY};background-color:${BG_COLOR};border-radius:8px;padding:16px 32px;"><!---->
        <span>${code}</span>
      <!----></span>
    </td>
  </tr>
</table>`;
}

/** Convenience: wrap a temp password in monospace, character-exact (no reformatting). */
export function renderTempPassword(password: string): string {
    return `<code style="font-family:'Courier New',Courier,monospace;font-size:14px;background-color:#F5F0EB;border-radius:4px;padding:2px 6px;color:${TEXT_COLOR};">${password}</code>`;
}
