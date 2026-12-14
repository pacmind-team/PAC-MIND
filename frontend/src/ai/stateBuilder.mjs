// stateBuilder.mjs
// Turns Member 1's engine snapshot into a contract v1.0 PredictionState.
// Pure and deterministic: no randomness, no I/O, never mutates its inputs.
//
// Distances are measured in "steps from the player". For each legal direction we
// take one step into the neighbouring cell and run a BFS from there, with the
// player's own cell blocked. That way a direction only "sees" what is reachable
// through it, instead of everything on the map via the cell the player stands on.

/** Used by toWireState() when a distance is Infinity (contract: "send a large number, e.g. 99"). */
export const FAR_DISTANCE = 99;

/** A ghost this close (in steps) along a direction counts as "closing". */
export const GHOST_CLOSING_DISTANCE = 5;

const DELTAS = Object.freeze({
  UP: [-1, 0],
  DOWN: [1, 0],
  LEFT: [0, -1],
  RIGHT: [0, 1],
});
const NEIGHBOUR_DELTAS = Object.values(DELTAS);
const KEY = 1000; // cell key = row * KEY + col (mazes are far smaller than 1000 wide)

function isWalkable(maze, r, c) {
  return (
    Array.isArray(maze) &&
    Number.isInteger(r) && Number.isInteger(c) &&
    r >= 0 && r < maze.length &&
    Array.isArray(maze[r]) &&
    c >= 0 && c < maze[r].length &&
    maze[r][c] === 0
  );
}

function countWalkableNeighbours(maze, r, c) {
  let n = 0;
  for (const [dr, dc] of NEIGHBOUR_DELTAS) {
    if (isWalkable(maze, r + dr, c + dc)) n += 1;
  }
  return n;
}

/** BFS from (startR, startC). `blockedKey` is never entered. Returns Map(cellKey -> steps from start). */
function bfs(maze, startR, startC, blockedKey) {
  const dist = new Map();
  const startKey = startR * KEY + startC;
  dist.set(startKey, 0);
  const queue = [[startR, startC]];
  for (let head = 0; head < queue.length; head++) {
    const [r, c] = queue[head];
    const d = dist.get(r * KEY + c);
    for (const [dr, dc] of NEIGHBOUR_DELTAS) {
      const nr = r + dr;
      const nc = c + dc;
      const key = nr * KEY + nc;
      if (key === blockedKey || dist.has(key) || !isWalkable(maze, nr, nc)) continue;
      dist.set(key, d + 1);
      queue.push([nr, nc]);
    }
  }
  return dist;
}

/** Nearest target's distance from the PLAYER (= BFS distance from the neighbour + 1), or Infinity. */
function nearestDistance(distMap, targets) {
  let best = Infinity;
  for (const t of targets) {
    if (!t || !Number.isInteger(t.row) || !Number.isInteger(t.col)) continue;
    const d = distMap.get(t.row * KEY + t.col);
    if (d !== undefined && d + 1 < best) best = d + 1;
  }
  return best;
}

/**
 * @param {object|null} aiInput  from engine getAIInput(): { currentDirection, recentDirections, legalDirections, junctionId }
 * @param {object} gameState     from engine getGameState(): { maze, player, ghosts, dots, ... }
 * @returns {object|null} PredictionState, or null when aiInput is null/missing
 *
 * If the snapshot is missing/unusable we still return a state with neutral values
 * (Infinity distances, no dead ends) so the heuristic can always answer.
 */
export function buildPredictionState(aiInput, gameState) {
  if (!aiInput) return null;

  const legalDirections = Array.isArray(aiInput.legalDirections) ? [...aiInput.legalDirections] : [];
  const maze = gameState?.maze;
  const player = gameState?.player;
  const dots = Array.isArray(gameState?.dots) ? gameState.dots : [];
  const ghosts = Array.isArray(gameState?.ghosts) ? gameState.ghosts : [];
  const hasPlayer = Number.isInteger(player?.row) && Number.isInteger(player?.col);

  const perDirection = {};
  for (const dir of legalDirections) {
    let pelletDist = Infinity;
    let ghostDist = Infinity;
    let deadEnd = false;

    const delta = Object.hasOwn(DELTAS, dir) ? DELTAS[dir] : null;
    if (delta && hasPlayer && Array.isArray(maze)) {
      const nr = player.row + delta[0];
      const nc = player.col + delta[1];
      if (isWalkable(maze, nr, nc)) {
        const distMap = bfs(maze, nr, nc, player.row * KEY + player.col);
        pelletDist = nearestDistance(distMap, dots);
        ghostDist = nearestDistance(distMap, ghosts);
        // The way back to the player's cell always counts as one neighbour,
        // so <= 1 means "no exit except back".
        deadEnd = countWalkableNeighbours(maze, nr, nc) <= 1;
      } else {
        deadEnd = true; // engine said legal but the maze says wall: treat as blocked
      }
    }

    perDirection[dir] = {
      pelletDist,
      ghostDist,
      powerPelletDist: Infinity, // power pellets not implemented yet
      ghostClosing: ghostDist <= GHOST_CLOSING_DISTANCE,
      deadEnd,
    };
  }

  return {
    junctionId: aiInput.junctionId,
    legalDirections,
    currentDirection: aiInput.currentDirection,
    recentDirections: [...(aiInput.recentDirections || [])].slice(-3),
    perDirection,
  };
}

/**
 * JSON.stringify(Infinity) is "null", which a FastAPI/pydantic number field rejects (HTTP 422),
 * and the client would then silently fall back on every call. So before a state goes to the
 * client we replace non-finite distances with FAR_DISTANCE (99), as the contract says.
 */
export function toWireState(state) {
  if (!state || typeof state !== "object") return state;
  const finite = (v) => (Number.isFinite(v) ? v : FAR_DISTANCE);
  const perDirection = {};
  for (const [dir, info] of Object.entries(state.perDirection ?? {})) {
    perDirection[dir] = {
      ...info,
      pelletDist: finite(info?.pelletDist),
      ghostDist: finite(info?.ghostDist),
      powerPelletDist: finite(info?.powerPelletDist),
    };
  }
  return { ...state, perDirection };
}