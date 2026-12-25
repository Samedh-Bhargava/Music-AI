"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { renderMeasure } = require("./notation");

const project = { meter: "4/4" };
const note = (pitch, options = {}) => ({
  id: `${pitch}-${options.voice || "1"}`,
  pitch,
  measure: 1,
  beat: 0,
  duration: 1,
  hand: "R",
  voice: "1",
  ...options
});

test("close chord tones receive displaced noteheads and complete staff ledger lines", () => {
  const svg = renderMeasure(project, 1, [
    note("C4"), note("D4"), note("E4"), note("F4")
  ]);
  const noteIds = [...svg.matchAll(/data-note-id="([^"]+)"/g)].map(match => match[1]);
  assert.ok(noteIds.length >= 4, "each chord tone must produce a head");
  const headXs = [...svg.matchAll(/translate\((\d+(?:\.\d+)?) /g)].map(match => Number(match[1])).filter(x => x > 40);
  assert.ok(new Set(headXs).size > 1, "seconds and unisons must not stack on one x coordinate");
  assert.ok(Math.min(...headXs) >= 45, "first-beat notes must leave room for the clef");
  assert.match(svg, /class="ledger-line"/, "middle C needs a ledger line");
  assert.match(svg, /class="score-clef"/);
});

test("each duration gets its own printed note sprite", () => {
  const cases = [
    [2, "half"], [1, "quarter"],
    [0.5, "eighth"], [0.25, "sixteenth"], [0.125, "thirtysecond"]
  ];
  for (const [duration, sprite] of cases) {
    const svg = renderMeasure(project, 1, [note("C4", { duration })]);
    assert.match(svg, new RegExp(`sprite-${sprite}`), `${duration} beats must render the ${sprite} sprite`);
  }
  const whole = renderMeasure(project, 1, [note("C4", { duration: 4 })]);
  assert.match(whole, /note-head hollow wide/, "a semibreve must use a hollow wide head");
  assert.match(whole, /data-note-kind="whole"/, "a semibreve must report its kind");
  const half = renderMeasure(project, 1, [note("C4", { duration: 2 })]);
  assert.match(half, /note-head hollow(?! wide)/, "a minim must use a plain hollow head");
});

test("articulation marks, finger bubbles, and dynamics render on the note", () => {
  const svg = renderMeasure(project, 1, [
    note("C4", { articulations: ["staccato", "accent"], finger: 2, dynamic: "f" }),
    note("E4", { beat: 1, articulations: ["tenuto"], ties: ["start"], finger: 3 })
  ]);
  assert.match(svg, /class="artic-mark staccato"/);
  assert.match(svg, /class="artic-mark accent"/);
  assert.match(svg, /class="artic-mark tenuto"/);
  assert.match(svg, /class="finger-mark"/);
  assert.match(svg, /class="dynamic-mark"/);
  assert.match(svg, /class="hold-mark"/);
  assert.match(svg, /data-note-articulation="Staccato \u00b7 Accented"/);
  assert.match(svg, /data-note-kind="quarter"/);
});

test("fermata and grace notes are distinguishable", () => {
  const svg = renderMeasure(project, 1, [
    note("C4", { fermata: true, duration: 2 }),
    note("D4", { beat: 2, grace: true, ornament: "acciaccatura", duration: 0.25 })
  ]);
  assert.match(svg, /class="fermata-mark"/);
  assert.match(svg, /grace-note-group/);
});

test("simultaneous voices use opposite stems and distinct horizontal lanes", () => {
  const svg = renderMeasure(project, 1, [
    note("C5", { id: "upper", voice: "1" }),
    note("A4", { id: "lower", voice: "2" })
  ]);
  assert.match(svg, /class="note-stem stem-up"/);
  assert.match(svg, /class="note-stem stem-down"/);
  assert.match(svg, /data-note-id="upper"/);
  assert.match(svg, /data-note-id="lower"/);
});

test("short runs beam and imported tuplets, ties, accidentals, and rests stay visible", () => {
  const svg = renderMeasure(project, 1, [
    note("F#4", { id: "first", duration: 0.5, tuplet: "3:2", ties: ["start"] }),
    note("G4", { id: "second", beat: 0.5, duration: 0.5, tuplet: "3:2" })
  ], [{ beat: 2, duration: 0.75 }]);
  assert.match(svg, /class="note-beam"/);
  assert.match(svg, /class="tuplet-label"[^>]*>3<\/text>/);
  assert.equal((svg.match(/class="tuplet-label"/g) || []).length, 1);
  assert.match(svg, /class="tuplet-bracket"/);
  assert.match(svg, /class="note-tie"/);
  assert.match(svg, /class="note-accidental"/);
  assert.match(svg, /class="score-rest"[^>]*>\uD834\uDD3E<\/text>/);
});

test("dense measures keep the same fixed width as open measures", () => {
  const denseNotes = Array.from({ length: 16 }, (_, index) => note(index % 2 ? "F#5" : "C4", { id: `dense-${index}`, beat: index * 0.25, duration: 0.25, voice: "1" }));
  const dense = renderMeasure(project, 1, denseNotes);
  const open = renderMeasure(project, 2, [note("C4")]);
  const wide = renderMeasure(project, 3, Array.from({ length: 4 }, (_, index) => note("G4", { id: `wide-${index}`, beat: index, duration: 1 })));
  for (const svg of [dense, open, wide]) {
    assert.match(svg, /viewBox="0 0 360 200"/, "every measure must use the same fixed canvas");
    assert.doesNotMatch(svg, /class="measure[^"]*\b(wide|xwide)\b/);
  }
  assert.match(dense, /16 notes/);
  const xs = [...dense.matchAll(/sprite-sixteenth" transform="translate\(([\d.]+)/g)].map(match => Number(match[1]));
  assert.equal(xs.length, 16);
  assert.ok(xs.every((x, index) => index === 0 || x - xs[index - 1] > 10), "dense notes must not overlap");
  assert.ok(xs.at(-1) <= 352, "dense notes must stay inside the fixed measure canvas");
});

test("order badges and the current-note highlight render on the score without changing the fixed box", () => {
  const first = note("C4", { id: "n1" });
  const second = note("D4", { id: "n2", beat: 1 });
  const svg = renderMeasure(project, 1, [first, second], [], false, {
    orderNumbers: { n1: 1, n2: 2 },
    currentIds: new Set(["n1"])
  });
  assert.match(svg, /viewBox="0 0 360 200"/);
  assert.match(svg, /class="order-mark"/);
  assert.match(svg, /data-note-order="1"/);
  assert.match(svg, /data-note-id="n1"[^>]*class="score-note[^"]*is-current-note|class="score-note[^"]*is-current-note[^"]*"[^>]*data-note-id="n1"/);
  assert.match(svg, /data-note-order="2"/);
});

test("notation uses readable music-font clefs and contains no mojibake", () => {
  const svg = renderMeasure(project, 1, [note("Bb3")]);
  assert.match(svg, /Treble clef/);
  assert.match(svg, /\uD834\uDD1E/);
  assert.match(svg, /\uD834\uDD22/);
  assert.doesNotMatch(svg, /[\u00c3\u00c2\u00e2\u00f0]/);
});
