/**
 * Sky Dash – game.js
 * Flappy Bird-style obstacle avoidance game
 * Extended from Lecture 4 base game structure.
 *
 * Features:
 *  - Gravity + jump physics
 *  - Horizontal movement (ArrowLeft / ArrowRight)
 *  - Top & bottom pipe pairs with randomised gap heights
 *  - Score system (1 point per pipe pair passed)
 *  - 2-lives system (game over after 2nd hit)
 *  - requestAnimationFrame game loop
 */

'use strict';

/* ─── DOM References ─────────────────────────────────── */
const gameContainer   = document.getElementById('game-container');
const playerEl        = document.getElementById('player');
const scoreEl         = document.getElementById('score');
const livesEl         = document.getElementById('lives');
const startOverlay    = document.getElementById('start-overlay');
const startBtn        = document.getElementById('start-btn');
const deathOverlay    = document.getElementById('death-overlay');
const deathTitle      = document.getElementById('death-title');
const deathMsg        = document.getElementById('death-msg');
const gameoverOverlay = document.getElementById('gameover-overlay');
const finalScoreEl    = document.getElementById('final-score');

/* ─── Game Constants ─────────────────────────────────── */
const GAME_WIDTH      = 480;         // px – matches #game-container width
const GAME_HEIGHT     = 560;         // px
const GROUND_HEIGHT   = 36;          // px – matches #ground height
const PLAY_AREA       = GAME_HEIGHT - GROUND_HEIGHT; // usable vertical space

const GRAVITY         = 0.45;        // px/frame² – downward acceleration
const JUMP_FORCE      = -9.5;        // px/frame  – upward velocity on jump
const MOVE_SPEED      = 5;           // px/frame  – horizontal player speed
const PIPE_SPEED      = 3;           // px/frame  – pipe movement speed
const PIPE_INTERVAL   = 1800;        // ms        – delay between pipe spawns
const PIPE_WIDTH      = 60;          // px
const GAP_SIZE        = 150;         // px        – vertical gap between pipes
const GAP_MIN_TOP     = 60;          // px        – min distance gap starts from top
const GAP_MAX_TOP     = PLAY_AREA - GAP_SIZE - 60; // max distance gap starts from top

const PLAYER_W        = 44;          // px
const PLAYER_H        = 36;          // px

const PLAYER_START_X  = 80;          // px from left
const PLAYER_START_Y  = PLAY_AREA / 2 - PLAYER_H / 2; // vertical centre

const MAX_LIVES       = 2;

/* ─── Game State ─────────────────────────────────────── */
let gameRunning    = false;
let gameOver       = false;
let rafId          = null;           // requestAnimationFrame ID

let playerX        = PLAYER_START_X;
let playerY        = PLAYER_START_Y;
let velocityY      = 0;             // vertical speed (+ = down, − = up)

let score          = 0;
let lives          = MAX_LIVES;

let pipes          = [];             // array of pipe pair objects
let lastPipeTime   = 0;             // timestamp of last spawn

let keys           = {};            // currently pressed keys

/* ─── Helper: clamp ─────────────────────────────────── */
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/* ─── Player position helpers ───────────────────────── */
function applyPlayerPosition() {
  playerEl.style.left = playerX + 'px';
  playerEl.style.top  = playerY + 'px';
}

function resetPlayer() {
  playerX   = PLAYER_START_X;
  playerY   = PLAYER_START_Y;
  velocityY = 0;
  applyPlayerPosition();
}

/* ─── Pipe Management ───────────────────────────────── */
/**
 * Spawn one pipe pair. Each pair has:
 *  - gapTop   : pixels from top of play area to top of gap
 *  - x        : current horizontal position
 *  - passed   : whether the player has already scored for this pair
 *  - topEl    : DOM element for the top pipe
 *  - bottomEl : DOM element for the bottom pipe
 *  - pairEl   : wrapper div for both pipes
 */
