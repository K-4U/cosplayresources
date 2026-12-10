import {buildEmail, emailLanguage} from '#modules/users/email-builder';

export type MfaEmailKind = 'disabled' | 'reset';

/** The "your two-step verification was turned off" email. `byAdmin` is only set for a reset by an Admin. */
export function mfaChangedMessage(kind: MfaEmailKind, requestedLanguage: string | undefined, baseUrl: string, supportEmail: string, byAdmin?: string) {
    const language = emailLanguage(requestedLanguage);
    const nl = language === 'nl';
    const subject = nl
        ? 'Je tweestapsverificatie is uitgezet'
        : 'Your two-step verification was turned off';
    const what = kind === 'reset'
        ? (nl ? `Een beheerder${byAdmin ? ` (${byAdmin})` : ''} heeft je tweestapsverificatie gereset.` : `An administrator${byAdmin ? ` (${byAdmin})` : ''} reset your two-step verification.`)
        : (nl ? 'Je tweestapsverificatie is zojuist uitgezet.' : 'Your two-step verification was just turned off.');
    const bodyHtml = nl ? `
        <p style="margin:0 0 8px;font-size:16px;font-weight:600;">Tweestapsverificatie uit</p>
        <p style="margin:0 0 16px;">${what} Je kunt hem altijd opnieuw aanzetten onder Voorkeuren &gt; Beveiliging.</p>
        <p style="margin:0 0 16px;"><strong>Was jij dit niet?</strong></p>
        <ul style="margin:0 0 16px;padding-left:20px;">
          <li style="margin-bottom:8px;">Wijzig meteen je wachtwoord als je nog kunt inloggen.</li>
          <li style="margin-bottom:8px;">Neem direct contact op via <a href="mailto:${supportEmail}" style="color:#B5502F;">${supportEmail}</a>.</li>
        </ul>
    ` : `
        <p style="margin:0 0 8px;font-size:16px;font-weight:600;">Two-step verification is off</p>
        <p style="margin:0 0 16px;">${what} You can turn it on again under Preferences &gt; Security.</p>
        <p style="margin:0 0 16px;"><strong>If this wasn't you:</strong></p>
        <ul style="margin:0 0 16px;padding-left:20px;">
          <li style="margin-bottom:8px;">Change your password immediately if you can still sign in.</li>
          <li style="margin-bottom:8px;">Contact <a href="mailto:${supportEmail}" style="color:#B5502F;">${supportEmail}</a> right away.</li>
        </ul>
    `;
    return {
        subject,
        html: buildEmail({
            subject,
            language,
            preheader: nl ? 'Belangrijk beveiligingsbericht over je account' : 'Important security notice about your account',
            bodyHtml,
            buttons: [
                {label: nl ? 'Contact opnemen' : 'Contact support', url: `mailto:${supportEmail}`, primary: true},
                {label: nl ? 'Beveiliging openen' : 'Open security settings', url: `${baseUrl}/preferences/security`, primary: false},
            ],
        }),
    };
}
