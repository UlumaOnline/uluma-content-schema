/**
 * De skill onderaan een artikel, sinds v1.10.0. Zie src/skill.ts.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  blogPostSchema,
  previewArticleSchema,
  skillFolderName,
  skillFileProblems,
  skillFilesProblems,
  skillZip,
  readSkillZip,
} from "../dist/index.js";

const FILE = `---
name: claim-verificatie
description: Controleert de bronnen en claims in een AI-antwoord.
---

# Claim-verificatie

Loop elke bewering na.
`;

const skill = {
  keyword: "BRON",
  name: "Claim-verificatie",
  text: "Plak een AI-antwoord en krijg per bewering te zien of hij klopt.",
  prompt: "Controleer elke bewering in het antwoord hieronder.",
  file: FILE,
};

const artikel = {
  slug: "waarom-verzint-ai-bronnen",
  title: "Waarom verzint AI bronnen?",
  description: "Omschrijving.",
  category: "AI in de praktijk",
  date: "2026-12-01",
  readingMinutes: 5,
  author: "davey",
  content: [{ type: "paragraph", text: "Tekst." }],
};

test("een artikel met een skill is geldig, zonder trefwoord ook", () => {
  const schema = blogPostSchema(["AI in de praktijk"]);
  assert.deepEqual(schema.parse({ ...artikel, skill }).skill, skill);
  const { keyword: _keyword, ...zonder } = skill;
  assert.doesNotThrow(() => schema.parse({ ...artikel, skill: zonder }));
});

test("de codegen weigert een halve skill", () => {
  const schema = blogPostSchema(["AI in de praktijk"]);
  assert.throws(() => schema.parse({ ...artikel, skill: { ...skill, file: "" } }));
  assert.throws(() => schema.parse({ ...artikel, skill: { ...skill, prompt: "" } }));
});

test("`live` gaat in de site-schema's niet mee, in de voorbeeldweergave wel", () => {
  const schema = blogPostSchema(["AI in de praktijk"]);
  assert.equal("live" in schema.parse({ ...artikel, skill: { ...skill, live: true } }).skill, false);
  const preview = previewArticleSchema.parse({
    kind: "blog",
    slug: "x",
    title: "x",
    skill: { ...skill, keyword: null, live: false },
  });
  assert.equal(preview.skill.live, false);
  assert.equal(preview.skill.keyword, undefined);
});

test("de mapnaam komt uit de frontmatter, anders uit de naam", () => {
  assert.equal(skillFolderName(FILE, "x"), "claim-verificatie");
  assert.equal(skillFolderName("# Geen frontmatter", "Stop slop (NL)"), "stop-slop-nl");
  assert.equal(skillFolderName('---\nname: "Mappentoets"\n---\n', "x"), "mappentoets");
  assert.equal(skillFolderName("", "!!!"), "skill");
});

test("de frontmatter-controle noemt wat Claude zal weigeren", () => {
  assert.deepEqual(skillFileProblems(FILE), []);
  assert.equal(skillFileProblems("# Alleen tekst").length, 1);
  assert.deepEqual(skillFileProblems("---\nname: x\n---\n"), ["de frontmatter mist description:"]);
});

test("de zip pakt uit tot <map>/SKILL.md met de oorspronkelijke tekst", () => {
  const dir = mkdtempSync(join(tmpdir(), "skill-"));
  const zip = join(dir, "skill.zip");
  const tekst = FILE + "Één ümlaut en een emoji 🔍.\n";
  writeFileSync(zip, skillZip(tekst, "claim-verificatie"));
  const list = execFileSync("unzip", ["-l", zip], { encoding: "utf8" });
  assert.match(list, /claim-verificatie\/SKILL\.md/);
  execFileSync("unzip", ["-t", zip]); // controleert de crc
  execFileSync("unzip", ["-q", zip, "-d", dir]);
  assert.equal(readFileSync(join(dir, "claim-verificatie", "SKILL.md"), "utf8"), tekst);
});

// ── Extra bestanden, sinds v1.11.0 ──────────────────────────────────────────

const files = [
  { path: "referenties/checklist.md", text: "# Checklist\n" },
  { path: "scripts/tel.py", text: "print('één')\n" },
  { path: "voorbeeld.md", text: "Voorbeeld\n" },
];

test("extra bestanden gaan mee, en een slecht pad wordt geweigerd", () => {
  const schema = blogPostSchema(["AI in de praktijk"]);
  assert.deepEqual(schema.parse({ ...artikel, skill: { ...skill, files } }).skill.files, files);
  assert.deepEqual(skillFilesProblems(files), []);
  for (const path of ["../x.md", "/x.md", "a//b.md", ".env", "a/../b", "a\\b", "x.", "x.md\n", "", "SKILL.md", "skill.md/x", "a".repeat(121)]) {
    assert.equal(skillFilesProblems([{ path, text: "x" }]).length, 1, JSON.stringify(path));
    assert.throws(() => schema.parse({ ...artikel, skill: { ...skill, files: [{ path, text: "x" }] } }));
  }
  assert.equal(skillFilesProblems([{ path: "a.md", text: "x" }, { path: "A.md", text: "x" }]).length, 1);
  assert.equal(skillFilesProblems([{ path: "a", text: "x" }, { path: "a/b", text: "x" }]).length, 1);
  assert.equal(skillFilesProblems([{ path: "a.md", text: " \n" }]).length, 1);
});

test("de zip met extra bestanden pakt uit, en is weer in te lezen", async () => {
  const dir = mkdtempSync(join(tmpdir(), "skill-"));
  const zip = join(dir, "skill.zip");
  const bytes = skillZip(FILE, "claim-verificatie", files);
  writeFileSync(zip, bytes);
  execFileSync("unzip", ["-t", zip]);
  execFileSync("unzip", ["-q", zip, "-d", dir]);
  for (const { path, text } of files) {
    assert.equal(readFileSync(join(dir, "claim-verificatie", path), "utf8"), text);
  }
  assert.deepEqual(await readSkillZip(bytes), { file: FILE, files });
});

/** Een gecomprimeerde zip van het zip-programma zelf, zoals een redacteur hem maakt. */
function echteZip(inhoud) {
  const dir = mkdtempSync(join(tmpdir(), "skill-"));
  for (const [path, data] of Object.entries(inhoud)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), data);
  }
  execFileSync("zip", ["-qr", "uit.zip", ...new Set(Object.keys(inhoud).map((p) => p.split("/")[0]))], { cwd: dir });
  return new Uint8Array(readFileSync(join(dir, "uit.zip")));
}

