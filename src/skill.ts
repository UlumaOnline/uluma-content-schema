/**
 * De skill onderaan een artikel, sinds v1.10.0.
 *
 * Bedacht voor de weggevers op Instagram: een post over een probleem met AI,
 * "reageer met BRON", en wie reageert krijgt een DM met de link naar het
 * artikel. Onderaan dat artikel staat de skill: de prompt om te kopiëren, het
 * bestand om te downloaden en hoe je hem installeert. Wie de skill wil, komt
 * dus eerst langs het stuk.
 *
 * Een veld en geen bloktype, om dezelfde reden als `ctaBand`: er is er hooguit
 * één en hij staat altijd op dezelfde plek.
 *
 * - `keyword` is het woord uit de Instagram-post (`BRON`). Optioneel: een
 *   skill hoeft niet via Instagram te komen.
 * - `prompt` is de versie die in elke chatbot werkt, om te kopiëren.
 * - `file` is de volledige inhoud van `SKILL.md`, frontmatter incluis. De site
 *   pakt hem in een zip met een map eromheen, want zo wil Claude hem hebben.
 * - `files` zijn de bestanden naast `SKILL.md`, sinds v1.11.0: een skill die
 *   naar `referenties/voorbeeld.md` verwijst, heeft dat bestand nodig. Alleen
 *   tekst, want de inhoud staat in de database en in de editor.
 * - De installatie-uitleg staat niet in de content maar per site in de code:
 *   die is voor elke skill gelijk.
 *
 * **Live of niet beslist Uluma Systems.** De view geeft een skill alleen door
 * als hij af is én op live staat; `get_preview` geeft hem ook als hij nog
 * verborgen is, met `live: false`. Zo is de voorbeeldlink van een artikel dat
 * al online staat de testlink van zijn skill.
 */

import { z } from "zod";

/**
 * De mapnaam van een skill, zoals Claude hem verwacht: kleine letters, cijfers
 * en koppeltekens, hooguit 64 tekens. Uit de `name:` in de frontmatter van
 * `SKILL.md` als die er een is, anders uit de reservenaam.
 */
export function skillFolderName(file: string, fallback: string): string {
  const frontmatter = /^\s*---\r?\n([\s\S]*?)\r?\n---/.exec(file)?.[1] ?? "";
  const name = /^name:\s*["']?([^"'\r\n]+?)["']?\s*$/m.exec(frontmatter)?.[1] ?? fallback;
  const slug = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/, "");
  return slug || "skill";
}

/**
 * Wat er aan de frontmatter van `SKILL.md` ontbreekt om in Claude te laden.
 * Leeg als hij in orde is. Geen schemaregel: een skill die Claude weigert is
 * jammer, maar geen reden om de build van de hele site te laten vallen. De
 * editor toont het als waarschuwing.
 */
export function skillFileProblems(file: string): string[] {
  const frontmatter = /^\s*---\r?\n([\s\S]*?)\r?\n---/.exec(file)?.[1];
  if (frontmatter === undefined) {
    return ["SKILL.md begint niet met een frontmatter tussen twee regels ---"];
  }
  const problems: string[] = [];
  if (!/^name:\s*\S/m.test(frontmatter)) problems.push("de frontmatter mist name:");
  if (!/^description:\s*\S/m.test(frontmatter)) problems.push("de frontmatter mist description:");
  return problems;
}

// ── De bestanden naast SKILL.md ─────────────────────────────────────────────

/** Een tekstbestand naast `SKILL.md`. `path` is relatief aan de map van de skill. */
export interface SkillFile {
  path: string;
  text: string;
}

export const SKILL_MAX_FILES = 20;
export const SKILL_MAX_PATH = 120;
/** Van de hele skill, uitgepakt. De inhoud staat in de pagina zelf. */
export const SKILL_MAX_BYTES = 500_000;

/**
 * Een pad dat op elk systeem uitpakt binnen de map van de skill: geen `..`,
 * geen schuine streep vooraan, geen verborgen bestand, geen punt of spatie aan
 * het eind van een naam. `skill_json` in Uluma Systems heeft hetzelfde patroon;
 * lopen die uit elkaar, dan laat de view iets door waar de build op omvalt.
 */
export const SKILL_PATH_PATTERN =
  /^[A-Za-z0-9_]([A-Za-z0-9._ -]*[A-Za-z0-9_-])?(\/[A-Za-z0-9_]([A-Za-z0-9._ -]*[A-Za-z0-9_-])?)*$/;

