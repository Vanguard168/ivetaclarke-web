"use client";
import React, { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { exVat } from "@/lib/pricing";
import { EPISODE_SECTIONS, sectionLabel, sectionMedia } from "@/lib/episodes";
import { buildNewsletterFooter } from "@/lib/newsletter-footer";

const C = {
  cream: "#FAF8F4", warm: "#F0EBE3", sand: "#E8DDD0",
  gold: "#C9A84C", goldLight: "#E8C96A", dark: "#2C2C3E",
  darker: "#1E1E2E", text: "#3A3530", muted: "#8A8070", white: "#FFFFFF",
  green: "#4CAF7C", red: "#C85050",
};

// Ceny v haléřích včetně DPH – základ daně se dopočítá, nikdy se nepíše ručně.
const PRODUCTS = [
  { id: "1x",          label: "Jednorázová konzultace",                       price: 599000 },
  { id: "1x-personal", label: "Konzultace osobní",                            price: 899000 },
  { id: "3m",          label: "Krátkodobá spolupráce (3 měsíce)",             price: 2499000 },
  { id: "6m",          label: "Střednědobá spolupráce (6 měsíců)",            price: 4499000 },
  { id: "12m",         label: "Roční spolupráce (12 měsíců)",                 price: 7499000 },
  { id: "sup-1x",      label: "Supervize – Ochutnávka",                       price: 489000 },
  { id: "sup-6x",      label: "Supervizní balíček (6 setkání)",               price: 3599000 },
  { id: "ws-base",     label: "Masterclass – Základní program",               price: 2399900 },
  { id: "ws-b2",       label: "Masterclass – Základní program se supervizí",  price: 2799900 },
];

function formatNoteDate(iso: string) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString("cs-CZ", { day: "2-digit", month: "2-digit", year: "numeric" })
    + " " + d.toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" });
}

const SECTIONS = ["requests", "messages", "newsletter", "users", "episodes", "emails"] as const;
type AdminSection = typeof SECTIONS[number];

const SECTION_LABELS: Record<AdminSection, string> = {
  requests: "Registrace",
  newsletter: "Newsletter",
  messages: "Zprávy z webu",
  emails: "Nastavení e-mailů",
  users: "Uživatelé",
  episodes: "Epizody",
};

const FAKTURA_URL = "https://faktura-app-iota.vercel.app";

const czk = (hal: number) => (hal / 100).toLocaleString("cs-CZ", { maximumFractionDigits: 0 });
const czkExact = (hal: number) => (hal / 100).toLocaleString("cs-CZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Stavy, které lze v adminu nastavit.
const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  pending:      { label: "Nová registrace", color: C.gold },
  payment_sent: { label: "Odkaz odeslán",   color: C.muted },
  completed:    { label: "Zaplaceno",       color: C.green },
  cancelled:    { label: "Zrušeno",         color: C.red },
};

// Stavy z dřívějška – už se nenabízejí, ale starší záznamy je můžou mít,
// ať se místo nich neukazuje holý klíč z databáze.
const LEGACY_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  screening_paid: { label: "Screening zaplacen", color: C.green },
  screening_done: { label: "Screening proběhl",  color: C.green },
};

const EMAIL_KIND_LABELS: Record<string, string> = {
  consultation: "Potvrzení konzultace (Calendly)",
  payment_link: "Platební odkaz",
  admin_notify: "Upozornění adminům",
};

// Hodnoty z dotazníku "Jak jste se o mně dozvěděl/a?"
const HOW_FOUND_LABELS: Record<string, string> = {
  social: "Sociální sítě",
  youtube: "YouTube / podcast",
  google: "Google nebo jiné vyhledávání",
  recommendation: "Doporučení",
  other: "Jiné",
};

/**
 * Karta založená z pouhé registrace účtu – zákazník dotazník nevyplnil.
 * Poznáme to podle obsahu, takže to platí i pro karty založené dřív.
 */
function isAccountOnly(r: {
  why_interested?: string; previous_experience?: string; goals?: string;
  workshop_motivation?: string; preferred_product_label?: string;
}) {
  return !r.why_interested && !r.previous_experience && !r.goals
    && !r.workshop_motivation && !r.preferred_product_label;
}

function statusOf(r: { status: string; screening_type?: string }) {
  return STATUS_LABELS[r.status] ?? LEGACY_STATUS_LABELS[r.status] ?? { label: r.status, color: C.muted };
}

type ScreeningRequest = {
  id: string; user_id: string; user_email: string; user_name: string; phone?: string;
  screening_type: "paid" | "free" | "consultation";
  why_interested?: string; previous_experience?: string; goals?: string;
  preferred_product?: string; preferred_product_label?: string;
  workshop_motivation?: string; workshop_background?: string; workshop_experience?: string;
  preferred_workshop_variant?: string; preferred_workshop_variant_label?: string;
  how_found?: string; street?: string; city?: string; zip?: string;
  billing_name?: string; billing_street?: string; billing_city?: string;
  billing_zip?: string; billing_company?: string; billing_ico?: string;
  profile?: { first_name?: string; last_name?: string; phone?: string; street?: string;
              city?: string; zip?: string; company?: string; ico?: string } | null;
  screening_comgate_ref?: string; product_comgate_ref?: string;
  status: string; screening_paid_at?: string;
  selected_package_id?: string; selected_package_title?: string;
  admin_notes?: string; product_payment_sent_at?: string; created_at: string;
  email_log?: { kind: string; recipient: string; status: string; error?: string | null; created_at: string }[];
};

type AppUser = {
  id: string; first_name?: string; last_name?: string; phone?: string;
  street?: string; city?: string; zip?: string; company?: string; ico?: string;
  role?: string; created_at: string; email?: string | null; has_request: boolean;
  /** false = jen odběratel newsletteru, účet nemá */
  is_account: boolean;
  newsletter: boolean;
  newsletter_unsubscribed?: boolean;
};

type EmailSettings = {
  fromName: string; fromEmail: string;
  smtpHost: string; smtpPort: number; smtpUser: string; smtpPass: string; smtpSecure: boolean;
  registrationSubject: string; registrationBody: string;
  screeningSubject: string; screeningBody: string;
  paymentSubject: string; paymentBody: string;
  consultationSubject: string; consultationBody: string;
  calendlyScreeningUrl: string; calendlyClientUrl: string;
  autoSend: boolean;
  primaryColor: string; logoUrl: string; headerText: string; footerText: string; bgTint: boolean;
};

const EMAIL_DEFAULTS: EmailSettings = {
  fromName: "Iveta Clarke", fromEmail: "",
  smtpHost: "", smtpPort: 587, smtpUser: "", smtpPass: "", smtpSecure: false,
  registrationSubject: "Vítejte, {customerName}!",
  registrationBody: `Dobrý den, {customerName},

děkujeme za vaši registraci. Vaše žádost o vstupní konzultaci s Ivetou Clarke byla úspěšně přijata.

Nyní prosím dokončete platbu vstupní konzultace (2 999 Kč). Po přijetí platby vás Iveta kontaktuje s termínem setkání.

S pozdravem,
Iveta Clarke`,
  screeningSubject: "Přihláška na výcvik — potvrzení",
  screeningBody: `Dobrý den, {customerName},

obdrželi jsme vaši přihlášku na výcvik. Iveta vás brzy kontaktuje s dalšími informacemi.

S pozdravem,
Iveta Clarke`,
  calendlyScreeningUrl: "",
  calendlyClientUrl: "",
  consultationSubject: "Rezervace termínu — Iveta Clarke",
  consultationBody: `Dobrý den, {customerName},

děkujeme za váš zájem o spolupráci s Ivetou Clarke.

Zarezervujte si prosím termín úvodního setkání na odkazu níže. Vyberete si čas, který vám nejlépe vyhovuje.

Těšíme se na setkání s vámi.

S pozdravem,
Iveta Clarke`,
  paymentSubject: "Platební odkaz — {productName}",
  paymentBody: `Dobrý den, {customerName},

Iveta Clarke pro vás připravila platební odkaz:

Forma: {productName}
Cena: {amount}

Zaplaťte prosím zde:
{link}

Po úhradě vám bude zaslána faktura.

S pozdravem,
Iveta Clarke`,
  autoSend: false,
  primaryColor: "#C9A84C", logoUrl: "", headerText: "Iveta Clarke",
  footerText: "Tato zpráva byla vygenerována automaticky.", bgTint: false,
};

function tintColor(hex: string, amount: number): string {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgb(${Math.round(r + (255 - r) * amount)},${Math.round(g + (255 - g) * amount)},${Math.round(b + (255 - b) * amount)})`;
}

// ─── Email Preview ───────────────────────────────────────────────────────────
const NEWSLETTER_SAMPLE = `Dobrý den, {customerName},

tohle je ukázka, jak bude newsletter vypadat. Skutečný text napíšete
v sekci Newsletter — tady se jen kontroluje vzhled, barvy a patička.

S pozdravem
Iveta Clarke`;

function EmailPreview({ s, type = "payment", bodyOverride }: {
  s: EmailSettings; type?: "registration" | "consultation" | "screening" | "payment" | "newsletter";
  /** Text, který se zrovna píše (newsletter se do nastavení neukládá). */
  bodyOverride?: string;
}) {
  const color = s.primaryColor || "#C9A84C";
  const footer = s.footerText || "Tato zpráva byla vygenerována automaticky.";
  const headerLabel = s.headerText || "Iveta Clarke";
  const bgColor = s.bgTint ? tintColor(color, 0.92) : "#f5f5f5";
  const cardBg = s.bgTint ? tintColor(color, 0.97) : "#ffffff";
  const tableBg = s.bgTint ? tintColor(color, 0.93) : "#f9fafb";
  const tableBorder = s.bgTint ? tintColor(color, 0.80) : "#e5e7eb";
  const footerBg = s.bgTint ? tintColor(color, 0.90) : "#f9fafb";

  const rawBody = bodyOverride !== undefined ? bodyOverride
    : type === "registration" ? s.registrationBody
    : type === "consultation" ? s.consultationBody
    : type === "screening" ? s.screeningBody
    : type === "newsletter" ? NEWSLETTER_SAMPLE
    : s.paymentBody;

  const bodyHtml = (rawBody || "")
    .replace(/\{customerName\}/g, "Jana Nováková")
    .replace(/\{productName\}/g, "Krátkodobá spolupráce (3 měsíce)")
    .replace(/\{amount\}/g, "22 990 Kč")
    .replace(/\{link\}/g, "#")
    .replace(/\n/g, "<br>");

  const logoSection = s.logoUrl
    ? `<img src="${s.logoUrl}" alt="${headerLabel}" style="max-height:48px;max-width:240px;object-fit:contain;">`
    : `<span style="color:#fff;font-size:20px;font-weight:700;">${headerLabel}</span>`;

  const paymentBlock = type === "newsletter" ? "" : type === "payment" ? `
          <div style="background:${tableBg};border:1px solid ${tableBorder};border-radius:6px;padding:16px;margin-bottom:20px;">
            <table style="width:100%;font-size:13px;color:#374151;border-collapse:collapse;">
              <tr><td style="padding:3px 0;color:#6b7280;">Forma:</td><td style="padding:3px 0;font-weight:600;text-align:right;">Krátkodobá spolupráce</td></tr>
              <tr><td style="padding:3px 0;color:#6b7280;">Celková částka:</td><td style="padding:3px 0;font-weight:700;font-size:15px;color:${color};text-align:right;">22 990 Kč</td></tr>
            </table>
          </div>
          <div style="text-align:center;margin-bottom:20px;">
            <a href="#" style="display:inline-block;background:${color};color:#fff;text-decoration:none;padding:10px 24px;border-radius:6px;font-weight:600;font-size:13px;">Zaplatit</a>
          </div>` : type === "consultation" ? `
          <div style="text-align:center;margin-bottom:20px;">
            <a href="#" style="display:inline-block;background:${color};color:#fff;text-decoration:none;padding:12px 28px;border-radius:6px;font-weight:600;font-size:14px;">Rezervovat termín →</a>
          </div>` : "";

  const html = `
    <div style="font-family:Arial,sans-serif;background:${bgColor};padding:16px;">
      <div style="max-width:560px;margin:0 auto;background:${cardBg};border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)">
        <div style="background:${color};padding:20px 28px;">${logoSection}</div>
        <div style="padding:28px;">
          <div style="margin:0 0 20px;color:#374151;font-size:13px;line-height:1.8;">${bodyHtml}</div>
          ${paymentBlock}
        </div>
        ${type === "newsletter"
          ? buildNewsletterFooter(color, tableBorder)
          : `<div style="background:${footerBg};border-top:1px solid ${tableBorder};padding:14px 28px;text-align:center;">
          <p style="margin:0;color:#9ca3af;font-size:11px;">${footer}</p>
        </div>`}
      </div>
    </div>`;

  return (
    <div style={{ border: `1px solid ${C.sand}`, borderRadius: 12, overflow: "hidden" }}>
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${C.sand}`, background: C.warm, display: "flex", alignItems: "center", gap: 8 }}>
        <div style={{ display: "flex", gap: 5 }}>
          {["#f87171", "#fbbf24", "#4ade80"].map((c, i) => <div key={i} style={{ width: 10, height: 10, borderRadius: "50%", background: c }} />)}
        </div>
        <span style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif" }}>Náhled e-mailu ({type === "registration" ? "uvítací" : type === "consultation" ? "konzultace" : type === "screening" ? "screening" : type === "newsletter" ? "newsletter" : "platební odkaz"})</span>
      </div>
      <iframe srcDoc={html} style={{ width: "100%", border: 0, height: 500 }} title="Email preview" sandbox="allow-same-origin" />
    </div>
  );
}