test("een kant-en-klare zip, met en zonder map, zonder rommel van macOS", async () => {
  const lang = FILE + "Regel\n".repeat(500);
  const met = await readSkillZip(
    echteZip({ "toets/SKILL.md": lang, "toets/a.md": "A\n", "toets/.DS_Store": "x", "__MACOSX/toets/._a.md": "x" }),
  );
  assert.deepEqual(met, { file: lang, files: [{ path: "a.md", text: "A\n" }] });
  assert.deepEqual(await readSkillZip(echteZip({ "SKILL.md": FILE })), { file: FILE, files: [] });
});

test("een zip die geen skill is, geeft een leesbare reden", async () => {
  await assert.rejects(readSkillZip(new Uint8Array(5)), /geen leesbare zip/);
  await assert.rejects(readSkillZip(new TextEncoder().encode("x".repeat(100))), /geen leesbare zip/);
  await assert.rejects(readSkillZip(echteZip({ "a.md": "x" })), /geen SKILL\.md/);
  await assert.rejects(readSkillZip(echteZip({ "a/SKILL.md": FILE, "b/SKILL.md": FILE })), /meerdere skills/);
  await assert.rejects(readSkillZip(echteZip({ "a/SKILL.md": FILE, "b.md": "x" })), /buiten de map/);
  await assert.rejects(
    readSkillZip(echteZip({ "SKILL.md": FILE, "logo.png": Buffer.from([0x89, 0x50, 0, 0xff]) })),
    /logo\.png" is geen tekstbestand/,
  );
  await assert.rejects(readSkillZip(echteZip({ "SKILL.md": "x".repeat(600_000) })), /groter dan 500 kB/);
  const kapot = skillZip(FILE, "x");
  kapot[60] ^= 1;
  await assert.rejects(readSkillZip(kapot), /beschadigd/);
});
