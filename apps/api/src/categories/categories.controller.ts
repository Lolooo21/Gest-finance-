import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { normalizePattern } from "@gest-finance/finance-core";
import { BudgetQuery, CategoryDto, CategoryRuleDto } from "@gest-finance/shared";
import { AuditService } from "../audit/audit.service.js";
import { AuthGuard, Roles, type AuthUser } from "../common/auth.guard.js";
import { CurrentUser } from "../common/current-user.js";
import { toDate, toIso } from "../common/dates.js";
import { ZodPipe } from "../common/zod.pipe.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { CategoriesService } from "./categories.service.js";
import { CategorizerService } from "./categorizer.service.js";

const today = () => toDate(toIso(new Date()));

/** Un nom déjà pris dans le foyer : message clair plutôt qu'une erreur 500. */
function duplicateName(e: unknown): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ConflictException("Une catégorie porte déjà ce nom");
  throw e;
}

/**
 * Catégories de dépenses et budgets mensuels (enveloppes) : alerte à 80 % puis à 100 % du plafond, report optionnel du reliquat.
 * Supprimer une catégorie laisse ses opérations et récurrences sans catégorie.
 */
@Controller("categories")
@UseGuards(AuthGuard)
export class CategoriesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly categories: CategoriesService,
    private readonly categorizer: CategorizerService,
  ) {}

  /** Catégories avec leurs dépenses et l'état de leur budget pour `month` (mois en cours par défaut). */
  @Get()
  list(@CurrentUser() user: AuthUser, @Query(new ZodPipe(BudgetQuery)) q: BudgetQuery) {
    return this.categories.budgets(user.householdId, q.month ?? toIso(new Date()).slice(0, 7), { scope: q.scope, userId: user.userId });
  }

  /** Détail d'un budget : les sorties comptées depuis sa création ou sa dernière remise à zéro (date, libellé, compte, montant). */
  @Get(":id/expenses")
  expenses(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string, @Query(new ZodPipe(BudgetQuery)) q: BudgetQuery) {
    return this.categories.movements(user.householdId, id, { scope: q.scope, userId: user.userId });
  }

  /** Règles de catégorisation (saisies et apprises), les plus utilisées d'abord. */
  @Get("rules")
  async rules(@CurrentUser() user: AuthUser) {
    const rows = await this.prisma.categoryRule.findMany({
      where: { householdId: user.householdId },
      include: { category: { select: { name: true } } },
      orderBy: [{ source: "asc" }, { hits: "desc" }, { pattern: "asc" }],
    });
    return rows.map((r) => ({ id: r.id, pattern: r.pattern, categoryId: r.categoryId, category: r.category.name, source: r.source, hits: r.hits }));
  }

  /** Règle saisie : remplace une règle apprise sur le même mot-clé. */
  @Post("rules")
  @Roles("OWNER", "ADULT")
  async addRule(@CurrentUser() user: AuthUser, @Body(new ZodPipe(CategoryRuleDto)) dto: CategoryRuleDto) {
    await this.categories.assertCategory(user.householdId, dto.categoryId);
    const pattern = normalizePattern(dto.pattern);
    if (pattern.length < 2) throw new BadRequestException("Mot-clé trop court");
    const rule = await this.prisma.categoryRule.upsert({
      where: { householdId_pattern: { householdId: user.householdId, pattern } },
      update: { categoryId: dto.categoryId, source: "MANUAL" },
      create: { householdId: user.householdId, pattern, categoryId: dto.categoryId, source: "MANUAL" },
    });
    await this.audit.record(user.householdId, user.userId, "category.rule_saved");
    return { id: rule.id, pattern };
  }

  @Delete("rules/:id")
  @HttpCode(204)
  @Roles("OWNER", "ADULT")
  async removeRule(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    const { count } = await this.prisma.categoryRule.deleteMany({ where: { id, householdId: user.householdId } });
    if (!count) throw new NotFoundException();
    await this.audit.record(user.householdId, user.userId, "category.rule_deleted");
  }

  /** Classe d'un coup les opérations sans catégorie pour lesquelles une règle ou le classifieur propose une catégorie. */
  @Post("auto")
  @HttpCode(200)
  @Roles("OWNER", "ADULT")
  async auto(@CurrentUser() user: AuthUser) {
    const categorized = await this.categorizer.applyToUncategorized(user.householdId);
    await this.audit.record(user.householdId, user.userId, `category.auto_applied:${categorized}`);
    return { categorized };
  }

  @Post()
  @Roles("OWNER", "ADULT")
  async create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(CategoryDto)) dto: CategoryDto) {
    const category = await this.prisma.category
      .create({
        data: {
          householdId: user.householdId, name: dto.name, monthlyBudgetCents: dto.monthlyBudgetCents, rollover: dto.rollover, color: dto.color,
          // Le budget compte à partir du jour de sa création ; il ne repart à zéro que sur demande (bouton « Remettre à zéro »).
          budgetSince: dto.monthlyBudgetCents ? today() : null,
        },
      })
      .catch(duplicateName);
    await this.audit.record(user.householdId, user.userId, "category.created");
    return { id: category.id };
  }

  /** Ajouter un plafond à une catégorie le fait compter à partir d'aujourd'hui ; le modifier ne remet pas le compteur à zéro. */
  @Put(":id")
  @Roles("OWNER", "ADULT")
  async update(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(CategoryDto)) dto: CategoryDto) {
    const current = await this.prisma.category.findFirst({ where: { id, householdId: user.householdId } });
    if (!current) throw new NotFoundException();
    const budgetSince = !dto.monthlyBudgetCents ? null : (current.budgetSince ?? today());
    const budgetResetAt = !dto.monthlyBudgetCents ? null : current.budgetResetAt;
    await this.prisma.category
      .update({ where: { id }, data: { name: dto.name, monthlyBudgetCents: dto.monthlyBudgetCents, rollover: dto.rollover, color: dto.color, budgetSince, budgetResetAt } })
      .catch(duplicateName);
    await this.audit.record(user.householdId, user.userId, "category.updated");
    return { ok: true };
  }

  /**
   * Remise à zéro du budget, seule façon de le faire repartir (aucune remise à zéro automatique en début de mois) : il compte à
   * partir d'aujourd'hui. Aucune opération n'est supprimée (elles restent dans l'historique et dans le reste à vivre).
   */
  @Post(":id/reset")
  @HttpCode(200)
  @Roles("OWNER", "ADULT")
  async reset(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    const current = await this.prisma.category.findFirst({ where: { id, householdId: user.householdId }, select: { monthlyBudgetCents: true } });
    if (!current) throw new NotFoundException();
    if (!current.monthlyBudgetCents) throw new BadRequestException("Cette catégorie n'a pas de budget à remettre à zéro");
    const resetAt = toIso(new Date());
    await this.prisma.category.update({ where: { id }, data: { budgetResetAt: toDate(resetAt) } });
    await this.audit.record(user.householdId, user.userId, "category.budget_reset");
    return { resetAt };
  }

  @Delete(":id")
  @HttpCode(204)
  @Roles("OWNER", "ADULT")
  async remove(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    const { count } = await this.prisma.category.deleteMany({ where: { id, householdId: user.householdId } });
    if (!count) throw new NotFoundException();
    await this.audit.record(user.householdId, user.userId, "category.deleted");
  }
}
