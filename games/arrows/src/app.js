/**
 * Arrows Puzzle Escape — Main Application Controller
 * Connects core engine, procedural levels, localStorage, audio, canvas renderer, and HUD/modals.
 */

import {
  createGameState,
  attemptEscape,
  undoMove,
  reviveGame,
  updateElapsedTime,
  getHintDetail,
} from './engine.js';
import {
  BUILTIN_LEVELS,
  createLevel,
  getLevelConfig,
  getDailyLevelConfig,
  getEndlessLevelConfig,
} from './levels.js';
import {
  loadProgress,
  recordLevelClear,
  updateSettings,
} from './storage.js';
import { SoundManager } from './audio.js';
import { ArrowRenderer } from './renderer.js';

function formatTime(ms) {
  const totalSec = Math.max(0, Math.floor((ms || 0) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

class ArrowsApp {
  constructor() {
    this.progress = loadProgress();
    this.settings = { ...this.progress.settings };

    this.sound = new SoundManager(this.settings.sound);
    this.state = null;
    this.currentConfig = null;
    this.endlessStage = 1;

    this.toastTimer = null;
    this.modalOpen = null;
    this.lastTickAt = performance.now();
    this.timerInterval = null;
    this.pendingModalTimeout = null;

    // Pointer / gesture state
    this.activePointers = new Map();
    this.dragStart = null;
    this.isDragging = false;
    this.didPinch = false;
    this.didLongPress = false;
    this.longPressTimer = null;
    this.lastPinchDist = 0;
    this.lastPinchMid = null;

    this._cacheDom();
    this.renderer = new ArrowRenderer(this.dom.canvas, {
      theme: this.settings.theme,
      guidelines: this.settings.guidelines,
      onZoomChange: (pct) => this._syncZoomSlider(pct),
    });

    this._applyTheme(this.settings.theme, false);
    this._applyGuidelines(this.settings.guidelines, false);
    this._syncSettingsSwitches();
    this._bindEvents();

    // Start renderer loop & timer
    this.renderer.start();
    this._startTimerLoop();

    // Determine initial level (supports ?level=N query param)
    const initialLevel = this._resolveInitialLevel();
    this.loadCampaignLevel(initialLevel);

    // Expose safe debug/inspection hook on window
    window.__ARROWS_APP__ = this;
  }

  _cacheDom() {
    const $ = (id) => document.getElementById(id);
    this.dom = {
      canvas: $('gameCanvas'),
      btnSettings: $('btnSettings'),
      btnTheme: $('btnTheme'),
      iconMoon: $('iconMoon'),
      iconSun: $('iconSun'),
      btnLevels: $('btnLevels'),
      levelTitleText: $('levelTitleText'),
      heartsRow: $('heartsRow'),
      heartItems: Array.from(document.querySelectorAll('#heartsRow .heart-item')),
      timerText: $('timerText'),
      progressChip: $('progressChip'),
      boardToast: $('boardToast'),
      btnUndo: $('btnUndo'),
      btnQuickRestart: $('btnQuickRestart'),
      btnHint: $('btnHint'),
      btnGuidelines: $('btnGuidelines'),
      btnZoomOut: $('btnZoomOut'),
      btnZoomIn: $('btnZoomIn'),
      btnZoomReset: $('btnZoomReset'),
      zoomSlider: $('zoomSlider'),

      // Modals
      modalLevels: $('modalLevels'),
      levelGrid: $('levelGrid'),
      btnDailyChallenge: $('btnDailyChallenge'),

      modalWin: $('modalWin'),
      winStars: $('winStars'),
      winSubtitle: $('winSubtitle'),
      winTime: $('winTime'),
      winMistakes: $('winMistakes'),
      winArrows: $('winArrows'),
      btnWinReplay: $('btnWinReplay'),
      btnWinNext: $('btnWinNext'),
      btnWinLevels: $('btnWinLevels'),

      modalFail: $('modalFail'),
      failSubtitle: $('failSubtitle'),
      failProgress: $('failProgress'),
      failTime: $('failTime'),
      failHints: $('failHints'),
      btnFailRestart: $('btnFailRestart'),
      btnFailRevive: $('btnFailRevive'),
      btnFailLevels: $('btnFailLevels'),

      modalSettings: $('modalSettings'),
      toggleSound: $('toggleSound'),
      toggleHaptics: $('toggleHaptics'),
      toggleDarkTheme: $('toggleDarkTheme'),
      btnSettingsLevels: $('btnSettingsLevels'),
      btnSettingsRestart: $('btnSettingsRestart'),
    };
  }

  _resolveInitialLevel() {
    try {
      const params = new URLSearchParams(window.location.search);
      const q = Number(params.get('level'));
      if (Number.isInteger(q) && q >= 1 && q <= BUILTIN_LEVELS.length) {
        return q;
      }
    } catch {
      // Ignore URL parse errors
    }
    const next = (this.progress.maxClearedLevel || 0) + 1;
    return Math.min(Math.max(1, next), BUILTIN_LEVELS.length);
  }

  _haptic(pattern) {
    if (!this.settings.haptics) return;
    try {
      if (navigator.vibrate) {
        navigator.vibrate(pattern);
      }
    } catch {
      // Ignore unsupported vibrate
    }
  }

  _showToast(message, variant = '', duration = 1700) {
    const el = this.dom.boardToast;
    el.textContent = message;
    el.className = 'board-toast visible' + (variant ? ` ${variant}` : '');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      el.classList.remove('visible');
    }, duration);
  }

  /* =========================================================
     Level Loading
     ========================================================= */

  loadCampaignLevel(levelId) {
    const cfg = getLevelConfig(levelId) || getLevelConfig(1);
    this._startLevelFromConfig(cfg);
  }

  loadDailyChallenge() {
    const cfg = getDailyLevelConfig(new Date());
    this._startLevelFromConfig(cfg);
  }

  loadEndlessLevel(stage = 1) {
    this.endlessStage = Math.max(1, stage);
    const cfg = getEndlessLevelConfig(this.endlessStage);
    this._startLevelFromConfig(cfg);
  }

  restartCurrentLevel() {
    if (!this.currentConfig) return;
    // Keep same seed so replaying a level gives the exact same board
    this._startLevelFromConfig({ ...this.currentConfig });
  }

  _startLevelFromConfig(config) {
    if (this.pendingModalTimeout) {
      clearTimeout(this.pendingModalTimeout);
      this.pendingModalTimeout = null;
    }
    this.closeAllModals();

    this.currentConfig = config;
    const levelData = createLevel(config);
    this.state = createGameState(levelData);
    this.lastTickAt = performance.now();

    this._syncRendererBoard(true);
    this._updateTopHud();
    this._updateProgressHud();
    this._renderHearts(false);
    this.dom.timerText.textContent = '00:00';
  }

  _syncRendererBoard(resetView = false) {
    if (!this.state) return;
    const aliveArrows = this.state.arrows.filter((a) => a.alive);
    this.renderer.setBoardState(
      {
        rows: this.state.rows,
        cols: this.state.cols,
        arrows: aliveArrows,
      },
      resetView
    );
  }

  /* =========================================================
     HUD Updates
     ========================================================= */

  _updateTopHud() {
    if (!this.state) return;
    if (this.state.mode === 'campaign') {
      this.dom.levelTitleText.textContent = `关卡 ${this.state.levelId}`;
    } else if (this.state.mode === 'daily') {
      this.dom.levelTitleText.textContent = '每日挑战';
    } else {
      this.dom.levelTitleText.textContent = `无尽 #${this.endlessStage}`;
    }
  }

  _updateProgressHud() {
    if (!this.state) return;
    this.dom.progressChip.textContent = `${this.state.clearedCount} / ${this.state.totalCount}`;
    this.dom.btnUndo.disabled =
      this.state.status !== 'playing' || this.state.undoStack.length === 0;
  }

  _renderHearts(animateBreak = false, brokenIndex = -1) {
    if (!this.state) return;
    const hearts = this.state.hearts;
    this.dom.heartItems.forEach((el, idx) => {
      const alive = idx < hearts;
      el.classList.toggle('lost', !alive);
      el.classList.remove('breaking');
      if (animateBreak && idx === brokenIndex) {
        // Force reflow so animation replays cleanly
        void el.offsetWidth;
        el.classList.add('breaking');
      }
    });

    if (animateBreak) {
      const row = this.dom.heartsRow;
      row.classList.remove('shake');
      void row.offsetWidth;
      row.classList.add('shake');
    }
  }

  _syncZoomSlider(pct) {
    const val = Math.round(pct * 100);
    this.dom.zoomSlider.value = String(val);
    this.dom.zoomSlider.style.setProperty('--slider-pct', `${val}%`);
  }

  _applyTheme(theme, persist = true) {
    const normalized = theme === 'light' ? 'light' : 'dark';
    this.settings.theme = normalized;
    document.documentElement.setAttribute('data-theme', normalized);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', normalized === 'light' ? '#ffffff' : '#2b3141');
    }
    this.dom.iconMoon.style.display = normalized === 'dark' ? '' : 'none';
    this.dom.iconSun.style.display = normalized === 'light' ? '' : 'none';
    this.renderer.setTheme(normalized);
    this._syncSettingsSwitches();
    if (persist) {
      updateSettings({ theme: normalized });
    }
  }

  _applyGuidelines(enabled, persist = true) {
    const flag = Boolean(enabled);
    this.settings.guidelines = flag;
    this.dom.btnGuidelines.classList.toggle('active', flag);
    this.dom.btnGuidelines.setAttribute('aria-pressed', String(flag));
    this.renderer.setGuidelines(flag);
    if (persist) {
      updateSettings({ guidelines: flag });
    }
  }

  _syncSettingsSwitches() {
    this.dom.toggleSound.setAttribute('aria-checked', String(this.settings.sound));
    this.dom.toggleHaptics.setAttribute('aria-checked', String(this.settings.haptics));
    this.dom.toggleDarkTheme.setAttribute('aria-checked', String(this.settings.theme === 'dark'));
  }

  _startTimerLoop() {
    this.lastTickAt = performance.now();
    this.timerInterval = setInterval(() => {
      const now = performance.now();
      const dt = now - this.lastTickAt;
      this.lastTickAt = now;

      if (!this.state || this.state.status !== 'playing') return;
      if (this.modalOpen || document.hidden) return;

      updateElapsedTime(this.state, dt);
      this.dom.timerText.textContent = formatTime(this.state.elapsedMs);
    }, 250);
  }

  /* =========================================================
     Core Gameplay Actions
     ========================================================= */

  handleArrowClick(arrow) {
    if (!this.state || this.state.status !== 'playing' || !arrow) return;
    this.sound.unlock();

    const prevHearts = this.state.hearts;
    const res = attemptEscape(this.state, arrow.id, Date.now());

    if (res.reason === 'not_alive' || res.reason === 'game_not_active') {
      return;
    }

    if (res.ok) {
      // Trigger parallel snake-escape animation immediately
      this.renderer.triggerEscape(arrow);
      this._syncRendererBoard(false);
      this._updateProgressHud();

      this.sound.playEscape(res.rapidCombo || 1);
      this._haptic(10);

      if (res.rapidCombo >= 4 && res.remainingCount > 0) {
        this._showToast(`丝滑连击 ×${res.rapidCombo}`, 'toast-combo', 1100);
      }

      if (res.status === 'won') {
        this._onLevelWon(res.stars || 3);
      }
      return;
    }

    // Blocked or self-blocked
    this.renderer.triggerBlocked(arrow, {
      blockerCell: res.blockerCell,
      blockerArrowId: res.blockerArrowId,
      hitDistance: res.hitDistance,
    });
    this.sound.playBlocked();
    this._haptic([24, 30, 24]);

    const brokenIdx = prevHearts - 1;
    this._renderHearts(true, brokenIdx);

    if (res.reason === 'self_blocked') {
      this._showToast('被自身折线挡住了', 'toast-danger', 1400);
    } else if (res.hearts > 0) {
      this._showToast('前方路径有阻挡', 'toast-danger', 1200);
    }

    if (res.status === 'lost') {
      this._onLevelLost();
    }
  }

  _onLevelWon(stars) {
    this.progress = recordLevelClear(this.state.levelId, {
      timeMs: this.state.elapsedMs,
      mistakes: this.state.mistakes,
      stars,
    });

    this.pendingModalTimeout = setTimeout(() => {
      this.sound.playWin();
      this._haptic([18, 40, 28]);

      const starEls = this.dom.winStars.querySelectorAll('.star-icon');
      starEls.forEach((el, i) => {
        el.classList.remove('earned');
        if (i < stars) {
          void el.offsetWidth;
          el.classList.add('earned');
        }
      });

      this.dom.winTime.textContent = formatTime(this.state.elapsedMs);
      this.dom.winMistakes.textContent = String(this.state.mistakes);
      this.dom.winArrows.textContent = String(this.state.totalCount);

      const isPerfect = this.state.mistakes === 0 && (this.state.reviveCount || 0) === 0;
      const clearPhrase = isPerfect ? '完美逃脱！' : '顺利通关！';

      if (this.state.mode === 'campaign') {
        const hasNext = this.state.levelId < BUILTIN_LEVELS.length;
        this.dom.winSubtitle.textContent = hasNext
          ? `第 ${this.state.levelId} 关「${this.state.levelName}」${clearPhrase}`
          : `恭喜！你已通关全部 ${BUILTIN_LEVELS.length} 个主线关卡！`;
        this.dom.btnWinNext.textContent = hasNext ? '下一关' : '挑战无尽模式';
      } else if (this.state.mode === 'daily') {
        this.dom.winSubtitle.textContent = isPerfect
          ? '今日挑战零失误完美通关！'
          : '今日挑战已顺利通关，明天再来解锁新棋盘！';
        this.dom.btnWinNext.textContent = '无尽挑战';
      } else {
        this.dom.winSubtitle.textContent = `无尽模式 #${this.endlessStage} ${clearPhrase}`;
        this.dom.btnWinNext.textContent = `下一关 (#${this.endlessStage + 1})`;
      }

      this.openModal('modalWin');
    }, 360);
  }

  _onLevelLost() {
    this.pendingModalTimeout = setTimeout(() => {
      this.sound.playFail();
      this.dom.failProgress.textContent = `${this.state.clearedCount}/${this.state.totalCount}`;
      this.dom.failTime.textContent = formatTime(this.state.elapsedMs);
      this.dom.failHints.textContent = String(this.state.hintsUsed);
      this.openModal('modalFail');
    }, 480);
  }

  handleHint() {
    if (!this.state || this.state.status !== 'playing') return;
    this.sound.unlock();
    const detail = getHintDetail(this.state, { recordUsage: true });
    if (!detail) {
      this._showToast('当前没有可消除箭头', 'toast-danger', 1500);
      return;
    }
    this.renderer.setHint(detail.arrowId);
    this.sound.playHint();
    this._haptic(14);
    if (detail.unlocksCount > 0) {
      this._showToast(`已提示关键箭头（可解锁 ${detail.unlocksCount} 条）`, 'toast-combo', 2000);
    } else {
      this._showToast('已高亮可逃脱箭头', 'toast-combo', 1600);
    }
  }

  handleUndo() {
    if (!this.state || this.state.status !== 'playing') return;
    this.sound.unlock();
    const res = undoMove(this.state);
    if (!res.ok) return;
    this.renderer.setHint(null);
    this._syncRendererBoard(false);
    this._updateProgressHud();
    this.sound.playUndo();
    this._haptic(8);
  }

  /* =========================================================
     Modals
     ========================================================= */

  openModal(modalId) {
    this.closeAllModals();
    const el = this.dom[modalId];
    if (!el) return;
    if (modalId === 'modalLevels') {
      this._renderLevelGrid();
    }
    el.classList.add('open');
    this.modalOpen = modalId;
  }

  closeAllModals() {
    ['modalLevels', 'modalWin', 'modalFail', 'modalSettings'].forEach((id) => {
      if (this.dom[id]) {
        this.dom[id].classList.remove('open');
      }
    });
    this.modalOpen = null;
    this.lastTickAt = performance.now();
  }

  _renderLevelGrid() {
    this.progress = loadProgress();
    const frag = document.createDocumentFragment();
    const currentId = this.state?.mode === 'campaign' ? this.state.levelId : -1;

    for (const lvl of BUILTIN_LEVELS) {
      const stat = this.progress.levelStats[String(lvl.levelId)];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'level-card';
      if (stat?.cleared) btn.classList.add('cleared');
      if (lvl.levelId === currentId) btn.classList.add('current');

      const timeStr = stat?.bestTime != null ? formatTime(stat.bestTime) : `${lvl.rows}×${lvl.cols}`;
      btn.innerHTML = `
        <span class="level-card-num">第 ${lvl.levelId} 关</span>
        <span class="level-card-meta">${lvl.difficulty}</span>
        <span class="level-card-time">${timeStr}</span>
      `;
      btn.addEventListener('click', () => {
        this.sound.playClick();
        this.loadCampaignLevel(lvl.levelId);
      });
      frag.appendChild(btn);
    }

    this.dom.levelGrid.innerHTML = '';
    this.dom.levelGrid.appendChild(frag);
  }

  /* =========================================================
     Event Binding (HUD, Canvas Pointer/Wheel/Pinch, Keyboard)
     ========================================================= */

  _bindEvents() {
    // Top bar
    this.dom.btnSettings.addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('modalSettings');
    });

    this.dom.btnTheme.addEventListener('click', () => {
      this.sound.playClick();
      const next = this.settings.theme === 'dark' ? 'light' : 'dark';
      this._applyTheme(next, true);
    });

    this.dom.btnLevels.addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('modalLevels');
    });

    // Quick overlay buttons
    this.dom.btnUndo.addEventListener('click', () => this.handleUndo());
    this.dom.btnQuickRestart.addEventListener('click', () => {
      this.sound.playClick();
      this.restartCurrentLevel();
      this._showToast('已重置本关', '', 1100);
    });

    // Bottom bar
    this.dom.btnHint.addEventListener('click', () => this.handleHint());

    this.dom.btnGuidelines.addEventListener('click', () => {
      this.sound.playClick();
      this._applyGuidelines(!this.settings.guidelines, true);
    });

    this.dom.zoomSlider.addEventListener('input', (e) => {
      const pct = Number(e.target.value) / 100;
      this.renderer.setZoomProgress(pct);
    });

    this.dom.btnZoomOut.addEventListener('click', () => {
      this.sound.playClick();
      this.renderer.setZoom(this.renderer.zoom / 1.25);
    });

    this.dom.btnZoomIn.addEventListener('click', () => {
      this.sound.playClick();
      this.renderer.setZoom(this.renderer.zoom * 1.25);
    });

    this.dom.btnZoomReset.addEventListener('click', () => {
      this.sound.playClick();
      this.renderer.resetCamera(true);
    });

    // Modal close buttons & backdrop click (modalWin & modalFail are locked to prevent dead-board state)
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.playClick();
        this.closeAllModals();
        this._reopenTerminalModalIfNeeded();
      });
    });

    ['modalLevels', 'modalSettings'].forEach((id) => {
      this.dom[id].addEventListener('click', (e) => {
        if (e.target === this.dom[id]) {
          this.closeAllModals();
          this._reopenTerminalModalIfNeeded();
        }
      });
    });

    // Level select extras
    if (this.dom.btnDailyChallenge) {
      this.dom.btnDailyChallenge.addEventListener('click', () => {
        this.sound.playClick();
        this.loadDailyChallenge();
      });
    }

    document.querySelectorAll('[data-endless]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.playClick();
        const mode = btn.getAttribute('data-endless');
        const startStage = mode === 'master' ? 10 : mode === 'hard' ? 5 : 1;
        this.loadEndlessLevel(startStage);
      });
    });

    // Victory modal buttons
    this.dom.btnWinReplay.addEventListener('click', () => {
      this.sound.playClick();
      this.restartCurrentLevel();
    });

    this.dom.btnWinNext.addEventListener('click', () => {
      this.sound.playClick();
      if (this.state.mode === 'campaign' && this.state.levelId < BUILTIN_LEVELS.length) {
        this.loadCampaignLevel(this.state.levelId + 1);
      } else if (this.state.mode === 'endless') {
        this.loadEndlessLevel(this.endlessStage + 1);
      } else {
        this.loadEndlessLevel(1);
      }
    });

    if (this.dom.btnWinLevels) {
      this.dom.btnWinLevels.addEventListener('click', () => {
        this.sound.playClick();
        this.openModal('modalLevels');
      });
    }

    // Fail modal buttons
    this.dom.btnFailRestart.addEventListener('click', () => {
      this.sound.playClick();
      this.restartCurrentLevel();
    });

    this.dom.btnFailRevive.addEventListener('click', () => {
      this.sound.playClick();
      const res = reviveGame(this.state, 3);
      if (res.ok) {
        this.closeAllModals();
        this._renderHearts(false);
        this._updateProgressHud();
        this._showToast('已复活，继续挑战！', 'toast-combo', 1500);
      }
    });

    if (this.dom.btnFailLevels) {
      this.dom.btnFailLevels.addEventListener('click', () => {
        this.sound.playClick();
        this.openModal('modalLevels');
      });
    }

    // Settings modal controls
    this.dom.toggleSound.addEventListener('click', () => {
      const next = !this.settings.sound;
      this.settings.sound = next;
      this.sound.setEnabled(next);
      this._syncSettingsSwitches();
      updateSettings({ sound: next });
      if (next) this.sound.playClick();
    });

    this.dom.toggleHaptics.addEventListener('click', () => {
      const next = !this.settings.haptics;
      this.settings.haptics = next;
      this._syncSettingsSwitches();
      updateSettings({ haptics: next });
      this.sound.playClick();
      if (next) this._haptic(14);
    });

    this.dom.toggleDarkTheme.addEventListener('click', () => {
      this.sound.playClick();
      const next = this.settings.theme === 'dark' ? 'light' : 'dark';
      this._applyTheme(next, true);
    });

    this.dom.btnSettingsLevels.addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('modalLevels');
    });

    this.dom.btnSettingsRestart.addEventListener('click', () => {
      this.sound.playClick();
      this.restartCurrentLevel();
    });

    // Canvas Pointer & Wheel Events
    this._bindCanvasGestures();

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.modalOpen) {
        if (this.modalOpen === 'modalLevels' || this.modalOpen === 'modalSettings') {
          this.closeAllModals();
          this._reopenTerminalModalIfNeeded();
        }
        return;
      }
      if (this.modalOpen) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        this.handleUndo();
      } else if (e.key.toLowerCase() === 'h') {
        this.handleHint();
      } else if (e.key.toLowerCase() === 'g') {
        this._applyGuidelines(!this.settings.guidelines, true);
      } else if (e.key.toLowerCase() === 'r') {
        this.renderer.resetCamera(true);
      }
    });
  }

  _reopenTerminalModalIfNeeded() {
    if (!this.state) return;
    if (this.state.status === 'won') {
      this.openModal('modalWin');
    } else if (this.state.status === 'lost') {
      this.openModal('modalFail');
    }
  }

  _clearLongPress() {
    if (this.longPressTimer) {
      clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  _bindCanvasGestures() {
    const canvas = this.dom.canvas;
    const DRAG_THRESHOLD = 7;

    const getLocalPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      this.sound.unlock();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure
      }

      const pos = getLocalPos(e);
      this.activePointers.set(e.pointerId, {
        x: pos.x,
        y: pos.y,
        startX: pos.x,
        startY: pos.y,
      });

      if (this.activePointers.size === 1) {
        this.dragStart = { x: pos.x, y: pos.y };
        this.isDragging = false;
        this.didPinch = false;
        this.didLongPress = false;
        this._clearLongPress();

        // Long-press (>= 280ms) previews arrow sightline without spending hearts
        if (this.state?.status === 'playing' && !this.modalOpen) {
          this.longPressTimer = setTimeout(() => {
            this.longPressTimer = null;
            if (this.activePointers.size === 1 && !this.isDragging && !this.didPinch) {
              const hit = this.renderer.hitTest(pos.x, pos.y);
              if (hit) {
                this.didLongPress = true;
                this.renderer.setInspectedArrow(hit.id);
                this._haptic(10);
              }
            }
          }, 280);
        }
      } else if (this.activePointers.size === 2) {
        this._clearLongPress();
        this.renderer.setInspectedArrow(null);
        // Initialize pinch-zoom baseline
        const pts = Array.from(this.activePointers.values());
        this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.lastPinchMid = {
          x: (pts[0].x + pts[1].x) / 2,
          y: (pts[0].y + pts[1].y) / 2,
        };
        this.didPinch = true;
        this.isDragging = true;
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      const pos = getLocalPos(e);

      // Hover state when no button pressed (desktop mouse)
      if (!this.activePointers.has(e.pointerId)) {
        if (e.pointerType === 'mouse' && !this.modalOpen && this.state?.status === 'playing') {
          const hit = this.renderer.hitTest(pos.x, pos.y);
          this.renderer.setHoveredArrow(hit ? hit.id : null);
          canvas.classList.toggle('hovering-arrow', Boolean(hit));
        }
        return;
      }

      const prev = this.activePointers.get(e.pointerId);
      const dx = pos.x - prev.x;
      const dy = pos.y - prev.y;
      prev.x = pos.x;
      prev.y = pos.y;

      if (this.activePointers.size >= 2) {
        this._clearLongPress();
        const pts = Array.from(this.activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mid = {
          x: (pts[0].x + pts[1].x) / 2,
          y: (pts[0].y + pts[1].y) / 2,
        };

        if (this.lastPinchDist > 10 && dist > 10) {
          const scale = dist / this.lastPinchDist;
          this.renderer.setZoom(this.renderer.zoom * scale, mid.x, mid.y);
        }
        if (this.lastPinchMid) {
          this.renderer.panBy(mid.x - this.lastPinchMid.x, mid.y - this.lastPinchMid.y);
        }
        this.lastPinchDist = dist;
        this.lastPinchMid = mid;
        this.didPinch = true;
        return;
      }

      // Single pointer drag check
      if (!this.didPinch) {
        const totalMove = Math.hypot(pos.x - prev.startX, pos.y - prev.startY);
        if (this.didLongPress) {
          // While long-pressing, allow sliding finger over arrows to inspect their sightlines live
          const hit = this.renderer.hitTest(pos.x, pos.y);
          this.renderer.setInspectedArrow(hit ? hit.id : null);
          return;
        }
        if (!this.isDragging && totalMove >= DRAG_THRESHOLD) {
          this._clearLongPress();
          this.isDragging = true;
          canvas.classList.add('dragging');
          this.renderer.setHoveredArrow(null);
        }
        if (this.isDragging) {
          this.renderer.panBy(dx, dy);
        }
      }
    });

    const handlePointerEnd = (e, isCancel = false) => {
      this._clearLongPress();
      const ptr = this.activePointers.get(e.pointerId);
      const wasSingle = this.activePointers.size === 1;
      const shouldTap =
        !isCancel && wasSingle && !this.isDragging && !this.didPinch && !this.didLongPress && ptr;

      this.activePointers.delete(e.pointerId);

      if (this.activePointers.size < 2) {
        this.lastPinchDist = 0;
        this.lastPinchMid = null;
      }

      if (this.activePointers.size === 0) {
        canvas.classList.remove('dragging');
        if (this.didLongPress) {
          this.renderer.setInspectedArrow(null);
        } else if (shouldTap && this.state?.status === 'playing' && !this.modalOpen) {
          const pos = getLocalPos(e);
          const hit = this.renderer.hitTest(pos.x, pos.y);
          if (hit) {
            this.handleArrowClick(hit);
          }
        }
        this.isDragging = false;
        this.didPinch = false;
        this.didLongPress = false;
      }
    };

    canvas.addEventListener('pointerup', (e) => handlePointerEnd(e, false));
    canvas.addEventListener('pointercancel', (e) => handlePointerEnd(e, true));
    canvas.addEventListener('pointerleave', () => {
      if (this.activePointers.size === 0) {
        this.renderer.setHoveredArrow(null);
        canvas.classList.remove('hovering-arrow');
      }
    });

    // Smooth cursor-anchored mouse wheel zoom
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const pos = getLocalPos(e);
        const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
        this.renderer.setZoom(this.renderer.zoom * factor, pos.x, pos.y);
      },
      { passive: false }
    );
  }
}

// Boot on DOM ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => new ArrowsApp());
} else {
  new ArrowsApp();
}
