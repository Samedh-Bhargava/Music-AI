(function (root, factory) {
  const notation = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = notation;
  root.SonoraNotation = notation;
})(globalThis, function () {
  "use strict";

  /* Canvas geometry for one measure. The staff is drawn at a size that stays
     readable inside the studio grid and in print. */
  const VIEW_WIDTH = 360;
  const VIEW_HEIGHT = 200;
  const STAFF_LEFT = 34;
  const STAFF_RIGHT = VIEW_WIDTH - 10;
  const BEAT_LEFT = 68;
  const BEAT_RIGHT = VIEW_WIDTH - 38;
  const BAR_LEFT_EDGE = STAFF_LEFT + 2;
  const BAR_RIGHT_EDGE = STAFF_RIGHT;

  const escapeXml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
  }[char]));

  const round = (value, places = 3) => Number(Number(value).toFixed(places));

  const pitchInfo = pitch => {
    const match = /^([A-G])([#b]?)(-?\d+)$/.exec(String(pitch));
    if (!match) return null;
    const letter = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 }[match[1]];
    return { step: Number(match[3]) * 7 + letter, accidental: match[2], letter: match[1], octave: Number(match[3]) };
  };

  const staffFor = note => note.hand === "L" || Number(note.staffNumber) === 2
    ? { hand: "L", bottom: 162, top: 118, baseStep: 18, clef: "F", label: "Bass staff" }
    : { hand: "R", bottom: 82, top: 38, baseStep: 30, clef: "G", label: "Treble staff" };

  const noteY = (step, staff) => staff.bottom - (step - staff.baseStep) * 5.5;

  const beatsInBar = project => {
    const [numerator, denominator] = String(project.meter || "4/4").split("/").map(Number);
    const beats = numerator * 4 / (denominator || 4);
    return Number.isFinite(beats) && beats > 0 ? beats : 4;
  };

  const GRACE_GAP = 15;

  /* Horizontal position of a beat. Notes never collapse onto one x: each beat
     gets its own column across the usable width of the measure. */
  const beatX = (project, beat, layout) => {
    const barBeats = beatsInBar(project);
    const value = Math.min(barBeats, Math.max(0, Number(beat) || 0));
    const left = layout ? layout.beatLeft : BEAT_LEFT;
    const right = layout ? layout.beatRight : BEAT_RIGHT;
    return left + value / barBeats * (right - left);
  };

  /* Every measure keeps the same canvas size. Dense measures compress their
     marks inside that box instead of growing wider than the other measures. */
  function measureLayout(project, notes = [], rests = []) {
    const zeroGrace = new Map();
    for (const note of notes) {
      if (!note.grace || (Number(note.beat) || 0) > .001) continue;
      const key = `${note.hand === "L" ? "L" : "R"}|${note.voice || "1"}`;
      zeroGrace.set(key, (zeroGrace.get(key) || 0) + 1);
    }
    const maxZeroGrace = Math.max(0, ...zeroGrace.values());
    const graceRoom = Math.min(30, maxZeroGrace * 10);
    const beatLeft = BEAT_LEFT + graceRoom;
    return { width: VIEW_WIDTH, beatLeft, beatRight: BEAT_RIGHT };
  }

  const flagCount = duration => duration <= .07 ? 4 : duration <= .13 ? 3 : duration <= .26 ? 2 : duration <= .51 ? 1 : 0;
  const isDotted = duration => [.09375, .1875, .375, .75, 1.5, 3].some(value => Math.abs(value - duration) < .001);

  /* ---------------------------------------------------------------------
   * Duration families.
   * A printed score distinguishes note values by the shape of the symbol.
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
    for (const family of DURATION_FAMILIES) {
      if (value >= family.beats - 1e-6) return family;
    }
    return DURATION_FAMILIES[DURATION_FAMILIES.length - 1];
  }

  /* ---------------------------------------------------------------------
   * Articulations and connections (ties, holds, slurs).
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

  /* Ties: MusicXML uses start / continue / stop. A plain `tie: true` with no
     list is treated as the start of a hold. */
  const tieTypes = note => {
    const set = new Set((Array.isArray(note.ties) ? note.ties : [])
      .filter(value => value === "start" || value === "stop" || value === "continue"));
    if (set.delete("continue")) { set.add("start"); set.add("stop"); }
    if (!set.size && note.tie === true) set.add("start");
    return set;
  };
  const isTied = note => tieTypes(note).size > 0;

  const isDetached = note => {
    const set = articulationSet(note);
    return set.has("staccato") || set.has("staccatissimo");
  };

  const isSustained = note => {
    const set = articulationSet(note);
    return set.has("tenuto") || set.has("detached-legato");
  };

  const hasAccent = note => {
    const set = articulationSet(note);
    return set.has("accent") || set.has("strong-accent") || set.has("marcato");
  };

  function articulationSummary(note) {
    const set = articulationSet(note);
    const parts = [];
    if (set.has("spiccato")) parts.push("Spiccato");
    else if (isDetached(note)) parts.push("Staccato");
    else if (set.has("detached-legato")) parts.push("Portato");
    if (hasAccent(note)) parts.push("Accented");
    if (isSustained(note)) parts.push("Tenuto");
    if (set.has("fermata")) parts.push("Fermata");
    if (note.grace) parts.push(note.ornament === "acciaccatura" ? "Grace (slashed)" : "Grace");
    if (note.ornament && note.ornament !== "acciaccatura" && note.ornament !== "appoggiatura") {
      parts.push({ mordent: "Mordent", "inverted-mordent": "Inverted mordent", turn: "Turn", "inverted-turn": "Inverted turn", trill: "Trill", tremolo: "Tremolo" }[note.ornament] || note.ornament);
    }
    const ties = tieTypes(note);
    if (ties.has("start") && ties.has("stop")) parts.push("Tied through");
    else if (ties.has("start")) parts.push("Tied to next note");
    else if (ties.has("stop")) parts.push("Tied from previous");
    if (note.slurStart && note.slurStop) parts.push("Slur start and end");
    else if (note.slurStart) parts.push("Slur start");
    else if (note.slurStop) parts.push("Slur end");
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
   * Note head sprites. Each printed value has its own head shape.
   * ------------------------------------------------------------------- */
  function noteHeadSvg(glyph, x, y, grace) {
    const scale = grace ? .84 : 1;
    const transform = `translate(${round(x)} ${round(y)}) rotate(-20) scale(${scale})`;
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
    const y = duration >= 3.5 ? 56 : duration >= 1.5 ? 68 : 88;
    const dotted = isDotted(duration) ? `<circle class="rest-dot" cx="${round(x + 10)}" cy="${y - 11}" r="1.5"/>` : "";
    return `<g aria-label="${duration}-beat rest"><title>${duration}-beat rest</title><text class="score-rest" x="${round(x)}" y="${y}" text-anchor="middle" font-size="22">${glyph}</text>${dotted}</g>`;
  }

  function articulationSvg(note, x, y, above) {
    const set = articulationSet(note);
    const marks = [];
    if (hasAccent(note)) {
      const strong = set.has("strong-accent") || set.has("marcato");
      marks.push(strong
        ? `<path class="artic-mark accent strong" d="M${x - 4} ${y + (above ? -3 : 3)}l4 6 4-6"/>`
        : `<path class="artic-mark accent" d="M${x - 4.5} ${y + (above ? -2.5 : 2.5)}l4.5 6 4.5-6"/>`);
    }
    if (set.has("tenuto") || set.has("detached-legato")) {
      const lineY = y + (above ? -2 : 2);
      marks.push(`<line class="artic-mark ${set.has("tenuto") ? "tenuto" : "portato"}" x1="${x - 4.5}" y1="${lineY}" x2="${x + 4.5}" y2="${lineY}"/>`);
    }
    if (isDetached(note) || set.has("spiccato")) {
      const yy = y + (above ? -4 : 4);
      marks.push(set.has("spiccato")
        ? `<path class="artic-mark spiccato" d="M${x} ${yy - 2.6}l2.6 5h-5.2Z"/>`
        : `<path class="artic-mark staccato" d="M${x} ${yy - 2.4}a2.4 2.4 0 1 0 .01 0Z"/>`);
    }
    if (!marks.length) return "";
    return `<g class="articulation-group">${marks.join("")}</g>`;
  }

  function fermataSvg(x, y, above) {
    const yy = y + (above ? -8 : 8);
    return `<g class="fermata-mark" aria-label="Fermata"><title>Fermata — hold the note</title><path d="M${x - 5.5} ${yy + (above ? 3 : -3)}q5.5-7 11 0"/><circle cx="${x}" cy="${yy + (above ? 5 : -5)}" r="1.3"/></g>`;
  }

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

  /* ---------------------------------------------------------------------
   * Event layout.
   *
   * Notes that start at the same beat, on the same staff and in the same
   * voice belong to one chord, even when their durations differ. Grouping
   * them by beat alone stops chords from splitting into overlapping columns
   * (audio transcriptions often give each chord tone its own duration).
   * ------------------------------------------------------------------- */
  function buildEvents(project, notes, layout) {
    const grouped = new Map();
    for (const [noteIndex, note] of notes.entries()) {
      const staff = staffFor(note);
      const beat = round(Number(note.beat) || 0, 4);
      const voice = String(note.voice || "1");
      const grace = note.grace === true;
      // Grace notes keep their own column so they never stack on the note they lead into.
      const key = grace ? `${staff.hand}|${voice}|${beat}|grace:${noteIndex}` : `${staff.hand}|${voice}|${beat}`;
      if (!grouped.has(key)) {
        grouped.set(key, { beat, staff, voice, duration: 0, tuplet: null, notes: [], grace });
      }
      const event = grouped.get(key);
      event.notes.push(note);
      event.duration = Math.max(event.duration, Number(note.duration) || 1);
      if (!event.tuplet && note.tuplet) event.tuplet = note.tuplet;
    }
    const events = [...grouped.values()];
    const graceGroups = new Map();
    for (const event of events) {
      if (!event.grace) continue;
      const key = `${event.staff.hand}|${event.voice}|${event.beat}`;
      if (!graceGroups.has(key)) graceGroups.set(key, []);
      graceGroups.get(key).push(event);
    }
    for (const group of graceGroups.values()) {
      const gap = group.length > 3 ? 8 : GRACE_GAP;
      group.forEach((event, index) => {
        event.graceOffset = -(group.length - index) * gap;
        event.graceBeamGroup = group.length > 1 ? group : null;
      });
    }
    const voicesByStaff = new Map();
    const voicesByBeat = new Map();
    const addVoice = (map, key, voice) => {
      if (!map.has(key)) map.set(key, new Set());
      map.get(key).add(voice);
    };
    for (const event of events) {
      addVoice(voicesByStaff, event.staff.hand, event.voice);
      addVoice(voicesByBeat, `${event.staff.hand}|${event.beat}`, event.voice);
    }
    const sortVoices = voices => [...voices].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const orderedVoices = map => new Map([...map].map(([key, voices]) => [key, sortVoices(voices)]));
    const staffVoices = orderedVoices(voicesByStaff);
    const beatVoices = orderedVoices(voicesByBeat);
    const clampY = y => Math.max(11, Math.min(VIEW_HEIGHT - 11, y));

    for (const event of events) {
      const voiceOrder = staffVoices.get(event.staff.hand);
      const info = event.notes.map(note => ({ note, pitch: pitchInfo(note.pitch) })).filter(item => item.pitch).sort((a, b) => a.pitch.step - b.pitch.step);
      const averageStep = info.length ? info.reduce((sum, item) => sum + item.pitch.step, 0) / info.length : event.staff.baseStep + 4;
      const middleLine = event.staff.baseStep + 4;
      // Middle-line rule: notes on or below the middle line take an up stem,
      // notes above it take a down stem. Simultaneous voices alternate.
      event.direction = voiceOrder.length > 1
        ? (voiceOrder.indexOf(event.voice) % 2 === 0 ? "up" : "down")
        : (averageStep > middleLine + 0.01 ? "down" : "up");
      event.flagCount = flagCount(event.duration);
      event.family = durationFamily(event.duration);
      event.x = beatX(project, event.beat, layout) + (event.graceOffset || 0);
      const laneVoices = beatVoices.get(`${event.staff.hand}|${event.beat}`);
      const laneSpacing = !laneVoices || laneVoices.length <= 2 ? 10 : Math.min(13, 30 / Math.max(1, laneVoices.length - 1));
      event.laneOffset = laneVoices.length > 1 ? (laneVoices.indexOf(event.voice) - (laneVoices.length - 1) / 2) * laneSpacing : 0;

      /* Seconds and unisons are displaced: within a cluster of adjacent
         staff steps, notes alternate left and right of the beat column. */
      const offsets = new Array(info.length).fill(0);
      let clusterStart = 0;
      for (let index = 1; index <= info.length; index++) {
        const clustered = index < info.length && info[index].pitch.step - info[index - 1].pitch.step <= 1;
        if (clustered) continue;
        for (let member = clusterStart; member < index; member++) {
          if (index - clusterStart > 1) offsets[member] = (member - clusterStart) % 2 === 0 ? -6 : 6;
        }
        clusterStart = index;
      }

      event.heads = info.map(({ note, pitch }, index) => ({
        note, pitch,
        x: event.x + event.laneOffset + offsets[index],
        y: clampY(noteY(pitch.step, event.staff))
      }));
      const stemYs = event.heads.map(head => head.y);
      event.stemX = event.direction === "up"
        ? Math.max(...event.heads.map(head => head.x)) + 4
        : Math.min(...event.heads.map(head => head.x)) - 4;
      event.stemStartY = stemYs.length ? (event.direction === "up" ? Math.max(...stemYs) : Math.min(...stemYs)) : 82;
      const middleLineY = noteY(middleLine, event.staff);
      // Stems reach at least the middle line when notes sit far from it.
      event.stemEndY = event.direction === "up"
        ? Math.min(event.stemStartY - 26, middleLineY)
        : Math.max(event.stemStartY + 26, middleLineY);
      event.stemEndY = Math.max(4, Math.min(VIEW_HEIGHT - 4, event.stemEndY));
    }
    events.sort((a, b) => a.beat - b.beat || a.staff.hand.localeCompare(b.staff.hand) || a.voice.localeCompare(b.voice, undefined, { numeric: true }));
    return events;
  }

  /* Group consecutive events that share a key (beams and tuplets). */
  function contiguousGroups(events, keyOf, minLength) {
    const byKey = new Map();
    for (const event of events) {
      const key = keyOf(event);
      if (key == null) continue;
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push(event);
    }
    const groups = [];
    for (const keyEvents of byKey.values()) {
      let run = [];
      const flush = () => { if (run.length >= minLength) groups.push(run); run = []; };
      for (const event of keyEvents) {
        const previous = run[run.length - 1];
        if (previous && Math.abs(previous.beat + previous.duration - event.beat) > .001) flush();
        run.push(event);
      }
      flush();
    }
    return groups;
  }

  const beamGroups = events => contiguousGroups(events,
    event => event.flagCount ? `${event.staff.hand}:${event.voice}:${event.direction}:${event.flagCount}` : null, 2);

  const tupletGroups = events => contiguousGroups(events,
    event => event.tuplet ? `${event.staff.hand}:${event.voice}:${event.direction}:${event.tuplet}` : null, 1);

  /* ---------------------------------------------------------------------
   * Ties and slurs.
   *
   * A tie connects two notes of the SAME pitch and adds their lengths. A
   * slur connects different notes and asks for legato. Both are drawn as
   * curved lines between the actual note heads. When the partner note sits
   * in another measure, the curve runs out to the bar line so the reader
   * can see the connection continue.
   * ------------------------------------------------------------------- */
  function connectionSvg(events, layout) {
    const barRight = (layout ? layout.width : VIEW_WIDTH) - 8;
    const flat = events
      .flatMap(event => event.heads.map(head => ({ event, head, note: head.note, beat: event.beat, hand: event.staff.hand })))
      .sort((a, b) => a.beat - b.beat || a.hand.localeCompare(b.hand));

    const sameVoice = (a, b) => a.hand === b.hand && String(a.note.voice || "1") === String(b.note.voice || "1");

    /* Pair each start mark with the nearest later stop mark that it can
       connect to. Starts and stops without a partner in this measure run to
       the bar line, so the curve continues in the next measure. */
    const pairEnds = (isStart, isStop, matches) => {
      const usedStops = new Set();
      const pairs = [];
      const openStarts = [];
      for (const start of flat) {
        if (!isStart(start)) continue;
        const stop = flat.find(item => item.beat > start.beat + 1e-4 && !usedStops.has(item)
          && isStop(item) && matches(start, item));
        if (stop) { usedStops.add(stop); pairs.push([start, stop]); }
        else openStarts.push(start);
      }
      const openStops = flat.filter(item => isStop(item) && !usedStops.has(item));
      return { pairs, openStarts, openStops };
    };

    const curve = (className, x1, y1, x2, y2, side, lift) => {
      const startX = Math.min(x1, x2 - 6);
      const endX = Math.max(x2, startX + 10);
      const span = endX - startX;
      const arch = side * lift(span);
      return `<path class="${className}" d="M${round(startX)} ${round(y1)}C${round(startX + span * .28)} ${round(y1 + arch)} ${round(startX + span * .72)} ${round(y2 + arch)} ${round(endX)} ${round(y2)}"/>`;
    };

    const group = kind => {
      const tie = kind === "tie";
      const { pairs, openStarts, openStops } = pairEnds(
        item => tie ? tieTypes(item.note).has("start") : item.note.slurStart === true,
        item => tie ? tieTypes(item.note).has("stop") : item.note.slurStop === true,
        (a, b) => sameVoice(a, b) && (!tie || a.note.pitch === b.note.pitch)
      );
      const wording = tie
        ? { group: "hold-mark", path: "note-tie", pair: ["Tie", "Tied to the matching note"], next: ["Tie continuing", "Tied into the next measure"], previous: ["Tie from the previous measure", "Tied from the previous measure"] }
        : { group: "slur-mark", path: "note-slur", pair: ["Slur", "Slur — play smoothly connected"], next: ["Slur continuing", "Slur into the next measure"], previous: ["Slur from the previous measure", "Slur from the previous measure"] };
      const inset = tie ? 5 : 4;
      const offset = tie ? 6 : 11;
      const lift = tie ? span => Math.max(5, Math.min(13, span * .28)) : span => Math.max(9, Math.min(26, span * .3));
      // Ties bow away from the stem tip; slurs bow toward it.
      const sideOf = item => (item.event.direction === "up" ? 1 : -1) * (tie ? 1 : -1);
      const endY = item => item.head.y + sideOf(item) * offset;
      const mark = (text, x1, y1, x2, y2, side) => `<g class="${wording.group}" aria-label="${text[0]}"><title>${text[1]}</title>${curve(wording.path, x1, y1, x2, y2, side, lift)}</g>`;

      const pieces = pairs.map(([start, stop]) => mark(wording.pair,
        start.head.x + inset, endY(start), stop.head.x - inset, endY(stop), sideOf(start)));
      for (const start of openStarts) {
        pieces.push(mark(wording.next, start.head.x + inset, endY(start), barRight - 2, endY(start), sideOf(start)));
      }
      for (const stop of openStops) {
        pieces.push(mark(wording.previous, BAR_LEFT_EDGE + 4, endY(stop), stop.head.x - inset, endY(stop), sideOf(stop)));
      }
      return pieces.join("");
    };

    return group("tie") + group("slur");
  }

  function renderMeasure(project, measureNumber, notes = [], rests = [], noteNamesVisible = false, options = {}) {
    const showFingering = options.showFingering !== false;
    const showDynamics = options.showDynamics !== false;
    const showArticulations = options.showArticulations !== false;
    const selectedIds = options.selectedIds instanceof Set ? options.selectedIds : new Set();
    const currentIds = options.currentIds instanceof Set ? options.currentIds : new Set(Array.isArray(options.currentIds) ? options.currentIds : []);
    const orderNumbers = options.orderNumbers && typeof options.orderNumbers === "object" ? options.orderNumbers : {};
    const mutedParts = options.mutedParts instanceof Set ? options.mutedParts : new Set(Array.isArray(options.mutedParts) ? options.mutedParts : []);
    if (!notes.length && !rests.length) {
      return `<article class="measure" data-measure="${measureNumber}"><div class="measure-top"><span>Measure ${measureNumber}</span><span>${escapeXml(project.meter)}</span></div><div class="measure-empty">Empty measure</div></article>`;
    }
    const treble = staffFor({ hand: "R" });
    const bass = staffFor({ hand: "L" });
    const layout = measureLayout(project, notes, rests);
    const staffRight = layout.width - 8;
    const staffLines = staff => [0, 1, 2, 3, 4].map(step => `<line class="staff-line" x1="${STAFF_LEFT}" y1="${staff.bottom - step * 11}" x2="${round(staffRight)}" y2="${staff.bottom - step * 11}"/>`).join("");
    const barBeats = beatsInBar(project);
    const beatTicks = [];
    for (let beat = 1; beat < barBeats; beat++) {
      const x = round(beatX(project, beat, layout));
      beatTicks.push(`<line class="beat-tick" x1="${x}" y1="${treble.top}" x2="${x}" y2="${treble.top + 2}"/>`);
      beatTicks.push(`<line class="beat-tick" x1="${x}" y1="${bass.bottom - 2}" x2="${x}" y2="${bass.bottom}"/>`);
    }
    const events = buildEvents(project, notes, layout);
    const onsetCount = new Set(events.filter(event => !event.grace).map(event => round(event.beat, 4))).size;
    const dense = onsetCount > 16 || events.length > 24;
    const beams = beamGroups(events);
    const graceBeams = [...new Set(events.map(event => event.graceBeamGroup).filter(Boolean))];
    const beamed = new Set([...beams.flat(), ...graceBeams.flat()]);
    const tuplets = tupletGroups(events);

    const noteSvg = events.map(event => {
      const staff = event.staff;
      const extremeY = event.direction === "up" ? Math.min(...event.heads.map(head => head.y)) : Math.max(...event.heads.map(head => head.y));
      const headsSvg = event.heads.map(({ note, pitch, x, y }, headIndex) => {
        const ledgerLines = [];
        for (let step = staff.baseStep + 10; step <= pitch.step; step += 2) {
          ledgerLines.push(`<line class="ledger-line" x1="${round(x - 7)}" y1="${round(noteY(step, staff))}" x2="${round(x + 7)}" y2="${round(noteY(step, staff))}"/>`);
        }
        for (let step = staff.baseStep - 2; step >= pitch.step; step -= 2) {
          ledgerLines.push(`<line class="ledger-line" x1="${round(x - 7)}" y1="${round(noteY(step, staff))}" x2="${round(x + 7)}" y2="${round(noteY(step, staff))}"/>`);
        }
        const graceClass = note.grace ? " grace-note" : "";
        const head = noteNamesVisible
          ? `<text class="note-name-label${graceClass}" x="${round(x)}" y="${round(y)}">${escapeXml(note.pitch)}</text>`
          : noteHeadSvg(event.family.glyph, x, y, note.grace);
        const accidental = noteNamesVisible ? "" : accidentalSvg(pitch.accidental, x - 11, y);
        const ornament = { acciaccatura: "gr", appoggiatura: "app", mordent: "mord.", "inverted-mordent": "mord.", turn: "turn", "inverted-turn": "turn", trill: "tr", tremolo: "trem." }[note.ornament] || "";
        const ornamentSvg = ornament ? `<text class="ornament-label" x="${round(x - 2)}" y="${round(y - 13)}">${ornament}</text>` : "";
        const dot = !noteNamesVisible && isDotted(Number(note.duration)) ? `<circle class="note-dot" cx="${round(x + 8)}" cy="${round(y - 1)}" r="1.5"/>` : "";
        const above = event.direction === "up";
        const marks = noteNamesVisible ? "" : [
          showArticulations ? articulationSvg(note, x, y, above) : "",
          showArticulations && headIndex === 0 && articulationSet(note).has("fermata") ? fermataSvg(x, y, above) : "",
          showFingering ? fingeringSvg(note.finger, x, y, above) : "",
          showDynamics && headIndex === 0 ? dynamicSvg(note.dynamic, event.x + event.laneOffset, extremeY, above) : ""
        ].join("");
        const summary = articulationSummary(note);
        const title = [
          `${note.pitch}`,
          `measure ${measureNumber}`,
          `beat ${round(Number(note.beat) + 1, 2)}`,
          `${event.family.label}`,
          summary,
          note.finger ? `finger ${note.finger}` : "",
          note.dynamic ? `dynamic ${note.dynamic}` : ""
        ].filter(Boolean).join(", ");
        const order = orderNumbers[note.id];
        const orderBadge = order != null && headIndex === 0 && !note.grace
          ? (() => {
            const badgeX = Math.max(12, Math.min(layout.width - 12, x + (above ? -11 : 11)));
            const badgeY = Math.max(10, Math.min(VIEW_HEIGHT - 10, y - 10));
            return `<g class="order-mark" aria-label="Note order ${escapeXml(order)}"><title>Play order ${escapeXml(order)}</title><circle cx="${round(badgeX)}" cy="${round(badgeY)}" r="6.5"/><text x="${round(badgeX)}" y="${round(badgeY + 2.8)}" text-anchor="middle">${escapeXml(order)}</text></g>`;
          })()
          : "";
        const classes = ["score-note"];
        if (note.grace) classes.push("grace-note-group");
        if (isDetached(note)) classes.push("is-detached");
        if (hasAccent(note)) classes.push("is-accented");
        if (isSustained(note)) classes.push("is-sustained");
        if (isTied(note)) classes.push("is-tied");
        if (note.slurStart || note.slurStop) classes.push("is-slurred");
        if (selectedIds.has(note.id)) classes.push("is-selected");
        if (currentIds.has(note.id)) classes.push("is-current-note");
        if (note.confidence != null && Number(note.confidence) < 0.45) classes.push("is-uncertain");
        if (mutedParts.has(String(note.part || "P1"))) classes.push("is-muted");
        return `<g class="${classes.join(" ")}" data-note-id="${escapeXml(note.id)}" data-note-pitch="${escapeXml(note.pitch)}" data-note-measure="${measureNumber}" data-note-beat="${escapeXml(note.beat)}" data-note-kind="${escapeXml(event.family.id)}" data-note-articulation="${escapeXml(summary)}" data-note-finger="${escapeXml(note.finger || "")}" data-note-dynamic="${escapeXml(note.dynamic || "")}" data-note-tie="${isTied(note) ? "true" : "false"}" data-note-slur="${note.slurStart || note.slurStop ? "true" : "false"}" data-note-duration="${escapeXml(note.duration)}" data-note-order="${order != null ? escapeXml(order) : ""}"><title>${escapeXml(title)}</title>${ledgerLines.join("")}${orderBadge}${accidental}${head}${dot}${ornamentSvg}${marks}</g>`;
      }).join("");
      const stemless = event.duration >= 3.5;
      const stem = stemless || noteNamesVisible ? "" : `<line class="note-stem stem-${event.direction}" x1="${round(event.stemX)}" y1="${round(event.stemStartY)}" x2="${round(event.stemX)}" y2="${round(event.stemEndY)}"/>`;
      const flags = !event.flagCount || beamed.has(event) || noteNamesVisible ? "" : Array.from({ length: event.flagCount }, (_, index) => {
        const y = event.stemEndY + (event.direction === "up" ? index * 4 : -index * 4);
        const path = event.direction === "up"
          ? `M${round(event.stemX)} ${round(y)}q11 4 7 11q-3-5-7-6`
          : `M${round(event.stemX)} ${round(y)}q-11-4-7-11q3 5 7 6`;
        return `<path class="note-flag" d="${path}"/>`;
      }).join("");
      return `${headsSvg}${stem}${flags}`;
    }).join("");

    const beamSvg = beams.map(group => Array.from({ length: group[0].flagCount }, (_, index) => {
      const offset = (index + 1) * (group[0].direction === "up" ? 3 : -3);
      const first = group[0];
      const last = group[group.length - 1];
      return `<line class="note-beam" x1="${round(first.stemX)}" y1="${round(first.stemEndY + offset)}" x2="${round(last.stemX)}" y2="${round(last.stemEndY + offset)}"/>`;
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
      return `<path class="tuplet-bracket" d="M${round(startX)} ${round(y + hook)}V${round(y)}H${round(endX)}V${round(y + hook)}"/><text class="tuplet-label" x="${round((startX + endX) / 2)}" y="${round(y + (above ? -1 : 10))}">${escapeXml(String(first.tuplet).split(":")[0])}</text>`;
    }).join("");
    const graceBeamSvg = graceBeams.map(group => {
      const first = group[0];
      const last = group[group.length - 1];
      const levels = Math.min(...group.map(event => event.flagCount)) || 1;
      return Array.from({ length: levels }, (_, index) => {
        const offset = (index + 1) * (first.direction === "up" ? 3 : -3);
        return `<line class="note-beam grace-beam" x1="${round(first.stemX)}" y1="${round(first.stemEndY + offset)}" x2="${round(last.stemX)}" y2="${round(last.stemEndY + offset)}"/>`;
      }).join("");
    }).join("");
    const restsSvg = rests.map(rest => {
      const x = beatX(project, rest.beat, layout);
      return restSvg(rest, x);
    }).join("");
    const connections = connectionSvg(events, layout);
    const measureTitle = notes.map(note => note.pitch).join(", ");
    const staffJoin = `<line class="staff-join" x1="${STAFF_LEFT - 1}" y1="${treble.top}" x2="${STAFF_LEFT - 1}" y2="${bass.bottom}"/>`;
    return `<article class="measure${dense ? " is-dense" : ""}" data-measure="${measureNumber}"><div class="measure-top"><span>Measure ${measureNumber}</span><span>${notes.length ? `${notes.length} note${notes.length === 1 ? "" : "s"}` : escapeXml(project.meter)}</span></div><svg class="score-svg" viewBox="0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Measure ${measureNumber}: ${escapeXml(measureTitle || "rests")}">${clefSvg("G", 3, treble.top - 4, 50)}${clefSvg("F", 3, bass.top - 3, 42)}${staffLines(treble)}${staffLines(bass)}${staffJoin}${beatTicks.join("")}${beamSvg}${graceBeamSvg}${tupletSvg}${connections}${restsSvg}${noteSvg}<line class="bar-line" x1="${round(staffRight)}" y1="${treble.top}" x2="${round(staffRight)}" y2="${bass.bottom}"/></svg></article>`;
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
    tieTypes,
    ARTICULATION_LABELS
  });
});
