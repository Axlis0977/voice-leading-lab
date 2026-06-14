/* =========================================================
   VOICE-LEADING SIMULATOR
   Fretboard data + renderer + interaction
   ========================================================= */

// ---------- THEME ----------
(function () {
  const t = document.querySelector('[data-theme-toggle]');
  const r = document.documentElement;
  let d = matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light';
  r.setAttribute('data-theme', d);
  t && t.addEventListener('click', () => {
    d = d === 'dark' ? 'light' : 'dark';
    r.setAttribute('data-theme', d);
    t.setAttribute('aria-label', 'Switch to ' + (d === 'dark' ? 'light' : 'dark') + ' mode');
    t.innerHTML = d === 'dark'
      ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>'
      : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  });
})();

// ---------- MUSIC THEORY DATA ----------

// Strings from low to high: E2 A2 D3 G3 B3 E4
// We will render strings top-to-bottom as high-E (top) to low-E (bottom),
// which is the standard "looking at the fretboard from the player's view, neck horizontal".
const STRINGS = ['E', 'A', 'D', 'G', 'B', 'e']; // index 0 = low E, 5 = high E
const STRING_OPEN_NOTE = [4, 9, 2, 7, 11, 4]; // semitone class: E,A,D,G,B,E
const NOTE_NAMES_SHARP = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const NOTE_NAMES_FLAT  = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];

function noteAt(stringIdx, fret) {
  return (STRING_OPEN_NOTE[stringIdx] + fret) % 12;
}
function noteName(pc, preferFlat = false) {
  return (preferFlat ? NOTE_NAMES_FLAT : NOTE_NAMES_SHARP)[pc];
}
// special displays
function displayNoteName(pc, chord) {
  // E7 uses G# (sharp), Dm uses F (natural — same as default), Am uses C (default)
  // Use sharps everywhere — clearer for guitar students.
  return NOTE_NAMES_SHARP[pc];
}

// CHORDS
// Each chord has tones (pitch classes) and a fixed mapping from pitch class -> interval role.
const CHORDS = {
  Am: {
    name: 'Am',
    roman: 'i',
    rootPc: 9,
    tones: { 9: 'R', 0: '3', 4: '5' },          // A=R, C=3 (m3), E=5
    notes: 'A · C · E',
    description: 'Tonic — the home chord.',
  },
  Dm: {
    name: 'Dm',
    roman: 'iv',
    rootPc: 2,
    tones: { 2: 'R', 5: '3', 9: '5' },          // D=R, F=3, A=5
    notes: 'D · F · A',
    description: 'Subdominant — pulls upward.',
  },
  E7: {
    name: 'E7',
    roman: 'V⁷',
    rootPc: 4,
    tones: { 4: 'R', 8: '3', 11: '5', 2: '♭7' },// E=R, G#=3, B=5, D=b7
    notes: 'E · G♯ · B · D',
    description: 'Dominant 7 — wants to resolve to i.',
  },
};

// VOICINGS — each is a list of { string: 0-5 (low to high), fret: int }
// Strings: 0=lowE, 1=A, 2=D, 3=G, 4=B, 5=highE
// null = string muted/unused
const VOICINGS = {
  Am: [
    {
      label: 'Open position',
      position: 'Open',
      frets: [null, 0, 2, 2, 1, 0],  // standard open Am: x 0 2 2 1 0
    },
    {
      label: '5th position barre',
      position: '5th fret',
      frets: [5, 7, 7, 5, 5, 5],     // Am barre at 5
    },
    {
      label: '7th position (A shape)',
      position: '7th fret',
      frets: [null, 7, 10, 9, 10, null], // partial Am with C on top
    },
    {
      label: '12th position',
      position: '12th fret',
      frets: [null, 12, 14, 14, 13, 12], // Am octave higher
    },
  ],
  Dm: [
    {
      label: 'Open position',
      position: 'Open',
      frets: [null, null, 0, 2, 3, 1], // standard open Dm: x x 0 2 3 1
    },
    {
      label: '5th position',
      position: '5th fret',
      frets: [null, 5, 7, 7, 6, 5],   // Dm A-shape barre at 5
    },
    {
      label: '10th position barre',
      position: '10th fret',
      frets: [10, 12, 12, 10, 10, 10], // E-shape Dm barre at 10
    },
  ],
  E7: [
    {
      label: 'Open position',
      position: 'Open',
      frets: [0, 2, 0, 1, 0, 0],      // standard E7: 0 2 0 1 0 0
    },
    {
      label: '7th position (A-shape)',
      position: '7th fret',
      frets: [null, 7, 6, 7, 5, null], // E7 A-shape at 7
    },
    {
      label: '12th position',
      position: '12th fret',
      frets: [12, 14, 12, 13, 12, 12], // E7 E-shape at 12
    },
  ],
};

