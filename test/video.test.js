/**
 * Het `video`-blok, sinds v1.9.0.
 *
 * Wat hier vastligt:
 *  - het blok bewaart een ID, nooit een URL, en zelfs een concept kan geen
 *    pad of query in de embed-URL smokkelen;
 *  - elke gangbare YouTube-link wordt dezelfde ID, met het beginpunt erbij;
 *  - een kanaal of afspeellijst is geen video, en dat zegt de parser ook.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  zBlock,
  zStrictBlock,
  BLOCK_TYPES,
  blockInlineTexts,
  blockPlainTexts,
  blockHrefs,
  parseYouTubeUrl,
  youtubeEmbedUrl,
  youtubeThumbnail,
  youtubeWatchUrl,
} from "../dist/index.js";

const video = {
  type: "video",
  provider: "youtube",
  id: "dQw4w9WgXcQ",
  title: "Zo werkt de AI-cursus",
  caption: "Bekijk ook [de cursus](/ai-cursus).",
};

// ── het blok ─────────────────────────────────────────────────────────────────

test("een video-blok houdt zijn vorm en staat in BLOCK_TYPES", () => {
  assert.deepEqual(zBlock.parse(video), video);
  assert.ok(BLOCK_TYPES.includes("video"));
});

test("een vers, leeg video-blok is geldig voor de voorbeeldweergave", () => {
  assert.doesNotThrow(() => zBlock.parse({ type: "video", provider: "youtube", id: "", title: "" }));
});

test("ook een concept kan geen URL of pad in het ID-veld zetten", () => {
  for (const id of ["https://evil.example", "abc/../x", "abc?x=1", "abc def"]) {
    assert.throws(() => zBlock.parse({ ...video, id }), id);
  }
});

test("een onbekende provider is geen geldig blok", () => {
  assert.throws(() => zBlock.parse({ ...video, provider: "vimeo" }));
});

test("de codegen eist een volledige ID en een titel", () => {
  assert.doesNotThrow(() => zStrictBlock.parse(video));
  assert.throws(() => zStrictBlock.parse({ ...video, id: "dQw4w9" }));
  assert.throws(() => zStrictBlock.parse({ ...video, title: "  " }));
});

test("start is een positief geheel aantal seconden", () => {
  assert.doesNotThrow(() => zBlock.parse({ ...video, start: 90 }));
  assert.throws(() => zBlock.parse({ ...video, start: 0 }));
  assert.throws(() => zBlock.parse({ ...video, start: 1.5 }));
});

test("het onderschrift is inline-tekst en gaat mee in de linkcontrole", () => {
  assert.deepEqual(blockInlineTexts(video), [video.caption]);
  assert.deepEqual(blockHrefs(video), ["/ai-cursus"]);
  assert.deepEqual(blockPlainTexts(video), [video.title, video.caption]);
});

// ── parseYouTubeUrl ──────────────────────────────────────────────────────────

test("elke gangbare link wordt dezelfde ID", () => {
  const links = [
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtube.com/watch?feature=share&v=dQw4w9WgXcQ",
    "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RD",
    "https://youtu.be/dQw4w9WgXcQ",
    "https://youtu.be/dQw4w9WgXcQ?si=abc123",
    "https://www.youtube.com/shorts/dQw4w9WgXcQ",
    "https://www.youtube.com/embed/dQw4w9WgXcQ",
    "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    "https://www.youtube.com/live/dQw4w9WgXcQ",
    "www.youtube.com/watch?v=dQw4w9WgXcQ",
    "youtu.be/dQw4w9WgXcQ",
    "  https://youtu.be/dQw4w9WgXcQ  ",
    "dQw4w9WgXcQ",
  ];
  for (const link of links) {
    assert.deepEqual(parseYouTubeUrl(link), { id: "dQw4w9WgXcQ" }, link);
  }
});

test("het beginpunt komt mee", () => {
  assert.deepEqual(parseYouTubeUrl("https://youtu.be/dQw4w9WgXcQ?t=90"), { id: "dQw4w9WgXcQ", start: 90 });
  assert.deepEqual(parseYouTubeUrl("https://youtu.be/dQw4w9WgXcQ?t=90s"), { id: "dQw4w9WgXcQ", start: 90 });
  assert.deepEqual(
    parseYouTubeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s"),
    { id: "dQw4w9WgXcQ", start: 90 },
  );
  assert.deepEqual(
    parseYouTubeUrl("https://www.youtube.com/embed/dQw4w9WgXcQ?start=3723"),
    { id: "dQw4w9WgXcQ", start: 3723 },
  );
  assert.deepEqual(parseYouTubeUrl("https://youtu.be/dQw4w9WgXcQ?t=1h2m3s"), { id: "dQw4w9WgXcQ", start: 3723 });
  assert.deepEqual(parseYouTubeUrl("https://youtu.be/dQw4w9WgXcQ?t=0"), { id: "dQw4w9WgXcQ" });
  assert.deepEqual(parseYouTubeUrl("https://youtu.be/dQw4w9WgXcQ?t=onzin"), { id: "dQw4w9WgXcQ" });
});

test("geen video is null", () => {
  const geen = [
    "",
    "https://www.youtube.com/@uitblinkers-ai",
    "https://www.youtube.com/playlist?list=PL123",
    "https://www.youtube.com/watch",
    "https://www.youtube.com/watch?v=te-kort",
    "https://vimeo.com/123456789",
    "https://evil.example/watch?v=dQw4w9WgXcQ",
    "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
    "javascript:alert(1)",
    "ftp://youtu.be/dQw4w9WgXcQ",
  ];
  for (const link of geen) {
    assert.equal(parseYouTubeUrl(link), null, link);
  }
});

// ── wat de renderers gebruiken ───────────────────────────────────────────────

test("de embed-URL is altijd nocookie", () => {
  assert.equal(
    youtubeEmbedUrl("dQw4w9WgXcQ"),
    "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0",
  );
  assert.equal(
    youtubeEmbedUrl("dQw4w9WgXcQ", { start: 90, autoplay: true }),
    "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&autoplay=1&start=90",
  );
});

test("thumbnail en kijklink", () => {
  assert.equal(youtubeThumbnail("dQw4w9WgXcQ"), "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg");
  assert.equal(youtubeWatchUrl("dQw4w9WgXcQ"), "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(youtubeWatchUrl("dQw4w9WgXcQ", 90), "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90s");
});
