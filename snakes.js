/* ==========================================================================
   HIDAMES SNAKES & LADDERS - COMPLETE CLASSIC RULES ENGINE
   Features:
   - Official 10x10 Boustrophedon Grid (1 to 100)
   - Exact SVG Ladders & Curved Bezier Snakes (perfectly aligned at any size)
   - Roll 6 to Start, Bonus Roll on 6, 3 Consecutive Sixes Cancel Turn
   - Exact Finish on 100 (Stay Put OR Bounce Back configurable)
   - Optional Ladder Bonus Roll & Opponent Knock-out Rules
   - Opening Dice Round with Automatic Tie-Breakers
   - Classic & Random Fair Non-Overlapping Board Layouts
   - Multi-player Rankings (3+ players: Champion, 2nd, 3rd, Lost)
   - Safe Animation Cancellation (zero race conditions / zero lag)
   ========================================================================== */

class SoundManager {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  tone(freq, type, duration, delay = 0, vol = 0.1) {
    if (!this.enabled) return;
    this.init();
    setTimeout(() => {
      try {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
        gain.gain.setValueAtTime(vol, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start();
        osc.stop(this.ctx.currentTime + duration);
      } catch (e) {}
    }, delay);
  }

  roll() {
    for (let i = 0; i < 6; i++) {
      this.tone(180 + Math.random() * 230, 'triangle', 0.05, i * 55, 0.08);
    }
  }

  step() { this.tone(540, 'sine', 0.06, 0, 0.08); }

  unlock() {
    this.tone(523.25, 'triangle', 0.08, 0, 0.12);
    this.tone(659.25, 'triangle', 0.12, 85, 0.12);
    this.tone(783.99, 'triangle', 0.16, 170, 0.14);
  }

  ladder() {
    [392, 494, 587, 784, 988].forEach((f, idx) => {
      this.tone(f, 'triangle', 0.14, idx * 80, 0.13);
    });
  }

  snake() {
    if (!this.enabled) return;
    this.init();
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(520, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(110, this.ctx.currentTime + 0.52);
      gain.gain.setValueAtTime(0.14, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.55);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.56);
    } catch (e) {}
  }

  capture() {
    this.tone(150, 'sawtooth', 0.2, 0, 0.18);
    this.tone(90, 'square', 0.26, 70, 0.18);
  }

  cancelTurn() {
    this.tone(210, 'sawtooth', 0.15, 0, 0.15);
    this.tone(145, 'sawtooth', 0.24, 120, 0.15);
  }

  win() {
    [523, 659, 783, 1046, 1318].forEach((f, idx) => {
      this.tone(f, 'triangle', 0.28, idx * 120, 0.16);
    });
  }
}

const sounds = new SoundManager();

// Classic curated board: 32 completely distinct tiles, no overlaps, no chain loops, no 1 or 100
const CLASSIC_LADDERS = {
  4: 14,
  9: 31,
  20: 38,
  28: 84,
  40: 59,
  51: 67,
  63: 81,
  71: 91
};

const CLASSIC_SNAKES = {
  17: 7,
  54: 34,
  62: 19,
  64: 60,
  87: 24,
  93: 73,
  95: 75,
  99: 78
};

const SNAKE_PALETTES = [
  { body: '#c62828', stripe: '#ff8a80', dark: '#6d1212' },
  { body: '#2e7d32', stripe: '#a5d6a7', dark: '#134216' },
  { body: '#6a1b9a', stripe: '#ce93d8', dark: '#380954' },
  { body: '#ef6c00', stripe: '#ffcc80', dark: '#8c3d00' },
  { body: '#00695c', stripe: '#80cbc4', dark: '#003831' }
];

const DICE_PIPS = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8]
};

const ALL_COLORS = ['red', 'green', 'yellow', 'blue'];

// Game State
let config = {
  mode: 'local', // 'local' | 'ai'
  playerCount: 2,
  layout: 'classic', // 'classic' | 'random'
  needSixToStart: true,
  exactFinish: true,
  bounceBack: false,
  threeSixCancel: true,
  ladderBonus: false,
  captureEnabled: false,
  openingRound: true,
  fastMode: false,
  players: [
    { color: 'red', name: 'Player 1', isAi: false },
    { color: 'green', name: 'Player 2', isAi: false },
    { color: 'yellow', name: 'Player 3', isAi: false },
    { color: 'blue', name: 'Player 4', isAi: false }
  ]
};

let ladders = { ...CLASSIC_LADDERS };
let snakes = { ...CLASSIC_SNAKES };
let snakePaths = {}; // head -> { p0, c1, c2, p3 } for exact bezier glide animation

let activePlayers = []; // array of color strings
let positions = {}; // color -> tile number (0 = off-board, 1..100)
let finishOrder = []; // color strings in finishing order
let currentTurnIdx = 0;
let consecutiveSixes = 0;
let turnStartPos = 0;
let isMatchActive = false;
let isPaused = false;
let isRollingOrMoving = false;
let matchRunId = 0; // cancellation token prevents stale async ticks on restart

// Persistent Session ID for Online Reconnection
let mySessionId = localStorage.getItem('hidames_player_session_id');
if (!mySessionId) {
  mySessionId = 'sess_' + Math.random().toString(36).substring(2, 10);
  localStorage.setItem('hidames_player_session_id', mySessionId);
}

// Online State
let onlineCapacity = 4;
let hostChosenColor = 'red';
let myOnlineColor = 'red';

// Refresh guard during active match
window.addEventListener('beforeunload', (e) => {
  if (isMatchActive) {
    e.preventDefault();
    e.returnValue = 'Match in progress. Leaving will reset your game!';
    return e.returnValue;
  }
});

// --- Board Geometry (10x10 Boustrophedon) ---
function getTileCoords(tile) {
  if (tile <= 0) return { row: 9.5, col: -0.5, x: -50, y: 950 };
  const idx = tile - 1;
  const rowFromBottom = Math.floor(idx / 10);
  const colInRow = idx % 10;
  const col = (rowFromBottom % 2 === 0) ? colInRow : (9 - colInRow);
  const row = 9 - rowFromBottom;
  return {
    row,
    col,
    x: col * 100 + 50,
    y: row * 100 + 50
  };
}

function getActiveRoster() {
  return config.players.slice(0, config.playerCount);
}

// --- Fair Procedural Board Generator (No overlaps, no loops) ---
function generateRandomBoard() {
  const used = new Set([1, 100]);
  const newLadders = {};
  const newSnakes = {};

  let attempts = 0;
  while (Object.keys(newLadders).length < 7 && attempts < 400) {
    attempts++;
    const start = 2 + Math.floor(Math.random() * 76); // 2..77
    const startRow = Math.floor((start - 1) / 10);
    const minEndRow = startRow + 1;
    const maxEndRow = Math.min(9, startRow + 4);
    const endRow = minEndRow + Math.floor(Math.random() * (maxEndRow - minEndRow + 1));
    const end = endRow * 10 + 1 + Math.floor(Math.random() * 10);

    if (end <= start + 7 || end >= 100 || used.has(start) || used.has(end)) continue;
    newLadders[start] = end;
    used.add(start);
    used.add(end);
  }

  attempts = 0;
  while (Object.keys(newSnakes).length < 7 && attempts < 400) {
    attempts++;
    const head = 22 + Math.floor(Math.random() * 77); // 22..98
    const headRow = Math.floor((head - 1) / 10);
    const minTailRow = Math.max(0, headRow - 4);
    const maxTailRow = headRow - 1;
    if (maxTailRow < 0) continue;
    const tailRow = minTailRow + Math.floor(Math.random() * (maxTailRow - minTailRow + 1));
    const tail = tailRow * 10 + 1 + Math.floor(Math.random() * 10);

    if (tail >= head - 7 || tail <= 1 || used.has(head) || used.has(tail)) continue;
    newSnakes[head] = tail;
    used.add(head);
    used.add(tail);
  }

  ladders = newLadders;
  snakes = newSnakes;
}

