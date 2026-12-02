import { describe, expect, it } from "vitest";
import { budgetStatus, categoryMovements, categorySpent, categorySpentBetween, evaluateBudget, evaluateEnvelope, type CategorizedOneOff, type CategorizedRule } from "./index.js";

const rules: CategorizedRule[] = [
  { id: "netflix", categoryId: "loisirs", amountCents: -1_500, frequency: "MONTHLY", start: "2026-01-10" },
  { id: "salaire", categoryId: null, amountCents: 250_000, frequency: "MONTHLY", start: "2026-01-28" },
  { id: "marche", categoryId: "courses", amountCents: -2_000, frequency: "WEEKLY", start: "2026-03-02" },
];
const tx = (date: string, amountCents: number, categoryId: string | null = "courses"): CategorizedOneOff => ({ date, amountCents, categoryId });

describe("dépenses d'une catégorie", () => {
  it("additionne les sorties ponctuelles et toutes les occurrences récurrentes du mois", () => {
    // 5 lundis en mars 2026 (2, 9, 16, 23, 30) + deux courses dans le mois, une hors du mois.
    const oneOffs = [tx("2026-03-01", -10_000), tx("2026-03-31", -5_000), tx("2026-04-01", -99_999)];
    expect(categorySpent("courses", "2026-03", rules, oneOffs)).toBe(25_000);
    expect(categorySpent("loisirs", "2026-03", rules, oneOffs)).toBe(1_500);
  });

  it("déduit les remboursements sans jamais devenir négatif", () => {
    expect(categorySpent("loisirs", "2026-02", rules, [tx("2026-02-12", 1_000, "loisirs")])).toBe(500);
    expect(categorySpent("loisirs", "2026-02", rules, [tx("2026-02-12", 5_000, "loisirs")])).toBe(0);
  });

  it("mesure aussi les opérations sans catégorie (les revenus ne comptent pas comme des dépenses)", () => {
    expect(categorySpent(null, "2026-02", rules, [tx("2026-02-03", -4_000, null)])).toBe(0);
    expect(categorySpent(null, "2026-02", [], [tx("2026-02-03", -4_000, null), tx("2026-02-04", -1_000, "courses")])).toBe(4_000);
  });
});

describe("statut d'un budget", () => {
  it("alerte à 80 % puis à 100 %", () => {
    expect(budgetStatus(7_999, 10_000)).toBe("OK");
    expect(budgetStatus(8_000, 10_000)).toBe("WARNING");
    expect(budgetStatus(9_999, 10_000)).toBe("WARNING");
    expect(budgetStatus(10_000, 10_000)).toBe("EXCEEDED");
    expect(budgetStatus(12_000, 10_000)).toBe("EXCEEDED");
  });
});

describe("évaluation d'un budget", () => {
  const budget = { limitCents: 40_000, rollover: false, since: "2026-01" };

  it("compare les dépenses du mois au plafond", () => {
    const oneOffs = [tx("2026-03-05", -8_000)];
    expect(evaluateBudget(budget, "courses", "2026-03", rules, oneOffs)).toEqual({
      month: "2026-03", limitCents: 40_000, carryOverCents: 0, availableCents: 40_000,
      spentCents: 18_000, remainingCents: 22_000, percent: 45, status: "OK",
    });
    const over = evaluateBudget(budget, "courses", "2026-03", rules, [tx("2026-03-05", -32_000)]);
    expect(over).toMatchObject({ spentCents: 42_000, remainingCents: -2_000, percent: 105, status: "EXCEEDED" });
  });

  it("reporte le reliquat cumulé depuis le premier mois budgété, jamais un dépassement", () => {
    const withRollover = { ...budget, rollover: true };
    // Janvier : 10 000 dépensés → 30 000 reportés ; février : 70 000 disponibles, 80 000 dépensés → rien à reporter.
    const oneOffs = [tx("2026-01-15", -10_000), tx("2026-02-15", -80_000), tx("2026-03-15", -1_000)];
    expect(evaluateBudget(withRollover, "courses", "2026-02", [], oneOffs)).toMatchObject({ carryOverCents: 30_000, availableCents: 70_000, status: "EXCEEDED" });
    expect(evaluateBudget(withRollover, "courses", "2026-03", [], oneOffs)).toMatchObject({ carryOverCents: 0, availableCents: 40_000, spentCents: 1_000 });
    // Un mois sans dépense reporte tout son plafond.
    expect(evaluateBudget(withRollover, "courses", "2026-05", [], oneOffs)).toMatchObject({ carryOverCents: 79_000, availableCents: 119_000, percent: 0 });
  });

  it("ignore le report avant le premier mois budgété et sans l'option", () => {
    const oneOffs = [tx("2026-01-15", -10_000)];
    expect(evaluateBudget({ ...budget, rollover: true, since: "2026-02" }, "courses", "2026-02", [], oneOffs).carryOverCents).toBe(0);
    expect(evaluateBudget(budget, "courses", "2026-02", [], oneOffs).carryOverCents).toBe(0);
  });

  it("remet le budget à zéro : seules les dépenses depuis la date comptent ce mois-là, puis les mois suivants en entier", () => {
    const oneOffs = [tx("2026-03-05", -30_000), tx("2026-03-20", -5_000), tx("2026-04-02", -1_000)];
    const reset = { limitCents: 40_000, rollover: true, since: "2026-03", startDate: "2026-03-15" };
    expect(evaluateBudget(reset, "courses", "2026-03", [], oneOffs)).toMatchObject({ spentCents: 5_000, carryOverCents: 0, remainingCents: 35_000 });
    expect(evaluateBudget(reset, "courses", "2026-04", [], oneOffs)).toMatchObject({ spentCents: 1_000, carryOverCents: 35_000 });
    // Les occurrences récurrentes d'avant la remise à zéro sont écartées aussi (lundis 2 et 9 mars).
    expect(categorySpent("courses", "2026-03", rules, [], "2026-03-15")).toBe(6_000);
    // Une date de départ d'un autre mois est sans effet.
    expect(categorySpent("courses", "2026-04", [], oneOffs, "2026-03-15")).toBe(1_000);
  });

  it("refuse un plafond nul ou négatif", () => {
    expect(() => evaluateBudget({ ...budget, limitCents: 0 }, "courses", "2026-03", [], [])).toThrow(RangeError);
  });
});

