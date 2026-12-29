import { ALL_MAPS, type MapDef } from '../core/maps';
import {
  canAffordAnyUnownedRelic,
  canForgeOrUpgradeAnyWeapon,
  getCodexProgress,
  getRankProgress,
  getRelicById,
  MAX_EQUIPPED_RELICS,
  WEAPON_CATALOG,
  type MatchSettlement,
  type PlayerProfile,
} from '../meta/index';

const MAP_TERRAIN_HINTS: Record<string, string> = {
  hulaoguan: '经典三面凸格 · 易守易攻',
  changbanpo: '长坂深谷孤岛 · 中心狙击',
  chibi: '双半岛伏击弯道 · 两侧围剿',
};

export interface LobbyCallbacks {
  onSelectMap: (map: MapDef) => void;
  onStartBattle: () => void;
  onOpenMerchant: () => void;
  onOpenBackpack: () => void;
  onOpenRecipes: () => void;
  onOpenGuide: () => void;
  onCloseGuide: () => void;
  onReplayCoach: () => void;
}

export interface LobbyController {
  show(): void;
  hide(): void;
  isVisible(): boolean;
  isGuideOpen(): boolean;
  openGuide(): void;
  closeGuide(): void;
  showGuideNotice(text: string): void;
  sync(profile: PlayerProfile): void;
  renderSettlement(settlement: MatchSettlement | null): void;
}

