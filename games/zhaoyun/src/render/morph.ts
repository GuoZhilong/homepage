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
  isMax = false,
): void {
  ctx.save();
  ctx.font = `bold ${Math.max(10, Math.round(size * 0.28))}px sans-serif`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = isMax ? 'rgba(255, 246, 214, 0.96)' : 'rgba(255, 255, 255, 0.94)';
  const label = String(level);
  ctx.strokeText(label, x + size - 3, y + 2);
  ctx.fillStyle = isMax ? '#b86b00' : color;
  ctx.fillText(label, x + size - 3, y + 2);
  ctx.restore();
}

/** 绘制带水墨手绘变形动画的基础兵种汉字（刀 / 弓 / 枪 / 骑） */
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
): void {
  ctx.save();
  ctx.translate(cx, cy);

  const m = Math.max(0, Math.min(1, morph));
  const fontSize = Math.round(size * (0.66 + (level - 1) * 0.015));

  // ---------- 弓：拉弓绷弦 + 羽箭蓄势 + 回弹震弦 ----------
  if (kind === '弓' && m > 0.04) {
    const bowAlpha = Math.min(1, m * 2.6);
    const glyphAlpha = Math.max(0, 1 - m * 2.2);

    // 淡出中的「弓」字
    if (glyphAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = glyphAlpha;
      ctx.font = `bold ${fontSize}px ${CALLIGRAPHY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#1e1c1a';
      ctx.fillText('弓', 0, size * 0.04);
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = bowAlpha;
    ctx.rotate(aimAngle);

    // 拉弓阶段 (m: 1 -> 0.42) 满弦持箭；撒放阶段 (m < 0.42) 弓弦高频回弹微震
    const drawPhase = m > 0.42 ? (m - 0.42) / 0.58 : 0;
    const pull = drawPhase * size * 0.24;
    const twang = m <= 0.42 ? Math.sin(m * 75) * m * size * 0.09 : 0;
    const bowR = size * 0.34;
    const bowCenterX = -size * 0.08;

    // 弓臂（反曲水墨木弓）
    const tipAngle = Math.PI * 0.44;
    const tipX = bowCenterX + Math.cos(tipAngle) * bowR;
    const tipY = Math.sin(tipAngle) * bowR;

    ctx.strokeStyle = '#1e1c1a';
    ctx.lineWidth = Math.max(2.6, size * 0.082);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(bowCenterX, 0, bowR, -tipAngle, tipAngle);
    ctx.stroke();

    // 弓梢反曲微弯 + 握把缠布
    ctx.lineWidth = Math.max(1.8, size * 0.055);
    ctx.beginPath();
    ctx.moveTo(tipX, -tipY);
    ctx.lineTo(tipX - size * 0.06, -tipY - size * 0.04);
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - size * 0.06, tipY + size * 0.04);
    ctx.stroke();

    ctx.strokeStyle = level >= 4 ? '#a66b14' : '#6b4c2e';
    ctx.lineWidth = Math.max(3.0, size * 0.09);
    ctx.beginPath();
    ctx.arc(bowCenterX, 0, bowR, -0.14, 0.14);
    ctx.stroke();

    // 绷紧弓弦（撒放时微震）
    ctx.strokeStyle = '#332e29';
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.moveTo(tipX, -tipY);
    ctx.quadraticCurveTo(tipX - pull + twang, 0, tipX, tipY);
    ctx.stroke();

    // 搭在弦上的带羽利箭
    if (m > 0.36) {
      const nockX = tipX - pull;
      const headX = size * 0.45 - pull * 0.35;
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(nockX, 0);
      ctx.lineTo(headX, 0);
      ctx.stroke();

      // 三角铁箭头
      ctx.fillStyle = '#2c2926';
      ctx.beginPath();
      ctx.moveTo(headX + size * 0.08, 0);
      ctx.lineTo(headX - size * 0.05, -size * 0.055);
      ctx.lineTo(headX - size * 0.02, 0);
      ctx.lineTo(headX - size * 0.05, size * 0.055);
      ctx.closePath();
      ctx.fill();

      // 箭尾白/红羽
      ctx.strokeStyle = level >= 3 ? '#c83e2b' : '#4a433b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(nockX + size * 0.03, 0);
      ctx.lineTo(nockX - size * 0.06, -size * 0.065);
      ctx.moveTo(nockX + size * 0.03, 0);
      ctx.lineTo(nockX - size * 0.06, size * 0.065);
      ctx.moveTo(nockX + size * 0.09, 0);
      ctx.lineTo(nockX + size * 0.01, -size * 0.055);
      ctx.moveTo(nockX + size * 0.09, 0);
      ctx.lineTo(nockX + size * 0.01, size * 0.055);
      ctx.stroke();
    }

    ctx.restore();
    ctx.restore();
    return;
  }

  // ---------- 枪：前冲突刺 + 银白枪锋 + 飘逸红缨 ----------
  if (kind === '枪' && m > 0.04) {
    const thrust = Math.sin(m * Math.PI);
    const lunge = thrust * size * 0.19;
    ctx.translate(Math.cos(aimAngle) * lunge, Math.sin(aimAngle) * lunge);

    ctx.save();
    ctx.rotate(aimAngle);

    // 速度风线
    ctx.strokeStyle = `rgba(30, 28, 26, ${(0.35 * thrust).toFixed(2)})`;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-size * 0.42, -size * 0.14);
    ctx.lineTo(size * 0.15, -size * 0.14);
    ctx.moveTo(-size * 0.36, size * 0.14);
    ctx.lineTo(size * 0.18, size * 0.14);
    ctx.stroke();

    // 墨色枪杆
    const tipEnd = size * (0.42 + thrust * 0.16);
    ctx.strokeStyle = '#1e1c1a';
    ctx.lineWidth = Math.max(2.3, size * 0.065);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-size * 0.36, 0);
    ctx.lineTo(tipEnd - size * 0.12, 0);
    ctx.stroke();

    // 菱形锋利枪头
    ctx.fillStyle = '#eef2f5';
    ctx.strokeStyle = '#1e1c1a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(tipEnd + size * 0.04, 0);
    ctx.lineTo(tipEnd - size * 0.12, -size * 0.075);
    ctx.lineTo(tipEnd - size * 0.16, 0);
    ctx.lineTo(tipEnd - size * 0.12, size * 0.075);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 飘动红缨（多缕朱砂流苏）
    const tasselX = tipEnd - size * 0.16;
    const flutter = Math.sin(time * 24 + m * 12) * size * 0.04;
    ctx.strokeStyle = '#c83e2b';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(tasselX, 0);
    ctx.quadraticCurveTo(tasselX - size * 0.09, -size * 0.1 + flutter, tasselX - size * 0.17, -size * 0.08 + flutter);
    ctx.moveTo(tasselX, 0);
    ctx.quadraticCurveTo(tasselX - size * 0.1, size * 0.09 + flutter, tasselX - size * 0.18, size * 0.07 + flutter);
    ctx.moveTo(tasselX, 0);
    ctx.lineTo(tasselX - size * 0.14, flutter * 0.6);
    ctx.stroke();
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.arc(tasselX, 0, Math.max(2.2, size * 0.055), 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  } else if (kind === '刀' && m > 0.04) {
    // ---------- 刀：蓄力劈斩 + 水墨刀弧寒芒 ----------
    const chop = Math.sin(m * Math.PI);
    const swing = (m - 0.45) * 1.15;
    ctx.save();
    ctx.rotate(aimAngle);
    // 刀光水墨半月弧
    const arcR = size * (0.42 + (1 - m) * 0.14);
    ctx.strokeStyle = `rgba(30, 28, 26, ${(0.78 * chop).toFixed(2)})`;
    ctx.lineWidth = Math.max(2.6, size * 0.095 * chop);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-size * 0.04, 0, arcR, -Math.PI * 0.48, Math.PI * 0.48);
    ctx.stroke();

    // 刀锋白亮内缘
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.85 * chop).toFixed(2)})`;
    ctx.lineWidth = Math.max(1.3, size * 0.036 * chop);
    ctx.beginPath();
    ctx.arc(-size * 0.02, 0, arcR - size * 0.03, -Math.PI * 0.36, Math.PI * 0.36);
    ctx.stroke();
    ctx.restore();

    ctx.rotate(swing);
    const sx = 1 + chop * 0.14;
    const sy = 1 - chop * 0.05;
    ctx.scale(sx, sy);
  } else if (kind === '骑' && m > 0.04) {
    // ---------- 骑：跃马震击 + 六向放射短枪突刺 ----------
    const pulse = Math.sin(m * Math.PI);
    const hop = pulse * size * 0.09;
    ctx.translate(0, -hop);

    // 多向环刺长枪尖
    ctx.save();
    const lances = 6;
    const innerR = size * 0.24;
    const outerR = size * (0.42 + pulse * 0.26);
    ctx.strokeStyle = `rgba(30, 28, 26, ${(0.82 * pulse).toFixed(2)})`;
    ctx.lineWidth = Math.max(1.8, size * 0.048);
    ctx.lineCap = 'round';
    for (let i = 0; i < lances; i++) {
      const a = aimAngle + (Math.PI * 2 * i) / lances + (1 - m) * 0.4;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(ca * innerR, sa * innerR);
      ctx.lineTo(ca * outerR, sa * outerR);
      ctx.stroke();

      // 小红缨点
      ctx.fillStyle = `rgba(200, 62, 43, ${(0.88 * pulse).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(ca * (outerR - size * 0.08), sa * (outerR - size * 0.08), Math.max(1.7, size * 0.04), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    const scale = 1 + pulse * 0.13;
    ctx.scale(scale, scale);
  }

  // 主体楷体汉字
  ctx.font = `bold ${fontSize}px ${CALLIGRAPHY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1e1c1a';
  ctx.fillText(kind, 0, size * 0.04);

  // 高阶兵种（Lv.5 满级）极淡朱砂印章点缀（左下角小圆印）
  if (level >= 5) {
    ctx.fillStyle = 'rgba(196, 48, 36, 0.72)';
    ctx.beginPath();
    ctx.arc(-size * 0.34, size * 0.32, Math.max(2.2, size * 0.055), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * 绘制 2×1 合体名将的专属武器与普攻/技能水墨特效叠加层
 * （关平三尖刀、关羽青龙偃月刀、赵云龙胆银枪与七进七出残影、张飞蛇矛与声波、
 *  黄忠宝雕火弓、马超雷枪、刘备双股剑与仁德光环等）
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
  if (intensity <= 0.04) return;

  const accent = rarity === 'gold' ? '#e6a117' : '#8b46e0';
  const swing = Math.sin(intensity * Math.PI);

  ctx.save();
  ctx.translate(cx, cy);

  switch (skillId) {
    case 'zhaoyun': {
      // 赵云：龙胆亮银枪 + 七进七出银白残影
      if (sf > 0.1 || m > 0.25) {
        for (const offset of [-1, 1]) {
          ctx.save();
          ctx.globalAlpha = 0.26 * swing;
          ctx.translate(offset * cs * (0.28 + (1 - intensity) * 0.22), -swing * cs * 0.08);
          ctx.font = `bold ${Math.round(cs * 0.62)}px ${CALLIGRAPHY}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#bae6fd';
          ctx.fillText('赵', -cs * 0.5, 0);
          ctx.fillText('云', cs * 0.5, 0);
          ctx.restore();
        }
      }
      ctx.save();
      ctx.rotate(aimAngle);
      const lunge = swing * cs * 0.42;
      ctx.translate(lunge, 0);
      // 亮银枪身
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-cs * 0.72, 0);
      ctx.lineTo(cs * 0.68, 0);
      ctx.stroke();
      // 龙胆银枪头
      ctx.fillStyle = '#f0f9ff';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cs * 0.94, 0);
      ctx.lineTo(cs * 0.66, -cs * 0.12);
      ctx.lineTo(cs * 0.58, 0);
      ctx.lineTo(cs * 0.66, cs * 0.12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 银白风带红缨
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cs * 0.58, 0);
      ctx.quadraticCurveTo(cs * 0.35, -cs * 0.22, cs * 0.12, -cs * 0.12);
      ctx.moveTo(cs * 0.58, 0);
      ctx.quadraticCurveTo(cs * 0.35, cs * 0.22, cs * 0.12, cs * 0.12);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'guanyu': {
      // 关羽：青龙偃月刀 + 青翠龙气月牙斩
      ctx.save();
      ctx.rotate(aimAngle + (intensity - 0.5) * 1.45);
      // 长柄
      ctx.strokeStyle = '#3f2e1d';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-cs * 0.65, 0);
      ctx.lineTo(cs * 0.46, 0);
      ctx.stroke();
      // 偃月重刀身
      ctx.fillStyle = '#ccfbf1';
      ctx.strokeStyle = '#0f766e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cs * 0.4, -cs * 0.04);
      ctx.quadraticCurveTo(cs * 0.76, -cs * 0.26, cs * 0.92, -cs * 0.02);
      ctx.quadraticCurveTo(cs * 0.72, cs * 0.18, cs * 0.38, cs * 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 青龙刀气弧
      ctx.strokeStyle = `rgba(20, 184, 166, ${(0.82 * swing).toFixed(2)})`;
      ctx.lineWidth = Math.max(3, cs * 0.13 * swing);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, cs * 0.96, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'zhangfei': {
      // 张飞：丈八蛇矛 + 当阳声波环
      if (sf > 0.08) {
        const waveR = cs * (0.7 + (1 - sf) * 0.95);
        ctx.save();
        ctx.strokeStyle = `rgba(245, 184, 46, ${(0.72 * sf).toFixed(2)})`;
        ctx.lineWidth = 3 * sf;
        ctx.beginPath();
        ctx.arc(0, 0, waveR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(30, 28, 26, ${(0.45 * sf).toFixed(2)})`;
        ctx.lineWidth = 1.8 * sf;
        ctx.beginPath();
        ctx.arc(0, 0, waveR * 0.74, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.rotate(aimAngle);
      ctx.translate(swing * cs * 0.28, 0);
      // 矛杆
      ctx.strokeStyle = '#1e1c1a';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(-cs * 0.65, 0);
      ctx.lineTo(cs * 0.32, 0);
      ctx.stroke();
      // 蛇形波浪矛头
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cs * 0.32, 0);
      ctx.bezierCurveTo(cs * 0.44, -cs * 0.14, cs * 0.56, cs * 0.14, cs * 0.68, -cs * 0.08);
      ctx.lineTo(cs * 0.86, 0);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'huangzhong': {
      // 黄忠：宝雕金弓 + 烈焰火箭
      ctx.save();
      ctx.rotate(aimAngle);
      const bowR = cs * 0.58;
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-cs * 0.05, 0, bowR, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();
      // 弓弦与烈焰箭
      const tipX = -cs * 0.05 + Math.cos(Math.PI * 0.42) * bowR;
      const tipY = Math.sin(Math.PI * 0.42) * bowR;
      const pull = swing * cs * 0.25;
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(tipX, -tipY);
      ctx.lineTo(tipX - pull, 0);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
      // 火焰箭矢
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(tipX - pull, 0);
      ctx.lineTo(cs * 0.78, 0);
      ctx.stroke();
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(cs * 0.78, 0, cs * (0.09 + swing * 0.05), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(cs * 0.8, 0, cs * 0.045, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'machao': {
      // 马超：虎头湛金枪 + 噼啪雷电枪芒
      ctx.save();
      ctx.rotate(aimAngle);
      ctx.translate(swing * cs * 0.34, 0);
      ctx.strokeStyle = '#a16207';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-cs * 0.62, 0);
      ctx.lineTo(cs * 0.62, 0);
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cs * 0.88, 0);
      ctx.lineTo(cs * 0.6, -cs * 0.1);
      ctx.lineTo(cs * 0.6, cs * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 缠绕枪身的电弧
      ctx.strokeStyle = `rgba(56, 189, 248, ${(0.9 * swing).toFixed(2)})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(cs * 0.05, 0);
      for (let i = 1; i <= 5; i++) {
        const lx = cs * (0.05 + i * 0.15);
        const ly = (i % 2 === 0 ? 1 : -1) * cs * 0.11 * Math.sin(time * 35 + i * 2);
        ctx.lineTo(lx, ly);
      }
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'liubei': {
      // 刘备：雌雄双股剑 + 仁德翠金光环
      ctx.save();
      if (sf > 0.06) {
        const auraR = cs * (0.78 + (1 - sf) * 0.65);
        ctx.strokeStyle = `rgba(52, 211, 153, ${(0.75 * sf).toFixed(2)})`;
        ctx.lineWidth = 3 * sf;
        ctx.beginPath();
        ctx.arc(0, 0, auraR, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.rotate(aimAngle);
      for (const dir of [-1, 1]) {
        ctx.save();
        ctx.rotate(dir * (0.38 - intensity * 0.45));
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-cs * 0.25, dir * cs * 0.08);
        ctx.lineTo(cs * 0.72, dir * cs * 0.02);
        ctx.stroke();
        ctx.strokeStyle = '#047857';
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      break;
    }

    case 'guanping': {
      // 关平：三尖两刃刀
      ctx.save();
      ctx.rotate(aimAngle + (intensity - 0.5) * 1.25);
      ctx.strokeStyle = '#2e2438';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-cs * 0.56, 0);
      ctx.lineTo(cs * 0.44, 0);
      ctx.stroke();
      // 三尖刃头
      ctx.fillStyle = '#ede9fe';
      ctx.strokeStyle = '#7c3aed';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cs * 0.84, 0); // 中尖
      ctx.lineTo(cs * 0.56, -cs * 0.07);
      ctx.lineTo(cs * 0.66, -cs * 0.16); // 上侧尖
      ctx.lineTo(cs * 0.42, -cs * 0.06);
      ctx.lineTo(cs * 0.42, cs * 0.06);
      ctx.lineTo(cs * 0.66, cs * 0.16); // 下侧尖
      ctx.lineTo(cs * 0.56, cs * 0.07);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 紫色刀弧
      ctx.strokeStyle = `rgba(139, 70, 224, ${(0.72 * swing).toFixed(2)})`;
      ctx.lineWidth = Math.max(2.4, cs * 0.09 * swing);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, cs * 0.86, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'huanggai': {
      // 黄盖：铁鞭 + 火星弧
      ctx.save();
      ctx.rotate(aimAngle + (intensity - 0.5) * 1.15);
      ctx.strokeStyle = '#3f3f46';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-cs * 0.3, 0);
      ctx.quadraticCurveTo(cs * 0.25, -cs * 0.16, cs * 0.78, 0);
      ctx.stroke();
      ctx.fillStyle = '#fb923c';
      for (let i = 0; i < 4; i++) {
        const t = i / 3;
        ctx.beginPath();
        ctx.arc(cs * (0.35 + t * 0.44), Math.sin(time * 20 + i * 2) * cs * 0.12, 2.2 * swing, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      break;
    }

    case 'huangzu': {
      // 黄祖：江夏三矢紫弓
      ctx.save();
      ctx.rotate(aimAngle);
      ctx.strokeStyle = '#6d28d9';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(-cs * 0.05, 0, cs * 0.5, -Math.PI * 0.4, Math.PI * 0.4);
      ctx.stroke();
      ctx.strokeStyle = '#c4b5fd';
      ctx.lineWidth = 1.8;
      for (const spread of [-0.22, 0, 0.22]) {
        ctx.beginPath();
        ctx.moveTo(cs * 0.05, 0);
        ctx.lineTo(Math.cos(spread) * cs * 0.72, Math.sin(spread) * cs * 0.72);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'guanxing': {
      // 关兴：疾风双刺青紫风刃
      ctx.save();
      ctx.rotate(aimAngle);
      ctx.translate(swing * cs * 0.34, 0);
      for (const offset of [-cs * 0.12, cs * 0.12]) {
        ctx.strokeStyle = '#7c3aed';
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-cs * 0.35, offset);
        ctx.lineTo(cs * 0.72, offset * 0.4);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(233, 213, 255, 0.9)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, offset * 0.75);
        ctx.lineTo(cs * 0.82, offset * 0.3);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'zhangbao': {
      // 张苞：紫墨丈八小蛇矛贯穿
      ctx.save();
      ctx.rotate(aimAngle);
      ctx.translate(swing * cs * 0.36, 0);
      ctx.strokeStyle = '#2e1065';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-cs * 0.58, 0);
      ctx.lineTo(cs * 0.34, 0);
      ctx.stroke();
      ctx.strokeStyle = '#8b5cf6';
      ctx.lineWidth = 2.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cs * 0.34, 0);
      ctx.bezierCurveTo(cs * 0.45, -cs * 0.12, cs * 0.56, cs * 0.12, cs * 0.67, -cs * 0.06);
      ctx.lineTo(cs * 0.84, 0);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'zhangyi': {
      // 张翼：稳阵跳劈长剑寒光
      ctx.save();
      ctx.rotate(aimAngle + (intensity - 0.5) * 1.15);
      ctx.strokeStyle = '#4c1d95';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-cs * 0.25, 0);
      ctx.lineTo(cs * 0.78, 0);
      ctx.stroke();
      ctx.strokeStyle = '#f5f3ff';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(cs * 0.05, 0);
      ctx.lineTo(cs * 0.82, 0);
      ctx.stroke();
      ctx.strokeStyle = `rgba(139, 70, 224, ${(0.68 * swing).toFixed(2)})`;
      ctx.lineWidth = Math.max(2.2, cs * 0.08 * swing);
      ctx.beginPath();
      ctx.arc(0, 0, cs * 0.82, -Math.PI * 0.38, Math.PI * 0.38);
      ctx.stroke();
      ctx.restore();
      break;
    }

    default: {
      // 兜底：精炼水墨兵器弧光
      ctx.save();
      ctx.rotate(aimAngle);
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.75 * swing;
      ctx.lineWidth = Math.max(2.4, cs * 0.095 * swing);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-cs * 0.05, 0, cs * 0.78, -Math.PI * 0.4, Math.PI * 0.4);
      ctx.stroke();
      ctx.restore();
      break;
    }
  }

  ctx.restore();
}

/** 绘制金色/紫色未合体武将单字；在棋盘上时戴歪斜蓝灰睡帽、呼吸微动并飘起 Zzz */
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
  const seed = (char.charCodeAt(0) % 11) * 0.57;
  ctx.save();
  ctx.translate(cx, cy);

  if (sleeping) {
    // 呼吸微动（柔和起伏）
    const breathe = Math.sin(time * 2.35 + seed);
    const sx = 1 - breathe * 0.022;
    const sy = 1 + breathe * 0.036;
    ctx.scale(sx, sy);
  }

  ctx.font = `bold ${Math.round(size * 0.66)}px ${CALLIGRAPHY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = isGold ? 'rgba(130, 78, 12, 0.34)' : 'rgba(120, 72, 20, 0.28)';
  ctx.strokeText(char, 0, size * 0.05);
  // 原版未合体单字统一呈金褐色书法字，合体后才显现紫/金边框与字体
  ctx.fillStyle = '#b47a18';
  ctx.fillText(char, 0, size * 0.05);

  if (sleeping) {
    // 蓝灰色小睡帽（贴在单字右上肩，随呼吸轻摆）
    const capNod = Math.sin(time * 2.35 + seed - 0.6) * 0.06;
    ctx.save();
    ctx.translate(size * 0.17, -size * 0.27);
    ctx.rotate(0.32 + capNod);

    // 帽身
    ctx.fillStyle = '#6f8191';
    ctx.strokeStyle = '#252e36';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.moveTo(-size * 0.15, size * 0.06);
    ctx.quadraticCurveTo(-size * 0.02, -size * 0.18, size * 0.18, -size * 0.07);
    ctx.quadraticCurveTo(size * 0.07, size * 0.04, size * 0.11, size * 0.09);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 睡帽翻边袖口
    ctx.fillStyle = '#8fa0af';
    ctx.beginPath();
    ctx.roundRect(-size * 0.16, size * 0.04, size * 0.28, size * 0.065, 2.5);
    ctx.fill();
    ctx.stroke();

    // 睡帽尖小白球
    ctx.fillStyle = '#f2f5f7';
    ctx.beginPath();
    ctx.arc(size * 0.18, -size * 0.07, Math.max(2.0, size * 0.054), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 飘起的黑色 Z / z（3 颗错峰曲线漂浮）
    const basePhase = (time * 0.72 + seed * 0.23) % 1;
    const zConfigs = [
      { offset: 0, text: 'z', scale: 0.21, x0: 0.2, y0: -0.32 },
      { offset: 0.36, text: 'Z', scale: 0.26, x0: 0.13, y0: -0.3 },
      { offset: 0.7, text: 'z', scale: 0.18, x0: 0.24, y0: -0.35 },
    ];

    ctx.fillStyle = '#1e1c1a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const zc of zConfigs) {
      const p = (basePhase + zc.offset) % 1;
      const alpha = Math.sin(p * Math.PI);
      const driftX = size * (zc.x0 + p * 0.14 + Math.sin(p * Math.PI * 2) * 0.04);
      const driftY = size * (zc.y0 - p * 0.34);
      ctx.save();
      ctx.globalAlpha = alpha * 0.88;
      ctx.font = `bold ${Math.max(8, Math.round(size * zc.scale * (0.85 + p * 0.25)))}px sans-serif`;
      ctx.fillText(zc.text, driftX, driftY);
      ctx.restore();
    }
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

  // 铲面金属高光
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-size * 0.08, -size * 0.08);
  ctx.lineTo(-size * 0.02, -size * 0.24);
  ctx.stroke();

  ctx.restore();
}

/**
 * 铲子开垦暗格动画：竖立铁铲反复下铲 + 泥块土粒向两侧抛飞
 * progress: 0 (开始挖掘) -> 1 (完成退场)
 */
export function drawShovelDigging(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  progress: number,
): void {
  const p = Math.max(0, Math.min(1, progress));
  const fade = p > 0.78 ? (1 - p) / 0.22 : 1;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = Math.max(0, fade);

  // 飞溅土块与尘烟粒子（抛物线飞散）
  const clods = 7;
  for (let i = 0; i < clods; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const speedX = (0.22 + (i * 0.13) % 0.38) * side;
    const peakY = 0.26 + ((i * 19) % 7) * 0.04;
    const lp = (p * 1.45 + (i % 3) * 0.12) % 1;
    const px = speedX * size * lp * 1.2;
    const py = size * 0.18 - Math.sin(lp * Math.PI) * size * peakY + lp * lp * size * 0.18;
    const r = Math.max(1.6, size * (0.068 - lp * 0.035));

    ctx.fillStyle = i % 3 === 0 ? '#4d5052' : i % 3 === 1 ? '#7d6b58' : '#b7a994';
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 地面翻土小弧尘
  ctx.fillStyle = `rgba(110, 98, 86, ${(0.35 * (1 - p * 0.6)).toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(0, size * 0.22, size * (0.2 + p * 0.16), size * 0.075, 0, 0, Math.PI * 2);
  ctx.fill();

  // 竖立铲子（两段蓄力下插动作）
  const stroke = (p * 2.15) % 1;
  const plunge = Math.sin(stroke * Math.PI);
  const tilt = -0.35 + plunge * 0.58;
  const dy = -size * 0.12 + plunge * size * 0.18;

  ctx.save();
  ctx.translate(size * 0.04, dy);
  ctx.rotate(tilt);

  // 竖立木柄（上方手柄，下方铲头插地）
  ctx.strokeStyle = '#7a4b21';
  ctx.lineWidth = Math.max(2.8, size * 0.085);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.42);
  ctx.lineTo(0, -size * 0.02);
  ctx.stroke();

  // 顶部 T 型把手
  ctx.beginPath();
  ctx.moveTo(-size * 0.13, -size * 0.42);
  ctx.lineTo(size * 0.13, -size * 0.42);
  ctx.stroke();

  // 向下插入的铁铲头
  ctx.fillStyle = '#aeb4b8';
  ctx.strokeStyle = '#1e1c1a';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(-size * 0.17, -size * 0.04);
  ctx.lineTo(size * 0.17, -size * 0.04);
  ctx.quadraticCurveTo(size * 0.15, size * 0.22, 0, size * 0.3);
  ctx.quadraticCurveTo(-size * 0.15, size * 0.22, -size * 0.17, -size * 0.04);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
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
  time = 0,
  isRunning = false,
  runAngle = 0,
): void {
  // 奔跑时的脚底尘烟
  if (isRunning) {
    ctx.save();
    ctx.translate(cx, cy);
    const backX = -Math.cos(runAngle);
    const backY = -Math.sin(runAngle);
    for (let i = 0; i < 3; i++) {
      const p = (time * 3.6 + i * 0.33) % 1;
      const dx = backX * size * (0.24 + p * 0.44) + Math.sin(time * 9 + i * 2) * 2;
      const dy = backY * size * (0.24 + p * 0.44) + size * 0.24 - p * 4;
      const r = Math.max(1.5, size * (0.095 - p * 0.065));
      ctx.fillStyle = `rgba(176, 165, 146, ${(0.55 * (1 - p)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(dx, dy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.save();
  const worryTremble = dangerPulse > 0 && !isRunning ? Math.sin(time * 28) * 1.15 : 0;
  ctx.translate(cx + worryTremble, cy - runningBob);
  if (hitFlash > 0) {
    ctx.translate(Math.sin(hitFlash * 38) * 3.8, 0);
  }

  // 脚底淡影
  ctx.fillStyle = 'rgba(30, 26, 22, 0.16)';
  ctx.beginPath();
  ctx.ellipse(0, size * 0.34 + runningBob * 0.45, size * 0.28, size * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();

  // 「斗」字
  ctx.save();
  if (isRunning) {
    ctx.rotate(Math.sin(time * 16) * 0.09);
  }
  ctx.font = `bold ${Math.round(size * 0.72)}px ${CALLIGRAPHY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = hitFlash > 0.2 ? '#c93424' : '#1e1c1a';
  ctx.fillText('斗', 0, size * 0.1);
  ctx.restore();

  // 歪戴的迷你皇帝冕旒
  ctx.save();
  const crownWobble = isRunning
    ? Math.sin(time * 16) * 0.1
    : dangerPulse > 0
      ? Math.sin(time * 18) * 0.07
      : 0;
  ctx.translate(size * 0.02, -size * 0.27);
  ctx.rotate(0.14 + crownWobble);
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

  // 临危冷汗滴（敌人逼近触发「危」时在右上角紧张冒冷汗）
  if (dangerPulse > 0 || hitFlash > 0.15) {
    const dropCycle = (time * 1.9) % 1;
    const dropY = -size * 0.14 + dropCycle * size * 0.16;
    const dropAlpha = Math.sin(dropCycle * Math.PI);
    ctx.save();
    ctx.globalAlpha = Math.max(0.25, dropAlpha);
    ctx.translate(size * 0.34, dropY);
    ctx.fillStyle = '#60a5fa';
    ctx.strokeStyle = '#1e3a8a';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.11);
    ctx.quadraticCurveTo(size * 0.085, size * 0.02, 0, size * 0.09);
    ctx.quadraticCurveTo(-size * 0.085, size * 0.02, 0, -size * 0.11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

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
    // 刚掉心时在碎裂心位绘制红白脉冲光圈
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

  // 「危」字警报
  if (dangerPulse > 0) {
    const scale = 1 + Math.sin(dangerPulse * 2) * 0.14;
    ctx.save();
    ctx.translate(0, baseY - rows * gapY - size * 0.18);
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(185, 32, 24, 0.94)';
    ctx.strokeStyle = '#fff5e6';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.font = `bold ${Math.round(size * 0.34)}px ${CALLIGRAPHY}`;
    ctx.fillStyle = '#fff5e6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('危', 0, 1);
    ctx.restore();
  }
  ctx.restore();
}

/** 心碎两半弹飞反馈（progress: 0..1） */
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
  // 包子顶小褶纹
  ctx.strokeStyle = 'rgba(130, 108, 82, 0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, -r * 0.22, r * 0.24, Math.PI * 0.15, Math.PI * 0.85);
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