function spawnPipe() {
  const gapTop = Math.floor(Math.random() * (GAP_MAX_TOP - GAP_MIN_TOP + 1)) + GAP_MIN_TOP;

  // Container div
  const pairEl = document.createElement('div');
  pairEl.className = 'pipe-pair';
  pairEl.style.left   = GAME_WIDTH + 'px';
  pairEl.style.top    = '0';
  pairEl.style.height = PLAY_AREA + 'px';

  // Top pipe
  const topPipe = document.createElement('div');
  topPipe.className    = 'pipe pipe-top';
  topPipe.style.height = gapTop + 'px';

  // Bottom pipe
  const bottomPipe = document.createElement('div');
  bottomPipe.className    = 'pipe pipe-bottom';
  bottomPipe.style.height = (PLAY_AREA - gapTop - GAP_SIZE) + 'px';

  pairEl.appendChild(topPipe);
  pairEl.appendChild(bottomPipe);
  gameContainer.appendChild(pairEl);

  pipes.push({
    x:        GAME_WIDTH,
    gapTop,
    passed:   false,
    pairEl,
    topEl:    topPipe,
    bottomEl: bottomPipe,
  });
}

/** Move all pipes left; remove ones that have left the screen. */
function updatePipes(timestamp) {
  // Spawn new pair?
  if (timestamp - lastPipeTime > PIPE_INTERVAL) {
    spawnPipe();
    lastPipeTime = timestamp;
  }

  // Move existing pipes
  pipes = pipes.filter(pipe => {
    pipe.x -= PIPE_SPEED;
    pipe.pairEl.style.left = pipe.x + 'px';

    // Remove if off-screen
    if (pipe.x + PIPE_WIDTH < 0) {
      pipe.pairEl.remove();
      return false;
    }
    return true;
  });
}

/** Remove all pipe DOM elements and clear the array. */
function clearPipes() {
  pipes.forEach(p => p.pairEl.remove());
  pipes = [];
}

/* ─── Collision Detection ───────────────────────────── */
/**
 * AABB collision between player and a pipe element.
 * Returns true if they overlap.
 */
function collidesWithPipe(pipe) {
  // Player bounding box (with a 4px inset for forgiveness)
  const margin = 6;
  const px1 = playerX + margin;
  const py1 = playerY + margin;
  const px2 = playerX + PLAYER_W - margin;
  const py2 = playerY + PLAYER_H - margin;

  const pipeLeft  = pipe.x;
  const pipeRight = pipe.x + PIPE_WIDTH;

  // Only test if pipe overlaps player horizontally
  if (px2 < pipeLeft || px1 > pipeRight) return false;

  const topPipeHeight    = pipe.gapTop;
  const bottomPipeStart  = pipe.gapTop + GAP_SIZE;

  // Collision with top pipe
  if (py1 < topPipeHeight) return true;

  // Collision with bottom pipe
  if (py2 > bottomPipeStart) return true;

  return false;
}

function checkCollisions() {
  // Ground collision
  if (playerY + PLAYER_H >= PLAY_AREA) {
    playerY = PLAY_AREA - PLAYER_H;
    applyPlayerPosition();
    return true;
  }

  // Ceiling collision
  if (playerY < 0) {
    playerY = 0;
    velocityY = 0;
    applyPlayerPosition();
    // Ceiling hit does NOT count as death – just bounce
  }

  // Pipe collisions
  for (const pipe of pipes) {
    if (collidesWithPipe(pipe)) return true;
  }

  return false;
}

/* ─── Score ─────────────────────────────────────────── */
function checkScoring() {
  for (const pipe of pipes) {
    // A pipe is "passed" when its right edge goes past the player's left edge
    if (!pipe.passed && pipe.x + PIPE_WIDTH < playerX) {
      pipe.passed = true;
      score++;
      scoreEl.textContent = score;
      showScorePop();
    }
  }
}

function showScorePop() {
  const pop = document.createElement('div');
  pop.className = 'score-pop';
  pop.textContent = '+1';
  pop.style.left = (playerX + PLAYER_W / 2 - 16) + 'px';
  pop.style.top  = (playerY - 20) + 'px';
  gameContainer.appendChild(pop);
  pop.addEventListener('animationend', () => pop.remove(), { once: true });
}

