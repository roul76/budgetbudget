import { app, IpcMain } from 'electron';
import { join } from 'path';
import { existsSync, mkdirSync, promises as fsPromises, readFileSync, renameSync, unlinkSync, writeFileSync } from 'fs';
import { execFile } from 'child_process';
import { parse } from 'plist';
import osascript from './osascript';
import scriptsDir from '../scriptsDir';
import getSettings from '../../src/shared/settings';
import {
  decryptCachePayload,
  encryptCachePayload,
  excludeFromTimeMachine,
} from './cacheCrypto';

const DEFAULT_INCREMENTAL_SYNC_DAYS = 365;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const ACCOUNT_DELIMITER = '===ACCOUNT===';
const CACHE_SCHEMA_VERSION = 1;
const MAX_CACHED_ACCOUNT_HISTORIES = 30;
const METADATA_CACHE_FILE = 'metadata-cache-v1.enc';

type SlimTransaction = {
  id: number;
  amount: number;
  currency: string;
  categoryUuid: string;
  accountUuid: string;
  booked: boolean;
  bookingDate: number;
};

type CachedTransactionHistory = {
  fullStartDate: string;
  transactions: SlimTransaction[];
  needsIncrementalRefresh: boolean;
};

type CachedMetadata = {
  accounts?: unknown[];
  categories?: unknown[];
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
  const rawSyncDays = getSettings().getAppSettings().syncDays;
  const syncDays = Math.max(1, Math.min(3650, rawSyncDays || DEFAULT_INCREMENTAL_SYNC_DAYS));
  const cutoff = new Date(Date.now() - syncDays * MS_PER_DAY);
  const cutoffStr = formatIsoDate(cutoff);
  return cutoffStr > fullStartDate ? cutoffStr : fullStartDate;
}

function extractTransactionDateStr(tx: SlimTransaction): string {
  if (typeof tx.bookingDate === 'number' && !Number.isNaN(tx.bookingDate)) {
    return formatIsoDate(new Date(tx.bookingDate));
  }
  return '';
}

