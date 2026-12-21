import { IpcMain } from 'electron';
import { join } from 'path';
import { execFile } from 'child_process';
import { parse } from 'plist';
import osascript from './osascript';
import scriptsDir from '../scriptsDir';

const MAX_CONCURRENT_ACCOUNT_EXPORTS = 1;
const INCREMENTAL_SYNC_DAYS = 60;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

type CachedTransactionHistory = {
  fullStartDate: string;
  transactions: any[];
  needsIncrementalRefresh: boolean;
};

function isDbLocked(err: any) {
  return err.stderr && err.stderr.includes('Locked database. (-2720)');
}

function delay(t: number) {
  return new Promise((r) => setTimeout(r, t));
}

/* Yield control back to the event loop before synchronous XML parsing */
function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function formatIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getIncrementalStartDate(fullStartDate: string): string {
  const cutoff = new Date(Date.now() - INCREMENTAL_SYNC_DAYS * MS_PER_DAY);
  const cutoffStr = formatIsoDate(cutoff);
  return cutoffStr > fullStartDate ? cutoffStr : fullStartDate;
}

function extractTransactionDateStr(tx: any): string {
  const rawDate = tx?.bookingDate ?? tx?.valueDate;
  if (rawDate instanceof Date) {
    return formatIsoDate(rawDate);
  }
  if (typeof rawDate === 'string' && rawDate.length >= 10) {
    return rawDate.slice(0, 10);
  }
  return '';
}

/* Strip unused plist metadata fields to minimize Electron IPC serialization overhead */
function slimTransaction(tx: any) {
  if (typeof tx !== 'object' || tx === null) {
    return tx;
  }
  const slim: any = {
    id: tx.id,
    amount: tx.amount,
    currency: tx.currency,
    categoryUuid: tx.categoryUuid,
    accountUuid: tx.accountUuid,
    booked: tx.booked,
    bookingDate: tx.bookingDate,
  };
  if (tx.categoryId !== undefined) slim.categoryId = tx.categoryId;
  if (tx.category !== undefined) slim.category = tx.category;
  if (tx.purpose !== undefined) slim.purpose = tx.purpose;
  if (tx.name !== undefined) slim.name = tx.name;
  if (tx.valueDate !== undefined) slim.valueDate = tx.valueDate;
  return slim;
}

function normalizeAccountExport(raw: any) {
  const rawTxs: any[] = Array.isArray(raw) ? raw : raw?.transactions || [];
  const transactions = rawTxs.map(slimTransaction);
  return { transactions };
}

function removeEmptyAccountGroups(data: unknown) {
  if (!Array.isArray(data)) {
    throw new Error('Unexpectedly got non-array as accounts data');
  }

  return data.filter((rawAccount: unknown) => {
    if (typeof rawAccount !== 'object' || rawAccount === null) {
      throw new Error(`Unexpectedly got ${typeof rawAccount} in accounts data`);
    }

    const { group, icon, name, uuid } = rawAccount as any;

    if (group === undefined && icon === undefined) {
      console.warn(
        'Ignoring account/account-group',
        name || uuid,
        'it is probably empty',
      );
      return false;
    }

    return true;
  });
}

function identify(thing: any) {
  switch (true) {
    case thing.budget !== undefined:
      return `Category "${thing.name}"`;
    case thing.accountNumber !== undefined:
      return `Account "${thing.name}"`;
    default:
      return thing.name || JSON.stringify(thing);
  }
}

function base64Icons(data: unknown) {
  if (!Array.isArray(data)) {
    throw new Error('Unexpectedly got non-array as data');
  }

  return data.map((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) {
      throw new Error('Unexpectedly got non-object in data array');
    }

    const icon: unknown = (entry as any).icon;

    if (!(icon instanceof Buffer)) {
      throw new Error(
        `Unexpectedly got ${typeof icon} as icon in ${identify(entry)}`,
      );
    }

    return {
      ...entry,
      icon: `data:image/png;base64,${icon.toString('base64')}`,
    };
  });
}

/* Run async tasks with a concurrency cap to prevent MoneyMoney SQLite lock contention */
async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex++;
      results[currentIndex] = await worker(items[currentIndex]);
    }
  }

  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    () => runWorker(),
  );
  await Promise.all(workers);
  return results;
}