// GUIDE-TONE LINES
// Each line: 4 notes (one per chord in i-iv-V-i sequence)
// Note format: { pc: pitch class, label: display name }
// Movement: how far in semitones to the next chord's note
const GUIDE_LINES = [
  {
    id: 'C-D-D-C',
    label: 'C → D → D → C',
    description: '3rd of i → 5th of iv → ♭7 of V⁷ → 3rd of i. Holds D across the iv→V change.',
    sequence: [
      { chord: 'Am', pc: 0, role: '3' },   // C
      { chord: 'Dm', pc: 2, role: 'R' },   // D
      { chord: 'E7', pc: 2, role: '♭7' },  // D (common tone with Dm!)
      { chord: 'Am', pc: 0, role: '3' },   // C
    ]
  },
  {
    id: 'E-F-E-E',
    label: 'E → F → E → E',
    description: '5th of i → 3rd of iv → R of V → 5th of i. Only one voice moves — F to E (half step).',
    sequence: [
      { chord: 'Am', pc: 4, role: '5' },   // E
      { chord: 'Dm', pc: 5, role: '3' },   // F
      { chord: 'E7', pc: 4, role: 'R' },   // E
      { chord: 'Am', pc: 4, role: '5' },   // E
    ]
  },
  {
    id: 'A-A-G#-A',
    label: 'A → A → G♯ → A',
    description: 'R of i → 5th of iv → 3rd of V → R of i. The leading-tone resolution G♯ → A is the heart of dominant function.',
    sequence: [
      { chord: 'Am', pc: 9, role: 'R' },   // A
      { chord: 'Dm', pc: 9, role: '5' },   // A
      { chord: 'E7', pc: 8, role: '3' },   // G#
      { chord: 'Am', pc: 9, role: 'R' },   // A
    ]
  },
  {
    id: 'E-F-D-C',
    label: 'E → F → D → C',
    description: '5 → ♭3 of iv → ♭7 of V → 3 of i. A descending bass-like inner line, all half/whole steps.',
    sequence: [
      { chord: 'Am', pc: 4, role: '5' },
      { chord: 'Dm', pc: 5, role: '3' },
      { chord: 'E7', pc: 2, role: '♭7' },
      { chord: 'Am', pc: 0, role: '3' },
    ]
  },
];

// COMMON TONES (pitch class shared between two chords)
const COMMON_TONES = {
  'Am-Dm': [9],         // A
  'Dm-Am': [9],
  'Dm-E7': [2],         // D
  'E7-Dm': [2],
  'E7-Am': [4],         // E
  'Am-E7': [4],
};

// ---------- FRETBOARD RENDERER ----------

const FB = {
  el: document.getElementById('fretboard'),
  startFret: 0,
  numFrets: 13, // 0 through 12
  width: 900,
  height: 260,
  padL: 60,
  padR: 30,
  padT: 30,
  padB: 30,
};

function getFretRange(voicing) {
  const used = voicing.frets.filter(f => f !== null);
  const min = Math.min(...used);
  const max = Math.max(...used);
  if (min === 0 || max <= 5) return { start: 0, end: 5 };
  if (max - min <= 4) {
    const start = Math.max(0, min - 1);
    return { start, end: Math.min(start + 5, 24) };
  }
  return { start: Math.max(0, min - 1), end: Math.min(max + 1, 24) };
}

function colorForRole(role) {
  switch (role) {
    case 'R': return 'var(--c-root)';
    case '3': return 'var(--c-third)';
    case '5': return 'var(--c-fifth)';
    case '♭7':
    case '7': return 'var(--c-seventh)';
    default:  return 'var(--color-text-muted)';
  }
}

