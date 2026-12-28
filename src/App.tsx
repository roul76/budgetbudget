import './theme.scss';
import React, { Suspense, useState, useEffect, useCallback, ReactNode } from 'react';
import { ipcRenderer } from 'electron';
import classNames from 'classnames';
import {
  InitRes,
  getInitData,
  useBudgetReducer,
  initialInitDataRes,
} from './budget';
import {
  ErrorBoundary,
  Startup,
  ScrollBarDimensionProvider,
  LoadingError,
} from './components';
import styles from './App.module.scss';
import { useNumberFormatter, useRetryResource } from './lib';
import { useMoneyMoney } from './moneymoney';
import Welcome from './views/Welcome';
import NewBudget from './views/NewBudget';
import Main from './views/Main';

function DelayedStartup({ delayMs = 400 }: { delayMs?: number }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setShow(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs]);
  return show ? <Startup /> : null;
}

function App({ readInitialView }: { readInitialView: InitRes }) {
  const [initialView, initialState] = readInitialView();
  const [view, setView] = useState(initialView);
  const [moneyMoney, updateSettings] = useMoneyMoney(initialState);
  const [state, dispatch] = useBudgetReducer(initialState, updateSettings);
  const numberFormatter = useNumberFormatter(state.settings.fractionDigits);
  const openBudget = useCallback(() => {
    setView('budget');
  }, []);
  const openNew = useCallback(() => {
    setView('new');
  }, []);
  const abortToWelcome = useCallback(() => {
    ipcRenderer.send('ABORT_TO_WELCOME');
    setView('welcome');
  }, []);

  if (moneyMoney.blockingError) {
    const canUseCache = moneyMoney.hasCachedFallback;
    return (
      <div style={{ padding: '4rem 2rem', maxWidth: '34rem', margin: '0 auto' }}>
        <h3>MoneyMoney Sync Error</h3>
        <LoadingError
          message={moneyMoney.blockingError.message}
          retry={moneyMoney.refresh}
          useCached={canUseCache ? moneyMoney.continueWithCache : undefined}
          abort={!canUseCache ? abortToWelcome : undefined}
        />
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <Suspense fallback={<DelayedStartup />}>
        {((): ReactNode => {
          switch (view) {
            case 'welcome':
              return <Welcome onCreate={openNew} />;
            case 'new':
              return (
                <NewBudget
                  state={state}
                  dispatch={dispatch}
                  onCreate={openBudget}
                  onCancel={abortToWelcome}
                  moneyMoney={moneyMoney}
                />
              );
            default:
              return (
                <Main
                  view={view}
                  numberFormatter={numberFormatter}
                  moneyMoney={moneyMoney}
                  state={state}
                  dispatch={dispatch}
                  setView={setView}
                />
              );
          }
        })()}
      </Suspense>
    </ErrorBoundary>
  );
}

export default function AppWrapper() {
  const [readInit, setInitRes] = useState(() => initialInitDataRes);
  const retryReadInit = useRetryResource(
    readInit,
    useCallback(() => setInitRes(getInitData()), []),
  );

  return (
    <ScrollBarDimensionProvider
      className={classNames(
        styles.app,
        process.env.REACT_APP_ENV === 'test' && styles.appTest,
      )}
    >
      <Suspense fallback={<DelayedStartup />}>
        <ErrorBoundary>
          <App readInitialView={retryReadInit} />
        </ErrorBoundary>
      </Suspense>
    </ScrollBarDimensionProvider>
  );
}