export function createLobbyController(callbacks: LobbyCallbacks): LobbyController {
  const lobbyEl = document.getElementById('lobby-screen') as HTMLElement;
  const rankTitleEl = document.getElementById('lobby-rank-title') as HTMLElement;
  const rankSealEl = document.getElementById('lobby-rank-seal') as HTMLElement;
  const rankBarEl = document.getElementById('lobby-rank-bar') as HTMLElement;
  const rankTextEl = document.getElementById('lobby-rank-text') as HTMLElement;
  const goldEl = document.getElementById('lobby-gold') as HTMLElement;
  const winsEl = document.getElementById('lobby-wins') as HTMLElement;
  const mapCardsEl = document.getElementById('lobby-map-cards') as HTMLElement;
  const relicCountEl = document.getElementById('lobby-relic-count') as HTMLElement;
  const relicSlotsEl = document.getElementById('lobby-relic-slots') as HTMLElement;
  const playBtn = document.getElementById('lobby-play-btn') as HTMLButtonElement;
  const merchantBtn = document.getElementById('lobby-merchant-btn') as HTMLButtonElement;
  const merchantDotEl = document.getElementById('lobby-merchant-dot') as HTMLElement;
  const backpackBtn = document.getElementById('lobby-backpack-btn') as HTMLButtonElement;
  const backpackCountEl = document.getElementById('lobby-backpack-count') as HTMLElement;
  const backpackDotEl = document.getElementById('lobby-backpack-dot') as HTMLElement;
  const guideBtn = document.getElementById('lobby-guide-btn') as HTMLButtonElement;
  const recipesBtn = document.getElementById('lobby-recipes-btn') as HTMLButtonElement;
  const codexCountEl = document.getElementById('lobby-codex-count') as HTMLElement;

  const guideModalEl = document.getElementById('guide-modal') as HTMLElement;
  const guideCloseBtn = document.getElementById('guide-close-btn') as HTMLButtonElement;
  const guideOkBtn = document.getElementById('guide-ok-btn') as HTMLButtonElement;
  const guideReplayCoachBtn = document.getElementById('guide-replay-coach-btn') as HTMLButtonElement;
  const guideToastEl = document.getElementById('guide-toast') as HTMLElement;

  const settlementEl = document.getElementById('modal-settlement') as HTMLElement;
  const settlementRankUpEl = document.getElementById('settlement-rankup') as HTMLElement;
  const settlementGoldEl = document.getElementById('settlement-gold') as HTMLElement;
  const settlementGoldBonusEl = document.getElementById('settlement-gold-bonus') as HTMLElement;
  const settlementMeritEl = document.getElementById('settlement-merit') as HTMLElement;
  const settlementLootEl = document.getElementById('settlement-loot') as HTMLElement;
  const settlementLootTextEl = document.getElementById('settlement-loot-text') as HTMLElement;
  const settlementRankBadgeEl = document.getElementById('settlement-rank-badge') as HTMLElement;
  const settlementRankFillEl = document.getElementById('settlement-rank-fill') as HTMLElement;
  const settlementRankTextEl = document.getElementById('settlement-rank-text') as HTMLElement;

  let guideOpen = false;
  let guideToastTimer: number | null = null;

  function clearGuideNotice(): void {
    if (guideToastTimer !== null) {
      window.clearTimeout(guideToastTimer);
      guideToastTimer = null;
    }
    guideToastEl.classList.add('hidden');
  }

  function showGuideNotice(text: string): void {
    guideToastEl.textContent = text;
    guideToastEl.classList.remove('hidden');
    if (guideToastTimer !== null) window.clearTimeout(guideToastTimer);
    guideToastTimer = window.setTimeout(() => {
      guideToastEl.classList.add('hidden');
      guideToastTimer = null;
    }, 2200);
  }

  function openGuide(): void {
    guideOpen = true;
    clearGuideNotice();
    guideModalEl.classList.remove('hidden');
  }

  function closeGuide(): void {
    if (!guideOpen) return;
    guideOpen = false;
    clearGuideNotice();
    guideModalEl.classList.add('hidden');
    callbacks.onCloseGuide();
  }

  playBtn.addEventListener('click', () => {
    callbacks.onStartBattle();
  });

  merchantBtn.addEventListener('click', () => {
    callbacks.onOpenMerchant();
  });

  backpackBtn.addEventListener('click', () => {
    callbacks.onOpenBackpack();
  });

  guideBtn.addEventListener('click', () => {
    openGuide();
    callbacks.onOpenGuide();
  });

  recipesBtn.addEventListener('click', () => {
    callbacks.onOpenRecipes();
  });

  guideCloseBtn.addEventListener('click', closeGuide);
  guideOkBtn.addEventListener('click', closeGuide);
  guideReplayCoachBtn.addEventListener('click', () => {
    callbacks.onReplayCoach();
  });
  guideModalEl.addEventListener('click', (e) => {
    if (e.target === guideModalEl) closeGuide();
  });

  function sync(profile: PlayerProfile): void {
    const rp = getRankProgress(profile.merit);
    rankTitleEl.textContent = rp.current.title;
    rankSealEl.style.background = rp.current.sealColor;
    rankBarEl.style.width = `${Math.max(0, Math.min(100, rp.ratio * 100)).toFixed(1)}%`;
    rankTextEl.textContent = rp.next
      ? `${rp.meritInTier}/${rp.meritNeeded} 功勋 → ${rp.next.title}`
      : `${profile.merit} 功勋 · 巅峰`;

    goldEl.textContent = String(profile.gold);
    winsEl.textContent = `${profile.totalWins}胜`;

    mapCardsEl.innerHTML = '';
    for (const map of ALL_MAPS) {
      const rec = profile.mapRecords[map.id];
      const active = profile.selectedMapId === map.id;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `lobby-map-card${active ? ' active' : ''}`;
      card.dataset.mapId = map.id;
      card.setAttribute('role', 'radio');
      card.setAttribute('aria-checked', String(active));

      const left = document.createElement('div');
      left.className = 'lobby-map-main';

      const nameRow = document.createElement('div');
      nameRow.className = 'lobby-map-name-row';

      const nameEl = document.createElement('span');
      nameEl.className = 'lobby-map-name';
      nameEl.textContent = map.name;
      nameRow.appendChild(nameEl);

      if (active) {
        const seal = document.createElement('span');
        seal.className = 'lobby-map-seal';
        seal.textContent = '出征';
        nameRow.appendChild(seal);
      }

      const hintEl = document.createElement('div');
      hintEl.className = 'lobby-map-hint';
      hintEl.textContent = MAP_TERRAIN_HINTS[map.id] ?? '经典对称战场';

      left.append(nameRow, hintEl);

      const right = document.createElement('div');
      right.className = 'lobby-map-rec';
      if (rec && rec.bestWave > 0) {
        const waveSpan = document.createElement('span');
        waveSpan.className = 'lobby-map-wave';
        waveSpan.textContent = `最高 第${rec.bestWave}波`;
        const winSpan = document.createElement('span');
        winSpan.className = 'lobby-map-wins';
        winSpan.textContent = `${rec.wins}胜`;
        right.append(waveSpan, winSpan);
      } else {
        const fresh = document.createElement('span');
        fresh.className = 'lobby-map-fresh';
        fresh.textContent = '尚未出征';
        right.appendChild(fresh);
      }

      card.append(left, right);
      card.addEventListener('click', () => {
        callbacks.onSelectMap(map);
      });
      mapCardsEl.appendChild(card);
    }

    // Active Relics 3-slot loadout bar (随身宝物 X/3)
    relicCountEl.textContent = `${profile.equippedRelics.length}/${MAX_EQUIPPED_RELICS}`;
    relicSlotsEl.innerHTML = '';
    for (let i = 0; i < MAX_EQUIPPED_RELICS; i++) {
      const relicId = profile.equippedRelics[i];
      const relic = relicId ? getRelicById(relicId) : undefined;
      const slot = document.createElement('button');
      slot.type = 'button';
      slot.className = relic ? `lobby-relic-slot filled rarity-${relic.rarity}` : 'lobby-relic-slot empty';
      slot.setAttribute('aria-label', relic ? `已装备 ${relic.name}，点击前往神秘商人` : '空宝物槽，点击前往神秘商人');

      if (relic) {
        const seal = document.createElement('span');
        seal.className = `lobby-relic-glyph rarity-${relic.rarity}`;
        seal.style.borderColor = relic.accent;
        seal.textContent = relic.glyph;

        const name = document.createElement('span');
        name.className = 'lobby-relic-name';
        name.textContent = relic.name;

        slot.append(seal, name);
      } else {
        const emptyLabel = document.createElement('span');
        emptyLabel.className = 'lobby-relic-empty-text';
        emptyLabel.textContent = '+ 宝物';
        slot.appendChild(emptyLabel);
      }

      slot.addEventListener('click', () => {
        callbacks.onOpenMerchant();
      });
      relicSlotsEl.appendChild(slot);
    }

    merchantDotEl.classList.toggle('hidden', !canAffordAnyUnownedRelic(profile));

    const ownedWeapons = WEAPON_CATALOG.filter((w) => (profile.weaponInventory[w.id] ?? 0) >= 1).length;
    backpackCountEl.textContent = `${ownedWeapons}/${WEAPON_CATALOG.length}`;
    backpackDotEl.classList.toggle('hidden', !canForgeOrUpgradeAnyWeapon(profile));

    const codexProgress = getCodexProgress(profile);
    codexCountEl.textContent = `${codexProgress.heroesDiscovered}/${codexProgress.heroesTotal}`;
  }

  function renderSettlement(settlement: MatchSettlement | null): void {
    if (!settlement) {
      settlementEl.classList.add('hidden');
      return;
    }

    settlementGoldEl.textContent = `+${settlement.goldEarned}`;
    if (settlement.relicGoldBonus && settlement.relicGoldBonus > 0) {
      settlementGoldBonusEl.textContent = `(含摸金+${settlement.relicGoldBonus})`;
      settlementGoldBonusEl.classList.remove('hidden');
    } else {
      settlementGoldBonusEl.classList.add('hidden');
    }
    settlementMeritEl.textContent = `+${settlement.meritEarned}`;
    settlementRankUpEl.classList.toggle('hidden', !settlement.rankUp);

    if (settlement.lootDrop) {
      const ld = settlement.lootDrop;
      settlementLootTextEl.textContent =
        ld.kind === 'new'
          ? `战利品：获得【${ld.weaponName}】Lv.${ld.newLevel}`
          : `战利品：【${ld.weaponName}】晋升至 Lv.${ld.newLevel}`;
      settlementLootEl.classList.remove('hidden');
    } else {
      settlementLootEl.classList.add('hidden');
    }

    const rp = getRankProgress(settlement.profile.merit);
    settlementRankBadgeEl.textContent = rp.current.title;
    settlementRankBadgeEl.style.background = rp.current.sealColor;
    settlementRankFillEl.style.width = `${Math.max(0, Math.min(100, rp.ratio * 100)).toFixed(1)}%`;
    settlementRankTextEl.textContent = rp.next
      ? `${rp.meritInTier}/${rp.meritNeeded} → ${rp.next.title}`
      : '已达武圣巅峰';

    settlementEl.classList.remove('hidden');
  }

  return {
    show() {
      lobbyEl.classList.remove('hidden');
    },
    hide() {
      lobbyEl.classList.add('hidden');
    },
    isVisible() {
      return !lobbyEl.classList.contains('hidden');
    },
    isGuideOpen() {
      return guideOpen;
    },
    openGuide,
    closeGuide,
    showGuideNotice,
    sync,
    renderSettlement,
  };
}
