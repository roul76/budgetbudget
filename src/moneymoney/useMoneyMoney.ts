import { useMemo, useCallback, useState, useRef, useEffect } from 'react';
import { ipcRenderer } from 'electron';
import { consumePreloadedSnapshot } from '../budget/getInitData';
import getTransactions, {
  TransactionsResource,
  filterCurrency,
} from './getTransactions';
import getCategories, {
  CategoryResource,
  splitCurrencyCategories,
} from './getCategories';
import getAccounts, { AccountsResource, filterAccounts } from './getAccounts';
import { Category, InteropAccount, Transaction } from './Types';
import { BudgetState } from '../budget';
import { Resource, useRetryResource } from '../lib';
import format from 'date-fns/format';

const INITIAL_SYNC_DELAY_MS = 650;
const SCROLL_IDLE_COOLDOWN_MS = 180;

function waitForScrollIdle(
  lastScrollTimeRef: { current: number },
  cooldownMs = SCROLL_IDLE_COOLDOWN_MS,
): Promise<void> {
  return new Promise((resolve) => {
    const check = () => {
      const elapsed = performance.now() - lastScrollTimeRef.current;
      if (elapsed >= cooldownMs) {
        resolve();
      } else {
        window.setTimeout(check, Math.max(cooldownMs - elapsed, 20));
      }
    };
    check();
  });
}

function isSameAccountList(a: InteropAccount[] | null, b: InteropAccount[]): boolean {
  if (!a || a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].uuid !== b[i].uuid ||
      a[i].name !== b[i].name ||
      a[i].currency !== b[i].currency ||
      a[i].indentation !== b[i].indentation ||
      a[i].balance.length !== b[i].balance.length ||
      (a[i].balance[0] && b[i].balance[0] && a[i].balance[0][0] !== b[i].balance[0][0])
    ) {
      return false;
    }
  }
  return true;
}

function isSameCategoryList(a: Category[] | null, b: Category[]): boolean {
  if (!a || a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].uuid !== b[i].uuid ||
      a[i].name !== b[i].name ||
      a[i].currency !== b[i].currency ||
      a[i].default !== b[i].default ||
      a[i].group !== b[i].group ||
      a[i].indentation !== b[i].indentation
    ) {
      return false;
    }
  }
  return true;
}

function isSameTransactionList(a: Transaction[] | null, b: Transaction[]): boolean {
  if (!a || a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    const txA = a[i];
    const txB = b[i];
    if (
      txA.id !== txB.id ||
      txA.amount !== txB.amount ||
      txA.categoryUuid !== txB.categoryUuid ||
      txA.accountUuid !== txB.accountUuid ||
      txA.booked !== txB.booked ||
      txA.bookingDate.getTime() !== txB.bookingDate.getTime()
    ) {
      return false;
    }
  }
  return true;
}

export type MoneyMoneyRes = {
  readCategories: CategoryResource;
  readTransactions: TransactionsResource;
  readAccounts: AccountsResource;
  isSyncing: boolean;
  syncError: Error | null;
  blockingError: Error | null;
  hasCachedFallback: boolean;
  continueWithCache: () => void;
  refresh: () => void;
};

type RequiredSettings = Pick<
  BudgetState['settings'],
  'accounts' | 'currency' | 'startDate'
>;

type RawAccountsResource = Resource<InteropAccount[]>;
type RawCategoriesResource = Resource<Category[]>;

type CachedSnapshot = {
  accounts: InteropAccount[] | null;
  categories: Category[] | null;
  transactions: { transactions: Array<Omit<Transaction, 'bookingDate'> & { bookingDate: number | string }> }[] | null;
};

