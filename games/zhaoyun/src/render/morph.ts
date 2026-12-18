import type { HeroRarity, SoldierKind } from '../core/types';
import { isGoldHeroChar } from '../core/units';

const CALLIGRAPHY = '"Kaiti SC", "STKaiti", "KaiTi", "DFKai-SB", "BiauKai", "Songti SC", serif';

export function drawLevelBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  level: number,
): void {
  ctx.save();
  ctx.font = `bold ${Math.max(10, Math.round(size * 0.27))}px ${CALLIGRAPHY}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  const label = String(level);
  ctx.strokeText(label, x + size - 3, y + 2);
  ctx.fillStyle = '#1e1c1a';
  ctx.fillText(label, x + size - 3, y + 2);
  ctx.restore();
}

/** 绘制带手绘变形动画的基础兵种汉字（刀/枪/弓/骑） */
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
    ctx.lineWidth = Math.max(2.6, size * 0.075);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-size * 0.08, 0, bowR, -Math.PI * 0.44, Math.PI * 0.44);
    ctx.stroke();

    // 弓弦
    const tipX = -size * 0.08 + Math.cos(Math.PI * 0.44) * bowR;
    const tipY = Math.sin(Math.PI * 0.44) * bowR;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(tipX, -tipY);
    ctx.lineTo(tipX - pull, 0);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    // 搭弦箭矢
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
    const swing = (morph - 0.5) * 1.1;
    ctx.rotate(swing);
    const scale = 1 + morph * 0.12;
    ctx.scale(scale, scale);
  } else if (kind === '骑' && morph > 0.08) {
    // 骑：前倾冲锋
    const dash = Math.sin(morph * Math.PI) * size * 0.14;
    ctx.translate(Math.cos(aimAngle) * dash, Math.sin(aimAngle) * dash);
    ctx.transform(1, 0, -0.22 * morph, 1, 0, 0);
  }

  const fontSize = Math.round(size * (0.64 + (level - 1) * 0.02));
  ctx.font = `bold ${fontSize}px ${CALLIGRAPHY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1e1c1a';
  ctx.fillText(kind, 0, size * 0.04);
  ctx.restore();
}

export function drawHeroCharGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  char: string,
  morph = 0,
): void {
  const isGold = isGoldHeroChar(char);
  ctx.save();
  ctx.translate(cx, cy);
  if (morph > 0.05) {
    const s = 1 + morph * 0.1;
    ctx.scale(s, s);
  }
  ctx.font = `bold ${Math.round(size * 0.66)}px ${CALLIGRAPHY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = isGold ? 'rgba(130, 78, 12, 0.35)' : 'rgba(92, 42, 148, 0.28)';
  ctx.strokeText(char, 0, size * 0.04);
  ctx.fillStyle = isGold ? '#9e6b1b' : '#6c3ba8';
  ctx.fillText(char, 0, size * 0.04);

  // 右下角 tiny 兵器小木棍点缀
  ctx.strokeStyle = '#7c5329';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(size * 0.16, size * 0.26);
  ctx.lineTo(size * 0.34, size * 0.08);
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

  // 木柄
  ctx.strokeStyle = '#7a4b21';
  ctx.lineWidth = Math.max(3, size * 0.09);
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

  // 金色/铁铲头
  ctx.fillStyle = '#e5b842';
  ctx.strokeStyle = '#2c2214';
  ctx.lineWidth = 2;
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
  heartsAbove: boolean,
): void {
  ctx.save();
  ctx.translate(cx, cy);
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
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(-size * 0.26, -size * 0.09, size * 0.52, size * 0.14, 2);
  ctx.fill();
  ctx.stroke();
  // 垂珠
  ctx.strokeStyle = '#d48a17';
  ctx.lineWidth = 1.2;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * size * 0.09, size * 0.05);
    ctx.lineTo(i * size * 0.09, size * 0.17);
    ctx.stroke();
  }
  ctx.restore();

  // 红心
  const heartR = Math.max(4, size * 0.11);
  const gap = heartR * 2.5;
  const startX = -((maxHearts - 1) * gap) / 2;
  const hy = heartsAbove ? -size * 0.58 : -size * 0.58;
  for (let i = 0; i < maxHearts; i++) {
    drawHeart(ctx, startX + i * gap, hy, heartR, i < hearts);
  }

  // 「危」字警报
  if (dangerPulse > 0) {
    const scale = 1 + Math.sin(dangerPulse * 2) * 0.12;
    ctx.save();
    ctx.translate(0, -size * 0.92);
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
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(bx, by, w, h, 10);
  ctx.fill();
  ctx.stroke();

  // 小尾巴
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
  ctx.lineWidth = 1.2;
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
      glow: 'rgba(245, 184, 46, 0.55)',
      text: '#8b5308',
      bg: '#fffaf0',
    };
  }
  if (rarity === 'purple') {
    return {
      outer: '#8b46e0',
      glow: 'rgba(156, 91, 232, 0.42)',
      text: '#58229e',
      bg: '#fcf8ff',
    };
  }
  return {
    outer: '#3a7fd5',
    glow: 'rgba(74, 143, 231, 0.35)',
    text: '#224f8c',
    bg: '#f5f9ff',
  };
}
