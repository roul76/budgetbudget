import { format } from 'date-fns/esm';
import memoize from 'memoize-one';
import { Balance, Category } from '../moneymoney';
import {
  Budget,
  IncomeCategory,
  AmountWithPartialTransactions,
  BudgetRow,
  OverspendRollover,
  Rollover,
  BudgetCategoryGroup,
  BudgetCategoryRow,
  MonthDataGetter,
  InterMonthData,
  MonthData,
} from './Types';

function assignAvailable(
  incomeCategories: IncomeCategory[],
  prevAvailable: AmountWithPartialTransactions[],
  balance?: Balance,
) {
  const available = prevAvailable.map(({ amount, transactions }) => ({
    amount,
    transactions: [...transactions],
  }));
  if (!balance) {
    return available;
  }
  incomeCategories.forEach(({ id, availableIn }) => {
    if (!id) {
      return;
    }
    if (balance.categories[id]) {
      if (!available[availableIn]) {
        available[availableIn] = {
          amount: 0,
          transactions: [],
        };
      }
      available[availableIn].amount += balance.categories[id].amount;
      available[availableIn].transactions = available[
        availableIn
      ].transactions.concat(balance.categories[id].transactions);
    }
  });
  return available;
}
function addBudgeted(
  toBudget: number,
  available: AmountWithPartialTransactions,
): AmountWithPartialTransactions {
  if (toBudget === 0) {
    return available;
  }
  return {
    amount: available.amount + toBudget,
    transactions: [
      {
        amount: toBudget,
        name: `${toBudget > 0 ? 'Not budgeted' : 'Overbudgeted'} last month`,
      },
      ...available.transactions,
    ],
  };
}

function emptyBudgetRow(): BudgetRow {
  return { budgeted: 0, spend: 0, balance: 0 };
}

type ParentBudgetRow = BudgetRow & {
  totalLeafCount?: number;
  hiddenLeafCount?: number;
  hiddenWithValues?: boolean;
  hasHiddenActivity?: boolean;
  allLeafCategoriesHidden?: boolean;
};

