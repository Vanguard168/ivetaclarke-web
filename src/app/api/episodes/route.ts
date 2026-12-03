import { NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

/**
 * Veřejný výpis epizod pro web. Když tabulka `episodes` ještě neexistuje,
 * vrátí prázdný seznam a stránka použije záložní seznamy z kódu.
 */
export async function GET() {
  const db = createServerClient();
  const { data, error } = await db
    .from("episodes")
    .select("id, section, media_id, title, published_at, sort_order")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  if (error) {
    console.warn("episodes nedostupné:", error.message);
    return NextResponse.json({ episodes: [] });
  }
  return NextResponse.json({ episodes: data ?? [] });
}
