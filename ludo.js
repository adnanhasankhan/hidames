/* ==========================================================================
   HIDAMES LUDO KING - COMPLETE ENGINE WITH CRISS-CROSS & RECONNECTION
   Full Implementation of Specifications:
   - Criss-Cross Color Pairing (Red <-> Yellow, Green <-> Blue)
   - Accidental Page Refresh Guard (beforeunload + overscroll-behavior-y)
   - Online Reconnection to Ongoing Matches (No "Room Full" error on re-entry)
   - Synchronized Knockouts & Extra Rolls across WebRTC
   - Dedicated Tab Isolation (Online Rooms vs Local / AI)
   - Centered HIDAMES Gold Logo on Board Finish Goal
   - Web Audio API Sound Synthesizer
   ========================================================================== */

// --- 1. Synthesized Web Audio Manager ---
class SoundManager {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
  }

  playTone(freq, type, duration, delay = 0, vol = 0.1) {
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
      this.playTone(190 + Math.random() * 210, 'triangle', 0.05, i * 60, 0.08);
    }
  }

  step() {
    this.playTone(520, 'sine', 0.07, 0, 0.1);
  }

  unlock() {
    this.playTone(523.25, 'triangle', 0.09, 0, 0.12);
    this.playTone(659.25, 'triangle', 0.12, 90, 0.12);
    this.playTone(783.99, 'triangle', 0.18, 180, 0.15);
  }

  capture() {
    this.playTone(140, 'sawtooth', 0.22, 0, 0.2);
    this.playTone(85, 'square', 0.32, 70, 0.2);
  }

  cancelTurn() {
    this.playTone(200, 'sawtooth', 0.15, 0, 0.15);
    this.playTone(150, 'sawtooth', 0.25, 120, 0.15);
  }

  win() {
    [523, 659, 783, 1046, 1318].forEach((f, idx) => {
      this.playTone(f, 'triangle', 0.3, idx * 130, 0.18);
    });
  }
}

const sounds = new SoundManager();

// --- 1B. Background Music Controller (ludo-bgm.mp3) ---
const bgmController = {
  volume: 0.45,
  getEl() {
    return document.getElementById('ludoBgm');
  },
  play() {
    const el = this.getEl();
    if (!el || !sounds.enabled) return;
    el.muted = false;
    el.volume = this.volume;
    el.play().catch(() => {});
  },
  pause() {
    const el = this.getEl();
    if (el) el.pause();
  },
  syncMute() {
    const el = this.getEl();
    if (!el) return;
    el.muted = !sounds.enabled;
    if (sounds.enabled && isMatchActive && !isPaused) {
      this.play();
    } else if (!sounds.enabled) {
      el.pause();
    }
  }
};

// --- 2. Track & Coordinates Mapping (15x15 CSS Grid) ---
const TRACK_COORDINATES = [
  /* Red Arm: 0 to 4 */
  {r: 6, c: 1}, {r: 6, c: 2}, {r: 6, c: 3}, {r: 6, c: 4}, {r: 6, c: 5},
  /* Up Col 6: 5 to 10 */
  {r: 5, c: 6}, {r: 4, c: 6}, {r: 3, c: 6}, {r: 2, c: 6}, {r: 1, c: 6}, {r: 0, c: 6},
  /* Top Edge: 11, 12 */
  {r: 0, c: 7}, {r: 0, c: 8},
  /* Down Col 8 (Green Start at 13): 13 to 17 */
  {r: 1, c: 8}, {r: 2, c: 8}, {r: 3, c: 8}, {r: 4, c: 8}, {r: 5, c: 8},
  /* Green Arm: 18 to 23 */
  {r: 6, c: 9}, {r: 6, c: 10}, {r: 6, c: 11}, {r: 6, c: 12}, {r: 6, c: 13}, {r: 6, c: 14},
  /* Right Edge: 24, 25 */
  {r: 7, c: 14}, {r: 8, c: 14},
  /* Left Row 8 (Yellow Start at 26): 26 to 30 */
  {r: 8, c: 13}, {r: 8, c: 12}, {r: 8, c: 11}, {r: 8, c: 10}, {r: 8, c: 9},
  /* Down Col 8: 31 to 36 */
  {r: 9, c: 8}, {r: 10, c: 8}, {r: 11, c: 8}, {r: 12, c: 8}, {r: 13, c: 8}, {r: 14, c: 8},
  /* Bottom Edge: 37, 38 */
  {r: 14, c: 7}, {r: 14, c: 6},
  /* Up Col 6 (Blue Start at 39): 39 to 43 */
  {r: 13, c: 6}, {r: 12, c: 6}, {r: 11, c: 6}, {r: 10, c: 6}, {r: 9, c: 6},
  /* Left Row 8: 44 to 49 */
  {r: 8, c: 5}, {r: 8, c: 4}, {r: 8, c: 3}, {r: 8, c: 2}, {r: 8, c: 1}, {r: 8, c: 0},
  /* Left Edge: 50, 51 */
  {r: 7, c: 0}, {r: 6, c: 0}
];

const SAFE_INDICES = [0, 8, 13, 21, 26, 34, 39, 47];
const START_INDEX = { red: 0, green: 13, yellow: 26, blue: 39 };

// Criss-Cross Diagonals (Red <-> Yellow, Green <-> Blue)
const CRISS_CROSS_PAIRS = {
  red: 'yellow',
  yellow: 'red',
  green: 'blue',
  blue: 'green'
};

const HOME_RUNWAYS = {
  red:    [{r: 7, c: 1}, {r: 7, c: 2}, {r: 7, c: 3}, {r: 7, c: 4}, {r: 7, c: 5}],
  green:  [{r: 1, c: 7}, {r: 2, c: 7}, {r: 3, c: 7}, {r: 4, c: 7}, {r: 5, c: 7}],
  yellow: [{r: 7, c: 13}, {r: 7, c: 12}, {r: 7, c: 11}, {r: 7, c: 10}, {r: 7, c: 9}],
  blue:   [{r: 13, c: 7}, {r: 12, c: 7}, {r: 11, c: 7}, {r: 10, c: 7}, {r: 9, c: 7}]
};

const BASE_SLOTS = {
  red:    [{r: 1, c: 1}, {r: 1, c: 4}, {r: 4, c: 1}, {r: 4, c: 4}],
  green:  [{r: 1, c: 10}, {r: 1, c: 13}, {r: 4, c: 10}, {r: 4, c: 13}],
  yellow: [{r: 10, c: 10}, {r: 10, c: 13}, {r: 13, c: 10}, {r: 13, c: 13}],
  blue:   [{r: 10, c: 1}, {r: 10, c: 4}, {r: 13, c: 1}, {r: 13, c: 4}]
};

const DICE_PIPS = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8]
};

const ALL_COLORS = ['red', 'green', 'yellow', 'blue'];

// --- 3. Persistent Client Session ID for Seamless Reconnection ---
let mySessionId = localStorage.getItem('hidames_player_session_id');
if (!mySessionId) {
  mySessionId = 'sess_' + Math.random().toString(36).substring(2, 10);
  localStorage.setItem('hidames_player_session_id', mySessionId);
}

// Game Configuration & State
let currentConfig = {
  mode: 'local', // 'local' | 'ai' | 'online'
  format: '4',   // '2' | '3' | '4' | '2v2' | '1v2' | '1v3'
  blockadesEnabled: true,
  openingRoundEnabled: true,
  fastMode: false,
  players: [
    { id: 1, color: 'red', name: 'Player 1', isAi: false, team: 1 },
    { id: 2, color: 'yellow', name: 'Player 2', isAi: false, team: 2 },
    { id: 3, color: 'green', name: 'Player 3', isAi: false, team: 1 },
    { id: 4, color: 'blue', name: 'Player 4', isAi: false, team: 2 }
  ]
};

let isMatchActive = false;
let isPaused = false;
let activePlayers = [];
let finishedOrder = []; // Order in which players finish all 4 tokens
let currentTurnIdx = 0;
let diceVal = null;
let hasRolled = false;
let isMoving = false;
let consecutiveSixes = 0;
let turnSnapshot = null;
let tokens = {};

// Online State
let onlineRole = null;
let myOnlineColor = 'red';
let onlineCapacity = 4;
let hostChosenColor = 'red';

