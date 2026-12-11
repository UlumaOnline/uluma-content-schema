/**
 * De skill onderaan een artikel, sinds v1.10.0. Zie src/skill.ts.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  blogPostSchema,
  previewArticleSchema,
  skillFolderName,
  skillFileProblems,
  skillZip,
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
