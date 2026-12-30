import { HERO_RECIPES } from '../core/units';
import { ALL_TACTICAL_CODEX } from '../meta/codex';
import {
  BOSS_CODEX,
  getCodexProgress,
  getWeaponById,
  SOLDIER_CODEX,
  type PlayerProfile,
} from '../meta/index';

export type CodexTab = 'heroes' | 'soldiers' | 'bosses' | 'tacticals';

export interface CodexCallbacks {
  onClose: () => void;
  onTabChange?: (tab: CodexTab) => void;
}

export interface CodexController {
  open(profile: PlayerProfile, tab?: CodexTab): void;
  close(): void;
  isOpen(): boolean;
  sync(profile: PlayerProfile): void;
  setTab(tab: CodexTab): void;
}

const TAB_DEFS: readonly { id: CodexTab; label: string }[] = [
  { id: 'heroes', label: '名将' },
  { id: 'soldiers', label: '兵种' },
  { id: 'bosses', label: '敌将' },
  { id: 'tacticals', label: '妙计' },
];

export function createCodexController(callbacks: CodexCallbacks): CodexController {
  const modalEl = document.getElementById('codex-modal') as HTMLElement;
  const closeBtn = document.getElementById('codex-close-btn') as HTMLButtonElement;
  const tabsEl = document.getElementById('codex-tabs') as HTMLElement;
  const summaryMainEl = document.getElementById('codex-summary-main') as HTMLElement;
  const summarySubEl = document.getElementById('codex-summary-sub') as HTMLElement;
  const listEl = document.getElementById('codex-list') as HTMLElement;

  let openState = false;
  let activeTab: CodexTab = 'heroes';
  let latestProfile: PlayerProfile | null = null;

  const tabBtns = new Map<CodexTab, HTMLButtonElement>();
  tabsEl.innerHTML = '';
  for (const t of TAB_DEFS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'codex-tab';
    btn.dataset.tab = t.id;
    btn.setAttribute('role', 'tab');
    btn.textContent = t.label;
    btn.addEventListener('click', () => {
      if (activeTab === t.id) return;
      activeTab = t.id;
      callbacks.onTabChange?.(t.id);
      if (latestProfile) render(latestProfile);
    });
    tabsEl.appendChild(btn);
    tabBtns.set(t.id, btn);
  }

  function renderHeroes(profile: PlayerProfile): void {
    const progress = getCodexProgress(profile);
    summaryMainEl.textContent = `已合体 ${progress.heroesDiscovered}/${progress.heroesTotal} 名将`;
    summarySubEl.textContent = '金框 6 将 · 紫框 6 将';

    const discovered = new Set(profile.discoveredHeroes);
    const groups: readonly { rarity: 'gold' | 'purple'; label: string }[] = [
      { rarity: 'gold', label: '金框名将 (6) · 满级3级' },
      { rarity: 'purple', label: '紫框名将 (6) · 满级3级' },
    ];

    for (const grp of groups) {
      const heading = document.createElement('div');
      heading.className = `recipes-group-label ${grp.rarity}`;
      heading.textContent = grp.label;
      listEl.appendChild(heading);

      for (const r of HERO_RECIPES.filter((x) => x.rarity === grp.rarity)) {
        const isDiscovered = discovered.has(r.name);
        const eqWeaponId = profile.equippedWeapons[r.name];
        const eqWeapon = eqWeaponId ? getWeaponById(eqWeaponId) : undefined;
        const eqLevel = eqWeaponId ? profile.weaponInventory[eqWeaponId] ?? 0 : 0;

        const card = document.createElement('div');
        card.className = `codex-card codex-hero-card rarity-${r.rarity}${isDiscovered ? ' discovered' : ''}`;
        card.dataset.heroName = r.name;

        const top = document.createElement('div');
        top.className = 'codex-hero-top';

        const formula = document.createElement('div');
        formula.className = 'codex-hero-formula';
        formula.innerHTML = `<span class="codex-char">${r.left}</span><span class="codex-op">+</span><span class="codex-char">${r.right}</span><span class="codex-op">→</span><span class="codex-hero-name">${r.name}</span>`;

        const badges = document.createElement('div');
        badges.className = 'codex-badges';

        const rarTag = document.createElement('span');
        rarTag.className = `codex-pill rarity-${r.rarity}`;
        rarTag.textContent = r.rarity === 'gold' ? '金将' : '紫将';

        const discTag = document.createElement('span');
        discTag.className = isDiscovered ? 'codex-stamp discovered' : 'codex-stamp locked';
        discTag.textContent = isDiscovered ? '已合体' : '未合体';

        badges.append(rarTag, discTag);
        top.append(formula, badges);

        const stats = document.createElement('div');
        stats.className = 'codex-stat-line';
        stats.textContent = `攻 ${r.baseDamage} · 速 ${r.baseAspd}/s · 射程 ${r.range}格 · ${r.modeLabel}`;

        const skill = document.createElement('div');
        skill.className = 'codex-desc-line';
        skill.textContent = `绝技「${r.skillName}」(${r.skillCd}s)：${r.weaponDesc}`;

        card.append(top, stats, skill);

        if (eqWeapon && eqLevel >= 1) {
          const weaponLine = document.createElement('div');
          weaponLine.className = 'codex-hero-weapon';
          weaponLine.textContent = `当前佩兵：${eqWeapon.name} Lv.${eqLevel} · ${eqWeapon.passiveSummary}`;
          card.appendChild(weaponLine);
        }

        listEl.appendChild(card);
      }
    }
  }

  function renderSoldiers(): void {
    summaryMainEl.textContent = `基础兵种与军械 · 共 ${SOLDIER_CODEX.length} 类`;
    summarySubEl.textContent = '同级拖叠合成升阶';

    for (const s of SOLDIER_CODEX) {
      const card = document.createElement('div');
      card.className = 'codex-card codex-soldier-card';
      card.dataset.soldierId = s.id;

      const tile = document.createElement('div');
      tile.className = `codex-tile tile-${s.id}`;
      tile.textContent = s.glyph;

      const body = document.createElement('div');
      body.className = 'codex-body';

      const head = document.createElement('div');
      head.className = 'codex-card-head';

      const name = document.createElement('span');
      name.className = 'codex-card-name';
      name.textContent = s.name;

      const role = document.createElement('span');
      role.className = 'codex-pill role';
      role.textContent = s.roleTag;

      const range = document.createElement('span');
      range.className = 'codex-pill subtle';
      range.textContent = s.rangeText;

      head.append(name, role, range);

      const stats = document.createElement('div');
      stats.className = 'codex-stat-line';
      stats.textContent = s.statsText;

      const tip = document.createElement('div');
      tip.className = 'codex-tip-line';
      tip.textContent = `阵略：${s.tip}`;

      body.append(head, stats, tip);
      card.append(tile, body);
      listEl.appendChild(card);
    }
  }

  function renderBosses(profile: PlayerProfile): void {
    const progress = getCodexProgress(profile);
    summaryMainEl.textContent = `已交锋 ${progress.bossesDiscovered}/${progress.bossesTotal} 敌将`;
    summarySubEl.textContent = '将领波强敌情报';

    const discovered = new Set(profile.discoveredBosses);

    for (const b of BOSS_CODEX) {
      const isDiscovered = discovered.has(b.name);
      const card = document.createElement('div');
      card.className = `codex-card codex-boss-card${isDiscovered ? ' discovered' : ''}`;
      card.dataset.bossName = b.name;

      const glyph = document.createElement('div');
      glyph.className = `codex-boss-glyph trait-${b.trait}`;
      glyph.textContent = b.name;

      const body = document.createElement('div');
      body.className = 'codex-body';

      const head = document.createElement('div');
      head.className = 'codex-card-head';

      const traitSeal = document.createElement('span');
      traitSeal.className = `codex-pill trait trait-${b.trait}`;
      traitSeal.textContent = b.traitLabel;

      const heartPill = document.createElement('span');
      heartPill.className = 'codex-pill danger';
      heartPill.textContent = `伤${b.heartDamage}心`;

      const stamp = document.createElement('span');
      stamp.className = isDiscovered ? 'codex-stamp discovered' : 'codex-stamp locked';
      stamp.textContent = isDiscovered ? '已交锋' : '未遭遇';

      head.append(traitSeal, heartPill, stamp);

      const desc = document.createElement('div');
      desc.className = 'codex-desc-line';
      desc.textContent = b.traitDesc;

      const tip = document.createElement('div');
      tip.className = 'codex-tip-line';
      tip.textContent = `克制：${b.counterTip}`;

      body.append(head, desc, tip);
      card.append(glyph, body);
      listEl.appendChild(card);
    }
  }

  function renderTacticals(): void {
    summaryMainEl.textContent = `妙计与战术锦囊 · 共 ${ALL_TACTICAL_CODEX.length} 式`;
    summarySubEl.textContent = '点击或拖出施放';

    for (const t of ALL_TACTICAL_CODEX) {
      const card = document.createElement('div');
      card.className = `codex-card codex-tac-card cat-${t.category}`;
      card.dataset.tacticalId = t.id;

      const glyph = document.createElement('div');
      glyph.className = `codex-tac-glyph cat-${t.category}`;
      glyph.textContent = t.glyph;

      const body = document.createElement('div');
      body.className = 'codex-body';

      const head = document.createElement('div');
      head.className = 'codex-card-head';

      const name = document.createElement('span');
      name.className = 'codex-card-name';
      name.textContent = t.name;

      const keyChip = document.createElement('span');
      keyChip.className = 'codex-key-chip';
      keyChip.textContent = t.hotkey;

      const cdPill = document.createElement('span');
      cdPill.className = 'codex-pill subtle';
      cdPill.textContent = t.costOrCd;

      head.append(name, keyChip, cdPill);

      const desc = document.createElement('div');
      desc.className = 'codex-desc-line';
      desc.textContent = t.desc;

      const tip = document.createElement('div');
      tip.className = 'codex-tip-line';
      tip.textContent = `用法：${t.tip}`;

      body.append(head, desc, tip);
      card.append(glyph, body);
      listEl.appendChild(card);
    }
  }

  function render(profile: PlayerProfile): void {
    latestProfile = profile;
    for (const [id, btn] of tabBtns) {
      const active = id === activeTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    }
    listEl.innerHTML = '';
    listEl.scrollTop = 0;

    if (activeTab === 'heroes') {
      renderHeroes(profile);
    } else if (activeTab === 'soldiers') {
      renderSoldiers();
    } else if (activeTab === 'bosses') {
      renderBosses(profile);
    } else {
      renderTacticals();
    }
  }

  function open(profile: PlayerProfile, tab: CodexTab = 'heroes'): void {
    openState = true;
    activeTab = tab;
    render(profile);
    modalEl.classList.remove('hidden');
  }

  function close(): void {
    if (!openState) return;
    openState = false;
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
    sync(profile: PlayerProfile) {
      latestProfile = profile;
      if (openState) render(profile);
    },
    setTab(tab: CodexTab) {
      activeTab = tab;
      if (latestProfile) render(latestProfile);
    },
  };
}
