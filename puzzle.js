/* ==========================================================================
   HIDAMES INFINITE PUZZLE STUDIO - ENGINE
   Features:
   - Infinite Seeded Procedural Art Generator (8 distinct artistic themes!)
   - Over 4 Billion Unique Seeds (zero broken links, works 100% offline)
   - Upload Your Own Photo support (center square-cropped cleanly)
   - 3 Difficulty Levels: Easy (3x3), Medium (4x4), Hard (5x5)
   - 2 Play Styles: Swap/Drag (pointer-based for mouse & touch) & Slide (100% solvable)
   - Zero-Lag Tile Caching (slices artwork once per puzzle, 60 FPS swaps)
   - Live Timer, Moves, Progress Bar, Best Record persistence (localStorage)
   - Peek Reference Image, Tile Numbers Toggle, Pause/Resume, Web Audio SFX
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

  tone(freq, type, duration, delay = 0, vol = 0.08) {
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

  select() { this.tone(460, 'sine', 0.06, 0, 0.07); }
  swap() { this.tone(360, 'triangle', 0.08, 0, 0.08); }
  lock() {
    this.tone(587.33, 'triangle', 0.08, 0, 0.09);
    this.tone(880, 'triangle', 0.14, 60, 0.09);
  }
  win() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      this.tone(f, 'triangle', 0.28, i * 105, 0.14);
    });
  }
}

const sounds = new SoundManager();

// --- Deterministic Fast PRNG (Mulberry32) ---
function createRng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rngRange(rng, min, max) {
  return min + rng() * (max - min);
}

function rngPick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

// --- Rich Procedural Art Engine + Semantic Word Similarity Matcher ---
const THEMES = ['mountains', 'cosmic', 'ocean', 'city', 'mandala', 'desert', 'mosaic', 'meadow', 'forest', 'animals'];
const THEME_NAMES = {
  random: 'Random',
  mountains: 'Alpine Peaks',
  cosmic: 'Cosmic Galaxy',
  ocean: 'Ocean Horizon',
  city: 'City Skyline',
  mandala: 'Sacred Mandala',
  desert: 'Golden Dunes',
  mosaic: 'Stained Mosaic',
  meadow: 'Sunlit Meadow',
  forest: 'Enchanted Forest',
  animals: 'Wildlife & Animals',
  custom: 'Custom Photo'
};

// Curated Lorem Picsum photo IDs grouped by theme (real photos matching searched themes)
const PICSUM_THEME_IDS = {
  mountains: [10, 11, 29, 43, 57, 79, 84, 116, 177, 256, 304, 338, 405, 513, 628],
  cosmic:    [903, 984, 1002, 1022, 1042, 1044, 1057, 1076, 866, 940],
  ocean:     [12, 14, 16, 47, 71, 101, 110, 128, 143, 184, 211, 241, 376, 456],
  city:      [42, 60, 88, 103, 122, 164, 188, 221, 249, 274, 319, 366, 433],
  forest:    [15, 19, 28, 54, 70, 89, 107, 137, 167, 193, 257, 308, 419],
  desert:    [20, 48, 82, 141, 189, 216, 265, 326, 395, 449],
  meadow:    [25, 36, 65, 96, 106, 152, 175, 225, 292, 360, 416],
  animals:   [40, 169, 200, 219, 237, 433, 582, 593, 659, 718, 783, 837, 1020, 1024, 1062, 1074],
  mandala:   [119, 180, 250, 315, 399, 445, 526, 619],
  mosaic:    [75, 133, 204, 277, 342, 411, 502, 599]
};

// Synonym / Similar-Word Dictionary for Smart Theme Search
const THEME_SYNONYMS = {
  mountains: ['mountain', 'mountains', 'peak', 'peaks', 'hill', 'hills', 'alps', 'alpine', 'snow', 'summit', 'rock', 'cliff', 'everest', 'himalaya', 'volcano', 'valley', 'hiking'],
  cosmic:    ['cosmic', 'space', 'galaxy', 'star', 'stars', 'universe', 'planet', 'planets', 'moon', 'nebula', 'astronaut', 'rocket', 'night', 'sky', 'aurora', 'cosmos', 'milky'],
  ocean:     ['ocean', 'sea', 'beach', 'wave', 'waves', 'water', 'island', 'boat', 'ship', 'coast', 'sunset', 'lake', 'river', 'surf', 'marine', 'coral', 'harbor'],
  city:      ['city', 'urban', 'skyline', 'building', 'buildings', 'tower', 'street', 'road', 'neon', 'cyberpunk', 'bridge', 'metro', 'town', 'car', 'cars', 'traffic', 'architecture'],
  forest:    ['forest', 'tree', 'trees', 'woods', 'jungle', 'woodland', 'pine', 'leaf', 'leaves', 'autumn', 'fall', 'nature', 'rainforest', 'green', 'bamboo', 'park'],
  desert:    ['desert', 'sand', 'dune', 'dunes', 'sahara', 'cactus', 'pyramid', 'camel', 'arid', 'canyon', 'golden', 'dry', 'egypt'],
  meadow:    ['meadow', 'flower', 'flowers', 'garden', 'spring', 'grass', 'field', 'sunlight', 'butterfly', 'rose', 'tulip', 'bloom', 'floral', 'sunrise'],
  animals:   ['animal', 'animals', 'wildlife', 'dog', 'dogs', 'puppy', 'cat', 'cats', 'kitten', 'lion', 'tiger', 'wolf', 'bird', 'birds', 'horse', 'bear', 'elephant', 'fox', 'pet'],
  mandala:   ['mandala', 'sacred', 'spiritual', 'lotus', 'zen', 'meditation', 'chakra', 'ornate', 'symmetry', 'gold'],
  mosaic:    ['mosaic', 'stained', 'glass', 'abstract', 'geometric', 'pattern', 'crystal', 'art', 'colorful', 'prism', 'polygon']
};

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

// Identifies exact, synonym, substring, or typo-similar words to pick the closest theme
function matchThemeFromQuery(rawQuery) {
  const q = (rawQuery || '').trim().toLowerCase();
  if (!q || q === 'random' || q === 'any' || q === 'all') {
    return { theme: 'random', label: 'Random' };
  }

  const words = q.split(/[\s,._-]+/).filter(Boolean);
  let bestTheme = null;
  let bestScore = 0;

  Object.entries(THEME_SYNONYMS).forEach(([theme, keywords]) => {
    let score = 0;
    words.forEach(w => {
      if (keywords.includes(w)) {
        score += 10;
      } else {
        keywords.forEach(kw => {
          if (kw.includes(w) && w.length >= 3) {
            score += 6;
          } else if (w.length >= 4 && Math.abs(w.length - kw.length) <= 2) {
            const dist = levenshtein(w, kw);
            if (dist === 1) score += 7;
            else if (dist === 2 && w.length >= 5) score += 4;
          }
        });
      }
    });
    if (score > bestScore) {
      bestScore = score;
      bestTheme = theme;
    }
  });

  if (bestTheme) {
    return { theme: bestTheme, label: THEME_NAMES[bestTheme] };
  }
  return { theme: 'random', label: `Custom ("${rawQuery.trim()}")` };
}

function hashPromptToSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) ^ Math.floor(Math.random() * 99999);
}

function generateProceduralCanvas(seed, requestedTheme = 'random', promptText = '') {
  const size = 600;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);

  let theme = requestedTheme === 'random' ? rngPick(rng, THEMES) : requestedTheme;

  // Map extra themes (forest, animals) onto rich procedural scenes for offline/AI generation
  if (theme === 'forest') {
    drawMeadow(ctx, size, rng);
  } else if (theme === 'animals') {
    drawDesert(ctx, size, rng);
  } else if (theme === 'mountains') {
    drawMountains(ctx, size, rng);
  } else if (theme === 'cosmic') {
    drawCosmic(ctx, size, rng);
  } else if (theme === 'ocean') {
    drawOcean(ctx, size, rng);
  } else if (theme === 'city') {
    drawCity(ctx, size, rng);
  } else if (theme === 'mandala') {
    drawMandala(ctx, size, rng);
  } else if (theme === 'desert') {
    drawDesert(ctx, size, rng);
  } else if (theme === 'mosaic') {
    drawMosaic(ctx, size, rng);
  } else {
    drawMeadow(ctx, size, rng);
  }

  // Hidames AI Prompt Mood Layer (applies lighting/atmosphere from prompt words)
  const lower = (promptText || '').toLowerCase();
  if (lower.includes('night') || lower.includes('dark') || lower.includes('moon')) {
    ctx.fillStyle = 'rgba(8, 12, 36, 0.32)';
    ctx.fillRect(0, 0, size, size);
    drawStars(ctx, size, rng, 75, size * 0.5);
  } else if (lower.includes('gold') || lower.includes('sunset') || lower.includes('warm') || lower.includes('fire')) {
    const g = ctx.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, 'rgba(255, 190, 80, 0.22)');
    g.addColorStop(1, 'rgba(220, 70, 30, 0.16)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  } else if (lower.includes('neon') || lower.includes('cyber')) {
    const g = ctx.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, 'rgba(255, 0, 150, 0.18)');
    g.addColorStop(1, 'rgba(0, 225, 255, 0.18)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  // Subtle warm vignette for cohesive depth & easier edge recognition
  const vig = ctx.createRadialGradient(size / 2, size / 2, size * 0.36, size / 2, size / 2, size * 0.74);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, size, size);

  return { canvas, theme };
}

function drawSky(ctx, s, colors) {
  const g = ctx.createLinearGradient(0, 0, 0, s);
  colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
}

function drawStars(ctx, s, rng, count, maxY) {
  for (let i = 0; i < count; i++) {
    const x = rng() * s;
    const y = rng() * maxY;
    const r = rngRange(rng, 0.8, 2.5);
    ctx.fillStyle = `rgba(255,255,240,${rngRange(rng, 0.4, 1).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawClouds(ctx, s, rng, count, color, maxY) {
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const cx = rng() * s;
    const cy = rngRange(rng, 45, maxY);
    const w = rngRange(rng, 55, 110);
    const blobs = 3 + Math.floor(rng() * 3);
    for (let b = 0; b < blobs; b++) {
      ctx.beginPath();
      ctx.arc(cx + (b - blobs / 2) * (w * 0.25), cy + rngRange(rng, -8, 8), rngRange(rng, 16, 30), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawMountains(ctx, s, rng) {
  const palettes = [
    { sky: ['#1a1033', '#6b2d5c', '#e66c5c', '#ffd07b'], layers: ['#5e3a58', '#3c2946', '#1f1c33'], snow: '#fff2e6', sun: '#ffe8a3' },
    { sky: ['#0a2540', '#1f5f8b', '#56b4d3', '#dbe9f4'], layers: ['#497896', '#2b526d', '#163246'], snow: '#ffffff', sun: '#fff9d6' },
    { sky: ['#0f2027', '#2c5364', '#4ecdc4', '#f7fff7'], layers: ['#3b6978', '#204051', '#122633'], snow: '#e8faf8', sun: '#fff1b8' },
    { sky: ['#2e112d', '#8e244d', '#f07167', '#fed9b7'], layers: ['#70334f', '#47223e', '#261428'], snow: '#ffece1', sun: '#ffefc2' }
  ];
  const p = rngPick(rng, palettes);
  drawSky(ctx, s, p.sky);
  if (rng() > 0.3) drawStars(ctx, s, rng, 55, s * 0.42);

  // Sun / Moon
  const sunX = rngRange(rng, s * 0.2, s * 0.8);
  const sunY = rngRange(rng, s * 0.2, s * 0.42);
  const sunR = rngRange(rng, 38, 62);
  const halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.4, sunX, sunY, sunR * 2.8);
  halo.addColorStop(0, p.sun);
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR * 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = p.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
  ctx.fill();

  drawClouds(ctx, s, rng, 4, 'rgba(255,255,255,0.28)', s * 0.44);

  // Mountain Ranges
  const horizon = s * 0.72;
  p.layers.forEach((col, li) => {
    const peaks = [];
    const count = 4 + Math.floor(rng() * 3);
    const base = horizon - (p.layers.length - 1 - li) * 32;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    for (let i = 0; i <= count; i++) {
      const px = (i / count) * s;
      const py = base - rngRange(rng, 55, 190 - li * 30);
      peaks.push({ x: px, y: py });
      ctx.lineTo(px, py);
    }
    ctx.lineTo(s, horizon);
    ctx.closePath();
    ctx.fill();

    // Snow caps
    if (li < 2) {
      ctx.fillStyle = p.snow;
      ctx.globalAlpha = 0.75 - li * 0.2;
      peaks.forEach((pt, idx) => {
        if (idx === 0 || idx === peaks.length - 1) return;
        const left = peaks[idx - 1];
        const right = peaks[idx + 1];
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(pt.x + (left.x - pt.x) * 0.3, pt.y + (left.y - pt.y) * 0.3);
        ctx.lineTo(pt.x - 10, pt.y + 34);
        ctx.lineTo(pt.x + 12, pt.y + 28);
        ctx.lineTo(pt.x + (right.x - pt.x) * 0.3, pt.y + (right.y - pt.y) * 0.3);
        ctx.closePath();
        ctx.fill();
      });
      ctx.globalAlpha = 1;
    }
  });

  // Reflective Lake
  const lake = ctx.createLinearGradient(0, horizon, 0, s);
  lake.addColorStop(0, p.sky[2]);
  lake.addColorStop(1, p.layers[2]);
  ctx.fillStyle = lake;
  ctx.fillRect(0, horizon, s, s - horizon);

  // Shimmer lines under sun
  ctx.fillStyle = p.sun;
  for (let i = 0; i < 16; i++) {
    ctx.globalAlpha = rngRange(rng, 0.25, 0.7);
    const y = horizon + 8 + i * 10;
    const w = rngRange(rng, 25, 110) * (1 - i * 0.03);
    ctx.fillRect(sunX - w / 2 + rngRange(rng, -20, 20), y, w, 3);
  }
  ctx.globalAlpha = 1;

  // Pine silhouettes foreground
  ctx.fillStyle = '#0d0f18';
  for (let x = 10; x < s; x += rngRange(rng, 22, 42)) {
    const h = rngRange(rng, 45, 95);
    ctx.beginPath();
    ctx.moveTo(x, horizon + 12);
    ctx.lineTo(x + 12, horizon + 12 - h);
    ctx.lineTo(x + 24, horizon + 12);
    ctx.closePath();
    ctx.fill();
  }
}

function drawCosmic(ctx, s, rng) {
  const bgs = [
    ['#050412', '#170e38', '#0a1d3d'],
    ['#090314', '#2d1140', '#0b1026'],
    ['#020c14', '#0b2c3d', '#1c103b']
  ];
  drawSky(ctx, s, rngPick(rng, bgs));

  // Nebula clouds
  const nebCols = ['#ff5f9e', '#6f42c1', '#00d4ff', '#ffd166', '#43aa8b', '#e63946'];
  for (let i = 0; i < 7; i++) {
    const cx = rng() * s;
    const cy = rng() * s;
    const r = rngRange(rng, 110, 240);
    const col = rngPick(rng, nebCols);
    const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, r);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = rngRange(rng, 0.16, 0.34);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  drawStars(ctx, s, rng, 170, s);

  // Main ringed planet
  const px = rngRange(rng, 180, 420);
  const py = rngRange(rng, 190, 410);
  const pr = rngRange(rng, 68, 105);
  const pCols = rngPick(rng, [
    ['#f7b267', '#f4845f', '#6b2d5c'],
    ['#48cae4', '#0077b6', '#03045e'],
    ['#d5ad65', '#9c6644', '#3d251e'],
    ['#b5179e', '#7209b7', '#240046']
  ]);

  // Back ring
  const ringTilt = rngRange(rng, -0.45, 0.45);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(ringTilt);
  ctx.strokeStyle = 'rgba(245, 222, 170, 0.6)';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.ellipse(0, 0, pr * 1.9, pr * 0.44, 0, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Planet body
  const pg = ctx.createRadialGradient(px - pr * 0.35, py - pr * 0.35, pr * 0.12, px, py, pr);
  pg.addColorStop(0, pCols[0]);
  pg.addColorStop(0.6, pCols[1]);
  pg.addColorStop(1, pCols[2]);
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.arc(px, py, pr, 0, Math.PI * 2);
  ctx.fill();

  // Front ring
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(ringTilt);
  ctx.strokeStyle = 'rgba(245, 222, 170, 0.85)';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.ellipse(0, 0, pr * 1.9, pr * 0.44, 0, 0, Math.PI);
  ctx.stroke();
  ctx.restore();

  // Smaller moons
  for (let m = 0; m < 2; m++) {
    const mx = rngRange(rng, 70, s - 70);
    const my = rngRange(rng, 70, s - 70);
    if (Math.hypot(mx - px, my - py) < pr * 1.6) continue;
    const mr = rngRange(rng, 20, 38);
    const mg = ctx.createRadialGradient(mx - 8, my - 8, 3, mx, my, mr);
    mg.addColorStop(0, '#fff4d4');
    mg.addColorStop(1, rngPick(rng, ['#5c6b73', '#9d4edd', '#f28482']));
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Shooting star
  const sx = rngRange(rng, 80, s - 160);
  const sy = rngRange(rng, 50, 220);
  const sg = ctx.createLinearGradient(sx, sy, sx + 120, sy + 55);
  sg.addColorStop(0, 'rgba(255,255,255,0.95)');
  sg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.strokeStyle = sg;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx + 120, sy + 55);
  ctx.stroke();
}

function drawOcean(ctx, s, rng) {
  const palettes = [
    { sky: ['#1d3557', '#457b9d', '#f4a261', '#ffd166'], sea: ['#1d3557', '#0b4f6c', '#062c43'], sun: '#fff2b2' },
    { sky: ['#0077b6', '#00b4d8', '#90e0ef', '#caf0f8'], sea: ['#023e8a', '#0077b6', '#0096c7'], sun: '#fff6cc' },
    { sky: ['#3c1642', '#9d2c5a', '#f3722c', '#f9c74f'], sea: ['#2b193d', '#144552', '#0b2538'], sun: '#ffe9a6' }
  ];
  const p = rngPick(rng, palettes);
  const horizon = s * 0.56;
  drawSky(ctx, s, p.sky);

  const sunX = rngRange(rng, 140, 460);
  const sunY = horizon - rngRange(rng, 50, 125);
  ctx.fillStyle = p.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, rngRange(rng, 44, 62), 0, Math.PI * 2);
  ctx.fill();

  drawClouds(ctx, s, rng, 4, 'rgba(255,255,255,0.34)', horizon - 70);

  // Distant island
  const ix = rngRange(rng, 90, 420);
  ctx.fillStyle = '#263a45';
  ctx.beginPath();
  ctx.ellipse(ix, horizon + 6, rngRange(rng, 65, 115), rngRange(rng, 22, 36), 0, Math.PI, Math.PI * 2);
  ctx.fill();

  // Ocean gradient & layered waves
  const og = ctx.createLinearGradient(0, horizon, 0, s);
  og.addColorStop(0, p.sea[0]);
  og.addColorStop(0.5, p.sea[1]);
  og.addColorStop(1, p.sea[2]);
  ctx.fillStyle = og;
  ctx.fillRect(0, horizon, s, s - horizon);

  for (let w = 0; w < 6; w++) {
    const wy = horizon + 26 + w * 42;
    ctx.strokeStyle = `rgba(255,255,255,${0.25 + w * 0.06})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let x = 0; x <= s; x += 20) {
      const y = wy + Math.sin(x * 0.03 + w * 1.4) * 8;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Sailboat
  const bx = rngRange(rng, 180, 420);
  const by = horizon + rngRange(rng, 60, 120);
  ctx.fillStyle = '#fff9f0';
  ctx.beginPath();
  ctx.moveTo(bx, by - 95);
  ctx.lineTo(bx + 52, by - 12);
  ctx.lineTo(bx, by - 12);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#e53935';
  ctx.beginPath();
  ctx.moveTo(bx - 6, by - 82);
  ctx.lineTo(bx - 42, by - 12);
  ctx.lineTo(bx - 6, by - 12);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#5c3a21';
  ctx.beginPath();
  ctx.moveTo(bx - 56, by - 8);
  ctx.lineTo(bx + 62, by - 8);
  ctx.lineTo(bx + 42, by + 18);
  ctx.lineTo(bx - 38, by + 18);
  ctx.closePath();
  ctx.fill();

  // Seagulls
  ctx.strokeStyle = 'rgba(20,20,30,0.65)';
  ctx.lineWidth = 2.5;
  for (let b = 0; b < 4; b++) {
    const gx = rngRange(rng, 60, s - 60);
    const gy = rngRange(rng, 70, horizon - 110);
    ctx.beginPath();
    ctx.arc(gx - 8, gy, 8, Math.PI, Math.PI * 1.9);
    ctx.arc(gx + 8, gy, 8, Math.PI * 1.1, Math.PI * 2);
    ctx.stroke();
  }
}

function drawCity(ctx, s, rng) {
  const skySets = [
    ['#0b132b', '#1c2541', '#3a506b', '#d5ad65'],
    ['#140b24', '#311b59', '#b5179e', '#f72585'],
    ['#081421', '#1b3b5a', '#2ec4b6', '#cbf3f0']
  ];
  drawSky(ctx, s, rngPick(rng, skySets));
  drawStars(ctx, s, rng, 70, s * 0.45);

  const moonX = rngRange(rng, 90, 510);
  const moonY = rngRange(rng, 75, 190);
  ctx.fillStyle = '#fff5d6';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 42, 0, Math.PI * 2);
  ctx.fill();

  const horizon = s * 0.78;
  // Back layer buildings
  for (let x = 0; x < s; ) {
    const w = rngRange(rng, 40, 82);
    const h = rngRange(rng, 140, 310);
    ctx.fillStyle = '#1b1d30';
    ctx.fillRect(x, horizon - h, w, h);
    x += w + rngRange(rng, 2, 10);
  }

  // Foreground buildings with lit windows
  for (let x = -10; x < s; ) {
    const w = rngRange(rng, 48, 92);
    const h = rngRange(rng, 110, 260);
    ctx.fillStyle = rngPick(rng, ['#0e101c', '#131625', '#0b0c14']);
    ctx.fillRect(x, horizon - h, w, h);

    // Windows
    const cols = Math.floor((w - 14) / 14);
    const rows = Math.floor((h - 18) / 18);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (rng() > 0.48) {
          ctx.fillStyle = rngPick(rng, ['#ffd166', '#ffe599', '#72efdd', '#ff9f1c']);
          ctx.fillRect(x + 9 + c * 14, horizon - h + 12 + r * 18, 7, 10);
        }
      }
    }
    x += w + rngRange(rng, 4, 14);
  }

  // River reflection
  const wg = ctx.createLinearGradient(0, horizon, 0, s);
  wg.addColorStop(0, '#0a0e1a');
  wg.addColorStop(1, '#1d2b44');
  ctx.fillStyle = wg;
  ctx.fillRect(0, horizon, s, s - horizon);

  for (let i = 0; i < 45; i++) {
    ctx.fillStyle = rngPick(rng, ['rgba(255,209,102,0.45)', 'rgba(114,239,221,0.35)', 'rgba(255,159,28,0.4)']);
    ctx.fillRect(rng() * s, horizon + 6 + rng() * (s - horizon - 12), rngRange(rng, 14, 52), 3);
  }
}

function drawMandala(ctx, s, rng) {
  const bg = rngPick(rng, ['#12101a', '#1b1124', '#0e1d26', '#1f1512']);
  const palettes = [
    ['#d5ad65', '#f4d35e', '#ee964b', '#f95738', '#4ecdc4'],
    ['#48cae4', '#00b4d8', '#ffd166', '#f72585', '#7209b7'],
    ['#e9c46a', '#f4a261', '#e76f51', '#2a9d8f', '#ffffff'],
    ['#ff99c8', '#fcf6bd', '#d0f4de', '#a9def9', '#e4c1f9']
  ];
  const pal = rngPick(rng, palettes);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, s, s);

  const cx = s / 2;
  const cy = s / 2;
  const rings = 5;

  for (let r = rings; r >= 1; r--) {
    const radius = 50 + r * 52;
    const petals = 8 + r * 4;
    const color = pal[(r + Math.floor(rng() * pal.length)) % pal.length];
    const strokeCol = pal[(r + 1) % pal.length];

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rng() * Math.PI);

    for (let i = 0; i < petals; i++) {
      ctx.save();
      ctx.rotate((i / petals) * Math.PI * 2);
      ctx.fillStyle = color;
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -radius * 0.45);
      ctx.quadraticCurveTo(radius * 0.24, -radius * 0.78, 0, -radius);
      ctx.quadraticCurveTo(-radius * 0.24, -radius * 0.78, 0, -radius * 0.45);
      ctx.fill();
      ctx.stroke();

      // Inner dot
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(0, -radius * 0.72, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.48, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Center jewel
  const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, 44);
  cg.addColorStop(0, '#fff');
  cg.addColorStop(0.5, pal[0]);
  cg.addColorStop(1, pal[2]);
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.fill();
}

function drawDesert(ctx, s, rng) {
  const skyPal = rngPick(rng, [
    ['#2b1e3e', '#9b4f58', '#f08a5d', '#ffe0a3'],
    ['#1d3557', '#e07a5f', '#f2cc8f', '#fff3c4']
  ]);
  drawSky(ctx, s, skyPal);

  const sunX = rngRange(rng, 140, 460);
  const sunY = rngRange(rng, 110, 210);
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 54, 0, Math.PI * 2);
  ctx.fill();

  // Pyramids
  const pyBase = s * 0.62;
  const px1 = rngRange(rng, 120, 260);
  ctx.fillStyle = '#b07a3b';
  ctx.beginPath();
  ctx.moveTo(px1, pyBase - 125);
  ctx.lineTo(px1 - 125, pyBase);
  ctx.lineTo(px1 + 125, pyBase);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#d9a45b';
  ctx.beginPath();
  ctx.moveTo(px1, pyBase - 125);
  ctx.lineTo(px1 - 125, pyBase);
  ctx.lineTo(px1 + 12, pyBase);
  ctx.closePath();
  ctx.fill();

  // Layered dunes
  const duneCols = ['#d59b52', '#c17f3a', '#9c5d26', '#6b3b18'];
  duneCols.forEach((col, i) => {
    const base = s * 0.56 + i * 68;
    const peak = rngRange(rng, -55, 45);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, base);
    ctx.bezierCurveTo(s * 0.3, base + peak, s * 0.7, base - peak, s, base + rngRange(rng, -25, 25));
    ctx.lineTo(s, s);
    ctx.lineTo(0, s);
    ctx.closePath();
    ctx.fill();
  });

  // Palm silhouette
  const tx = rngRange(rng, 420, 520);
  const ty = s * 0.85;
  ctx.strokeStyle = '#1e120a';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.quadraticCurveTo(tx - 18, ty - 85, tx - 6, ty - 160);
  ctx.stroke();

  ctx.strokeStyle = '#1e120a';
  ctx.lineWidth = 7;
  [-1.2, -0.5, 0.2, 0.8, 1.4].forEach(a => {
    ctx.beginPath();
    ctx.moveTo(tx - 6, ty - 160);
    ctx.quadraticCurveTo(tx - 6 + Math.sin(a) * 45, ty - 185, tx - 6 + Math.sin(a) * 78, ty - 135);
    ctx.stroke();
  });
}

function drawMosaic(ctx, s, rng) {
  const pal = rngPick(rng, [
    ['#d5ad65', '#1d3557', '#e63946', '#457b9d', '#f1faee', '#2a9d8f'],
    ['#7209b7', '#3a0ca3', '#4361ee', '#4cc9f0', '#f72585', '#ffd166'],
    ['#264653', '#2a9d8f', '#e9c46a', '#f4a261', '#e76f51', '#fefae0']
  ]);

  const cells = 7;
  const step = s / cells;
  const pts = [];
  for (let r = 0; r <= cells; r++) {
    pts[r] = [];
    for (let c = 0; c <= cells; c++) {
      const jitterX = (c === 0 || c === cells) ? 0 : rngRange(rng, -step * 0.34, step * 0.34);
      const jitterY = (r === 0 || r === cells) ? 0 : rngRange(rng, -step * 0.34, step * 0.34);
      pts[r][c] = { x: c * step + jitterX, y: r * step + jitterY };
    }
  }

  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const p1 = pts[r][c];
      const p2 = pts[r][c + 1];
      const p3 = pts[r + 1][c + 1];
      const p4 = pts[r + 1][c];
      const splitDiag = rng() > 0.5;
      const tris = splitDiag ? [[p1, p2, p3], [p1, p3, p4]] : [[p1, p2, p4], [p2, p3, p4]];

      tris.forEach(tri => {
        ctx.fillStyle = rngPick(rng, pal);
        ctx.strokeStyle = '#111116';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(tri[0].x, tri[0].y);
        ctx.lineTo(tri[1].x, tri[1].y);
        ctx.lineTo(tri[2].x, tri[2].y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });
    }
  }
}

function drawMeadow(ctx, s, rng) {
  drawSky(ctx, s, rngPick(rng, [
    ['#3a86ff', '#8ecae6', '#e0f7fa'],
    ['#ff9f1c', '#ffbf69', '#cbf3f0']
  ]));
  ctx.fillStyle = '#fff5b7';
  ctx.beginPath();
  ctx.arc(rngRange(rng, 90, 510), rngRange(rng, 85, 165), 48, 0, Math.PI * 2);
  ctx.fill();
  drawClouds(ctx, s, rng, 5, 'rgba(255,255,255,0.78)', 220);

  const hills = ['#70e000', '#38b000', '#008000', '#006400'];
  hills.forEach((col, i) => {
    const base = 310 + i * 72;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, base);
    ctx.quadraticCurveTo(s * rngRange(rng, 0.25, 0.75), base - rngRange(rng, 40, 100), s, base + rngRange(rng, -20, 20));
    ctx.lineTo(s, s);
    ctx.lineTo(0, s);
    ctx.closePath();
    ctx.fill();
  });

  // Stylized trees
  for (let i = 0; i < 4; i++) {
    const tx = rngRange(rng, 60, s - 60);
    const ty = rngRange(rng, 380, 500);
    ctx.fillStyle = '#5c3a21';
    ctx.fillRect(tx - 6, ty - 40, 12, 46);
    ctx.fillStyle = rngPick(rng, ['#2b9348', '#55a630', '#ff6b6b', '#ffbe0b']);
    ctx.beginPath();
    ctx.arc(tx, ty - 56, 30, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wildflowers
  const fCols = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#ffffff', '#ff99c8'];
  for (let f = 0; f < 34; f++) {
    const fx = rng() * s;
    const fy = rngRange(rng, 420, s - 20);
    ctx.fillStyle = rngPick(rng, fCols);
    ctx.beginPath();
    ctx.arc(fx, fy, rngRange(rng, 4, 7), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(fx, fy, 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

// --- Puzzle State ---
let gridSize = 3; // 3 = Easy, 4 = Medium, 5 = Hard
let gameMode = 'swap'; // 'swap' | 'slide'
let imageSource = 'picsum'; // 'picsum' | 'ai'
let selectedTheme = 'random';
let themeQueryText = '';
let currentSeed = 0;
let activeThemeKey = 'random';
let activeSourceLabel = 'Lorem Picsum';
let isCustomImage = false;
let isPuzzleActive = false;
let sourceCanvas = null; // 600x600 solved image canvas
let fullImageDataUrl = '';
let tileDataUrls = []; // length gridSize*gridSize, indexed by original solved tile ID

let boardState = []; // boardState[slotIdx] = originalTileId (or -1 for empty slot in slide mode)
let selectedSlot = null;
let moveCount = 0;
let elapsedSeconds = 0;
let timerInterval = null;
let hasStarted = false;
let isPaused = false;
let isSolved = false;
let showNumbers = false;

// Dragging state (Pointer Events for buttery mouse & touch support)
let dragState = null;

// --- Helpers ---
function getDifficultyLabel(size) {
  if (size === 3) return 'Easy 3×3';
  if (size === 4) return 'Medium 4×4';
  return 'Hard 5×5';
}

function getBestKey() {
  return `hidames_puzzle_best_${gameMode}_${gridSize}`;
}

function loadBestScore() {
  try {
    const raw = localStorage.getItem(getBestKey());
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function saveBestScore(timeSec, moves) {
  const prev = loadBestScore();
  const isBetter = !prev || moves < prev.moves || (moves === prev.moves && timeSec < prev.time);
  if (isBetter) {
    try {
      localStorage.setItem(getBestKey(), JSON.stringify({ time: timeSec, moves }));
    } catch (e) {}
  }
  return isBetter;
}

function formatTime(sec) {
  const m = Math.floor(sec / 60).toString().padStart(2, '0');
  const s = (sec % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function startTimerIfNeeded() {
  if (hasStarted || isSolved || isPaused) return;
  hasStarted = true;
  clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    if (!isPaused && !isSolved) {
      elapsedSeconds++;
      document.getElementById('timerDisplay').textContent = formatTime(elapsedSeconds);
    }
  }, 1000);
}

function stopTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
}

// --- Slicing Master Canvas Once (Zero Lag!) ---
function sliceSourceCanvas() {
  const total = gridSize * gridSize;
  const srcSize = sourceCanvas.width;
  const tilePx = srcSize / gridSize;
  tileDataUrls = [];

  const sliceCanvas = document.createElement('canvas');
  sliceCanvas.width = Math.round(tilePx);
  sliceCanvas.height = Math.round(tilePx);
  const sCtx = sliceCanvas.getContext('2d');

  for (let id = 0; id < total; id++) {
    const r = Math.floor(id / gridSize);
    const c = id % gridSize;
    sCtx.clearRect(0, 0, sliceCanvas.width, sliceCanvas.height);
    sCtx.drawImage(
      sourceCanvas,
      c * tilePx, r * tilePx, tilePx, tilePx,
      0, 0, sliceCanvas.width, sliceCanvas.height
    );
    tileDataUrls.push(sliceCanvas.toDataURL('image/jpeg', 0.92));
  }

  fullImageDataUrl = sourceCanvas.toDataURL('image/jpeg', 0.9);
  document.getElementById('previewImage').src = fullImageDataUrl;
  document.getElementById('solvedImage').src = fullImageDataUrl;
}

function setPuzzleLoading(isLoading, msg = 'LOADING PUZZLE...') {
  const overlay = document.getElementById('loadingOverlay');
  const txt = document.getElementById('loadingText');
  if (txt) txt.textContent = msg;
  if (overlay) overlay.classList.toggle('hidden', !isLoading);
}

function loadPicsumCanvas() {
  return new Promise((resolve) => {
    const randSeed = Math.floor(100000 + Math.random() * 899999);
    const url = `https://picsum.photos/seed/${randSeed}/600/600`;
    const seedTag = `Picsum #${randSeed}`;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timeout = setTimeout(() => {
      img.onload = null;
      img.onerror = null;
      resolve(null);
    }, 8000);

    img.onload = () => {
      clearTimeout(timeout);
      const canvas = document.createElement('canvas');
      canvas.width = 600;
      canvas.height = 600;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, 600, 600);
      resolve({ canvas, seedTag });
    };

    img.onerror = () => {
      clearTimeout(timeout);
      resolve(null);
    };

    img.src = url;
  });
}

function drawImageToSquareCanvas(img) {
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 600;
  const ctx = canvas.getContext('2d');
  const minSide = Math.min(img.width, img.height);
  const sx = (img.width - minSide) / 2;
  const sy = (img.height - minSide) / 2;
  ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, 600, 600);
  return canvas;
}

async function loadSdxsApiCanvas(prompt) {
  try {
    const res = await fetch('/api/sdxs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt })
    });
    if (!res.ok) {
      let errMsg = `HTTP ${res.status}`;
      try {
        const errJson = await res.json();
        if (errJson && errJson.error) errMsg = errJson.error;
      } catch (e) {}
      return { error: errMsg, status: res.status };
    }
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = drawImageToSquareCanvas(img);
        URL.revokeObjectURL(objUrl);
        resolve({ canvas, seedTag: 'SDXS AI' });
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        resolve({ error: 'Failed to decode SDXS image' });
      };
      img.src = objUrl;
    });
  } catch (e) {
    return { error: e.message || 'Network error calling /api/sdxs' };
  }
}

function loadFluxAiCanvas(prompt) {
  return new Promise((resolve) => {
    const seed = Math.floor(100000 + Math.random() * 899999);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?model=flux&width=768&height=768&nologo=true&enhance=true&seed=${seed}`;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timeout = setTimeout(() => {
      img.onload = null;
      img.onerror = null;
      resolve(null);
    }, 25000);

    img.onload = () => {
      clearTimeout(timeout);
      resolve({ canvas: drawImageToSquareCanvas(img), seedTag: `FLUX #${seed}` });
    };
    img.onerror = () => {
      clearTimeout(timeout);
      resolve(null);
    };
    img.src = url;
  });
}

// --- Puzzle Generation (Lorem Picsum + FLUX AI) ---
async function newRandomPuzzle() {
  isCustomImage = false;
  isPuzzleActive = true;
  const query = themeQueryText.trim();

  if (imageSource === 'picsum') {
    setPuzzleLoading(true, 'FETCHING LOREM PICSUM PHOTO...');
    const result = await loadPicsumCanvas();
    setPuzzleLoading(false);

    if (result) {
      sourceCanvas = result.canvas;
      activeThemeKey = 'random';
      currentSeed = result.seedTag;
      activeSourceLabel = 'Lorem Picsum';
      sliceSourceCanvas();
      startBoardFresh();
      return;
    }
  }

  // Hidames AI Mode: Uses FLUX (no API token, no logo/watermark) with optional SDXS if HF_TOKEN is set
  const aiPrompt = query || 'vibrant fantasy landscape with glowing golden mountains at sunset';
  if (imageSource === 'ai') {
    setPuzzleLoading(true, 'GENERATING AI IMAGE...');
    const sdxsResult = await loadSdxsApiCanvas(aiPrompt);
    const aiResult = (sdxsResult && sdxsResult.canvas) ? sdxsResult : await loadFluxAiCanvas(aiPrompt);
    setPuzzleLoading(false);

    if (aiResult && aiResult.canvas) {
      sourceCanvas = aiResult.canvas;
      activeThemeKey = 'custom';
      currentSeed = aiResult.seedTag;
      activeSourceLabel = (sdxsResult && sdxsResult.canvas) ? 'Hidames AI (SDXS)' : 'Hidames AI (FLUX)';
      sliceSourceCanvas();
      startBoardFresh();
      return;
    }
  }

  // Offline fallback (only if network fails)
  setPuzzleLoading(true, 'GENERATING FALLBACK ARTWORK...');
  await new Promise(r => setTimeout(r, 100));
  const match = matchThemeFromQuery(aiPrompt);
  currentSeed = hashPromptToSeed(aiPrompt);
  const { canvas, theme } = generateProceduralCanvas(currentSeed, match.theme, aiPrompt);
  sourceCanvas = canvas;
  activeThemeKey = query ? match.theme : theme;
  activeSourceLabel = 'Offline Fallback';
  setPuzzleLoading(false);
  sliceSourceCanvas();
  startBoardFresh();
}

function startBoardFresh() {
  stopTimer();
  hasStarted = false;
  isSolved = false;
  isPaused = false;
  selectedSlot = null;
  moveCount = 0;
  elapsedSeconds = 0;

  document.getElementById('pauseOverlay').classList.add('hidden');
  document.getElementById('pauseBtn').textContent = '⏸️';
  document.getElementById('previewOverlay').classList.add('hidden');
  document.getElementById('winnerModal').classList.add('hidden');
  document.getElementById('peekBtn').classList.remove('active');

  buildShuffledState();
  renderBoard();
  updateStatsUI();
}

function buildShuffledState() {
  const total = gridSize * gridSize;
  boardState = Array.from({ length: total }, (_, i) => i);

  if (gameMode === 'swap') {
    // Fisher-Yates shuffle, ensuring it's never already solved
    do {
      for (let i = total - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [boardState[i], boardState[j]] = [boardState[j], boardState[i]];
      }
    } while (countCorrectTiles() >= total - 1);
  } else {
    // Slide mode: last cell is empty (-1); perform legal random moves => 100% solvable!
    const emptyId = total - 1;
    boardState[emptyId] = -1;
    let emptyIdx = emptyId;
    let lastIdx = -1;
    const steps = gridSize * gridSize * 22;

    for (let s = 0; s < steps; s++) {
      const neighbors = getSlideNeighbors(emptyIdx).filter(n => n !== lastIdx);
      const pick = neighbors[Math.floor(Math.random() * neighbors.length)];
      [boardState[emptyIdx], boardState[pick]] = [boardState[pick], boardState[emptyIdx]];
      lastIdx = emptyIdx;
      emptyIdx = pick;
    }

    // Safety check: guarantee puzzle isn't already solved
    if (countCorrectTiles() === total - 1) {
      const n = getSlideNeighbors(emptyIdx)[0];
      [boardState[emptyIdx], boardState[n]] = [boardState[n], boardState[emptyIdx]];
    }
  }
}

function getSlideNeighbors(idx) {
  const r = Math.floor(idx / gridSize);
  const c = idx % gridSize;
  const list = [];
  if (r > 0) list.push(idx - gridSize);
  if (r < gridSize - 1) list.push(idx + gridSize);
  if (c > 0) list.push(idx - 1);
  if (c < gridSize - 1) list.push(idx + 1);
  return list;
}

function countCorrectTiles() {
  const total = gridSize * gridSize;
  let correct = 0;
  for (let i = 0; i < total; i++) {
    if (gameMode === 'slide' && i === total - 1) continue;
    if (boardState[i] === i) correct++;
  }
  return correct;
}

// --- Rendering ---
function renderBoard() {
  const board = document.getElementById('puzzleBoard');
  board.style.gridTemplateColumns = `repeat(${gridSize}, 1fr)`;
  board.style.gridTemplateRows = `repeat(${gridSize}, 1fr)`;
  board.classList.toggle('show-numbers', showNumbers);
  board.innerHTML = '';

  boardState.forEach((tileId, slotIdx) => {
    const el = document.createElement('div');
    el.className = 'puzzle-tile';
    el.dataset.slot = slotIdx;

    if (tileId === -1) {
      el.classList.add('empty-slot');
    } else {
      el.style.backgroundImage = `url(${tileDataUrls[tileId]})`;
      if (tileId === slotIdx) el.classList.add('correct');
      if (slotIdx === selectedSlot) el.classList.add('selected');

      const num = document.createElement('span');
      num.className = 'tile-number';
      num.textContent = tileId + 1;
      el.appendChild(num);

      if (gameMode === 'slide') {
        el.addEventListener('click', () => handleSlideClick(slotIdx));
      } else {
        el.addEventListener('pointerdown', (e) => handleSwapPointerDown(e, slotIdx));
      }
    }

    board.appendChild(el);
  });

  const displayTheme = themeQueryText.trim()
    ? `${THEME_NAMES[activeThemeKey] || activeThemeKey} ("${themeQueryText.trim()}")`
    : (THEME_NAMES[activeThemeKey] || activeThemeKey);
  document.getElementById('puzzleThemeLabel').textContent = `${activeSourceLabel} • ${displayTheme}`;
  document.getElementById('puzzleSeedLabel').textContent = isCustomImage ? 'Seed: Custom Photo' : `Seed: ${currentSeed}`;
}

function updateStatsUI() {
  const target = gameMode === 'slide' ? (gridSize * gridSize - 1) : (gridSize * gridSize);
  const correct = countCorrectTiles();

  document.getElementById('timerDisplay').textContent = formatTime(elapsedSeconds);
  document.getElementById('movesDisplay').textContent = moveCount;
  document.getElementById('progressDisplay').textContent = `${correct}/${target}`;
  document.getElementById('progressFill').style.width = `${(correct / target) * 100}%`;

  const best = loadBestScore();
  document.getElementById('bestDisplay').textContent = best ? `${best.moves}m / ${formatTime(best.time)}` : '—';
}

// --- Swap / Drag Interactions (Works Flawlessly on Mouse & Touch) ---
function handleSwapPointerDown(e, slotIdx) {
  if (isPaused || isSolved || e.button > 0) return;
  e.preventDefault();

  const startX = e.clientX;
  const startY = e.clientY;
  const tileEl = e.currentTarget;
  const rect = tileEl.getBoundingClientRect();

  dragState = {
    sourceSlot: slotIdx,
    startX,
    startY,
    moved: false,
    ghost: null,
    targetSlot: null,
    width: rect.width,
    height: rect.height
  };

  window.addEventListener('pointermove', onSwapPointerMove);
  window.addEventListener('pointerup', onSwapPointerUp);
  window.addEventListener('pointercancel', onSwapPointerUp);
}

function onSwapPointerMove(e) {
  if (!dragState) return;
  const dx = e.clientX - dragState.startX;
  const dy = e.clientY - dragState.startY;

  if (!dragState.moved && Math.hypot(dx, dy) > 8) {
    dragState.moved = true;
    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    ghost.style.width = `${dragState.width}px`;
    ghost.style.height = `${dragState.height}px`;
    ghost.style.backgroundImage = `url(${tileDataUrls[boardState[dragState.sourceSlot]]})`;
    document.body.appendChild(ghost);
    dragState.ghost = ghost;
  }

  if (dragState.ghost) {
    dragState.ghost.style.left = `${e.clientX}px`;
    dragState.ghost.style.top = `${e.clientY}px`;

    document.querySelectorAll('.puzzle-tile.drop-target').forEach(el => el.classList.remove('drop-target'));
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const tile = under ? under.closest('.puzzle-tile') : null;
    if (tile && Number(tile.dataset.slot) !== dragState.sourceSlot && !tile.classList.contains('empty-slot')) {
      tile.classList.add('drop-target');
      dragState.targetSlot = Number(tile.dataset.slot);
    } else {
      dragState.targetSlot = null;
    }
  }
}

function onSwapPointerUp() {
  window.removeEventListener('pointermove', onSwapPointerMove);
  window.removeEventListener('pointerup', onSwapPointerUp);
  window.removeEventListener('pointercancel', onSwapPointerUp);
  if (!dragState) return;

  const { sourceSlot, moved, ghost, targetSlot } = dragState;
  if (ghost) ghost.remove();
  document.querySelectorAll('.puzzle-tile.drop-target').forEach(el => el.classList.remove('drop-target'));
  dragState = null;

  if (moved) {
    if (targetSlot !== null && targetSlot !== sourceSlot) {
      selectedSlot = null;
      performSwap(sourceSlot, targetSlot);
    }
  } else {
    // Tap-to-select & tap-to-swap
    if (selectedSlot === null) {
      selectedSlot = sourceSlot;
      sounds.select();
      renderBoard();
    } else if (selectedSlot === sourceSlot) {
      selectedSlot = null;
      renderBoard();
    } else {
      const a = selectedSlot;
      selectedSlot = null;
      performSwap(a, sourceSlot);
    }
  }
}

function performSwap(slotA, slotB) {
  startTimerIfNeeded();
  [boardState[slotA], boardState[slotB]] = [boardState[slotB], boardState[slotA]];
  moveCount++;

  const locked = boardState[slotA] === slotA || boardState[slotB] === slotB;
  if (locked) sounds.lock();
  else sounds.swap();

  renderBoard();
  updateStatsUI();
  checkVictory();
}

// --- Slide Mode Interactions ---
function handleSlideClick(slotIdx) {
  if (isPaused || isSolved) return;
  const emptyIdx = boardState.indexOf(-1);
  if (!getSlideNeighbors(emptyIdx).includes(slotIdx)) return;

  startTimerIfNeeded();
  [boardState[emptyIdx], boardState[slotIdx]] = [boardState[slotIdx], boardState[emptyIdx]];
  moveCount++;

  if (boardState[emptyIdx] === emptyIdx) sounds.lock();
  else sounds.swap();

  renderBoard();
  updateStatsUI();
  checkVictory();
}

// --- Victory Check ---
function checkVictory() {
  const target = gameMode === 'slide' ? (gridSize * gridSize - 1) : (gridSize * gridSize);
  if (countCorrectTiles() !== target) return;

  isSolved = true;
  stopTimer();
  sounds.win();

  // Fill empty corner tile cleanly on win in slide mode
  if (gameMode === 'slide') {
    boardState[gridSize * gridSize - 1] = gridSize * gridSize - 1;
    renderBoard();
  }

  const isNewBest = saveBestScore(elapsedSeconds, moveCount);
  updateStatsUI();

  document.getElementById('newRecordBadge').classList.toggle('hidden', !isNewBest);
  document.getElementById('winTime').textContent = formatTime(elapsedSeconds);
  document.getElementById('winMoves').textContent = moveCount;
  document.getElementById('winLevel').textContent = getDifficultyLabel(gridSize);
  document.getElementById('winSeedNote').textContent = isCustomImage
    ? 'Custom Uploaded Photo'
    : `Theme: ${THEME_NAMES[activeThemeKey]} • Seed: #${currentSeed}`;

  setTimeout(() => {
    document.getElementById('winnerModal').classList.remove('hidden');
  }, 240);
}

// --- Custom Image Upload (Clean Center Square Crop) ---
function handleImageUpload(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const size = 600;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');

      const minSide = Math.min(img.width, img.height);
      const sx = (img.width - minSide) / 2;
      const sy = (img.height - minSide) / 2;
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

      sourceCanvas = canvas;
      isCustomImage = true;
      activeThemeKey = 'custom';
      sliceSourceCanvas();
      startBoardFresh();
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

// --- Pause & Peek (Works in Hidames AI, Lorem Picsum, and Custom Upload) ---
function togglePause() {
  if (isSolved || !isPuzzleActive) return;
  isPaused = !isPaused;
  document.getElementById('pauseOverlay').classList.toggle('hidden', !isPaused);
  const btn = document.getElementById('pauseBtn');
  if (btn) {
    btn.textContent = isPaused ? '▶' : '⏸';
    btn.title = isPaused ? 'Resume Game' : 'Pause Game';
  }
}

function syncSetupModalUI() {
  document.querySelectorAll('#setupSourceGroup .tab-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.source === imageSource);
  });
  document.querySelectorAll('#setupDifficultyGroup .pill-btn').forEach(b => {
    b.classList.toggle('active', Number(b.dataset.size) === gridSize);
  });
  document.querySelectorAll('#setupModeGroup .pill-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.mode === gameMode);
  });

  // Hide search/prompt bar for Lorem Picsum; show only for Hidames AI
  const promptSection = document.getElementById('setupPromptSection');
  if (promptSection) {
    promptSection.classList.toggle('hidden', imageSource !== 'ai');
  }
}

function openPuzzleSetupModal() {
  if (isPuzzleActive && !isPaused && !isSolved) togglePause();
  syncSetupModalUI();
  const contBtn = document.getElementById('continuePuzzleBtn');
  if (contBtn) contBtn.classList.toggle('hidden', !isPuzzleActive || isSolved);
  document.getElementById('puzzleSetupModal').classList.remove('hidden');
}

function togglePeek() {
  const overlay = document.getElementById('previewOverlay');
  const isHidden = overlay.classList.contains('hidden');
  overlay.classList.toggle('hidden', !isHidden);
  document.getElementById('peekBtn').classList.toggle('active', isHidden);
}

// --- Startup & Event Listeners ---
document.addEventListener('DOMContentLoaded', () => {
  // Setup Modal Controls (Only place for Source, Difficulty, Play Style & AI Prompt)
  document.querySelectorAll('#setupSourceGroup .tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      imageSource = btn.dataset.source;
      syncSetupModalUI();
    });
  });

  document.querySelectorAll('#setupDifficultyGroup .pill-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      gridSize = Number(btn.dataset.size);
      syncSetupModalUI();
    });
  });

  document.querySelectorAll('#setupModeGroup .pill-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      gameMode = btn.dataset.mode;
      syncSetupModalUI();
    });
  });

  const setupThemeInput = document.getElementById('setupThemeInput');
  const matchedHint = document.getElementById('matchedThemePreview');
  setupThemeInput.addEventListener('input', () => {
    themeQueryText = setupThemeInput.value;
    if (themeQueryText.trim()) {
      const match = matchThemeFromQuery(themeQueryText);
      matchedHint.textContent = `AI Prompt Ready • Theme style: ${match.label}`;
    } else {
      matchedHint.textContent = 'Tip: Type any scene or pick a quick idea below';
    }
  });

  document.querySelectorAll('#themeSuggestionChips .chip-btn').forEach(chip => {
    chip.addEventListener('click', () => {
      const prompt = chip.dataset.prompt || '';
      themeQueryText = prompt;
      setupThemeInput.value = prompt;
      matchedHint.textContent = `AI Prompt Ready: "${prompt}"`;
      document.querySelectorAll('#themeSuggestionChips .chip-btn').forEach(c => c.classList.toggle('active', c === chip));
    });
  });

  document.getElementById('startPuzzleBtn').addEventListener('click', () => {
    themeQueryText = imageSource === 'ai' ? setupThemeInput.value.trim() : '';
    document.getElementById('puzzleSetupModal').classList.add('hidden');
    syncSetupModalUI();
    newRandomPuzzle();
  });

  document.getElementById('continuePuzzleBtn').addEventListener('click', () => {
    document.getElementById('puzzleSetupModal').classList.add('hidden');
    if (isPaused) togglePause();
  });

  document.getElementById('newRandomBtn').addEventListener('click', newRandomPuzzle);
  document.getElementById('shuffleBtn').addEventListener('click', startBoardFresh);
  document.getElementById('peekBtn').addEventListener('click', togglePeek);
  document.getElementById('numbersBtn').addEventListener('click', (e) => {
    showNumbers = !showNumbers;
    e.currentTarget.classList.toggle('active', showNumbers);
    document.getElementById('puzzleBoard').classList.toggle('show-numbers', showNumbers);
  });

  document.getElementById('imageUploadInput').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
      isPuzzleActive = true;
      activeSourceLabel = 'Custom Photo';
      handleImageUpload(file);
    }
    e.target.value = '';
  });

  document.getElementById('pauseBtn').addEventListener('click', togglePause);
  document.getElementById('resumeBtn').addEventListener('click', togglePause);
  document.getElementById('setupBtn').addEventListener('click', openPuzzleSetupModal);
  document.getElementById('soundToggleBtn').addEventListener('click', (e) => {
    sounds.enabled = !sounds.enabled;
    e.currentTarget.textContent = sounds.enabled ? '🔊' : '🔇';
  });

  document.getElementById('rulesBtn').addEventListener('click', () => {
    if (isPuzzleActive && !isPaused && !isSolved) togglePause();
    document.getElementById('rulesModal').classList.remove('hidden');
  });
  document.getElementById('closeRulesBtn').addEventListener('click', () => {
    document.getElementById('rulesModal').classList.add('hidden');
    if (isPuzzleActive && isPaused) togglePause();
  });

  document.getElementById('winNextBtn').addEventListener('click', newRandomPuzzle);
  document.getElementById('winReplayBtn').addEventListener('click', startBoardFresh);

  // Keyboard Arrow Keys for Slide Mode
  document.addEventListener('keydown', (e) => {
    if (gameMode !== 'slide' || isPaused || isSolved) return;
    const emptyIdx = boardState.indexOf(-1);
    const r = Math.floor(emptyIdx / gridSize);
    const c = emptyIdx % gridSize;
    let target = -1;

    if (e.key === 'ArrowUp' && r < gridSize - 1) target = emptyIdx + gridSize;
    else if (e.key === 'ArrowDown' && r > 0) target = emptyIdx - gridSize;
    else if (e.key === 'ArrowLeft' && c < gridSize - 1) target = emptyIdx + 1;
    else if (e.key === 'ArrowRight' && c > 0) target = emptyIdx - 1;

    if (target !== -1) {
      e.preventDefault();
      handleSlideClick(target);
    }
  });

  // Ask mode, difficulty, source & AI prompt before starting
  syncSetupModalUI();
});
