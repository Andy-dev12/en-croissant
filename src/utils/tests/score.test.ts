import { expect, test } from "vitest";
import { formatScore, getAccuracy, getAnnotation, getCPLoss, getWinChance } from "../score";
import { sacrificePoints } from "../sacrifice";

test("should format a positive cp score correctly", () => {
    expect(formatScore({ type: "cp", value: 50 })).toBe("+0.50");
});

test("should format a negative cp score correctly", () => {
    expect(formatScore({ type: "cp", value: -50 })).toBe("-0.50");
});

test("should format a mate score correctly", () => {
    expect(formatScore({ type: "mate", value: 5 })).toBe("+M5");
    expect(formatScore({ type: "mate", value: -5 })).toBe("-M5");
});

test("should calculate the win chance correctly", () => {
    expect(getWinChance(0)).toBe(50);
    expect(getWinChance(100)).toBeCloseTo(59.1);
    expect(getWinChance(-500)).toBeCloseTo(13.69);
});

test("should calculate the accuracy correctly", () => {
    expect(getAccuracy({ type: "cp", value: 0 }, { type: "cp", value: 0 }, "white")).toBe(100);
    expect(getAccuracy({ type: "cp", value: 0 }, { type: "cp", value: -500 }, "white")).toBeCloseTo(
        19.07,
    );
});

test("should calculate the cp loss correctly", () => {
    expect(getCPLoss({ type: "cp", value: 0 }, { type: "cp", value: 50 }, "black")).toBe(50);
    expect(getCPLoss({ type: "mate", value: -1 }, { type: "cp", value: 0 }, "black")).toBe(1000);
});

test("should annotate as ??", () => {
    expect(getAnnotation(null, null, { type: "cp", value: -500 }, "white", [])).toBe("??");
    expect(getAnnotation(null, null, { type: "cp", value: 500 }, "black", [])).toBe("??");
});

test("should annotate as ?", () => {
    expect(getAnnotation(null, null, { type: "cp", value: -200 }, "white", [])).toBe("?");
    expect(getAnnotation(null, null, { type: "cp", value: 200 }, "black", [])).toBe("?");
});

test("should annotate as ?!", () => {
    expect(getAnnotation(null, null, { type: "cp", value: -100 }, "white", [])).toBe("?!");
    expect(getAnnotation(null, null, { type: "cp", value: 100 }, "black", [])).toBe("?!");
});

test("should not annotate", () => {
    expect(getAnnotation(null, null, { type: "cp", value: -50 }, "white", [])).toBe("");
    expect(getAnnotation(null, null, { type: "cp", value: 50 }, "black", [])).toBe("");
});

const mv = (san: string, cp: number) =>
    ({
        depth: 1,
        multipv: 1,
        nodes: 1,
        score: { value: { type: "cp", value: cp }, wdl: null },
        nps: 1,
        sanMoves: [san],
        uciMoves: [],
    }) as any;

test("should classify best / excellent / good", () => {
    const prev = [mv("Nf3", 30), mv("d4", 20)];
    const opts = { elo: 1500, sacrificePoints: 0 };
    const call = (cp: number, san: string) =>
        getAnnotation(null, { type: "cp", value: 30 }, { type: "cp", value: cp }, "white", prev, false, san, opts);
    expect(call(30, "Nf3")).toBe("★");
    expect(call(25, "d4")).toBe("✓");
    expect(call(-5, "a3")).toBe("☑");
});

test("brilliant needs a bigger sacrifice and a less winning position as Elo rises", () => {
    const prev = [mv("Bxh7+", 40), mv("Nf3", -150)];
    const run = (elo: number, sac: number, prevCp: number) =>
        getAnnotation(
            null,
            { type: "cp", value: prevCp },
            { type: "cp", value: prevCp },
            "white",
            [mv("Bxh7+", prevCp), mv("Nf3", prevCp - 300)],
            false,
            "Bxh7+",
            { elo, sacrificePoints: sac },
        );
    expect(prev.length).toBe(2);
    expect(run(1500, 3, 40)).toBe("!!");
    expect(run(1500, 1, 40)).not.toBe("!!");
    expect(run(600, 2, 40)).toBe("!!");
    expect(run(1500, 2, 40)).not.toBe("!!");
    // already winning: low rated still gets credit, strong players do not
    expect(run(700, 3, 500)).toBe("!!");
    expect(run(2500, 3, 500)).not.toBe("!!");
});

test("sacrificePoints counts material given up along the engine line", () => {
    const before = "4k3/6p1/8/3p4/4N3/8/8/4K3 w - - 0 1";
    const after = "4k3/6p1/5N2/3p4/8/8/8/4K3 b - - 1 1"; // Nf6+
    // knight is lost for nothing: 3 points down once the line settles
    expect(sacrificePoints(before, after, ["g7f6", "e1d2", "e8d7"], "white")).toBe(3);
    // an unanswered trailing capture is not counted as a sacrifice
    expect(sacrificePoints(before, after, ["g7f6"], "white")).toBe(0);
});
