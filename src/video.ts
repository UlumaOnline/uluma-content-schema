/**
 * YouTube-video's in een artikel: van wat een redacteur plakt naar wat een
 * renderer nodig heeft.
 *
 * Het `video`-blok bewaart de video-ID en niet de URL. Een URL kan alles
 * zijn, en een renderer die hem rechtstreeks in een `<iframe src>` zet, laadt
 * dan elke pagina die iemand in de CMS of via de MCP aanlevert. Een ID van elf
 * tekens uit een vaste set kan dat niet, en de embed-URL bouwen we hier zelf.
 *
 * Systems en de MCP gebruiken `parseYouTubeUrl` om een geplakte link om te
 * zetten; de sites en de voorbeeldweergave gebruiken `youtubeEmbedUrl` en
 * `youtubeThumbnail`. Zo kijken ze alle drie naar dezelfde speler.
 */

/** Een YouTube-video-ID: altijd elf tekens uit `A-Z a-z 0-9 _ -`. */
export const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

export interface ParsedYouTubeUrl {
  id: string;
  /** Beginpunt in seconden, uit `?t=` of `?start=`. Alleen als het er staat. */
  start?: number;
}

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

/** Paden waar de ID het tweede segment is: `/shorts/ID`, `/embed/ID`, … */
const ID_PATH_PREFIXES = new Set(["shorts", "embed", "live", "v", "e"]);

/**
 * Haalt de video-ID (en een eventueel beginpunt) uit wat iemand plakt.
 *
 * Begrijpt `youtube.com/watch?v=…`, `youtu.be/…`, `/shorts/…`, `/embed/…`,
 * `/live/…`, de nocookie-variant, de mobiele en de muziek-site, en een kale
 * ID van elf tekens. Een link zonder `https://` mag ook, want zo kopieert
 * niet iedereen hem.
 *
 * Geeft `null` als het geen YouTube-video is, ook voor een kanaal of een
 * afspeellijst zonder video erin. Liever een duidelijke "dit is geen video"
 * dan een blok dat stilletjes iets anders toont dan bedoeld.
 */
export function parseYouTubeUrl(input: string): ParsedYouTubeUrl | null {
  const raw = input.trim();
  if (YOUTUBE_ID_PATTERN.test(raw)) return { id: raw };

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);
  let id: string | undefined;

  if (host === "youtu.be" || host === "www.youtu.be") {
    id = segments[0];
  } else if (YOUTUBE_HOSTS.has(host)) {
    if (segments[0] === "watch") id = url.searchParams.get("v") ?? undefined;
    else if (segments[0] && ID_PATH_PREFIXES.has(segments[0])) id = segments[1];
  }

  if (!id || !YOUTUBE_ID_PATTERN.test(id)) return null;

  const start = parseStart(url.searchParams.get("t") ?? url.searchParams.get("start"));
  return start ? { id, start } : { id };
}

/** `90`, `90s`, `1m30s` en `1h2m3s` → seconden. Nul of onleesbaar → geen beginpunt. */
function parseStart(value: string | null): number | undefined {
  if (!value) return undefined;
  if (/^\d+s?$/.test(value)) return Number.parseInt(value, 10) || undefined;
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);
  if (!match || match[0] === "") return undefined;
  const [, h = "0", m = "0", s = "0"] = match;
  const total = Number(h) * 3600 + Number(m) * 60 + Number(s);
  return total > 0 ? total : undefined;
}

/**
 * De URL voor de `<iframe>`. Altijd `youtube-nocookie.com`: die zet geen
 * cookies tot er op afspelen wordt gedrukt.
 *
 * `autoplay` is bedoeld voor de klik-om-te-laden-vorm: de bezoeker heeft al op
 * de afspeelknop van de thumbnail gedrukt, en hoort niet nog een keer te
 * moeten klikken. Zet hem niet aan voor een iframe die meteen op de pagina
 * staat.
 */
export function youtubeEmbedUrl(
  id: string,
  options: { start?: number; autoplay?: boolean } = {},
): string {
  const params = new URLSearchParams({ rel: "0" });
  if (options.autoplay) params.set("autoplay", "1");
  if (options.start) params.set("start", String(Math.floor(options.start)));
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?${params}`;
}

/**
 * De stilstaande afbeelding voor vóór de klik.
 *
 * `hqdefault` (480×360) en niet `maxresdefault`: die laatste bestaat niet voor
 * elke video, en dan krijg je een grijs plaatje van YouTube in plaats van een
 * 404 waar je op kunt reageren. `hqdefault` is 4:3 met zwarte balken; zet hem
 * met `object-fit: cover` in een 16:9-vlak en die vallen weg.
 */
export function youtubeThumbnail(id: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
}

/** De gewone kijklink, voor een `<noscript>`-vangnet of een link onder de speler. */
export function youtubeWatchUrl(id: string, start?: number): string {
  const params = new URLSearchParams({ v: id });
  if (start) params.set("t", `${Math.floor(start)}s`);
  return `https://www.youtube.com/watch?${params}`;
}
