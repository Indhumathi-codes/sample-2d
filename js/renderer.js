/* High-craft HTML5 Canvas 2D renderer for Rotating Rooms.
 * Features procedural stone grain, clockwork blueprint backdrop, beveled rooms,
 * glowing aligned doorway seams, conduit wires, particles, and smooth animations.
 */
(function (root) {
  'use strict';

  const { N, DOOR_IDX, TILE, areDoorsAligned } = window.RREngine;

  const COLORS = {
    bgCenter: '#23343e',
    bgEdge: '#121a20',
    gridLine: 'rgba(212, 164, 77, 0.045)',
    gridMajor: 'rgba(212, 164, 77, 0.09)',
    roomInteriorA: '#f2e8d4',
    roomInteriorB: '#e3d4b6',
    roomFrameLight: '#dcc9a5',
    roomFrameMid: '#9a8361',
    roomFrameDark: '#4f412e',
    lockedFrameLight: '#7b858d',
    lockedFrameMid: '#4f575e',
    lockedFrameDark: '#2c3237',
    blockTop: '#767f86',
    blockFace: '#565d63',
    blockDark: '#383e43',
    seamGlow: '#f6cf73',
    amber: '#e39a2b',
    amberBright: '#ffcb6b',
    teal: '#2faea5',
    tealBright: '#6ce8df',
    woodLight: '#b97e46',
    woodMid: '#8a582d',
    woodDark: '#5b3719',
    brass: '#d8a84e',
    brassBright: '#f6d586',
    brassDark: '#7a5920',
  };

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function easeOutBack(t) {
    const c1 = 1.35;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  function easeInQuad(t) {
    return t * t;
  }

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.width = 1280;
      this.height = 720;
      this.dpr = 1;
      this.layout = null;

      this.grainPattern = this._buildGrainPattern();
      this.particles = [];
      this.roomAnims = new Map();     // key "rr,rc" -> { angle, startAngle, elapsed, duration, dir }
      this.entityAnims = new Map();   // key "player" | "crate-id" -> { from, to, elapsed, duration, kind }
      this.seamFlashes = [];          // { x, y, horiz, alpha }
      this.shakeTime = 0;
      this.shakeMag = 0;
      this.time = 0;
      this.hoverRoom = null;          // { rr, rc }
      this.hoverBtn = null;           // { rr, rc, dir }
      this.lockedShake = new Map();   // key "rr,rc" -> elapsed
      this.playerSquash = 0;          // 0..1 squash bounce
      this.blinkTimer = 2.6;
      this.isBlinking = false;
    }

    _buildGrainPattern() {
      const off = document.createElement('canvas');
      off.width = 96;
      off.height = 96;
      const c = off.getContext('2d');
      for (let i = 0; i < 420; i++) {
        const x = Math.random() * 96;
        const y = Math.random() * 96;
        const r = Math.random() * 1.4 + 0.3;
        c.fillStyle = Math.random() > 0.5 ? 'rgba(110, 88, 56, 0.045)' : 'rgba(255, 250, 235, 0.05)';
        c.fillRect(x, y, r, r);
      }
      return this.ctx.createPattern(off, 'repeat');
    }

    resize(w, h) {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = Math.max(320, w);
      this.height = Math.max(240, h);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.canvas.style.width = this.width + 'px';
      this.canvas.style.height = this.height + 'px';
    }

    clearEffects() {
      this.particles.length = 0;
      this.roomAnims.clear();
      this.entityAnims.clear();
      this.seamFlashes.length = 0;
      this.lockedShake.clear();
      this.shakeTime = 0;
      this.playerSquash = 0;
    }

    computeLayout(state) {
      const padTop = 78;
      const padBottom = 64;
      const padSide = 56;
      const availW = Math.max(260, this.width - padSide * 2);
      const availH = Math.max(220, this.height - padTop - padBottom);

      // Room unit proportions in terms of tileSize:
      // interior = 5 * T, frame each side = 0.34 * T, gap between rooms = 0.40 * T
      const frameRatio = 0.34;
      const gapRatio = 0.42;
      const roomSpanTiles = N + frameRatio * 2;
      const totalColsT = state.cols * roomSpanTiles + (state.cols - 1) * gapRatio;
      const totalRowsT = state.rows * roomSpanTiles + (state.rows - 1) * gapRatio;

      const tileSize = Math.floor(Math.min(availW / totalColsT, availH / totalRowsT, 62));
      const frame = Math.max(8, Math.round(tileSize * frameRatio));
      const gap = Math.max(10, Math.round(tileSize * gapRatio));
      const interior = tileSize * N;
      const roomSize = interior + frame * 2;
      const boardW = state.cols * roomSize + (state.cols - 1) * gap;
      const boardH = state.rows * roomSize + (state.rows - 1) * gap;
      const originX = Math.round((this.width - boardW) / 2);
      const originY = Math.round(padTop + (availH - boardH) / 2);

      this.layout = {
        tileSize,
        frame,
        gap,
        interior,
        roomSize,
        boardW,
        boardH,
        originX,
        originY,
      };
      return this.layout;
    }

    roomRect(rr, rc) {
      const L = this.layout;
      const x = L.originX + rc * (L.roomSize + L.gap);
      const y = L.originY + rr * (L.roomSize + L.gap);
      return {
        x,
        y,
        w: L.roomSize,
        h: L.roomSize,
        ix: x + L.frame,
        iy: y + L.frame,
        iw: L.interior,
        ih: L.interior,
        cx: x + L.roomSize / 2,
        cy: y + L.roomSize / 2,
      };
    }

    cellCenter(rr, rc, r, c) {
      const L = this.layout;
      const rect = this.roomRect(rr, rc);
      return {
        x: rect.ix + (c + 0.5) * L.tileSize,
        y: rect.iy + (r + 0.5) * L.tileSize,
      };
    }

    getRotateButtons(rr, rc) {
      const rect = this.roomRect(rr, rc);
      const r = Math.max(13, Math.min(18, this.layout.tileSize * 0.34));
      const inset = r * 0.15;
      return [
        { dir: -1, x: rect.x + inset, y: rect.y + inset, r },
        { dir: 1, x: rect.x + rect.w - inset, y: rect.y + inset, r },
      ];
    }

    hitTest(mx, my, state) {
      if (!this.layout || !state) return { room: null, btn: null };

      // Check hovered/selected room buttons first so clicks are forgiving
      for (let rr = 0; rr < state.rows; rr++) {
        for (let rc = 0; rc < state.cols; rc++) {
          const room = state.rooms[rr][rc];
          if (!room || room.locked) continue;
          const btns = this.getRotateButtons(rr, rc);
          for (const b of btns) {
            const dx = mx - b.x;
            const dy = my - b.y;
            if (dx * dx + dy * dy <= (b.r + 6) * (b.r + 6)) {
              return { room: { rr, rc }, btn: { rr, rc, dir: b.dir } };
            }
          }
        }
      }

      for (let rr = 0; rr < state.rows; rr++) {
        for (let rc = 0; rc < state.cols; rc++) {
          const room = state.rooms[rr][rc];
          if (!room) continue;
          const rect = this.roomRect(rr, rc);
          if (mx >= rect.x && mx <= rect.x + rect.w && my >= rect.y && my <= rect.y + rect.h) {
            return { room: { rr, rc }, btn: null };
          }
        }
      }
      return { room: null, btn: null };
    }

    triggerRoomRotate(rr, rc, dir) {
      const key = `${rr},${rc}`;
      // Start visually from -90 deg (opposite of new snapped grid) and spring smoothly to 0
      const existing = this.roomAnims.get(key);
      const baseAngle = existing ? existing.currentAngle : 0;
      const startAngle = baseAngle - dir * (Math.PI / 2);
      this.roomAnims.set(key, {
        startAngle,
        currentAngle: startAngle,
        elapsed: 0,
        duration: 0.25,
        dir,
      });
    }

    triggerLockedBump(rr, rc) {
      this.lockedShake.set(`${rr},${rc}`, 0.26);
    }

    triggerEntityMove(key, from, to, duration, kind = 'walk') {
      this.entityAnims.set(key, { from, to, elapsed: 0, duration, kind });
    }

    triggerShake(mag, duration = 0.16) {
      this.shakeMag = Math.max(this.shakeMag, mag);
      this.shakeTime = Math.max(this.shakeTime, duration);
    }

    spawnDust(x, y, count = 6, color = 'rgba(235, 222, 194, 0.72)') {
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI * (0.1 + Math.random() * 0.8);
        const speed = 18 + Math.random() * 48;
        this.particles.push({
          x: x + (Math.random() - 0.5) * 14,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 8,
          r: 2 + Math.random() * 3,
          life: 0,
          maxLife: 0.28 + Math.random() * 0.24,
          color,
          gravity: 80,
        });
      }
    }

    spawnSparkles(x, y, count = 16, color = '#ffda78') {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.3;
        const speed = 45 + Math.random() * 90;
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 18,
          r: 2 + Math.random() * 3.2,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.35,
          color,
          gravity: 110,
        });
      }
    }

    spawnSeamFlash(state) {
      if (!this.layout) return;
      for (let rr = 0; rr < state.rows; rr++) {
        for (let rc = 0; rc < state.cols; rc++) {
          if (!state.rooms[rr][rc]) continue;
          if (areDoorsAligned(state, rr, rc, 'E')) {
            const a = this.roomRect(rr, rc);
            const b = this.roomRect(rr, rc + 1);
            this.seamFlashes.push({
              x: (a.x + a.w + b.x) / 2,
              y: a.iy + (DOOR_IDX + 0.5) * this.layout.tileSize,
              horiz: true,
              alpha: 0.75,
            });
          }
          if (areDoorsAligned(state, rr, rc, 'S')) {
            const a = this.roomRect(rr, rc);
            const b = this.roomRect(rr + 1, rc);
            this.seamFlashes.push({
              x: a.ix + (DOOR_IDX + 0.5) * this.layout.tileSize,
              y: (a.y + a.h + b.y) / 2,
              horiz: false,
              alpha: 0.75,
            });
          }
        }
      }
    }

    update(dt) {
      this.time += dt;

      // Occasional cute eye blink
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        if (!this.isBlinking) {
          this.isBlinking = true;
          this.blinkTimer = 0.12;
        } else {
          this.isBlinking = false;
          this.blinkTimer = 2.4 + Math.random() * 2.8;
        }
      }

      if (this.playerSquash > 0) {
        this.playerSquash = Math.max(0, this.playerSquash - dt * 4.5);
      }

      if (this.shakeTime > 0) {
        this.shakeTime = Math.max(0, this.shakeTime - dt);
        if (this.shakeTime === 0) this.shakeMag = 0;
      }

      // Room rotation springs
      for (const [k, anim] of this.roomAnims.entries()) {
        anim.elapsed += dt;
        const t = Math.min(1, anim.elapsed / anim.duration);
        anim.currentAngle = anim.startAngle * (1 - easeOutBack(t));
        if (t >= 1) this.roomAnims.delete(k);
      }

      // Locked bump shake
      for (const [k, rem] of this.lockedShake.entries()) {
        const next = rem - dt;
        if (next <= 0) this.lockedShake.delete(k);
        else this.lockedShake.set(k, next);
      }

      // Entity movement/fall tweens
      for (const [k, anim] of this.entityAnims.entries()) {
        anim.elapsed += dt;
        if (anim.elapsed >= anim.duration) {
          this.entityAnims.delete(k);
        }
      }

      // Particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          this.particles.splice(i, 1);
          continue;
        }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      // Seam flashes
      for (let i = this.seamFlashes.length - 1; i >= 0; i--) {
        this.seamFlashes[i].alpha -= dt * 1.8;
        if (this.seamFlashes[i].alpha <= 0) this.seamFlashes.splice(i, 1);
      }
    }

    isAnimatingRooms() {
      return this.roomAnims.size > 0;
    }

    render(state, options = {}) {
      const ctx = this.ctx;
      const showControls = options.showControls !== false;
      this.computeLayout(state);

      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      this._drawBackdrop(ctx);

      // Subtle camera shake on heavy landings
      if (this.shakeTime > 0) {
        const amp = this.shakeMag * (this.shakeTime / 0.16);
        ctx.translate((Math.random() - 0.5) * amp * 2, (Math.random() - 0.5) * amp * 2);
      }

      // 1. Draw conduit lines connecting plates to matching gates (under rooms slightly / between seams)
      this._drawConduits(ctx, state);

      // 2. Draw aligned doorway glowing bridges between stationary rooms
      this._drawAlignedBridges(ctx, state);

      // 3. Draw rooms: stationary first, then actively rotating rooms elevated on top
      const rotatingList = [];
      for (let rr = 0; rr < state.rows; rr++) {
        for (let rc = 0; rc < state.cols; rc++) {
          const room = state.rooms[rr][rc];
          if (!room) continue;
          const key = `${rr},${rc}`;
          if (this.roomAnims.has(key)) {
            rotatingList.push({ room, key });
          } else {
            this._drawRoom(ctx, state, room, 0, false);
          }
        }
      }
      for (const item of rotatingList) {
        const anim = this.roomAnims.get(item.key);
        this._drawRoom(ctx, state, item.room, anim.currentAngle, true);
      }

      // 4. Draw crates & player on top (so entities visibly glide across room seams when falling/walking!)
      this._drawCrates(ctx, state);
      this._drawPlayer(ctx, state);

      // 5. Seam alignment flashes
      this._drawSeamFlashes(ctx);

      // 6. Particles
      this._drawParticles(ctx);

      // 7. Selection brackets & interactive corner rotation controls
      if (showControls) {
        this._drawRoomControls(ctx, state);
      }

      ctx.restore();
    }

    _drawBackdrop(ctx) {
      const grad = ctx.createRadialGradient(
        this.width * 0.5, this.height * 0.44, 40,
        this.width * 0.5, this.height * 0.5, Math.max(this.width, this.height) * 0.72
      );
      grad.addColorStop(0, COLORS.bgCenter);
      grad.addColorStop(1, COLORS.bgEdge);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.width, this.height);

      // Subtle architectural blueprint grid
      const minor = 32;
      ctx.lineWidth = 1;
      ctx.strokeStyle = COLORS.gridLine;
      ctx.beginPath();
      for (let x = (this.width / 2) % minor; x < this.width; x += minor) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, this.height);
      }
      for (let y = (this.height / 2) % minor; y < this.height; y += minor) {
        ctx.moveTo(0, y);
        ctx.lineTo(this.width, y);
      }
      ctx.stroke();

      const major = 128;
      ctx.strokeStyle = COLORS.gridMajor;
      ctx.beginPath();
      for (let x = (this.width / 2) % major; x < this.width; x += major) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, this.height);
      }
      for (let y = (this.height / 2) % major; y < this.height; y += major) {
        ctx.moveTo(0, y);
        ctx.lineTo(this.width, y);
      }
      ctx.stroke();

      // Delicate rotating astronomical clockwork watermark behind the board
      const cx = this.width / 2;
      const cy = this.height / 2;
      const rad = Math.min(this.width, this.height) * 0.46;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.time * 0.018);
      ctx.strokeStyle = 'rgba(212, 164, 77, 0.055)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, rad * 0.88, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 24; i++) {
        const a = (Math.PI * 2 * i) / 24;
        const inner = i % 3 === 0 ? rad * 0.82 : rad * 0.88;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawConduits(ctx, state) {
      const pairs = [
        { plate: TILE.PLATE_AMBER, gate: TILE.GATE_AMBER, active: state.platesActive.amber, color: COLORS.amberBright, dim: 'rgba(227, 154, 43, 0.25)' },
        { plate: TILE.PLATE_TEAL, gate: TILE.GATE_TEAL, active: state.platesActive.teal, color: COLORS.tealBright, dim: 'rgba(47, 174, 165, 0.25)' },
      ];

      for (const pair of pairs) {
        const plates = [];
        const gates = [];
        for (let rr = 0; rr < state.rows; rr++) {
          for (let rc = 0; rc < state.cols; rc++) {
            const room = state.rooms[rr][rc];
            if (!room) continue;
            for (let r = 0; r < N; r++) {
              for (let c = 0; c < N; c++) {
                if (room.cells[r][c] === pair.plate) plates.push(this.cellCenter(rr, rc, r, c));
                if (room.cells[r][c] === pair.gate) gates.push(this.cellCenter(rr, rc, r, c));
              }
            }
          }
        }
        if (!plates.length || !gates.length) continue;

        ctx.save();
        ctx.strokeStyle = pair.active ? pair.color : pair.dim;
        ctx.lineWidth = pair.active ? 2.8 : 2;
        ctx.setLineDash(pair.active ? [8, 6] : [5, 8]);
        ctx.lineDashOffset = pair.active ? -this.time * 28 : 0;
        for (const p of plates) {
          for (const g of gates) {
            const mx = (p.x + g.x) / 2;
            const my = (p.y + g.y) / 2 - 22;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.quadraticCurveTo(mx, my, g.x, g.y);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    }

    _drawAlignedBridges(ctx, state) {
      const L = this.layout;
      const bridgeThick = L.tileSize * 0.92;

      for (let rr = 0; rr < state.rows; rr++) {
        for (let rc = 0; rc < state.cols; rc++) {
          const room = state.rooms[rr][rc];
          if (!room) continue;
          const selfKey = `${rr},${rc}`;

          // East seam
          if (areDoorsAligned(state, rr, rc, 'E') && !this.roomAnims.has(selfKey) && !this.roomAnims.has(`${rr},${rc + 1}`)) {
            const a = this.roomRect(rr, rc);
            const b = this.roomRect(rr, rc + 1);
            const y = a.iy + DOOR_IDX * L.tileSize;
            const g = ctx.createLinearGradient(a.ix + a.iw, y, b.ix, y);
            g.addColorStop(0, '#c8b490');
            g.addColorStop(0.5, '#f4d382');
            g.addColorStop(1, '#c8b490');
            ctx.fillStyle = g;
            ctx.fillRect(a.ix + a.iw - 2, y + (L.tileSize - bridgeThick) / 2, (b.ix - (a.ix + a.iw)) + 4, bridgeThick);

            // Subtle floor & ceiling trim bars on bridge
            ctx.fillStyle = COLORS.brassDark;
            ctx.fillRect(a.x + a.w - 3, y + (L.tileSize - bridgeThick) / 2 - 3, L.gap + 6, 3);
            ctx.fillRect(a.x + a.w - 3, y + (L.tileSize + bridgeThick) / 2, L.gap + 6, 3);
          }

          // South seam
          if (areDoorsAligned(state, rr, rc, 'S') && !this.roomAnims.has(selfKey) && !this.roomAnims.has(`${rr + 1},${rc}`)) {
            const a = this.roomRect(rr, rc);
            const b = this.roomRect(rr + 1, rc);
            const x = a.ix + DOOR_IDX * L.tileSize;
            const g = ctx.createLinearGradient(x, a.iy + a.ih, x, b.iy);
            g.addColorStop(0, '#c8b490');
            g.addColorStop(0.5, '#f4d382');
            g.addColorStop(1, '#c8b490');
            ctx.fillStyle = g;
            ctx.fillRect(x + (L.tileSize - bridgeThick) / 2, a.iy + a.ih - 2, bridgeThick, (b.iy - (a.iy + a.ih)) + 4);

            ctx.fillStyle = COLORS.brassDark;
            ctx.fillRect(x + (L.tileSize - bridgeThick) / 2 - 3, a.y + a.h - 3, 3, L.gap + 6);
            ctx.fillRect(x + (L.tileSize + bridgeThick) / 2, a.y + a.h - 3, 3, L.gap + 6);
          }
        }
      }
    }

    _drawRoom(ctx, state, room, angle, elevated) {
      const L = this.layout;
      const rect = this.roomRect(room.rr, room.rc);
      const lockedBump = this.lockedShake.get(`${room.rr},${room.rc}`) || 0;
      const bumpX = lockedBump > 0 ? Math.sin(lockedBump * 55) * 4 * (lockedBump / 0.26) : 0;

      ctx.save();
      ctx.translate(rect.cx + bumpX, rect.cy);
      if (angle !== 0) ctx.rotate(angle);
      if (elevated) {
        const lift = 1 + Math.min(0.055, Math.abs(Math.sin(angle * 2)) * 0.055);
        ctx.scale(lift, lift);
      }

      const hw = rect.w / 2;
      const hh = rect.h / 2;
      const ihw = rect.iw / 2;
      const ihh = rect.ih / 2;
      const rCorner = Math.max(6, L.frame * 0.65);

      // Drop shadow beneath room box
      ctx.save();
      ctx.shadowColor = elevated ? 'rgba(0, 0, 0, 0.56)' : 'rgba(0, 0, 0, 0.42)';
      ctx.shadowBlur = elevated ? 34 : 22;
      ctx.shadowOffsetX = elevated ? 0 : 4;
      ctx.shadowOffsetY = elevated ? 16 : 9;
      roundRect(ctx, -hw, -hh, rect.w, rect.h, rCorner);
      ctx.fillStyle = room.locked ? COLORS.lockedFrameDark : COLORS.roomFrameDark;
      ctx.fill();
      ctx.restore();

      // Beveled outer architectural frame
      const frameGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
      if (room.locked) {
        frameGrad.addColorStop(0, COLORS.lockedFrameLight);
        frameGrad.addColorStop(0.5, COLORS.lockedFrameMid);
        frameGrad.addColorStop(1, COLORS.lockedFrameDark);
      } else {
        frameGrad.addColorStop(0, COLORS.roomFrameLight);
        frameGrad.addColorStop(0.55, COLORS.roomFrameMid);
        frameGrad.addColorStop(1, COLORS.roomFrameDark);
      }
      roundRect(ctx, -hw, -hh, rect.w, rect.h, rCorner);
      ctx.fillStyle = frameGrad;
      ctx.fill();

      // Inner room parchment floor
      const intGrad = ctx.createLinearGradient(-ihw, -ihh, ihw, ihh);
      intGrad.addColorStop(0, COLORS.roomInteriorA);
      intGrad.addColorStop(1, COLORS.roomInteriorB);
      ctx.fillStyle = intGrad;
      ctx.fillRect(-ihw, -ihh, rect.iw, rect.ih);

      // Subtle tactile stone grain
      if (this.grainPattern) {
        ctx.fillStyle = this.grainPattern;
        ctx.fillRect(-ihw, -ihh, rect.iw, rect.ih);
      }

      // Faint tile grid lines inside room (helps judge alignment at a glance)
      ctx.strokeStyle = 'rgba(105, 84, 52, 0.1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i < N; i++) {
        const pos = -ihw + i * L.tileSize;
        ctx.moveTo(pos, -ihh);
        ctx.lineTo(pos, ihh);
        ctx.moveTo(-ihw, pos);
        ctx.lineTo(ihw, pos);
      }
      ctx.stroke();

      // Recessed ambient shadow along top/left inner rim
      const shadowTop = ctx.createLinearGradient(0, -ihh, 0, -ihh + L.tileSize * 0.45);
      shadowTop.addColorStop(0, 'rgba(65, 50, 30, 0.16)');
      shadowTop.addColorStop(1, 'rgba(65, 50, 30, 0)');
      ctx.fillStyle = shadowTop;
      ctx.fillRect(-ihw, -ihh, rect.iw, L.tileSize * 0.45);

      const shadowLeft = ctx.createLinearGradient(-ihw, 0, -ihw + L.tileSize * 0.38, 0);
      shadowLeft.addColorStop(0, 'rgba(65, 50, 30, 0.12)');
      shadowLeft.addColorStop(1, 'rgba(65, 50, 30, 0)');
      ctx.fillStyle = shadowLeft;
      ctx.fillRect(-ihw, -ihh, L.tileSize * 0.38, rect.ih);

      // Subtle inner brass hairline border
      ctx.strokeStyle = room.locked ? 'rgba(40, 46, 52, 0.5)' : 'rgba(120, 92, 48, 0.36)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-ihw, -ihh, rect.iw, rect.ih);

      // Doorway cutouts carved into the frame
      this._drawDoorways(ctx, state, room, elevated);

      // Locked rivets on bolted rooms
      if (room.locked) {
        const rivOffset = hw - L.frame * 0.5;
        const corners = [
          [-rivOffset, -rivOffset], [rivOffset, -rivOffset],
          [-rivOffset, rivOffset], [rivOffset, rivOffset],
        ];
        for (const [rx, ry] of corners) {
          ctx.beginPath();
          ctx.arc(rx, ry, Math.max(2.6, L.frame * 0.2), 0, Math.PI * 2);
          ctx.fillStyle = '#2a3035';
          ctx.fill();
          ctx.beginPath();
          ctx.arc(rx - 0.8, ry - 0.8, Math.max(1.2, L.frame * 0.08), 0, Math.PI * 2);
          ctx.fillStyle = '#9aa4ac';
          ctx.fill();
        }
      }

      // Draw static room interior cells (blocks, plates, gates, keys, exit)
      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          const tile = room.cells[r][c];
          if (tile === TILE.EMPTY) continue;
          const x = -ihw + c * L.tileSize;
          const y = -ihh + r * L.tileSize;
          this._drawCell(ctx, state, tile, x, y, L.tileSize, angle);
        }
      }

      ctx.restore();
    }

    _drawDoorways(ctx, state, room, elevated) {
      const L = this.layout;
      const hw = L.roomSize / 2;
      const doorW = L.tileSize * 0.92;
      const sides = [
        { dir: 'N', open: room.doors.N, rot: 0 },
        { dir: 'E', open: room.doors.E, rot: Math.PI / 2 },
        { dir: 'S', open: room.doors.S, rot: Math.PI },
        { dir: 'W', open: room.doors.W, rot: -Math.PI / 2 },
      ];

      for (const s of sides) {
        if (!s.open) continue;
        const aligned = !elevated && areDoorsAligned(state, room.rr, room.rc, s.dir);
        ctx.save();
        ctx.rotate(s.rot);

        // Carve opening out of the top frame edge
        ctx.fillStyle = aligned ? '#eed89c' : '#3d3730';
        ctx.fillRect(-doorW / 2, -hw - 1, doorW, L.frame + 3);

        if (aligned) {
          // Warm light spill inward when doors align
          const spill = ctx.createLinearGradient(0, -hw, 0, -hw + L.frame + L.tileSize * 0.65);
          spill.addColorStop(0, 'rgba(246, 207, 115, 0.72)');
          spill.addColorStop(1, 'rgba(246, 207, 115, 0)');
          ctx.fillStyle = spill;
          ctx.fillRect(-doorW / 2, -hw, doorW, L.frame + L.tileSize * 0.65);
        } else {
          // Blocked stone recess marker
          ctx.fillStyle = 'rgba(20, 16, 12, 0.35)';
          ctx.fillRect(-doorW / 2 + 3, -hw + 2, doorW - 6, L.frame - 3);
        }

        // Brass jamb posts on left & right of doorway
        ctx.fillStyle = aligned ? COLORS.brassBright : COLORS.brassDark;
        ctx.fillRect(-doorW / 2 - 3, -hw - 1, 3.5, L.frame + 3);
        ctx.fillRect(doorW / 2 - 0.5, -hw - 1, 3.5, L.frame + 3);

        ctx.restore();
      }
    }

    _drawCell(ctx, state, tile, x, y, s, roomAngle) {
      if (tile === TILE.WALL) {
        // Cast diagonal contact shadow
        ctx.fillStyle = 'rgba(56, 44, 28, 0.22)';
        ctx.fillRect(x + 4, y + 5, s, s);

        // Main carved block
        ctx.fillStyle = COLORS.blockFace;
        roundRect(ctx, x + 1, y + 1, s - 2, s - 2, Math.max(3, s * 0.1));
        ctx.fill();

        // Top highlight bevel
        ctx.fillStyle = COLORS.blockTop;
        roundRect(ctx, x + 2, y + 2, s - 4, s * 0.24, Math.max(2, s * 0.08));
        ctx.fill();

        // Bottom shadow bevel
        ctx.fillStyle = COLORS.blockDark;
        ctx.fillRect(x + 3, y + s - Math.max(4, s * 0.16), s - 6, Math.max(3, s * 0.13));

        // Subtle recessed stone cross detail
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + s * 0.18, y + s * 0.24, s * 0.64, s * 0.52);
        return;
      }

      if (tile === TILE.PLATE_AMBER || tile === TILE.PLATE_TEAL) {
        const isAmber = tile === TILE.PLATE_AMBER;
        const active = isAmber ? state.platesActive.amber : state.platesActive.teal;
        const color = isAmber ? COLORS.amber : COLORS.teal;
        const bright = isAmber ? COLORS.amberBright : COLORS.tealBright;
        const cx = x + s / 2;
        const cy = y + s / 2;

        // Recessed socket
        ctx.fillStyle = 'rgba(50, 42, 30, 0.24)';
        roundRect(ctx, x + s * 0.12, y + s * 0.12, s * 0.76, s * 0.76, s * 0.16);
        ctx.fill();

        // Pressure pad
        ctx.fillStyle = active ? bright : color;
        roundRect(ctx, x + s * 0.18, y + s * 0.18, s * 0.64, s * 0.64, s * 0.13);
        ctx.fill();

        // Inner emblem ring
        ctx.strokeStyle = active ? '#ffffff' : 'rgba(255,255,255,0.45)';
        ctx.lineWidth = active ? 2.4 : 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, s * 0.18, 0, Math.PI * 2);
        ctx.stroke();

        if (active) {
          ctx.save();
          ctx.strokeStyle = bright;
          ctx.globalAlpha = 0.45 + Math.sin(this.time * 5) * 0.2;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(cx, cy, s * 0.38, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        return;
      }

      if (tile === TILE.GATE_AMBER || tile === TILE.GATE_TEAL) {
        const isAmber = tile === TILE.GATE_AMBER;
        const open = isAmber ? state.platesActive.amber : state.platesActive.teal;
        const color = isAmber ? COLORS.amber : COLORS.teal;
        const bright = isAmber ? COLORS.amberBright : COLORS.tealBright;

        if (open) {
          // Open recessed tracks so players clearly see it's passable
          ctx.strokeStyle = color;
          ctx.globalAlpha = 0.42;
          ctx.lineWidth = 2;
          ctx.strokeRect(x + s * 0.08, y + s * 0.08, s * 0.84, s * 0.84);
          ctx.globalAlpha = 1;
          ctx.fillStyle = color;
          ctx.fillRect(x + 3, y + 3, 5, s - 6);
          ctx.fillRect(x + s - 8, y + 3, 5, s - 6);
        } else {
          // Solid locked brass/teal portcullis bars
          ctx.fillStyle = 'rgba(20, 20, 20, 0.25)';
          roundRect(ctx, x + 3, y + 4, s - 4, s - 4, 4);
          ctx.fill();

          ctx.fillStyle = color;
          roundRect(ctx, x + 2, y + 2, s - 4, s - 4, 4);
          ctx.fill();

          // Darker recessed interior with vertical bars
          ctx.fillStyle = 'rgba(22, 26, 30, 0.55)';
          ctx.fillRect(x + s * 0.14, y + s * 0.14, s * 0.72, s * 0.72);
          ctx.fillStyle = bright;
          const barW = Math.max(2.5, s * 0.085);
          for (let i = 0; i < 3; i++) {
            ctx.fillRect(x + s * (0.24 + i * 0.22), y + s * 0.12, barW, s * 0.76);
          }
          // Cross rail
          ctx.fillStyle = bright;
          ctx.fillRect(x + s * 0.1, y + s * 0.46, s * 0.8, Math.max(2.5, s * 0.08));
        }
        return;
      }

      if (tile === TILE.KEY) {
        const cx = x + s / 2;
        const cy = y + s / 2;
        ctx.save();
        ctx.translate(cx, cy);
        if (roomAngle !== 0) ctx.rotate(-roomAngle);
        const bob = Math.sin(this.time * 3.4) * (s * 0.07);
        ctx.translate(0, bob);

        // Soft glowing halo
        const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, s * 0.46);
        halo.addColorStop(0, 'rgba(255, 224, 122, 0.65)');
        halo.addColorStop(1, 'rgba(255, 224, 122, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.46, 0, Math.PI * 2);
        ctx.fill();

        // Sun key silhouette (angled nicely)
        ctx.rotate(-Math.PI / 6 + Math.sin(this.time * 2) * 0.08);
        ctx.strokeStyle = COLORS.brassDark;
        ctx.lineWidth = Math.max(4, s * 0.12);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-s * 0.13, 0, s * 0.14, 0, Math.PI * 2);
        ctx.moveTo(0, 0);
        ctx.lineTo(s * 0.27, 0);
        ctx.moveTo(s * 0.16, 0);
        ctx.lineTo(s * 0.16, s * 0.11);
        ctx.moveTo(s * 0.25, 0);
        ctx.lineTo(s * 0.25, s * 0.09);
        ctx.stroke();

        ctx.strokeStyle = COLORS.brassBright;
        ctx.lineWidth = Math.max(2.2, s * 0.068);
        ctx.beginPath();
        ctx.arc(-s * 0.13, 0, s * 0.14, 0, Math.PI * 2);
        ctx.moveTo(0, 0);
        ctx.lineTo(s * 0.27, 0);
        ctx.moveTo(s * 0.16, 0);
        ctx.lineTo(s * 0.16, s * 0.11);
        ctx.moveTo(s * 0.25, 0);
        ctx.lineTo(s * 0.25, s * 0.09);
        ctx.stroke();

        ctx.restore();
        return;
      }

      if (tile === TILE.EXIT) {
        const unlocked = state.keysCollected >= state.totalKeys;
        const cx = x + s / 2;
        const cy = y + s / 2;

        ctx.save();
        ctx.translate(cx, cy);
        if (roomAngle !== 0) ctx.rotate(-roomAngle);

        const aw = s * 0.82;
        const ah = s * 0.92;
        const topR = aw / 2;

        // Stone/brass outer arch
        ctx.beginPath();
        ctx.moveTo(-aw / 2, ah / 2);
        ctx.lineTo(-aw / 2, -ah / 2 + topR);
        ctx.arc(0, -ah / 2 + topR, topR, Math.PI, 0);
        ctx.lineTo(aw / 2, ah / 2);
        ctx.closePath();
        ctx.fillStyle = unlocked ? COLORS.brassBright : '#5c5347';
        ctx.fill();

        // Inner portal cavity
        const iw = aw * 0.72;
        const ih = ah * 0.82;
        const ir = iw / 2;
        ctx.beginPath();
        ctx.moveTo(-iw / 2, ah / 2 - 2);
        ctx.lineTo(-iw / 2, ah / 2 - ih + ir);
        ctx.arc(0, ah / 2 - ih + ir, ir, Math.PI, 0);
        ctx.lineTo(iw / 2, ah / 2 - 2);
        ctx.closePath();

        if (unlocked) {
          const pGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, ih * 0.7);
          pGrad.addColorStop(0, '#fff2bc');
          pGrad.addColorStop(0.5, COLORS.tealBright);
          pGrad.addColorStop(1, '#186366');
          ctx.fillStyle = pGrad;
          ctx.fill();

          // Luminous pulsing beacon ring
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 240, 180, 0.75)';
          ctx.lineWidth = 2;
          const pulse = 0.22 + ((this.time * 0.8) % 1) * 0.34;
          ctx.globalAlpha = 1 - ((this.time * 0.8) % 1);
          ctx.beginPath();
          ctx.arc(0, 0, s * pulse, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.fillStyle = '#20262b';
          ctx.fill();
          // Keyhole icon
          ctx.fillStyle = COLORS.brass;
          ctx.beginPath();
          ctx.arc(0, -s * 0.04, s * 0.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(-s * 0.05, 0);
          ctx.lineTo(s * 0.05, 0);
          ctx.lineTo(s * 0.09, s * 0.18);
          ctx.lineTo(-s * 0.09, s * 0.18);
          ctx.closePath();
          ctx.fill();
        }

        ctx.restore();
      }
    }

    _entityScreenPos(entity, animKey) {
      const anim = this.entityAnims.get(animKey);
      let pos = this.cellCenter(entity.rr, entity.rc, entity.r, entity.c);

      if (anim) {
        const a = this.cellCenter(anim.from.rr, anim.from.rc, anim.from.r, anim.from.c);
        const b = this.cellCenter(anim.to.rr, anim.to.rc, anim.to.r, anim.to.c);
        const t = Math.min(1, anim.elapsed / anim.duration);
        const ease = anim.kind === 'fall' ? easeInQuad(t) : easeOutCubic(t);
        pos = {
          x: a.x + (b.x - a.x) * ease,
          y: a.y + (b.y - a.y) * ease,
        };
      }

      // If riding inside an actively rotating room (and not falling), orbit around room center
      const roomAnim = this.roomAnims.get(`${entity.rr},${entity.rc}`);
      if (roomAnim && (!anim || anim.kind !== 'fall')) {
        const rect = this.roomRect(entity.rr, entity.rc);
        const dx = pos.x - rect.cx;
        const dy = pos.y - rect.cy;
        const cos = Math.cos(roomAnim.currentAngle);
        const sin = Math.sin(roomAnim.currentAngle);
        pos = {
          x: rect.cx + dx * cos - dy * sin,
          y: rect.cy + dx * sin + dy * cos,
        };
        return { x: pos.x, y: pos.y, angle: roomAnim.currentAngle };
      }

      return { x: pos.x, y: pos.y, angle: 0 };
    }

    _drawCrates(ctx, state) {
      const s = this.layout.tileSize * 0.86;
      for (const cr of state.crates) {
        const pos = this._entityScreenPos(cr, `crate-${cr.id}`);
        ctx.save();
        ctx.translate(pos.x, pos.y);
        ctx.rotate(pos.angle);

        // Contact shadow
        ctx.fillStyle = 'rgba(40, 28, 16, 0.28)';
        roundRect(ctx, -s / 2 + 2, -s / 2 + 4, s, s, 5);
        ctx.fill();

        // Outer wood frame
        const grad = ctx.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2);
        grad.addColorStop(0, COLORS.woodLight);
        grad.addColorStop(0.55, COLORS.woodMid);
        grad.addColorStop(1, COLORS.woodDark);
        roundRect(ctx, -s / 2, -s / 2, s, s, 5);
        ctx.fillStyle = grad;
        ctx.fill();

        // Inner panel recess
        const inset = s * 0.14;
        ctx.fillStyle = 'rgba(55, 32, 12, 0.45)';
        ctx.fillRect(-s / 2 + inset, -s / 2 + inset, s - inset * 2, s - inset * 2);

        // Diagonal cross-brace
        ctx.strokeStyle = COLORS.woodLight;
        ctx.lineWidth = Math.max(2.5, s * 0.1);
        ctx.beginPath();
        ctx.moveTo(-s / 2 + inset, -s / 2 + inset);
        ctx.lineTo(s / 2 - inset, s / 2 - inset);
        ctx.moveTo(s / 2 - inset, -s / 2 + inset);
        ctx.lineTo(-s / 2 + inset, s / 2 - inset);
        ctx.stroke();

        // Brass corner brackets
        ctx.strokeStyle = COLORS.brassBright;
        ctx.lineWidth = 2;
        roundRect(ctx, -s / 2 + 1, -s / 2 + 1, s - 2, s - 2, 5);
        ctx.stroke();

        const rv = s / 2 - inset * 0.55;
        ctx.fillStyle = COLORS.brassBright;
        for (const [rx, ry] of [[-rv, -rv], [rv, -rv], [-rv, rv], [rv, rv]]) {
          ctx.beginPath();
          ctx.arc(rx, ry, Math.max(1.8, s * 0.045), 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      }
    }

    _drawPlayer(ctx, state) {
      const p = state.player;
      const pos = this._entityScreenPos(p, 'player');
      const s = this.layout.tileSize;
      const bob = Math.sin(this.time * 3.8) * (s * 0.025);
      const squash = this.playerSquash * 0.18;

      ctx.save();
      ctx.translate(pos.x, pos.y + s * 0.06);
      // Slight gentle counter-tilt when riding a spinning room so the automaton feels alive
      ctx.rotate(pos.angle * 0.35);

      // Ground contact shadow
      ctx.fillStyle = 'rgba(40, 30, 18, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, s * 0.35, s * 0.24 * (1 + squash), s * 0.075, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(0, s * 0.32 + bob);
      ctx.scale(1 + squash, 1 - squash);
      ctx.translate(0, -s * 0.32);

      // Little brass feet
      ctx.fillStyle = COLORS.brassDark;
      ctx.beginPath();
      ctx.ellipse(-s * 0.11, s * 0.28, s * 0.075, s * 0.055, 0, 0, Math.PI * 2);
      ctx.ellipse(s * 0.11, s * 0.28, s * 0.075, s * 0.055, 0, 0, Math.PI * 2);
      ctx.fill();

      // Brass clockwork body tunic
      const bodyGrad = ctx.createLinearGradient(-s * 0.2, 0, s * 0.2, s * 0.24);
      bodyGrad.addColorStop(0, '#44687a');
      bodyGrad.addColorStop(1, '#263d4a');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(-s * 0.16, s * 0.02);
      ctx.lineTo(s * 0.16, s * 0.02);
      ctx.lineTo(s * 0.22, s * 0.25);
      ctx.quadraticCurveTo(0, s * 0.29, -s * 0.22, s * 0.25);
      ctx.closePath();
      ctx.fill();

      // Brass scarf / collar trim
      ctx.fillStyle = COLORS.brassBright;
      roundRect(ctx, -s * 0.19, s * 0.0, s * 0.38, s * 0.07, 4);
      ctx.fill();

      // Small glowing lantern core on chest
      ctx.fillStyle = '#ffe082';
      ctx.beginPath();
      ctx.arc(0, s * 0.15, s * 0.048, 0, Math.PI * 2);
      ctx.fill();

      // Ceramic round hood/head
      const headGrad = ctx.createRadialGradient(-s * 0.08, -s * 0.22, 2, 0, -s * 0.14, s * 0.28);
      headGrad.addColorStop(0, '#fffdf7');
      headGrad.addColorStop(1, '#ded2ba');
      ctx.fillStyle = headGrad;
      ctx.beginPath();
      ctx.arc(0, -s * 0.14, s * 0.23, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(110, 86, 52, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Visor slot
      const vx = p.facing * s * 0.04;
      ctx.fillStyle = '#20262c';
      roundRect(ctx, vx - s * 0.14, -s * 0.22, s * 0.28, s * 0.14, s * 0.07);
      ctx.fill();

      // Warm glowing eyes
      const eyeY = -s * 0.15;
      const eyeH = this.isBlinking ? Math.max(1.5, s * 0.018) : s * 0.045;
      ctx.fillStyle = '#ffd56a';
      ctx.beginPath();
      ctx.ellipse(vx - s * 0.06, eyeY, s * 0.032, eyeH, 0, 0, Math.PI * 2);
      ctx.ellipse(vx + s * 0.06, eyeY, s * 0.032, eyeH, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tiny brass antenna fin on top
      ctx.fillStyle = COLORS.brass;
      ctx.beginPath();
      ctx.arc(0, -s * 0.39, s * 0.045, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawSeamFlashes(ctx) {
      for (const f of this.seamFlashes) {
        ctx.save();
        ctx.globalAlpha = f.alpha;
        ctx.fillStyle = COLORS.seamGlow;
        if (f.horiz) {
          ctx.beginPath();
          ctx.ellipse(f.x, f.y, 12, this.layout.tileSize * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.ellipse(f.x, f.y, this.layout.tileSize * 0.55, 12, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    _drawParticles(ctx) {
      for (const p of this.particles) {
        const a = 1 - p.life / p.maxLife;
        ctx.save();
        ctx.globalAlpha = Math.max(0, a);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.5 + 0.5 * a), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    _drawRoomControls(ctx, state) {
      // Selected room subtle corner bracket frame
      const sel = state.selectedRoom;
      const selRoom = state.rooms[sel.rr] && state.rooms[sel.rr][sel.rc];
      if (selRoom && !selRoom.locked && !this.roomAnims.has(`${sel.rr},${sel.rc}`)) {
        const rect = this.roomRect(sel.rr, sel.rc);
        this._drawCornerBrackets(ctx, rect.x - 5, rect.y - 5, rect.w + 10, rect.h + 10, 16, 'rgba(246, 213, 134, 0.72)');
      }

      // Draw crisp clickable CCW / CW circular arrows on hovered room or selected room
      const showTargets = new Set();
      if (selRoom && !selRoom.locked) showTargets.add(`${sel.rr},${sel.rc}`);
      if (this.hoverRoom) {
        const hr = state.rooms[this.hoverRoom.rr] && state.rooms[this.hoverRoom.rr][this.hoverRoom.rc];
        if (hr && !hr.locked) showTargets.add(`${this.hoverRoom.rr},${this.hoverRoom.rc}`);
      }

      for (const key of showTargets) {
        const [rr, rc] = key.split(',').map(Number);
        if (this.roomAnims.has(key)) continue;
        const isHoveredRoom = this.hoverRoom && this.hoverRoom.rr === rr && this.hoverRoom.rc === rc;
        const btns = this.getRotateButtons(rr, rc);

        for (const b of btns) {
          const isHot = this.hoverBtn && this.hoverBtn.rr === rr && this.hoverBtn.rc === rc && this.hoverBtn.dir === b.dir;
          ctx.save();
          ctx.globalAlpha = isHot ? 1 : (isHoveredRoom ? 0.94 : 0.65);

          // Button circle
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r * (isHot ? 1.12 : 1), 0, Math.PI * 2);
          ctx.fillStyle = isHot ? COLORS.brassBright : '#1c2830';
          ctx.fill();
          ctx.lineWidth = 1.8;
          ctx.strokeStyle = isHot ? '#fff3c4' : COLORS.brass;
          ctx.stroke();

          // Rotation arrow glyph
          ctx.strokeStyle = isHot ? '#1c160c' : COLORS.brassBright;
          ctx.lineWidth = 2;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          const ar = b.r * 0.45;
          ctx.beginPath();
          if (b.dir < 0) {
            ctx.arc(b.x, b.y, ar, -Math.PI * 0.2, Math.PI * 1.15, true);
            const ex = b.x + Math.cos(-Math.PI * 0.85) * ar;
            const ey = b.y + Math.sin(-Math.PI * 0.85) * ar;
            ctx.moveTo(ex - 4, ey - 1.5);
            ctx.lineTo(ex + 0.5, ey + 3.2);
            ctx.lineTo(ex + 4.5, ey - 1.8);
          } else {
            ctx.arc(b.x, b.y, ar, -Math.PI * 0.8, Math.PI * 0.15, false);
            const ex = b.x + Math.cos(-Math.PI * 0.15) * ar;
            const ey = b.y + Math.sin(-Math.PI * 0.15) * ar;
            ctx.moveTo(ex - 4.5, ey - 1.8);
            ctx.lineTo(ex - 0.5, ey + 3.2);
            ctx.lineTo(ex + 4, ey - 1.5);
          }
          ctx.stroke();

          ctx.restore();
        }
      }
    }

    _drawCornerBrackets(ctx, x, y, w, h, len, color) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      // TL
      ctx.moveTo(x, y + len); ctx.lineTo(x, y); ctx.lineTo(x + len, y);
      // TR
      ctx.moveTo(x + w - len, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + len);
      // BR
      ctx.moveTo(x + w, y + h - len); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w - len, y + h);
      // BL
      ctx.moveTo(x + len, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h - len);
      ctx.stroke();
      ctx.restore();
    }
  }

  root.RRRenderer = Renderer;
})(typeof window !== 'undefined' ? window : globalThis);
