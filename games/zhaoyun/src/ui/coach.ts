import type { CoachStepDef } from '../meta/index';

export interface CoachCallbacks {
  onDismiss: () => void;
}

export interface CoachController {
  render(step: CoachStepDef | null, visible: boolean): void;
  showStageIntro(text: string): void;
  clearStageIntro(): void;
  setIntroVisible(visible: boolean): void;
  setTop(topPx: number): void;
}

export function createCoachController(callbacks: CoachCallbacks): CoachController {
  const bannerEl = document.getElementById('coach-banner') as HTMLElement;
  const stepEl = document.getElementById('coach-step-badge') as HTMLElement;
  const titleEl = document.getElementById('coach-title') as HTMLElement;
  const bodyEl = document.getElementById('coach-body') as HTMLElement;
  const dismissBtn = document.getElementById('coach-dismiss-btn') as HTMLButtonElement;
  const recruitBtn = document.getElementById('recruit-btn') as HTMLButtonElement;

  const introBannerEl = document.getElementById('stage-intro-banner') as HTMLElement;
  const introTextEl = document.getElementById('stage-intro-text') as HTMLElement;
  const introCloseBtn = document.getElementById('stage-intro-close') as HTMLButtonElement;

  let lastKey = '';
  let lastRecruitPulse = false;
  let introActiveText: string | null = null;
  let introAllowed = true;
  let introTimer: number | null = null;

  function syncIntroBanner(): void {
    const show = introActiveText !== null && introAllowed;
    introBannerEl.classList.toggle('hidden', !show);
  }

  function clearStageIntro(): void {
    introActiveText = null;
    if (introTimer !== null) {
      window.clearTimeout(introTimer);
      introTimer = null;
    }
    syncIntroBanner();
  }

  function showStageIntro(text: string): void {
    introActiveText = text;
    introTextEl.textContent = text;
    if (introTimer !== null) window.clearTimeout(introTimer);
    introTimer = window.setTimeout(() => {
      clearStageIntro();
    }, 6200);
    syncIntroBanner();
  }

  function setIntroVisible(visible: boolean): void {
    if (introAllowed === visible) return;
    introAllowed = visible;
    syncIntroBanner();
  }

  dismissBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    callbacks.onDismiss();
  });

  introCloseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    clearStageIntro();
  });

  function render(step: CoachStepDef | null, visible: boolean): void {
    const shouldShow = visible && step !== null;
    const key = shouldShow ? `${step.id}:${step.stepNum}` : 'hidden';

    if (key !== lastKey) {
      lastKey = key;
      if (shouldShow && step) {
        stepEl.textContent = `${step.stepNum}/${step.totalSteps}`;
        titleEl.textContent = step.title;
        bodyEl.textContent = step.body;
        dismissBtn.textContent = step.stepNum >= step.totalSteps ? '知道了' : '跳过';
        bannerEl.dataset.stepId = step.id;
        bannerEl.classList.remove('hidden');
      } else {
        bannerEl.classList.add('hidden');
      }
    }

    const wantPulse = shouldShow && step?.highlightTarget === 'recruit';
    if (wantPulse !== lastRecruitPulse) {
      lastRecruitPulse = wantPulse;
      recruitBtn.classList.toggle('coach-pulse', wantPulse);
    }
  }

  function setTop(topPx: number): void {
    const px = `${Math.round(topPx)}px`;
    bannerEl.style.top = px;
    introBannerEl.style.top = px;
  }

  return {
    render,
    showStageIntro,
    clearStageIntro,
    setIntroVisible,
    setTop,
  };
}
