// Sound design: sparse, story-led effects timed to the render timeline; narration stays on top; original SFX only;
// voice-script delivery syntax cannot make speech unnaturally fast. Uses fixed V2 fixtures (not the live run).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { makeTemp } from "./helpers.mjs";
import { PROJECT_ROOT, readJson } from "../tools/lib/schemas.mjs";
import { findBin } from "../tools/lib/ffmpeg.mjs";
import { planEvents, sceneTimeline, ensureSfxLibrary, SFX } from "../tools/sound-design.mjs";

const F = (f) => readJson(join(PROJECT_ROOT, "tests/fixtures/v2", f));
const sb = F("storyboard.json"), assets = F("assets.json"), words = F("words.json");

test("effect plan: hook impact first, sparse, max two whooshes, anchored to scenes and animations", () => {
  const ev = planEvents(sb, assets, words);
  const total = sceneTimeline(sb).at(-1).end;
  assert.equal(ev[0].sfx, "impact");
  assert.equal(ev[0].t, 0);
  assert.ok(ev.length <= 15, `${ev.length} effects`);
  assert.ok(ev.filter((e) => e.sfx === "whoosh").length <= 2);
  assert.ok(ev.every((e, i) => e.t >= 0 && e.t < total && (i === 0 || e.t >= ev[i - 1].t)));
  for (const type of ["bass_hit", "click", "notify", "riser", "blip", "reveal", "cta_end", "text_tick"]) assert.ok(ev.some((e) => e.sfx === type), type);
  const tick = ev.find((e) => e.sfx === "text_tick");
  assert.match(tick.anchor, /comments/);
});

test("effects that land on spoken words are attenuated so narration stays on top", () => {
  const ev = planEvents(sb, assets, words);
  for (const e of ev) {
    const loud = SFX[e.sfx][3];
    const overlaps = words.some((w) => w.start < e.t + loud && w.end > e.t);
    if (overlaps && e.sfx !== "riser") assert.equal(e.under_speech, true, `${e.sfx}@${e.t}`);
  }
  const withoutWords = planEvents(sb, assets, []);
  assert.ok(withoutWords.every((e) => !e.under_speech));
  assert.ok(ev.find((e) => e.sfx === "impact").gain_db < withoutWords.find((e) => e.sfx === "impact").gain_db);
});

test("SFX library is generated locally (original audio, no downloads)", { skip: findBin("ffmpeg") ? false : "FFmpeg not installed" }, () => {
  const dir = makeTemp("icf-sfx-");
  try {
    ensureSfxLibrary(dir);
    for (const name of Object.keys(SFX)) assert.ok(existsSync(join(dir, `${name}.wav`)), name);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

const PY = join(PROJECT_ROOT, ".tools", "pyenv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
test("voice-script delivery syntax: per-line rate/pitch and pauses; extreme speed refused", { skip: existsSync(PY) ? false : "project venv not installed" }, () => {
  const code = `import sys; sys.path.insert(0, "tools"); import ai_voice as a
s = a.parse_voice_script("[scene 1]\\nEN[rate=+3%]: The warmest leads.\\nPAUSE: 0.12\\nEN: Next.\\n")
assert s[0]["segments"][0]["prosody_override"] == {"rate": "+3%"} and s[0]["segments"][0]["pause_after"] == 0.12
for bad in ["[scene 1]\\nEN[rate=+20%]: x", "[scene 1]\\nEN[tempo=2]: x", "[scene 1]\\nPAUSE: 0.3", "[scene 1]\\nEN: x\\nPAUSE: 3"]:
    try:
        a.parse_voice_script(bad); raise SystemExit("not rejected: " + bad)
    except a.VoiceError:
        pass
print("ok")`;
  const r = spawnSync(PY, ["-c", code], { cwd: PROJECT_ROOT, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /ok/);
});
