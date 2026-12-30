/**
 * High-DPI Canvas 2D renderer, animations, camera controls & hit testing
 * for Arrows Puzzle Escape.
 */

import { COLOR_PALETTE } from './engine.js';

const DIR_VEC = {
  up: { dr: -1, dc: 0 },
  down: { dr: 1, dc: 0 },
  left: { dr: 0, dc: -1 },
  right: { dr: 0, dc: 1 },
};

// Derive dark/light palettes from engine COLOR_PALETTE to stay 1:1 with graph coloring
const DARK_PALETTE = COLOR_PALETTE.map((c) => c.dark);
const LIGHT_PALETTE = COLOR_PALETTE.map((c) => c.light);

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutQuad(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

/**
 * Compute squared distance from point (px, py) to segment (ax, ay)-(bx, by).
 */
function distToSegmentSq(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    const ex = px - ax;
    const ey = py - ay;
    return ex * ex + ey * ey;
  }
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  const ex = px - cx;
  const ey = py - cy;
  return ex * ex + ey * ey;
}

/**
 * Build cumulative arc-length polyline in grid-center coordinates.
 * Cell (r, c) maps to (x = c + 0.5, y = r + 0.5).
 */
function buildPolylinePoints(cells) {
  const pts = [];
  for (let i = 0; i < cells.length; i++) {
    pts.push({ x: cells[i].c + 0.5, y: cells[i].r + 0.5 });
  }
  return pts;
}

/**
 * Slice a polyline with unit or arbitrary segment lengths from arc-length s0 to s1.
 */
function slicePolyline(pts, s0, s1) {
  if (pts.length < 2 || s1 <= s0) return [];

  // Compute cumulative lengths
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x;
    const dy = pts[i].y - pts[i - 1].y;
    cum.push(cum[i - 1] + Math.hypot(dx, dy));
  }
  const total = cum[cum.length - 1];
  const a = clamp(s0, 0, total);
  const b = clamp(s1, 0, total);
  if (b - a < 1e-4) return [];

  const result = [];

  const sampleAt = (s) => {
    for (let i = 1; i < cum.length; i++) {
      if (s <= cum[i] || i === cum.length - 1) {
        const segLen = cum[i] - cum[i - 1];
        const t = segLen > 1e-6 ? (s - cum[i - 1]) / segLen : 0;
        return {
          x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t,
          y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t,
        };
      }
    }
    return { ...pts[pts.length - 1] };
  };

  result.push(sampleAt(a));
  for (let i = 1; i < cum.length - 1; i++) {
    if (cum[i] > a + 1e-4 && cum[i] < b - 1e-4) {
      result.push({ x: pts[i].x, y: pts[i].y });
    }
  }
  result.push(sampleAt(b));
  return result;
}

/**
 * Draw a crisp polyline with subtly rounded corners (small architectural corner fillet)
 * and a sharp triangular arrowhead at the end.
 */