describe("budget enveloppe (remise à zéro manuelle seulement)", () => {
  it("compte les dépenses depuis la remise à zéro, d'un mois sur l'autre, sans repartir au 1er", () => {
    const oneOffs = [tx("2026-02-20", -9_000), tx("2026-03-10", -10_000), tx("2026-04-05", -5_000), tx("2026-04-06", 1_000)];
    const e = evaluateEnvelope({ limitCents: 40_000, startDate: "2026-03-01" }, "courses", "2026-04-30", [], oneOffs);
    expect(e).toEqual({
      month: "2026-04", since: "2026-03-01", until: "2026-04-30", limitCents: 40_000, carryOverCents: 0, availableCents: 40_000,
      spentCents: 14_000, remainingCents: 26_000, percent: 35, status: "OK",
    });
    // Récurrences comprises : 5 lundis en mars 2026 + 4 en avril (6, 13, 20, 27), 2 000 chacun.
    expect(categorySpentBetween("courses", "2026-03-01", "2026-04-30", rules, [])).toBe(18_000);
    expect(evaluateEnvelope({ limitCents: 10_000, startDate: "2026-03-01" }, "courses", "2026-04-30", rules, oneOffs).status).toBe("EXCEEDED");
  });

  it("ne compte rien si la période est vide et refuse un plafond nul", () => {
    expect(categorySpentBetween("courses", "2026-05-01", "2026-04-30", rules, [tx("2026-04-10", -1_000)])).toBe(0);
    expect(() => evaluateEnvelope({ limitCents: 0, startDate: "2026-03-01" }, "courses", "2026-03-31", [], [])).toThrow(RangeError);
  });

  it("détaille les sorties de la période, récurrences comprises, les plus récentes d'abord", () => {
    const oneOffs = [{ ...tx("2026-03-03", -4_000), id: "t1" }, { ...tx("2026-03-03", -1_000), id: "t0" }, { ...tx("2026-03-20", 500), id: "t2" }, { ...tx("2026-02-28", -9_000), id: "old" }, { ...tx("2026-03-05", -7_000, "loisirs"), id: "x" }];
    const list = categoryMovements("courses", "2026-03-01", "2026-03-10", rules, oneOffs);
    expect(list).toEqual([
      { date: "2026-03-09", amountCents: -2_000, sourceId: "marche", recurring: true },
      { date: "2026-03-03", amountCents: -1_000, sourceId: "t0", recurring: false },
      { date: "2026-03-03", amountCents: -4_000, sourceId: "t1", recurring: false },
      { date: "2026-03-02", amountCents: -2_000, sourceId: "marche", recurring: true },
    ]);
    expect(categoryMovements("courses", "2026-04-01", "2026-03-31", rules, oneOffs)).toEqual([]);
  });
});