// ─── Email Settings Panel ────────────────────────────────────────────────────
function EmailSettingsPanel({ jwt }: { jwt: string }) {
  const [settings, setSettings] = useState<EmailSettings>(EMAIL_DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [testEmail, setTestEmail] = useState("");
  const [testStatus, setTestStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [testError, setTestError] = useState("");
  const [activeTab, setActiveTab] = useState<"registration" | "consultation" | "screening" | "payment" | "design" | "preview" | "smtp">("registration");
  const [previewType, setPreviewType] = useState<"registration" | "consultation" | "screening" | "payment" | "newsletter">("registration");

  useEffect(() => {
    fetch("/api/admin/email-settings", { headers: { Authorization: `Bearer ${jwt}` } })
      .then(r => r.json())
      .then(d => {
        if (d && d.smtp_host !== undefined) {
          setSettings({
            fromName: d.from_name || EMAIL_DEFAULTS.fromName,
            fromEmail: d.from_email || "",
            smtpHost: d.smtp_host || "",
            smtpPort: d.smtp_port || 587,
            smtpUser: d.smtp_user || "",
            smtpPass: d.smtp_pass || "",
            smtpSecure: d.smtp_secure ?? false,
            registrationSubject: d.registration_subject || EMAIL_DEFAULTS.registrationSubject,
            registrationBody: d.registration_body || EMAIL_DEFAULTS.registrationBody,
            screeningSubject: d.screening_subject || EMAIL_DEFAULTS.screeningSubject,
            screeningBody: d.screening_body || EMAIL_DEFAULTS.screeningBody,
            paymentSubject: d.payment_subject || EMAIL_DEFAULTS.paymentSubject,
            paymentBody: d.payment_body || EMAIL_DEFAULTS.paymentBody,
            consultationSubject: d.consultation_subject || EMAIL_DEFAULTS.consultationSubject,
            consultationBody: d.consultation_body || EMAIL_DEFAULTS.consultationBody,
            calendlyScreeningUrl: d.calendly_screening_url || "",
            calendlyClientUrl: d.calendly_client_url || "",
            autoSend: d.auto_send ?? false,
            primaryColor: d.primary_color || "#C9A84C",
            logoUrl: d.logo_url || "",
            headerText: d.header_text || "Iveta Clarke",
            footerText: d.footer_text || "",
            bgTint: d.bg_tint ?? false,
          });
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [jwt]);

  const set = (key: keyof EmailSettings, value: string | number | boolean) =>
    setSettings(s => ({ ...s, [key]: value }));

  const handleSave = async () => {
    setSaving(true); setSaved(false); setSaveError("");
    try {
      const res = await fetch("/api/admin/email-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}` },
        body: JSON.stringify(settings),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setSaveError(d.error || "Chyba při ukládání"); }
      else if (d.calendlySaved === false) {
        setSaveError("Nastavení uloženo, ale odkazy na Calendly ne — v tabulce email_settings chybí sloupce calendly_screening_url a calendly_client_url. Spusťte prosím migraci.");
      }
      else { setSaved(true); setTimeout(() => setSaved(false), 3000); }
    } catch { setSaveError("Síťová chyba"); }
    setSaving(false);
  };

  const handleTest = async () => {
    if (!testEmail) return;
    setTestStatus("sending"); setTestError("");
    try {
      const res = await fetch("/api/admin/email-settings/test", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}` },
        body: JSON.stringify({ toEmail: testEmail }),
      });
      const d = await res.json();
      if (!res.ok) { setTestStatus("error"); setTestError(d.error || "Chyba"); }
      else { setTestStatus("sent"); setTimeout(() => setTestStatus("idle"), 4000); }
    } catch { setTestStatus("error"); setTestError("Síťová chyba"); }
  };

  const TABS = [
    { id: "registration",  label: "Uvítací email" },
    { id: "consultation",  label: "Konzultace — Calendly" },
    { id: "screening",     label: "Screening mail — výcvik" },
    { id: "payment",       label: "Platební odkaz" },
    { id: "design",        label: "Design" },
    { id: "preview",       label: "Náhled" },
    { id: "smtp",          label: "SMTP" },
  ] as const;

  const PRESET_COLORS = [
    { label: "Zlatá (výchozí)", value: "#C9A84C" },
    { label: "Zelená", value: "#4a7c59" },
    { label: "Modrá", value: "#1d4ed8" },
    { label: "Fialová", value: "#7c3aed" },
    { label: "Tmavá", value: "#2C2C3E" },
  ];

  const inp: React.CSSProperties = {
    width: "100%", padding: "9px 12px", borderRadius: 8,
    border: `1px solid ${C.sand}`, background: C.white,
    fontSize: 13, fontFamily: "Georgia, serif", color: C.text,
    outline: "none", boxSizing: "border-box",
  };
  const lbl: React.CSSProperties = {
    fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif",
    letterSpacing: "0.08em", display: "block", marginBottom: 5,
  };

  if (loading) return <div style={{ padding: 40, textAlign: "center", color: C.muted, fontFamily: "Trebuchet MS, sans-serif", fontSize: 13 }}>Načítání…</div>;

  return (
    <div style={{ maxWidth: 760, margin: "0 auto", padding: "24px 32px" }}>
      <div style={{ marginBottom: 28 }}>
        <h2 style={{ fontSize: 22, fontWeight: "normal", margin: "0 0 6px", color: C.dark }}>Nastavení e-mailů</h2>
        <p style={{ fontSize: 13, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", margin: 0 }}>Konfigurace SMTP serveru a šablon e-mailů odesílaných zákazníkům.</p>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", borderBottom: `2px solid ${C.sand}`, marginBottom: 24, gap: 0 }}>
        {TABS.map(t => (
          <button key={t.id} onClick={() => setActiveTab(t.id)} style={{
            padding: "10px 18px", background: "none", border: "none",
            borderBottom: `2px solid ${activeTab === t.id ? C.gold : "transparent"}`,
            marginBottom: -2, cursor: "pointer",
            fontSize: 13, fontFamily: "Trebuchet MS, sans-serif",
            color: activeTab === t.id ? C.gold : C.muted,
            transition: "all 0.15s",
          }}>{t.label}</button>
        ))}
      </div>

      <div style={{ background: C.white, border: `1px solid ${C.sand}`, borderRadius: 16, padding: 24, marginBottom: 20 }}>

        {/* ── SMTP ── */}
        {activeTab === "smtp" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label style={lbl}>JMÉNO ODESÍLATELE</label>
                <input value={settings.fromName} onChange={e => set("fromName", e.target.value)} placeholder="Iveta Clarke" style={inp} />
              </div>
              <div>
                <label style={lbl}>E-MAIL ODESÍLATELE</label>
                <input type="email" value={settings.fromEmail} onChange={e => set("fromEmail", e.target.value)} placeholder="info@ivetaclarke.com" style={inp} />
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 100px", gap: 12 }}>
              <div style={{ gridColumn: "span 2" }}>
                <label style={lbl}>SMTP HOST</label>
                <input value={settings.smtpHost} onChange={e => set("smtpHost", e.target.value)} placeholder="smtp.gmail.com" style={inp} />
              </div>
              <div>
                <label style={lbl}>PORT</label>
                <input type="number" value={settings.smtpPort} onChange={e => set("smtpPort", parseInt(e.target.value) || 587)} style={inp} />
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label style={lbl}>SMTP UŽIVATEL</label>
                <input value={settings.smtpUser} onChange={e => set("smtpUser", e.target.value)} style={inp} />
              </div>
              <div>
                <label style={lbl}>SMTP HESLO</label>
                <div style={{ position: "relative" }}>
                  <input type={showPass ? "text" : "password"} value={settings.smtpPass}
                    onChange={e => set("smtpPass", e.target.value)} placeholder="••••••••"
                    style={{ ...inp, paddingRight: 36 }} />
                  <button type="button" onClick={() => setShowPass(!showPass)}
                    style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: C.muted, fontSize: 14 }}>
                    {showPass ? "🙈" : "👁"}
                  </button>
                </div>
              </div>
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 13, color: C.text, fontFamily: "Trebuchet MS, sans-serif" }}>
              <input type="checkbox" checked={settings.smtpSecure} onChange={e => set("smtpSecure", e.target.checked)} style={{ width: 16, height: 16 }} />
              SSL/TLS (port 465)
            </label>

            {/* Test */}
            <div style={{ paddingTop: 16, borderTop: `1px solid ${C.sand}` }}>
              <label style={lbl}>TESTOVACÍ ODESLÁNÍ</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input type="email" value={testEmail} onChange={e => setTestEmail(e.target.value)}
                  placeholder="test@email.cz" style={{ ...inp, maxWidth: 280 }} />
                <button onClick={handleTest} disabled={testStatus === "sending" || !testEmail}
                  style={{ padding: "9px 18px", borderRadius: 8, border: `1px solid ${testStatus === "sent" ? C.green : C.sand}`, background: testStatus === "sent" ? "rgba(76,175,124,0.1)" : C.cream, color: testStatus === "sent" ? C.green : C.text, fontSize: 12, fontFamily: "Trebuchet MS, sans-serif", cursor: "pointer", whiteSpace: "nowrap" }}>
                  {testStatus === "sending" ? "Odesílám…" : testStatus === "sent" ? "Odesláno ✓" : "Poslat test"}
                </button>
              </div>
              {testStatus === "error" && <div style={{ marginTop: 8, fontSize: 12, color: C.red, fontFamily: "Trebuchet MS, sans-serif" }}>{testError}</div>}
            </div>
          </div>
        )}

        {/* ── Uvítací email ── */}
        {activeTab === "registration" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", padding: "8px 12px", background: C.warm, borderRadius: 8 }}>
              Tokeny: <code style={{ marginLeft: 4 }}>{"{customerName}"}</code>
              {" — odesílá se zákazníkovi automaticky ihned po registraci (před platbou vstupní konzultace)."}
            </div>
            <div>
              <label style={lbl}>PŘEDMĚT</label>
              <input value={settings.registrationSubject} onChange={e => set("registrationSubject", e.target.value)} style={inp} />
            </div>
            <div>
              <label style={lbl}>TEXT E-MAILU</label>
              <textarea value={settings.registrationBody} onChange={e => set("registrationBody", e.target.value)}
                rows={10} style={{ ...inp, resize: "vertical", fontFamily: "monospace", fontSize: 12, lineHeight: 1.6 }} />
            </div>
          </div>
        )}

        {/* ── Konzultace — Calendly ── */}
        {activeTab === "consultation" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", padding: "8px 12px", background: C.warm, borderRadius: 8 }}>
              Tokeny: <code style={{ marginLeft: 4 }}>{"{customerName}"}</code>
              {" — odesílá se automaticky po vyplnění dotazníku o zájem o konzultaci. Mail obsahuje Calendly tlačítko pro rezervaci termínu."}
            </div>
            <div>
              <label style={lbl}>PŘEDMĚT</label>
              <input value={settings.consultationSubject} onChange={e => set("consultationSubject", e.target.value)} style={inp} />
            </div>
            <div>
              <label style={lbl}>TEXT E-MAILU</label>
              <textarea value={settings.consultationBody} onChange={e => set("consultationBody", e.target.value)}
                rows={10} style={{ ...inp, resize: "vertical", fontFamily: "monospace", fontSize: 12, lineHeight: 1.6 }} />
            </div>
            <div>
              <label style={lbl}>CALENDLY ODKAZ — ÚVODNÍ SCREENING (ZDARMA)</label>
              <input value={settings.calendlyScreeningUrl} onChange={e => set("calendlyScreeningUrl", e.target.value)}
                placeholder="https://calendly.com/iveta-clarke/uvodni-screening" style={inp} />
            </div>
            <div style={{ padding: "12px 16px", background: "rgba(201,168,76,0.06)", border: `1px solid rgba(201,168,76,0.25)`, borderRadius: 10, fontSize: 12, color: C.muted, fontFamily: "Trebuchet MS, sans-serif" }}>
              Pod textem mailu se automaticky zobrazí zlaté tlačítko <strong style={{ color: C.text }}>„Rezervovat termín →"</strong> s odkazem vyplněným výše.
              Když pole necháte prázdné, použije se výchozí odkaz <code>calendly.com/iveta-clarke/individual-session</code>.
            </div>
          </div>
        )}

        {/* ── Screening mail (výcvik) ── */}
        {activeTab === "screening" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", padding: "8px 12px", background: C.warm, borderRadius: 8 }}>
              Tokeny: <code style={{ marginLeft: 4 }}>{"{customerName}"}</code>
              {" — odesílá se automaticky ihned po vyplnění přihlášky na výcvik (bez platby)."}
            </div>
            <div>
              <label style={lbl}>PŘEDMĚT</label>
              <input value={settings.screeningSubject} onChange={e => set("screeningSubject", e.target.value)} style={inp} />
            </div>
            <div>
              <label style={lbl}>TEXT E-MAILU</label>
              <textarea value={settings.screeningBody} onChange={e => set("screeningBody", e.target.value)}
                rows={10} style={{ ...inp, resize: "vertical", fontFamily: "monospace", fontSize: 12, lineHeight: 1.6 }} />
            </div>
          </div>
        )}

        {/* ── Platební odkaz ── */}
        {activeTab === "payment" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", padding: "8px 12px", background: C.warm, borderRadius: 8 }}>
              Tokeny: <code>{"{customerName}"}</code> <code>{"{productName}"}</code> <code>{"{amount}"}</code> <code>{"{link}"}</code>
              {" — odesílá se zákazníkovi, když z admin panelu pošlete platební odkaz."}
            </div>
            <div>
              <label style={lbl}>PŘEDMĚT</label>
              <input value={settings.paymentSubject} onChange={e => set("paymentSubject", e.target.value)} style={inp} />
            </div>
            <div>
              <label style={lbl}>TEXT E-MAILU</label>
              <textarea value={settings.paymentBody} onChange={e => set("paymentBody", e.target.value)}
                rows={12} style={{ ...inp, resize: "vertical", fontFamily: "monospace", fontSize: 12, lineHeight: 1.6 }} />
            </div>
            <div>
              <label style={lbl}>CALENDLY ODKAZ — PLATÍCÍ KLIENTI</label>
              <input value={settings.calendlyClientUrl} onChange={e => set("calendlyClientUrl", e.target.value)}
                placeholder="https://calendly.com/iveta-clarke/konzultace" style={inp} />
            </div>
            <div style={{ padding: "12px 16px", background: "rgba(201,168,76,0.06)", border: `1px solid rgba(201,168,76,0.25)`, borderRadius: 10, fontSize: 12, color: C.muted, fontFamily: "Trebuchet MS, sans-serif" }}>
              Vedle tlačítka „Zaplatit" se v mailu zobrazí i <strong style={{ color: C.text }}>„Rezervovat Termín →"</strong> s tímto odkazem — je určený klientům, kteří už platí.
              Prázdné pole znamená výchozí odkaz <code>calendly.com/iveta-clarke/individual-session</code>.
            </div>
          </div>
        )}

        {/* ── Design ── */}
        {activeTab === "design" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div>
              <label style={lbl}>BARVA ZÁHLAVÍ</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
                {PRESET_COLORS.map(pc => (
                  <button key={pc.value} onClick={() => set("primaryColor", pc.value)} title={pc.label}
                    style={{ width: 32, height: 32, borderRadius: "50%", border: `3px solid ${settings.primaryColor === pc.value ? C.dark : "transparent"}`, background: pc.value, cursor: "pointer", outline: "none", transition: "transform 0.1s", transform: settings.primaryColor === pc.value ? "scale(1.15)" : "scale(1)" }} />
                ))}
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <input type="color" value={settings.primaryColor} onChange={e => set("primaryColor", e.target.value)}
                    style={{ width: 32, height: 32, borderRadius: "50%", border: `1px solid ${C.sand}`, cursor: "pointer", padding: 0 }} title="Vlastní barva" />
                  <span style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif" }}>Vlastní</span>
                </div>
              </div>
              <div style={{ marginTop: 8, height: 8, borderRadius: 4, background: settings.primaryColor }} />
            </div>

            <div>
              <label style={lbl}>TEXT V ZÁHLAVÍ</label>
              <input value={settings.headerText} onChange={e => set("headerText", e.target.value)} placeholder="Iveta Clarke" style={inp} />
              <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", marginTop: 4 }}>Zobrazí se v barevné hlavičce. Pokud nevyplníte, použije se "Iveta Clarke".</div>
            </div>

            <div>
              <label style={lbl}>LOGO URL</label>
              <input value={settings.logoUrl} onChange={e => set("logoUrl", e.target.value)} placeholder="https://ivetaclarke.com/logo.png" style={inp} />
              <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", marginTop: 4 }}>Pokud vyplníte, logo nahradí text záhlaví.</div>
              {settings.logoUrl && (
                <div style={{ marginTop: 10, padding: 12, background: settings.primaryColor, borderRadius: 8, display: "inline-block" }}>
                  <img src={settings.logoUrl} alt="Logo" style={{ maxHeight: 48, maxWidth: 200, objectFit: "contain" }} />
                </div>
              )}
            </div>

            <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer", padding: "12px 14px", background: C.warm, borderRadius: 10, border: `1px solid ${C.sand}` }}>
              <input type="checkbox" checked={settings.bgTint} onChange={e => set("bgTint", e.target.checked)} style={{ width: 16, height: 16, marginTop: 2 }} />
              <div>
                <div style={{ fontSize: 13, color: C.dark, fontFamily: "Trebuchet MS, sans-serif", fontWeight: "bold" }}>Barevné pozadí</div>
                <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", marginTop: 3 }}>Celý e-mail dostane jemný odstín zvolené barvy.</div>
              </div>
              {settings.bgTint && (
                <div style={{ marginLeft: "auto", display: "flex", gap: 4 }}>
                  {[0.92, 0.93, 0.97].map((t, i) => (
                    <div key={i} style={{ width: 20, height: 20, borderRadius: 4, background: tintColor(settings.primaryColor, t) }} />
                  ))}
                </div>
              )}
            </label>

            <div>
              <label style={lbl}>TEXT PATIČKY</label>
              <input value={settings.footerText} onChange={e => set("footerText", e.target.value)}
                placeholder="Tato zpráva byla vygenerována automaticky." style={inp} />
            </div>
          </div>
        )}

        {/* ── Náhled ── */}
        {activeTab === "preview" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <label style={{ ...lbl, marginBottom: 0, whiteSpace: "nowrap" }}>NÁHLED E-MAILU</label>
              <select value={previewType} onChange={e => setPreviewType(e.target.value as typeof previewType)}
                style={{ padding: "7px 12px", borderRadius: 8, border: `1px solid ${C.sand}`, background: C.white, fontSize: 13, fontFamily: "Trebuchet MS, sans-serif", color: C.text, outline: "none" }}>
                <option value="registration">Uvítací email (po registraci)</option>
                <option value="consultation">Konzultace — Calendly</option>
                <option value="screening">Screening mail — výcvik</option>
                <option value="payment">Platební odkaz</option>
                <option value="newsletter">Newsletter</option>
              </select>
            </div>
            <EmailPreview s={settings} type={previewType} />
          </div>
        )}
      </div>

      {saveError && <div style={{ marginBottom: 12, padding: "10px 14px", borderRadius: 9, fontSize: 13, fontFamily: "Trebuchet MS, sans-serif", background: "rgba(200,80,80,0.08)", color: C.red, border: `1px solid rgba(200,80,80,0.3)` }}>{saveError}</div>}

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button onClick={handleSave} disabled={saving}
          style={{ padding: "12px 28px", borderRadius: 12, background: saved ? C.green : `linear-gradient(135deg, ${C.gold}, ${C.goldLight})`, border: "none", color: saved ? C.white : C.darker, fontSize: 13, fontFamily: "Trebuchet MS, sans-serif", fontWeight: "bold", letterSpacing: "0.06em", cursor: saving ? "wait" : "pointer", opacity: saving ? 0.7 : 1 }}>
          {saving ? "Ukládám…" : saved ? "Uloženo ✓" : "Uložit nastavení"}
        </button>
      </div>
    </div>
  );
}

// ─── Main Admin Page ─────────────────────────────────────────────────────────
export default function AdminPage() {
  const [jwt, setJwt] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [accessError, setAccessError] = useState("");
  const [requests, setRequests] = useState<ScreeningRequest[]>([]);
  const [selected, setSelected] = useState<ScreeningRequest | null>(null);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [sendMsg, setSendMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [selectedPkg, setSelectedPkg] = useState("");
  const [adminNotes, setAdminNotes] = useState("");
  const [billing, setBilling] = useState({ name: "", street: "", city: "", zip: "", company: "", ico: "" });
  const [savingBilling, setSavingBilling] = useState(false);
  const [billingMsg, setBillingMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [invoices, setInvoices] = useState<{ url: string; label: string }[]>([]);
  const [invoicesLoading, setInvoicesLoading] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);

  const parseNotes = (raw?: string): { text: string; created_at: string }[] => {
    if (!raw) return [];
    try { return JSON.parse(raw); } catch { return raw ? [{ text: raw, created_at: "" }] : []; }
  };
  const [section, setSection] = useState<AdminSection>("requests");
  const [navOpen, setNavOpen] = useState(false);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [messages, setMessages] = useState<{ id: string; name: string; email: string; message: string; created_at: string; read: boolean }[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) {
        setAccessError("Nejste přihlášeni. Přihlaste se nejprve na hlavní stránce.");
        setIsAdmin(false); setLoading(false); return;
      }
      const token = session.access_token;
      setJwt(token);
      try {
        const res = await fetch("/api/admin/screening", { headers: { Authorization: `Bearer ${token}` } });
        const text = await res.text();
        let data: { requests?: ScreeningRequest[]; error?: string } = {};
        try { data = JSON.parse(text); } catch { /**/ }

        if (res.status === 403) {
          setAccessError(`Přístup odepřen (403).\nEmail: ${session.user.email}\nID: ${session.user.id}\nReason: ${data.error ?? "—"}\n\nUjistěte se, že v tabulce profiles máte role='admin' pro toto user ID.`);
          setIsAdmin(false); setLoading(false); return;
        }
        if (!res.ok) {
          setAccessError(`Chyba serveru (${res.status}).\nResponse: ${text.slice(0, 300)}`);
          setIsAdmin(false); setLoading(false); return;
        }
        setIsAdmin(true);
        setRequests(data.requests ?? []);
        // Load messages
        fetch("/api/admin/messages", { headers: { Authorization: `Bearer ${token}` } })
          .then(r => r.json()).then(d => setMessages(d.messages ?? [])).catch(() => {});
      } catch (e) {
        setAccessError(`Síťová chyba: ${e}`);
        setIsAdmin(false);
      }
      setLoading(false);
    });
  }, []);

  const reload = useCallback(async () => {
    if (!jwt) return;
    const res = await fetch("/api/admin/screening", { headers: { Authorization: `Bearer ${jwt}` } });
    if (res.ok) { const d = await res.json(); setRequests(d.requests ?? []); }
  }, [jwt]);

  const loadUsers = useCallback(async () => {
    if (!jwt) return;
    setUsersLoading(true);
    const res = await fetch("/api/admin/users", { headers: { Authorization: `Bearer ${jwt}` } });
    if (res.ok) { const d = await res.json(); setUsers(d.users ?? []); }
    setUsersLoading(false);
  }, [jwt]);

  useEffect(() => { if (section === "users" || filter === "no_form") void loadUsers(); }, [section, filter, loadUsers]);

  const [openingUser, setOpeningUser] = useState<string | null>(null);

  // Otevře kartu zákazníka z přehledu účtů. Kdo dotazník nevyplnil, kartu
  // zatím nemá — tak ji založíme, aby šlo použít stejnou administraci.
  const openUserCard = async (u: AppUser) => {
    if (!jwt) return;
    setOpeningUser(u.id);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}` },
        body: JSON.stringify({ userId: u.id }),
      });
      const d = await res.json();
      if (!d.ok) { alert(d.error ?? "Kartu se nepodařilo otevřít."); return; }

      const listRes = await fetch("/api/admin/screening", { headers: { Authorization: `Bearer ${jwt}` } });
      const listData = await listRes.json();
      const rows: ScreeningRequest[] = listData.requests ?? [];
      setRequests(rows);

      const row = rows.find(r => r.id === d.id);
      setSection("requests");
      setFilter("all");
      if (row) openDetail(row);
    } finally {
      setOpeningUser(null);
    }
  };

  const loadMessages = useCallback(async () => {
    if (!jwt) return;
    setMessagesLoading(true);
    const res = await fetch("/api/admin/messages", { headers: { Authorization: `Bearer ${jwt}` } });
    if (res.ok) { const d = await res.json(); setMessages(d.messages ?? []); }
    setMessagesLoading(false);
  }, [jwt]);

  // Předvyplní fakturační údaje: nejdřív už uložené billing_*, jinak to,
  // co zákazník zadal při registraci, případně jeho profil.
  const billingFrom = (r: ScreeningRequest) => ({
    name: r.billing_name || r.user_name || [r.profile?.first_name, r.profile?.last_name].filter(Boolean).join(" "),
    street: r.billing_street || r.street || r.profile?.street || "",
    city: r.billing_city || r.city || r.profile?.city || "",
    zip: r.billing_zip || r.zip || r.profile?.zip || "",
    company: r.billing_company || r.profile?.company || "",
    ico: r.billing_ico || r.profile?.ico || "",
  });

  const openDetail = (r: ScreeningRequest) => {
    setSelected(r); setAdminNotes(r.admin_notes ?? ""); setSelectedPkg(""); setSendMsg(null);
    setBilling(billingFrom(r)); setBillingMsg(null);
    void loadInvoices(r);
  };

  // Faktury vystavuje fakturační aplikace. refId platby = id PaymentRequestu,
  // podle něj se u ní doptáme, jestli už k platbě faktura existuje.
  const loadInvoices = async (r: ScreeningRequest) => {
    setInvoices([]);
    const refs = [
      { ref: r.product_comgate_ref, label: r.selected_package_title || "Produkt" },
      { ref: r.screening_comgate_ref, label: "Vstupní konzultace" },
    ].filter(x => !!x.ref) as { ref: string; label: string }[];

    if (!refs.length) return;
    setInvoicesLoading(true);
    const found: { url: string; label: string }[] = [];
    await Promise.all(refs.map(async ({ ref, label }) => {
      try {
        const res = await fetch(`${FAKTURA_URL}/api/public/payment-status?id=${encodeURIComponent(ref)}`);
        if (!res.ok) return;
        const d = await res.json();
        if (d.invoiceUrl) found.push({ url: d.invoiceUrl, label });
      } catch { /* fakturační appka nedostupná – odkaz se prostě nenabídne */ }
    }));
    setInvoices(found);
    setInvoicesLoading(false);
  };

  const handleSaveBilling = async () => {
    if (!selected || !jwt) return;
    setSavingBilling(true); setBillingMsg(null);
    const res = await fetch("/api/admin/screening", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}` },
      body: JSON.stringify({ id: selected.id, billing }),
    });
    const data = await res.json();
    setSavingBilling(false);
    if (data.ok) {
      setBillingMsg({ ok: true, text: "Fakturační údaje uloženy. Použijí se na faktuře." });
      setSelected(prev => prev ? {
        ...prev,
        billing_name: billing.name, billing_street: billing.street, billing_city: billing.city,
        billing_zip: billing.zip, billing_company: billing.company, billing_ico: billing.ico,
      } : null);
      await reload();
    } else {
      setBillingMsg({ ok: false, text: data.error ?? "Uložení se nezdařilo." });
    }
  };

  const handleSendPayment = async () => {
    if (!selected || !selectedPkg || !jwt) return;
    setSending(true); setSendMsg(null);
    const res = await fetch("/api/admin/send-payment", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}` },
      body: JSON.stringify({ screeningRequestId: selected.id, packageId: selectedPkg }),
    });
    const data = await res.json();
    setSending(false);
    if (data.ok) {
      // Odkaz vznikl, ale e-mail mohl selhat – to se nesmí tvářit jako úspěch.
      setSendMsg(
        data.emailSent === false
          ? { ok: false, text: `Platební odkaz se vytvořil, ale e-mail se nepodařilo odeslat: ${data.emailError ?? "neznámá chyba"}. Odkaz můžete zákazníkovi poslat ručně: ${data.paymentLink}` }
          : { ok: true, text: "Platební odkaz byl odeslán zákazníkovi e-mailem." }
      );
      await reload(); setSelected(prev => prev ? { ...prev, status: "payment_sent" } : null);
    } else {
      setSendMsg({ ok: false, text: data.error ?? "Nastala chyba." });
    }
  };

  const handleMarkDone = async (status: string) => {
    if (!selected || !jwt) return;
    await fetch("/api/admin/screening", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}` },
      body: JSON.stringify({ id: selected.id, status }),
    });
    setSelected(prev => prev ? { ...prev, status } : null);
    await reload();
  };

  const handleDeleteUser = async () => {
    if (!selected || !jwt) return;
    if (!confirm(`Smazat uživatele ${selected.user_email} a všechna jeho data? Tato akce je nevratná.`)) return;
    const res = await fetch("/api/admin/delete-user", {
      method: "DELETE",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}` },
      body: JSON.stringify({ userId: selected.user_id }),
    });
    const data = await res.json();
    if (data.ok) {
      setSelected(null);
      await reload();
    } else {
      alert(`Chyba: ${data.error}`);
    }
  };

  const handleSaveNotes = async () => {
    if (!selected || !jwt || !adminNotes.trim()) return;
    setSavingNotes(true);
    const res = await fetch("/api/admin/screening", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}` },
      body: JSON.stringify({ id: selected.id, new_note: adminNotes.trim() }),
    });
    const data = await res.json();
    setSavingNotes(false);
    if (data.ok) {
      // Prepend new note locally so UI updates without reload
      const newEntry = JSON.stringify([{ text: adminNotes.trim(), created_at: new Date().toISOString() }, ...parseNotes(selected.admin_notes)]);
      setSelected(prev => prev ? { ...prev, admin_notes: newEntry } : null);
      setAdminNotes("");
    }
    await reload();
  };

  const unreadCount = messages.filter(m => !m.read).length;
  const sectionSummary =
    section === "requests" ? `${requests.length} žádostí celkem`
    : section === "episodes" ? "Videa a podcast"
    : section === "newsletter" ? "Hromadný e-mail"
    : section === "users" ? `${users.length} lidí celkem`
    : section === "messages" ? `${messages.length} zpráv celkem`
    : "SMTP & šablony";

  const filtered = filter === "all" ? requests : requests.filter(r => r.status === filter);

  const inputStyle: React.CSSProperties = {
    width: "100%", padding: "9px 12px", borderRadius: 8,
    border: `1px solid ${C.sand}`, background: C.cream,
    fontSize: 13, fontFamily: "Georgia, serif", color: C.text,
    outline: "none", boxSizing: "border-box",
  };

  if (loading) return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: C.cream }}>
      <div style={{ fontSize: 14, color: C.muted, fontFamily: "Trebuchet MS, sans-serif" }}>Načítání…</div>
    </div>
  );

  if (isAdmin === false) return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: C.cream, flexDirection: "column", gap: 16, padding: 24 }}>
      <div style={{ fontSize: 18, color: C.dark }}>Přístup odepřen</div>
      {accessError && (
        <div style={{ maxWidth: 480, padding: "14px 18px", background: "rgba(200,80,80,0.07)", borderRadius: 12, border: "1px solid rgba(200,80,80,0.25)", fontSize: 13, color: C.red, fontFamily: "Trebuchet MS, sans-serif", lineHeight: 1.6, textAlign: "center", whiteSpace: "pre-line" }}>
          {accessError}
        </div>
      )}
      <a href="/" style={{ fontSize: 13, color: C.gold, fontFamily: "Trebuchet MS, sans-serif" }}>← Zpět na web</a>
    </div>
  );

  return (
    <div style={{ fontFamily: "Georgia, serif", background: C.cream, minHeight: "100vh", color: C.text }}>
      {/* Nav */}
      <nav style={{ borderBottom: `1px solid ${C.sand}`, padding: isMobile ? "0 16px" : "0 32px", height: 54, display: "flex", alignItems: "center", justifyContent: "space-between", background: C.cream, position: "sticky", top: 0, zIndex: 100 }}>
        {isMobile ? (
          <>
            {/* Na mobilu se celá nabídka nevejde – otevírá se přes hamburger */}
            <button onClick={() => setNavOpen(o => !o)} aria-label="Nabídka" aria-expanded={navOpen}
              style={{ display: "flex", alignItems: "center", gap: 10, background: "none", border: "none", cursor: "pointer", padding: "6px 0" }}>
              <span style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {[0, 1, 2].map(i => (
                  <span key={i} style={{
                    width: 18, height: 2, borderRadius: 2, background: C.dark,
                    transition: "transform 0.2s, opacity 0.2s",
                    transform: navOpen ? (i === 0 ? "rotate(45deg) translate(4px, 4px)" : i === 2 ? "rotate(-45deg) translate(4px, -4px)" : "none") : "none",
                    opacity: navOpen && i === 1 ? 0 : 1,
                  }} />
                ))}
              </span>
              <span style={{ fontSize: 14, fontFamily: "Trebuchet MS, sans-serif", color: C.dark }}>{SECTION_LABELS[section]}</span>
            </button>
            <a href="/" style={{ fontSize: 12, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", textDecoration: "none" }}>← Web</a>
          </>
        ) : (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <a href="/" style={{ fontSize: 13, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", textDecoration: "none" }}>← Web</a>
              <div style={{ width: 1, height: 16, background: C.sand }} />
              {SECTIONS.map(s => (
                <button key={s} onClick={() => { setSection(s); setSelected(null); if (s === "messages") loadMessages(); }}
                  style={{ background: "none", border: "none", cursor: "pointer", padding: "4px 0", fontSize: 13, fontFamily: "Trebuchet MS, sans-serif", color: section === s ? C.dark : C.muted, borderBottom: `2px solid ${section === s ? C.gold : "transparent"}`, transition: "all 0.15s", display: "flex", alignItems: "center", gap: 6 }}>
                  {s === "messages" ? (
                    <>Zprávy z webu{unreadCount > 0 && <span style={{ background: C.gold, color: C.darker, borderRadius: 10, padding: "1px 7px", fontSize: 10, fontWeight: "bold" }}>{unreadCount}</span>}</>
                  ) : SECTION_LABELS[s]}
                </button>
              ))}
            </div>
            <div style={{ fontSize: 11, color: C.gold, fontFamily: "Trebuchet MS, sans-serif" }}>{sectionSummary}</div>
          </>
        )}
      </nav>

      {/* Rozbalená nabídka na mobilu */}
      {isMobile && navOpen && (
        <div style={{ position: "sticky", top: 54, zIndex: 99, background: C.cream, borderBottom: `1px solid ${C.sand}`, boxShadow: "0 8px 24px rgba(44,44,62,0.08)" }}>
          {SECTIONS.map(s => (
            <button key={s}
              onClick={() => { setSection(s); setSelected(null); setNavOpen(false); if (s === "messages") loadMessages(); }}
              style={{
                display: "flex", alignItems: "center", gap: 8, width: "100%", textAlign: "left",
                padding: "14px 16px", border: "none", cursor: "pointer",
                borderBottom: `1px solid ${C.sand}`,
                background: section === s ? C.warm : "transparent",
                color: section === s ? C.gold : C.text,
                fontSize: 14, fontFamily: "Trebuchet MS, sans-serif",
                fontWeight: section === s ? "bold" : "normal",
              }}>
              {SECTION_LABELS[s]}
              {s === "messages" && unreadCount > 0 && (
                <span style={{ background: C.gold, color: C.darker, borderRadius: 10, padding: "1px 7px", fontSize: 10, fontWeight: "bold" }}>{unreadCount}</span>
              )}
            </button>
          ))}
          <div style={{ padding: "10px 16px", fontSize: 11, color: C.gold, fontFamily: "Trebuchet MS, sans-serif" }}>{sectionSummary}</div>
        </div>
      )}

      {/* Email settings section */}
      {section === "emails" && jwt && <EmailSettingsPanel jwt={jwt} />}

      {section === "episodes" && jwt && <EpisodesPanel jwt={jwt} />}

      {section === "newsletter" && jwt && <NewsletterPanel jwt={jwt} />}

      {/* Users section — účty založené na webu */}
      {section === "users" && (
        <div style={{ maxWidth: 1000, margin: "0 auto", padding: "32px 24px" }}>
          <div style={{ marginBottom: 24 }}>
            <h2 style={{ fontSize: 22, fontWeight: "normal", margin: "0 0 6px", color: C.dark }}>Registrované účty</h2>
            <p style={{ fontSize: 13, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", margin: 0 }}>
              Všichni, které na webu evidujeme — účty i lidé, kteří nechali jen e-mail na newsletter. U účtů otevřete kliknutím kartu zákazníka; komu zatím chybí, tomu se založí.
            </p>
          </div>

          {usersLoading ? (
            <div style={{ padding: "32px 0", textAlign: "center", color: C.muted, fontSize: 13, fontFamily: "Trebuchet MS, sans-serif" }}>Načítám…</div>
          ) : users.length === 0 ? (
            <div style={{ padding: "32px 0", textAlign: "center", color: C.muted, fontSize: 13, fontFamily: "Trebuchet MS, sans-serif" }}>Žádné účty</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {users.map(u => {
                const name = [u.first_name, u.last_name].filter(Boolean).join(" ") || "(bez jména)";
                const addr = [u.street, [u.zip, u.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
                return (
                  <div key={u.id}
                    onClick={() => { if (u.is_account) void openUserCard(u); }}
                    style={{ background: C.white, borderRadius: 12, padding: "14px 16px", border: `1px solid ${C.sand}`, boxShadow: "0 2px 8px rgba(44,44,62,0.04)", cursor: u.is_account ? "pointer" : "default", opacity: openingUser === u.id ? 0.6 : 1, transition: "opacity 0.15s" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 15, color: C.dark, marginBottom: 2 }}>
                          {name}
                          {u.role === "admin" && (
                            <span style={{ marginLeft: 8, fontSize: 10, fontFamily: "Trebuchet MS, sans-serif", color: C.gold, border: `1px solid ${C.gold}`, borderRadius: 10, padding: "1px 7px" }}>admin</span>
                          )}
                        </div>
                        <div style={{ fontSize: 12, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", wordBreak: "break-all" }}>
                          {u.email ?? "e-mail neznámý"}
                          {u.phone && <> · <a href={`tel:${u.phone}`} style={{ color: C.gold, textDecoration: "none" }}>{u.phone}</a></>}
                        </div>
                        {(addr || u.company) && (
                          <div style={{ fontSize: 12, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", marginTop: 3 }}>
                            {addr}{u.company ? `${addr ? " · " : ""}${u.company}${u.ico ? ` (IČO ${u.ico})` : ""}` : ""}
                          </div>
                        )}
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4, flexShrink: 0 }}>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                          {u.is_account && (
                            <div style={{ fontSize: 10, fontFamily: "Trebuchet MS, sans-serif", padding: "2px 8px", borderRadius: 10, whiteSpace: "nowrap",
                              background: u.has_request ? "rgba(76,175,124,0.12)" : "rgba(201,168,76,0.14)",
                              color: u.has_request ? C.green : C.gold, fontWeight: "bold" }}>
                              {u.has_request ? "Vyplnil dotazník" : "Bez dotazníku"}
                            </div>
                          )}
                          {u.newsletter && (
                            <div style={{ fontSize: 10, fontFamily: "Trebuchet MS, sans-serif", padding: "2px 8px", borderRadius: 10, whiteSpace: "nowrap", background: "rgba(44,44,62,0.08)", color: C.dark, fontWeight: "bold" }}>
                              newsletter
                            </div>
                          )}
                          {u.newsletter_unsubscribed && (
                            <div style={{ fontSize: 10, fontFamily: "Trebuchet MS, sans-serif", padding: "2px 8px", borderRadius: 10, whiteSpace: "nowrap", background: "rgba(200,80,80,0.08)", color: C.red }}>
                              odhlášen
                            </div>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif" }}>
                          {formatNoteDate(u.created_at)}
                        </div>
                        <div style={{ fontSize: 11, color: u.is_account ? C.gold : C.muted, fontFamily: "Trebuchet MS, sans-serif", whiteSpace: "nowrap" }}>
                          {!u.is_account ? "Jen e-mail, bez účtu"
                            : openingUser === u.id ? "Otevírám…" : "Otevřít kartu →"}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Messages section */}
      {section === "messages" && (
        <div style={{ maxWidth: 860, margin: "0 auto", padding: "32px 24px" }}>
          <div style={{ marginBottom: 24 }}>
            <h2 style={{ fontSize: 22, fontWeight: "normal", margin: "0 0 6px", color: C.dark }}>Zprávy z webu</h2>
            <p style={{ fontSize: 13, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", margin: 0 }}>Zprávy z kontaktního formuláře na ivetaclarke.com.</p>
          </div>
          {messagesLoading ? (
            <div style={{ textAlign: "center", padding: 40, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", fontSize: 13 }}>Načítám…</div>
          ) : messages.length === 0 ? (
            <div style={{ textAlign: "center", padding: 60, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", fontSize: 13 }}>Žádné zprávy zatím.</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {messages.map(msg => (
                <div key={msg.id} style={{ background: C.white, border: `1px solid ${msg.read ? C.sand : C.gold}`, borderRadius: 16, padding: 24, boxShadow: msg.read ? "none" : "0 2px 12px rgba(201,168,76,0.1)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                    <div>
                      <div style={{ fontSize: 15, color: C.dark, marginBottom: 2 }}>{msg.name}</div>
                      <a href={`mailto:${msg.email}`} style={{ fontSize: 12, color: C.gold, fontFamily: "Trebuchet MS, sans-serif", textDecoration: "none" }}>{msg.email}</a>
                    </div>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      {!msg.read && <span style={{ fontSize: 9, background: "rgba(201,168,76,0.2)", color: C.gold, padding: "3px 10px", borderRadius: 10, fontFamily: "Trebuchet MS, sans-serif", border: `1px solid rgba(201,168,76,0.3)` }}>NOVÁ</span>}
                      <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif" }}>
                        {new Date(msg.created_at).toLocaleDateString("cs-CZ", { day: "2-digit", month: "2-digit", year: "numeric" })} {new Date(msg.created_at).toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" })}
                      </div>
                    </div>
                  </div>
                  <div style={{ fontSize: 14, color: C.text, lineHeight: 1.7, whiteSpace: "pre-wrap", marginBottom: 16 }}>{msg.message}</div>
                  <div style={{ display: "flex", gap: 8 }}>
                    {!msg.read && (
                      <button onClick={async () => {
                        if (!jwt) return;
                        await fetch("/api/admin/messages", { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}` }, body: JSON.stringify({ id: msg.id, read: true }) });
                        setMessages(prev => prev.map(m => m.id === msg.id ? { ...m, read: true } : m));
                      }} style={{ padding: "6px 14px", borderRadius: 20, border: `1px solid ${C.sand}`, background: "transparent", color: C.muted, fontSize: 11, fontFamily: "Trebuchet MS, sans-serif", cursor: "pointer" }}>
                        Označit jako přečtené
                      </button>
                    )}
                    <button onClick={async () => {
                      if (!jwt) return;
                      await fetch("/api/admin/messages/forward", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}` }, body: JSON.stringify({ id: msg.id }) });
                      alert("Zpráva přeposlána na iveta@ivetaclarke.com");
                    }} style={{ padding: "6px 14px", borderRadius: 20, border: `1px solid ${C.gold}`, background: "transparent", color: C.gold, fontSize: 11, fontFamily: "Trebuchet MS, sans-serif", cursor: "pointer" }}>
                      Přeposlat →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Screening requests section */}
      {section === "requests" && (
        <div style={{ display: "flex", maxWidth: 1300, margin: "0 auto", minHeight: "calc(100vh - 54px)" }}>
          {/* Left: list — hidden on mobile when detail is open */}
          <div style={{ width: isMobile ? "100%" : (selected ? 380 : "100%"), flexShrink: 0, borderRight: !isMobile && selected ? `1px solid ${C.sand}` : "none", padding: "24px 20px", display: isMobile && selected ? "none" : "block" }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 20 }}>
              {[
                { key: "all", label: "Vše" },
                { key: "pending", label: "Nová registrace" },
                { key: "payment_sent", label: "Odkaz odeslán" },
                { key: "completed", label: "Zaplaceno" },
                { key: "cancelled", label: "Zrušeno" },
                { key: "no_form", label: "Bez dotazníku" },
              ].map(f => (
                <button key={f.key} onClick={() => setFilter(f.key)} style={{
                  padding: "5px 12px", borderRadius: 16, fontSize: 11,
                  fontFamily: "Trebuchet MS, sans-serif",
                  background: filter === f.key ? C.gold : "transparent",
                  border: `1px solid ${filter === f.key ? C.gold : C.sand}`,
                  color: filter === f.key ? C.darker : C.muted,
                  cursor: "pointer",
                }}>{f.label}</button>
              ))}
            </div>

            {filter === "no_form" ? (
              // Účty bez vyplněného dotazníku – ty v screening_requests zatím nejsou.
              usersLoading ? (
                <div style={{ padding: "32px 0", textAlign: "center", color: C.muted, fontSize: 13, fontFamily: "Trebuchet MS, sans-serif" }}>Načítám…</div>
              ) : users.filter(u => !u.has_request).length === 0 ? (
                <div style={{ padding: "32px 0", textAlign: "center", color: C.muted, fontSize: 13, fontFamily: "Trebuchet MS, sans-serif" }}>Všichni registrovaní dotazník vyplnili</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ fontSize: 12, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", lineHeight: 1.6, marginBottom: 4 }}>
                    Účty založené na webu, ke kterým zatím není dotazník. Kliknutím se jim založí karta zákazníka.
                  </div>
                  {users.filter(u => !u.has_request).map(u => (
                    <div key={u.id} onClick={() => void openUserCard(u)} style={{
                      padding: "14px 16px", borderRadius: 12, cursor: "pointer",
                      background: C.white, border: `1px solid ${C.sand}`,
                      boxShadow: "0 2px 8px rgba(44,44,62,0.04)",
                      opacity: openingUser === u.id ? 0.6 : 1, transition: "opacity 0.15s",
                    }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 14, color: C.dark, marginBottom: 2 }}>
                            {[u.first_name, u.last_name].filter(Boolean).join(" ") || "(bez jména)"}
                          </div>
                          <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", wordBreak: "break-all" }}>{u.email ?? "e-mail neznámý"}</div>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4, flexShrink: 0 }}>
                          <div style={{ fontSize: 10, fontFamily: "Trebuchet MS, sans-serif", padding: "2px 8px", borderRadius: 10, background: "rgba(201,168,76,0.14)", color: C.gold, fontWeight: "bold", whiteSpace: "nowrap" }}>Bez dotazníku</div>
                          <div style={{ fontSize: 10, color: C.gold, fontFamily: "Trebuchet MS, sans-serif", whiteSpace: "nowrap" }}>
                            {openingUser === u.id ? "Otevírám…" : "Otevřít kartu →"}
                          </div>
                        </div>
                      </div>
                      <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", marginTop: 6 }}>
                        {formatNoteDate(u.created_at)}
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : filtered.length === 0 ? (
              <div style={{ padding: "32px 0", textAlign: "center", color: C.muted, fontSize: 13, fontFamily: "Trebuchet MS, sans-serif" }}>Žádné žádosti</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {filtered.map(r => {
                  const st = statusOf(r);
                  const isActive = selected?.id === r.id;
                  return (
                    <div key={r.id} onClick={() => openDetail(r)} style={{
                      padding: "14px 16px", borderRadius: 12, cursor: "pointer",
                      background: isActive ? C.warm : C.white,
                      border: `1px solid ${C.sand}`,
                      boxShadow: isActive ? "none" : "0 2px 8px rgba(44,44,62,0.04)",
                      transition: "all 0.15s",
                    }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                        <div>
                          <div style={{ fontSize: 14, color: C.dark, marginBottom: 2 }}>{r.user_name}</div>
                          <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif" }}>{r.user_email}</div>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                          <div style={{ fontSize: 10, fontFamily: "Trebuchet MS, sans-serif", padding: "2px 8px", borderRadius: 10, background: `${st.color}18`, color: st.color, fontWeight: "bold", whiteSpace: "nowrap" }}>{st.label}</div>
                          <div style={{ fontSize: 10, color: C.muted, fontFamily: "Trebuchet MS, sans-serif" }}>{isAccountOnly(r) ? "Registrace" : r.screening_type === "free" ? "Výcvik (zdarma)" : r.screening_type === "consultation" ? "Vstupní konzultace" : "Placený screening"}</div>
                        </div>
                      </div>
                      <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", marginTop: 6 }}>
                        {new Date(r.created_at).toLocaleDateString("cs-CZ")}
                        {r.preferred_product_label && ` · ${r.preferred_product_label}`}
                        {r.preferred_workshop_variant_label && ` · ${r.preferred_workshop_variant_label}`}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: detail */}
          {selected && (
            <div style={{ flex: 1, padding: isMobile ? "16px" : "28px 32px", overflowY: "auto", width: isMobile ? "100%" : undefined }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  {isMobile && (
                    <button onClick={() => setSelected(null)} style={{ background: "none", border: "none", cursor: "pointer", color: C.gold, fontSize: 13, fontFamily: "Trebuchet MS, sans-serif", padding: "0 0 10px", display: "flex", alignItems: "center", gap: 4 }}>
                      ← Zpět na seznam
                    </button>
                  )}
                  <h2 style={{ fontSize: isMobile ? 18 : 22, fontWeight: "normal", margin: "0 0 4px", wordBreak: "break-word" }}>{selected.user_name}</h2>
                  <div style={{ fontSize: 12, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", wordBreak: "break-all" }}>
                    {selected.user_email}
                    {selected.phone && (
                      <>
                        {" · "}
                        {isMobile
                          ? <a href={`tel:${selected.phone}`} style={{ color: C.gold, textDecoration: "none" }}>{selected.phone}</a>
                          : selected.phone
                        }
                      </>
                    )}
                    {!selected.phone && " · —"}
                  </div>
                </div>
                {!isMobile && (
                  <button onClick={() => setSelected(null)} style={{ background: "none", border: `1px solid ${C.sand}`, borderRadius: 20, padding: "5px 12px", fontSize: 12, fontFamily: "Trebuchet MS, sans-serif", color: C.muted, cursor: "pointer", flexShrink: 0, marginLeft: 12 }}>Zavřít</button>
                )}
              </div>

              {(() => {
                const st = statusOf(selected);
                return (
                  <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 24 }}>
                    <div style={{ fontSize: 12, fontFamily: "Trebuchet MS, sans-serif", padding: "4px 12px", borderRadius: 12, background: `${st.color}18`, color: st.color, fontWeight: "bold" }}>{st.label}</div>
                    <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif" }}>
                      {isAccountOnly(selected) ? "Registrace účtu — bez dotazníku"
                        : selected.screening_type === "free" ? "Výcvik — screening ZDARMA"
                        : selected.screening_type === "consultation" ? "Vstupní konzultace 30 min — ZDARMA (Calendly)"
                        : "Konzultace/koučink — screening 2 999 Kč"}
                    </div>
                  </div>
                );
              })()}

              {/* Questionnaire */}
              <div style={{ background: C.white, borderRadius: 16, padding: 24, border: `1px solid ${C.sand}`, marginBottom: 20 }}>
                <div style={{ fontSize: 11, color: C.gold, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.15em", marginBottom: 16 }}>DOTAZNÍK</div>
                {!selected.why_interested && !selected.previous_experience && !selected.goals
                  && !selected.workshop_motivation && !selected.preferred_product_label ? (
                  <div style={{ fontSize: 13, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", lineHeight: 1.7 }}>
                    Zákazník dotazník nevyplnil — má jen založený účet. Fakturační údaje níže jsou z jeho registrace a platební odkaz mu lze poslat normálně.
                  </div>
                ) : selected.screening_type === "paid" || selected.screening_type === "consultation" ? (
                  <>
                    <QA label="Zájem o produkt" value={selected.preferred_product_label} />
                    <QA label="Proč vás zajímá koučink?" value={selected.why_interested} />
                    <QA label="Zkušenosti s koučinkem/terapií" value={selected.previous_experience} />
                    <QA label="Co chce zákazník řešit" value={selected.goals} />
                    <QA
                      label="Jak se o Ivetě dozvěděl/a"
                      value={selected.how_found ? (HOW_FOUND_LABELS[selected.how_found] ?? selected.how_found) : undefined}
                    />
                  </>
                ) : (
                  <>
                    <QA label="Varianta výcviku" value={selected.preferred_workshop_variant_label} />
                    <QA label="Proč zájem o výcvik?" value={selected.workshop_motivation} />
                    <QA label="Zkušenosti s koučinkem" value={selected.workshop_background} />
                    <QA label="Délka praxe" value={selected.workshop_experience} />
                  </>
                )}
              </div>

              {/* Vystavené faktury (z fakturační aplikace) */}
              {(invoicesLoading || invoices.length > 0) && (
                <div style={{ background: C.white, borderRadius: 16, padding: 24, border: `1px solid ${C.sand}`, marginBottom: 20 }}>
                  <div style={{ fontSize: 11, color: C.gold, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.15em", marginBottom: 14 }}>FAKTURA</div>
                  {invoicesLoading ? (
                    <div style={{ fontSize: 13, color: C.muted, fontFamily: "Trebuchet MS, sans-serif" }}>Načítám…</div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {invoices.map(inv => (
                        <a key={inv.url} href={inv.url} target="_blank" rel="noopener noreferrer"
                          style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", borderRadius: 12, border: `1px solid ${C.sand}`, background: C.cream, textDecoration: "none", color: C.text, fontSize: 13 }}>
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={C.gold} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
                            <line x1="8" y1="13" x2="16" y2="13" /><line x1="8" y1="17" x2="13" y2="17" />
                          </svg>
                          <span style={{ flex: 1 }}>{inv.label}</span>
                          <span style={{ fontSize: 12, color: C.gold, fontFamily: "Trebuchet MS, sans-serif" }}>Zobrazit fakturu →</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Fakturační údaje — co zákazník zadal, s možností upravit před fakturou */}
              <div style={{ background: C.white, borderRadius: 16, padding: 24, border: `1px solid ${C.sand}`, marginBottom: 20 }}>
                <div style={{ fontSize: 11, color: C.gold, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.15em", marginBottom: 6 }}>FAKTURAČNÍ ÚDAJE</div>
                <div style={{ fontSize: 12, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", marginBottom: 16 }}>
                  Předvyplněno z registrace. Úpravy se projeví na faktuře, kterou vystaví fakturační systém po zaplacení.
                </div>

                {/* Co zákazník skutečně odeslal – ať je poznat, odkud se předvyplnilo */}
                {(() => {
                  const reg = [selected.street, [selected.zip, selected.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
                  const prof = [selected.profile?.street, [selected.profile?.zip, selected.profile?.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
                  return (
                    <div style={{ background: C.warm, border: `1px solid ${C.sand}`, borderRadius: 10, padding: "12px 14px", marginBottom: 16, fontSize: 12, fontFamily: "Trebuchet MS, sans-serif", lineHeight: 1.8, color: C.muted }}>
                      <div style={{ fontSize: 10, letterSpacing: "0.1em", color: C.gold, marginBottom: 4 }}>CO ZÁKAZNÍK VYPLNIL</div>
                      <div><span style={{ color: C.text }}>Jméno:</span> {selected.user_name || <em>—</em>}</div>
                      <div><span style={{ color: C.text }}>E-mail:</span> {selected.user_email}</div>
                      <div><span style={{ color: C.text }}>Telefon:</span> {selected.phone || <em>neuvedeno</em>}</div>
                      <div><span style={{ color: C.text }}>Adresa z registrace:</span> {reg || <em>adresa neuložena</em>}</div>
                      <div><span style={{ color: C.text }}>Adresa z profilu:</span> {prof || (selected.user_id ? <em>nevyplněno</em> : <em>bez účtu</em>)}</div>
                      {!reg && !prof && (
                        <div style={{ marginTop: 6, color: C.gold }}>
                          U této registrace nemáme adresu — zadejte ji ručně níže. Nové registrace už ji ukládají.
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 12, marginBottom: 12 }}>
                  <div>
                    <label style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.1em", display: "block", marginBottom: 6 }}>JMÉNO A PŘÍJMENÍ</label>
                    <input value={billing.name} onChange={e => setBilling(b => ({ ...b, name: e.target.value }))} style={inputStyle} />
                  </div>
                  <div>
                    <label style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.1em", display: "block", marginBottom: 6 }}>FIRMA <span style={{ opacity: 0.6, textTransform: "none", letterSpacing: 0 }}>(nepovinné)</span></label>
                    <input value={billing.company} onChange={e => setBilling(b => ({ ...b, company: e.target.value }))} placeholder="Název firmy" style={inputStyle} />
                  </div>
                </div>

                <div style={{ marginBottom: 12 }}>
                  <label style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.1em", display: "block", marginBottom: 6 }}>ULICE A ČÍSLO</label>
                  <input value={billing.street} onChange={e => setBilling(b => ({ ...b, street: e.target.value }))} placeholder="Václavské náměstí 1" style={inputStyle} />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 120px 140px", gap: 12, marginBottom: 16 }}>
                  <div>
                    <label style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.1em", display: "block", marginBottom: 6 }}>MĚSTO</label>
                    <input value={billing.city} onChange={e => setBilling(b => ({ ...b, city: e.target.value }))} placeholder="Praha" style={inputStyle} />
                  </div>
                  <div>
                    <label style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.1em", display: "block", marginBottom: 6 }}>PSČ</label>
                    <input value={billing.zip} onChange={e => setBilling(b => ({ ...b, zip: e.target.value }))} placeholder="110 00" style={inputStyle} />
                  </div>
                  <div>
                    <label style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.1em", display: "block", marginBottom: 6 }}>IČO</label>
                    <input value={billing.ico} onChange={e => setBilling(b => ({ ...b, ico: e.target.value }))} placeholder="12345678" style={inputStyle} />
                  </div>
                </div>

                <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <button onClick={handleSaveBilling} disabled={savingBilling}
                    style={{ padding: "10px 22px", borderRadius: 22, background: C.gold, border: "none", color: C.darker, fontSize: 12, fontFamily: "Trebuchet MS, sans-serif", fontWeight: "bold", cursor: savingBilling ? "default" : "pointer", opacity: savingBilling ? 0.6 : 1 }}>
                    {savingBilling ? "Ukládám…" : "Uložit fakturační údaje"}
                  </button>
                  <button onClick={() => { if (selected) { setBilling(billingFrom(selected)); setBillingMsg(null); } }}
                    style={{ padding: "10px 18px", borderRadius: 22, background: "transparent", border: `1px solid ${C.sand}`, color: C.muted, fontSize: 12, fontFamily: "Trebuchet MS, sans-serif", cursor: "pointer" }}>
                    Vrátit z registrace
                  </button>
                </div>

                {billingMsg && (
                  <div style={{ marginTop: 12, padding: "10px 14px", borderRadius: 9, fontSize: 13, fontFamily: "Trebuchet MS, sans-serif", background: billingMsg.ok ? "rgba(76,175,124,0.08)" : "rgba(200,80,80,0.08)", color: billingMsg.ok ? C.green : C.red, border: `1px solid ${billingMsg.ok ? "rgba(76,175,124,0.3)" : "rgba(200,80,80,0.3)"}` }}>
                    {billingMsg.text}
                  </div>
                )}
              </div>

              {/* Send payment — dostupné vždy, i u zrušené žádosti */}
              {(
                <div style={{ background: C.white, borderRadius: 16, padding: 24, border: `1px solid ${C.sand}`, marginBottom: 20 }}>
                  <div style={{ fontSize: 11, color: C.gold, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.15em", marginBottom: 16 }}>ODESLAT PLATEBNÍ ODKAZ</div>
                  {selected.status === "cancelled" && (
                    <div style={{ fontSize: 12, color: C.red, fontFamily: "Trebuchet MS, sans-serif", marginBottom: 14, padding: "9px 12px", background: "rgba(200,80,80,0.07)", border: "1px solid rgba(200,80,80,0.25)", borderRadius: 8 }}>
                      Žádost je označená jako zrušená. Odkaz lze přesto odeslat — stav se tím přepne na „Odkaz odeslán“.
                    </div>
                  )}
                  <div style={{ marginBottom: 12 }}>
                    <label style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.1em", display: "block", marginBottom: 6 }}>VYBERTE PRODUKT</label>
                    <select value={selectedPkg} onChange={e => setSelectedPkg(e.target.value)} style={{ ...inputStyle, background: C.cream }}>
                      <option value="">— zvolte produkt —</option>
                      {PRODUCTS.map(p => <option key={p.id} value={p.id}>{p.label} — {czk(p.price)} Kč ({czkExact(exVat(p.price))} Kč bez DPH)</option>)}
                    </select>
                  </div>
                  {selectedPkg && (
                    <div style={{ fontSize: 12, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", marginBottom: 16, padding: "8px 12px", background: C.cream, borderRadius: 8 }}>
                      Zákazník zaplatí plnou cenu produktu.
                    </div>
                  )}
                  <button onClick={handleSendPayment} disabled={!selectedPkg || sending}
                    style={{ padding: "12px 24px", borderRadius: 24, background: selectedPkg ? C.gold : C.sand, border: "none", color: selectedPkg ? C.darker : C.muted, fontSize: 13, fontFamily: "Trebuchet MS, sans-serif", fontWeight: "bold", cursor: selectedPkg ? "pointer" : "not-allowed", opacity: sending ? 0.7 : 1 }}>
                    {sending ? "Odesílám…" : "Odeslat platební odkaz zákazníkovi"}
                  </button>
                  {sendMsg && (
                    <div style={{ marginTop: 12, padding: "10px 14px", borderRadius: 9, fontSize: 13, fontFamily: "Trebuchet MS, sans-serif", background: sendMsg.ok ? "rgba(76,175,124,0.08)" : "rgba(200,80,80,0.08)", color: sendMsg.ok ? C.green : C.red, border: `1px solid ${sendMsg.ok ? "rgba(76,175,124,0.3)" : "rgba(200,80,80,0.3)"}` }}>
                      {sendMsg.text}
                    </div>
                  )}
                </div>
              )}

              {/* Status actions — kterýkoli stav lze nastavit kdykoli, i zpět ze "Zrušeno" */}
              <div style={{ background: C.white, borderRadius: 16, padding: 24, border: `1px solid ${C.sand}`, marginBottom: 20 }}>
                <div style={{ fontSize: 11, color: C.gold, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.15em", marginBottom: 6 }}>SPRÁVA STAVU</div>
                <div style={{ fontSize: 12, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", marginBottom: 14 }}>
                  Klikněte na stav, na který chcete žádost přepnout. Změnit lze kdykoli a libovolným směrem.
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {Object.entries(STATUS_LABELS).map(([key, s]) => {
                    const active = selected.status === key;
                    const label = s.label;
                    return (
                      <button key={key} onClick={() => { if (!active) handleMarkDone(key); }} disabled={active}
                        style={{
                          padding: "7px 14px", borderRadius: 20, fontSize: 12,
                          fontFamily: "Trebuchet MS, sans-serif",
                          background: active ? s.color : "transparent",
                          border: `1px solid ${active ? s.color : C.sand}`,
                          color: active ? C.white : s.color,
                          fontWeight: active ? "bold" : "normal",
                          cursor: active ? "default" : "pointer",
                          transition: "all 0.15s",
                        }}
                        onMouseEnter={e => { if (!active) e.currentTarget.style.borderColor = s.color; }}
                        onMouseLeave={e => { if (!active) e.currentTarget.style.borderColor = C.sand; }}
                      >
                        {active ? `✓ ${label}` : label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Delete user */}
              <div style={{ background: C.white, borderRadius: 16, padding: 24, border: `1px solid rgba(200,80,80,0.2)`, marginBottom: 20 }}>
                <div style={{ fontSize: 11, color: C.red, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.15em", marginBottom: 12 }}>NEBEZPEČNÁ ZÓNA</div>
                <button onClick={handleDeleteUser} style={{ padding: "8px 16px", borderRadius: 20, border: `1px solid ${C.red}`, background: "transparent", color: C.red, fontSize: 12, fontFamily: "Trebuchet MS, sans-serif", cursor: "pointer" }}>
                  Smazat uživatele a všechna data
                </button>
              </div>

              {/* Admin notes */}
              <div style={{ background: C.white, borderRadius: 16, padding: 24, border: `1px solid ${C.sand}` }}>
                <div style={{ fontSize: 11, color: C.gold, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.15em", marginBottom: 16 }}>POZNÁMKY (INTERNÍ)</div>

                {/* Existing notes */}
                {parseNotes(selected.admin_notes).length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 20 }}>
                    {parseNotes(selected.admin_notes).map((note, i) => (
                      <div key={i} style={{ background: C.warm, borderRadius: 10, padding: "12px 14px", border: `1px solid ${C.sand}` }}>
                        {note.created_at && (
                          <div style={{ fontSize: 10, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.05em", marginBottom: 6 }}>
                            {formatNoteDate(note.created_at)}
                          </div>
                        )}
                        <div style={{ fontSize: 13, color: C.text, lineHeight: 1.7, whiteSpace: "pre-wrap" }}>{note.text}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* New note input */}
                <textarea value={adminNotes} onChange={e => setAdminNotes(e.target.value)} rows={3}
                  style={{ ...inputStyle, resize: "vertical" }} placeholder="Přidat novou poznámku…" />
                <button onClick={handleSaveNotes} disabled={savingNotes || !adminNotes.trim()}
                  style={{ marginTop: 10, padding: "8px 20px", borderRadius: 20, background: C.gold, border: "none", color: C.darker, fontSize: 12, fontFamily: "Trebuchet MS, sans-serif", fontWeight: "bold", cursor: adminNotes.trim() ? "pointer" : "default", opacity: (savingNotes || !adminNotes.trim()) ? 0.5 : 1 }}>
                  {savingNotes ? "Ukládám…" : "Uložit poznámky"}
                </button>
              </div>

              {/* Log odeslaných notifikací — úplně na konci karty */}
              <div style={{ background: C.white, borderRadius: 16, padding: 24, border: `1px solid ${C.sand}`, marginTop: 20 }}>
                <div style={{ fontSize: 11, color: C.gold, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.15em", marginBottom: 14 }}>ODESLANÉ NOTIFIKACE</div>
                {!selected.email_log || selected.email_log.length === 0 ? (
                  <div style={{ fontSize: 13, color: C.muted, fontFamily: "Trebuchet MS, sans-serif" }}>
                    Zatím žádné záznamy. Logují se e-maily odeslané od zavedení této funkce.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {selected.email_log.map((l, i) => {
                      const ok = l.status === "sent";
                      return (
                        <div key={i} style={{ padding: "12px 14px", borderRadius: 10, background: ok ? C.warm : "rgba(200,80,80,0.06)", border: `1px solid ${ok ? C.sand : "rgba(200,80,80,0.25)"}` }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                            <div style={{ fontSize: 13, color: C.text }}>
                              {EMAIL_KIND_LABELS[l.kind] ?? l.kind}
                            </div>
                            <div style={{ fontSize: 11, fontFamily: "Trebuchet MS, sans-serif", fontWeight: "bold", color: ok ? C.green : C.red, whiteSpace: "nowrap" }}>
                              {ok ? "✓ Odesláno" : "✕ Nepodařilo se"}
                            </div>
                          </div>
                          <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", marginTop: 4 }}>
                            {formatNoteDate(l.created_at)} · {l.recipient}
                          </div>
                          {!ok && l.error && (
                            <div style={{ fontSize: 12, color: C.red, marginTop: 8, lineHeight: 1.6, wordBreak: "break-word" }}>
                              {l.error}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}


type AdminEpisode = {
  id: string; section: string; media_id: string; title: string;
  published_at: string | null; sort_order: number;
};

function EpisodesPanel({ jwt }: { jwt: string }) {
  const [list, setList] = useState<AdminEpisode[]>([]);
  const [loading, setLoading] = useState(true);
  const [warning, setWarning] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    section: EPISODE_SECTIONS[1].id as string,
    url: "",
    title: "",
    publishedAt: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/admin/episodes", { headers: { Authorization: `Bearer ${jwt}` } });
    const d = await res.json();
    setList(d.episodes ?? []);
    setWarning(d.warning ?? "");
    setLoading(false);
  }, [jwt]);

  useEffect(() => { void load(); }, [load]);

  const call = async (method: string, body: unknown) => {
    const res = await fetch("/api/admin/episodes", {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}` },
      body: JSON.stringify(body),
    });
    return res.json();
  };

  const handleAdd = async () => {
    setSaving(true); setMsg(null);
    // Pole datetime-local dává čas bez zóny ("2026-12-03T16:00"). Kdyby šel do
    // databáze takhle, přečetla by si ho jako UTC a premiéra by se posunula.
    // new Date() ho vyloží v časové zóně prohlížeče, toISOString() pak dá správné UTC.
    const publishedAt = form.publishedAt ? new Date(form.publishedAt).toISOString() : "";
    const d = await call("POST", { ...form, publishedAt });
    setSaving(false);
    if (d.ok) {
      setMsg({ ok: true, text: "Epizoda přidaná. Na webu je hned vidět." });
      setForm(f => ({ ...f, url: "", title: "", publishedAt: "" }));
      await load();
    } else {
      setMsg({ ok: false, text: d.error ?? "Nepodařilo se uložit." });
    }
  };

  const handleDelete = async (ep: AdminEpisode) => {
    if (!confirm(`Opravdu odebrat „${ep.title}" ze sekce ${sectionLabel(ep.section)}?`)) return;
    await call("DELETE", { id: ep.id });
    await load();
  };

  const lbl: React.CSSProperties = { fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.1em", display: "block", marginBottom: 6 };
  const inp: React.CSSProperties = { width: "100%", padding: "10px 13px", borderRadius: 10, border: `1px solid ${C.sand}`, background: C.cream, fontSize: 14, fontFamily: "Georgia, serif", color: C.text, outline: "none", boxSizing: "border-box" };

  const media = sectionMedia(form.section);

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: "32px 24px" }}>
      <div style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: 22, fontWeight: "normal", margin: "0 0 6px", color: C.dark }}>Videa a podcast</h2>
        <p style={{ fontSize: 13, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", margin: 0, lineHeight: 1.7 }}>
          Vložte odkaz, vyberte sekci a nastavte čas premiéry. Epizoda se hned objeví v příslušné sekci na webu
          a u Zámyslníku 2.0 se na rozcestníku <strong style={{ color: C.text }}>/links</strong> rozsvítí štítek „NOVÝ DÍL" (14 dní od premiéry).
        </p>
      </div>

      {warning && (
        <div style={{ marginBottom: 20, padding: "12px 16px", borderRadius: 10, fontSize: 13, fontFamily: "Trebuchet MS, sans-serif", background: "rgba(200,80,80,0.07)", color: C.red, border: "1px solid rgba(200,80,80,0.25)" }}>
          {warning}
        </div>
      )}

      {/* Přidání */}
      <div style={{ background: C.white, borderRadius: 16, padding: 24, border: `1px solid ${C.sand}`, marginBottom: 24 }}>
        <div style={{ fontSize: 11, color: C.gold, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.15em", marginBottom: 16 }}>PŘIDAT EPIZODU</div>

        <div style={{ marginBottom: 14 }}>
          <label style={lbl}>SEKCE</label>
          <select value={form.section} onChange={e => setForm(f => ({ ...f, section: e.target.value }))} style={{ ...inp, height: 42 }}>
            {EPISODE_SECTIONS.map(sec => <option key={sec.id} value={sec.id}>{sec.label}</option>)}
          </select>
        </div>

        <div style={{ marginBottom: 14 }}>
          <label style={lbl}>{media === "youtube" ? "ODKAZ NA YOUTUBE" : "ODKAZ NA SPOTIFY"}</label>
          <input value={form.url} onChange={e => setForm(f => ({ ...f, url: e.target.value }))}
            placeholder={media === "youtube" ? "https://www.youtube.com/watch?v=…" : "https://open.spotify.com/episode/…"}
            style={inp} />
          <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", marginTop: 5 }}>
            Stačí zkopírovat odkaz z prohlížeče, ID si z něj vezmu sám.
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 220px", gap: 14, marginBottom: 18 }}>
          <div>
            <label style={lbl}>NÁZEV</label>
            <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              placeholder={form.section === "zamyslnik2" ? "Jméno hosta" : "Název epizody"} style={inp} />
          </div>
          <div>
            <label style={lbl}>PREMIÉRA</label>
            <input type="datetime-local" value={form.publishedAt}
              onChange={e => setForm(f => ({ ...f, publishedAt: e.target.value }))} style={inp} />
          </div>
        </div>

        {msg && (
          <div style={{ marginBottom: 14, padding: "10px 14px", borderRadius: 9, fontSize: 13, fontFamily: "Trebuchet MS, sans-serif", background: msg.ok ? "rgba(76,175,124,0.08)" : "rgba(200,80,80,0.08)", color: msg.ok ? C.green : C.red, border: `1px solid ${msg.ok ? "rgba(76,175,124,0.3)" : "rgba(200,80,80,0.3)"}` }}>
            {msg.text}
          </div>
        )}

        <button onClick={handleAdd} disabled={saving}
          style={{ padding: "12px 26px", borderRadius: 24, background: C.gold, border: "none", color: C.darker, fontSize: 13, fontFamily: "Trebuchet MS, sans-serif", fontWeight: "bold", cursor: saving ? "default" : "pointer", opacity: saving ? 0.6 : 1 }}>
          {saving ? "Ukládám…" : "Přidat epizodu"}
        </button>
      </div>

      {/* Přehled */}
      {loading ? (
        <div style={{ padding: "32px 0", textAlign: "center", color: C.muted, fontSize: 13, fontFamily: "Trebuchet MS, sans-serif" }}>Načítám…</div>
      ) : (
        EPISODE_SECTIONS.map(sec => {
          const items = list.filter(e => e.section === sec.id);
          return (
            <div key={sec.id} style={{ marginBottom: 24 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                <div style={{ fontSize: 11, color: C.gold, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.15em" }}>{sec.label.toUpperCase()}</div>
                <div style={{ flex: 1, height: 1, background: C.sand }} />
                <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif" }}>{items.length}</div>
              </div>
              {items.length === 0 ? (
                <div style={{ fontSize: 12, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", padding: "8px 0" }}>
                  Zatím nic — na webu se zobrazuje původní seznam z kódu.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {items.map((ep, i) => (
                    <div key={ep.id} style={{ background: C.white, borderRadius: 12, padding: "12px 14px", border: `1px solid ${C.sand}`, display: "flex", alignItems: "center", gap: 12 }}>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2, flexShrink: 0 }}>
                        <button onClick={async () => { await call("PATCH", { id: ep.id, move: "up" }); await load(); }}
                          disabled={i === 0}
                          style={{ background: "none", border: "none", cursor: i === 0 ? "default" : "pointer", color: i === 0 ? C.sand : C.muted, fontSize: 11, lineHeight: 1, padding: 2 }}>▲</button>
                        <button onClick={async () => { await call("PATCH", { id: ep.id, move: "down" }); await load(); }}
                          disabled={i === items.length - 1}
                          style={{ background: "none", border: "none", cursor: i === items.length - 1 ? "default" : "pointer", color: i === items.length - 1 ? C.sand : C.muted, fontSize: 11, lineHeight: 1, padding: 2 }}>▼</button>
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, color: C.dark }}>{ep.title}</div>
                        <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", marginTop: 2 }}>
                          <a href={sec.media === "youtube" ? `https://www.youtube.com/watch?v=${ep.media_id}` : `https://open.spotify.com/episode/${ep.media_id}`}
                            target="_blank" rel="noopener noreferrer" style={{ color: C.gold, textDecoration: "none" }}>
                            {ep.media_id} →
                          </a>
                          {ep.published_at && <> · premiéra {formatNoteDate(ep.published_at)}</>}
                        </div>
                      </div>
                      <button onClick={() => void handleDelete(ep)}
                        style={{ background: "none", border: `1px solid ${C.sand}`, borderRadius: 16, padding: "5px 12px", fontSize: 11, fontFamily: "Trebuchet MS, sans-serif", color: C.red, cursor: "pointer", flexShrink: 0 }}>
                        Odebrat
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}


function NewsletterPanel({ jwt }: { jwt: string }) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [counts, setCounts] = useState<{ subscribers: number; accounts: number; all: number } | null>(null);
  const [audience, setAudience] = useState<"subscribers" | "accounts" | "all">("subscribers");
  const [testEmail, setTestEmail] = useState("");
  const [busy, setBusy] = useState<"" | "test" | "send">("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showPreview, setShowPreview] = useState(true);
  // Vzhled náhledu se řídí stejným nastavením jako odeslaný mail.
  const [settings, setSettings] = useState<EmailSettings>(EMAIL_DEFAULTS);

  useEffect(() => {
    fetch("/api/admin/email-settings", { headers: { Authorization: `Bearer ${jwt}` } })
      .then(r => r.json())
      .then(d => setSettings(prev => ({
        ...prev,
        primaryColor: d.primary_color || prev.primaryColor,
        logoUrl: d.logo_url || "",
        headerText: d.header_text || "",
        footerText: d.footer_text || "",
        bgTint: d.bg_tint ?? false,
      })))
      .catch(() => { /* náhled se ukáže ve výchozích barvách */ });
  }, [jwt]);

  useEffect(() => {
    fetch("/api/admin/newsletter", { headers: { Authorization: `Bearer ${jwt}` } })
      .then(r => r.json())
      .then(d => setCounts(typeof d.subscribers === "number" ? d : null))
      .catch(() => setCounts(null));
  }, [jwt]);

  const post = async (payload: Record<string, unknown>) => {
    const res = await fetch("/api/admin/newsletter", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}` },
      body: JSON.stringify(payload),
    });
    return res.json();
  };

  const handleTest = async () => {
    if (!testEmail.trim()) { setMsg({ ok: false, text: "Zadejte adresu pro zkušební odeslání." }); return; }
    setBusy("test"); setMsg(null);
    const d = await post({ subject, body, testEmail: testEmail.trim() });
    setBusy("");
    setMsg(d.ok
      ? { ok: true, text: `Zkušební e-mail odeslán na ${testEmail.trim()}. Nikomu dalšímu nic nešlo.` }
      : { ok: false, text: d.error ?? "Nepodařilo se odeslat." });
  };

  const handleSend = async () => {
    if (!subject.trim() || !body.trim()) { setMsg({ ok: false, text: "Vyplňte předmět i text." }); return; }
    const n = counts ? counts[audience] : 0;
    if (!confirm(`Opravdu rozeslat newsletter na ${n} ${n === 1 ? "adresu" : n < 5 ? "adresy" : "adres"}?\n\nPředmět: ${subject}\n\nOdeslané e-maily už nejde vzít zpět.`)) return;

    setBusy("send"); setMsg(null);
    const d = await post({ subject, body, audience });
    setBusy("");
    if (!d.ok) { setMsg({ ok: false, text: d.error ?? "Rozeslání se nezdařilo." }); return; }

    const failed = (d.failed ?? []) as { email: string; error: string }[];
    setMsg(failed.length
      ? { ok: false, text: `Odesláno ${d.sent}, neodesláno ${failed.length}: ${failed.map(f => f.email).join(", ")}` }
      : { ok: true, text: `Newsletter odeslán na ${d.sent} adres.` });
  };

  const lbl: React.CSSProperties = { fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.1em", display: "block", marginBottom: 6 };
  const inp: React.CSSProperties = { width: "100%", padding: "10px 13px", borderRadius: 10, border: `1px solid ${C.sand}`, background: C.cream, fontSize: 14, fontFamily: "Georgia, serif", color: C.text, outline: "none", boxSizing: "border-box" };

  return (
    <div style={{ maxWidth: 800, margin: "0 auto", padding: "32px 24px" }}>
      <div style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: 22, fontWeight: "normal", margin: "0 0 6px", color: C.dark }}>Newsletter</h2>
        <p style={{ fontSize: 13, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", margin: 0, lineHeight: 1.7 }}>
          Napíšete zprávu a rozešlete ji svým lidem. Komu přesně, vyberete níže. Každému chodí e-mail zvlášť, takže příjemci nevidí adresy ostatních.
        </p>
      </div>

      <div style={{ background: C.white, borderRadius: 16, padding: 24, border: `1px solid ${C.sand}` }}>
        <div style={{ marginBottom: 16 }}>
          <label style={lbl}>PŘEDMĚT</label>
          <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="Novinky od Ivety Clarke" style={inp} />
        </div>

        <div style={{ marginBottom: 16 }}>
          <label style={lbl}>TEXT E-MAILU</label>
          <textarea value={body} onChange={e => setBody(e.target.value)} rows={14}
            placeholder={"Dobrý den, {customerName},\n\n…"}
            style={{ ...inp, resize: "vertical", fontFamily: "monospace", fontSize: 12, lineHeight: 1.7 }} />
          <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", marginTop: 5 }}>
            Můžete použít <code>{"{customerName}"}</code> — doplní se jméno příjemce. Odřádkování se zachová.
            Hlavička, barvy i patička se berou z Nastavení e-mailů.
          </div>
        </div>

        {/* Náhled – stejný vzhled, v jakém mail skutečně odejde */}
        <div style={{ marginBottom: 18 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <label style={{ ...lbl, marginBottom: 0 }}>NÁHLED</label>
            <button onClick={() => setShowPreview(v => !v)}
              style={{ background: "none", border: "none", color: C.gold, fontSize: 12, fontFamily: "Trebuchet MS, sans-serif", cursor: "pointer" }}>
              {showPreview ? "Skrýt" : "Zobrazit"}
            </button>
          </div>
          {showPreview && (
            <EmailPreview
              s={settings}
              type="newsletter"
              bodyOverride={body || "(zatím prázdné — napište text výše)"}
            />
          )}
        </div>

        {/* Zkušební odeslání – ať si text zkontrolujete, než půjde ven */}
        <div style={{ padding: "14px 16px", background: C.warm, borderRadius: 10, border: `1px solid ${C.sand}`, marginBottom: 18 }}>
          <label style={lbl}>NEJDŘÍV ZKUŠEBNĚ NA JEDNU ADRESU</label>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <input value={testEmail} onChange={e => setTestEmail(e.target.value)} type="email"
              placeholder="vas@email.cz" style={{ ...inp, flex: 1, minWidth: 200 }} />
            <button onClick={handleTest} disabled={busy !== ""}
              style={{ padding: "10px 20px", borderRadius: 22, background: "transparent", border: `1px solid ${C.gold}`, color: C.gold, fontSize: 12, fontFamily: "Trebuchet MS, sans-serif", fontWeight: "bold", cursor: busy ? "default" : "pointer", whiteSpace: "nowrap" }}>
              {busy === "test" ? "Odesílám…" : "Poslat zkušebně"}
            </button>
          </div>
        </div>

        {msg && (
          <div style={{ marginBottom: 16, padding: "10px 14px", borderRadius: 9, fontSize: 13, fontFamily: "Trebuchet MS, sans-serif", lineHeight: 1.6, background: msg.ok ? "rgba(76,175,124,0.08)" : "rgba(200,80,80,0.08)", color: msg.ok ? C.green : C.red, border: `1px solid ${msg.ok ? "rgba(76,175,124,0.3)" : "rgba(200,80,80,0.3)"}` }}>
            {msg.text}
          </div>
        )}

        <div style={{ marginBottom: 16 }}>
          <label style={lbl}>KOMU POSLAT</label>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {([
              { id: "subscribers", t: "Odběratelé newsletteru", d: "Lidé, kteří se sami přihlásili. Mají v patičce odhlašovací odkaz." },
              { id: "accounts", t: "Registrované účty", d: "Všichni, kdo si založili účet — i když se k odběru nepřihlásili." },
              { id: "all", t: "Obojí dohromady", d: "Sloučí obě skupiny, každá adresa dostane mail jen jednou." },
            ] as const).map(o => {
              const active = audience === o.id;
              const n = counts ? counts[o.id] : null;
              return (
                <button key={o.id} type="button" onClick={() => setAudience(o.id)}
                  style={{
                    display: "flex", alignItems: "flex-start", gap: 10, textAlign: "left",
                    padding: "11px 14px", borderRadius: 10, cursor: "pointer",
                    border: `2px solid ${active ? C.gold : C.sand}`,
                    background: active ? "rgba(201,168,76,0.06)" : C.cream,
                  }}>
                  <span style={{ width: 15, height: 15, borderRadius: "50%", flexShrink: 0, marginTop: 2, border: `2px solid ${active ? C.gold : C.sand}`, background: active ? C.gold : "transparent", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {active && <span style={{ width: 5, height: 5, borderRadius: "50%", background: C.white }} />}
                  </span>
                  <span style={{ flex: 1 }}>
                    <span style={{ display: "block", fontSize: 13, fontFamily: "Trebuchet MS, sans-serif", fontWeight: "bold", color: active ? C.gold : C.dark }}>
                      {o.t}{n !== null && ` · ${n}`}
                    </span>
                    <span style={{ display: "block", fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", marginTop: 2, lineHeight: 1.5 }}>{o.d}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <button onClick={handleSend} disabled={busy !== ""}
            style={{ padding: "13px 28px", borderRadius: 26, background: C.gold, border: "none", color: C.darker, fontSize: 13, fontFamily: "Trebuchet MS, sans-serif", fontWeight: "bold", letterSpacing: "0.06em", cursor: busy ? "default" : "pointer", opacity: busy ? 0.6 : 1 }}>
            {busy === "send" ? "Rozesílám…" : "Odeslat všem"}
          </button>
          <span style={{ fontSize: 12, color: C.muted, fontFamily: "Trebuchet MS, sans-serif" }}>
            {counts === null ? "Zjišťuji počet příjemců…" : `Příjemců: ${counts[audience]}`}
          </span>
        </div>
      </div>
    </div>
  );
}

function QA({ label, value }: { label: string; value?: string | null }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 11, color: C.muted, fontFamily: "Trebuchet MS, sans-serif", letterSpacing: "0.08em", marginBottom: 3 }}>{label.toUpperCase()}</div>
      <div style={{ fontSize: 14, color: C.text, lineHeight: 1.6 }}>{value || "—"}</div>
    </div>
  );
}

