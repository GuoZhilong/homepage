import type { HeroRarity, SoldierKind } from '../core/types';
import { isGoldHeroChar } from '../core/units';

const CALLIGRAPHY = '"Kaiti SC", "STKaiti", "KaiTi", "DFKai-SB", "BiauKai", "Songti SC", serif';

export function drawLevelBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  level: number,
  color = '#1e1c1a',
): void {
  ctx.save();
  ctx.font = `bold ${Math.max(10, Math.round(size * 0.28))}px sans-serif`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  const label = String(level);
  ctx.strokeText(label, x + size - 3, y + 2);
  ctx.fillStyle = color;
  ctx.fillText(label, x + size - 3, y + 2);
  ctx.restore();
}

/** 绘制带手绘变形动画的基础兵种汉字（刀/弓/枪/骑） */
export function drawSoldierGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  kind: SoldierKind,
  level: number,
  morph: number,
  aimAngle: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);

  if (kind === '弓' && morph > 0.08) {
    // 弓：攻击瞬间拉弯成一张真实弓箭并绷弦
    ctx.rotate(aimAngle);
    const pull = morph * size * 0.22;
    const bowR = size * 0.34;
    ctx.strokeStyle = '#1e1c1a';
    ctx.lineWidth = Math.max(2.4, size * 0.075);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-size * 0.08, 0, bowR, -Math.PI * 0.44, Math.PI * 0.44);
    ctx.stroke();

    const tipX = -size * 0.08 + Math.cos(Math.PI * 0.44) * bowR;
    const tipY = Math.sin(Math.PI * 0.44) * bowR;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(tipX, -tipY);
    ctx.lineTo(tipX - pull, 0);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    if (morph > 0.4) {
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tipX - pull, 0);
      ctx.lineTo(size * 0.42, 0);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (kind === '枪' && morph > 0.08) {
    // 枪：向前突刺并伸出长枪尖与红缨
    const lunge = Math.sin(morph * Math.PI) * size * 0.16;
    ctx.translate(Math.cos(aimAngle) * lunge, Math.sin(aimAngle) * lunge);
    ctx.save();
    ctx.rotate(aimAngle);
    ctx.strokeStyle = '#1e1c1a';
    ctx.lineWidth = Math.max(2.2, size * 0.065);
    ctx.beginPath();
    ctx.moveTo(-size * 0.34, 0);
    ctx.lineTo(size * 0.46, 0);
    ctx.stroke();
    ctx.fillStyle = '#c83e2b';
    ctx.beginPath();
    ctx.arc(size * 0.3, 0, size * 0.075, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (kind === '刀' && morph > 0.08) {
    // 刀：倾斜挥砍
    const swing = (morph - 0.5) * 1.15;
    ctx.rotate(swing);
    const scale = 1 + morph * 0.12;
    ctx.scale(scale, scale);
  } else if (kind === '骑' && morph > 0.08) {
    // 骑：四向枪尖突刺微震
    const scale = 1 + Math.sin(morph * Math.PI) * 0.12;
    ctx.scale(scale, scale);
  }

  const fontSize = Math.round(size * (0.66 + (level - 1) * 0.015));
  ctx.font = `bold ${fontSize}px ${CALLIGRAPHY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1e1c1a';
  ctx.fillText(kind, 0, size * 0.04);
  ctx.restore();
}

/** 绘制金色/紫色未合体武将单字；在棋盘上时戴蓝灰睡帽并飘起 Zzz */
export function drawHeroCharGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  char: string,
  sleeping: boolean,
  time = 0,
): void {
  const isGold = isGoldHeroChar(char);
  ctx.save();
  ctx.translate(cx, cy);

  ctx.font = `bold ${Math.round(size * 0.66)}px ${CALLIGRAPHY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = isGold ? 'rgba(130, 78, 12, 0.3)' : 'rgba(120, 72, 20, 0.25)';
  ctx.strokeText(char, 0, size * 0.05);
  // 原版未合体单字统一呈金褐色书法字，合体后才显现紫/金边框与字体
  ctx.fillStyle = '#b47a18';
  ctx.fillText(char, 0, size * 0.05);

  if (sleeping) {
    // 蓝灰色小睡帽（贴在单字右上肩）
    ctx.save();
    ctx.translate(size * 0.18, -size * 0.28);
    ctx.rotate(0.32);
    ctx.fillStyle = '#738290';
    ctx.strokeStyle = '#2b333a';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-size * 0.14, size * 0.07);
    ctx.quadraticCurveTo(0, -size * 0.16, size * 0.17, -size * 0.08);
    ctx.quadraticCurveTo(size * 0.06, size * 0.04, size * 0.1, size * 0.09);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 睡帽尖小白球
    ctx.fillStyle = '#eef2f5';
    ctx.beginPath();
    ctx.arc(size * 0.17, -size * 0.08, Math.max(1.8, size * 0.05), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 飘起的黑色 Z / z
    const phase = (time * 0.85 + (char.charCodeAt(0) % 7) * 0.31) % 1;
    const z1Alpha = Math.sin(phase * Math.PI);
    const z2Phase = (phase + 0.5) % 1;
    const z2Alpha = Math.sin(z2Phase * Math.PI);

    ctx.fillStyle = '#1e1c1a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.save();
    ctx.globalAlpha = z1Alpha * 0.9;
    ctx.font = `bold ${Math.max(8, Math.round(size * 0.22))}px sans-serif`;
    ctx.fillText('z', size * 0.22 + phase * size * 0.1, -size * 0.34 - phase * size * 0.28);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = z2Alpha * 0.85;
    ctx.font = `bold ${Math.max(9, Math.round(size * 0.26))}px sans-serif`;
    ctx.fillText('Z', size * 0.12 + z2Phase * size * 0.12, -size * 0.3 - z2Phase * size * 0.32);
    ctx.restore();
  }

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

  // 木柄
  ctx.strokeStyle = '#7a4b21';
  ctx.lineWidth = Math.max(2.8, size * 0.09);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, size * 0.32);
  ctx.lineTo(0, -size * 0.05);
  ctx.stroke();

  // T 型把手
  ctx.beginPath();
  ctx.moveTo(-size * 0.12, size * 0.32);
  ctx.lineTo(size * 0.12, size * 0.32);
  ctx.stroke();

  // 灰铁铲头（对照视频原版灰铲头+木柄）
  ctx.fillStyle = '#aeb4b8';
  ctx.strokeStyle = '#25282a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-size * 0.18, -size * 0.02);
  ctx.lineTo(size * 0.18, -size * 0.02);
  ctx.quadraticCurveTo(size * 0.16, -size * 0.28, 0, -size * 0.36);
  ctx.quadraticCurveTo(-size * 0.16, -size * 0.28, -size * 0.18, -size * 0.02);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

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
): void {
  ctx.save();
  ctx.translate(cx, cy - runningBob);
  if (hitFlash > 0) {
    ctx.translate(Math.sin(hitFlash * 35) * 3, 0);
  }

  // 「斗」字
  ctx.font = `bold ${Math.round(size * 0.72)}px ${CALLIGRAPHY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = hitFlash > 0.2 ? '#c93424' : '#1e1c1a';
  ctx.fillText('斗', 0, size * 0.1);

  // 歪戴的迷你皇帝冕旒
  ctx.save();
  ctx.translate(size * 0.02, -size * 0.27);
  ctx.rotate(0.14);
  ctx.fillStyle = '#e6a82e';
  ctx.strokeStyle = '#3b2407';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(-size * 0.26, -size * 0.09, size * 0.52, size * 0.14, 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#d48a17';
  ctx.lineWidth = 1.1;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * size * 0.09, size * 0.05);
    ctx.lineTo(i * size * 0.09, size * 0.17);
    ctx.stroke();
  }
  ctx.restore();

  // 红心阵列（每行最多 3 颗，贴紧头顶避免撞到中线石墙）
  const cols = Math.min(3, maxHearts);
  const rows = Math.ceil(maxHearts / 3);
  const heartR = Math.max(3.1, size * 0.088);
  const gapX = heartR * 2.3;
  const gapY = heartR * 1.95;
  const baseY = -size * 0.44;
  for (let i = 0; i < maxHearts; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    const rowCount = row === rows - 1 ? maxHearts - row * 3 : cols;
    const hx = (col - (rowCount - 1) / 2) * gapX;
    const hy = baseY - (rows - 1 - row) * gapY;
    drawHeart(ctx, hx, hy, heartR, i < hearts);
  }

  // 「危」字警报
  if (dangerPulse > 0) {
    const scale = 1 + Math.sin(dangerPulse * 2) * 0.12;
    ctx.save();
    ctx.translate(0, baseY - rows * gapY - size * 0.18);
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(185, 32, 24, 0.92)';
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = `bold ${Math.round(size * 0.34)}px ${CALLIGRAPHY}`;
    ctx.fillStyle = '#fff5e6';
    ctx.fillText('危', 0, 1);
    ctx.restore();
  }
  ctx.restore();
}

export function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  anchorX: number,
  anchorY: number,
  text: string,
  alignRight: boolean,
  alpha: number,
): void {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.font = `bold 12px ${CALLIGRAPHY}`;
  const padX = 8;
  const w = ctx.measureText(text).width + padX * 2;
  const h = 24;
  const bx = alignRight ? anchorX - w - 10 : anchorX + 10;
  const by = anchorY - h / 2;

  ctx.fillStyle = '#fffdf8';
  ctx.strokeStyle = '#1e1c1a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(bx, by, w, h, 10);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  if (alignRight) {
    ctx.moveTo(bx + w - 1, anchorY - 4);
    ctx.lineTo(bx + w + 7, anchorY);
    ctx.lineTo(bx + w - 1, anchorY + 4);
  } else {
    ctx.moveTo(bx + 1, anchorY - 4);
    ctx.lineTo(bx - 7, anchorY);
    ctx.lineTo(bx + 1, anchorY + 4);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#1e1c1a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, bx + w / 2, by + h / 2 + 1);
  ctx.restore();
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
  ctx.moveTo(0, r * 0.75);
  ctx.bezierCurveTo(-r * 1.3, 0, -r * 1.1, -r * 1.1, 0, -r * 0.35);
  ctx.bezierCurveTo(r * 1.1, -r * 1.1, r * 1.3, 0, 0, r * 0.75);
  ctx.closePath();
  ctx.fillStyle = filled ? '#d93829' : 'rgba(60, 50, 45, 0.28)';
  ctx.fill();
  ctx.strokeStyle = '#3a1714';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();
}

export function drawBunIcon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.save();
  ctx.translate(x, y);
  const grad = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.1, 0, 0, r);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.75, '#f2e8d5');
  grad.addColorStop(1, '#c9b492');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#2d251e';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.15, r * 0.88, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function heroBorderColors(rarity: HeroRarity): {
  outer: string;
  glow: string;
  text: string;
  bg: string;
} {
  if (rarity === 'gold') {
    return {
      outer: '#e6a117',
      glow: 'rgba(245, 184, 46, 0.65)',
      text: '#9e6208',
      bg: '#fffdf4',
    };
  }
  return {
    outer: '#8b46e0',
    glow: 'rgba(156, 91, 232, 0.55)',
    text: '#682db3',
    bg: '#fdfaff',
  };
}
