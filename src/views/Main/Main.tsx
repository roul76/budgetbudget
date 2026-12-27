import React, { Dispatch, useCallback } from 'react';
import { Action, BudgetState } from '../../budget';
import { NumberFormatter, useMenu, useSave } from '../../lib';
import { MoneyMoneyRes } from '../../moneymoney';

const Settings = React.lazy(() => import('../Settings'));
const Budget = React.lazy(() => import('../Budget'));

type MainViewProps = {
  view: 'budget' | 'settings';
  state: BudgetState;
  moneyMoney: MoneyMoneyRes;
  numberFormatter: NumberFormatter;
  dispatch: Dispatch<Action>;
  setView: (view: 'budget' | 'settings') => void;
};
export default function MainView({
  moneyMoney,
  state,
  numberFormatter,
  dispatch,
  view,
  setView,
}: MainViewProps) {
  const openSettings = useCallback(() => {
    setView('settings');
  }, [setView]);
  const openBudget = useCallback(() => {
    setView('budget');
  }, [setView]);
  const { isModified, unsavedDialog } = useSave(
    useMenu(moneyMoney.refresh, openSettings),
    state,
  );

  return (
    <>
      {view === 'budget' ? (
        <Budget
          moneyMoney={moneyMoney}
          state={state}
          dispatch={dispatch}
          numberFormatter={numberFormatter}
          openSettings={openSettings}
          isModified={isModified}
        />
      ) : (
        <Settings
          moneyMoney={moneyMoney}
          state={state}
          dispatch={dispatch}
          onClose={openBudget}
          numberFormatter={numberFormatter}
        />
      )}
      {unsavedDialog}
    </>
  );
}
