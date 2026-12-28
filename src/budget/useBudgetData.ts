import { useMemo } from 'react';
import type { Transaction, Category, MoneyMoneyRes } from '../moneymoney';
import { filterEmptyCategoryGroups } from '../lib';
import { BudgetState } from './Types';
import useBudgets from './useBudgets';

function transactionsLoaded(
  transactions: Transaction[] | Error | null,
): transactions is Transaction[] {
  return Array.isArray(transactions);
}

function categoriesLoaded(
  categories: Category[] | Error | null,
): categories is Category[] {
  return Array.isArray(categories);
}

export default function useBudgetData(
  state: BudgetState,
  { readCategories, readTransactions }: MoneyMoneyRes,
) {
  const { incomeCategories, hiddenCategories = [] } = state.settings;

  const transactions = readTransactions();
  const [categories, defaultCategories] = readCategories();
  const { calcCategories, visibleCategories } = useMemo(() => {
    if (!categoriesLoaded(categories)) {
      return { calcCategories: [], visibleCategories: [] };
    }
    const incomeCategorySet = new Set(
      incomeCategories
        .map(({ id }) => id)
        .filter((id): id is string => id !== null),
    );
    const hiddenCategorySet = new Set(hiddenCategories);
    const withoutIncomeCategories = filterEmptyCategoryGroups(
      categories.filter(({ uuid }) => !incomeCategorySet.has(uuid)),
    );
    return {
      calcCategories: withoutIncomeCategories,
      visibleCategories: withoutIncomeCategories.filter(
        ({ uuid }) => !hiddenCategorySet.has(uuid),
      ),
    };
  }, [incomeCategories, hiddenCategories, categories]);

  const [months, extendFuture] = useBudgets(
    transactionsLoaded(transactions) ? transactions : undefined,
    calcCategories,
    defaultCategories,
    state,
  );

  return {
    months,
    categories: visibleCategories,
    allCategories: calcCategories,
    extendFuture,
  };
}
