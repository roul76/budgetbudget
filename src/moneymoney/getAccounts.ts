import { Account, InteropAccount } from './Types';
import { ipcRenderer } from 'electron';
import { createResource, Resource } from '../lib';
import memoizeOne from 'memoize-one';

export const filterAccounts = memoizeOne(
  (currency: string, interopAccounts: InteropAccount[]): Account[] => {
    const filtered: Account[] = [];

    for (let i = 0; i < interopAccounts.length; i++) {
      const {
        accountNumber,
        balance,
        currency: accountCurrency,
        name,
        indentation,
        uuid,
        icon,
        group,
        portfolio,
      } = interopAccounts[i];

      if (accountCurrency !== currency) {
        continue;
      }

      const currencyBalance = balance.find(([_, c]) => c === currency);
      if (!currencyBalance) {
        continue;
      }

      filtered.push({
        uuid,
        icon,
        group,
        indentation,
        portfolio,
        name,
        number: accountNumber,
        balance: currencyBalance[0],
      });
    }

    return filtered;
  },
);

function fastValidateAccounts(data: unknown): InteropAccount[] {
  if (!Array.isArray(data)) {
    throw new Error('Unexpectedly got non-array as accounts');
  }

  for (let i = 0; i < data.length; i++) {
    const acc = data[i];
    if (
      typeof acc !== 'object' ||
      acc === null ||
      typeof acc.accountNumber !== 'string' ||
      typeof acc.name !== 'string' ||
      !Array.isArray(acc.balance) ||
      typeof acc.currency !== 'string' ||
      typeof acc.group !== 'boolean' ||
      typeof acc.indentation !== 'number' ||
      typeof acc.icon !== 'string' ||
      typeof acc.portfolio !== 'boolean' ||
      typeof acc.uuid !== 'string'
    ) {
      throw new Error(`Invalid account shape at index ${i}`);
    }
  }

  return data as InteropAccount[];
}

export type AccountsResource = Resource<Account[]>;
export async function getAccounts(): Promise<InteropAccount[]> {
  const probablyAccounts = await ipcRenderer.invoke('MM_EXPORT_ACCOUNTS');
  return fastValidateAccounts(probablyAccounts);
}

export default function getInteropAccountsResource(): Resource<
  InteropAccount[]
> {
  return createResource(async () => getAccounts());
}
