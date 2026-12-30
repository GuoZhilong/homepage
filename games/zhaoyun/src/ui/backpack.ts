import { HERO_RECIPES } from '../core/units';
import {
  getWeaponAtk,
  getWeaponHolder,
  getWeaponUpgradeCost,
  getWeaponUpgradeIronCost,
  isWeaponPreferredFor,
  MAX_WEAPON_LEVEL,
  WEAPON_CATALOG,
  type PlayerProfile,
  type WeaponDef,
  type WeaponId,
} from '../meta/index';
import { renderWeaponSvg } from './weapon-icons';

const WEAPON_RARITY_LABEL: Record<WeaponDef['rarity'], string> = {
  common: '精铁',
  rare: '名器',
  epic: '神兵',
};

export interface BackpackCallbacks {
  onForge: (weaponId: WeaponId) => void;
  onUpgrade: (weaponId: WeaponId) => void;
  onEquip: (heroName: string, weaponId: WeaponId | null) => void;
  onClose: () => void;
}

export interface BackpackController {
  open(profile: PlayerProfile): void;
  close(): void;
  isOpen(): boolean;
  sync(profile: PlayerProfile): void;
  showNotice(text: string, isError?: boolean): void;
}

export function createBackpackController(callbacks: BackpackCallbacks): BackpackController {
  const modalEl = document.getElementById('backpack-modal') as HTMLElement;
  const closeBtn = document.getElementById('backpack-close-btn') as HTMLButtonElement;
  const goldEl = document.getElementById('backpack-gold') as HTMLElement;
  const ironEl = document.getElementById('backpack-iron') as HTMLElement;
  const ownedCountEl = document.getElementById('backpack-owned-count') as HTMLElement;
  const toastEl = document.getElementById('backpack-toast') as HTMLElement;
  const listEl = document.getElementById('backpack-list') as HTMLElement;

  let openState = false;
  let expandedWeaponId: WeaponId | null = null;
  let noticeTimer: number | null = null;
  let latestProfile: PlayerProfile | null = null;

  function clearNotice(): void {
    if (noticeTimer !== null) {
      window.clearTimeout(noticeTimer);
      noticeTimer = null;
    }
    toastEl.classList.add('hidden');
  }

  function showNotice(text: string, isError = false): void {
    toastEl.textContent = text;
    toastEl.classList.toggle('is-error', isError);
    toastEl.classList.remove('hidden');
    if (noticeTimer !== null) window.clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => {
      toastEl.classList.add('hidden');
      noticeTimer = null;
    }, 2200);
  }

  function sync(profile: PlayerProfile): void {
    latestProfile = profile;
    goldEl.textContent = String(profile.gold);
    ironEl.textContent = String(profile.iron);

    const ownedCount = WEAPON_CATALOG.filter((w) => (profile.weaponInventory[w.id] ?? 0) >= 1).length;
    ownedCountEl.textContent = `已收录 ${ownedCount}/${WEAPON_CATALOG.length}`;

    if (expandedWeaponId && (profile.weaponInventory[expandedWeaponId] ?? 0) < 1) {
      expandedWeaponId = null;
    }

    listEl.innerHTML = '';
    for (const weapon of WEAPON_CATALOG) {
      const level = profile.weaponInventory[weapon.id] ?? 0;
      const owned = level >= 1;
      const holder = owned ? getWeaponHolder(profile, weapon.id) : null;
      const effectiveLevel = owned ? level : 1;
      const computedAtk = getWeaponAtk(weapon, effectiveLevel, holder ?? undefined);
      const isAffinityActive = Boolean(holder && isWeaponPreferredFor(weapon, holder));
      const upgradeCost = owned ? getWeaponUpgradeCost(level) : null;
      const upgradeIronCost = owned ? getWeaponUpgradeIronCost(level) : null;
      const isExpanded = owned && expandedWeaponId === weapon.id;

      const card = document.createElement('div');
      card.className = `backpack-card rarity-${weapon.rarity}${owned ? ' owned' : ''}${holder ? ' equipped' : ''}`;
      card.dataset.weaponId = weapon.id;

      // Top main row
      const mainRow = document.createElement('div');
      mainRow.className = 'backpack-card-main';

      // Left circular ink weapon emblem
      const seal = document.createElement('div');
      seal.className = `backpack-seal rarity-${weapon.rarity}`;
      seal.style.borderColor = weapon.accent;
      seal.title = weapon.name;
      seal.innerHTML = renderWeaponSvg(weapon.id);

      // Middle info block
      const info = document.createElement('div');
      info.className = 'backpack-info';

      const head = document.createElement('div');
      head.className = 'backpack-info-head';

      const nameEl = document.createElement('span');
      nameEl.className = 'backpack-name';
      nameEl.textContent = weapon.name;

      const rarityEl = document.createElement('span');
      rarityEl.className = `backpack-rarity rarity-${weapon.rarity}`;
      rarityEl.textContent = WEAPON_RARITY_LABEL[weapon.rarity];

      const lvEl = document.createElement('span');
      lvEl.className = owned ? 'backpack-lv owned' : 'backpack-lv unowned';
      lvEl.textContent = owned ? `Lv.${level}` : '未锻造';

      head.append(nameEl, rarityEl, lvEl);

      const statRow = document.createElement('div');
      statRow.className = 'backpack-stat';
      statRow.textContent = `+${computedAtk.toFixed(1)} 攻${isAffinityActive ? '(契合)' : ''} · ${weapon.passiveSummary}`;

      const metaRow = document.createElement('div');
      metaRow.className = 'backpack-meta';

      const prefEl = document.createElement('span');
      prefEl.className = 'backpack-pref';
      prefEl.textContent =
        weapon.preferredHeroes.length > 0
          ? `契合：${weapon.preferredHeroes.join('、')}`
          : '全名将通用';

      metaRow.appendChild(prefEl);

      if (owned) {
        const holderEl = document.createElement('span');
        holderEl.className = holder ? 'backpack-holder active' : 'backpack-holder idle';
        holderEl.textContent = holder ? `佩于：${holder}` : '闲置';
        metaRow.appendChild(holderEl);
      }

      info.append(head, statRow, metaRow);

      // Right action buttons
      const actions = document.createElement('div');
      actions.className = 'backpack-actions';

      if (!owned) {
        const forgeBtn = document.createElement('button');
        forgeBtn.type = 'button';
        const canAffordForge =
          profile.gold >= weapon.forgeCost && profile.iron >= weapon.forgeIron;
        forgeBtn.className = `backpack-btn forge${canAffordForge ? '' : ' insufficient'}`;
        forgeBtn.textContent = `锻造 ${weapon.forgeCost}金 ${weapon.forgeIron}铁`;
        forgeBtn.addEventListener('click', () => {
          callbacks.onForge(weapon.id);
        });
        actions.appendChild(forgeBtn);
      } else {
        const upgBtn = document.createElement('button');
        upgBtn.type = 'button';
        if (upgradeCost === null || upgradeIronCost === null || level >= MAX_WEAPON_LEVEL) {
          upgBtn.className = 'backpack-btn maxed';
          upgBtn.textContent = '已满阶';
          upgBtn.disabled = true;
        } else {
          const canAffordUpgrade =
            profile.gold >= upgradeCost && profile.iron >= upgradeIronCost;
          upgBtn.className = `backpack-btn upgrade${canAffordUpgrade ? '' : ' insufficient'}`;
          upgBtn.textContent = `强化 ${upgradeCost}金 ${upgradeIronCost}铁`;
          upgBtn.addEventListener('click', () => {
            callbacks.onUpgrade(weapon.id);
          });
        }

        const assignBtn = document.createElement('button');
        assignBtn.type = 'button';
        assignBtn.className = `backpack-btn assign${isExpanded ? ' open' : ''}`;
        assignBtn.textContent = isExpanded ? '收起' : '授兵';
        assignBtn.addEventListener('click', () => {
          expandedWeaponId = isExpanded ? null : weapon.id;
          if (latestProfile) sync(latestProfile);
        });

        actions.append(upgBtn, assignBtn);
      }

      mainRow.append(seal, info, actions);
      card.appendChild(mainRow);

      // Inline 12-hero picker strip when `授兵` is expanded
      if (isExpanded) {
        const picker = document.createElement('div');
        picker.className = 'backpack-picker';

        const pickerHead = document.createElement('div');
        pickerHead.className = 'backpack-picker-head';

        const tip = document.createElement('span');
        tip.className = 'backpack-picker-tip';
        tip.textContent =
          weapon.preferredHeroes.length > 0
            ? '点击名将授兵（契合 +15% 攻击）'
            : '点击任意名将授兵佩戴';
        pickerHead.appendChild(tip);

        if (holder) {
          const unequipBtn = document.createElement('button');
          unequipBtn.type = 'button';
          unequipBtn.className = 'backpack-unequip-btn';
          unequipBtn.textContent = `卸下(${holder})`;
          unequipBtn.addEventListener('click', () => {
            expandedWeaponId = null;
            callbacks.onEquip(holder, null);
          });
          pickerHead.appendChild(unequipBtn);
        }

        const grid = document.createElement('div');
        grid.className = 'backpack-hero-grid';

        const orderedRecipes = [
          ...HERO_RECIPES.filter((r) => r.rarity === 'gold'),
          ...HERO_RECIPES.filter((r) => r.rarity === 'purple'),
        ];

        for (const recipe of orderedRecipes) {
          const heroName = recipe.name;
          const isCurrentHolder = holder === heroName;
          const isPref = isWeaponPreferredFor(weapon, heroName);
          const otherWeaponId = profile.equippedWeapons[heroName];
          const hasOtherWeapon = Boolean(otherWeaponId && otherWeaponId !== weapon.id);

          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = `backpack-hero-chip rarity-${recipe.rarity}${isCurrentHolder ? ' active' : ''}${isPref ? ' preferred' : ''}${hasOtherWeapon ? ' has-other' : ''}`;
          chip.dataset.heroName = heroName;

          const nameSpan = document.createElement('span');
          nameSpan.className = 'backpack-hero-name';
          nameSpan.textContent = heroName;
          chip.appendChild(nameSpan);

          if (isCurrentHolder) {
            const tag = document.createElement('span');
            tag.className = 'backpack-hero-tag current';
            tag.textContent = '已佩';
            chip.appendChild(tag);
          } else if (isPref) {
            const tag = document.createElement('span');
            tag.className = 'backpack-hero-tag pref';
            tag.textContent = '契合';
            chip.appendChild(tag);
          } else if (hasOtherWeapon) {
            const tag = document.createElement('span');
            tag.className = 'backpack-hero-tag swap';
            tag.textContent = '换装';
            chip.appendChild(tag);
          }

          chip.addEventListener('click', () => {
            expandedWeaponId = null;
            if (isCurrentHolder) {
              callbacks.onEquip(heroName, null);
            } else {
              callbacks.onEquip(heroName, weapon.id);
            }
          });
          grid.appendChild(chip);
        }

        picker.append(pickerHead, grid);
        card.appendChild(picker);
      }

      listEl.appendChild(card);
    }
  }

  function open(profile: PlayerProfile): void {
    openState = true;
    expandedWeaponId = null;
    clearNotice();
    sync(profile);
    modalEl.classList.remove('hidden');
  }

  function close(): void {
    if (!openState) return;
    openState = false;
    expandedWeaponId = null;
    clearNotice();
    modalEl.classList.add('hidden');
    callbacks.onClose();
  }

  closeBtn.addEventListener('click', close);
  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl) close();
  });

  return {
    open,
    close,
    isOpen() {
      return openState;
    },
    sync,
    showNotice,
  };
}
