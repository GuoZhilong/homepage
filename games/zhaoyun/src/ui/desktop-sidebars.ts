import { HERO_RECIPES } from '../core/units';
import {
  getCodexProgress,
  getRelicById,
  getWeaponById,
  type PlayerProfile,
} from '../meta/index';

export interface DesktopSidebarsController {
  sync(profile: PlayerProfile): void;
}

export function createDesktopSidebarsController(): DesktopSidebarsController {
  const relicsListEl = document.getElementById('desktop-relics-list') as HTMLElement | null;
  const heroProgressEl = document.getElementById('desktop-hero-progress') as HTMLElement | null;
  const goldRecipesEl = document.getElementById('desktop-recipes-gold') as HTMLElement | null;
  const purpleRecipesEl = document.getElementById('desktop-recipes-purple') as HTMLElement | null;

  function renderRecipeGrid(
    container: HTMLElement | null,
    rarity: 'gold' | 'purple',
    profile: PlayerProfile,
    discovered: Set<string>,
  ): void {
    if (!container) return;
    container.innerHTML = '';
    for (const r of HERO_RECIPES.filter((h) => h.rarity === rarity)) {
      const isDisc = discovered.has(r.name);
      const eqWeaponId = profile.equippedWeapons[r.name];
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
        wGlyph.title = `已佩：${eqWeapon.name}`;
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

  function sync(profile: PlayerProfile): void {
    if (relicsListEl) {
      relicsListEl.innerHTML = '';
      if (profile.equippedRelics.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'scroll-empty-hint';
        empty.textContent = '暂未佩戴宝物，可前往大厅「神秘商人」选购';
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

    const discovered = new Set(profile.discoveredHeroes);
    renderRecipeGrid(goldRecipesEl, 'gold', profile, discovered);
    renderRecipeGrid(purpleRecipesEl, 'purple', profile, discovered);
  }

  return { sync };
}
