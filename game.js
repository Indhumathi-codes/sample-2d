/* Main game controller & animation loop for Rotating Rooms.
 * Connects pure simulation (RREngine), canvas renderer (RRRenderer),
 * procedural audio (RRAudio), level data (RRLevels), and desktop UI.
 */
(function () {
  'use strict';

  const Engine = window.RREngine;
  const Levels = window.RRLevels;
  const Renderer = window.RRRenderer;
  const Audio = window.RRAudio;

  const STORAGE_KEY = 'rotating_rooms_progress_v1';

  const dom = {
    canvas: document.getElementById('game-canvas'),
    hud: document.getElementById('hud'),
    controlsBar: document.getElementById('controls-bar'),
    levelNum: document.getElementById('hud-level-num'),
    levelName: document.getElementById('hud-level-name'),
    moves: document.getElementById('hud-moves'),
    par: document.getElementById('hud-par'),
    keysPill: document.getElementById('hud-keys-pill'),
    keys: document.getElementById('hud-keys'),
    btnLevels: document.getElementById('btn-levels'),
    btnUndo: document.getElementById('btn-undo'),
    btnReset: document.getElementById('btn-reset'),
    btnMute: document.getElementById('btn-mute'),
    iconSoundOn: document.getElementById('icon-sound-on'),
    iconSoundOff: document.getElementById('icon-sound-off'),
    toast: document.getElementById('toast'),
    titleOverlay: document.getElementById('title-overlay'),
    titleProgress: document.getElementById('title-progress'),
    btnPlay: document.getElementById('btn-play'),
    btnTitleLevels: document.getElementById('btn-title-levels'),
    levelsOverlay: document.getElementById('levels-overlay'),
    levelsGrid: document.getElementById('levels-grid'),
    btnCloseLevels: document.getElementById('btn-close-levels'),
    winOverlay: document.getElementById('win-overlay'),
    winLevelLabel: document.getElementById('win-level-label'),
    winTitle: document.getElementById('win-title'),
    winStars: document.getElementById('win-stars'),
    winMoves: document.getElementById('win-moves'),
    winPar: document.getElementById('win-par'),
    winBest: document.getElementById('win-best'),
    btnNext: document.getElementById('btn-next'),
    btnReplay: document.getElementById('btn-replay'),
  };

  const renderer = new Renderer(dom.canvas);

  const app = {
    mode: 'title', // 'title' | 'playing' | 'levels' | 'win'
    prevMode: 'title',
    levelIndex: 0,
    state: null,
    history: [],
    progress: loadProgress(),
    toastTimer: null,
    winDelayTimer: null,
    lastFrame: performance.now(),
    inputLockedUntil: 0,
  };

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return { solved: {}, muted: false };
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(app.progress));
    } catch (_) {}
  }

  function starsForMoves(moves, par) {
    if (moves <= par) return 3;
    if (moves <= par + Math.max(3, Math.round(par * 0.35))) return 2;
    return 1;
  }

  function updateTitleProgress() {
    const count = Object.keys(app.progress.solved || {}).length;
    dom.titleProgress.textContent = `${count} / ${Levels.length} chambers solved`;
  }

  function showToast(text, duration = 3400) {
    if (app.toastTimer) clearTimeout(app.toastTimer);
    if (!text) {
      dom.toast.classList.add('hidden');
      return;
    }
    dom.toast.textContent = text;
    dom.toast.classList.remove('hidden');
    app.toastTimer = setTimeout(() => {
      dom.toast.classList.add('hidden');
    }, duration);
  }

  function loadLevel(index, showHint = true) {
    if (app.winDelayTimer) {
      clearTimeout(app.winDelayTimer);
      app.winDelayTimer = null;
    }
    app.levelIndex = ((index % Levels.length) + Levels.length) % Levels.length;
    app.state = Engine.createState(Levels[app.levelIndex], app.levelIndex);
    app.history = [];
    renderer.clearEffects();
    renderer.hoverRoom = null;
    renderer.hoverBtn = null;
    ensureValidSelection();
    updateHUD();
    if (showHint && Levels[app.levelIndex].hint) {
      showToast(Levels[app.levelIndex].hint, 4200);
    } else {
      showToast('');
    }
  }

  function ensureValidSelection() {
    const s = app.state;
    if (!s) return;
    const cur = s.rooms[s.selectedRoom.rr] && s.rooms[s.selectedRoom.rr][s.selectedRoom.rc];
    if (cur && !cur.locked) return;
    const unlocked = Engine.getUnlockedRoomCoords(s);
    if (unlocked.length > 0) {
      s.selectedRoom = { rr: unlocked[0].rr, rc: unlocked[0].rc };
    }
  }

  function updateHUD() {
    const lvl = Levels[app.levelIndex];
    const s = app.state;
    dom.levelNum.textContent = String(app.levelIndex + 1).padStart(2, '0');
    dom.levelName.textContent = lvl.name;
    dom.moves.textContent = String(s.moves);
    dom.par.textContent = String(lvl.par);
    dom.btnUndo.disabled = app.history.length === 0 || app.mode !== 'playing';

    if (s.totalKeys > 0) {
      dom.keysPill.classList.remove('hidden');
      dom.keys.textContent = `${s.keysCollected}/${s.totalKeys}`;
    } else {
      dom.keysPill.classList.add('hidden');
    }

    dom.iconSoundOn.classList.toggle('hidden', Audio.muted);
    dom.iconSoundOff.classList.toggle('hidden', !Audio.muted);
  }

  function setMode(mode) {
    if (mode === 'levels') {
      app.prevMode = app.mode;
    }
    app.mode = mode;
    dom.titleOverlay.classList.toggle('hidden', mode !== 'title');
    dom.levelsOverlay.classList.toggle('hidden', mode !== 'levels');
    dom.winOverlay.classList.toggle('hidden', mode !== 'win');
    dom.hud.classList.toggle('hidden', mode === 'title');
    dom.controlsBar.classList.toggle('hidden', mode !== 'playing');
    updateHUD();
  }

  function openLevelsModal() {
    Audio.unlock();
    Audio.playClick();
    buildLevelsGrid();
    setMode('levels');
  }

  function buildLevelsGrid() {
    dom.levelsGrid.innerHTML = '';
    Levels.forEach((lvl, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'level-tile';
      if (idx === app.levelIndex) btn.classList.add('current');
      const rec = app.progress.solved[idx];
      if (rec) btn.classList.add('solved');

      const starsHtml = [1, 2, 3]
        .map((n) => `<span class="${rec && rec.stars >= n ? 'earned' : ''}">★</span>`)
        .join('');

      btn.innerHTML = `
        <span class="level-tile-num">${String(idx + 1).padStart(2, '0')}</span>
        <span class="level-tile-name">${lvl.name}</span>
        <span class="level-tile-stars">${starsHtml}</span>
      `;
      btn.addEventListener('click', () => {
        Audio.playClick();
        loadLevel(idx, true);
        setMode('playing');
      });
      dom.levelsGrid.appendChild(btn);
    });
  }

  function handleActionEvents(events) {
    if (!events) return;

    if (events.doorAligned) {
      Audio.playDoorAlign();
      renderer.spawnSeamFlash(app.state);
    }

    if (events.push) {
      Audio.playPush();
      renderer.triggerEntityMove(`crate-${events.push.id}`, events.push.from, events.push.to, 0.12, 'walk');
      const toPos = renderer.cellCenter(events.push.to.rr, events.push.to.rc, events.push.to.r, events.push.to.c);
      renderer.spawnDust(toPos.x, toPos.y + renderer.layout.tileSize * 0.34, 4);
    }

    if (events.walk) {
      if (!events.push) Audio.playStep();
      renderer.triggerEntityMove('player', events.walk.from, events.walk.to, 0.11, 'walk');
      const fp = renderer.cellCenter(events.walk.from.rr, events.walk.from.rc, events.walk.from.r, events.walk.from.c);
      renderer.spawnDust(fp.x, fp.y + renderer.layout.tileSize * 0.34, 3);
    }

    if (events.falls && events.falls.length > 0) {
      let maxDist = 0;
      for (const f of events.falls) {
        maxDist = Math.max(maxDist, f.dist);
        const dur = Math.min(0.28, 0.11 + f.dist * 0.032);
        const key = f.kind === 'player' ? 'player' : `crate-${f.id}`;
        renderer.triggerEntityMove(key, f.from, f.to, dur, 'fall');

        // Schedule landing dust slightly after fall finishes
        const landPos = renderer.cellCenter(f.to.rr, f.to.rc, f.to.r, f.to.c);
        setTimeout(() => {
          renderer.spawnDust(landPos.x, landPos.y + renderer.layout.tileSize * 0.35, 6 + f.dist);
          if (f.kind === 'player') renderer.playerSquash = Math.min(1, 0.45 + f.dist * 0.12);
          Audio.playLand(f.dist);
          if (f.dist >= 3) renderer.triggerShake(Math.min(5, f.dist * 1.1), 0.14);
        }, Math.round(dur * 1000));
      }
      if (maxDist >= 1) {
        app.inputLockedUntil = Math.max(app.inputLockedUntil, performance.now() + Math.min(260, 110 + maxDist * 28));
      }
    }

    if (events.keysCollected && events.keysCollected.length > 0) {
      Audio.playKey();
      for (const k of events.keysCollected) {
        const kp = renderer.cellCenter(k.rr, k.rc, k.r, k.c);
        renderer.spawnSparkles(kp.x, kp.y, 18, '#ffe07d');
      }
      if (app.state.keysCollected >= app.state.totalKeys) {
        showToast('Exit Arch unlocked!', 2200);
      }
    }

    if (events.plateChanges && events.plateChanges.length > 0) {
      const anyActive = events.plateChanges.some((c) => c.active);
      Audio.playPlate(anyActive);
    }
  }

  function handleWin() {
    const lvl = Levels[app.levelIndex];
    const moves = app.state.moves;
    const stars = starsForMoves(moves, lvl.par);
    const prev = app.progress.solved[app.levelIndex];
    const bestMoves = prev ? Math.min(prev.best, moves) : moves;
    const bestStars = prev ? Math.max(prev.stars, stars) : stars;
    app.progress.solved[app.levelIndex] = { best: bestMoves, stars: bestStars };
    saveProgress();
    updateTitleProgress();

    Audio.playWin();
    const pp = renderer.cellCenter(app.state.player.rr, app.state.player.rc, app.state.player.r, app.state.player.c);
    renderer.spawnSparkles(pp.x, pp.y, 28, '#ffda78');
    renderer.spawnSparkles(pp.x, pp.y, 18, '#6ce8df');

    app.winDelayTimer = setTimeout(() => {
      app.winDelayTimer = null;
      const isFinal = app.levelIndex === Levels.length - 1;
      dom.winLevelLabel.textContent = `Chamber ${String(app.levelIndex + 1).padStart(2, '0')} · ${lvl.name}`;
      dom.winTitle.textContent = isFinal ? 'Grand Master!' : 'Aligned!';
      dom.winMoves.textContent = String(moves);
      dom.winPar.textContent = String(lvl.par);
      dom.winBest.textContent = String(bestMoves);
      dom.btnNext.textContent = isFinal ? 'Play Again' : 'Next Chamber';

      dom.winStars.innerHTML = [1, 2, 3]
        .map((n) => `<span class="star-glyph ${stars >= n ? 'earned' : ''}">★</span>`)
        .join('');

      setMode('win');
    }, 520);
  }

  function tryMove(dc) {
    if (app.mode !== 'playing' || !app.state || app.state.won) return;
    if (performance.now() < app.inputLockedUntil) return;
    Audio.unlock();

    const snap = Engine.cloneState(app.state);
    const res = Engine.movePlayer(app.state, dc);
    if (!res.ok) {
      if (res.reason === 'blocked') Audio.playBlocked();
      return;
    }

    app.history.push(snap);
    app.inputLockedUntil = performance.now() + 95;
    handleActionEvents(res.events);
    ensureValidSelection();
    updateHUD();

    if (res.won) handleWin();
  }

  function tryRotate(rr, rc, dir) {
    if (app.mode !== 'playing' || !app.state || app.state.won) return;
    if (performance.now() < app.inputLockedUntil) return;
    Audio.unlock();

    const room = Engine.getRoom(app.state, rr, rc);
    if (!room) return;
    if (room.locked) {
      Audio.playBlocked();
      renderer.triggerLockedBump(rr, rc);
      showToast('This stone chamber is bolted in place.', 1800);
      return;
    }

    const snap = Engine.cloneState(app.state);
    const res = Engine.rotateRoom(app.state, rr, rc, dir);
    if (!res.ok) {
      Audio.playBlocked();
      return;
    }

    app.history.push(snap);
    Audio.playRotate(dir);
    renderer.triggerRoomRotate(rr, rc, dir);
    app.inputLockedUntil = performance.now() + 210;
    handleActionEvents(res.events);
    updateHUD();

    if (res.won) handleWin();
  }

  function cycleSelectedRoom(step = 1) {
    if (app.mode !== 'playing' || !app.state) return;
    const unlocked = Engine.getUnlockedRoomCoords(app.state);
    if (unlocked.length <= 1) return;
    const cur = app.state.selectedRoom;
    let idx = unlocked.findIndex((u) => u.rr === cur.rr && u.rc === cur.rc);
    idx = (idx + step + unlocked.length) % unlocked.length;
    app.state.selectedRoom = { rr: unlocked[idx].rr, rc: unlocked[idx].rc };
    Audio.unlock();
    Audio.playClick();
  }

  function undo() {
    if (app.mode !== 'playing' || app.history.length === 0) return;
    Audio.unlock();
    Audio.playUndo();
    app.state = app.history.pop();
    renderer.clearEffects();
    ensureValidSelection();
    updateHUD();
  }

  function resetLevel() {
    if (app.mode !== 'playing' && app.mode !== 'win') return;
    Audio.unlock();
    Audio.playClick();
    loadLevel(app.levelIndex, false);
    setMode('playing');
  }

  function bindEvents() {
    const handleResize = () => renderer.resize(window.innerWidth, window.innerHeight);
    window.addEventListener('resize', handleResize);
    handleResize();

    // Title & Modals
    dom.btnPlay.addEventListener('click', () => {
      Audio.unlock();
      Audio.playClick();
      // Continue at first unsolved level if any
      let startIdx = 0;
      for (let i = 0; i < Levels.length; i++) {
        if (!app.progress.solved[i]) {
          startIdx = i;
          break;
        }
      }
      loadLevel(startIdx, true);
      setMode('playing');
    });

    dom.btnTitleLevels.addEventListener('click', openLevelsModal);
    dom.btnLevels.addEventListener('click', openLevelsModal);
    dom.btnCloseLevels.addEventListener('click', () => {
      Audio.playClick();
      setMode(app.prevMode === 'playing' ? 'playing' : 'title');
    });

    dom.btnUndo.addEventListener('click', undo);
    dom.btnReset.addEventListener('click', resetLevel);
    dom.btnMute.addEventListener('click', () => {
      const muted = Audio.toggleMute();
      app.progress.muted = muted;
      saveProgress();
      updateHUD();
    });

    dom.btnNext.addEventListener('click', () => {
      Audio.playClick();
      loadLevel(app.levelIndex + 1, true);
      setMode('playing');
    });
    dom.btnReplay.addEventListener('click', () => {
      Audio.playClick();
      loadLevel(app.levelIndex, false);
      setMode('playing');
    });

    // Keyboard controls
    window.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase();

      if (app.mode === 'title') {
        if (key === 'enter' || key === ' ') {
          e.preventDefault();
          dom.btnPlay.click();
        }
        return;
      }

      if (app.mode === 'win') {
        if (key === 'enter' || key === ' ') {
          e.preventDefault();
          dom.btnNext.click();
        } else if (key === 'r') {
          dom.btnReplay.click();
        }
        return;
      }

      if (app.mode === 'levels') {
        if (key === 'escape' || key === 'l') {
          e.preventDefault();
          dom.btnCloseLevels.click();
        }
        return;
      }

      // Playing mode
      if (key === 'arrowleft' || key === 'a') {
        e.preventDefault();
        tryMove(-1);
      } else if (key === 'arrowright' || key === 'd') {
        e.preventDefault();
        tryMove(1);
      } else if (key === 'q') {
        e.preventDefault();
        tryRotate(app.state.selectedRoom.rr, app.state.selectedRoom.rc, -1);
      } else if (key === 'e') {
        e.preventDefault();
        tryRotate(app.state.selectedRoom.rr, app.state.selectedRoom.rc, 1);
      } else if (key === 'tab') {
        e.preventDefault();
        cycleSelectedRoom(e.shiftKey ? -1 : 1);
      } else if (key === 'z' || key === 'backspace') {
        e.preventDefault();
        undo();
      } else if (key === 'r') {
        e.preventDefault();
        resetLevel();
      } else if (key === 'l') {
        e.preventDefault();
        openLevelsModal();
      } else if (key === 'm') {
        e.preventDefault();
        dom.btnMute.click();
      } else if (key >= '1' && key <= '9') {
        const unlocked = Engine.getUnlockedRoomCoords(app.state);
        const idx = Number(key) - 1;
        if (idx < unlocked.length) {
          app.state.selectedRoom = { rr: unlocked[idx].rr, rc: unlocked[idx].rc };
          Audio.unlock();
          Audio.playClick();
        }
      }
    });

    // Mouse hover & click on rooms
    dom.canvas.addEventListener('mousemove', (e) => {
      if (app.mode !== 'playing') {
        renderer.hoverRoom = null;
        renderer.hoverBtn = null;
        dom.canvas.style.cursor = 'default';
        return;
      }
      const rect = dom.canvas.getBoundingClientRect();
      const hit = renderer.hitTest(e.clientX - rect.left, e.clientY - rect.top, app.state);
      renderer.hoverRoom = hit.room;
      renderer.hoverBtn = hit.btn;
      if (hit.btn) {
        dom.canvas.style.cursor = 'pointer';
      } else if (hit.room) {
        const rm = Engine.getRoom(app.state, hit.room.rr, hit.room.rc);
        dom.canvas.style.cursor = rm && !rm.locked ? 'pointer' : 'not-allowed';
      } else {
        dom.canvas.style.cursor = 'default';
      }
    });

    dom.canvas.addEventListener('mouseleave', () => {
      renderer.hoverRoom = null;
      renderer.hoverBtn = null;
      dom.canvas.style.cursor = 'default';
    });

    dom.canvas.addEventListener('click', (e) => {
      if (app.mode !== 'playing') return;
      const rect = dom.canvas.getBoundingClientRect();
      const hit = renderer.hitTest(e.clientX - rect.left, e.clientY - rect.top, app.state);
      if (hit.btn) {
        tryRotate(hit.btn.rr, hit.btn.rc, hit.btn.dir);
        return;
      }
      if (hit.room) {
        const rm = Engine.getRoom(app.state, hit.room.rr, hit.room.rc);
        if (!rm) return;
        if (rm.locked) {
          Audio.unlock();
          Audio.playBlocked();
          renderer.triggerLockedBump(hit.room.rr, hit.room.rc);
          showToast('This stone chamber is bolted in place.', 1800);
          return;
        }
        // Left-clicking room center rotates CW (Shift+click or right-click rotates CCW)
        app.state.selectedRoom = { rr: hit.room.rr, rc: hit.room.rc };
        tryRotate(hit.room.rr, hit.room.rc, e.shiftKey ? -1 : 1);
      }
    });

    dom.canvas.addEventListener('contextmenu', (e) => {
      if (app.mode !== 'playing') return;
      const rect = dom.canvas.getBoundingClientRect();
      const hit = renderer.hitTest(e.clientX - rect.left, e.clientY - rect.top, app.state);
      if (hit.room) {
        e.preventDefault();
        tryRotate(hit.room.rr, hit.room.rc, -1);
      }
    });
  }

  function loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - app.lastFrame) / 1000));
    app.lastFrame = now;
    renderer.update(dt);
    renderer.render(app.state, { showControls: app.mode === 'playing' });
    requestAnimationFrame(loop);
  }

  function init() {
    Audio.setMuted(Boolean(app.progress.muted));
    loadLevel(0, false);
    updateTitleProgress();
    setMode('title');
    bindEvents();
    app.lastFrame = performance.now();
    requestAnimationFrame(loop);
  }

  init();
})();
