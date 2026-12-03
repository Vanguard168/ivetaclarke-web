/**
 * Epizody spravované z administrace (tabulka `episodes`).
 *
 * Dokud tabulka neexistuje nebo je prázdná, web použije záložní seznamy
 * zadrátované v kódu – sekce tedy nikdy nezůstane prázdná.
 */

export const EPISODE_SECTIONS = [
  { id: "videa",      label: "Videa – rozhovory a pořady", media: "youtube" },
  { id: "zamyslnik2", label: "Podcast – Zámyslník 2.0 (video)", media: "youtube" },
  { id: "zamyslnik",  label: "Podcast – Zámyslník Ivety Clarke (audio)", media: "spotify" },
  { id: "hosty",      label: "Podcast – Zámyslník s hosty (audio)", media: "spotify" },
] as const;

export type EpisodeSection = typeof EPISODE_SECTIONS[number]["id"];

export type Episode = {
  id: string;
  section: EpisodeSection;
  media_id: string;
  title: string;
  published_at: string | null;
  sort_order: number;
};

export function sectionMedia(section: string): "youtube" | "spotify" {
  return EPISODE_SECTIONS.find(s => s.id === section)?.media ?? "youtube";
}

export function sectionLabel(section: string): string {
  return EPISODE_SECTIONS.find(s => s.id === section)?.label ?? section;
}

/**
 * Z vloženého odkazu vytáhne samotné ID. Bere celou URL i holé ID, aby
 * šlo odkaz jen zkopírovat z prohlížeče.
 *
 * YouTube: watch?v=ID, youtu.be/ID, /embed/ID, /live/ID, /shorts/ID
 * Spotify: open.spotify.com/episode/ID (i s ?si=...)
 */
export function extractMediaId(input: string, media: "youtube" | "spotify"): string | null {
  const raw = (input || "").trim();
  if (!raw) return null;

  if (media === "youtube") {
    const m = raw.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/live\/|\/shorts\/)([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
    return /^[A-Za-z0-9_-]{11}$/.test(raw) ? raw : null;
  }

  const m = raw.match(/episode\/([A-Za-z0-9]{22})/);
  if (m) return m[1];
  return /^[A-Za-z0-9]{22}$/.test(raw) ? raw : null;
}
