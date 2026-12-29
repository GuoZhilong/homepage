import { BOARD_COLS, BOARD_ROWS } from '../core/constants';
import { getMapById } from '../core/maps';
import type { GameState } from '../core/types';

export type CoachStepId = 'recruit' | 'deploy' | 'upgrade_or_dig' | 'hero_fuse';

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

/** 4 步非阻塞新手实战指引（随玩家真实操作自动推进） */
export const COACH_STEPS: readonly CoachStepDef[] = [
  {
    id: 'recruit',
    stepNum: 1,
    totalSteps: 4,
    title: '第一步 · 征兵备战',
    body: '点击下方「征兵」招募士兵、农夫与武将单字（快捷键 空格）',
    highlightTarget: 'recruit',
  },
  {
    id: 'deploy',
    stepNum: 2,
    totalSteps: 4,
    title: '第二步 · 排兵布阵',
    body: '把营帐里的单位拖到白色阵地作战，或直接双击营帐快速派兵！',
    highlightTarget: 'board',
  },
  {
    id: 'upgrade_or_dig',
    stepNum: 3,
    totalSteps: 4,
    title: '第三步 · 合成与开垦',
    body: '同级相同兵种拖叠可升阶；铁铲拖至深灰暗格可开辟新阵地。',
    highlightTarget: 'board',
  },
  {
    id: 'hero_fuse',
    stepNum: 4,
    totalSteps: 4,
    title: '第四步 · 组字合将',
    body: '同名武将两字（如「赵」+「云」）左右相邻摆放，立即觉醒 2 格神将！',
    highlightTarget: 'none',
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
  if (snapshot.hasUpgradedOrDug) completed.add('upgrade_or_dig');
  if (snapshot.heroesFused >= 1) completed.add('hero_fuse');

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
