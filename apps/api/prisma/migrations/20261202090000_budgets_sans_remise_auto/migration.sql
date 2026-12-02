-- Budgets en enveloppe : plus de remise à zéro automatique au 1er du mois, seulement à la main (budgetResetAt).
-- Pour que les budgets existants ne cumulent pas d'un coup les mois passés, leur compteur part du 1er du mois en cours,
-- comme s'ils venaient d'être remis à zéro (sauf remise à zéro plus récente).
UPDATE "Category"
SET "budgetResetAt" = date_trunc('month', CURRENT_DATE)::date
WHERE "monthlyBudgetCents" IS NOT NULL
  AND ("budgetResetAt" IS NULL OR "budgetResetAt" < date_trunc('month', CURRENT_DATE)::date);