type GetCategoryRowsArgs = {
  overspendRolloverState: OverspendRollover;
  categories: Category[];
  balance?: Balance;
  budget?: Budget;
  round: (value: number) => number;
  rolloverCategories: Omit<Rollover, 'total'>;
  defaultOverspendRollover: boolean;
  hiddenCategorySet?: Set<string>;
};
function getCategoryRows({
  overspendRolloverState,
  categories,
  balance,
  budget,
  round,
  rolloverCategories,
  defaultOverspendRollover,
  hiddenCategorySet,
}: GetCategoryRowsArgs): {
  rollover: Rollover;
  categories: (BudgetCategoryGroup | BudgetCategoryRow)[];
  total: BudgetRow;
  overspendRolloverState: OverspendRollover;
} {
  const parentRows: ParentBudgetRow[] = [emptyBudgetRow()];
  const newOverspendRolloverState: OverspendRollover = {};
  const rollover: Rollover = { total: 0 };
  const cats: (BudgetCategoryGroup | BudgetCategoryRow)[] = [];
  const groupRows: ParentBudgetRow[] = [];

  categories.forEach(({ group, uuid, indentation, name }) => {
    parentRows.splice(indentation + 1);
    if (group) {
      const row: ParentBudgetRow & BudgetCategoryGroup = {
        ...emptyBudgetRow(),
        uuid,
        name,
        group: true as const,
        indentation,
        totalLeafCount: 0,
        hiddenLeafCount: 0,
        hiddenWithValues: false,
        hasHiddenActivity: false,
        allLeafCategoriesHidden: false,
      };
      parentRows[indentation + 1] = row;
      groupRows.push(row);
      cats.push(row);
    } else {
      const budgetCat = (budget && budget.categories[uuid]) || {
        amount: 0,
      };
      const budgeted = budgetCat.amount || 0;
      const spend = (balance && balance.categories[uuid]) || {
        amount: 0,
        transactions: [],
      };
      const isHidden = Boolean(hiddenCategorySet && hiddenCategorySet.has(uuid));

      const overspendRollover = defaultOverspendRollover;
      newOverspendRolloverState[uuid] = overspendRollover;

      const budgetCategoryBalance = round(
        budgeted + spend.amount + (rolloverCategories[uuid] || 0),
      );
      parentRows.forEach((row) => {
        row.budgeted = round(row.budgeted + budgeted);
        row.spend = round(row.spend + spend.amount);
        row.balance = round(row.balance + budgetCategoryBalance);
        row.totalLeafCount = (row.totalLeafCount || 0) + 1;
        if (isHidden) {
          row.hiddenLeafCount = (row.hiddenLeafCount || 0) + 1;
          if (budgeted !== 0 || spend.amount !== 0) {
            row.hiddenWithValues = true;
          }
        }
      });

      if (budgetCategoryBalance > 0 || overspendRollover) {
        rollover[uuid] = budgetCategoryBalance;
      } else if (budgetCategoryBalance < 0) {
        rollover.total += budgetCategoryBalance;
      }

      if (!isHidden) {
        cats.push({
          name,
          indentation,
          overspendRollover,
          group: false as const,
          budgeted: round(budgeted),
          spend: round(spend.amount),
          balance: budgetCategoryBalance,
          transactions: spend.transactions,
          uuid,
        });
      }
    }
  });

  groupRows.forEach((row) => {
    const totalLeaves = row.totalLeafCount || 0;
    const hiddenLeaves = row.hiddenLeafCount || 0;
    const allHidden = totalLeaves > 0 && hiddenLeaves === totalLeaves;
    row.allLeafCategoriesHidden = allHidden;
    row.hasHiddenActivity = Boolean(
      (row as BudgetCategoryGroup).indentation > 0 &&
        row.hiddenWithValues &&
        !allHidden,
    );
  });

  return {
    rollover,
    categories: cats,
    total: parentRows[0],
    overspendRolloverState: newOverspendRolloverState,
  };
}

const calcMonth: MonthDataGetter<InterMonthData> = function calcMonth(
  getPrev,
  balance,
  budget,
  categories,
  incomeCategories,
  round,
  defaultOverspendRollover,
  hiddenCategorySet,
): InterMonthData {
  const {
    overspendRolloverState: prevOverspendRolloverState,
    toBudget: prevToBudget,
    available: prevAvailable,
    rollover: { total: overspendPrevMonth, ...rolloverCategories },
  } = getPrev();
  const available = assignAvailable(incomeCategories, prevAvailable, balance);
  const income = available.shift() || {
    amount: 0,
    transactions: [],
  };
  const availableThisMonth = addBudgeted(prevToBudget, income);
  const {
    rollover,
    categories: budgetCategories,
    total,
    overspendRolloverState,
  } = getCategoryRows({
    overspendRolloverState: prevOverspendRolloverState,
    categories,
    balance,
    budget,
    round,
    rolloverCategories,
    defaultOverspendRollover,
    hiddenCategorySet,
  });
  const uncategorized = (balance && balance.uncategorised) || {
    amount: 0,
    transactions: [],
  };
  const toBudget = round(
    availableThisMonth.amount -
      total.budgeted +
      overspendPrevMonth +
      uncategorized.amount,
  );

  return {
    overspendRolloverState,
    toBudget,
    total,
    available,
    income,
    availableThisMonth,
    rollover,
    overspendPrevMonth,
    categories: budgetCategories,
    uncategorized,
  };
};

export function createMonthDataCache() {
  const cache: { [key: string]: MonthDataGetter<MonthData> } = {};
  return function getMonthData(key: string): MonthDataGetter<MonthData> {
    if (!cache[key]) {
      const date = new Date(key);
      cache[key] = memoize((...args) => ({
        key,
        date,
        name: format(date, 'MMMM'),
        get: memoize(calcMonth as any).bind(null, ...args),
      }));
    }
    return cache[key];
  };
}
