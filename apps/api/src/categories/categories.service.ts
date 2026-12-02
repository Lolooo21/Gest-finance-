import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import type { AccountScope } from "@gest-finance/shared";
import { categoryMovements, categorySpent, evaluateEnvelope, lastDay, type CategorizedOneOff, type CategorizedRule } from "@gest-finance/finance-core";
import { toIso } from "../common/dates.js";
import { accountFilter } from "../common/finance-data.js";
import { PrismaService } from "../prisma/prisma.service.js";

/** Catégories et budgets du foyer, partagés par la page des budgets et le bilan de la semaine. */
@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Refuse une catégorie d'un autre foyer (IDOR via categoryId) ; `null` ou absente = sans catégorie. */
  async assertCategory(householdId: string, categoryId: string | null | undefined) {
    if (categoryId && !(await this.prisma.category.findFirst({ where: { id: categoryId, householdId }, select: { id: true } }))) {
      throw new BadRequestException("Catégorie introuvable");
    }
  }

  /**
   * Premier jour compté d'un budget : sa création ou sa dernière remise à zéro, la plus récente des deux. Aucune remise à zéro
   * automatique : le budget court jusqu'à ce qu'un adulte le remette à zéro (null = catégorie sans budget).
   */
  static budgetStart(c: { monthlyBudgetCents: number | null; budgetSince: Date | null; budgetResetAt: Date | null }): string | null {
    if (!c.monthlyBudgetCents || !c.budgetSince) return null;
    const since = toIso(c.budgetSince);
    const reset = c.budgetResetAt ? toIso(c.budgetResetAt) : null;
    return reset && reset > since ? reset : since;
  }

  /**
   * Catégories et budgets : dépenses du mois pour chaque catégorie ; pour un budget, dépenses depuis sa création ou sa dernière
   * remise à zéro jusqu'à la fin de `month` (enveloppe, sans remise à zéro au 1er du mois). Dépenses sans catégorie du mois.
   * Les plafonds sont ceux du foyer ; `view` ne compte que les dépenses des comptes joints ou de mes comptes personnels.
   */
  async budgets(householdId: string, month: string, view?: { scope: AccountScope; userId: string }) {
    const { rules, oneOffs } = await this.load(householdId, view);
    const categories = await this.prisma.category.findMany({ where: { householdId }, orderBy: { name: "asc" } });
    const end = lastDay(month);
    const views = categories.map((c) => {
      const start = CategoriesService.budgetStart(c);
      return {
        id: c.id,
        name: c.name,
        monthlyBudgetCents: c.monthlyBudgetCents,
        rollover: c.rollover,
        color: c.color,
        resetAt: c.budgetResetAt ? toIso(c.budgetResetAt) : null,
        spentCents: categorySpent(c.id, month, rules, oneOffs),
        // Un budget créé après le mois consulté n'a pas encore d'effet sur ce mois.
        budget: c.monthlyBudgetCents && start && start <= end ? evaluateEnvelope({ limitCents: c.monthlyBudgetCents, startDate: start }, c.id, end, rules, oneOffs) : null,
      };
    });
    const budgeted = views.flatMap((v) => (v.budget ? [v.budget] : []));
    return {
      month,
      scope: view?.scope ?? "all",
      categories: views,
      uncategorizedSpentCents: categorySpent(null, month, rules, oneOffs),
      totals: {
        availableCents: budgeted.reduce((s, b) => s + b.availableCents, 0),
        spentCents: budgeted.reduce((s, b) => s + b.spentCents, 0),
      },
    };
  }

  /**
   * Détail d'un budget : chaque sortie (ou remboursement) comptée, opération ponctuelle ou occurrence d'une récurrence, avec
   * date, libellé, compte et montant. Période : celle du budget (création ou dernière remise à zéro → fin du mois en cours) ;
   * pour une catégorie sans budget, le mois en cours. Même vue de comptes que la liste.
   */
  async movements(householdId: string, categoryId: string, view: { scope: AccountScope; userId: string }) {
    const category = await this.prisma.category.findFirst({ where: { id: categoryId, householdId } });
    if (!category) throw new NotFoundException();
    const today = toIso(new Date());
    const until = lastDay(today.slice(0, 7));
    const since = CategoriesService.budgetStart(category) ?? `${today.slice(0, 7)}-01`;
    const byAccount = accountFilter(view.scope, view.userId);
    const [ruleRows, txRows] = await Promise.all([
      this.prisma.recurringRule.findMany({ where: { householdId, categoryId, ...byAccount }, include: { account: { select: { name: true } } } }),
      this.prisma.transaction.findMany({ where: { householdId, categoryId, ...byAccount }, include: { account: { select: { name: true } } } }),
    ]);
    const rules: CategorizedRule[] = ruleRows.map((r) => ({
      id: r.id, amountCents: r.amountCents, frequency: r.frequency, start: toIso(r.start), ...(r.end ? { end: toIso(r.end) } : {}), categoryId: r.categoryId,
    }));
    const oneOffs = txRows.map((t) => ({ id: t.id, date: toIso(t.date), amountCents: t.amountCents, categoryId: t.categoryId }));
    const info = new Map<string, { label: string; account: string }>([
      ...ruleRows.map((r) => [r.id, { label: r.label, account: r.account.name }] as const),
      ...txRows.map((t) => [t.id, { label: t.label, account: t.account.name }] as const),
    ]);
    const items = categoryMovements(categoryId, since, until, rules, oneOffs).map((m) => ({
      date: m.date, amountCents: m.amountCents, recurring: m.recurring, sourceId: m.sourceId,
      label: info.get(m.sourceId)?.label ?? "", account: info.get(m.sourceId)?.account ?? "",
    }));
    const net = items.reduce((sum, i) => sum + i.amountCents, 0);
    return { categoryId, name: category.name, since, until, items, spentCents: Math.max(0, -net) };
  }

  /** Règles récurrentes et opérations du foyer (dans la vue choisie), au format de `finance-core`. */
  private async load(householdId: string, view?: { scope: AccountScope; userId: string }) {
    const byAccount = view ? accountFilter(view.scope, view.userId) : {};
    const [ruleRows, txRows] = await Promise.all([
      this.prisma.recurringRule.findMany({ where: { householdId, ...byAccount } }),
      this.prisma.transaction.findMany({ where: { householdId, ...byAccount }, select: { date: true, amountCents: true, categoryId: true } }),
    ]);
    const rules: CategorizedRule[] = ruleRows.map((r) => ({
      id: r.id, amountCents: r.amountCents, frequency: r.frequency, start: toIso(r.start), ...(r.end ? { end: toIso(r.end) } : {}), categoryId: r.categoryId,
    }));
    const oneOffs: CategorizedOneOff[] = txRows.map((t) => ({ date: toIso(t.date), amountCents: t.amountCents, categoryId: t.categoryId }));
    return { rules, oneOffs };
  }
}