/** Wat er mis is met de extra bestanden, in gewone taal. Leeg als ze kloppen. */
export function skillFilesProblems(files: readonly SkillFile[]): string[] {
  const problems: string[] = [];
  if (files.length > SKILL_MAX_FILES) {
    problems.push(`${files.length} extra bestanden; het maximum is ${SKILL_MAX_FILES}`);
  }
  const paths = files.map((file) => file.path.toLowerCase());
  files.forEach(({ path, text }, i) => {
    const lower = path.toLowerCase();
    if (path === "") problems.push(`extra bestand ${i + 1} heeft geen naam`);
    else if (path.length > SKILL_MAX_PATH) {
      problems.push(`de naam "${path.slice(0, 40)}…" is langer dan ${SKILL_MAX_PATH} tekens`);
    } else if (!SKILL_PATH_PATTERN.test(path)) {
      problems.push(
        `"${path}" kan geen bestandsnaam zijn: gebruik letters zonder accent, cijfers, punten, streepjes en spaties, met / voor een map`,
      );
    } else if (lower === "skill.md") {
      problems.push("SKILL.md heeft een eigen veld en hoort niet bij de extra bestanden");
    } else if (paths.indexOf(lower) !== i) {
      problems.push(`"${path}" staat er twee keer in`);
    } else if (lower.startsWith("skill.md/") || paths.some((other) => other.startsWith(`${lower}/`))) {
      problems.push(`"${path}" gebruikt dezelfde naam voor een bestand en een map`);
    }
    // Dezelfde witruimte als `btrim` in de view, en dus geen `trim()`: die telt
    // ook een harde spatie, en dan keurt de build af wat de view doorgaf.
    if (!/[^ \t\r\n]/.test(text)) problems.push(`"${path || `extra bestand ${i + 1}`}" is leeg`);
  });
  return problems;
}

/** Wat de codegen eist: alles gevuld behalve het trefwoord en de extra bestanden. */
export const zSkillStrict = z.object({
  keyword: z.string().min(1).max(40).optional(),
  name: z.string().min(1).max(80),
  text: z.string().min(1).max(600),
  prompt: z.string().min(1),
  file: z.string().min(1),
  files: z
    .array(z.object({ path: z.string(), text: z.string() }))
    .superRefine((files, ctx) => {
      for (const message of skillFilesProblems(files)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message });
      }
    })
    .optional(),
});

/** De voorbeeldweergave: dezelfde vorm, plus of hij al live staat. */
export const zSkillPreview = z.object({
  keyword: z
    .string()
    .nullish()
    .transform((value) => value || undefined),
  name: z.string(),
  text: z.string(),
  prompt: z.string(),
  file: z.string(),
  files: z
    .array(z.object({ path: z.string(), text: z.string() }))
    .nullish()
    .transform((value) => value ?? undefined),
  live: z.boolean().optional(),
});

export type ArticleSkill = z.infer<typeof zSkillStrict>;
export type PreviewSkill = z.infer<typeof zSkillPreview>;

// ── Het downloadbestand ─────────────────────────────────────────────────────

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Een zip met `<map>/SKILL.md` en de extra bestanden ernaast, het formaat dat
 * Claude bij "Skill uploaden" verwacht. Ongecomprimeerd (methode 0): het gaat
 * om een paar kilobyte tekst en zo is er geen afhankelijkheid nodig, in de
 * browser noch in Node.
 *
 * In de browser gemaakt en niet bij de build, zodat de voorbeeldweergave
 * precies hetzelfde bestand aanbiedt als de live pagina.
 */
export function skillZip(
  file: string,
  folder: string,
  files: readonly SkillFile[] = [],
): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  // 1 januari 2026, 00:00 in DOS-tijd: een vaste datum, dus een vast bestand.
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  const entries = [{ path: "SKILL.md", text: file }, ...files];
  for (const entry of entries) {
    const name = encoder.encode(`${folder}/${entry.path}`);
    const data = encoder.encode(entry.text);
    const crc = crc32(data);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true); // versie nodig om uit te pakken
    local.setUint16(6, 0x0800, true); // bit 11: bestandsnaam is UTF-8
    local.setUint16(8, 0, true); // methode: opgeslagen
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    locals.push(new Uint8Array(local.buffer), name, data);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(8, 0x0800, true);
    central.setUint16(10, 0, true);
    central.setUint16(12, dosTime, true);
    central.setUint16(14, dosDate, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, data.length, true);
    central.setUint32(24, data.length, true);
    central.setUint16(28, name.length, true);
    // extra, commentaar, schijf, interne en externe attributen: allemaal 0
    central.setUint32(42, offset, true); // offset van de lokale kop
    centrals.push(new Uint8Array(central.buffer), name);

    offset += 30 + name.length + data.length;
  }

  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centrals.reduce((sum, part) => sum + part.length, 0), true);
  end.setUint32(16, offset, true);

  return concat([...locals, ...centrals, new Uint8Array(end.buffer)]);
}

