import { type Color, isNormal, parseUci } from "chessops";
import { positionFromFen } from "@/utils/chessops";

const VALUES = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9 } as const;
const ROLES = Object.keys(VALUES) as (keyof typeof VALUES)[];
const MAX_PLIES = 10;

type Board = NonNullable<ReturnType<typeof positionFromFen>[0]>["board"];

function balance(board: Board, color: Color): number {
    const other: Color = color === "white" ? "black" : "white";
    let total = 0;
    for (const role of ROLES) {
        total += VALUES[role] * (board.pieces(color, role).size() - board.pieces(other, role).size());
    }
    return total;
}

/**
 * Points of material the mover is down (vs. before the move) once the engine line
 * has played out. `pv` is the engine line from the position AFTER the move,
 * so pv[0] is the opponent's reply. A trailing unanswered opponent capture is
 * dropped so a half-finished exchange is not counted as a sacrifice.
 * Positive = material given up, <= 0 = no sacrifice.
 */
export function sacrificePoints(
    fenBefore: string,
    fenAfter: string,
    pv: string[],
    mover: Color,
): number {
    const [before] = positionFromFen(fenBefore);
    const [after] = positionFromFen(fenAfter);
    if (!before || !after) return 0;

    const start = balance(before.board, mover);

    let line = pv.slice(0, MAX_PLIES);
    const pos = after.clone();
    const captured: boolean[] = [];
    for (const uci of line) {
        const move = parseUci(uci);
        if (!move || !pos.isLegal(move)) {
            break;
        }
        const isCapture =
            pos.board.has(move.to) ||
            (isNormal(move) && pos.board.get(move.from)?.role === "pawn" && move.from % 8 !== move.to % 8);
        captured.push(isCapture);
        pos.play(move);
    }
    line = line.slice(0, captured.length);

    // plies at even index are the opponent's; drop a trailing unanswered capture
    while (captured.length > 0 && (captured.length - 1) % 2 === 0 && captured[captured.length - 1]) {
        // re-play without the last ply
        captured.pop();
        line.pop();
    }
    const end = after.clone();
    for (const uci of line) {
        const move = parseUci(uci);
        if (!move) break;
        end.play(move);
    }

    return start - balance(end.board, mover);
}
