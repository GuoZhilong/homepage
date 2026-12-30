import { BOARD_COLS, BOARD_ROWS } from '../core/constants';
import { getMapById } from '../core/maps';
import type { GameState } from '../core/types';

export type CoachStepId = 'recruit' | 'deploy';

export interface CoachStepDef {
  id: CoachStepId;
  stepNum: number;
  totalSteps: number;
  title: string;
  body: string;
  highlightTarget: 'recruit' | 'board' | 'none';
}

export interface CoachProgress {
  dismissed: boolean;
  completedSteps: CoachStepId[];
}

export interface CoachSnapshot {
  recruitCount: number;
  boardUnitCount: number;
  hasUpgradedOrDug: boolean;
  heroesFused: number;
  wave: number;
}

/** 第 1 关精简 2 步非阻塞实战指引（随玩家真实操作自动推进，不打断操作） */
export const COACH_STEPS: readonly CoachStepDef[] = [
  {
    id: 'recruit',
    stepNum: 1,
    totalSteps: 2,
    title: '点「征兵」招兵买马',
    body: '点击下方「征兵」招募士兵、铁铲与武将单字（快捷键 空格）',
    highlightTarget: 'recruit',
  },
  {
    id: 'deploy',
    stepNum: 2,
    totalSteps: 2,
    title: '拖兵上白格作战',
    body: '把营帐里的兵拖到白色阵地作战（同级可合，铁铲开暗格，两字合名将）',
    highlightTarget: 'board',
  },
];

export function createCoachProgress(tutorialSeen: boolean): CoachProgress {
  if (tutorialSeen) {
    return {
      dismissed: true,
      completedSteps: COACH_STEPS.map((s) => s.id),
    };
  }
  return {
    dismissed: false,
    completedSteps: [],
  };
}

export function extractCoachSnapshot(state: GameState): CoachSnapshot {
  const bot = state.sides.bottom;
  let unlockedCount = 0;
  let boardUnitCount = 0;
  let hasUpgradedUnit = false;

  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const cell = state.cells[r][c];
      if (cell.owner !== 'bottom') continue;
      if (cell.kind === 'unlocked') unlockedCount++;
      const occ = cell.occupant;
      if (!occ) continue;
      if (occ.type === 'heroRef') {
        if (occ.half === 'left') {
          boardUnitCount++;
          const h = state.heroes.get(occ.heroId);
          if (h && h.level >= 2) hasUpgradedUnit = true;
        }
      } else {
        boardUnitCount++;
        if (occ.level >= 2) hasUpgradedUnit = true;
      }
    }
  }

  const mapDef = getMapById(state.mapId);
  const initialUnlocked =
    mapDef.bottomInitialUnlocked.length + (bot.activeRelics.includes('luoyang_shovel') ? 1 : 0);

  return {
    recruitCount: bot.recruitCount,
    boardUnitCount,
    hasUpgradedOrDug: hasUpgradedUnit || unlockedCount > initialUnlocked,
    heroesFused: state.stats.heroesFused.bottom,
    wave: state.wave,
  };
}

export function advanceCoachProgress(
  progress: CoachProgress,
  snapshot: CoachSnapshot,
): {
  progress: CoachProgress;
  activeStep: CoachStepDef | null;
  justCompletedAll: boolean;
} {
  if (progress.dismissed) {
    return { progress, activeStep: null, justCompletedAll: false };
  }

  const completed = new Set<CoachStepId>(progress.completedSteps);
  if (snapshot.recruitCount >= 1) completed.add('recruit');
  if (snapshot.boardUnitCount >= 1) completed.add('deploy');

  const nextStep = COACH_STEPS.find((step) => !completed.has(step.id)) ?? null;
  if (!nextStep) {
    return {
      progress: {
        dismissed: true,
        completedSteps: COACH_STEPS.map((s) => s.id),
      },
      activeStep: null,
      justCompletedAll: true,
    };
  }

  const unchanged = completed.size === progress.completedSteps.length;
  const nextProgress: CoachProgress = unchanged
    ? progress
    : {
        dismissed: false,
        completedSteps: COACH_STEPS.map((s) => s.id).filter((id) => completed.has(id)),
      };

  return {
    progress: nextProgress,
    activeStep: nextStep,
    justCompletedAll: false,
  };
}
