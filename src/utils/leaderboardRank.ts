/**
 * How the leaderboard is ordered. Every user gets a score out of 100 from four things:
 * points, exam accuracy, tests taken and streak days.
 */
export const LEADERBOARD_WEIGHTS = {
  points: 40,
  accuracy: 30,
  tests: 20,
  streak: 10,
} as const;

/** Accuracy counts in full only from this many tests, so one lucky exam can't put someone on top */
export const FULL_ACCURACY_TESTS = 10;

export interface RankInput {
  points: number;
  /** 0 to 100 */
  accuracy: number;
  totalTests: number;
  streakDays: number;
  joinedAt: Date;
}

/**
 * Returns the entries best first, each with its score and rank.
 * Points, tests and streak are measured against the highest value among the entries.
 */
export const rankLeaderboard = <T extends RankInput>(
  entries: T[],
  /** Lower for short periods, where nobody can sit many tests */
  fullAccuracyTests: number = FULL_ACCURACY_TESTS
): (T & { score: number; rank: number })[] => {
  const highest = (pick: (e: T) => number) => entries.reduce((max, e) => Math.max(max, pick(e)), 0);
  const maxPoints = highest((e) => e.points);
  const maxTests = highest((e) => e.totalTests);
  const maxStreak = highest((e) => e.streakDays);
  const share = (value: number, max: number) => (max > 0 ? Math.max(0, value) / max : 0);

  return entries
    .map((e) => {
      const raw =
        LEADERBOARD_WEIGHTS.points * share(e.points, maxPoints) +
        LEADERBOARD_WEIGHTS.accuracy * (e.accuracy / 100) * Math.min(1, e.totalTests / fullAccuracyTests) +
        LEADERBOARD_WEIGHTS.tests * share(e.totalTests, maxTests) +
        LEADERBOARD_WEIGHTS.streak * share(e.streakDays, maxStreak);
      return { ...e, score: Math.round(raw * 100) / 100 };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.points - a.points ||
        b.accuracy - a.accuracy ||
        b.totalTests - a.totalTests ||
        a.joinedAt.getTime() - b.joinedAt.getTime()
    )
    .map((e, idx) => ({ ...e, rank: idx + 1 }));
};