// --- Render Board & Crisp SVG Art ---
function buildBoard() {
  const grid = document.getElementById('gridLayer');
  const svg = document.getElementById('artOverlay');
  grid.innerHTML = '';
  svg.innerHTML = '';
  snakePaths = {};

  for (let row = 0; row < 10; row++) {
    const rowFromBottom = 9 - row;
    for (let col = 0; col < 10; col++) {
      const colInRow = (rowFromBottom % 2 === 0) ? col : (9 - col);
      const tileNum = rowFromBottom * 10 + colInRow + 1;

      const cell = document.createElement('div');
      cell.className = 's-cell';
      if ((row + col) % 2 === 1) cell.classList.add('alt');
      if (tileNum === 1) cell.classList.add('start-tile');
      if (tileNum === 100) cell.classList.add('goal-tile');
      if (ladders[tileNum]) cell.classList.add('ladder-bottom');
      if (snakes[tileNum]) cell.classList.add('snake-head');

      cell.textContent = tileNum;
      if (tileNum === 1) cell.insertAdjacentHTML('beforeend', '<span class="cell-badge">▶</span>');
      if (tileNum === 100) cell.insertAdjacentHTML('beforeend', '<span class="cell-badge">👑</span>');
      grid.appendChild(cell);
    }
  }

  // Draw Ladders first so snakes overlay cleanly
  Object.entries(ladders).forEach(([startStr, end]) => {
    const start = Number(startStr);
    const a = getTileCoords(start);
    const b = getTileCoords(end);
    drawLadderSVG(svg, a.x, a.y, b.x, b.y);
  });

  // Draw Snakes with organic curved cubic-bezier bodies
  Object.entries(snakes).forEach(([headStr, tail], idx) => {
    const head = Number(headStr);
    const a = getTileCoords(head);
    const b = getTileCoords(tail);
    const palette = SNAKE_PALETTES[idx % SNAKE_PALETTES.length];
    snakePaths[head] = drawSnakeSVG(svg, a.x, a.y, b.x, b.y, palette, idx);
  });
}

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  return el;
}

function drawLadderSVG(svg, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const nx = -dy / len;
  const ny = dx / len;
  const railOffset = 18;

  const g = createSvgEl('g', { opacity: '0.94' });

  // Soft ground shadow
  const shadowPath = `M ${x1 + nx * railOffset + 4} ${y1 + ny * railOffset + 6} L ${x2 + nx * railOffset + 4} ${y2 + ny * railOffset + 6}
                      M ${x1 - nx * railOffset + 4} ${y1 - ny * railOffset + 6} L ${x2 - nx * railOffset + 4} ${y2 - ny * railOffset + 6}`;
  g.appendChild(createSvgEl('path', {
    d: shadowPath,
    stroke: 'rgba(0,0,0,0.28)',
    'stroke-width': 11,
    'stroke-linecap': 'round'
  }));

  // Rungs
  const rungs = Math.max(4, Math.floor(len / 48));
  for (let i = 1; i < rungs; i++) {
    const t = i / rungs;
    const cx = x1 + dx * t;
    const cy = y1 + dy * t;
    g.appendChild(createSvgEl('line', {
      x1: cx + nx * railOffset, y1: cy + ny * railOffset,
      x2: cx - nx * railOffset, y2: cy - ny * railOffset,
      stroke: '#6d4c26',
      'stroke-width': 9,
      'stroke-linecap': 'round'
    }));
    g.appendChild(createSvgEl('line', {
      x1: cx + nx * (railOffset - 2), y1: cy + ny * (railOffset - 2),
      x2: cx - nx * (railOffset - 2), y2: cy - ny * (railOffset - 2),
      stroke: '#d5ad65',
      'stroke-width': 4,
      'stroke-linecap': 'round'
    }));
  }

  // Twin side rails
  [-railOffset, railOffset].forEach(off => {
    g.appendChild(createSvgEl('line', {
      x1: x1 + nx * off, y1: y1 + ny * off,
      x2: x2 + nx * off, y2: y2 + ny * off,
      stroke: '#5a3b18',
      'stroke-width': 11,
      'stroke-linecap': 'round'
    }));
    g.appendChild(createSvgEl('line', {
      x1: x1 + nx * off, y1: y1 + ny * off,
      x2: x2 + nx * off, y2: y2 + ny * off,
      stroke: '#c99b4d',
      'stroke-width': 5,
      'stroke-linecap': 'round'
    }));
  });

  svg.appendChild(g);
}

function drawSnakeSVG(svg, hx, hy, tx, ty, palette, idx) {
  const dx = tx - hx;
  const dy = ty - hy;
  const len = Math.hypot(dx, dy);
  const nx = -dy / len;
  const ny = dx / len;
  const dir = idx % 2 === 0 ? 1 : -1;
  const amp = Math.min(130, Math.max(55, len * 0.28));

  const c1x = hx + dx * 0.30 + nx * amp * dir;
  const c1y = hy + dy * 0.30 + ny * amp * dir;
  const c2x = hx + dx * 0.72 - nx * amp * dir;
  const c2y = hy + dy * 0.72 - ny * amp * dir;
  const d = `M ${hx} ${hy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tx} ${ty}`;

  const g = createSvgEl('g', { opacity: '0.96' });

  // Shadow
  g.appendChild(createSvgEl('path', {
    d, fill: 'none', stroke: 'rgba(0,0,0,0.32)',
    'stroke-width': 26, 'stroke-linecap': 'round',
    transform: 'translate(5, 7)'
  }));

  // Dark outline
  g.appendChild(createSvgEl('path', {
    d, fill: 'none', stroke: palette.dark,
    'stroke-width': 24, 'stroke-linecap': 'round'
  }));

  // Main body
  g.appendChild(createSvgEl('path', {
    d, fill: 'none', stroke: palette.body,
    'stroke-width': 17, 'stroke-linecap': 'round'
  }));

  // Pattern stripes
  g.appendChild(createSvgEl('path', {
    d, fill: 'none', stroke: palette.stripe,
    'stroke-width': 7, 'stroke-linecap': 'round',
    'stroke-dasharray': '10 22'
  }));

  // Head angle pointing away from body
  const angleDeg = Math.atan2(hy - c1y, hx - c1x) * (180 / Math.PI);
  const headG = createSvgEl('g', { transform: `translate(${hx}, ${hy}) rotate(${angleDeg})` });

  // Forked red tongue
  headG.appendChild(createSvgEl('path', {
    d: 'M 15 0 L 28 0 M 28 0 L 35 -6 M 28 0 L 35 6',
    fill: 'none', stroke: '#ff1744', 'stroke-width': 3.5, 'stroke-linecap': 'round'
  }));

  // Snake head ellipse
  headG.appendChild(createSvgEl('ellipse', {
    cx: 2, cy: 0, rx: 19, ry: 14,
    fill: palette.body, stroke: palette.dark, 'stroke-width': 3.5
  }));

  // Eyes
  headG.appendChild(createSvgEl('circle', { cx: 8, cy: -6, r: 4.5, fill: '#fff' }));
  headG.appendChild(createSvgEl('circle', { cx: 8, cy: 6, r: 4.5, fill: '#fff' }));
  headG.appendChild(createSvgEl('circle', { cx: 9.5, cy: -6, r: 2.2, fill: '#111' }));
  headG.appendChild(createSvgEl('circle', { cx: 9.5, cy: 6, r: 2.2, fill: '#111' }));

  g.appendChild(headG);
  svg.appendChild(g);

  return { p0: { x: hx, y: hy }, c1: { x: c1x, y: c1y }, c2: { x: c2x, y: c2y }, p3: { x: tx, y: ty } };
}

