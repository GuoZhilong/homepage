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

  // ---------- 弓: iconic hand-drawn curved bow-and-arrow aimed at target ----------
  if (kind === '弓' && (hasTarget || m > 0.04)) {
    ctx.save();
    ctx.rotate(aimAngle);

    // Draw phase: when attacking (m > 0.35), string pulls far back; otherwise poised with gentle draw
    const pull =
      m > 0.35
        ? size * (0.14 + ((m - 0.35) / 0.65) * 0.2)
        : m > 0.04
          ? size * (0.04 + Math.sin(m * 60) * m * 0.09)
          : size * 0.12;

    const bowX = size * 0.04;
    const tipX = -size * 0.12;
    const tipY = size * 0.36;

    // Hand-drawn curved ink bow limbs (calligraphic recurve silhouette like the bent 弓 glyph)
    ctx.strokeStyle = '#181614';
    ctx.lineWidth = Math.max(2.6, size * 0.068);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(tipX, -tipY);
    ctx.bezierCurveTo(
      bowX + size * 0.24,
      -tipY * 0.72,
      bowX + size * 0.06,
      -size * 0.14,
      bowX + size * 0.16,
      0,
    );
    ctx.bezierCurveTo(
      bowX + size * 0.06,
      size * 0.14,
      bowX + size * 0.24,
      tipY * 0.72,
      tipX,
      tipY,
    );
    ctx.stroke();

    // Crisp taut bowstring bent back at nock point
    const nockX = tipX - pull;
    ctx.strokeStyle = '#242220';
    ctx.lineWidth = Math.max(1.2, size * 0.026);
    ctx.beginPath();
    ctx.moveTo(tipX, -tipY);
    ctx.lineTo(nockX, 0);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    // Crisp black ink arrow nocked across the bow (visible while aiming & drawing)
    if (hasTarget || m > 0.28) {
      const headX = size * 0.43 - (m > 0.35 ? (m - 0.35) * size * 0.12 : 0);
      ctx.strokeStyle = '#181614';
      ctx.lineWidth = Math.max(1.8, size * 0.04);
      ctx.beginPath();
      ctx.moveTo(nockX, 0);
      ctx.lineTo(headX, 0);
      ctx.stroke();

      // Sharp black triangular arrowhead
      ctx.fillStyle = '#181614';
      ctx.beginPath();
      ctx.moveTo(headX + size * 0.09, 0);
      ctx.lineTo(headX - size * 0.05, -size * 0.065);
      ctx.lineTo(headX - size * 0.015, 0);
      ctx.lineTo(headX - size * 0.05, size * 0.065);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
    ctx.restore();
    return;
  }

  // ---------- 枪: bold 枪 calligraphy with long black ink spear thrusting through it ----------
  if (kind === '枪' && (hasTarget || m > 0.04)) {
    const thrust = m > 0.04 ? Math.sin(m * Math.PI) : 0;
    const lunge = thrust * size * 0.15;

    // Slightly compressed/tilted 枪 glyph beneath the spear
    ctx.save();
    ctx.translate(Math.cos(aimAngle) * lunge * 0.35, Math.sin(aimAngle) * lunge * 0.35);
    ctx.scale(1 + thrust * 0.06, 1 - thrust * 0.04);
    ctx.font = `bold ${fontSize}px ${CALLIGRAPHY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#181614';
    ctx.fillText('枪', 0, size * 0.04);
    ctx.restore();

    // Long sleek black ink spear shaft + arrowhead thrusting right through the character
    ctx.save();
    ctx.rotate(aimAngle);
    const tailX = -size * 0.32 + lunge * 0.4;
    const tipX = size * (0.48 + thrust * 0.38);

    // Subtle white halo so the black shaft reads cleanly across the 枪 ink strokes
    ctx.strokeStyle = 'rgba(246, 244, 235, 0.72)';
    ctx.lineWidth = Math.max(4.4, size * 0.1);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tailX, 0);
    ctx.lineTo(tipX - size * 0.12, 0);
    ctx.stroke();

    // Bold black ink shaft
    ctx.strokeStyle = '#181614';
    ctx.lineWidth = Math.max(2.6, size * 0.062);
    ctx.beginPath();
    ctx.moveTo(tailX, 0);
    ctx.lineTo(tipX - size * 0.1, 0);
    ctx.stroke();

    // Sharp black spearhead
    ctx.fillStyle = '#181614';
    ctx.beginPath();
    ctx.moveTo(tipX + size * 0.08, 0);
    ctx.lineTo(tipX - size * 0.13, -size * 0.085);
    ctx.lineTo(tipX - size * 0.08, 0);
    ctx.lineTo(tipX - size * 0.13, size * 0.085);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
    ctx.restore();
    return;
  }

  // ---------- 刀: chunky calligraphy + crisp ink crescent slash ----------
  if (kind === '刀' && m > 0.04) {
    const chop = Math.sin(m * Math.PI);
    const swing = (m - 0.45) * 0.95;

    ctx.save();
    ctx.rotate(aimAngle);
    const arcR = size * (0.42 + (1 - m) * 0.14);
    ctx.strokeStyle = `rgba(24, 22, 20, ${(0.82 * chop).toFixed(2)})`;
    ctx.lineWidth = Math.max(2.4, size * 0.085 * chop);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-size * 0.04, 0, arcR, -Math.PI * 0.46, Math.PI * 0.46);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.88 * chop).toFixed(2)})`;
    ctx.lineWidth = Math.max(1.2, size * 0.032 * chop);
    ctx.beginPath();
    ctx.arc(-size * 0.02, 0, arcR - size * 0.03, -Math.PI * 0.36, Math.PI * 0.36);
    ctx.stroke();
    ctx.restore();

    ctx.rotate(swing);
    ctx.scale(1 + chop * 0.12, 1 - chop * 0.04);
  } else if (kind === '骑' && m > 0.04) {
    // ---------- 骑: energetic bounce + sharp slender black ink lance streaks ----------
    const pulse = Math.sin(m * Math.PI);
    ctx.translate(0, -pulse * size * 0.07);

    ctx.save();
    const lances = 5;
    const innerR = size * 0.22;
    const outerR = size * (0.48 + pulse * 0.42);
    ctx.strokeStyle = `rgba(24, 22, 20, ${(0.86 * pulse).toFixed(2)})`;
    ctx.lineWidth = Math.max(1.7, size * 0.04);
    ctx.lineCap = 'round';
    for (let i = 0; i < lances; i++) {
      const a = aimAngle + (Math.PI * 2 * i) / lances + (1 - m) * 0.28;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(ca * innerR, sa * innerR);
      ctx.lineTo(ca * outerR, sa * outerR);
      ctx.stroke();

      // Sharp ink needle point
      ctx.fillStyle = `rgba(24, 22, 20, ${(0.9 * pulse).toFixed(2)})`;
      ctx.beginPath();
      ctx.moveTo(ca * (outerR + size * 0.09), sa * (outerR + size * 0.09));
      ctx.lineTo(
        ca * (outerR - size * 0.06) - sa * size * 0.045,
        sa * (outerR - size * 0.06) + ca * size * 0.045,
      );
      ctx.lineTo(
        ca * (outerR - size * 0.06) + sa * size * 0.045,
        sa * (outerR - size * 0.06) - ca * size * 0.045,
      );
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.scale(1 + pulse * 0.09, 1 + pulse * 0.09);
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
 * Draw crisp hand-drawn signature weapon cleanly poised / swinging over a 2×1 hero tile.
 * Styled directly after the crisp black-outlined pale-steel weapons in frames 279 & 319
 * (e.g. 关平 三尖刀, 马超 虎头湛金枪).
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

  // When resting (intensity <= 0.04), show weapon cleanly poised at side/angle like frames 279 & 319
  const active = intensity > 0.04;
  const poseAngle = active ? aimAngle : -Math.PI * 0.5;

  ctx.save();
  ctx.translate(cx, cy);

  switch (skillId) {
    case 'guanping': {
      // 关平：三尖刀 (three-pronged white blade + dark wood/slate shaft, matching frames 241 & 279)
      ctx.save();
      if (active) {
        ctx.rotate(aimAngle + (intensity - 0.5) * 1.15);
        ctx.translate(swing * cs * 0.24, 0);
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
      // 马超：虎头湛金枪 (sleek crisp spear poised vertically or thrusting cleanly like frame 319)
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
      // 赵云：亮银枪
      ctx.save();
      if (active) {
        ctx.rotate(aimAngle);
        ctx.translate(swing * cs * 0.38, 0);
      } else {
        ctx.translate(cs * 0.7, cs * 0.08);
        ctx.rotate(-Math.PI * 0.5);
      }
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-cs * 0.52, 0);
      ctx.lineTo(cs * 0.48, 0);
      ctx.stroke();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cs * 0.78, 0);
      ctx.lineTo(cs * 0.46, -cs * 0.095);
      ctx.lineTo(cs * 0.42, 0);
      ctx.lineTo(cs * 0.46, cs * 0.095);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'guanyu': {
      // 关羽：青龙偃月刀
      ctx.save();
      if (active) {
        ctx.rotate(aimAngle + (intensity - 0.5) * 1.35);
      } else {
        ctx.translate(cs * 0.68, cs * 0.06);
        ctx.rotate(-Math.PI * 0.5);
      }
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(-cs * 0.48, 0);
      ctx.lineTo(cs * 0.32, 0);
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
      // 张飞 / 张苞：丈八蛇矛
      ctx.save();
      if (active) {
        ctx.rotate(aimAngle);
        ctx.translate(swing * cs * 0.3, 0);
      } else {
        ctx.translate(cs * 0.68, cs * 0.08);
        ctx.rotate(-Math.PI * 0.5);
      }
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 3.1;
      ctx.beginPath();
      ctx.moveTo(-cs * 0.5, 0);
      ctx.lineTo(cs * 0.26, 0);
      ctx.stroke();
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 3.8;
      ctx.lineCap = 'round';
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
      // 黄忠 / 黄祖：宝雕弓 / 雕翎弓
      if (!active) break;
      ctx.save();
      ctx.rotate(poseAngle);
      const bowR = cs * 0.5;
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-cs * 0.04, 0, bowR, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();
      const tipX = -cs * 0.04 + Math.cos(Math.PI * 0.42) * bowR;
      const tipY = Math.sin(Math.PI * 0.42) * bowR;
      const pull = swing * cs * 0.22;
      ctx.strokeStyle = '#2e2b28';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(tipX, -tipY);
      ctx.lineTo(tipX - pull, 0);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
      ctx.strokeStyle = skillId === 'huangzhong' ? '#ea580c' : '#1e1c1a';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(tipX - pull, 0);
      ctx.lineTo(cs * 0.7, 0);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'liubei': {
      // 刘备：雌雄双股剑
      if (!active) break;
      ctx.save();
      ctx.rotate(poseAngle);
      for (const dir of [-1, 1]) {
        ctx.save();
        ctx.rotate(dir * (0.35 - intensity * 0.42));
        ctx.strokeStyle = '#1e1c1a';
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(-cs * 0.2, dir * cs * 0.08);
        ctx.lineTo(cs * 0.68, dir * cs * 0.02);
        ctx.stroke();
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      break;
    }

    case 'huanggai': {
      // 黄盖：铁鞭
      if (!active) break;
      ctx.save();
      ctx.rotate(aimAngle + (intensity - 0.5) * 1.1);
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-cs * 0.24, 0);
      ctx.quadraticCurveTo(cs * 0.26, -cs * 0.14, cs * 0.72, 0);
      ctx.stroke();
      ctx.restore();
      break;
    }

    default: {
      // 关兴 / 张翼 等：精炼墨刃长刀
      if (!active) break;
      ctx.save();
      ctx.rotate(aimAngle + (intensity - 0.5) * 1.1);
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-cs * 0.34, 0);
      ctx.lineTo(cs * 0.66, 0);
      ctx.stroke();
      ctx.strokeStyle = '#faf9f5';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cs * 0.06, 0);
      ctx.lineTo(cs * 0.64, 0);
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
): void {
  const p = Math.max(0, Math.min(1, progress));
  const fade = p > 0.8 ? (1 - p) / 0.2 : 1;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = Math.max(0, fade);

  // Flying slate dirt clods
  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const lp = (p * 1.4 + (i % 3) * 0.12) % 1;
    const px = side * size * (0.16 + ((i * 0.11) % 0.28)) * lp * 1.3;
    const py = size * 0.2 - Math.sin(lp * Math.PI) * size * 0.3 + lp * lp * size * 0.16;
    const r = Math.max(1.5, size * (0.062 - lp * 0.032));
    ctx.fillStyle = i % 2 === 0 ? '#5c635f' : '#858d88';
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Vertical shovel plunging downward (matching frame 400)
  const stroke = (p * 2.1) % 1;
  const plunge = Math.sin(stroke * Math.PI);
  const tilt = -0.14 + plunge * 0.22;
  const dy = -size * 0.16 + plunge * size * 0.18;

  ctx.save();
  ctx.translate(0, dy);
  ctx.rotate(tilt);

  ctx.strokeStyle = '#1e1c1a';
  ctx.lineWidth = Math.max(4.4, size * 0.12);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.44);
  ctx.lineTo(0, 0);
  ctx.stroke();

  ctx.strokeStyle = '#a46435';
  ctx.lineWidth = Math.max(2.3, size * 0.065);
  ctx.stroke();

  ctx.fillStyle = '#9aa1a6';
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
