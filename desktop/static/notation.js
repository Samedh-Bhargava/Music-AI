(function (root, factory) {
  const notation = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = notation;
  root.SonoraNotation = notation;
})(globalThis, function () {
  "use strict";

  const escapeXml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
  }[char]));

  const pitchInfo = pitch => {
    const match = /^([A-G])([#b]?)(-?\d+)$/.exec(String(pitch));
    if (!match) return null;
    const letter = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 }[match[1]];
    return { step: Number(match[3]) * 7 + letter, accidental: match[2] };
  };

  const staffFor = note => note.hand === "L" || Number(note.staffNumber) === 2
    ? { hand: "L", bottom: 130, top: 86, baseStep: 18 }
    : { hand: "R", bottom: 75, top: 31, baseStep: 30 };

  const noteY = (step, staff) => staff.bottom - (step - staff.baseStep) * 5.5;

  const beatsInBar = project => {
    const [numerator, denominator] = String(project.meter || "4/4").split("/").map(Number);
    return numerator * 4 / denominator;
  };

  const beatX = (project, beat) => {
    const barBeats = beatsInBar(project);
    return 56 + Math.min(barBeats, Math.max(0, Number(beat) || 0)) / barBeats * 158;
  };

  const flagCount = duration => duration <= .07 ? 4 : duration <= .13 ? 3 : duration <= .26 ? 2 : duration <= .51 ? 1 : 0;
  const isDotted = duration => [.09375, .1875, .375, .75, 1.5, 3].some(value => Math.abs(value - duration) < .001);

  /* ---------------------------------------------------------------------
   * Duration families.
   *
   * A printed score distinguishes note values by the *shape* of the
   * symbol, not just by how long it rings. The families below drive the
   * sprite selection so a sixteenth never looks like a crotchet.
   * ------------------------------------------------------------------- */
  const DURATION_FAMILIES = [
    { id: "breve", label: "Breve", beats: 8, glyph: "breve" },
    { id: "whole", label: "Semibreve", beats: 4, glyph: "semibreve" },
    { id: "half", label: "Minim", beats: 2, glyph: "minim" },
    { id: "quarter", label: "Crotchet", beats: 1, glyph: "crotchet" },
    { id: "eighth", label: "Quaver", beats: .5, glyph: "quaver" },
    { id: "sixteenth", label: "Semiquaver", beats: .25, glyph: "semiquaver" },
    { id: "thirtysecond", label: "Demisemiquaver", beats: .125, glyph: "demisemiquaver" },
    { id: "sixtyfourth", label: "Hemidemisemiquaver", beats: .0625, glyph: "hemidemisemiquaver" }
  ];

  function durationFamily(duration) {
    const value = Number(duration) || 0;
    // Families are ordered longest first; take the longest one that fits.
    for (const family of DURATION_FAMILIES) {
      if (value >= family.beats - 1e-6) return family;
    }
    return DURATION_FAMILIES[DURATION_FAMILIES.length - 1];
  }

  /* ---------------------------------------------------------------------
   * Articulations.
   *
   * The articulation marks a performer needs on every note: whether the
   * note is detached, pointed, held down, or ornamented.
   * ------------------------------------------------------------------- */
  const ARTICULATION_LABELS = {
    staccato: "Detached (staccato) — play short and lift the key",
    staccatissimo: "Very short (staccatissimo)",
    "detached-legato": "Portato — gently pulsed but connected",
    accent: "Accented — emphasise this note",
    "strong-accent": "Strong accent (marcato)",
    marcato: "Strong accent (marcato)",
    tenuto: "Tenuto — hold the note for its full value",
    spiccato: "Spiccato — springy, lightly bounced stroke",
    scoop: "Scoop — slide into the note from below",
    plop: "Plop — land on the note from above",
    "staccato-under-slur": "Detached under a slur",
    fermata: "Fermata — hold the note beyond its written value"
  };

  const articulationSet = note => {
    const list = Array.isArray(note.articulations) ? note.articulations : [];
    const set = new Set(list.filter(value => typeof value === "string"));
    if (note.fermata === true) set.add("fermata");
    if (note.ornament === "trill") set.add("trill");
    return set;
  };

  const isDetached = note => {
    const set = articulationSet(note);
    return set.has("staccato") || set.has("staccatissimo") || set.has("spiccato");
  };

  const isSustained = note => {
    const set = articulationSet(note);
    return set.has("tenuto") || set.has("detached-legato");
  };

  const hasAccent = note => {
    const set = articulationSet(note);
    return set.has("accent") || set.has("strong-accent") || set.has("marcato");
  };

  /* How the note is played, summarised for the note list and tooltips. */
  function articulationSummary(note) {
    const set = articulationSet(note);
    const parts = [];
    if (isDetached(note)) parts.push("Staccato");
    else if (set.has("detached-legato")) parts.push("Portato");
    if (hasAccent(note)) parts.push("Accented");
    if (isSustained(note)) parts.push("Tenuto");
    if (set.has("spiccato")) parts.push("Spiccato");
    if (set.has("fermata")) parts.push("Fermata");
    if (note.grace) parts.push(note.ornament === "acciaccatura" ? "Grace (slashed)" : "Grace");
    if (note.ornament && note.ornament !== "acciaccatura" && note.ornament !== "appoggiatura") {
      parts.push({ mordent: "Mordent", "inverted-mordent": "Inverted mordent", turn: "Turn", "inverted-turn": "Inverted turn", trill: "Trill", tremolo: "Tremolo" }[note.ornament] || note.ornament);
    }
    const ties = Array.isArray(note.ties) ? note.ties : [];
    if (ties.includes("start") && ties.includes("stop")) parts.push("Tied through");
    else if (ties.includes("start")) parts.push("Tied to next note");
    else if (ties.includes("stop")) parts.push("Tied from previous");
    if (note.pedal) parts.push("Pedal down");
    return parts.join(" · ");
  }

  function clefSvg(sign, x, top, height, className = "score-clef") {
    const symbol = sign === "G" ? "\uD834\uDD1E" : "\uD834\uDD22";
    const label = sign === "G" ? "Treble clef" : "Bass clef";
    return `<text class="${className}" x="${x}" y="${top + height}" font-family="Noto Music, 'Segoe UI Symbol', serif" font-size="${height}" fill="currentColor" aria-label="${label}">${symbol}</text>`;
  }

  function accidentalSvg(accidental, x, y, className = "note-accidental") {
    if (accidental === "#") {
      return `<g class="${className}" transform="translate(${x} ${y})" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"><path d="M4-7 2 7M10-7 8 7M1-2 11-4M0 3 10 1"/></g>`;
    }
    if (accidental === "b") {
      return `<g class="${className}" transform="translate(${x} ${y})" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2-8V6M2 1c6-5 10 1 5 5-2 2-4 2-5 1"/></g>`;
    }
    return "";
  }

  /* ---------------------------------------------------------------------
   * Note head sprites.
   *
   * Each printed value has its own head shape, so a score reads at a
   * glance instead of showing one repeated ellipse.
   * ------------------------------------------------------------------- */
  function noteHeadSvg(glyph, x, y, grace) {
    const scale = grace ? .84 : 1;
    const transform = `translate(${x} ${y}) rotate(-20) scale(${scale})`;
    const cls = "note-head";
    switch (glyph) {
      case "semibreve":
        return `<g class="sprite-whole" transform="${transform}"><ellipse class="${cls} hollow wide" cx="0" cy="0" rx="6.4" ry="4.3"/></g>`;
      case "breve":
        return `<g class="sprite-breve" transform="${transform}"><ellipse class="${cls} hollow wide" cx="0" cy="0" rx="6.4" ry="4.3"/><path class="note-head-serif" d="M-6.6-4.4V4.4M6.6-4.4V4.4"/></g>`;
      case "minim":
        return `<g class="sprite-half" transform="${transform}"><ellipse class="${cls} hollow" cx="0" cy="0" rx="5.1" ry="3.7"/></g>`;
      case "crotchet":
        return `<g class="sprite-quarter" transform="${transform}"><ellipse class="${cls}" cx="0" cy="0" rx="4.9" ry="3.5"/></g>`;
      case "quaver":
        return `<g class="sprite-eighth" transform="${transform}"><ellipse class="${cls}" cx="0" cy="0" rx="4.7" ry="3.4"/></g>`;
      case "semiquaver":
        return `<g class="sprite-sixteenth" transform="${transform}"><ellipse class="${cls}" cx="0" cy="0" rx="4.6" ry="3.3"/></g>`;
      case "demisemiquaver":
        return `<g class="sprite-thirtysecond" transform="${transform}"><ellipse class="${cls}" cx="0" cy="0" rx="4.5" ry="3.2"/></g>`;
      case "hemidemisemiquaver":
        return `<g class="sprite-sixtyfourth" transform="${transform}"><ellipse class="${cls}" cx="0" cy="0" rx="4.4" ry="3.2"/></g>`;
      default:
        return `<g class="sprite-quarter" transform="${transform}"><ellipse class="${cls}" cx="0" cy="0" rx="4.9" ry="3.5"/></g>`;
    }
  }

  function restSvg(rest, x) {
    const duration = Number(rest.duration);
    const glyph = duration >= 3.5 ? "\uD834\uDD3B"
      : duration >= 1.5 ? "\uD834\uDD3C"
        : duration >= .875 ? "\uD834\uDD3D"
          : duration >= .4375 ? "\uD834\uDD3E"
            : duration >= .21875 ? "\uD834\uDD3F"
              : duration >= .109375 ? "\uD834\uDD40" : "\uD834\uDD41";
    const y = duration >= 3.5 ? 45 : duration >= 1.5 ? 56 : 78;
    const dotted = isDotted(duration) ? `<circle class="rest-dot" cx="${x + 10}" cy="${y - 11}" r="1.5"/>` : "";
    return `<g aria-label="${duration}-beat rest"><title>${duration}-beat rest</title><text class="score-rest" x="${x}" y="${y}" text-anchor="middle" font-size="21">${glyph}</text>${dotted}</g>`;
  }

  /* Articulation marks drawn above or below a note head. */
  function articulationSvg(note, x, y, above) {
    const set = articulationSet(note);
    const marks = [];
    let offset = 0;
    const push = svg => { marks.push(svg); offset += 6; };
    if (hasAccent(note)) {
      const strong = set.has("strong-accent") || set.has("marcato");
      push(strong
        ? `<path class="artic-mark accent strong" d="M${x - 4} ${y + (above ? -3 : 3)}l4 6 4-6"/>`
        : `<path class="artic-mark accent" d="M${x - 4.5} ${y + (above ? -2.5 : 2.5)}l4.5 6 4.5-6"/>`);
    }
    if (set.has("tenuto")) {
      push(`<line class="artic-mark tenuto" x1="${x - 4.5}" y1="${y + (above ? -2 : 2)}" x2="${x + 4.5}" y2="${y + (above ? -2 : 2)}"/>`);
    }
    if (set.has("detached-legato")) {
      push(`<line class="artic-mark portato" x1="${x - 4.5}" y1="${y + (above ? -2 : 2)}" x2="${x + 4.5}" y2="${y + (above ? -2 : 2)}"/>`);
    }
    if (isDetached(note)) {
      const yy = y + (above ? -4 : 4);
      push(`<path class="artic-mark staccato" d="M${x} ${yy - 2.4}a2.4 2.4 0 1 0 .01 0Z"/>`);
    }
    if (set.has("spiccato")) {
      const yy = y + (above ? -4 : 4);
      push(`<path class="artic-mark spiccato" d="M${x} ${yy - 2.6}l2.6 5h-5.2Z"/>`);
    }
    if (!marks.length) return "";
    return `<g class="articulation-group">${marks.join("")}</g>`;
  }

  function fermataSvg(x, y, above) {
    const yy = y + (above ? -8 : 8);
    return `<g class="fermata-mark" aria-label="Fermata"><title>Fermata — hold the note</title><path d="M${x - 5.5} ${yy + (above ? 3 : -3)}q5.5-7 11 0"/><circle cx="${x}" cy="${yy + (above ? 5 : -5)}" r="1.3"/></g>`;
  }

  /* A small numbered bubble for the suggested finger. */
  function fingeringSvg(finger, x, y, above) {
    const value = String(finger ?? "").trim();
    if (!value || !/^\d{1,2}$/.test(value)) return "";
    const yy = y + (above ? -9 : 9);
    return `<g class="finger-mark" aria-label="Finger ${escapeXml(value)}"><title>Finger ${escapeXml(value)}</title><circle cx="${x}" cy="${yy}" r="4"/><text x="${x}" y="${yy + 2.6}">${escapeXml(value)}</text></g>`;
  }

  function dynamicSvg(dynamic, x, y, above) {
    const value = String(dynamic ?? "").trim();
    if (!value || !/^(ppp|pp|p|mp|mf|f|ff|fff)$/.test(value)) return "";
    const yy = y + (above ? -13 : 13);
    return `<text class="dynamic-mark" x="${x}" y="${yy}" aria-label="Dynamic ${escapeXml(value)}"><title>Play ${escapeXml(value)}</title>${escapeXml(value)}</text>`;
  }

  /* A "hold" bracket for notes that must ring across the bar line. */
  function holdSvg(note, x, y) {
    const ties = Array.isArray(note.ties) ? note.ties : [];
    if (!note.tie && !ties.length) return "";
    if (!ties.includes("start") && !ties.includes("stop")) return "";
    return `<g class="hold-mark" aria-label="Held note"><title>Held across the tie</title><path d="M${x - 6} ${y}q6 4 12 0"/></g>`;
  }

  function buildEvents(project, notes) {
    const grouped = new Map();
    for (const note of notes) {
      const staff = staffFor(note);
      const key = [note.beat, staff.hand, note.voice || "1", note.duration, note.tuplet || ""].join("|");
      if (!grouped.has(key)) grouped.set(key, { beat: Number(note.beat) || 0, staff, voice: String(note.voice || "1"), duration: Number(note.duration) || 1, tuplet: note.tuplet || null, notes: [] });
      grouped.get(key).notes.push(note);
    }
    const events = [...grouped.values()];
    const voicesByStaff = new Map();
    for (const event of events) {
      const hand = event.staff.hand;
      if (!voicesByStaff.has(hand)) voicesByStaff.set(hand, new Set());
      voicesByStaff.get(hand).add(event.voice);
    }
    for (const event of events) {
      const voiceOrder = [...voicesByStaff.get(event.staff.hand)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      const voiceIndex = voiceOrder.indexOf(event.voice);
      const multiVoice = voiceOrder.length > 1;
      const info = event.notes.map(note => ({ note, pitch: pitchInfo(note.pitch) })).filter(item => item.pitch);
      const averageStep = info.length ? info.reduce((sum, item) => sum + item.pitch.step, 0) / info.length : event.staff.baseStep + 4;
      event.direction = multiVoice ? (voiceIndex % 2 === 0 ? "up" : "down") : (averageStep > event.staff.baseStep + 4 ? "down" : "up");
      event.flagCount = flagCount(event.duration);
      event.family = durationFamily(event.duration);
      event.x = beatX(project, event.beat);
      const simultaneousVoices = [...new Set(events.filter(other => other.staff.hand === event.staff.hand && other.beat === event.beat).map(other => other.voice))]
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      event.laneOffset = simultaneousVoices.length > 1 ? (simultaneousVoices.indexOf(event.voice) - (simultaneousVoices.length - 1) / 2) * 7 : 0;
      info.sort((a, b) => a.pitch.step - b.pitch.step);
      let previousStep = null;
      let collisionSide = event.direction === "up" ? -1 : 1;
      event.heads = info.map(({ note, pitch }) => {
        let collisionOffset = 0;
        if (previousStep !== null && pitch.step - previousStep <= 1) {
          collisionOffset = collisionSide * 7;
          collisionSide *= -1;
        }
        previousStep = pitch.step;
        const x = event.x + event.laneOffset + collisionOffset;
        const y = Math.max(9, Math.min(151, noteY(pitch.step, event.staff)));
        const stemAnchorY = event.direction === "up"
          ? Math.max(...info.map(item => noteY(item.pitch.step, event.staff)))
          : Math.min(...info.map(item => noteY(item.pitch.step, event.staff)));
        return { note, pitch, x, y, stemAnchorY };
      });
      event.stemX = event.direction === "up"
        ? Math.max(...event.heads.map(head => head.x)) + 4
        : Math.min(...event.heads.map(head => head.x)) - 4;
      event.stemStartY = event.heads[0]?.stemAnchorY ?? 75;
      event.stemEndY = event.stemStartY + (event.direction === "up" ? -22 : 22);
    }
    events.sort((a, b) => a.beat - b.beat || a.staff.hand.localeCompare(b.staff.hand) || a.voice.localeCompare(b.voice, undefined, { numeric: true }));
    return events;
  }

  function beamGroups(events) {
    const byVoice = new Map();
    for (const event of events) {
      if (!event.flagCount) continue;
      const key = `${event.staff.hand}:${event.voice}:${event.direction}:${event.flagCount}`;
      if (!byVoice.has(key)) byVoice.set(key, []);
      byVoice.get(key).push(event);
    }
    const groups = [];
    for (const voiceEvents of byVoice.values()) {
      let run = [];
      for (const event of voiceEvents) {
        const previous = run[run.length - 1];
        if (previous && Math.abs(previous.beat + previous.duration - event.beat) > .001) {
          if (run.length > 1) groups.push(run);
          run = [];
        }
        run.push(event);
      }
      if (run.length > 1) groups.push(run);
    }
    return groups;
  }

  function tupletGroups(events) {
    const byVoice = new Map();
    for (const event of events) {
      if (!event.tuplet) continue;
      const key = `${event.staff.hand}:${event.voice}:${event.direction}:${event.tuplet}`;
      if (!byVoice.has(key)) byVoice.set(key, []);
      byVoice.get(key).push(event);
    }
    const groups = [];
    for (const voiceEvents of byVoice.values()) {
      let run = [];
      for (const event of voiceEvents) {
        const previous = run[run.length - 1];
        if (previous && Math.abs(previous.beat + previous.duration - event.beat) > .001) {
          groups.push(run);
          run = [];
        }
        run.push(event);
      }
      if (run.length) groups.push(run);
    }
    return groups;
  }

  function renderMeasure(project, measureNumber, notes = [], rests = [], noteNamesVisible = false, options = {}) {
    const showFingering = options.showFingering !== false;
    const showDynamics = options.showDynamics !== false;
    const showArticulations = options.showArticulations !== false;
    if (!notes.length && !rests.length) {
      return `<article class="measure"><div class="measure-top"><span>Measure ${measureNumber}</span><span>${escapeXml(project.meter)}</span></div><div class="measure-empty">Empty measure</div></article>`;
    }
    const trebleLines = [0, 1, 2, 3, 4].map(step => `<line class="staff-line" x1="25" y1="${75 - step * 11}" x2="221" y2="${75 - step * 11}"/>`).join("");
    const bassLines = [0, 1, 2, 3, 4].map(step => `<line class="staff-line" x1="25" y1="${130 - step * 11}" x2="221" y2="${130 - step * 11}"/>`).join("");
    const events = buildEvents(project, notes);
    const beams = beamGroups(events);
    const beamed = new Set(beams.flat());
    const tuplets = tupletGroups(events);
    const noteSvg = events.map(event => {
      const staff = event.staff;
      const headsSvg = event.heads.map(({ note, pitch, x, y }) => {
        const ledgerLines = [];
        for (let step = staff.baseStep + 10; step <= pitch.step; step += 2) {
          ledgerLines.push(`<line class="ledger-line" x1="${x - 7}" y1="${noteY(step, staff)}" x2="${x + 7}" y2="${noteY(step, staff)}"/>`);
        }
        for (let step = staff.baseStep - 2; step >= pitch.step; step -= 2) {
          ledgerLines.push(`<line class="ledger-line" x1="${x - 7}" y1="${noteY(step, staff)}" x2="${x + 7}" y2="${noteY(step, staff)}"/>`);
        }
        const graceClass = note.grace ? " grace-note" : "";
        const head = noteNamesVisible
          ? `<text class="note-name-label${graceClass}" x="${x}" y="${y}">${escapeXml(note.pitch)}</text>`
          : noteHeadSvg(event.family.glyph, x, y, note.grace);
        const accidental = noteNamesVisible ? "" : accidentalSvg(pitch.accidental, x - 11, y);
        const tiePath = (note.ties || []).map(type => {
          const fromX = type === "stop" ? x - 4 : x + 4;
          const toX = type === "stop" ? x + 9 : x + 17;
          const tieY = y + (event.direction === "up" ? 5 : -5);
          const curveY = tieY + (event.direction === "up" ? 5 : -5);
          return `<path class="note-tie" d="M${fromX} ${tieY}Q${(fromX + toX) / 2} ${curveY} ${toX} ${tieY}"/>`;
        }).join("");
        const ornament = { acciaccatura: "gr", appoggiatura: "app", mordent: "mord.", "inverted-mordent": "mord.", turn: "turn", "inverted-turn": "turn", trill: "tr", tremolo: "trem." }[note.ornament] || "";
        const ornamentSvg = ornament ? `<text class="ornament-label" x="${x - 2}" y="${y - 13}">${ornament}</text>` : "";
        const dot = !noteNamesVisible && isDotted(Number(note.duration)) ? `<circle class="note-dot" cx="${x + 8}" cy="${y - 1}" r="1.5"/>` : "";
        const marks = noteNamesVisible ? "" : [
          showArticulations ? articulationSvg(note, x, y, event.direction === "up") : "",
          showArticulations && articulationSet(note).has("fermata") ? fermataSvg(x, y, event.direction === "up") : "",
          showFingering ? fingeringSvg(note.finger, x, y, event.direction === "up") : "",
          showDynamics ? dynamicSvg(note.dynamic, x, y, event.direction === "up") : ""
        ].join("");
        const hold = noteNamesVisible ? "" : holdSvg(note, x, y + (event.direction === "up" ? -18 : 18));
        const summary = articulationSummary(note);
        const title = [
          `${note.pitch}`,
          `measure ${measureNumber}`,
          `beat ${Number(note.beat) + 1}`,
          `${event.family.label}`,
          summary,
          note.finger ? `finger ${note.finger}` : "",
          note.dynamic ? `dynamic ${note.dynamic}` : ""
        ].filter(Boolean).join(", ");
        const classes = ["score-note"];
        if (note.grace) classes.push("grace-note-group");
        if (isDetached(note)) classes.push("is-detached");
        if (hasAccent(note)) classes.push("is-accented");
        if (isSustained(note)) classes.push("is-sustained");
        if (note.tie) classes.push("is-tied");
        return `<g class="${classes.join(" ")}" data-note-id="${escapeXml(note.id)}" data-note-kind="${escapeXml(event.family.id)}" data-note-articulation="${escapeXml(summary)}" data-note-finger="${escapeXml(note.finger || "")}" data-note-dynamic="${escapeXml(note.dynamic || "")}" data-note-tie="${note.tie ? "true" : "false"}" data-note-duration="${escapeXml(note.duration)}"><title>${escapeXml(title)}</title>${ledgerLines.join("")}${accidental}${head}${dot}${tiePath}${ornamentSvg}${marks}${hold}</g>`;
      }).join("");
      const stemless = event.duration >= 3.5;
      const stem = stemless || noteNamesVisible ? "" : `<line class="note-stem stem-${event.direction}" x1="${event.stemX}" y1="${event.stemStartY}" x2="${event.stemX}" y2="${event.stemEndY}"/>`;
      const flags = !event.flagCount || beamed.has(event) || noteNamesVisible ? "" : Array.from({ length: event.flagCount }, (_, index) => {
        const y = event.stemEndY + (event.direction === "up" ? index * 4 : -index * 4);
        const path = event.direction === "up"
          ? `M${event.stemX} ${y}q11 4 7 11q-3-5-7-6`
          : `M${event.stemX} ${y}q-11-4-7-11q3 5 7 6`;
        return `<path class="note-flag" d="${path}"/>`;
      }).join("");
      return `${headsSvg}${stem}${flags}`;
    }).join("");
    const beamSvg = beams.map(group => Array.from({ length: group[0].flagCount }, (_, index) => {
      const offset = (index + 1) * (group[0].direction === "up" ? 3 : -3);
      const first = group[0];
      const last = group[group.length - 1];
      return `<line class="note-beam" x1="${first.stemX}" y1="${first.stemEndY + offset}" x2="${last.stemX}" y2="${last.stemEndY + offset}"/>`;
    }).join("")).join("");
    const tupletSvg = tuplets.map(group => {
      const first = group[0];
      const last = group[group.length - 1];
      const above = first.direction === "up";
      const y = above
        ? Math.min(...group.map(event => event.stemEndY)) - 7
        : Math.max(...group.map(event => event.stemEndY)) + 7;
      const startX = first.x - 3;
      const endX = last.x + 3;
      const hook = above ? 4 : -4;
      return `<path class="tuplet-bracket" d="M${startX} ${y + hook}V${y}H${endX}V${y + hook}"/><text class="tuplet-label" x="${(startX + endX) / 2}" y="${y + (above ? -1 : 10)}">${escapeXml(first.tuplet.split(":")[0])}</text>`;
    }).join("");
    const restsSvg = rests.map(rest => {
      const x = beatX(project, rest.beat);
      return restSvg(rest, x);
    }).join("");
    const measureTitle = notes.map(note => note.pitch).join(", ");
    const staffJoin = `<line class="staff-join" x1="24" y1="31" x2="24" y2="141"/>`;
    return `<article class="measure" data-measure="${measureNumber}"><div class="measure-top"><span>Measure ${measureNumber}</span><span>${escapeXml(project.meter)}</span></div><svg viewBox="0 0 230 158" role="img" aria-label="Measure ${measureNumber}: ${escapeXml(measureTitle)}">${clefSvg("G", 3, 26, 51)}${clefSvg("F", 3, 87, 43)}${trebleLines}${bassLines}${staffJoin}${beamSvg}${tupletSvg}${noteSvg}${restsSvg}<line class="bar-line" x1="224" y1="31" x2="224" y2="141"/></svg></article>`;
  }

  return Object.freeze({
    renderMeasure,
    clefSvg,
    accidentalSvg,
    durationFamily,
    DURATION_FAMILIES,
    articulationSummary,
    articulationSet,
    isDetached,
    isSustained,
    hasAccent,
    ARTICULATION_LABELS
  });
});
