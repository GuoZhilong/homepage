import { HERO_RECIPES } from '../core/units';
import {
  getCodexProgress,
  getMetaUnlocks,
  getRelicById,
  getStageDef,
  getWeaponById,
  type PlayerProfile,
  type StageDef,
} from '../meta/index';

export interface DesktopSidebarsController {
  sync(profile: PlayerProfile, activeStage?: StageDef): void;
}

export function createDesktopSidebarsController(): DesktopSidebarsController {
  const leftSubEl = document.getElementById('desktop-left-sub') as HTMLElement | null;
  const hotkeyListEl = document.getElementById('desktop-hotkey-list') as HTMLElement | null;
  const relicsSectionEl = document.getElementById('desktop-relics-section') as HTMLElement | null;
  const relicsListEl = document.getElementById('desktop-relics-list') as HTMLElement | null;
  const heroProgressEl = document.getElementById('desktop-hero-progress') as HTMLElement | null;
  const goldRecipesEl = document.getElementById('desktop-recipes-gold') as HTMLElement | null;
  const purpleRecipesEl = document.getElementById('desktop-recipes-purple') as HTMLElement | null;
  const weaponLegendEl = document.getElementById('desktop-weapon-legend') as HTMLElement | null;

  function renderHotkeys(stageDef: StageDef): void {
    if (!hotkeyListEl) return;
    const rows: { kbd: string; desc: string }[] = [
      { kbd: '空格', desc: '征兵刷新营帐' },
      { kbd: '双击', desc: '营帐快派 / 自动合并' },
    ];

    if (stageDef.features.brush) {
      rows.push({
        kbd: 'Q',
        desc: stageDef.features.peasant ? '改字笔（改字 / 改农）' : '改字笔（改写单字）',
      });
    }
    if (stageDef.features.talisman) {
      rows.push({ kbd: 'E', desc: '神兵符（直升1级）' });
    }
    if (stageDef.features.tacticals.length > 0) {
      const hasAll5 = stageDef.features.tacticals.length >= 5;
      rows.push({
        kbd: hasAll5 ? '1-5' : '1/2/5',
        desc: hasAll5 ? '练兵 / 金铲 / 陷阱 / 砚台 / 攻速' : '练兵 / 金铲 / 攻速',
      });
    }

    rows.push(
      { kbd: '点将', desc: '详情卡内可「遣散」返包子' },
      { kbd: 'F', desc: '切换 1× / 2× 倍速' },
      { kbd: 'P / M', desc: '暂停战局 / 音效开关' },
    );

    hotkeyListEl.innerHTML = '';
    for (const r of rows) {
      const row = document.createElement('div');
      row.className = 'scroll-hotkey-row';
      const kbd = document.createElement('kbd');
      kbd.className = 'scroll-kbd';
      kbd.textContent = r.kbd;
      const span = document.createElement('span');
      span.textContent = r.desc;
      row.append(kbd, span);
      hotkeyListEl.appendChild(row);
    }
  }

  function renderRecipeGrid(
    container: HTMLElement | null,
    rarity: 'gold' | 'purple',
    profile: PlayerProfile,
    discovered: Set<string>,
    showWeapons: boolean,
  ): void {
    if (!container) return;
    container.innerHTML = '';
    for (const r of HERO_RECIPES.filter((h) => h.rarity === rarity)) {
      const isDisc = discovered.has(r.name);
      const eqWeaponId = showWeapons ? profile.equippedWeapons[r.name] : undefined;
      const eqWeapon = eqWeaponId ? getWeaponById(eqWeaponId) : undefined;

      const item = document.createElement('div');
      item.className = `scroll-recipe-item rarity-${rarity}${isDisc ? ' discovered' : ''}`;

      const pair = document.createElement('div');
      pair.className = 'scroll-recipe-pair';
      pair.innerHTML = `<span class="sr-char">${r.left}</span><span class="sr-op">+</span><span class="sr-char">${r.right}</span><span class="sr-op">=</span><span class="sr-name">${r.name}</span>`;

      const right = document.createElement('div');
      right.className = 'scroll-recipe-marks';

      if (eqWeapon) {
        const wGlyph = document.createElement('span');
        wGlyph.className = 'sr-weapon-glyph';
        wGlyph.title = `已佩：${eqWeapon.name} — ${eqWeapon.passiveSummary}`;
        wGlyph.textContent = eqWeapon.glyph;
        right.appendChild(wGlyph);
      }

      if (isDisc) {
        const dot = document.createElement('span');
        dot.className = 'sr-disc-dot';
        dot.title = '已合体';
        right.appendChild(dot);
      }

      item.append(pair, right);
      container.appendChild(item);
    }
  }

  function sync(profile: PlayerProfile, activeStage?: StageDef): void {
    const stageDef = activeStage ?? getStageDef(profile.selectedStage);
    const unlocks = getMetaUnlocks(profile);

    if (leftSubEl) {
      leftSubEl.textContent = `第 ${stageDef.stage} 关 · ${stageDef.rivalName}`;
    }

    renderHotkeys(stageDef);

    if (relicsSectionEl) {
      relicsSectionEl.classList.toggle('hidden', !unlocks.merchant);
    }

    if (relicsListEl && unlocks.merchant) {
      relicsListEl.innerHTML = '';
      if (profile.equippedRelics.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'scroll-empty-hint';
        empty.textContent = '暂未佩戴宝物，可前往「神秘商人」选购';
        relicsListEl.appendChild(empty);
      } else {
        for (const id of profile.equippedRelics) {
          const relic = getRelicById(id);
          if (!relic) continue;
          const row = document.createElement('div');
          row.className = `scroll-relic-row rarity-${relic.rarity}`;

          const seal = document.createElement('span');
          seal.className = `scroll-relic-seal rarity-${relic.rarity}`;
          seal.style.borderColor = relic.accent;
          seal.textContent = relic.glyph;

          const text = document.createElement('div');
          text.className = 'scroll-relic-text';

          const name = document.createElement('div');
          name.className = 'scroll-relic-name';
          name.textContent = relic.name;

          const desc = document.createElement('div');
          desc.className = 'scroll-relic-desc';
          desc.textContent = relic.shortEffect;

          text.append(name, desc);
          row.append(seal, text);
          relicsListEl.appendChild(row);
        }
      }
    }

    const progress = getCodexProgress(profile);
    if (heroProgressEl) {
      heroProgressEl.textContent = `${progress.heroesDiscovered}/${progress.heroesTotal}`;
    }

    if (weaponLegendEl) {
      weaponLegendEl.classList.toggle('hidden', !unlocks.backpack);
    }

    const discovered = new Set(profile.discoveredHeroes);
    renderRecipeGrid(goldRecipesEl, 'gold', profile, discovered, unlocks.backpack);
    renderRecipeGrid(purpleRecipesEl, 'purple', profile, discovered, unlocks.backpack);
  }

  return { sync };
}
