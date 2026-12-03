import nodemailer from "nodemailer";
import { createServerClient } from "./supabase-server";
import { buildNewsletterFooter } from "./newsletter-footer";

function tintColor(hex: string, amount: number): string {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgb(${Math.round(r + (255 - r) * amount)},${Math.round(g + (255 - g) * amount)},${Math.round(b + (255 - b) * amount)})`;
}

function buildRegistrationHtml(opts: {
  customerName: string;
  bodyTemplate: string;
  color: string;
  logoUrl?: string;
  headerText?: string;
  footerText?: string;
  bgTint?: boolean;
}): string {
  const { customerName, bodyTemplate, color, logoUrl, headerText, footerText, bgTint } = opts;
  const header = headerText || "Iveta Clarke";
  const footer = footerText || "Tato zpráva byla vygenerována automaticky.";
  const bgColor = bgTint ? tintColor(color, 0.92) : "#f5f5f5";
  const cardBg = bgTint ? tintColor(color, 0.97) : "#ffffff";
  const tableBorder = bgTint ? tintColor(color, 0.80) : "#e5e7eb";
  const footerBg = bgTint ? tintColor(color, 0.90) : "#f9fafb";

  const bodyHtml = bodyTemplate
    .replace(/\{customerName\}/g, customerName)
    .replace(/\n/g, "<br>");

  const logoSection = logoUrl
    ? `<img src="${logoUrl}" alt="${header}" style="max-height:48px;max-width:240px;object-fit:contain;">`
    : `<span style="color:#fff;font-size:20px;font-weight:700;">${header}</span>`;

  return `<!DOCTYPE html>
<html lang="cs">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="font-family:Arial,sans-serif;background:${bgColor};margin:0;padding:20px;">
  <div style="max-width:560px;margin:0 auto;background:${cardBg};border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)">
    <div style="background:${color};padding:20px 28px;">${logoSection}</div>
    <div style="padding:28px;">
      <div style="margin:0 0 20px;color:#374151;font-size:13px;line-height:1.8;">${bodyHtml}</div>
    </div>
    <div style="background:${footerBg};border-top:1px solid ${tableBorder};padding:14px 28px;text-align:center;">
      <p style="margin:0;color:#9ca3af;font-size:11px;">${footer}</p>
    </div>
  </div>
</body>
</html>`;
}

/** Použije se, dokud není v administraci vyplněný vlastní odkaz. */
const CALENDLY_URL_FALLBACK = "https://calendly.com/iveta-clarke/individual-session";

/** Odkaz na úvodní screening zdarma (nezaplativší zájemci). */
function calendlyScreeningUrl(s: { calendly_screening_url?: string | null }): string {
  return s?.calendly_screening_url?.trim() || CALENDLY_URL_FALLBACK;
}

/** Odkaz pro platící klienty. */
function calendlyClientUrl(s: { calendly_client_url?: string | null }): string {
  return s?.calendly_client_url?.trim() || CALENDLY_URL_FALLBACK;
}

export async function sendPaymentEmailFromDB(opts: {
  customerName: string;
  customerEmail: string;
  productName: string;
  priceDisplay: string;
  paymentLink: string;
}) {
  const { customerName, customerEmail, productName, priceDisplay, paymentLink } = opts;
  const db = createServerClient();
  // select("*") — nesmí spadnout, když některý sloupec v tabulce chybí
  const { data, error } = await db
    .from("email_settings")
    .select("*")
    .eq("id", "default")
    .single();

  if (error) throw new Error(`email_settings read failed: ${error.message}`);
  if (!data?.smtp_host || !data?.smtp_user || !data?.smtp_pass) {
    throw new Error("SMTP není nakonfigurováno v email_settings.");
  }

  const color = data.primary_color || "#C9A84C";
  const header = data.header_text || "Iveta Clarke";
  const footer = data.footer_text || "Tato zpráva byla vygenerována automaticky.";
  const clientCalendly = calendlyClientUrl(data);
  const bgTint = !!data.bg_tint;
  const bgColor = bgTint ? tintColor(color, 0.92) : "#f5f5f5";
  const cardBg = bgTint ? tintColor(color, 0.97) : "#ffffff";
  const tableBg = bgTint ? tintColor(color, 0.93) : "#f9fafb";
  const tableBorder = bgTint ? tintColor(color, 0.80) : "#e5e7eb";
  const footerBg = bgTint ? tintColor(color, 0.90) : "#f9fafb";

  const rawBody = (data.payment_body || "Dobrý den {customerName},\n\nZasíláme vám platební odkaz pro {productName}.")
    .replace(/{customerName}/g, customerName)
    .replace(/{productName}/g, productName)
    .replace(/{amount}/g, priceDisplay)
    .replace(/{link}/g, paymentLink);

  const bodyHtml = rawBody.replace(/\n/g, "<br>");

  const subject = (data.payment_subject || "Platební odkaz — {productName}")
    .replace(/{customerName}/g, customerName)
    .replace(/{productName}/g, productName);

  const logoSection = data.logo_url
    ? `<img src="${data.logo_url}" alt="${header}" style="max-height:48px;max-width:240px;object-fit:contain;">`
    : `<span style="color:#fff;font-size:20px;font-weight:700;">${header}</span>`;

  const html = `<!DOCTYPE html>
<html lang="cs">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="font-family:Arial,sans-serif;background:${bgColor};margin:0;padding:20px;">
  <div style="max-width:560px;margin:0 auto;background:${cardBg};border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)">
    <div style="background:${color};padding:20px 28px;">${logoSection}</div>
    <div style="padding:28px;">
      <div style="margin:0 0 20px;color:#374151;font-size:13px;line-height:1.8;">${bodyHtml}</div>
      <div style="background:${tableBg};border:1px solid ${tableBorder};border-radius:6px;padding:16px;margin-bottom:20px;">
        <table style="width:100%;font-size:13px;color:#374151;border-collapse:collapse;">
          <tr><td style="padding:3px 0;color:#6b7280;">Forma:</td><td style="padding:3px 0;font-weight:600;text-align:right;">${productName}</td></tr>
          <tr><td style="padding:3px 0;color:#6b7280;">Celková částka:</td><td style="padding:3px 0;font-weight:700;font-size:15px;color:${color};text-align:right;">${priceDisplay}</td></tr>
        </table>
      </div>
      <div style="text-align:center;margin-bottom:16px;">
        <a href="${paymentLink}" style="display:inline-block;background:${color};color:#fff;text-decoration:none;padding:10px 24px;border-radius:6px;font-weight:600;font-size:13px;">Zaplatit</a>
      </div>
      <div style="text-align:center;margin-bottom:20px;">
        <a href="${clientCalendly}" style="display:inline-block;background:#ffffff;color:${color};text-decoration:none;padding:10px 24px;border-radius:6px;font-weight:600;font-size:13px;border:2px solid ${color};">Rezervovat Termín →</a>
      </div>
    </div>
    <div style="background:${footerBg};border-top:1px solid ${tableBorder};padding:14px 28px;text-align:center;">
      <p style="margin:0;color:#9ca3af;font-size:11px;">${footer}</p>
    </div>
  </div>
</body>
</html>`;

  const text = rawBody + `\n\nZaplaťte prosím zde: ${paymentLink}\n\nNebo si rezervujte termín: ${clientCalendly}`;

  const transporter = nodemailer.createTransport({
    host: data.smtp_host,
    port: Number(data.smtp_port) || 587,
    secure: !!data.smtp_secure,
    auth: { user: data.smtp_user, pass: data.smtp_pass },
  });

  const from = `"${data.from_name || "Iveta Clarke"}" <${data.from_email || data.smtp_user}>`;
  await transporter.sendMail({ from, to: customerEmail, subject, text, html });
}

export async function getSmtpTransporter() {
  const db = createServerClient();
  const { data } = await db.from("email_settings").select("*").eq("id", "default").single();
  if (!data?.smtp_host || !data?.smtp_user || !data?.smtp_pass) return null;

  return {
    transporter: nodemailer.createTransport({
      host: data.smtp_host,
      port: Number(data.smtp_port) || 587,
      secure: !!data.smtp_secure,
      auth: { user: data.smtp_user, pass: data.smtp_pass },
    }),
    from: `"${data.from_name || "Iveta Clarke"}" <${data.from_email || data.smtp_user}>`,
    settings: data,
  };
}

export async function sendScreeningEmail(customerName: string, customerEmail: string) {
  const db = createServerClient();
  const { data } = await db
    .from("email_settings")
    .select("screening_subject, screening_body, smtp_host, smtp_port, smtp_user, smtp_pass, smtp_secure, from_name, from_email, primary_color, logo_url, header_text, footer_text, bg_tint")
    .eq("id", "default")
    .single();

  if (!data?.screening_subject || !data?.screening_body) return;
  if (!data?.smtp_host || !data?.smtp_user || !data?.smtp_pass) return;

  const subject = data.screening_subject.replace(/{customerName}/g, customerName);
  const text = data.screening_body.replace(/{customerName}/g, customerName);

  const html = buildRegistrationHtml({
    customerName,
    bodyTemplate: data.screening_body,
    color: data.primary_color || "#C9A84C",
    logoUrl: data.logo_url || undefined,
    headerText: data.header_text || undefined,
    footerText: data.footer_text || undefined,
    bgTint: !!data.bg_tint,
  });

  const transporter = nodemailer.createTransport({
    host: data.smtp_host,
    port: Number(data.smtp_port) || 587,
    secure: !!data.smtp_secure,
    auth: { user: data.smtp_user, pass: data.smtp_pass },
  });

  const from = `"${data.from_name || "Iveta Clarke"}" <${data.from_email || data.smtp_user}>`;
  await transporter.sendMail({ from, to: customerEmail, subject, text, html });
}

export async function sendConsultationEmail(customerName: string, customerEmail: string) {
  const db = createServerClient();
  // select("*") — nesmí spadnout, když některý sloupec v tabulce chybí
  const { data, error } = await db
    .from("email_settings")
    .select("*")
    .eq("id", "default")
    .single();

  if (error) throw new Error(`email_settings read failed: ${error.message}`);
  if (!data?.smtp_host || !data?.smtp_user || !data?.smtp_pass) {
    throw new Error("SMTP není nakonfigurováno v email_settings.");
  }

  const color = data.primary_color || "#C9A84C";
  const bodyTemplate = data.consultation_body || `Dobrý den, {customerName},\n\nděkujeme za váš zájem o spolupráci. Zarezervujte si termín úvodního setkání prostřednictvím odkazu níže.\n\nTěšíme se na setkání s vámi.`;
  const subject = (data.consultation_subject || "Rezervace termínu — Iveta Clarke").replace(/{customerName}/g, customerName);
  const text = bodyTemplate.replace(/{customerName}/g, customerName);

  const bgColor = data.bg_tint ? tintColor(color, 0.92) : "#f5f5f5";
  const cardBg = data.bg_tint ? tintColor(color, 0.97) : "#ffffff";
  const tableBorder = data.bg_tint ? tintColor(color, 0.80) : "#e5e7eb";
  const footerBg = data.bg_tint ? tintColor(color, 0.90) : "#f9fafb";
  const footer = data.footer_text || "Tato zpráva byla vygenerována automaticky.";
  const header = data.header_text || "Iveta Clarke";
  const logoSection = data.logo_url
    ? `<img src="${data.logo_url}" alt="${header}" style="max-height:48px;max-width:240px;object-fit:contain;">`
    : `<span style="color:#fff;font-size:20px;font-weight:700;">${header}</span>`;
  const bodyHtml = text.replace(/\n/g, "<br>");
  const calendlyUrl = calendlyScreeningUrl(data);

  const html = `<!DOCTYPE html>
<html lang="cs">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="font-family:Arial,sans-serif;background:${bgColor};margin:0;padding:20px;">
  <div style="max-width:560px;margin:0 auto;background:${cardBg};border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)">
    <div style="background:${color};padding:20px 28px;">${logoSection}</div>
    <div style="padding:28px;">
      <div style="margin:0 0 24px;color:#374151;font-size:13px;line-height:1.8;">${bodyHtml}</div>
      <div style="text-align:center;margin-bottom:20px;">
        <a href="${calendlyUrl}" style="display:inline-block;background:${color};color:#fff;text-decoration:none;padding:12px 28px;border-radius:6px;font-weight:600;font-size:14px;">Rezervovat termín →</a>
      </div>
    </div>
    <div style="background:${footerBg};border-top:1px solid ${tableBorder};padding:14px 28px;text-align:center;">
      <p style="margin:0;color:#9ca3af;font-size:11px;">${footer}</p>
    </div>
  </div>
</body>
</html>`;

  const transporter = nodemailer.createTransport({
    host: data.smtp_host,
    port: Number(data.smtp_port) || 587,
    secure: !!data.smtp_secure,
    auth: { user: data.smtp_user, pass: data.smtp_pass },
  });

  const from = `"${data.from_name || "Iveta Clarke"}" <${data.from_email || data.smtp_user}>`;
  await transporter.sendMail({ from, to: customerEmail, subject, text: text + `\n\nRezerujte si termín: ${calendlyUrl}`, html });
}

export async function sendRegistrationEmail(customerName: string, customerEmail: string) {
  const db = createServerClient();
  const { data } = await db
    .from("email_settings")
    .select("registration_subject, registration_body, smtp_host, smtp_port, smtp_user, smtp_pass, smtp_secure, from_name, from_email, primary_color, logo_url, header_text, footer_text, bg_tint")
    .eq("id", "default")
    .single();

  if (!data?.registration_subject || !data?.registration_body) return;
  if (!data?.smtp_host || !data?.smtp_user || !data?.smtp_pass) return;

  const subject = data.registration_subject.replace(/{customerName}/g, customerName);
  const text = data.registration_body.replace(/{customerName}/g, customerName);

  const html = buildRegistrationHtml({
    customerName,
    bodyTemplate: data.registration_body,
    color: data.primary_color || "#C9A84C",
    logoUrl: data.logo_url || undefined,
    headerText: data.header_text || undefined,
    footerText: data.footer_text || undefined,
    bgTint: !!data.bg_tint,
  });

  const transporter = nodemailer.createTransport({
    host: data.smtp_host,
    port: Number(data.smtp_port) || 587,
    secure: !!data.smtp_secure,
    auth: { user: data.smtp_user, pass: data.smtp_pass },
  });

  const from = `"${data.from_name || "Iveta Clarke"}" <${data.from_email || data.smtp_user}>`;

  await transporter.sendMail({ from, to: customerEmail, subject, text, html });
}

// ── Newsletter ───────────────────────────────────────────────────────────────

/** Celý HTML newsletteru – hlavička a text jako jinde, ale s vlastní patičkou. */
function buildNewsletterHtml(opts: {
  customerName: string; bodyTemplate: string; color: string;
  logoUrl?: string; headerText?: string; bgTint?: boolean; unsubscribeToken?: string;
}): string {
  const { customerName, bodyTemplate, color, logoUrl, headerText, bgTint, unsubscribeToken } = opts;
  const header = headerText || "Iveta Clarke";
  const bgColor = bgTint ? tintColor(color, 0.92) : "#f5f5f5";
  const cardBg = bgTint ? tintColor(color, 0.97) : "#ffffff";
  const borderColor = bgTint ? tintColor(color, 0.80) : "#e5e7eb";

  const bodyHtml = bodyTemplate.replace(/\{customerName\}/g, customerName).replace(/\n/g, "<br>");
  const logoSection = logoUrl
    ? `<img src="${logoUrl}" alt="${header}" style="max-height:48px;max-width:240px;object-fit:contain;">`
    : `<span style="color:#fff;font-size:20px;font-weight:700;">${header}</span>`;

  return `<!DOCTYPE html>
<html lang="cs">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="font-family:Arial,sans-serif;background:${bgColor};margin:0;padding:20px;">
  <div style="max-width:560px;margin:0 auto;background:${cardBg};border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)">
    <div style="background:${color};padding:20px 28px;">${logoSection}</div>
    <div style="padding:28px;">
      <div style="margin:0;color:#374151;font-size:13px;line-height:1.8;">${bodyHtml}</div>
    </div>
    ${buildNewsletterFooter(color, borderColor, unsubscribeToken)}
  </div>
</body>
</html>`;
}


export type NewsletterRecipient = {
  email: string;
  name?: string | null;
  /** Token pro odhlašovací odkaz. Odběratelé ho mají, registrované účty ne. */
  unsubscribeToken?: string | null;
};

/**
 * Rozešle newsletter registrovaným uživatelům. Posílá se **každému zvlášť**,
 * aby příjemci neviděli adresy ostatních.
 *
 * V textu lze použít {customerName}; u příjemce bez jména se nahradí
 * neutrálním oslovením.
 */
export async function sendNewsletter(opts: {
  subject: string;
  body: string;
  recipients: NewsletterRecipient[];
}): Promise<{ sent: number; failed: { email: string; error: string }[] }> {
  const { subject, body, recipients } = opts;

  const db = createServerClient();
  const { data, error } = await db.from("email_settings").select("*").eq("id", "default").single();

  if (error) throw new Error(`email_settings read failed: ${error.message}`);
  if (!data?.smtp_host || !data?.smtp_user || !data?.smtp_pass) {
    throw new Error("SMTP není nakonfigurováno v email_settings.");
  }

  const transporter = nodemailer.createTransport({
    host: data.smtp_host,
    port: Number(data.smtp_port) || 587,
    secure: !!data.smtp_secure,
    auth: { user: data.smtp_user, pass: data.smtp_pass },
  });
  const from = `"${data.from_name || "Iveta Clarke"}" <${data.from_email || data.smtp_user}>`;

  let sent = 0;
  const failed: { email: string; error: string }[] = [];

  // Sériově – u malého seznamu to stačí a nehrozí, že SMTP server odmítne nával.
  for (const r of recipients) {
    const name = (r.name || "").trim() || "přátelé";
    try {
      await transporter.sendMail({
        from,
        to: r.email,
        subject: subject.replace(/\{customerName\}/g, name),
        text: body.replace(/\{customerName\}/g, name),
        html: buildNewsletterHtml({
          unsubscribeToken: r.unsubscribeToken ?? undefined,
          customerName: name,
          bodyTemplate: body,
          color: data.primary_color || "#C9A84C",
          logoUrl: data.logo_url || undefined,
          headerText: data.header_text || undefined,
          bgTint: !!data.bg_tint,
        }),
      });
      sent++;
    } catch (e) {
      failed.push({ email: r.email, error: e instanceof Error ? e.message : String(e) });
    }
  }

  return { sent, failed };
}

// ── Notifikace adminům ───────────────────────────────────────────────────────

/** Komu chodí upozornění na novou registraci. */
export const ADMIN_NOTIFY_EMAILS = ["iveta@ivetaclarke.com", "v@babec.eu"];

/**
 * Pošle adminům krátké upozornění o nové registraci.
 * Jede přes stejné SMTP jako ostatní maily (tabulka email_settings),
 * ne přes Resend – ten nemá nastavený klíč, takže nic neodesílal.
 */
export async function sendAdminNotification(opts: {
  /** Nadpis, např. "Nová registrace na webu" */
  heading: string;
  /** Řádky do přehledu – prázdné hodnoty se vynechají */
  details?: Record<string, string | null | undefined>;
}) {
  const { heading, details = {} } = opts;
  const db = createServerClient();
  const { data, error } = await db.from("email_settings").select("*").eq("id", "default").single();

  if (error) throw new Error(`email_settings read failed: ${error.message}`);
  if (!data?.smtp_host || !data?.smtp_user || !data?.smtp_pass) {
    throw new Error("SMTP není nakonfigurováno v email_settings.");
  }

  const color = data.primary_color || "#C9A84C";
  const rows = Object.entries(details).filter(([, v]) => v != null && String(v).trim() !== "");

  const subject = `Skvělá zpráva! ${heading}`;
  const text = [
    "Skvělá zpráva! Na webu je nová registrace.",
    "",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    "",
    "Detail najdete v administraci: https://ivetaclarke.com/admin",
  ].join("\n");

  const rowsHtml = rows
    .map(([k, v]) =>
      `<tr><td style="padding:4px 0;color:#6b7280;">${k}:</td><td style="padding:4px 0;font-weight:600;text-align:right;">${v}</td></tr>`
    )
    .join("");

  const html = `<!DOCTYPE html>
<html lang="cs">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="font-family:Arial,sans-serif;background:#f5f5f5;margin:0;padding:20px;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)">
    <div style="background:${color};padding:20px 28px;">
      <span style="color:#fff;font-size:18px;font-weight:700;">Skvělá zpráva! 🎉</span>
    </div>
    <div style="padding:28px;">
      <p style="margin:0 0 20px;color:#374151;font-size:15px;line-height:1.7;">
        Na webu je <strong>nová registrace</strong>.
      </p>
      ${rowsHtml ? `<table style="width:100%;font-size:13px;color:#374151;border-collapse:collapse;background:#f9fafb;border:1px solid #e5e7eb;border-radius:6px;padding:16px;margin-bottom:20px;">${rowsHtml}</table>` : ""}
      <div style="text-align:center;margin-top:20px;">
        <a href="https://ivetaclarke.com/admin" style="display:inline-block;background:${color};color:#fff;text-decoration:none;padding:10px 24px;border-radius:6px;font-weight:600;font-size:13px;">Otevřít administraci</a>
      </div>
    </div>
  </div>
</body>
</html>`;

  const transporter = nodemailer.createTransport({
    host: data.smtp_host,
    port: Number(data.smtp_port) || 587,
    secure: !!data.smtp_secure,
    auth: { user: data.smtp_user, pass: data.smtp_pass },
  });

  const from = `"${data.from_name || "Iveta Clarke"}" <${data.from_email || data.smtp_user}>`;
  await transporter.sendMail({ from, to: ADMIN_NOTIFY_EMAILS, subject, text, html });
}

/**
 * Jako sendAdminNotification, ale selhání jen zaloguje – registraci nikdy neshodí.
 * Vrací text chyby, nebo null při úspěchu, aby se dal zapsat do email_log.
 */
export async function notifyAdmins(
  opts: Parameters<typeof sendAdminNotification>[0],
): Promise<string | null> {
  try {
    await sendAdminNotification(opts);
    return null;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("Admin notification failed:", msg);
    return msg;
  }
}
