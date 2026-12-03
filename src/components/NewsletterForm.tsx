"use client";
import { useState } from "react";

/**
 * Přihlášení k odběru newsletteru. Používá ho rozcestník /links
 * i vyskakovací okno na webu, aby se chovaly stejně.
 */
export function NewsletterForm({
  source,
  dark = false,
  onDone,
}: {
  source: "links" | "popup";
  /** true = tmavé pozadí (rozcestník), false = světlé (okno na webu) */
  dark?: boolean;
  onDone?: () => void;
}) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");

  const GOLD = "#C9A84C";
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!email.trim()) { setError("Zadejte prosím e-mail."); return; }
    setState("sending");
    try {
      const res = await fetch("/api/newsletter/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, source }),
      });
      const d = await res.json();
      if (!d.ok) { setError(d.error ?? "Přihlášení se nepodařilo."); setState("idle"); return; }
      setState("done");
      onDone?.();
    } catch {
      setError("Přihlášení se nepodařilo. Zkuste to prosím znovu.");
      setState("idle");
    }
  };

  if (state === "done") {
    return (
      <div style={{
        fontSize: 14, lineHeight: 1.7, textAlign: "center", padding: "6px 0",
        color: dark ? "rgba(255,255,255,0.75)" : "#3A3530",
        fontFamily: "Georgia, serif",
      }}>
        <div style={{ color: GOLD, fontSize: 22, marginBottom: 6 }}>✓</div>
        Hotovo, jste přihlášeni. Těšte se na zprávy od Ivety.
      </div>
    );
  }

  return (
    <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input
          type="email" value={email} onChange={e => setEmail(e.target.value)}
          placeholder="vas@email.cz" autoComplete="email" required
          style={{
            flex: 1, minWidth: 180, padding: "12px 14px", borderRadius: 10,
            border: `1px solid ${dark ? "rgba(201,168,76,0.35)" : "#E8DDD0"}`,
            background: dark ? "rgba(255,255,255,0.05)" : "#FAF8F4",
            color: dark ? "#fff" : "#3A3530",
            fontSize: 14, fontFamily: "Georgia, serif", outline: "none", boxSizing: "border-box",
          }}
        />
        <button type="submit" disabled={state === "sending"}
          style={{
            padding: "12px 22px", borderRadius: 10, border: "none", background: GOLD,
            color: "#1E1E2E", fontSize: 12, fontFamily: "Trebuchet MS, sans-serif",
            fontWeight: "bold", letterSpacing: "0.08em",
            cursor: state === "sending" ? "default" : "pointer", opacity: state === "sending" ? 0.6 : 1,
            whiteSpace: "nowrap",
          }}>
          {state === "sending" ? "Odesílám…" : "PŘIHLÁSIT"}
        </button>
      </div>

      {error && (
        <div style={{ fontSize: 12, color: "#C85050", fontFamily: "Trebuchet MS, sans-serif" }}>{error}</div>
      )}

      <div style={{ fontSize: 11, lineHeight: 1.6, color: dark ? "rgba(255,255,255,0.4)" : "#8A8070", fontFamily: "Trebuchet MS, sans-serif" }}>
        Přihlášením souhlasíte se zasíláním novinek. Odhlásit se můžete kdykoli odkazem v každém e-mailu.{" "}
        <a href="/gdpr" target="_blank" rel="noopener noreferrer" style={{ color: GOLD, textDecoration: "underline" }}>
          Zpracování údajů
        </a>
      </div>
    </form>
  );
}
