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

/** Wat de codegen eist: alles gevuld behalve het trefwoord. */
export const zSkillStrict = z.object({
  keyword: z.string().min(1).max(40).optional(),
  name: z.string().min(1).max(80),
  text: z.string().min(1).max(600),
  prompt: z.string().min(1),
  file: z.string().min(1),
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
 * Een zip met `<map>/SKILL.md`, het formaat dat Claude bij "Skill uploaden"
 * verwacht. Ongecomprimeerd (methode 0): het bestand is een paar kilobyte en
 * zo is er geen afhankelijkheid nodig, in de browser noch in Node.
 *
 * In de browser gemaakt en niet bij de build, zodat de voorbeeldweergave
 * precies hetzelfde bestand aanbiedt als de live pagina.
 */
export function skillZip(file: string, folder: string): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const name = encoder.encode(`${folder}/SKILL.md`);
  const data = encoder.encode(file);
  const crc = crc32(data);
  // 1 januari 2026, 00:00 in DOS-tijd: een vaste datum, dus een vast bestand.
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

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
  central.setUint32(42, 0, true); // offset van de lokale kop

  const centralOffset = 30 + name.length + data.length;
  const centralSize = 46 + name.length;
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, 1, true);
  end.setUint16(10, 1, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, centralOffset, true);

  const parts = [
    new Uint8Array(local.buffer),
    name,
    data,
    new Uint8Array(central.buffer),
    name,
    new Uint8Array(end.buffer),
  ];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