function renderFretboard(chordKey, voicingIdx, options) {
  const opts = Object.assign({
    showLabels: true,
    showIntervals: false,
    activeGuides: [], // array of guide line ids
    commonTones: false,
    highlightNote: null, // { pc, glowColor } – used by sequence player
  }, options || {});

  const chord = CHORDS[chordKey];
  const voicing = VOICINGS[chordKey][voicingIdx];
  const range = getFretRange(voicing);

  const W = FB.width, H = FB.height;
  const innerW = W - FB.padL - FB.padR;
  const innerH = H - FB.padT - FB.padB;
  const fretsShown = range.end - range.start;
  const fretW = innerW / fretsShown;
  const strSpacing = innerH / 5; // 6 strings, 5 gaps

  let svg = '';

  // Fretboard background (wood-tone gradient is on container; here we draw light surface for clarity)
  svg += `<defs>
    <linearGradient id="board" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#d4b585"/>
      <stop offset="1" stop-color="#b8966a"/>
    </linearGradient>
    <filter id="dotShadow" x="-50%" y="-50%" width="200%" height="200%">
      <feDropShadow dx="0" dy="1" stdDeviation="1.5" flood-color="#000" flood-opacity="0.35"/>
    </filter>
    <filter id="glow">
      <feGaussianBlur stdDeviation="3" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>`;

  svg += `<rect x="${FB.padL}" y="${FB.padT}" width="${innerW}" height="${innerH}" fill="url(#board)" rx="4"/>`;

  // Inlay dots (3, 5, 7, 9, 12, 15, 17, 19, 21)
  const inlayFrets = [3, 5, 7, 9, 15, 17, 19, 21];
  const doubleInlay = [12, 24];
  for (let f = range.start + 1; f <= range.end; f++) {
    const x = FB.padL + (f - range.start - 0.5) * fretW;
    if (inlayFrets.includes(f)) {
      svg += `<circle cx="${x}" cy="${FB.padT + innerH / 2}" r="6" fill="#fffbe8" opacity="0.55"/>`;
    } else if (doubleInlay.includes(f)) {
      svg += `<circle cx="${x}" cy="${FB.padT + innerH * 0.3}" r="6" fill="#fffbe8" opacity="0.55"/>`;
      svg += `<circle cx="${x}" cy="${FB.padT + innerH * 0.7}" r="6" fill="#fffbe8" opacity="0.55"/>`;
    }
  }

  // Frets (vertical lines)
  for (let f = 0; f <= fretsShown; f++) {
    const x = FB.padL + f * fretW;
    const isNut = (range.start === 0 && f === 0);
    svg += `<line x1="${x}" y1="${FB.padT}" x2="${x}" y2="${FB.padT + innerH}"
              stroke="${isNut ? '#1a0e05' : '#2a1a0a'}"
              stroke-width="${isNut ? 6 : 2}"
              stroke-linecap="round"/>`;
  }

  // Fret numbers (below)
  for (let f = 0; f <= fretsShown; f++) {
    const actualFret = range.start + f;
    if (actualFret === 0) continue;
    const x = FB.padL + (f - 0.5) * fretW;
    svg += `<text x="${x}" y="${FB.padT + innerH + 18}" text-anchor="middle"
              fill="rgba(255,255,255,.7)" font-family="JetBrains Mono, monospace" font-size="11">${actualFret}</text>`;
  }

  // Strings (horizontal lines). Render high-E on top so it reads like player view.
  // string index 5 (high-e) at row 0 (top), string index 0 (low-E) at row 5 (bottom)
  for (let s = 0; s < 6; s++) {
    const y = FB.padT + s * strSpacing;
    const stringIdx = 5 - s; // top row = high e (idx 5)
    const thickness = 1 + (5 - stringIdx) * 0.35;
    svg += `<line x1="${FB.padL}" y1="${y}" x2="${FB.padL + innerW}" y2="${y}"
              stroke="#e8d8b8" stroke-width="${thickness}" opacity="0.9"/>`;
    // String label on left
    svg += `<text x="${FB.padL - 14}" y="${y + 4}" text-anchor="middle"
              fill="rgba(255,255,255,.85)" font-family="JetBrains Mono, monospace"
              font-size="12">${STRINGS[stringIdx]}</text>`;
  }

  // ---- Compute common tones ----
  let commonTonePcs = new Set();
  if (opts.commonTones) {
    // show all pcs that appear in any pair involving this chord
    Object.keys(COMMON_TONES).forEach(k => {
      const [a, b] = k.split('-');
      if (a === chordKey || b === chordKey) {
        COMMON_TONES[k].forEach(pc => commonTonePcs.add(pc));
      }
    });
  }

  // ---- Compute guide tones active on this chord ----
  const guideTonePcs = new Map(); // pc -> array of guide ids that contain it
  opts.activeGuides.forEach(gId => {
    const g = GUIDE_LINES.find(x => x.id === gId);
    if (!g) return;
    const step = g.sequence.find(s => s.chord === chordKey);
    if (step) {
      if (!guideTonePcs.has(step.pc)) guideTonePcs.set(step.pc, []);
      guideTonePcs.get(step.pc).push(gId);
    }
  });

  // ---- Render chord-tone dots from voicing ----
  voicing.frets.forEach((fret, stringIdx) => {
    if (fret === null) {
      // Render an X above the string
      const y = FB.padT + (5 - stringIdx) * strSpacing;
      svg += `<text x="${FB.padL - 28}" y="${y + 4}" text-anchor="middle"
                fill="rgba(255,255,255,.6)" font-family="JetBrains Mono, monospace" font-size="13">×</text>`;
      return;
    }
    if (fret < range.start || fret > range.end) return;
    const x = (fret === 0)
      ? FB.padL - 22 // place open-string notes just left of the nut
      : FB.padL + (fret - range.start - 0.5) * fretW;
    const y = FB.padT + (5 - stringIdx) * strSpacing;

    const pc = noteAt(stringIdx, fret);
    const role = chord.tones[pc] || '?';
    const isCommonTone = commonTonePcs.has(pc);
    const isGuideTone = guideTonePcs.has(pc);

    const radius = 14;
    let fill = colorForRole(role);
    let stroke = 'rgba(255,255,255,.85)';
    let strokeWidth = 1.5;
    let extraRing = '';

    if (isGuideTone) {
      extraRing += `<circle cx="${x}" cy="${y}" r="${radius + 5}" fill="none" stroke="var(--c-guide)" stroke-width="2.5" stroke-dasharray="3 2" filter="url(#glow)"/>`;
    }
    if (isCommonTone) {
      extraRing += `<circle cx="${x}" cy="${y}" r="${radius + 9}" fill="none" stroke="var(--c-common)" stroke-width="2" opacity="0.85"/>`;
    }
    if (opts.highlightNote && opts.highlightNote.pc === pc) {
      extraRing += `<circle cx="${x}" cy="${y}" r="${radius + 12}" fill="none" stroke="${opts.highlightNote.color || 'var(--c-guide)'}" stroke-width="3" opacity="0.9" filter="url(#glow)"/>`;
    }

    let labelText = '';
    if (opts.showIntervals && role !== '?') labelText = role;
    else if (opts.showLabels) labelText = displayNoteName(pc, chord);

    svg += extraRing;
    svg += `<circle cx="${x}" cy="${y}" r="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" filter="url(#dotShadow)"/>`;
    if (labelText) {
      svg += `<text x="${x}" y="${y + 4}" text-anchor="middle" fill="white"
                font-family="JetBrains Mono, monospace" font-weight="500" font-size="11">${labelText}</text>`;
    }
  });

  FB.el.innerHTML = svg;
}