// --- 4. Browser Refresh Guard (Prevents accidental reload & mobile pull-to-refresh) ---
window.addEventListener('beforeunload', (e) => {
  if (isMatchActive) {
    e.preventDefault();
    e.returnValue = 'Match in progress. Leaving will pause your game!';
    return e.returnValue;
  }
});

// --- 5. Setup Modal Logic & Criss-Cross Color Selection ---
function switchSetupTab(tab) {
  currentConfig.mode = tab;

  document.querySelectorAll('.tab-group .tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });

  const localWrapper = document.getElementById('localSettingsWrapper');
  const onlineSection = document.getElementById('onlineSection');

  if (tab === 'online') {
    localWrapper.style.display = 'none';
    onlineSection.style.display = 'block';

    const savedName = localStorage.getItem('hidames_player_name') || 'Player ' + Math.floor(100 + Math.random() * 900);
    document.getElementById('onlineNicknameInput').value = savedName;
  } else {
    onlineSection.style.display = 'none';
    localWrapper.style.display = 'block';

    if (tab === 'ai') {
      currentConfig.players[0].isAi = false;
      currentConfig.players[0].name = localStorage.getItem('hidames_player_name') || 'You';
      for (let i = 1; i < currentConfig.players.length; i++) {
        currentConfig.players[i].isAi = true;
        currentConfig.players[i].name = `Hidames AI ${i}`;
      }
      document.getElementById('rosterTitleLabel').textContent = 'Your Name & AI Bot Opponents:';
    } else {
      currentConfig.players.forEach((p, idx) => {
        p.isAi = false;
        p.name = `Player ${idx + 1}`;
      });
      document.getElementById('rosterTitleLabel').textContent = 'Player Roster & Color Selection:';
    }

    // Default criss-cross for 2 players without duplicate inactive colors
    if (currentConfig.format === '2') {
      const p0 = currentConfig.players[0].color;
      const p1 = CRISS_CROSS_PAIRS[p0];
      currentConfig.players[1].color = p1;
      const remaining = ALL_COLORS.filter(c => c !== p0 && c !== p1);
      if (currentConfig.players[2]) currentConfig.players[2].color = remaining[0];
      if (currentConfig.players[3]) currentConfig.players[3].color = remaining[1];
    } else {
      normalizeUniqueColors();
    }

    renderRosterGrid();
  }
}

function setMatchFormat(fmt) {
  currentConfig.format = fmt;
  document.querySelectorAll('.chip-btn').forEach(b => b.classList.toggle('active', b.dataset.format === fmt));

  // If 2 players, enforce criss-cross diagonal colors without duplicates
  if (fmt === '2') {
    const p0 = currentConfig.players[0].color;
    const p1 = CRISS_CROSS_PAIRS[p0];
    currentConfig.players[1].color = p1;
    const remaining = ALL_COLORS.filter(c => c !== p0 && c !== p1);
    if (currentConfig.players[2]) currentConfig.players[2].color = remaining[0];
    if (currentConfig.players[3]) currentConfig.players[3].color = remaining[1];
  } else {
    normalizeUniqueColors();
  }

  renderRosterGrid();
}

function renderRosterGrid() {
  const container = document.getElementById('rosterGrid');
  container.innerHTML = '';

  let count = 4;
  if (currentConfig.format === '2') count = 2;
  else if (currentConfig.format === '3' || currentConfig.format === '1v2') count = 3;

  for (let i = 0; i < count; i++) {
    const p = currentConfig.players[i];
    let teamLabel = '';
    if (currentConfig.format === '2v2') {
      teamLabel = `<span class="team-tag">(Team ${i % 2 === 0 ? '1' : '2'})</span>`;
    } else if (currentConfig.format === '1v2' || currentConfig.format === '1v3') {
      teamLabel = `<span class="team-tag">(Team ${i === 0 ? '1' : '2'})</span>`;
    }

    const row = document.createElement('div');
    row.className = 'roster-row';
    row.innerHTML = `
      <input type="text" class="roster-name-input" id="roster-name-${i}" value="${p.name}" onchange="updatePlayerName(${i}, this.value)">
      ${teamLabel}
      <div class="roster-color-picker">
        ${ALL_COLORS.map(c => `
          <div class="color-dot-opt ${p.color === c ? 'selected' : ''}" 
               style="background: var(--${c})" 
               title="${c}"
               onclick="selectPlayerColor(${i}, '${c}')"></div>
        `).join('')}
      </div>
      <button class="roster-type-toggle" onclick="togglePlayerAi(${i})">
        ${p.isAi ? '🤖 Bot' : '👤 Human'}
      </button>
    `;
    container.appendChild(row);
  }
}

function updatePlayerName(idx, val) {
  currentConfig.players[idx].name = val.trim() || `Player ${idx + 1}`;
  if (idx === 0) localStorage.setItem('hidames_player_name', currentConfig.players[0].name);
}

// Returns only the active player entries for the current match format
function getActiveRoster() {
  let count = 4;
  if (currentConfig.format === '2') count = 2;
  else if (currentConfig.format === '3' || currentConfig.format === '1v2') count = 3;
  return currentConfig.players.slice(0, count);
}

// Keep all 4 config slots assigned to unique colors to avoid stale duplicates
function normalizeUniqueColors() {
  const used = new Set();
  currentConfig.players.forEach(p => {
    if (used.has(p.color)) {
      const free = ALL_COLORS.find(c => !used.has(c));
      if (free) p.color = free;
    }
    used.add(p.color);
  });
}

// User selects color in any mode
function selectPlayerColor(idx, newColor) {
  currentConfig.players[idx].color = newColor;

  if (currentConfig.format === '2') {
    // Automatically pair opponent with Criss-Cross opposite color!
    const otherIdx = idx === 0 ? 1 : 0;
    const oppColor = CRISS_CROSS_PAIRS[newColor];
    currentConfig.players[otherIdx].color = oppColor;

    // Assign the two remaining unused colors to inactive slots 2 & 3
    const remaining = ALL_COLORS.filter(c => c !== newColor && c !== oppColor);
    if (currentConfig.players[2]) currentConfig.players[2].color = remaining[0];
    if (currentConfig.players[3]) currentConfig.players[3].color = remaining[1];
  } else {
    // If color is taken, swap cleanly with the other player
    const otherIdx = currentConfig.players.findIndex((p, i) => i !== idx && p.color === newColor);
    if (otherIdx !== -1) {
      const remainingColor = ALL_COLORS.find(c => !currentConfig.players.some((p, i) => i !== otherIdx && p.color === c));
      currentConfig.players[otherIdx].color = remainingColor || 'yellow';
    }
    normalizeUniqueColors();
  }

  renderRosterGrid();
}

function selectHostOnlineColor(color) {
  hostChosenColor = color;
  document.querySelectorAll('.online-color-select-row .color-dot-opt').forEach(dot => {
    dot.classList.toggle('selected', dot.id === `host-color-${color}`);
  });
}

function togglePlayerAi(idx) {
  currentConfig.players[idx].isAi = !currentConfig.players[idx].isAi;
  if (currentConfig.players[idx].isAi && !currentConfig.players[idx].name.includes('AI')) {
    currentConfig.players[idx].name = `AI Bot ${idx + 1}`;
  }
  renderRosterGrid();
}

function setOnlineCapacity(num) {
  onlineCapacity = num;
  document.querySelectorAll('.capacity-pills .cap-btn').forEach(btn => {
    btn.classList.toggle('active', parseInt(btn.dataset.cap) === num);
  });
}

function openSetupModal() {
  document.getElementById('setupModal').classList.remove('hidden');
  document.getElementById('winnerModal').classList.add('hidden');
  document.getElementById('onlineLobbyModal').classList.add('hidden');
  document.getElementById('pauseModal').classList.add('hidden');

  const continueWrapper = document.getElementById('continueMatchWrapper');
  if (continueWrapper) {
    continueWrapper.classList.toggle('hidden', !isMatchActive);
  }

  if (isMatchActive) {
    isPaused = true;
    updatePauseBtnUI();
  }

  switchSetupTab(currentConfig.mode || 'local');
}

function continueCurrentGame() {
  document.getElementById('setupModal').classList.add('hidden');
  document.getElementById('pauseModal').classList.add('hidden');
  document.getElementById('rulesModal').classList.add('hidden');
  document.getElementById('exitConfirmModal').classList.add('hidden');
  if (isMatchActive && isPaused) {
    resumeGame();
  }
}

function pauseGame() {
  if (!isMatchActive || isPaused) return;
  isPaused = true;
  bgmController.pause();
  updatePauseBtnUI();
  document.getElementById('pauseModal').classList.remove('hidden');
}

function resumeGame() {
  if (!isMatchActive) return;
  isPaused = false;
  bgmController.play();
  updatePauseBtnUI();
  document.getElementById('pauseModal').classList.add('hidden');

  // Resume AI turn if it was waiting while paused
  const color = activePlayers[currentTurnIdx];
  const playerCfg = getActiveRoster().find(p => p.color === color);
  if (currentConfig.mode !== 'online' && playerCfg && playerCfg.isAi && !hasRolled && !isMoving) {
    setTimeout(rollDice, currentConfig.fastMode ? 350 : 600);
  }
}

function togglePauseGame() {
  if (!isMatchActive) return;
  if (isPaused) {
    resumeGame();
  } else {
    pauseGame();
  }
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
  if (isMatchActive && isPaused) {
    resumeGame();
  }
}

function closeRulesModal() {
  document.getElementById('rulesModal').classList.add('hidden');
  if (isMatchActive && isPaused) {
    resumeGame();
  }
}

// --- 6. Game Initialization ---
function confirmMatchSetup() {
  currentConfig.blockadesEnabled = document.getElementById('blockadeToggle').checked;
  currentConfig.openingRoundEnabled = document.getElementById('openingRoundToggle').checked;

  document.getElementById('setupModal').classList.add('hidden');
  initMatch();
}

function restartWithSameSettings() {
  document.getElementById('winnerModal').classList.add('hidden');
  initMatch();
}

function initMatch() {
  isMatchActive = true;
  isPaused = false;
  updatePauseBtnUI();
  bgmController.play();
  let count = 4;
  if (currentConfig.format === '2') count = 2;
  else if (currentConfig.format === '3' || currentConfig.format === '1v2') count = 3;

  const activeRoster = currentConfig.players.slice(0, count);

  if (currentConfig.format === '2v2') {
    activeRoster[0].team = 1;
    activeRoster[1].team = 2;
    activeRoster[2].team = 1;
    activeRoster[3].team = 2;
  } else if (currentConfig.format === '1v2' || currentConfig.format === '1v3') {
    activeRoster[0].team = 1;
    for (let i = 1; i < activeRoster.length; i++) activeRoster[i].team = 2;
  } else {
    activeRoster.forEach((p, idx) => p.team = idx + 1);
  }

  const order = ['red', 'green', 'yellow', 'blue'];
  activePlayers = order.filter(c => activeRoster.some(p => p.color === c));
  finishedOrder = [];

  tokens = {};
  activePlayers.forEach(c => {
    tokens[c] = [0, 1, 2, 3].map(id => ({
      id,
      color: c,
      stepCount: -1
    }));
  });

  ALL_COLORS.forEach(c => {
    const pod = document.getElementById(`pod-${c}`);
    pod.classList.remove('finished-pod', 'active-turn');
    const diceLabel = document.querySelector(`#dice-${c} .dice-label`);
    const cfg = activeRoster.find(p => p.color === c);

    if (cfg) {
      pod.classList.remove('disabled');
      document.getElementById(`name-${c}`).textContent = cfg.name;
      document.getElementById(`team-${c}`).textContent = (currentConfig.format.includes('v') ? `[Team ${cfg.team}]` : '');
      document.getElementById(`status-${c}`).textContent = cfg.isAi ? 'BOT' : 'WAITING';
      if (diceLabel) diceLabel.textContent = 'ROLL';
    } else {
      pod.classList.add('disabled');
      document.getElementById(`name-${c}`).textContent = 'INACTIVE';
      document.getElementById(`team-${c}`).textContent = '';
      document.getElementById(`status-${c}`).textContent = 'INACTIVE PLAYER';
      if (diceLabel) diceLabel.textContent = 'INACTIVE';
    }
  });

  const modeText = currentConfig.mode === 'online' ? 'ONLINE MULTIPLAYER' : currentConfig.mode === 'ai' ? 'VS HIDAMES AI' : 'SAME DEVICE';
  document.getElementById('matchModeBadge').textContent = `${activePlayers.length} PLAYERS • ${modeText}`;

  buildBoard();
  renderAllTokens();

  if (currentConfig.openingRoundEnabled && currentConfig.mode !== 'online') {
    runOpeningDiceRound();
  } else {
    currentTurnIdx = 0;
    startTurn(activePlayers[currentTurnIdx]);
  }
}

// Opening Dice Round
async function runOpeningDiceRound() {
  const modal = document.getElementById('openingRollModal');
  const container = document.getElementById('openingRollersContainer');
  const banner = document.getElementById('openingResultBanner');

  modal.classList.remove('hidden');
  container.innerHTML = '';
  banner.textContent = 'ROLLING TO DETERMINE STARTING PLAYER...';

  const rolls = {};
  let candidates = [...activePlayers];

  while (true) {
    container.innerHTML = '';
    for (const c of candidates) {
      const card = document.createElement('div');
      card.className = 'opening-roller-card';
      card.id = `open-roll-${c}`;
      card.innerHTML = `
        <span style="font-weight: 800; color: var(--${c})">${c.toUpperCase()}</span>
        <div class="opening-die" id="open-die-${c}">
          <div class="pip-grid pip-1"><span class="pip"></span></div>
        </div>
        <span class="open-val" id="open-val-${c}">...</span>
      `;
      container.appendChild(card);
    }

    sounds.roll();
    await sleep(600);

    let maxVal = -1;
    for (const c of candidates) {
      const val = Math.floor(Math.random() * 6) + 1;
      rolls[c] = val;
      if (val > maxVal) maxVal = val;
      renderDicePips(document.getElementById(`open-die-${c}`), val);
      document.getElementById(`open-val-${c}`).textContent = val;
    }

    await sleep(700);

    const winners = candidates.filter(c => rolls[c] === maxVal);
    if (winners.length === 1) {
      const winnerColor = winners[0];
      const winCard = document.getElementById(`open-roll-${winnerColor}`);
      if (winCard) winCard.classList.add('winner');

      banner.textContent = `${winnerColor.toUpperCase()} ROLLED A ${maxVal} AND STARTS FIRST!`;
      sounds.win();
      await sleep(1400);

      modal.classList.add('hidden');
      currentTurnIdx = activePlayers.indexOf(winnerColor);
      startTurn(winnerColor);
      break;
    } else {
      banner.textContent = `TIE AT ${maxVal}! RE-ROLLING FOR TIED PLAYERS...`;
      candidates = winners;
      await sleep(1000);
    }
  }
}

// 15x15 Grid Board with Centered Logo
function buildBoard() {
  const board = document.getElementById('ludoBoard');
  board.querySelectorAll('.cell, .base-quadrant, .center-goal').forEach(e => e.remove());

  board.insertAdjacentHTML('beforeend', `
    <div class="base-quadrant base-red"><div class="base-inner-card" id="slots-red"></div></div>
    <div class="base-quadrant base-green"><div class="base-inner-card" id="slots-green"></div></div>
    <div class="base-quadrant base-yellow"><div class="base-inner-card" id="slots-yellow"></div></div>
    <div class="base-quadrant base-blue"><div class="base-inner-card" id="slots-blue"></div></div>
  `);

  ALL_COLORS.forEach(c => {
    const slotCard = document.getElementById(`slots-${c}`);
    for (let i = 0; i < 4; i++) {
      slotCard.innerHTML += `<div class="base-slot" id="slot-${c}-${i}"></div>`;
    }
  });

  // Centered HIDAMES Gold Logo + dedicated per-color finish zones
  board.insertAdjacentHTML('beforeend', `
    <div class="center-goal">
      <div class="center-triangle-red"></div>
      <div class="center-triangle-green"></div>
      <div class="center-triangle-yellow"></div>
      <div class="center-triangle-blue"></div>
      <div class="finish-zone finish-zone-red" id="finish-red"></div>
      <div class="finish-zone finish-zone-green" id="finish-green"></div>
      <div class="finish-zone finish-zone-yellow" id="finish-yellow"></div>
      <div class="finish-zone finish-zone-blue" id="finish-blue"></div>
      <div class="center-trophy">
        <div class="trophy-brand">HID<span>AMES</span></div>
      </div>
    </div>
  `);

  for (let r = 0; r < 15; r++) {
    for (let c = 0; c < 15; c++) {
      const inRedBase = (r < 6 && c < 6);
      const inGreenBase = (r < 6 && c > 8);
      const inBlueBase = (r > 8 && c < 6);
      const inYellowBase = (r > 8 && c > 8);
      const inCenter = (r >= 6 && r <= 8 && c >= 6 && c <= 8);

      if (inRedBase || inGreenBase || inBlueBase || inYellowBase || inCenter) continue;

      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.r = r;
      cell.dataset.c = c;
      cell.style.gridRowStart = r + 1;
      cell.style.gridColumnStart = c + 1;

      if (r === 7 && c >= 1 && c <= 5) cell.classList.add('path-red');
      if (c === 7 && r >= 1 && r <= 5) cell.classList.add('path-green');
      if (r === 7 && c >= 9 && c <= 13) cell.classList.add('path-yellow');
      if (c === 7 && r >= 9 && r <= 13) cell.classList.add('path-blue');

      if (r === 6 && c === 1) cell.classList.add('path-red');
      if (r === 1 && c === 8) cell.classList.add('path-green');
      if (r === 8 && c === 13) cell.classList.add('path-yellow');
      if (r === 13 && c === 6) cell.classList.add('path-blue');

      TRACK_COORDINATES.forEach((coord, idx) => {
        if (coord.r === r && coord.c === c && SAFE_INDICES.includes(idx)) {
          cell.classList.add('safe-star');
        }
      });

      board.appendChild(cell);
    }
  }
}

// --- 7. Turn Flow & Snapshot ---
function startTurn(color) {
  if (finishedOrder.includes(color)) {
    const nextColor = getNextActiveColor(activePlayers.indexOf(color));
    currentTurnIdx = activePlayers.indexOf(nextColor);
    color = nextColor;
  }

  hasRolled = false;
  diceVal = null;
  clearHighlights();

  turnSnapshot = JSON.parse(JSON.stringify(tokens));

  document.querySelectorAll('.player-pod').forEach(p => {
    p.classList.remove('active-turn');
    const pColor = p.dataset.color;
    if (pColor && activePlayers.includes(pColor) && !finishedOrder.includes(pColor)) {
      const cfg = getActiveRoster().find(pl => pl.color === pColor);
      const st = document.getElementById(`status-${pColor}`);
      if (st) st.textContent = (cfg && cfg.isAi) ? 'BOT' : 'WAITING';
    }
  });

  const activePod = document.getElementById(`pod-${color}`);
  if (activePod) activePod.classList.add('active-turn');

  const banner = document.getElementById('turnAnnouncement');
  const playerCfg = getActiveRoster().find(p => p.color === color);
  
  if (currentConfig.mode === 'online') {
    if (color === myOnlineColor) {
      banner.textContent = 'YOUR TURN - ROLL DICE!';
      banner.style.color = 'var(--gold)';
    } else {
      banner.textContent = `${playerCfg ? playerCfg.name : color.toUpperCase()}'S TURN`;
      banner.style.color = `var(--${color})`;
    }
  } else {
    banner.textContent = `${playerCfg ? playerCfg.name : color.toUpperCase()}'S TURN`;
    banner.style.color = `var(--${color})`;
  }

  document.getElementById(`status-${color}`).textContent = 'ROLLING...';

  if (!isPaused && currentConfig.mode !== 'online' && playerCfg && playerCfg.isAi) {
    setTimeout(rollDice, currentConfig.fastMode ? 350 : 700);
  }
}

// Roll Dice Engine
function rollDice(forcedVal = null) {
  if (hasRolled || isMoving) return;
  if (isPaused && forcedVal === null) return;
  const color = activePlayers[currentTurnIdx];
  if (finishedOrder.includes(color)) return;
  sounds.roll();
  const diceBox = document.getElementById(`dice-${color}`);
  const diceFace = document.getElementById(`dice-face-${color}`);

  diceFace.classList.add('rolling');
  hasRolled = true;

  const duration = currentConfig.fastMode ? 300 : 550;

  setTimeout(() => {
    diceFace.classList.remove('rolling');
    diceVal = forcedVal !== null ? forcedVal : Math.floor(Math.random() * 6) + 1;
    renderDicePips(diceFace, diceVal);

    if (currentConfig.mode === 'online' && forcedVal === null) {
      onlineEngine.broadcast({ type: 'DICE_ROLLED', color, val: diceVal });
    }

    handleDiceResult(color, diceVal);
  }, duration);
}

function renderDicePips(diceElem, val) {
  let grid = `<div class="pip-grid pip-${val}">`;
  const activePips = DICE_PIPS[val] || [];
  for (let i = 0; i < 9; i++) {
    grid += activePips.includes(i) ? `<span class="pip"></span>` : `<div></div>`;
  }
  grid += `</div>`;
  diceElem.innerHTML = grid;
}

function handleDiceResult(color, roll) {
  if (roll === 6) {
    consecutiveSixes++;
    showToast('🎲 ROLLED A 6! +1 EXTRA ROLL!');

    if (consecutiveSixes === 3) {
      showToast('🚫 3 CONSECUTIVE SIXES! TURN CANCELLED!');
      sounds.cancelTurn();

      tokens = JSON.parse(JSON.stringify(turnSnapshot));
      renderAllTokens();
      consecutiveSixes = 0;

      setTimeout(nextTurn, currentConfig.fastMode ? 400 : 1000);
      return;
    }
  } else {
    consecutiveSixes = 0;
  }

  evaluatePlayerMoves(color, roll);
}

function evaluatePlayerMoves(color, roll) {
  const playerTokens = tokens[color];
  const movable = [];

  playerTokens.forEach(token => {
    if (token.stepCount === -1 && roll === 6) {
      const startTile = START_INDEX[color];
      if (!isTileBlockedFor(color, startTile)) {
        movable.push(token);
      }
    } else if (token.stepCount >= 0 && token.stepCount + roll <= 56) {
      if (canTokenMovePath(token, roll)) {
        movable.push(token);
      }
    }
  });

  if (movable.length === 0) {
    showToast('NO LEGAL MOVES');
    setTimeout(nextTurn, currentConfig.fastMode ? 400 : 900);
    return;
  }

  if (currentConfig.mode === 'online' && color !== myOnlineColor) {
    movable.forEach(tok => {
      const el = document.getElementById(`pawn-${tok.color}-${tok.id}`);
      if (el) el.classList.add('can-move');
    });
    return;
  }

  const playerCfg = currentConfig.players.find(p => p.color === color);
  if (currentConfig.mode !== 'online' && playerCfg && playerCfg.isAi) {
    const chosen = pickAiMove(color, movable, roll);
    setTimeout(() => moveToken(chosen), currentConfig.fastMode ? 250 : 500);
    return;
  }

  if (movable.length === 1 && movable[0].stepCount >= 0) {
    moveToken(movable[0]);
    return;
  }

  movable.forEach(tok => {
    const el = document.getElementById(`pawn-${tok.color}-${tok.id}`);
    if (el) el.classList.add('can-move');
  });
}

function getActiveBlockades() {
  if (!currentConfig.blockadesEnabled) return {};
  const blockades = {};

  ALL_COLORS.forEach(c => {
    const tileCounts = {};
    if (tokens[c]) {
      tokens[c].forEach(tok => {
        if (tok.stepCount >= 0 && tok.stepCount <= 50) {
          const tile = (START_INDEX[tok.color] + tok.stepCount) % 52;
          if (!SAFE_INDICES.includes(tile)) {
            tileCounts[tile] = (tileCounts[tile] || 0) + 1;
          }
        }
      });
    }
    Object.keys(tileCounts).forEach(tile => {
      if (tileCounts[tile] >= 2) blockades[tile] = c;
    });
  });

  return blockades;
}

function isTileBlockedFor(color, tileIdx) {
  const blockades = getActiveBlockades();
  const blockerColor = blockades[tileIdx];
  if (!blockerColor) return false;
  return !isTeammate(color, blockerColor);
}

function canTokenMovePath(token, roll) {
  if (!currentConfig.blockadesEnabled) return true;
  const currentStep = token.stepCount;
  for (let s = 1; s <= roll; s++) {
    const checkStep = currentStep + s;
    if (checkStep <= 50) {
      const tile = (START_INDEX[token.color] + checkStep) % 52;
      if (isTileBlockedFor(token.color, tile)) return false;
    }
  }
  return true;
}

function isTeammate(colorA, colorB) {
  if (colorA === colorB) return true;
  if (!currentConfig.format.includes('v')) return false;
  const roster = getActiveRoster();
  const pA = roster.find(p => p.color === colorA);
  const pB = roster.find(p => p.color === colorB);
  if (!pA || !pB) return false;
  return pA.team === pB.team;
}

// --- 8. Step-by-Step Movement, Full Synchronized Knockouts & Bonus Rolls ---
async function moveToken(token, isRemote = false, remoteData = null) {
  if (isMoving) return;
  isMoving = true;
  clearHighlights();

  const roll = diceVal;
  const hopDelay = currentConfig.fastMode ? 90 : 160;

  if (token.stepCount === -1) {
    token.stepCount = 0;
    sounds.unlock();
    renderAllTokens();
    await sleep(hopDelay + 50);
  } else {
    const startStep = token.stepCount;
    const targetStep = remoteData ? remoteData.targetStep : token.stepCount + roll;

    for (let s = startStep + 1; s <= targetStep; s++) {
      token.stepCount = s;
      sounds.step();
      renderAllTokens();
      await sleep(hopDelay);
    }
  }

  let broughtHome = false;
  if (token.stepCount === 56) {
    sounds.win();
    showToast('🏆 TOKEN HOME! +1 BONUS ROLL!');
    broughtHome = true;
  }

  let capturedTokenInfo = null;

  if (!isRemote) {
    if (token.stepCount >= 0 && token.stepCount <= 50) {
      const tileIdx = (START_INDEX[token.color] + token.stepCount) % 52;

      if (!SAFE_INDICES.includes(tileIdx)) {
        activePlayers.forEach(c => {
          if (!isTeammate(token.color, c)) {
            tokens[c].forEach(opp => {
              if (opp.stepCount >= 0 && opp.stepCount <= 50) {
                const oppTile = (START_INDEX[opp.color] + opp.stepCount) % 52;
                if (oppTile === tileIdx) {
                  opp.stepCount = -1;
                  sounds.capture();
                  showToast(`⚔️ ${token.color.toUpperCase()} KNOCKED OUT ${opp.color.toUpperCase()}!`);
                  capturedTokenInfo = { color: opp.color, id: opp.id };
                }
              }
            });
          }
        });
      }
    }
  } else if (remoteData && remoteData.capturedToken) {
    const opp = tokens[remoteData.capturedToken.color].find(t => t.id === remoteData.capturedToken.id);
    if (opp) {
      opp.stepCount = -1;
      sounds.capture();
      showToast(`⚔️ ${token.color.toUpperCase()} KNOCKED OUT ${remoteData.capturedToken.color.toUpperCase()}!`);
    }
  }

  renderAllTokens();

  const isTeamMode = currentConfig.format.includes('v');
  const playerAllHome = tokens[token.color] && tokens[token.color].every(t => t.stepCount === 56);
  const earnedBonus = !playerAllHome && ((roll === 6 && consecutiveSixes < 3) || !!capturedTokenInfo || broughtHome);
  const nextTurnColor = earnedBonus ? token.color : getNextActiveColor(currentTurnIdx);

  // Broadcast Authoritative Synchronized Outcome BEFORE victory check so opponent sees the winning move
  if (currentConfig.mode === 'online' && !isRemote) {
    onlineEngine.broadcast({
      type: 'TOKEN_MOVED_SYNC',
      color: token.color,
      id: token.id,
      roll: diceVal,
      targetStep: token.stepCount,
      capturedToken: capturedTokenInfo,
      bonusRoll: earnedBonus,
      nextTurnColor: nextTurnColor
    });
  }

  if (checkVictory(token.color, isTeamMode)) {
    isMoving = false;
    return;
  }

  isMoving = false;

  const isBonus = remoteData ? remoteData.bonusRoll : earnedBonus;

  if (isBonus) {
    hasRolled = false;
    diceVal = null;
    showToast('🎉 BONUS ROLL!');
    const activePod = document.getElementById(`pod-${token.color}`);
    activePod.classList.add('active-turn');

    const playerCfg = currentConfig.players.find(p => p.color === token.color);
    if (currentConfig.mode !== 'online' && playerCfg && playerCfg.isAi) {
      setTimeout(rollDice, currentConfig.fastMode ? 350 : 700);
    }
  } else {
    if (remoteData) {
      currentTurnIdx = activePlayers.indexOf(remoteData.nextTurnColor);
      startTurn(remoteData.nextTurnColor);
    } else {
      nextTurn();
    }
  }
}

function getRankLabel(rankNum) {
  if (rankNum === 1) return '🏆 CHAMPION';
  if (rankNum === 2) return '🥈 2ND PLACE';
  if (rankNum === 3) return '🥉 3RD PLACE';
  return `${rankNum}TH PLACE`;
}

function applyFinishedPodBadge(color, rankNum) {
  const pod = document.getElementById(`pod-${color}`);
  const statusEl = document.getElementById(`status-${color}`);
  if (pod) {
    pod.classList.remove('active-turn');
    pod.classList.add('finished-pod');
  }
  if (statusEl) statusEl.textContent = getRankLabel(rankNum);

  // Also show rank badge inside the player's own 6x6 base quadrant square
  const slotCard = document.getElementById(`slots-${color}`);
  if (slotCard && !slotCard.querySelector('.base-rank-overlay')) {
    const posText = rankNum === 1 ? '🏆 1ST' : rankNum === 2 ? '🥈 2ND' : '🥉 3RD';
    const subText = rankNum === 1 ? 'CHAMPION' : `${rankNum}${rankNum === 2 ? 'ND' : 'RD'} PLACE`;
    const badge = document.createElement('div');
    badge.className = 'base-rank-overlay';
    badge.innerHTML = `<span class="rank-pos">${posText}</span><span class="rank-sub">${subText}</span>`;
    slotCard.appendChild(badge);
  }
}

function renderStandings(entries) {
  const listEl = document.getElementById('standingsList');
  if (!listEl) return;
  listEl.innerHTML = entries.map(entry => `
    <div class="standing-row ${entry.isFirst ? 'rank-1' : ''} ${entry.isLost ? 'rank-lost' : ''}">
      <div class="standing-player">
        <span class="standing-dot" style="background: var(--${entry.color})"></span>
        <span>${entry.name}</span>
      </div>
      <span class="standing-rank">${entry.rankLabel}</span>
    </div>
  `).join('');
}

function getNextActiveColor(fromIndex) {
  for (let offset = 1; offset <= activePlayers.length; offset++) {
    const idx = (fromIndex + offset) % activePlayers.length;
    const candidate = activePlayers[idx];
    if (!finishedOrder.includes(candidate)) {
      return candidate;
    }
  }
  return activePlayers[fromIndex];
}

function checkVictory(activeColor, isTeam = currentConfig.format.includes('v')) {
  const roster = getActiveRoster();
  const activeCfg = roster.find(p => p.color === activeColor);
  if (!activeCfg) return false;

  // --- Team Mode: First team to get all members' tokens home wins ---
  if (isTeam) {
    const teamMembers = roster.filter(p => p.team === activeCfg.team && activePlayers.includes(p.color));
    const teamWon = teamMembers.every(m => tokens[m.color] && tokens[m.color].every(t => t.stepCount === 56));
    if (!teamWon) return false;

    sounds.win();
    isMatchActive = false;
    const winnerModal = document.getElementById('winnerModal');
    const winnerText = document.getElementById('winnerText');
    const winnerBadge = document.getElementById('winnerBadge');

    winnerText.textContent = `TEAM ${activeCfg.team} VICTORY!`;
    winnerBadge.textContent = teamMembers.map(m => m.name).join(' & ');
    winnerBadge.style.color = 'var(--gold)';

    const losingMembers = roster.filter(p => p.team !== activeCfg.team && activePlayers.includes(p.color));
    renderStandings([
      ...teamMembers.map(m => ({ color: m.color, name: m.name, rankLabel: '🏆 CHAMPION', isFirst: true })),
      ...losingMembers.map(m => ({ color: m.color, name: m.name, rankLabel: '❌ LOST', isLost: true }))
    ]);

    winnerModal.classList.remove('hidden');
    return true;
  }

  // --- Individual Mode (2, 3, or 4 Players) ---
  const playerWon = tokens[activeColor] && tokens[activeColor].every(t => t.stepCount === 56);
  if (!playerWon) return false;

  if (!finishedOrder.includes(activeColor)) {
    finishedOrder.push(activeColor);
    const rankNum = finishedOrder.length;
    applyFinishedPodBadge(activeColor, rankNum);

    const remaining = activePlayers.filter(c => !finishedOrder.includes(c));

    // If more than 1 player is still left (e.g. 1st in 3P/4P, or 2nd in 4P), continue the match!
    if (remaining.length > 1) {
      sounds.win();
      showToast(`${getRankLabel(rankNum)}: ${activeCfg.name.toUpperCase()}!`);
      return false;
    }

    // Match Complete: 1st = Champion, 2nd = 2nd, 3rd = 3rd, Last Remaining = Lost
    sounds.win();
    isMatchActive = false;

    const championColor = finishedOrder[0];
    const championCfg = roster.find(p => p.color === championColor) || activeCfg;

    const standings = finishedOrder.map((c, idx) => {
      const p = roster.find(x => x.color === c);
      return {
        color: c,
        name: p ? p.name : c.toUpperCase(),
        rankLabel: getRankLabel(idx + 1),
        isFirst: idx === 0
      };
    });

    remaining.forEach(c => {
      const p = roster.find(x => x.color === c);
      const statusEl = document.getElementById(`status-${c}`);
      if (statusEl) statusEl.textContent = '❌ LOST';
      standings.push({
        color: c,
        name: p ? p.name : c.toUpperCase(),
        rankLabel: '❌ LOST',
        isLost: true
      });
    });

    const winnerModal = document.getElementById('winnerModal');
    const winnerText = document.getElementById('winnerText');
    const winnerBadge = document.getElementById('winnerBadge');

    winnerText.textContent = `${championCfg.name.toUpperCase()} WINS!`;
    winnerBadge.textContent = `${championColor.toUpperCase()} CHAMPION`;
    winnerBadge.style.color = `var(--${championColor})`;

    renderStandings(standings);
    winnerModal.classList.remove('hidden');
    return true;
  }

  return false;
}

function nextTurn() {
  consecutiveSixes = 0;
  const nextColor = getNextActiveColor(currentTurnIdx);
  currentTurnIdx = activePlayers.indexOf(nextColor);
  startTurn(nextColor);
}

function pickAiMove(color, movable, roll) {
  const finisher = movable.find(t => t.stepCount + roll === 56);
  if (finisher) return finisher;

  for (const t of movable) {
    if (t.stepCount >= 0) {
      const targetStep = t.stepCount + roll;
      if (targetStep <= 50) {
        const targetTile = (START_INDEX[color] + targetStep) % 52;
        if (!SAFE_INDICES.includes(targetTile)) {
          for (const c of activePlayers) {
            if (!isTeammate(color, c)) {
              const victim = tokens[c].find(opp => opp.stepCount >= 0 && (START_INDEX[opp.color] + opp.stepCount) % 52 === targetTile);
              if (victim) return t;
            }
          }
        }
      }
    }
  }

  const basePawn = movable.find(t => t.stepCount === -1);
  if (basePawn && Math.random() < 0.75) return basePawn;

  for (const t of movable) {
    if (t.stepCount >= 0) {
      const targetStep = t.stepCount + roll;
      if (targetStep <= 50 && SAFE_INDICES.includes((START_INDEX[color] + targetStep) % 52)) {
        return t;
      }
    }
  }

  movable.sort((a, b) => b.stepCount - a.stepCount);
  return movable[0];
}

// Clean Token DOM Nesting
function renderAllTokens() {
  document.querySelectorAll('.pawn').forEach(p => p.remove());
  document.querySelectorAll('.cell.has-blockade').forEach(c => c.classList.remove('has-blockade'));

  const cellOccupants = {};

  activePlayers.forEach(c => {
    tokens[c].forEach(tok => {
      let targetEl = null;

      if (tok.stepCount === -1) {
        targetEl = document.getElementById(`slot-${tok.color}-${tok.id}`);
      } else if (tok.stepCount <= 50) {
        const trackIdx = (START_INDEX[tok.color] + tok.stepCount) % 52;
        const coord = TRACK_COORDINATES[trackIdx];
        targetEl = document.querySelector(`.cell[data-r="${coord.r}"][data-c="${coord.c}"]`);
      } else if (tok.stepCount < 56) {
        const runwayIdx = tok.stepCount - 51;
        const coord = HOME_RUNWAYS[tok.color][runwayIdx];
        targetEl = document.querySelector(`.cell[data-r="${coord.r}"][data-c="${coord.c}"]`);
      } else {
        targetEl = document.getElementById(`finish-${tok.color}`);
      }

      if (targetEl) {
        const key = targetEl.id || `${targetEl.dataset.r}-${targetEl.dataset.c}`;
        if (!cellOccupants[key]) cellOccupants[key] = { el: targetEl, items: [], isFinish: tok.stepCount === 56 };
        cellOccupants[key].items.push(tok);
      }
    });
  });

  const blockades = getActiveBlockades();
  Object.keys(blockades).forEach(tileIdx => {
    const coord = TRACK_COORDINATES[tileIdx];
    const cell = document.querySelector(`.cell[data-r="${coord.r}"][data-c="${coord.c}"]`);
    if (cell) cell.classList.add('has-blockade');
  });

  Object.values(cellOccupants).forEach(group => {
    const isMulti = !group.isFinish && group.items.length > 1;
    group.items.forEach((tok, idx) => {
      const pawn = document.createElement('div');
      pawn.id = `pawn-${tok.color}-${tok.id}`;
      pawn.className = `pawn pawn-${tok.color}`;

      if (isMulti) {
        pawn.classList.add(`stacked-${(idx % 4) + 1}`);
      }

      if (!group.isFinish) {
        pawn.onclick = (e) => {
          e.stopPropagation();
          if (isPaused) return;
          if (pawn.classList.contains('can-move') && !isMoving) {
            if (currentConfig.mode === 'online' && tok.color !== myOnlineColor) return;
            moveToken(tok);
          }
        };
      }

      group.el.appendChild(pawn);
    });
  });
}

function clearHighlights() {
  document.querySelectorAll('.pawn').forEach(p => p.classList.remove('can-move'));
}

function showToast(msg) {
  const toast = document.getElementById('eventToast');
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), currentConfig.fastMode ? 1200 : 2000);
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ==========================================================================
// --- 9. HIDAMES ONLINE ENGINE WITH AUTOMATIC RECONNECTION SUPPORT ---
// ==========================================================================

