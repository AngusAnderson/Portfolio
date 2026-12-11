export type SurvivalResult = {
    round: number;
    kills: number;
    points: number;
};

export type SurvivalRecord = SurvivalResult & {
    runs: number;
};

const STORAGE_KEY = "portfolio:survival-record:v1";

function storage(): Storage | null {
    try {
        return window.localStorage;
    } catch {
        return null;
    }
}

function numberOrZero(value: unknown): number {
    return typeof value === "number" && Number.isFinite(value)
        ? value
        : 0;
}

export function loadSurvivalRecord(): SurvivalRecord | null {
    const store = storage();

    if (!store) {
        return null;
    }

    try {
        const raw = store.getItem(STORAGE_KEY);

        if (!raw) {
            return null;
        }

        const value = JSON.parse(raw) as Partial<SurvivalRecord>;

        if (
            typeof value.round !== "number" ||
            !Number.isFinite(value.round)
        ) {
            return null;
        }

        return {
            round: value.round,
            kills: numberOrZero(value.kills),
            points: numberOrZero(value.points),
            runs: numberOrZero(value.runs),
        };
    } catch {
        return null;
    }
}

/**
 * Records a finished run. A run only replaces the stored best when it
 * reached a higher round, so a lucky early death cannot wipe a good score.
 */
export function saveSurvivalResult(
    result: SurvivalResult
): { best: SurvivalRecord; improved: boolean } {
    const previous = loadSurvivalRecord();
    const runs = (previous?.runs ?? 0) + 1;

    const improved =
        previous === null || result.round > previous.round;

    const best: SurvivalRecord = improved
        ? {
              round: result.round,
              kills: result.kills,
              points: result.points,
              runs,
          }
        : {
              round: previous.round,
              kills: previous.kills,
              points: previous.points,
              runs,
          };

    const store = storage();

    if (store) {
        try {
            store.setItem(STORAGE_KEY, JSON.stringify(best));
        } catch {
            // Private mode or a full quota: the run still ends normally.
        }
    }

    return { best, improved };
}

export function describeSurvivalRecord(
    record: SurvivalRecord
): string {
    return (
        `KEEP RECORD · ROUND ${record.round} · ` +
        `${record.kills} KILL${record.kills === 1 ? "" : "S"} · ` +
        `${record.runs} RUN${record.runs === 1 ? "" : "S"}`
    );
}
