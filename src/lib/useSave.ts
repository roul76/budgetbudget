import React, { useState, useEffect, useCallback, useRef } from 'react';
import { rename, unlink, writeFile } from 'fs';
import isEqual from 'lodash.isequal';
import { ipcRenderer, Menu } from 'electron';
import { isError } from '.';
import ConfirmDialog from '../components/ConfirmDialog';
import { MENU_ID_SAVE, MENU_ID_SAVE_AS } from './useMenu';
import { BudgetState } from '../budget/Types';

const UNSAVED = Symbol('UNSAVED');
const DIRTY = Symbol('DIRTY');

export function unsaved(state: BudgetState): BudgetState {
  (state as any)[UNSAVED] = true;
  return state;
}

export function markDirty(state: BudgetState): BudgetState {
  (state as any)[DIRTY] = true;
  return state;
}

function isSemanticallyEqual(a: BudgetState, b: BudgetState): boolean {
  if (a === b) {
    return true;
  }
  if (a.name !== b.name || a.version !== b.version) {
    return false;
  }
  if (!isEqual(a.budgets, b.budgets)) {
    return false;
  }
  const { collapsedCategories: _aCollapsed, ...aRestSettings } = a.settings;
  const { collapsedCategories: _bCollapsed, ...bRestSettings } = b.settings;
  return isEqual(aRestSettings, bRestSettings);
}

function writeFileAtomic(
  targetPath: string,
  content: string,
  callback: (err: NodeJS.ErrnoException | null) => void,
): void {
  const tmpPath = `${targetPath}.tmp`;
  writeFile(tmpPath, content, 'utf8', (writeErr) => {
    if (writeErr) {
      unlink(tmpPath, () => {});
      callback(writeErr);
      return;
    }
    rename(tmpPath, targetPath, (renameErr) => {
      if (renameErr) {
        unlink(tmpPath, () => {});
        callback(renameErr);
        return;
      }
      callback(null);
    });
  });
}