function concat(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

// ── Een bestaande zip inlezen ───────────────────────────────────────────────

/** Rommel die macOS en Windows meepakken; hoort niet bij de skill. */
const JUNK = /(^|\/)(__MACOSX\/|\.DS_Store$|\._[^/]*$|Thumbs\.db$|desktop\.ini$)/i;

/**
 * Leest een kant-en-klare skill-zip: `SKILL.md` en de bestanden ernaast, met of
 * zonder map eromheen. Gooit een `Error` met een Nederlandse melding voor de
 * redacteur als de zip geen skill is. Liever weigeren dan iets weglaten: een
 * skill waar stil een bestand uit verdween, werkt bij de lezer niet.
 *
 * De maximale omvang geldt voor wat er echt uitkomt en niet voor wat de zip
 * over zichzelf zegt, zodat een kleine zip niet het geheugen vult.
 */
export async function readSkillZip(
  bytes: Uint8Array,
): Promise<{ file: string; files: SkillFile[] }> {
  const broken = () => new Error("Dit bestand is geen leesbare zip.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // De eindkop staat achteraan, met hooguit 65535 bytes commentaar erachter.
  let end = bytes.length - 22;
  const earliest = Math.max(0, end - 0xffff);
  while (end >= earliest && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < earliest || end < 0) throw broken();

  const entries: { path: string; method: number; start: number; size: number; crc: number }[] = [];
  try {
    const count = view.getUint16(end + 10, true);
    let at = view.getUint32(end + 16, true);
    for (let i = 0; i < count; i++) {
      if (view.getUint32(at, true) !== 0x02014b50) throw broken();
      const flags = view.getUint16(at + 8, true);
      const nameLength = view.getUint16(at + 28, true);
      const local = view.getUint32(at + 42, true);
      const path = new TextDecoder()
        .decode(bytes.subarray(at + 46, at + 46 + nameLength))
        .replace(/\\/g, "/");
      if (!path.endsWith("/") && !JUNK.test(path)) {
        if (flags & 1) throw new Error("Deze zip heeft een wachtwoord. Maak er een zonder.");
        entries.push({
          path,
          method: view.getUint16(at + 10, true),
          crc: view.getUint32(at + 16, true),
          size: view.getUint32(at + 20, true),
          start: local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true),
        });
      }
      at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
  } catch (cause) {
    throw cause instanceof RangeError ? broken() : cause;
  }

  const manifests = entries.filter((entry) => /(^|\/)SKILL\.md$/i.test(entry.path));
  const depth = (path: string) => path.split("/").length;
  const manifest = manifests.sort((a, b) => depth(a.path) - depth(b.path))[0];
  if (!manifest) throw new Error("Er zit geen SKILL.md in deze zip.");
  if (manifests.filter((entry) => depth(entry.path) === depth(manifest.path)).length > 1) {
    throw new Error("Er zitten meerdere skills in deze zip. Maak een zip met één skill.");
  }
  const root = manifest.path.slice(0, -"SKILL.md".length);
  const outside = entries.find((entry) => !entry.path.startsWith(root));
  if (outside) throw new Error(`"${outside.path}" staat buiten de map van de skill.`);
  if (entries.length - 1 > SKILL_MAX_FILES) {
    throw new Error(
      `Er zitten ${entries.length - 1} bestanden naast SKILL.md; het maximum is ${SKILL_MAX_FILES}.`,
    );
  }

  let left = SKILL_MAX_BYTES;
  let file = "";
  const files: SkillFile[] = [];
  for (const entry of entries) {
    const path = entry.path.slice(root.length);
    const packed = bytes.subarray(entry.start, entry.start + entry.size);
    const data = await unpack(packed, entry.method, left, path);
    left -= data.length;
    if (packed.length !== entry.size || crc32(data) !== entry.crc) {
      throw new Error(`"${path}" is beschadigd in deze zip.`);
    }
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(data);
      if (text.includes("\0")) throw new Error();
    } catch {
      throw new Error(`"${path}" is geen tekstbestand. Een skill op de site kan alleen tekst bevatten.`);
    }
    if (entry === manifest) file = text;
    else files.push({ path, text });
  }

  const problems = skillFilesProblems(files);
  if (problems.length > 0) throw new Error(`Deze zip kan niet: ${problems.join("; ")}.`);
  return { file, files: files.sort((a, b) => (a.path < b.path ? -1 : 1)) };
}

async function unpack(
  packed: Uint8Array,
  method: number,
  max: number,
  path: string,
): Promise<Uint8Array> {
  const tooBig = () =>
    new Error(`Deze skill is groter dan ${SKILL_MAX_BYTES / 1000} kB uitgepakt.`);
  if (method === 0) {
    if (packed.length > max) throw tooBig();
    return packed;
  }
  if (method !== 8) throw new Error(`"${path}" is ingepakt op een manier die we niet kunnen lezen.`);

  const reader = new Blob([new Uint8Array(packed)])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"))
    .getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    let chunk;
    try {
      chunk = await reader.read();
    } catch {
      throw new Error(`"${path}" is beschadigd in deze zip.`);
    }
    if (chunk.done) return concat(parts);
    size += chunk.value.length;
    if (size > max) {
      await reader.cancel();
      throw tooBig();
    }
    parts.push(chunk.value);
  }
}