function decodeXmlEntities(str: string): string {
  if (str.indexOf('&') === -1) {
    return str;
  }
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

/* Skip over nested <dict> or <array> container values so inner keys never overwrite outer transaction fields */
function skipContainerTag(xml: string, openPos: number, tagName: string, limit: number): number {
  const openToken = `<${tagName}`;
  const closeToken = `</${tagName}>`;
  let depth = 1;
  let searchPos = openPos + openToken.length + 1;
  while (depth > 0 && searchPos < limit) {
    const nextOpen = xml.indexOf(openToken, searchPos);
    const nextClose = xml.indexOf(closeToken, searchPos);
    if (nextClose === -1 || nextClose >= limit) {
      return limit;
    }
    if (nextOpen !== -1 && nextOpen < nextClose) {
      depth++;
      searchPos = nextOpen + openToken.length;
    } else {
      depth--;
      searchPos = nextClose + closeToken.length;
    }
  }
  return searchPos;
}

/* Fast single-pass parser extracting only the 7 required fields without building an xmldom tree */
function fastParseTransactionsPlist(xml: string): SlimTransaction[] {
  const txKeyIdx = xml.indexOf('<key>transactions</key>');
  const startSearch = txKeyIdx !== -1 ? txKeyIdx : 0;
  const arrayStart = xml.indexOf('<array>', startSearch);
  if (arrayStart === -1) {
    return [];
  }

  const transactions: SlimTransaction[] = [];
  let pos = arrayStart + 7;
  const len = xml.length;

  while (pos < len) {
    const nextDict = xml.indexOf('<dict>', pos);
    const arrayEnd = xml.indexOf('</array>', pos);
    if (nextDict === -1 || (arrayEnd !== -1 && arrayEnd < nextDict)) {
      break;
    }

    let dictEnd = xml.indexOf('</dict>', nextDict + 6);
    if (dictEnd === -1) {
      break;
    }
    let nestedCheck = xml.indexOf('<dict>', nextDict + 6);
    while (nestedCheck !== -1 && nestedCheck < dictEnd) {
      const nextClose = xml.indexOf('</dict>', dictEnd + 7);
      if (nextClose === -1) {
        break;
      }
      dictEnd = nextClose;
      nestedCheck = xml.indexOf('<dict>', nestedCheck + 6);
    }

    let id = 0;
    let amount = 0;
    let currency = '';
    let categoryUuid = '';
    let accountUuid = '';
    let booked = false;
    let bookingDate = NaN;
    let hasId = false;

    let cursor = nextDict + 6;
    while (cursor < dictEnd) {
      const keyOpen = xml.indexOf('<key>', cursor);
      if (keyOpen === -1 || keyOpen >= dictEnd) {
        break;
      }
      const keyClose = xml.indexOf('</key>', keyOpen + 5);
      if (keyClose === -1 || keyClose >= dictEnd) {
        break;
      }
      const key = xml.slice(keyOpen + 5, keyClose);
      cursor = keyClose + 6;

      while (cursor < dictEnd && xml.charCodeAt(cursor) <= 32) {
        cursor++;
      }
      if (cursor >= dictEnd || xml.charCodeAt(cursor) !== 60) {
        continue;
      }

      const tagEnd = xml.indexOf('>', cursor);
      if (tagEnd === -1 || tagEnd > dictEnd) {
        break;
      }

      if (xml.charCodeAt(tagEnd - 1) === 47) {
        if (key === 'booked') {
          booked = xml.startsWith('<true', cursor);
        }
        cursor = tagEnd + 1;
        continue;
      }

      const tagName = xml.slice(cursor + 1, tagEnd);
      if (tagName === 'dict' || tagName === 'array') {
        cursor = skipContainerTag(xml, cursor, tagName, dictEnd);
        continue;
      }

      const closeTag = `</${tagName}>`;
      const valEnd = xml.indexOf(closeTag, tagEnd + 1);
      if (valEnd === -1 || valEnd > dictEnd) {
        break;
      }

      switch (key) {
        case 'id':
          id = Number(xml.slice(tagEnd + 1, valEnd));
          hasId = true;
          break;
        case 'amount':
          amount = Number(xml.slice(tagEnd + 1, valEnd));
          break;
        case 'currency':
          currency = decodeXmlEntities(xml.slice(tagEnd + 1, valEnd));
          break;
        case 'categoryUuid':
          categoryUuid = xml.slice(tagEnd + 1, valEnd);
          break;
        case 'accountUuid':
          accountUuid = xml.slice(tagEnd + 1, valEnd);
          break;
        case 'bookingDate':
          bookingDate = Date.parse(xml.slice(tagEnd + 1, valEnd));
          break;
      }

      cursor = valEnd + closeTag.length;
    }

    if (hasId && !Number.isNaN(bookingDate)) {
      transactions.push({
        id,
        amount,
        currency,
        categoryUuid,
        accountUuid,
        booked,
        bookingDate,
      });
    }

    pos = dictEnd + 7;
  }

  return transactions;
}

function parseBatchTransactionsOutput(rawOutput: string): Map<string, SlimTransaction[]> {
  const result = new Map<string, SlimTransaction[]>();
  const sections = rawOutput.split(ACCOUNT_DELIMITER);
  for (let i = 1; i < sections.length; i++) {
    const section = sections[i];
    const newlineIdx = section.indexOf('\n');
    if (newlineIdx === -1) {
      continue;
    }
    const accountNumber = section.slice(0, newlineIdx).trim();
    const xml = section.slice(newlineIdx + 1);
    result.set(accountNumber, fastParseTransactionsPlist(xml));
  }
  return result;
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

export default function moneymoneyHandlers(ipcMain: IpcMain) {
  let cachedAccountsPromise: Promise<any> | null = null;
  let cachedCategoriesPromise: Promise<any> | null = null;
  let verifiedMoneyMoneyInstalled = false;

  const inFlightTransactions = new Map<string, Promise<any>>();
  const accountTransactionCache = new Map<string, CachedTransactionHistory>();
  let diskMetadataCache: CachedMetadata = {};
  let lastSavedMetadataJson = '';
  let cacheWriteQueue: Promise<void> = Promise.resolve();

  let cacheDirPrepared = false;

  function getCacheDir(): string {
    const cacheDir = join(app.getPath('userData'), 'cache');
    if (!existsSync(cacheDir)) {
      mkdirSync(cacheDir, { recursive: true, mode: 0o700 });
      cacheDirPrepared = false;
    }
    if (!cacheDirPrepared) {
      excludeFromTimeMachine(cacheDir);
      cacheDirPrepared = true;
    }
    return cacheDir;
  }

  function getDiskCachePath(): string {
    return join(getCacheDir(), 'transactions-cache-v1.enc');
  }

  function getMetadataCachePath(): string {
    return join(getCacheDir(), METADATA_CACHE_FILE);
  }

  function getLegacyPlaintextCachePath(): string {
    return join(getCacheDir(), 'transactions-cache-v1.json');
  }

  function removeFileIfExists(filePath: string) {
    try {
      if (existsSync(filePath)) {
        unlinkSync(filePath);
      }
    } catch (err) {
      console.warn(`Failed to remove cache file ${filePath}:`, err);
    }
  }

  function loadDiskCache() {
    const cachePath = getDiskCachePath();
    const legacyPath = getLegacyPlaintextCachePath();

    try {
      let serialized: string | null = null;

      if (existsSync(cachePath)) {
        const encryptedPayload = readFileSync(cachePath);
        serialized = decryptCachePayload(encryptedPayload);
      } else if (existsSync(legacyPath)) {
        /* Migrate legacy unencrypted cache file and delete plaintext copy */
        serialized = readFileSync(legacyPath, 'utf8');
      }

      if (!serialized) {
        removeFileIfExists(legacyPath);
        return;
      }

      const raw = JSON.parse(serialized);
      if (raw?.version !== CACHE_SCHEMA_VERSION || typeof raw.entries !== 'object' || raw.entries === null) {
        removeFileIfExists(legacyPath);
        return;
      }
      for (const [key, entry] of Object.entries(raw.entries as Record<string, CachedTransactionHistory>)) {
        if (entry && typeof entry.fullStartDate === 'string' && Array.isArray(entry.transactions)) {
          accountTransactionCache.set(key, {
            fullStartDate: entry.fullStartDate,
            transactions: entry.transactions,
            needsIncrementalRefresh: true,
          });
        }
      }

      if (!existsSync(cachePath) && accountTransactionCache.size > 0) {
        saveDiskCache();
        removeFileIfExists(legacyPath);
      } else {
        removeFileIfExists(legacyPath);
      }
    } catch (err) {
      console.warn('Failed to load encrypted MoneyMoney transaction cache; resetting cache:', err);
      accountTransactionCache.clear();
      removeFileIfExists(cachePath);
      removeFileIfExists(legacyPath);
    }
  }

  function enqueueAsyncEncryptedWrite(targetPath: string, payloadBuilder: () => string, onSuccess?: () => void) {
    cacheWriteQueue = cacheWriteQueue.then(
      () =>
        new Promise<void>((resolve) => {
          setImmediate(async () => {
            const tmpPath = `${targetPath}.tmp`;
            try {
              const serialized = payloadBuilder();
              const encrypted = encryptCachePayload(serialized);
              await fsPromises.writeFile(tmpPath, encrypted, { mode: 0o600 });
              await fsPromises.rename(tmpPath, targetPath);
              if (onSuccess) {
                onSuccess();
              }
            } catch (err) {
              removeFileIfExists(tmpPath);
              console.warn(`Failed to write encrypted cache ${targetPath}:`, err);
            } finally {
              resolve();
            }
          });
        }),
    );
  }

  function saveDiskCache(): void {
    const cachePath = getDiskCachePath();
    const snapshotEntries: Record<string, CachedTransactionHistory> = {};
    accountTransactionCache.forEach((value, key) => {
      snapshotEntries[key] = {
        fullStartDate: value.fullStartDate,
        transactions: value.transactions.slice(),
        needsIncrementalRefresh: value.needsIncrementalRefresh,
      };
    });
    enqueueAsyncEncryptedWrite(
      cachePath,
      () => JSON.stringify({ version: CACHE_SCHEMA_VERSION, entries: snapshotEntries }),
      () => removeFileIfExists(getLegacyPlaintextCachePath()),
    );
  }

  function loadMetadataDiskCache() {
    const metaPath = getMetadataCachePath();
    try {
      if (!existsSync(metaPath)) {
        return;
      }
      const decrypted = decryptCachePayload(readFileSync(metaPath));
      const parsed = JSON.parse(decrypted);
      if (parsed && typeof parsed === 'object') {
        diskMetadataCache = parsed;
        lastSavedMetadataJson = JSON.stringify(parsed);
      }
    } catch (err) {
      console.warn('Failed to load encrypted MoneyMoney metadata cache:', err);
      diskMetadataCache = {};
      lastSavedMetadataJson = '';
      removeFileIfExists(metaPath);
    }
  }

  function saveMetadataDiskCache() {
    const serialized = JSON.stringify(diskMetadataCache);
    if (serialized === lastSavedMetadataJson) {
      return;
    }
    lastSavedMetadataJson = serialized;
    const metaPath = getMetadataCachePath();
    enqueueAsyncEncryptedWrite(metaPath, () => serialized);
  }

  loadDiskCache();
  loadMetadataDiskCache();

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
          if (retry < 1) {
            await delay(150);
            return withRetry(fn, retry + 1)(...args);
          }
          throw new Error('MoneyMoney database is locked');
        }
        await ensureMoneyMoneyExists();
        throw err;
      }
    }) as any;
  }

  function parseAccountsFromXml(rawXml: string) {
    return base64Icons(removeEmptyAccountGroups(parse(rawXml)));
  }

  function parseCategoriesFromXml(rawXml: string) {
    return base64Icons(parse(rawXml));
  }

  const fetchAccounts = withRetry(async () => {
    const result = parseAccountsFromXml(
      await osascript(join(scriptsDir, 'exportAccounts.applescript')),
    );
    diskMetadataCache.accounts = result;
    saveMetadataDiskCache();
    return result;
  });

  const fetchCategories = withRetry(async () => {
    const result = parseCategoriesFromXml(
      await osascript(join(scriptsDir, 'exportCategories.applescript')),
    );
    diskMetadataCache.categories = result;
    saveMetadataDiskCache();
    return result;
  });

  const runBatchExport = withRetry(
    async (
      startDate: string,
      accountNumbers: string[],
    ): Promise<Map<string, SlimTransaction[]>> => {
      if (accountNumbers.length === 0) {
        return new Map();
      }
      return parseBatchTransactionsOutput(
        await osascript(
          join(scriptsDir, 'exportTransactions.applescript'),
          startDate,
          ...accountNumbers,
        ),
      );
    },
  );

  const fetchTransactions = async (
    accountNumbers: string[],
    startDate: string,
  ): Promise<{ transactions: SlimTransaction[] }[]> => {
    const deltaStartDate = getIncrementalStartDate(startDate);
    const fullExportAccounts: string[] = [];
    const deltaExportAccounts: string[] = [];

    for (const accountNumber of accountNumbers) {
      const cacheKey = `${accountNumber}|${startDate}`;
      const existing = accountTransactionCache.get(cacheKey);
      if (
        existing &&
        existing.needsIncrementalRefresh &&
        deltaStartDate > startDate
      ) {
        deltaExportAccounts.push(accountNumber);
      } else {
        fullExportAccounts.push(accountNumber);
      }
    }

    if (fullExportAccounts.length > 0) {
      const fullMap = await runBatchExport(startDate, fullExportAccounts);
      for (const accountNumber of fullExportAccounts) {
        const cacheKey = `${accountNumber}|${startDate}`;
        const fullTxs = fullMap.get(accountNumber) || [];
        accountTransactionCache.set(cacheKey, {
          fullStartDate: startDate,
          transactions: fullTxs,
          needsIncrementalRefresh: false,
        });
      }
    }

    if (deltaExportAccounts.length > 0) {
      const deltaMap = await runBatchExport(deltaStartDate, deltaExportAccounts);
      for (const accountNumber of deltaExportAccounts) {
        const cacheKey = `${accountNumber}|${startDate}`;
        const existing = accountTransactionCache.get(cacheKey);
        const recentTxs = deltaMap.get(accountNumber) || [];
        const olderTxs = existing
          ? existing.transactions.filter((tx) => {
              const txDate = extractTransactionDateStr(tx);
              return txDate !== '' && txDate < deltaStartDate;
            })
          : [];
        const merged = [...olderTxs, ...recentTxs];
        accountTransactionCache.set(cacheKey, {
          fullStartDate: startDate,
          transactions: merged,
          needsIncrementalRefresh: false,
        });
      }
    }

    if (fullExportAccounts.length > 0 || deltaExportAccounts.length > 0) {
      saveDiskCache();
    }

    return accountNumbers.map((accountNumber) => {
      const cacheKey = `${accountNumber}|${startDate}`;
      return {
        transactions: accountTransactionCache.get(cacheKey)?.transactions || [],
      };
    });
  };

  /* Invalidate metadata caches and mark transaction history for fast 365-day delta sync */
  ipcMain.handle('MM_CLEAR_CACHE', () => {
    cachedAccountsPromise = null;
    cachedCategoriesPromise = null;
    inFlightTransactions.clear();
    accountTransactionCache.forEach((entry) => {
      entry.needsIncrementalRefresh = true;
    });
  });

  /* Clear in-memory caches on window close while keeping persistent disk cache intact */
  function clearMemoryCache() {
    cachedAccountsPromise = null;
    cachedCategoriesPromise = null;
    inFlightTransactions.clear();
    accountTransactionCache.forEach((entry) => {
      entry.needsIncrementalRefresh = true;
    });
  }

  /* Completely clear all cached transaction history in memory and on disk */
  function clearAllCaches() {
    cachedAccountsPromise = null;
    cachedCategoriesPromise = null;
    inFlightTransactions.clear();
    accountTransactionCache.clear();
    diskMetadataCache = {};
    lastSavedMetadataJson = '';
    removeFileIfExists(getMetadataCachePath());
    removeFileIfExists(`${getMetadataCachePath()}.tmp`);
    const cachePath = getDiskCachePath();
    removeFileIfExists(cachePath);
    removeFileIfExists(`${cachePath}.tmp`);
    removeFileIfExists(getLegacyPlaintextCachePath());
  }

  ipcMain.handle('MM_RESET_FULL_CACHE', clearAllCaches);

  function getCachedSnapshot(accountNumbers: string[], startDate: string) {
    const hasAccounts =
      Array.isArray(diskMetadataCache.accounts) &&
      diskMetadataCache.accounts.length > 0;
    const hasCategories =
      Array.isArray(diskMetadataCache.categories) &&
      diskMetadataCache.categories.length > 0;
    const transactionsByAccount = accountNumbers.map((accountNumber) => {
      const entry = accountTransactionCache.get(`${accountNumber}|${startDate}`);
      return entry ? entry.transactions : null;
    });
    const hasTransactions =
      accountNumbers.length === 0 ||
      transactionsByAccount.every((txs) => Array.isArray(txs));
    return {
      accounts: hasAccounts ? diskMetadataCache.accounts : null,
      categories: hasCategories ? diskMetadataCache.categories : null,
      transactions: hasTransactions
        ? transactionsByAccount.map((txs) => ({ transactions: txs || [] }))
        : null,
    };
  }

  (app as any).getMoneyMoneyCachedSnapshot = getCachedSnapshot;

  ipcMain.handle(
    'MM_GET_CACHED_SNAPSHOT',
    (_, accountNumbers: string[], startDate: string) => {
      return getCachedSnapshot(accountNumbers, startDate);
    },
  );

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
      /* Keep histories across multiple budget files up to a generous LRU-style cap */
      while (accountTransactionCache.size > MAX_CACHED_ACCOUNT_HISTORIES) {
        const oldestKey = accountTransactionCache.keys().next().value;
        if (oldestKey !== undefined) {
          accountTransactionCache.delete(oldestKey);
        } else {
          break;
        }
      }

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

  return { clearMemoryCache, clearAllCaches };
}
