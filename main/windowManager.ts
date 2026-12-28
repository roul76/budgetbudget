import {
  BrowserWindow,
  IpcMain,
  WebContents,
  App,
  shell,
  OpenExternalOptions,
} from 'electron';
import { join } from 'path';
import { promises as fsPromises } from 'fs';
import { Settings } from '../src/shared/settings';
import { View } from '../src/shared/types';

export type WindowManager = ReturnType<typeof createWindowManager>;
export default function createWindowManager(
  app: App,
  ipcMain: IpcMain,
  settings: Settings,
) {
  const windows: { [key: string]: BrowserWindow } = {};
  const newWindows: BrowserWindow[] = [];
  let appIsQuitting = false;
  app.on('before-quit', () => {
    appIsQuitting = true;
    broadcast('APP_QUITTING');
  });
  app.on('browser-window-created', () => {
    appIsQuitting = false;
  });
  ipcMain.on('CANCEL_QUIT', () => {
    appIsQuitting = false;
    broadcast('APP_QUIT_CANCELED');
  });

  function getFile(win: BrowserWindow | undefined): string | undefined {
    return (Object.entries(windows).find(([_, w]) => w === win) || [])[0];
  }

  function findFile(sender: WebContents) {
    return (Object.entries(windows).find(
      ([_, win]) => !win.isDestroyed() && win.webContents === sender,
    ) || [])[0];
  }

  function getWindow(sender: WebContents) {
    return (
      newWindows.find((win) => !win.isDestroyed() && win.webContents === sender) ||
      (Object.entries(windows).find(
        ([_, win]) => !win.isDestroyed() && win.webContents === sender,
      ) || [])[1]
    );
  }

  function unregisterWindow(win: BrowserWindow | undefined) {
    if (!win) {
      throw new Error(`Unable to de-register window ${win}`);
    }
    const newWinI = newWindows.findIndex((w) => w === win);
    if (newWinI !== -1) {
      const [removed] = newWindows.splice(newWinI, 1);
      return removed;
    }

    const file = getFile(win);
    if (!file) {
      throw new Error(`Unable to de-register window ${win}`);
    }

    settings.removeOpenBudget(file);
    delete windows[file];
    return win;
  }

  function registerWindow(win: BrowserWindow, file?: string) {
    if (file) {
      windows[file] = win;
      settings.addOpenBudget(file);
      app.addRecentDocument(file);
      win.setRepresentedFilename(file);
    } else {
      newWindows.push(win);
    }
  }

  function broadcast(data: any) {
    newWindows.concat(Object.values(windows)).forEach((win) => {
      if (win && !win.isDestroyed()) {
        win.webContents.send(data);
      }
    });
  }

  function createWindow(initialView: View) {
    if (
      (initialView.type === 'budget' || initialView.type === 'settings') &&
      windows[initialView.file]
    ) {
      if (!windows[initialView.file].isDestroyed()) {
        windows[initialView.file].show();
        return;
      }
      delete windows[initialView.file];
    }

    const win = new BrowserWindow({
      width: 1000,
      height: 650,
      /* Ensure sufficient horizontal space so header action buttons never overlap column titles */
      minWidth: 920,
      minHeight: 300,
      titleBarStyle: 'hiddenInset',
      /* Opaque background prevents expensive window-wide vibrancy compositing on Intel GPUs */
      backgroundColor: '#242424',
      webPreferences: {
        enableBlinkFeatures: 'CSSColorSchemeUARendering',
        worldSafeExecuteJavaScript: true,
        enableRemoteModule: true,
        contextIsolation: false,
        nodeIntegration: true,
        /* Prevent background timer throttling from freezing the UI after idle periods */
        backgroundThrottling: false,
      },
    });

    win.on('focus', () => {
      if (!win.isDestroyed()) {
        win.webContents.send('FOCUS');
      }
    });
    win.on('blur', () => {
      if (!win.isDestroyed()) {
        win.webContents.send('BLUR');
      }
    });

    const { SERVER_URL, NODE_ENV } = process.env;
    if (NODE_ENV === 'development') {
      if (!SERVER_URL) {
        throw new Error('Can not open dev window without SERVER_URL');
      }
      win.loadURL(`${SERVER_URL}`);
      win.webContents.openDevTools();
    } else {
      win.loadFile(join(__dirname, '../build/index.html'));
    }

    win.webContents.initialView = initialView;
    if (
      (initialView.type === 'budget' || initialView.type === 'settings') &&
      initialView.file
    ) {
      (win.webContents as any).preloadedInitPromise = fsPromises
        .readFile(initialView.file, 'utf8')
        .then((raw: string) => {
          const parsed = JSON.parse(raw);
          const settings = parsed?.settings;
          let cachedSnapshot: unknown = null;
          if (
            settings &&
            Array.isArray(settings.accounts) &&
            typeof settings.startDate === 'number'
          ) {
            const d = new Date(settings.startDate);
            const startDateStr = `${d.getFullYear()}-${String(
              d.getMonth() + 1,
            ).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            const getSnap = (app as any).getMoneyMoneyCachedSnapshot;
            if (typeof getSnap === 'function') {
              cachedSnapshot = getSnap(settings.accounts, startDateStr);
            }
          }
          return { rawBudget: parsed, cachedSnapshot };
        })
        .catch(() => null);
    }
    broadcast('WINDOW_CREATED');
    registerWindow(win, initialView.file);

    win.once('closed', () => {
      if (!appIsQuitting) {
        try {
          unregisterWindow(win);
        } catch {
          /* Ignore if window was already unregistered */
        }
      }
    });
  }

  ipcMain.handle('INIT', async (ev) => {
    const preloaded = await ((ev.sender as any).preloadedInitPromise || null);
    if (preloaded) {
      return {
        ...ev.sender.initialView,
        preloadedBudget: preloaded.rawBudget,
        preloadedSnapshot: preloaded.cachedSnapshot,
      };
    }
    return ev.sender.initialView;
  });
  ipcMain.on('QUIT', (ev) => {
    const wasQuitting = appIsQuitting;
    const win = getWindow(ev.sender);
    if (win && !win.isDestroyed()) {
      win.close();
    }
    if (wasQuitting) {
      app.quit();
    }
  });
  ipcMain.on('FILE_EDITED', (ev, edited) => {
    const win = getWindow(ev.sender);
    if (win && !win.isDestroyed()) {
      win.setDocumentEdited(edited);
    }
  });
  ipcMain.on('SET_WINDOW_TITLE', (ev, title: string) => {
    const win = getWindow(ev.sender);
    if (win && !win.isDestroyed() && typeof title === 'string') {
      win.setTitle(title || app.name);
    }
  });
  ipcMain.handle(
    'OPEN_EXTERNAL',
    (_, url: string, options: OpenExternalOptions) => {
      shell.openExternal(url, options);
    },
  );
  ipcMain.handle('MENU_FILE_NEW', () => {
    createWindow({ type: 'new' });
  });
  ipcMain.handle('MENU_FILE_WELCOME', () => {
    createWindow({ type: 'welcome' });
  });
  ipcMain.handle('MENU_FILE_OPEN_EXISTING', (_, file: string) => {
    createWindow({ type: 'budget', file });
  });
  ipcMain.on('ABORT_TO_WELCOME', (ev) => {
    const win = getWindow(ev.sender);
    if (!win || win.isDestroyed()) {
      return;
    }
    unregisterWindow(win);
    registerWindow(win, undefined);
    win.setRepresentedFilename('');
    win.setDocumentEdited(false);
  });

  return {
    init() {
      const { reopenLastBudgets } = settings.getAppSettings();
      const previouslyOpen = settings.getOpenBudgets();
      if (reopenLastBudgets && previouslyOpen.length) {
        previouslyOpen.forEach((r) =>
          createWindow({ type: 'budget', file: r }),
        );
      } else {
        createWindow({ type: 'welcome' });
      }
    },
    createWindow,
    getFile,
    findFile,
    updateFile(sender: WebContents, file: string) {
      registerWindow(unregisterWindow(getWindow(sender)), file);
    },
    broadcast,
  };
}