// ---------- STATE & WIRING ----------

const state = {
  chord: 'Am',
  positionIdx: 0,
  activeGuides: new Set(),
  showCommonTones: false,
  showLabels: true,
  showIntervals: false,
};

function rerender() {
  renderFretboard(state.chord, state.positionIdx, {
    showLabels: state.showLabels,
    showIntervals: state.showIntervals,
    activeGuides: Array.from(state.activeGuides),
    commonTones: state.showCommonTones,
  });
  updateMeta();
  updateVoicingReadout();
}

function updateMeta() {
  const chord = CHORDS[state.chord];
  const v = VOICINGS[state.chord][state.positionIdx];
  document.getElementById('fb-chord-name').textContent = chord.name + '  ' + '(' + chord.roman + ')';
  document.getElementById('fb-chord-meta').textContent =
    `${chord.description}  ·  ${v.label}  ·  ${chord.notes}`;
}

function updateVoicingReadout() {
  const chord = CHORDS[state.chord];
  const v = VOICINGS[state.chord][state.positionIdx];
  const parts = [];
  // Read high to low for guitar convention (top to bottom on screen = high to low pitch)
  for (let s = 5; s >= 0; s--) {
    const f = v.frets[s];
    const stringName = STRINGS[s];
    if (f === null) {
      parts.push(`${stringName}: ×`);
    } else {
      const pc = noteAt(s, f);
      const role = chord.tones[pc] || '–';
      parts.push(`${stringName}: ${displayNoteName(pc)}${role !== '–' ? ' ('+role+')' : ''}`);
    }
  }
  document.getElementById('voicing-readout').textContent = 'Strings (high → low):  ' + parts.join('   ');
}

