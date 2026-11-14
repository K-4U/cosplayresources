package nl.cosplayresources.backend.email;

import java.util.List;
import java.util.stream.Collectors;

/**
 * Branded HTML email shell. Markup ported unchanged from {@code amplify/shared/email-builder.ts}:
 * forced light scheme, text wordmark, simple anchor buttons, minimal footer.
 */
public final class EmailBuilder {
    private static final String BRAND_PRIMARY = "#B5502F";
    private static final String BRAND_SECONDARY = "#5C6B3C";
    private static final String BRAND_PRIMARY_DARK = "#9C4527";
    private static final String BG = "#F5F0EB";
    private static final String CARD_BG = "#FFFFFF";
    private static final String TEXT = "#1A1A1A";
    private static final String TEXT_MUTED = "#6B6B6B";
    private static final String DISPLAY_FONT = "'Fraunces', 'Iowan Old Style', ui-serif, serif";
    private static final String BODY_FONT = "'Work Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto,"
            + " Helvetica, Arial, sans-serif";
    private static final String FONT_URL = "https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,"
            + "400;0,9..144,600;0,9..144,700;1,9..144,500&family=Work+Sans:wght@400;500;600;700&display=swap";

    /** A call-to-action link. {@code primary} picks terracotta over olive. */
    public record Button(String label, String url, boolean primary) {
    }

    private EmailBuilder() {
    }

    public static String build(String subject, String preheader, String bodyHtml, List<Button> buttons) {
        String preheaderHtml = preheader == null || preheader.isEmpty() ? ""
                : "<div style=\"display:none;max-height:0;overflow:hidden;mso-hide:all;\">" + preheader
                        + "&zwnj;&nbsp;".repeat(11) + "&zwnj;</div>";
        String buttonsHtml = buttons == null || buttons.isEmpty() ? ""
                : "<tr><td style=\"padding-top:24px;\"><table role=\"presentation\" border=\"0\" cellpadding=\"0\""
                        + " cellspacing=\"0\" width=\"100%\">"
                        + buttons.stream().map(EmailBuilder::renderButton).collect(Collectors.joining())
                        + "</table></td></tr>";

        return """
                <!DOCTYPE html>
                <html lang="en" xmlns="http://www.w3.org/1999/xhtml">
                <head>
                  <meta charset="UTF-8"/>
                  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
                  <meta name="color-scheme" content="light"/>
                  <meta name="supported-color-schemes" content="light"/>
                  <meta http-equiv="X-UA-Compatible" content="IE=edge"/>
                  <title>{subject}</title>
                  <link rel="preconnect" href="https://fonts.googleapis.com"/>
                  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
                  <link rel="stylesheet" href="{fontUrl}"/>
                  <style>
                    @import url('{fontUrl}');
                    :root { color-scheme: light only; }
                    body { margin: 0; padding: 0; background-color: {bg}; -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
                    table { border-spacing: 0; }
                    img { border: 0; }
                    a { color: {primary}; }
                    @media only screen and (max-width: 600px) {
                      .email-wrapper { width: 100% !important; padding: 16px !important; }
                      .email-card { padding: 24px 20px !important; }
                    }
                  </style>
                </head>
                <body bgcolor="{bg}" style="margin:0;padding:0;background-color:{bg};">
                {preheader}

                <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="{bg}" style="background-color:{bg};">
                  <tr>
                    <td align="center" style="padding: 40px 16px;">

                      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;">
                        <tr>
                          <td align="center" style="padding-bottom: 24px;">
                            <span style="font-family:{displayFont};font-size:28px;font-weight:700;color:{text};letter-spacing:-0.4px;text-decoration:none;">
                              <span style="color:{primary};">Cosplay</span><span style="color:{text};">Resources</span>
                            </span>
                          </td>
                        </tr>
                      </table>

                      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" class="email-wrapper" style="max-width:560px;">
                        <tr>
                          <td bgcolor="{cardBg}" class="email-card" style="background-color:{cardBg};border-radius:12px;padding:40px 40px 32px;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
                            <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                              <tr>
                                <td style="font-family:{bodyFont};font-size:15px;line-height:1.6;color:{text};">
                                  {body}
                                </td>
                              </tr>
                              {buttons}
                            </table>
                          </td>
                        </tr>
                      </table>

                      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;">
                        <tr>
                          <td align="center" style="padding-top: 24px; font-family:{bodyFont};font-size:12px;color:{muted};line-height:1.5;">
                            CosplayResources &middot; This is an automated message, please do not reply.
                          </td>
                        </tr>
                      </table>

                    </td>
                  </tr>
                </table>

                </body>
                </html>"""
                .replace("{subject}", subject)
                .replace("{fontUrl}", FONT_URL)
                .replace("{bg}", BG)
                .replace("{primary}", BRAND_PRIMARY)
                .replace("{displayFont}", DISPLAY_FONT)
                .replace("{bodyFont}", BODY_FONT)
                .replace("{text}", TEXT)
                .replace("{cardBg}", CARD_BG)
                .replace("{muted}", TEXT_MUTED)
                .replace("{preheader}", preheaderHtml)
                .replace("{buttons}", buttonsHtml)
                .replace("{body}", bodyHtml);
    }

    private static String renderButton(Button button) {
        String bg = button.primary() ? BRAND_PRIMARY : BRAND_SECONDARY;
        String hover = button.primary() ? BRAND_PRIMARY_DARK : "#4C5A30";
        return """
                <tr>
                  <td align="center" style="padding: 8px 0;">
                    <a href="%s"
                       style="display:inline-block;background-color:%s;color:#ffffff;font-family:%s;font-size:15px;font-weight:600;line-height:1;text-decoration:none;padding:14px 32px;border-radius:8px;mso-padding-alt:0;background:%s;"
                       onmouseover="this.style.backgroundColor='%s'"
                       onmouseout="this.style.backgroundColor='%s'"
                    >%s</a>
                  </td>
                </tr>""".formatted(button.url(), bg, BODY_FONT, bg, hover, bg, button.label());
    }

    /** A one-time code in a styled block. The inner span stops iOS from auto-linking it as a phone number. */
    public static String renderCode(String code) {
        return """
                <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%%" style="margin:24px 0;">
                  <tr>
                    <td align="center">
                      <span style="display:inline-block;font-family:'Courier New',Courier,monospace;font-size:36px;font-weight:700;letter-spacing:8px;color:%s;background-color:%s;border-radius:8px;padding:16px 32px;"><!---->
                        <span>%s</span>
                      <!----></span>
                    </td>
                  </tr>
                </table>""".formatted(BRAND_PRIMARY, BG, code);
    }

    /** A temporary password in monospace, character-exact. */
    public static String renderTempPassword(String password) {
        return "<code style=\"font-family:'Courier New',Courier,monospace;font-size:14px;background-color:#F5F0EB;"
                + "border-radius:4px;padding:2px 6px;color:" + TEXT + ";\">" + password + "</code>";
    }
}
