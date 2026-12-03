import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase-server";
import { createClient } from "@supabase/supabase-js";
import { sendNewsletter, type NewsletterRecipient } from "@/lib/email";
import { logEmail } from "@/lib/email-log";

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

/** Příjemci = registrované účty, které mají e-mail. */
async function loadRecipients(): Promise<NewsletterRecipient[]> {
  const db = createServerClient();
  const { data: profiles } = await db.from("profiles").select("id, first_name, last_name");
  const names = Object.fromEntries(
    (profiles ?? []).map(p => [p.id as string, [p.first_name, p.last_name].filter(Boolean).join(" ")])
  );

  const { data: list } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const seen = new Set<string>();
  const out: NewsletterRecipient[] = [];
  for (const u of list?.users ?? []) {
    const email = u.email?.trim().toLowerCase();
    if (!email || seen.has(email)) continue;
    seen.add(email);
    out.push({ email, name: names[u.id] ?? null });
  }
  return out;
}

/** Kolik lidí newsletter dostane – admin to vidí dřív, než klikne na odeslat. */
export async function GET(req: NextRequest) {
  if (!(await verifyAdmin(req))) return NextResponse.json({ error: "Přístup odepřen." }, { status: 403 });
  const recipients = await loadRecipients();
  return NextResponse.json({ count: recipients.length, recipients: recipients.map(r => r.email) });
}

export async function POST(req: NextRequest) {
  const admin = await verifyAdmin(req);
  if (!admin) return NextResponse.json({ error: "Přístup odepřen." }, { status: 403 });

  const { subject, body, testEmail } = await req.json();
  if (!subject?.trim()) return NextResponse.json({ error: "Vyplňte předmět." }, { status: 400 });
  if (!body?.trim()) return NextResponse.json({ error: "Vyplňte text e-mailu." }, { status: 400 });

  // Zkušební odeslání jde jen na jednu adresu – nic hromadného se nerozešle.
  const recipients: NewsletterRecipient[] = testEmail
    ? [{ email: String(testEmail).trim(), name: null }]
    : await loadRecipients();

  if (!recipients.length) {
    return NextResponse.json({ error: "Není komu poslat – žádný účet nemá e-mail." }, { status: 400 });
  }

  try {
    const { sent, failed } = await sendNewsletter({ subject: subject.trim(), body, recipients });

    if (!testEmail) {
      await logEmail({
        screeningRequestId: null,
        kind: "newsletter",
        recipient: `${sent} příjemců`,
        error: failed.length ? `Neodesláno ${failed.length}: ${failed.map(f => f.email).join(", ")}` : null,
      });
    }

    return NextResponse.json({ ok: true, test: !!testEmail, sent, failed });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("Newsletter failed:", msg);
    return NextResponse.json({ error: `Rozeslání se nezdařilo: ${msg}` }, { status: 500 });
  }
}
