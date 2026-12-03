import { createClient } from "@supabase/supabase-js";

export function createServerClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
      global: {
        // Next.js obaluje globální fetch a GET dotazy si ukládá do datové cache.
        // supabase-js přes něj posílá i čtení z databáze, takže se odpovědi
        // zasekly na starých datech (nová epizoda z administrace se neobjevila).
        // Tohle vynutí, že se data berou vždy čerstvá.
        fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
      },
    }
  );
}