export default function useSave(menu: Menu, state: BudgetState | null) {
  const [saved, setSaved] = useState<BudgetState | null>(null);
  const [saveCount, setSaveCount] = useState<number>(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isModified, setIsModified] = useState<boolean>(false);
  const [isCloseDialogOpen, setIsCloseDialogOpen] = useState<boolean>(false);
  const [isQuittingApp, setIsQuittingApp] = useState<boolean>(false);
  const stateRef = useRef<BudgetState | null>();
  const enabledRef = useRef<null | boolean>(null);
  const quitAfterSave = useRef<boolean>(false);
  const isQuittingAppRef = useRef<boolean>(false);
  stateRef.current = state;

  useEffect(() => {
    const budgetTitle = state && !isError(state) && state.name ? state.name : '';
    ipcRenderer.send('SET_WINDOW_TITLE', budgetTitle);
  }, [state]);

  useEffect(() => {
    const onAppQuitting = () => {
      isQuittingAppRef.current = true;
      setIsQuittingApp(true);
    };
    const onAppQuitCanceled = () => {
      isQuittingAppRef.current = false;
      setIsQuittingApp(false);
    };
    ipcRenderer.on('APP_QUITTING', onAppQuitting);
    ipcRenderer.on('APP_QUIT_CANCELED', onAppQuitCanceled);
    return () => {
      ipcRenderer.off('APP_QUITTING', onAppQuitting);
      ipcRenderer.off('APP_QUIT_CANCELED', onAppQuitCanceled);
    };
  }, []);

  const enable = useCallback(
    (shouldEnable: boolean) => {
      if (shouldEnable === enabledRef.current) {
        return;
      }
      quitAfterSave.current = false;
      window.onbeforeunload = shouldEnable
        ? (e: BeforeUnloadEvent) => {
            if (quitAfterSave.current) {
              return;
            }
            e.returnValue = false;
            setIsQuittingApp(isQuittingAppRef.current);
            setIsCloseDialogOpen(true);
            return false;
          }
        : null;
      ipcRenderer.send('FILE_EDITED', shouldEnable);
      const save = menu.getMenuItemById(MENU_ID_SAVE);
      if (save) {
        save.enabled = shouldEnable;
      }
      enabledRef.current = shouldEnable;
      setIsModified(shouldEnable);
    },
    [menu],
  );

  useEffect(() => {
    const save = menu.getMenuItemById(MENU_ID_SAVE_AS);
    if (save) {
      save.enabled = Boolean(state && !isError(state) && state.name);
    }
  }, [menu, state]);

  useEffect(() => {
    const saveCanceled = () => {
      quitAfterSave.current = false;
      if (isQuittingAppRef.current) {
        ipcRenderer.send('CANCEL_QUIT');
      }
    };
    ipcRenderer.on('SAVE_CANCELED', saveCanceled);
    return () => {
      ipcRenderer.off('SAVE_CANCELED', saveCanceled);
    };
  }, []);

  useEffect(() => {
    let canceled = false;
    const save = (ev: unknown, file: unknown) => {
      const currentState = stateRef.current;
      if (canceled || !currentState) {
        return;
      }
      if (typeof file !== 'string') {
        quitAfterSave.current = false;
        setSaveError(`Expected file path to be string, got ${file}`);
        return;
      }

      const serialized = JSON.stringify(currentState, null, 2);
      writeFileAtomic(file, serialized, (err) => {
        if (err) {
          quitAfterSave.current = false;
          if (isQuittingAppRef.current) {
            ipcRenderer.send('CANCEL_QUIT');
          }
          if (!canceled) {
            setSaveError(err.message || String(err));
          }
          return;
        }
        ipcRenderer.invoke('ADD_RECENT_FILE', file, currentState.name).catch(() => {});
        if (quitAfterSave.current) {
          window.onbeforeunload = null;
          ipcRenderer.send('QUIT');
          return;
        }
        if (!canceled) {
          delete (currentState as any)[DIRTY];
          setSaved(currentState);
          setSaveCount((c) => c + 1);
        }
      });
    };
    ipcRenderer.on('SAVE', save);
    return () => {
      canceled = true;
      ipcRenderer.off('SAVE', save);
    };
  }, [stateRef]);

  useEffect(() => {
    if (saved === null && state) {
      if ((state as any)[UNSAVED]) {
        delete (state as any)[UNSAVED];
        markDirty(state);
      } else {
        setSaved(state);
        return;
      }
    }
    if (!state || !state.name || state === saved || !(state as any)[DIRTY]) {
      enable(false);
      return;
    }
    if (saved && isSemanticallyEqual(state, saved)) {
      delete (state as any)[DIRTY];
      enable(false);
      setSaveCount((c) => c + 1);
      return;
    }
    enable(true);
  }, [enable, state, saved]);

  const handleSaveAndQuit = useCallback(() => {
    setIsCloseDialogOpen(false);
    quitAfterSave.current = true;
    ipcRenderer.send('SAVE');
  }, []);

  const handleDiscardAndQuit = useCallback(() => {
    setIsCloseDialogOpen(false);
    window.onbeforeunload = null;
    ipcRenderer.send('QUIT');
  }, []);

  const handleCancelClose = useCallback(() => {
    setIsCloseDialogOpen(false);
    if (isQuittingAppRef.current) {
      ipcRenderer.send('CANCEL_QUIT');
    }
  }, []);

  const handleRetrySave = useCallback(() => {
    setSaveError(null);
    ipcRenderer.send('SAVE');
  }, []);

  const handleDismissSaveError = useCallback(() => {
    setSaveError(null);
  }, []);

  const actionSuffix = isQuittingApp ? 'Quit' : 'Close';

  const unsavedDialog = React.createElement(
    React.Fragment,
    null,
    React.createElement(
      ConfirmDialog,
      {
        isOpen: isCloseDialogOpen,
        title: 'Unsaved Changes',
        confirmLabel: `Save & ${actionSuffix}`,
        secondaryLabel: `Discard & ${actionSuffix}`,
        cancelLabel: 'Cancel',
        secondaryDanger: true,
        onConfirm: handleSaveAndQuit,
        onSecondary: handleDiscardAndQuit,
        onCancel: handleCancelClose,
      },
      'You have unsaved changes',
      state?.name
        ? React.createElement(
            React.Fragment,
            null,
            ' in ',
            React.createElement('strong', null, state.name),
          )
        : null,
      isQuittingApp
        ? '. Do you want to save them before quitting?'
        : '. Do you want to save them before closing?',
    ),
    React.createElement(
      ConfirmDialog,
      {
        isOpen: saveError !== null,
        title: 'Failed to Save Budget',
        confirmLabel: 'Retry',
        cancelLabel: 'Close',
        onConfirm: handleRetrySave,
        onCancel: handleDismissSaveError,
      },
      'The budget file could not be saved:',
      React.createElement('br'),
      React.createElement('strong', null, saveError || ''),
    ),
  );

  return { isModified, saveCount, unsavedDialog };
}