// --- Token Rendering & Smooth Motion ---
function renderTokens(movingColor = null) {
  const layer = document.getElementById('tokensLayer');

  // Ensure token DOM elements exist for active players only
  ALL_COLORS.forEach(c => {
    const existing = document.getElementById(`s-tok-${c}`);
    if (!activePlayers.includes(c)) {
      if (existing) existing.remove();
    } else if (!existing) {
      const el = document.createElement('div');
      el.id = `s-tok-${c}`;
      el.className = `s-token token-${c}`;
      layer.appendChild(el);
    }
  });

  // Group tokens sharing a tile to offset cleanly without overlap
  const groups = {};
  activePlayers.forEach(c => {
    const p = positions[c];
    if (!groups[p]) groups[p] = [];
    groups[p].push(c);
  });

  const offsets = [
    [-1.8, -1.8],
    [1.8, -1.8],
    [-1.8, 1.8],
    [1.8, 1.8]
  ];

  activePlayers.forEach(c => {
    const el = document.getElementById(`s-tok-${c}`);
    if (!el) return;
    const p = positions[c];
    el.style.display = p === 0 ? 'none' : 'block';
    el.classList.toggle('moving-active', c === movingColor);

    if (p > 0) {
      const coord = getTileCoords(p);
      let leftPct = coord.x / 10;
      let topPct = coord.y / 10;

      const occupants = groups[p];
      if (occupants.length > 1) {
        const idx = occupants.indexOf(c);
        leftPct += offsets[idx % 4][0];
        topPct += offsets[idx % 4][1];
      }

      el.style.left = `${leftPct}%`;
      el.style.top = `${topPct}%`;
    }

    const posEl = document.getElementById(`pos-${c}`);
    if (posEl) {
      posEl.textContent = p === 0 ? 'WAIT (6)' : p === 100 ? 'HOME' : `#${p}`;
    }
  });
}

function animateAlongCurve(color, bezier, durationMs, runId) {
  return new Promise(resolve => {
    const el = document.getElementById(`s-tok-${color}`);
    if (!el) { resolve(); return; }
    el.classList.add('glide', 'moving-active');
    const start = performance.now();

    function frame(now) {
      if (runId !== matchRunId) { resolve(); return; }
      const t = Math.min(1, (now - start) / durationMs);
      const u = 1 - t;
      const x = u * u * u * bezier.p0.x + 3 * u * u * t * bezier.c1.x + 3 * u * t * t * bezier.c2.x + t * t * t * bezier.p3.x;
      const y = u * u * u * bezier.p0.y + 3 * u * u * t * bezier.c1.y + 3 * u * t * t * bezier.c2.y + t * t * t * bezier.p3.y;
      el.style.left = `${x / 10}%`;
      el.style.top = `${y / 10}%`;
      if (t < 1) {
        requestAnimationFrame(frame);
      } else {
        el.classList.remove('glide');
        resolve();
      }
    }
    requestAnimationFrame(frame);
  });
}

function animateAlongLine(color, fromTile, toTile, durationMs, runId) {
  return new Promise(resolve => {
    const el = document.getElementById(`s-tok-${color}`);
    if (!el) { resolve(); return; }
    const a = getTileCoords(fromTile);
    const b = getTileCoords(toTile);
    el.classList.add('glide', 'moving-active');
    const start = performance.now();

    function frame(now) {
      if (runId !== matchRunId) { resolve(); return; }
      const t = Math.min(1, (now - start) / durationMs);
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const x = a.x + (b.x - a.x) * ease;
      const y = a.y + (b.y - a.y) * ease;
      el.style.left = `${x / 10}%`;
      el.style.top = `${y / 10}%`;
      if (t < 1) {
        requestAnimationFrame(frame);
      } else {
        el.classList.remove('glide');
        resolve();
      }
    }
    requestAnimationFrame(frame);
  });
}

// --- Setup UI ---
function switchSetupTab(tab) {
  config.mode = tab;
  document.querySelectorAll('.tab-group .tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });

  const localWrapper = document.getElementById('localSettingsWrapper');
  const onlineSection = document.getElementById('onlineSection');

  if (tab === 'online') {
    localWrapper.classList.add('hidden');
    onlineSection.classList.remove('hidden');
    const savedName = localStorage.getItem('hidames_player_name') || 'Player ' + Math.floor(100 + Math.random() * 900);
    document.getElementById('onlineNicknameInput').value = savedName;
    return;
  }

  onlineSection.classList.add('hidden');
  localWrapper.classList.remove('hidden');

  if (tab === 'ai') {
    config.players[0].isAi = false;
    config.players[0].name = localStorage.getItem('hidames_player_name') || 'You';
    for (let i = 1; i < 4; i++) {
      config.players[i].isAi = true;
      config.players[i].name = `Hidames AI ${i}`;
    }
    document.getElementById('rosterTitleLabel').textContent = 'Your Name & AI Opponents:';
  } else {
    config.players.forEach((p, idx) => {
      p.isAi = false;
      p.name = `Player ${idx + 1}`;
    });
    document.getElementById('rosterTitleLabel').textContent = 'Player Roster & Colors:';
  }

  renderRosterGrid();
}

function setOnlineCapacity(num) {
  onlineCapacity = num;
  document.querySelectorAll('.capacity-pills .cap-btn').forEach(b => {
    b.classList.toggle('active', Number(b.dataset.cap) === num);
  });
}

function selectHostOnlineColor(color) {
  hostChosenColor = color;
  document.querySelectorAll('.online-color-select-row .color-dot-opt').forEach(dot => {
    dot.classList.toggle('selected', dot.id === `host-color-${color}`);
  });
}

function setPlayerCount(count) {
  config.playerCount = count;
  document.querySelectorAll('#playerCountChips .chip-btn').forEach(b => {
    b.classList.toggle('active', Number(b.dataset.count) === count);
  });
  renderRosterGrid();
}

function setBoardLayout(layout) {
  config.layout = layout;
  document.querySelectorAll('#boardLayoutChips .chip-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.layout === layout);
  });
}

function renderRosterGrid() {
  const container = document.getElementById('rosterGrid');
  container.innerHTML = '';

  getActiveRoster().forEach((p, i) => {
    const row = document.createElement('div');
    row.className = 'roster-row';
    row.innerHTML = `
      <input type="text" class="roster-name-input" value="${p.name}" maxlength="15" onchange="updatePlayerName(${i}, this.value)">
      <div class="roster-color-picker">
        ${ALL_COLORS.map(c => `
          <div class="color-dot-opt ${p.color === c ? 'selected' : ''}"
               style="background: var(--${c})"
               title="${c}"
               onclick="selectPlayerColor(${i}, '${c}')"></div>
        `).join('')}
      </div>
      <button type="button" class="roster-type-toggle" onclick="togglePlayerAi(${i})">
        ${p.isAi ? '🤖 Bot' : '👤 Human'}
      </button>
    `;
    container.appendChild(row);
  });
}

function updatePlayerName(idx, val) {
  config.players[idx].name = val.trim() || `Player ${idx + 1}`;
  if (idx === 0) localStorage.setItem('hidames_player_name', config.players[0].name);
}

function selectPlayerColor(idx, newColor) {
  const oldColor = config.players[idx].color;
  const swapIdx = config.players.findIndex((p, i) => i !== idx && p.color === newColor);
  config.players[idx].color = newColor;
  if (swapIdx !== -1) config.players[swapIdx].color = oldColor;
  renderRosterGrid();
}

function togglePlayerAi(idx) {
  config.players[idx].isAi = !config.players[idx].isAi;
  if (config.players[idx].isAi && !config.players[idx].name.includes('AI')) {
    config.players[idx].name = `AI Bot ${idx + 1}`;
  }
  renderRosterGrid();
}

