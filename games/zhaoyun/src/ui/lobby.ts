import {
  canAffordAnyUnownedRelic,
  canForgeOrUpgradeAnyWeapon,
  getMaxUnlockedStage,
  getMetaUnlocks,
  getRankProgress,
  getRelicById,
  getStageDef,
  hasUnseenUnlock,
  type CloudAccountSnapshot,
  type MatchSettlement,
  type PlayerProfile,
  type StageDef,
} from '../meta/index';

export interface LobbyCallbacks {
  onSelectStage: (stage: number) => void;
  onStartBattle: () => void;
  onOpenMerchant: () => void;
  onOpenBackpack: () => void;
  onOpenRecipes: () => void;
  onOpenGuide: () => void;
  onCloseGuide: () => void;
  onReplayCoach: () => void;
  onOpenAccount: () => void;
}

export interface LobbyController {
  show(): void;
  hide(): void;
  isVisible(): boolean;
  isGuideOpen(): boolean;
  openGuide(): void;
  closeGuide(): void;
  showGuideNotice(text: string): void;
  showCloudNotice(text: string, isError?: boolean): void;
  sync(profile: PlayerProfile): void;
  syncAccount(snapshot: CloudAccountSnapshot): void;
  renderSettlement(settlement: MatchSettlement | null): void;
}

function getRivalTempoLabel(stageDef: StageDef): string {
  if (stageDef.aiThinkInterval >= 2.1) return '缓步试阵';
  if (stageDef.aiThinkInterval >= 1.6) return '稳步压进';
  if (stageDef.aiThinkInterval >= 1.25) return '步步紧逼';
  if (stageDef.aiThinkInterval >= 1.0) return '铁骑突进';
  if (stageDef.aiThinkInterval >= 0.85) return '猛攻破阵';
  return '无双疾袭';
}

