import {
  MAX_EQUIPPED_RELICS,
  RELIC_CATALOG,
  type PlayerProfile,
  type RelicDef,
  type RelicId,
} from '../meta/index';

const RARITY_LABEL: Record<RelicDef['rarity'], string> = {
  common: '凡品',
  rare: '珍品',
  epic: '绝品',
};

export interface MerchantCallbacks {
  onBuy: (relicId: RelicId) => void;
  onToggleEquip: (relicId: RelicId) => void;
  onClose: () => void;
}

export interface MerchantController {
  open(profile: PlayerProfile): void;
  close(): void;
  isOpen(): boolean;
  sync(profile: PlayerProfile): void;
  showNotice(text: string, isError?: boolean): void;
}

export function createMerchantController(callbacks: MerchantCallbacks): MerchantController {
  const modalEl = document.getElementById('merchant-modal') as HTMLElement;
  const closeBtn = document.getElementById('merchant-close-btn') as HTMLButtonElement;
  const goldEl = document.getElementById('merchant-gold') as HTMLElement;
  const slotsCountEl = document.getElementById('merchant-slots-count') as HTMLElement;
  const toastEl = document.getElementById('merchant-toast') as HTMLElement;
  const listEl = document.getElementById('merchant-list') as HTMLElement;

  let openState = false;
  let noticeTimer: number | null = null;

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
    }, 2100);
  }

  function sync(profile: PlayerProfile): void {
    goldEl.textContent = String(profile.gold);
    slotsCountEl.textContent = `已装备 ${profile.equippedRelics.length}/${MAX_EQUIPPED_RELICS}`;

    const ownedSet = new Set(profile.ownedRelics);
    const equippedSet = new Set(profile.equippedRelics);

    listEl.innerHTML = '';
    for (const relic of RELIC_CATALOG) {
      const owned = ownedSet.has(relic.id);
      const equipped = equippedSet.has(relic.id);
      const canAfford = profile.gold >= relic.price;

      const card = document.createElement('div');
      card.className = `merchant-card rarity-${relic.rarity}${equipped ? ' equipped' : ''}`;
      card.dataset.relicId = relic.id;

      // Left circular ink seal glyph
      const seal = document.createElement('div');
      seal.className = `merchant-seal rarity-${relic.rarity}`;
      seal.style.borderColor = relic.accent;
      seal.textContent = relic.glyph;

      // Middle info block
      const info = document.createElement('div');
      info.className = 'merchant-info';

      const head = document.createElement('div');
      head.className = 'merchant-info-head';

      const nameEl = document.createElement('span');
      nameEl.className = 'merchant-name';
      nameEl.textContent = relic.name;

      const rarityEl = document.createElement('span');
      rarityEl.className = `merchant-rarity rarity-${relic.rarity}`;
      rarityEl.textContent = RARITY_LABEL[relic.rarity];

      head.append(nameEl, rarityEl);

      const descEl = document.createElement('div');
      descEl.className = 'merchant-desc';
      descEl.textContent = relic.shortEffect;
      descEl.title = relic.detail;

      info.append(head, descEl);

      // Right action button
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'merchant-action-btn';

      if (!owned) {
        btn.textContent = `购买 ${relic.price}金`;
        btn.classList.add('buy');
        if (!canAfford) {
          btn.classList.add('insufficient');
        }
        btn.addEventListener('click', () => {
          callbacks.onBuy(relic.id);
        });
      } else if (equipped) {
        btn.textContent = '已装备';
        btn.classList.add('equipped');
        btn.addEventListener('click', () => {
          callbacks.onToggleEquip(relic.id);
        });
      } else {
        btn.textContent = '装备';
        btn.classList.add('equip');
        btn.addEventListener('click', () => {
          callbacks.onToggleEquip(relic.id);
        });
      }

      card.append(seal, info, btn);
      listEl.appendChild(card);
    }
  }

  function open(profile: PlayerProfile): void {
    openState = true;
    clearNotice();
    sync(profile);
    modalEl.classList.remove('hidden');
  }

  function close(): void {
    if (!openState) return;
    openState = false;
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
