import settings from 'electron-settings';
import fs from 'fs';

export type RecentFile = { name: string; file: string };
export type Settings = ReturnType<typeof getSettings>;
export type AppSettings = {
  theme: 'system' | 'light' | 'dark';
  monthColumns: 'auto' | '2' | '3';
  reopenLastBudgets: boolean;
  defaultCurrency: string;
  defaultFractionDigits: number;
  defaultIgnorePending: boolean;
  syncDays: number;
  updateChannel: 'latest' | 'beta' | 'alpha';
  autoCheckUpdates: boolean;
};

const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'system',
  monthColumns: 'auto',
  reopenLastBudgets: true,
  defaultCurrency: 'EUR',
  defaultFractionDigits: 2,
  defaultIgnorePending: false,
  syncDays: 365,
  updateChannel: 'alpha',
  autoCheckUpdates: true,
};

export default function getSettings() {
  function getOpenBudgets(checkExists: boolean = true) {
    return ((settings.get('openBudgets', []) as any) as string[]).filter(
      checkExists ? fs.existsSync : () => true,
    );
  }
  function addOpenBudget(file: string) {
    const open = new Set(getOpenBudgets(false));
    open.add(file);
    settings.set('openBudgets', [...open]);
  }
  function removeOpenBudget(file: string) {
    const open = new Set(getOpenBudgets(false));
    open.delete(file);
    settings.set('openBudgets', [...open]);
  }

  function getRecentFiles(except?: string, checkExists: boolean = true) {
    return ((settings.get('recentFiles', []) as any) as RecentFile[]).filter(
      ({ file }) => {
        if (except && except === file) {
          return false;
        }
        if (checkExists && !fs.existsSync(file)) {
          return false;
        }
        return true;
      },
    );
  }
  function addRecentFile(file: string, name: string) {
    const recent = getRecentFiles(file);

    settings.set('recentFiles', [{ file, name }, ...recent.slice(0, 9)]);
  }
  function watchRecentFiles(cb: (recentFiles: string[]) => void) {
    const obs = settings.watch('recentFiles', cb);

    return obs.dispose.bind(obs);
  }

  function getAppSettings(): AppSettings {
    const stored =
      (settings.get('appSettings', {}) as Partial<AppSettings>) || {};
    return { ...DEFAULT_APP_SETTINGS, ...stored };
  }

  function updateAppSettings(patch: Partial<AppSettings>): AppSettings {
    const next = { ...getAppSettings(), ...patch };
    settings.set('appSettings', next);
    return next;
  }

  return {
    getRecentFiles,
    addRecentFile,
    watchRecentFiles,
    removeOpenBudget,
    getOpenBudgets,
    addOpenBudget,
    getAppSettings,
    updateAppSettings,
  };
}
