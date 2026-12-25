/* Sonora External Piano panel markup. Pure string renderer so the panel can
   be tested without a DOM. The panel is shown for Piano scores only. */
(function (root, factory) {
  const panel = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = panel;
  root.SonoraMidiPanel = panel;
})(globalThis, function () {
  "use strict";

  const STATUS_LABELS = {
    idle: "Not connected",
    requesting: "Waiting for permission…",
    connecting: "Connecting…",
    connected: "Connected",
    disconnected: "Disconnected",
    "no-device": "No piano found",
    "permission-denied": "MIDI permission denied",
    unsupported: "Web MIDI unavailable",
    error: "Connection error"
  };
  const KIND_LABELS = { usb: "USB MIDI", "bluetooth-midi": "Bluetooth MIDI", system: "MIDI output" };
  const DEFAULT_MESSAGES = {
    idle: "Choose your KAWAI KDP120 or another MIDI output, then press Connect piano. USB MIDI and Bluetooth MIDI appear here only when your browser exposes them.",
    requesting: "Confirm the MIDI permission prompt in your browser.",
    connecting: "Opening the MIDI output…",
    connected: "Ready to play.",
    disconnected: "Piano disconnected. Reconnect when it is available.",
    "no-device": "No MIDI output device found. Connect the piano by USB, or pair Bluetooth MIDI in your system settings, then press Scan devices.",
    "permission-denied": "MIDI permission was denied. Allow MIDI access for this site in browser settings and try again.",
    unsupported: "Web MIDI is not available in this browser. Use Chrome, Edge, Opera, or Firefox on a laptop, or the Sonora desktop app. On a phone, Safari on iPhone and iPad has no Web MIDI; Chrome for Android supports Web MIDI for devices that Android exposes as MIDI outputs.",
    error: "Could not connect to the piano. Check the USB cable or Bluetooth MIDI pairing and try again."
  };
  const BLE_UUID_DISPLAY = "03B80E5A-EDE8-4B33-A751-6CE34EC4C700";

  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const number = (value, fallback) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  };

  function statusLabel(status) {
    return STATUS_LABELS[status] || STATUS_LABELS.idle;
  }

  function kindLabel(kind) {
    return KIND_LABELS[kind] || KIND_LABELS.system;
  }

  function formatTime(seconds) {
    const value = Math.max(0, Number(seconds) || 0);
    const total = Math.floor(value + 1e-6);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
  }

  function formatPosition(progress) {
    const safe = progress && typeof progress === "object" ? progress : {};
    const measure = Math.max(1, Math.round(number(safe.measure, 1)));
    const beat = Math.max(0, number(safe.beat, 0));
    const beatLabel = Number((beat + 1).toFixed(2));
    return `Measure ${measure} · beat ${beatLabel}`;
  }

  function summaryText(summary) {
    if (!summary || typeof summary !== "object") return "";
    const noteCount = Math.max(0, Math.round(number(summary.noteCount, 0)));
    if (!noteCount) return "No playable notes for this selection. Check the hand, staff, part, or mute/solo settings.";
    const parts = [`${noteCount} note${noteCount === 1 ? "" : "s"}`];
    if (summary.measureCount) parts.push(`${summary.measureCount} measure${summary.measureCount === 1 ? "" : "s"}`);
    parts.push(formatTime(summary.durationSeconds));
    const channels = Array.isArray(summary.channels) && summary.channels.length ? summary.channels.join(", ") : "1";
    parts.push(`MIDI channel ${channels}`);
    parts.push(summary.hasPedal ? "sustain pedal data included" : "no pedal data (pedal is not invented)");
    if (summary.skipped) parts.push(`${summary.skipped} invalid or out-of-range note${summary.skipped === 1 ? "" : "s"} skipped`);
    return `Will send: ${parts.join(" · ")}.`;
  }

  function render(project, view = {}) {
    if (!project || project.instrument !== "Piano") return "";
    const v = view && typeof view === "object" ? view : {};
    const supported = v.supported !== false;
    const status = supported || v.status !== "unsupported" ? String(v.status || "idle") : "unsupported";
    const devices = Array.isArray(v.devices) ? v.devices : [];
    const parts = Array.isArray(v.parts) ? v.parts : (Array.isArray(project.parts) ? project.parts : []);
    const selectedId = String(v.selectedId || "");
    const connected = status === "connected";
    const connectedName = String(v.connectedName || "");
    const requesting = status === "requesting" || status === "connecting";
    const playing = v.playing === true;
    const paused = playing && v.paused === true;
    const summary = v.summary && typeof v.summary === "object" ? v.summary : null;
    const canPlay = Boolean(summary && Number(summary.noteCount) > 0);
    const progress = v.progress && typeof v.progress === "object" ? v.progress : {};
    const percent = clamp(number(progress.percent, 0), 0, 100);
    const playhead = Math.max(0, number(progress.playheadSeconds, 0));
    const duration = summary ? Math.max(0, number(summary.durationSeconds, 0)) : 0;
    const tempo = clamp(number(v.tempo, number(project.tempo, 96)), 20, 300);
    const velocity = clamp(Math.round(number(v.velocity, 100)), 10, 150);
    const transpose = clamp(Math.round(number(v.transpose, 0)), -24, 24);
    const hand = ["L", "R"].includes(v.hand) ? v.hand : "both";
    const partId = String(v.partId || "all");
    const staff = ["1", "2"].includes(String(v.staff || "")) ? String(v.staff) : "all";
    const selectedPartExists = partId === "all" || parts.some(part => String(part.id) === partId);
    const activePartId = selectedPartExists ? partId : "all";
    const activeStaff = staff;

    const statusMessage = connected
      ? (v.message || `Connected to ${connectedName || "MIDI output"}. Ready to play.`)
      : (v.message || DEFAULT_MESSAGES[status] || DEFAULT_MESSAGES.idle);
    const pillText = connected && connectedName ? `Connected · ${connectedName}` : statusLabel(status);

    const deviceOptions = devices.length
      ? devices.map(device => {
        const id = String(device.id ?? "");
        const label = `${device.name || "MIDI output"}${device.manufacturer ? ` · ${device.manufacturer}` : ""} [${device.kindLabel || kindLabel(device.kind)}]`;
        return `<option value="${esc(id)}" ${id === selectedId ? "selected" : ""}>${esc(label)}</option>`;
      }).join("")
      : `<option value="">${supported ? "No MIDI outputs found — press Scan devices" : "Web MIDI is unavailable in this browser"}</option>`;

    const partOptions = [`<option value="all" ${activePartId === "all" ? "selected" : ""}>All audible parts (follows mute/solo)</option>`]
      .concat(parts.map(part => {
        const id = String(part.id ?? "");
        const count = Number.isFinite(Number(part.count)) ? ` · ${Number(part.count)} notes` : "";
        const silent = part.muted ? " (muted)" : "";
        return `<option value="${esc(id)}" ${id === activePartId ? "selected" : ""}>${esc(part.name || id)}${esc(silent)}${esc(count)}</option>`;
      })).join("");

    const staffOptions = [
      ["all", "All staves"],
      ["1", "Staff 1 only"],
      ["2", "Staff 2 only"]
    ].map(([value, label]) => `<option value="${value}" ${activeStaff === value ? "selected" : ""}>${label}</option>`).join("");

    const transposeOptions = [];
    for (let value = -24; value <= 24; value++) {
      const label = value === 0 ? "0 · written pitch" : `${value > 0 ? "+" : ""}${value} semitone${Math.abs(value) === 1 ? "" : "s"}`;
      transposeOptions.push(`<option value="${value}" ${value === transpose ? "selected" : ""}>${label}</option>`);
    }

    const handButtons = [
      ["both", "Both hands"],
      ["L", "Left hand"],
      ["R", "Right hand"]
    ].map(([value, label]) => `<button class="button midi-hand-button ${hand === value ? "active" : ""}" type="button" data-action="midi-hand" data-hand="${value}" aria-pressed="${hand === value}">${label}</button>`).join("");

    const summaryMessage = summaryText(summary);
    const supportNote = supported
      ? `Uses the Web MIDI API and requests note messages only (no SysEx). Only MIDI output ports are listed, so Bluetooth audio speakers are never shown. Bluetooth MIDI (BLE MIDI service <code>${BLE_UUID_DISPLAY}</code>) is selectable only when your browser and operating system expose the piano as a MIDI output.`
      : `This browser does not expose Web MIDI. On a laptop, use Chrome, Edge, Opera, or Firefox (desktop), or the Sonora desktop app. On a phone, use Chrome for Android; Safari on iPhone and iPad has no Web MIDI. Bluetooth MIDI appears only when the operating system exposes the piano as a MIDI output; Android BLE MIDI pairing may need the later Sonora Android app.`;

    return `<section class="card external-piano" id="external-piano" aria-label="External piano" data-midi-status="${esc(status)}">
  <div class="card-head">
    <div>
      <span class="eyebrow">External piano · Web MIDI</span>
      <h2>Play on your KAWAI KDP120</h2>
      <p>Send this piano score directly to your digital piano over USB MIDI or Bluetooth MIDI where the browser exposes it. Keyboard and Web Audio playback stay separate. For a mixed or uncertain transcription, review the flagged notes and choose the Part to play.</p>
    </div>
    <span class="pill external-piano-pill ${connected ? "green" : ""}" id="midi-status-pill">${esc(pillText)}</span>
  </div>
  <div class="midi-connect-row">
    <label class="midi-device-field"><span class="field-label">MIDI output device</span>
      <select id="midi-device" aria-label="MIDI output device" ${!supported || requesting ? "disabled" : ""}>${deviceOptions}</select>
    </label>
    <div class="midi-button-row">
      <button class="button primary" type="button" data-action="midi-connect" id="midi-connect-button" ${!supported || requesting ? "disabled" : ""}>${connected ? "Reconnect" : "Connect piano"}</button>
      <button class="button" type="button" data-action="midi-scan" ${!supported || requesting ? "disabled" : ""}>Scan devices</button>
      <button class="button" type="button" data-action="midi-disconnect" ${connected ? "" : "disabled"}>Disconnect</button>
      <button class="button" type="button" data-action="midi-test-note" ${connected ? "" : "disabled"}>Test note</button>
    </div>
  </div>
  <p class="midi-status-line" id="midi-status-text" role="status">${esc(statusMessage)}</p>
  <p class="midi-note ${supported ? "" : "midi-note-warning"}">${supportNote}</p>
  <div class="midi-transport" role="group" aria-label="External piano transport">
    <button class="play-button" type="button" data-action="midi-play" id="midi-play-button" ${connected && canPlay && !playing ? "" : "disabled"}>▶ Play on piano</button>
    <button class="button" type="button" data-action="midi-pause" ${connected && playing && !paused ? "" : "disabled"}>Pause</button>
    <button class="button" type="button" data-action="midi-resume" ${connected && paused ? "" : "disabled"}>Resume</button>
    <button class="button" type="button" data-action="midi-stop" ${playing ? "" : "disabled"}>Stop</button>
    <button class="button midi-panic" type="button" data-action="midi-panic" ${connected ? "" : "disabled"}>All notes off</button>
  </div>
  <div class="playback-progress" role="progressbar" aria-label="Piano playback progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(percent)}">
    <div class="job-progress-track"><span id="midi-progress" style="width:${percent}%"></span></div>
    <span class="playback-time" id="midi-position">${esc(formatPosition(progress))} · ${esc(formatTime(playhead))} / ${esc(formatTime(duration))}</span>
  </div>
  <div class="midi-settings">
    <label class="midi-field"><span class="field-label">Tempo · BPM</span><input type="number" id="midi-tempo" min="20" max="300" step="1" value="${Math.round(tempo)}" ${requesting ? "disabled" : ""}></label>
    <label class="midi-field"><span class="field-label">Velocity · <output id="midi-velocity-value">${velocity}%</output></span><input type="range" id="midi-velocity" min="10" max="150" step="5" value="${velocity}" ${requesting ? "disabled" : ""}></label>
    <label class="midi-field"><span class="field-label">Transpose</span><select id="midi-transpose" ${requesting ? "disabled" : ""}>${transposeOptions.join("")}</select></label>
    <label class="midi-field"><span class="field-label">Part to play</span><select id="midi-part" ${requesting ? "disabled" : ""}>${partOptions}</select></label>
    <label class="midi-field"><span class="field-label">Staff to play</span><select id="midi-staff" ${requesting ? "disabled" : ""}>${staffOptions}</select></label>
    <div class="midi-field"><span class="field-label">Hands</span><div class="midi-hand-group" role="group" aria-label="Hands to play">${handButtons}</div></div>
  </div>
  <p class="midi-summary" id="midi-summary">${esc(summaryMessage)}</p>
  <div class="midi-upload-row">
    <span class="field-label">Add or replace music</span>
    <button class="button" type="button" data-action="open-analysis">Sheet image / PDF / MusicXML</button>
    <button class="button" type="button" data-action="open-audio-analysis">Audio (MP3, WAV, M4A)</button>
    <button class="button" type="button" data-action="open-video-analysis">Video</button>
  </div>
</section>`;
  }

  return { render, statusLabel, kindLabel, formatTime, formatPosition, summaryText, STATUS_LABELS, DEFAULT_MESSAGES, BLE_UUID_DISPLAY };
});
