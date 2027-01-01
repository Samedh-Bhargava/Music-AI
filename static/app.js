(() => {
      "use strict";
      const STORAGE_KEY = "sonora.score-studio.v1";
      const CHECKPOINT_KEY = "sonora.playback-checkpoints.v1";
      const PRACTICE_HISTORY_KEY = "sonora.practice-history.v1";
      const CLOUD_SESSION_KEY = "sonora.cloud-session.v1";
      const SUPABASE_URL = "https://wltervpxulekpwsxrope.supabase.co";
      const SUPABASE_PUBLIC_KEY = "sb_publishable_hweBVG6gVkRyfGc2O2DG8Q_MXl0QGxR";
      const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
      const NOTE_OPTIONS = [];
      for (let octave = 0; octave <= 8; octave++) {
        for (const pitch of NOTE_NAMES) NOTE_OPTIONS.push(`${pitch}${octave}`);
      }
      const DURATIONS = [
        ["0.0625", "1/64"], ["0.125", "1/32"], ["0.25", "1/16"], ["0.5", "1/8"], ["0.75", "Dotted 1/8"],
        ["1", "1/4"], ["1.5", "Dotted 1/4"], ["2", "1/2"],
        ["3", "Dotted 1/2"], ["4", "Whole"]
      ];
      const NOTES_PER_PAGE = 100;
      const DYNAMICS = ["pp", "p", "mp", "mf", "f", "ff"];
      const VELOCITIES = { pp: 34, p: 48, mp: 64, mf: 80, f: 98, ff: 114 };
      const RANGES = { Piano: [21, 108], Guitar: [40, 88], Violin: [55, 103], Flute: [60, 96], Other: [0, 127] };
      const KEY_FIFTHS = { "C major": 0, "G major": 1, "D major": 2, "A major": 3, "E major": 4, "B major": 5, "F# major": 6, "C# major": 7, "F major": -1, "Bb major": -2, "Eb major": -3, "Ab major": -4, "Db major": -5, "Gb major": -6, "Cb major": -7, "A minor": 0, "E minor": 1, "B minor": 2, "F# minor": 3, "C# minor": 4, "G# minor": 5, "D# minor": 6, "A# minor": 7, "D minor": -1, "G minor": -2, "C minor": -3, "F minor": -4, "Bb minor": -5, "Eb minor": -6, "Ab minor": -7 };
      const PIANO_KEY_MAP = { z: 60, s: 61, x: 62, d: 63, c: 64, v: 65, g: 66, b: 67, h: 68, n: 69, j: 70, m: 71, q: 72, "2": 73, w: 74, "3": 75, e: 76, r: 77, "5": 78, t: 79, "6": 80, y: 81, "7": 82, u: 83, i: 84 };
      const state = { projects: [], currentId: null, view: "studio", filter: "", undo: [], redo: [], audio: null, sources: [], sampleBuffers: new Map(), sampleLoading: new Map(), samplePromise: null, playTimer: null, stopTimer: null, playbackScheduleTimer: null, playbackFrame: null, playback: null, playing: false, playbackPaused: false, pausedPlayback: null, playStarted: 0, playLength: 0, playbackStartBeat: 0, playbackEndBeat: 0, practiceStart: 1, practiceEnd: 0, practiceSpeed: 1, practiceHand: "both", practiceLoop: false, showChordKeys: false, animatePiano: true, playbackPart: "all", checkpoints: {}, pendingDeleteId: null, deletedIds: [], noteNamesVisible: false, notePage: 0, selectedNoteIds: new Set(), reviewHidden: false, toastTimer: null, apiHealth: null, analysisRunning: false, needsSignIn: false, songProjectId: null, songInstrumentProjectId: null, songTab: "upload", songMode: "medium", songInstrument: "Piano", songAnalyzeInstrument: "Auto", songView: "tab", guitarTuning: "standard", guitarCapo: 0, songLoop: false, songCountIn: false, songSpeed: 1, songLoopStart: 1, songLoopEnd: 0, songCountInToken: null, songSearchResults: [], songTracks: null, songActiveTrack: null, songPreview: null, songAudioUrls: {}, songJob: null, songLoading: false, songShowAll: false, songHydrating: null, practiceTool: "section", practiceFocusId: null, practiceTempo: null, practiceMetronome: false, practiceCountIn: false, loopPass: 0, practiceHistory: [], coach: null, coachFeedback: null, coachSaved: false, coachMidiStatus: "", micStatus: "", micListening: false, micPending: [], coachTiming: [], coachHistoryEntry: null, midiAccess: null, chordRound: null, chordSelected: [], externalPiano: { supported: null, status: "idle", devices: [], selectedId: "", connectedId: "", connectedName: "", message: "", playing: false, paused: false, playingProjectId: null, progress: { percent: 0, measure: 1, beat: 0, playheadSeconds: 0 }, tempo: null, velocity: 100, transpose: 0, hand: "both", partId: "all", staff: "all", canPlay: false, summary: null }, cloud: { config: null, session: null, user: null, ready: false, syncTimer: null, syncing: false, syncAgain: false } };
      const PLAYBACK_SOUNDS = ["Piano", "Guitar", "Violin", "Flute", "Synth"];
      const CHORD_PITCH_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
      const CHORD_SHAPES = [
        { quality: "major", suffix: "", intervals: [0, 4, 7] },
        { quality: "minor", suffix: "m", intervals: [0, 3, 7] },
        { quality: "dominant 7th", suffix: "7", intervals: [0, 4, 7, 10] },
        { quality: "minor 7th", suffix: "m7", intervals: [0, 3, 7, 10] },
        { quality: "major 7th", suffix: "maj7", intervals: [0, 4, 7, 11] },
        { quality: "sus4", suffix: "sus4", intervals: [0, 5, 7] },
        { quality: "sus2", suffix: "sus2", intervals: [0, 2, 7] },
        { quality: "diminished", suffix: "dim", intervals: [0, 3, 6] },
        { quality: "augmented", suffix: "aug", intervals: [0, 4, 8] }
      ];
      const SONG_MODES = { easy: { label: "Easy", hint: "Melody + bass roots" }, medium: { label: "Medium", hint: "Melody + broken chords" }, hard: { label: "Hard", hint: "Full transcribed notes" } };
      const AUDIO_DB_NAME = "sonora.song-audio.v1";
      const AUDIO_STORE = "audio";
      const $ = selector => document.querySelector(selector);
      const $$ = selector => Array.from(document.querySelectorAll(selector));
      const uid = () => globalThis.crypto && typeof globalThis.crypto.randomUUID === "function" ? globalThis.crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
      const current = () => state.projects.find(project => project.id === state.currentId) || null;
      const noteMidi = pitch => {
        const match = /^([A-G])([#b]?)(-?\d+)$/.exec(String(pitch));
        if (!match) return null;
        const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[match[1]];
        const accidental = match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0;
        const midi = (Number(match[3]) + 1) * 12 + base + accidental;
        return midi >= 0 && midi <= 127 ? midi : null;
      };
      const pitchFromMidi = midi => `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
      const beatsInBar = project => {
        const [numerator, denominator] = String(project.meter || "4/4").split("/").map(Number);
        return numerator * 4 / denominator;
      };
      const maxOf = (values, initial = 0) => {
        let max = initial;
        for (const value of values) {
          const number = Number(value);
          if (Number.isFinite(number) && number > max) max = number;
        }
        return max;
      };
      // Do not spread a large note list into Math.max(...): that overflows the
      // JavaScript call stack on scores with thousands of notes.
      const measureCeiling = (project, minimum = 1) => {
        let max = Math.max(minimum, Number(project?.measureCount) || minimum);
        for (const note of project?.notes || []) {
          const value = Number(note?.measure);
          if (Number.isFinite(value) && value > max) max = Math.floor(value);
        }
        for (const rest of project?.rests || []) {
          const value = Number(rest?.measure);
          if (Number.isFinite(value) && value > max) max = Math.floor(value);
        }
        return max;
      };
      const sortedNotes = project => [...project.notes].sort((a, b) => a.measure - b.measure || a.beat - b.beat || (noteMidi(a.pitch) || 0) - (noteMidi(b.pitch) || 0));
      const beatLabel = value => {
        const number = Number(value) + 1;
        return Number.isFinite(number) ? String(Number(number.toFixed(2))) : "1";
      };
      const defaultProject = () => ({
        id: uid(), title: "Evening Arpeggio", instrument: "Piano", composer: "",
        tempo: 84, meter: "4/4", key: "C major", measureCount: 2,
        notes: [
          { id: uid(), pitch: "C4", measure: 1, beat: 0, duration: 1, hand: "R", finger: 1, dynamic: "mp" },
          { id: uid(), pitch: "E4", measure: 1, beat: 1, duration: 1, hand: "R", finger: 2, dynamic: "mp" },
          { id: uid(), pitch: "G4", measure: 1, beat: 2, duration: 1, hand: "R", finger: 3, dynamic: "mp" },
          { id: uid(), pitch: "C5", measure: 1, beat: 3, duration: 1, hand: "R", finger: 5, dynamic: "mp" },
          { id: uid(), pitch: "A3", measure: 2, beat: 0, duration: 1, hand: "L", finger: 5, dynamic: "mf" },
          { id: uid(), pitch: "C4", measure: 2, beat: 1, duration: 1, hand: "R", finger: 1, dynamic: "mf" },
          { id: uid(), pitch: "E4", measure: 2, beat: 2, duration: 2, hand: "R", finger: 3, dynamic: "mf" }
        ]
      });

      function normalizeProject(value) {
        if (!value || typeof value !== "object" || Array.isArray(value) || !Array.isArray(value.notes)) throw new Error("This file is not a valid Sonora score.");
        const notes = value.notes.map(note => {
          if (!note || typeof note !== "object" || Array.isArray(note)) throw new Error("The score contains an invalid note.");
          const pitch = String(note.pitch || "C4");
          const midi = noteMidi(pitch);
          const measure = Number(note.measure || 1);
          const beat = Number(note.beat || 0);
          const duration = Number(note.duration || 1);
          if (midi === null || !Number.isInteger(measure) || measure < 1 || !Number.isFinite(beat) || beat < 0 || !Number.isFinite(duration) || duration <= 0) {
            throw new Error("The score contains an invalid pitch, measure, beat, or duration.");
          }
          return {
            id: uid(), pitch, measure, beat, duration,
            hand: note.hand === "L" || Number(note.staff) === 2 ? "L" : "R",
            finger: note.finger === "" || note.finger == null ? "" : Math.min(5, Math.max(0, Number(note.finger) || 0)),
            string: note.string == null ? "" : String(note.string).slice(0, 4),
            fret: note.fret != null && Number.isFinite(Number(note.fret)) ? Math.max(0, Math.min(24, Math.round(Number(note.fret)))) : null,
            position: note.position != null && Number.isFinite(Number(note.position)) ? Math.max(1, Math.min(15, Math.round(Number(note.position)))) : null,
            instrumentFingering: typeof note.instrumentFingering === "string" ? note.instrumentFingering.slice(0, 120) : "",
            fluteFingering: Array.isArray(note.fluteFingering) ? note.fluteFingering.filter(key => typeof key === "string").slice(0, 12) : [],
            handReason: typeof note.handReason === "string" ? note.handReason.slice(0, 240) : "",
            handConfidence: note.handConfidence != null && Number.isFinite(Number(note.handConfidence)) ? Math.max(0, Math.min(1, Number(note.handConfidence))) : null,
            fingeringReason: typeof note.fingeringReason === "string" ? note.fingeringReason.slice(0, 240) : "",
            dynamic: DYNAMICS.includes(note.dynamic) ? note.dynamic : "mf",
            confidence: note.confidence != null && Number.isFinite(Number(note.confidence)) ? Math.max(0, Math.min(1, Number(note.confidence))) : null,
            reviewReasons: Array.isArray(note.reviewReasons) ? note.reviewReasons.filter(reason => typeof reason === "string").map(reason => reason.slice(0, 120)).slice(0, 4) : [],
            ornament: ["acciaccatura", "appoggiatura", "mordent", "inverted-mordent", "turn", "inverted-turn", "trill", "tremolo"].includes(note.ornament) ? note.ornament : "",
            part: String(note.part || "P1").slice(0, 40),
            voice: String(note.voice || "1").slice(0, 40),
            staffNumber: String(note.staffNumber || note.staff || (note.hand === "L" ? "2" : "1")).slice(0, 8),
            tuplet: /^\d+:\d+$/.test(String(note.tuplet || "")) ? String(note.tuplet) : null,
            grace: note.grace === true,
            ties: [...new Set((Array.isArray(note.ties) ? note.ties : []).flatMap(tie => tie === "continue" ? ["start", "stop"] : (tie === "start" || tie === "stop" ? [tie] : [])))],
            tie: note.tie === true || (Array.isArray(note.ties) && note.ties.length > 0),
            slurStart: note.slurStart === true || note.slur === "start",
            slurStop: note.slurStop === true || note.slur === "stop",
            articulations: Array.isArray(note.articulations) ? note.articulations.filter(value => typeof value === "string").slice(0, 8) : [],
            fermata: note.fermata === true,
            pedal: typeof note.pedal === "string" ? note.pedal.slice(0, 20) : null,
            velocity: note.velocity != null && Number.isFinite(Number(note.velocity)) ? Math.max(0, Math.min(127, Math.round(Number(note.velocity)))) : null,
            sourceStartSeconds: note.sourceStartSeconds != null && Number.isFinite(Number(note.sourceStartSeconds)) ? Math.max(0, Number(note.sourceStartSeconds)) : null,
            sourceEndSeconds: note.sourceEndSeconds != null && Number.isFinite(Number(note.sourceEndSeconds)) ? Math.max(0, Number(note.sourceEndSeconds)) : null
          };
        });
        const requestedMeasureCount = Number(value.measureCount);
        const measureCount = Math.max(
          1,
          Number.isInteger(requestedMeasureCount) ? requestedMeasureCount : 0,
          ...notes.map(note => note.measure),
          ...(Array.isArray(value.rests) ? value.rests.map(rest => Number(rest?.measure) || 0) : [])
        );
        return {
          schemaVersion: 2,
          id: uid(), title: String(value.title || "Imported score").slice(0, 100),
          instrument: ["Piano", "Guitar", "Violin", "Flute", "Other"].includes(value.instrument) ? value.instrument : "Piano",
          playbackSound: PLAYBACK_SOUNDS.includes(value.playbackSound) ? value.playbackSound : (["Piano", "Guitar", "Violin", "Flute"].includes(value.instrument) ? value.instrument : "Piano"),
          composer: String(value.composer || "").slice(0, 100),
          tempo: Math.max(1, Math.round(Number(value.tempo) || 96)),
          meter: /^\d+\/\d+$/.test(String(value.meter)) ? String(value.meter) : "4/4",
          key: KEY_FIFTHS[String(value.key)] !== undefined ? String(value.key) : "C major",
          keyConfidence: value.keyConfidence != null && Number.isFinite(Number(value.keyConfidence)) ? Math.max(0, Math.min(1, Number(value.keyConfidence))) : null,
          keys: Array.isArray(value.keys) ? value.keys.filter(event => event && Number.isInteger(Number(event.measure)) && Number(event.measure) > 0 && Number.isFinite(Number(event.beat)) && Number(event.beat) >= 0 && KEY_FIFTHS[String(event.key)] !== undefined).map(event => ({ measure: Number(event.measure), beat: Number(event.beat), key: String(event.key) })) : [],
          meters: Array.isArray(value.meters) ? value.meters.filter(event => event && Number.isInteger(Number(event.measure)) && Number(event.measure) > 0 && Number.isFinite(Number(event.beat)) && Number(event.beat) >= 0 && /^\d+\/\d+$/.test(String(event.meter))).map(event => ({ measure: Number(event.measure), beat: Number(event.beat), meter: String(event.meter) })) : [],
          tempos: Array.isArray(value.tempos) ? value.tempos.filter(event => event && Number.isInteger(Number(event.measure)) && Number(event.measure) > 0 && Number.isFinite(Number(event.beat)) && Number(event.beat) >= 0 && Number.isFinite(Number(event.tempo)) && Number(event.tempo) > 0).map(event => ({ measure: Number(event.measure), beat: Number(event.beat), tempo: Number(event.tempo) })) : [],
          parts: Array.isArray(value.parts) ? value.parts.filter(part => part && typeof part === "object").map(part => {
            const partInstrument = ["Piano", "Guitar", "Violin", "Flute", "Other"].includes(part.instrument) ? part.instrument : (["Piano", "Guitar", "Violin", "Flute", "Other"].includes(value.instrument) ? value.instrument : "Piano");
            const partSound = PLAYBACK_SOUNDS.includes(part.sound) ? part.sound : (PLAYBACK_SOUNDS.includes(part.playbackSound) ? part.playbackSound : (PLAYBACK_SOUNDS.includes(partInstrument) ? partInstrument : "Piano"));
            return { id: String(part.id || "P1").slice(0, 40), name: String(part.name || "").slice(0, 100), instrument: partInstrument, sound: partSound, muted: part.muted === true, solo: part.solo === true };
          }) : [],
          reviewFlags: Array.isArray(value.reviewFlags) ? value.reviewFlags.filter(flag => typeof flag === "string").map(flag => flag.slice(0, 240)) : [],
          measureCount, notes, rests: Array.isArray(value.rests) ? value.rests.filter(rest => rest && Number.isInteger(Number(rest.measure)) && Number(rest.measure) > 0 && Number.isFinite(Number(rest.beat)) && Number(rest.beat) >= 0 && Number.isFinite(Number(rest.duration)) && Number(rest.duration) > 0).map(rest => ({ id: uid(), measure: Number(rest.measure), beat: Number(rest.beat), duration: Number(rest.duration) })) : [],
          analysis: value.analysis && typeof value.analysis === "object" ? value.analysis : null,
          practiceProgress: value.practiceProgress && typeof value.practiceProgress === "object" && Array.isArray(value.practiceProgress.runs) ? { updatedAt: typeof value.practiceProgress.updatedAt === "string" ? value.practiceProgress.updatedAt : null, runs: value.practiceProgress.runs.filter(run => run && typeof run === "object" && Number.isFinite(Number(run.accuracy))).slice(0, 30) } : { updatedAt: null, runs: [] },
          instrumentDetection: value.instrumentDetection && typeof value.instrumentDetection === "object" && !Array.isArray(value.instrumentDetection) ? value.instrumentDetection : null,
          source: value.source && typeof value.source === "object" ? value.source : null,
          chords: Array.isArray(value.chords) ? value.chords.filter(chord => chord && Number.isFinite(Number(chord.measure)) && Number.isFinite(Number(chord.beat))).slice(0, 2000) : null
        };
      }

      function stampProject(project) {
        if (project) project.updatedAt = new Date().toISOString();
      }
      function persist(options = {}) {
        try {
          // Per-project timestamps drive cloud conflict resolution, so stamp
          // the project that actually changed rather than only the current one.
          if (options.projectId) stampProject(state.projects.find(item => item.id === options.projectId));
          else stampProject(current());
          localStorage.setItem(STORAGE_KEY, JSON.stringify({ projects: state.projects, currentId: state.currentId, noteNamesVisible: state.noteNamesVisible, showFingering: state.showFingering, showDynamics: state.showDynamics, showArticulations: state.showArticulations, showChordKeys: state.showChordKeys, animatePiano: state.animatePiano, playbackPart: state.playbackPart, deletedIds: state.deletedIds, deletedAt: state.deletedAt, guitarTuning: state.guitarTuning, guitarCapo: state.guitarCapo }));
          $("#save-state").textContent = state.cloud.ready ? "Saved locally · syncing…" : "Saved on this device";
          if (options.sync !== false && state.cloud.user) scheduleCloudSync();
        } catch (error) {
          $("#save-state").textContent = "Could not save";
          showToast(`Could not save to this browser: ${error.message}`);
        }
      }
      function loadCheckpoints() {
        try {
          const data = JSON.parse(localStorage.getItem(CHECKPOINT_KEY) || "{}");
          state.checkpoints = data && typeof data === "object" && !Array.isArray(data) ? data : {};
        } catch (_) { state.checkpoints = {}; }
      }
      function savePlaybackCheckpoint(projectId, measure, beat = 0) {
        if (!projectId) return;
        state.checkpoints[projectId] = { measure: Math.max(1, Math.round(Number(measure) || 1)), beat: Math.max(0, Number(beat) || 0), at: new Date().toISOString() };
        try { localStorage.setItem(CHECKPOINT_KEY, JSON.stringify(state.checkpoints)); } catch (_) { /* Storage can be blocked. */ }
      }
      function updateCheckpointStrip(projectId) {
        const strip = document.querySelector(".loop-strip");
        if (!strip) return;
        const existing = strip.querySelector(".checkpoint-row");
        const checkpoint = state.checkpoints?.[projectId];
        if (!checkpoint) { if (existing) existing.remove(); return; }
        const inner = `<span class="checkpoint-label">Checkpoint: measure ${checkpoint.measure} · beat ${Math.floor(Number(checkpoint.beat) || 0) + 1}</span><button class="button" type="button" data-action="resume-checkpoint">Resume from checkpoint</button>`;
        if (existing) existing.innerHTML = inner;
        else strip.insertAdjacentHTML("beforeend", `<div class="checkpoint-row">${inner}</div>`);
      }
      function loadPracticeHistory() {
        try {
          const stored = JSON.parse(localStorage.getItem(PRACTICE_HISTORY_KEY) || "[]");
          state.practiceHistory = Array.isArray(stored) ? stored.filter(item => item && typeof item === "object" && Number.isFinite(Number(item.accuracy))).slice(0, 60) : [];
        } catch (_) {
          state.practiceHistory = [];
        }
      }
      function savePracticeHistory(record) {
        const entry = { id: uid(), date: new Date().toISOString(), ...record };
        state.practiceHistory.unshift(entry);
        state.practiceHistory = state.practiceHistory.slice(0, 60);
        try {
          localStorage.setItem(PRACTICE_HISTORY_KEY, JSON.stringify(state.practiceHistory));
        } catch (_) { /* Local storage can be full or blocked. */ }
        // Mirror runs into the score so practice progress travels with the
        // score when the cloud library syncs to another device.
        const project = state.projects.find(item => item.id === entry.projectId);
        if (project) {
          project.practiceProgress = { updatedAt: entry.date, runs: SonoraPlan.progressRecords(project, state.practiceHistory) };
          persist({ projectId: project.id });
        }
        return entry;
      }
      function projectBestAccuracy(projectId) {
        const project = state.projects.find(item => item.id === projectId);
        const source = project ? SonoraPlan.progressRecords(project, state.practiceHistory) : state.practiceHistory;
        const records = source.filter(item => item.projectId === projectId && Number.isFinite(Number(item.accuracy)));
        if (!records.length) return null;
        return Math.round(maxOf(records.map(item => Number(item.accuracy)), 0));
      }
      function practiceBestBadge(projectId) {
        const best = projectBestAccuracy(projectId);
        return best == null ? "" : `<span class="practice-best">Best practice ${best}%</span>`;
      }
      function loadState() {
        let hasValidLibrary = false;
        let storedLibraryExists = false;
        try {
          const stored = localStorage.getItem(STORAGE_KEY);
          storedLibraryExists = stored !== null;
          if (stored) {
            const data = JSON.parse(stored);
            if (data && Array.isArray(data.projects)) {
              const ids = new Set();
              let skippedProjects = 0;
              state.projects = data.projects.flatMap(project => {
                try {
                  const normalized = normalizeStoredProject(project);
                  if (ids.has(normalized.id)) throw new Error("Duplicate score ID.");
                  ids.add(normalized.id);
                  return [normalized];
                } catch (_) {
                  skippedProjects++;
                  return [];
                }
              });
              state.currentId = state.projects.some(project => project.id === data.currentId) ? data.currentId : (state.projects[0]?.id || null);
              state.noteNamesVisible = data.noteNamesVisible === true;
              state.showFingering = typeof data.showFingering === "boolean" ? data.showFingering : true;
              state.showDynamics = typeof data.showDynamics === "boolean" ? data.showDynamics : true;
              state.showArticulations = typeof data.showArticulations === "boolean" ? data.showArticulations : true;
              state.showChordKeys = data.showChordKeys === true;
              state.animatePiano = data.animatePiano !== false;
              state.playbackPart = typeof data.playbackPart === "string" && data.playbackPart ? data.playbackPart : "all";
              state.deletedIds = Array.isArray(data.deletedIds) ? data.deletedIds.filter(id => typeof id === "string") : [];
              state.deletedAt = data.deletedAt && typeof data.deletedAt === "object" && !Array.isArray(data.deletedAt)
                ? Object.fromEntries(Object.entries(data.deletedAt).filter(([id, at]) => typeof id === "string" && typeof at === "string"))
                : {};
              state.guitarTuning = SonoraInstruments.normalizeTuning(data.guitarTuning);
              state.guitarCapo = SonoraInstruments.normalizeCapo(data.guitarCapo);
              hasValidLibrary = true;
              if (skippedProjects) {
                showToast(`${skippedProjects} saved score${skippedProjects === 1 ? " was" : "s were"} unreadable and skipped. Your other scores are available.`);
              }
            }
          }
        } catch (error) {
          showToast(`Saved scores could not be loaded: ${error.message}. The original saved data was left untouched.`);
        }
        if (!hasValidLibrary) {
          const project = defaultProject();
          state.projects = [project];
          state.currentId = project.id;
          if (!storedLibraryExists) persist();
          else $("#save-state").textContent = "Recovery score · original data untouched";
        }
      }
      function normalizeStoredProject(project) {
        const normalized = normalizeProject(project);
        normalized.id = String(project.id || normalized.id);
        normalized.title = String(project.title || normalized.title).slice(0, 100);
        normalized.updatedAt = project.updatedAt || "";
        return normalized;
      }
      function openAudioDb() {
        return new Promise((resolve, reject) => {
          if (!globalThis.indexedDB) { reject(new Error("This browser cannot store song audio.")); return; }
          const request = indexedDB.open(AUDIO_DB_NAME, 1);
          request.onupgradeneeded = () => {
            if (!request.result.objectStoreNames.contains(AUDIO_STORE)) request.result.createObjectStore(AUDIO_STORE);
          };
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error || new Error("Could not open song audio storage."));
        });
      }
      async function saveSongAudio(id, blob) {
        const db = await openAudioDb();
        await new Promise((resolve, reject) => {
          const tx = db.transaction(AUDIO_STORE, "readwrite");
          tx.objectStore(AUDIO_STORE).put(blob, id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error || new Error("Could not save song audio."));
        });
        db.close();
      }
      async function loadSongAudio(id) {
        const db = await openAudioDb();
        try {
          return await new Promise((resolve, reject) => {
            const tx = db.transaction(AUDIO_STORE, "readonly");
            const request = tx.objectStore(AUDIO_STORE).get(id);
            request.onsuccess = () => resolve(request.result || null);
            request.onerror = () => reject(request.error || new Error("Could not read song audio."));
          });
        } finally { db.close(); }
      }
      async function removeSongAudio(id) {
        try {
          const db = await openAudioDb();
          await new Promise(resolve => {
            const tx = db.transaction(AUDIO_STORE, "readwrite");
            tx.objectStore(AUDIO_STORE).delete(id);
            tx.oncomplete = resolve;
            tx.onerror = resolve;
          });
          db.close();
        } catch (_) { /* Storage may be unavailable. */ }
      }
      function activeSongProject() {
        const direct = state.projects.find(project => project.id === state.songProjectId);
        if (direct) return direct;
        const currentProject = current();
        if (currentProject && (currentProject.source?.kind === "song" || currentProject.source?.audioStored || currentProject.source?.audioUrl)) return currentProject;
        return null;
      }
      function songLoopBounds(project) {
        const maxMeasure = Math.max(1, Number(project?.measureCount) || 1, ...(project?.notes || []).map(note => Number(note.measure) || 1));
        const start = Math.min(maxMeasure, Math.max(1, Math.round(Number(state.songLoopStart) || 1)));
        const end = Math.min(maxMeasure, Math.max(start, Math.round(Number(state.songLoopEnd) || maxMeasure)));
        return { maxMeasure, start, end };
      }
      function songLoopTimesFor(project) {
        const bounds = songLoopBounds(project);
        return SonoraPractice.songLoopTimes({ meter: project?.meter || "4/4", tempo: project?.tempo || 96, measureCount: bounds.maxMeasure, startMeasure: bounds.start, endMeasure: bounds.end });
      }
      function updateSongPlayerText() {
        const project = activeSongProject();
        if (!project) return;
        const bounds = songLoopBounds(project);
        const speed = SonoraPractice.normalizeSpeed(state.songSpeed);
        const note = $("#song-loop-note");
        if (note) note.textContent = `${state.songLoop ? `Looping measures ${bounds.start}–${bounds.end}` : `Full song · measures 1–${bounds.maxMeasure}`} · speed ${speed}× · ${state.songCountIn ? "count-in on" : "count-in off"}${speed < 1 ? " · slower playback" : ""}`;
        const arrangementNote = $("#song-arrangement-loop-note");
        if (arrangementNote) arrangementNote.textContent = `Arrangement uses the song player loop, count-in, and speed: ${state.songLoop ? `measures ${bounds.start}–${bounds.end}` : "full score"} · ${state.songCountIn ? "1-bar count-in" : "no count-in"} · ${speed}×${state.songLoop ? " · repeat on" : ""}.`;
      }
      function detectChordWeights(weights) {
        const entries = Object.entries(weights).map(([pc, value]) => [Number(pc), Number(value)]);
        if (entries.length < 2) return null;
        const total = entries.reduce((sum, [, value]) => sum + value, 0) || 1;
        let best = null;
        for (let root = 0; root < 12; root++) {
          const rootWeight = weights[root] || 0;
          if (!rootWeight) continue;
          for (const shape of CHORD_SHAPES) {
            const tones = new Set(shape.intervals.map(interval => (root + interval) % 12));
            let covered = 0;
            for (const pc of tones) covered += weights[pc] || 0;
            const outside = entries.reduce((sum, [pc, value]) => tones.has(pc) ? sum : sum + value, 0);
            const coverage = covered / total;
            if (coverage < 0.55) continue;
            const present = [...tones].filter(pc => (weights[pc] || 0) > 0).length;
            let score = coverage * 3 + present * 0.45 - (outside / total) * 1.8;
            if (shape.intervals.length > 3) score -= 0.12;
            if (["sus2", "sus4", "diminished", "augmented"].includes(shape.quality)) score -= 0.18;
            if ([1, 3, 6, 8, 10].includes(root)) score -= 0.03;
            if (!best || score > best.score) best = { score, name: `${CHORD_PITCH_NAMES[root]}${shape.suffix}`, root, quality: shape.quality, intervals: shape.intervals };
          }
        }
        return best;
      }
      function buildChordTimeline(project) {
        if (Array.isArray(project.chords) && project.chords.length) {
          return project.chords.map(chord => ({
            ...chord,
            endMeasure: chord.endMeasure ?? chord.measure,
            endBeat: chord.endBeat ?? (Number(chord.beat) + 1)
          }));
        }
        const notes = project.notes || [];
        if (!notes.length) return [];
        const barBeats = beatsInBar(project);
        const maxMeasure = measureCeiling(project, 1);
        const step = barBeats <= 4 ? 0.5 : 1;
        const parsed = notes.map(note => {
          const midi = noteMidi(note.pitch);
          return midi == null ? null : { measure: note.measure, beat: Number(note.beat) || 0, duration: Math.max(0.05, Number(note.duration) || 0.25), pc: midi % 12 };
        }).filter(Boolean);
        const notesByMeasure = new Map();
        for (const note of parsed) {
          if (!notesByMeasure.has(note.measure)) notesByMeasure.set(note.measure, []);
          notesByMeasure.get(note.measure).push(note);
        }
        const timeline = [];
        for (let measure = 1; measure <= maxMeasure; measure++) {
          const measureNotes = notesByMeasure.get(measure);
          if (!measureNotes || !measureNotes.length) continue;
          for (let beat = 0; beat < barBeats - 1e-6; beat += step) {
            const endBeat = Math.min(barBeats, beat + step);
            const weights = {};
            for (const note of measureNotes) {
              const overlap = Math.max(0, Math.min(note.beat + note.duration, endBeat) - Math.max(note.beat, beat));
              if (overlap > 0) weights[note.pc] = (weights[note.pc] || 0) + overlap;
            }
            const chord = detectChordWeights(weights);
            if (!chord) continue;
            const previous = timeline.at(-1);
            if (previous && previous.measure === measure && Math.abs(previous.endBeat - beat) < 1e-4 && previous.name === chord.name) {
              previous.endBeat = endBeat;
            } else {
              timeline.push({ measure, beat, endMeasure: measure, endBeat, name: chord.name, root: chord.root, quality: chord.quality, intervals: chord.intervals });
            }
          }
        }
        return timeline;
      }
      const chordTimelineIndex = new WeakMap();
      function chordAt(timeline, measure, beat) {
        if (!Array.isArray(timeline)) return null;
        let byMeasure = chordTimelineIndex.get(timeline);
        if (!byMeasure) {
          byMeasure = new Map();
          for (const chord of timeline) {
            if (!byMeasure.has(chord.measure)) byMeasure.set(chord.measure, []);
            byMeasure.get(chord.measure).push(chord);
          }
          chordTimelineIndex.set(timeline, byMeasure);
        }
        const list = byMeasure.get(measure) || [];
        return list.find(chord => beat >= chord.beat - 1e-4 && beat < chord.endBeat - 1e-4) || null;
      }
      function makeArrangementNote(pitch, measure, beat, duration, hand, dynamic, maxDuration) {
        const midi = noteMidi(pitch);
        const handValue = hand || (midi != null && midi < 58 && current()?.instrument === "Piano" ? "L" : "R");
        return {
          id: uid(), pitch, measure, beat, duration: Math.max(0.0625, Math.min(duration, maxDuration)), hand: handValue,
          staffNumber: handValue === "L" ? "2" : "1", voice: "1", finger: "", dynamic: dynamic || "mf", confidence: null,
          part: "P1", ties: [], articulations: [], ornament: "", grace: false
        };
      }
      function arrangementNotes(project, mode) {
        if (mode === "hard") return project.notes.map(note => ({ ...note, articulations: [...(note.articulations || [])], ties: [...(note.ties || [])] }));
        const timeline = buildChordTimeline(project);
        const barBeats = beatsInBar(project);
        const maxMeasure = measureCeiling(project, 1);
        const parsed = project.notes.map(note => ({ ...note, midi: noteMidi(note.pitch) })).filter(note => note.midi != null);
        const parsedByMeasure = new Map();
        for (const note of parsed) {
          if (!parsedByMeasure.has(note.measure)) parsedByMeasure.set(note.measure, []);
          parsedByMeasure.get(note.measure).push(note);
        }
        const out = [];
        const seen = new Map();
        const add = note => {
          const key = `${note.measure}|${note.beat}|${note.pitch}`;
          const existing = seen.get(key);
          if (existing) { if (note.duration > existing.duration) existing.duration = note.duration; }
          else { seen.set(key, note); out.push(note); }
        };
        for (let measure = 1; measure <= maxMeasure; measure++) {
          const measureNotes = parsedByMeasure.get(measure) || [];
          for (let beat = 0; beat < barBeats - 1e-6; beat += 1) {
            const slotEnd = Math.min(barBeats, beat + 1);
            const sounding = measureNotes.filter(note => note.beat <= beat + 1e-4 && note.beat + note.duration > beat + 1e-4);
            const starting = measureNotes.filter(note => note.beat >= beat - 1e-4 && note.beat < slotEnd - 1e-4);
            const pool = starting.length ? starting : sounding;
            const melody = pool.reduce((best, note) => !best || note.midi > best.midi ? note : best, null);
            const chord = chordAt(timeline, measure, beat);
            const chordDuration = chord ? Math.min(barBeats - beat, Math.max(0.5, (chord.measure === measure ? chord.endBeat : barBeats) - beat)) : Math.min(1, barBeats - beat);
            if (melody && (starting.length || beat === 0)) add(makeArrangementNote(melody.pitch, measure, beat, Math.min(mode === "easy" ? 1 : 1.5, barBeats - beat), "R", mode === "easy" ? "mp" : "mf", barBeats - beat));
            if (!chord) continue;
            const rootMidi = 48 + chord.root;
            const chordStarted = beat === 0 || !chordAt(timeline, measure, beat - 0.5) || chordAt(timeline, measure, beat - 0.5)?.name !== chord.name;
            if (chordStarted) {
              add(makeArrangementNote(pitchFromMidi(rootMidi), measure, beat, chordDuration, "L", "mp", barBeats - beat));
            }
            if (mode === "medium") {
              const intervals = chord.intervals || [0, 4, 7];
              const toneOffset = intervals[Math.max(0, Math.round(beat)) % intervals.length];
              const offbeat = beat + 0.5;
              if (offbeat < barBeats - 1e-4) {
                add(makeArrangementNote(pitchFromMidi(48 + chord.root + toneOffset), measure, offbeat, 0.5, "R", "mp", barBeats - offbeat));
              }
            }
          }
        }
        return out.sort((a, b) => a.measure - b.measure || a.beat - b.beat || (noteMidi(a.pitch) || 0) - (noteMidi(b.pitch) || 0));
      }
      function arrangementProject(project, mode) {
        const chords = buildChordTimeline(project);
        return {
          ...project,
          id: `${project.id}-${mode}`,
          title: `${project.title} — ${SONG_MODES[mode]?.label || mode}`,
          notes: arrangementNotes(project, mode),
          rests: [],
          parts: [{ id: "P1", name: project.instrument || "Piano" }],
          reviewFlags: [],
          chords
        };
      }
      function formatTime(seconds) {
        const value = Number(seconds);
        if (!Number.isFinite(value) || value < 0) return "0:00";
        const whole = Math.floor(value);
        return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
      }
      function audioSourceFor(project) {
        return project?.source?.audioUrl || state.songAudioUrls[project?.id] || "";
      }
      function setSongProgress(job) {
        const wrap = $("#song-progress");
        const bar = $("#song-progress-bar");
        const text = $("#song-progress-text");
        const cancel = $("#song-cancel");
        if (!wrap || !bar || !text) return;
        wrap.hidden = !job;
        if (!job) return;
        const percent = Math.max(0, Math.min(100, Number(job.percent) || 0));
        bar.style.width = `${percent}%`;
        bar.parentElement?.setAttribute("aria-valuenow", String(Math.round(percent)));
        let label = job.message || "Working…";
        if (job.stage === "queued" && job.queuePosition) label = `Waiting in line — position ${job.queuePosition}. ${label}`;
        if (job.etaSeconds != null) label += ` About ${Math.max(1, Math.round(job.etaSeconds))} seconds to go.`;
        text.textContent = label;
        if (cancel) cancel.hidden = !(job.canCancel || job.stage === "queued" || job.stage === "running");
      }
      function authHelpers() {
        return window.SonoraAuthState || {
          authRequired: () => false,
          needsSignIn: () => false,
          backendStatus: () => ({ text: "AI server offline", state: "offline", needsSignIn: false }),
          signInNotice: () => ""
        };
      }
      function updateAuthUi() {
        const helper = authHelpers();
        const notice = $("#analysis-auth-notice");
        const message = helper.signInNotice(state.apiHealth, state.cloud);
        if (notice) notice.hidden = !message;
        const runButton = document.querySelector('[data-action="run-analysis"]');
        if (runButton && !state.analysisRunning) runButton.disabled = Boolean(message);
        const badge = $("#ai-status");
        if (badge && state.apiHealth) {
          const status = helper.backendStatus(state.apiHealth, state.cloud);
          badge.textContent = status.text;
          badge.classList.toggle("ready", status.state === "ready");
          badge.classList.toggle("offline", status.state === "offline");
          badge.classList.toggle("signin", status.state === "signin");
        }
        const accountButton = $("#cloud-account-button");
        if (accountButton) accountButton.textContent = state.cloud.user?.email || (helper.needsSignIn(state.apiHealth, state.cloud) ? "Sign in to analyze" : "Sign in");
      }
      function markSignInRequired() {
        state.needsSignIn = true;
        updateAuthUi();
      }
      function openSignIn() {
        state.needsSignIn = false;
        populateCloudFields();
        openDialog("cloud-dialog");
        $("#cloud-email")?.focus();
      }
      function updateCloudUi(message = "", error = false) {
        const status = $("#cloud-status");
        if (status) {
          status.textContent = message || (state.cloud.ready
            ? `Signed in as ${state.cloud.user.email}. Score changes sync to your cloud library.`
            : state.cloud.user
              ? `Signed in as ${state.cloud.user.email}. Cloud sync is not complete.`
              : authHelpers().needsSignIn(state.apiHealth, state.cloud)
                ? "Not connected. Sign in to analyze files with the Sonora server. Your current scores remain saved on this device."
                : "Not connected. Your current scores remain saved on this device.");
          status.classList.toggle("error", error);
        }
        for (const name of ["cloud-sync", "cloud-sign-out"]) {
          const button = document.querySelector(`[data-action="${name}"]`);
          if (button) button.hidden = !state.cloud.user;
        }
        updateAuthUi();
      }
      function readCloudConfig() {
        localStorage.removeItem("sonora.cloud-config.v1");
        state.cloud.config = { url: SUPABASE_URL, anonKey: SUPABASE_PUBLIC_KEY };
        try {
          const session = JSON.parse(localStorage.getItem(CLOUD_SESSION_KEY) || "null");
          if (session && typeof session.access_token === "string" && typeof session.refresh_token === "string") state.cloud.session = session;
        } catch (error) {
          showToast(`Cloud sign-in could not be restored: ${error.message}`);
        }
      }
      function cloudHeaders(token = state.cloud.session?.access_token) {
        const headers = new Headers({ apikey: state.cloud.config.anonKey });
        if (token) headers.set("Authorization", `Bearer ${token}`);
        return headers;
      }
      async function fetchWithTimeout(url, options, timeoutMs) {
        if (!timeoutMs) return await fetch(url, options);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), timeoutMs);
        try {
          return await fetch(url, { ...options, signal: controller.signal });
        } catch (error) {
          if (controller.signal.aborted) throw new Error("The request timed out. Try again or choose a shorter file.");
          throw error;
        } finally {
          clearTimeout(timeout);
        }
      }
      async function cloudRequest(path, options = {}) {
        const headers = cloudHeaders(options.token);
        if (options.body !== undefined) headers.set("Content-Type", "application/json");
        if (options.prefer) headers.set("Prefer", options.prefer);
        let response;
        try {
          response = await fetchWithTimeout(`${state.cloud.config.url}${path}`, {
            method: options.method || "GET",
            headers,
            body: options.body === undefined ? undefined : JSON.stringify(options.body)
          }, 15000);
        } catch (error) {
          throw new Error(error.message.startsWith("The request timed out")
            ? `Supabase did not respond in time. ${error.message}`
            : `Could not connect to Supabase. Check the project URL and internet connection. ${error.message}`);
        }
        const text = await response.text();
        let result = null;
        if (text) {
          try { result = JSON.parse(text); }
          catch (_) { throw new Error("Supabase returned an unreadable response."); }
        }
        if (!response.ok) throw new Error(result?.msg || result?.message || result?.error_description || result?.error || `Supabase returned HTTP ${response.status}.`);
        return result;
      }
      async function cloudAuthRequest(path, body, token) {
        return cloudRequest(`/auth/v1/${path}`, { method: "POST", body, token });
      }
      function storeCloudSession(session) {
        state.cloud.session = {
          access_token: session.access_token,
          refresh_token: session.refresh_token,
          expires_at: Number(session.expires_at) || Math.floor(Date.now() / 1000) + Number(session.expires_in || 3600),
          token_type: session.token_type || "bearer"
        };
        state.cloud.user = session.user || null;
        localStorage.setItem(CLOUD_SESSION_KEY, JSON.stringify(state.cloud.session));
      }
      async function ensureCloudSession() {
        if (!state.cloud.session || !state.cloud.config) throw new Error("Sign in to your cloud account first.");
        if (state.cloud.session.expires_at < Math.floor(Date.now() / 1000) + 60) {
          const refreshed = await cloudAuthRequest("token?grant_type=refresh_token", { refresh_token: state.cloud.session.refresh_token }, null);
          if (!refreshed?.access_token || !refreshed?.refresh_token) throw new Error("Supabase could not refresh your session. Sign in again.");
          storeCloudSession(refreshed);
        }
        const user = await cloudRequest("/auth/v1/user");
        if (!user?.id) throw new Error("Supabase returned no signed-in user.");
        state.cloud.user = user;
        return user;
      }
      async function cloudLibraryRequest() {
        const records = await cloudRequest("/rest/v1/sonora_libraries?select=projects,deleted_ids,deleted_at,current_id,note_names_visible&limit=1");
        if (!Array.isArray(records)) throw new Error("The cloud library response was not a list. Check the Supabase schema setup.");
        return records[0] || null;
      }
      function mergeCloudLibrary(remote) {
        // Conflict rules: the newest per-project updatedAt wins; a deletion
        // tombstone suppresses a project only when it is newer than that
        // project's updatedAt, so a later re-creation is never swallowed.
        const tombstones = { ...(state.deletedAt || {}), ...(remote?.deleted_at && typeof remote.deleted_at === "object" ? remote.deleted_at : {}) };
        const legacyDeleted = new Set([...state.deletedIds, ...(Array.isArray(remote?.deleted_ids) ? remote.deleted_ids : [])]);
        for (const id of legacyDeleted) {
          if (!(id in tombstones)) tombstones[id] = "1970-01-01T00:00:00.000Z";
        }
        const byId = new Map();
        for (const project of Array.isArray(remote?.projects) ? remote.projects : []) {
          const normalized = normalizeStoredProject(project);
          byId.set(normalized.id, normalized);
        }
        for (const project of state.projects) {
          const existing = byId.get(project.id);
          const localDate = Date.parse(project.updatedAt || "") || 0;
          const remoteDate = Date.parse(existing?.updatedAt || "") || 0;
          if (!existing || localDate >= remoteDate) byId.set(project.id, project);
        }
        const mergedProjects = [...byId.values()].filter(project => {
          const deletedWhen = Date.parse(tombstones[project.id] || "") || 0;
          const updatedWhen = Date.parse(project.updatedAt || "") || 0;
          return !(deletedWhen > updatedWhen);
        });
        state.deletedAt = tombstones;
        state.deletedIds = Object.keys(tombstones);
        state.projects = mergedProjects;
        const requestedId = state.currentId || remote?.current_id;
        state.currentId = state.projects.some(project => project.id === requestedId)
          ? requestedId
          : state.projects[0]?.id || null;
        state.noteNamesVisible = state.noteNamesVisible || remote?.note_names_visible === true;
      }
      async function syncCloudLibrary() {
        if (state.cloud.syncing) { state.cloud.syncAgain = true; return; }
        state.cloud.syncing = true;
        let succeeded = false;
        $("#cloud-error").textContent = "";
        updateCloudUi("Syncing scores with Supabase…");
        try {
          const user = await ensureCloudSession();
          const remote = await cloudLibraryRequest();
          mergeCloudLibrary(remote);
          persist({ sync: false });
          const payload = {
            user_id: user.id,
            projects: state.projects,
            deleted_ids: state.deletedIds,
            deleted_at: state.deletedAt || {},
            current_id: state.currentId,
            note_names_visible: state.noteNamesVisible,
            updated_at: new Date().toISOString()
          };
          await cloudRequest("/rest/v1/sonora_libraries?on_conflict=user_id", {
            method: "POST",
            body: payload,
            prefer: "resolution=merge-duplicates,return=minimal"
          });
          state.cloud.ready = true;
          succeeded = true;
          $("#save-state").textContent = "Cloud synced";
          updateCloudUi(`Signed in as ${user.email}. ${state.projects.length} score${state.projects.length === 1 ? "" : "s"} synced.`);
          render();
        } catch (error) {
          state.cloud.ready = false;
          updateCloudUi(error.message, true);
          $("#save-state").textContent = "Cloud sync failed";
          throw error;
        } finally {
          state.cloud.syncing = false;
          if (succeeded && state.cloud.syncAgain) {
            state.cloud.syncAgain = false;
            scheduleCloudSync();
          } else if (!succeeded) {
            state.cloud.syncAgain = false;
          }
        }
      }
      function scheduleCloudSync() {
        if (!state.cloud.user) return;
        clearTimeout(state.cloud.syncTimer);
        state.cloud.syncTimer = setTimeout(() => {
          syncCloudLibrary().catch(error => showToast(`Cloud sync failed: ${error.message}`));
        }, 700);
      }
      function populateCloudFields() {
        $("#cloud-email").value = state.cloud.user?.email || "";
        $("#cloud-error").textContent = "";
        updateCloudUi();
      }
      async function cloudSignIn(createAccount = false) {
        const errorNode = $("#cloud-error");
        errorNode.textContent = "";
        try {
          const email = $("#cloud-email").value.trim();
          const password = $("#cloud-password").value;
          if (!email || !$("#cloud-email").checkValidity()) throw new Error("Enter a valid email address.");
          if (password.length < 8) throw new Error("Password must be at least 8 characters.");
          updateCloudUi(createAccount ? "Creating your account…" : "Signing in…");
          const response = await cloudAuthRequest(
            createAccount ? "signup" : "token?grant_type=password",
            { email, password },
            null
          );
          if (!response?.access_token || !response?.refresh_token) {
            updateCloudUi("Account created. Check your email to confirm the account, then sign in.");
            return;
          }
          storeCloudSession(response);
          state.cloud.ready = false;
          await syncCloudLibrary();
          $("#cloud-password").value = "";
        } catch (error) {
          errorNode.textContent = error.message;
          updateCloudUi(error.message, true);
        }
      }
      async function cloudResetPassword() {
        const errorNode = $("#cloud-error");
        errorNode.textContent = "";
        try {
          const email = $("#cloud-email").value.trim();
          if (!email || !$("#cloud-email").checkValidity()) throw new Error("Enter your account email first.");
          await cloudAuthRequest("recover", { email, redirect_to: window.location.origin });
          updateCloudUi("If an account exists for that email, Supabase will send a password-reset link.");
        } catch (error) {
          errorNode.textContent = error.message;
          updateCloudUi(error.message, true);
        }
      }
      async function cloudSignOut() {
        let logoutError = null;
        if (state.cloud.session && state.cloud.config) {
          try { await cloudRequest("/auth/v1/logout", { method: "POST" }); }
          catch (error) {
            if (!/401|invalid|expired/i.test(error.message)) logoutError = error;
          }
        }
        state.cloud.session = null;
        state.cloud.user = null;
        state.cloud.ready = false;
        localStorage.removeItem(CLOUD_SESSION_KEY);
        updateCloudUi("Signed out. Your scores remain saved on this device.");
        $("#save-state").textContent = "Saved on this device";
        if (logoutError) showToast(`Signed out on this device, but Supabase could not revoke the remote session: ${logoutError.message}`);
      }
      async function restoreCloudAccount() {
        readCloudConfig();
        populateCloudFields();
        if (!state.cloud.config || !state.cloud.session) return;
        try {
          await ensureCloudSession();
          await syncCloudLibrary();
        } catch (error) {
          state.cloud.ready = false;
          updateCloudUi(`Cloud account needs attention: ${error.message}`, true);
        }
      }
      function defaultApiBase() {
        return window.location.protocol === "file:" ? "http://127.0.0.1:8000" : window.location.origin;
      }
      function apiBase() {
        return defaultApiBase();
      }
      async function apiRequest(path, options = {}) {
        const headers = new Headers(options.headers || {});
        const { timeoutMs = 0, auth = true, ...requestOptions } = options;
        if (auth && state.cloud.session) {
          await ensureCloudSession();
          headers.set("Authorization", `Bearer ${state.cloud.session.access_token}`);
        }
        let response;
        try {
          response = await fetchWithTimeout(`${apiBase()}${path}`, { ...requestOptions, headers }, timeoutMs);
        } catch (error) {
          if (error.message.startsWith("The request timed out")) throw error;
          throw new Error(`Sonora’s analysis service could not be reached. Check your connection and try again. ${error.message}`);
        }
        let data;
        try { data = await response.json(); }
        catch (_) { data = {}; }
        if (!response.ok) {
          if (response.status === 401) markSignInRequired();
          throw new Error(data.detail || `The Sonora server returned HTTP ${response.status}.`);
        }
        return data;
      }
      function uploadFormWithProgress(path, form, onProgress) {
        return new Promise((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open("POST", `${apiBase()}${path}`);
          xhr.responseType = "text";
          xhr.upload.onprogress = event => {
            if (typeof onProgress === "function" && event.lengthComputable) onProgress({ loaded: event.loaded, total: event.total || 0 });
          };
          xhr.onerror = () => reject(new Error("Sonora’s analysis service could not be reached. Check your connection and try again."));
          xhr.onabort = () => reject(new Error("The upload was cancelled."));
          xhr.onload = () => {
            let data = {};
            try { data = JSON.parse(xhr.responseText || "{}"); } catch (_) { data = {}; }
            if (xhr.status >= 200 && xhr.status < 300) { resolve(data); return; }
            if (xhr.status === 401) markSignInRequired();
            reject(new Error(data.detail || `The Sonora server returned HTTP ${xhr.status}.`));
          };
          const send = headers => {
            Object.entries(headers).forEach(([key, value]) => { try { xhr.setRequestHeader(key, value); } catch (_) { /* Ignore blocked headers. */ } });
            xhr.send(form);
          };
          if (state.cloud.session) {
            ensureCloudSession().then(() => send({ Authorization: `Bearer ${state.cloud.session?.access_token || ""}` }), () => send({}));
          } else send({});
        });
      }
      async function checkBackend() {
        const badge = $("#ai-status");
        try {
          const health = await apiRequest("/api/health", { auth: false });
          state.apiHealth = health;
          state.needsSignIn = false;
          updateAuthUi();
          return true;
        } catch (_) {
          state.apiHealth = null;
          if (badge) {
            badge.textContent = "AI server offline";
            badge.classList.remove("ready", "signin");
            badge.classList.add("offline");
          }
          updateAuthUi();
          return false;
        }
      }
      function jobStoreHelpers() {
        return window.SonoraJobStore || {
          KEY: "sonora.analysis-job.v1",
          MISSING_TEXT: "That job was not found. It may have expired.",
          cleanRecord: value => value && typeof value.id === "string" && value.id ? value : null,
          encode: record => JSON.stringify(record),
          decode: raw => { try { return JSON.parse(raw); } catch (_) { return null; } },
          isStale: () => false,
          isTerminal: stage => ["completed", "failed", "cancelled", "not_found"].includes(stage),
          isSameRecord: (a, b) => Boolean(a && b && a.id === b.id),
          progressLabel: job => job?.message || "Working…"
        };
      }
      function readAnalysisJobRecord() {
        const helper = jobStoreHelpers();
        try {
          const record = helper.decode(localStorage.getItem(helper.KEY));
          if (!record) return null;
          if (helper.isStale(record)) { localStorage.removeItem(helper.KEY); return null; }
          return record;
        } catch (_) { return null; }
      }
      function saveAnalysisJobRecord(record) {
        const helper = jobStoreHelpers();
        const encoded = helper.encode(record);
        if (!encoded) return;
        try { localStorage.setItem(helper.KEY, encoded); } catch (_) { /* Storage can be blocked or full. */ }
      }
      function clearAnalysisJobRecord(jobId = null) {
        const helper = jobStoreHelpers();
        try {
          if (jobId) {
            const stored = helper.decode(localStorage.getItem(helper.KEY));
            if (stored && stored.id !== jobId) return;
          }
          localStorage.removeItem(helper.KEY);
        } catch (_) { /* Storage can be blocked. */ }
      }
      function isAnalysisDialogOpen() {
        return Boolean($("#analysis-dialog")?.open);
      }
      function hideAnalysisRetry() {
        const retry = $("#analysis-retry");
        if (retry) retry.hidden = true;
      }
      function showAnalysisRetry(message) {
        const errorNode = $("#analysis-error");
        const retry = $("#analysis-retry");
        if (errorNode) errorNode.textContent = message;
        if (retry) retry.hidden = false;
        if (!isAnalysisDialogOpen()) showToast(`${message} Open Analyze and choose the file again to retry.`);
      }
      function resetAnalysisRunButton() {
        const button = document.querySelector('[data-action="run-analysis"]');
        if (!button) return;
        button.disabled = state.analysisRunning || Boolean(authHelpers().signInNotice(state.apiHealth, state.cloud));
        button.textContent = $("#analysis-kind")?.value === "score" ? "Analyze score" : "Transcribe performance";
      }
      // The tempo and meter fields only apply to audio and video. A score
      // image keeps the timing stored in the score itself.
      function updateAnalysisKindUi() {
        const input = $("#analysis-kind");
        if (!input) return;
        const auto = $("#analysis-auto-detect");
        const autoLabel = auto?.closest("label.analysis-check");
        if (autoLabel) autoLabel.hidden = input.value === "score";
        if (auto && input.value === "score") {
          auto.checked = false;
          for (const field of [$("#analysis-tempo"), $("#analysis-meter")]) {
            if (field) { field.disabled = false; field.closest("label")?.classList.remove("is-muted"); }
          }
        }
        $$(".kind-tab").forEach(tab => tab.classList.toggle("active", tab.dataset.kind === input.value));
        const fileInput = $("#analysis-file");
        if (fileInput) {
          fileInput.value = "";
          fileInput.accept = input.value === "score" ? "image/*,.pdf,.xml,.musicxml" : input.value === "video" ? "video/*,.mp4,.mov,.m4v,.mkv,.webm,.avi" : "audio/*,.wav,.mp3,.m4a,.flac,.ogg,.aiff,.aif";
        }
        const fileLabel = $("#analysis-file-label");
        if (fileLabel) fileLabel.textContent = input.value === "score" ? "Choose score image, PDF, or MusicXML" : input.value === "video" ? "Choose video file" : "Choose audio file";
        const hint = $("#analysis-file-hint");
        if (hint) hint.textContent = input.value === "score" ? "PNG, JPG, PDF, MusicXML · printed notation works best" : input.value === "video" ? "MP4, MOV, M4V, MKV, WebM, AVI · audio is extracted locally" : "WAV, MP3, M4A, FLAC, OGG, AIFF · one clear instrument works best";
        const runButton = document.querySelector('[data-action="run-analysis"]');
        if (runButton) runButton.textContent = input.value === "score" ? "Analyze score" : "Transcribe performance";
      }
      function setAnalysisProgress(job, options = {}) {
        const wrap = $("#analysis-progress");
        const bar = $("#analysis-progress-bar");
        const text = $("#analysis-progress-text");
        const cancel = $("#analysis-cancel");
        if (!wrap || !bar || !text) return;
        wrap.hidden = !job;
        if (!job) return;
        const percent = Math.max(0, Math.min(100, Number(job.percent) || 0));
        bar.style.width = `${percent}%`;
        bar.parentElement.setAttribute("aria-valuenow", String(Math.round(percent)));
        text.textContent = jobStoreHelpers().progressLabel(job, options);
        if (cancel) cancel.hidden = !(job.canCancel || job.stage === "queued" || job.stage === "running");
      }
      function jobError(message, code, job = null) {
        const error = new Error(message);
        error.code = code;
        if (job) error.job = job;
        return error;
      }
      async function pollJob(jobId, onProgress = setAnalysisProgress) {
        let delay = 1200;
        while (true) {
          let job;
          try {
            job = await apiRequest(`/api/jobs/${encodeURIComponent(jobId)}`);
          } catch (error) {
            if (/job was not found/i.test(error.message || "")) throw jobError(jobStoreHelpers().MISSING_TEXT, "job_missing");
            throw error;
          }
          state.analysisJob = job;
          onProgress(job);
          if (job.stage === "completed") return job.result;
          if (job.stage === "failed") throw jobError(job.error?.message || "The analysis failed. Try a clearer or shorter file.", "failed", job);
          if (job.stage === "cancelled") throw jobError("The analysis was cancelled.", "cancelled", job);
          if (job.stage === "not_found") throw jobError(jobStoreHelpers().MISSING_TEXT, "job_missing", job);
          await new Promise(resolve => setTimeout(resolve, delay));
          delay = Math.min(delay * 1.4, 5000);
        }
      }
      // Add an analyzed score to the library once. A saved project carrying the
      // same job id proves an earlier attempt already landed, even after reload.
      function applyAnalysisResult(jobId, kind, response) {
        if (!response || !response.score) throw new Error("The analysis finished without a result.");
        const existing = jobId ? state.projects.find(project => project?.source?.jobId === jobId) : null;
        if (existing) {
          state.currentId = existing.id;
          state.view = "studio";
          persist();
          closeDialogs();
          render();
          showToast("That analysis is already in your library. Sonora opened the saved score.");
          return existing;
        }
        const project = normalizeProject(response.score);
        project.analysis = response.confidence || null;
        project.source = { ...(response.source || { kind }) };
        if (jobId) project.source.jobId = jobId;
        state.projects.unshift(project);
        state.currentId = project.id;
        state.view = "studio";
        state.undo = [];
        state.redo = [];
        state.selectedNoteIds = new Set();
        state.reviewHidden = false;
        state.notePage = 0;
        persist();
        closeDialogs();
        render();
        const guessText = project.instrumentDetection ? ` Instrument guess: ${project.instrumentDetection.instrument} (${Math.round((Number(project.instrumentDetection.confidence) || 0) * 100)}%).` : "";
        showToast(`${jobStoreHelpers().countText(project.notes.length, "note")} read across ${jobStoreHelpers().countText(project.measureCount, "measure")}.${guessText} Review the highlighted notes before exporting.`);
        return project;
      }
      // Reconnect to the saved job after a reload, a closed dialog, or a brief
      // network drop. Runs once at start and again whenever Analyze opens.
      async function resumeAnalysisJob() {
        const helper = jobStoreHelpers();
        const record = readAnalysisJobRecord();
        if (!record) return false;
        if (state.analysisRunning) {
          if (isAnalysisDialogOpen() && state.analysisJob) {
            hideAnalysisRetry();
            setAnalysisProgress(state.analysisJob, { resuming: true });
          }
          return true;
        }
        state.analysisRunning = true;
        state.analysisJob = { id: record.id, kind: record.kind, stage: "queued", percent: 0, message: "Checking your last analysis job.", canCancel: true };
        if (isAnalysisDialogOpen()) {
          const errorNode = $("#analysis-error");
          if (errorNode) errorNode.textContent = "";
          hideAnalysisRetry();
        }
        const button = document.querySelector('[data-action="run-analysis"]');
        if (button) { button.disabled = true; button.textContent = "Checking analysis…"; }
        setAnalysisProgress(state.analysisJob, { resuming: true });
        try {
          const response = await pollJob(record.id, job => setAnalysisProgress(job, { resuming: !helper.isTerminal(job.stage) }));
          applyAnalysisResult(record.id, record.kind, response);
          clearAnalysisJobRecord(record.id);
        } catch (error) {
          const stage = state.analysisJob?.stage;
          const finished = ["completed", "failed", "cancelled"].includes(stage);
          if (finished || ["job_missing", "cancelled", "failed"].includes(error.code)) clearAnalysisJobRecord(record.id);
          setAnalysisProgress(null);
          if (error.code === "job_missing") {
            showAnalysisRetry(helper.MISSING_TEXT || "That job was not found. It may have expired.");
          } else if (isAnalysisDialogOpen()) {
            const errorNode = $("#analysis-error");
            if (errorNode) errorNode.textContent = error.message;
          } else {
            showToast(error.message);
          }
          if (state.needsSignIn) openSignIn();
        } finally {
          state.analysisRunning = false;
          state.analysisJob = null;
          resetAnalysisRunButton();
        }
        return true;
      }
      async function retryAnalysisJob() {
        hideAnalysisRetry();
        const errorNode = $("#analysis-error");
        if (errorNode) errorNode.textContent = "";
        setAnalysisProgress(null);
        if ($("#analysis-file")?.files?.[0]) { await runAnalysis(); return; }
        const hint = $("#analysis-file-hint");
        if (hint) hint.textContent = "Choose the file again, then click Analyze score to run it again.";
        showToast("Choose the file again, then run the analysis.");
        const input = $("#analysis-file");
        if (input && typeof input.click === "function") input.click();
      }
      async function cancelAnalysisJob() {
        const job = state.analysisJob;
        if (!job?.id) return;
        try {
          const cancelled = await apiRequest(`/api/jobs/${encodeURIComponent(job.id)}/cancel`, { method: "POST" });
          state.analysisJob = cancelled;
          setAnalysisProgress(cancelled);
        } catch (error) {
          $("#analysis-error").textContent = error.message;
        }
      }
      async function runAnalysis() {
        const file = $("#analysis-file").files?.[0];
        const kind = $("#analysis-kind").value;
        const errorNode = $("#analysis-error");
        const button = document.querySelector('[data-action="run-analysis"]');
        errorNode.textContent = "";
        setAnalysisProgress(null);
        if (!file) { errorNode.textContent = kind === "score" ? "Choose a score image or PDF first." : kind === "video" ? "Choose a video file first." : "Choose an audio file first."; return; }
        const extension = file.name.split(".").pop().toLowerCase();
        const scoreExtensions = ["png", "jpg", "jpeg", "tif", "tiff", "bmp", "pdf", "xml", "musicxml"];
        const audioExtensions = ["wav", "mp3", "m4a", "flac", "ogg", "aiff", "aif"];
        const videoExtensions = ["mp4", "mov", "m4v", "mkv", "webm", "avi"];
        if (kind === "score" && !scoreExtensions.includes(extension)) { errorNode.textContent = "For score analysis, choose an image, PDF, or MusicXML file."; return; }
        if (kind === "audio" && !audioExtensions.includes(extension)) { errorNode.textContent = "For audio transcription, choose a WAV, MP3, M4A, FLAC, OGG, or AIFF file."; return; }
        if (kind === "video" && !videoExtensions.includes(extension)) { errorNode.textContent = "For video transcription, choose an MP4, MOV, M4V, MKV, WebM, or AVI file."; return; }
        const isLocalMusicXml = kind === "score" && ["xml", "musicxml"].includes(extension);
        if (!state.apiHealth) await checkBackend();
        const signInMessage = authHelpers().signInNotice(state.apiHealth, state.cloud);
        if (signInMessage) { errorNode.textContent = signInMessage; updateAuthUi(); openSignIn(); return; }
        hideAnalysisRetry();
        state.analysisRunning = true;
        button.disabled = true;
        button.textContent = kind === "score" ? "Recognizing notation…" : "Transcribing performance…";
        let jobId = "";
        try {
          let response;
          let appliedKind = kind;
          if (isLocalMusicXml) {
            const text = await file.text();
            const project = importMusicXml(text, file.name.replace(/\.(musicxml|xml)$/i, ""));
            project.source = { kind: "musicxml", filename: file.name };
            response = { score: project, source: project.source };
            appliedKind = "musicxml";
          } else {
            const form = new FormData();
            form.append("file", file);
            form.append("kind", kind);
            const autoDetect = $("#analysis-auto-detect").checked;
            if (!autoDetect) {
              form.append("tempo", $("#analysis-tempo").value || "120");
              form.append("meter", $("#analysis-meter").value || "4/4");
            }
            form.append("instrument", $("#analysis-instrument").value);
            if (kind !== "score") form.append("title", file.name.replace(/\.[^.]+$/, ""));
            const created = await uploadFormWithProgress("/api/jobs", form, progress => {
              const total = progress.total > 0 ? progress.total : file.size;
              const percent = total ? Math.min(100, Math.round(progress.loaded / total * 100)) : 0;
              setAnalysisProgress({ stage: "uploading", percent, message: `Uploading ${file.name}: ${percent}%` });
            });
            jobId = created.id;
            saveAnalysisJobRecord({ id: created.id, kind: created.kind || kind, startedAt: Date.now() });
            state.analysisJob = created;
            setAnalysisProgress(created);
            response = await pollJob(created.id);
          }
          if (jobId) clearAnalysisJobRecord(jobId);
          applyAnalysisResult(jobId, appliedKind, response);
          if (!isLocalMusicXml) await checkBackend();
        } catch (error) {
          const finished = Boolean(state.analysisJob && ["completed", "failed", "cancelled"].includes(state.analysisJob.stage));
          // A dropped connection keeps the record so the job can be resumed later.
          if (jobId && (finished || ["job_missing", "cancelled", "failed"].includes(error.code))) clearAnalysisJobRecord(jobId);
          if (error.code === "job_missing") showAnalysisRetry(error.message);
          else errorNode.textContent = error.message;
          if (state.needsSignIn) openSignIn();
        } finally {
          state.analysisRunning = false;
          resetAnalysisRunButton();
          setAnalysisProgress(null);
        }
      }
      async function searchCatalog() {
        const input = $("#catalog-query");
        const resultNode = $("#catalog-results");
        const button = document.querySelector('[data-action="search-catalog"]');
        const query = input?.value.trim();
        if (!query || query.length < 2) {
          resultNode.innerHTML = `<div class="result-empty">Enter at least two characters to search.</div>`;
          return;
        }
        button.disabled = true;
        button.textContent = "Searching…";
        resultNode.innerHTML = `<div class="result-empty">Searching music catalogs…</div>`;
        try {
          const response = await apiRequest(`/api/search?q=${encodeURIComponent(query)}`);
          const results = response.results || [];
          const entries = results.map(item => {
            const kind = item.kind === "audio" ? "audio" : "score";
            return `<article class="search-result"><div><h3>${esc(item.title)}</h3><p>${esc(item.artist || item.source)}${item.year ? ` · ${esc(item.year)}` : ""}</p><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Open ${esc(item.source)} ↗</a><div class="practice-empty-actions"><button class="button" type="button" data-action="open-result-analysis" data-result-kind="${kind}">Analyze a downloaded copy</button></div></div><span class="source-tag">${esc(item.kind || item.source)}</span></article>`;
          }).join("");
          const warnings = (response.warnings || []).map(warning => `<div class="notice-item">${esc(warning)}</div>`).join("");
          resultNode.innerHTML = `${warnings}${entries || `<div class="result-empty">No matches found. Try a shorter title or composer name.</div>`}<p class="dialog-help">Catalog results link to their original source. Check each item's rights and availability before use.</p>`;
        } catch (error) {
          resultNode.innerHTML = `<div class="notice-item error">${esc(error.message)}</div>`;
        } finally {
          button.disabled = false;
          button.textContent = "Search catalogs";
        }
      }
      async function lookupYouTube() {
        const input = $("#youtube-url");
        const resultNode = $("#youtube-result");
        const button = document.querySelector('[data-action="youtube-lookup"]');
        const value = input?.value.trim();
        if (!value) {
          resultNode.innerHTML = `<div class="result-empty">Paste a YouTube video link first.</div>`;
          return;
        }
        button.disabled = true;
        button.textContent = "Looking up…";
        resultNode.innerHTML = `<div class="result-empty">Looking up video details…</div>`;
        try {
          const response = await apiRequest(`/api/youtube?url=${encodeURIComponent(value)}`);
          resultNode.innerHTML = `<iframe title="${esc(response.title)}" src="${esc(response.embedUrl)}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe><h3>${esc(response.title)}</h3><p>${esc(response.author || "")}</p><p>${esc(response.analysisNote)}</p><label class="practice-loop" style="display:flex;align-items:center;gap:8px"><input id="youtube-authorized" type="checkbox"> I own or am authorized to use this video</label><div class="practice-empty-actions"><button class="button" type="button" data-action="youtube-download" data-url="${esc(response.url)}">Download MP4</button><button class="button primary" type="button" data-action="youtube-analyze" data-url="${esc(response.url)}">Analyze & create score</button><a class="button" href="${esc(response.url)}" target="_blank" rel="noopener noreferrer">Open on YouTube ↗</a></div><p class="dialog-help">Only download or analyze media you own or are legally authorized to use. Sonora does not bypass restrictions or support paid/copyright-protected downloads.</p>`;
        } catch (error) {
          resultNode.innerHTML = `<div class="notice-item error">${esc(error.message)}</div>`;
        } finally {
          button.disabled = false;
          button.textContent = "Preview link";
        }
      }
      async function downloadYouTube(url) {
        const authorized = $("#youtube-authorized")?.checked;
        if (!authorized) { showToast("Confirm that you own or are authorized to use this YouTube video."); return; }
        showToast("Preparing the authorized YouTube download…");
        try {
          const form = new FormData();
          form.append("url", url);
          form.append("authorized", "true");
          const headers = new Headers();
          if (state.cloud.session) {
            await ensureCloudSession();
            headers.set("Authorization", `Bearer ${state.cloud.session.access_token}`);
          }
          const response = await fetchWithTimeout(`${apiBase()}/api/youtube/download`, { method: "POST", body: form, headers }, 0);
          if (!response.ok) {
            let message = `HTTP ${response.status}`;
            try { message = (await response.json()).detail || message; } catch (_) {}
            throw new Error(message);
          }
          const blob = await response.blob();
          if (!blob.size) throw new Error("The YouTube download returned an empty file.");
          const objectUrl = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = objectUrl;
          link.download = "sonora-youtube-video.mp4";
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
          showToast("Authorized YouTube download is ready.");
        } catch (error) {
          showToast(`YouTube download failed: ${error.message}`);
        }
      }
      async function analyzeYouTube(url) {
        const authorized = $("#youtube-authorized")?.checked;
        if (!authorized) { showToast("Confirm that you own or are authorized to analyze this YouTube video."); return; }
        try {
          showToast("Downloading and transcribing the authorized YouTube video…");
          const form = new FormData();
          form.append("url", url);
          form.append("authorized", "true");
          const autoDetect = $("#analysis-auto-detect")?.checked;
          if (!autoDetect) {
            form.append("tempo", $("#analysis-tempo")?.value || "120");
            form.append("meter", $("#analysis-meter")?.value || "4/4");
          }
          form.append("instrument", $("#analysis-instrument")?.value || "Piano");
          const response = await apiRequest("/api/youtube/transcribe", { method: "POST", body: form });
          const project = normalizeProject(response.score);
          project.analysis = response.confidence || null;
          project.source = response.source || { kind: "youtube", url };
          state.projects.unshift(project);
          state.currentId = project.id;
          state.view = "studio";
          state.reviewHidden = false;
          state.selectedNoteIds = new Set();
          state.notePage = 0;
          state.undo = [];
          state.redo = [];
          persist();
          render();
          const guessText = project.instrumentDetection ? ` Instrument guess: ${project.instrumentDetection.instrument} (${Math.round((Number(project.instrumentDetection.confidence) || 0) * 100)}%).` : "";
          showToast(`${jobStoreHelpers().countText(project.notes.length, "note")} transcribed across ${jobStoreHelpers().countText(project.measureCount, "measure")}.${guessText} Review the tempo, timing, and missed passages before exporting.`);
        } catch (error) {
          showToast(`YouTube transcription failed: ${error.message}`);
        }
      }
      function showToast(message) {
        const toast = $("#toast");
        toast.textContent = message;
        toast.hidden = false;
        clearTimeout(state.toastTimer);
        state.toastTimer = setTimeout(() => { toast.hidden = true; }, 4200);
      }
      function snapshot() {
        const project = current();
        if (!project) return;
        state.undo.push(JSON.stringify(project));
        if (state.undo.length > 40) state.undo.shift();
        state.redo = [];
      }
      function applyHistory(from, to) {
        const value = from.pop();
        if (!value) return;
        const project = current();
        if (!project) return;
        to.push(JSON.stringify(project));
        const restored = JSON.parse(value);
        const index = state.projects.findIndex(item => item.id === state.currentId);
        state.projects[index] = restored;
        persist();
        render();
      }
      function openDialog(id) {
        const dialog = document.getElementById(id);
        if (dialog && typeof dialog.showModal === "function") dialog.showModal();
      }
      function closeDialogs() { $$("dialog[open]").forEach(dialog => dialog.close()); }
      function escXml(value) { return String(value ?? "").replace(/[<>&'"]/g, char => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[char])); }
      function projectFileName(project, extension) {
        const base = project.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "sonora-score";
        return `${base}.${extension}`;
      }
      function download(blob, fileName) {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = fileName;
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      function exportJson() {
        const project = current();
        if (!project) return;
        const data = { format: "sonora-score", version: 2, ...project };
        download(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), projectFileName(project, "json"));
        closeDialogs();
        showToast("Sonora JSON backup downloaded.");
      }
      function xmlPitch(pitch) {
        const match = /^([A-G])([#b]?)(-?\d+)$/.exec(pitch);
        if (!match) throw new Error(`Invalid pitch: ${pitch}`);
        return `<pitch><step>${match[1]}</step>${match[2] === "#" ? "<alter>1</alter>" : match[2] === "b" ? "<alter>-1</alter>" : ""}<octave>${match[3]}</octave></pitch>`;
      }
      function noteType(duration) {
        if (duration <= .07) return "64th";
        if (duration <= .13) return "32nd";
        if (duration <= .26) return "16th";
        if (duration <= .76) return "eighth";
        if (duration <= 1.01) return "quarter";
        if (duration <= 1.51) return "quarter";
        if (duration <= 2.01) return "half";
        if (duration <= 3.01) return "half";
        return "whole";
      }
      function noteDot(duration) {
        return Math.abs(duration - .75) < .001 || Math.abs(duration - 1.5) < .001 || Math.abs(duration - 3) < .001 ? "<dot/>" : "";
      }
      function musicXml(project) {
        const divisions = 480;
        const barBeats = beatsInBar(project);
        const maxMeasure = measureCeiling(project, 1);
        const partIds = [...new Set([
          ...(project.parts || []).map(part => part.id),
          ...project.notes.map(note => note.part || "P1")
        ])].filter(id => /^[A-Za-z0-9_.-]+$/.test(id || ""));
        if (!partIds.length) partIds.push("P1");
        const partNames = new Map((project.parts || []).map(part => [part.id, part.name]));
        const keyAt = measure => (project.keys || []).filter(event => event.measure <= measure && event.beat === 0).sort((a, b) => b.measure - a.measure)[0]?.key || project.key;
        const meterAt = measure => (project.meters || []).filter(event => event.measure <= measure && event.beat === 0).sort((a, b) => b.measure - a.measure)[0]?.meter || project.meter;
        const partXml = partIds.map((partId, partIndex) => {
          const partNotes = project.notes.filter(note => (note.part || "P1") === partId);
          const partName = partNames.get(partId) || (partIndex === 0 ? project.instrument : `Part ${partIndex + 1}`);
          const grandStaff = partName.toLowerCase() === "piano"
            || partNotes.some(note => Number(note.staffNumber) === 2 || note.hand === "L")
            || (partIds.length === 1 && project.instrument === "Piano");
          const measures = [];
          for (let measureNumber = 1; measureNumber <= maxMeasure; measureNumber++) {
            const notes = partNotes.filter(note => note.measure === measureNumber);
            const voiceGroups = new Map();
            for (const note of notes) {
              const staff = Math.max(1, Number(note.staffNumber) || (note.hand === "L" && grandStaff ? 2 : 1));
              const voice = String(note.voice || "1");
              const key = `${staff}:${voice}`;
              if (!voiceGroups.has(key)) voiceGroups.set(key, { staff, voice, notes: [] });
              voiceGroups.get(key).notes.push(note);
            }
            const restGroupKey = "1:1";
            if ((project.rests || []).some(rest => rest.measure === measureNumber) && !voiceGroups.has(restGroupKey)) {
              voiceGroups.set(restGroupKey, { staff: 1, voice: "1", notes: [] });
            }
            if (!voiceGroups.size) voiceGroups.set(restGroupKey, { staff: 1, voice: "1", notes: [] });
            const body = [];
            const fifths = KEY_FIFTHS[keyAt(measureNumber)] ?? 0;
            const [beats, beatType] = meterAt(measureNumber).split("/");
            const clefs = grandStaff ? `<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>` : `<clef><sign>G</sign><line>2</line></clef>`;
            const keyChanged = (project.keys || []).some(event => event.measure === measureNumber && event.beat === 0);
            const meterChanged = (project.meters || []).some(event => event.measure === measureNumber && event.beat === 0);
            const keyAttribute = measureNumber === 1 || keyChanged
              ? `<key><fifths>${fifths}</fifths><mode>${keyAt(measureNumber).toLowerCase().includes("minor") ? "minor" : "major"}</mode></key>`
              : "";
            const timeAttribute = measureNumber === 1 || meterChanged
              ? `<time><beats>${beats}</beats><beat-type>${beatType}</beat-type></time>`
              : "";
            const attributes = measureNumber === 1
              ? `<attributes><divisions>${divisions}</divisions>${keyAttribute}${timeAttribute}${clefs}</attributes>`
              : (keyAttribute || timeAttribute ? `<attributes>${keyAttribute}${timeAttribute}</attributes>` : "");
            body.push(attributes);
            const tempoEvents = (project.tempos || []).filter(event => event.measure === measureNumber);
            if (!tempoEvents.length && measureNumber === 1) tempoEvents.push({ measure: 1, beat: 0, tempo: project.tempo });
            for (const event of tempoEvents) {
              const offset = Number(event.beat) > 0 ? `<offset>${Math.round(Number(event.beat) * divisions)}</offset>` : "";
              body.push(`<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${Math.max(1, Math.round(Number(event.tempo) || project.tempo))}</per-minute></metronome></direction-type>${offset}<sound tempo="${Math.max(1, Math.round(Number(event.tempo) || project.tempo))}"/></direction>`);
            }
            let previousVoiceEnd = 0;
            let firstVoice = true;
            for (const group of voiceGroups.values()) {
              if (!firstVoice && previousVoiceEnd > 0) body.push(`<backup><duration>${previousVoiceEnd}</duration></backup>`);
              firstVoice = false;
              let cursor = 0;
              const events = group.notes.map(note => ({ ...note, at: Math.round(note.beat * divisions) }));
              if (group.staff === 1 && group.voice === "1") {
                for (const rest of (project.rests || []).filter(item => item.measure === measureNumber)) {
                  events.push({ ...rest, at: Math.round(rest.beat * divisions), isRest: true });
                }
              }
              const atGroups = new Map();
              for (const event of events) {
                if (!atGroups.has(event.at)) atGroups.set(event.at, []);
                atGroups.get(event.at).push(event);
              }
              for (const [at, eventGroup] of [...atGroups.entries()].sort((a, b) => a[0] - b[0])) {
                if (at > cursor) {
                  body.push(`<note><rest/><duration>${at - cursor}</duration><voice>${escXml(group.voice)}</voice><type>${noteType((at - cursor) / divisions)}</type><staff>${group.staff}</staff></note>`);
                  cursor = at;
                } else if (at < cursor) {
                  body.push(`<backup><duration>${cursor - at}</duration></backup>`);
                  cursor = at;
                }
                if (eventGroup.length === 1 && eventGroup[0].isRest) {
                  const duration = Math.max(1, Math.round(eventGroup[0].duration * divisions));
                  body.push(`<note><rest/><duration>${duration}</duration><voice>${escXml(group.voice)}</voice><type>${noteType(duration / divisions)}</type>${noteDot(duration / divisions)}<staff>${group.staff}</staff></note>`);
                  cursor = at + duration;
                  continue;
                }
                const noteGroup = eventGroup.filter(note => !note.isRest);
                const isGraceNote = note => note.grace || note.ornament === "acciaccatura" || note.ornament === "appoggiatura";
                const soundingGroup = noteGroup.filter(note => !isGraceNote(note));
                const firstSounding = soundingGroup[0] || null;
                const groupDuration = maxOf(soundingGroup.map(note => Math.max(1, Math.round(note.duration * divisions))), 0);
                for (const [noteIndex, note] of noteGroup.entries()) {
                  const duration = Math.max(1, Math.round(note.duration * divisions));
                  const chordXml = !isGraceNote(note) && note !== firstSounding ? "<chord/>" : "";
                  const ornamentTags = { mordent: "<mordent/>", "inverted-mordent": "<inverted-mordent/>", turn: "<turn/>", "inverted-turn": "<inverted-turn/>", trill: "<trill-mark/>", tremolo: "<tremolo/>" };
                  const ornament = ornamentTags[note.ornament] ? `<ornaments>${ornamentTags[note.ornament]}</ornaments>` : "";
                  const articulationTags = (note.articulations || []).map(name => ({ staccato: "<staccato/>", staccatissimo: "<staccatissimo/>", accent: "<accent/>", "strong-accent": "<strong-accent/>", tenuto: "<tenuto/>", marcato: "<marcato/>", "detached-legato": "<detached-legato/>", spiccato: "<spiccato/>" }[name] || "")).join("");
                  const articulations = articulationTags ? `<articulations>${articulationTags}</articulations>` : "";
                  const fermata = note.fermata ? "<fermata>normal</fermata>" : "";
                  const fingering = note.finger ? `<technical><fingering>${escXml(note.finger)}</fingering></technical>` : "";
                  const ties = (note.ties || []).map(type => `<tie type="${type}"/>`).join("");
                  const tieNotation = (note.ties || []).map(type => `<tied type="${type}"/>`).join("");
                  const slurNotation = `${note.slurStart ? '<slur type="start"/>' : ""}${note.slurStop ? '<slur type="stop"/>' : ""}`;
                  const tuplet = /^(\d+):(\d+)$/.exec(String(note.tuplet || ""));
                  const timeModification = tuplet ? `<time-modification><actual-notes>${tuplet[1]}</actual-notes><normal-notes>${tuplet[2]}</normal-notes></time-modification>` : "";
                  const grace = isGraceNote(note);
                  const graceXml = grace ? (note.ornament === "acciaccatura" ? '<grace slash="yes"/>' : "<grace/>") : "";
                  const durationXml = grace ? "" : `<duration>${duration}</duration>`;
                  const notation = ornament || fingering || tieNotation || slurNotation || articulations || fermata ? `<notations>${tieNotation}${slurNotation}${ornament}${articulations}${fermata}${fingering}</notations>` : "";
                  body.push(`<note>${graceXml}${chordXml}${xmlPitch(note.pitch)}${durationXml}${ties}<voice>${escXml(group.voice)}</voice><type>${noteType(note.duration)}</type>${noteDot(note.duration)}${timeModification}<staff>${group.staff}</staff>${notation}</note>`);
                }
                cursor = Math.max(cursor, at + groupDuration);
              }
              const end = Math.round(barBeats * divisions);
              if (cursor < end) body.push(`<note><rest/><duration>${end - cursor}</duration><voice>${escXml(group.voice)}</voice><type>${noteType((end - cursor) / divisions)}</type><staff>${group.staff}</staff></note>`);
              previousVoiceEnd = cursor;
            }
            measures.push(`<measure number="${measureNumber}">${body.join("")}</measure>`);
          }
          return `<score-part id="${escXml(partId)}"><part-name>${escXml(partName)}</part-name></score-part><part id="${escXml(partId)}">${measures.join("")}</part>`;
        });
        const partList = partXml.map(xml => xml.slice(0, xml.indexOf("<part id="))).join("");
        const parts = partXml.map(xml => xml.slice(xml.indexOf("<part id="))).join("");
        return `<?xml version="1.0" encoding="UTF-8" standalone="no"?><score-partwise version="3.1"><work><work-title>${escXml(project.title)}</work-title></work><identification><creator type="composer">${escXml(project.composer)}</creator><encoding><software>Sonora Score Studio</software></encoding></identification><part-list>${partList}</part-list>${parts}</score-partwise>`;
      }
      function exportMusicXml() {
        const project = current();
        if (!project) return;
        try {
          download(new Blob([musicXml(project)], { type: "application/vnd.recordare.musicxml+xml;charset=utf-8" }), projectFileName(project, "musicxml"));
          closeDialogs();
          showToast("MusicXML score downloaded.");
        } catch (error) {
          $("#export-error").textContent = error.message;
        }
      }
      function scoreSheetSvg(project) {
        const maxMeasure = measureCeiling(project, 1);
        const barBeats = beatsInBar(project);
        const grandStaff = project.instrument === "Piano" || project.notes.some(note => note.hand === "L");
        const measuresPerSystem = 4;
        const pageWidth = 1120;
        const left = 42;
        const right = 36;
        const measureWidth = (pageWidth - left - right) / measuresPerSystem;
        const systemHeight = grandStaff ? 220 : 145;
        const headerHeight = 145;
        const systemCount = Math.ceil(maxMeasure / measuresPerSystem);
        const pageHeight = headerHeight + systemCount * systemHeight + 45;
        const steps = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
        const elements = [];
        const addText = (x, y, value, size = 12, weight = "normal") => `<text x="${x}" y="${y}" font-family="Georgia, 'Times New Roman', serif" font-size="${size}" font-weight="${weight}">${escXml(value)}</text>`;

        elements.push(`<rect width="${pageWidth}" height="${pageHeight}" fill="#fff"/>`);
        elements.push(addText(left, 48, project.title || "Untitled score", 28, "bold"));
        if (project.composer) elements.push(addText(left, 72, project.composer, 14));
        elements.push(addText(left, 98, `${project.instrument}  ·  ${project.tempo} BPM  ·  ${project.key}  ·  ${project.meter}`, 13));

        for (let measure = 1; measure <= maxMeasure; measure++) {
          const systemIndex = Math.floor((measure - 1) / measuresPerSystem);
          const slot = (measure - 1) % measuresPerSystem;
          const x = left + slot * measureWidth;
          const yTop = headerHeight + systemIndex * systemHeight;
          const trebleTop = yTop + 28;
          const trebleBottom = trebleTop + 44;
          const bassTop = yTop + 104;
          const bassBottom = bassTop + 44;
          const staffLeft = x + 25;
          const staffRight = x + measureWidth - 8;
          const staffLines = (top, bottom) => Array.from({ length: 5 }, (_, i) => {
            const y = bottom - i * 11;
            return `<line x1="${staffLeft}" y1="${y}" x2="${staffRight}" y2="${y}" stroke="#222" stroke-width="1"/>`;
          }).join("");
          elements.push(addText(x + 4, yTop + 16, String(measure), 11));
          elements.push(staffLines(trebleTop, trebleBottom));
          if (grandStaff) elements.push(staffLines(bassTop, bassBottom));
          elements.push(`<line x1="${staffRight}" y1="${trebleTop}" x2="${staffRight}" y2="${grandStaff ? bassBottom : trebleBottom}" stroke="#222" stroke-width="1.2"/>`);
          elements.push(SonoraNotation.clefSvg("G", x + 1, trebleTop - 2, 55));
          if (grandStaff) elements.push(SonoraNotation.clefSvg("F", x + 1, bassTop, 48));

          const measureNotes = sortedNotes(project).filter(note => note.measure === measure);
          const byBeat = new Map();
          measureNotes.forEach(note => {
            const key = String(note.beat);
            if (!byBeat.has(key)) byBeat.set(key, []);
            byBeat.get(key).push(note);
          });
          for (const notes of byBeat.values()) notes.forEach((note, chordIndex) => {
            const isBass = grandStaff && note.hand === "L";
            const staffBottom = isBass ? bassBottom : trebleBottom;
            const baseStep = isBass ? (2 * 7 + 4) : (4 * 7 + 2);
            const pitchMatch = /^([A-G])([#b]?)(-?\d+)$/.exec(note.pitch);
            if (!pitchMatch) return;
            const pitchStep = Number(pitchMatch[3]) * 7 + steps[pitchMatch[1]];
            const noteY = staffBottom - (pitchStep - baseStep) * 5.5;
            const beatX = staffLeft + 38 + (Math.min(barBeats, Math.max(0, note.beat)) / barBeats) * Math.max(36, measureWidth - 82);
            const noteX = beatX + chordIndex * 4;
            const hollow = Number(note.duration) >= 2;
            const stemless = Number(note.duration) >= 4;
            const stemX = noteX + (noteY > staffBottom - 22 ? 4 : -4);
            const stemEnd = noteY > staffBottom - 22 ? noteY - 25 : noteY + 25;
            const notehead = `<ellipse cx="${noteX}" cy="${noteY}" rx="5.2" ry="3.8" transform="rotate(-20 ${noteX} ${noteY})" fill="${hollow ? "white" : "#111"}" stroke="#111" stroke-width="1.4"/>`;
            const ledgerLines = [];
            for (let ledgerY = staffBottom - 55; noteY < ledgerY; ledgerY -= 11) ledgerLines.push(`<line x1="${noteX - 9}" y1="${ledgerY}" x2="${noteX + 9}" y2="${ledgerY}" stroke="#222" stroke-width="1"/>`);
            for (let ledgerY = staffBottom + 11; noteY > ledgerY; ledgerY += 11) ledgerLines.push(`<line x1="${noteX - 9}" y1="${ledgerY}" x2="${noteX + 9}" y2="${ledgerY}" stroke="#222" stroke-width="1"/>`);
            const flagCount = Number(note.duration) < 1 ? (Number(note.duration) <= 0.25 ? 2 : 1) : 0;
            const flags = Array.from({ length: flagCount }, (_, i) => `<path d="M ${stemX} ${stemEnd + i * 8} q 13 1 8 12" fill="none" stroke="#111" stroke-width="1.6"/>`).join("");
            const dot = Math.abs(Number(note.duration) % 1) > 0.01 ? `<circle cx="${noteX + 10}" cy="${noteY - 1}" r="1.8" fill="#111"/>` : "";
            elements.push(`<g>${ledgerLines.join("")}${SonoraNotation.accidentalSvg(pitchMatch[2], noteX - 12, noteY)}${notehead}${stemless ? "" : `<line x1="${stemX}" y1="${noteY}" x2="${stemX}" y2="${stemEnd}" stroke="#111" stroke-width="1.4"/>${flags}`}${dot}<title>${escXml(`${note.pitch}, measure ${measure}, beat ${note.beat + 1}`)}</title></g>`);
          });
        }
        return `<svg xmlns="http://www.w3.org/2000/svg" width="11.67in" height="${(pageHeight / 96).toFixed(2)}in" viewBox="0 0 ${pageWidth} ${pageHeight}" role="img" aria-label="${escXml(project.title)} sheet music">${elements.join("")}</svg>`;
      }
      function exportScoreSheet() {
        const project = current();
        if (!project) return;
        try {
          download(new Blob([scoreSheetSvg(project)], { type: "image/svg+xml;charset=utf-8" }), projectFileName(project, "svg"));
          closeDialogs();
          showToast("Printable score sheet downloaded as SVG.");
        } catch (error) {
          $("#export-error").textContent = error.message;
        }
      }
      function printScoreSheet() {
        if (!current()) return;
        closeDialogs();
        const previousView = state.view;
        const previousNoteNamesVisible = state.noteNamesVisible;
        state.view = "studio";
        state.noteNamesVisible = false;
        render();
        window.requestAnimationFrame(() => {
          window.print();
          state.view = previousView;
          state.noteNamesVisible = previousNoteNamesVisible;
          render();
        });
      }
      function variableLength(value) {
        let number = Math.max(0, Math.floor(value));
        const bytes = [number & 0x7f];
        while ((number >>= 7) > 0) bytes.unshift((number & 0x7f) | 0x80);
        return bytes;
      }
      function uint32(value) { return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255]; }
      function midiFile(project) {
        const ppq = 480;
        const micros = Math.round(60000000 / project.tempo);
        const [numerator, denominator] = project.meter.split("/").map(Number);
        const power = Math.max(0, Math.round(Math.log2(denominator)));
        const events = [
          { tick: 0, priority: 0, bytes: [0xff, 0x51, 0x03, (micros >> 16) & 255, (micros >> 8) & 255, micros & 255] },
          { tick: 0, priority: 0, bytes: [0xff, 0x58, 0x04, numerator & 255, power & 255, 24, 8] }
        ];
        for (const note of project.notes) {
          const pitch = noteMidi(note.pitch);
          if (pitch === null) continue;
          const start = Math.round(((note.measure - 1) * beatsInBar(project) + note.beat) * ppq);
          const end = Math.max(start + 1, start + Math.round(note.duration * ppq));
          const velocity = note.velocity != null
            ? Math.max(1, Math.min(127, Math.round(note.velocity)))
            : (VELOCITIES[note.dynamic] || 80);
          // Staccato notes are cut to about half their written length; ties
          // and tenuto hold the full value.
          const detached = note.articulations?.includes("staccato") || note.articulations?.includes("staccatissimo");
          const held = note.tie || note.articulations?.includes("tenuto");
          const sounded = detached && !held ? Math.max(start + 1, start + Math.round((end - start) * 0.5)) : end;
          events.push({ tick: start, priority: 1, bytes: [0x90, pitch, velocity] });
          events.push({ tick: sounded, priority: 0, bytes: [0x80, pitch, 0] });
        }
        events.sort((a, b) => a.tick - b.tick || a.priority - b.priority);
        const track = [];
        let previousTick = 0;
        for (const event of events) {
          track.push(...variableLength(event.tick - previousTick), ...event.bytes);
          previousTick = event.tick;
        }
        track.push(0, 0xff, 0x2f, 0);
        return new Uint8Array([0x4d,0x54,0x68,0x64,0,0,0,6,0,1,0,1,(ppq >> 8) & 255,ppq & 255,0x4d,0x54,0x72,0x6b,...uint32(track.length),...track]);
      }
      function exportMidi() {
        const project = current();
        if (!project) return;
        try {
          download(new Blob([midiFile(project)], { type: "audio/midi" }), projectFileName(project, "mid"));
          closeDialogs();
          showToast("MIDI file downloaded.");
        } catch (error) {
          $("#export-error").textContent = error.message;
        }
      }
      function importMusicXml(text, fallbackTitle) {
        const documentXml = new DOMParser().parseFromString(text, "application/xml");
        if (documentXml.querySelector("parsererror") || documentXml.documentElement.localName !== "score-partwise") throw new Error("This does not appear to be a valid, uncompressed MusicXML score.");
        const scoreParts = Array.from(documentXml.querySelectorAll("part"));
        if (!scoreParts.length) throw new Error("The MusicXML file contains no score part.");
        const title = documentXml.querySelector("work-title, movement-title")?.textContent?.trim() || fallbackTitle || "Imported score";
        const composer = documentXml.querySelector('creator[type="composer"]')?.textContent?.trim() || "";
        const scorePartNames = new Map(Array.from(documentXml.querySelectorAll("score-part")).map(part => [
          part.getAttribute("id") || "",
          part.querySelector("part-name")?.textContent?.trim() || ""
        ]));
        const parts = scoreParts.map((part, index) => ({
          id: part.getAttribute("id") || `P${index + 1}`,
          name: scorePartNames.get(part.getAttribute("id") || "") || ""
        }));
        const partName = parts[0]?.name;
        const instrument = ["Piano", "Guitar", "Violin", "Flute"].find(name => name.toLowerCase() === partName?.toLowerCase()) || "Other";
        let meter = "4/4";
        let key = "C major";
        let tempo = 96;
        let dynamic = "mf";
        const notes = [];
        const keys = [];
        const meters = [];
        const tempos = [];
        let measureCount = 0;
        for (const [partIndex, part] of scoreParts.entries()) {
          let divisions = 1;
          let partMeasureCount = 0;
          const partId = parts[partIndex].id;
          for (const measure of Array.from(part.children).filter(element => element.localName === "measure")) {
            partMeasureCount++;
            const label = Number(measure.getAttribute("number"));
            const actualMeasure = Number.isInteger(label) && label > 0 ? label : partMeasureCount;
            measureCount = Math.max(measureCount, actualMeasure);
            let cursor = 0;
            for (const element of Array.from(measure.children)) {
              if (element.localName === "attributes") {
                const nextDivisions = Number(element.querySelector("divisions")?.textContent);
                if (nextDivisions > 0) divisions = nextDivisions;
                const fifths = Number(element.querySelector("key fifths")?.textContent || 0);
                const mode = element.querySelector("key mode")?.textContent?.toLowerCase() === "minor" ? "minor" : "major";
                const foundKey = Object.keys(KEY_FIFTHS).find(name => KEY_FIFTHS[name] === fifths && name.endsWith(mode));
                if (foundKey) {
                  key = foundKey;
                  if (partIndex === 0) keys.push({ measure: actualMeasure, beat: Math.max(0, cursor), key });
                }
                const beats = element.querySelector("time beats")?.textContent;
                const beatType = element.querySelector("time beat-type")?.textContent;
                if (beats && beatType) {
                  meter = `${beats}/${beatType}`;
                  if (partIndex === 0) meters.push({ measure: actualMeasure, beat: Math.max(0, cursor), meter });
                }
              } else if (element.localName === "direction") {
                const perMinute = Number(element.querySelector("per-minute")?.textContent || element.querySelector("sound")?.getAttribute("tempo"));
                if (perMinute >= 1) {
                  tempo = Math.round(perMinute);
                  if (partIndex === 0) tempos.push({ measure: actualMeasure, beat: Math.max(0, cursor), tempo });
                }
                const marking = element.querySelector("dynamics > *")?.localName;
                if (DYNAMICS.includes(marking)) dynamic = marking;
              } else if (element.localName === "sound") {
                const foundTempo = Number(element.getAttribute("tempo"));
                if (foundTempo >= 1) {
                  tempo = Math.round(foundTempo);
                  if (partIndex === 0) tempos.push({ measure: actualMeasure, beat: Math.max(0, cursor), tempo });
                }
              } else if (element.localName === "backup" || element.localName === "forward") {
                const amount = Number(element.querySelector("duration")?.textContent || 0) / divisions;
                cursor += element.localName === "backup" ? -amount : amount;
              } else if (element.localName === "note") {
                const graceNode = element.querySelector(":scope > grace");
                const typeText = element.querySelector(":scope > type")?.textContent?.trim();
                const typeBeats = { breve: 8, whole: 4, half: 2, quarter: 1, eighth: .5, "16th": .25, "32nd": .125, "64th": .0625 };
                const durationNode = element.querySelector(":scope > duration");
                const rawDuration = Number(durationNode?.textContent);
                // Grace notes have no duration and do not move the measure cursor.
                const duration = graceNode
                  ? (typeBeats[typeText] || .25)
                  : Math.max(.0625, (Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : divisions) / divisions);
                if (element.querySelector(":scope > rest")) {
                  if (!element.querySelector(":scope > chord") && !graceNode) cursor += duration;
                  continue;
                }
                const pitchNode = element.querySelector(":scope > pitch");
                if (!pitchNode) continue;
                const step = pitchNode.querySelector("step")?.textContent;
                const alter = Number(pitchNode.querySelector("alter")?.textContent || 0);
                const octave = pitchNode.querySelector("octave")?.textContent;
                if (!/^[A-G]$/.test(step || "") || octave == null) continue;
                const pitch = `${step}${alter === 1 ? "#" : alter === -1 ? "b" : ""}${octave}`;
                const staffNumber = element.querySelector(":scope > staff")?.textContent || "1";
                const staff = staffNumber === "2" ? "L" : "R";
                const voice = element.querySelector(":scope > voice")?.textContent?.trim() || "1";
                const fingering = element.querySelector("technical fingering")?.textContent?.trim() || "";
                const timeModification = element.querySelector(":scope > time-modification");
                const actualNotes = timeModification?.querySelector("actual-notes")?.textContent;
                const normalNotes = timeModification?.querySelector("normal-notes")?.textContent;
                const tuplet = actualNotes && normalNotes ? `${actualNotes}:${normalNotes}` : null;
                const tieNodes = Array.from(element.querySelectorAll(":scope > tie, notations tied"));
                const ties = [...new Set(tieNodes.map(node => node.getAttribute("type")).filter(type => type === "start" || type === "stop" || type === "continue"))];
                const slurTypes = [...new Set(Array.from(element.querySelectorAll(":scope > notations > slur")).map(node => node.getAttribute("type")).filter(type => type === "start" || type === "stop"))];
                const ornamentNames = { "trill-mark": "trill", mordent: "mordent", "inverted-mordent": "inverted-mordent", turn: "turn", "inverted-turn": "inverted-turn", tremolo: "tremolo" };
                const ornamentNode = element.querySelector("ornaments > *");
                const ornament = ornamentNames[ornamentNode?.localName] || (graceNode ? (graceNode.getAttribute("slash") === "yes" ? "acciaccatura" : "appoggiatura") : "");
                const articulationNames = ["staccato", "staccatissimo", "accent", "strong-accent", "tenuto", "marcato", "detached-legato", "spiccato"];
                const articulations = Array.from(element.querySelectorAll("articulations > *")).map(node => node.localName).filter(name => articulationNames.includes(name));
                const fermata = Boolean(element.querySelector("notations fermata"));
                const pedalNode = element.querySelector("direction-type pedal");
                const pedal = pedalNode ? (pedalNode.getAttribute("type") || "sustain") : null;
                notes.push({ id: uid(), pitch, measure: actualMeasure, beat: Math.max(0, cursor), duration, hand: staff, finger: fingering, dynamic, part: partId, voice, staffNumber, tuplet, ornament, grace: Boolean(graceNode), ties, tie: ties.length > 0, articulations, fermata, pedal, slurStart: slurTypes.includes("start"), slurStop: slurTypes.includes("stop") });
                if (!element.querySelector(":scope > chord") && !graceNode) cursor += duration;
              }
            }
          }
        }
        if (!notes.length) throw new Error("No pitched notes were found in this MusicXML file.");
        return normalizeProject({ schemaVersion: 2, title, composer, tempo, meter, key, instrument, measureCount, notes, parts, keys, meters, tempos });
      }
      function importFile(file) {
        if (!file) return;
        const reader = new FileReader();
        reader.onerror = () => { $("#import-error").textContent = `Could not read the file: ${reader.error?.message || "unknown file error"}`; };
        reader.onload = () => {
          try {
            const text = String(reader.result || "");
            const extension = file.name.split(".").pop().toLowerCase();
            let project;
            if (extension === "json") {
              const data = JSON.parse(text);
              project = normalizeProject(data.score || data);
              if (data.confidence) project.analysis = data.confidence;
              if (data.source) project.source = data.source;
            } else if (extension === "xml" || extension === "musicxml") {
              project = importMusicXml(text, file.name.replace(/\.(musicxml|xml)$/i, ""));
            } else {
              throw new Error("Use an uncompressed MusicXML (.musicxml or .xml) file, or a Sonora JSON backup.");
            }
            state.projects.unshift(project);
            state.currentId = project.id;
            state.view = "studio";
            state.undo = [];
            state.redo = [];
            persist();
            closeDialogs();
            render();
            showToast(`${project.notes.length} notes imported from ${file.name}.`);
          } catch (error) {
            $("#import-error").textContent = error.message;
          }
        };
        reader.readAsText(file);
      }
      function addSequence(text) {
        const project = current();
        if (!project) throw new Error("Create or open a score first.");
        const tokens = text.trim().split(/[\s,;]+/).filter(Boolean);
        if (!tokens.length) throw new Error("Enter at least one note, such as C4:1 D4:1.");
        const parsed = tokens.map(token => {
          const match = /^([A-Ga-g])([#b♭]?)(-?\d+)(?::([\d.]+))?$/.exec(token);
          if (!match) throw new Error(`Could not read “${token}”. Use note names such as C4 or F#3:0.5.`);
          const pitch = `${match[1].toUpperCase()}${match[2] === "♭" ? "b" : match[2]}${match[3]}`;
          const duration = match[4] == null ? 1 : Number(match[4]);
          if (noteMidi(pitch) === null || !Number.isFinite(duration) || duration <= 0) throw new Error(`“${token}” has an invalid pitch or duration.`);
          return { pitch, duration };
        });
        snapshot();
        let measure = project.notes.reduce((max, note) => Math.max(max, note.measure), 1);
        let beat = 0;
        const bar = beatsInBar(project);
        const last = sortedNotes(project).at(-1);
        if (last) {
          measure = last.measure;
          beat = last.beat + last.duration;
          while (beat >= bar) { beat -= bar; measure++; }
        }
        for (const item of parsed) {
          while (beat >= bar) { beat -= bar; measure++; }
          project.notes.push({ id: uid(), pitch: item.pitch, measure, beat, duration: item.duration, hand: "R", finger: "", dynamic: "mf" });
          beat += item.duration;
        }
        project.measureCount = Math.max(project.measureCount, measure);
        persist();
        render();
        showToast(`${parsed.length} note${parsed.length === 1 ? "" : "s"} added to the score.`);
      }
      function downloadAction(kind) {
        if (kind === "export-midi") exportMidi();
        else if (kind === "export-score-sheet") exportScoreSheet();
        else if (kind === "export-musicxml") exportMusicXml();
        else if (kind === "export-json") exportJson();
        else if (kind === "print") printScoreSheet();
      }
      function keyOptions(selected) {
        return Object.keys(KEY_FIFTHS).map(key => `<option value="${esc(key)}" ${key === selected ? "selected" : ""}>${esc(key)}</option>`).join("");
      }
      function durationOptions(selected) {
        return DURATIONS.map(([value, label]) => `<option value="${value}" ${Math.abs(Number(selected) - Number(value)) < .001 ? "selected" : ""}>${label}</option>`).join("");
      }
      // Order numbers and part mute state are the same for every measure, so
      // compute them once per render instead of once per measure.
      function measureRenderShared(project) {
        const parts = SonoraParts.ensureProjectParts(project);
        const activeParts = new Set(SonoraParts.activePartIds(project));
        const mutedParts = new Set(parts.filter(part => !activeParts.has(part.id)).map(part => part.id));
        return { orderNumbers: SonoraGuidance.orderNumbers(project.notes), mutedParts };
      }
      function renderMeasure(project, measureNumber, notesByMeasure, restsByMeasure = new Map(), shared = null) {
        const context = shared || measureRenderShared(project);
        return SonoraNotation.renderMeasure(
          project,
          measureNumber,
          notesByMeasure.get(measureNumber) || [],
          restsByMeasure.get(measureNumber) || [],
          state.noteNamesVisible,
          { showFingering: state.showFingering !== false, showDynamics: state.showDynamics !== false, showArticulations: state.showArticulations !== false, selectedIds: state.selectedNoteIds, orderNumbers: context.orderNumbers, mutedParts: context.mutedParts }
        );
      }
      function analyses(project) {
        const issues = [];
        const bar = beatsInBar(project);
        const options = guitarOptions();
        for (const note of project.notes) {
          const midi = noteMidi(note.pitch);
          const instrument = noteInstrument(project, note);
          const range = SonoraInstruments.rangeFor(instrument, options);
          if (note.beat + note.duration > bar + .001) issues.push({ kind: "error", text: `${note.pitch} in measure ${note.measure} extends past the ${project.meter} bar. Move it or shorten its duration.` });
          if (midi != null && (midi < range[0] || midi > range[1])) issues.push({ kind: "warn", text: `${note.pitch} is outside the usual ${instrument.toLowerCase()} range.` });
        }
        const seen = new Set();
        const uniqueIssues = issues.filter(issue => {
          const key = `${issue.kind}:${issue.text}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        }).slice(0, 8);
        return uniqueIssues;
      }
      function chordNames(project) {
        const pitchNames = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
        const qualities = [
          ["major", [0, 4, 7]], ["minor", [0, 3, 7]], ["diminished", [0, 3, 6]], ["augmented", [0, 4, 8]]
        ];
        const result = [];
        const maxMeasure = measureCeiling(project, 1);
        for (let measure = 1; measure <= maxMeasure; measure++) {
          const pitches = new Set(project.notes.filter(note => note.measure === measure).map(note => {
            const midi = noteMidi(note.pitch);
            return midi == null ? -1 : midi % 12;
          }).filter(pitch => pitch >= 0));
          let found = "";
          for (let root = 0; root < 12 && !found; root++) {
            for (const [quality, intervals] of qualities) {
              if (intervals.every(interval => pitches.has((root + interval) % 12))) {
                found = `${pitchNames[root]} ${quality}`;
                break;
              }
            }
          }
          result.push({ measure, chord: found || (pitches.size ? `${pitches.size} pitch classes` : "—") });
        }
        return result;
      }
      function renderNotesTable(project) {
        const notes = sortedNotes(project);
        const reviewedReasons = new Map(reviewedNotes(project).map(item => [item.note.id, item.reasons]));
        if (!notes.length) return `<div class="empty-notes">This score has no notes yet.<br>Use <b>Add note</b>, paste a sequence, or import MusicXML.</div>`;
        const pageCount = Math.max(1, Math.ceil(notes.length / NOTES_PER_PAGE));
        state.notePage = Math.min(Math.max(0, state.notePage || 0), pageCount - 1);
        const start = state.notePage * NOTES_PER_PAGE;
        const scoreParts = SonoraParts.ensureProjectParts(project);
        const defaultPartId = scoreParts[0].id;
        const partInstruments = new Set(scoreParts.map(part => part.instrument));
        const mixedInstruments = partInstruments.size > 1;
        const fingeringHeading = mixedInstruments ? "Fingering" : project.instrument === "Guitar" ? "String / fret" : project.instrument === "Violin" ? "String / finger" : project.instrument === "Flute" ? "Fingering" : "Finger";
        const rows = notes.slice(start, start + NOTES_PER_PAGE).map((note, index) => {
          const rowNumber = start + index + 1;
          const noteKind = noteInstrument(project, note);
          const nonPianoNotes = !["Piano", "Other"].includes(noteKind);
          const noteInfo = nonPianoNotes ? SonoraInstruments.instrumentNoteInfo(noteKind, note, guitarOptions()) : null;
          const partCell = `<select aria-label="Part, note ${rowNumber}" data-note-field="part" data-note-id="${esc(note.id)}">${scoreParts.map(part => `<option value="${esc(part.id)}" ${String(note.part || defaultPartId) === part.id ? "selected" : ""}>${esc(part.id)} · ${esc(part.name)}</option>`).join("")}</select>`;
          const handCell = nonPianoNotes ? `<span class="row-number" title="Hand split is for piano only">—</span>` : `<select aria-label="Hand, note ${rowNumber}" data-note-field="hand" data-note-id="${esc(note.id)}"><option value="R" ${note.hand === "R" ? "selected" : ""}>RH</option><option value="L" ${note.hand === "L" ? "selected" : ""}>LH</option></select>`;
          const shortFinger = !nonPianoNotes ? "" : noteKind === "Guitar" ? `S${noteInfo.string || "–"} f${noteInfo.fret ?? "–"}` : noteKind === "Violin" ? `${noteInfo.string || "–"} ${noteInfo.finger === "" ? "–" : noteInfo.finger === 0 ? "open" : `f${noteInfo.finger}`}` : noteInfo.label;
          const fingerCell = nonPianoNotes ? `<span class="finger-cell" title="${esc(noteInfo.label)}">${esc(shortFinger)}</span>` : `<input aria-label="Fingering, note ${rowNumber}" title="Suggested fingering (1–5)" type="number" min="1" max="5" step="1" data-note-field="finger" data-note-id="${esc(note.id)}" value="${esc(note.finger)}" placeholder="–">`;
          return `<tr data-note-row="${esc(note.id)}" class="${[(reviewedReasons.get(note.id) || []).length ? "is-uncertain" : "", state.selectedNoteIds.has(note.id) ? "is-selected" : ""].filter(Boolean).join(" ")}"><td><span class="row-number">${rowNumber}</span></td><td><input aria-label="Pitch, note ${rowNumber}" type="text" list="pitch-list" data-note-field="pitch" data-note-id="${esc(note.id)}" value="${esc(note.pitch)}"></td><td><input aria-label="Measure, note ${rowNumber}" type="number" min="1" step="1" data-note-field="measure" data-note-id="${esc(note.id)}" value="${note.measure}"></td><td><input aria-label="Beat, note ${rowNumber}" type="number" min="1" step="0.0625" data-note-field="beat" data-note-id="${esc(note.id)}" value="${beatLabel(note.beat)}"></td><td><input aria-label="Duration, note ${rowNumber}" type="number" min="0.0625" step="0.0625" data-note-field="duration" data-note-id="${esc(note.id)}" value="${esc(note.duration)}"></td><td><select aria-label="Articulation, note ${rowNumber}" title="How this note is played" data-note-field="articulation" data-note-id="${esc(note.id)}"><option value="" ${!(note.articulations||[]).length && !note.fermata ? "selected" : ""}>Legato</option><option value="staccato" ${note.articulations?.includes("staccato") ? "selected" : ""}>Staccato</option><option value="accent" ${note.articulations?.includes("accent") ? "selected" : ""}>Accent</option><option value="tenuto" ${note.articulations?.includes("tenuto") ? "selected" : ""}>Tenuto (hold)</option><option value="marcato" ${note.articulations?.includes("marcato") ? "selected" : ""}>Marcato</option><option value="fermata" ${note.fermata ? "selected" : ""}>Fermata</option></select><span class="how-to-play">${esc(SonoraNotation.articulationSummary(note))}</span></td><td><select aria-label="Connect note ${rowNumber}" title="Hold this note into the next, or connect a phrase" data-note-field="connection" data-note-id="${esc(note.id)}"><option value="" ${!(note.ties || []).length && !note.slurStart && !note.slurStop ? "selected" : ""}>None</option><option value="tie-start" ${note.ties?.includes("start") ? "selected" : ""}>Hold → next</option><option value="tie-stop" ${note.ties?.includes("stop") ? "selected" : ""}>← Held from prev</option><option value="slur-start" ${note.slurStart ? "selected" : ""}>Slur start</option><option value="slur-stop" ${note.slurStop ? "selected" : ""}>Slur end</option></select></td><td><select aria-label="Ornament, note ${rowNumber}" data-note-field="ornament" data-note-id="${esc(note.id)}"><option value="">None</option><option value="acciaccatura" ${note.ornament === "acciaccatura" ? "selected" : ""}>Acciaccatura</option><option value="appoggiatura" ${note.ornament === "appoggiatura" ? "selected" : ""}>Appoggiatura</option><option value="mordent" ${note.ornament === "mordent" ? "selected" : ""}>Mordent</option><option value="turn" ${note.ornament === "turn" ? "selected" : ""}>Turn</option><option value="trill" ${note.ornament === "trill" ? "selected" : ""}>Trill</option></select></td><td>${partCell}</td><td>${handCell}</td><td>${fingerCell}</td><td><select aria-label="Dynamic, note ${rowNumber}" data-note-field="dynamic" data-note-id="${esc(note.id)}">${DYNAMICS.map(dynamic => `<option value="${dynamic}" ${note.dynamic === dynamic ? "selected" : ""}>${dynamic}</option>`).join("")}</select></td><td><span class="row-number" title="${note.confidence == null ? "No model activation score" : "Model activation; not a calibrated probability"}">${note.confidence == null ? "—" : `${Math.round(note.confidence * 100)}%`}</span>${(reviewedReasons.get(note.id) || []).length ? `<span class="note-reason">${esc(reviewedReasons.get(note.id).join("; "))}</span>` : ""}</td><td><button class="delete-row" type="button" data-action="delete-note" data-note-id="${esc(note.id)}" aria-label="Delete ${esc(note.pitch)}">×</button></td></tr>`;
        }).join("");
        const pageControls = pageCount > 1 ? `<div class="notes-actions" aria-label="Note pages"><button class="button" type="button" data-action="note-page" data-direction="previous" ${state.notePage === 0 ? "disabled" : ""}>Previous notes</button><span>Notes ${start + 1}–${Math.min(notes.length, start + NOTES_PER_PAGE)} of ${notes.length}</span><button class="button" type="button" data-action="note-page" data-direction="next" ${state.notePage >= pageCount - 1 ? "disabled" : ""}>Next notes</button></div>` : "";
        return `<datalist id="pitch-list">${NOTE_OPTIONS.map(pitch => `<option value="${pitch}">`).join("")}</datalist><div class="notes-scroll"><table class="notes-table"><thead><tr><th style="width:28px">#</th><th style="width:59px">Pitch</th><th style="width:48px">Bar</th><th style="width:47px">Beat</th><th style="width:72px">Length</th><th style="width:86px">Articulation</th><th style="width:94px">Connect</th><th>Ornament</th><th style="width:70px">Part</th><th style="width:43px">Hand</th><th style="width:70px">${fingeringHeading}</th><th style="width:48px">Dyn.</th><th style="width:42px">AI</th><th style="width:32px"></th></tr></thead><tbody>${rows}</tbody></table></div>${pageControls}`;
      }      function renderRestsTable(project) {
        const rests = [...(project.rests || [])].sort((a, b) => a.measure - b.measure || a.beat - b.beat);
        if (!rests.length) return "";
        return `<div class="notes-scroll" aria-label="Entered rests"><table class="notes-table"><thead><tr><th>Rest</th><th>Measure</th><th>Beat</th><th>Duration</th><th></th></tr></thead><tbody>${rests.map((rest, index) => `<tr><td>${index + 1}</td><td>${rest.measure}</td><td>${rest.beat + 1}</td><td>${rest.duration} beat${rest.duration === 1 ? "" : "s"}</td><td><button class="delete-row" type="button" data-action="delete-rest" data-rest-id="${esc(rest.id)}" aria-label="Delete rest">×</button></td></tr>`).join("")}</tbody></table></div>`;
      }
      function commonHead(title, description, actions = "") {
        return `<div class="page-head"><div><div class="eyebrow">Sonora music workspace</div><h1>${title}</h1><p class="subtitle">${description}</p></div>${actions}</div>`;
      }
      function reviewedNotes(project) {
        const options = guitarOptions();
        return SonoraReview.flaggedNotes(project, {
          instrumentOf: note => noteInstrument(project, note),
          rangeOf: note => SonoraInstruments.rangeFor(noteInstrument(project, note), options),
          rangeLabelOf: (note, instrument, range) => {
            if (instrument === "Guitar" && options.capo > 0 && Array.isArray(range)) {
              return `${SonoraInstruments.pitchFromMidi(range[0])} to ${SonoraInstruments.pitchFromMidi(range[1])}`;
            }
            return SonoraReview.rangeLabel(instrument);
          },
          midiOf: noteMidi,
          meter: project.meter,
          barBeats: beatsInBar(project),
          sort: notes => [...notes].sort((a, b) => a.measure - b.measure || a.beat - b.beat || (noteMidi(a.pitch) || 0) - (noteMidi(b.pitch) || 0))
        });
      }
      function notationLegend() {
        const chip = (icon, label) => `<span class="legend-chip">${icon}<span>${label}</span></span>`;
        const head = (hollow, extra = "") => `<svg viewBox="0 0 34 26" aria-hidden="true"><line x1="14" y1="4" x2="14" y2="18" stroke="currentColor" stroke-width="1.6"/>${extra}<ellipse cx="10" cy="18" rx="4.4" ry="3.1" transform="rotate(-20 10 18)" ${hollow ? 'fill="none" stroke="currentColor" stroke-width="1.4"' : 'fill="currentColor"'}/></svg>`;
        return `<div class="legend-row" aria-label="How to read the score">${[
          chip(head(false), "Quarter"),
          chip(head(false, '<path d="M14 5q6 2 4 7" fill="none" stroke="currentColor" stroke-width="1.4"/>'), "Eighth"),
          chip(head(true), "Half"),
          chip('<svg viewBox="0 0 34 26" aria-hidden="true"><circle cx="17" cy="14" r="2.2" fill="currentColor"/></svg>', "Staccato"),
          chip('<svg viewBox="0 0 34 26" aria-hidden="true"><line x1="10" y1="13" x2="24" y2="13" stroke="currentColor" stroke-width="2"/></svg>', "Tenuto"),
          chip('<svg viewBox="0 0 34 26" aria-hidden="true"><path d="M11 9l6 10 6-10" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>', "Accent"),
          chip('<svg viewBox="0 0 34 26" aria-hidden="true"><circle cx="17" cy="13" r="7" fill="none" stroke="currentColor" stroke-width="1.2"/><text x="17" y="16" text-anchor="middle" font-size="8" fill="currentColor">3</text></svg>', "Finger"),
          chip('<svg viewBox="0 0 34 26" aria-hidden="true"><path d="M6 12q11 8 22 0" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>', "Tie · hold"),
          chip('<svg viewBox="0 0 34 26" aria-hidden="true"><path d="M6 17q11-10 22 0" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>', "Slur · connect")
        ].join("")}</div>`;
      }
      function reviewPanel(project) {
        if (!project.source || project.source.kind === "musicxml") return "";
        if (state.reviewHidden) return `<button class="button review-reopen" type="button" data-action="show-review">Show analysis review</button>`;
        const kindLabels = { score: "Sheet image / PDF", audio: "Audio recording", video: "Video performance", youtube: "YouTube transcription" };
        const reviewed = reviewedNotes(project);
        const held = project.notes.filter(note => (note.ties || []).length).length;
        const slurred = project.notes.filter(note => note.slurStart || note.slurStop).length;
        const flagged = new Set(project.reviewFlags || []);
        const activation = Number.isFinite(Number(project.analysis?.score))
          ? `<div class="review-stat"><b>${(Number(project.analysis.score) * 100).toFixed(0)}%</b><span>Average note activation</span></div>`
          : "";
        const listHtml = reviewed.length
          ? `<div class="review-list" aria-label="Notes worth checking"><div class="review-list-head"><b>${reviewed.length} note${reviewed.length === 1 ? "" : "s"} worth checking</b><span>Each flag gives its reason. A flag is a hint, not a proven error.</span></div><div class="review-chips">${reviewed.slice(0, 10).map(item => `<button class="review-chip" type="button" data-action="find-note" data-note-id="${esc(item.note.id)}"><b>${esc(item.note.pitch)}</b><span>m.${item.note.measure} · beat ${beatLabel(item.note.beat)}</span><em>${item.note.confidence == null ? "—" : `${Math.round(Number(item.note.confidence) * 100)}%`}</em><small class="review-chip-reason">${esc(item.reasons.join("; "))}</small></button>`).join("")}${reviewed.length > 10 ? `<span class="review-more">+${reviewed.length - 10} more in the note list</span>` : ""}</div></div>`
          : `<div class="review-ok">No note was flagged by the review checks. Check the score by ear before exporting.</div>`;
        const flagHtml = flagged.size ? `<div class="review-flags">${[...flagged].map(flag => `<span>${esc(flag)}</span>`).join("")}</div>` : "";
        return `<section class="review-hero" aria-label="Analysis review"><div class="review-hero-top"><div><div class="eyebrow">Analysis review · ${esc(kindLabels[project.source.kind] || "Analyzed file")}</div><h2>Check the recognized notes before you export</h2><p>Flagged notes are highlighted in the note list. Each flag gives its reason: low activation, outside the instrument range, exact duplicate, or past the bar line. Click a note to jump to it. Ties, holds, and slurs are drawn as curved lines between the notes they connect.</p></div><button class="button" type="button" data-action="hide-review">Hide review</button></div><div class="review-stats"><div class="review-stat"><b>${project.notes.length}</b><span>Notes detected</span></div><div class="review-stat"><b>${project.measureCount}</b><span>Measures</span></div><div class="review-stat"><b>${held}</b><span>Tied / held notes</span></div><div class="review-stat"><b>${slurred}</b><span>Slurred notes</span></div>${activation}</div>${flagHtml}${listHtml}</section>`;
      }
      function focusNote(id) {
        const project = current();
        if (!project) return;
        const notes = sortedNotes(project);
        const index = notes.findIndex(note => note.id === id);
        if (index === -1) return;
        state.notePage = Math.floor(index / NOTES_PER_PAGE);
        state.selectedNoteIds = new Set([id]);
        render();
        const row = document.querySelector(`tr[data-note-row="${CSS.escape(id)}"]`);
        if (row) {
          row.scrollIntoView({ block: "center", behavior: "smooth" });
          row.classList.add("flash");
          setTimeout(() => row.classList.remove("flash"), 1600);
        }
      }
      function renderStudioLegacy(project) {
        if (!project) return `${commonHead("Your score studio", "Create or import a score to begin.")}<button class="button primary" data-action="new-project">Create a score</button>`;
        const maxMeasure = measureCeiling(project, 1);
        const notesByMeasure = new Map();
        for (const note of project.notes) {
          if (!notesByMeasure.has(note.measure)) notesByMeasure.set(note.measure, []);
          notesByMeasure.get(note.measure).push(note);
        }
        const restsByMeasure = new Map();
        for (const rest of project.rests || []) {
          if (!restsByMeasure.has(rest.measure)) restsByMeasure.set(rest.measure, []);
          restsByMeasure.get(rest.measure).push(rest);
        }
        const issues = analyses(project);
        const chords = chordNames(project);
        const lastDate = project.updatedAt ? new Date(project.updatedAt).toLocaleDateString() : "This device";
        const settingBar = `<section class="card toolbar-card" aria-label="Score settings"><div class="project-title-wrap"><label class="field-label" for="project-title">Score title</label><input id="project-title" class="title-input" type="text" maxlength="100" data-project-field="title" value="${esc(project.title)}"></div><div class="settings"><label class="setting wide"><span class="field-label">Composer</span><input type="text" maxlength="100" placeholder="Optional" data-project-field="composer" value="${esc(project.composer)}"></label><label class="setting wide"><span class="field-label">Instrument</span><select data-project-field="instrument">${["Piano", "Guitar", "Violin", "Flute", "Other"].map(instrument => `<option ${project.instrument === instrument ? "selected" : ""}>${instrument}</option>`).join("")}</select></label><label class="setting"><span class="field-label">Tempo · BPM</span><input type="number" min="1" data-project-field="tempo" value="${project.tempo}"></label><label class="setting"><span class="field-label">Measures</span><input type="number" min="1" step="1" data-project-field="measureCount" value="${maxMeasure}"></label><label class="setting"><span class="field-label">Time</span><input type="text" maxlength="16" placeholder="4/4" data-project-field="meter" value="${esc(project.meter)}"></label><label class="setting wide"><span class="field-label">Key</span><select data-project-field="key">${keyOptions(project.key)}</select></label></div></section>`;
        const measureShared = measureRenderShared(project);
        const measures = Array.from({ length: maxMeasure }, (_, index) => renderMeasure(project, index + 1, notesByMeasure, restsByMeasure, measureShared)).join("");
        const issueHtml = issues.length ? issues.map(issue => `<div class="notice-item ${issue.kind === "error" ? "error" : ""}"><span class="notice-mark">${issue.kind === "error" ? "!" : "•"}</span><span>${esc(issue.text)}</span></div>`).join("") : `<div class="notice-empty">No meter or instrument-range flags. This rule check is advisory, not a substitute for music-theory review.</div>`;
        const chordHtml = chords.map(item => `<span class="chord-chip"><b>m.${item.measure}</b>&nbsp; ${esc(item.chord)}</span>`).join("");
        const noteCount = project.notes.length;
        const confidence = noteCount ? "Entered / imported · not AI-verified" : "Waiting for notes";
        const confidenceScore = Number.isFinite(Number(project.analysis?.score)) ? `<span class="confidence-badge"><b>${esc(project.analysis?.word || SonoraReview.activationWord(project.analysis.score))}</b> · ${(Number(project.analysis.score) * 100).toFixed(1)}% average note activation</span>` : `<span class="confidence-badge">No AI activation score</span>`;
        const keyEstimate = project.keyConfidence == null ? "" : `<span class="confidence-badge" title="Krumhansl-Schmuckler pitch-profile estimate; not a calibrated probability">Key estimate · ${esc(project.key)}</span>`;
        const confidenceDescription = project.analysis ? (project.analysis.description || SonoraReview.CONFIDENCE_HELP) : "This score was entered or imported without an AI activation score.";
        const reviewFlags = (project.reviewFlags || []).map(flag => `<div class="notice-item">${esc(flag)}</div>`).join("");
        return `${commonHead("Score studio", "Edit every note, check the notation, and hear it back.")}${reviewPanel(project)}${settingBar}${instrumentDetectionHtml(project)}<div class="editor-grid">
          <section class="card score-card" aria-label="Score notation">
            <div class="print-score-heading"><strong>${esc(project.title)}</strong>${project.composer ? `<span>${esc(project.composer)}</span>` : ""}<span>${esc(project.instrument)} · ${project.tempo} BPM · ${esc(project.key)} · ${esc(project.meter)}</span></div>
            <div class="card-head"><div><h2>Notation preview</h2><p>${esc(project.instrument)} · ${noteCount} note${noteCount === 1 ? "" : "s"} · ${maxMeasure} measure${maxMeasure === 1 ? "" : "s"}</p></div><div class="card-head-actions"><button class="button" type="button" data-action="toggle-note-names" aria-pressed="${state.noteNamesVisible}" title="Replace note symbols with their pitch names">${state.noteNamesVisible ? "Show symbols" : "Show note names"}</button><button class="button" type="button" data-action="toggle-fingering" aria-pressed="${state.showFingering !== false}" title="Show suggested finger numbers above each note">Fingers</button><button class="button" type="button" data-action="toggle-dynamics" aria-pressed="${state.showDynamics !== false}" title="Show dynamic markings above each note">Dynamics</button><button class="button" type="button" data-action="toggle-articulations" aria-pressed="${state.showArticulations !== false}" title="Show staccato dots, accents, tenuto lines, and fermatas">Marks</button><button class="button" type="button" data-action="undo" ${state.undo.length ? "" : "disabled"} aria-label="Undo">↶</button><button class="button" type="button" data-action="redo" ${state.redo.length ? "" : "disabled"} aria-label="Redo">↷</button><button class="button" type="button" data-action="transpose-down" aria-label="Transpose down">−½</button><button class="button" type="button" data-action="transpose-up" aria-label="Transpose up">+½</button></div></div>
            <div class="score-scroll"><div class="measure-grid">${measures}</div></div>
            <div class="score-meta"><span class="meta-chip">${esc(project.key)}</span><span class="meta-chip">${project.tempo} BPM</span><span class="meta-chip">${esc(project.meter)} time</span><span class="meta-chip">${esc(lastDate)}</span></div>
            ${notationLegend()}
          </section>
          <div class="side-stack">
            <section class="card notes-card" aria-label="Editable note list"><div class="card-head"><div><h2>Every note</h2><p>Edit pitch, timing, hand, fingering, and dynamics.</p></div><span class="note-count">${noteCount} total</span></div>${renderNotesTable(project)}${renderRestsTable(project)}<div class="notes-actions"><button class="button" type="button" data-action="add-note">＋ Add note</button><button class="button" type="button" data-action="add-chord">＋ Chord tone</button><button class="button" type="button" data-action="add-measure">＋ Measure</button><button class="button" type="button" data-action="squeeze-overflow">Squeeze overflow</button><button class="button" type="button" data-action="add-rest" data-duration="1">＋ Quarter rest</button><button class="button" type="button" data-action="add-rest" data-duration="1.5">＋ Dotted rest</button><button class="button" type="button" data-action="add-rest" data-duration="0.5">＋ Eighth rest</button><button class="button" type="button" data-action="add-rest" data-duration="0.25">＋ Sixteenth rest</button><button class="button" type="button" data-action="add-rest" data-duration="0.75">＋ Dotted eighth rest</button><button class="button" type="button" data-action="add-rest" data-duration="0.375">＋ Dotted sixteenth rest</button><button class="button" type="button" data-action="add-rest" data-duration="0.125">＋ Thirty-second rest</button><button class="button" type="button" data-action="add-rest" data-duration="0.0625">＋ Sixty-fourth rest</button><button class="button" type="button" data-action="add-rest" data-duration="3">＋ Dotted half rest</button><button class="button" type="button" data-action="add-rest" data-multibars="4">＋ 4-bar rest</button></div></section>
            <section class="card" aria-label="AI confidence estimate"><div class="card-head"><div><h2>Analysis confidence</h2><p>Plain words for the model's average note activation.</p></div></div><div class="harmony">${confidenceScore}${keyEstimate}</div><div class="confidence-note">${esc(confidenceDescription)}${project.analysis?.notesScored ? ` · ${project.analysis.notesScored} notes scored` : ""}${keyEstimate ? " The key label is estimated from pitch-class profiles and is not a calibrated probability." : ""}</div>${reviewFlags ? `<div class="notice-list">${reviewFlags}</div>` : ""}</section>
            <section class="card" aria-label="Music playback"><div class="card-head"><div><h2>Play &amp; practice</h2><p>Choose an instrument-style synthesized tone for playback.</p></div></div><div class="practice-bar"><button class="play-button" type="button" data-action="${state.playing ? "stop" : "play"}">${state.playing ? "■ Stop" : "▶ Play"}</button><select class="speed-select" aria-label="Playback speed" id="play-speed"><option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1" selected>1×</option><option value="1.25">1.25×</option></select><select class="sound-select" aria-label="Playback sound" id="playback-sound">${PLAYBACK_SOUNDS.map(sound => `<option value="${sound}" ${project.playbackSound === sound ? "selected" : ""}>${sound}</option>`).join("")}</select><span class="play-status" id="play-status">${state.playing ? "Playing score…" : `${project.tempo} BPM · ${playbackEngineLabel(project.playbackSound)}`}</span></div></section>
            <section class="card" aria-label="Score checks"><div class="card-head"><div><h2>Score checks</h2><p>Meter and instrument-range checks</p></div></div><div class="notice-list">${issueHtml}</div></section>
            <section class="card" aria-label="Harmony estimate"><div class="card-head"><div><h2>Harmony overview</h2><p>Pitch-class summary by measure</p></div></div><div class="harmony">${chordHtml}</div><div class="confidence-note">Confidence: ${esc(confidence)}. Chord labels are rule-based estimates, not an AI transcription.</div></section>
          </div>
        </div>`;
      }
      function renderLibrary() {
        const query = state.filter.trim().toLowerCase();
        const projects = state.projects.filter(project => !query || `${project.title} ${project.instrument} ${project.composer}`.toLowerCase().includes(query));
        const cards = projects.length ? projects.map(project => `<article class="card project-card"><div class="project-card-top"><h3><button class="project-card-open" type="button" data-open-project="${esc(project.id)}"> ${esc(project.title)}</button></h3><button class="delete-row" type="button" data-action="delete-project" data-project-id="${esc(project.id)}" aria-label="Delete ${esc(project.title)}">×</button></div><p>${esc(project.instrument)}${project.composer ? ` · ${esc(project.composer)}` : ""}</p><div class="project-card-meta"><span>${project.notes.length} notes</span><span>${measureCeiling(project, 1)} measures</span><span>${project.tempo} BPM</span>${practiceBestBadge(project.id)}</div></article>`).join("") : state.projects.length ? `<div class="card library-empty">No scores match this search. Try another title or clear your search.</div>` : `<div class="card library-empty"><b>Your score library is empty.</b><p>Create a score or import one to get started. Your work will be saved in this browser.</p><div class="practice-empty-actions"><button class="button primary" type="button" data-action="new-project">＋ Create a score</button><button class="button" type="button" data-action="import">Import score</button></div></div>`;
        return `${commonHead("My scores", "Your saved work, right here on this device.", `<button class="button primary" type="button" data-action="new-project">＋ New score</button>`)}<div class="library-tools"><input class="search-input" type="search" id="library-search" placeholder="Search your scores…" value="${esc(state.filter)}" aria-label="Search your scores"><button class="button" type="button" data-action="import">Import score</button></div><div class="library-grid">${cards}</div>`;
      }
      function guitarOptions() {
        return { tuning: SonoraInstruments.normalizeTuning(state.guitarTuning), capo: SonoraInstruments.normalizeCapo(state.guitarCapo) };
      }
      function guitarMode(project) {
        return project?.instrument === "Guitar";
      }
      function instrumentChartKind(project) {
        return ["Piano", "Guitar", "Violin", "Flute", "Other"].includes(project?.instrument) ? project.instrument : "Piano";
      }
      function noteInstrument(project, note) {
        if (!project || !note) return instrumentChartKind(project);
        const part = SonoraParts.partForNote(project, note);
        return part && SonoraParts.PART_INSTRUMENTS.includes(part.instrument) ? part.instrument : instrumentChartKind(project);
      }
      function stepInstrumentKind(project, step) {
        const notes = Array.isArray(step?.notes) ? step.notes : [];
        const note = notes.find(item => item && item.part) || notes[0];
        return note ? noteInstrument(project, note) : instrumentChartKind(project);
      }
      function instrumentNoteDetail(project, note) {
        const kind = noteInstrument(project, note);
        if (kind === "Piano" || kind === "Other") {
          return `${note.hand === "L" ? " · LH" : " · RH"}${note.finger !== "" && note.finger != null ? ` · finger ${esc(note.finger)}` : ""}`;
        }
        const info = SonoraInstruments.instrumentNoteInfo(kind, note, guitarOptions());
        return info.label ? ` · ${esc(info.label)}` : "";
      }
      function instrumentStepHint(project, step) {
        const kind = stepInstrumentKind(project, step);
        if (kind === "Piano" || kind === "Other") return step.finger !== "" && step.finger != null ? `finger ${esc(step.finger)}` : "";
        const labels = [];
        for (const midi of (step.midis || []).slice(0, 3)) {
          const info = SonoraInstruments.instrumentNoteInfo(kind, midi, guitarOptions());
          if (info.label && !labels.includes(info.label)) labels.push(info.label);
        }
        return labels.map(esc).join(" + ");
      }
      function applyProjectInstrument(project, instrument) {
        if (!project || !RANGES[instrument]) return;
        const previousSound = PLAYBACK_SOUNDS.includes(project.playbackSound) ? project.playbackSound : "Piano";
        const previousInstrument = project.instrument;
        project.instrument = instrument;
        if (PLAYBACK_SOUNDS.includes(instrument)) project.playbackSound = instrument;
        else if (PLAYBACK_SOUNDS.includes(previousSound) && previousSound !== "Synth") project.playbackSound = "Piano";
        const parts = SonoraParts.ensureProjectParts(project);
        if (parts[0]) {
          parts[0].instrument = instrument;
          parts[0].sound = project.playbackSound;
          parts[0].name = SonoraParts.partNameForInstrument(parts[0].name, previousInstrument, instrument);
        }
        project.notes = (project.notes || []).map(note => noteInstrument(project, note) === instrument
          ? SonoraInstruments.annotateInstrumentNotes(instrument, [note], guitarOptions())[0]
          : note);
        if (playbackSessionActive()) stopPlayback(false);
        state.coach = null;
        state.coachFeedback = null;
        state.chordRound = null;
        if (state.practiceHand !== "both" && instrument !== "Piano") state.practiceHand = "both";
      }
      function instrumentDetectionHtml(project) {
        const detection = project?.instrumentDetection;
        if (!detection || !detection.instrument) return "";
        const percent = Math.round((Number(detection.confidence) || 0) * 100);
        const guessed = String(detection.instrument);
        const isMix = detection.isMix === true;
        const heading = isMix ? `Lead instrument in a full mix: ${guessed}` : `Likely instrument: ${guessed}`;
        const changed = project.instrument !== guessed ? ` Current instrument: ${esc(project.instrument)}.` : "";
        const options = SonoraInstruments.ANALYSIS_INSTRUMENTS.filter(name => name !== "Auto").map(name => `<option value="${name}" ${project.instrument === name ? "selected" : ""}>${name}</option>`).join("");
        return `<section class="instrument-detection" aria-label="Instrument guess"><div><span class="eyebrow">Instrument guess</span><p><b>${esc(heading)} · ${percent}%</b>${changed}</p><small>Use the guess or change it. This also sets the playback sound, range check, and practice chart.</small></div><label>Use instrument<select data-detected-project="${esc(project.id)}" aria-label="Choose instrument from the guess">${options}</select></label></section>`;
      }
      function renderPartsPanel(project) {
        const parts = SonoraParts.ensureProjectParts(project);
        const active = new Set(SonoraParts.activePartIds(project));
        const rows = parts.map(part => {
          const count = (project.notes || []).filter(note => (note.part || parts[0].id) === part.id).length;
          const audible = active.has(part.id);
          return `<div class="part-row ${audible ? "" : "is-silent"}" data-part-row="${esc(part.id)}"><span class="part-id">${esc(part.id)}</span><input class="part-name" type="text" maxlength="100" aria-label="Part ${esc(part.id)} name" placeholder="Part name" data-part-field="name" data-part-id="${esc(part.id)}" value="${esc(part.name)}"><label>Instrument<select aria-label="Part ${esc(part.id)} instrument" data-part-field="instrument" data-part-id="${esc(part.id)}">${SonoraParts.PART_INSTRUMENTS.map(name => `<option ${part.instrument === name ? "selected" : ""}>${name}</option>`).join("")}</select></label><label>Sound<select aria-label="Part ${esc(part.id)} sound" data-part-field="sound" data-part-id="${esc(part.id)}">${PLAYBACK_SOUNDS.map(sound => `<option ${part.sound === sound ? "selected" : ""}>${sound}</option>`).join("")}</select></label><span class="part-count">${count} note${count === 1 ? "" : "s"}</span><button class="button part-toggle ${part.muted ? "active" : ""}" type="button" data-action="part-mute" data-part-id="${esc(part.id)}" aria-pressed="${part.muted}">${part.muted ? "Muted" : "Mute"}</button><button class="button part-toggle ${part.solo ? "active" : ""}" type="button" data-action="part-solo" data-part-id="${esc(part.id)}" aria-pressed="${part.solo}">${part.solo ? "Solo on" : "Solo"}</button></div>`;
        }).join("");
        return `<section class="card parts-card" aria-label="Instrument parts"><div class="card-head"><div><h2>Instrument parts</h2><p>Each part has its own instrument, playback sound, mute, and solo. Playback and practice follow mute and solo. ${SonoraParts.audibleNotes(project).length} of ${(project.notes || []).length} notes audible.</p></div><button class="button" type="button" data-action="add-part">＋ Add part</button></div><div class="parts-list">${rows}</div></section>`;
      }
      function syncPartsToProject(project) {
        const parts = SonoraParts.ensureProjectParts(project);
        const first = parts[0];
        if (first) {
          project.instrument = first.instrument;
          if (parts.length === 1) project.playbackSound = first.sound;
        }
      }
      function updatePartField(project, partId, field, rawValue) {
        if (!project) return;
        const parts = SonoraParts.ensureProjectParts(project);
        const part = parts.find(item => item.id === partId);
        if (!part) return;
        snapshot();
        if (field === "name") {
          part.name = String(rawValue || "").trim().slice(0, 100) || part.name;
        } else if (field === "instrument" && SonoraParts.PART_INSTRUMENTS.includes(rawValue)) {
          const previousInstrument = part.instrument;
          part.instrument = rawValue;
          part.name = SonoraParts.partNameForInstrument(part.name, previousInstrument, rawValue);
          if (SonoraParts.PART_SOUNDS.includes(rawValue)) part.sound = rawValue;
          const partNotes = project.notes.filter(note => (note.part || parts[0].id) === part.id);
          const annotated = SonoraInstruments.annotateInstrumentNotes(rawValue, partNotes, guitarOptions());
          const byId = new Map(annotated.map(note => [note.id, note]));
          project.notes = project.notes.map(note => byId.get(note.id) || note);
        } else if (field === "sound" && SonoraParts.PART_SOUNDS.includes(rawValue)) {
          part.sound = rawValue;
        }
        syncPartsToProject(project);
        persist();
        render();
      }
      function addProjectPart() {
        const project = current();
        if (!project) return;
        snapshot();
        const part = SonoraParts.addPart(project);
        syncPartsToProject(project);
        persist();
        render();
        showToast(`Added ${part.name}. Set its instrument and sound, then assign notes to ${part.id} in the note list.`);
      }
      function guitarTuningControls() {
        const options = guitarOptions();
        const tuningOptions = Object.values(SonoraInstruments.GUITAR_TUNINGS).map(tuning => `<option value="${tuning.id}" ${options.tuning === tuning.id ? "selected" : ""}>${esc(tuning.label)}</option>`).join("");
        const capoOptions = Array.from({ length: 10 }, (_, capo) => `<option value="${capo}" ${options.capo === capo ? "selected" : ""}>${capo === 0 ? "No capo" : `Fret ${capo}`}</option>`).join("");
        return `<div class="guitar-controls"><label>Tuning<select id="guitar-tuning" aria-label="Guitar tuning">${tuningOptions}</select></label><label>Capo<select id="guitar-capo" aria-label="Guitar capo">${capoOptions}</select></label></div>`;
      }
      function guitarChordDiagram(chord) {
        const shape = SonoraInstruments.buildGuitarChordShape(chord, guitarOptions());
        const name = String(chord?.name || chord || "Chord");
        if (!shape || !shape.found) return `<figure class="chord-diagram missing"><figcaption>${esc(name)}</figcaption><span>No shape</span></figure>`;
        const frets = shape.frets;
        const startFret = shape.startFret;
        const stringX = index => 18 + index * 16;
        const topY = 34;
        const gap = 20;
        const lines = [];
        for (let index = 0; index < 6; index++) {
          const x = stringX(index);
          lines.push(`<line x1="${x}" y1="${topY}" x2="${x}" y2="${topY + gap * 4}" stroke="#7d8780" stroke-width="1"/>`);
        }
        for (let row = 0; row <= 4; row++) {
          const y = topY + row * gap;
          lines.push(`<line x1="${stringX(0)}" y1="${y}" x2="${stringX(5)}" y2="${y}" stroke="#7d8780" stroke-width="${row === 0 && startFret === 1 ? 3 : 1}"/>`);
        }
        const marks = frets.map((fret, index) => {
          const x = stringX(index);
          if (fret < 0) return `<text x="${x}" y="25" text-anchor="middle" font-size="12" fill="#8b6b5a">×</text>`;
          if (fret === 0) return `<circle cx="${x}" cy="22" r="4" fill="none" stroke="#3c5045" stroke-width="1.4"/>`;
          const row = fret - startFret;
          if (row < 0 || row > 3) return "";
          return `<circle cx="${x}" cy="${topY + row * gap + gap / 2}" r="6" fill="#2f5f47"/>`;
        }).join("");
        const fretMark = startFret > 1 ? `<text x="7" y="${topY + gap / 2 + 4}" font-size="9" fill="#6d7971">${startFret}fr</text>` : "";
        return `<figure class="chord-diagram"><figcaption>${esc(name)}</figcaption><svg viewBox="0 0 116 126" role="img" aria-label="${esc(name)} guitar chord diagram">${fretMark}${lines.join("")}${marks}</svg><small>${shape.capo ? `Capo ${shape.capo}` : esc(SonoraInstruments.GUITAR_TUNINGS[shape.tuning].short)}</small></figure>`;
      }
      function guitarChordDiagrams(chords) {
        const seen = new Set();
        const shapes = [];
        for (const chord of Array.isArray(chords) ? chords : []) {
          const name = String(chord?.name || chord || "");
          if (!name || seen.has(name)) continue;
          seen.add(name);
          shapes.push(chord);
        }
        if (!shapes.length) return "";
        return `<div class="chord-diagram-grid">${shapes.slice(0, 24).map(guitarChordDiagram).join("")}</div>`;
      }
      function renderGuitarTab(project, notes = [], options = {}) {
        const tab = SonoraInstruments.guitarTabMeasures(project, notes, { ...guitarOptions(), ...options });
        const measures = tab.measures.map(measure => {
          const events = measure.events.map(event => `<div class="tab-event" style="left:${event.left}%">${event.entries.map(entry => `<span class="tab-fret ${entry.outOfRange ? "out" : ""}" style="top:${((entry.string || 6) - 1) * 18}px">${entry.outOfRange ? "×" : esc(entry.fret)}</span>`).join("")}</div>`).join("");
          return `<div class="tab-measure" aria-label="Measure ${measure.measure} tablature"><span class="tab-measure-number">m. ${measure.measure}</span><div class="tab-lines"></div>${events}</div>`;
        }).join("");
        return `<div class="tab-wrap"><div class="tab-header"><span>${esc(SonoraInstruments.tuningLabel(tab.tuning))}</span><span>${tab.capo ? `Capo ${tab.capo}` : "No capo"}</span><span>TAB · string and fret numbers</span></div><div class="tab-scroll"><div class="tab-measures">${measures}</div></div><p class="tab-legend">TAB: the top line is string 1 (high E) and the bottom line is string 6 (low E). Numbers are frets.</p></div>`;
      }
      function guitarFretboard(project, options = {}) {
        const tuning = guitarOptions();
        const targetSet = options.targets instanceof Set ? options.targets : new Set(Array.isArray(options.targets) ? options.targets : []);
        const hitSet = options.hits instanceof Set ? options.hits : new Set(Array.isArray(options.hits) ? options.hits : []);
        const selectedSet = options.selected instanceof Set ? options.selected : new Set(Array.isArray(options.selected) ? options.selected : []);
        const holdSet = options.holdMidis instanceof Set ? options.holdMidis : new Set(Array.isArray(options.holdMidis) ? options.holdMidis : []);
        const pressSet = options.pressMidis instanceof Set ? options.pressMidis : new Set(Array.isArray(options.pressMidis) ? options.pressMidis : []);
        const openMidis = SonoraInstruments.guitarOpenMidis(tuning.tuning, tuning.capo);
        const fretCount = 24;
        const gridStyle = `grid-template-columns:repeat(${fretCount + 1},minmax(30px,1fr))`;
        const rowStyle = `grid-template-columns:58px minmax(${58 + (fretCount + 1) * 34}px,1fr)`;
        const rows = [];
        for (let stringNumber = 1; stringNumber <= 6; stringNumber++) {
          const openMidi = openMidis[6 - stringNumber];
          const cells = [];
          for (let fret = 0; fret <= fretCount; fret++) {
            const midi = openMidi + fret;
            const classes = [targetSet.has(midi) ? "is-target" : "", hitSet.has(midi) ? "is-hit" : "", selectedSet.has(midi) ? "is-selected" : "", holdSet.has(midi) ? "is-hold" : "", pressSet.has(midi) ? "is-press" : ""].filter(Boolean).join(" ");
            const pitch = pitchFromMidi(midi);
            cells.push(`<button class="guitar-fret ${classes}" type="button" data-instrument-midi="${midi}" data-guitar-string="${stringNumber}" data-guitar-fret="${fret}" aria-label="String ${stringNumber}, fret ${fret}, ${esc(pitch)}" title="String ${stringNumber} · fret ${fret} · ${esc(pitch)}">${fret === 0 ? "○" : fret}</button>`);
          }
          rows.push(`<div class="fretboard-row" style="${rowStyle}"><span class="fretboard-string-label">${stringNumber} · ${esc(NOTE_NAMES[openMidi % 12])}</span><div class="fretboard-cells" style="${gridStyle}">${cells.join("")}</div></div>`);
        }
        return `<section class="card guitar-card" aria-label="Guitar fretboard"><div class="card-head"><div><h2>Guitar fretboard</h2><p>Tap a string and fret to play a note. Open strings are in the first column. Frets 1 to ${fretCount} scroll sideways on small screens.</p></div></div>${guitarTuningControls()}<div class="guitar-fretboard"><div class="fretboard-row fretboard-head" style="${rowStyle}"><span class="fretboard-string-label">String</span><div class="fretboard-cells" style="${gridStyle}"><span>Open</span>${Array.from({ length: fretCount }, (_, index) => `<span>${index + 1}</span>`).join("")}</div></div>${rows.join("")}</div></section>`;
      }
      function violinFingerboard(project, options = {}) {
        const targetSet = options.targets instanceof Set ? options.targets : new Set(Array.isArray(options.targets) ? options.targets : []);
        const hitSet = options.hits instanceof Set ? options.hits : new Set(Array.isArray(options.hits) ? options.hits : []);
        const selectedSet = options.selected instanceof Set ? options.selected : new Set(Array.isArray(options.selected) ? options.selected : []);
        const holdSet = options.holdMidis instanceof Set ? options.holdMidis : new Set(Array.isArray(options.holdMidis) ? options.holdMidis : []);
        const pressSet = options.pressMidis instanceof Set ? options.pressMidis : new Set(Array.isArray(options.pressMidis) ? options.pressMidis : []);
        const firstFingers = [0, 1, 1, 2, 2, 3, 3, 4, 4, 4];
        const maxPosition = maxOf((project?.notes || []).map(note => {
          const midi = noteMidi(note.pitch);
          if (midi == null) return 0;
          const offsets = SonoraInstruments.VIOLIN_STRINGS.filter(item => item.open <= midi).map(item => midi - item.open);
          return offsets.length ? Math.min(27, maxOf(offsets, 0)) : 0;
        }), 12);
        const gridStyle = `grid-template-columns:repeat(${maxPosition + 1},minmax(38px,1fr))`;
        const rowStyle = `grid-template-columns:58px minmax(${58 + (maxPosition + 1) * 42}px,1fr)`;
        const rows = SonoraInstruments.VIOLIN_STRINGS.slice().reverse().map(string => {
          const cells = [];
          for (let fret = 0; fret <= maxPosition; fret++) {
            const midi = string.open + fret;
            const recommended = SonoraInstruments.violinNotePosition(midi);
            const onString = recommended && recommended.string === string.name;
            const finger = fret === 0 ? 0 : (fret <= 9 ? firstFingers[fret] : (onString ? recommended.finger : ""));
            const label = fret === 0 ? "open" : (finger === "" ? `position ${fret}` : `finger ${finger}`);
            const classes = [targetSet.has(midi) ? "is-target" : "", hitSet.has(midi) ? "is-hit" : "", selectedSet.has(midi) ? "is-selected" : "", holdSet.has(midi) ? "is-hold" : "", pressSet.has(midi) ? "is-press" : ""].filter(Boolean).join(" ");
            const pitch = pitchFromMidi(midi);
            cells.push(`<button class="guitar-fret violin-fret ${classes}" type="button" data-instrument-midi="${midi}" data-violin-string="${esc(string.name)}" data-violin-position="${fret}" aria-label="${esc(string.name)} string, ${label}, ${esc(pitch)}" title="${esc(string.name)} string · ${label} · ${esc(pitch)}">${fret === 0 ? "○" : (finger === "" ? "·" : finger)}</button>`);
          }
          return `<div class="fretboard-row" style="${rowStyle}"><span class="fretboard-string-label">${esc(string.name)}</span><div class="fretboard-cells" style="${gridStyle}">${cells.join("")}</div></div>`;
        }).join("");
        return `<section class="card violin-card" aria-label="Violin fingerboard"><div class="card-head"><div><h2>Violin fingerboard</h2><p>Tap a string position to play a note. Circles are open strings; numbers are left-hand fingers; dots are higher positions outside the suggested fingering. Scroll sideways for high notes.</p></div></div><div class="guitar-fretboard"><div class="fretboard-row fretboard-head" style="${rowStyle}"><span class="fretboard-string-label">String</span><div class="fretboard-cells" style="${gridStyle}"><span>Open</span>${Array.from({ length: maxPosition }, (_, index) => `<span>${index + 1}</span>`).join("")}</div></div>${rows}</div></section>`;
      }
      function fluteFingeringCard(fingering, options = {}) {
        const active = new Set(Array.isArray(fingering.keys) ? fingering.keys : []);
        const classes = [options.target ? "is-target" : "", options.hit ? "is-hit" : "", options.selected ? "is-selected" : "", options.hold ? "is-hold" : "", options.press ? "is-press" : ""].filter(Boolean).join(" ");
        const keys = SonoraInstruments.FLUTE_KEYS.map(key => `<i class="flute-key ${active.has(key) ? "pressed" : ""}">${esc(key)}</i>`).join("");
        const pitch = fingering.pitch;
        return `<button class="flute-note-card ${classes}" type="button" data-instrument-midi="${fingering.midi}" aria-pressed="${options.selected ? "true" : "false"}" aria-label="${esc(pitch)} flute fingering, ${esc(fingering.label)}"><b>${esc(pitch)}</b><span class="flute-keys">${keys}</span><small>${esc(fingering.label)}</small></button>`;
      }
      function fluteFingeringChart(project, options = {}) {
        const targetSet = options.targets instanceof Set ? options.targets : new Set(Array.isArray(options.targets) ? options.targets : []);
        const hitSet = options.hits instanceof Set ? options.hits : new Set(Array.isArray(options.hits) ? options.hits : []);
        const selectedSet = options.selected instanceof Set ? options.selected : new Set(Array.isArray(options.selected) ? options.selected : []);
        const holdSet = options.holdMidis instanceof Set ? options.holdMidis : new Set(Array.isArray(options.holdMidis) ? options.holdMidis : []);
        const pressSet = options.pressMidis instanceof Set ? options.pressMidis : new Set(Array.isArray(options.pressMidis) ? options.pressMidis : []);
        let midis;
        if (Array.isArray(options.midis) && options.midis.length) {
          midis = [...new Set(options.midis)].sort((a, b) => a - b);
        } else if (options.targets || options.hits) {
          midis = [...new Set([...targetSet, ...hitSet])].filter(midi => midi >= 60 && midi <= 96).sort((a, b) => a - b);
        } else {
          midis = Array.from({ length: 37 }, (_, index) => 60 + index);
        }
        midis = midis.filter(midi => midi >= 60 && midi <= 96);
        if (!midis.length) midis = Array.from({ length: 37 }, (_, index) => 60 + index);
        const cards = midis.map(midi => {
          const fingering = SonoraInstruments.fluteFingering(midi);
          return fingering ? fluteFingeringCard(fingering, { target: targetSet.has(midi), hit: hitSet.has(midi), selected: selectedSet.has(midi), hold: holdSet.has(midi), press: pressSet.has(midi) }) : "";
        }).join("");
        return `<section class="card flute-card" aria-label="Flute fingering chart"><div class="card-head"><div><h2>Flute fingering chart</h2><p>Tap a note to play it. Filled keys are pressed.</p></div></div><div class="flute-legend"><span><b>T</b> thumb</span><span><b>L1–L3</b> left hand</span><span><b>R1–R3</b> right hand</span><span><b>G# / Eb</b> little fingers</span><span><b>C / C#</b> foot keys</span></div><div class="flute-chart-grid">${cards}</div></section>`;
      }
      function instrumentPracticeChart(project, chartOptions = {}) {
        const kind = ["Piano", "Guitar", "Violin", "Flute", "Other"].includes(chartOptions.kind) ? chartOptions.kind : instrumentChartKind(project);
        if (kind === "Guitar") return guitarFretboard(project, chartOptions);
        if (kind === "Violin") return violinFingerboard(project, chartOptions);
        if (kind === "Flute") return fluteFingeringChart(project, chartOptions);
        return pianoKeyboard(project, chartOptions);
      }
      function guitarPracticePanel(project, notes, startMeasure, endMeasure, chartOptions = {}) {
        const chords = buildChordTimeline(project).filter(chord => chord.measure >= startMeasure && chord.measure <= endMeasure);
        const diagrams = guitarChordDiagrams(chords);
        return `<section class="card guitar-card" aria-label="Guitar workspace"><div class="card-head"><div><h2>Guitar workspace</h2><p>TAB for the selected passage, with chord shapes for the same measures.</p></div></div>${guitarTuningControls()}${renderGuitarTab(project, notes, { startMeasure, endMeasure })}<div class="practice-keyboard-slot">${guitarFretboard(project, chartOptions)}</div>${diagrams ? `<div class="guitar-chord-section"><h3>Chord shapes</h3>${diagrams}</div>` : ""}</section>`;
      }
      function guidanceOptions(project, tempo) {
        const notes = project?.notes || [];
        const bpm = Number(tempo) > 0 ? Number(tempo) : (Number(project?.tempo) > 0 ? Number(project.tempo) : 96);
        return { ...guitarOptions(), allNotes: notes, tieMap: SonoraGuidance.analyzeTies(notes), tempo: bpm };
      }
      function stepGuidance(project, step, options = {}) {
        const kind = stepInstrumentKind(project, step);
        const settings = {
          ...guidanceOptions(project, options.tempo),
          handPositions: options.handPositions,
          stepIndex: options.stepIndex,
          chordName: options.chordName,
          hand: options.hand
        };
        return SonoraGuidance.describeStep(kind, step, settings);
      }
      function guidanceSets(info) {
        const midis = new Set(info.items.map(item => item.midi));
        const holdMidis = new Set(info.items.filter(item => item.action === "hold").map(item => item.midi));
        const pressMidis = new Set(info.items.filter(item => item.action !== "hold").map(item => item.midi));
        return { midis, holdMidis, pressMidis };
      }
      function heldOverNotes(project, steps, stepIndex, options = {}) {
        const list = Array.isArray(steps) ? steps : [];
        const index = Number.isInteger(stepIndex) ? stepIndex : -1;
        const step = list[index];
        if (!step || index <= 0 || step.measure == null || step.beat == null) return [];
        const barBeats = beatsInBar(project);
        const stepStart = (Number(step.measure) - 1) * barBeats + Number(step.beat || 0);
        const tieMap = options.tieMap || SonoraGuidance.analyzeTies(options.allNotes || []);
        const currentMidis = new Set((step.midis || []).map(midi => Math.round(Number(midi))));
        const seen = new Set();
        const held = [];
        for (let i = 0; i < index; i++) {
          for (const note of list[i]?.notes || []) {
            const midi = noteMidi(note.pitch);
            if (midi == null) continue;
            const hand = note.hand === "L" ? "L" : "R";
            const key = `${midi}:${hand}`;
            if (currentMidis.has(midi) || seen.has(key)) continue;
            const measure = Number(note.measure || list[i].measure || 1);
            const beat = Number(note.beat ?? list[i].beat ?? 0);
            const start = (measure - 1) * barBeats + beat;
            const tie = note.id != null ? tieMap[note.id] : null;
            const beats = tie && Number(tie.holdBeats) > 0 ? Number(tie.holdBeats) : Number(note.duration || list[i].duration || 1);
            const end = start + beats;
            if (!(start < stepStart - 1e-6 && end > stepStart + 1e-6)) continue;
            let finger = note.finger;
            const pos = options.handPositions?.[i]?.[hand];
            if ((finger === "" || finger == null) && pos) {
              const entry = (pos.fingers || []).find(item => item.midi === midi);
              if (entry) finger = entry.finger;
            }
            seen.add(key);
            held.push({ midi, hand, finger, pitchSymbol: SonoraGuidance.pitchSymbol(note.pitch), remaining: end - stepStart });
          }
        }
        return held;
      }
      function guidanceFingerMap(info) {
        const map = new Map();
        (info?.items || []).forEach(item => {
          const p = item.placement;
          if (p && p.midi != null && Number.isFinite(Number(p.finger))) map.set(Number(p.midi), Number(p.finger));
        });
        return map;
      }
      function diagramActionWords(kind) {
        if (kind === "Guitar") return { press: "Pluck", hold: "Sustain", pressHint: "flashes, then damp the string", holdHint: "stays lit, keep the string ringing" };
        if (kind === "Violin") return { press: "Bow", hold: "Sustain", pressHint: "flashes for a short bow stroke", holdHint: "stays lit, keep the bow moving" };
        if (kind === "Flute") return { press: "Tongue", hold: "Sustain", pressHint: "flashes, tongued short", holdHint: "stays lit, keep blowing" };
        return { press: "Press", hold: "Hold", pressHint: "flashes, then release the key", holdHint: "stays lit, keep the key down" };
      }
      function renderTargetDiagram(project, info, options = {}) {
        const kind = ["Piano", "Guitar", "Violin", "Flute", "Other"].includes(options.kind) ? options.kind : instrumentChartKind(project);
        const items = info.items || [];
        if (!items.length) return "";
        const words = diagramActionWords(kind);
        const legend = `<div class="guide-diagram-legend"><span><i class="diagram-swatch press"></i>${esc(words.press)} — ${esc(words.pressHint)}</span><span><i class="diagram-swatch hold"></i>${esc(words.hold)} — ${esc(words.holdHint)}</span></div>`;
        const stateClass = item => item.action === "hold" ? "hold" : "press";
        if (kind === "Piano" || kind === "Other") {
          const targets = new Map();
          items.forEach(item => {
            const midi = Number(item.midi);
            if (Number.isFinite(midi) && !targets.has(midi)) targets.set(midi, item);
          });
          const heldOver = Array.isArray(options.heldOver) ? options.heldOver : [];
          const diagramTempo = Number(options.tempo) > 0 ? Number(options.tempo) : (Number(project?.tempo) > 0 ? Number(project.tempo) : 96);
          heldOver.forEach(entry => {
            const midi = Number(entry.midi);
            if (Number.isFinite(midi) && !targets.has(midi)) {
              targets.set(midi, { midi, action: "hold", pitchSymbol: entry.pitchSymbol, pitchLabel: entry.pitchSymbol, placement: { finger: entry.finger }, actionText: `Still held from earlier (${entry.hand === "L" ? "left" : "right"} hand) — ${SonoraGuidance.beatsPhrase(entry.remaining, diagramTempo)} more` });
            }
          });
          const midis = [...targets.keys()];
          const minMidi = Math.min(...midis);
          const maxMidi = maxOf(midis, 0);
          let firstMidi = Math.max(21, Math.floor(minMidi / 12) * 12);
          let lastMidi = Math.min(108, Math.floor(maxMidi / 12) * 12 + 11);
          while (lastMidi - firstMidi < 23) {
            if (lastMidi + 12 <= 108) lastMidi += 12;
            else if (firstMidi - 12 >= 21) firstMidi -= 12;
            else break;
          }
          const whitePcs = new Set([0, 2, 4, 5, 7, 9, 11]);
          const whiteWidth = 26;
          const whiteKeys = [];
          for (let midi = firstMidi; midi <= lastMidi; midi++) {
            if (!whitePcs.has(midi % 12)) continue;
            whiteKeys.push({ midi, left: whiteKeys.length * whiteWidth, pitch: pitchFromMidi(midi) });
          }
          const keyHtml = (key, black) => {
            const item = targets.get(key.midi);
            const cls = ["mini-key", black ? "black" : "white", item ? stateClass(item) : ""].filter(Boolean).join(" ");
            const finger = item?.placement?.finger ? `<span class="mini-finger">${esc(item.placement.finger)}</span>` : "";
            const label = item ? `<span class="mini-label">${esc(item.pitchSymbol || item.pitchLabel)}</span>` : "";
            const title = item ? `${item.pitchLabel}: ${item.actionText}` : key.pitch;
            return `<div class="${cls}" style="left:${black ? key.left : key.left + 1}px;width:${black ? 17 : whiteWidth - 2}px" title="${esc(title)}" aria-label="${esc(item ? `${item.pitchLabel}: ${item.action === "hold" ? "hold" : "press"}` : key.pitch)}">${finger}${label}</div>`;
          };
          const blackKeys = [];
          for (let midi = firstMidi; midi <= lastMidi; midi++) {
            if (whitePcs.has(midi % 12)) continue;
            const previousWhite = [...whiteKeys].reverse().find(key => key.midi < midi);
            if (!previousWhite) continue;
            blackKeys.push({ midi, left: previousWhite.left + whiteWidth - 8, pitch: pitchFromMidi(midi) });
          }
          const width = whiteKeys.length * whiteWidth;
          const heldCaption = heldOver.map(entry => `${entry.pitchSymbol}: still held, ${SonoraGuidance.beatsPhrase(entry.remaining, diagramTempo)} more`).join(" · ");
          const caption = [...items.map(item => `${item.pitchLabel}: ${item.action === "hold" ? `${words.hold} ${item.durationText}` : words.press}`), heldCaption].filter(Boolean).join(" · ");
          return `<div class="guide-diagram" aria-label="Key diagram for this step"><div class="guide-diagram-scroll"><div class="mini-keyboard" style="width:${width}px">${whiteKeys.map(key => keyHtml(key, false)).join("")}${blackKeys.map(key => keyHtml(key, true)).join("")}</div></div>${legend}<p class="guide-diagram-caption">${esc(caption)}</p></div>`;
        }
        if (kind === "Guitar") {
          const placements = items.map(item => ({ item, placement: item.placement || {} }));
          const frets = placements.map(entry => Number(entry.placement.fret) || 0);
          const maxFret = maxOf(frets, 3) + 1;
          const colCount = maxFret + 1;
          const cell = 20;
          const left = 34;
          const top = 16;
          const rowGap = 16;
          const width = left + colCount * cell + 16;
          const height = top + 6 * rowGap + 14;
          const lines = [];
          for (let stringNumber = 1; stringNumber <= 6; stringNumber++) {
            const y = top + (stringNumber - 1) * rowGap;
            lines.push(`<text x="4" y="${y + 3}" font-size="8" fill="#6f6a60">${stringNumber}</text>`);
            lines.push(`<line x1="${left}" y1="${y}" x2="${left + colCount * cell}" y2="${y}" stroke="#8a938c" stroke-width="1"/>`);
            for (let fret = 1; fret <= maxFret; fret++) {
              const x = left + fret * cell + cell / 2;
              lines.push(`<line x1="${x}" y1="${top}" x2="${x}" y2="${top + 5 * rowGap}" stroke="#c3c9c3" stroke-width="1"/>`);
            }
          }
          const marks = placements.map(({ item, placement }) => {
            const stringNumber = Math.min(6, Math.max(1, Number(placement.string) || 6));
            const fret = Math.max(0, Math.min(maxFret, Number(placement.fret) || 0));
            const x = left + fret * cell + cell / 2;
            const y = top + (stringNumber - 1) * rowGap;
            const finger = placement.finger ? String(placement.finger) : (fret === 0 ? "○" : "");
            return `<g class="mini-fret-target ${stateClass(item)}"><circle cx="${x}" cy="${y}" r="8"/><text x="${x}" y="${y + 3}" text-anchor="middle">${esc(finger || "•")}</text><title>${esc(item.target)}</title></g>`;
          }).join("");
          const caption = items.map(item => `${item.pitchSymbol}: ${item.target} · ${item.action === "hold" ? `${words.hold} ${item.durationText}` : words.press}`).join(" · ");
          return `<div class="guide-diagram" aria-label="String and fret diagram for this step"><div class="guide-diagram-scroll"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(caption)}"><text x="${left + 2}" y="10" font-size="8" fill="#6f6a60">open</text>${lines.join("")}${marks}</svg></div>${legend}<p class="guide-diagram-caption">${esc(caption)}</p></div>`;
        }
        if (kind === "Violin") {
          const strings = SonoraInstruments.VIOLIN_STRINGS.slice().reverse();
          const placements = items.map(item => ({ item, placement: item.placement || {} }));
          const maxPos = maxOf(placements.map(entry => {
            const string = SonoraInstruments.VIOLIN_STRINGS.find(item => item.name === entry.placement.string);
            return string ? Math.max(0, Number(entry.item.midi) - string.open) : 0;
          }), 3) + 1;
          const cell = 22;
          const left = 26;
          const top = 16;
          const rowGap = 18;
          const width = left + maxPos * cell + 14;
          const height = top + 4 * rowGap + 12;
          const lines = [];
          strings.forEach((string, row) => {
            const y = top + row * rowGap;
            lines.push(`<text x="4" y="${y + 3}" font-size="8" fill="#6f6a60">${esc(string.name)}</text>`);
            lines.push(`<line x1="${left}" y1="${y}" x2="${left + maxPos * cell}" y2="${y}" stroke="#8a938c" stroke-width="1"/>`);
            for (let pos = 0; pos <= maxPos; pos++) {
              const x = left + pos * cell;
              lines.push(`<line x1="${x}" y1="${top - 4}" x2="${x}" y2="${top + 3 * rowGap + 4}" stroke="#d7dbd7" stroke-width="1"/>`);
            }
          });
          const marks = placements.map(({ item, placement }) => {
            const string = SonoraInstruments.VIOLIN_STRINGS.find(entry => entry.name === placement.string) || SonoraInstruments.VIOLIN_STRINGS[0];
            const row = strings.findIndex(entry => entry.name === string.name);
            const pos = Math.max(0, Math.min(maxPos, Number(item.midi) - string.open));
            const x = left + pos * cell;
            const y = top + Math.max(0, row) * rowGap;
            const finger = placement.open ? "0" : String(placement.finger ?? "");
            return `<g class="mini-fret-target ${stateClass(item)}"><circle cx="${x}" cy="${y}" r="8"/><text x="${x}" y="${y + 3}" text-anchor="middle">${esc(finger || "•")}</text><title>${esc(item.target)}</title></g>`;
          }).join("");
          const caption = items.map(item => `${item.pitchSymbol}: ${item.target} · ${item.actionText}`).join(" · ");
          return `<div class="guide-diagram" aria-label="String and finger diagram for this step"><div class="guide-diagram-scroll"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(caption)}"><text x="${left + 1}" y="10" font-size="8" fill="#6f6a60">open → higher positions</text>${lines.join("")}${marks}</svg></div>${legend}<p class="guide-diagram-caption">${esc(caption)}</p></div>`;
        }
        const keys = SonoraInstruments.FLUTE_KEYS;
        const covered = new Set();
        items.forEach(item => (item.placement?.keys || []).forEach(key => covered.add(key)));
        const primary = items[0];
        const keyChips = keys.map(key => {
          const active = covered.has(key);
          const cls = ["guide-key-chip", active ? stateClass(primary) : ""].filter(Boolean).join(" ");
          return `<span class="${cls}"><b>${esc(key)}</b><small>${esc((SonoraGuidance.FLUTE_KEY_LABELS[key] || "").split(" on ")[0])}</small></span>`;
        }).join("");
        const caption = items.map(item => `${item.pitchLabel}: ${item.target} · ${item.fingerText}`).join(" · ");
        return `<div class="guide-diagram" aria-label="Flute key diagram for this step"><div class="guide-diagram-keys">${keyChips}</div>${legend}<p class="guide-diagram-caption">${esc(caption)}</p></div>`;
      }
      function centerGuideDiagrams() {
        $$(".guide-diagram-scroll").forEach(box => {
          if (box.scrollWidth <= box.clientWidth + 2) return;
          const targets = [...box.querySelectorAll(".mini-key.press, .mini-key.hold")];
          if (!targets.length) return;
          const boxRect = box.getBoundingClientRect();
          let left = Infinity, right = -Infinity;
          targets.forEach(target => {
            const rect = target.getBoundingClientRect();
            left = Math.min(left, rect.left);
            right = Math.max(right, rect.right);
          });
          const center = (left + right) / 2 - boxRect.left + box.scrollLeft;
          box.scrollLeft = Math.max(0, center - box.clientWidth / 2);
        });
        $$(".guitar-fretboard").forEach(box => {
          if (box.scrollWidth <= box.clientWidth + 2) return;
          const target = box.querySelector(".is-target");
          if (!target) return;
          const boxRect = box.getBoundingClientRect();
          const rect = target.getBoundingClientRect();
          const center = (rect.left + rect.right) / 2 - boxRect.left + box.scrollLeft;
          box.scrollLeft = Math.max(0, center - box.clientWidth / 2);
        });
      }
      function guidanceTimingLabel(kind) {
        if (kind === "Guitar") return "Pluck or sustain";
        if (kind === "Violin") return "Bow or sustain";
        if (kind === "Flute") return "Tongue or sustain";
        return "Press or hold";
      }
      function guidanceLabels(kind) {
        if (kind === "Guitar") return { target: "String / fret / capo", finger: "Left-hand finger", hand: "Hand position" };
        if (kind === "Violin") return { target: "String / finger / position", finger: "Left-hand finger", hand: "Position" };
        if (kind === "Flute") return { target: "Flute keys", finger: "Keys to cover", hand: "Hands" };
        return { target: "Key", finger: "Finger", hand: "Hand position" };
      }
      function heldOverLabel(kind, entry) {
        if (kind === "Guitar" || kind === "Violin" || kind === "Flute") {
          const info = SonoraInstruments.instrumentNoteInfo(kind, entry.midi, guitarOptions());
          if (!info.label) return "";
          if (kind === "Guitar") return info.fret == null ? "" : `S${info.string} f${info.fret}`;
          if (kind === "Violin") return info.string ? `${info.string} string ${info.finger === 0 ? "open" : `f${info.finger}`}` : "";
          return info.keys.length ? info.label : "";
        }
        return entry.finger ? `${entry.hand === "L" ? "LH" : "RH"} f${entry.finger}` : "";
      }
      function renderGuidanceCard(project, step, options = {}) {
        const kind = stepInstrumentKind(project, step);
        const info = stepGuidance(project, step, options);
        if (!info.items.length) return "";
        const tempoLabel = options.tempo ?? project?.tempo;
        const location = [
          step?.measure != null ? `Measure ${step.measure}` : "",
          step?.beat != null ? `beat ${beatLabel(step.beat)}` : "",
          info.chord ? `${info.items.length}-note chord` : ""
        ].filter(Boolean).join(" · ");
        const beatText = step?.beat != null ? beatLabel(step.beat) : "1";
        const labels = guidanceLabels(kind);
        const rows = info.items.map(item => {
          const move = item.moveText ? `<div><dt>Hand move</dt><dd class="guide-move">${esc(item.moveText)}</dd></div>` : "";
          const tieNote = item.tieState === "start" ? " total across the tie" : (item.tieState === "stop" || item.tieState === "through") ? " remaining in the tie" : "";
          const timing = `<div><dt>Timing</dt><dd>Starts on beat ${esc(beatText)}${step?.measure != null ? ` of measure ${step.measure}` : ""} · lasts ${esc(item.durationText || SonoraGuidance.beatsText(item.beats))}${esc(tieNote)}</dd></div>`;
          const spoken = /(sharp|flat)/.test(item.spokenPitch || "") ? `<span class="guide-spoken">${esc(item.spokenPitch)}</span>` : "";
          return `<div class="guide-note ${esc(item.action)}"><div class="guide-note-head"><span class="guide-index">${item.position}</span><b class="guide-pitch">${esc(item.pitchSymbol || item.pitchLabel)}</b>${spoken}<span class="guide-badge ${esc(item.action)}"><i></i>${esc(item.actionLabel)}</span><span class="guide-duration">${esc(item.durationText || SonoraGuidance.beatsText(item.beats))}</span></div><dl class="guide-lines"><div><dt>${esc(labels.target)}</dt><dd>${esc(SonoraGuidance.stripLabelPrefix(item.target, labels.target))}</dd></div><div><dt>${esc(labels.finger)}</dt><dd>${esc(SonoraGuidance.stripLabelPrefix(item.fingerText, labels.finger))}</dd></div><div><dt>${esc(labels.hand)}</dt><dd>${esc(item.handText)}</dd></div>${move}${timing}<div><dt>${esc(guidanceTimingLabel(kind))}</dt><dd>${esc(item.actionText)}</dd></div></dl></div>`;
        }).join("");
        const chordState = kind === "Flute" ? "flute plays them one at a time" : (info.actionLabel === "ARPEGGIATE" ? "arpeggiated — one after another" : (info.items.every(item => item.action === "hold") ? "held together" : (info.items.every(item => item.action !== "hold") ? "released together" : "note lengths differ — check each release")));
        const chordLine = info.chord ? `<p class="guide-chord">Chord: <b>${esc(info.chordName || options.chordName || info.title)}</b> · ${info.items.length} notes · ${chordState}</p>` : "";
        const heldOver = Array.isArray(options.heldOver) ? options.heldOver : [];
        const tempoForHeld = Number(options.tempo) > 0 ? Number(options.tempo) : (Number(project?.tempo) > 0 ? Number(project.tempo) : 96);
        const heldLine = heldOver.length ? `<p class="guide-held-over"><b>Keep held from earlier:</b> ${heldOver.map(entry => { const label = heldOverLabel(kind, entry); return `${esc(entry.pitchSymbol)}${label ? ` (${esc(label)})` : ""}: ${esc(SonoraGuidance.beatsPhrase(entry.remaining, tempoForHeld))} more`; }).join("; ")}.</p>` : "";
        return `<section class="guide-card ${esc(info.action)}" data-guidance-action="${esc(info.action)}" data-guidance-tempo="${esc(tempoLabel ?? "")}" aria-label="How to play the current step"><div class="guide-head"><span class="eyebrow">${esc(options.heading || "Play this now")}</span><span class="guide-badge ${esc(info.action)}"><i></i>${esc(info.actionLabel)}</span></div>${location ? `<p class="guide-location">${esc(location)}</p>` : ""}<h3 class="guide-title">${esc(info.title)}</h3>${chordLine}<p class="guide-summary">${esc(info.actionText)}</p>${heldLine}${renderTargetDiagram(project, info, { ...options, heldOver, tempo: tempoForHeld, kind })}<div class="guide-notes">${rows}</div></section>`;
      }
      function renderNextUp(project, steps, currentIndex, options = {}) {
        const kind = instrumentChartKind(project);
        const tempo = Number(options.tempo) > 0 ? Number(options.tempo) : (Number(project?.tempo) > 0 ? Number(project.tempo) : 96);
        const items = SonoraGuidance.nextUp(kind, steps, currentIndex, { ...guidanceOptions(project, tempo), handPositions: options.handPositions, count: options.count || 6, instrumentForStep: step => stepInstrumentKind(project, step) });
        if (!items.length) return "";
        return `<div class="next-up" aria-label="Next up"><div class="next-up-head"><span class="eyebrow">Next up</span><span>In playing order · current step first · ${esc(tempo)} BPM</span></div><ol class="next-up-strip">${items.map(item => `<li class="next-up-item ${item.current ? "is-current" : "is-future"} ${esc(item.action)}" style="--fade:${item.opacity}" data-next-up="${item.number}" data-current="${item.current ? "true" : "false"}"><span class="next-up-number">${item.current ? "Now" : `#${item.number}`}</span><b>${esc(item.label)}</b><small class="next-up-detail">${esc(item.detail || item.hint)}</small>${item.moveText ? `<em class="next-up-move">${esc(item.moveText)}</em>` : ""}<span class="next-up-action">${esc(item.actionLabel)}</span></li>`).join("")}</ol></div>`;
      }
      function practiceFocusIndex(steps, focusId) {
        if (!focusId) return 0;
        const found = steps.findIndex(step => step.notes.some(note => note.id === focusId));
        return found >= 0 ? found : 0;
      }
      function renderPracticeScore(project, notes, currentStep, range = null) {
        const bounds = range || practiceRange(project);
        const startMeasure = bounds.startMeasure;
        const endMeasure = bounds.endMeasure;
        const passage = (Array.isArray(notes) ? notes : []).filter(note => note.measure >= startMeasure && note.measure <= endMeasure);
        const orderMap = SonoraGuidance.orderNumbers(passage);
        const currentIds = new Set(currentStep ? (currentStep.notes || []).map(note => note.id) : []);
        const notesByMeasure = new Map();
        for (const note of passage) {
          if (!notesByMeasure.has(note.measure)) notesByMeasure.set(note.measure, []);
          notesByMeasure.get(note.measure).push(note);
        }
        const restsByMeasure = new Map();
        for (const rest of project.rests || []) {
          if (rest.measure < startMeasure || rest.measure > endMeasure) continue;
          if (!restsByMeasure.has(rest.measure)) restsByMeasure.set(rest.measure, []);
          restsByMeasure.get(rest.measure).push(rest);
        }
        const cards = [];
        for (let measure = startMeasure; measure <= endMeasure; measure++) {
          const measureNotes = notesByMeasure.get(measure) || [];
          const measureRests = restsByMeasure.get(measure) || [];
          if (!measureNotes.length && !measureRests.length) continue;
          cards.push(SonoraNotation.renderMeasure(project, measure, measureNotes, measureRests, state.noteNamesVisible, {
            showFingering: state.showFingering !== false,
            showDynamics: false,
            showArticulations: state.showArticulations !== false,
            selectedIds: currentIds,
            currentIds,
            orderNumbers: orderMap,
            mutedParts: new Set()
          }));
        }
        if (!cards.length) return "";
        return `<section class="practice-score" aria-label="Practice score with note order"><div class="practice-score-head"><span class="eyebrow">Score · measures ${startMeasure}–${endMeasure}</span><span>Numbers show the order in this passage. The highlighted note is the current step.</span></div><div class="measure-grid">${cards.join("")}</div></section>`;
      }
      function stepWaitText(project, step) {
        const notes = step?.notes || [];
        if (notes.some(note => note.grace)) return "Play this grace note very quickly before the next note. Sonora will wait for you.";
        const ties = SonoraGuidance.analyzeTies(project?.notes || []);
        if (notes.some(note => ties[note.id] && ties[note.id].toNext)) return "Play this note once and hold it through the tie. Sonora will wait for you.";
        return "Play this note. Sonora will wait for you.";
      }
      function renderStudioGuide(project) {
        const notes = SonoraParts.audibleNotes(project, sortedNotes(project));
        const steps = SonoraPractice.groupCoachSteps(notes, "both");
        if (!steps.length) return "";
        let index = 0;
        if (state.selectedNoteIds && state.selectedNoteIds.size) {
          const found = steps.findIndex(step => step.notes.some(note => state.selectedNoteIds.has(note.id)));
          if (found >= 0) index = found;
        }
        const handPositions = SonoraGuidance.analyzeHandPositions(steps);
        const tempo = Number(project.tempo) > 0 ? Number(project.tempo) : 96;
        const options = { tempo, handPositions, stepIndex: index, heldOver: heldOverNotes(project, steps, index, { allNotes: notes, handPositions }) };
        return `<section class="card studio-guide" aria-label="Note guide"><div class="card-head"><div><h2>Note guide</h2><p>Follows the note you select on the score or in the note list. Press Play to hear it.</p></div><span class="note-count">Step ${index + 1} of ${steps.length}</span></div><div class="practice-focus">${renderGuidanceCard(project, steps[index], { heading: `Step ${index + 1} of ${steps.length}`, ...options })}${renderNextUp(project, steps, index, { tempo, handPositions })}</div></section>`;
      }
      function practiceHandControl(project, hand) {
        if (project?.instrument !== "Piano") return "";
        return `<label>Hands<select id="practice-hand"><option value="both" ${hand === "both" ? "selected" : ""}>Both hands</option><option value="R" ${hand === "R" ? "selected" : ""}>Right hand</option><option value="L" ${hand === "L" ? "selected" : ""}>Left hand</option></select></label>`;
      }
      function coachInputHint(project, kindOverride) {
        const kind = kindOverride || instrumentChartKind(project);
        const keys = "computer keys: <b>Z X C V B N M</b> = C4–B4 and <b>Q W E R T Y U</b> = C5–B5.";
        if (kind === "Guitar") return `<p class="coach-input-hint">Tap a highlighted fret on the guitar, use a MIDI keyboard, or press ${keys} The highlighted positions are the targets.</p>`;
        if (kind === "Violin") return `<p class="coach-input-hint">Tap a highlighted violin position, use a MIDI keyboard, or press ${keys} The highlighted positions are the targets.</p>`;
        if (kind === "Flute") return `<p class="coach-input-hint">Tap a highlighted flute note card, use a MIDI keyboard, or press ${keys} The highlighted card shows the target fingering.</p>`;
        return `<p class="coach-input-hint">Play an on-screen key, a MIDI keyboard, or ${keys} The highlighted key is the target.</p>`;
      }
      function chordQuestionHint(project) {
        const kind = instrumentChartKind(project);
        if (kind === "Guitar") return `<p class="chord-question-hint">Tap all notes of this chord on the guitar fretboard. Any string position or octave is correct.</p>`;
        if (kind === "Violin") return `<p class="chord-question-hint">Tap all chord tones on the violin fingerboard. Any string or octave is correct; when chord tones share a string, arpeggiate them.</p>`;
        if (kind === "Flute") return `<p class="chord-question-hint">The flute plays one note at a time. Tap all chord tones on the flute fingering chart, lowest to highest; any octave is correct.</p>`;
        return `<p class="chord-question-hint">Tap all notes of this chord on the keyboard. Any octave is correct.</p>`;
      }
      function chordVoicingMidis(chord) {
        if (!chord) return new Set();
        const intervals = Array.isArray(chord.intervals) && chord.intervals.length ? chord.intervals : [0, 4, 7];
        const root = Number(chord.root) || 0;
        const midis = new Set();
        for (const base of [48, 60]) {
          for (const interval of intervals) {
            const midi = base + root + Number(interval);
            if (midi >= 21 && midi <= 108) midis.add(midi);
          }
        }
        return midis;
      }
      function playbackPartOptions(project, selected) {
        const parts = Array.isArray(project?.parts) && project.parts.length ? project.parts : SonoraParts.ensureProjectParts(project);
        const options = [`<option value="all" ${selected === "all" ? "selected" : ""}>All parts</option>`];
        for (const part of parts) options.push(`<option value="${esc(part.id)}" ${selected === part.id ? "selected" : ""}>${esc(part.name || part.id)}</option>`);
        return options.join("");
      }
      function pianoKeyboard(project, options = {}) {
        const firstMidi = Number.isInteger(options.firstMidi) ? options.firstMidi : 21;
        const lastMidi = Number.isInteger(options.lastMidi) ? options.lastMidi : 108;
        const whitePitchClasses = new Set([0, 2, 4, 5, 7, 9, 11]);
        const keyboard = [];
        let whiteIndex = 0;

        for (let midi = firstMidi; midi <= lastMidi; midi++) {
          const pitchClass = midi % 12;
          if (whitePitchClasses.has(pitchClass)) {
            const pitch = `${NOTE_NAMES[pitchClass]}${Math.floor(midi / 12) - 1}`;
            keyboard.push({
              midi,
              pitch,
              kind: "white",
              left: whiteIndex * 42,
              index: whiteIndex,
            });
            whiteIndex++;
          }
        }

        const whiteKeys = keyboard.filter(key => key.kind === "white");
        const blackKeys = [];
        for (let midi = firstMidi; midi <= lastMidi; midi++) {
          if (whitePitchClasses.has(midi % 12)) continue;
          const pitch = `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
          const nextWhite = whiteKeys.find(key => key.midi > midi);
          const previousWhite = [...whiteKeys].reverse().find(key => key.midi < midi);
          if (!nextWhite || !previousWhite) continue;
          const left = previousWhite.left + 29;
          blackKeys.push({
            midi,
            pitch,
            kind: "black",
            left,
            whiteIndex: previousWhite.index,
          });
        }

        const byMidi = new Map(
          (project?.notes || []).map(note => [noteMidi(note.pitch), note])
        );
        const toSet = value => value instanceof Set ? value : new Set(Array.isArray(value) ? value : []);
        const targetMidis = toSet(options.coachTargets || options.targets);
        const hitMidis = toSet(options.coachHits || options.hits);
        const selectedMidis = toSet(options.selectedMidis);
        const holdMidis = toSet(options.holdMidis);
        const pressMidis = toSet(options.pressMidis);
        const chordMidis = toSet(options.chordMidis);
        const extraClass = key => [
          targetMidis.has(key.midi) ? "coach-target" : "",
          hitMidis.has(key.midi) ? "coach-hit" : "",
          selectedMidis.has(key.midi) ? "chord-selected" : "",
          holdMidis.has(key.midi) ? "key-hold" : "",
          pressMidis.has(key.midi) ? "key-press" : "",
          chordMidis.has(key.midi) ? "chord-tone" : ""
        ].filter(Boolean).join(" ");
        const fit = Boolean(options.fit);
        const whiteCount = whiteKeys.length || 1;
        const whiteUnit = 100 / whiteCount;
        const stepFingers = options.fingerByMidi instanceof Map ? options.fingerByMidi : null;
        const fingerFor = (key, note) => stepFingers && stepFingers.has(key.midi) ? stepFingers.get(key.midi) : note?.finger;
        const whiteStyle = key => fit ? `left:${(key.index * whiteUnit).toFixed(4)}%;width:${whiteUnit.toFixed(4)}%` : `left:${key.left}px`;
        const blackStyle = key => fit ? `left:${((key.whiteIndex + 1 - 0.333) * whiteUnit).toFixed(4)}%;width:${(whiteUnit * 0.667).toFixed(4)}%` : `left:${key.left}px`;
        const whiteHtml = whiteKeys.map(key => {
          const note = byMidi.get(key.midi);
          const finger = fingerFor(key, note);
          const handClass = note?.hand === "L" ? "left-hand" : note?.hand === "R" ? "right-hand" : "";
          return `<button type="button" class="piano-key piano-white ${handClass} ${extraClass(key)}" data-piano-midi="${key.midi}" data-piano-pitch="${esc(key.pitch)}" style="${whiteStyle(key)}" aria-label="${esc(key.pitch)}">${esc(key.pitch)}${finger ? `<span class="key-finger">${esc(finger)}</span>` : ""}</button>`;
        }).join("");
        const blackHtml = blackKeys.map(key => {
          const note = byMidi.get(key.midi);
          const finger = fingerFor(key, note);
          const handClass = note?.hand === "L" ? "left-hand" : note?.hand === "R" ? "right-hand" : "";
          return `<button type="button" class="piano-key piano-black ${handClass} ${extraClass(key)}" data-piano-midi="${key.midi}" data-piano-pitch="${esc(key.pitch)}" style="${blackStyle(key)}" aria-label="${esc(key.pitch)}">${esc(key.pitch)}${finger ? `<span class="key-finger">${esc(finger)}</span>` : ""}</button>`;
        }).join("");
        const grand = firstMidi <= 21 && lastMidi >= 108;
        const nowText = options.nowText || "Press Play to see the keys to press.";
        const nowId = options.nowId || "piano-now";
        return `<section class="card piano-card" aria-label="Interactive piano keyboard"><div class="card-head"><div><h2>${grand ? "Grand piano · 7 octaves" : "Piano keyboard"}</h2><p>${grand ? (fit ? "88 keys, A0 to C8. All keys visible. Keys light up with playback." : "88 keys, A0 to C8. Scroll sideways. Keys light up with playback.") : "Active notes, hand colours and suggested fingers."}</p></div><div class="card-head-actions"><button class="button" type="button" data-action="toggle-chord-keys" aria-pressed="${state.showChordKeys}">Chord keys</button><button class="button" type="button" data-action="toggle-piano-animation" aria-pressed="${state.animatePiano}">Animate keys</button></div></div><p class="piano-now" id="${esc(nowId)}" data-idle="${esc(nowText)}">${esc(nowText)}</p><div class="piano-keyboard-scroll"><div class="piano-keyboard${fit ? " is-fit" : ""}" style="width:${fit ? "100%" : `${whiteIndex * 42}px`}">${whiteHtml}${blackHtml}</div></div><div class="piano-legend"><span><i class="legend-right"></i>Right hand</span><span><i class="legend-left"></i>Left hand</span><span><i class="legend-hold"></i>Hold — stays lit</span><span><i class="legend-press"></i>Press — flashes</span><span><i class="legend-chord"></i>Chord keys</span></div></section>`;
      }

      function renderPracticeLegacy(project) {
        if (!project) return `${commonHead("Practice", "Choose a score to begin practicing.")}<div class="card library-empty">There isn’t a score selected yet.<div class="practice-empty-actions"><button class="button primary" type="button" data-action="new-project">＋ Create a score</button><button class="button" type="button" data-view="library">Choose from My scores</button></div></div>`;
        const maxMeasure = measureCeiling(project, 1);
        const startMeasure = Math.min(maxMeasure, Math.max(1, Number(state.practiceStart) || 1));
        const endMeasure = Math.min(maxMeasure, Math.max(startMeasure, Number(state.practiceEnd) || maxMeasure));
        const hand = ["both", "R", "L"].includes(state.practiceHand) ? state.practiceHand : "both";
        const notes = sortedNotes(project).filter(note => note.measure >= startMeasure && note.measure <= endMeasure && (hand === "both" || note.hand === hand));

        const pageCount = Math.max(1, Math.ceil(notes.length / NOTES_PER_PAGE));
        state.notePage = Math.min(Math.max(0, state.notePage || 0), pageCount - 1);
        const start = state.notePage * NOTES_PER_PAGE;
        const visibleNotes = notes.slice(start, start + NOTES_PER_PAGE);
        const pageControls = pageCount > 1 ? `<div class="notes-actions"><button class="button" type="button" data-action="note-page" data-direction="previous" ${state.notePage === 0 ? "disabled" : ""}>Previous notes</button><span>Notes ${start + 1}–${Math.min(notes.length, start + NOTES_PER_PAGE)} of ${notes.length}</span><button class="button" type="button" data-action="note-page" data-direction="next" ${state.notePage >= pageCount - 1 ? "disabled" : ""}>Next notes</button></div>` : "";
        const rows = visibleNotes.map(note => {
          const summary = SonoraNotation.articulationSummary(note);
          const family = SonoraNotation.durationFamily(note.duration);
          return `<button class="practice-note" type="button" data-action="preview-note" data-note-id="${esc(note.id)}" data-practice-note="${esc(note.id)}" aria-label="Hear ${esc(note.pitch)}, measure ${note.measure}, beat ${note.beat + 1}"><span>m. ${note.measure}</span><b>${esc(note.pitch)}</b><span>Beat ${beatLabel(note.beat)} · ${family.label}</span><small>${note.dynamic || "mf"}${instrumentNoteDetail(project, note)}</small>${summary ? `<em class="practice-how">${esc(summary)}</em>` : ""}</button>`;
        }).join("");
        const speed = [0.5, 0.75, 1].includes(Number(state.practiceSpeed)) ? Number(state.practiceSpeed) : 1;
        return `${commonHead("Practice room", `${esc(project.title)} · ${esc(project.instrument)} · ${project.tempo} BPM`, `<button class="button primary" type="button" data-action="${state.playing ? "stop" : "play"}">${state.playing ? "■ Stop" : "▶ Play section"}</button>`)}<div class="practice-layout"><section class="card"><div class="card-head"><div><h2>Practice section</h2><p>Choose a passage and tap any note to hear it.</p></div><span class="note-count">${notes.length} note${notes.length === 1 ? "" : "s"}</span></div><div class="practice-progress" role="progressbar" aria-label="Practice playback progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span id="practice-progress"></span></div><div class="practice-controls"><label>From measure<input id="practice-start" type="number" min="1" value="${startMeasure}"></label><label>To measure<input id="practice-end" type="number" min="1" value="${endMeasure}"></label>${practiceHandControl(project, hand)}<label>Practice speed<select id="practice-speed"><option value="0.5" ${speed === 0.5 ? "selected" : ""}>Slow · 0.5×</option><option value="0.75" ${speed === 0.75 ? "selected" : ""}>Steady · 0.75×</option><option value="1" ${speed === 1 ? "selected" : ""}>Score tempo · 1×</option></select></label><label class="practice-loop"><input id="practice-loop" type="checkbox" ${state.practiceLoop ? "checked" : ""}> Repeat this section</label></div>${guitarMode(project) ? guitarPracticePanel(project, notes, startMeasure, endMeasure) : `<div class="practice-keyboard-slot">${instrumentPracticeChart(project, { selectedMidis: new Set(notes.map(note => noteMidi(note.pitch)).filter(midi => midi != null)) })}</div>`}<div class="practice-notes">${rows || `<div class="empty-notes">${project.notes.length ? "No notes in this section for the selected hand. Try Both hands or another measure range." : "Add notes in Studio to start practicing."}</div>`}</div>${pageControls}</section><aside class="card practice-tip"><h2>Make it your practice</h2><p>Start slowly with one hand, then widen the measure range and try both hands. Turn on repeat to loop the selected passage. Tap a note in the list to hear that pitch on its own.</p><p style="margin-top:10px">Playback uses bundled ${esc(project.playbackSound)} instrument samples, with synthesized tones as a fallback.</p><div class="practice-empty-actions"><button class="button" type="button" data-action="open-studio">Edit this score</button></div></aside></div>`;
      }
      function practiceRange(project) {
        const maxMeasure = Math.max(1, Number(project.measureCount) || 1, ...project.notes.map(note => Number(note.measure) || 1), ...(project.rests || []).map(rest => Number(rest.measure) || 1));
        const startMeasure = Math.min(maxMeasure, Math.max(1, Number(state.practiceStart) || 1));
        const endMeasure = Math.min(maxMeasure, Math.max(startMeasure, Number(state.practiceEnd) || maxMeasure));
        const hand = project.instrument === "Piano" && ["both", "R", "L"].includes(state.practiceHand) ? state.practiceHand : "both";
        return { maxMeasure, startMeasure, endMeasure, hand };
      }
      function practiceLoopStrip(project) {
        const { maxMeasure, startMeasure, endMeasure } = practiceRange(project);
        const tempoValue = state.practiceTempo == null ? "" : state.practiceTempo;
        const effective = SonoraPractice.effectiveTempo(project.tempo, state.practiceTempo, 1);
        const part = state.playbackPart || "all";
        const checkpoint = state.checkpoints?.[project.id];
        const checkpointHtml = checkpoint ? `<div class="checkpoint-row"><span class="checkpoint-label">Checkpoint: measure ${checkpoint.measure} · beat ${Math.floor(Number(checkpoint.beat) || 0) + 1}</span><button class="button" type="button" data-action="resume-checkpoint">Resume from checkpoint</button></div>` : "";
        const summary = state.practiceLoop ? `Looping measures ${startMeasure}–${endMeasure} · ${effective} BPM` : `Plays from measure ${startMeasure} to the end · ${effective} BPM`;
        return `<div class="loop-strip" aria-label="Loop and metronome controls"><span class="loop-label">Play range</span><label>From<input id="practice-start" type="number" min="1" max="${maxMeasure}" value="${startMeasure}"></label><label>To<input id="practice-end" type="number" min="1" max="${maxMeasure}" value="${endMeasure}"></label><label>Part<select id="playback-part">${playbackPartOptions(project, part)}</select></label><label class="practice-loop"><input id="practice-loop" type="checkbox" ${state.practiceLoop ? "checked" : ""}> Loop</label><label class="practice-loop"><input id="practice-metronome" type="checkbox" ${state.practiceMetronome ? "checked" : ""}> Metronome</label><label class="practice-loop"><input id="practice-count-in" type="checkbox" ${state.practiceCountIn ? "checked" : ""}> Count-in</label><label>Tempo<input id="practice-tempo" type="number" min="20" max="300" placeholder="${project.tempo}" value="${tempoValue}"></label><span class="loop-summary">${summary}</span>${checkpointHtml}</div>`;
      }
      function renderStudioPiano(project, timeline, maxMeasure) {
        const selectedNote = (project.notes || []).find(note => state.selectedNoteIds?.has(note.id));
        const checkpoint = state.checkpoints?.[project.id];
        const focusMeasure = Math.min(maxMeasure || 1, Math.max(1, selectedNote?.measure || checkpoint?.measure || state.practiceStart || 1));
        const focusBeat = selectedNote ? (Number(selectedNote.beat) || 0) : 0;
        const chord = state.showChordKeys ? chordAt(timeline, focusMeasure, focusBeat) : null;
        const selectedMidis = new Set();
        for (const note of project.notes || []) {
          if (state.selectedNoteIds?.has(note.id) || (selectedNote && note.measure === selectedNote.measure && Math.abs((Number(note.beat) || 0) - (Number(selectedNote.beat) || 0)) < 1e-4)) {
            const midi = noteMidi(note.pitch);
            if (midi != null) selectedMidis.add(midi);
          }
        }
        const nowText = chord ? `Chord: ${chord.name} · keys in blue` : "Press Play to see the keys to press.";
        return pianoKeyboard(project, {
          selectedMidis,
          chordMidis: chordVoicingMidis(chord),
          chordName: chord?.name || "",
          nowText,
          nowId: "piano-now",
          fit: true
        });
      }
      function renderPracticePlan(project) {
        const plan = SonoraPlan.buildPracticePlan(project, state.practiceHistory);
        const items = plan.items.map(item => {
          const score = item.accuracy == null ? "Start here" : `${item.accuracy}% accuracy`;
          return `<button class="plan-item" type="button" data-action="plan-practice" data-start="${item.startMeasure}" data-end="${item.endMeasure}"><span class="plan-range">${esc(item.label)}</span><b>${score}</b><small>${esc(item.reason)}</small><em>${item.notes} note${item.notes === 1 ? "" : "s"} · start Guided Coach</em></button>`;
        }).join("");
        const sync = state.cloud.user ? "Runs sync with your account" : "Runs sync when you sign in";
        return `<section class="card plan-card" aria-label="Adaptive practice plan"><div class="card-head"><div><h2>Adaptive practice plan</h2><p>${esc(plan.summary)}</p></div><span class="note-count">${plan.hasHistory ? "From your practice results" : "New plan"}</span></div><div class="plan-list">${items}</div><p class="plan-sync">${sync}. Weak measures come from Guided Coach runs.</p></section>`;
      }
      function renderPracticeProgress(project) {
        const best = projectBestAccuracy(project.id);
        const recent = SonoraPlan.progressRecords(project, state.practiceHistory).slice(0, 5);
        return `<section class="card progress-card"><div class="card-head"><div><h2>Practice progress</h2><p>${state.cloud.user ? "Synced with your account" : "Saved on this device · syncs when you sign in"}</p></div>${best != null ? `<span class="note-count">Best ${best}%</span>` : ""}</div><div class="progress-list">${recent.length ? recent.map(item => `<div class="progress-row"><div><b>${esc(item.projectTitle || "Score")}</b><span>${item.kind === "coach" ? `Guided coach · ${Number(item.cleanNotes) || 0}/${Number(item.totalNotes) || 0} first-try notes${item.timingAccuracy != null ? ` · mic timing ${Math.round(Number(item.timingAccuracy))}%` : ""}` : `Chord trainer · ${Number(item.correct) || 0}/${Number(item.totalQuestions) || 0} correct`}</span></div><strong>${Math.round(Number(item.accuracy) || 0)}%</strong></div>`).join("") : `<div class="empty-notes">Finish a coach run or chord round to see progress here.</div>`}</div></section>`;
      }
      function renderPractice(project) {
        if (!project) return `${commonHead("Practice", "Choose a score to begin practicing.")}<div class="card library-empty">There isn’t a score selected yet.<div class="practice-empty-actions"><button class="button primary" type="button" data-action="new-project">＋ Create a score</button><button class="button" type="button" data-view="library">Choose from My scores</button></div></div>`;
        const tool = ["section", "coach", "chords"].includes(state.practiceTool) ? state.practiceTool : "section";
        state.practiceTool = tool;
        const tabs = [["section", "Practice section"], ["coach", "Guided coach"], ["chords", "Chord trainer"]];
        const sectionSessionActive = Boolean((state.playing && state.playback?.context !== "song") || state.playbackPaused);
        const actions = tool === "section" ? `<button class="button primary" type="button" data-action="${sectionSessionActive ? "stop" : "play"}">${sectionSessionActive ? "■ Stop" : "▶ Play section"}</button><button class="button" type="button" data-action="${state.playbackPaused ? "resume" : "pause"}" id="practice-pause" aria-label="${state.playbackPaused ? "Resume playback" : "Pause playback"}" ${sectionSessionActive ? "" : "hidden"}>${state.playbackPaused ? "Resume" : "Pause"}</button>` : "";
        const tabHtml = `<div class="practice-tabs" role="tablist" aria-label="Practice tools">${tabs.map(([value, label]) => `<button class="practice-tab ${tool === value ? "active" : ""}" type="button" role="tab" aria-selected="${tool === value}" data-action="practice-tool" data-tool="${value}">${label}</button>`).join("")}</div>`;
        const panel = tool === "coach" ? renderCoachPanel(project) : tool === "chords" ? renderChordTrainer(project) : renderSectionPanel(project);
        return `${commonHead("Practice room", `${esc(project.title)} · ${esc(project.instrument)} · ${project.tempo} BPM`, actions)}${tabHtml}${renderPracticePlan(project)}${panel}`;
      }
      function renderSectionPanel(project) {
        const { startMeasure, endMeasure, hand } = practiceRange(project);
        const notes = SonoraParts.audibleNotes(project, sortedNotes(project)).filter(note => note.measure >= startMeasure && note.measure <= endMeasure && (hand === "both" || note.hand === hand));
        const pageCount = Math.max(1, Math.ceil(notes.length / NOTES_PER_PAGE));
        state.notePage = Math.min(Math.max(0, state.notePage || 0), pageCount - 1);
        const start = state.notePage * NOTES_PER_PAGE;
        const visibleNotes = notes.slice(start, start + NOTES_PER_PAGE);
        const pageControls = pageCount > 1 ? `<div class="notes-actions"><button class="button" type="button" data-action="note-page" data-direction="previous" ${state.notePage === 0 ? "disabled" : ""}>Previous notes</button><span>Notes ${start + 1}–${Math.min(notes.length, start + NOTES_PER_PAGE)} of ${notes.length}</span><button class="button" type="button" data-action="note-page" data-direction="next" ${state.notePage >= pageCount - 1 ? "disabled" : ""}>Next notes</button></div>` : "";
        const rows = visibleNotes.map(note => {
          const summary = SonoraNotation.articulationSummary(note);
          const family = SonoraNotation.durationFamily(note.duration);
          return `<button class="practice-note" type="button" data-action="preview-note" data-note-id="${esc(note.id)}" data-practice-note="${esc(note.id)}" aria-label="Hear ${esc(note.pitch)}, measure ${note.measure}, beat ${note.beat + 1}"><span>m. ${note.measure}</span><b>${esc(note.pitch)}</b><span>Beat ${beatLabel(note.beat)} · ${family.label}</span><small>${note.dynamic || "mf"}${instrumentNoteDetail(project, note)}</small>${summary ? `<em class="practice-how">${esc(summary)}</em>` : ""}</button>`;
        }).join("");
        const speed = [0.5, 0.75, 1, 1.25].includes(Number(state.practiceSpeed)) ? Number(state.practiceSpeed) : 1;
        const effective = SonoraPractice.effectiveTempo(project.tempo, state.practiceTempo, speed);
        const tempoValue = state.practiceTempo == null ? "" : state.practiceTempo;
        const steps = SonoraPractice.groupCoachSteps(notes, hand);
        const focusIndex = practiceFocusIndex(steps, state.practiceFocusId);
        const currentStep = steps[focusIndex] || null;
        const handPositions = SonoraGuidance.analyzeHandPositions(steps);
        const heldOver = currentStep ? heldOverNotes(project, steps, focusIndex, { allNotes: notes, handPositions }) : [];
        const guideOptions = currentStep ? { tempo: effective, handPositions, stepIndex: focusIndex, heldOver } : null;
        const currentInfo = currentStep ? stepGuidance(project, currentStep, guideOptions) : null;
        const chartSets = currentInfo ? guidanceSets(currentInfo) : { midis: new Set(), holdMidis: new Set(), pressMidis: new Set() };
        const chartHoldMidis = new Set([...chartSets.holdMidis, ...heldOver.map(entry => entry.midi).filter(midi => !chartSets.pressMidis.has(midi))]);
        const chartOptions = { targets: chartSets.midis, holdMidis: chartHoldMidis, pressMidis: chartSets.pressMidis, fingerByMidi: guidanceFingerMap(currentInfo) };
        const chartKind = currentStep ? stepInstrumentKind(project, currentStep) : instrumentChartKind(project);
        const guide = currentStep ? `<div class="practice-focus">${renderGuidanceCard(project, currentStep, { heading: `Step ${focusIndex + 1} of ${steps.length}`, ...guideOptions })}${renderNextUp(project, steps, focusIndex, { tempo: effective, handPositions })}${renderPracticeScore(project, notes, currentStep)}</div>` : "";
        return `<div class="practice-layout"><section class="card"><div class="card-head"><div><h2>Practice section</h2><p>Loop a passage with count-in and a metronome. Tap any note to hear it.</p></div><span class="note-count">${notes.length} note${notes.length === 1 ? "" : "s"}</span></div><div class="practice-progress" role="progressbar" aria-label="Practice playback progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span id="practice-progress"></span></div><div class="practice-controls"><label>From measure<input id="practice-start" type="number" min="1" value="${startMeasure}"></label><label>To measure<input id="practice-end" type="number" min="1" value="${endMeasure}"></label>${practiceHandControl(project, hand)}<label>Practice speed<select id="practice-speed"><option value="0.5" ${speed === 0.5 ? "selected" : ""}>Slow · 0.5×</option><option value="0.75" ${speed === 0.75 ? "selected" : ""}>Steady · 0.75×</option><option value="1" ${speed === 1 ? "selected" : ""}>Score tempo · 1×</option><option value="1.25" ${speed === 1.25 ? "selected" : ""}>Quick · 1.25×</option></select></label><label>Tempo override<input id="practice-tempo" type="number" min="20" max="300" placeholder="${project.tempo}" value="${tempoValue}"></label><label class="practice-loop"><input id="practice-metronome" type="checkbox" ${state.practiceMetronome ? "checked" : ""}> Metronome</label><label class="practice-loop"><input id="practice-count-in" type="checkbox" ${state.practiceCountIn ? "checked" : ""}> 1-bar count-in</label><label class="practice-loop"><input id="practice-loop" type="checkbox" ${state.practiceLoop ? "checked" : ""}> Repeat this section</label></div><p class="practice-tempo-note" id="practice-tempo-note">Measures ${startMeasure}–${endMeasure} at ${effective} BPM · ${state.practiceLoop ? "looping" : "single pass"} · <span id="practice-live-status">${state.playbackPaused ? "Paused" : state.playing && state.playback?.context !== "song" ? "Playing" : "Ready"}</span></p>${guide}${chartKind === "Guitar" && guitarMode(project) ? guitarPracticePanel(project, notes, startMeasure, endMeasure, chartOptions) : `<div class="practice-keyboard-slot">${instrumentPracticeChart(project, { ...chartOptions, firstMidi: 21, lastMidi: 108, kind: chartKind })}</div>`}<div class="practice-notes">${rows || `<div class="empty-notes">${project.notes.length ? "No notes in this section for the selected hand. Try Both hands or another measure range." : "Add notes in Studio to start practicing."}</div>`}</div>${pageControls}</section><aside class="practice-side"><section class="card practice-tip"><h2>Make it your practice</h2><p>Start slowly with one hand, then widen the measure range and try both hands. Turn on repeat to loop the selected passage. Use count-in before the loop starts and a metronome click on every beat.</p><p style="margin-top:10px">Playback uses bundled ${esc(project.playbackSound)} instrument samples, with synthesized tones as a fallback.</p><div class="practice-empty-actions"><button class="button" type="button" data-action="open-studio">Edit this score</button></div></section>${renderPracticeProgress(project)}</aside></div>`;
      }
      function renderCoachPanel(project) {
        const { maxMeasure, startMeasure, endMeasure, hand } = practiceRange(project);
        const session = state.coach && state.coach.projectId === project.id ? state.coach : null;
        const stepCount = session ? session.steps.length : SonoraPractice.groupCoachSteps(project.notes.filter(note => note.measure >= startMeasure && note.measure <= endMeasure && (hand === "both" || note.hand === hand)), hand).length;
        let stage = "";
        if (session) {
          if (session.finished) {
            const summary = SonoraPractice.coachSummary(session);
            const emptyMessage = state.coachFeedback?.kind === "error" ? `<p class="coach-feedback error">${esc(state.coachFeedback.message)}</p>` : "";
            const micTiming = SonoraMic.timingSummary(state.coachTiming);
            const timingHtml = micTiming.count ? `<span><b>${micTiming.accuracy}%</b>mic timing · ${esc(micTiming.grade)}</span>` : "";
            stage = `<div class="coach-result"><span class="eyebrow">Run complete</span><h2>${esc(summary.grade)}</h2><p>${esc(summary.message)}</p>${emptyMessage}<div class="coach-stats"><span><b>${summary.accuracy}%</b>first-try accuracy</span><span><b>${summary.wrongPresses}</b>wrong presses</span><span><b>${summary.skippedNotes}</b>skipped notes</span><span><b>${summary.grade}</b>grade</span>${timingHtml}</div><div class="practice-empty-actions"><button class="button primary" type="button" data-action="coach-start">Practice again</button></div></div>`;
          } else {
            const step = SonoraPractice.coachCurrentStep(session);
            const result = session.results[session.index];
            const remaining = SonoraPractice.coachRemaining(session);
            const hitSet = new Set(result.hit);
            const targetSet = new Set(remaining);
            const handLabel = session.hand === "L" ? "Left hand" : session.hand === "R" ? "Right hand" : "Both hands";
            const stepKind = stepInstrumentKind(project, step);
            const stepLabel = ["Piano", "Other"].includes(stepKind) ? handLabel : stepKind;
            const feedback = state.coachFeedback ? `<div class="coach-feedback ${state.coachFeedback.kind || ""}" role="status">${esc(state.coachFeedback.message)}</div>` : "";
            const percent = session.steps.length ? Math.round(session.index / session.steps.length * 100) : 0;
            const pitches = step.pitches.map((pitch, index) => `<span class="coach-pitch ${hitSet.has(step.midis[index]) ? "is-hit" : ""}">${esc(pitch)}</span>`).join("");
            const handPositions = SonoraGuidance.analyzeHandPositions(session.steps);
            const coachTempo = SonoraPractice.effectiveTempo(project.tempo, state.practiceTempo, 1);
            const passageNotes = SonoraParts.audibleNotes(project, sortedNotes(project)).filter(note => note.measure >= startMeasure && note.measure <= endMeasure && (hand === "both" || note.hand === hand));
            const heldOver = heldOverNotes(project, session.steps, session.index, { allNotes: passageNotes, handPositions });
            const guideOptions = { tempo: coachTempo, handPositions, stepIndex: session.index, heldOver };
            const currentInfo = stepGuidance(project, step, guideOptions);
            const chartSets = guidanceSets(currentInfo);
            const holdTargets = new Set([...chartSets.holdMidis].filter(midi => targetSet.has(midi)));
            const pressTargets = new Set([...chartSets.pressMidis].filter(midi => targetSet.has(midi)));
            const coachHoldMidis = new Set([...holdTargets, ...heldOver.map(entry => entry.midi).filter(midi => !pressTargets.has(midi))]);
            stage = `<div class="coach-live"><div class="coach-progress-line"><span>Step ${session.index + 1} of ${session.steps.length}</span><span>${session.hits} note${session.hits === 1 ? "" : "s"} hit · ${session.wrongPresses} wrong</span></div><div class="job-progress-track"><span style="width:${percent}%"></span></div></div><div class="coach-stage-card"><span class="eyebrow">Next note · ${stepLabel} · measure ${step.measure}, beat ${beatLabel(step.beat)}</span>${renderGuidanceCard(project, step, { heading: `Step ${session.index + 1} of ${session.steps.length}`, ...guideOptions })}${renderNextUp(project, session.steps, session.index, { tempo: coachTempo, handPositions })}<p class="coach-wait">${remaining.length === 1 ? stepWaitText(project, step) : `Play every note in this chord (${step.midis.length - remaining.length} of ${step.midis.length} done). Sonora waits until all notes are hit.`}</p>${feedback}<div class="practice-empty-actions"><button class="button primary" type="button" data-action="coach-hear">Hear target</button><button class="button" type="button" data-action="coach-skip">Skip step</button><button class="button" type="button" data-action="coach-finish">End run</button><button class="button" type="button" data-action="coach-connect-midi">${state.coachMidiStatus.startsWith("MIDI connected") ? "MIDI connected" : "Connect MIDI keyboard"}</button><button class="button" type="button" data-action="coach-connect-mic" aria-pressed="${state.micListening}">${state.micListening ? "Stop microphone" : "Start microphone"}</button></div></div><div class="coach-practice-score">${renderPracticeScore(project, passageNotes, step)}</div><div class="practice-keyboard-slot">${instrumentPracticeChart(project, { targets: targetSet, hits: hitSet, coachTargets: targetSet, coachHits: hitSet, holdMidis: coachHoldMidis, pressMidis: pressTargets, fingerByMidi: guidanceFingerMap(currentInfo), firstMidi: 48, lastMidi: 84, kind: stepKind })}</div>${coachInputHint(project, stepKind)}`;
          }
        } else {
          stage = `<div class="coach-intro"><p>Choose a measure range and hand, then start the coach. It shows one note or chord at a time and waits for you to play it. Wrong presses lower your first-try score.</p><p class="notice-empty">${stepCount} step${stepCount === 1 ? "" : "s"} ready in measures ${startMeasure}–${endMeasure}.</p><p class="notice-empty">Microphone play-along: start the mic and play one note at a time on your instrument. Sonora hears the pitch, marks the step for you, and grades how long you hold each note.</p><div class="practice-empty-actions"><button class="button primary" type="button" data-action="coach-start">Start coach run</button><button class="button" type="button" data-action="coach-connect-midi">Connect MIDI keyboard</button><button class="button" type="button" data-action="coach-connect-mic" aria-pressed="${state.micListening}">${state.micListening ? "Stop microphone" : "Start microphone"}</button></div></div>`;
        }
        const controls = `<div class="practice-controls coach-controls"><label>From measure<input id="practice-start" type="number" min="1" max="${maxMeasure}" value="${startMeasure}"></label><label>To measure<input id="practice-end" type="number" min="1" max="${maxMeasure}" value="${endMeasure}"></label>${practiceHandControl(project, hand)}</div>`;
        return `<div class="practice-layout"><section class="card coach-card"><div class="card-head"><div><h2>Guided note coach</h2><p>Shows the next note and waits for your answer. Grades your run when you finish.</p></div><span class="note-count">${session && !session.finished ? `${session.index + 1} / ${session.steps.length} steps` : `${stepCount} step${stepCount === 1 ? "" : "s"}`}</span></div>${controls}${state.coachMidiStatus ? `<p class="coach-midi-status">${esc(state.coachMidiStatus)}</p>` : ""}<p class="coach-midi-status" id="mic-status"${state.micStatus || state.micListening ? "" : " hidden"}>${esc(state.micStatus)}</p>${stage}</section><aside class="practice-side"><section class="card practice-tip"><h2>How scoring works</h2><p>Each note or chord is one step. Press every target key in any order, or play it on your instrument while the microphone listens. A step counts as clean only when you hit all its notes without a wrong press. With the microphone, the pitch must stay steady for a moment, and the timing grade compares how long you hold each note with its written length.</p><p style="margin-top:10px">Best results are saved on this device and shown on each score card.</p></section>${renderPracticeProgress(project)}</aside></div>`;
      }
      function ensureChordRound(project) {
        if (!state.chordRound || state.chordRound.projectId !== project.id) {
          const chordNames = buildChordTimeline(project).map(chord => chord.name);
          const questions = SonoraPractice.buildChordQuestions(chordNames, 8);
          state.chordRound = { projectId: project.id, projectTitle: project.title, questions, index: 0, correct: 0, wrong: 0, streak: 0, bestStreak: 0, answered: false, selected: [], feedback: null, finished: false };
        } else {
          state.chordRound.projectTitle = project.title;
        }
        return state.chordRound;
      }
      function renderChordTrainer(project) {
        const round = ensureChordRound(project);
        let main = "";
        if (round.finished) {
          const total = Math.max(1, round.questions.length);
          const accuracy = Math.round(round.correct / total * 100);
          const grade = SonoraPractice.gradeFor(accuracy, total);
          main = `<div class="coach-result"><span class="eyebrow">Round complete</span><h2>${esc(grade)}</h2><p>You built ${round.correct} of ${total} chords correctly. Best streak: ${round.bestStreak}.</p><div class="coach-stats"><span><b>${accuracy}%</b>accuracy</span><span><b>${round.correct}</b>correct</span><span><b>${round.wrong}</b>missed</span><span><b>${round.bestStreak}</b>best streak</span></div><div class="practice-empty-actions"><button class="button primary" type="button" data-action="chord-new-round">Play another round</button></div></div>`;
        } else {
          const question = round.questions[round.index];
          const selected = new Set(round.selected);
          const selectedNames = [...new Set(round.selected.map(midi => SonoraPractice.pitchClassName(midi)))].join(", ");
          const feedback = round.feedback ? `<div class="chord-feedback ${round.feedback.correct ? "ok" : "warn"}" role="status">${esc(round.feedback.message)}</div>` : "";
          const chordSteps = round.questions.map(item => {
            const pcs = item.pcs.map(pc => ((Number(pc) % 12) + 12) % 12);
            if (instrumentChartKind(project) === "Guitar") {
              const opts = guitarOptions();
              const shape = SonoraInstruments.buildGuitarChordShape(item.name, opts);
              if (shape && shape.found) {
                const open = SonoraInstruments.guitarOpenMidis(opts.tuning, opts.capo);
                const seenPcs = new Set();
                const notes = [];
                shape.frets.forEach((fret, index) => {
                  if (fret < 0) return;
                  const midi = open[index] + fret;
                  const pc = ((midi % 12) + 12) % 12;
                  if (!pcs.includes(pc) || seenPcs.has(pc)) return;
                  seenPcs.add(pc);
                  notes.push({ pitch: pitchFromMidi(midi), duration: 1, hand: "R", string: 6 - index, fret, finger: fret === 0 ? 0 : (shape.fingers[index] || 1) });
                });
                if (notes.length >= pcs.length) {
                  notes.sort((a, b) => (noteMidi(a.pitch) ?? 0) - (noteMidi(b.pitch) ?? 0));
                  const midis = notes.map(note => noteMidi(note.pitch));
                  return { midis, pitches: notes.map(note => note.pitch), notes };
                }
              }
            }
            const midis = pcs.map(pc => 60 + pc).sort((a, b) => a - b);
            return { midis, pitches: midis.map(pitchFromMidi), notes: midis.map(midi => ({ pitch: pitchFromMidi(midi), duration: 1, hand: "R" })) };
          });
          const chordTempo = SonoraPractice.effectiveTempo(project.tempo, state.practiceTempo, 1);
          const chordHandPositions = chordSteps.map(step => SonoraGuidance.analyzeHandPositions([step])[0]);
          const chordOptions = { tempo: chordTempo, handPositions: chordHandPositions, stepIndex: round.index, chordName: question.name };
          const chordInfo = stepGuidance(project, chordSteps[round.index], chordOptions);
          const chordSets = guidanceSets(chordInfo);
          const chordGuide = `${renderGuidanceCard(project, chordSteps[round.index], { heading: `Question ${round.index + 1} of ${round.questions.length}`, chordName: question.name, ...chordOptions })}${renderNextUp(project, chordSteps, round.index, { tempo: chordTempo, handPositions: chordHandPositions })}`;
          main = `<div class="chord-trainer-stage"><span class="eyebrow">Question ${round.index + 1} of ${round.questions.length}</span><div class="chord-question">${esc(question.name)}</div>${chordQuestionHint(project)}${chordGuide}<div class="chord-picked">Selected: <b>${selectedNames || "none yet"}</b></div>${feedback}<div class="practice-empty-actions"><button class="button primary" type="button" data-action="chord-check" ${round.answered || !round.selected.length ? "disabled" : ""}>Check chord</button><button class="button" type="button" data-action="chord-hear">Hear chord</button><button class="button" type="button" data-action="chord-clear" ${round.answered ? "disabled" : ""}>Clear</button>${round.answered ? `<button class="button primary" type="button" data-action="chord-next">${round.index + 1 >= round.questions.length ? "See results" : "Next chord"}</button>` : ""}</div></div><div class="practice-keyboard-slot">${instrumentPracticeChart(project, { selectedMidis: selected, selected, targets: chordSets.midis, fingerByMidi: guidanceFingerMap(chordInfo), firstMidi: 48, lastMidi: 84 })}</div>`;
        }
        const scoreLabel = `${round.correct} right · ${round.wrong} missed · streak ${round.streak}`;
        return `<div class="practice-layout"><section class="card chord-card"><div class="card-head"><div><h2>Chord trainer</h2><p>Build the named chord on the keyboard. Short rounds make chord shapes stick.</p></div><span class="note-count">${scoreLabel}</span></div>${main}</section><aside class="practice-side"><section class="card practice-tip"><h2>Chord tips</h2><p>Major chords use the root, a major third, and a fifth. Minor chords lower the third by one key. Seventh chords add one more colour note. Press <b>Hear chord</b> if you want to listen first.</p><p style="margin-top:10px">Your score and streak update after each answer. Finish all questions to save the round in Practice progress.</p></section>${renderPracticeProgress(project)}</aside></div>`;
      }
      function renderDiscover() {
        return `${commonHead("Discover music", "Find music, preview performances, or create a score from audio or video.")}
          <section class="card"><div class="card-head"><div><h2>Find scores and recordings</h2><p>Search catalog metadata from MusicBrainz and the Internet Archive. Only use results when their rights allow downloading.</p></div></div><form class="discovery-search" id="catalog-form" style="padding:12px"><input id="catalog-query" type="search" minlength="2" maxlength="120" placeholder="Try “Für Elise” or “Debussy Clair de Lune”" aria-label="Search music catalogs" required><button class="button primary" type="submit" data-action="search-catalog">Search catalogs</button></form><div class="search-results" id="catalog-results"><div class="result-empty">Search public catalogs, then open the original item to verify its rights and download a copy. Sonora does not bypass paywalls or paid-sheet restrictions.</div><div class="practice-empty-actions"><a class="button" href="https://imslp.org/" target="_blank" rel="noopener noreferrer">IMSLP public domain</a><a class="button" href="https://musopen.org/music/" target="_blank" rel="noopener noreferrer">Musopen free music</a><a class="button" href="https://www.mutopiaproject.org/" target="_blank" rel="noopener noreferrer">Mutopia public domain</a></div></div></section>
          <div class="discover-grid"><section class="card"><div class="card-head"><div><h2>Create a score from audio or video</h2><p>Upload a recording or video performance to detect notes and make an editable score.</p></div></div><div class="practice-tip"><p>For the clearest results, use a recording with one prominent instrument. Sonora does not apply an application-defined duration or file-size cutoff.</p><p style="margin-top:8px">YouTube links can be downloaded or analyzed only after you confirm that you own or are authorized to use the video. Sonora does not bypass restrictions or paid/copyright-protected downloads.</p><p style="margin-top:8px">Unsupported, unreadable, or non-musical inputs are rejected when no score or notes can be recognized.</p><div class="practice-empty-actions"><button class="button primary" type="button" data-action="open-audio-analysis">Choose audio file</button><button class="button" type="button" data-action="open-video-analysis">Choose video file</button></div></div></section><section class="card"><div class="card-head"><div><h2>Preview and analyze a YouTube link</h2><p>Authorized videos can be downloaded or transcribed directly.</p></div></div><form class="discovery-search" id="youtube-form" style="padding:12px"><input id="youtube-url" type="url" placeholder="https://www.youtube.com/watch?v=…" aria-label="YouTube video URL" required><button class="button" type="submit" data-action="youtube-lookup">Preview link</button></form><div class="youtube-preview" id="youtube-result"><div class="result-empty">Paste a YouTube video link, confirm that you own or are authorized to use it, then download or create a score from it.</div></div></section></div>`;
      }
      function renderStudio(project) {
        if (!project) {
          return `${commonHead("Your score studio", "Create or import a score to begin.")}<div class="card empty-state"><h2>No scores yet</h2><p>Create a score, import MusicXML, or analyze a page or recording.</p><div class="practice-empty-actions"><button class="button primary" type="button" data-action="new-project">Create a score</button><button class="button" type="button" data-action="open-analysis">Analyze a file</button></div></div>`;
        }
        const maxMeasure = measureCeiling(project, 1);
        const notesByMeasure = new Map();
        for (const note of project.notes) {
          if (!notesByMeasure.has(note.measure)) notesByMeasure.set(note.measure, []);
          notesByMeasure.get(note.measure).push(note);
        }
        const restsByMeasure = new Map();
        for (const rest of project.rests || []) {
          if (!restsByMeasure.has(rest.measure)) restsByMeasure.set(rest.measure, []);
          restsByMeasure.get(rest.measure).push(rest);
        }
        const issues = analyses(project);
        const timeline = buildChordTimeline(project);
        const noteCount = project.notes.length;
        const lastDate = project.updatedAt ? new Date(project.updatedAt).toLocaleDateString() : "This device";
        const measureShared = measureRenderShared(project);
        const measureCards = Array.from({ length: maxMeasure }, (_, index) => renderMeasure(project, index + 1, notesByMeasure, restsByMeasure, measureShared)).join("");
        const issueHtml = issues.length ? issues.map(issue => `<div class="notice-item ${issue.kind === "error" ? "error" : ""}"><span class="notice-mark">${issue.kind === "error" ? "!" : "•"}</span><span>${esc(issue.text)}</span></div>`).join("") : `<div class="notice-empty">No meter or instrument-range flags. This rule check is advisory, not a substitute for music-theory review.</div>`;
        const chordHtml = timeline.length ? timeline.map(item => `<span class="chord-chip"><b>m.${item.measure} · ${beatLabel(item.beat)}</b>&nbsp; ${esc(item.name)}</span>`).join("") : `<span class="notice-empty">No chord segments detected.</span>`;
        const confidenceScore = Number.isFinite(Number(project.analysis?.score)) ? `<span class="confidence-badge"><b>${esc(project.analysis?.word || SonoraReview.activationWord(project.analysis.score))}</b> · ${(Number(project.analysis.score) * 100).toFixed(1)}% average note activation</span>` : `<span class="confidence-badge">No AI activation score</span>`;
        const keyEstimate = project.keyConfidence == null ? "" : `<span class="confidence-badge" title="Krumhansl-Schmuckler pitch-profile estimate; not a calibrated probability">Key estimate · ${esc(project.key)}</span>`;
        const confidenceDescription = project.analysis ? (project.analysis.description || SonoraReview.CONFIDENCE_HELP) : "This score was entered or imported without an AI activation score.";
        const reviewFlags = (project.reviewFlags || []).map(flag => `<div class="notice-item">${esc(flag)}</div>`).join("");
        const isSong = project.source?.kind === "song" || project.source?.audioStored || project.source?.audioUrl;
        const settingBar = `<section class="card toolbar-card" aria-label="Score settings"><div class="project-title-wrap"><label class="field-label" for="project-title">Score title</label><input id="project-title" class="title-input" type="text" maxlength="100" data-project-field="title" value="${esc(project.title)}"></div><div class="settings"><label class="setting wide"><span class="field-label">Composer</span><input type="text" maxlength="100" placeholder="Optional" data-project-field="composer" value="${esc(project.composer)}"></label><label class="setting wide"><span class="field-label">Instrument</span><select data-project-field="instrument">${["Piano", "Guitar", "Violin", "Flute", "Other"].map(instrument => `<option ${project.instrument === instrument ? "selected" : ""}>${instrument}</option>`).join("")}</select></label><label class="setting"><span class="field-label">Tempo · BPM</span><input type="number" min="1" data-project-field="tempo" value="${project.tempo}"></label><label class="setting"><span class="field-label">Measures</span><input type="number" min="1" step="1" data-project-field="measureCount" value="${maxMeasure}"></label><label class="setting"><span class="field-label">Time</span><input type="text" maxlength="16" placeholder="4/4" data-project-field="meter" value="${esc(project.meter)}"></label><label class="setting wide"><span class="field-label">Key</span><select data-project-field="key">${keyOptions(project.key)}</select></label></div></section>`;
        const synthSessionActive = (state.playing && state.playback?.context !== "song") || state.playbackPaused;
        const playLabel = synthSessionActive ? "■ Stop" : "▶ Play";
        return `<div class="studio-head"><div><span class="eyebrow">Score studio${isSong ? " · song project" : ""}</span><h1>${esc(project.title)}</h1><p class="subtitle">Edit every note, check the notation, and hear it back. Every measure card keeps the same size, even when it is dense.</p><div class="meta-line"><span class="pill green">${esc(project.instrument)}</span><span class="pill">${project.tempo} BPM</span><span class="pill">${esc(project.key)}</span><span class="pill">${esc(project.meter)}</span><span class="pill">${noteCount} notes · ${maxMeasure} measures</span></div></div><div class="song-now-actions">${isSong ? `<button class="button primary" type="button" data-action="open-song-workspace">Song player &amp; chords</button>` : ""}<button class="button" type="button" data-action="open-analysis">Analyze another file</button></div></div>
          ${reviewPanel(project)}${settingBar}${instrumentDetectionHtml(project)}${renderPartsPanel(project)}${renderExternalPiano(project)}${renderStudioPiano(project, timeline, maxMeasure)}
          <div class="editor-grid">
            <div class="studio-main">${renderStudioGuide(project)}
            <section class="card score-card" aria-label="Score notation">
              <div class="print-score-heading"><strong>${esc(project.title)}</strong>${project.composer ? `<span>${esc(project.composer)}</span>` : ""}<span>${esc(project.instrument)} · ${project.tempo} BPM · ${esc(project.key)} · ${esc(project.meter)}</span></div>
              <div class="card-head"><div><h2>Notation preview</h2><p>${esc(project.instrument)} · ${noteCount} note${noteCount === 1 ? "" : "s"} · ${maxMeasure} measure${maxMeasure === 1 ? "" : "s"} · fixed-size measure boxes</p></div><div class="card-head-actions"><button class="button" type="button" data-action="toggle-note-names" aria-pressed="${state.noteNamesVisible}" title="Replace note symbols with their pitch names">${state.noteNamesVisible ? "Show symbols" : "Show note names"}</button><button class="button" type="button" data-action="toggle-fingering" aria-pressed="${state.showFingering !== false}" title="Show suggested finger numbers above each note">Fingers</button><button class="button" type="button" data-action="toggle-dynamics" aria-pressed="${state.showDynamics !== false}" title="Show dynamic markings above each note">Dynamics</button><button class="button" type="button" data-action="toggle-articulations" aria-pressed="${state.showArticulations !== false}" title="Show staccato dots, accents, tenuto lines, and fermatas">Marks</button><button class="button" type="button" data-action="undo" ${state.undo.length ? "" : "disabled"} aria-label="Undo">↶</button><button class="button" type="button" data-action="redo" ${state.redo.length ? "" : "disabled"} aria-label="Redo">↷</button><button class="button" type="button" data-action="transpose-down" aria-label="Transpose down">−½</button><button class="button" type="button" data-action="transpose-up" aria-label="Transpose up">+½</button></div></div>
              <div class="score-scroll"><div class="measure-grid">${measureCards}</div></div>
              <div class="score-meta"><span class="meta-chip">${esc(project.key)}</span><span class="meta-chip">${project.tempo} BPM</span><span class="meta-chip">${esc(project.meter)} time</span><span class="meta-chip">${esc(lastDate)}</span></div>
              ${notationLegend()}
            </section>
            </div>
            <div class="side-stack">
              <section class="card play-deck" aria-label="Music playback"><div class="card-head"><div><h2>Play &amp; practice</h2><p>Bundled instrument samples with a reliable look-ahead scheduler. Synth fills any gap.</p></div></div><div class="practice-bar"><button class="play-button" type="button" data-action="${synthSessionActive ? "stop" : "play"}">${playLabel}</button><button class="button" type="button" data-action="${synthSessionActive ? "stop" : "play"}" aria-label="Restart playback">↺</button><button class="button" type="button" data-action="${state.playbackPaused ? "resume" : "pause"}" id="play-pause" aria-label="${state.playbackPaused ? "Resume playback" : "Pause playback"}" ${synthSessionActive ? "" : "hidden"}>${state.playbackPaused ? "Resume" : "Pause"}</button><select class="speed-select" aria-label="Playback speed" id="play-speed"><option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1" selected>1×</option><option value="1.25">1.25×</option></select><select class="sound-select" aria-label="Playback sound" id="playback-sound">${PLAYBACK_SOUNDS.map(sound => `<option value="${sound}" ${project.playbackSound === sound ? "selected" : ""}>${sound}</option>`).join("")}</select><input class="volume-range" id="play-volume" type="range" min="0" max="1" step="0.02" value="0.85" aria-label="Playback volume"><span class="play-status" id="play-status">${state.playbackPaused ? "Paused" : state.playing && state.playback?.context !== "song" ? "Playing score…" : `${project.tempo} BPM · ${playbackEngineLabel(project.playbackSound)}`}</span></div><div class="playback-progress" role="progressbar" aria-label="Playback progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="job-progress-track"><span id="play-progress"></span></div><span class="playback-time" id="play-time">0:00 / 0:00</span></div>${practiceLoopStrip(project)}</section>
              <section class="card notes-card" aria-label="Editable note list"><div class="card-head"><div><h2>Every note</h2><p>Edit pitch, timing, hand, fingering, and dynamics.</p></div><span class="note-count">${noteCount} total</span></div>${renderNotesTable(project)}${renderRestsTable(project)}<div class="notes-actions"><button class="button" type="button" data-action="add-note">＋ Add note</button><button class="button" type="button" data-action="add-chord">＋ Chord tone</button><button class="button" type="button" data-action="add-measure">＋ Measure</button><button class="button" type="button" data-action="squeeze-overflow">Squeeze overflow</button><button class="button" type="button" data-action="add-rest" data-duration="1">＋ Quarter rest</button><button class="button" type="button" data-action="add-rest" data-duration="1.5">＋ Dotted rest</button><button class="button" type="button" data-action="add-rest" data-duration="0.5">＋ Eighth rest</button><button class="button" type="button" data-action="add-rest" data-duration="0.25">＋ Sixteenth rest</button><button class="button" type="button" data-action="add-rest" data-duration="0.75">＋ Dotted eighth rest</button><button class="button" type="button" data-action="add-rest" data-duration="0.375">＋ Dotted sixteenth rest</button><button class="button" type="button" data-action="add-rest" data-duration="0.125">＋ Thirty-second rest</button><button class="button" type="button" data-action="add-rest" data-duration="0.0625">＋ Sixty-fourth rest</button><button class="button" type="button" data-action="add-rest" data-duration="3">＋ Dotted half rest</button><button class="button" type="button" data-action="add-rest" data-multibars="4">＋ 4-bar rest</button></div></section>
              <section class="card" aria-label="Chord chart"><div class="card-head"><div><h2>Chord chart</h2><p>Estimated from notes in this score</p></div></div><div class="harmony">${chordHtml}</div><div class="confidence-note">Chord labels are rule-based estimates, not a calibrated transcription. Open Songs for Easy, Medium, and Hard arrangements.</div></section>
              <section class="card" aria-label="AI confidence estimate"><div class="card-head"><div><h2>Analysis confidence</h2><p>Plain words for the model's average note activation.</p></div></div><div class="harmony">${confidenceScore}${keyEstimate}</div><div class="confidence-note">${esc(confidenceDescription)}${project.analysis?.notesScored ? ` · ${project.analysis.notesScored} notes scored` : ""}${keyEstimate ? " The key label is estimated from pitch-class profiles and is not a calibrated probability." : ""}</div>${reviewFlags ? `<div class="notice-list">${reviewFlags}</div>` : ""}</section>
              <section class="card" aria-label="Score checks"><div class="card-head"><div><h2>Score checks</h2><p>Meter and instrument-range checks</p></div></div><div class="notice-list">${issueHtml}</div></section>
            </div>
          </div>`;
      }
      function renderSongTools() {
        const tabs = [["upload", "Upload a song"], ["search", "Search songs"], ["youtube", "YouTube link"]];
        let panel = "";
        if (state.songTab === "upload") {
          panel = `<form class="song-form" id="song-upload-form"><div class="song-form-row"><label>Song title<input id="song-title" type="text" maxlength="100" placeholder="Optional title"></label><label>Instrument<select id="song-instrument"><option value="Auto" ${(state.songAnalyzeInstrument || "Auto") === "Auto" ? "selected" : ""}>Auto-detect</option>${SonoraInstruments.ANALYSIS_INSTRUMENTS.filter(name => name !== "Auto").map(name => `<option value="${name}" ${state.songAnalyzeInstrument === name ? "selected" : ""}>${name === "Other" ? "Other (full range)" : name}</option>`).join("")}</select></label></div><label>Audio file<input id="song-file" type="file" accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg,.aiff,.mp4,.mov,.mkv,.webm"></label><p class="dialog-help">Upload any full song, including vocals. Sonora keeps the audio on this device so you can play it with the chords and practice modes.</p><div class="practice-empty-actions" style="justify-content:flex-start;margin-top:2px"><button class="button primary" type="submit" data-action="analyze-song-upload">Analyze song</button></div></form>`;
        } else if (state.songTab === "search") {
          panel = `<form class="song-form" id="song-search-form"><label>Search public recordings<input id="song-search-query" class="song-search-input" type="search" minlength="2" maxlength="120" placeholder="Try “stand by me”, “jazz standards”, or a song title" value="${esc(state.lastSongQuery || "")}" required></label><div class="song-search-row"><button class="button primary" type="submit" data-action="search-songs">Search full songs</button></div><p class="dialog-help">Searches playable audio in the Internet Archive, including vocal recordings. Public catalog availability varies.</p><div class="song-results" id="song-results">${state.songSearchResults.length ? state.songSearchResults.map(item => `<article class="song-result"><div><h3>${esc(item.title)}</h3><p>${esc(item.artist || "Internet Archive")}${item.year ? ` · ${esc(item.year)}` : ""}${item.downloads ? ` · ${Number(item.downloads).toLocaleString()} plays` : ""}</p>${item.description ? `<p>${esc(item.description.slice(0, 130))}${item.description.length > 130 ? "…" : ""}</p>` : ""}<div class="song-result-actions"><button class="button primary" type="button" data-action="song-tracks" data-identifier="${esc(item.identifier)}">Play / choose tracks</button><a class="button" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Open source ↗</a></div></div><div class="song-result-side"><span class="source-tag">Archive audio</span></div></article>`).join("") : `<div class="result-empty">Search for a full song. You can preview a track and then build its chord chart, modes, and arrangement.</div>`}</div></form>${songTracksHtml()}`;
        } else {
          panel = `<form class="discovery-search" id="youtube-form"><input id="youtube-url" type="url" placeholder="https://www.youtube.com/watch?v=…" aria-label="YouTube video URL" required><button class="button primary" type="submit" data-action="youtube-lookup">Preview link</button></form><div class="youtube-preview" id="youtube-result"><div class="result-empty">Paste a YouTube link, confirm that you own or are authorized to use it, then download or create a score from it. This is optional; uploaded songs and public archive tracks work without YouTube.</div></div>`;
        }
        return `<section class="card song-panel" aria-label="Song input"><div class="song-tabs" role="tablist">${tabs.map(([value, label]) => `<button class="song-tab ${state.songTab === value ? "active" : ""}" type="button" data-action="song-tab" data-tab="${value}">${label}</button>`).join("")}</div>${panel}${state.songError ? `<div class="notice-item error" style="margin-top:10px">${esc(state.songError)}</div>` : ""}<div class="song-progress" id="song-progress" hidden><div class="job-progress-track" role="progressbar" aria-label="Song analysis progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span id="song-progress-bar"></span></div><p id="song-progress-text">Waiting to start…</p><button class="button" type="button" data-action="song-cancel" id="song-cancel" hidden>Cancel</button></div></section>`;
      }
      function songTracksHtml() {
        if (!state.songTracks) return "";
        const info = state.songTracks;
        const tracks = (info.tracks || []).map((track, index) => `<div class="song-track ${state.songActiveTrack === track.name ? "is-active" : ""}"><span class="song-track-index">${index + 1}</span><div class="song-track-meta"><b>${esc(track.title || track.name)}</b><span>${esc(track.format || "audio")}${track.length ? ` · ${formatTime(track.length)}` : ""}${track.size ? ` · ${(track.size / 1024 / 1024).toFixed(1)} MB` : ""}</span></div><div class="song-track-actions"><button class="button" type="button" data-action="song-preview-track" data-track-name="${esc(track.name)}">Preview</button><button class="button primary" type="button" data-action="song-analyze-archive" data-track-name="${esc(track.name)}">Get chords &amp; modes</button></div></div>`).join("");
        const preview = state.songPreview ? `<div class="song-preview"><b>${esc(state.songPreview.title || state.songPreview.name)}</b><small>${esc(info.artist || "Internet Archive")} · ${esc(info.title || "")}</small><audio class="song-native" controls preload="metadata" src="${esc(state.songPreview.streamUrl)}"></audio></div>` : "";
        return `<div class="song-tracks" aria-label="Tracks in ${esc(info.title || "archive item")}"><div class="card-head" style="padding:0 0 4px;min-height:0;border:0"><div><h2 style="font-size:13px">${esc(info.title || info.identifier)}</h2><p>${esc(info.artist || "Internet Archive")}${info.year ? ` · ${esc(info.year)}` : ""} · ${(info.tracks || []).length} playable track${(info.tracks || []).length === 1 ? "" : "s"}</p></div><a class="button" style="min-height:30px;font-size:11px" href="${esc(info.url)}" target="_blank" rel="noopener noreferrer">Open source ↗</a></div>${tracks || `<div class="result-empty">No browser-playable audio tracks were found in this item.</div>`}${preview}</div>`;
      }
      function renderSongs() {
        let project = activeSongProject();
        if (!project) {
          const candidate = state.projects.find(project => project.source?.kind === "song" || project.source?.audioStored || project.source?.audioUrl);
          if (candidate) {
            state.songProjectId = candidate.id;
            project = candidate;
          }
        }
        if (project && state.songInstrumentProjectId !== project.id) {
          state.songInstrumentProjectId = project.id;
          if (PLAYBACK_SOUNDS.includes(project.playbackSound)) state.songInstrument = project.playbackSound;
          if (project.instrument === "Guitar" && project.playbackSound === "Guitar") state.songView = "tab";
        }
        const head = `<div class="songs-hero"><span class="eyebrow">Songs · chords · practice modes</span><h1>Play the song. Learn it your way.</h1><p class="subtitle">Upload a full song or search public recordings. Get a chord chart, switch Easy / Medium / Hard, choose an instrument, and play the real track with the arrangement.</p><div class="songs-hero-steps"><span>1 · Upload or search</span><span>2 · Real audio playback</span><span>3 · Chords &amp; modes</span><span>4 · Save as a score</span></div></div>`;
        const tools = `<div class="song-tools">${renderSongTools()}<aside class="card song-panel"><h2>What you get</h2><p class="panel-lead">Sonora turns the song into a playable practice arrangement. The original track stays available as audio.</p><div class="notice-list" style="padding:0"><div class="notice-item ok"><span class="notice-mark">♪</span><span><b>Real song playback.</b> Uploaded audio stays on your device. Archive tracks stream from their public source.</span></div><div class="notice-item"><span class="notice-mark">♯</span><span><b>Chord chart.</b> Chord names are estimated from the detected notes and grouped by measure and beat.</span></div><div class="notice-item ok"><span class="notice-mark">◈</span><span><b>Easy:</b> melody and bass roots. <b>Medium:</b> melody plus broken chords. <b>Hard:</b> all transcribed notes.</span></div><div class="notice-item"><span class="notice-mark">i</span><span><b>Accuracy note.</b> Full mixes with vocals are harder to transcribe than solo instruments. Treat the notes and chords as a draft to check by ear.</span></div></div></aside></div>`;
        return `${head}${tools}${project ? renderSongWorkspace(project) : ""}`;
      }
      function renderSongWorkspace(project) {
        const timeline = buildChordTimeline(project);
        const arranged = arrangementProject(project, state.songMode);
        const guitarSong = state.songInstrument === "Guitar";
        state.songRenderedArrangement = { projectId: project.id, mode: state.songMode, project: arranged };
        const barBeats = beatsInBar(project);
        const maxMeasure = measureCeiling(arranged, 1);
        const notesByMeasure = new Map();
        for (const note of arranged.notes) {
          if (!notesByMeasure.has(note.measure)) notesByMeasure.set(note.measure, []);
          notesByMeasure.get(note.measure).push(note);
        }
        const shownMeasures = state.songShowAll ? maxMeasure : Math.min(maxMeasure, 48);
        const measureShared = measureRenderShared(arranged);
        const measures = Array.from({ length: shownMeasures }, (_, index) => renderMeasure(arranged, index + 1, notesByMeasure, new Map(), measureShared)).join("");
        const songTab = guitarSong && state.songView !== "notation" ? renderGuitarTab(arranged, arranged.notes, { startMeasure: 1, endMeasure: shownMeasures }) : "";
        const songChordDiagrams = guitarSong ? guitarChordDiagrams(timeline) : "";
        const audioUrl = audioSourceFor(project);
        const audioReady = Boolean(audioUrl || project.source?.audioStored);
        const loopBounds = songLoopBounds(project);
        const songSpeed = SonoraPractice.normalizeSpeed(state.songSpeed);
        const chordSteps = timeline.length ? timeline.map(chord => `<button class="chord-step" type="button" data-action="seek-chord" data-measure="${chord.measure}" data-beat="${chord.beat}"><b>${esc(chord.name)}</b><span>m.${chord.measure} · beat ${beatLabel(chord.beat)}</span></button>`).join("") : `<div class="result-empty">No chord segments were detected yet. Try Hard mode or edit notes in Studio.</div>`;
        const modeButtons = Object.entries(SONG_MODES).map(([key, info]) => `<button class="mode-button ${state.songMode === key ? "active" : ""}" type="button" data-action="song-mode" data-mode="${key}">${info.label}<span>${info.hint}</span></button>`).join("");
        const instrumentPills = PLAYBACK_SOUNDS.map(sound => `<button class="instrument-pill ${state.songInstrument === sound ? "active" : ""}" type="button" data-action="song-instrument" data-instrument="${sound}">${sound}</button>`).join("");
        const sourceLabel = project.source?.identifier ? `Internet Archive · ${esc(project.source.artist || "")}` : (project.source?.filename ? `Uploaded file · ${esc(project.source.filename)}` : "Saved song");
        return `<div class="song-workspace">
          <section class="song-now"><div><span class="eyebrow">Song workspace</span><h2>${esc(project.title)}</h2><p>${sourceLabel} · ${project.notes.length} detected notes · ${maxMeasure} measures · ${project.tempo} BPM</p>${instrumentDetectionHtml(project)}</div><div class="song-now-actions"><button class="button" type="button" data-action="open-studio">Open in Studio</button><button class="button primary" type="button" data-action="song-save-mode">Save ${SONG_MODES[state.songMode].label} mode as score</button></div></section>
          <div class="song-grid">
            <div class="song-workspace" style="gap:16px">
              <section class="card song-player-card" aria-label="Song audio player"><div class="card-head"><div><h2>Play the song</h2><p>${sourceLabel}</p></div><span class="pill ${audioReady ? "green" : "amber"}">${audioReady ? "Audio ready" : "Audio not saved"}</span></div><audio id="song-audio" preload="metadata" ${audioUrl ? `src="${esc(audioUrl)}"` : ""}></audio>${audioReady ? `<div class="audio-shell"><div class="audio-transport"><button class="play-button audio-play" type="button" data-action="song-toggle">▶ Play song</button><input class="audio-seek" id="song-seek" type="range" min="0" max="100" step="0.01" value="0" aria-label="Seek in song"><span class="audio-time" id="song-time">0:00 / 0:00</span></div><div class="audio-options"><label>Speed<select id="song-speed">${SonoraPractice.SONG_SPEEDS.map(speed => `<option value="${speed}" ${Math.abs(songSpeed - speed) < 0.001 ? "selected" : ""}>${speed}×</option>`).join("")}</select></label><label>Volume<input id="song-volume" type="range" min="0" max="1" step="0.02" value="0.9" aria-label="Song volume"></label><label class="practice-loop"><input id="song-loop" type="checkbox" ${state.songLoop ? "checked" : ""}> Loop</label><label class="practice-loop"><input id="song-count-in" type="checkbox" ${state.songCountIn ? "checked" : ""}> 1-bar count-in</label><label>Loop from<input id="song-loop-start" type="number" min="1" max="${loopBounds.maxMeasure}" value="${loopBounds.start}" aria-label="Loop start measure"></label><label>To measure<input id="song-loop-end" type="number" min="1" max="${loopBounds.maxMeasure}" value="${loopBounds.end}" aria-label="Loop end measure"></label><span class="play-status" id="song-audio-state">Press play to hear the full song.</span></div><p class="song-loop-note" id="song-loop-note">${state.songLoop ? `Looping measures ${loopBounds.start}–${loopBounds.end}` : `Full song · measures 1–${loopBounds.maxMeasure}`} · speed ${songSpeed}× · ${state.songCountIn ? "count-in on" : "count-in off"}${songSpeed < 1 ? " · slower playback" : ""}</p></div>` : `<div class="audio-empty">The song audio is not available in this browser. Upload the file again or open the source link to play it.</div>`}</section>
              <section class="card" aria-label="Chord chart"><div class="card-head"><div><h2>Chord chart</h2><p>Estimated from the detected notes. Click a chord to jump to that moment.</p></div><span class="note-count">${timeline.length} chord${timeline.length === 1 ? "" : "s"}</span></div><div class="song-chord-now"><span>Now playing</span><b id="song-current-chord">${timeline[0] ? esc(timeline[0].name) : "—"}</b><span>· ${esc(state.songMode)} preview · ${arranged.notes.length} notes</span></div><div class="chord-timeline" id="chord-timeline">${chordSteps}</div>${songChordDiagrams ? `<div class="guitar-chord-section"><h3>Guitar chord shapes</h3>${songChordDiagrams}</div>` : ""}</section>
              <section class="card" aria-label="Arrangement notation"><div class="song-section-head"><div><h3>${SONG_MODES[state.songMode].label} arrangement preview</h3><span>${arranged.notes.length} notes for ${esc(state.songInstrument)} playback. ${guitarSong && state.songView !== "notation" ? "Guitar TAB keeps string and fret numbers. " : ""}Measures keep one fixed box size.</span></div><div class="song-preview-actions">${guitarSong ? `<div class="song-view-toggle" role="group" aria-label="Arrangement view"><button class="button ${state.songView !== "notation" ? "active" : ""}" type="button" data-action="song-view" data-song-view="tab">TAB</button><button class="button ${state.songView === "notation" ? "active" : ""}" type="button" data-action="song-view" data-song-view="notation">Staff</button></div>` : ""}${maxMeasure > 48 ? `<button class="button" type="button" data-action="song-show-all">${state.songShowAll ? "Show fewer measures" : `Show all ${maxMeasure} measures`}</button>` : ""}</div></div>${guitarSong && state.songView !== "notation" ? songTab : `<div class="song-notation-scroll"><div class="measure-grid">${measures}</div></div>`}</section>
            </div>
            <aside class="song-workspace" style="gap:14px">
              <section class="card song-mode-card" aria-label="Practice mode"><span class="eyebrow">Arrangement</span><h2 style="margin:4px 0 12px;font:700 17px var(--display)">Choose difficulty &amp; instrument</h2>${guitarSong ? guitarTuningControls() : ""}<div class="mode-bar" role="group" aria-label="Difficulty">${modeButtons}</div><div class="instrument-pills" role="group" aria-label="Arrangement instrument">${instrumentPills}</div><div class="arrangement-actions"><button class="play-button" type="button" data-action="song-arrangement-toggle">${state.playing && state.playback?.context === "song" ? "■ Stop arrangement" : "▶ Play arrangement"}</button><button class="button" type="button" data-action="song-save-mode">Save as score</button><span class="arrangement-status" id="song-arrangement-status">${state.playing && state.playback?.context === "song" ? "Playing arrangement…" : `${SONG_MODES[state.songMode].hint} · ${state.songInstrument} tone · ${project.tempo} BPM`}</span></div><p class="song-loop-note" id="song-arrangement-loop-note">Arrangement uses the song player loop, count-in, and speed: ${state.songLoop ? `measures ${loopBounds.start}–${loopBounds.end}` : "full score"} · ${state.songCountIn ? "1-bar count-in" : "no count-in"} · ${songSpeed}×${state.songLoop ? " · repeat on" : ""}.</p></section>
              <section class="card song-mode-card"><span class="eyebrow">Practice tip</span><h3 style="margin:5px 0 8px;font:700 14px var(--display)">Play along with the real song</h3><p style="margin:0;color:var(--muted);font-size:12px;line-height:1.6">Start the original song, then choose a mode and instrument. Easy keeps the melody and bass roots. Medium adds broken chords. Hard plays every detected note. Use the song speed menu to slow the original track.</p><div class="notice-list" style="padding:12px 0 0"><div class="notice-item"><span class="notice-mark">!</span><span>Chords and full-song transcriptions are estimates. Check them by ear before using them for performance or study.</span></div></div></section>
            </aside>
          </div>
        </div>`;
      }
      function updateSongAudioUi() {
        const audio = $("#song-audio");
        const project = activeSongProject();
        if (!audio || !project) return;
        const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
        const currentTime = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
        const seek = $("#song-seek");
        if (seek) { seek.max = String(duration || 100); seek.value = String(Math.min(currentTime, duration || 100)); }
        const time = $("#song-time");
        if (time) time.textContent = `${formatTime(currentTime)} / ${formatTime(duration)}`;
        const toggle = document.querySelector('[data-action="song-toggle"]');
        if (toggle) toggle.textContent = audio.paused ? "▶ Play song" : "■ Pause song";
        const stateNode = $("#song-audio-state");
        const speedLabel = SonoraPractice.normalizeSpeed(state.songSpeed) !== 1 ? ` · ${SonoraPractice.normalizeSpeed(state.songSpeed)}×` : "";
        if (stateNode && audio.error) stateNode.textContent = "This audio could not play directly. Open the source or upload the file again.";
        else if (stateNode && !audio.paused) stateNode.textContent = `Playing original song · ${formatTime(currentTime)}${speedLabel}`;
        else if (stateNode && duration) stateNode.textContent = "Press play to hear the full song.";
        highlightSongChord();
      }
      function highlightSongChord(explicitMeasure = null, explicitBeat = null) {
        const project = activeSongProject();
        if (!project) return;
        const audio = $("#song-audio");
        let measure = explicitMeasure;
        let beat = explicitBeat;
        if (measure == null) {
          if (!audio || !Number.isFinite(audio.currentTime)) return;
          const barBeats = beatsInBar(project);
          const globalBeat = audio.currentTime * project.tempo / 60;
          measure = Math.floor(globalBeat / barBeats) + 1;
          beat = globalBeat % barBeats;
        }
        const timeline = buildChordTimeline(project);
        const active = chordAt(timeline, measure, beat);
        const currentName = active?.name || "—";
        const label = $("#song-current-chord");
        if (label) label.textContent = currentName;
        $$("#chord-timeline .chord-step").forEach(element => {
          const selected = Number(element.dataset.measure) === measure && active && Number(element.dataset.beat) === Number(active.beat);
          element.classList.toggle("is-current", Boolean(selected));
        });
      }
      function bindSongAudioElement(audio, project) {
        if (!audio || audio.dataset.songBound === "1") return;
        audio.dataset.songBound = "1";
        audio.addEventListener("loadedmetadata", () => { audio.playbackRate = SonoraPractice.normalizeSpeed(state.songSpeed); updateSongAudioUi(); });
        audio.addEventListener("timeupdate", () => {
          if (state.songLoop) {
            const projectNow = activeSongProject();
            const times = projectNow ? songLoopTimesFor(projectNow) : null;
            if (times && audio.currentTime >= times.endSeconds - 0.02) {
              try { audio.currentTime = times.startSeconds; } catch (_) { /* metadata may not be ready */ }
            }
          }
          updateSongAudioUi();
        });
        audio.addEventListener("play", updateSongAudioUi);
        audio.addEventListener("pause", updateSongAudioUi);
        audio.addEventListener("ended", () => {
          if (state.songLoop) {
            const projectNow = activeSongProject();
            const times = projectNow ? songLoopTimesFor(projectNow) : null;
            if (times) {
              try { audio.currentTime = times.startSeconds; } catch (_) { /* metadata may not be ready */ }
              audio.play().catch(() => {});
              return;
            }
          }
          updateSongAudioUi();
        });
        audio.addEventListener("error", () => {
          const stateNode = $("#song-audio-state");
          if (stateNode) stateNode.textContent = "This audio could not play directly. Open the source or upload the file again.";
        });
      }
      function hydrateSongAudio() {
        const audio = $("#song-audio");
        const project = activeSongProject();
        if (!audio || !project) return;
        bindSongAudioElement(audio, project);
        if (!audioSourceFor(project) && project.source?.audioStored) {
          if (state.songHydrating === project.id) return;
          state.songHydrating = project.id;
          loadSongAudio(project.id).then(blob => {
            if (state.songHydrating === project.id) state.songHydrating = null;
            if (!blob) {
              const stateNode = $("#song-audio-state");
              if (stateNode) stateNode.textContent = "Saved audio was not found in this browser. Upload the song again to play it.";
              return;
            }
            if (!state.songAudioUrls[project.id]) state.songAudioUrls[project.id] = URL.createObjectURL(blob);
            const currentAudio = $("#song-audio");
            if (currentAudio && activeSongProject()?.id === project.id) {
              currentAudio.src = state.songAudioUrls[project.id];
              bindSongAudioElement(currentAudio, project);
              updateSongAudioUi();
            } else render();
          }).catch(error => {
            state.songHydrating = null;
            const stateNode = $("#song-audio-state");
            if (stateNode) stateNode.textContent = `Saved audio could not be loaded: ${error.message}`;
          });
        } else {
          updateSongAudioUi();
        }
      }
      function cancelSongCountIn(audio = null) {
        const active = state.songCountInToken;
        state.songCountInToken = null;
        if (active) { clearTimeout(active.timeout); clearInterval(active.interval); }
        if (audio) audio.pause();
        const toggle = document.querySelector('[data-action="song-toggle"]');
        if (toggle) toggle.textContent = "▶ Play song";
      }
      async function startSongAudioPlayback(audio, project) {
        const times = songLoopTimesFor(project);
        audio.playbackRate = SonoraPractice.normalizeSpeed(state.songSpeed);
        if (state.songLoop) {
          const at = Number(audio.currentTime) || 0;
          if (at < times.startSeconds - .05 || at >= times.endSeconds - .02) {
            try { audio.currentTime = times.startSeconds; } catch (_) { /* metadata may not be ready */ }
          }
        }
        await audio.play();
        updateSongAudioUi();
      }
      async function playSongCountIn(project, audio) {
        const speed = SonoraPractice.normalizeSpeed(state.songSpeed);
        const beats = Math.max(1, Math.round(SonoraPractice.meterBeats(project.meter)));
        const bpm = SonoraPractice.effectiveTempo(project.tempo, null, speed);
        const secondsPerBeat = 60 / Math.max(20, bpm);
        const active = { timeout: null, interval: null };
        state.songCountInToken = active;
        const stateNode = $("#song-audio-state");
        const toggle = document.querySelector('[data-action="song-toggle"]');
        if (toggle) toggle.textContent = "Cancel count-in";
        try {
          await prepareAudioContext();
          const master = createPlaybackMaster();
          const now = state.audio.currentTime + .05;
          for (let beat = 0; beat < beats; beat++) scheduleMetronomeClick(now + beat * secondsPerBeat, beat === 0, master);
          setTimeout(() => { try { master.disconnect(); } catch (_) { /* already disconnected */ } }, Math.ceil((beats * secondsPerBeat + .5) * 1000));
        } catch (_) { /* The count-in can stay silent if audio output is blocked. */ }
        let remaining = beats;
        if (stateNode) stateNode.textContent = `Count-in · ${remaining}`;
        active.interval = setInterval(() => {
          remaining -= 1;
          if (stateNode) stateNode.textContent = remaining > 0 ? `Count-in · ${remaining}` : "Starting the song…";
        }, secondsPerBeat * 1000);
        active.timeout = setTimeout(async () => {
          clearInterval(active.interval);
          if (state.songCountInToken !== active) return;
          state.songCountInToken = null;
          try { await startSongAudioPlayback(audio, project); }
          catch (error) { showToast(`Could not play the song: ${error.message}`); }
        }, Math.round(beats * secondsPerBeat * 1000));
      }
      async function toggleSongAudio() {
        const audio = $("#song-audio");
        const project = activeSongProject();
        if (!audio || !project) return;
        if (!audio.getAttribute("src")) { showToast("The song audio is still loading or is not available. Upload the file again if needed."); return; }
        if (state.songCountInToken) { cancelSongCountIn(audio); updateSongAudioUi(); return; }
        try {
          if (!audio.paused) { audio.pause(); updateSongAudioUi(); return; }
          audio.playbackRate = SonoraPractice.normalizeSpeed(state.songSpeed);
          if (state.songCountIn) { await playSongCountIn(project, audio); return; }
          await startSongAudioPlayback(audio, project);
        } catch (error) {
          showToast(`Could not play the song: ${error.message}`);
        }
      }
      function seekSong(measure, beat) {
        const audio = $("#song-audio");
        const project = activeSongProject();
        if (!audio || !project) return;
        if (!audio.getAttribute("src")) { showToast("Load or upload the song audio before seeking."); return; }
        const seconds = ((Number(measure) - 1) * beatsInBar(project) + Number(beat)) * 60 / project.tempo;
        try { audio.currentTime = Math.max(0, seconds); } catch (_) { /* Metadata may not be loaded yet. */ }
        highlightSongChord(Number(measure), Number(beat));
        updateSongAudioUi();
      }
      async function searchSongs() {
        const query = $("#song-search-query")?.value.trim() || "";
        if (query.length < 2) { showToast("Enter at least two characters to search."); return; }
        state.songError = "";
        state.lastSongQuery = query;
        state.songSearchResults = [];
        state.songTracks = null;
        state.songPreview = null;
        const resultNode = $("#song-results");
        if (resultNode) resultNode.innerHTML = `<div class="result-empty">Searching full songs in the Internet Archive…</div>`;
        try {
          const response = await apiRequest(`/api/songs/search?q=${encodeURIComponent(query)}`);
          state.songSearchResults = response.results || [];
          state.songTracks = null;
          render();
          const input = $("#song-search-query");
          if (input) { input.value = query; input.focus(); }
        } catch (error) {
          state.songError = error.message;
          render();
        }
      }
      async function loadSongTracks(identifier) {
        state.songError = "";
        state.songPreview = null;
        state.songActiveTrack = null;
        const query = $("#song-search-query")?.value || state.lastSongQuery || "";
        state.lastSongQuery = query;
        try {
          const response = await apiRequest(`/api/songs/tracks?identifier=${encodeURIComponent(identifier)}`);
          state.songTracks = response;
          render();
          const input = $("#song-search-query");
          if (input) input.value = query;
        } catch (error) {
          state.songError = error.message;
          render();
        }
      }
      function previewSongTrack(name) {
        const track = state.songTracks?.tracks?.find(item => item.name === name);
        if (!track) return;
        state.songActiveTrack = track.name;
        state.songPreview = track;
        state.lastSongQuery = $("#song-search-query")?.value || state.lastSongQuery || "";
        render();
        const input = $("#song-search-query");
        if (input) input.value = state.lastSongQuery || "";
      }
      function trackFromButton(button) {
        const name = button?.dataset.trackName;
        const track = state.songTracks?.tracks?.find(item => item.name === name);
        if (!track) { showToast("Choose a track from the archive item first."); return null; }
        return track;
      }
      async function analyzeArchiveSong(button) {
        const track = trackFromButton(button);
        const info = state.songTracks;
        if (!track || !info) return;
        if (!state.apiHealth) await checkBackend();
        const songSignIn = authHelpers().signInNotice(state.apiHealth, state.cloud);
        if (songSignIn) { state.songError = songSignIn; updateAuthUi(); openSignIn(); render(); return; }
        state.songError = "";
        state.songActiveTrack = track.name;
        state.songPreview = null;
        state.songLoading = true;
        render();
        setSongProgress({ stage: "queued", percent: 2, message: "Sending the song for analysis.", canCancel: true });
        try {
          const form = new FormData();
          form.append("identifier", info.identifier);
          form.append("file", track.name);
          form.append("title", track.title || track.name);
          form.append("artist", info.artist || "");
          form.append("stream_url", track.streamUrl || "");
          form.append("instrument", state.songAnalyzeInstrument || "Auto");
          const created = await apiRequest("/api/songs/analyze", { method: "POST", body: form });
          state.songJob = created;
          setSongProgress(created);
          const response = await pollJob(created.id, setSongProgress);
          const project = normalizeProject(response.score);
          project.title = String(track.title || project.title).slice(0, 100);
          project.composer = String(info.artist || project.composer).slice(0, 100);
          project.source = response.source || { kind: "song", identifier: info.identifier, filename: track.name, audioUrl: track.streamUrl };
          project.analysis = response.confidence || project.analysis || null;
          if (Array.isArray(response.chords)) project.chords = response.chords;
          state.projects.unshift(project);
          state.currentId = project.id;
          state.songProjectId = project.id;
          state.songMode = "medium";
          state.songInstrument = project.playbackSound || "Piano";
          state.songView = project.instrument === "Guitar" ? "tab" : "notation";
          state.songLoading = false;
          state.songJob = null;
          state.songShowAll = false;
          persist();
          render();
          const guessText = project.instrumentDetection ? ` Instrument guess: ${project.instrumentDetection.instrument} (${Math.round((Number(project.instrumentDetection.confidence) || 0) * 100)}%).` : "";
          showToast(`${jobStoreHelpers().countText(project.notes.length, "note")} detected across ${jobStoreHelpers().countText(project.measureCount, "measure")}.${guessText} Chords and modes are ready.`);
        } catch (error) {
          state.songLoading = false;
          state.songError = error.message;
          setSongProgress(null);
          render();
          if (state.needsSignIn) openSignIn();
        }
      }
      async function analyzeSongUpload() {
        if (!state.apiHealth) await checkBackend();
        const songSignIn = authHelpers().signInNotice(state.apiHealth, state.cloud);
        if (songSignIn) { state.songError = songSignIn; updateAuthUi(); openSignIn(); render(); return; }
        const file = $("#song-file")?.files?.[0];
        if (!file) { showToast("Choose an audio file to analyze."); return; }
        const ext = file.name.split(".").pop().toLowerCase();
        const audioExts = ["wav", "mp3", "m4a", "flac", "ogg", "aiff", "aif"];
        const videoExts = ["mp4", "mov", "m4v", "mkv", "webm", "avi"];
        if (!audioExts.includes(ext) && !videoExts.includes(ext)) { showToast("Choose a WAV, MP3, M4A, FLAC, OGG, AIFF, MP4, MOV, MKV, WebM, or AVI file."); return; }
        const title = $("#song-title")?.value.trim() || file.name.replace(/\.[^.]+$/, "");
        const instrument = $("#song-instrument")?.value || "Auto";
        state.songError = "";
        state.songLoading = true;
        state.songAnalyzeInstrument = instrument;
        render();
        setSongProgress({ stage: "queued", percent: 2, message: "Uploading the song.", canCancel: true });
        try {
          const form = new FormData();
          form.append("file", file);
          form.append("kind", videoExts.includes(ext) ? "video" : "audio");
          form.append("title", title);
          form.append("instrument", instrument);
          const created = await apiRequest("/api/jobs", { method: "POST", body: form });
          state.songJob = created;
          setSongProgress(created);
          const response = await pollJob(created.id, setSongProgress);
          const project = normalizeProject(response.score);
          project.title = title.slice(0, 100);
          project.source = { kind: "song", filename: file.name, title: project.title, audioStored: true, mediaKind: videoExts.includes(ext) ? "video" : "audio" };
          project.analysis = response.confidence || null;
          if (Array.isArray(response.chords)) project.chords = response.chords;
          state.projects.unshift(project);
          state.currentId = project.id;
          state.songProjectId = project.id;
          state.songMode = "medium";
          state.songInstrument = project.playbackSound || "Piano";
          state.songView = project.instrument === "Guitar" ? "tab" : "notation";
          state.songAudioUrls[project.id] = URL.createObjectURL(file);
          try { await saveSongAudio(project.id, file); } catch (error) { showToast(`Song audio could not be saved for later: ${error.message}`); }
          state.songLoading = false;
          state.songJob = null;
          state.songShowAll = false;
          persist();
          render();
          const guessText = project.instrumentDetection ? ` Instrument guess: ${project.instrumentDetection.instrument} (${Math.round((Number(project.instrumentDetection.confidence) || 0) * 100)}%).` : "";
          showToast(`${project.notes.length} notes detected.${guessText} Play the original song, switch modes, and check the chord chart.`);
        } catch (error) {
          state.songLoading = false;
          state.songError = error.message;
          setSongProgress(null);
          render();
          if (state.needsSignIn) openSignIn();
        }
      }
      async function cancelSongJob() {
        const job = state.songJob;
        if (!job?.id) return;
        try {
          const cancelled = await apiRequest(`/api/jobs/${encodeURIComponent(job.id)}/cancel`, { method: "POST" });
          state.songJob = cancelled;
          setSongProgress(cancelled);
        } catch (error) { showToast(error.message); }
      }
      function saveSongMode() {
        const project = activeSongProject();
        if (!project) return;
        const arrangement = arrangementProject(project, state.songMode);
        const copy = normalizeProject({
          ...arrangement,
          title: `${project.title} — ${SONG_MODES[state.songMode].label}`.slice(0, 100),
          composer: project.composer,
          instrument: state.songInstrument === "Synth" ? "Piano" : state.songInstrument,
          playbackSound: state.songInstrument
        });
        copy.notes = SonoraInstruments.annotateInstrumentNotes(copy.instrument, copy.notes, guitarOptions());
        copy.source = { kind: "song-mode", from: project.title, mode: state.songMode };
        state.projects.unshift(copy);
        state.currentId = copy.id;
        state.view = "studio";
        state.undo = [];
        state.redo = [];
        persist();
        render();
        showToast(`${SONG_MODES[state.songMode].label} arrangement saved as a new score.`);
      }
      // ---- External piano: shared MIDI engine + Web MIDI bridge ----
      const MIDI_PREFS_KEY = "sonora.midi-prefs.v1";
      const SESSION_KEY = "sonora.session.v1";
      let midiBridge = null;
      let midiPlayer = null;
      const blankMidiProgress = () => ({ percent: 0, measure: 1, beat: 0, playheadSeconds: 0 });

      function loadMidiPrefs() {
        const p = state.externalPiano;
        try {
          const data = JSON.parse(localStorage.getItem(MIDI_PREFS_KEY) || "null");
          if (!data || typeof data !== "object") return;
          p.selectedId = typeof data.selectedId === "string" ? data.selectedId.slice(0, 200) : "";
          p.tempo = data.tempo == null || data.tempo === "" ? null : (Number(data.tempo) > 0 ? SonoraMidi.clampTempo(data.tempo, 96) : null);
          p.velocity = SonoraMidi.clampVelocityPercent(data.velocity);
          p.transpose = SonoraMidi.clampTranspose(data.transpose);
          p.hand = SonoraMidi.normalizeHand(data.hand);
          p.partId = typeof data.partId === "string" && data.partId ? data.partId.slice(0, 60) : "all";
          p.staff = SonoraMidi.normalizeStaff(data.staff);
        } catch (_) { /* Optional preferences. */ }
      }
      function saveMidiPrefs() {
        const p = state.externalPiano;
        try {
          localStorage.setItem(MIDI_PREFS_KEY, JSON.stringify({ selectedId: p.selectedId, tempo: p.tempo, velocity: p.velocity, transpose: p.transpose, hand: p.hand, partId: p.partId, staff: p.staff }));
        } catch (_) { /* Local storage can be full or blocked. */ }
      }
      function saveSession() {
        try { localStorage.setItem(SESSION_KEY, JSON.stringify({ view: state.view })); } catch (_) { /* Optional session state. */ }
      }
      function restoreSessionView() {
        try {
          const data = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
          const view = data && data.view;
          if (["studio", "library", "practice", "songs"].includes(view) && (view !== "practice" || current())) state.view = view;
        } catch (_) { /* Optional session state. */ }
      }

      function externalPianoTimeline(project) {
        const p = state.externalPiano;
        const parts = SonoraParts.ensureProjectParts(project);
        const partId = p.partId === "all" || parts.some(part => part.id === p.partId) ? p.partId : "all";
        const notes = partId === "all"
          ? SonoraParts.audibleNotes(project)
          : (project.notes || []).filter(note => String(note.part || parts[0].id) === partId);
        return SonoraMidi.buildTimeline(project, {
          notes,
          hand: p.hand,
          staff: p.staff,
          tempo: p.tempo == null ? undefined : p.tempo,
          velocityScale: p.velocity / 100,
          transpose: p.transpose
        });
      }
      function refreshExternalPianoSummary(project) {
        if (!project || project.instrument !== "Piano") return;
        const p = state.externalPiano;
        const parts = SonoraParts.ensureProjectParts(project);
        if (p.partId !== "all" && !parts.some(part => part.id === p.partId)) p.partId = "all";
        const timeline = externalPianoTimeline(project);
        let lastMeasure = 0;
        for (const note of timeline.notes) lastMeasure = Math.max(lastMeasure, note.measure || 0);
        p.summary = {
          noteCount: timeline.totalNotes,
          measureCount: timeline.totalNotes ? Math.max(1, lastMeasure) : 0,
          durationSeconds: timeline.durationSeconds,
          channels: timeline.channelsUsed,
          hasPedal: timeline.hasPedal,
          skipped: timeline.skippedNotes
        };
        p.canPlay = timeline.totalNotes > 0;
      }
      function renderExternalPiano(project) {
        if (!project || project.instrument !== "Piano") return "";
        const p = state.externalPiano;
        const parts = SonoraParts.ensureProjectParts(project);
        if (p.partId !== "all" && !parts.some(part => part.id === p.partId)) p.partId = "all";
        const counts = new Map();
        for (const note of project.notes || []) {
          const id = String(note.part || parts[0].id);
          counts.set(id, (counts.get(id) || 0) + 1);
        }
        const panelParts = parts.map(part => Object.assign({}, part, { count: counts.get(part.id) || 0 }));
        refreshExternalPianoSummary(project);
        return SonoraMidiPanel.render(project, {
          supported: p.supported !== false,
          status: p.supported === false ? "unsupported" : p.status,
          devices: p.devices,
          selectedId: p.selectedId,
          connectedName: p.connectedName,
          playing: p.playing,
          paused: p.paused,
          progress: p.progress,
          tempo: p.tempo == null ? project.tempo : p.tempo,
          velocity: p.velocity,
          transpose: p.transpose,
          hand: p.hand,
          partId: p.partId,
          staff: p.staff,
          parts: panelParts,
          summary: p.summary,
          message: p.message
        });
      }

      function ensureExternalPianoBridge() {
        if (midiBridge) return midiBridge;
        midiBridge = SonoraMidi.createWebMidiBridge({ autoReconnect: true });
        const initial = midiBridge.getState();
        state.externalPiano.supported = initial.supported;
        if (!initial.supported) { state.externalPiano.status = "unsupported"; state.externalPiano.message = initial.message; }
        midiBridge.subscribe(handleMidiBridgeState);
        midiPlayer = SonoraMidi.createMidiPlayer({
          send: (bytes, timestamp) => midiBridge.send(bytes, timestamp),
          clear: () => midiBridge.clear(),
          canClear: () => midiBridge.canClear(),
          now: () => (typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now())
        }, {
          lookaheadMs: 250,
          tickMs: 20,
          onTick: handleMidiPlayerTick,
          onStateChange: handleMidiPlayerState,
          onError: handleMidiPlayerError
        });
        return midiBridge;
      }

      function applyMidiPlayerState(playerState) {
        const p = state.externalPiano;
        const running = playerState.status === "playing" || playerState.status === "paused";
        p.playing = running;
        p.paused = playerState.status === "paused";
        p.progress = {
          percent: Number.isFinite(playerState.percent) ? playerState.percent : 0,
          measure: Number.isFinite(playerState.measure) ? playerState.measure : 1,
          beat: Number.isFinite(playerState.localBeat) ? playerState.localBeat : 0,
          playheadSeconds: Number.isFinite(playerState.playheadSeconds) ? playerState.playheadSeconds : 0
        };
        if (!running) p.playingProjectId = null;
      }
      function handleMidiPlayerTick(playerState) {
        applyMidiPlayerState(playerState);
        updateExternalPianoTransportDom();
      }
      function handleMidiPlayerState(playerState) {
        applyMidiPlayerState(playerState);
        if (playerState.status === "finished") state.externalPiano.message = "Playback finished.";
        updateExternalPianoStatusDom();
        updateExternalPianoTransportDom();
      }
      function handleMidiPlayerError() {
        const p = state.externalPiano;
        p.playing = false;
        p.paused = false;
        p.playingProjectId = null;
        p.progress = blankMidiProgress();
        p.message = "Connection to the piano was lost mid-song. Playback stopped.";
        syncExternalPianoDom();
      }

      function updateExternalPianoStatusDom() {
        const root = $("#external-piano");
        if (!root) return;
        const p = state.externalPiano;
        const connected = p.status === "connected" && p.supported !== false;
        root.dataset.midiStatus = p.status;
        const pill = $("#midi-status-pill");
        if (pill) {
          pill.textContent = connected && p.connectedName ? `Connected · ${p.connectedName}` : SonoraMidiPanel.statusLabel(p.status);
          pill.classList.toggle("green", connected);
        }
        const text = $("#midi-status-text");
        if (text) text.textContent = p.message || (connected ? `Connected to ${p.connectedName || "MIDI output"}. Ready to play.` : (SonoraMidiPanel.DEFAULT_MESSAGES[p.status] || SonoraMidiPanel.DEFAULT_MESSAGES.idle));
      }
      function updateExternalPianoTransportDom() {
        const root = $("#external-piano");
        if (!root) return;
        const p = state.externalPiano;
        const supported = p.supported !== false;
        const connected = p.status === "connected" && supported;
        const requesting = p.status === "requesting" || p.status === "connecting";
        const setDisabled = (action, disabled) => {
          const button = root.querySelector(`[data-action="${action}"]`);
          if (button) button.disabled = Boolean(disabled);
        };
        setDisabled("midi-connect", !supported || requesting);
        setDisabled("midi-scan", !supported || requesting);
        setDisabled("midi-disconnect", !connected);
        setDisabled("midi-test-note", !connected);
        setDisabled("midi-play", !connected || !p.canPlay || p.playing);
        setDisabled("midi-pause", !(connected && p.playing && !p.paused));
        setDisabled("midi-resume", !(connected && p.playing && p.paused));
        setDisabled("midi-stop", !p.playing);
        setDisabled("midi-panic", !connected);
        const connectButton = root.querySelector("#midi-connect-button");
        if (connectButton) connectButton.textContent = connected ? "Reconnect" : "Connect piano";
        for (const button of root.querySelectorAll(".midi-hand-button")) {
          const active = button.dataset.hand === p.hand;
          button.classList.toggle("active", active);
          button.setAttribute("aria-pressed", String(active));
        }
        const percent = Math.max(0, Math.min(100, Number(p.progress?.percent) || 0));
        const bar = $("#midi-progress");
        if (bar) bar.style.width = `${percent}%`;
        const wrap = root.querySelector('.playback-progress[role="progressbar"]');
        if (wrap) wrap.setAttribute("aria-valuenow", String(Math.round(percent)));
        const position = $("#midi-position");
        if (position) position.textContent = `${SonoraMidiPanel.formatPosition(p.progress)} · ${SonoraMidiPanel.formatTime(p.progress?.playheadSeconds)} / ${SonoraMidiPanel.formatTime(p.summary?.durationSeconds || 0)}`;
        const summary = $("#midi-summary");
        if (summary) summary.textContent = SonoraMidiPanel.summaryText(p.summary);
      }
      function syncExternalPianoDom() {
        const root = $("#external-piano");
        if (!root) return;
        const p = state.externalPiano;
        const supported = p.supported !== false;
        const requesting = p.status === "requesting" || p.status === "connecting";
        const deviceSelect = $("#midi-device");
        if (deviceSelect) {
          const devices = Array.isArray(p.devices) ? p.devices : [];
          const signature = JSON.stringify(devices.map(device => [device.id, device.name, device.manufacturer, device.kind, device.kindLabel]));
          if (deviceSelect.dataset.signature !== signature) {
            deviceSelect.dataset.signature = signature;
            deviceSelect.textContent = "";
            if (!devices.length) {
              const option = document.createElement("option");
              option.value = "";
              option.textContent = supported ? "No MIDI outputs found — press Scan devices" : "Web MIDI is unavailable in this browser";
              deviceSelect.appendChild(option);
            } else {
              for (const device of devices) {
                const option = document.createElement("option");
                option.value = String(device.id);
                option.textContent = `${device.name || "MIDI output"}${device.manufacturer ? ` · ${device.manufacturer}` : ""} [${device.kindLabel || SonoraMidiPanel.kindLabel(device.kind)}]`;
                deviceSelect.appendChild(option);
              }
            }
          }
          const match = Array.from(deviceSelect.options).find(option => option.value === (p.selectedId || ""));
          deviceSelect.value = match ? p.selectedId : (devices.length ? deviceSelect.options[0].value : "");
          deviceSelect.disabled = !supported || requesting;
        }
        const tempoInput = $("#midi-tempo");
        const project = current();
        if (tempoInput && project && !requesting) tempoInput.value = String(Math.round(p.tempo == null ? project.tempo : p.tempo));
        const velocityInput = $("#midi-velocity");
        if (velocityInput) {
          velocityInput.value = String(p.velocity);
          const output = $("#midi-velocity-value");
          if (output) output.textContent = `${p.velocity}%`;
        }
        const transposeInput = $("#midi-transpose");
        if (transposeInput) transposeInput.value = String(p.transpose);
        const partInput = $("#midi-part");
        if (partInput) {
          const selected = Array.from(partInput.options).some(option => option.value === p.partId) ? p.partId : "all";
          partInput.value = selected;
        }
        const staffInput = $("#midi-staff");
        if (staffInput) staffInput.value = p.staff || "all";
        updateExternalPianoStatusDom();
        updateExternalPianoTransportDom();
      }
      function handleMidiBridgeState(bridgeState) {
        const p = state.externalPiano;
        const wasRunning = p.playing || p.paused;
        p.supported = bridgeState.supported;
        p.status = bridgeState.supported ? bridgeState.status : "unsupported";
        p.devices = Array.isArray(bridgeState.devices) ? bridgeState.devices.map(device => Object.assign({}, device)) : [];
        p.connectedId = bridgeState.connectedId || "";
        p.connectedName = bridgeState.connectedName || "";
        if (p.connectedId) p.selectedId = p.connectedId;
        else if (!p.devices.length) p.selectedId = "";
        else if (!p.devices.some(device => device.id === p.selectedId)) p.selectedId = bridgeState.selectedId || p.devices[0].id;
        p.message = bridgeState.message || p.message;
        if (wasRunning && p.status !== "connected") {
          if (midiPlayer) { try { midiPlayer.stop(); } catch (_) { /* Best effort. */ } }
          p.playing = false;
          p.paused = false;
          p.playingProjectId = null;
          p.progress = blankMidiProgress();
          p.message = p.status === "disconnected"
            ? "Piano disconnected mid-song. Playback stopped and held notes were released. Reconnect when the piano is available again."
            : (bridgeState.message || "MIDI connection error. Playback stopped.");
        }
        saveMidiPrefs();
        syncExternalPianoDom();
      }

      function stopExternalPianoPlayback(message = "Playback stopped. All notes released.") {
        const p = state.externalPiano;
        let stopped = false;
        if (midiPlayer) { try { stopped = midiPlayer.stop(); } catch (_) { /* Best effort. */ } }
        p.playing = false;
        p.paused = false;
        p.playingProjectId = null;
        p.progress = blankMidiProgress();
        if (stopped && message) p.message = message;
        syncExternalPianoDom();
        return stopped;
      }
      function startExternalPianoPlayback() {
        const project = current();
        if (!project || project.instrument !== "Piano") return;
        const p = state.externalPiano;
        ensureExternalPianoBridge();
        if (!midiBridge || midiBridge.getState().status !== "connected") {
          p.message = "Connect the piano before pressing Play on piano.";
          syncExternalPianoDom();
          return;
        }
        const timeline = externalPianoTimeline(project);
        if (!timeline.totalNotes) {
          p.message = "No playable notes for this selection.";
          syncExternalPianoDom();
          return;
        }
        if (playbackSessionActive()) stopPlayback(false);
        midiPlayer.load(timeline);
        p.playingProjectId = project.id;
        if (midiPlayer.play()) {
          p.message = `Sending ${timeline.totalNotes} notes to ${p.connectedName || "the piano"}…`;
          syncExternalPianoDom();
        } else {
          p.message = "Could not start piano playback.";
          syncExternalPianoDom();
        }
      }
      function setExternalPianoHand(value) {
        const p = state.externalPiano;
        const hand = SonoraMidi.normalizeHand(value);
        if (p.hand === hand) return;
        if (p.playing || p.paused) stopExternalPianoPlayback("Playback stopped because the hand selection changed.");
        p.hand = hand;
        saveMidiPrefs();
        const project = current();
        if (project && project.instrument === "Piano") refreshExternalPianoSummary(project);
        render();
      }
      function handleExternalPianoSettingChange(input) {
        const p = state.externalPiano;
        if (p.playing || p.paused) stopExternalPianoPlayback("Playback stopped because the piano settings changed.");
        if (input.id === "midi-tempo") {
          const value = Number(input.value);
          p.tempo = Number.isFinite(value) && value > 0 ? SonoraMidi.clampTempo(value, 96) : null;
        } else if (input.id === "midi-velocity") {
          p.velocity = SonoraMidi.clampVelocityPercent(input.value);
        } else if (input.id === "midi-transpose") {
          p.transpose = SonoraMidi.clampTranspose(input.value);
        } else if (input.id === "midi-part") {
          const project = current();
          const parts = project ? SonoraParts.ensureProjectParts(project) : [];
          const value = input.value || "all";
          p.partId = value === "all" || parts.some(part => part.id === value) ? value : "all";
        } else if (input.id === "midi-staff") {
          p.staff = SonoraMidi.normalizeStaff(input.value);
        }
        saveMidiPrefs();
        const project = current();
        if (project && project.instrument === "Piano") refreshExternalPianoSummary(project);
        render();
      }
      function handleMidiAction(name, action) {
        const project = current();
        if (!project || project.instrument !== "Piano") return;
        ensureExternalPianoBridge();
        const fail = error => {
          state.externalPiano.message = error && error.message ? error.message : "MIDI request failed.";
          syncExternalPianoDom();
        };
        if (name === "midi-hand") { setExternalPianoHand(action.dataset.hand); return; }
        if (name === "midi-scan") { Promise.resolve(midiBridge.scan()).catch(fail); return; }
        if (name === "midi-connect") {
          const select = $("#midi-device");
          const deviceId = state.externalPiano.selectedId || (select && select.value) || "";
          state.externalPiano.selectedId = deviceId;
          Promise.resolve(midiBridge.connect(deviceId)).catch(fail);
          return;
        }
        if (name === "midi-disconnect") {
          if (state.externalPiano.playing || state.externalPiano.paused) stopExternalPianoPlayback("Playback stopped before disconnecting.");
          midiBridge.disconnect();
          saveMidiPrefs();
          return;
        }
        if (name === "midi-test-note") {
          try {
            midiBridge.testNote(60, 80, 350);
            state.externalPiano.message = `Test note sent to ${state.externalPiano.connectedName || "the piano"} (C4, 350 ms).`;
            syncExternalPianoDom();
          } catch (error) { fail(error); }
          return;
        }
        if (name === "midi-play") { startExternalPianoPlayback(); return; }
        if (name === "midi-pause") {
          if (midiPlayer && midiPlayer.pause()) {
            state.externalPiano.message = "Playback paused. Held notes were released.";
            syncExternalPianoDom();
          }
          return;
        }
        if (name === "midi-resume") {
          if (midiPlayer) {
            const resumed = midiPlayer.resume();
            if (resumed && midiPlayer.getState().status !== "finished") state.externalPiano.message = `Resuming on ${state.externalPiano.connectedName || "the piano"}…`;
            syncExternalPianoDom();
          }
          return;
        }
        if (name === "midi-stop") { stopExternalPianoPlayback("Playback stopped. All notes released."); return; }
        if (name === "midi-panic") {
          if (midiPlayer) { midiPlayer.panic(); state.externalPiano.message = "All notes off sent to the piano."; }
          state.externalPiano.playing = false;
          state.externalPiano.paused = false;
          state.externalPiano.playingProjectId = null;
          state.externalPiano.progress = blankMidiProgress();
          syncExternalPianoDom();
        }
      }

      function render() {
        const activeForMidi = current();
        const midiState = state.externalPiano;
        if (midiPlayer && (midiState.playing || midiState.paused)) {
          const scoreChanged = !activeForMidi || activeForMidi.instrument !== "Piano" || (midiState.playingProjectId && activeForMidi.id !== midiState.playingProjectId);
          stopExternalPianoPlayback(scoreChanged ? "Playback stopped because the score changed." : "Playback stopped because the score or piano settings changed.");
        }
        const titles = { studio: "Studio", library: "My scores", practice: "Practice", songs: "Songs", discover: "Songs" };
        $("#breadcrumb").textContent = titles[state.view] || "Studio";
        $$(".nav-item").forEach(button => {
          const active = button.dataset.view === state.view || (state.view === "discover" && button.dataset.view === "songs");
          button.classList.toggle("active", active);
          if (active) button.setAttribute("aria-current", "page");
          else button.removeAttribute("aria-current");
        });
        const project = current();
        if (project) SonoraParts.ensureProjectParts(project);
        $("#view-root").innerHTML = state.view === "library" ? renderLibrary() : state.view === "practice" ? renderPractice(project) : state.view === "songs" || state.view === "discover" ? renderSongs() : renderStudio(project);
        $("#recent-projects").innerHTML = state.projects.slice(0, 8).map(item => `<button class="project-shortcut ${item.id === state.currentId ? "current" : ""}" type="button" data-shortcut="${esc(item.id)}" title="${esc(item.title)}"><span class="project-dot"></span>${esc(item.title)}</button>`).join("") || `<span class="project-shortcut">No scores yet</span>`;
        if (state.view === "songs" || state.view === "discover") hydrateSongAudio();
        if (state.view === "practice") $$(".practice-note").forEach(button => button.classList.toggle("is-current", button.dataset.noteId === state.practiceFocusId));
        centerGuideDiagrams();
        if (state.playing) highlightPlayback();
      }
      function setView(view) {
        if (!["studio", "library", "practice", "songs", "discover"].includes(view)) return;
        if (playbackSessionActive() && view !== state.view) stopPlayback(false);
        if (state.externalPiano.playing || state.externalPiano.paused) stopExternalPianoPlayback("Playback stopped.");
        if (view !== "practice" && state.micListening) stopMicCoach(false);
        if (state.songCountInToken && view !== state.songs && view !== "discover") cancelSongCountIn($("#song-audio"));
        const audio = $("#song-audio");
        if (audio && !audio.paused) audio.pause();
        state.view = view;
        state.selectedNoteIds = new Set();
        saveSession();
        render();
      }
      function addNote(chord = false) {
        const project = current();
        if (!project) { showToast("Create a score first."); return; }
        snapshot();
        const notes = sortedNotes(project);
        const last = notes.at(-1);
        const lastEvent = [...notes, ...(project.rests || [])].sort((a, b) => a.measure - b.measure || a.beat - b.beat).at(-1);
        const bar = beatsInBar(project);
        let measure = lastEvent ? lastEvent.measure : 1;
        let beat = lastEvent ? lastEvent.beat + lastEvent.duration : 0;
        if (chord && last) beat = last.beat;
        while (beat >= bar) { beat -= bar; measure++; }
        let pitch = "C4";
        if (last) {
          const midi = noteMidi(last.pitch);
          pitch = midi == null ? "C4" : pitchFromMidi(Math.min(96, midi + (chord ? 4 : 2)));
        }
        project.notes.push({ id: uid(), pitch, measure, beat, duration: last?.duration || 1, hand: chord ? (last?.hand === "L" ? "R" : "L") : "R", part: last?.part || SonoraParts.ensureProjectParts(project)[0].id, finger: "", dynamic: last?.dynamic || "mf" });
        state.notePage = Math.floor(Math.max(0, sortedNotes(project).findIndex(note => note.id === project.notes.at(-1).id)) / NOTES_PER_PAGE);
        project.measureCount = Math.max(project.measureCount, measure);
        persist();
        render();
        const target = document.querySelector(`tr[data-note-row="${CSS.escape(project.notes.at(-1).id)}"] input`);
        if (target) { target.focus(); target.select(); }
      }
      function addMeasure() {
        const project = current();
        if (!project) return;
        snapshot();
        project.measureCount = measureCeiling(project, 0) + 1;
        persist();
        render();
      }
      function squeezeOverflow() {
        const project = current();
        if (!project) return;
        const bar = beatsInBar(project);
        const measures = new Map();
        for (const note of [...project.notes, ...(project.rests || [])]) {
          const end = note.beat + note.duration;
          measures.set(note.measure, Math.max(measures.get(note.measure) || 0, end));
        }
        const overflowing = [...measures].filter(([, end]) => end > bar + .001);
        if (!overflowing.length) { showToast("Every measure already fits its time signature."); return; }
        snapshot();
        for (const [measure, end] of overflowing) {
          const scale = bar / end;
          for (const note of project.notes.filter(item => item.measure === measure)) {
            note.beat = Number((note.beat * scale).toFixed(4));
            note.duration = Math.max(.015625, Number((note.duration * scale).toFixed(4)));
          }
          for (const rest of (project.rests || []).filter(item => item.measure === measure)) {
            rest.beat = Number((rest.beat * scale).toFixed(4));
            rest.duration = Math.max(.015625, Number((rest.duration * scale).toFixed(4)));
          }
        }
        persist(); render();
        showToast(`Squeezed ${overflowing.length} overfull measure${overflowing.length === 1 ? "" : "s"} to fit ${project.meter}.`);
      }
      function addRest(duration) {
        const project = current();
        if (!project) return;
        const bar = beatsInBar(project);
        const events = [...project.notes, ...(project.rests || [])];
        const last = events.reduce((latest, item) => !latest || item.measure > latest.measure || (item.measure === latest.measure && item.beat + item.duration > latest.beat + latest.duration) ? item : latest, null);
        let measure = last ? last.measure : 1;
        let beat = last ? last.beat + last.duration : 0;
        while (beat >= bar) { beat -= bar; measure++; }
        snapshot();
        project.rests ||= [];
        let remaining = duration;
        while (remaining > .0001) {
          const part = Math.min(remaining, bar - beat);
          project.rests.push({ id: uid(), measure, beat, duration: part });
          remaining -= part;
          measure++;
          beat = 0;
        }
        project.measureCount = measureCeiling(project, 0);
        persist(); render();
      }
      function mutateNote(id, field, rawValue) {
        const project = current();
        const note = project?.notes.find(item => item.id === id);
        if (!note) return;
        let value = rawValue;
        if (field === "measure") {
          value = Number(rawValue);
          if (!Number.isInteger(value) || value < 1) throw new Error("Measure must be a positive whole number.");
        } else if (field === "beat") {
          value = Number(rawValue) - 1;
          if (!Number.isFinite(value) || value < 0) throw new Error("Beat must be 1 or greater.");
        } else if (field === "duration") {
          value = Number(rawValue);
          if (!Number.isFinite(value) || value <= 0) throw new Error("Duration must be greater than zero.");
        } else if (field === "pitch" && noteMidi(rawValue) === null) {
          throw new Error("Enter a note such as C4, F#3, or Bb5.");
        } else if (field === "finger" && rawValue !== "") {
          value = Number(rawValue);
          if (!Number.isInteger(value) || value < 0 || value > 5) throw new Error("Fingering must be 0 through 5, or left blank.");
        } else if (field === "articulation") {
          if (rawValue === "fermata") {
            note.fermata = true;
            note.articulations = (note.articulations || []).filter(item => item !== "fermata");
            persist();
            render();
            return;
          }
          note.fermata = false;
          const known = ["staccato", "accent", "tenuto", "marcato", "strong-accent", "detached-legato", "staccatissimo", "spiccato"];
          note.articulations = rawValue && known.includes(rawValue) ? [rawValue] : [];
          persist();
          render();
          return;
        } else if (field === "connection") {
          const currentTies = new Set(Array.isArray(note.ties) ? note.ties : []);
          if (rawValue === "tie-start") {
            currentTies.add("start");
            note.slurStart = false;
          } else if (rawValue === "tie-stop") {
            currentTies.add("stop");
            note.slurStop = false;
          } else if (rawValue === "slur-start") {
            note.slurStart = true;
          } else if (rawValue === "slur-stop") {
            note.slurStop = true;
          } else {
            currentTies.clear();
            note.slurStart = false;
            note.slurStop = false;
          }
          note.ties = [...currentTies];
          note.tie = note.ties.length > 0;
          persist();
          render();
          return;
        } else if (field === "dynamic" && !DYNAMICS.includes(rawValue)) {
          throw new Error("Choose a supported dynamic marking.");
        }
        snapshot();
        note[field] = value;
        if (field === "hand") note.staffNumber = value === "L" ? "2" : "1";
        if (field === "pitch" || field === "part") {
          const kind = noteInstrument(project, note);
          if (kind === "Piano") {
            Object.assign(note, { string: "", fret: null, position: null, instrumentFingering: "", fluteFingering: [] });
          } else {
            const annotated = SonoraInstruments.annotateInstrumentNotes(kind, [note], guitarOptions())[0];
            Object.assign(note, { finger: annotated.finger, string: annotated.string, fret: annotated.fret, position: annotated.position, instrumentFingering: annotated.instrumentFingering, fluteFingering: annotated.fluteFingering });
          }
        }
        project.measureCount = Math.max(project.measureCount, note.measure);
        persist();
        render();
      }
      function transpose(amount) {
        const project = current();
        if (!project || !project.notes.length) return;
        snapshot();
        project.notes = project.notes.map(note => {
          const midi = noteMidi(note.pitch);
          const copy = { ...note, pitch: midi == null ? note.pitch : pitchFromMidi(Math.min(127, Math.max(0, midi + amount))) };
          const kind = noteInstrument(project, copy);
          return kind === "Piano" ? copy : SonoraInstruments.annotateInstrumentNotes(kind, [copy], guitarOptions())[0];
        });
        persist();
        render();
        showToast(`Score transposed ${amount > 0 ? "up" : "down"} ${Math.abs(amount)} semitone${Math.abs(amount) === 1 ? "" : "s"}.`);
      }
      function saveProjectField(input) {
        const project = current();
        if (!project) return;
        const field = input.dataset.projectField;
        let value = input.value;
        if (field === "title") value = value.trim().slice(0, 100) || "Untitled score";
        if (field === "composer") value = value.trim().slice(0, 100);
        if (field === "tempo") {
          value = Number(value);
          if (!Number.isInteger(value) || value < 1) throw new Error("Tempo must be a positive whole number.");
        }
        if (field === "instrument" && !RANGES[value]) throw new Error("Choose a supported instrument.");
        if (field === "key" && KEY_FIFTHS[value] === undefined) throw new Error("Choose a supported key.");
        if (field === "meter" && !/^\d+\/\d+$/.test(value)) throw new Error("Enter a time signature such as 4/4 or 7/8.");
        if (field === "measureCount") {
          value = Number(value);
          if (!Number.isInteger(value) || value < 1) throw new Error("Measure count must be a positive whole number.");
        }
        snapshot();
        if (field === "instrument") applyProjectInstrument(project, value);
        else project[field] = value;
        if (field === "meter") project.measureCount = measureCeiling(project, 1);
        persist();
        render();
      }
      function createProject(title, instrument) {
        const project = normalizeProject({ title, instrument, tempo: 96, meter: "4/4", key: "C major", measureCount: 1, notes: [] });
        state.projects.unshift(project);
        state.currentId = project.id;
        state.view = "studio";
        state.undo = [];
        state.redo = [];
        persist();
        render();
        closeDialogs();
        showToast("New score created. Add notes or import a MusicXML file.");
      }
      function deleteProject(id) {
        const project = state.projects.find(item => item.id === id);
        if (!project) return;
        state.pendingDeleteId = id;
        $("#delete-message").textContent = `Delete “${project.title}” from this browser?`;
        openDialog("delete-dialog");
      }
      function confirmDeleteProject() {
        const id = state.pendingDeleteId;
        const project = state.projects.find(item => item.id === id);
        if (!project) { closeDialogs(); state.pendingDeleteId = null; return; }
        const title = project.title;
        if (playbackSessionActive() && state.currentId === id) stopPlayback(false);
        if (state.songAudioUrls[id]) { try { URL.revokeObjectURL(state.songAudioUrls[id]); } catch (_) { /* ignore */ } delete state.songAudioUrls[id]; }
        removeSongAudio(id);
        if (state.songProjectId === id) state.songProjectId = null;
        state.projects = state.projects.filter(item => item.id !== id);
        if (!state.deletedAt) state.deletedAt = {};
        state.deletedAt[id] = new Date().toISOString();
        if (!state.deletedIds.includes(id)) state.deletedIds.push(id);
        if (state.currentId === id) state.currentId = state.projects[0]?.id || null;
        state.undo = [];
        state.redo = [];
        state.pendingDeleteId = null;
        persist();
        closeDialogs();
        render();
        showToast(`“${title}” deleted.`);
      }
      function scheduleInstrumentNoteLegacy(midi, when, duration, velocity, master, sound) {
        const profiles = {
          Piano: { attack: .008, sustain: .72, decay: .45, partials: [[1, .72, "sine"], [2, .22, "sine"], [3, .08, "sine"]] },
          Guitar: { attack: .004, sustain: .5, decay: .32, partials: [[1, .72, "triangle"], [2, .2, "sine"], [3, .07, "sine"]] },
          Violin: { attack: .09, sustain: .82, partials: [[1, .62, "sawtooth"], [2, .16, "sawtooth"]] },
          Flute: { attack: .035, sustain: .72, partials: [[1, .82, "sine"], [2, .12, "sine"]] },
          Synth: { attack: .012, sustain: .65, partials: [[1, .64, "square"], [2, .12, "sine"]] }
        };
        const profile = profiles[sound] || profiles.Piano;
        const noteGain = state.audio.createGain();
        const peak = Math.max(.001, Math.min(1, velocity / 127)) * .55;
        const attack = Math.min(profile.attack, duration * .3);
        const decayAt = when + Math.max(attack + .001, duration * .5);
        const releaseAt = when + Math.max(attack + .004, duration * .88, duration * .5 + .004);
        noteGain.gain.setValueAtTime(.0001, when);
        noteGain.gain.linearRampToValueAtTime(peak, when + attack);
        if (profile.decay) {
          noteGain.gain.exponentialRampToValueAtTime(Math.max(.0001, peak * profile.sustain), decayAt);
        }
        noteGain.gain.setTargetAtTime(.0001, releaseAt, sound === "Violin" ? .08 : .035);
        noteGain.connect(master);
        const sources = [];
        let remainingPartials = profile.partials.length;
        for (const [ratio, level, type] of profile.partials) {
          const oscillator = state.audio.createOscillator();
          const partialGain = state.audio.createGain();
          oscillator.type = type;
          oscillator.frequency.value = 440 * Math.pow(2, (midi - 69) / 12) * ratio;
          partialGain.gain.value = level;
          oscillator.connect(partialGain);
          partialGain.connect(noteGain);
          oscillator.onended = () => {
            oscillator.disconnect();
            partialGain.disconnect();
            const activeIndex = state.sources.indexOf(oscillator);
            if (activeIndex !== -1) state.sources.splice(activeIndex, 1);
            if (--remainingPartials === 0) noteGain.disconnect();
          };
          oscillator.start(when);
          oscillator.stop(when + duration + .12);
          sources.push(oscillator);
        }
        return sources;
      }
      function createPlaybackMasterLegacy() {
        const master = state.audio.createGain();
        master.gain.value = Math.max(.02, Math.min(1, Number($("#play-volume")?.value || .95)));
        const compressor = state.audio.createDynamicsCompressor();
        compressor.threshold.value = -8;
        compressor.knee.value = 8;
        compressor.ratio.value = 10;
        compressor.attack.value = .003;
        compressor.release.value = .15;
        master.connect(compressor);
        compressor.connect(state.audio.destination);
        return master;
      }
      function schedulePlaybackEventLegacy(event, playback) {
        const { note } = event;
        const midi = noteMidi(note.pitch);
        if (midi == null) return;
        const duration = Math.max(.035, note.duration * playback.secondsPerBeat * .92);
        const when = Math.max(event.when, state.audio.currentTime + .01);
        const velocity = VELOCITIES[note.dynamic] || 80;
        const upper = Math.min(127, midi + 2);
        const lower = Math.max(0, midi - 2);
        let sequence = null;
        if (note.ornament === "acciaccatura") sequence = [[upper, .08], [midi, .92]];
        else if (note.ornament === "appoggiatura") sequence = [[upper, .5], [midi, .5]];
        else if (note.ornament === "mordent") sequence = [[midi, .34], [upper, .33], [midi, .33]];
        else if (note.ornament === "turn") sequence = [[upper, .25], [midi, .25], [lower, .25], [midi, .25]];
        else if (note.ornament === "trill") sequence = Array.from({ length: 8 }, (_, i) => [i % 2 ? midi : upper, .125]);
        if (!sequence) sequence = [[midi, 1]];
        let offset = 0;
        for (const [pitch, part] of sequence) {
          const partDuration = Math.max(.025, duration * part);
          state.sources.push(...scheduleInstrumentNote(pitch, when + duration * offset, partDuration, velocity, playback.master, playback.sound));
          offset += part;
        }
      }
      function schedulePlaybackAheadLegacy() {
        const playback = state.playback;
        if (!state.playing || !playback || !state.audio || state.audio.state !== "running") return;
        const horizon = state.audio.currentTime + .6;
        let scheduled = 0;
        try {
          while (playback.index < playback.events.length && playback.events[playback.index].when <= horizon && scheduled < 256) {
            schedulePlaybackEvent(playback.events[playback.index++], playback);
            scheduled++;
          }
        } catch (error) {
          stopPlayback(false);
          showToast(`Audio playback stopped: ${error.message}`);
        }
      }
      function updatePlaybackControlsLegacy() {
        for (const button of $$('[data-action="play"], [data-action="stop"]')) {
          button.dataset.action = state.playing ? "stop" : "play";
          button.textContent = state.playing ? "■ Stop" : button.classList.contains("play-button") ? "▶ Play" : "▶ Play section";
        }
        const status = $("#play-status");
        if (status) status.textContent = state.playing ? "Playing score…" : `${current()?.tempo || 0} BPM · ${playbackEngineLabel(current()?.playbackSound)}`;
      }
      async function previewPracticeNoteLegacy(id) {
        const project = current();
        const note = project?.notes.find(item => item.id === id);
        const midi = note ? noteMidi(note.pitch) : null;
        if (!project || midi === null) return;
        try {
          if (!state.audio || state.audio.state === "closed") state.audio = new (window.AudioContext || window.webkitAudioContext)();
          await state.audio.resume();
          if (state.audio.state !== "running") throw new Error("Audio output is unavailable. Check the system output device and try again.");
          if (state.playing) stopPlayback();
          const master = createPlaybackMaster();
          const sound = PLAYBACK_SOUNDS.includes(project.playbackSound) ? project.playbackSound : "Piano";
          state.sources.push(...scheduleInstrumentNote(midi, state.audio.currentTime + .02, .45, VELOCITIES[note.dynamic] || 80, master, sound));
        } catch (error) {
          showToast(`Could not preview note: ${error.message}`);
        }
      }
      async function playPlaybackLegacy(loopRestart = false) {
        const project = current();
        if (!project?.notes.length) { showToast("Add or import notes before playing."); return; }
        try {
          if (!state.audio || state.audio.state === "closed") state.audio = new (window.AudioContext || window.webkitAudioContext)();
          await state.audio.resume();
          if (state.audio.state !== "running") throw new Error("Audio output is unavailable. Check the system output device and try again.");
          stopPlayback(false);
          const isPractice = state.view === "practice";
          const maxMeasure = measureCeiling(project, 1);
          const startMeasure = isPractice ? Math.min(maxMeasure, Math.max(1, Number(state.practiceStart) || 1)) : 1;
          const endMeasure = isPractice ? Math.min(maxMeasure, Math.max(startMeasure, Number(state.practiceEnd) || maxMeasure)) : maxMeasure;
          const hand = isPractice && ["R", "L"].includes(state.practiceHand) ? state.practiceHand : "both";
          const selectedNotes = project.notes.filter(note => note.measure >= startMeasure && note.measure <= endMeasure && (hand === "both" || note.hand === hand));
          if (!selectedNotes.length) {
            if (loopRestart) stopPlayback();
            showToast("There are no notes in this section for the selected hand.");
            return;
          }
          const speed = isPractice ? Number(state.practiceSpeed) : Number($("#play-speed")?.value || 1);
          const secondsPerBeat = 60 / project.tempo / (Number.isFinite(speed) && speed > 0 ? speed : 1);
          const startAt = state.audio.currentTime + .08;
          state.playStarted = startAt;
          const barBeats = beatsInBar(project);
          state.playbackStartBeat = (startMeasure - 1) * barBeats;
          const maxNoteBeat = maxOf(selectedNotes.map(note => (note.measure - 1) * barBeats + note.beat + note.duration), 0);
          state.playbackEndBeat = isPractice ? endMeasure * barBeats : Math.max(maxMeasure * barBeats, maxNoteBeat);
          state.playLength = (state.playbackEndBeat - state.playbackStartBeat) * secondsPerBeat;
          const master = createPlaybackMaster();
          state.sources = [];
          const sound = PLAYBACK_SOUNDS.includes(project.playbackSound) ? project.playbackSound : "Piano";
          const events = selectedNotes.map(note => ({
            note,
            when: startAt + (((note.measure - 1) * barBeats + note.beat) - state.playbackStartBeat) * secondsPerBeat
          })).sort((a, b) => a.when - b.when);
          state.playback = { events, index: 0, secondsPerBeat, master, sound };
          state.playing = true;
          schedulePlaybackAhead();
          state.playbackScheduleTimer = setInterval(schedulePlaybackAhead, 80);
          updatePlaybackControls();
          state.playTimer = setInterval(highlightPlayback, 80);
          state.stopTimer = setTimeout(() => {
            if (state.view === "practice" && state.practiceLoop) playPlayback(true);
            else stopPlayback();
          }, Math.ceil((state.playLength + .3) * 1000));
        } catch (error) {
          stopPlayback(false);
          showToast(`Audio playback failed: ${error.message}`);
          updatePlaybackControls();
        }
      }
      function highlightPlaybackLegacy() {
        if (!state.playing || !state.audio) return;
        const project = current();
        if (!project) return;
        const speed = state.view === "practice" ? Number(state.practiceSpeed) : Number($("#play-speed")?.value || 1);
        const secondsPerBeat = 60 / project.tempo / (Number.isFinite(speed) && speed > 0 ? speed : 1);
        const elapsed = Math.max(0, state.audio.currentTime - state.playStarted);
        const beat = state.playbackStartBeat + elapsed / secondsPerBeat;
        const measure = Math.floor(beat / beatsInBar(project)) + 1;
        const localBeat = beat % beatsInBar(project);
        const hand = state.view === "practice" && ["R", "L"].includes(state.practiceHand) ? state.practiceHand : "both";
        const sounding = project.notes.filter(note => note.measure === measure && (hand === "both" || note.hand === hand) && localBeat >= note.beat && localBeat < note.beat + note.duration);
        $$(".measure.playing").forEach(element => element.classList.remove("playing"));
        $$(".score-note.is-sounding, tr.is-sounding").forEach(element => element.classList.remove("is-sounding"));
        $$(".practice-note.active").forEach(element => element.classList.remove("active"));
        $$(".piano-key.active").forEach(element => element.classList.remove("active"));
        const measureElement = document.querySelector(`.measure[data-measure="${measure}"]`);
        if (measureElement) measureElement.classList.add("playing");
        for (const note of sounding) {
          const row = document.querySelector(`[data-practice-note="${CSS.escape(note.id)}"]`);
          if (row) row.classList.add("active");
          const notationNote = document.querySelector(`.score-note[data-note-id="${CSS.escape(note.id)}"]`);
          if (notationNote) notationNote.classList.add("is-sounding");
          const tableRow = document.querySelector(`tr[data-note-row="${CSS.escape(note.id)}"]`);
          if (tableRow) tableRow.classList.add("is-sounding");
          const midi = noteMidi(note.pitch);
          if (midi != null) {
            const pianoKey = document.querySelector(`[data-piano-midi="${midi}"]`);
            if (pianoKey) pianoKey.classList.add("active");
          }
        }
        const status = $("#play-status");
        if (status) status.textContent = `Measure ${Math.min(measure, Math.ceil(state.playbackEndBeat / beatsInBar(project)))} · beat ${Math.floor(localBeat) + 1}`;
        const progress = $("#practice-progress");
        if (progress) {
          const percent = state.playLength ? Math.min(100, Math.max(0, ((state.audio.currentTime - state.playStarted) / state.playLength) * 100)) : 0;
          progress.style.width = `${percent}%`;
          progress.parentElement.setAttribute("aria-valuenow", String(Math.round(percent)));
        }
      }
      function stopPlaybackLegacy(renderAfter = false) {
        if (state.playTimer) clearInterval(state.playTimer);
        if (state.stopTimer) clearTimeout(state.stopTimer);
        if (state.playbackScheduleTimer) clearInterval(state.playbackScheduleTimer);
        state.playTimer = null;
        state.stopTimer = null;
        state.playbackScheduleTimer = null;
        for (const source of [...state.sources]) {
          try { source.stop(); } catch (_) { /* A scheduled oscillator may already have ended. */ }
        }
        state.sources = [];
        state.playing = false;
        state.playback = null;
        $$(".measure.playing, .score-note.is-sounding, tr.is-sounding, .practice-note.active, .piano-key.active").forEach(element => element.classList.remove("playing", "is-sounding", "active"));
        if (renderAfter && $("#view-root")) render();
        else updatePlaybackControls();
      }

      const SYNTH_PROFILES = {
        Piano: { attack: .008, decay: .45, sustain: .68, partials: [[1, .78, "triangle"], [2, .14, "sine"]] },
        Guitar: { attack: .005, decay: .34, sustain: .5, partials: [[1, .74, "triangle"], [2, .12, "sine"]] },
        Violin: { attack: .07, sustain: .8, partials: [[1, .64, "sawtooth"], [2, .1, "sine"]] },
        Flute: { attack: .03, sustain: .72, partials: [[1, .82, "sine"], [2, .09, "sine"]] },
        Synth: { attack: .012, sustain: .62, partials: [[1, .58, "square"], [2, .1, "sine"]] }
      };
      function playbackEngineLabel(sound) {
        return SonoraSamples.hasSamples(sound) ? "bundled instrument samples" : "synthesized locally";
      }
      function loadSampleBuffer(context, url) {
        if (state.sampleBuffers.has(url)) return Promise.resolve(state.sampleBuffers.get(url));
        if (state.sampleLoading.has(url)) return state.sampleLoading.get(url);
        const promise = fetch(url)
          .then(response => { if (!response.ok) throw new Error(`Sample returned ${response.status}`); return response.arrayBuffer(); })
          .then(data => new Promise((resolve, reject) => {
            const decoded = context.decodeAudioData(data, resolve, reject);
            if (decoded && typeof decoded.then === "function") decoded.then(resolve, reject);
          }))
          .then(buffer => { state.sampleBuffers.set(url, buffer); state.sampleLoading.delete(url); return buffer; })
          .catch(() => { state.sampleLoading.delete(url); return null; });
        state.sampleLoading.set(url, promise);
        return promise;
      }
      function preloadSamples(context) {
        if (state.samplePromise) return Promise.race([state.samplePromise, new Promise(resolve => setTimeout(resolve, 1600))]);
        if (typeof fetch !== "function" || typeof context.decodeAudioData !== "function") return Promise.resolve([]);
        state.samplePromise = Promise.all(SonoraSamples.allSampleUrls().map(url => loadSampleBuffer(context, url)))
          .catch(() => [])
          .then(result => { state.samplePromise = null; return result; });
        return Promise.race([state.samplePromise, new Promise(resolve => setTimeout(resolve, 1600))]);
      }
      function scheduleSampledNote(context, buffer, sample, when, duration, velocity, master) {
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = sample.playbackRate;
        const noteGain = context.createGain();
        const peak = Math.max(.001, Math.min(1, velocity / 127)) * .72;
        const startAt = Math.max(when, context.currentTime + .008);
        const natural = Math.max(.1, buffer.duration / sample.playbackRate - .02);
        const ring = Math.min(natural, SonoraSamples.ringSeconds(sample, duration));
        const stopAt = startAt + Math.max(.1, ring);
        noteGain.gain.setValueAtTime(sample.sustained ? .0001 : peak, startAt);
        if (sample.sustained) {
          noteGain.gain.linearRampToValueAtTime(peak, startAt + Math.min(.03, Math.max(.005, duration * .2)));
          noteGain.gain.setValueAtTime(peak, Math.max(startAt + .01, stopAt - .08));
          noteGain.gain.linearRampToValueAtTime(.0001, stopAt + .04);
        }
        source.connect(noteGain);
        noteGain.connect(master);
        source.onended = () => {
          try { source.disconnect(); noteGain.disconnect(); } catch (_) { /* already disconnected */ }
          const index = state.sources.indexOf(source);
          if (index !== -1) state.sources.splice(index, 1);
          const gainIndex = state.sources.indexOf(noteGain);
          if (gainIndex !== -1) state.sources.splice(gainIndex, 1);
        };
        source.start(startAt);
        source.stop(stopAt + (sample.sustained ? .05 : 0));
        state.sources.push(noteGain);
        return [source];
      }
      function getAudioContext() {
        if (!state.audio || state.audio.state === "closed") state.audio = new (window.AudioContext || window.webkitAudioContext)();
        return state.audio;
      }
      async function prepareAudioContext() {
        const context = getAudioContext();
        if (context.state !== "running") await context.resume();
        if (context.state !== "running") throw new Error("Audio output is unavailable. Check the system output device and try again.");
        await preloadSamples(context);
        return context;
      }
      function createPlaybackMaster() {
        const context = getAudioContext();
        const master = context.createGain();
        const volumeElement = $("#play-volume");
        const volume = volumeElement ? Number(volumeElement.value) : 0.85;
        master.gain.value = Math.max(0.02, Math.min(1, Number.isFinite(volume) ? volume : 0.85));
        const compressor = context.createDynamicsCompressor();
        compressor.threshold.value = -10;
        compressor.knee.value = 10;
        compressor.ratio.value = 8;
        compressor.attack.value = .004;
        compressor.release.value = .18;
        master.connect(compressor);
        compressor.connect(context.destination);
        return master;
      }
      function scheduleInstrumentNote(midi, when, duration, velocity, master, sound) {
        const context = getAudioContext();
        const sample = SonoraSamples.sampleFor(sound, midi);
        if (sample) {
          const buffer = state.sampleBuffers.get(sample.url);
          if (buffer) return scheduleSampledNote(context, buffer, sample, when, duration, velocity, master);
          loadSampleBuffer(context, sample.url);
        }
        return scheduleSynthNote(context, midi, when, duration, velocity, master, sound);
      }
      function scheduleSynthNote(context, midi, when, duration, velocity, master, sound) {
        const profile = SYNTH_PROFILES[sound] || SYNTH_PROFILES.Piano;
        const partials = state.sources.length >= 180 ? profile.partials.slice(0, 1) : profile.partials;
        const noteGain = context.createGain();
        const peak = Math.max(.001, Math.min(1, velocity / 127)) * .4;
        const startAt = Math.max(when, context.currentTime + .008);
        const attack = Math.max(.004, Math.min(profile.attack, duration * .3));
        const releaseAt = startAt + Math.max(attack + .01, duration * .9);
        noteGain.gain.setValueAtTime(.0001, startAt);
        noteGain.gain.linearRampToValueAtTime(peak, startAt + attack);
        if (profile.decay) {
          const decayAt = startAt + Math.max(attack + .01, duration * .5);
          noteGain.gain.exponentialRampToValueAtTime(Math.max(.0001, peak * profile.sustain), decayAt);
        }
        noteGain.gain.setTargetAtTime(.0001, releaseAt, sound === "Violin" ? .07 : .03);
        noteGain.connect(master);
        const sources = [];
        sources.push(noteGain);
        let remainingPartials = partials.length;
        for (const [ratio, level, type] of partials) {
          const oscillator = context.createOscillator();
          const partialGain = context.createGain();
          sources.push(partialGain);
          oscillator.type = type;
          oscillator.frequency.value = 440 * Math.pow(2, (midi - 69) / 12) * ratio;
          partialGain.gain.value = level;
          oscillator.connect(partialGain);
          partialGain.connect(noteGain);
          oscillator.onended = () => {
            try { oscillator.disconnect(); partialGain.disconnect(); } catch (_) { /* already disconnected */ }
            const activeIndex = state.sources.indexOf(oscillator);
            if (activeIndex !== -1) state.sources.splice(activeIndex, 1);
            const gainIndex = state.sources.indexOf(partialGain);
            if (gainIndex !== -1) state.sources.splice(gainIndex, 1);
            if (--remainingPartials === 0) {
              try { noteGain.disconnect(); } catch (_) { /* already disconnected */ }
              const gainIndex = state.sources.indexOf(noteGain);
              if (gainIndex !== -1) state.sources.splice(gainIndex, 1);
            }
          };
          oscillator.start(startAt);
          oscillator.stop(startAt + duration + .14);
          sources.push(oscillator);
        }
        state.sources.push(...sources);
        return sources;
      }
      function scheduleMetronomeClick(when, accent, master) {
        const context = getAudioContext();
        const startAt = Math.max(when, context.currentTime + .008);
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "square";
        oscillator.frequency.value = accent ? 1320 : 880;
        gain.gain.setValueAtTime(.0001, startAt);
        gain.gain.exponentialRampToValueAtTime(accent ? .22 : .13, startAt + .004);
        gain.gain.exponentialRampToValueAtTime(.0001, startAt + .045);
        oscillator.connect(gain);
        gain.connect(master);
        oscillator.start(startAt);
        oscillator.stop(startAt + .07);
        oscillator.onended = () => {
          try { oscillator.disconnect(); gain.disconnect(); } catch (_) { /* already disconnected */ }
          const index = state.sources.indexOf(oscillator);
          if (index !== -1) state.sources.splice(index, 1);
        };
        state.sources.push(oscillator);
      }
      function schedulePlaybackEvent(event, playback) {
        const { note } = event;
        const midi = noteMidi(note.pitch);
        if (midi == null) return;
        const short = note.articulations?.includes("staccato") || note.articulations?.includes("staccatissimo");
        const duration = Math.max(.05, note.duration * playback.secondsPerBeat * (short ? .55 : .9));
        const when = Math.max(event.when, getAudioContext().currentTime + .01);
        const dynamicVelocity = VELOCITIES[note.dynamic] || 80;
        const velocity = note.velocity != null ? Math.max(1, Math.min(127, Number(note.velocity))) : dynamicVelocity;
        const upper = Math.min(127, midi + 2);
        const lower = Math.max(0, midi - 2);
        let sequence = null;
        if (note.ornament === "acciaccatura") sequence = [[upper, .08], [midi, .92]];
        else if (note.ornament === "appoggiatura") sequence = [[upper, .5], [midi, .5]];
        else if (note.ornament === "mordent") sequence = [[midi, .34], [upper, .33], [midi, .33]];
        else if (note.ornament === "turn") sequence = [[upper, .25], [midi, .25], [lower, .25], [midi, .25]];
        else if (note.ornament === "trill") sequence = Array.from({ length: 6 }, (_, index) => [index % 2 ? midi : upper, 1 / 6]);
        if (!sequence) sequence = [[midi, 1]];
        let offset = 0;
        const noteSound = SonoraParts.soundForNote(playback.project, note, playback.sound);
        for (const [pitch, part] of sequence) {
          const partDuration = Math.max(.03, duration * part);
          state.sources.push(...scheduleInstrumentNote(pitch, when + duration * offset, partDuration, velocity, playback.master, noteSound));
          offset += part;
        }
      }
      function schedulePlaybackAhead() {
        const playback = state.playback;
        if (!state.playing || !playback || !state.audio || state.audio.state !== "running") return;
        // Shorten the look-ahead window when many voice nodes are still
        // sounding so dense scores stay under the browser audio node limit.
        const lookAhead = state.sources.length > 1400 ? 0.2 : state.sources.length > 700 ? 0.5 : 1.0;
        const horizon = state.audio.currentTime + lookAhead;
        let scheduled = 0;
        try {
          while (playback.clicks && playback.clickIndex < playback.clicks.length && playback.clicks[playback.clickIndex].when <= horizon && scheduled < 24) {
            const click = playback.clicks[playback.clickIndex++];
            scheduleMetronomeClick(click.when, click.accent, playback.master);
            scheduled++;
          }
          while (playback.index < playback.events.length && playback.events[playback.index].when <= horizon && scheduled < 24) {
            schedulePlaybackEvent(playback.events[playback.index++], playback);
            scheduled++;
          }
        } catch (error) {
          stopPlayback(false);
          showToast(`Audio playback stopped: ${error.message}`);
        }
      }
      function playbackSessionActive() {
        return Boolean(state.playing || state.playbackPaused);
      }
      function updatePlaybackControls() {
        const synthPlaying = (state.playing && state.playback?.context !== "song") || state.playbackPaused;
        for (const button of $$('[data-action="play"], [data-action="stop"]')) {
          button.dataset.action = synthPlaying ? "stop" : "play";
          if (button.classList.contains("play-button")) button.textContent = synthPlaying ? "■ Stop" : state.view === "practice" ? "▶ Play section" : "▶ Play";
          else if (!button.hasAttribute("aria-label")) button.textContent = synthPlaying ? "■ Stop" : state.view === "practice" && state.practiceTool === "section" ? "▶ Play section" : "▶ Play";
        }
        for (const pauseButton of $$("#play-pause, #practice-pause")) {
          pauseButton.hidden = !synthPlaying;
          pauseButton.dataset.action = state.playbackPaused ? "resume" : "pause";
          pauseButton.textContent = state.playbackPaused ? "Resume" : "Pause";
          pauseButton.setAttribute("aria-label", state.playbackPaused ? "Resume playback" : "Pause playback");
        }
        const practiceStatus = $("#practice-live-status");
        if (practiceStatus) practiceStatus.textContent = state.playbackPaused ? "Paused" : state.playing && state.playback?.context !== "song" ? "Playing" : "Ready";
        const arrangementButton = document.querySelector('[data-action="song-arrangement-toggle"]');
        if (arrangementButton) arrangementButton.textContent = state.playing && state.playback?.context === "song" ? "■ Stop arrangement" : "▶ Play arrangement";
        const status = $("#play-status");
        const projectForStatus = current();
        const tempoForStatus = projectForStatus ? SonoraPractice.effectiveTempo(projectForStatus.tempo, state.practiceTempo, 1) : 0;
        if (status) {
          if (state.playbackPaused) status.textContent = `Paused at ${formatTime(state.pausedPlayback?.musicElapsed || 0)}`;
          else status.textContent = state.playing && state.playback?.context !== "song" ? "Playing score…" : `${tempoForStatus} BPM · ${playbackEngineLabel(projectForStatus?.playbackSound)}`;
        }
        const arrangementStatus = $("#song-arrangement-status");
        if (arrangementStatus && !(state.playing && state.playback?.context === "song")) {
          const project = activeSongProject();
          arrangementStatus.textContent = project ? `${SONG_MODES[state.songMode]?.hint || "Arrangement"} · ${state.songInstrument} tone · ${project.tempo} BPM` : "Ready";
        }
      }
      function routePracticeMidi(midi) {
        if (state.view !== "practice") return;
        if (state.practiceTool === "coach") { handleCoachMidi(midi); return; }
        if (state.practiceTool === "chords") { toggleChordKey(midi); return; }
      }
      async function previewPianoMidi(midi) {
        if (!Number.isFinite(midi) || midi < 21 || midi > 108) return;
        try {
          const project = current();
          if (!state.audio || state.audio.state === "closed") state.audio = new (window.AudioContext || window.webkitAudioContext)();
          await state.audio.resume();
          const master = createPlaybackMaster();
          const sound = PLAYBACK_SOUNDS.includes(project?.playbackSound) ? project.playbackSound : "Piano";
          state.sources.push(...scheduleInstrumentNote(midi, state.audio.currentTime + .02, .45, VELOCITIES.mf, master, sound));
          setTimeout(() => { try { master.disconnect(); } catch (_) { /* already disconnected */ } }, 1200);
        } catch (_) { /* Audio output can be unavailable before the first user gesture. */ }
      }
      function startCoachRun() {
        const project = current();
        if (!project) return;
        stopPlayback(false);
        const { startMeasure, endMeasure, hand } = practiceRange(project);
        const notes = SonoraParts.audibleNotes(project, sortedNotes(project)).filter(note => note.measure >= startMeasure && note.measure <= endMeasure && (hand === "both" || note.hand === hand));
        const session = SonoraPractice.createCoachSession(notes, hand);
        session.projectId = project.id;
        session.projectTitle = project.title;
        session.hand = hand;
        state.coach = session;
        state.coachSaved = false;
        state.coachHistoryEntry = null;
        state.coachTiming = [];
        state.micPending = [];
        session.stepStartedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
        state.coachFeedback = session.steps.length ? null : { kind: "error", message: "No notes are in this range for this hand. Choose another range or Both hands." };
        render();
      }
      function saveCoachResult(summary) {
        if (!state.coach || state.coachSaved || !summary?.totalNotes) return;
        state.coachSaved = true;
        const timing = SonoraMic.timingSummary(state.coachTiming);
        state.coachHistoryEntry = savePracticeHistory({
          projectId: state.coach.projectId,
          projectTitle: state.coach.projectTitle,
          kind: "coach",
          cleanNotes: summary.cleanNotes,
          totalNotes: summary.totalNotes,
          wrongPresses: summary.wrongPresses,
          skippedNotes: summary.skippedNotes,
          accuracy: summary.accuracy,
          measures: SonoraPractice.measureBreakdown(state.coach),
          timingAccuracy: timing.accuracy,
          timingNotes: timing.count
        });
      }
      function handleCoachMidi(midi, meta = {}) {
        const session = state.coach;
        if (!session || session.finished) return;
        const isMic = Boolean(meta) && meta.source === "mic";
        const stepBefore = SonoraPractice.coachCurrentStep(session);
        const result = SonoraPractice.coachPress(session, midi);
        if (result.event === "ignored" || result.event === "repeat") return;
        if (isMic && stepBefore && ["hit", "step", "finished"].includes(result.event)) {
          const project = current();
          state.micPending.push({
            midi: Math.round(Number(midi)),
            expectedMs: SonoraMic.expectedHoldMs(stepInstrumentKind(project, stepBefore), stepBefore, SonoraPractice.effectiveTempo(project?.tempo, state.practiceTempo, 1), guidanceOptions(project)),
            at: meta.at
          });
          if (state.micPending.length > 16) state.micPending.shift();
        }
        if (result.event === "wrong") {
          state.coachFeedback = { kind: "wrong", message: `Not ${result.pitch}. The target is ${result.target.pitches.join(" + ")}.` };
        } else if (result.event === "hit") {
          state.coachFeedback = { kind: "ok", message: `Good — ${result.pitch} hit. ${result.remaining.length} key${result.remaining.length === 1 ? "" : "s"} left in this step.` };
        } else if (result.event === "step") {
          state.coachFeedback = { kind: "ok", message: `Step complete. Next note: ${result.next.pitches.join(" + ")}.` };
        } else if (result.event === "finished") {
          saveCoachResult(result.summary);
          state.coachFeedback = { kind: "ok", message: "Run complete." };
        }
        if (result.event === "step" || result.event === "finished") {
          session.stepStartedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
        }
        render();
      }
      function handleMicRelease(midi, heldMs) {
        const pending = [...state.micPending].reverse().find(item => item.midi === Math.round(Number(midi)) && item.score == null);
        if (!pending) return;
        pending.heldMs = Math.max(0, Math.round(Number(heldMs) || 0));
        pending.score = SonoraMic.noteTimingScore(pending.heldMs, pending.expectedMs);
        state.coachTiming.push({ midi: pending.midi, heldMs: pending.heldMs, expectedMs: pending.expectedMs, score: pending.score });
        const stats = SonoraMic.timingSummary(state.coachTiming);
        if (state.coachHistoryEntry) {
          state.coachHistoryEntry.timingAccuracy = stats.accuracy;
          state.coachHistoryEntry.timingNotes = stats.count;
          try { localStorage.setItem(PRACTICE_HISTORY_KEY, JSON.stringify(state.practiceHistory)); } catch (_) { /* Local storage can be full or blocked. */ }
        }
        state.micLastMessage = `Held ${(pending.heldMs / 1000).toFixed(2)}s of ${(pending.expectedMs / 1000).toFixed(2)}s · timing ${stats.accuracy}%`;
        const node = $("#mic-status");
        if (node) node.textContent = `${state.micStatus} ${state.micLastMessage}.`;
        if (state.coach?.finished) render();
      }
      function stopMicCoach(renderAfter = true) {
        if (state.micRaf) cancelAnimationFrame(state.micRaf);
        state.micRaf = null;
        if (state.micStream) { try { state.micStream.getTracks().forEach(track => track.stop()); } catch (_) { /* already stopped */ } }
        if (state.micContext) { try { state.micContext.close(); } catch (_) { /* already closed */ } }
        state.micStream = null;
        state.micContext = null;
        state.micAnalyser = null;
        state.micTracker = null;
        if (state.micListening) state.micStatus = "Microphone off.";
        state.micListening = false;
        if (renderAfter && state.view === "practice") render();
      }
      async function startMicCoach() {
        if (state.micListening) { stopMicCoach(); return; }
        if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
          state.micStatus = "Microphone input is not supported in this browser. Use the on-screen keys, MIDI, or the computer keyboard.";
          render();
          return;
        }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
          const AudioCtor = window.AudioContext || window.webkitAudioContext;
          const context = new AudioCtor();
          if (context.resume) await context.resume();
          const source = context.createMediaStreamSource(stream);
          const analyser = context.createAnalyser();
          analyser.fftSize = 2048;
          source.connect(analyser);
          state.micStream = stream;
          state.micContext = context;
          state.micAnalyser = analyser;
          state.micTracker = SonoraMic.createMicTracker({ minStableMs: 70, releaseMs: 140, centsTolerance: 45 });
          state.micBuffer = new Float32Array(analyser.fftSize);
          state.micListening = true;
          state.micStatus = "Microphone on. Play one note at a time.";
          state.micLastMessage = "";
          const loop = () => {
            if (!state.micListening || !state.micAnalyser || !state.micContext) return;
            state.micAnalyser.getFloatTimeDomainData(state.micBuffer);
            const freq = SonoraMic.estimateFrequency(state.micBuffer, state.micContext.sampleRate);
            const note = SonoraMic.frequencyToNote(freq);
            const events = state.micTracker.feed(freq, performance.now());
            const node = $("#mic-status");
            if (node) node.textContent = `${state.micStatus} Hearing: ${note ? `${note.pitch} (${note.cents >= 0 ? "+" : ""}${note.cents} cents)` : "waiting for a clear note"}${state.micLastMessage ? ` · ${state.micLastMessage}` : ""}.`;
            for (const item of events) {
              if (item.type === "attack") handleCoachMidi(item.midi, { source: "mic", at: item.at, cents: item.cents });
              else if (item.type === "release") handleMicRelease(item.midi, item.heldMs);
            }
            state.micRaf = requestAnimationFrame(loop);
          };
          state.micRaf = requestAnimationFrame(loop);
          render();
        } catch (error) {
          state.micListening = false;
          state.micStatus = `Microphone access failed (${error?.message || "permission denied"}). Use the on-screen keys, MIDI, or the computer keyboard.`;
          render();
        }
      }
      function handleMidiInput(midi) {
        const value = Math.round(Number(midi));
        if (!Number.isFinite(value) || value < 0 || value > 127) return;
        previewPianoMidi(value);
        routePracticeMidi(value);
      }
      function connectMidiInput() {
        if (typeof navigator === "undefined" || !navigator.requestMIDIAccess) {
          state.coachMidiStatus = "MIDI input is not supported in this browser. Use the on-screen keys or computer keyboard.";
          render();
          return;
        }
        navigator.requestMIDIAccess().then(access => {
          state.midiAccess = access;
          const attach = () => {
            for (const input of access.inputs.values()) {
              input.onmidimessage = event => {
                const [status, data1, data2] = event.data || [];
                if ((status & 0xf0) === 0x90 && data2 > 0) handleMidiInput(data1);
              };
            }
            state.coachMidiStatus = access.inputs.size ? `MIDI connected · ${access.inputs.size} input${access.inputs.size === 1 ? "" : "s"}` : "MIDI connected, but no input device was found.";
            if (state.view === "practice") render();
          };
          access.onstatechange = attach;
          attach();
        }).catch(error => {
          state.coachMidiStatus = `MIDI access was blocked (${error?.message || "permission denied"}). Use the on-screen keys or computer keyboard.`;
          render();
        });
      }
      async function playCoachTarget() {
        const session = state.coach;
        if (!session || session.finished) return;
        const step = SonoraPractice.coachCurrentStep(session);
        if (!step) return;
        try {
          await prepareAudioContext();
          const project = current();
          const master = createPlaybackMaster();
          const stepNote = (step.notes || [])[0];
          const partSound = project && stepNote ? SonoraParts.soundForNote(project, stepNote, project.playbackSound) : null;
          const sound = PLAYBACK_SOUNDS.includes(partSound) ? partSound : (PLAYBACK_SOUNDS.includes(project?.playbackSound) ? project.playbackSound : "Piano");
          const now = state.audio.currentTime + .03;
          step.midis.forEach((midi, index) => state.sources.push(...scheduleInstrumentNote(midi, now + index * .04, .55, 84, master, sound)));
          setTimeout(() => { try { master.disconnect(); } catch (_) { /* already disconnected */ } }, 1500);
        } catch (error) {
          showToast(`Could not play the target note: ${error.message}`);
        }
      }
      function toggleChordKey(midi) {
        const round = state.chordRound;
        if (!round || round.finished || round.answered) return;
        const value = Math.round(Number(midi));
        if (!Number.isFinite(value)) return;
        round.selected = round.selected.includes(value) ? round.selected.filter(item => item !== value) : [...round.selected, value];
        render();
      }
      function checkChordSelection() {
        const round = state.chordRound;
        if (!round || round.finished || round.answered) return;
        const question = round.questions[round.index];
        if (!question) return;
        const result = SonoraPractice.checkChordAnswer(question, round.selected);
        round.answered = true;
        if (result.correct) {
          round.correct += 1;
          round.streak += 1;
          round.bestStreak = Math.max(round.bestStreak, round.streak);
          round.feedback = { correct: true, message: `Correct — ${question.name} uses ${question.requiredNames.join(", ")}.` };
        } else {
          round.wrong += 1;
          round.streak = 0;
          const parts = [];
          if (result.missing.length) parts.push(`missing ${result.missing.join(", ")}`);
          if (result.extra.length) parts.push(`extra ${result.extra.join(", ")}`);
          round.feedback = { correct: false, message: `Not quite — ${parts.join("; ") || "try again"}. ${question.name} uses ${question.requiredNames.join(", ")}.` };
        }
        render();
      }
      function nextChordQuestion() {
        const round = state.chordRound;
        if (!round || !round.answered || round.finished) return;
        if (round.index + 1 >= round.questions.length) {
          round.finished = true;
          const total = Math.max(1, round.questions.length);
          const accuracy = Math.round(round.correct / total * 100);
          savePracticeHistory({
            projectId: round.projectId,
            projectTitle: round.projectTitle,
            kind: "chords",
            correct: round.correct,
            wrong: round.wrong,
            totalQuestions: total,
            bestStreak: round.bestStreak,
            accuracy
          });
        } else {
          round.index += 1;
          round.answered = false;
          round.selected = [];
          round.feedback = null;
        }
        render();
      }
      function startNewChordRound() {
        const project = current();
        if (!project) return;
        const questions = SonoraPractice.buildChordQuestions(buildChordTimeline(project).map(chord => chord.name), 8);
        state.chordRound = { projectId: project.id, projectTitle: project.title, questions, index: 0, correct: 0, wrong: 0, streak: 0, bestStreak: 0, answered: false, selected: [], feedback: null, finished: false };
        render();
      }
      async function playChordQuestion() {
        const round = state.chordRound;
        if (!round || round.finished) return;
        const question = round.questions[round.index];
        if (!question) return;
        try {
          await prepareAudioContext();
          stopPlayback(false);
          const project = current();
          const master = createPlaybackMaster();
          const sound = PLAYBACK_SOUNDS.includes(project?.playbackSound) ? project.playbackSound : "Piano";
          const now = state.audio.currentTime + .03;
          const root = 60 + question.rootPc;
          for (const interval of question.intervals) {
            state.sources.push(...scheduleInstrumentNote(root + interval, now, .8, 82, master, sound));
          }
          setTimeout(() => { try { master.disconnect(); } catch (_) { /* already disconnected */ } }, 2000);
        } catch (error) {
          showToast(`Could not play the chord: ${error.message}`);
        }
      }
      async function previewPracticeNote(id) {
        const project = current();
        const note = project?.notes.find(item => item.id === id);
        const midi = note ? noteMidi(note.pitch) : null;
        if (!project || midi === null) return;
        try {
          await prepareAudioContext();
          const master = createPlaybackMaster();
          const partSound = SonoraParts.soundForNote(project, note, project.playbackSound);
          const sound = PLAYBACK_SOUNDS.includes(partSound) ? partSound : (PLAYBACK_SOUNDS.includes(project.playbackSound) ? project.playbackSound : "Piano");
          state.sources.push(...scheduleInstrumentNote(midi, state.audio.currentTime + .02, .45, VELOCITIES[note.dynamic] || 80, master, sound));
          setTimeout(() => { try { master.disconnect(); } catch (_) { /* already disconnected */ } }, 1200);
        } catch (error) {
          showToast(`Could not preview note: ${error.message}`);
        }
      }
      async function startPlayback(project, notes, options = {}) {
        if (!project || !Array.isArray(notes) || !notes.length) { showToast("There are no notes to play in this section."); return; }
        try {
          const context = await prepareAudioContext();
          stopPlayback(false);
          const maxMeasure = Math.max(1, Number(project.measureCount) || 1, ...notes.map(note => Number(note.measure) || 1));
          const startMeasure = Math.min(maxMeasure, Math.max(1, Number(options.startMeasure) || 1));
          const endMeasure = Math.min(maxMeasure, Math.max(startMeasure, Number(options.endMeasure) || maxMeasure));
          const selected = SonoraParts.audibleNotes(project, notes).filter(note => note.measure >= startMeasure && note.measure <= endMeasure);
          if (!selected.length) { showToast("There are no audible notes in this section. Check mute and solo, and the selected hand."); return; }
          const sound = PLAYBACK_SOUNDS.includes(options.sound) ? options.sound : (PLAYBACK_SOUNDS.includes(project.playbackSound) ? project.playbackSound : "Piano");
          const speed = Number.isFinite(Number(options.speed)) && Number(options.speed) > 0 ? Number(options.speed) : 1;
          const countIn = Boolean(options.countIn) && !options._loopPass;
          const plan = SonoraPractice.buildLoopPlan({
            projectTempo: project.tempo,
            tempoOverride: options.tempoOverride ?? state.practiceTempo,
            speed,
            meter: project.meter,
            measureCount: maxMeasure,
            startMeasure,
            endMeasure,
            countIn,
            loop: Boolean(options.loop)
          });
          const barBeats = plan.barBeats;
          const secondsPerBeat = plan.secondsPerBeat;
          const startBeat = plan.startBeat;
          const highestEnd = maxOf(selected.map(note => (note.measure - 1) * barBeats + note.beat + note.duration), 0);
          const endBeat = options.loop ? plan.endBeat : Math.max(plan.endBeat, highestEnd);
          const musicSeconds = Math.max(.1, (endBeat - startBeat) * secondsPerBeat);
          const rawTotalSeconds = Math.max(.1, plan.countInSeconds + musicSeconds);
          const rawEvents = selected.map(note => ({
            note,
            offsetSeconds: ((((note.measure - 1) * barBeats + note.beat) - startBeat) * secondsPerBeat)
          })).sort((a, b) => a.offsetSeconds - b.offsetSeconds);
          // The scheduler only creates audio nodes for notes inside a short
          // look-ahead window, so every note stays in the timeline without
          // building thousands of Web Audio nodes at once.
          const eventsToSchedule = rawEvents;
          const rawClicks = plan.clicks.filter(click => click.isCountIn || options.metronome);
          // Pause saves seconds from the start of the block. Resume rebuilds the
          // same plan and shifts the timeline so it continues from that point.
          const timeline = SonoraPractice.resumeTimeline({
            countInSeconds: plan.countInSeconds,
            totalSeconds: rawTotalSeconds,
            elapsed: options._resumeElapsed,
            events: eventsToSchedule,
            clicks: rawClicks
          });
          if (timeline.finished) { showToast("Playback reached the end. Press Play to start again."); return; }
          const totalSeconds = timeline.remaining;
          const baseStart = context.currentTime + .12;
          const musicStartAt = baseStart + timeline.musicStartAtOffset;
          const events = timeline.events.map(event => ({ note: event.note, when: baseStart + event.when }));
          const clicks = timeline.clicks.map(click => ({ ...click, when: baseStart + click.when }));
          const master = createPlaybackMaster();
          state.sources = [];
          const token = (state.playbackToken || 0) + 1;
          state.playbackToken = token;
          const loopOptions = { ...options, loop: Boolean(options.loop) };
          delete loopOptions._resumeElapsed;
          // Index notes by measure so the playhead highlight does not scan the
          // whole score on every tick.
          const notesByMeasure = new Map();
          for (const note of selected) {
            if (!notesByMeasure.has(note.measure)) notesByMeasure.set(note.measure, []);
            notesByMeasure.get(note.measure).push(note);
          }
          state.playback = {
            token, context: options.context || "studio", project, notes: selected, notesByMeasure, inputNotes: notes, events, index: 0,
            clicks, clickIndex: 0, startAt: musicStartAt, countInSeconds: plan.countInSeconds,
            secondsPerBeat, master, sound, totalSeconds, musicSeconds, loop: Boolean(options.loop),
            plan, loopIndex: (options._loopPass || 0) + 1, startBeat, endBeat, options: loopOptions,
            chordTimeline: buildChordTimeline(project)
          };
          state.playStarted = baseStart;
          state.playLength = totalSeconds;
          state.playbackStartBeat = startBeat;
          state.playbackEndBeat = endBeat;
          state.playing = true;
          state.practicePlayKey = null;
          state.studioPlayKey = null;
          if (state.playTimer) clearInterval(state.playTimer);
          state.playTimer = setInterval(() => { schedulePlaybackAhead(); highlightPlayback(); }, 50);
          schedulePlaybackAhead();
          updatePlaybackControls();
          highlightPlayback();
          if (state.stopTimer) clearTimeout(state.stopTimer);
          state.stopTimer = setTimeout(() => {
            if (!state.playback || state.playback.token !== token) return;
            if (loopOptions.loop) startPlayback(project, notes, { ...loopOptions, _loopPass: (loopOptions._loopPass || 0) + 1, countIn: false }).catch(error => showToast(`Playback loop failed: ${error.message}`));
            else stopPlayback();
          }, Math.ceil((totalSeconds + .35) * 1000));
        } catch (error) {
          stopPlayback(false);
          showToast(`Audio playback failed: ${error.message}`);
        }
      }
      async function playPlayback() {
        const project = current();
        if (!project?.notes.length) { showToast("Add or import notes before playing."); return; }
        const isPractice = state.view === "practice" && state.practiceTool === "section";
        const maxMeasure = measureCeiling(project, 1);
        const range = practiceRange(project);
        const startMeasure = range.startMeasure;
        const endMeasure = state.practiceLoop || isPractice ? range.endMeasure : maxMeasure;
        const hand = isPractice && ["R", "L"].includes(state.practiceHand) ? state.practiceHand : "both";
        const part = state.playbackPart || "all";
        const notes = SonoraParts.audibleNotes(project).filter(note => (hand === "both" || note.hand === hand) && (part === "all" || String(note.part || "P1") === part));
        const speed = isPractice ? Number(state.practiceSpeed) : Number($("#play-speed")?.value || 1);
        await startPlayback(project, notes, {
          context: isPractice ? "practice" : "studio",
          speed,
          startMeasure,
          endMeasure,
          loop: state.practiceLoop,
          tempoOverride: state.practiceTempo,
          metronome: state.practiceMetronome,
          countIn: state.practiceCountIn,
          _loopPass: 0,
          sound: $("#playback-sound")?.value || project.playbackSound
        });
      }
      async function playArrangement() {
        const project = activeSongProject();
        if (!project) return;
        const cached = state.songRenderedArrangement;
        const arranged = cached && cached.projectId === project.id && cached.mode === state.songMode ? cached.project : arrangementProject(project, state.songMode);
        if (!arranged.notes.length) { showToast("No notes were generated for this mode. Try another mode or check the score."); return; }
        const maxMeasure = measureCeiling(arranged, 1);
        const songMaxMeasure = songLoopBounds(project).maxMeasure;
        const loopTimes = SonoraPractice.songLoopTimes({ meter: arranged.meter || project.meter, tempo: project.tempo, measureCount: Math.max(songMaxMeasure, maxMeasure), startMeasure: state.songLoopStart, endMeasure: state.songLoopEnd });
        const startMeasure = state.songLoop ? Math.min(maxMeasure, loopTimes.startMeasure) : 1;
        const endMeasure = state.songLoop ? Math.min(maxMeasure, Math.max(startMeasure, loopTimes.endMeasure)) : maxMeasure;
        await startPlayback(arranged, arranged.notes, { context: "song", sound: state.songInstrument, speed: SonoraPractice.normalizeSpeed(state.songSpeed), startMeasure, endMeasure, loop: state.songLoop, countIn: state.songCountIn });
      }
      function highlightPlayback() {
        const playback = state.playback;
        if (!state.playing || !state.audio || !playback) return;
        const project = playback.project;
        const barBeats = beatsInBar(project);
        const rawElapsed = state.audio.currentTime - playback.startAt;
        if (rawElapsed < 0) {
          $$(".measure.playing").forEach(element => element.classList.remove("playing"));
          $$(".score-note.is-sounding, tr.is-sounding, .practice-note.active, .piano-key.active").forEach(element => element.classList.remove("is-sounding", "active"));
          const remaining = Math.max(1, Math.ceil(-rawElapsed / playback.secondsPerBeat));
          const countInTotal = playback.musicSeconds || playback.totalSeconds;
          const time = $("#play-time");
          if (time) time.textContent = `0:00 / ${formatTime(countInTotal)}`;
          const status = $("#play-status");
          if (status) status.textContent = `Count in · ${remaining}`;
          const practiceStatus = $("#practice-live-status");
          if (practiceStatus) practiceStatus.textContent = `Count in · ${remaining}`;
          if (playback.context === "song") {
            const songStatus = $("#song-arrangement-status");
            if (songStatus) songStatus.textContent = `Count in · ${remaining} · ${SonoraPractice.normalizeSpeed(state.songSpeed)}× · ${playback.loop ? "loop on" : "single pass"}`;
          }
          const progress = $("#play-progress");
          if (progress) progress.style.width = "0%";
          const practiceProgress = $("#practice-progress");
          if (practiceProgress) practiceProgress.style.width = "0%";
          return;
        }
        const elapsed = Math.max(0, rawElapsed);
        const musicTotal = playback.musicSeconds || playback.totalSeconds;
        const beat = SonoraPractice.clampPlayheadBeat(playback.startBeat + elapsed / playback.secondsPerBeat, playback.endBeat);
        if (elapsed > musicTotal + .15) return;
        const measure = Math.max(1, Math.floor(beat / barBeats) + 1);
        const localBeat = Math.max(0, Math.min(barBeats - .0001, beat - (measure - 1) * barBeats));
        const measureNotes = playback.notesByMeasure ? (playback.notesByMeasure.get(measure) || []) : playback.notes;
        const sounding = measureNotes.filter(note => note.measure === measure && localBeat >= note.beat - .001 && localBeat < note.beat + note.duration);
        const nextBeat = measureNotes.reduce((best, note) => { const value = Number(note.beat) || 0; return value > localBeat + 1e-4 && value < best ? value : best; }, Infinity);
        const nextNotes = Number.isFinite(nextBeat) ? measureNotes.filter(note => Math.abs((Number(note.beat) || 0) - nextBeat) < 1e-4 && !note.grace) : [];
        const currentChord = state.showChordKeys && playback.chordTimeline ? chordAt(playback.chordTimeline, measure, localBeat) : null;
        const newestSounding = list => list.reduce((best, note) => ((note.measure - 1) * barBeats + (Number(note.beat) || 0)) > ((best.measure - 1) * barBeats + (Number(best.beat) || 0)) + 1e-6 ? note : best, list[0]);
        const notesInLeadGroup = lead => (playback.notesByMeasure ? (playback.notesByMeasure.get(lead.measure) || []) : playback.notes)
          .filter(note => note.measure === lead.measure && Math.abs((Number(note.beat) || 0) - (Number(lead.beat) || 0)) < 1e-4 && Boolean(note.grace) === Boolean(lead.grace));
        // Update the highlight classes directly. Re-rendering the whole studio
        // or practice page on every beat freezes the browser on large scores
        // with thousands of notes and measures.
        if (playback.context === "practice" && state.view === "practice" && state.practiceTool === "section" && sounding.length) {
          const lead = newestSounding(sounding);
          const key = `${lead.measure}:${(Number(lead.beat) || 0).toFixed(4)}:${lead.grace ? "g" : "n"}`;
          if (state.practicePlayKey !== key) {
            state.practicePlayKey = key;
            const group = notesInLeadGroup(lead);
            const stepNote = group[0] || lead;
            state.practiceFocusId = stepNote.id;
            const groupIds = new Set(group.map(note => note.id));
            $$(".practice-note.is-current").forEach(element => { if (element.dataset.noteId !== stepNote.id) element.classList.remove("is-current"); });
            const row = document.querySelector(`[data-practice-note="${CSS.escape(stepNote.id)}"]`);
            if (row) row.classList.add("is-current");
            $$(".score-note.is-current-note").forEach(element => { if (!groupIds.has(element.dataset.noteId)) element.classList.remove("is-current-note"); });
            for (const id of groupIds) {
              const noteElement = document.querySelector(`.score-note[data-note-id="${CSS.escape(id)}"]`);
              if (noteElement) noteElement.classList.add("is-current-note");
            }
          }
        }
        if (playback.context !== "practice" && playback.context !== "song" && state.view === "studio" && sounding.length) {
          const lead = newestSounding(sounding);
          const key = `${lead.measure}:${(Number(lead.beat) || 0).toFixed(4)}:${lead.grace ? "g" : "n"}`;
          if (state.studioPlayKey !== key) {
            state.studioPlayKey = key;
            const ids = new Set(notesInLeadGroup(lead).map(note => note.id));
            state.selectedNoteIds = ids;
            $$(".score-note.is-selected").forEach(element => { if (!ids.has(element.dataset.noteId)) element.classList.remove("is-selected"); });
            $$("tr.is-selected").forEach(element => { if (!ids.has(element.dataset.noteRow)) element.classList.remove("is-selected"); });
            for (const id of ids) {
              const noteElement = document.querySelector(`.score-note[data-note-id="${CSS.escape(id)}"]`);
              if (noteElement) noteElement.classList.add("is-selected");
              const tableRow = document.querySelector(`tr[data-note-row="${CSS.escape(id)}"]`);
              if (tableRow) tableRow.classList.add("is-selected");
            }
          }
        }
        if (playback.context !== "song") {
          playback.lastMeasure = measure;
          playback.lastLocalBeat = localBeat;
          if (playback.context === "studio" && measure !== playback.checkpointMeasure) {
            playback.checkpointMeasure = measure;
            savePlaybackCheckpoint(project?.id, measure, localBeat);
            updateCheckpointStrip(project?.id);
          }
        }
        const animateKeys = state.animatePiano !== false;
        const chordName = currentChord?.name || "";
        if (playback.lastChordName !== chordName) {
          playback.lastChordName = chordName;
          $$(".piano-key.chord-tone").forEach(element => element.classList.remove("chord-tone"));
          if (currentChord) {
            for (const midi of chordVoicingMidis(currentChord)) {
              const key = document.querySelector(`[data-piano-midi="${midi}"]`);
              if (key) key.classList.add("chord-tone");
            }
          }
        }
        $$(".measure.playing").forEach(element => element.classList.remove("playing"));
        $$(".score-note.is-sounding, tr.is-sounding, .practice-note.active, .piano-key.active").forEach(element => element.classList.remove("is-sounding", "active"));
        $$(".piano-key.key-next").forEach(element => element.classList.remove("key-next"));
        const measureElement = document.querySelector(`.measure[data-measure="${measure}"]`);
        if (measureElement) measureElement.classList.add("playing");
        for (const note of sounding) {
          const noteElement = document.querySelector(`.score-note[data-note-id="${CSS.escape(note.id)}"]`);
          if (noteElement) noteElement.classList.add("is-sounding");
          const row = document.querySelector(`[data-practice-note="${CSS.escape(note.id)}"]`);
          if (row) row.classList.add("active");
          const tableRow = document.querySelector(`tr[data-note-row="${CSS.escape(note.id)}"]`);
          if (tableRow) tableRow.classList.add("is-sounding");
          const midi = noteMidi(note.pitch);
          if (animateKeys && midi != null) {
            const pianoKey = document.querySelector(`[data-piano-midi="${midi}"]`);
            if (pianoKey) pianoKey.classList.add("active");
          }
        }
        if (animateKeys) {
          for (const note of nextNotes) {
            const midi = noteMidi(note.pitch);
            if (midi == null) continue;
            const pianoKey = document.querySelector(`[data-piano-midi="${midi}"]`);
            if (pianoKey && !pianoKey.classList.contains("active")) pianoKey.classList.add("key-next");
          }
          const now = $("#piano-now");
          if (now) {
            const pressing = sounding.map(note => note.pitch).filter(Boolean);
            const upcoming = nextNotes.map(note => note.pitch).filter(Boolean);
            let text = pressing.length ? `Press now: ${pressing.join(" · ")}` : (upcoming.length ? `Get ready: ${upcoming.join(" · ")}` : "");
            if (chordName) text = `${text ? `${text}  ·  ` : ""}Chord: ${chordName}`;
            if (text) now.textContent = text;
          }
          const scroll = document.querySelector(".piano-keyboard-scroll");
          const activeKey = document.querySelector(".piano-key.active");
          if (scroll && activeKey) {
            const left = activeKey.offsetLeft;
            if (left < scroll.scrollLeft + 42 || left > scroll.scrollLeft + scroll.clientWidth - 84) scroll.scrollLeft = Math.max(0, left - scroll.clientWidth / 2);
          }
        } else if (chordName) {
          const now = $("#piano-now");
          if (now) now.textContent = `Chord: ${chordName}`;
        }
        const percent = musicTotal ? Math.min(100, Math.max(0, elapsed / musicTotal * 100)) : 0;
        if (playback.context === "song") {
          const status = $("#song-arrangement-status");
          if (status) status.textContent = `Measure ${measure} · beat ${Math.floor(localBeat) + 1} · ${SONG_MODES[state.songMode]?.label || state.songMode} · ${playback.sound}${playback.loop ? ` · loop ${playback.loopIndex}` : ""} · ${SonoraPractice.normalizeSpeed(state.songSpeed)}×`;
          highlightSongChord(measure, localBeat);
        } else {
          const status = $("#play-status");
          if (status) status.textContent = `${playback.loop ? `Loop ${playback.loopIndex} · ` : ""}Measure ${measure} · beat ${Math.floor(localBeat) + 1}`;
          const practiceStatus = $("#practice-live-status");
          if (practiceStatus) practiceStatus.textContent = `${playback.loop ? `Loop ${playback.loopIndex} · ` : ""}measure ${measure} · beat ${Math.floor(localBeat) + 1}`;
          const progress = $("#play-progress");
          if (progress) { progress.style.width = `${percent}%`; progress.closest("[role=progressbar]")?.setAttribute("aria-valuenow", String(Math.round(percent))); }
          const practiceProgress = $("#practice-progress");
          if (practiceProgress) { practiceProgress.style.width = `${percent}%`; practiceProgress.parentElement?.setAttribute("aria-valuenow", String(Math.round(percent))); }
          const time = $("#play-time");
          if (time) time.textContent = `${formatTime(elapsed)} / ${formatTime(musicTotal)}`;
        }
      }
      function clearPausedPlayback() {
        state.playbackPaused = false;
        state.pausedPlayback = null;
      }
      function pausePlayback() {
        const playback = state.playback;
        if (!state.playing || !playback || !state.audio || playback.context === "song") return false;
        const total = Number(playback.totalSeconds) || 0;
        const elapsed = SonoraPractice.pausePosition(state.audio.currentTime, state.playStarted, total);
        if (elapsed >= total - .05) { stopPlayback(); return false; }
        const options = { ...(playback.options || {}) };
        delete options._resumeElapsed;
        const countIn = Number(playback.plan?.countInSeconds) || 0;
        const musicSeconds = Number(playback.musicSeconds) || 0;
        const musicElapsed = Math.max(0, Math.min(musicSeconds, elapsed - countIn));
        state.pausedPlayback = {
          project: playback.project, notes: playback.inputNotes || playback.notes, options, elapsed,
          musicElapsed, musicSeconds, context: playback.context
        };
        state.playbackPaused = true;
        stopPlayback(false, true);
        const percent = musicSeconds ? Math.max(0, Math.min(100, musicElapsed / musicSeconds * 100)) : 0;
        const progress = $("#play-progress");
        if (progress) progress.style.width = `${percent}%`;
        const time = $("#play-time");
        if (time) time.textContent = `${formatTime(musicElapsed)} / ${formatTime(musicSeconds)}`;
        return true;
      }
      function resumePlayback() {
        const paused = state.pausedPlayback;
        if (!paused) return false;
        const info = paused;
        clearPausedPlayback();
        startPlayback(info.project, info.notes, { ...info.options, _resumeElapsed: info.elapsed }).catch(error => showToast(`Audio playback failed: ${error.message}`));
        return true;
      }
      function stopPlayback(renderAfter = false, preservePause = false) {
        if (!preservePause) clearPausedPlayback();
        if (state.playTimer) clearInterval(state.playTimer);
        if (state.stopTimer) clearTimeout(state.stopTimer);
        if (state.playbackScheduleTimer) clearInterval(state.playbackScheduleTimer);
        if (state.playbackFrame) cancelAnimationFrame(state.playbackFrame);
        state.playTimer = null;
        state.stopTimer = null;
        state.playbackScheduleTimer = null;
        state.playbackFrame = null;
        state.playbackToken = (state.playbackToken || 0) + 1;
        for (const source of [...state.sources]) {
          try { source.stop(); } catch (_) { /* already ended */ }
          try { source.disconnect(); } catch (_) { /* already disconnected */ }
        }
        state.sources = [];
        if (state.playback?.master) {
          try { state.playback.master.disconnect(); } catch (_) { /* already disconnected */ }
        }
        if (state.playback && state.playback.context !== "song" && state.playback.lastMeasure) {
          savePlaybackCheckpoint(state.playback.project?.id, state.playback.lastMeasure, state.playback.lastLocalBeat || 0);
          updateCheckpointStrip(state.playback.project?.id);
        }
        state.playing = false;
        state.practicePlayKey = null;
        state.studioPlayKey = null;
        state.playback = null;
        $$(".measure.playing, .score-note.is-sounding, tr.is-sounding, .practice-note.active, .piano-key.active").forEach(element => element.classList.remove("playing", "is-sounding", "active"));
        $$(".piano-key.key-next").forEach(element => element.classList.remove("key-next"));
        const pianoNow = $("#piano-now");
        if (pianoNow) pianoNow.textContent = pianoNow.dataset.idle || "Press Play to see the keys to press.";
        const progress = $("#play-progress");
        if (progress) progress.style.width = "0%";
        const time = $("#play-time");
        if (time) time.textContent = "0:00 / 0:00";
        const practiceProgress = $("#practice-progress");
        if (practiceProgress) practiceProgress.style.width = "0%";
        const practiceStatus = $("#practice-live-status");
        if (practiceStatus) practiceStatus.textContent = "Ready";
        if (renderAfter && $("#view-root")) render();
        else updatePlaybackControls();
      }
      document.addEventListener("click", event => {
        const instrumentKey = event.target.closest("[data-instrument-midi]");
        if (instrumentKey) {
          const midi = Number(instrumentKey.dataset.instrumentMidi);
          previewPianoMidi(midi);
          if (state.view === "practice" && state.practiceTool === "coach" && state.coach && !state.coach.finished) { handleCoachMidi(midi); return; }
          if (state.view === "practice" && state.practiceTool === "chords") {
            if (state.chordRound && !state.chordRound.answered && !state.chordRound.finished) toggleChordKey(midi);
            return;
          }
          $$(".guitar-fret.active, .flute-note-card.active").forEach(element => element.classList.remove("active"));
          instrumentKey.classList.add("active");
          return;
        }
        const pianoKey = event.target.closest("[data-piano-midi]");
        if (pianoKey) {
          const midi = Number(pianoKey.dataset.pianoMidi);
          previewPianoMidi(midi);
          if (state.view === "practice" && state.practiceTool === "coach" && state.coach && !state.coach.finished) { handleCoachMidi(midi); return; }
          if (state.view === "practice" && state.practiceTool === "chords") {
            if (state.chordRound && !state.chordRound.answered && !state.chordRound.finished) toggleChordKey(midi);
            return;
          }
          $$(".piano-key.active").forEach(element => element.classList.remove("active"));
          pianoKey.classList.add("active");
          return;
        }
        const scoreNote = event.target.closest(".score-note[data-note-id]");
        if (scoreNote) {
          if (state.view === "practice") {
            state.practiceFocusId = scoreNote.dataset.noteId;
            render();
            if (state.practiceTool === "section") previewPracticeNote(scoreNote.dataset.noteId);
            return;
          }
          focusNote(scoreNote.dataset.noteId);
          return;
        }
        const nav = event.target.closest("[data-view]");
        if (nav) { setView(nav.dataset.view); return; }
        const shortcut = event.target.closest("[data-shortcut]");
        if (shortcut) { state.currentId = shortcut.dataset.shortcut; state.view = "studio"; state.undo = []; state.redo = []; persist(); render(); return; }
        const openCard = event.target.closest("[data-open-project]");
        if (openCard) {
          state.currentId = openCard.dataset.openProject; state.view = "studio"; state.undo = []; state.redo = []; persist(); render(); return;
        }
        const action = event.target.closest("[data-action]");
        if (!action) return;
        const name = action.dataset.action;
        try {
          if (name.startsWith("midi-")) { handleMidiAction(name, action); return; }
          if (name === "new-project") { $("#project-error").textContent = ""; openDialog("project-dialog"); $("#new-title").focus(); }
          else if (name === "open-cloud") openSignIn();
          else if (name === "cloud-sign-in") cloudSignIn(false);
          else if (name === "cloud-sign-up") cloudSignIn(true);
          else if (name === "cloud-reset-password") cloudResetPassword();
          else if (name === "cloud-sync") syncCloudLibrary().catch(error => showToast(`Cloud sync failed: ${error.message}`));
          else if (name === "cloud-sign-out") cloudSignOut().catch(error => { $("#cloud-error").textContent = error.message; updateCloudUi(error.message, true); });
          else if (name === "import") { $("#import-error").textContent = ""; openDialog("import-dialog"); }
          else if (name === "analysis-kind-tab") {
            const select = $("#analysis-kind");
            if (select) { select.value = action.dataset.kind || "score"; select.dispatchEvent(new Event("change", { bubbles: true })); }
          }
          else if (name === "song-tab") { state.songTab = action.dataset.tab || "upload"; state.songError = ""; render(); }
          else if (name === "song-tracks") loadSongTracks(action.dataset.identifier);
          else if (name === "song-preview-track") previewSongTrack(action.dataset.trackName);
          else if (name === "song-analyze-archive") analyzeArchiveSong(action);
          else if (name === "song-toggle") toggleSongAudio();
          else if (name === "song-mode") { state.songMode = ["easy", "medium", "hard"].includes(action.dataset.mode) ? action.dataset.mode : "medium"; if (state.playing && state.playback?.context === "song") stopPlayback(false); state.songShowAll = false; render(); }
          else if (name === "song-instrument") { state.songInstrument = PLAYBACK_SOUNDS.includes(action.dataset.instrument) ? action.dataset.instrument : "Piano"; if (state.songInstrument === "Guitar") state.songView = "tab"; if (state.playing && state.playback?.context === "song") stopPlayback(false); render(); }
          else if (name === "song-view") { state.songView = action.dataset.songView === "notation" ? "notation" : "tab"; render(); }
          else if (name === "song-arrangement-toggle") { if (state.playing && state.playback?.context === "song") stopPlayback(); else playArrangement(); }
          else if (name === "song-save-mode") saveSongMode();
          else if (name === "song-show-all") { state.songShowAll = !state.songShowAll; render(); }
          else if (name === "seek-chord") seekSong(action.dataset.measure, action.dataset.beat);
          else if (name === "song-cancel") cancelSongJob();
          else if (name === "open-song-workspace") { if (state.currentId) state.songProjectId = state.currentId; setView("songs"); }
          else if (name === "open-analysis" || name === "open-audio-analysis" || name === "open-video-analysis") {
            // Keep the expired-job message while its Retry button is showing.
            if ($("#analysis-retry")?.hidden !== false) $("#analysis-error").textContent = "";
            if (name !== "open-analysis") {
              $("#analysis-kind").value = name === "open-video-analysis" ? "video" : "audio";
              $("#analysis-kind").dispatchEvent(new Event("change", { bubbles: true }));
            } else {
              updateAnalysisKindUi();
            }
            openDialog("analysis-dialog");
            $("#analysis-auto-detect")?.dispatchEvent(new Event("change", { bubbles: true }));
            checkBackend();
            resumeAnalysisJob();
          } else if (name === "open-result-analysis") {
            if ($("#analysis-retry")?.hidden !== false) $("#analysis-error").textContent = "";
            $("#analysis-kind").value = action.dataset.resultKind === "audio" ? "audio" : "score";
            $("#analysis-kind").dispatchEvent(new Event("change", { bubbles: true }));
            openDialog("analysis-dialog");
            checkBackend();
          }
          else if (name === "toggle-note-names") { state.noteNamesVisible = !state.noteNamesVisible; persist(); render(); }
          else if (name === "toggle-fingering") { state.showFingering = !(state.showFingering !== false); persist(); render(); }
          else if (name === "toggle-dynamics") { state.showDynamics = !(state.showDynamics !== false); persist(); render(); }
          else if (name === "toggle-articulations") { state.showArticulations = !(state.showArticulations !== false); persist(); render(); }
          else if (name === "toggle-chord-keys") { state.showChordKeys = !state.showChordKeys; persist(); render(); }
          else if (name === "toggle-piano-animation") { state.animatePiano = !(state.animatePiano !== false); persist(); render(); }
          else if (name === "resume-checkpoint") {
            const project = current();
            const checkpoint = project ? state.checkpoints?.[project.id] : null;
            if (!project || !checkpoint) { showToast("No checkpoint saved for this score yet."); return; }
            const maxMeasure = measureCeiling(project, 1);
            state.practiceStart = Math.min(maxMeasure, Math.max(1, Number(checkpoint.measure) || 1));
            if (state.practiceEnd && state.practiceEnd < state.practiceStart) state.practiceEnd = state.practiceStart;
            render();
            playPlayback();
          }
          else if (name === "run-analysis") runAnalysis();
          else if (name === "find-note") focusNote(action.dataset.noteId);
          else if (name === "hide-review") { state.reviewHidden = true; render(); }
          else if (name === "show-review") { state.reviewHidden = false; render(); }
          else if (name === "cancel-analysis") cancelAnalysisJob();
          else if (name === "retry-analysis") retryAnalysisJob();
          else if (name === "close-dialog") closeDialogs();
          else if (name === "cancel-delete") { state.pendingDeleteId = null; closeDialogs(); }
          else if (name === "confirm-delete") confirmDeleteProject();
          else if (name === "export-menu") { $("#export-error").textContent = ""; openDialog("export-dialog"); }
          else if (name === "export-midi" || name === "export-score-sheet" || name === "export-musicxml" || name === "export-json" || name === "print") downloadAction(name);
          else if (name === "add-note") addNote(false);
          else if (name === "add-chord") addNote(true);
          else if (name === "add-measure") addMeasure();
          else if (name === "squeeze-overflow") squeezeOverflow();
          else if (name === "add-rest") addRest(action.dataset.multibars ? beatsInBar(current()) * Number(action.dataset.multibars) : Number(action.dataset.duration));
          else if (name === "delete-rest") { const project = current(); snapshot(); project.rests = (project.rests || []).filter(rest => rest.id !== action.dataset.restId); persist(); render(); }
          else if (name === "note-page") {
            const pageCount = Math.max(1, Math.ceil((current()?.notes.length || 0) / NOTES_PER_PAGE));
            state.notePage = Math.min(pageCount - 1, Math.max(0, state.notePage + (action.dataset.direction === "next" ? 1 : -1)));
            render();
          }
          else if (name === "delete-note") {
            const project = current();
            snapshot();
            project.notes = project.notes.filter(note => note.id !== action.dataset.noteId);
            persist(); render();
          } else if (name === "delete-project") { event.stopPropagation(); deleteProject(action.dataset.projectId); }
          else if (name === "undo") applyHistory(state.undo, state.redo);
          else if (name === "redo") applyHistory(state.redo, state.undo);
          else if (name === "transpose-up") transpose(1);
          else if (name === "transpose-down") transpose(-1);
          else if (name === "play") { stopExternalPianoPlayback("Playback stopped because keyboard playback started."); playPlayback(); }
          else if (name === "stop") stopPlayback();
          else if (name === "pause") pausePlayback();
          else if (name === "resume") resumePlayback();
          else if (name === "youtube-download") downloadYouTube(action.dataset.url);
          else if (name === "youtube-analyze") analyzeYouTube(action.dataset.url);
          else if (name === "preview-note") { state.practiceFocusId = action.dataset.noteId; render(); previewPracticeNote(action.dataset.noteId); }
          else if (name === "practice-tool") { stopMicCoach(false); state.practiceTool = ["section", "coach", "chords"].includes(action.dataset.tool) ? action.dataset.tool : "section"; stopPlayback(false); state.notePage = 0; state.coachFeedback = null; render(); }
          else if (name === "coach-start") startCoachRun();
          else if (name === "plan-practice") {
            stopMicCoach(false);
            stopPlayback(false);
            state.practiceStart = Math.max(1, Math.round(Number(action.dataset.start) || 1));
            state.practiceEnd = Math.max(state.practiceStart, Math.round(Number(action.dataset.end) || state.practiceStart));
            state.practiceTool = "coach";
            state.notePage = 0;
            state.coachFeedback = null;
            startCoachRun();
          }
          else if (name === "coach-skip") {
            if (state.coach && !state.coach.finished) {
              const result = SonoraPractice.coachSkip(state.coach);
              if (result.event === "finished") { saveCoachResult(result.summary); state.coachFeedback = { kind: "ok", message: "Run complete." }; }
              else state.coachFeedback = { kind: "ok", message: `Skipped. Next note: ${result.next.pitches.join(" + ")}.` };
              render();
            }
          }
          else if (name === "coach-finish") {
            if (state.coach) {
              const summary = SonoraPractice.coachFinish(state.coach);
              saveCoachResult(summary);
              state.coachFeedback = { kind: "ok", message: "Run complete." };
              render();
            }
          }
          else if (name === "coach-connect-midi") connectMidiInput();
          else if (name === "coach-connect-mic") startMicCoach();
          else if (name === "add-part") addProjectPart();
          else if (name === "part-mute" || name === "part-solo") {
            const project = current();
            if (!project) return;
            const part = SonoraParts.ensureProjectParts(project).find(item => item.id === action.dataset.partId);
            if (!part) return;
            snapshot();
            if (name === "part-mute") part.muted = !part.muted;
            else part.solo = !part.solo;
            persist();
            render();
          }
          else if (name === "coach-hear") playCoachTarget();
          else if (name === "chord-check") checkChordSelection();
          else if (name === "chord-hear") playChordQuestion();
          else if (name === "chord-clear") { if (state.chordRound) { state.chordRound.selected = []; render(); } }
          else if (name === "chord-next") nextChordQuestion();
          else if (name === "chord-new-round") startNewChordRound();
          else if (name === "open-studio") setView("studio");
          else if (name === "import-sequence") {
            try {
              addSequence($("#sequence-input").value);
              $("#sequence-input").value = "";
              $("#import-error").textContent = "";
              closeDialogs();
            } catch (error) { $("#import-error").textContent = error.message; }
          }
        } catch (error) {
          showToast(error.message);
        }
      });
      document.addEventListener("change", event => {
        const input = event.target;
        if (input.id === "midi-device") { state.externalPiano.selectedId = input.value || ""; saveMidiPrefs(); return; }
        if (["midi-tempo", "midi-velocity", "midi-transpose", "midi-part", "midi-staff"].includes(input.id)) { handleExternalPianoSettingChange(input); return; }
        if (input.id === "song-instrument") { state.songAnalyzeInstrument = SonoraInstruments.ANALYSIS_INSTRUMENTS.includes(input.value) ? input.value : "Auto"; return; }
        if (input.dataset.detectedProject) {
          const project = state.projects.find(item => item.id === input.dataset.detectedProject);
          if (project && RANGES[input.value]) {
            applyProjectInstrument(project, input.value);
            if (activeSongProject()?.id === project.id) { state.songInstrument = project.playbackSound || "Piano"; if (state.songInstrument === "Guitar") state.songView = "tab"; }
            persist();
            render();
          }
          return;
        }
        if (input.id === "guitar-tuning" || input.id === "guitar-capo") {
          if (input.id === "guitar-tuning") state.guitarTuning = SonoraInstruments.normalizeTuning(input.value);
          else state.guitarCapo = SonoraInstruments.normalizeCapo(input.value);
          const options = guitarOptions();
          const reannotateGuitar = project => {
            if (!project) return;
            const parts = SonoraParts.ensureProjectParts(project);
            const guitarParts = new Set(parts.filter(part => part.instrument === "Guitar").map(part => part.id));
            if (!guitarParts.size) return;
            project.notes = (project.notes || []).map(note => guitarParts.has(String(note.part || parts[0].id))
              ? SonoraInstruments.annotateInstrumentNotes("Guitar", [note], options)[0]
              : note);
          };
          const currentProject = current();
          reannotateGuitar(currentProject);
          const songProject = activeSongProject();
          if (songProject && songProject.id !== currentProject?.id) reannotateGuitar(songProject);
          if (state.chordRound && !state.chordRound.answered) { state.chordRound.selected = []; state.chordRound.feedback = null; }
          persist();
          render();
          return;
        }
        if (input.id === "playback-part") { state.playbackPart = input.value || "all"; persist(); return; }
        if (input.id === "song-seek") { const audio = $("#song-audio"); if (audio && Number.isFinite(Number(input.value))) { audio.currentTime = Number(input.value); updateSongAudioUi(); } return; }
        if (input.id === "song-speed") { state.songSpeed = SonoraPractice.normalizeSpeed(input.value); const audio = $("#song-audio"); if (audio) audio.playbackRate = state.songSpeed; updateSongPlayerText(); return; }
        if (input.id === "song-loop") { state.songLoop = input.checked; updateSongPlayerText(); return; }
        if (input.id === "song-count-in") { state.songCountIn = input.checked; updateSongPlayerText(); return; }
        if (input.id === "song-loop-start" || input.id === "song-loop-end") {
          const project = activeSongProject();
          if (!project) return;
          const maxMeasure = songLoopBounds(project).maxMeasure;
          if (input.id === "song-loop-start") state.songLoopStart = input.value; else state.songLoopEnd = input.value;
          state.songLoopStart = Math.min(maxMeasure, Math.max(1, Math.round(Number(state.songLoopStart) || 1)));
          state.songLoopEnd = Math.min(maxMeasure, Math.max(state.songLoopStart, Math.round(Number(state.songLoopEnd) || maxMeasure)));
          input.value = input.id === "song-loop-start" ? state.songLoopStart : state.songLoopEnd;
          updateSongPlayerText();
          return;
        }
        if (input.id === "song-volume") { const audio = $("#song-audio"); if (audio) audio.volume = Math.max(0, Math.min(1, Number(input.value) || .9)); return; }
        if (input.id === "play-volume") {
          if (state.playing && state.playback?.master) {
            try { state.playback.master.gain.setTargetAtTime(Math.max(.02, Math.min(1, Number(input.value) || .85)), state.audio.currentTime, .02); } catch (_) { /* gain node may be closing */ }
          }
          return;
        }
        if (["practice-start", "practice-end", "practice-hand", "practice-speed", "practice-loop", "practice-tempo", "practice-metronome", "practice-count-in"].includes(input.id)) {
          if (input.id === "practice-start" || input.id === "practice-end") {
            const project = current();
            const maxMeasure = project ? measureCeiling(project, 1) : 1;
            const rawValue = Number(input.value);
            if (!Number.isInteger(rawValue) || rawValue < 1 || rawValue > maxMeasure) {
              showToast(`Choose a measure between 1 and ${maxMeasure}.`);
              render();
              return;
            }
            if (input.id === "practice-start") {
              state.practiceStart = rawValue;
              if (state.practiceEnd && state.practiceEnd < rawValue) state.practiceEnd = rawValue;
            } else {
              state.practiceEnd = Math.max(state.practiceStart, rawValue);
            }
          } else if (input.id === "practice-hand") state.practiceHand = input.value;
          else if (input.id === "practice-speed") state.practiceSpeed = Number(input.value);
          else if (input.id === "practice-loop") state.practiceLoop = input.checked;
          else if (input.id === "practice-metronome") state.practiceMetronome = input.checked;
          else if (input.id === "practice-count-in") state.practiceCountIn = input.checked;
          else if (input.id === "practice-tempo") {
            const raw = input.value.trim();
            if (raw === "") state.practiceTempo = null;
            else {
              const value = Number(raw);
              if (!Number.isFinite(value) || value < 20 || value > 300) {
                showToast("Enter a tempo from 20 to 300 BPM, or leave it empty to use the score tempo.");
                render();
                return;
              }
              state.practiceTempo = Math.round(value);
            }
          }
          if (state.coach && state.coach.projectId === current()?.id && ["practice-start", "practice-end", "practice-hand"].includes(input.id)) {
            state.coach = null;
            state.coachFeedback = null;
          }
          if (playbackSessionActive()) stopPlayback(false);
          render();
          return;
        }
        if (input.id === "playback-sound") {
          const project = current();
          if (project && PLAYBACK_SOUNDS.includes(input.value)) {
            project.playbackSound = input.value;
            persist();
            if (state.playing) stopPlayback();
            else render();
          }
          return;
        }
        if (input.id === "import-file") { importFile(input.files?.[0]); input.value = ""; return; }
        if (input.id === "analysis-file") {
          const picked = input.files?.[0];
          const label = $("#analysis-file-label");
          const hint = $("#analysis-file-hint");
          $("#analysis-error").textContent = "";
          if (picked && label) label.textContent = picked.name;
          if (picked && hint) hint.textContent = `${(picked.size / 1024 / 1024).toFixed(picked.size < 1048576 ? 2 : 1)} MB ready · choose another file to replace it`;
          return;
        }
        if (input.id === "analysis-auto-detect") {
          const auto = input.checked;
          for (const field of [$("#analysis-tempo"), $("#analysis-meter")]) {
            if (field) { field.disabled = auto; field.closest("label")?.classList.toggle("is-muted", auto); }
          }
          return;
        }
        if (input.id === "analysis-kind") {
          updateAnalysisKindUi();
          hideAnalysisRetry();
          const analysisError = $("#analysis-error");
          if (analysisError) analysisError.textContent = "";
          return;
        }
        if (input.matches("[data-note-field]")) {
          try { mutateNote(input.dataset.noteId, input.dataset.noteField, input.value); }
          catch (error) { showToast(error.message); render(); }
          return;
        }
        if (input.matches("[data-part-field]")) {
          updatePartField(current(), input.dataset.partId, input.dataset.partField, input.value);
          return;
        }
        if (input.matches("[data-project-field]")) {
          try { saveProjectField(input); }
          catch (error) { showToast(error.message); render(); }
        }
      });
      document.addEventListener("input", event => {
        const input = event.target;
        if (input.id === "midi-velocity") {
          const output = $("#midi-velocity-value");
          if (output) output.textContent = `${SonoraMidi.clampVelocityPercent(input.value)}%`;
          return;
        }
        if (input.id === "song-volume") { const audio = $("#song-audio"); if (audio) audio.volume = Math.max(0, Math.min(1, Number(input.value) || .9)); return; }
        if (input.id === "song-seek") { const audio = $("#song-audio"); if (audio && Number.isFinite(Number(input.value))) { audio.currentTime = Number(input.value); } return; }
        if (input.id === "play-volume") {
          if (state.playing && state.playback?.master) {
            try { state.playback.master.gain.setTargetAtTime(Math.max(.02, Math.min(1, Number(input.value) || .85)), state.audio.currentTime, .02); } catch (_) { /* gain node may be closing */ }
          }
          return;
        }
        if (input.id === "library-search") {
          state.filter = input.value;
          const selection = [input.selectionStart, input.selectionEnd];
          render();
          const replacement = $("#library-search");
          replacement.focus();
          replacement.setSelectionRange(selection[0], selection[1]);
          return;
        }
        if (input.matches("[data-project-field='title']")) {
          const project = current();
          if (project) {
            project.title = input.value.slice(0, 100) || "Untitled score";
            persist();
            $("#recent-projects").innerHTML = state.projects.slice(0, 8).map(item => `<button class="project-shortcut ${item.id === state.currentId ? "current" : ""}" type="button" data-shortcut="${esc(item.id)}" title="${esc(item.title)}"><span class="project-dot"></span>${esc(item.title)}</button>`).join("");
          }
        }
      });
      document.addEventListener("submit", event => {
        const form = event.target;
        if (form.id === "project-form") {
          event.preventDefault();
          try { createProject($("#new-title").value, $("#new-instrument").value); }
          catch (error) { $("#project-error").textContent = error.message; }
          return;
        }
        if (form.id === "catalog-form") {
          event.preventDefault();
          searchCatalog();
          return;
        }
        if (form.id === "song-search-form") {
          event.preventDefault();
          state.lastSongQuery = $("#song-search-query")?.value || "";
          searchSongs();
          return;
        }
        if (form.id === "song-upload-form") {
          event.preventDefault();
          analyzeSongUpload();
          return;
        }
        if (form.id === "youtube-form") {
          event.preventDefault();
          lookupYouTube();
        }
      });
      window.addEventListener("beforeunload", () => {
        if (playbackSessionActive()) stopPlayback(false);
        if (midiPlayer) { try { midiPlayer.panic(); } catch (_) { /* Page is closing. */ } }
      });
      window.addEventListener("pagehide", () => {
        if (midiPlayer) { try { midiPlayer.panic(); } catch (_) { /* Page is closing. */ } }
      });
      document.addEventListener("keydown", event => {
        if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
        const target = event.target;
        if (target && (target.matches?.("input, textarea, select, [contenteditable]") || target.closest?.("dialog[open]"))) return;
        if (state.view !== "practice" || !["coach", "chords"].includes(state.practiceTool)) return;
        const key = event.key.length === 1 ? event.key.toLowerCase() : "";
        const midi = PIANO_KEY_MAP[key];
        if (midi == null) return;
        event.preventDefault();
        handleMidiInput(midi);
      });
      loadState();
      loadCheckpoints();
      loadPracticeHistory();
      loadMidiPrefs();
      restoreSessionView();
      ensureExternalPianoBridge();
      render();
      checkBackend();
      restoreCloudAccount().finally(() => { resumeAnalysisJob(); });
      window.addEventListener("focus", () => {
        if (state.cloud.ready) syncCloudLibrary().catch(error => showToast(`Cloud sync failed: ${error.message}`));
      });
    })();
