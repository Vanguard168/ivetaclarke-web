import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

/**
 * Odhlášení z newsletteru přes odkaz v patičce. Záměrně bez přihlášení –
 * jednorázový token v odkazu stačí a odhlášení musí jít na jedno kliknutí.
 */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  const base = new URL("/odhlaseni", req.nextUrl.origin);

  if (!token) {
    base.searchParams.set("stav", "chyba");
    return NextResponse.redirect(base);
  }

  const db = createServerClient();
  const { data, error } = await db
    .from("newsletter_subscribers")
    .update({ unsubscribed_at: new Date().toISOString() })
    .eq("token", token)
    .select("email")
    .maybeSingle();

  if (error || !data) {
    base.searchParams.set("stav", error ? "chyba" : "neznamy");
  } else {
    base.searchParams.set("stav", "ok");
    base.searchParams.set("email", data.email);
  }
  return NextResponse.redirect(base);
}
