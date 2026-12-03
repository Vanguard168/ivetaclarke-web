import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase-server";
import { createClient } from "@supabase/supabase-js";
import { EPISODE_SECTIONS, extractMediaId, sectionMedia } from "@/lib/episodes";

async function verifyAdmin(req: NextRequest) {
  try {
    const jwt = req.headers.get("authorization")?.replace("Bearer ", "");
    if (!jwt) return null;
    const userClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { global: { headers: { Authorization: `Bearer ${jwt}` } } }
    );
    const { data } = await userClient.auth.getUser();
    if (!data?.user) return null;
    const db = createServerClient();
    const { data: profile } = await db.from("profiles").select("role").eq("id", data.user.id).single();
    return profile?.role === "admin" ? data.user : null;
  } catch { return null; }
}

const MISSING_TABLE =
  "Tabulka episodes v databázi chybí. Spusťte prosím migraci (SQL najdete v nápovědě u této sekce).";

function isMissingTable(e: { code?: string; message?: string }) {
  return e?.code === "PGRST205" || e?.code === "42P01" || /schema cache|does not exist/i.test(e?.message ?? "");
}

export async function GET(req: NextRequest) {
  if (!(await verifyAdmin(req))) return NextResponse.json({ error: "Přístup odepřen." }, { status: 403 });
  const db = createServerClient();
  const { data, error } = await db
    .from("episodes")
    .select("id, section, media_id, title, published_at, sort_order, created_at")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json(
      isMissingTable(error) ? { episodes: [], warning: MISSING_TABLE } : { error: error.message },
      { status: isMissingTable(error) ? 200 : 500 },
    );
  }
  return NextResponse.json({ episodes: data ?? [] });
}

export async function POST(req: NextRequest) {
  if (!(await verifyAdmin(req))) return NextResponse.json({ error: "Přístup odepřen." }, { status: 403 });

  const { section, url, title, publishedAt } = await req.json();

  if (!EPISODE_SECTIONS.some(s => s.id === section)) {
    return NextResponse.json({ error: "Neplatná sekce." }, { status: 400 });
  }
  if (!title?.trim()) return NextResponse.json({ error: "Vyplňte název." }, { status: 400 });

  const media = sectionMedia(section);
  const mediaId = extractMediaId(url ?? "", media);
  if (!mediaId) {
    return NextResponse.json({
      error: media === "youtube"
        ? "Z odkazu se nepodařilo přečíst ID videa. Vložte odkaz na YouTube, např. https://www.youtube.com/watch?v=XXXXXXXXXXX"
        : "Z odkazu se nepodařilo přečíst ID epizody. Vložte odkaz na Spotify, např. https://open.spotify.com/episode/XXXXXXXXXXXXXXXXXXXXXX",
    }, { status: 400 });
  }

  const db = createServerClient();

  // Nová epizoda jde na začátek své sekce.
  const { data: top } = await db
    .from("episodes").select("sort_order").eq("section", section)
    .order("sort_order", { ascending: true }).limit(1).maybeSingle();

  const { data: created, error } = await db
    .from("episodes")
    .insert({
      section,
      media_id: mediaId,
      title: title.trim(),
      published_at: publishedAt || null,
      sort_order: (top?.sort_order ?? 0) - 1,
    })
    .select("id")
    .single();

  if (error) {
    if (isMissingTable(error)) return NextResponse.json({ error: MISSING_TABLE }, { status: 400 });
    if (error.code === "23505") return NextResponse.json({ error: "Tahle epizoda už v sekci je." }, { status: 400 });
    console.error("Episode insert failed:", error);
    return NextResponse.json({ error: "Epizodu se nepodařilo uložit." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, id: created.id, mediaId });
}

export async function PATCH(req: NextRequest) {
  if (!(await verifyAdmin(req))) return NextResponse.json({ error: "Přístup odepřen." }, { status: 403 });

  const { id, title, publishedAt, move } = await req.json();
  if (!id) return NextResponse.json({ error: "Chybí id." }, { status: 400 });

  const db = createServerClient();

  // Posun nahoru/dolů = prohození pořadí se sousedem ve stejné sekci.
  if (move === "up" || move === "down") {
    const { data: cur } = await db.from("episodes").select("id, section, sort_order").eq("id", id).single();
    if (!cur) return NextResponse.json({ error: "Epizoda nenalezena." }, { status: 404 });

    const { data: neighbour } = await db
      .from("episodes")
      .select("id, sort_order")
      .eq("section", cur.section)
      [move === "up" ? "lt" : "gt"]("sort_order", cur.sort_order)
      .order("sort_order", { ascending: move !== "up" })
      .limit(1)
      .maybeSingle();

    if (!neighbour) return NextResponse.json({ ok: true });

    await db.from("episodes").update({ sort_order: neighbour.sort_order }).eq("id", cur.id);
    await db.from("episodes").update({ sort_order: cur.sort_order }).eq("id", neighbour.id);
    return NextResponse.json({ ok: true });
  }

  const update: Record<string, unknown> = {};
  if (title !== undefined) update.title = String(title).trim();
  if (publishedAt !== undefined) update.published_at = publishedAt || null;

  const { error } = await db.from("episodes").update(update).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  if (!(await verifyAdmin(req))) return NextResponse.json({ error: "Přístup odepřen." }, { status: 403 });
  const { id } = await req.json();
  if (!id) return NextResponse.json({ error: "Chybí id." }, { status: 400 });

  const db = createServerClient();
  const { error } = await db.from("episodes").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
