// Flappy Trusty's rules: the physics, the pencils and the hitbox. Pure, so tests/flappy.test.js can play it and check
// it against a copy of the original. The leaderboard's scores only stay comparable while none of this changes, so the
// page and scripts/games/flappy-worlds.js may draw a game however they like, but never touch these numbers.

export const W = 800, H = 600;
export const GRAVITY = 0.4, JUMP = -8, START_VELOCITY = -3;
export const PIPE_GAP = 250, PIPE_W = 65, PIPE_SPEED = 4, SPAWN_EVERY = 60;
export const HORSE_X = 80, HORSE_W = 1536 / 16, HORSE_H = 1173 / 16, START_Y = 250;
// Those numbers are per 60 Hz frame, so the game runs exactly 60 steps a second on every screen
// (a 144 Hz monitor used to change the flap height and pencil spacing) and drawing blends between steps.
export const STEP_MS = 1000 / 60;

export function createFlight() {
  return { y: START_Y, prevY: START_Y, v: START_VELOCITY, pipes: [], pipeTimer: 0, score: 0 };
}

export function flap(flight) {
  flight.v = JUMP;
}

function hitsPipe({ y, pipes }) {
  for (const p of pipes) {
    const withinX = HORSE_X + HORSE_W > p.x && HORSE_X < p.x + PIPE_W;
    if (withinX && (y < p.top || y + HORSE_H > p.top + PIPE_GAP)) return true;
  }
  return false;
}

// One 60th of a second. Says 'crash', 'score' or nothing. `left` is how far left the screen shows: on a wide one,
// pencils Trusty has passed stay around until they're off it (they can't be hit or score again).
export function step(flight, { random = Math.random, left = 0 } = {}) {
  flight.prevY = flight.y;
  for (const p of flight.pipes) p.prevX = p.x;
  flight.v += GRAVITY;
  flight.y += flight.v;
  const floor = H - HORSE_H;
  if (flight.y > floor) { flight.y = floor; flight.v = 0; }

  flight.pipeTimer += 1;
  if (flight.pipeTimer > SPAWN_EVERY) {
    flight.pipes.push({ x: W, prevX: W, top: Math.floor(random() * 250) + 50 });
    flight.pipeTimer = 0;
  }
  for (const p of flight.pipes) p.x -= PIPE_SPEED;
  if (flight.pipes.length && flight.pipes[0].x < Math.min(0, left) - PIPE_W) flight.pipes.shift();
  if (hitsPipe(flight)) return 'crash';
  // Like Flappy Bird, a pencil scores as Trusty's middle passes its middle.
  for (const p of flight.pipes) {
    if (!p.scored && p.x + PIPE_W / 2 < HORSE_X + HORSE_W / 2) {
      p.scored = true;
      flight.score += 1;
      return 'score';
    }
  }
  return null;
}

/* ---------- What the screen shows ---------- */

export const GROUND = 40; // the least ground drawn under the floor
const MIN_VIEW = 460; // the narrowest slice of the world a phone shows: the next pencil is always in it

// Fits the world to a canvas of any shape, in world units. A tall screen shows a closer slice, with more sky and ground
// around it; a wide one shows more behind Trusty, never more of what's coming, so no screen sees further ahead
// than the original's.
export function fitView(width, height) {
  const scale = Math.min(width / Math.min(W, Math.max(MIN_VIEW, width)), height / (H + GROUND));
  const w = width / scale, h = height / scale;
  const spareX = w - W, spareY = h - H - GROUND;
  const x0 = spareX >= 0 ? -spareX : Math.min(30, -spareX);
  const y0 = -spareY * 0.55;
  return { scale, w, h, x0, y0, x1: x0 + w, y1: y0 + h };
}
