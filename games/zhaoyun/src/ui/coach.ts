import type { CoachStepDef } from '../meta/index';

export interface CoachCallbacks {
  onDismiss: () => void;
}

export interface CoachController {
  render(step: CoachStepDef | null, visible: boolean): void;
  setTop(topPx: number): void;
}

export function createCoachController(callbacks: CoachCallbacks): CoachController {
  const bannerEl = document.getElementById('coach-banner') as HTMLElement;
  const stepEl = document.getElementById('coach-step-badge') as HTMLElement;
  const titleEl = document.getElementById('coach-title') as HTMLElement;
  const bodyEl = document.getElementById('coach-body') as HTMLElement;
  const dismissBtn = document.getElementById('coach-dismiss-btn') as HTMLButtonElement;
  const recruitBtn = document.getElementById('recruit-btn') as HTMLButtonElement;

  let lastKey = '';
  let lastRecruitPulse = false;

  dismissBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    callbacks.onDismiss();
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
    bannerEl.style.top = `${Math.round(topPx)}px`;
  }

  return {
    render,
    setTop,
  };
}