function drawArrowPath(ctx, pts, cellSize, color, options = {}) {
  if (!pts || pts.length < 2) return;

  const {
    alpha = 1,
    lineWidthScale = 1,
    densityScale = 1,
    glowColor = null,
    glowBlur = 0,
    headScale = 1,
  } = options;

  const strokeWidth = Math.max(1.6, cellSize * 0.23 * densityScale * lineWidthScale);
  const headLen = Math.max(5.2, cellSize * 0.44 * (0.94 + 0.06 * densityScale) * headScale);
  const headHalfW = Math.max(3.3, cellSize * 0.265 * (0.92 + 0.08 * densityScale) * headScale);
  const cornerRadius = Math.min(cellSize * 0.14, strokeWidth * 0.85);

  // Determine tip direction from last segment
  const last = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  const dx = last.x - prev.x;
  const dy = last.y - prev.y;
  const segLen = Math.hypot(dx, dy);
  if (segLen < 1e-5) return;
  const ux = dx / segLen;
  const uy = dy / segLen;

  // Convert grid coords to pixel coords
  const pxPts = pts.map((p) => ({ x: p.x * cellSize, y: p.y * cellSize }));
  const tip = pxPts[pxPts.length - 1];

  // Shorten the final stroke segment slightly so the line stops cleanly inside the arrowhead base
  const shaftPullback = headLen * 0.72;
  const lastSegPxLen = Math.hypot(
    tip.x - pxPts[pxPts.length - 2].x,
    tip.y - pxPts[pxPts.length - 2].y
  );

  const shaftPts = pxPts.map((p) => ({ ...p }));
  if (lastSegPxLen > shaftPullback) {
    shaftPts[shaftPts.length - 1] = {
      x: tip.x - ux * shaftPullback,
      y: tip.y - uy * shaftPullback,
    };
  } else if (shaftPts.length > 2) {
    // Pull back along the polyline if the final segment is shorter than the arrowhead
    let rem = shaftPullback;
    while (shaftPts.length > 2 && rem > 0) {
      const a = shaftPts[shaftPts.length - 2];
      const b = shaftPts[shaftPts.length - 1];
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      if (l <= rem) {
        shaftPts.pop();
        rem -= l;
      } else {
        const k = (l - rem) / l;
        shaftPts[shaftPts.length - 1] = {
          x: a.x + (b.x - a.x) * k,
          y: a.y + (b.y - a.y) * k,
        };
        rem = 0;
      }
    }
  } else {
    shaftPts[1] = {
      x: tip.x - ux * Math.min(lastSegPxLen * 0.5, shaftPullback),
      y: tip.y - uy * Math.min(lastSegPxLen * 0.5, shaftPullback),
    };
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  if (glowColor && glowBlur > 0) {
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = glowBlur;
  }

  // 1) Draw shaft polyline with crisp rounded corners
  ctx.beginPath();
  ctx.moveTo(shaftPts[0].x, shaftPts[0].y);
  for (let i = 1; i < shaftPts.length - 1; i++) {
    const pPrev = shaftPts[i - 1];
    const pCurr = shaftPts[i];
    const pNext = shaftPts[i + 1];
    const d1 = Math.hypot(pCurr.x - pPrev.x, pCurr.y - pPrev.y);
    const d2 = Math.hypot(pNext.x - pCurr.x, pNext.y - pCurr.y);
    const r = Math.min(cornerRadius, d1 * 0.45, d2 * 0.45);
    if (r > 0.5) {
      ctx.arcTo(pCurr.x, pCurr.y, pNext.x, pNext.y, r);
    } else {
      ctx.lineTo(pCurr.x, pCurr.y);
    }
  }
  const endPt = shaftPts[shaftPts.length - 1];
  ctx.lineTo(endPt.x, endPt.y);

  ctx.strokeStyle = color;
  ctx.lineWidth = strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 2) Draw crisp arrowhead triangle
  // Slight tip protrusion (+0.08 cell) makes the arrowhead reach neatly into its cell like the reference
  const tipProtrude = cellSize * 0.08;
  const tx = tip.x + ux * tipProtrude;
  const ty = tip.y + uy * tipProtrude;
  const bx = tx - ux * headLen;
  const by = ty - uy * headLen;
  const nx = -uy;
  const ny = ux;
  // Tiny subtle barb indentation for a sleek modern look
  const notchX = tx - ux * (headLen * 0.84);
  const notchY = ty - uy * (headLen * 0.84);

  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(bx + nx * headHalfW, by + ny * headHalfW);
  ctx.lineTo(notchX, notchY);
  ctx.lineTo(bx - nx * headHalfW, by - ny * headHalfW);
  ctx.closePath();

  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

export class ArrowRenderer {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.theme = options.theme || 'dark';
    this.guidelines = Boolean(options.guidelines);
    this.onZoomChange = options.onZoomChange || (() => {});

    this.rows = 8;
    this.cols = 8;
    this.arrows = [];
    this.cellMap = new Map(); // "r,c" -> arrowId for fast guideline blocker lookup

    // Viewport & Camera
    this.width = 0;
    this.height = 0;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.baseCellSize = 32;
    this.minZoom = 1.0;
    this.maxZoom = 4.2;
    this.zoom = 1.0;
    this.panX = 0;
    this.panY = 0;
    this.cameraAnim = null;

    // Interactive state
    this.hoveredArrowId = null;
    this.inspectedArrowId = null;
    this.hintArrowId = null;
    this.hintStartedAt = 0;

    // Parallel Animations
    this.escapingArrows = []; // { id, pts, dir, colorIndex, color, length, exitDist, startTime, duration }
    this.blockedAnims = new Map(); // arrowId -> { startTime, duration, lungeDist, blockerCell, blockerArrowId, hitDistance }
    this.blockerFlashes = []; // { r, c, startTime, duration }
    this.particles = []; // subtle burst sparkles on escape

    this._rafId = null;
    this._lastNow = performance.now();
    this._running = false;
    this._needsDraw = true;

    this._resizeObserver = null;
    this.resize();
    this._setupResize();
  }

  _setupResize() {
    if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
      this._resizeObserver = new ResizeObserver(() => {
        this.resize();
      });
      this._resizeObserver.observe(this.canvas.parentElement);
    } else {
      window.addEventListener('resize', () => this.resize());
    }
  }

  resize() {
    const parent = this.canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    if (w !== this.width || h !== this.height || this.canvas.width !== Math.round(w * this.dpr)) {
      this.width = w;
      this.height = h;
      this.canvas.width = Math.round(w * this.dpr);
      this.canvas.height = Math.round(h * this.dpr);
      this._recomputeBaseMetrics();
      this._clampPan();
      this.requestRender();
    }
  }

  _recomputeBaseMetrics() {
    const padX = Math.max(18, this.width * 0.06);
    const padTop = Math.max(18, this.height * 0.045);
    const padBottom = Math.max(46, this.height * 0.085); // room for bottom-left progress pill
    const availW = Math.max(80, this.width - padX * 2);
    const availH = Math.max(80, this.height - padTop - padBottom);

    this.baseCellSize = Math.min(availW / this.cols, availH / this.rows);
    // Allow deeper zoom for high-density boards
    const maxDim = Math.max(this.rows, this.cols);
    this.maxZoom = clamp(maxDim / 6.5, 2.4, 5.2);
  }

  setTheme(theme) {
    this.theme = theme === 'light' ? 'light' : 'dark';
    this.requestRender();
  }

  setGuidelines(enabled) {
    this.guidelines = Boolean(enabled);
    this.requestRender();
  }

  setHint(arrowId) {
    this.hintArrowId = arrowId;
    this.hintStartedAt = performance.now();
    if (arrowId != null) {
      const target = this.arrows.find((a) => a.id === arrowId);
      if (target && this.zoom > 1.15) {
        this._panToArrowIfOffscreen(target);
      }
    }
    this.requestRender();
  }

  setHoveredArrow(arrowId) {
    if (this.hoveredArrowId !== arrowId) {
      this.hoveredArrowId = arrowId;
      this.requestRender();
    }
  }

  setInspectedArrow(arrowId) {
    if (this.inspectedArrowId !== arrowId) {
      this.inspectedArrowId = arrowId;
      this.requestRender();
    }
  }

  _getDensityScale() {
    const maxDim = Math.max(this.rows, this.cols);
    if (maxDim >= 24) return 0.84; // ~0.193 * cellSize for high-density boards (L05+)
    if (maxDim >= 15) return 0.91;
    return 1.0;
  }

  /**
   * Sync board dimensions and alive arrows from engine state.
   */
  setBoardState({ rows, cols, arrows }, resetView = false) {
    const dimsChanged = rows !== this.rows || cols !== this.cols;
    this.rows = rows;
    this.cols = cols;
    this.arrows = arrows.map((a) => ({
      ...a,
      _pts: buildPolylinePoints(a.cells),
    }));

    this.cellMap.clear();
    for (const a of this.arrows) {
      for (const cell of a.cells) {
        this.cellMap.set(`${cell.r},${cell.c}`, a.id);
      }
    }

    if (dimsChanged || resetView) {
      this._recomputeBaseMetrics();
    }
    if (resetView) {
      this.escapingArrows = [];
      this.blockedAnims.clear();
      this.blockerFlashes = [];
      this.particles = [];
      this.hintArrowId = null;
      this.hoveredArrowId = null;
      this.inspectedArrowId = null;
      this.resetCamera(false);
    }
    this.requestRender();
  }

  /**
   * Trigger snake-like slither escape animation for a removed arrow.
   */
  triggerEscape(arrow) {
    if (!arrow || !arrow.cells || arrow.cells.length < 2) return;
    if (this.hintArrowId === arrow.id) {
      this.hintArrowId = null;
    }
    this.blockedAnims.delete(arrow.id);

    const pts = buildPolylinePoints(arrow.cells);
    const tip = arrow.cells[arrow.cells.length - 1];
    const vec = DIR_VEC[arrow.dir] || { dr: 0, dc: 1 };

    // Distance from tip to clear the visible board edge + arrow's own length
    let distToEdge = 0;
    if (arrow.dir === 'right') distToEdge = this.cols - tip.c + 2.5;
    else if (arrow.dir === 'left') distToEdge = tip.c + 3.5;
    else if (arrow.dir === 'down') distToEdge = this.rows - tip.r + 2.5;
    else distToEdge = tip.r + 3.5;

    const length = Math.max(1, arrow.cells.length - 1);
    const exitDist = distToEdge + length + 1.5;

    // Extended polyline along exit vector
    const extPts = pts.slice();
    const lastPt = pts[pts.length - 1];
    extPts.push({
      x: lastPt.x + vec.dc * (exitDist + 2),
      y: lastPt.y + vec.dr * (exitDist + 2),
    });

    // Dynamic duration: fast & snappy, proportional slightly to travel distance
    const duration = clamp(240 + exitDist * 13, 280, 560);

    this.escapingArrows.push({
      id: arrow.id,
      pts: extPts,
      dir: arrow.dir,
      colorIndex: arrow.colorIndex,
      color: arrow.color,
      length,
      exitDist,
      startTime: performance.now(),
      duration,
    });

    // Subtle tip sparkle burst
    const col = this._resolveColor(arrow);
    const tipX = tip.c + 0.5;
    const tipY = tip.r + 0.5;
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI * 2 * i) / 6 + Math.random() * 0.5;
      const spd = 1.2 + Math.random() * 1.8;
      this.particles.push({
        x: tipX,
        y: tipY,
        vx: Math.cos(ang) * spd + vec.dc * 1.4,
        vy: Math.sin(ang) * spd + vec.dr * 1.4,
        color: col,
        startTime: performance.now(),
        duration: 280 + Math.random() * 140,
      });
    }

    this.requestRender();
  }

  /**
   * Trigger blocked lunge + recoil + red impact highlight animation.
   */
  triggerBlocked(arrow, { blockerCell, blockerArrowId, hitDistance = 1 } = {}) {
    if (!arrow) return;
    const now = performance.now();
    // Lunge visibly toward the blocker without passing through it
    const lungeDist = hitDistance <= 1
      ? 0.34
      : clamp(hitDistance - 0.58, 0.34, 2.4);

    this.blockedAnims.set(arrow.id, {
      startTime: now,
      duration: 540,
      lungeDist,
      blockerCell: blockerCell || null,
      blockerArrowId: blockerArrowId ?? null,
      hitDistance,
    });

    if (blockerCell) {
      this.blockerFlashes.push({
        r: blockerCell.r,
        c: blockerCell.c,
        startTime: now,
        duration: 640,
      });
    }

    this.requestRender();
  }

  /**
   * Camera Controls
   */
  getCameraMetrics() {
    const cellSize = this.baseCellSize * this.zoom;
    const boardW = this.cols * cellSize;
    const boardH = this.rows * cellSize;
    const baseOffsetX = (this.width - boardW) / 2;
    const baseOffsetY = (this.height - boardH) / 2 - 8; // slight upward visual balance
    return {
      cellSize,
      boardW,
      boardH,
      originX: baseOffsetX + this.panX,
      originY: baseOffsetY + this.panY,
    };
  }

  _clampPan() {
    const cellSize = this.baseCellSize * this.zoom;
    const boardW = this.cols * cellSize;
    const boardH = this.rows * cellSize;
    const maxPanX = Math.max(0, (boardW - this.width * 0.45) / 2 + cellSize * 1.5);
    const maxPanY = Math.max(0, (boardH - this.height * 0.45) / 2 + cellSize * 1.5);
    if (this.zoom <= 1.01) {
      this.panX = clamp(this.panX, -this.width * 0.12, this.width * 0.12);
      this.panY = clamp(this.panY, -this.height * 0.12, this.height * 0.12);
    } else {
      this.panX = clamp(this.panX, -maxPanX, maxPanX);
      this.panY = clamp(this.panY, -maxPanY, maxPanY);
    }
  }

  setZoom(targetZoom, anchorScreenX = null, anchorScreenY = null) {
    this.cameraAnim = null;
    const clamped = clamp(targetZoom, this.minZoom, this.maxZoom);
    if (Math.abs(clamped - this.zoom) < 1e-4) return;

    const ax = anchorScreenX == null ? this.width / 2 : anchorScreenX;
    const ay = anchorScreenY == null ? this.height / 2 : anchorScreenY;

    // World point under anchor before zoom
    const before = this.screenToWorld(ax, ay);
    this.zoom = clamped;

    // Keep same world point under anchor after zoom
    const cellSize = this.baseCellSize * this.zoom;
    const boardW = this.cols * cellSize;
    const boardH = this.rows * cellSize;
    const baseOffsetX = (this.width - boardW) / 2;
    const baseOffsetY = (this.height - boardH) / 2 - 8;

    this.panX = ax - before.x * cellSize - baseOffsetX;
    this.panY = ay - before.y * cellSize - baseOffsetY;

    // Gently re-center when zooming all the way back out
    if (this.zoom <= 1.02) {
      this.panX *= 0.2;
      this.panY *= 0.2;
    }

    this._clampPan();
    this.onZoomChange(this.getZoomProgress());
    this.requestRender();
  }

  setZoomProgress(pct) {
    const t = clamp(pct, 0, 1);
    const z = this.minZoom + (this.maxZoom - this.minZoom) * t;
    this.setZoom(z);
  }

  getZoomProgress() {
    if (this.maxZoom <= this.minZoom) return 0;
    return clamp((this.zoom - this.minZoom) / (this.maxZoom - this.minZoom), 0, 1);
  }

  panBy(dx, dy) {
    this.cameraAnim = null;
    this.panX += dx;
    this.panY += dy;
    this._clampPan();
    this.requestRender();
  }

  resetCamera(animate = true) {
    if (!animate) {
      this.cameraAnim = null;
      this.zoom = 1.0;
      this.panX = 0;
      this.panY = 0;
      this.onZoomChange(0);
      this.requestRender();
      return;
    }
    this.cameraAnim = {
      startTime: performance.now(),
      duration: 240,
      fromZoom: this.zoom,
      fromPanX: this.panX,
      fromPanY: this.panY,
      toZoom: 1.0,
      toPanX: 0,
      toPanY: 0,
    };
    this.requestRender();
  }

  _panToArrowIfOffscreen(arrow) {
    const tip = arrow.cells[arrow.cells.length - 1];
    const m = this.getCameraMetrics();
    const sx = m.originX + (tip.c + 0.5) * m.cellSize;
    const sy = m.originY + (tip.r + 0.5) * m.cellSize;
    const margin = 56;
    if (sx < margin || sx > this.width - margin || sy < margin || sy > this.height - margin) {
      const targetPanX = this.width / 2 - (tip.c + 0.5) * m.cellSize - (this.width - m.boardW) / 2;
      const targetPanY = this.height / 2 - (tip.r + 0.5) * m.cellSize - ((this.height - m.boardH) / 2 - 8);
      this.cameraAnim = {
        startTime: performance.now(),
        duration: 280,
        fromZoom: this.zoom,
        fromPanX: this.panX,
        fromPanY: this.panY,
        toZoom: this.zoom,
        toPanX: targetPanX,
        toPanY: targetPanY,
      };
    }
  }

  screenToWorld(clientOrLocalX, clientOrLocalY) {
    const m = this.getCameraMetrics();
    return {
      x: (clientOrLocalX - m.originX) / m.cellSize,
      y: (clientOrLocalY - m.originY) / m.cellSize,
    };
  }

  /**
   * Accurate forgiving hit test: finds the closest alive arrow polyline segment
   * to the tapped canvas coordinate.
   */
  hitTest(localX, localY) {
    const m = this.getCameraMetrics();
    const wx = (localX - m.originX) / m.cellSize;
    const wy = (localY - m.originY) / m.cellSize;

    // Generous hit radius: at least 0.48 grid cell, or 17px on zoomed-out mobile boards
    const hitRadiusCells = clamp(Math.max(0.48, 17 / m.cellSize), 0.48, 0.92);
    const maxDistSq = hitRadiusCells * hitRadiusCells;

    let bestArrow = null;
    let bestDistSq = maxDistSq;

    for (let i = 0; i < this.arrows.length; i++) {
      const arrow = this.arrows[i];
      const pts = arrow._pts;
      if (!pts || pts.length < 2) continue;

      let arrowMinSq = Infinity;
      for (let j = 0; j < pts.length - 1; j++) {
        const dSq = distToSegmentSq(wx, wy, pts[j].x, pts[j].y, pts[j + 1].x, pts[j + 1].y);
        if (dSq < arrowMinSq) arrowMinSq = dSq;
      }

      // Slight priority bonus if tapping directly inside one of the arrow's cells
      const cr = Math.floor(wy);
      const cc = Math.floor(wx);
      if (this.cellMap.get(`${cr},${cc}`) === arrow.id) {
        arrowMinSq *= 0.45;
      }

      if (arrowMinSq < bestDistSq) {
        bestDistSq = arrowMinSq;
        bestArrow = arrow;
      }
    }

    return bestArrow;
  }

  _resolveColor(arrow) {
    const palette = this.theme === 'light' ? LIGHT_PALETTE : DARK_PALETTE;
    if (typeof arrow.colorIndex === 'number' && Number.isFinite(arrow.colorIndex)) {
      const idx = ((arrow.colorIndex % palette.length) + palette.length) % palette.length;
      return palette[idx];
    }
    if (typeof arrow.color === 'number') {
      const idx = ((arrow.color % palette.length) + palette.length) % palette.length;
      return palette[idx];
    }
    if (typeof arrow.color === 'string' && arrow.color.startsWith('#')) {
      return arrow.color;
    }
    const fallbackIdx = typeof arrow.id === 'number' ? arrow.id : 0;
    return palette[((fallbackIdx % palette.length) + palette.length) % palette.length];
  }

  start() {
    if (this._running) return;
    this._running = true;
    this.requestRender();
  }

  stop() {
    this._running = false;
    if (this._rafId != null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  requestRender() {
    this._needsDraw = true;
    if (this._running && this._rafId == null) {
      this._rafId = requestAnimationFrame((now) => this._frame(now));
    }
  }

  _hasActiveAnimations() {
    return (
      this.escapingArrows.length > 0 ||
      this.blockedAnims.size > 0 ||
      this.blockerFlashes.length > 0 ||
      this.particles.length > 0 ||
      this.hintArrowId != null ||
      this.cameraAnim != null
    );
  }

  _frame(now) {
    this._rafId = null;
    this._updateAnimations(now);
    this._render(now);

    if (this._running && (this._needsDraw || this._hasActiveAnimations())) {
      this._needsDraw = false;
      this._rafId = requestAnimationFrame((t) => this._frame(t));
    }
  }

  _updateAnimations(now) {
    // Camera tween
    if (this.cameraAnim) {
      const c = this.cameraAnim;
      const t = clamp((now - c.startTime) / c.duration, 0, 1);
      const e = easeOutCubic(t);
      this.zoom = c.fromZoom + (c.toZoom - c.fromZoom) * e;
      this.panX = c.fromPanX + (c.toPanX - c.fromPanX) * e;
      this.panY = c.fromPanY + (c.toPanY - c.fromPanY) * e;
      this._clampPan();
      this.onZoomChange(this.getZoomProgress());
      if (t >= 1) {
        this.cameraAnim = null;
      }
    }

    // Prune completed escape animations
    if (this.escapingArrows.length > 0) {
      this.escapingArrows = this.escapingArrows.filter((a) => now - a.startTime < a.duration);
    }

    // Prune completed blocked animations
    for (const [id, anim] of this.blockedAnims.entries()) {
      if (now - anim.startTime >= anim.duration) {
        this.blockedAnims.delete(id);
      }
    }

    // Prune blocker flashes
    if (this.blockerFlashes.length > 0) {
      this.blockerFlashes = this.blockerFlashes.filter((f) => now - f.startTime < f.duration);
    }

    // Prune particles
    if (this.particles.length > 0) {
      this.particles = this.particles.filter((p) => now - p.startTime < p.duration);
    }
  }

  _render(now) {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1) Clear background
    ctx.fillStyle = this.theme === 'light' ? '#f5f7fb' : '#32394a';
    ctx.fillRect(0, 0, this.width, this.height);

    const m = this.getCameraMetrics();
    ctx.translate(m.originX, m.originY);

    // 2) Draw subtle grid dots (and optional guideline mesh/rays)
    this._drawGridDots(ctx, m.cellSize);
    if (this.guidelines) {
      this._drawGuidelinesUnderlay(ctx, m.cellSize);
    }

    // 3) Draw alive arrows (normal + hovered + blocked recoil + hinted)
    let hintedArrow = null;
    let focusedArrow = null;
    const focusId = this.inspectedArrowId ?? this.hoveredArrowId;

    for (let i = 0; i < this.arrows.length; i++) {
      const arrow = this.arrows[i];
      if (arrow.id === this.hintArrowId) {
        hintedArrow = arrow;
        continue; // draw hinted arrow on top for maximum clarity
      }
      if (arrow.id === focusId) {
        focusedArrow = arrow;
      }
      this._drawAliveArrow(ctx, arrow, m.cellSize, now, false);
    }

    // 3b) Draw focused/inspected/hovered guideline ON TOP of arrows layer
    if (focusedArrow && (this.guidelines || this.inspectedArrowId === focusedArrow.id)) {
      this._drawFocusedGuideline(ctx, focusedArrow, m.cellSize);
    }

    // Draw hinted arrow on top with pulsing glow & escape ray preview
    if (hintedArrow) {
      this._drawHintEffect(ctx, hintedArrow, m.cellSize, now);
      this._drawAliveArrow(ctx, hintedArrow, m.cellSize, now, true);
    }

    // 4) Draw blocked impact laser lines & red cell flashes
    this._drawBlockedEffects(ctx, m.cellSize, now);

    // 5) Draw escaping arrows (parallel snake-slide animations)
    this._drawEscapingArrows(ctx, m.cellSize, now);

    // 6) Draw subtle escape sparkles
    this._drawParticles(ctx, m.cellSize, now);

    ctx.restore();
  }

  _drawGridDots(ctx, cellSize) {
    const isLight = this.theme === 'light';
    const dotColor = isLight ? 'rgba(30, 46, 80, 0.13)' : 'rgba(255, 255, 255, 0.09)';
    const dotRadius = clamp(cellSize * 0.065, 1.0, 2.2);

    ctx.fillStyle = dotColor;
    for (let r = 0; r < this.rows; r++) {
      const y = (r + 0.5) * cellSize;
      for (let c = 0; c < this.cols; c++) {
        const x = (c + 0.5) * cellSize;
        ctx.beginPath();
        ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  _traceArrowRay(arrow) {
    const tip = arrow.cells[arrow.cells.length - 1];
    const vec = DIR_VEC[arrow.dir];
    if (!vec) return null;

    let r = tip.r;
    let c = tip.c;
    let emptySteps = 0;
    let hitBlocker = false;
    let blockerCell = null;

    while (true) {
      const nr = r + vec.dr;
      const nc = c + vec.dc;
      if (nr < 0 || nr >= this.rows || nc < 0 || nc >= this.cols) {
        break;
      }
      const occ = this.cellMap.get(`${nr},${nc}`);
      if (occ != null) {
        hitBlocker = true;
        blockerCell = { r: nr, c: nc };
        break;
      }
      emptySteps++;
      r = nr;
      c = nc;
    }

    return { tip, vec, endR: r, endC: c, emptySteps, hitBlocker, blockerCell };
  }

  _drawGuidelinesUnderlay(ctx, cellSize) {
    const isLight = this.theme === 'light';
    const boardW = this.cols * cellSize;
    const boardH = this.rows * cellSize;

    ctx.save();

    // 1) Crisp subtle grid alignment lines
    ctx.strokeStyle = isLight ? 'rgba(22, 168, 140, 0.16)' : 'rgba(100, 214, 190, 0.13)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let r = 0; r <= this.rows; r++) {
      const y = r * cellSize;
      ctx.moveTo(0, y);
      ctx.lineTo(boardW, y);
    }
    for (let c = 0; c <= this.cols; c++) {
      const x = c * cellSize;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, boardH);
    }
    ctx.stroke();

    // 2) Dashed sightlines for unobstructed arrows (extending ~1.5 cells past board edge)
    //    and blocked arrows that have >= 1 empty cell ahead (with subtle stop-tick)
    const dashLen = clamp(cellSize * 0.28, 3.2, 7.5);
    const gapLen = clamp(cellSize * 0.2, 2.5, 5.5);
    const focusId = this.inspectedArrowId ?? this.hoveredArrowId;

    for (let i = 0; i < this.arrows.length; i++) {
      const arrow = this.arrows[i];
      if (arrow.id === focusId || arrow.id === this.hintArrowId) continue;

      const trace = this._traceArrowRay(arrow);
      if (!trace) continue;
      const { tip, vec, endR, endC, emptySteps, hitBlocker, blockerCell } = trace;

      // Skip zero-gap immediately adjacent blockers in passive underlay to avoid noise
      if (hitBlocker && emptySteps === 0) continue;

      const color = this._resolveColor(arrow);
      const startX = (tip.c + 0.5 + vec.dc * 0.32) * cellSize;
      const startY = (tip.r + 0.5 + vec.dr * 0.32) * cellSize;

      let endX;
      let endY;
      if (!hitBlocker) {
        // Extend 1.45 cells past the board outer edge so perimeter escape rays are unmistakably clear
        const overhang = 1.45;
        const edgeX =
          vec.dc > 0
            ? this.cols + overhang
            : vec.dc < 0
              ? -overhang
              : tip.c + 0.5;
        const edgeY =
          vec.dr > 0
            ? this.rows + overhang
            : vec.dr < 0
              ? -overhang
              : tip.r + 0.5;
        endX = edgeX * cellSize;
        endY = edgeY * cellSize;
      } else {
        endX = (blockerCell.c + 0.5 - vec.dc * 0.34) * cellSize;
        endY = (blockerCell.r + 0.5 - vec.dr * 0.34) * cellSize;
      }

      ctx.save();
      ctx.setLineDash([dashLen, gapLen]);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.lineWidth = Math.max(1.35, cellSize * 0.075);
      ctx.strokeStyle = color;
      ctx.globalAlpha = !hitBlocker ? (isLight ? 0.62 : 0.66) : (isLight ? 0.44 : 0.48);
      ctx.stroke();

      ctx.setLineDash([]);
      if (!hitBlocker) {
        // Small outer endpoint dot outside the board edge
        ctx.fillStyle = color;
        ctx.globalAlpha = isLight ? 0.78 : 0.82;
        ctx.beginPath();
        ctx.arc(endX, endY, clamp(cellSize * 0.11, 2.2, 4), 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Subtle perpendicular stop-bar right before blocker cell
        const nx = -vec.dr;
        const ny = vec.dc;
        const tickHalf = clamp(cellSize * 0.16, 2.5, 5);
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1.4, cellSize * 0.075);
        ctx.globalAlpha = isLight ? 0.58 : 0.62;
        ctx.beginPath();
        ctx.moveTo(endX - nx * tickHalf, endY - ny * tickHalf);
        ctx.lineTo(endX + nx * tickHalf, endY + ny * tickHalf);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
  }

  _drawFocusedGuideline(ctx, arrow, cellSize) {
    const trace = this._traceArrowRay(arrow);
    if (!trace) return;
    const { tip, vec, hitBlocker, blockerCell } = trace;
    const isLight = this.theme === 'light';

    const startX = (tip.c + 0.5 + vec.dc * 0.34) * cellSize;
    const startY = (tip.r + 0.5 + vec.dr * 0.34) * cellSize;

    let endX;
    let endY;
    if (!hitBlocker) {
      const overhang = 1.6;
      endX = (vec.dc > 0 ? this.cols + overhang : vec.dc < 0 ? -overhang : tip.c + 0.5) * cellSize;
      endY = (vec.dr > 0 ? this.rows + overhang : vec.dr < 0 ? -overhang : tip.r + 0.5) * cellSize;
    } else {
      endX = (blockerCell.c + 0.5) * cellSize;
      endY = (blockerCell.r + 0.5) * cellSize;
    }

    const rayColor = hitBlocker
      ? '#ff546a'
      : isLight
        ? '#129b81'
        : '#5ef0d2';

    ctx.save();
    ctx.strokeStyle = rayColor;
    ctx.lineWidth = Math.max(2.1, cellSize * 0.1);
    ctx.globalAlpha = 0.92;
    ctx.setLineDash([clamp(cellSize * 0.3, 4, 8), clamp(cellSize * 0.2, 3, 6)]);
    ctx.shadowColor = rayColor;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    ctx.setLineDash([]);
    if (!hitBlocker) {
      ctx.fillStyle = rayColor;
      ctx.beginPath();
      ctx.arc(endX, endY, clamp(cellSize * 0.15, 3, 5.5), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = rayColor;
      ctx.lineWidth = Math.max(2, cellSize * 0.09);
      ctx.beginPath();
      ctx.arc(endX, endY, clamp(cellSize * 0.32, 5, 11), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawAliveArrow(ctx, arrow, cellSize, now, isHinted) {
    let color = this._resolveColor(arrow);
    let pts = arrow._pts;
    let lineWidthScale = 1;
    let glowColor = null;
    let glowBlur = 0;

    // Hover or long-press inspect highlight
    if (arrow.id === this.hoveredArrowId || arrow.id === this.inspectedArrowId) {
      lineWidthScale = 1.12;
      glowColor = color;
      glowBlur = 8;
    }

    // Hint pulse
    if (isHinted) {
      const pulse = 0.5 + 0.5 * Math.sin((now - this.hintStartedAt) * 0.008);
      lineWidthScale = 1.16 + pulse * 0.14;
      glowColor = this.theme === 'light' ? '#16a88c' : '#ffffff';
      glowBlur = 10 + pulse * 10;
    }

    // Blocked lunge & recoil animation
    const blocked = this.blockedAnims.get(arrow.id);
    if (blocked) {
      const p = clamp((now - blocked.startTime) / blocked.duration, 0, 1);
      // Fast lunge out (0..0.24), impact hold/bounce back (0.24..0.65), settle
      let shift = 0;
      if (p < 0.24) {
        shift = blocked.lungeDist * easeOutCubic(p / 0.24);
      } else if (p < 0.62) {
        const backT = (p - 0.24) / 0.38;
        shift = blocked.lungeDist * (1 - easeInOutQuad(backT));
      } else {
        const damped = Math.sin((p - 0.62) * Math.PI * 3) * (1 - p) * 0.12;
        shift = Math.max(0, damped);
      }

      if (shift > 1e-3) {
        const vec = DIR_VEC[arrow.dir] || { dr: 0, dc: 1 };
        const last = arrow._pts[arrow._pts.length - 1];
        const ext = arrow._pts.slice();
        ext.push({
          x: last.x + vec.dc * (blocked.lungeDist + 1),
          y: last.y + vec.dr * (blocked.lungeDist + 1),
        });
        const len = Math.max(1, arrow.cells.length - 1);
        pts = slicePolyline(ext, shift, shift + len);
      }

      // Flash red tint during impact
      if (p < 0.65) {
        color = '#ff546a';
        glowColor = '#ff3855';
        glowBlur = 12 * (1 - p / 0.65);
      }
    }

    drawArrowPath(ctx, pts, cellSize, color, {
      lineWidthScale,
      densityScale: this._getDensityScale(),
      glowColor,
      glowBlur,
      headScale: isHinted ? 1.15 : 1,
    });
  }

  _drawHintEffect(ctx, arrow, cellSize, now) {
    const pulse = 0.5 + 0.5 * Math.sin((now - this.hintStartedAt) * 0.008);
    const tip = arrow.cells[arrow.cells.length - 1];
    const vec = DIR_VEC[arrow.dir];
    if (!vec) return;

    // Animated escape sightline
    let endR = tip.r;
    let endC = tip.c;
    while (endR >= 0 && endR < this.rows && endC >= 0 && endC < this.cols) {
      endR += vec.dr;
      endC += vec.dc;
    }

    ctx.save();
    ctx.strokeStyle = this.theme === 'light' ? '#16a88c' : '#64e5cb';
    ctx.lineWidth = Math.max(2, cellSize * 0.12);
    ctx.globalAlpha = 0.45 + pulse * 0.35;
    ctx.setLineDash([cellSize * 0.28, cellSize * 0.2]);
    ctx.lineDashOffset = -((now * 0.05) % (cellSize * 0.48));
    ctx.beginPath();
    ctx.moveTo((tip.c + 0.5) * cellSize, (tip.r + 0.5) * cellSize);
    ctx.lineTo((endC + 0.5) * cellSize, (endR + 0.5) * cellSize);
    ctx.stroke();

    // Pulsing halo ring around arrowhead tip
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(
      (tip.c + 0.5) * cellSize,
      (tip.r + 0.5) * cellSize,
      cellSize * (0.45 + pulse * 0.28),
      0,
      Math.PI * 2
    );
    ctx.strokeStyle = this.theme === 'light' ? '#16a88c' : '#ffffff';
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.65 - pulse * 0.35;
    ctx.stroke();
    ctx.restore();
  }

  _drawBlockedEffects(ctx, cellSize, now) {
    // 1) Red dashed laser from blocked arrow tip to blocker cell
    for (const [arrowId, anim] of this.blockedAnims.entries()) {
      if (!anim.blockerCell) continue;
      const arrow = this.arrows.find((a) => a.id === arrowId);
      if (!arrow) continue;

      const p = clamp((now - anim.startTime) / anim.duration, 0, 1);
      const alpha = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8;
      if (alpha <= 0.01) continue;

      const tip = arrow.cells[arrow.cells.length - 1];
      ctx.save();
      ctx.strokeStyle = '#ff4b62';
      ctx.lineWidth = Math.max(2, cellSize * 0.11);
      ctx.globalAlpha = alpha * 0.85;
      ctx.setLineDash([cellSize * 0.22, cellSize * 0.16]);
      ctx.beginPath();
      ctx.moveTo((tip.c + 0.5) * cellSize, (tip.r + 0.5) * cellSize);
      ctx.lineTo((anim.blockerCell.c + 0.5) * cellSize, (anim.blockerCell.r + 0.5) * cellSize);
      ctx.stroke();
      ctx.restore();
    }

    // 2) Pulsing red impact rings on blocker cells
    for (let i = 0; i < this.blockerFlashes.length; i++) {
      const f = this.blockerFlashes[i];
      const p = clamp((now - f.startTime) / f.duration, 0, 1);
      const alpha = 1 - p;
      const cx = (f.c + 0.5) * cellSize;
      const cy = (f.r + 0.5) * cellSize;

      ctx.save();
      // Filled red flash dot
      ctx.fillStyle = '#ff455e';
      ctx.globalAlpha = alpha * 0.42;
      ctx.beginPath();
      ctx.arc(cx, cy, cellSize * (0.42 + p * 0.16), 0, Math.PI * 2);
      ctx.fill();

      // Expanding crisp impact ring
      ctx.strokeStyle = '#ff546a';
      ctx.lineWidth = Math.max(2, cellSize * 0.1);
      ctx.globalAlpha = alpha * 0.92;
      ctx.beginPath();
      ctx.arc(cx, cy, cellSize * (0.35 + p * 0.55), 0, Math.PI * 2);
      ctx.stroke();

      // Small X mark inside blocker cell for unmistakable feedback
      const r = cellSize * 0.18;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.6, cellSize * 0.08);
      ctx.lineCap = 'round';
      ctx.globalAlpha = alpha * 0.9;
      ctx.beginPath();
      ctx.moveTo(cx - r, cy - r);
      ctx.lineTo(cx + r, cy + r);
      ctx.moveTo(cx + r, cy - r);
      ctx.lineTo(cx - r, cy + r);
      ctx.stroke();

      ctx.restore();
    }
  }

  _drawEscapingArrows(ctx, cellSize, now) {
    for (let i = 0; i < this.escapingArrows.length; i++) {
      const a = this.escapingArrows[i];
      const t = clamp((now - a.startTime) / a.duration, 0, 1);
      // Accelerating snake launch curve: snappy start, fast zip out
      const eased = 0.25 * t + 0.75 * t * t;
      const s = eased * a.exitDist;
      const sliced = slicePolyline(a.pts, s, s + a.length);
      if (sliced.length < 2) continue;

      // Smooth fade only near the very end of the exit
      const alpha = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1;
      const color = this._resolveColor(a);
      drawArrowPath(ctx, sliced, cellSize, color, {
        alpha: clamp(alpha, 0, 1),
        densityScale: this._getDensityScale(),
        glowColor: color,
        glowBlur: 6,
      });
    }
  }

  _drawParticles(ctx, cellSize, now) {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const t = clamp((now - p.startTime) / p.duration, 0, 1);
      const dt = (now - p.startTime) / 1000;
      const x = (p.x + p.vx * dt) * cellSize;
      const y = (p.y + p.vy * dt) * cellSize;
      const radius = Math.max(1.2, cellSize * 0.1 * (1 - t));

      ctx.save();
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  destroy() {
    this.stop();
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
  }
}