/* ─── Lives & Death ─────────────────────────────────── */
function handleHit() {
  gamePause();
  lives--;
  livesEl.textContent = lives;

  // Flash the game container red
  gameContainer.classList.add('hit-flash');
  gameContainer.addEventListener('animationend', () => {
    gameContainer.classList.remove('hit-flash');
  }, { once: true });

  if (lives <= 0) {
    // GAME OVER – permanent stop
    gameOver = true;
    finalScoreEl.innerHTML = 'Final Score: <strong>' + score + '</strong>';
    gameoverOverlay.classList.remove('hidden');
  } else {
    // One life left – show brief death message, then respawn
    deathTitle.textContent = '💥 You Got Hit!';
    deathMsg.textContent   = lives + (lives === 1 ? ' life' : ' lives') + ' remaining. Respawning…';
    deathOverlay.classList.remove('hidden');

    setTimeout(() => {
      deathOverlay.classList.add('hidden');
      clearPipes();
      lastPipeTime = performance.now();
      resetPlayer();
      gameResume();
    }, 1800);
  }
}

/* ─── Input ─────────────────────────────────────────── */
document.addEventListener('keydown', (e) => {
  keys[e.code] = true;

  // Jump
  if ((e.code === 'Space' || e.code === 'ArrowUp') && gameRunning) {
    e.preventDefault();
    velocityY = JUMP_FORCE;
  }

  // Prevent page scroll on arrow keys / space
  if (['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) {
    e.preventDefault();
  }
});

document.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

// Touch / tap support for mobile (jump on tap)
gameContainer.addEventListener('pointerdown', (e) => {
  if (gameRunning) velocityY = JUMP_FORCE;
});

/* ─── Game Loop ─────────────────────────────────────── */
function gameLoop(timestamp) {
  if (!gameRunning) return;

  /* 1. Horizontal movement */
  if (keys['ArrowLeft'])  playerX -= MOVE_SPEED;
  if (keys['ArrowRight']) playerX += MOVE_SPEED;
  // Clamp within game area
  playerX = clamp(playerX, 0, GAME_WIDTH - PLAYER_W);

  /* 2. Gravity */
  velocityY += GRAVITY;
  playerY   += velocityY;

  /* 3. Apply player position to DOM */
  applyPlayerPosition();

  /* 4. Move / spawn pipes */
  updatePipes(timestamp);

  /* 5. Check score */
  checkScoring();

  /* 6. Check collisions */
  if (checkCollisions()) {
    handleHit();
    return; // skip RAF until respawn
  }

  /* 7. Next frame */
  rafId = requestAnimationFrame(gameLoop);
}

/* ─── Start / Pause / Resume ────────────────────────── */
function gameStart() {
  resetPlayer();
  clearPipes();
  score          = 0;
  lives          = MAX_LIVES;
  gameOver       = false;
  scoreEl.textContent = '0';
  livesEl.textContent = MAX_LIVES;
  lastPipeTime   = performance.now();

  startOverlay.classList.add('hidden');
  deathOverlay.classList.add('hidden');
  gameoverOverlay.classList.add('hidden');

  gameRunning = true;
  rafId = requestAnimationFrame(gameLoop);
}

function gamePause() {
  gameRunning = false;
  if (rafId) cancelAnimationFrame(rafId);
  rafId = null;
}

function gameResume() {
  if (gameOver) return;
  gameRunning = true;
  lastPipeTime = performance.now(); // reset so no immediate pipe spawn
  rafId = requestAnimationFrame(gameLoop);
}

/* ─── Kick Off ──────────────────────────────────────── */
startBtn.addEventListener('click', gameStart);

// Also allow pressing Enter / Space on the start overlay to begin
document.addEventListener('keydown', (e) => {
  if ((e.code === 'Enter' || e.code === 'Space') && !gameRunning && !gameOver) {
    if (!startOverlay.classList.contains('hidden')) {
      gameStart();
    }
  }
});