function openSetupModal() {
  document.getElementById('winnerModal').classList.add('hidden');
  document.getElementById('openingRollModal').classList.add('hidden');
  document.getElementById('pauseModal').classList.add('hidden');
  document.getElementById('setupModal').classList.remove('hidden');

  const continueWrap = document.getElementById('continueMatchWrapper');
  if (continueWrap) continueWrap.classList.toggle('hidden', !isMatchActive);

  if (isMatchActive) {
    isPaused = true;
    updatePauseBtnUI();
  }
  switchSetupTab(config.mode || 'local');
}

function continueCurrentGame() {
  document.getElementById('setupModal').classList.add('hidden');
  document.getElementById('pauseModal').classList.add('hidden');
  document.getElementById('rulesModal').classList.add('hidden');
  document.getElementById('exitConfirmModal').classList.add('hidden');
  if (isMatchActive && isPaused) resumeGame();
}

function pauseGame() {
  if (!isMatchActive || isPaused) return;
  isPaused = true;
  updatePauseBtnUI();
  document.getElementById('pauseModal').classList.remove('hidden');
}

function resumeGame() {
  if (!isMatchActive) return;
  isPaused = false;
  updatePauseBtnUI();
  document.getElementById('pauseModal').classList.add('hidden');

  const c = activePlayers[currentTurnIdx];
  const cfg = getActiveRoster().find(p => p.color === c);
  if (config.mode !== 'online' && cfg && cfg.isAi && !isRollingOrMoving) {
    const runId = matchRunId;
    setTimeout(() => {
      if (runId === matchRunId && isMatchActive && !isPaused) rollDice();
    }, config.fastMode ? 320 : 600);
  }
}

function togglePauseGame() {
  if (!isMatchActive) return;
  if (isPaused) resumeGame();
  else pauseGame();
}

function updatePauseBtnUI() {
  const btn = document.getElementById('pauseToggleBtn');
  if (btn) {
    btn.textContent = isPaused ? '▶' : '⏸';
    btn.title = isPaused ? 'Resume Game' : 'Pause Game';
  }
}

function openExitConfirmModal() {
  if (isMatchActive) {
    isPaused = true;
    updatePauseBtnUI();
  }
  document.getElementById('exitConfirmModal').classList.remove('hidden');
}

function closeExitConfirmModal() {
  document.getElementById('exitConfirmModal').classList.add('hidden');
  if (isMatchActive && isPaused) resumeGame();
}

function closeRulesModal() {
  document.getElementById('rulesModal').classList.add('hidden');
  if (isMatchActive && isPaused) resumeGame();
}

function confirmMatchSetup() {
  config.needSixToStart = document.getElementById('needSixToStart').checked;
  config.exactFinish = document.getElementById('exactFinishToggle').checked;
  config.bounceBack = document.getElementById('bounceBackToggle').checked;
  config.threeSixCancel = document.getElementById('threeSixCancelToggle').checked;
  config.ladderBonus = document.getElementById('ladderBonusToggle').checked;
  config.captureEnabled = document.getElementById('captureToggle').checked;
  config.openingRound = document.getElementById('openingRoundToggle').checked;

  document.getElementById('setupModal').classList.add('hidden');
  initMatch();
}

function restartWithSameSettings() {
  document.getElementById('winnerModal').classList.add('hidden');
  initMatch();
}

// --- Match Initialization ---
function initMatch(preserveBoard = false) {
  matchRunId++;
  const runId = matchRunId;

  isMatchActive = true;
  isPaused = false;
  updatePauseBtnUI();
  isRollingOrMoving = false;
  finishOrder = [];
  consecutiveSixes = 0;

  if (!preserveBoard) {
    if (config.layout === 'random') {
      generateRandomBoard();
      document.getElementById('boardTypeBadge').textContent = 'RANDOM FAIR BOARD';
    } else {
      ladders = { ...CLASSIC_LADDERS };
      snakes = { ...CLASSIC_SNAKES };
      document.getElementById('boardTypeBadge').textContent = 'CLASSIC BOARD';
    }
  } else {
    document.getElementById('boardTypeBadge').textContent = config.layout === 'random' ? 'RANDOM FAIR BOARD' : 'CLASSIC BOARD';
  }

  const roster = getActiveRoster();
  activePlayers = roster.map(p => p.color);
  positions = {};
  activePlayers.forEach(c => {
    positions[c] = config.needSixToStart ? 0 : 1;
  });

  ALL_COLORS.forEach(c => {
    const pod = document.getElementById(`pod-${c}`);
    const cfg = roster.find(p => p.color === c);
    pod.classList.remove('active-turn', 'finished', 'lost');
    if (cfg) {
      pod.classList.remove('disabled');
      document.getElementById(`name-${c}`).textContent = cfg.name;
      document.getElementById(`status-${c}`).textContent = cfg.isAi ? 'BOT' : 'READY';
    } else {
      pod.classList.add('disabled');
    }
  });

  const modeLabel = config.mode === 'online' ? 'ONLINE MULTIPLAYER' : config.mode === 'ai' ? 'VS HIDAMES AI' : 'SAME DEVICE';
  document.getElementById('matchModeBadge').textContent = `${activePlayers.length} PLAYERS • ${modeLabel}`;

  buildBoard();
  renderTokens();
  logMessage('New match started! Roll the dice to climb to 100.');

  if (config.openingRound && config.mode !== 'online') {
    runOpeningDiceRound(runId);
  } else {
    currentTurnIdx = 0;
    startTurn(activePlayers[0], runId);
  }
}

async function runOpeningDiceRound(runId) {
  const modal = document.getElementById('openingRollModal');
  const container = document.getElementById('openingRollersContainer');
  const banner = document.getElementById('openingResultBanner');

  modal.classList.remove('hidden');
  banner.textContent = 'ROLLING TO DETERMINE FIRST TURN...';
  let candidates = [...activePlayers];

  while (runId === matchRunId) {
    container.innerHTML = '';
    for (const c of candidates) {
      const cfg = getActiveRoster().find(p => p.color === c);
      container.innerHTML += `
        <div class="opening-roller-card" id="open-roll-${c}">
          <span style="font-weight:800;font-size:11px;color:var(--${c})">${cfg ? cfg.name : c.toUpperCase()}</span>
          <div class="opening-die" id="open-die-${c}"><div class="pip-grid"><span class="pip"></span></div></div>
          <span id="open-val-${c}" style="font-size:12px;font-weight:800;">...</span>
        </div>
      `;
    }

    sounds.roll();
    await sleep(config.fastMode ? 320 : 560);
    if (runId !== matchRunId) return;

    const rolls = {};
    let maxVal = -1;
    for (const c of candidates) {
      const val = Math.floor(Math.random() * 6) + 1;
      rolls[c] = val;
      if (val > maxVal) maxVal = val;
      renderDicePips(document.getElementById(`open-die-${c}`), val);
      document.getElementById(`open-val-${c}`).textContent = val;
    }

    await sleep(config.fastMode ? 380 : 650);
    if (runId !== matchRunId) return;

    const winners = candidates.filter(c => rolls[c] === maxVal);
    if (winners.length === 1) {
      const winnerColor = winners[0];
      const winnerCfg = getActiveRoster().find(p => p.color === winnerColor);
      const card = document.getElementById(`open-roll-${winnerColor}`);
      if (card) card.classList.add('winner');
      banner.textContent = `${(winnerCfg ? winnerCfg.name : winnerColor).toUpperCase()} ROLLED ${maxVal} AND GOES FIRST!`;
      sounds.win();
      await sleep(config.fastMode ? 700 : 1200);
      if (runId !== matchRunId) return;

      modal.classList.add('hidden');
      currentTurnIdx = activePlayers.indexOf(winnerColor);
      startTurn(winnerColor, runId);
      return;
    }

    banner.textContent = `TIE AT ${maxVal}! RE-ROLLING...`;
    candidates = winners;
    await sleep(config.fastMode ? 450 : 800);
  }
}

