import {buildEmail, emailLanguage} from '#modules/users/email-builder';

export function passwordChangedMessage(context: string, requestedLanguage: string | undefined, baseUrl: string, supportEmail: string) {
    const language = emailLanguage(requestedLanguage);
    const action = context === 'set' ? (language === 'nl' ? 'ingesteld' : 'set') : (language === 'nl' ? 'gewijzigd' : 'changed');
    const subject = language === 'nl'
        ? `Je CosplayResources-wachtwoord is ${action}`
        : `Your CosplayResources password was ${action}`;
    const bodyHtml = language === 'nl' ? `
        <p style="margin:0 0 8px;font-size:16px;font-weight:600;">Je wachtwoord is ${action}</p>
        <p style="margin:0 0 16px;">Je CosplayResources-wachtwoord is zojuist ${action}. Heb je dit zelf gedaan? Dan hoef je niets te doen.</p>
        <p style="margin:0 0 16px;"><strong>Was jij dit niet?</strong></p>
        <ul style="margin:0 0 16px;padding-left:20px;">
          <li style="margin-bottom:8px;">Kun je nog inloggen? Wijzig dan meteen je wachtwoord.</li>
          <li style="margin-bottom:8px;">Kun je niet inloggen of twijfel je? Neem dan direct contact op via <a href="mailto:${supportEmail}" style="color:#B5502F;">${supportEmail}</a>.</li>
        </ul>
    ` : `
        <p style="margin:0 0 8px;font-size:16px;font-weight:600;">Your password was ${action}</p>
        <p style="margin:0 0 16px;">Your CosplayResources password was just ${action}. If you made this change, no action is needed.</p>
        <p style="margin:0 0 16px;"><strong>If this wasn't you:</strong></p>
        <ul style="margin:0 0 16px;padding-left:20px;">
          <li style="margin-bottom:8px;">If you're able to sign in, change your password immediately.</li>
          <li style="margin-bottom:8px;">If you're locked out or unsure, contact <a href="mailto:${supportEmail}" style="color:#B5502F;">${supportEmail}</a> immediately.</li>
        </ul>
    `;
    return {
        subject,
        html: buildEmail({
            subject,
            language,
            preheader: language === 'nl' ? 'Belangrijk beveiligingsbericht over je account' : 'Important security notice about your account',
            bodyHtml,
            buttons: [
                {label: language === 'nl' ? 'Contact opnemen' : 'Contact support', url: `mailto:${supportEmail}`, primary: true},
                {label: language === 'nl' ? 'Wachtwoord herstellen' : 'Reset my password', url: `${baseUrl}/forgot-password`, primary: false},
            ],
        }),
    };
}