export function useMoneyMoney(initialState: BudgetState): [
  MoneyMoneyRes,
  (settings: RequiredSettings) => void,
] {
  const initialSettings = initialState.settings;
  const [currency, setCurrency] = useState<BudgetState['settings']['currency']>(
    initialSettings.currency,
  );
  const settingsRef = useRef(initialSettings);

  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<Error | null>(null);
  const [blockingError, setBlockingError] = useState<Error | null>(null);
  const [hasCachedFallback, setHasCachedFallback] = useState(false);
  const syncGenerationRef = useRef(0);
  const lastScrollTimeRef = useRef<number>(0);

  useEffect(() => {
    const markUserScrolling = () => {
      lastScrollTimeRef.current = performance.now();
    };
    window.addEventListener('wheel', markUserScrolling, { passive: true, capture: true });
    window.addEventListener('scroll', markUserScrolling, { passive: true, capture: true });
    return () => {
      window.removeEventListener('wheel', markUserScrolling, true);
      window.removeEventListener('scroll', markUserScrolling, true);
    };
  }, []);

  const preloadedSnapRef = useRef<CachedSnapshot | null | undefined>(undefined);
  if (preloadedSnapRef.current === undefined) {
    preloadedSnapRef.current = consumePreloadedSnapshot() as CachedSnapshot | null;
  }

  const currentAccountsRef = useRef<InteropAccount[] | null>(
    preloadedSnapRef.current?.accounts ?? null,
  );
  const currentCategoriesRef = useRef<Category[] | null>(
    preloadedSnapRef.current?.categories ?? null,
  );
  const currentTransactionsRef = useRef<Transaction[] | null>(null);

  const [readAccounts, setAccountsRes] = useState<RawAccountsResource>(() => {
    const accs = preloadedSnapRef.current?.accounts;
    return accs ? () => accs : getAccounts();
  });
  const [readCategories, setCategoriesRes] = useState<RawCategoriesResource>(() => {
    const cats = preloadedSnapRef.current?.categories;
    return cats ? () => cats : getCategories();
  });
  const [readTransactions, setTransactionsRes] = useState<TransactionsResource>(() => {
    const snap = preloadedSnapRef.current;
    if (snap?.accounts && snap?.categories && snap?.transactions) {
      const hydratedTxs: Transaction[] = snap.transactions.reduce<Transaction[]>(
        (acc, group) =>
          acc.concat(
            group.transactions.map((tx) => ({
              ...tx,
              bookingDate: new Date(tx.bookingDate),
            })),
          ),
        [],
      );
      currentTransactionsRef.current = hydratedTxs;
      return () => hydratedTxs;
    }
    return getTransactions(Promise.resolve(initialSettings));
  });

  const startStaleWhileRevalidateSync = useCallback(
    async (
      targetSettings: RequiredSettings,
      clearMetaCache: boolean,
      initialDelayMs = 0,
    ) => {
      const gen = ++syncGenerationRef.current;
      setBlockingError(null);
      setSyncError(null);

      const startDateStr = format(new Date(targetSettings.startDate), 'yyyy-MM-dd');
      const wasPreloaded = Boolean(preloadedSnapRef.current);
      let snapshot: CachedSnapshot | null = preloadedSnapRef.current ?? null;
      preloadedSnapRef.current = null;
      if (!snapshot) {
        try {
          snapshot = (await ipcRenderer.invoke(
            'MM_GET_CACHED_SNAPSHOT',
            targetSettings.accounts,
            startDateStr,
          )) as CachedSnapshot | null;
        } catch {
          snapshot = null;
        }
      }

      if (gen !== syncGenerationRef.current) {
        return;
      }

      const cachedAccounts = snapshot?.accounts ?? null;
      const cachedCategories = snapshot?.categories ?? null;
      const cachedTransactions = snapshot?.transactions ?? null;
      const hasCache = Boolean(
        cachedAccounts && cachedCategories && cachedTransactions,
      );
      setHasCachedFallback(hasCache);

      if (hasCache && cachedAccounts && cachedCategories && cachedTransactions && !wasPreloaded) {
        /* Immediately hydrate UI from encrypted cache only if data actually differs */
        if (!isSameAccountList(currentAccountsRef.current, cachedAccounts)) {
          currentAccountsRef.current = cachedAccounts;
          setAccountsRes(() => () => cachedAccounts);
        }
        if (!isSameCategoryList(currentCategoriesRef.current, cachedCategories)) {
          currentCategoriesRef.current = cachedCategories;
          setCategoriesRes(() => () => cachedCategories);
        }
        const hydratedTxs: Transaction[] = cachedTransactions.reduce<Transaction[]>(
          (acc, group) =>
            acc.concat(
              group.transactions.map((tx) => ({
                ...tx,
                bookingDate: new Date(tx.bookingDate),
              })),
            ),
          [],
        );
        if (!isSameTransactionList(currentTransactionsRef.current, hydratedTxs)) {
          currentTransactionsRef.current = hydratedTxs;
          setTransactionsRes(() => () => hydratedTxs);
        }
      }

      if (hasCache && initialDelayMs > 0) {
        await new Promise((r) => window.setTimeout(r, initialDelayMs));
        if (gen !== syncGenerationRef.current) {
          return;
        }
        await waitForScrollIdle(lastScrollTimeRef);
        if (gen !== syncGenerationRef.current) {
          return;
        }
      }

      if (clearMetaCache) {
        await ipcRenderer.invoke('MM_CLEAR_CACHE').catch(() => {});
      }

      setIsSyncing(true);
      try {
        /* Run AppleScript exports sequentially with brief yields so MoneyMoney and UI scrolling stay responsive */
        const freshAccounts = (await ipcRenderer.invoke(
          'MM_EXPORT_ACCOUNTS',
        )) as InteropAccount[];
        if (gen !== syncGenerationRef.current) {
          return;
        }
        await new Promise((r) => window.setTimeout(r, 40));

        const freshCategories = (await ipcRenderer.invoke(
          'MM_EXPORT_CATEGORIES',
        )) as Category[];
        if (gen !== syncGenerationRef.current) {
          return;
        }
        await new Promise((r) => window.setTimeout(r, 40));

        const freshTxsRes = getTransactions(Promise.resolve(targetSettings));
        let freshTxs: Transaction[] = [];
        /* Resolve fresh transactions promise by invoking underlying resource */
        await new Promise<void>((resolve, reject) => {
          try {
            freshTxs = freshTxsRes();
            resolve();
          } catch (pOrErr: unknown) {
            if (
              pOrErr &&
              typeof (pOrErr as Promise<unknown>).then === 'function'
            ) {
              (pOrErr as Promise<unknown>).then((res: any) => {
                freshTxs = res || freshTxsRes();
                resolve();
              }, reject);
            } else {
              reject(pOrErr);
            }
          }
        });

        if (gen !== syncGenerationRef.current) {
          return;
        }

        const accountsChanged = !isSameAccountList(currentAccountsRef.current, freshAccounts);
        const categoriesChanged = !isSameCategoryList(currentCategoriesRef.current, freshCategories);
        const transactionsChanged = !isSameTransactionList(currentTransactionsRef.current, freshTxs);

        /* Wait until active trackpad/wheel scrolling pauses before committing any heavy table re-render */
        if (accountsChanged || categoriesChanged || transactionsChanged) {
          await waitForScrollIdle(lastScrollTimeRef);
          if (gen !== syncGenerationRef.current) {
            return;
          }
        }

        if (accountsChanged) {
          currentAccountsRef.current = freshAccounts;
          setAccountsRes(() => () => freshAccounts);
        }
        if (categoriesChanged) {
          currentCategoriesRef.current = freshCategories;
          setCategoriesRes(() => () => freshCategories);
        }
        if (transactionsChanged) {
          currentTransactionsRef.current = freshTxs;
          setTransactionsRes(() => () => freshTxs);
        }
        setSyncError(null);
        setBlockingError(null);
      } catch (err: unknown) {
        if (gen !== syncGenerationRef.current) {
          return;
        }
        const errorObj = err instanceof Error ? err : new Error(String(err));
        if (hasCache) {
          /* Offer user choice: continue with cached data or retry live sync */
          setSyncError(errorObj);
        } else {
          /* No cache available: allow retry or aborting open/create action */
          setBlockingError(errorObj);
        }
      } finally {
        if (gen === syncGenerationRef.current) {
          setIsSyncing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    startStaleWhileRevalidateSync(initialSettings, false, INITIAL_SYNC_DELAY_MS);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, []);

  const refreshAll = useCallback(() => {
    startStaleWhileRevalidateSync(settingsRef.current, true, 0);
  }, [startStaleWhileRevalidateSync]);

  const continueWithCache = useCallback(() => {
    setSyncError(null);
    setBlockingError(null);
  }, []);

  const readRetryAccounts = useRetryResource(readAccounts, refreshAll);
  const readFilteredAccounts = useCallback(
    () => filterAccounts(currency, readRetryAccounts()),
    [currency, readRetryAccounts],
  );

  const readRetryCategories = useRetryResource(readCategories, refreshAll);
  const readSplitCategories = useCallback(
    () => splitCurrencyCategories(currency, readRetryCategories()),
    [currency, readRetryCategories],
  );

  const readRetryTransactions = useRetryResource(readTransactions, refreshAll);
  const readFilteredTransactions = useCallback(
    () => filterCurrency(currency, readRetryTransactions()),
    [currency, readRetryTransactions],
  );

  const updateSettings = useCallback((newSettings: RequiredSettings) => {
    setCurrency(newSettings.currency);
    const oldSettings = settingsRef.current;
    settingsRef.current = { ...oldSettings, ...newSettings };
    if (
      oldSettings.accounts !== newSettings.accounts ||
      oldSettings.startDate !== newSettings.startDate
    ) {
      startStaleWhileRevalidateSync(newSettings, false, 0);
    }
  }, [startStaleWhileRevalidateSync]);

  const moneyMoney = useMemo(
    (): MoneyMoneyRes => ({
      readAccounts: readFilteredAccounts,
      readCategories: readSplitCategories,
      readTransactions: readFilteredTransactions,
      isSyncing,
      syncError,
      blockingError,
      hasCachedFallback,
      continueWithCache,
      refresh: refreshAll,
    }),
    [
      readFilteredAccounts,
      readSplitCategories,
      readFilteredTransactions,
      isSyncing,
      syncError,
      blockingError,
      hasCachedFallback,
      continueWithCache,
      refreshAll,
    ],
  );
  return [moneyMoney, updateSettings];
}