// --- Rankings ---
function getRankMeta(rankIdx, totalPlayers) {
  if (rankIdx === 0) return { label: 'Champion', icon: '👑', cssClass: 'rank-champion' };
  if (rankIdx === totalPlayers - 1) return { label: 'Lost', icon: '❌', cssClass: 'rank-lost' };
  if (rankIdx === 1) return { label: '2nd', icon: '🥈', cssClass: 'rank-2nd' };
  if (rankIdx === 2) return { label: '3rd', icon: '🥉', cssClass: 'rank-3rd' };
  return { label: `${rankIdx + 1}th`, icon: '🏅', cssClass: '' };
}

function getNextActiveColor(fromIdx) {
  for (let s = 1; s <= activePlayers.length; s++) {
    const candidate = activePlayers[(fromIdx + s) % activePlayers.length];
    if (!finishOrder.includes(candidate)) return candidate;
  }
  return activePlayers[fromIdx];
}

// --- Turn Flow ---
function startTurn(color, runId = matchRunId, isBonus = false) {
  if (!isMatchActive || runId !== matchRunId) return;

  if (finishOrder.includes(color)) {
    const nextColor = getNextActiveColor(activePlayers.indexOf(color));
    currentTurnIdx = activePlayers.indexOf(nextColor);
    color = nextColor;
  }

  if (!isBonus) {
    consecutiveSixes = 0;
    turnStartPos = positions[color];
  }

  document.querySelectorAll('.player-pod').forEach(p => p.classList.remove('active-turn'));
  const pod = document.getElementById(`pod-${color}`);
  if (pod) pod.classList.add('active-turn');

  const cfg = getActiveRoster().find(p => p.color === color);
  const banner = document.getElementById('turnAnnouncement');
  if (config.mode === 'online' && color === myOnlineColor) {
    banner.textContent = isBonus ? 'YOUR BONUS ROLL!' : 'YOUR TURN — ROLL DICE!';
    banner.style.color = 'var(--gold)';
  } else {
    banner.textContent = isBonus
      ? `${(cfg ? cfg.name : color).toUpperCase()} — BONUS ROLL!`
      : `${(cfg ? cfg.name : color).toUpperCase()}'S TURN`;
    banner.style.color = `var(--${color})`;
  }

  document.getElementById(`status-${color}`).textContent = isBonus ? 'BONUS ROLL' : 'ROLL DICE';

  if (!isPaused && config.mode !== 'online' && cfg && cfg.isAi) {
    setTimeout(() => {
      if (runId === matchRunId && isMatchActive && !isPaused) rollDice();
    }, config.fastMode ? 320 : 650);
  }
}

function renderDicePips(el, val) {
  const pips = DICE_PIPS[val] || [];
  let html = '<div class="pip-grid">';
  for (let i = 0; i < 9; i++) {
    html += pips.includes(i) ? '<span class="pip"></span>' : '<div></div>';
  }
  html += '</div>';
  el.innerHTML = html;
}

async function rollDice(forcedRoll = null) {
  if (!isMatchActive || isRollingOrMoving) return;
  if (isPaused && forcedRoll === null) return;
  const runId = matchRunId;
  const color = activePlayers[currentTurnIdx];
  if (finishOrder.includes(color)) return;

  isRollingOrMoving = true;
  sounds.roll();

  const cfg = getActiveRoster().find(p => p.color === color);
  const pName = cfg ? cfg.name : color.toUpperCase();
  const diceFace = document.getElementById(`dice-face-${color}`);
  diceFace.classList.add('rolling');

  await sleep(config.fastMode ? 260 : 480);
  if (runId !== matchRunId) return;

  diceFace.classList.remove('rolling');
  const roll = forcedRoll !== null ? forcedRoll : (Math.floor(Math.random() * 6) + 1);
  renderDicePips(diceFace, roll);

  if (config.mode === 'online' && forcedRoll === null) {
    onlineEngine.broadcast({ type: 'DICE_ROLLED', color, val: roll });
  }

  let earnedSixBonus = false;
  if (roll === 6) {
    consecutiveSixes++;
    earnedSixBonus = true;
    if (config.threeSixCancel && consecutiveSixes === 3) {
      sounds.cancelTurn();
      showToast('🚫 3 SIXES! TURN CANCELLED!');
      logMessage(`${pName} rolled three 6s in a row — returned to ${turnStartPos === 0 ? 'Start' : '#' + turnStartPos}!`);
      positions[color] = turnStartPos;
      renderTokens();
      consecutiveSixes = 0;
      await sleep(config.fastMode ? 450 : 850);
      if (runId !== matchRunId) return;
      isRollingOrMoving = false;
      advanceTurn(runId);
      return;
    }
  } else {
    consecutiveSixes = 0;
  }

  // Case 1: Token waiting to enter board (Roll 6 to Start)
  if (positions[color] === 0) {
    if (roll === 6) {
      positions[color] = 1;
      sounds.unlock();
      renderTokens(color);
      showToast('🎲 ROLLED 6! ENTERED BOARD!');
      logMessage(`${pName} rolled 6 and entered tile #1! Bonus roll!`);
      await sleep(config.fastMode ? 320 : 520);
      if (runId !== matchRunId) return;
      isRollingOrMoving = false;
      startTurn(color, runId, true);
      return;
    } else {
      showToast(`NEED A 6 TO START`);
      logMessage(`${pName} rolled ${roll} (needs a 6 to enter tile #1).`);
      await sleep(config.fastMode ? 280 : 480);
      if (runId !== matchRunId) return;
      isRollingOrMoving = false;
      advanceTurn(runId);
      return;
    }
  }

  // Case 2: Normal movement on board (1..100)
  const startPos = positions[color];
  let targetPos = startPos + roll;
  const hopDelay = config.fastMode ? 90 : 175;
  let bounced = false;

  if (targetPos > 100) {
    if (config.bounceBack) {
      bounced = true;
      const overshoot = targetPos - 100;
      // Walk up to 100 first, then bounce back
      for (let tile = startPos + 1; tile <= 100; tile++) {
        positions[color] = tile;
        sounds.step();
        renderTokens(color);
        await sleep(hopDelay);
        if (runId !== matchRunId) return;
      }
      targetPos = 100 - overshoot;
      for (let tile = 99; tile >= targetPos; tile--) {
        positions[color] = tile;
        sounds.step();
        renderTokens(color);
        await sleep(hopDelay);
        if (runId !== matchRunId) return;
      }
      logMessage(`${pName} rolled ${roll} and bounced back to #${targetPos}.`);
    } else if (config.exactFinish) {
      showToast(`NEED EXACT ${100 - startPos} TO WIN!`);
      logMessage(`${pName} rolled ${roll} — needs exact ${100 - startPos} to reach 100.`);
      await sleep(config.fastMode ? 300 : 520);
      if (runId !== matchRunId) return;
      isRollingOrMoving = false;
      if (earnedSixBonus) {
        startTurn(color, runId, true);
      } else {
        advanceTurn(runId);
      }
      return;
    } else {
      targetPos = 100;
    }
  }

  if (!bounced) {
    for (let tile = startPos + 1; tile <= targetPos; tile++) {
      positions[color] = tile;
      sounds.step();
      renderTokens(color);
      await sleep(hopDelay);
      if (runId !== matchRunId) return;
    }
    logMessage(`${pName} rolled ${roll} and moved from #${startPos} to #${targetPos}.`);
  }

  let bonusFromLadder = false;

  // Check Ladder
  if (ladders[positions[color]]) {
    const base = positions[color];
    const top = ladders[base];
    sounds.ladder();
    showToast(`🪜 LADDER! ${base} → ${top}`);
    logMessage(`${pName} climbed a ladder from #${base} to #${top}!`);
    await animateAlongLine(color, base, top, config.fastMode ? 340 : 620, runId);
    if (runId !== matchRunId) return;
    positions[color] = top;
    renderTokens(color);
    if (config.ladderBonus) bonusFromLadder = true;
    await sleep(config.fastMode ? 180 : 320);
    if (runId !== matchRunId) return;
  }

  // Check Snake
  if (snakes[positions[color]]) {
    const head = positions[color];
    const tail = snakes[head];
    sounds.snake();
    showToast(`🐍 SNAKE BITE! ${head} → ${tail}`);
    logMessage(`${pName} was bitten by a snake: #${head} down to #${tail}!`);
    await animateAlongCurve(color, snakePaths[head], config.fastMode ? 400 : 750, runId);
    if (runId !== matchRunId) return;
    positions[color] = tail;
    renderTokens(color);
    await sleep(config.fastMode ? 180 : 320);
    if (runId !== matchRunId) return;
  }

  // Optional Capture / Knock-out
  if (config.captureEnabled && positions[color] > 1 && positions[color] < 100) {
    const landTile = positions[color];
    activePlayers.forEach(opp => {
      if (opp !== color && !finishOrder.includes(opp) && positions[opp] === landTile) {
        positions[opp] = config.needSixToStart ? 0 : 1;
        const oppCfg = getActiveRoster().find(p => p.color === opp);
        sounds.capture();
        showToast(`⚔️ ${pName.toUpperCase()} KNOCKED ${oppCfg ? oppCfg.name.toUpperCase() : opp.toUpperCase()}!`);
        logMessage(`${pName} knocked ${oppCfg ? oppCfg.name : opp} back to Start!`);
      }
    });
    renderTokens(color);
  }

  renderTokens();

  // Check Finish on 100
  if (positions[color] === 100) {
    if (!finishOrder.includes(color)) finishOrder.push(color);
    const total = activePlayers.length;
    const rankIdx = finishOrder.indexOf(color);
    const meta = getRankMeta(rankIdx, total);

    const pod = document.getElementById(`pod-${color}`);
    if (pod) {
      pod.classList.remove('active-turn');
      pod.classList.add('finished');
      document.getElementById(`status-${color}`).textContent = `${meta.icon} ${meta.label.toUpperCase()}`;
    }

    sounds.win();
    const remaining = activePlayers.filter(c => !finishOrder.includes(c));

    if (remaining.length > 1) {
      showToast(`${meta.icon} ${pName.toUpperCase()} — ${meta.label.toUpperCase()}!`);
      logMessage(`${pName} reached 100 and secured ${meta.label}! Match continues...`);
      await sleep(config.fastMode ? 500 : 900);
      if (runId !== matchRunId) return;
      isRollingOrMoving = false;
      advanceTurn(runId);
      return;
    }

    // Match over — assign Lost to last remaining player
    if (remaining.length === 1) {
      const loser = remaining[0];
      finishOrder.push(loser);
      const loserPod = document.getElementById(`pod-${loser}`);
      if (loserPod) {
        loserPod.classList.remove('active-turn');
        loserPod.classList.add('lost');
        document.getElementById(`status-${loser}`).textContent = '❌ LOST';
      }
    }

    isMatchActive = false;
    isRollingOrMoving = false;
    showVictoryModal();
    return;
  }

  isRollingOrMoving = false;

  if (earnedSixBonus || bonusFromLadder) {
    showToast(bonusFromLadder ? '🎉 LADDER BONUS ROLL!' : '🎉 ROLLED 6! BONUS ROLL!');
    startTurn(color, runId, true);
  } else {
    advanceTurn(runId);
  }
}

