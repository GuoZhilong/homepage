import { ALL_MAPS, type MapDef } from '../core/maps';
import {
  getRankProgress,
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
  onOpenRecipes: () => void;
  onOpenGuide: () => void;
  onCloseGuide: () => void;
}

export interface LobbyController {
  show(): void;
  hide(): void;
  isVisible(): boolean;
  isGuideOpen(): boolean;
  openGuide(): void;
  closeGuide(): void;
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
  const playBtn = document.getElementById('lobby-play-btn') as HTMLButtonElement;
  const guideBtn = document.getElementById('lobby-guide-btn') as HTMLButtonElement;
  const recipesBtn = document.getElementById('lobby-recipes-btn') as HTMLButtonElement;

  const guideModalEl = document.getElementById('guide-modal') as HTMLElement;
  const guideCloseBtn = document.getElementById('guide-close-btn') as HTMLButtonElement;
  const guideOkBtn = document.getElementById('guide-ok-btn') as HTMLButtonElement;

  const settlementEl = document.getElementById('modal-settlement') as HTMLElement;
  const settlementRankUpEl = document.getElementById('settlement-rankup') as HTMLElement;
  const settlementGoldEl = document.getElementById('settlement-gold') as HTMLElement;
  const settlementMeritEl = document.getElementById('settlement-merit') as HTMLElement;
  const settlementRankBadgeEl = document.getElementById('settlement-rank-badge') as HTMLElement;
  const settlementRankFillEl = document.getElementById('settlement-rank-fill') as HTMLElement;
  const settlementRankTextEl = document.getElementById('settlement-rank-text') as HTMLElement;

  let guideOpen = false;

  function openGuide(): void {
    guideOpen = true;
    guideModalEl.classList.remove('hidden');
  }

  function closeGuide(): void {
    if (!guideOpen) return;
    guideOpen = false;
    guideModalEl.classList.add('hidden');
    callbacks.onCloseGuide();
  }

  playBtn.addEventListener('click', () => {
    callbacks.onStartBattle();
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
  }

  function renderSettlement(settlement: MatchSettlement | null): void {
    if (!settlement) {
      settlementEl.classList.add('hidden');
      return;
    }

    settlementGoldEl.textContent = `+${settlement.goldEarned}`;
    settlementMeritEl.textContent = `+${settlement.meritEarned}`;
    settlementRankUpEl.classList.toggle('hidden', !settlement.rankUp);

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
    sync,
    renderSettlement,
  };
}