// Position selector — rebuild for the current chord
function rebuildPositionSelector() {
  const seg = document.getElementById('pos-seg');
  seg.innerHTML = '';
  VOICINGS[state.chord].forEach((v, i) => {
    const btn = document.createElement('button');
    btn.className = 'seg-btn' + (i === state.positionIdx ? ' active' : '');
    btn.innerHTML = `${v.label}<span class="seg-sub">${v.position}</span>`;
    btn.addEventListener('click', () => {
      state.positionIdx = i;
      rebuildPositionSelector();
      rerender();
    });
    seg.appendChild(btn);
  });
}

// Chord segmented control
document.querySelectorAll('#chord-seg .seg-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#chord-seg .seg-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.chord = btn.dataset.chord;
    state.positionIdx = 0;
    rebuildPositionSelector();
    rerender();
  });
});

// Guide-tone toggles — build dynamically
(function buildGuideToggles() {
  const container = document.getElementById('guide-toggles');
  GUIDE_LINES.forEach(g => {
    const label = document.createElement('label');
    label.className = 'toggle-row';
    label.innerHTML = `
      <input type="checkbox" data-guide="${g.id}">
      <span class="gt-line">${g.label}</span>
      <span class="gt-desc" title="${g.description}">${g.description.slice(0, 38)}${g.description.length > 38 ? '…' : ''}</span>
    `;
    container.appendChild(label);
    label.querySelector('input').addEventListener('change', (e) => {
      if (e.target.checked) state.activeGuides.add(g.id);
      else state.activeGuides.delete(g.id);
      rerender();
    });
  });
})();

document.getElementById('show-commontones').addEventListener('change', e => {
  state.showCommonTones = e.target.checked; rerender();
});
document.getElementById('show-labels').addEventListener('change', e => {
  state.showLabels = e.target.checked; rerender();
});
document.getElementById('show-intervals').addEventListener('change', e => {
  state.showIntervals = e.target.checked; rerender();
});

// Practice tabs
document.querySelectorAll('.ptab').forEach(t => {
  t.addEventListener('click', () => {
    document.querySelectorAll('.ptab').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.ptab-panel').forEach(p => p.classList.remove('active'));
    t.classList.add('active');
    document.querySelector(`.ptab-panel[data-panel="${t.dataset.ptab}"]`).classList.add('active');
  });
});

// Sequence player — step through Am → Dm → E7 → Am, holding each for ~1.2s.
// Highlights the active-guide-line note for the current chord, if any guide is active.
let playToken = 0;
document.getElementById('play-seq').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  if (btn.dataset.playing === '1') {
    playToken++; // cancel
    btn.dataset.playing = '0';
    btn.textContent = '▶ Play i – iv – V – i';
    rerender();
    return;
  }
  const myToken = ++playToken;
  btn.dataset.playing = '1';
  btn.textContent = '■ Stop';

  const seq = ['Am', 'Dm', 'E7', 'Am'];

  // pick the same voicing index for each — fallback to 0 if out of range
  for (let i = 0; i < seq.length; i++) {
    if (myToken !== playToken) return;
    const ch = seq[i];
    state.chord = ch;
    state.positionIdx = Math.min(state.positionIdx, VOICINGS[ch].length - 1);

    // sync chord segmented control
    document.querySelectorAll('#chord-seg .seg-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.chord === ch);
    });
    rebuildPositionSelector();

    // Determine highlight: the active guide tone(s) for this chord, if any
    let highlight = null;
    if (state.activeGuides.size > 0) {
      const firstActive = GUIDE_LINES.find(g => state.activeGuides.has(g.id));
      if (firstActive) {
        const step = firstActive.sequence.find(s => s.chord === ch);
        if (step) highlight = { pc: step.pc, color: 'var(--c-guide)' };
      }
    }

    renderFretboard(ch, state.positionIdx, {
      showLabels: state.showLabels,
      showIntervals: state.showIntervals,
      activeGuides: Array.from(state.activeGuides),
      commonTones: state.showCommonTones,
      highlightNote: highlight,
    });
    updateMeta();
    updateVoicingReadout();

    await new Promise(r => setTimeout(r, 1300));
  }

  if (myToken === playToken) {
    btn.dataset.playing = '0';
    btn.textContent = '▶ Play i – iv – V – i';
    rerender();
  }
});

// ---------- INIT ----------
rebuildPositionSelector();
rerender();
