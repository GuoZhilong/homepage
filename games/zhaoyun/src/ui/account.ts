import {
  formatSyncTime,
  getRankProgress,
  type CloudAccountSnapshot,
  type PlayerProfile,
  type SyncStatus,
} from '../meta/index';

export type AccountAuthMode = 'login' | 'register';

export interface AccountCallbacks {
  onLogin: (name: string, pass: string) => Promise<{ ok: boolean; error?: string; notice?: string }>;
  onRegister: (name: string, pass: string) => Promise<{ ok: boolean; error?: string; notice?: string }>;
  onPushNow: () => Promise<{ ok: boolean; error?: string; notice?: string }>;
  onPullNow: () => Promise<{ ok: boolean; error?: string; notice?: string }>;
  onLogout: () => Promise<void>;
  onClose: () => void;
}

export interface AccountController {
  open(profile: PlayerProfile, snapshot: CloudAccountSnapshot, mode?: AccountAuthMode): void;
  close(): void;
  isOpen(): boolean;
  sync(profile: PlayerProfile, snapshot: CloudAccountSnapshot): void;
  showNotice(text: string, isError?: boolean): void;
}

const SYNC_BADGE_LABELS: Record<SyncStatus, string> = {
  guest: '未登录',
  syncing: '同步中…',
  synced: '云端已同步',
  offline: '离线待同步',
  error: '同步异常',
};