export function createLobbyController(callbacks: LobbyCallbacks): LobbyController {
  const lobbyEl = document.getElementById('lobby-screen') as HTMLElement;
  const rankTitleEl = document.getElementById('lobby-rank-title') as HTMLElement;
  const rankSealEl = document.getElementById('lobby-rank-seal') as HTMLElement;
  const goldEl = document.getElementById('lobby-gold') as HTMLElement;
  const ironEl = document.getElementById('lobby-iron') as HTMLElement;
  const accountBtn = document.getElementById('lobby-account-btn') as HTMLButtonElement;
  const accountDotEl = document.getElementById('lobby-account-dot') as HTMLElement;
  const accountLabelEl = document.getElementById('lobby-account-label') as HTMLElement;
  const cloudToastEl = document.getElementById('lobby-cloud-toast') as HTMLElement;

  const stagePrevBtn = document.getElementById('lobby-stage-prev') as HTMLButtonElement;
  const stageNextBtn = document.getElementById('lobby-stage-next') as HTMLButtonElement;
  const stageTitleEl = document.getElementById('lobby-stage-title') as HTMLElement;
  const stageDiffEl = document.getElementById('lobby-stage-diff') as HTMLElement;
  const stageClearedEl = document.getElementById('lobby-stage-cleared') as HTMLElement;
  const stageRivalEl = document.getElementById('lobby-stage-rival') as HTMLElement;
  const stageRivalTagEl = document.getElementById('lobby-stage-rival-tag') as HTMLElement;
  const stageDropsEl = document.getElementById('lobby-stage-drops') as HTMLElement;
  const stageUnlockRowEl = document.getElementById('lobby-stage-unlock-row') as HTMLElement;
  const stageUnlockTextEl = document.getElementById('lobby-stage-unlock-text') as HTMLElement;

  const relicInlineBtn = document.getElementById('lobby-relic-inline') as HTMLButtonElement;
  const relicInlineChipsEl = document.getElementById('lobby-relic-inline-chips') as HTMLElement;

  const playBtn = document.getElementById('lobby-play-btn') as HTMLButtonElement;
  const playTitleEl = document.getElementById('lobby-play-title') as HTMLElement;

  const merchantBtn = document.getElementById('lobby-merchant-btn') as HTMLButtonElement;
  const merchantNewEl = document.getElementById('lobby-merchant-new') as HTMLElement;
  const merchantDotEl = document.getElementById('lobby-merchant-dot') as HTMLElement;

  const backpackBtn = document.getElementById('lobby-backpack-btn') as HTMLButtonElement;
  const backpackNewEl = document.getElementById('lobby-backpack-new') as HTMLElement;
  const backpackDotEl = document.getElementById('lobby-backpack-dot') as HTMLElement;

  const recipesBtn = document.getElementById('lobby-recipes-btn') as HTMLButtonElement;
  const codexNewEl = document.getElementById('lobby-codex-new') as HTMLElement;

  const guideBtn = document.getElementById('lobby-guide-btn') as HTMLButtonElement;
  const guideModalEl = document.getElementById('guide-modal') as HTMLElement;
  const guideCloseBtn = document.getElementById('guide-close-btn') as HTMLButtonElement;
  const guideOkBtn = document.getElementById('guide-ok-btn') as HTMLButtonElement;
  const guideReplayCoachBtn = document.getElementById('guide-replay-coach-btn') as HTMLButtonElement;
  const guideToastEl = document.getElementById('guide-toast') as HTMLElement;
  const guideCardTacticsEl = document.getElementById('guide-card-tactics') as HTMLElement;
  const guideCardProgEl = document.getElementById('guide-card-progression') as HTMLElement;

  const settlementEl = document.getElementById('modal-settlement') as HTMLElement;
  const settlementRankUpEl = document.getElementById('settlement-rankup') as HTMLElement;
  const settlementGoldEl = document.getElementById('settlement-gold') as HTMLElement;
  const settlementGoldBonusEl = document.getElementById('settlement-gold-bonus') as HTMLElement;
  const settlementIronEl = document.getElementById('settlement-iron') as HTMLElement;
  const settlementIronBonusEl = document.getElementById('settlement-iron-bonus') as HTMLElement;
  const settlementMeritEl = document.getElementById('settlement-merit') as HTMLElement;
  const settlementLootEl = document.getElementById('settlement-loot') as HTMLElement;
  const settlementLootTextEl = document.getElementById('settlement-loot-text') as HTMLElement;
  const settlementUnlocksEl = document.getElementById('settlement-unlocks') as HTMLElement;
  const settlementUnlocksListEl = document.getElementById('settlement-unlocks-list') as HTMLElement;
  const settlementRankBadgeEl = document.getElementById('settlement-rank-badge') as HTMLElement;
  const settlementRankFillEl = document.getElementById('settlement-rank-fill') as HTMLElement;
  const settlementRankTextEl = document.getElementById('settlement-rank-text') as HTMLElement;

  let guideOpen = false;
  let guideToastTimer: number | null = null;
  let cloudToastTimer: number | null = null;
  let currentSelectedStage = 1;
  let currentMaxStage = 1;

  function showCloudNotice(text: string, isError = false): void {
    cloudToastEl.textContent = text;
    cloudToastEl.classList.toggle('is-error', isError);
    cloudToastEl.classList.remove('hidden');
    if (cloudToastTimer !== null) window.clearTimeout(cloudToastTimer);
    cloudToastTimer = window.setTimeout(() => {
      cloudToastEl.classList.add('hidden');
      cloudToastTimer = null;
    }, 3200);
  }

  function syncAccount(snapshot: CloudAccountSnapshot): void {
    const session = snapshot.session;
    if (!session) {
      accountBtn.classList.add('is-guest');
      accountBtn.classList.remove('is-logged-in');
      accountDotEl.className = 'account-sync-dot hidden';
      accountLabelEl.textContent = '登录存档';
      accountBtn.title = snapshot.online ? '登录或注册云端存档' : '离线模式（点击查看说明）';
      return;
    }

    accountBtn.classList.remove('is-guest');
    accountBtn.classList.add('is-logged-in');
    accountDotEl.className = `account-sync-dot status-${snapshot.status}`;
    accountLabelEl.textContent = session.name;
    const statusText =
      snapshot.status === 'synced'
        ? '云端已同步'
        : snapshot.status === 'syncing'
          ? '同步中…'
          : snapshot.status === 'offline'
            ? '离线待同步'
            : '同步异常';
    accountBtn.title = `${session.name} · ${statusText}`;
  }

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

  stagePrevBtn.addEventListener('click', () => {
    if (currentSelectedStage > 1) {
      callbacks.onSelectStage(currentSelectedStage - 1);
    }
  });

  stageNextBtn.addEventListener('click', () => {
    if (currentSelectedStage < currentMaxStage) {
      callbacks.onSelectStage(currentSelectedStage + 1);
    }
  });

  relicInlineBtn.addEventListener('click', () => {
    callbacks.onOpenMerchant();
  });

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

  accountBtn.addEventListener('click', () => {
    callbacks.onOpenAccount();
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

    goldEl.textContent = String(profile.gold);
    ironEl.textContent = String(profile.iron);

    const maxStage = getMaxUnlockedStage(profile);
    const activeStage = Math.max(1, Math.min(maxStage, profile.selectedStage));
    currentSelectedStage = activeStage;
    currentMaxStage = maxStage;

    const stageDef = getStageDef(activeStage);
    const isCleared = activeStage <= profile.highestClearedStage;
    const unlocks = getMetaUnlocks(profile);

    // Stage Card
    stageTitleEl.textContent = stageDef.title;
    stageDiffEl.textContent = stageDef.difficultyTag;
    stageDiffEl.dataset.stage = String(Math.min(6, activeStage));
    stageClearedEl.classList.toggle('hidden', !isCleared);

    const showNavArrows = maxStage > 1;
    stagePrevBtn.classList.toggle('hidden', !showNavArrows);
    stageNextBtn.classList.toggle('hidden', !showNavArrows);
    stagePrevBtn.disabled = activeStage <= 1;
    stageNextBtn.disabled = activeStage >= maxStage;

    stageRivalEl.textContent = stageDef.rivalName;
    stageRivalTagEl.textContent = `${stageDef.aiHearts}心 · ${getRivalTempoLabel(stageDef)}`;

    const ironDropTotal = isCleared
      ? stageDef.baseIronDrop
      : stageDef.baseIronDrop + stageDef.firstClearIronBonus;
    const dropParts = [`金币 ${stageDef.baseGoldDrop}+`, `精铁 +${ironDropTotal}`];
    if (stageDef.canDropWeapon) {
      dropParts.push('武器蓝图');
    }
    stageDropsEl.textContent = dropParts.join(' · ');

    if (!isCleared && stageDef.unlockPreviewText) {
      stageUnlockTextEl.textContent = stageDef.unlockPreviewText;
      stageUnlockRowEl.classList.remove('hidden');
    } else {
      stageUnlockRowEl.classList.add('hidden');
    }

    // Compact 1-line inline relic badge (ONLY when merchant unlocked AND at least 1 relic equipped)
    if (unlocks.merchant && profile.equippedRelics.length > 0) {
      relicInlineChipsEl.innerHTML = '';
      for (const relicId of profile.equippedRelics) {
        const relic = getRelicById(relicId);
        if (!relic) continue;
        const chip = document.createElement('span');
        chip.className = `inline-relic-seal rarity-${relic.rarity}`;
        chip.style.borderColor = relic.accent;
        chip.title = `${relic.name}：${relic.shortEffect}`;
        chip.textContent = relic.glyph;
        relicInlineChipsEl.appendChild(chip);
      }
      relicInlineBtn.classList.remove('hidden');
    } else {
      relicInlineBtn.classList.add('hidden');
    }

    // Primary CTA
    playTitleEl.textContent = isCleared
      ? `再战 · 第 ${activeStage} 关`
      : `出征 · 第 ${activeStage} 关`;

    // Bottom Dock: strictly hide ALL locked meta buttons!
    const merchantNew = unlocks.merchant && hasUnseenUnlock(profile, 'merchant');
    merchantBtn.classList.toggle('hidden', !unlocks.merchant);
    merchantNewEl.classList.toggle('hidden', !merchantNew);
    merchantDotEl.classList.toggle(
      'hidden',
      !unlocks.merchant || merchantNew || !canAffordAnyUnownedRelic(profile),
    );

    const backpackNew = unlocks.backpack && hasUnseenUnlock(profile, 'backpack');
    backpackBtn.classList.toggle('hidden', !unlocks.backpack);
    backpackNewEl.classList.toggle('hidden', !backpackNew);
    backpackDotEl.classList.toggle(
      'hidden',
      !unlocks.backpack || backpackNew || !canForgeOrUpgradeAnyWeapon(profile),
    );

    const codexNew = unlocks.codex && hasUnseenUnlock(profile, 'codex');
    recipesBtn.classList.toggle('hidden', !unlocks.codex);
    codexNewEl.classList.toggle('hidden', !codexNew);

    // Guide modal progressive clarity
    guideCardTacticsEl.classList.toggle('hidden', !unlocks.merchant);
    guideCardProgEl.classList.toggle('hidden', unlocks.merchant);
  }

  function renderSettlement(settlement: MatchSettlement | null): void {
    if (!settlement) {
      settlementEl.classList.add('hidden');
      return;
    }

    settlementGoldEl.textContent = `+${settlement.goldEarned}`;
    if (settlement.relicGoldBonus && settlement.relicGoldBonus > 0) {
      settlementGoldBonusEl.textContent = `(摸金+${settlement.relicGoldBonus})`;
      settlementGoldBonusEl.classList.remove('hidden');
    } else {
      settlementGoldBonusEl.classList.add('hidden');
    }

    settlementIronEl.textContent = `+${settlement.ironEarned}`;
    if (settlement.firstClearIronBonus > 0) {
      settlementIronBonusEl.textContent = `(首通+${settlement.firstClearIronBonus})`;
      settlementIronBonusEl.classList.remove('hidden');
    } else {
      settlementIronBonusEl.classList.add('hidden');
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

    if (settlement.newlyUnlocked.length > 0) {
      settlementUnlocksListEl.innerHTML = '';
      for (const u of settlement.newlyUnlocked) {
        const row = document.createElement('div');
        row.className = `settlement-unlock-item cat-${u.category}`;

        const label = document.createElement('span');
        label.className = 'settlement-unlock-label';
        label.textContent = u.label;

        const desc = document.createElement('span');
        desc.className = 'settlement-unlock-desc';
        desc.textContent = u.desc;

        row.append(label, desc);
        settlementUnlocksListEl.appendChild(row);
      }
      settlementUnlocksEl.classList.remove('hidden');
    } else {
      settlementUnlocksEl.classList.add('hidden');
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
    showCloudNotice,
    sync,
    syncAccount,
    renderSettlement,
  };
}
