import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase-server";
import { randomUUID } from "crypto";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Veřejné přihlášení k odběru newsletteru (rozcestník /links i vyskakovací okno).
 * Opakované přihlášení stejné adresy nic nerozbije – jen obnoví dřívější odhlášení.
 */
export async function POST(req: NextRequest) {
  const { email, name, source } = await req.json().catch(() => ({}));

  const addr = String(email ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(addr)) {
    return NextResponse.json({ error: "Zadejte prosím platnou e-mailovou adresu." }, { status: 400 });
  }

  const db = createServerClient();

  const { data: existing, error: readErr } = await db
    .from("newsletter_subscribers")
    .select("id, unsubscribed_at")
    .eq("email", addr)
    .maybeSingle();

  if (readErr) {
    console.error("newsletter_subscribers read failed:", readErr.message);
    return NextResponse.json({ error: "Přihlášení se nepodařilo uložit. Zkuste to prosím znovu." }, { status: 500 });
  }

  if (existing) {
    // Už tu je – pokud se dřív odhlásil, znovu ho zapneme.
    if (existing.unsubscribed_at) {
      await db.from("newsletter_subscribers")
        .update({ unsubscribed_at: null, subscribed_at: new Date().toISOString() })
        .eq("id", existing.id);
      return NextResponse.json({ ok: true, resubscribed: true });
    }
    return NextResponse.json({ ok: true, already: true });
  }

  const { error } = await db.from("newsletter_subscribers").insert({
    email: addr,
    name: (name ?? "").toString().trim() || null,
    source: ["links", "popup", "web"].includes(source) ? source : "web",
    token: randomUUID(),
  });

  if (error) {
    // Souběžné přihlášení stejné adresy – bereme jako úspěch.
    if (error.code === "23505") return NextResponse.json({ ok: true, already: true });
    console.error("newsletter_subscribers insert failed:", error.message);
    return NextResponse.json({ error: "Přihlášení se nepodařilo uložit. Zkuste to prosím znovu." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
