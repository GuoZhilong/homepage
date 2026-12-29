export interface RankDef {
  id: string;
  level: number;
  title: string;
  minMerit: number;
  sealColor: string;
}

export interface RankProgress {
  current: RankDef;
  next: RankDef | null;
  ratio: number;
  meritInTier: number;
  meritNeeded: number;
}

/** 10 阶三国官阶体系（离线功勋累计晋升） */
export const RANKS: readonly RankDef[] = [
  { id: 'recruit', level: 1, title: '新兵', minMerit: 0, sealColor: '#6b7280' },
  { id: 'wuzhang', level: 2, title: '伍长', minMerit: 60, sealColor: '#5c6e58' },
  { id: 'shizhang', level: 3, title: '什长', minMerit: 150, sealColor: '#4c7355' },
  { id: 'tunzhang', level: 4, title: '屯长', minMerit: 280, sealColor: '#3f7688' },
  { id: 'xiaowei', level: 5, title: '校尉', minMerit: 460, sealColor: '#4c63a6' },
  { id: 'pianjiang', level: 6, title: '偏将军', minMerit: 700, sealColor: '#7a4ca6' },
  { id: 'zhonglang', level: 7, title: '中郎将', minMerit: 1020, sealColor: '#9b4b8a' },
  { id: 'zhenjun', level: 8, title: '镇军将军', minMerit: 1420, sealColor: '#b85c2b' },
  { id: 'dajiangjun', level: 9, title: '大将军', minMerit: 1950, sealColor: '#c83e2b' },
  { id: 'wusheng', level: 10, title: '武圣', minMerit: 2600, sealColor: '#b8860b' },
];

function sanitizeMerit(merit: number): number {
  if (!Number.isFinite(merit) || merit <= 0) return 0;
  return Math.floor(merit);
}

export function getRankForMerit(merit: number): RankDef {
  const m = sanitizeMerit(merit);
  for (let i = RANKS.length - 1; i >= 0; i--) {
    if (m >= RANKS[i].minMerit) return RANKS[i];
  }
  return RANKS[0];
}

export function getNextRank(merit: number): RankDef | null {
  const current = getRankForMerit(merit);
  return RANKS[current.level] ?? null;
}

export function getRankProgress(merit: number): RankProgress {
  const m = sanitizeMerit(merit);
  const current = getRankForMerit(m);
  const next = getNextRank(m);
  if (!next) {
    return {
      current,
      next: null,
      ratio: 1,
      meritInTier: 0,
      meritNeeded: 0,
    };
  }
  const meritInTier = Math.max(0, m - current.minMerit);
  const meritNeeded = Math.max(1, next.minMerit - current.minMerit);
  const ratio = Math.max(0, Math.min(1, meritInTier / meritNeeded));
  return {
    current,
    next,
    ratio,
    meritInTier,
    meritNeeded,
  };
}
