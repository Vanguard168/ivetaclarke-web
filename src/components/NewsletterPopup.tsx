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
      className="nl-wrap"
      style={{
        position: "fixed", inset: 0, zIndex: 900,
        background: "rgba(14,11,24,0.55)",
        backdropFilter: "blur(10px) saturate(130%)",
        WebkitBackdropFilter: "blur(10px) saturate(130%)",
        display: "flex", alignItems: "flex-end", justifyContent: "center", padding: 16,
        animation: "nlFade 0.35s ease",
      }}
    >
      <style>{`
        @keyframes nlFade { from { opacity: 0 } to { opacity: 1 } }
        @keyframes nlUp { from { transform: translateY(18px) scale(0.98); opacity: 0 } to { transform: none; opacity: 1 } }
        /* Pomalu putující odlesk, aby sklo působilo živě, ne jako plochá fólie */
        @keyframes nlSheen {
          0%   { transform: translate3d(-18%, -12%, 0) }
          50%  { transform: translate3d(14%, 10%, 0) }
          100% { transform: translate3d(-18%, -12%, 0) }
        }
        @media (min-width: 600px) { .nl-wrap { align-items: center !important } }
        @media (prefers-reduced-motion: reduce) {
          .nl-card, .nl-wrap, .nl-sheen { animation: none !important }
        }
      `}</style>

      <div
        className="nl-card"
        onClick={e => e.stopPropagation()}
        style={{
          position: "relative", maxWidth: 440, width: "100%",
          borderRadius: 28, overflow: "hidden",
          // Sklo: poloprůhledná vrstva, která rozostřuje a prosvětluje, co je pod ní
          background: "linear-gradient(145deg, rgba(255,255,255,0.16), rgba(255,255,255,0.05))",
          backdropFilter: "blur(26px) saturate(180%)",
          WebkitBackdropFilter: "blur(26px) saturate(180%)",
          border: "1px solid rgba(255,255,255,0.18)",
          boxShadow: [
            "0 28px 70px rgba(0,0,0,0.5)",
            "inset 0 1px 0 rgba(255,255,255,0.35)",
            "inset 0 -1px 0 rgba(255,255,255,0.06)",
          ].join(", "),
          animation: "nlUp 0.4s cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        {/* Barevné odlesky pod sklem – dávají mu hloubku */}
        <div
          className="nl-sheen"
          aria-hidden="true"
          style={{
            position: "absolute", inset: "-30%", pointerEvents: "none",
            background:
              "radial-gradient(42% 38% at 28% 18%, rgba(201,168,76,0.30), transparent 70%)," +
              "radial-gradient(38% 34% at 78% 78%, rgba(160,140,255,0.18), transparent 70%)",
            animation: "nlSheen 18s ease-in-out infinite",
          }}
        />
        {/* Světlá hrana nahoře, jako lom světla na okraji skla */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute", top: 0, left: 0, right: 0, height: 90, pointerEvents: "none",
            background: "linear-gradient(to bottom, rgba(255,255,255,0.14), transparent)",
          }}
        />

        <div style={{ position: "relative", padding: "32px 28px 26px" }}>
          <button onClick={zavri} aria-label="Zavřít"
            style={{
              position: "absolute", top: 10, right: 12, width: 30, height: 30,
              display: "flex", alignItems: "center", justifyContent: "center",
              borderRadius: "50%", cursor: "pointer", fontSize: 18, lineHeight: 1,
              background: "rgba(255,255,255,0.10)",
              border: "1px solid rgba(255,255,255,0.16)",
              color: "rgba(255,255,255,0.7)",
            }}>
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
              boxShadow: "0 6px 20px rgba(0,0,0,0.35)",
            }}
          />

          <h3 style={{ fontSize: 22, fontWeight: "normal", color: "#fff", margin: "0 0 8px", fontFamily: "Georgia, serif", textAlign: "center" }}>
            Zůstaňme ve spojení
          </h3>
          <p style={{ fontSize: 14, color: "rgba(255,255,255,0.62)", lineHeight: 1.75, margin: "0 0 22px", fontFamily: "Georgia, serif", textAlign: "center" }}>
            Nové díly, termíny a myšlenky od Ivety. Bez spamu.
          </p>

          <NewsletterForm source="popup" dark onDone={() => { zapamatuj(true); setTimeout(() => setOpen(false), 2200); }} />
        </div>
      </div>
    </div>
  );
}
