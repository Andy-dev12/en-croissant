import { minMax } from "@tiptap/react";
import type { Color } from "chessops";
import { match } from "ts-pattern";
import type { BestMoves, Score, ScoreValue } from "@/bindings";
import type { Annotation } from "./annotation";

export const INITIAL_SCORE: Score = {
    value: {
        type: "cp",
        value: 15,
    },
    wdl: null,
};

const CP_CEILING = 1000;

export function formatScore(score: ScoreValue, precision = 2): string {
    let scoreText = match(score.type)
        .with("cp", () => Math.abs(score.value / 100).toFixed(precision))
        .with("mate", () => `M${Math.abs(score.value)}`)
        .with("dtz", () => `DTZ${Math.abs(score.value)}`)
        .exhaustive();
    if (score.type !== "dtz") {
        if (score.value > 0) {
            scoreText = `+${scoreText}`;
        }
        if (score.value < 0) {
            scoreText = `-${scoreText}`;
        }
    }
    return scoreText;
}

export function getWinChance(centipawns: number) {
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * centipawns)) - 1);
}

export function normalizeScore(score: ScoreValue, color: Color): number {
    let cp = score.value;
    if (color === "black") {
        cp *= -1;
    }
    if (score.type === "mate") {
        cp = CP_CEILING * Math.sign(cp);
    }
    return minMax(cp, -CP_CEILING, CP_CEILING);
}

function normalizeScores(
    prev: ScoreValue,
    next: ScoreValue,
    color: Color,
): { prevCP: number; nextCP: number } {
    return {
        prevCP: normalizeScore(prev, color),
        nextCP: normalizeScore(next, color),
    };
}

export function getAccuracy(prev: ScoreValue, next: ScoreValue, color: Color): number {
    const { prevCP, nextCP } = normalizeScores(prev, next, color);
    return minMax(
        103.1668 * Math.exp(-0.04354 * (getWinChance(prevCP) - getWinChance(nextCP))) - 3.1669 + 1,
        0,
        100,
    );
}

export function getCPLoss(prev: ScoreValue, next: ScoreValue, color: Color): number {
    const { prevCP, nextCP } = normalizeScores(prev, next, color);

    return Math.max(0, prevCP - nextCP);
}

export type BrilliantProfile = {
    /** material (in points) the move must give up along the engine line */
    minSacrifice: number;
    /** mover must not already be this winning before the move (win chance %) */
    maxPrevWin: number;
    /** mover must not be worse than this afterwards (win chance %) */
    minNextWin: number;
    /** max win-chance % lost compared to the engine's best move */
    maxLoss: number;
    /** best move must beat the 2nd best by at least this (win chance %) */
    minGap: number;
};

/**
 * Brilliant moves get harder to earn as rating goes up: lower-rated players are
 * credited for smaller sacrifices in more lopsided positions, strong players only for
 * deep, hard-to-find sacrifices in positions that were not already won.
 * This approximates chess.com's behaviour; their exact formula is not public.
 */
export function getBrilliantProfile(elo: number): BrilliantProfile {
    if (elo < 800) return { minSacrifice: 2, maxPrevWin: 97, minNextWin: 30, maxLoss: 4, minGap: 0 };
    if (elo < 1200) return { minSacrifice: 2, maxPrevWin: 95, minNextWin: 35, maxLoss: 3, minGap: 0 };
    if (elo < 1600) return { minSacrifice: 3, maxPrevWin: 92, minNextWin: 40, maxLoss: 3, minGap: 0 };
    if (elo < 2000) return { minSacrifice: 3, maxPrevWin: 88, minNextWin: 45, maxLoss: 2, minGap: 0 };
    if (elo < 2400) return { minSacrifice: 3, maxPrevWin: 82, minNextWin: 48, maxLoss: 2, minGap: 5 };
    return { minSacrifice: 3, maxPrevWin: 75, minNextWin: 50, maxLoss: 1.5, minGap: 10 };
}

export type ClassifyOptions = {
    /** rating of the player who made the move */
    elo: number;
    /** material points the move gives up along the engine line (see sacrifice.ts) */
    sacrificePoints: number;
};

export function getAnnotation(
    prevprev: ScoreValue | null,
    prev: ScoreValue | null,
    next: ScoreValue,
    color: Color,
    prevMoves: BestMoves[],
    is_sacrifice?: boolean,
    move?: string,
    options?: ClassifyOptions,
): Annotation {
    const { prevCP, nextCP } = normalizeScores(prev || { type: "cp", value: 0 }, next, color);
    const winChanceDiff = getWinChance(prevCP) - getWinChance(nextCP);

    if (winChanceDiff > 20) {
        return "??";
    }
    if (winChanceDiff > 10) {
        return "?";
    }
    if (winChanceDiff > 5) {
        return "?!";
    }

    const isTopMove = prevMoves.length > 0 && move === prevMoves[0].sanMoves[0];

    if (options && prevMoves.length > 0) {
        const profile = getBrilliantProfile(options.elo);
        let gap = 0;
        if (prevMoves.length > 1) {
            const top = normalizeScores(prevMoves[0].score.value, prevMoves[1].score.value, color);
            gap = getWinChance(top.prevCP) - getWinChance(top.nextCP);
        }
        if (
            winChanceDiff <= profile.maxLoss &&
            options.sacrificePoints >= profile.minSacrifice &&
            getWinChance(prevCP) <= profile.maxPrevWin &&
            getWinChance(nextCP) >= profile.minNextWin &&
            gap >= profile.minGap
        ) {
            return "!!";
        }
    }

    if (prevMoves.length > 1) {
        const scores = normalizeScores(prevMoves[0].score.value, prevMoves[1].score.value, color);
        if (
            getWinChance(scores.prevCP) - getWinChance(scores.nextCP) > 10 &&
            move === prevMoves[0].sanMoves[0]
        ) {
            const scores = normalizeScores(
                prevprev || { type: "cp", value: 0 },
                prevMoves[0].score.value,
                color,
            );
            if (is_sacrifice && !options) {
                return "!!";
            }
            if (getWinChance(scores.nextCP) - getWinChance(scores.prevCP) > 5) {
                return "!";
            }
        } else if (is_sacrifice && nextCP > -200) {
            return "!?";
        }
    }

    if (options) {
        if (isTopMove) return "★";
        if (winChanceDiff <= 2) return "✓";
        return "☑";
    }
    return "";
}