function advanceTurn(runId) {
  if (!isMatchActive || runId !== matchRunId) return;
  const nextColor = getNextActiveColor(currentTurnIdx);
  currentTurnIdx = activePlayers.indexOf(nextColor);
  startTurn(nextColor, runId, false);
}

function showVictoryModal() {
  const roster = getActiveRoster();
  const total = activePlayers.length;
  const champ = roster.find(p => p.color === finishOrder[0]);
  const loser = roster.find(p => p.color === finishOrder[finishOrder.length - 1]);

  document.getElementById('winnerText').textContent = `${champ ? champ.name.toUpperCase() : 'WINNER'} IS CHAMPION!`;
  const badge = document.getElementById('winnerBadge');
  badge.textContent = `👑 ${finishOrder[0].toUpperCase()} CHAMPION`;
  badge.style.color = `var(--${finishOrder[0]})`;
  document.getElementById('winnerSub').textContent = total > 2
    ? `Match complete! ${loser ? loser.name : 'Last player'} loses the match.`
    : `${loser ? loser.name : 'Opponent'} loses the match!`;

  document.getElementById('standingsList').innerHTML = finishOrder.map((c, idx) => {
    const p = roster.find(r => r.color === c);
    const meta = getRankMeta(idx, total);
    return `
      <div class="standing-row ${meta.cssClass}">
        <div class="standing-left">
          <span class="standing-dot" style="background: var(--${c})"></span>
          <span>${p ? p.name : c.toUpperCase()}</span>
        </div>
        <span class="standing-label">${meta.icon} ${meta.label}</span>
      </div>
    `;
  }).join('');

  document.getElementById('winnerModal').classList.remove('hidden');
}

function showToast(msg) {
  const toast = document.getElementById('eventToast');
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.remove('show'), config.fastMode ? 1100 : 1850);
}

