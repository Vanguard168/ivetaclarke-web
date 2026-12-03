// Patička newsletteru. Oddělená od email.ts, aby šla použít i v náhledu
// v administraci – email.ts tahá nodemailer, a ten do prohlížeče nepatří.

/** Odkazy do patičky newsletteru. Obrázky musí být absolutní – e-mail je bere z webu. */
export const SITE_URL = "https://www.ivetaclarke.com";

export const NEWSLETTER_SOCIALS = [
  { name: "web",       label: "Web",       url: SITE_URL },
  { name: "facebook",  label: "Facebook",  url: "https://www.facebook.com/iveta.clarke.9" },
  { name: "instagram", label: "Instagram", url: "https://www.instagram.com/ivetaclarke" },
  { name: "linkedin",  label: "LinkedIn",  url: "https://www.linkedin.com/in/ivetaclarke" },
  { name: "youtube",   label: "YouTube",   url: "https://www.youtube.com/@IvetaClarke" },
];

/**
 * Patička newsletteru: fotka, jméno, odkaz na web a ikony sítí.
 * Záměrně jen pro newsletter – ostatní maily mají patičku z nastavení.
 *
 * Skládá se z tabulek a inline stylů, protože e-mailoví klienti neumí flexbox
 * ani grid; ikony jsou PNG, protože Gmail ani Outlook nevykreslí SVG.
 */
export function buildNewsletterFooter(color: string, borderColor: string, unsubscribeToken?: string): string {
  const icons = NEWSLETTER_SOCIALS.map(sline =>
    `<td style="padding:0 5px;">
       <a href="${sline.url}" target="_blank" style="text-decoration:none;">
         <img src="${SITE_URL}/social-${sline.name}.png" width="32" height="32" alt="${sline.label}"
              style="display:block;width:32px;height:32px;border:0;border-radius:16px;">
       </a>
     </td>`
  ).join("");

  return `
      <div style="border-top:1px solid ${borderColor};padding:26px 28px 28px;text-align:center;">
        <img src="${SITE_URL}/iveta-email.jpg" width="76" height="76" alt="Iveta Clarke"
             style="display:block;margin:0 auto 12px;width:76px;height:76px;border-radius:38px;border:2px solid ${color};">
        <div style="font-family:Georgia,serif;font-size:17px;color:#374151;margin-bottom:4px;">Iveta Clarke</div>
        <div style="margin-bottom:14px;">
          <a href="${SITE_URL}" target="_blank" style="font-family:Arial,sans-serif;font-size:12px;color:${color};text-decoration:none;">ivetaclarke.com</a>
        </div>
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;">
          <tr>${icons}</tr>
        </table>
        ${unsubscribeToken ? `
        <div style="margin-top:18px;font-family:Arial,sans-serif;font-size:11px;color:#9ca3af;line-height:1.6;">
          Newsletter vám chodí, protože jste se k odběru přihlásili.<br>
          <a href="${SITE_URL}/api/newsletter/unsubscribe?token=${unsubscribeToken}" style="color:#9ca3af;text-decoration:underline;">Odhlásit se z odběru</a>
        </div>` : ""}
      </div>`;
}
