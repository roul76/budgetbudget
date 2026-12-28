import React, {
  Dispatch,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import isEqual from 'lodash.isequal';
import { BudgetState, Action, ACTION_INIT } from '../../budget';
import {
  Content,
  Tab,
  TabBar,
  Header,
  Button,
  Loading,
  MoneyMoneySyncStatus,
} from '../../components';
import General from './General';
import Categories from './Categories';
import { MoneyMoneyRes } from '../../moneymoney';
import { NumberFormatter } from '../../lib';
import styles from './Settings.module.scss';

type Props = {
  numberFormatter: NumberFormatter;
  state: BudgetState;
  dispatch: Dispatch<Action>;
  moneyMoney: MoneyMoneyRes;
  onClose: () => void;
};

function SettingsContent(props: Props) {
  const [tab, setTab] = useState<'general' | 'categories'>('general');
  const { onClose, dispatch } = props;
  const initialStateRef = useRef<BudgetState>(props.state);

  props.moneyMoney.readAccounts();
  props.moneyMoney.readCategories();

  const { accounts } = props.state.settings;
  const valid = accounts.length > 0 && props.state.name.trim().length > 0;
  const initialValid =
    initialStateRef.current.settings.accounts.length > 0 &&
    initialStateRef.current.name.trim().length > 0;
  const hasChanges = useMemo(
    () =>
      props.state.name !== initialStateRef.current.name ||
      !isEqual(props.state.settings, initialStateRef.current.settings),
    [props.state.name, props.state.settings],
  );
  const canApply = valid && hasChanges && !props.moneyMoney.isSyncing;

  const handleCancel = useCallback(() => {
    dispatch({ type: ACTION_INIT, payload: initialStateRef.current });
    onClose();
  }, [dispatch, onClose]);

  useEffect(() => {
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.defaultPrevented) {
        return;
      }
      if (ev.key === 'Escape' && initialValid) {
        ev.preventDefault();
        handleCancel();
      } else if (
        ev.key === 'Enter' &&
        !ev.metaKey &&
        !ev.ctrlKey &&
        !ev.altKey &&
        canApply
      ) {
        const active = document.activeElement as HTMLInputElement | null;
        if (active) {
          const tag = active.tagName;
          if (
            tag === 'SELECT' ||
            tag === 'TEXTAREA' ||
            tag === 'BUTTON' ||
            (tag === 'INPUT' && active.type === 'checkbox')
          ) {
            return;
          }
          if (tag === 'INPUT') {
            active.blur();
          }
        }
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [initialValid, canApply, handleCancel, onClose]);

  return (
    <div className={styles.settingsLayout}>
      <div className={styles.tabBarWrapper}>
        <TabBar>
          <Tab active={tab === 'general'} onClick={() => setTab('general')}>
            General
          </Tab>
          <Tab
            active={tab === 'categories'}
            onClick={() => setTab('categories')}
          >
            Categories
          </Tab>
        </TabBar>
      </div>
      <div className={styles.scrollBody}>
        {tab === 'general' && <General {...props} />}
        {tab === 'categories' && <Categories {...props} />}
      </div>
      <div className={styles.footerBar}>
        <Button type="button" disabled={!initialValid} onClick={handleCancel}>
          Cancel
        </Button>
        <Button type="button" primary disabled={!canApply} onClick={onClose}>
          Apply
        </Button>
      </div>
    </div>
  );
}

export default function Settings(props: Props) {
  return (
    <Content
      background
      header={
        <Header>
          <span className={styles.headerTitle}>
            Budget Settings
          </span>
          <MoneyMoneySyncStatus
            moneyMoney={props.moneyMoney}
            className={styles.headerSyncStatus}
          />
        </Header>
      }
    >
      <Suspense fallback={<Loading center />}>
        <SettingsContent {...props} />
      </Suspense>
    </Content>
  );
}