export default function moneymoneyHandlers(ipcMain: IpcMain) {
  let cachedAccountsPromise: Promise<any> | null = null;
  let cachedCategoriesPromise: Promise<any> | null = null;
  let verifiedMoneyMoneyInstalled = false;

  const inFlightTransactions = new Map<string, Promise<any>>();
  const accountTransactionCache = new Map<string, CachedTransactionHistory>();

  async function ensureMoneyMoneyExists() {
    if (verifiedMoneyMoneyInstalled) {
      return;
    }
    if (
      (
        await osascript(join(scriptsDir, 'moneymoneyExists.applescript'))
      ).trim() !== 'true'
    ) {
      throw new Error('Seems as if MoneyMoney is not installed on your mac');
    }
    verifiedMoneyMoneyInstalled = true;
  }

  function withRetry<T extends (...args: any[]) => Promise<any>>(
    fn: T,
    retry: number = 0,
  ): T {
    return (async (...args: any[]): Promise<any> => {
      try {
        const res = await fn(...args);
        verifiedMoneyMoneyInstalled = true;
        return res;
      } catch (err) {
        if (isDbLocked(err)) {
          if (retry < 3) {
            await delay(retry * 500);
            return withRetry(fn, retry + 1)(...args);
          }
          throw new Error('MoneyMoney database is locked');
        }
        await ensureMoneyMoneyExists();
        throw err;
      }
    }) as any;
  }

  const fetchAccounts = withRetry(async () => {
    const rawXml = await osascript(join(scriptsDir, 'exportAccounts.applescript'));
    await yieldToEventLoop();
    return base64Icons(removeEmptyAccountGroups(parse(rawXml)));
  });

  const fetchCategories = withRetry(async () => {
    const rawXml = await osascript(
      join(scriptsDir, 'exportCategories.applescript'),
    );
    await yieldToEventLoop();
    return base64Icons(parse(rawXml));
  });

  const fetchAccountTransactions = withRetry(
    async (
      accountNumber: string,
      startDate: string,
    ): Promise<{ transactions: any[] }> => {
      const cacheKey = `${accountNumber}|${startDate}`;
      const existing = accountTransactionCache.get(cacheKey);

      /* Perform a fast delta export for recent transactions when refreshing an already loaded account */
      if (existing && existing.needsIncrementalRefresh) {
        const deltaStartDate = getIncrementalStartDate(startDate);
        if (deltaStartDate > startDate) {
          const recentXml = await osascript(
            join(scriptsDir, 'exportTransactions.applescript'),
            accountNumber,
            deltaStartDate,
          );
          await yieldToEventLoop();
          const { transactions: recentTxs } = normalizeAccountExport(
            parse(recentXml),
          );

          const olderTxs = existing.transactions.filter((tx) => {
            const txDate = extractTransactionDateStr(tx);
            return txDate !== '' && txDate < deltaStartDate;
          });

          const merged = [...olderTxs, ...recentTxs];
          accountTransactionCache.set(cacheKey, {
            fullStartDate: startDate,
            transactions: merged,
            needsIncrementalRefresh: false,
          });

          return { transactions: merged };
        }
      }

      const fullXml = await osascript(
        join(scriptsDir, 'exportTransactions.applescript'),
        accountNumber,
        startDate,
      );
      await yieldToEventLoop();
      const { transactions: fullTxs } = normalizeAccountExport(parse(fullXml));

      accountTransactionCache.set(cacheKey, {
        fullStartDate: startDate,
        transactions: fullTxs,
        needsIncrementalRefresh: false,
      });

      return { transactions: fullTxs };
    },
  );

  const fetchTransactions = async (
    accountNumbers: string[],
    startDate: string,
  ) => {
    return mapWithConcurrency(
      accountNumbers,
      MAX_CONCURRENT_ACCOUNT_EXPORTS,
      (accountNumber) => fetchAccountTransactions(accountNumber, startDate),
    );
  };

  /* Invalidate metadata caches and mark transaction history for fast 60-day delta sync */
  ipcMain.handle('MM_CLEAR_CACHE', () => {
    cachedAccountsPromise = null;
    cachedCategoriesPromise = null;
    inFlightTransactions.clear();
    accountTransactionCache.forEach((entry) => {
      entry.needsIncrementalRefresh = true;
    });
  });

  /* Completely clear all cached transaction history (used when opening a file fresh) */
  ipcMain.handle('MM_RESET_FULL_CACHE', () => {
    cachedAccountsPromise = null;
    cachedCategoriesPromise = null;
    inFlightTransactions.clear();
    accountTransactionCache.clear();
  });

  ipcMain.handle('MM_EXPORT_ACCOUNTS', () => {
    if (!cachedAccountsPromise) {
      cachedAccountsPromise = fetchAccounts().catch((err) => {
        cachedAccountsPromise = null;
        throw err;
      });
    }
    return cachedAccountsPromise;
  });

  ipcMain.handle(
    'MM_EXPORT_TRANSACTIONS',
    (_, accountNumbers: string[], startDate: string) => {
      /* Evict stale cache entries if selected accounts or startDate changed in settings */
      const activeKeys = new Set(
        accountNumbers.map((num) => `${num}|${startDate}`),
      );
      Array.from(accountTransactionCache.keys()).forEach((existingKey) => {
        if (!activeKeys.has(existingKey)) {
          accountTransactionCache.delete(existingKey);
        }
      });

      const cacheKey = `${accountNumbers.join(',')}|${startDate}`;
      let pending = inFlightTransactions.get(cacheKey);
      if (!pending) {
        pending = fetchTransactions(accountNumbers, startDate).finally(() => {
          inFlightTransactions.delete(cacheKey);
        });
        inFlightTransactions.set(cacheKey, pending);
      }
      return pending;
    },
  );

  ipcMain.handle('MM_EXPORT_CATEGORIES', () => {
    if (!cachedCategoriesPromise) {
      cachedCategoriesPromise = fetchCategories().catch((err) => {
        cachedCategoriesPromise = null;
        throw err;
      });
    }
    return cachedCategoriesPromise;
  });
  ipcMain.on('MM_OPEN', () => {
    execFile('open', ['-a', 'MoneyMoney']);
  });
}