export function createAccountController(callbacks: AccountCallbacks): AccountController {
  const modalEl = document.getElementById('account-modal') as HTMLElement;
  const closeBtn = document.getElementById('account-close-btn') as HTMLButtonElement;
  const offlineBannerEl = document.getElementById('account-offline-banner') as HTMLElement;
  const toastEl = document.getElementById('account-toast') as HTMLElement;

  const guestViewEl = document.getElementById('account-guest-view') as HTMLElement;
  const tabLoginBtn = document.getElementById('account-tab-login') as HTMLButtonElement;
  const tabRegisterBtn = document.getElementById('account-tab-register') as HTMLButtonElement;
  const formEl = document.getElementById('account-form') as HTMLFormElement;
  const nameInput = document.getElementById('account-name-input') as HTMLInputElement;
  const passInput = document.getElementById('account-pass-input') as HTMLInputElement;
  const pass2FieldEl = document.getElementById('account-pass2-field') as HTMLElement;
  const pass2Input = document.getElementById('account-pass2-input') as HTMLInputElement;
  const formErrorEl = document.getElementById('account-form-error') as HTMLElement;
  const submitBtn = document.getElementById('account-submit-btn') as HTMLButtonElement;

  const profileViewEl = document.getElementById('account-profile-view') as HTMLElement;
  const nameSealEl = document.getElementById('account-name-seal') as HTMLElement;
  const displayNameEl = document.getElementById('account-display-name') as HTMLElement;
  const syncBadgeEl = document.getElementById('account-sync-badge') as HTMLElement;
  const statRankEl = document.getElementById('account-stat-rank') as HTMLElement;
  const statStagesEl = document.getElementById('account-stat-stages') as HTMLElement;
  const statResEl = document.getElementById('account-stat-res') as HTMLElement;
  const statGearEl = document.getElementById('account-stat-gear') as HTMLElement;
  const lastSyncEl = document.getElementById('account-last-sync') as HTMLElement;
  const pushBtn = document.getElementById('account-push-btn') as HTMLButtonElement;
  const pullBtn = document.getElementById('account-pull-btn') as HTMLButtonElement;
  const logoutBtn = document.getElementById('account-logout-btn') as HTMLButtonElement;

  let openState = false;
  let authMode: AccountAuthMode = 'login';
  let busy = false;
  let latestOnline = true;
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
    }, 2800);
  }

  function setFormError(text: string | null): void {
    if (!text) {
      formErrorEl.textContent = '';
      formErrorEl.classList.add('hidden');
    } else {
      formErrorEl.textContent = text;
      formErrorEl.classList.remove('hidden');
    }
  }

  function updateSubmitButtonState(): void {
    const isReg = authMode === 'register';
    if (busy) {
      submitBtn.disabled = true;
      submitBtn.textContent = isReg ? '注册中…' : '登录中…';
    } else if (!latestOnline) {
      submitBtn.disabled = true;
      submitBtn.textContent = isReg ? '离线无法注册' : '离线无法登录';
    } else {
      submitBtn.disabled = false;
      submitBtn.textContent = isReg ? '注册并云端存档' : '登录并同步存档';
    }
  }

  function setAuthMode(mode: AccountAuthMode): void {
    authMode = mode;
    const isReg = mode === 'register';
    tabLoginBtn.classList.toggle('active', !isReg);
    tabLoginBtn.setAttribute('aria-selected', String(!isReg));
    tabRegisterBtn.classList.toggle('active', isReg);
    tabRegisterBtn.setAttribute('aria-selected', String(isReg));
    pass2FieldEl.classList.toggle('hidden', !isReg);
    passInput.setAttribute('autocomplete', isReg ? 'new-password' : 'current-password');
    if (!isReg) pass2Input.value = '';
    setFormError(null);
    updateSubmitButtonState();
  }

  function setProfileActionsBusy(isBusy: boolean, label?: 'push' | 'pull' | 'logout'): void {
    busy = isBusy;
    pushBtn.disabled = isBusy || !latestOnline;
    pullBtn.disabled = isBusy || !latestOnline;
    logoutBtn.disabled = isBusy;
    pushBtn.textContent = isBusy && label === 'push' ? '同步中…' : '立即云端同步';
    pullBtn.textContent = isBusy && label === 'pull' ? '拉取中…' : '拉取云端进度';
    logoutBtn.textContent = isBusy && label === 'logout' ? '退出中…' : '退出登录';
    updateSubmitButtonState();
  }

  function sync(profile: PlayerProfile, snapshot: CloudAccountSnapshot): void {
    latestOnline = snapshot.online;
    offlineBannerEl.classList.toggle('hidden', snapshot.online);

    const session = snapshot.session;
    if (!session) {
      guestViewEl.classList.remove('hidden');
      profileViewEl.classList.add('hidden');
      updateSubmitButtonState();
      return;
    }

    guestViewEl.classList.add('hidden');
    profileViewEl.classList.remove('hidden');

    const trimmed = session.name.trim();
    const firstGlyph = Array.from(trimmed)[0] ?? '将';
    nameSealEl.textContent = firstGlyph;
    displayNameEl.textContent = trimmed;

    syncBadgeEl.textContent = SYNC_BADGE_LABELS[snapshot.status];
    syncBadgeEl.className = `account-sync-badge status-${snapshot.status}`;

    const rp = getRankProgress(profile.merit);
    statRankEl.textContent = rp.current.title;
    statStagesEl.textContent =
      profile.highestClearedStage > 0 ? `已破第 ${profile.highestClearedStage} 关` : '尚未破关';
    statResEl.textContent = `${profile.gold}金 · ${profile.iron}铁`;

    const weaponCount = Object.values(profile.weaponInventory).filter((lv) => lv >= 1).length;
    statGearEl.textContent = `${profile.ownedRelics.length}宝 · ${weaponCount}兵`;

    const syncLabel = formatSyncTime(snapshot.lastSyncedAt);
    lastSyncEl.textContent = `上次云同步：${syncLabel}`;

    if (!busy) {
      pushBtn.disabled = !snapshot.online;
      pullBtn.disabled = !snapshot.online;
    }
  }

  function open(
    profile: PlayerProfile,
    snapshot: CloudAccountSnapshot,
    mode: AccountAuthMode = 'login',
  ): void {
    openState = true;
    clearNotice();
    setFormError(null);
    setAuthMode(mode);
    passInput.value = '';
    pass2Input.value = '';
    sync(profile, snapshot);
    if (snapshot.message && !snapshot.session) {
      showNotice(snapshot.message, true);
    }
    modalEl.classList.remove('hidden');
    if (!snapshot.session && snapshot.online) {
      window.setTimeout(() => {
        if (openState && !nameInput.value) {
          nameInput.focus();
        }
      }, 40);
    }
  }

  function close(): void {
    if (!openState) return;
    openState = false;
    clearNotice();
    setFormError(null);
    modalEl.classList.add('hidden');
    callbacks.onClose();
  }

  tabLoginBtn.addEventListener('click', () => {
    if (busy) return;
    setAuthMode('login');
  });

  tabRegisterBtn.addEventListener('click', () => {
    if (busy) return;
    setAuthMode('register');
  });

  formEl.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (busy) return;
    setFormError(null);

    if (!latestOnline) {
      setFormError('当前为离线本地模式，通过网站访问即可登录云同步。');
      return;
    }

    const name = nameInput.value.trim();
    const pass = passInput.value;
    const pass2 = pass2Input.value;

    if (!name || name.length > 12) {
      setFormError('昵称需为 1–12 个字');
      nameInput.focus();
      return;
    }
    if (pass.length < 4 || pass.length > 32) {
      setFormError('密码需为 4–32 位');
      passInput.focus();
      return;
    }
    if (authMode === 'register' && pass !== pass2) {
      setFormError('两次输入的密码不一致');
      pass2Input.focus();
      return;
    }

    busy = true;
    updateSubmitButtonState();
    try {
      const res =
        authMode === 'register'
          ? await callbacks.onRegister(name, pass)
          : await callbacks.onLogin(name, pass);
      if (!res.ok) {
        setFormError(res.error ?? '操作失败，请稍后重试');
      } else {
        passInput.value = '';
        pass2Input.value = '';
        if (res.notice) {
          showNotice(res.notice, false);
        }
      }
    } finally {
      busy = false;
      updateSubmitButtonState();
    }
  });

  pushBtn.addEventListener('click', async () => {
    if (busy || !latestOnline) return;
    setProfileActionsBusy(true, 'push');
    try {
      const res = await callbacks.onPushNow();
      if (res.ok) {
        showNotice(res.notice ?? '进度已同步至云端！', false);
      } else {
        showNotice(res.error ?? '云端同步失败，请稍后重试', true);
      }
    } finally {
      setProfileActionsBusy(false);
    }
  });

  pullBtn.addEventListener('click', async () => {
    if (busy || !latestOnline) return;
    setProfileActionsBusy(true, 'pull');
    try {
      const res = await callbacks.onPullNow();
      if (res.ok) {
        showNotice(res.notice ?? '已从云端拉取最新进度！', false);
      } else {
        showNotice(res.error ?? '拉取云端进度失败', true);
      }
    } finally {
      setProfileActionsBusy(false);
    }
  });

  logoutBtn.addEventListener('click', async () => {
    if (busy) return;
    setProfileActionsBusy(true, 'logout');
    try {
      await callbacks.onLogout();
      showNotice('已退出账号，本机存档仍完整保留', false);
    } finally {
      setProfileActionsBusy(false);
    }
  });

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