class HidamesOnlineEngine {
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
    let code = 'HD';
    for (let i = 0; i < 4; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  getInviteUrl(code) {
    const base = window.location.origin + window.location.pathname;
    return `${base}?room=${code}`;
  }

  createRoom() {
    const nameInput = document.getElementById('onlineNicknameInput');
    const myName = (nameInput.value.trim()) || 'Host';
    localStorage.setItem('hidames_player_name', myName);

    this.roomCode = this.generateRoomCode();
    this.isHost = true;
    onlineRole = 'host';
    myOnlineColor = hostChosenColor || 'red';

    const peerId = `hidames-ludo-${this.roomCode}`;
    this.peer = new Peer(peerId);

    this.peer.on('open', () => {
      document.getElementById('setupModal').classList.add('hidden');
      document.getElementById('onlineLobbyModal').classList.remove('hidden');

      this.lobbyPlayers = [
        { id: 1, name: myName, color: myOnlineColor, isHost: true, status: 'ready', sessionId: mySessionId }
      ];

      this.updateLobbyUI();
    });

    this.peer.on('connection', (conn) => {
      conn.on('open', () => {
        conn.on('data', (data) => {
          this.handleHostReceivedData(conn, data);
        });
      });

      conn.on('close', () => {
        this.handleGuestDisconnected(conn);
      });
    });

    this.peer.on('error', (err) => {
      if (err.type === 'unavailable-id') {
        alert('Room code collision. Please click Create Room again.');
      } else {
        alert('Connection notice: ' + err.message);
      }
    });
  }

  joinWithCode(customCode = null) {
    const codeInput = document.getElementById('joinRoomCodeInput');
    const code = (customCode || codeInput.value).trim().toUpperCase();

    if (!code || code.length < 4) {
      alert('Please enter a valid room code (e.g. HD82K9)');
      return;
    }

    const nameInput = document.getElementById('onlineNicknameInput');
    const myName = (nameInput.value.trim()) || 'Player ' + Math.floor(100 + Math.random() * 900);
    localStorage.setItem('hidames_player_name', myName);

    this.connectToHost(code, myName);
  }

  connectToHost(code, myName) {
    this.roomCode = code;
    this.isHost = false;
    onlineRole = 'guest';

    this.peer = new Peer();

    this.peer.on('open', () => {
      const hostPeerId = `hidames-ludo-${code}`;
      const conn = this.peer.connect(hostPeerId, { reliable: true });

      conn.on('open', () => {
        this.hostConnection = conn;
        // Send session ID with Join Request to support reconnection
        conn.send({ type: 'JOIN_REQUEST', name: myName, sessionId: mySessionId });

        document.getElementById('setupModal').classList.add('hidden');
        document.getElementById('inviteJoinModal').classList.add('hidden');
      });

      conn.on('data', (data) => {
        this.handleGuestReceivedData(data);
      });

      conn.on('error', () => {
        alert('Could not connect to room ' + code + '. Please check the code.');
      });

      conn.on('close', () => {
        showToast('🔴 Disconnected from room');
      });
    });

    this.peer.on('error', () => {
      alert('Room not found or host has closed the room.');
    });
  }

  // Host handles joins and reconnections
  handleHostReceivedData(conn, data) {
    if (data.type === 'JOIN_REQUEST') {
      // 1. Check if this is an existing / reconnecting player by session ID or name!
      let existingPlayer = this.lobbyPlayers.find(p => p.sessionId === data.sessionId || p.name === data.name);

      if (existingPlayer) {
        // PLAYER RECONNECTED!
        conn._playerColor = existingPlayer.color;
        this.connections = this.connections.filter(c => c._playerColor !== existingPlayer.color);
        this.connections.push(conn);
        existingPlayer.status = 'ready';

        if (isMatchActive) {
          // Reconnect to ongoing match immediately
          conn.send({
            type: 'RECONNECT_MATCH_SYNC',
            color: existingPlayer.color,
            players: currentConfig.players,
            tokens: tokens,
            currentTurnIdx: currentTurnIdx,
            activePlayers: activePlayers,
            finishedOrder: finishedOrder,
            roomCode: this.roomCode
          });
          showToast(`🟢 ${existingPlayer.name} RECONNECTED!`);
        } else {
          // Reconnect in lobby
          conn.send({
            type: 'JOIN_CONFIRMED',
            color: existingPlayer.color,
            players: this.lobbyPlayers,
            capacity: onlineCapacity,
            roomCode: this.roomCode
          });
          this.broadcastLobbyUpdate();
          this.updateLobbyUI();
        }
        return;
      }

      // 2. If new player, verify capacity
      if (this.lobbyPlayers.length >= onlineCapacity || isMatchActive) {
        conn.send({ type: 'ROOM_FULL', message: 'Room is already full or match has started!' });
        conn.close();
        return;
      }

      // 3. Assign color: In 2-player mode, assign Criss-Cross opposite!
      let assignedColor;
      if (onlineCapacity === 2) {
        assignedColor = CRISS_CROSS_PAIRS[myOnlineColor];
      } else {
        const available = ALL_COLORS.filter(c => !this.lobbyPlayers.some(p => p.color === c));
        assignedColor = available[0] || 'green';
      }

      const newPlayer = {
        id: this.lobbyPlayers.length + 1,
        name: data.name,
        color: assignedColor,
        isHost: false,
        status: 'ready',
        peerId: conn.peer,
        sessionId: data.sessionId
      };

      conn._playerColor = assignedColor;
      this.connections.push(conn);
      this.lobbyPlayers.push(newPlayer);

      conn.send({
        type: 'JOIN_CONFIRMED',
        color: assignedColor,
        players: this.lobbyPlayers,
        capacity: onlineCapacity,
        roomCode: this.roomCode
      });

      this.broadcastLobbyUpdate();
      this.updateLobbyUI();
      sounds.unlock();
    } else if (data.type === 'DICE_ROLLED') {
      this.broadcast(data, conn);
      rollDice(data.val);
    } else if (data.type === 'TOKEN_MOVED_SYNC') {
      this.broadcast(data, conn);
      const token = tokens[data.color].find(t => t.id === data.id);
      if (token) moveToken(token, true, data);
    }
  }

  handleGuestDisconnected(conn) {
    const disconnectedPlayer = this.lobbyPlayers.find(p => p.color === conn._playerColor);
    if (disconnectedPlayer) {
      disconnectedPlayer.status = 'disconnected';
      if (!isMatchActive) {
        // If still in lobby, remove
        this.lobbyPlayers = this.lobbyPlayers.filter(p => p.color !== conn._playerColor);
      } else {
        showToast(`⚠️ ${disconnectedPlayer.name} disconnected (can reconnect anytime)`);
      }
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

      currentConfig.mode = 'online';
      currentConfig.format = `${data.players.length}`;
      currentConfig.players = data.players.map((p, idx) => ({
        id: idx + 1,
        color: p.color,
        name: p.name,
        isAi: false,
        team: idx + 1
      }));

      initMatch();
    } else if (data.type === 'RECONNECT_MATCH_SYNC') {
      // Reconnected directly to active live match!
      myOnlineColor = data.color;
      this.roomCode = data.roomCode;
      document.getElementById('onlineLobbyModal').classList.add('hidden');
      document.getElementById('setupModal').classList.add('hidden');
      document.getElementById('onlineRoomPill').classList.remove('hidden');
      document.getElementById('activeRoomCodeDisplay').textContent = this.roomCode;

      currentConfig.mode = 'online';
      currentConfig.format = `${data.players.length}`;
      currentConfig.players = data.players;
      tokens = data.tokens;
      activePlayers = data.activePlayers;
      finishedOrder = data.finishedOrder || [];
      currentTurnIdx = data.currentTurnIdx;
      isMatchActive = true;

      buildBoard();
      renderAllTokens();
      finishedOrder.forEach((c, idx) => applyFinishedPodBadge(c, idx + 1));
      startTurn(activePlayers[currentTurnIdx]);
      showToast('🟢 RECONNECTED TO MATCH!');
      sounds.unlock();
    } else if (data.type === 'DICE_ROLLED') {
      rollDice(data.val);
    } else if (data.type === 'TOKEN_MOVED_SYNC') {
      const token = tokens[data.color].find(t => t.id === data.id);
      if (token) moveToken(token, true, data);
    } else if (data.type === 'ROOM_FULL') {
      alert(data.message || 'Room is full!');
      location.reload();
    } else if (data.type === 'KICKED') {
      alert('You have been removed from the room by the host.');
      location.reload();
    }
  }

  updateLobbyUI() {
    document.getElementById('lobbyRoomCodeVal').textContent = this.roomCode;
    document.getElementById('lobbyCountDisplay').textContent = `${this.lobbyPlayers.length}/${onlineCapacity}`;

    const grid = document.getElementById('lobbySlotsGrid');
    grid.innerHTML = '';

    const colorOrder = ['red', 'green', 'yellow', 'blue'].slice(0, onlineCapacity);

    colorOrder.forEach((color) => {
      const player = this.lobbyPlayers.find(p => p.color === color);
      const slotCard = document.createElement('div');

      if (player) {
        slotCard.className = 'lobby-slot-card occupied';
        slotCard.innerHTML = `
          <div class="slot-left">
            <div class="slot-avatar" style="background: var(--${color})">
              ${player.isHost ? '👑' : '👤'}
            </div>
            <div class="slot-info">
              <span class="slot-name">${player.name} ${player.color === myOnlineColor ? '(You)' : ''}</span>
              <span class="slot-meta" style="color: var(--${color})">
                ${color.toUpperCase()} • ${player.isHost ? '<span class="host-tag">Host</span>' : 'Player'}
              </span>
            </div>
          </div>
          <div class="slot-right">
            <span class="slot-status-pill ${player.status === 'ready' ? 'ready' : 'waiting'}">
              ${player.status === 'ready' ? 'Ready' : 'Disconnected'}
            </span>
            ${(this.isHost && !player.isHost) ? `<button class="slot-kick-btn" onclick="onlineEngine.kickPlayer('${player.color}')" title="Kick Player">✕</button>` : ''}
          </div>
        `;
      } else {
        slotCard.className = 'lobby-slot-card empty';
        slotCard.innerHTML = `
          <div class="slot-left">
            <div class="slot-avatar" style="background: #222; border-color: #444;">⏳</div>
            <div class="slot-info">
              <span class="slot-name" style="color: #666">Empty Slot</span>
              <span class="slot-meta" style="color: #555">${color.toUpperCase()} • Waiting for player...</span>
            </div>
          </div>
          <div class="slot-right">
            <span class="slot-status-pill waiting">Waiting</span>
          </div>
        `;
      }
      grid.appendChild(slotCard);
    });

    const startBtn = document.getElementById('lobbyStartGameBtn');
    const statusHint = document.getElementById('lobbyStatusHint');

    if (this.isHost) {
      startBtn.style.display = 'block';
      if (this.lobbyPlayers.length >= 2) {
        startBtn.disabled = false;
        startBtn.style.opacity = '1';
        statusHint.textContent = 'All set! You can start the match.';
      } else {
        startBtn.disabled = true;
        startBtn.style.opacity = '0.5';
        statusHint.textContent = 'Waiting for friends to join...';
      }
    } else {
      startBtn.style.display = 'none';
      statusHint.textContent = 'Waiting for Host to start the game...';
    }
  }

  broadcastLobbyUpdate() {
    this.broadcast({
      type: 'LOBBY_UPDATE',
      players: this.lobbyPlayers,
      capacity: onlineCapacity
    });
  }

  broadcast(message, excludeConn = null) {
    if (this.isHost) {
      this.connections.forEach(conn => {
        if (conn !== excludeConn && conn.open) {
          conn.send(message);
        }
      });
    } else if (this.hostConnection && this.hostConnection.open) {
      this.hostConnection.send(message);
    }
  }

  hostStartGame() {
    if (!this.isHost || this.lobbyPlayers.length < 2) return;

    this.broadcast({
      type: 'START_MATCH',
      players: this.lobbyPlayers
    });

    document.getElementById('onlineLobbyModal').classList.add('hidden');
    document.getElementById('onlineRoomPill').classList.remove('hidden');
    document.getElementById('activeRoomCodeDisplay').textContent = this.roomCode;

    currentConfig.mode = 'online';
    currentConfig.format = `${this.lobbyPlayers.length}`;
    currentConfig.players = this.lobbyPlayers.map((p, idx) => ({
      id: idx + 1,
      color: p.color,
      name: p.name,
      isAi: false,
      team: idx + 1
    }));

    initMatch();
  }

  kickPlayer(color) {
    const conn = this.connections.find(c => c._playerColor === color);
    if (conn) {
      conn.send({ type: 'KICKED' });
      conn.close();
      this.handleGuestDisconnected(conn);
    }
  }

  leaveRoom() {
    isMatchActive = false;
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
    const url = this.getInviteUrl(this.roomCode);
    navigator.clipboard.writeText(url);
    showToast('🔗 INVITATION LINK COPIED!');
  }

  shareWhatsApp() {
    if (!this.roomCode) return;
    const url = this.getInviteUrl(this.roomCode);
    const msg = `Hey! Join my HIDAMES Ludo game.\n\nRoom Code: ${this.roomCode}\n\nClick the link to join:\n${url}\n\nLet's play together!`;
    const encoded = encodeURIComponent(msg);
    window.open(`https://api.whatsapp.com/send?text=${encoded}`, '_blank');
  }

  checkUrlParams() {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) {
      const code = roomParam.trim().toUpperCase();
      document.getElementById('inviteDetectedCode').textContent = code;
      const savedName = localStorage.getItem('hidames_player_name') || 'Guest ' + Math.floor(100 + Math.random() * 900);
      document.getElementById('inviteNameInput').value = savedName;

      document.getElementById('inviteJoinModal').classList.remove('hidden');
      document.getElementById('setupModal').classList.add('hidden');
    }
  }

