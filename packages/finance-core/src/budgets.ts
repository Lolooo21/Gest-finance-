import { addMonthsToMonth, lastDay } from "./goals.js";
import { occurrences, type RecurringRule } from "./recurrence.js";

/**
 * Budgets par catégorie : alerte à 80 % puis à 100 %. L'application utilise l'enveloppe (`evaluateEnvelope`), remise à zéro à la
 * main seulement ; l'évaluation mensuelle avec report (`evaluateBudget`) reste disponible.
 * Fonctions pures, montants en centimes, mois « AAAA-MM ». Comme le reste à vivre, un mois compte toutes ses occurrences
 * récurrentes (même celles encore à venir) : le budget mesure ce qui est déjà engagé.
 */
export type BudgetStatus = "OK" | "WARNING" | "EXCEEDED";

/** Part du plafond à partir de laquelle le budget est « à surveiller ». */
export const BUDGET_WARNING_PERCENT = 80;

export interface CategorizedRule extends RecurringRule {
  categoryId: string | null;
}

export interface CategorizedOneOff {
  date: string;
  amountCents: number;
  categoryId: string | null;
}

export interface BudgetInput {
  /** Plafond mensuel, strictement positif. */
  limitCents: number;
  /** Le reliquat (positif) d'un mois s'ajoute au plafond du mois suivant. */
  rollover: boolean;
  /** Premier mois budgété (« AAAA-MM ») : aucun reliquat n'est reporté depuis un mois antérieur. */
  since: string;
  /**
   * Remise à zéro (« AAAA-MM-JJ », facultative) : dans le mois de cette date, seules les dépenses à partir de ce jour comptent.
   * Les mois suivants sont mesurés en entier ; `since` doit alors être le mois de cette date (aucun reliquat d'avant).
   */
  startDate?: string;
}

export interface BudgetEvaluation {
  month: string;
  limitCents: number;
  /** Reliquat reporté des mois précédents (0 sans report). */
  carryOverCents: number;
  /** Plafond du mois + reliquat reporté. */
  availableCents: number;
  spentCents: number;
  /** Disponible − dépensé (négatif en cas de dépassement). */
  remainingCents: number;
  /** Dépensé / disponible, arrondi à l'entier. */
  percent: number;
  status: BudgetStatus;
}

/**
 * Dépenses nettes d'une catégorie sur un mois : sorties moins remboursements (entrées de la même catégorie), jamais négatives.
 * `categoryId = null` mesure les opérations sans catégorie.
 */
export function categorySpent(categoryId: string | null, month: string, rules: CategorizedRule[], oneOffs: CategorizedOneOff[], startDate?: string): number {
  // Une date de départ dans le mois (remise à zéro du budget) écarte les dépenses antérieures de ce mois.
  const from = startDate && startDate.slice(0, 7) === month && startDate > `${month}-01` ? startDate : `${month}-01`;
  return categorySpentBetween(categoryId, from, lastDay(month), rules, oneOffs);
}

/**
 * Dépenses nettes d'une catégorie entre deux dates incluses (« AAAA-MM-JJ ») : sorties moins remboursements, occurrences
 * récurrentes comprises, jamais négatives. Base des budgets « enveloppe » (depuis la création ou la dernière remise à zéro).
 */
export function categorySpentBetween(categoryId: string | null, from: string, to: string, rules: CategorizedRule[], oneOffs: CategorizedOneOff[]): number {
  if (from > to) return 0;
  let net = 0;
  for (const r of rules) {
    if (r.categoryId === categoryId) net += r.amountCents * occurrences(r, from, to).length;
  }
  for (const t of oneOffs) {
    if (t.categoryId === categoryId && t.date >= from && t.date <= to) net += t.amountCents;
  }
  return Math.max(0, -net);
}

/** Statut d'un budget : à surveiller dès 80 % du disponible, atteint ou dépassé à 100 %. */
export function budgetStatus(spentCents: number, availableCents: number): BudgetStatus {
  if (spentCents >= availableCents) return "EXCEEDED";
  if (spentCents * 100 >= availableCents * BUDGET_WARNING_PERCENT) return "WARNING";
  return "OK";
}

