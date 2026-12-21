import { Transaction, AmountWithTransactions, Balances } from './Types';

/* Fast YYYY-MM key generation avoiding per-transaction date-fns format() parsing overhead */
function fastMonthKey(date: Date): string {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  return month < 10 ? `${year}-0${month}` : `${year}-${month}`;
}

export default function calculateBalances(
  transactions: Transaction[],
  defaultCategoryIds: string[],
  ignorePendingTransactions: boolean,
): Balances {
  const defaultCategorySet = new Set(defaultCategoryIds);
  const balances: Balances = {};

  for (let i = 0; i < transactions.length; i++) {
    const transaction = transactions[i];
    if (!transaction.booked && ignorePendingTransactions) {
      continue;
    }

    const key = fastMonthKey(transaction.bookingDate);
    let balance = balances[key];
    if (!balance) {
      balance = {
        total: 0,
        categories: {},
        uncategorised: {
          amount: 0,
          transactions: [],
        },
      };
      balances[key] = balance;
    }

    balance.total += transaction.amount;

    const categoryId = transaction.categoryUuid;
    let bucket: AmountWithTransactions;

    if (defaultCategorySet.has(categoryId)) {
      bucket = balance.uncategorised;
    } else {
      bucket = balance.categories[categoryId];
      if (!bucket) {
        bucket = {
          amount: 0,
          transactions: [],
        };
        balance.categories[categoryId] = bucket;
      }
    }

    bucket.amount += transaction.amount;
    bucket.transactions.push(transaction);
  }

  return balances;
}
