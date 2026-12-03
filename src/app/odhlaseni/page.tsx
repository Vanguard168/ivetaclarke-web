"use client";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

const C = { cream: "#FAF8F4", sand: "#E8DDD0", gold: "#C9A84C", dark: "#2C2C3E", muted: "#8A8070", text: "#3A3530", green: "#4CAF7C", red: "#C85050" };

function Obsah() {
  const q = useSearchParams();
  const stav = q.get("stav");
  const email = q.get("email");

  const { nadpis, text, barva } =
    stav === "ok"
      ? { nadpis: "Odhlášeno", barva: C.green,
          text: `Adresa ${email ?? ""} už od nás newsletter dostávat nebude. Mrzí nás to — kdykoli se můžete přihlásit znovu na ivetaclarke.com.` }
      : stav === "neznamy"
      ? { nadpis: "Odkaz už neplatí", barva: C.muted,
          text: "Tenhle odhlašovací odkaz neznáme. Nejspíš už jste odhlášení — pokud vám newsletter přesto chodí, napište na iveta@ivetaclarke.com a vyřešíme to." }
      : { nadpis: "Něco se pokazilo", barva: C.red,
          text: "Odhlášení se teď nepodařilo. Zkuste to prosím za chvíli znovu, nebo napište na iveta@ivetaclarke.com — odhlásíme vás ručně." };

  return (
    <div style={{ minHeight: "100vh", background: C.cream, display: "flex", alignItems: "center", justifyContent: "center", padding: "40px 20px", fontFamily: "Georgia, serif" }}>
      <div style={{ maxWidth: 520, width: "100%", background: "#fff", borderRadius: 20, border: `1px solid ${C.sand}`, padding: "40px 36px", textAlign: "center", boxShadow: "0 4px 32px rgba(44,44,62,0.06)" }}>
        <div style={{ width: 4, height: 40, background: barva, borderRadius: 2, margin: "0 auto 24px" }} />
        <h1 style={{ fontSize: 26, fontWeight: "normal", color: C.dark, margin: "0 0 14px" }}>{nadpis}</h1>
        <p style={{ fontSize: 15, color: C.muted, lineHeight: 1.8, margin: "0 0 28px" }}>{text}</p>
        <a href="/" style={{ display: "inline-block", padding: "13px 30px", borderRadius: 30, background: C.gold, color: "#1E1E2E", fontSize: 13, fontFamily: "Trebuchet MS, sans-serif", fontWeight: "bold", letterSpacing: "0.08em", textDecoration: "none" }}>
          ZPĚT NA WEB
        </a>
      </div>
    </div>
  );
}

export default function OdhlaseniPage() {
  return <Suspense fallback={null}><Obsah /></Suspense>;
}
