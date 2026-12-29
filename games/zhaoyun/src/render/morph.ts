import type { HeroRarity, SoldierKind } from '../core/types';

const CALLIGRAPHY = '"Kaiti SC", "STKaiti", "KaiTi", "DFKai-SB", "BiauKai", "Songti SC", serif';

/** Top-right clean superscript level digit matching original frames */
export function drawLevelBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  level: number,
  color = '#181614',
): void {
  ctx.save();
  ctx.font = `700 ${Math.max(10, Math.round(size * 0.27))}px sans-serif`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = 'rgba(246, 244, 235, 0.92)';
  const label = String(level);
  ctx.strokeText(label, x + size - 3, y + 2);
  ctx.fillStyle = color;
  ctx.fillText(label, x + size - 3, y + 2);
  ctx.restore();
}

/**
 * Draw authentic hand-drawn calligraphy soldiers (刀 / 弓 / 枪 / 骑):
 * - 弓: stays morph-curved into the iconic hand-drawn bow-and-arrow silhouette when engaged/aiming
 * - 枪: bold 枪 calligraphy with a long sleek black ink spear + sharp arrowhead thrusting right through it
 * - 刀 & 骑: chunky calligraphy (~74% of tile) with crisp blade arc / sharp ink lance thrusts
 */
export function drawSoldierGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  kind: SoldierKind,
  level: number,
  morph: number,
  aimAngle: number,
  time = 0,
  hasTarget = false,
): void {
  ctx.save();
  ctx.translate(cx, cy);

  const m = Math.max(0, Math.min(1, morph));
  const fontSize = Math.round(size * (0.72 + (level - 1) * 0.01));

  // ---------- 弓: compact calligraphic recurve bow aimed at target (frames 400, 451, 270, 253) ----------
  if (kind === '弓' && (hasTarget || m > 0.04)) {
    ctx.save();
    ctx.translate(-size * 0.02, size * 0.02);
    ctx.rotate(aimAngle);

    // Draw phase: taut string pulls back crisply while drawing, rebounds subtly after release
    const pull =
      m > 0.35
        ? size * (0.09 + ((m - 0.35) / 0.65) * 0.11)
        : m > 0.04
          ? size * (0.03 + Math.sin(m * 55) * m * 0.05)
          : size * 0.08;

    // Compact recurve bow silhouette (~0.56 * size span) with generous margin around tile & level badge
    const tipX = -size * 0.08;
    const tipY = size * 0.265;
    const crestX = size * 0.175;
    const gripX = size * 0.035;

    ctx.strokeStyle = '#181614';
    ctx.lineWidth = Math.max(2.3, size * 0.06);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(tipX, -tipY);
    ctx.bezierCurveTo(
      crestX,
      -tipY * 0.92,
      crestX * 0.95,
      -size * 0.09,
      gripX,
      0,
    );
    ctx.bezierCurveTo(
      crestX * 0.95,
      size * 0.09,
      crestX,
      tipY * 0.92,
      tipX,
      tipY,
    );
    ctx.stroke();

    // Crisp 1.1px taut/pulled bowstring
    const nockX = tipX - pull;
    ctx.strokeStyle = '#242220';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(tipX, -tipY);
    ctx.lineTo(nockX, 0);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    // Compact black arrow staying cleanly inside tile (headX <= size * 0.34)
    if (hasTarget || m > 0.28) {
      const headX = size * 0.29 - (m > 0.35 ? (m - 0.35) * size * 0.07 : 0);
      ctx.strokeStyle = '#181614';
      ctx.lineWidth = Math.max(1.5, size * 0.032);
      ctx.beginPath();
      ctx.moveTo(nockX, 0);
      ctx.lineTo(headX, 0);
      ctx.stroke();

      // Compact sharp triangular arrowhead (tip <= size * 0.34)
      ctx.fillStyle = '#181614';
      ctx.beginPath();
      ctx.moveTo(headX + size * 0.055, 0);
      ctx.lineTo(headX - size * 0.045, -size * 0.048);
      ctx.lineTo(headX - size * 0.015, 0);
      ctx.lineTo(headX - size * 0.045, size * 0.048);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
    ctx.restore();
    return;
  }

  // ---------- 枪: forward-leaning calligraphic 枪 + sleek leading-edge spear point (frames 400, 451, 270, 253) ----------
  if (kind === '枪' && (hasTarget || m > 0.04)) {
    const thrust = m > 0.04 ? Math.sin(m * Math.PI) : 0;
    const lunge = thrust * size * 0.13;
    const rawTilt = Math.sin(aimAngle) * 0.18 + Math.cos(aimAngle) * 0.09 * thrust;
    const tilt = Math.max(-0.22, Math.min(0.22, rawTilt));

    // Clean, legible 枪 glyph leaning subtly toward aimAngle (NO thick bar across its face)
    ctx.save();
    ctx.translate(Math.cos(aimAngle) * lunge * 0.42, Math.sin(aimAngle) * lunge * 0.42);
    ctx.rotate(tilt);
    ctx.scale(1 + thrust * 0.06, 1 - thrust * 0.04);
    ctx.font = `bold ${fontSize}px ${CALLIGRAPHY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#181614';
    ctx.fillText('枪', 0, size * 0.04);
    ctx.restore();

    // Sleek tapered black spear-point projecting cleanly from leading edge
    ctx.save();
    ctx.rotate(aimAngle);
    const baseX = size * (0.17 + thrust * 0.05);
    const tipX = size * (0.46 + thrust * 0.34);
    const neckX = tipX - size * 0.15;

    // Slender tapered shaft emerging from leading edge
    ctx.strokeStyle = '#181614';
    ctx.lineWidth = Math.max(1.8, size * 0.04);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(baseX, 0);
    ctx.lineTo(neckX + size * 0.03, 0);
    ctx.stroke();

    // Razor-sharp narrow diamond spearhead
    ctx.fillStyle = '#181614';
    ctx.beginPath();
    ctx.moveTo(tipX + size * 0.05, 0);
    ctx.lineTo(neckX, -size * 0.062);
    ctx.lineTo(neckX + size * 0.035, 0);
    ctx.lineTo(neckX, size * 0.062);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
    ctx.restore();
    return;
  }

  // ---------- 刀: snappy forward chop-lean + squash-stretch + subtle steel glint ----------
  if (kind === '刀' && m > 0.04) {
    const chop = Math.sin(m * Math.PI);
    const facing = Math.cos(aimAngle) >= 0 ? 1 : -1;
    const lean = (m - 0.36) * 0.46 * facing;

    // Subtle crisp steel glint near leading edge (no heavy dark bowl arc inside tile)
    ctx.save();
    ctx.rotate(aimAngle);
    const gx = size * (0.22 + chop * 0.08);
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.85 * chop).toFixed(2)})`;
    ctx.lineWidth = Math.max(1.8, size * 0.04);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(gx - size * 0.06, -size * 0.12);
    ctx.lineTo(gx + size * 0.06, size * 0.12);
    ctx.stroke();
    ctx.strokeStyle = `rgba(24, 22, 20, ${(0.45 * chop).toFixed(2)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gx - size * 0.04, -size * 0.1);
    ctx.lineTo(gx + size * 0.07, size * 0.11);
    ctx.stroke();
    ctx.restore();

    ctx.translate(Math.cos(aimAngle) * chop * size * 0.085, Math.sin(aimAngle) * chop * size * 0.085);
    ctx.rotate(lean);
    ctx.scale(1 + chop * 0.13, 1 - chop * 0.06);
  } else if (kind === '骑' && m > 0.04) {
    // ---------- 骑: crisp energetic charge bounce/lean (targeted needle-lances drawn via spearLunge) ----------
    const pulse = Math.sin(m * Math.PI);
    ctx.translate(Math.cos(aimAngle) * pulse * size * 0.065, -pulse * size * 0.075);
    ctx.rotate(Math.cos(aimAngle) * pulse * 0.085);
    ctx.scale(1 + pulse * 0.08, 1 - pulse * 0.03);
  }

  // Main chunky black calligraphy glyph
  ctx.font = `bold ${fontSize}px ${CALLIGRAPHY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#181614';
  ctx.fillText(kind, 0, size * 0.04);
  void time;

  ctx.restore();
}

/**
 * Crisp hand-drawn white-with-black-outline comic motion smear trailing behind a melee hero blade
 * during a swing (matching 关平's sweeping white comic trail in frames 253 & 287).
 */
function drawComicSwingSmear(
  ctx: CanvasRenderingContext2D,
  innerR: number,
  outerR: number,
  sweepSpan: number,
  alpha: number,
): void {
  if (alpha <= 0.02) return;
  const steps = 10;
  ctx.save();
  ctx.globalAlpha = Math.min(0.92, alpha);

  // Sweeping tapered crescent polygon trailing behind blade angle (0 -> -sweepSpan)
  ctx.beginPath();
  // Outer edge from leading edge (0) back to sharp tail (-sweepSpan)
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const a = -f * sweepSpan;
    const r = outerR * (1 - f * 0.08);
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  // Inner edge returning from sharp tail (-sweepSpan) back to leading edge (0)
  for (let i = steps; i >= 0; i--) {
    const f = i / steps;
    const a = -f * sweepSpan;
    const r = innerR + (outerR * 0.92 - innerR) * Math.pow(f, 1.35);
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();

  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#1e1c1a';
  ctx.lineWidth = 1.25;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Delicate inner hand-drawn comic speed-line
  const midR = innerR + (outerR - innerR) * 0.56;
  ctx.strokeStyle = 'rgba(30, 28, 26, 0.36)';
  ctx.lineWidth = 0.9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, midR, -sweepSpan * 0.72, -sweepSpan * 0.14);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draw crisp hand-drawn signature weapon cleanly poised / swinging over a 2×1 hero tile.
 * ALL 12 generals display their distinct black-outlined weapon cleanly poised along the side/edge
 * when idle AND animated toward aimAngle with white comic swing smears when attacking
 * (matching frames 241, 253, 279, 287, 319, 326).
 */
export function drawHeroWeaponOverlay(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cs: number,
  skillId: string,
  rarity: HeroRarity,
  morph: number,
  skillFlash: number,
  aimAngle: number,
  time: number,
): void {
  const m = Math.max(0, Math.min(1, morph));
  const sf = Math.max(0, Math.min(1, skillFlash));
  const intensity = Math.max(m, sf);
  const swing = Math.sin(intensity * Math.PI);
  const active = intensity > 0.04;
  const smearAlpha = m > 0.25 ? Math.sin(((m - 0.25) / 0.75) * Math.PI) * 0.92 : 0;

  ctx.save();
  ctx.translate(cx, cy);

  switch (skillId) {
    case 'guanping': {
      // 关平：三尖刀 (three-pronged white blade + tan collar + slate shaft, frames 241, 253, 279, 326)
      ctx.save();
      if (active) {
        ctx.rotate(aimAngle + (intensity - 0.5) * 1.15);
        ctx.translate(swing * cs * 0.22, 0);
        if (smearAlpha > 0.02) {
          drawComicSwingSmear(ctx, cs * 0.24, cs * 0.66, 0.95, smearAlpha);
        }
      } else {
        ctx.translate(-cs * 0.22, cs * 0.04);
        ctx.rotate(Math.PI * 0.68);
      }
      // Shaft
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = Math.max(3.6, cs * 0.075);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-cs * 0.44, 0);
      ctx.lineTo(cs * 0.22, 0);
      ctx.stroke();
      ctx.strokeStyle = '#6b7585';
      ctx.lineWidth = Math.max(1.8, cs * 0.036);
      ctx.stroke();

      // Collar
      ctx.fillStyle = '#d4a359';
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 1.4;
      ctx.fillRect(cs * 0.16, -cs * 0.065, cs * 0.08, cs * 0.13);
      ctx.strokeRect(cs * 0.16, -cs * 0.065, cs * 0.08, cs * 0.13);

      // Iconic three-pronged white blade head
      ctx.fillStyle = '#faf9f5';
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cs * 0.24, -cs * 0.065);
      ctx.lineTo(cs * 0.54, -cs * 0.13);
      ctx.lineTo(cs * 0.49, -cs * 0.055);
      ctx.lineTo(cs * 0.64, 0);
      ctx.lineTo(cs * 0.49, cs * 0.055);
      ctx.lineTo(cs * 0.54, cs * 0.13);
      ctx.lineTo(cs * 0.24, cs * 0.065);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (sf > 0.08) {
        ctx.strokeStyle = `rgba(155, 81, 224, ${(0.72 * swing).toFixed(2)})`;
        ctx.lineWidth = Math.max(2.6, cs * 0.09 * swing);
        ctx.beginPath();
        ctx.arc(0, 0, cs * 0.84, -Math.PI * 0.42, Math.PI * 0.42);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'machao': {
      // 马超：虎头湛金枪 (sleek crisp spear poised along right edge or jabbing cleanly, frames 319 & 326)
      ctx.save();
      if (active) {
        ctx.rotate(aimAngle);
        ctx.translate(swing * cs * 0.34, 0);
      } else {
        ctx.translate(cs * 0.72, cs * 0.08);
        ctx.rotate(-Math.PI * 0.5);
      }
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = Math.max(3.2, cs * 0.066);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-cs * 0.48, 0);
      ctx.lineTo(cs * 0.46, 0);
      ctx.stroke();
      ctx.strokeStyle = '#b48a3e';
      ctx.lineWidth = Math.max(1.4, cs * 0.028);
      ctx.stroke();

      // White silver diamond spearhead
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cs * 0.74, 0);
      ctx.lineTo(cs * 0.44, -cs * 0.085);
      ctx.lineTo(cs * 0.4, 0);
      ctx.lineTo(cs * 0.44, cs * 0.085);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (sf > 0.08) {
        ctx.strokeStyle = `rgba(56, 189, 248, ${(0.88 * swing).toFixed(2)})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        for (let i = 1; i <= 5; i++) {
          ctx.lineTo(cs * (i * 0.13), (i % 2 === 0 ? 1 : -1) * cs * 0.1 * Math.sin(time * 32 + i));
        }
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'zhaoyun': {
      // 赵云：亮银枪 (poised vertically along right edge, silver spearhead + crimson tassel)
      ctx.save();
      if (active) {
        ctx.rotate(aimAngle);
        ctx.translate(swing * cs * 0.38, 0);
      } else {
        ctx.translate(cs * 0.72, cs * 0.08);
        ctx.rotate(-Math.PI * 0.5);
      }
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-cs * 0.5, 0);
      ctx.lineTo(cs * 0.46, 0);
      ctx.stroke();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Subtle crimson spear tassel
      ctx.fillStyle = '#c83e2b';
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(cs * 0.39, 0, cs * 0.055, cs * 0.07, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cs * 0.76, 0);
      ctx.lineTo(cs * 0.45, -cs * 0.09);
      ctx.lineTo(cs * 0.41, 0);
      ctx.lineTo(cs * 0.45, cs * 0.09);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'guanyu': {
      // 关羽：青龙偃月刀 (poised along right edge, sweeping comic white smear on swing)
      ctx.save();
      if (active) {
        ctx.rotate(aimAngle + (intensity - 0.5) * 1.35);
        if (smearAlpha > 0.02) {
          drawComicSwingSmear(ctx, cs * 0.28, cs * 0.78, 1.05, smearAlpha);
        }
      } else {
        ctx.translate(cs * 0.7, cs * 0.06);
        ctx.rotate(-Math.PI * 0.5);
      }
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-cs * 0.46, 0);
      ctx.lineTo(cs * 0.32, 0);
      ctx.stroke();
      ctx.strokeStyle = '#7c5638';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#e6f7f2';
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cs * 0.28, -cs * 0.04);
      ctx.quadraticCurveTo(cs * 0.64, -cs * 0.22, cs * 0.78, -cs * 0.02);
      ctx.quadraticCurveTo(cs * 0.58, cs * 0.14, cs * 0.28, cs * 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (sf > 0.08) {
        ctx.strokeStyle = `rgba(20, 184, 166, ${(0.78 * swing).toFixed(2)})`;
        ctx.lineWidth = Math.max(2.6, cs * 0.11 * swing);
        ctx.beginPath();
        ctx.arc(0, 0, cs * 0.9, -Math.PI * 0.44, Math.PI * 0.44);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'zhangfei':
    case 'zhangbao': {
      // 张飞 / 张苞：丈八蛇矛 (poised along right edge, comic white smear on sweep/thrust)
      ctx.save();
      if (active) {
        ctx.rotate(aimAngle + (intensity - 0.5) * 0.55);
        ctx.translate(swing * cs * 0.28, 0);
        if (smearAlpha > 0.02) {
          drawComicSwingSmear(ctx, cs * 0.28, cs * 0.74, 0.72, smearAlpha);
        }
      } else {
        ctx.translate(cs * 0.7, cs * 0.08);
        ctx.rotate(-Math.PI * 0.5);
      }
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 3.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-cs * 0.48, 0);
      ctx.lineTo(cs * 0.26, 0);
      ctx.stroke();
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(cs * 0.26, 0);
      ctx.bezierCurveTo(cs * 0.38, -cs * 0.12, cs * 0.5, cs * 0.12, cs * 0.62, -cs * 0.06);
      ctx.lineTo(cs * 0.76, 0);
      ctx.stroke();
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'huangzhong':
    case 'huangzu': {
      // 黄忠 / 黄祖：宝雕弓 / 雕翎弓 (sleek compact calligraphic recurve bow tucked neatly at side, never obscures 黄 忠)
      const isGoldBow = skillId === 'huangzhong';
      const bowFill = isGoldBow ? '#d48d28' : '#7b589c';
      ctx.save();
      if (active) {
        // Shift smoothly toward aiming edge so the bow frames cleanly outside the hero glyphs
        ctx.translate(Math.cos(aimAngle) * cs * 0.38, Math.sin(aimAngle) * cs * 0.16);
        ctx.rotate(aimAngle);
      } else {
        // Tucked neatly along right edge of 2×1 tile
        ctx.translate(cs * 0.68, cs * 0.02);
      }

      const tipX = -cs * 0.07;
      const tipY = cs * 0.27;
      const crestX = cs * 0.15;
      const gripX = cs * 0.03;
      const pull = active ? cs * (0.06 + swing * 0.12) : cs * 0.035;

      // Crisp black-outlined bronze/plum recurve bow limbs
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const traceBow = () => {
        ctx.beginPath();
        ctx.moveTo(tipX, -tipY);
        ctx.bezierCurveTo(crestX, -tipY * 0.88, crestX * 0.9, -cs * 0.08, gripX, 0);
        ctx.bezierCurveTo(crestX * 0.9, cs * 0.08, crestX, tipY * 0.88, tipX, tipY);
      };
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = Math.max(4.0, cs * 0.085);
      traceBow();
      ctx.stroke();
      ctx.strokeStyle = bowFill;
      ctx.lineWidth = Math.max(1.8, cs * 0.04);
      traceBow();
      ctx.stroke();

      // Taut bowstring
      const nockX = tipX - pull;
      ctx.strokeStyle = '#242220';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(tipX, -tipY);
      ctx.lineTo(nockX, 0);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      // Compact nocked arrow
      const headX = active ? cs * (0.32 - swing * 0.05) : cs * 0.22;
      ctx.strokeStyle = isGoldBow && active ? '#ea580c' : '#1e1c1a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(nockX, 0);
      ctx.lineTo(headX, 0);
      ctx.stroke();

      ctx.fillStyle = isGoldBow && active ? '#fb923c' : '#1e1c1a';
      ctx.beginPath();
      ctx.moveTo(headX + cs * 0.075, 0);
      ctx.lineTo(headX - cs * 0.03, -cs * 0.045);
      ctx.lineTo(headX - cs * 0.005, 0);
      ctx.lineTo(headX - cs * 0.03, cs * 0.045);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
      break;
    }

    case 'liubei': {
      // 刘备：雌雄双股剑 (crossed twin swords poised neatly at right edge; scissoring slash + comic white smear)
      const drawSingleSword = (len: number) => {
        // Hilt
        ctx.strokeStyle = '#1e1c1a';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-len * 0.28, 0);
        ctx.lineTo(-len * 0.02, 0);
        ctx.stroke();
        ctx.strokeStyle = '#6b492e';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Golden crossguard
        ctx.fillStyle = '#e0ac3f';
        ctx.strokeStyle = '#1e1c1a';
        ctx.lineWidth = 1.25;
        ctx.fillRect(-len * 0.04, -cs * 0.075, cs * 0.055, cs * 0.15);
        ctx.strokeRect(-len * 0.04, -cs * 0.075, cs * 0.055, cs * 0.15);

        // Pale-ivory double-edged blade
        ctx.fillStyle = '#fef9e7';
        ctx.strokeStyle = '#1e1c1a';
        ctx.lineWidth = 1.45;
        ctx.beginPath();
        ctx.moveTo(cs * 0.02, -cs * 0.044);
        ctx.lineTo(len * 0.78, -cs * 0.034);
        ctx.lineTo(len * 0.94, 0);
        ctx.lineTo(len * 0.78, cs * 0.034);
        ctx.lineTo(cs * 0.02, cs * 0.044);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      };

      ctx.save();
      if (active) {
        ctx.rotate(aimAngle);
        if (smearAlpha > 0.02) {
          drawComicSwingSmear(ctx, cs * 0.18, cs * 0.68, 0.92, smearAlpha);
        }
        for (const dir of [-1, 1]) {
          ctx.save();
          ctx.rotate(dir * (0.42 - intensity * 0.52));
          ctx.translate(swing * cs * 0.12, dir * cs * 0.05);
          drawSingleSword(cs * 0.68);
          ctx.restore();
        }
      } else {
        // Crossed twin swords neatly poised on right side of 2×1 tile
        ctx.translate(cs * 0.68, cs * 0.06);
        for (const dir of [-1, 1]) {
          ctx.save();
          ctx.rotate(-Math.PI * 0.5 + dir * 0.28);
          drawSingleSword(cs * 0.52);
          ctx.restore();
        }
      }
      ctx.restore();
      break;
    }

    case 'huanggai': {
      // 黄盖：铁鞭 (segmented steel rod with brass collar poised along right edge; snapping whip + comic smear)
      ctx.save();
      if (active) {
        ctx.rotate(aimAngle + (intensity - 0.5) * 1.15);
        ctx.translate(swing * cs * 0.14, 0);
        if (smearAlpha > 0.02) {
          drawComicSwingSmear(ctx, cs * 0.18, cs * 0.68, 0.95, smearAlpha);
        }
      } else {
        ctx.translate(cs * 0.72, cs * 0.08);
        ctx.rotate(-Math.PI * 0.5);
      }

      // Hilt
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-cs * 0.36, 0);
      ctx.lineTo(-cs * 0.1, 0);
      ctx.stroke();
      ctx.strokeStyle = '#734f32';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Brass guard collar
      ctx.fillStyle = '#d49a3a';
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 1.3;
      ctx.fillRect(-cs * 0.12, -cs * 0.065, cs * 0.065, cs * 0.13);
      ctx.strokeRect(-cs * 0.12, -cs * 0.065, cs * 0.065, cs * 0.13);

      // Segmented steel whip-rod
      const rodLen = active ? cs * 0.64 : cs * 0.52;
      ctx.fillStyle = '#7b8288';
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-cs * 0.055, -cs * 0.048, rodLen, cs * 0.096, 2.2);
      ctx.fill();
      ctx.stroke();

      // Bamboo-joint iron segments
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 1.25;
      for (let i = 1; i <= 3; i++) {
        const sx = -cs * 0.055 + (rodLen * i) / 4;
        ctx.beginPath();
        ctx.moveTo(sx, -cs * 0.048);
        ctx.lineTo(sx, cs * 0.048);
        ctx.stroke();
      }

      if (sf > 0.08) {
        ctx.strokeStyle = `rgba(249, 115, 22, ${(0.8 * swing).toFixed(2)})`;
        ctx.lineWidth = Math.max(2.4, cs * 0.085 * swing);
        ctx.beginPath();
        ctx.arc(0, 0, cs * 0.76, -Math.PI * 0.4, Math.PI * 0.4);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    default: {
      // 关兴 (冷艳锯) / 张翼 (斩马刀)：poised curved broad ink saber along right edge + comic white swing smear
      const isGuanxing = skillId === 'guanxing';
      ctx.save();
      if (active) {
        ctx.rotate(aimAngle + (intensity - 0.5) * 1.15);
        ctx.translate(swing * cs * 0.16, 0);
        if (smearAlpha > 0.02) {
          drawComicSwingSmear(ctx, cs * 0.2, cs * 0.7, 0.96, smearAlpha);
        }
      } else {
        ctx.translate(cs * 0.7, cs * 0.08);
        ctx.rotate(-Math.PI * 0.5);
      }

      // Shaft / hilt
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-cs * 0.4, 0);
      ctx.lineTo(cs * 0.1, 0);
      ctx.stroke();
      ctx.strokeStyle = '#6f4e34';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Collar
      ctx.fillStyle = '#d3a356';
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 1.3;
      ctx.fillRect(cs * 0.05, -cs * 0.06, cs * 0.06, cs * 0.12);
      ctx.strokeRect(cs * 0.05, -cs * 0.06, cs * 0.06, cs * 0.12);

      // Hand-drawn pale-steel curved saber blade
      ctx.fillStyle = isGuanxing ? '#f1f5f9' : '#faf9f5';
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 1.55;
      ctx.beginPath();
      ctx.moveTo(cs * 0.11, -cs * 0.045);
      ctx.quadraticCurveTo(cs * 0.42, -cs * 0.135, cs * 0.64, -cs * 0.01);
      ctx.quadraticCurveTo(cs * 0.44, cs * 0.08, cs * 0.11, cs * 0.045);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (sf > 0.08) {
        const accent = rarity === 'gold' ? '242, 184, 36' : '155, 81, 224';
        ctx.strokeStyle = `rgba(${accent}, ${(0.72 * swing).toFixed(2)})`;
        ctx.lineWidth = Math.max(2.4, cs * 0.08 * swing);
        ctx.beginPath();
        ctx.arc(0, 0, cs * 0.78, -Math.PI * 0.4, Math.PI * 0.4);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
  }

  ctx.restore();
}

/**
 * Sleeping single golden hero characters (matching frames 400, 451, 279, 319, 348):
 * - Golden-olive calligraphy (#9e7b34)
 * - NO oversized grey nightcap!
 * - Tiny pulsing pale-blue sleeping bubble near top-right + subtle small crisp black `z` drifting up
 */
export function drawHeroCharGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  char: string,
  sleeping: boolean,
  time = 0,
): void {
  const seed = (char.charCodeAt(0) % 13) * 0.63;
  ctx.save();
  ctx.translate(cx, cy);

  const breathe = sleeping ? Math.sin(time * 2.2 + seed) : 0;
  if (sleeping) {
    ctx.scale(1 - breathe * 0.018, 1 + breathe * 0.028);
  }

  ctx.font = `bold ${Math.round(size * 0.7)}px ${CALLIGRAPHY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(84, 62, 22, 0.25)';
  ctx.strokeText(char, 0, size * 0.05);
  ctx.fillStyle = '#9e7b34';
  ctx.fillText(char, 0, size * 0.05);

  if (sleeping) {
    // Tiny pulsing pale-blue sleeping bubble (snot bubble) near upper-right
    const bubbleScale = 0.85 + 0.22 * (0.5 + 0.5 * breathe);
    ctx.save();
    ctx.translate(size * 0.16, -size * 0.2);
    ctx.rotate(-0.58);
    ctx.scale(bubbleScale, bubbleScale);

    const br = Math.max(3.6, size * 0.115);
    ctx.fillStyle = 'rgba(182, 214, 232, 0.9)';
    ctx.strokeStyle = '#252c30';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(br * 0.45, -br * 0.7, br * 1.45, -br * 0.65, br * 1.55, 0);
    ctx.bezierCurveTo(br * 1.45, br * 0.65, br * 0.45, br * 0.7, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Tiny white gloss dot on bubble
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.beginPath();
    ctx.arc(br * 0.98, -br * 0.16, br * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Subtle small crisp black `z` drifting upward
    const p = (time * 0.62 + seed * 0.21) % 1;
    const alpha = Math.sin(p * Math.PI) * 0.88;
    const zx = size * (0.06 + Math.sin(p * Math.PI * 2) * 0.05);
    const zy = -size * (0.34 + p * 0.26);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#181614';
    ctx.font = `700 ${Math.max(9, Math.round(size * (0.2 + p * 0.05)))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('z', zx, zy);
    ctx.restore();
  }

  ctx.restore();
}

/** Crisp comic jagged white-with-black-outline starburst (✸) on enemy hit/kill (frames 400, 279, 319, 458) */
export function drawHitStarburst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  progress: number,
  seed = 0,
): void {
  const p = Math.max(0, Math.min(1, progress));
  const scale = p < 0.25 ? 0.55 + (p / 0.25) * 0.55 : 1.1 - (p - 0.25) * 0.2;
  const alpha = p > 0.6 ? (1 - p) / 0.4 : 1;
  const spikes = 10;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(seed * 0.7);
  ctx.scale(scale, scale);
  ctx.globalAlpha = Math.max(0, alpha);

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#181614';
  ctx.lineWidth = Math.max(1.5, radius * 0.12);
  ctx.lineJoin = 'miter';

  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i * Math.PI) / spikes;
    const jitter = i % 2 === 0 ? 0.86 + ((i * 7 + seed * 3) % 5) * 0.07 : 0.42 + ((i * 5) % 3) * 0.06;
    const r = radius * jitter;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

/**
 * Hand-drawn earthy forest-olive calligraphy 「农」 with jaunty mini woven bamboo straw hat (斗笠),
 * joyful bounce on bun harvest, and sleek 2.5px warm-gold bottom progress hairline when producing.
 */
export function drawPeasantGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  harvestPop = 0,
  progressFrac = 0,
  showProgress = false,
  time = 0,
): void {
  const pop = Math.max(0, Math.min(1, harvestPop));
  const bounce = Math.sin(pop * Math.PI);
  const idleSway = showProgress ? Math.sin(time * 2.6 + cx * 0.05) * 0.04 : 0;

  ctx.save();
  ctx.translate(cx, cy);

  // Sleek 2.5px warm-gold harvest progress hairline tucked along the very bottom edge of the tile
  if (showProgress) {
    const barW = size * 0.78;
    const barH = 2.6;
    const bx = -barW / 2;
    const by = size * 0.415;
    ctx.fillStyle = 'rgba(24, 22, 20, 0.24)';
    ctx.beginPath();
    ctx.roundRect(bx, by, barW, barH, 1.3);
    ctx.fill();

    const fillW = Math.max(0, Math.min(1, progressFrac)) * barW;
    if (fillW > 0.5) {
      ctx.fillStyle = pop > 0.15 ? '#ffe27a' : '#df9f24';
      ctx.beginPath();
      ctx.roundRect(bx, by, fillW, barH, 1.3);
      ctx.fill();
    }
  }

  // Bounce & gentle sway on harvest
  ctx.translate(0, -bounce * size * 0.08);
  ctx.scale(1 + bounce * 0.14, 1 - bounce * 0.06);

  // Earthy forest-olive calligraphy 「农」
  ctx.font = `bold ${Math.round(size * 0.64)}px ${CALLIGRAPHY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(30, 28, 26, 0.34)';
  ctx.strokeText('农', 0, size * 0.11);
  ctx.fillStyle = '#4b6b3a';
  ctx.fillText('农', 0, size * 0.11);

  // Jaunty mini woven bamboo straw hat (斗笠) perched cleanly atop 农
  ctx.save();
  ctx.translate(-size * 0.03, -size * 0.21);
  ctx.rotate(-0.11 + idleSway + bounce * 0.08);

  const brimHalfW = size * 0.28;
  const crownH = size * 0.15;

  // Conical woven bamboo hat silhouette
  ctx.fillStyle = '#d4b26a';
  ctx.strokeStyle = '#1e1c1a';
  ctx.lineWidth = 1.35;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-brimHalfW, size * 0.045);
  ctx.quadraticCurveTo(0, -crownH * 1.15, 0, -crownH);
  ctx.quadraticCurveTo(0, -crownH * 1.15, brimHalfW, size * 0.045);
  ctx.quadraticCurveTo(0, size * 0.085, -brimHalfW, size * 0.045);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Warm shadowed underside rim & radial bamboo weave ribs
  ctx.strokeStyle = 'rgba(116, 78, 26, 0.55)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(0, -crownH + 1);
  ctx.lineTo(-brimHalfW * 0.52, size * 0.05);
  ctx.moveTo(0, -crownH + 1);
  ctx.lineTo(brimHalfW * 0.52, size * 0.05);
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}

export function drawShovelIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-Math.PI / 4);

  // Wooden handle with black outline
  ctx.strokeStyle = '#1e1c1a';
  ctx.lineWidth = Math.max(4.4, size * 0.13);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, size * 0.32);
  ctx.lineTo(0, -size * 0.04);
  ctx.stroke();

  ctx.strokeStyle = '#a46435';
  ctx.lineWidth = Math.max(2.4, size * 0.075);
  ctx.stroke();

  // Grey steel spade blade (matching frames 400, 319, 458)
  ctx.fillStyle = '#9aa1a6';
  ctx.strokeStyle = '#1e1c1a';
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(-size * 0.2, -size * 0.02);
  ctx.lineTo(size * 0.2, -size * 0.02);
  ctx.quadraticCurveTo(size * 0.18, -size * 0.27, 0, -size * 0.36);
  ctx.quadraticCurveTo(-size * 0.18, -size * 0.27, -size * 0.2, -size * 0.02);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

/**
 * Standing shovel digging animation on tile (matching frame 400):
 * Vertical wooden handle + grey pointed spade plunging down with dirt particles.
 */
export function drawShovelDigging(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  progress: number,
  golden = false,
): void {
  const p = Math.max(0, Math.min(1, progress));
  const fade = p > 0.8 ? (1 - p) / 0.2 : 1;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = Math.max(0, fade);

  // Flying slate dirt clods (plus gleaming golden dust sparkles for 金铲)
  const particleCount = golden ? 8 : 6;
  for (let i = 0; i < particleCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const lp = (p * 1.4 + (i % 3) * 0.12) % 1;
    const px = side * size * (0.16 + ((i * 0.11) % 0.28)) * lp * 1.3;
    const py = size * 0.2 - Math.sin(lp * Math.PI) * size * 0.32 + lp * lp * size * 0.16;
    const r = Math.max(1.5, size * (0.062 - lp * 0.032));
    ctx.fillStyle = golden
      ? i % 3 === 0
        ? '#fff3a8'
        : i % 2 === 0
          ? '#f2b824'
          : '#858d88'
      : i % 2 === 0
        ? '#5c635f'
        : '#858d88';
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Vertical shovel plunging downward (matching frame 400; gleaming gold blade for 金铲)
  const stroke = (p * 2.1) % 1;
  const plunge = Math.sin(stroke * Math.PI);
  const tilt = -0.14 + plunge * 0.22;
  const dy = -size * 0.16 + plunge * size * 0.18;

  ctx.save();
  ctx.translate(0, dy);
  ctx.rotate(tilt);

  if (golden) {
    ctx.shadowColor = 'rgba(242, 184, 36, 0.82)';
    ctx.shadowBlur = 10;
  }

  ctx.strokeStyle = '#1e1c1a';
  ctx.lineWidth = Math.max(4.4, size * 0.12);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.44);
  ctx.lineTo(0, 0);
  ctx.stroke();

  ctx.strokeStyle = golden ? '#b86c2c' : '#a46435';
  ctx.lineWidth = Math.max(2.3, size * 0.065);
  ctx.stroke();

  ctx.fillStyle = golden ? '#f2b824' : '#9aa1a6';
  ctx.strokeStyle = '#1e1c1a';
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(-size * 0.19, -size * 0.02);
  ctx.lineTo(size * 0.19, -size * 0.02);
  ctx.quadraticCurveTo(size * 0.17, size * 0.24, 0, size * 0.34);
  ctx.quadraticCurveTo(-size * 0.17, size * 0.24, -size * 0.19, -size * 0.02);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (golden) {
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 250, 205, 0.9)';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(-size * 0.06, size * 0.04);
    ctx.quadraticCurveTo(-size * 0.05, size * 0.16, 0, size * 0.22);
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
}

/** Adou (斗) with tilted imperial crown and stacked red hearts (危 is painted directly on corner road) */
export function drawAdouGoal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  hearts: number,
  maxHearts: number,
  hitFlash: number,
  dangerPulse: number,
  runningBob = 0,
  time = 0,
  isRunning = false,
  runAngle = 0,
): void {
  if (isRunning) {
    ctx.save();
    ctx.translate(cx, cy);
    const backX = -Math.cos(runAngle);
    const backY = -Math.sin(runAngle);
    for (let i = 0; i < 3; i++) {
      const p = (time * 3.6 + i * 0.33) % 1;
      const dx = backX * size * (0.24 + p * 0.4) + Math.sin(time * 9 + i * 2) * 2;
      const dy = backY * size * (0.24 + p * 0.4) + size * 0.22 - p * 3;
      const r = Math.max(1.4, size * (0.085 - p * 0.055));
      ctx.fillStyle = `rgba(140, 148, 138, ${(0.5 * (1 - p)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(dx, dy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.save();
  const worryTremble = dangerPulse > 0 && !isRunning ? Math.sin(time * 28) * 1.0 : 0;
  ctx.translate(cx + worryTremble, cy - runningBob);
  if (hitFlash > 0) {
    ctx.translate(Math.sin(hitFlash * 38) * 3.6, 0);
  }

  // Soft ground shadow
  ctx.fillStyle = 'rgba(30, 32, 28, 0.16)';
  ctx.beginPath();
  ctx.ellipse(0, size * 0.36 + runningBob * 0.45, size * 0.24, size * 0.075, 0, 0, Math.PI * 2);
  ctx.fill();

  // Snappy comic white-with-ink-outline impact starburst behind 斗 on enemy collision (frames 326 & 348)
  if (hitFlash > 0.25) {
    const burstProgress = 1 - Math.min(1, (hitFlash - 0.25) / 0.75);
    drawHitStarburst(ctx, 0, size * 0.08, size * 0.46, burstProgress, 3);
  }

  // Bold 斗 calligraphy (seated at +size*0.12 for snug crown & hearts headroom)
  ctx.save();
  if (isRunning) {
    ctx.rotate(Math.sin(time * 16) * 0.08);
  }
  ctx.font = `bold ${Math.round(size * 0.68)}px ${CALLIGRAPHY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = hitFlash > 0.2 ? '#c93424' : '#181614';
  ctx.fillText('斗', 0, size * 0.12);
  ctx.restore();

  // Compact tilted mini emperor crown (冕旒) snug atop 斗 (frames 122, 149, 400)
  ctx.save();
  const crownWobble = isRunning
    ? Math.sin(time * 16) * 0.09
    : dangerPulse > 0
      ? Math.sin(time * 18) * 0.06
      : 0;
  ctx.translate(size * 0.05, -size * 0.19);
  ctx.rotate(0.24 + crownWobble);
  ctx.fillStyle = '#e5aa2b';
  ctx.strokeStyle = '#1e1c1a';
  ctx.lineWidth = 1.35;
  ctx.beginPath();
  ctx.roundRect(-size * 0.18, -size * 0.055, size * 0.36, size * 0.105, 1.8);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#b97814';
  ctx.lineWidth = 1.0;
  for (let i = -1.5; i <= 1.5; i += 1) {
    ctx.beginPath();
    ctx.moveTo(i * size * 0.08, size * 0.05);
    ctx.lineTo(i * size * 0.08, size * 0.125);
    ctx.stroke();
  }
  ctx.restore();

  // Compact 3-col stacked red hearts directly above Adou (frames 149, 122, 400, 319)
  const cols = Math.min(3, maxHearts);
  const rows = Math.ceil(maxHearts / 3);
  const heartR = Math.max(3.0, size * 0.088);
  const gapX = heartR * 2.1;
  const gapY = heartR * 1.65;
  const baseY = -size * 0.36;
  for (let i = 0; i < maxHearts; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    const rowCount = row === rows - 1 ? maxHearts - row * 3 : cols;
    const hx = (col - (rowCount - 1) / 2) * gapX;
    const hy = baseY - (rows - 1 - row) * gapY;
    drawHeart(ctx, hx, hy, heartR, i < hearts);
    if (hitFlash > 0.05 && i === hearts) {
      ctx.save();
      ctx.strokeStyle = `rgba(224, 53, 38, ${hitFlash.toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(hx, hy, heartR * (1.2 + (1 - hitFlash) * 1.1), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();
}

export function drawBrokenHeart(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  progress: number,
): void {
  const p = Math.max(0, Math.min(1, progress));
  ctx.save();
  ctx.translate(x, y - p * r * 1.6);
  ctx.globalAlpha = Math.max(0, 1 - p);

  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * p * r * 1.7, p * p * r * 1.1);
    ctx.rotate(side * p * 0.85);
    ctx.fillStyle = '#e03526';
    ctx.strokeStyle = '#3a1714';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.72);
    ctx.bezierCurveTo(side * r * 1.25, 0, side * r * 1.05, -r * 1.05, 0, -r * 0.32);
    ctx.lineTo(side * r * 0.14, 0);
    ctx.lineTo(-side * r * 0.08, r * 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Chunky hand-drawn white comic speech bubble with 2-line wrap (matching frame 348: 快拿去招 / 兵买马)
 */
export function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  anchorX: number,
  anchorY: number,
  text: string,
  alignRight: boolean,
  alpha: number,
): void {
  const lines = splitBubbleLines(text);
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.font = `700 13px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;

  const lineH = 17;
  const maxTextW = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const padX = 14;
  const padY = 9;
  const w = Math.max(66, maxTextW + padX * 2);
  const h = lines.length * lineH + padY * 2 - 2;
  const bx = alignRight ? anchorX - w - 11 : anchorX + 11;
  const by = anchorY - h / 2;
  const rad = Math.min(h * 0.48, 22);

  // Outer bubble fill + thick comic ink outline
  ctx.fillStyle = '#fbfaf6';
  ctx.strokeStyle = '#181614';
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.roundRect(bx, by, w, h, rad);
  ctx.fill();
  ctx.stroke();

  // Comic tail triangle blended into bubble interior
  const tailY = Math.max(by + 11, Math.min(by + h - 11, anchorY + 4));
  ctx.beginPath();
  if (alignRight) {
    ctx.moveTo(bx + w - 2, tailY - 5);
    ctx.lineTo(bx + w + 10, tailY + 2);
    ctx.lineTo(bx + w - 2, tailY + 6);
  } else {
    ctx.moveTo(bx + 2, tailY - 5);
    ctx.lineTo(bx - 10, tailY + 2);
    ctx.lineTo(bx + 2, tailY + 6);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cleanly mask inner seam where tail joins bubble
  ctx.fillStyle = '#fbfaf6';
  ctx.fillRect(alignRight ? bx + w - 4 : bx + 1, tailY - 4.5, 4, 9.5);

  ctx.fillStyle = '#181614';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const startY = by + h / 2 - ((lines.length - 1) * lineH) / 2;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], bx + w / 2, startY + i * lineH + 0.5);
  }
  ctx.restore();
}

function splitBubbleLines(text: string): string[] {
  if (text.includes('\n')) return text.split('\n');
  if (text.includes('快拿去招兵买马')) return ['快拿去招', '兵买马'];
  if (text.length >= 6) {
    const mid = Math.ceil(text.length / 2);
    return [text.slice(0, mid), text.slice(mid)];
  }
  return [text];
}

export function drawHeart(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  filled: boolean,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, r * 0.78);
  ctx.bezierCurveTo(-r * 1.3, 0, -r * 1.1, -r * 1.1, 0, -r * 0.35);
  ctx.bezierCurveTo(r * 1.1, -r * 1.1, r * 1.3, 0, 0, r * 0.78);
  ctx.closePath();
  ctx.fillStyle = filled ? '#d93829' : 'rgba(55, 58, 54, 0.25)';
  ctx.fill();
  ctx.strokeStyle = '#251412';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  if (filled) {
    ctx.fillStyle = 'rgba(255, 225, 220, 0.55)';
    ctx.beginPath();
    ctx.arc(-r * 0.38, -r * 0.24, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawBunIcon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.save();
  ctx.translate(x, y);
  const grad = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.1, 0, 0, r);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.75, '#f2eadc');
  grad.addColorStop(1, '#c8b89d');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#1e1c1a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.2, r * 0.9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function heroBorderColors(rarity: HeroRarity): {
  outer: string;
  inner: string;
  glow: string;
  text: string;
  bg: string;
} {
  if (rarity === 'gold') {
    return {
      outer: '#f2b824',
      inner: '#ffe484',
      glow: 'rgba(242, 184, 36, 0.78)',
      text: '#a97719',
      bg: '#fbfaf5',
    };
  }
  return {
    outer: '#9b51e0',
    inner: '#c695f5',
    glow: 'rgba(155, 81, 224, 0.72)',
    text: '#8152ae',
    bg: '#fbfaf6',
  };
}