/** Évalue le budget d'une catégorie pour un mois, avec le reliquat cumulé depuis `since` si le report est activé. */
export function evaluateBudget(
  budget: BudgetInput,
  categoryId: string,
  month: string,
  rules: CategorizedRule[],
  oneOffs: CategorizedOneOff[],
): BudgetEvaluation {
  if (!(budget.limitCents > 0)) throw new RangeError("Le plafond d'un budget doit être positif");
  let carry = 0;
  if (budget.rollover) {
    for (let m = budget.since; m < month; m = addMonthsToMonth(m, 1)) {
      carry = Math.max(0, budget.limitCents + carry - categorySpent(categoryId, m, rules, oneOffs, budget.startDate));
    }
  }
  const availableCents = budget.limitCents + carry;
  const spentCents = categorySpent(categoryId, month, rules, oneOffs, budget.startDate);
  return {
    month,
    limitCents: budget.limitCents,
    carryOverCents: carry,
    availableCents,
    spentCents,
    remainingCents: availableCents - spentCents,
    percent: Math.round((spentCents * 100) / availableCents),
    status: budgetStatus(spentCents, availableCents),
  };
}

/**
 * Budget « enveloppe » : un plafond pour la période qui va de `startDate` (création ou dernière remise à zéro, faite à la main)
 * jusqu'à `endDate` incluse ; aucune remise à zéro automatique en début de mois, donc ni reliquat ni report.
 * Comme pour le reste à vivre, `endDate` est en pratique la fin du mois en cours : ce qui est déjà engagé ce mois-ci compte.
 */
export interface EnvelopeInput {
  /** Plafond de l'enveloppe, strictement positif. */
  limitCents: number;
  /** Premier jour compté (« AAAA-MM-JJ »). */
  startDate: string;
}

export interface EnvelopeEvaluation extends BudgetEvaluation {
  /** Premier jour compté (création ou dernière remise à zéro). */
  since: string;
  /** Dernier jour compté. */
  until: string;
}

export function evaluateEnvelope(envelope: EnvelopeInput, categoryId: string, endDate: string, rules: CategorizedRule[], oneOffs: CategorizedOneOff[]): EnvelopeEvaluation {
  if (!(envelope.limitCents > 0)) throw new RangeError("Le plafond d'un budget doit être positif");
  const spentCents = categorySpentBetween(categoryId, envelope.startDate, endDate, rules, oneOffs);
  return {
    month: endDate.slice(0, 7),
    since: envelope.startDate,
    until: endDate,
    limitCents: envelope.limitCents,
    carryOverCents: 0,
    availableCents: envelope.limitCents,
    spentCents,
    remainingCents: envelope.limitCents - spentCents,
    percent: Math.round((spentCents * 100) / envelope.limitCents),
    status: budgetStatus(spentCents, envelope.limitCents),
  };
}

/** Une sortie (ou un remboursement) comptée dans un budget : opération ponctuelle ou occurrence d'une récurrence. */
export interface CategoryMovement {
  date: string;
  amountCents: number;
  /** Identifiant de l'opération ponctuelle, ou de la règle récurrente. */
  sourceId: string;
  recurring: boolean;
}

/** Détail des mouvements d'une catégorie entre deux dates incluses, les plus récents d'abord (même périmètre que `categorySpentBetween`). */
export function categoryMovements(
  categoryId: string | null,
  from: string,
  to: string,
  rules: CategorizedRule[],
  oneOffs: (CategorizedOneOff & { id: string })[],
): CategoryMovement[] {
  if (from > to) return [];
  const out: CategoryMovement[] = [];
  for (const r of rules) {
    if (r.categoryId !== categoryId) continue;
    for (const d of occurrences(r, from, to)) out.push({ date: d.toISOString().slice(0, 10), amountCents: r.amountCents, sourceId: r.id, recurring: true });
  }
  for (const t of oneOffs) {
    if (t.categoryId === categoryId && t.date >= from && t.date <= to) out.push({ date: t.date, amountCents: t.amountCents, sourceId: t.id, recurring: false });
  }
  return out.sort((a, b) => (a.date === b.date ? a.sourceId.localeCompare(b.sourceId) : b.date.localeCompare(a.date)));
}
