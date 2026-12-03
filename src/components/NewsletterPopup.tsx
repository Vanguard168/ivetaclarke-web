"use client";
import { useEffect, useState } from "react";
import { NewsletterForm } from "./NewsletterForm";

const KLIC = "newsletter-popup";
const ZNOVU_PO_DNECH = 30;

const C = { cream: "#FAF8F4", sand: "#E8DDD0", gold: "#C9A84C", dark: "#2C2C3E", muted: "#8A8070" };

/** Zapamatuje si zavření/přihlášení, aby okno neotravovalo při každé návštěvě. */
function uzReseno(): boolean {
  try {
    const raw = localStorage.getItem(KLIC);
    if (!raw) return false;
    const { t, done } = JSON.parse(raw) as { t: number; done?: boolean };
    if (done) return true;
    return Date.now() - t < ZNOVU_PO_DNECH * 86400000;
  } catch {
    return false;
  }
}

function zapamatuj(done: boolean) {
  try { localStorage.setItem(KLIC, JSON.stringify({ t: Date.now(), done })); } catch { /* soukromé okno */ }
}

export function NewsletterPopup() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (uzReseno()) return;
    // Otevře se, až návštěvník chvíli čte – ne hned po příchodu.
    const t = setTimeout(() => setOpen(true), 25000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") zavri(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);

  const zavri = () => { zapamatuj(false); setOpen(false); };

  if (!open) return null;

  return (
    <div
      onClick={zavri}
      role="dialog"
      aria-modal="true"
      aria-label="Přihlášení k newsletteru"
      style={{
        position: "fixed", inset: 0, zIndex: 900,
        background: "rgba(18,15,30,0.7)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)",
        display: "flex", alignItems: "flex-end", justifyContent: "center", padding: 16,
        animation: "nlFade 0.3s ease",
      }}
    >
      <style>{`
        @keyframes nlFade { from { opacity: 0 } to { opacity: 1 } }
        @keyframes nlUp { from { transform: translateY(16px); opacity: 0 } to { transform: none; opacity: 1 } }
        @media (min-width: 600px) { .nl-wrap { align-items: center !important } }
        @media (prefers-reduced-motion: reduce) { .nl-card, .nl-wrap { animation: none !important } }
      `}</style>

      <div
        className="nl-card"
        onClick={e => e.stopPropagation()}
        style={{
          background: C.cream, borderRadius: 20, maxWidth: 440, width: "100%",
          padding: "30px 28px 26px", position: "relative",
          boxShadow: "0 24px 60px rgba(0,0,0,0.35)",
          animation: "nlUp 0.32s ease",
        }}
      >
        <button onClick={zavri} aria-label="Zavřít"
          style={{ position: "absolute", top: 12, right: 14, background: "none", border: "none", cursor: "pointer", color: C.muted, fontSize: 22, lineHeight: 1, padding: 6 }}>
          ×
        </button>

        {/* Stejná fotka jako v patičce newsletteru – předem oříznutý čtverec */}
        <img
          src="/iveta-email.jpg"
          alt="Iveta Clarke"
          width={76}
          height={76}
          style={{
            display: "block", margin: "0 auto 14px", width: 76, height: 76,
            borderRadius: "50%", border: `2px solid ${C.gold}`,
          }}
        />

        <h3 style={{ fontSize: 21, fontWeight: "normal", color: C.dark, margin: "0 0 8px", fontFamily: "Georgia, serif", textAlign: "center" }}>
          Zůstaňme ve spojení
        </h3>
        <p style={{ fontSize: 14, color: C.muted, lineHeight: 1.75, margin: "0 0 20px", fontFamily: "Georgia, serif", textAlign: "center" }}>
          Nové díly, termíny a myšlenky od Ivety. Bez spamu.
        </p>

        <NewsletterForm source="popup" onDone={() => { zapamatuj(true); setTimeout(() => setOpen(false), 2200); }} />
      </div>
    </div>
  );
}
