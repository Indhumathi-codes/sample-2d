/* Pure, deterministic simulation engine for Rotating Rooms.
 * Works both in the browser (window.RREngine) and in Node.js (module.exports)
 * so every handcrafted level can be verified with a BFS solver.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (typeof window !== 'undefined') {
    window.RREngine = api;
  }
})(this, function () {
  'use strict';

  const N = 5;        // Interior cells per room (5x5)
  const DOOR_IDX = 2; // Center cell index where wall archways sit

  const TILE = {
    EMPTY: 0,
    WALL: 1,
    EXIT: 2,
    KEY: 3,
    PLATE_AMBER: 4,
    GATE_AMBER: 5,
    PLATE_TEAL: 6,
    GATE_TEAL: 7,
  };

  function cloneState(state) {
    return {
      levelIndex: state.levelIndex,
      rows: state.rows,
      cols: state.cols,
      moves: state.moves,
      totalKeys: state.totalKeys,
      keysCollected: state.keysCollected,
      selectedRoom: { rr: state.selectedRoom.rr, rc: state.selectedRoom.rc },
      won: state.won,
      player: {
        rr: state.player.rr,
        rc: state.player.rc,
        r: state.player.r,
        c: state.player.c,
        facing: state.player.facing,
      },
      crates: state.crates.map((cr) => ({ id: cr.id, rr: cr.rr, rc: cr.rc, r: cr.r, c: cr.c })),
      platesActive: { amber: state.platesActive.amber, teal: state.platesActive.teal },
      rooms: state.rooms.map((row) =>
        row.map((room) => {
          if (!room) return null;
          return {
            rr: room.rr,
            rc: room.rc,
            locked: room.locked,
            rotationCount: room.rotationCount,
            doors: { N: room.doors.N, E: room.doors.E, S: room.doors.S, W: room.doors.W },
            cells: room.cells.map((line) => line.slice()),
          };
        })
      ),
    };
  }

  function parseRoomGrid(lines) {
    const cells = [];
    const entities = { player: null, crates: [] };
    let keyCount = 0;

    for (let r = 0; r < N; r++) {
      const row = [];
      const line = lines[r] || '.....';
      for (let c = 0; c < N; c++) {
        const ch = line[c] || '.';
        switch (ch) {
          case '#': row.push(TILE.WALL); break;
          case 'E': row.push(TILE.EXIT); break;
          case 'K':
            row.push(TILE.KEY);
            keyCount++;
            break;
          case 'a': row.push(TILE.PLATE_AMBER); break;
          case 'A': row.push(TILE.GATE_AMBER); break;
          case 't': row.push(TILE.PLATE_TEAL); break;
          case 'T': row.push(TILE.GATE_TEAL); break;
          case 'P':
            row.push(TILE.EMPTY);
            entities.player = { r, c };
            break;
          case 'C':
            row.push(TILE.EMPTY);
            entities.crates.push({ r, c });
            break;
          default:
            row.push(TILE.EMPTY);
        }
      }
      cells.push(row);
    }
    return { cells, entities, keyCount };
  }

  function parseDoors(doorStr) {
    const s = (doorStr || '').toUpperCase();
    return {
      N: s.includes('N'),
      E: s.includes('E'),
      S: s.includes('S'),
      W: s.includes('W'),
    };
  }

  function createState(level, levelIndex = 0) {
    const rows = level.rooms.length;
    const cols = level.rooms[0].length;
    let player = null;
    const crates = [];
    let crateId = 1;
    let totalKeys = 0;

    const rooms = [];
    for (let rr = 0; rr < rows; rr++) {
      const rRow = [];
      for (let rc = 0; rc < cols; rc++) {
        const def = level.rooms[rr][rc];
        if (!def) {
          rRow.push(null);
          continue;
        }
        const parsed = parseRoomGrid(def.grid);
        totalKeys += parsed.keyCount;
        if (parsed.entities.player) {
          player = { rr, rc, r: parsed.entities.player.r, c: parsed.entities.player.c, facing: 1 };
        }
        for (const cr of parsed.entities.crates) {
          crates.push({ id: crateId++, rr, rc, r: cr.r, c: cr.c });
        }
        rRow.push({
          rr,
          rc,
          locked: Boolean(def.locked),
          rotationCount: 0,
          doors: parseDoors(def.doors),
          cells: parsed.cells,
        });
      }
      rooms.push(rRow);
    }

    if (!player) {
      throw new Error('Level missing player spawn (P): ' + (level.name || levelIndex));
    }

    const state = {
      levelIndex,
      rows,
      cols,
      moves: 0,
      totalKeys,
      keysCollected: 0,
      selectedRoom: { rr: player.rr, rc: player.rc },
      won: false,
      player,
      crates,
      platesActive: { amber: false, teal: false },
      rooms,
    };

    // Settle initial plates and gravity cleanly without counting moves
    resolvePhysics(state);
    state.won = checkWin(state);
    return state;
  }

  function getRoom(state, rr, rc) {
    if (rr < 0 || rr >= state.rows || rc < 0 || rc >= state.cols) return null;
    return state.rooms[rr][rc];
  }

  function areDoorsAligned(state, rr, rc, dir) {
    const room = getRoom(state, rr, rc);
    if (!room) return false;
    if (dir === 'N') {
      const nb = getRoom(state, rr - 1, rc);
      return Boolean(nb && room.doors.N && nb.doors.S);
    }
    if (dir === 'S') {
      const nb = getRoom(state, rr + 1, rc);
      return Boolean(nb && room.doors.S && nb.doors.N);
    }
    if (dir === 'W') {
      const nb = getRoom(state, rr, rc - 1);
      return Boolean(nb && room.doors.W && nb.doors.E);
    }
    if (dir === 'E') {
      const nb = getRoom(state, rr, rc + 1);
      return Boolean(nb && room.doors.E && nb.doors.W);
    }
    return false;
  }

  function stepCoord(state, rr, rc, r, c, dr, dc) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr >= 0 && nr < N && nc >= 0 && nc < N) {
      return { rr, rc, r: nr, c: nc };
    }
    // Crossing a room boundary requires centered open doorways on BOTH sides
    if (dr === -1 && r === 0) {
      if (c === DOOR_IDX && areDoorsAligned(state, rr, rc, 'N')) {
        return { rr: rr - 1, rc, r: N - 1, c: DOOR_IDX };
      }
      return null;
    }
    if (dr === 1 && r === N - 1) {
      if (c === DOOR_IDX && areDoorsAligned(state, rr, rc, 'S')) {
        return { rr: rr + 1, rc, r: 0, c: DOOR_IDX };
      }
      return null;
    }
    if (dc === -1 && c === 0) {
      if (r === DOOR_IDX && areDoorsAligned(state, rr, rc, 'W')) {
        return { rr, rc: rc - 1, r: DOOR_IDX, c: N - 1 };
      }
      return null;
    }
    if (dc === 1 && c === N - 1) {
      if (r === DOOR_IDX && areDoorsAligned(state, rr, rc, 'E')) {
        return { rr, rc: rc + 1, r: DOOR_IDX, c: 0 };
      }
      return null;
    }
    return null;
  }

  function findCrateAt(state, rr, rc, r, c) {
    for (let i = 0; i < state.crates.length; i++) {
      const cr = state.crates[i];
      if (cr.rr === rr && cr.rc === rc && cr.r === r && cr.c === c) return cr;
    }
    return null;
  }

  function isPlayerAt(state, rr, rc, r, c) {
    return state.player.rr === rr && state.player.rc === rc && state.player.r === r && state.player.c === c;
  }

  function isTileSolid(state, rr, rc, r, c) {
    const room = getRoom(state, rr, rc);
    if (!room) return true;
    const t = room.cells[r][c];
    if (t === TILE.WALL) return true;
    if (t === TILE.GATE_AMBER && !state.platesActive.amber) return true;
    if (t === TILE.GATE_TEAL && !state.platesActive.teal) return true;
    return false;
  }

  function isEntityOccupied(state, rr, rc, r, c) {
    return isPlayerAt(state, rr, rc, r, c) || Boolean(findCrateAt(state, rr, rc, r, c));
  }

  function updatePlates(state, events) {
    let amber = false;
    let teal = false;

    for (let rr = 0; rr < state.rows; rr++) {
      for (let rc = 0; rc < state.cols; rc++) {
        const room = state.rooms[rr][rc];
        if (!room) continue;
        for (let r = 0; r < N; r++) {
          for (let c = 0; c < N; c++) {
            const t = room.cells[r][c];
            if (t === TILE.PLATE_AMBER && isEntityOccupied(state, rr, rc, r, c)) {
              amber = true;
            } else if (t === TILE.PLATE_TEAL && isEntityOccupied(state, rr, rc, r, c)) {
              teal = true;
            }
          }
        }
      }
    }

    // Fair safety: don't snap a gate shut while an entity is still standing inside it
    if (!amber && state.platesActive.amber) {
      if (anyEntityOnTileType(state, TILE.GATE_AMBER)) amber = true;
    }
    if (!teal && state.platesActive.teal) {
      if (anyEntityOnTileType(state, TILE.GATE_TEAL)) teal = true;
    }

    if (events) {
      if (amber !== state.platesActive.amber) events.plateChanges.push({ color: 'amber', active: amber });
      if (teal !== state.platesActive.teal) events.plateChanges.push({ color: 'teal', active: teal });
    }
    state.platesActive.amber = amber;
    state.platesActive.teal = teal;
  }

  function anyEntityOnTileType(state, tileType) {
    const pRoom = getRoom(state, state.player.rr, state.player.rc);
    if (pRoom && pRoom.cells[state.player.r][state.player.c] === tileType) return true;
    for (const cr of state.crates) {
      const cRoom = getRoom(state, cr.rr, cr.rc);
      if (cRoom && cRoom.cells[cr.r][cr.c] === tileType) return true;
    }
    return false;
  }

  function collectKeyAtPlayer(state, events) {
    const room = getRoom(state, state.player.rr, state.player.rc);
    if (!room) return;
    if (room.cells[state.player.r][state.player.c] === TILE.KEY) {
      room.cells[state.player.r][state.player.c] = TILE.EMPTY;
      state.keysCollected++;
      if (events) {
        events.keysCollected.push({
          rr: state.player.rr,
          rc: state.player.rc,
          r: state.player.r,
          c: state.player.c,
        });
      }
    }
  }

  function globalRow(entity) {
    return entity.rr * N + entity.r;
  }

  function resolvePhysics(state) {
    const events = {
      falls: [], // { kind: 'player'|'crate', id?, from:{rr,rc,r,c}, to:{rr,rc,r,c}, dist }
      keysCollected: [],
      plateChanges: [],
    };

    const playerStart = { rr: state.player.rr, rc: state.player.rc, r: state.player.r, c: state.player.c };
    const crateStarts = new Map();
    for (const cr of state.crates) {
      crateStarts.set(cr.id, { rr: cr.rr, rc: cr.rc, r: cr.r, c: cr.c });
    }

    // Track total fall distances
    let playerFallDist = 0;
    const crateFallDist = new Map();

    // Run until both gravity and plate/gate states reach equilibrium
    let outerChanged = true;
    let guard = 0;
    while (outerChanged && guard < 120) {
      outerChanged = false;
      guard++;

      collectKeyAtPlayer(state, events);

      // Step gravity one tick at a time, bottom-up
      let movedAny = true;
      let innerGuard = 0;
      while (movedAny && innerGuard < 120) {
        movedAny = false;
        innerGuard++;

        const entities = [{ kind: 'player', ref: state.player, gr: globalRow(state.player) }];
        for (const cr of state.crates) {
          entities.push({ kind: 'crate', ref: cr, gr: globalRow(cr) });
        }
        entities.sort((a, b) => b.gr - a.gr);

        for (const item of entities) {
          const ent = item.ref;
          const below = stepCoord(state, ent.rr, ent.rc, ent.r, ent.c, 1, 0);
          if (!below) continue;
          if (isTileSolid(state, below.rr, below.rc, below.r, below.c)) continue;
          if (isEntityOccupied(state, below.rr, below.rc, below.r, below.c)) continue;

          ent.rr = below.rr;
          ent.rc = below.rc;
          ent.r = below.r;
          ent.c = below.c;
          movedAny = true;
          outerChanged = true;

          if (item.kind === 'player') {
            playerFallDist++;
            collectKeyAtPlayer(state, events);
          } else {
            crateFallDist.set(ent.id, (crateFallDist.get(ent.id) || 0) + 1);
          }
        }
      }

      const prevAmber = state.platesActive.amber;
      const prevTeal = state.platesActive.teal;
      updatePlates(state, events);
      if (prevAmber !== state.platesActive.amber || prevTeal !== state.platesActive.teal) {
        outerChanged = true;
      }
    }

    if (playerFallDist > 0) {
      events.falls.push({
        kind: 'player',
        from: playerStart,
        to: { rr: state.player.rr, rc: state.player.rc, r: state.player.r, c: state.player.c },
        dist: playerFallDist,
      });
    }
    for (const cr of state.crates) {
      const dist = crateFallDist.get(cr.id) || 0;
      if (dist > 0) {
        events.falls.push({
          kind: 'crate',
          id: cr.id,
          from: crateStarts.get(cr.id),
          to: { rr: cr.rr, rc: cr.rc, r: cr.r, c: cr.c },
          dist,
        });
      }
    }

    return events;
  }

  function checkWin(state) {
    if (state.keysCollected < state.totalKeys) return false;
    const room = getRoom(state, state.player.rr, state.player.rc);
    if (!room) return false;
    return room.cells[state.player.r][state.player.c] === TILE.EXIT;
  }

  function countAlignedDoorSeams(state) {
    let count = 0;
    for (let rr = 0; rr < state.rows; rr++) {
      for (let rc = 0; rc < state.cols; rc++) {
        if (!state.rooms[rr][rc]) continue;
        if (areDoorsAligned(state, rr, rc, 'E')) count++;
        if (areDoorsAligned(state, rr, rc, 'S')) count++;
      }
    }
    return count;
  }

  function rotateCoord(r, c, dir) {
    if (dir > 0) {
      // 90 deg CW
      return { r: c, c: N - 1 - r };
    }
    // 90 deg CCW
    return { r: N - 1 - c, c: r };
  }

  function rotateRoom(state, rr, rc, dir) {
    const room = getRoom(state, rr, rc);
    if (!room || room.locked || state.won) {
      return { ok: false, reason: room && room.locked ? 'locked' : 'invalid' };
    }

    const alignedBefore = countAlignedDoorSeams(state);
    const d = dir > 0 ? 1 : -1;

    // Rotate doors
    const oldDoors = room.doors;
    if (d > 0) {
      room.doors = { N: oldDoors.W, E: oldDoors.N, S: oldDoors.E, W: oldDoors.S };
    } else {
      room.doors = { N: oldDoors.E, E: oldDoors.S, S: oldDoors.W, W: oldDoors.N };
    }

    // Rotate interior cells
    const nextCells = Array.from({ length: N }, () => new Array(N).fill(TILE.EMPTY));
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const p = rotateCoord(r, c, d);
        nextCells[p.r][p.c] = room.cells[r][c];
      }
    }
    room.cells = nextCells;
    room.rotationCount = (room.rotationCount + d + 4) % 4;

    // Rotate player if inside this room
    if (state.player.rr === rr && state.player.rc === rc) {
      const p = rotateCoord(state.player.r, state.player.c, d);
      state.player.r = p.r;
      state.player.c = p.c;
    }

    // Rotate crates inside this room
    for (const cr of state.crates) {
      if (cr.rr === rr && cr.rc === rc) {
        const p = rotateCoord(cr.r, cr.c, d);
        cr.r = p.r;
        cr.c = p.c;
      }
    }

    state.moves++;
    state.selectedRoom = { rr, rc };

    const alignedAfter = countAlignedDoorSeams(state);
    const events = resolvePhysics(state);
    events.doorAligned = alignedAfter > alignedBefore;
    state.won = checkWin(state);

    return { ok: true, dir: d, rr, rc, events, won: state.won };
  }

  function movePlayer(state, dc) {
    if (state.won) return { ok: false, reason: 'won' };
    const step = dc > 0 ? 1 : -1;
    state.player.facing = step;

    const p = state.player;
    const target = stepCoord(state, p.rr, p.rc, p.r, p.c, 0, step);
    if (!target) return { ok: false, reason: 'blocked' };
    if (isTileSolid(state, target.rr, target.rc, target.r, target.c)) {
      return { ok: false, reason: 'blocked' };
    }

    const from = { rr: p.rr, rc: p.rc, r: p.r, c: p.c };
    let pushedCrate = null;

    const crate = findCrateAt(state, target.rr, target.rc, target.r, target.c);
    if (crate) {
      const beyond = stepCoord(state, target.rr, target.rc, target.r, target.c, 0, step);
      if (!beyond) return { ok: false, reason: 'blocked' };
      if (isTileSolid(state, beyond.rr, beyond.rc, beyond.r, beyond.c)) return { ok: false, reason: 'blocked' };
      if (findCrateAt(state, beyond.rr, beyond.rc, beyond.r, beyond.c)) return { ok: false, reason: 'blocked' };

      const crateFrom = { rr: crate.rr, rc: crate.rc, r: crate.r, c: crate.c };
      crate.rr = beyond.rr;
      crate.rc = beyond.rc;
      crate.r = beyond.r;
      crate.c = beyond.c;
      pushedCrate = { id: crate.id, from: crateFrom, to: { rr: beyond.rr, rc: beyond.rc, r: beyond.r, c: beyond.c } };
    }

    p.rr = target.rr;
    p.rc = target.rc;
    p.r = target.r;
    p.c = target.c;
    state.selectedRoom = { rr: p.rr, rc: p.rc };
    state.moves++;

    const events = resolvePhysics(state);
    events.walk = { from, to: { rr: p.rr, rc: p.rc, r: p.r, c: p.c } };
    events.push = pushedCrate;
    state.won = checkWin(state);

    return { ok: true, events, won: state.won };
  }

  function getUnlockedRoomCoords(state) {
    const list = [];
    for (let rr = 0; rr < state.rows; rr++) {
      for (let rc = 0; rc < state.cols; rc++) {
        const room = state.rooms[rr][rc];
        if (room && !room.locked) list.push({ rr, rc });
      }
    }
    return list;
  }

  function stateKey(state) {
    // Compact canonical hash for BFS verification
    let parts = [
      state.player.rr, state.player.rc, state.player.r, state.player.c,
      state.keysCollected,
    ];
    for (let rr = 0; rr < state.rows; rr++) {
      for (let rc = 0; rc < state.cols; rc++) {
        const room = state.rooms[rr][rc];
        parts.push(room ? room.rotationCount : 'X');
      }
    }
    // Sort crate positions so identical crates are symmetric
    const cpos = state.crates
      .map((cr) => `${cr.rr},${cr.rc},${cr.r},${cr.c}`)
      .sort();
    parts.push(cpos.join('|'));
    // Include which keys remain (so collecting key A vs key B are distinct)
    const keysLeft = [];
    for (let rr = 0; rr < state.rows; rr++) {
      for (let rc = 0; rc < state.cols; rc++) {
        const room = state.rooms[rr][rc];
        if (!room) continue;
        for (let r = 0; r < N; r++) {
          for (let c = 0; c < N; c++) {
            if (room.cells[r][c] === TILE.KEY) keysLeft.push(`${rr}${rc}${r}${c}`);
          }
        }
      }
    }
    parts.push(keysLeft.join('.'));
    return parts.join(';');
  }

  return {
    N,
    DOOR_IDX,
    TILE,
    cloneState,
    createState,
    getRoom,
    areDoorsAligned,
    stepCoord,
    isTileSolid,
    findCrateAt,
    rotateRoom,
    movePlayer,
    getUnlockedRoomCoords,
    stateKey,
  };
});
