import React, { useState, useEffect, Dispatch, Suspense } from 'react';
import { Action, BudgetState } from '../../budget';
import {
  Content,
  Button,
  Header,
  Loading,
  MoneyMoneySyncStatus,
} from '../../components';
import General from '../Settings/General';
import Categories from '../Settings/Categories';
import useMenu from '../../lib/useMenu';
import { MoneyMoneyRes } from '../../moneymoney';
import { useNumberFormatter } from '../../lib';
import settingsStyles from '../Settings/Settings.module.scss';

type Props = {
  state: BudgetState;
  dispatch: Dispatch<Action>;
  moneyMoney: MoneyMoneyRes;
  onCreate: () => void;
  onCancel: () => void;
};

export default function NewBudget({
  onCreate,
  onCancel,
  state,
  dispatch,
  moneyMoney,
}: Props) {
  const [page, setPage] = useState<'general' | 'categories'>('general');
  useMenu(moneyMoney.refresh);

  useEffect(() => {
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !ev.defaultPrevented) {
        ev.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onCancel]);

  if (state === null) {
    throw new Error('Unexpected non-initialized state');
  }

  const numberFormatter = useNumberFormatter(state.settings.fractionDigits);
  const canContinue =
    state.name.trim().length > 0 && state.settings.accounts.length > 0;

  return (
    <Content
      background
      header={
        <Header>
          <span className={settingsStyles.headerTitle}>
            Create a new Budget
          </span>
          <MoneyMoneySyncStatus
            moneyMoney={moneyMoney}
            className={settingsStyles.headerSyncStatus}
          />
        </Header>
      }
    >
      <div className={settingsStyles.settingsLayout}>
        <div className={settingsStyles.scrollBody}>
          <Suspense fallback={<Loading center />}>
            {page === 'general' && (
              <General
                moneyMoney={moneyMoney}
                state={state}
                dispatch={dispatch}
                numberFormatter={numberFormatter}
              />
            )}
            {page === 'categories' && (
              <Categories
                moneyMoney={moneyMoney}
                state={state}
                dispatch={dispatch}
              />
            )}
          </Suspense>
        </div>
        <div className={settingsStyles.footerBar}>
          <Button type="button" onClick={onCancel}>
            Cancel
          </Button>
          {page === 'categories' && (
            <Button type="button" onClick={() => setPage('general')}>
              Back
            </Button>
          )}
          {page === 'general' && (
            <Button
              type="button"
              primary
              disabled={!canContinue}
              onClick={() => setPage('categories')}
            >
              Choose Income Categories
            </Button>
          )}
          {page === 'categories' && (
            <Button
              type="button"
              primary
              disabled={moneyMoney.isSyncing}
              onClick={onCreate}
            >
              Create "{state.name}"
            </Button>
          )}
        </div>
      </div>
    </Content>
  );
}