  confirmInviteJoin() {
    const code = document.getElementById('inviteDetectedCode').textContent;
    const nameInput = document.getElementById('inviteNameInput');
    const myName = (nameInput.value.trim()) || 'Guest';
    localStorage.setItem('hidames_player_name', myName);

    this.connectToHost(code, myName);
  }
}

const onlineEngine = new HidamesOnlineEngine();

// --- 10. Startup & Click Listeners ---
document.addEventListener('DOMContentLoaded', () => {
  // Sync default format with active HTML chip (2 Players Criss-Cross)
  setMatchFormat('2');

  ALL_COLORS.forEach(c => {
    const box = document.getElementById(`dice-${c}`);
    if (box) {
      box.onclick = () => {
        if (isPaused) return;
        if (activePlayers[currentTurnIdx] === c && !finishedOrder.includes(c)) {
          if (currentConfig.mode === 'online' && c !== myOnlineColor) {
            showToast("Wait for your turn!");
            return;
          }

          const playerCfg = getActiveRoster().find(p => p.color === c);
          if (!playerCfg || !playerCfg.isAi) {
            rollDice();
          }
        }
      };
    }
  });

  const pauseBtn = document.getElementById('pauseToggleBtn');
  if (pauseBtn) pauseBtn.onclick = togglePauseGame;

  const exitGamesBtn = document.getElementById('exitGamesBtn');
  if (exitGamesBtn) {
    exitGamesBtn.onclick = (e) => {
      if (isMatchActive) {
        e.preventDefault();
        openExitConfirmModal();
      }
    };
  }

  const sndBtn = document.getElementById('soundToggleBtn');
  if (sndBtn) {
    sndBtn.onclick = () => {
      sounds.enabled = !sounds.enabled;
      sndBtn.textContent = sounds.enabled ? '🔊' : '🔇';
      bgmController.syncMute();
    };
  }

  const fastBtn = document.getElementById('fastModeToggle');
  if (fastBtn) {
    fastBtn.onclick = () => {
      currentConfig.fastMode = !currentConfig.fastMode;
      fastBtn.classList.toggle('active', currentConfig.fastMode);
      fastBtn.textContent = currentConfig.fastMode ? '⚡ FAST: ON' : '⚡ FAST';
    };
  }

  const rstBtn = document.getElementById('restartBtn');
  if (rstBtn) rstBtn.onclick = openSetupModal;

  const rulesBtn = document.getElementById('rulesBtn');
  if (rulesBtn) {
    rulesBtn.onclick = () => {
      if (isMatchActive) {
        isPaused = true;
        updatePauseBtnUI();
      }
      document.getElementById('rulesModal').classList.remove('hidden');
    };
  }

  const copyHeaderBtn = document.getElementById('copyRoomCodeBtn');
  if (copyHeaderBtn) {
    copyHeaderBtn.onclick = () => {
      if (onlineEngine.roomCode) onlineEngine.copyInviteLink();
    };
  }

  onlineEngine.checkUrlParams();

  // Browser autoplay fallback: ensure BGM starts on first tap if match is active
  document.addEventListener('click', () => {
    const el = bgmController.getEl();
    if (el && el.paused && isMatchActive && !isPaused && sounds.enabled) {
      bgmController.play();
    }
  });
});
