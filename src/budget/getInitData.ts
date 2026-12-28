import { ipcRenderer } from 'electron';
import { readFile as rf } from 'fs';
import { promisify } from 'util';
import { createResource, Resource } from '../lib';
import { View } from '../shared/types';
import { INITIAL_STATE } from './budgetReducer';
import { validateBudgetState, BudgetState } from './Types';

const readFile = promisify(rf);
type InitData = [View['type'], BudgetState];
export type InitRes = Resource<InitData>;

let preloadedMoneyMoneySnapshot: any = null;
export function consumePreloadedSnapshot() {
  const snap = preloadedMoneyMoneySnapshot;
  preloadedMoneyMoneySnapshot = null;
  return snap;
}

async function getInitData(): Promise<InitData> {
  const init = (await ipcRenderer.invoke('INIT')) as View & {
    preloadedBudget?: unknown;
    preloadedSnapshot?: unknown;
  };

  switch (init.type) {
    case 'welcome':
    case 'new':
      return [init.type, INITIAL_STATE];
    case 'budget':
    case 'settings': {
      if (init.preloadedSnapshot) {
        preloadedMoneyMoneySnapshot = init.preloadedSnapshot;
      }
      const raw = init.preloadedBudget
        ? init.preloadedBudget
        : JSON.parse((await readFile(init.file)).toString());
      return [
        init.type,
        validateBudgetState(raw),
      ];
    }
  }
}

export const initialInitData = getInitData();
export const initialInitDataRes = createResource(initialInitData);
export default function createInitDataRes() {
  return createResource(getInitData());
}