function logMessage(msg) {
  const log = document.getElementById('moveLog');
  log.textContent = msg;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ==========================================================================
// --- HIDAMES SNAKES ONLINE ENGINE (PEERJS REALTIME + RECONNECTION) ---
// ==========================================================================
class HidamesSnakesOnlineEngine {
  constructor() {
    this.peer = null;
    this.connections = [];
    this.hostConnection = null;
    this.roomCode = null;
    this.isHost = false;
    this.lobbyPlayers = [];
  }

  generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'SL';
    for (let i = 0; i < 4; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
    return code;
  }

  getInviteUrl(code) {
    return `${window.location.origin}${window.location.pathname}?room=${code}`;
  }

  createRoom() {
    const nameInput = document.getElementById('onlineNicknameInput');
    const myName = (nameInput.value.trim()) || 'Host';
    localStorage.setItem('hidames_player_name', myName);

    this.roomCode = this.generateRoomCode();
    this.isHost = true;
    myOnlineColor = hostChosenColor || 'red';

    this.peer = new Peer(`hidames-snakes-${this.roomCode}`);

    this.peer.on('open', () => {
      document.getElementById('setupModal').classList.add('hidden');
      document.getElementById('onlineLobbyModal').classList.remove('hidden');
      this.lobbyPlayers = [{ id: 1, name: myName, color: myOnlineColor, isHost: true, status: 'ready', sessionId: mySessionId, peerId: this.peer.id }];
      if (window.hidamesVoice) window.hidamesVoice.attachPeer(this.peer, myOnlineColor);
      this.updateLobbyUI();
    });

    this.peer.on('connection', (conn) => {
      conn.on('open', () => {
        conn.on('data', (data) => this.handleHostReceivedData(conn, data));
      });
      conn.on('close', () => this.handleGuestDisconnected(conn));
    });

    this.peer.on('error', (err) => {
      alert(err.type === 'unavailable-id' ? 'Room code collision. Please try again.' : 'Connection notice: ' + err.message);
    });
  }

  joinWithCode(customCode = null) {
    const code = (customCode || document.getElementById('joinRoomCodeInput').value).trim().toUpperCase();
    if (!code || code.length < 4) {
      alert('Please enter a valid room code (e.g. SL82K9)');
      return;
    }
    const myName = (document.getElementById('onlineNicknameInput').value.trim()) || 'Player ' + Math.floor(100 + Math.random() * 900);
    localStorage.setItem('hidames_player_name', myName);
    this.connectToHost(code, myName);
  }

  connectToHost(code, myName) {
    this.roomCode = code;
    this.isHost = false;
    this.peer = new Peer();

    this.peer.on('open', () => {
      if (window.hidamesVoice) window.hidamesVoice.attachPeer(this.peer, myOnlineColor);
      const conn = this.peer.connect(`hidames-snakes-${code}`, { reliable: true });
      conn.on('open', () => {
        this.hostConnection = conn;
        conn.send({ type: 'JOIN_REQUEST', name: myName, sessionId: mySessionId });
        document.getElementById('setupModal').classList.add('hidden');
        document.getElementById('inviteJoinModal').classList.add('hidden');
      });
      conn.on('data', (data) => this.handleGuestReceivedData(data));
      conn.on('error', () => alert('Could not connect to room ' + code + '.'));
      conn.on('close', () => showToast('🔴 Disconnected from room'));
    });

    this.peer.on('error', () => alert('Room not found or host has closed the room.'));
  }

  handleHostReceivedData(conn, data) {
    if (data.type === 'JOIN_REQUEST') {
      const existing = this.lobbyPlayers.find(p => p.sessionId === data.sessionId || p.name === data.name);
      if (existing) {
        conn._playerColor = existing.color;
        existing.peerId = conn.peer;
        this.connections = this.connections.filter(c => c._playerColor !== existing.color);
        this.connections.push(conn);
        existing.status = 'ready';

        if (isMatchActive) {
          conn.send({
            type: 'RECONNECT_MATCH_SYNC',
            color: existing.color,
            players: config.players,
            lobbyPlayers: this.lobbyPlayers,
            playerCount: config.playerCount,
            ladders,
            snakes,
            positions,
            finishOrder,
            activePlayers,
            currentTurnIdx,
            roomCode: this.roomCode
          });
          this.broadcastLobbyUpdate();
          showToast(`🟢 ${existing.name} RECONNECTED!`);
        } else {
          conn.send({ type: 'JOIN_CONFIRMED', color: existing.color, players: this.lobbyPlayers, capacity: onlineCapacity, roomCode: this.roomCode });
          this.broadcastLobbyUpdate();
          this.updateLobbyUI();
        }
        return;
      }

      if (this.lobbyPlayers.length >= onlineCapacity || isMatchActive) {
        conn.send({ type: 'ROOM_FULL', message: 'Room is already full or match has started!' });
        conn.close();
        return;
      }

      const available = ALL_COLORS.filter(c => !this.lobbyPlayers.some(p => p.color === c));
      const assignedColor = available[0] || 'green';
      const newPlayer = {
        id: this.lobbyPlayers.length + 1,
        name: data.name,
        color: assignedColor,
        isHost: false,
        status: 'ready',
        sessionId: data.sessionId,
        peerId: conn.peer
      };

      conn._playerColor = assignedColor;
      this.connections.push(conn);
      this.lobbyPlayers.push(newPlayer);

      conn.send({ type: 'JOIN_CONFIRMED', color: assignedColor, players: this.lobbyPlayers, capacity: onlineCapacity, roomCode: this.roomCode });
      this.broadcastLobbyUpdate();
      this.updateLobbyUI();
      sounds.unlock();
    } else if (data.type === 'DICE_ROLLED') {
      this.broadcast(data, conn);
      rollDice(data.val);
    }
  }

  handleGuestDisconnected(conn) {
    const p = this.lobbyPlayers.find(pl => pl.color === conn._playerColor);
    if (p) {
      p.status = 'disconnected';
      if (!isMatchActive) this.lobbyPlayers = this.lobbyPlayers.filter(pl => pl.color !== conn._playerColor);
      else showToast(`⚠️ ${p.name} disconnected (can reconnect anytime)`);
    }
    this.connections = this.connections.filter(c => c !== conn);
    this.broadcastLobbyUpdate();
    this.updateLobbyUI();
  }

  handleGuestReceivedData(data) {
    if (data.type === 'JOIN_CONFIRMED') {
      myOnlineColor = data.color;
      this.lobbyPlayers = data.players;
      onlineCapacity = data.capacity;
      this.roomCode = data.roomCode;
      document.getElementById('onlineLobbyModal').classList.remove('hidden');
      this.updateLobbyUI();
      sounds.unlock();
    } else if (data.type === 'LOBBY_UPDATE') {
      this.lobbyPlayers = data.players;
      onlineCapacity = data.capacity;
      this.updateLobbyUI();
    } else if (data.type === 'START_MATCH') {
      document.getElementById('onlineLobbyModal').classList.add('hidden');
      document.getElementById('onlineRoomPill').classList.remove('hidden');
      document.getElementById('activeRoomCodeDisplay').textContent = this.roomCode;

      config.mode = 'online';
      config.playerCount = data.players.length;
      config.layout = data.layout;
      ladders = data.ladders;
      snakes = data.snakes;
      config.players = data.players.map(p => ({ color: p.color, name: p.name, isAi: false }));
      initMatch(true);
    } else if (data.type === 'RECONNECT_MATCH_SYNC') {
      myOnlineColor = data.color;
      this.roomCode = data.roomCode;
      document.getElementById('onlineLobbyModal').classList.add('hidden');
      document.getElementById('setupModal').classList.add('hidden');
      document.getElementById('onlineRoomPill').classList.remove('hidden');
      document.getElementById('activeRoomCodeDisplay').textContent = this.roomCode;

      config.mode = 'online';
      config.playerCount = data.playerCount;
      config.players = data.players;
      if (data.lobbyPlayers) this.lobbyPlayers = data.lobbyPlayers;
      ladders = data.ladders;
      snakes = data.snakes;
      positions = data.positions;
      finishOrder = data.finishOrder || [];
      activePlayers = data.activePlayers;
      currentTurnIdx = data.currentTurnIdx;
      isMatchActive = true;
      isPaused = false;
      matchRunId++;

      if (window.hidamesVoice) {
        window.hidamesVoice.setMyColor(myOnlineColor);
        window.hidamesVoice.syncPeers(this.lobbyPlayers);
      }
      buildBoard();
      renderTokens();
      startTurn(activePlayers[currentTurnIdx], matchRunId);
      showToast('🟢 RECONNECTED TO MATCH!');
      sounds.unlock();
    } else if (data.type === 'DICE_ROLLED') {
      rollDice(data.val);
    } else if (data.type === 'ROOM_FULL') {
      alert(data.message || 'Room is full!');
      location.reload();
    } else if (data.type === 'KICKED') {
      alert('You have been removed from the room by the host.');
      location.reload();
    }
  }

  updateLobbyUI() {
    if (window.hidamesVoice) {
      window.hidamesVoice.setMyColor(myOnlineColor);
      window.hidamesVoice.syncPeers(this.lobbyPlayers);
    }
    document.getElementById('lobbyRoomCodeVal').textContent = this.roomCode;
    document.getElementById('lobbyCountDisplay').textContent = `${this.lobbyPlayers.length}/${onlineCapacity}`;
    const grid = document.getElementById('lobbySlotsGrid');
    grid.innerHTML = '';

    ALL_COLORS.slice(0, onlineCapacity).forEach(color => {
      const player = this.lobbyPlayers.find(p => p.color === color);
      const card = document.createElement('div');
      if (player) {
        card.className = 'lobby-slot-card';
        card.innerHTML = `
          <div class="slot-left">
            <div class="slot-avatar" style="background: var(--${color})">${player.isHost ? '👑' : '👤'}</div>
            <div class="slot-info">
              <span class="slot-name">${player.name} ${player.color === myOnlineColor ? '(You)' : ''}</span>
              <span class="slot-meta" style="color: var(--${color})">${color.toUpperCase()} • ${player.isHost ? 'Host' : 'Player'}</span>
            </div>
          </div>
          <div>
            <span class="slot-status-pill ${player.status === 'ready' ? 'ready' : 'waiting'}">${player.status === 'ready' ? 'Ready' : 'Disconnected'}</span>
            ${(this.isHost && !player.isHost) ? `<button type="button" class="slot-kick-btn" onclick="onlineEngine.kickPlayer('${player.color}')">✕</button>` : ''}
          </div>
        `;
      } else {
        card.className = 'lobby-slot-card empty';
        card.innerHTML = `
          <div class="slot-left">
            <div class="slot-avatar" style="background:#222;border-color:#444;">⏳</div>
            <div class="slot-info">
              <span class="slot-name" style="color:#666">Empty Slot</span>
              <span class="slot-meta" style="color:#555">${color.toUpperCase()} • Waiting...</span>
            </div>
          </div>
          <span class="slot-status-pill waiting">Waiting</span>
        `;
      }
      grid.appendChild(card);
    });

    const startBtn = document.getElementById('lobbyStartGameBtn');
    const hint = document.getElementById('lobbyStatusHint');
    if (this.isHost) {
      startBtn.style.display = 'block';
      startBtn.disabled = this.lobbyPlayers.length < 2;
      startBtn.style.opacity = this.lobbyPlayers.length >= 2 ? '1' : '0.5';
      hint.textContent = this.lobbyPlayers.length >= 2 ? 'Ready! Click Start Game.' : 'Waiting for friends to join...';
    } else {
      startBtn.style.display = 'none';
      hint.textContent = 'Waiting for Host to start the game...';
    }
  }

  broadcastLobbyUpdate() {
    this.broadcast({ type: 'LOBBY_UPDATE', players: this.lobbyPlayers, capacity: onlineCapacity });
  }

  broadcast(message, excludeConn = null) {
    if (this.isHost) {
      this.connections.forEach(c => { if (c !== excludeConn && c.open) c.send(message); });
    } else if (this.hostConnection && this.hostConnection.open) {
      this.hostConnection.send(message);
    }
  }

  hostStartGame() {
    if (!this.isHost || this.lobbyPlayers.length < 2) return;

    if (config.layout === 'random') generateRandomBoard();
    else { ladders = { ...CLASSIC_LADDERS }; snakes = { ...CLASSIC_SNAKES }; }

    this.broadcast({ type: 'START_MATCH', players: this.lobbyPlayers, layout: config.layout, ladders, snakes });

    document.getElementById('onlineLobbyModal').classList.add('hidden');
    document.getElementById('onlineRoomPill').classList.remove('hidden');
    document.getElementById('activeRoomCodeDisplay').textContent = this.roomCode;

    config.mode = 'online';
    config.playerCount = this.lobbyPlayers.length;
    config.players = this.lobbyPlayers.map(p => ({ color: p.color, name: p.name, isAi: false }));
    initMatch(true);
  }

  kickPlayer(color) {
    const conn = this.connections.find(c => c._playerColor === color);
    if (conn) { conn.send({ type: 'KICKED' }); conn.close(); this.handleGuestDisconnected(conn); }
  }

  leaveRoom() {
    isMatchActive = false;
    if (window.hidamesVoice) window.hidamesVoice.destroy();
    if (this.peer) this.peer.destroy();
    location.reload();
  }

  copyRoomCode() {
    if (!this.roomCode) return;
    navigator.clipboard.writeText(this.roomCode);
    showToast(`📋 ROOM CODE ${this.roomCode} COPIED!`);
  }

  copyInviteLink() {
    if (!this.roomCode) return;
    navigator.clipboard.writeText(this.getInviteUrl(this.roomCode));
    showToast('🔗 INVITATION LINK COPIED!');
  }

  shareWhatsApp() {
    if (!this.roomCode) return;
    const url = this.getInviteUrl(this.roomCode);
    const msg = `Hey! Join my HIDAMES Snakes & Ladders game.\n\nRoom Code: ${this.roomCode}\n\nClick to join:\n${url}`;
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`, '_blank');
  }

  checkUrlParams() {
    const roomParam = new URLSearchParams(window.location.search).get('room');
    if (roomParam) {
      const code = roomParam.trim().toUpperCase();
      document.getElementById('inviteDetectedCode').textContent = code;
      document.getElementById('inviteNameInput').value = localStorage.getItem('hidames_player_name') || 'Guest ' + Math.floor(100 + Math.random() * 900);
      document.getElementById('inviteJoinModal').classList.remove('hidden');
      document.getElementById('setupModal').classList.add('hidden');
    }
  }

  confirmInviteJoin() {
    const code = document.getElementById('inviteDetectedCode').textContent;
    const myName = (document.getElementById('inviteNameInput').value.trim()) || 'Guest';
    localStorage.setItem('hidames_player_name', myName);
    this.connectToHost(code, myName);
  }
}

const onlineEngine = new HidamesSnakesOnlineEngine();

// --- Startup & Controls ---
document.addEventListener('DOMContentLoaded', () => {
  renderRosterGrid();
  ladders = { ...CLASSIC_LADDERS };
  snakes = { ...CLASSIC_SNAKES };
  buildBoard();

  ALL_COLORS.forEach(c => {
    const box = document.getElementById(`dice-${c}`);
    if (box) {
      box.onclick = () => {
        if (!isMatchActive || isRollingOrMoving || isPaused) return;
        if (activePlayers[currentTurnIdx] === c && !finishOrder.includes(c)) {
          if (config.mode === 'online' && c !== myOnlineColor) {
            showToast('Wait for your turn!');
            return;
          }
          const cfg = getActiveRoster().find(p => p.color === c);
          if (!cfg || !cfg.isAi) rollDice();
        }
      };
    }
  });

  // Keyboard support: Space or Enter rolls dice on human turn
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      const setupOpen = !document.getElementById('setupModal').classList.contains('hidden');
      const rulesOpen = !document.getElementById('rulesModal').classList.contains('hidden');
      const winOpen = !document.getElementById('winnerModal').classList.contains('hidden');
      const pauseOpen = !document.getElementById('pauseModal').classList.contains('hidden');
      if (setupOpen || rulesOpen || winOpen || pauseOpen || !isMatchActive || isRollingOrMoving || isPaused) return;

      const c = activePlayers[currentTurnIdx];
      if (config.mode === 'online' && c !== myOnlineColor) return;
      const cfg = getActiveRoster().find(p => p.color === c);
      if (cfg && !cfg.isAi && !finishOrder.includes(c)) {
        e.preventDefault();
        rollDice();
      }
    }
  });

  document.getElementById('pauseToggleBtn').onclick = togglePauseGame;

  document.getElementById('exitGamesBtn').onclick = (e) => {
    if (isMatchActive) {
      e.preventDefault();
      openExitConfirmModal();
    }
  };

  document.getElementById('copyRoomCodeBtn').onclick = () => {
    if (onlineEngine.roomCode) onlineEngine.copyInviteLink();
  };

  document.getElementById('soundToggleBtn').onclick = (e) => {
    sounds.enabled = !sounds.enabled;
    e.currentTarget.textContent = sounds.enabled ? '🔊' : '🔇';
  };

  document.getElementById('fastModeToggle').onclick = (e) => {
    config.fastMode = !config.fastMode;
    e.currentTarget.classList.toggle('active', config.fastMode);
    e.currentTarget.textContent = config.fastMode ? '⚡ FAST: ON' : '⚡ FAST';
  };

  document.getElementById('restartBtn').onclick = openSetupModal;
  document.getElementById('rulesBtn').onclick = () => {
    if (isMatchActive) {
      isPaused = true;
      updatePauseBtnUI();
    }
    document.getElementById('rulesModal').classList.remove('hidden');
  };

  const exactCb = document.getElementById('exactFinishToggle');
  const bounceCb = document.getElementById('bounceBackToggle');
  if (exactCb && bounceCb) {
    exactCb.addEventListener('change', () => {
      if (exactCb.checked) bounceCb.checked = false;
    });
    bounceCb.addEventListener('change', () => {
      if (bounceCb.checked) exactCb.checked = false;
    });
  }

  onlineEngine.checkUrlParams();
});
