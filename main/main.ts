import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  nativeTheme,
  systemPreferences,
} from 'electron';
import createWindowManager from './windowManager';
import createOpenFile from './createOpenFileHandler';
import disableUnused from './disableUnused';
import { createDefaultMenu } from './defaultMenu';
import registerSave from './registerSave';
import moneymoneyHandlers from './moneymoney/handlers';
import getSettings from '../src/shared/settings';
import { autoUpdater } from 'electron-updater';
import { openAboutWindow } from './aboutWindow';
import { openSettingsWindow } from './settingsWindow';

/* Prevent CALayer overlay errors on Intel Macs while keeping GPU-composited animations smooth */
app.commandLine.appendSwitch('disable-mac-overlays');

export default function main() {
  disableUnused(app);
  const settings = getSettings();
  const appSettings = settings.getAppSettings();
  nativeTheme.themeSource = appSettings.theme;
  autoUpdater.channel = appSettings.updateChannel;
  if (appSettings.autoCheckUpdates) {
    autoUpdater.checkForUpdatesAndNotify();
  }
  const windowManager = createWindowManager(app, ipcMain, settings);
  windowManager.init();

  const openFile = createOpenFile(windowManager.createWindow);
  const defaultMenu = createDefaultMenu(
    windowManager.createWindow,
    openFile,
    settings,
  );
  registerSave(ipcMain, windowManager);
  const mmHandlers = moneymoneyHandlers(ipcMain);

  ipcMain.handle('MENU_FILE_OPEN', openFile);
  ipcMain.handle('MENU_APP_ABOUT', () => {
    openAboutWindow();
  });
  ipcMain.handle('MENU_APP_SETTINGS', () => {
    openSettingsWindow();
  });
  ipcMain.handle('GET_APP_SETTINGS', () => {
    return settings.getAppSettings();
  });
  ipcMain.handle('UPDATE_APP_SETTINGS', (_, patch) => {
    const updated = settings.updateAppSettings(patch);
    autoUpdater.channel = updated.updateChannel;
    nativeTheme.themeSource = updated.theme;
    windowManager.broadcast('UPDATE_APP_SETTINGS');
    return updated;
  });
  ipcMain.handle(
    'SHOW_UNSAVED_DIALOG',
    async (ev): Promise<number> => {
      const win = BrowserWindow.fromWebContents(ev.sender);
      const options = {
        type: 'question' as const,
        message: 'You have unsaved changes, do you really want to quit?',
        buttons: ['Save & Quit', 'Discard & Quit', 'Cancel'],
      };
      const { response } = win
        ? await dialog.showMessageBox(win, options)
        : await dialog.showMessageBox(options);
      return response;
    },
  );
  nativeTheme.on('updated', () => {
    windowManager.broadcast('UPDATE_SCHEME');
  });
  const colorPrefSubId = systemPreferences.subscribeNotification(
    'AppleColorPreferencesChangedNotification',
    () => windowManager.broadcast('UPDATE_COLOR_PREFERENCES'),
  );
  let localeCC = app.getLocaleCountryCode();
  const localeSubId = systemPreferences.subscribeNotification(
    'NSCurrentLocaleDidChangeNotification',
    () => {
      const newCC = app.getLocaleCountryCode();
      if (newCC !== localeCC) {
        localeCC = newCC;
        windowManager.broadcast('UPDATE_LOCALE_COUNTRY_CODE');
      }
    },
  );
  app.on('will-quit', () => {
    systemPreferences.unsubscribeNotification(colorPrefSubId);
    systemPreferences.unsubscribeNotification(localeSubId);
  });
  app.on('window-all-closed', () => {
    mmHandlers.clearMemoryCache();
    defaultMenu.activate();
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      windowManager.createWindow({ type: 'welcome' });
    }
  });
}
