import React from 'react';
import classNames from 'classnames';
import { MoneyMoneyRes } from '../../moneymoney';
import styles from './MoneyMoneySyncStatus.module.scss';

type Props = {
  moneyMoney?: Pick<
    MoneyMoneyRes,
    'isSyncing' | 'syncError' | 'refresh' | 'continueWithCache'
  >;
  className?: string;
};

export default function MoneyMoneySyncStatus({ moneyMoney, className }: Props) {
  if (!moneyMoney) {
    return null;
  }

  if (moneyMoney.isSyncing) {
    return (
      <div
        className={classNames(styles.syncStatusBanner, className)}
        role="status"
        aria-live="polite"
      >
        <span className={styles.syncSpinner} />
        <span>Syncing MoneyMoney…</span>
      </div>
    );
  }

  if (moneyMoney.syncError) {
    return (
      <div
        className={classNames(
          styles.syncStatusBanner,
          styles.syncErrorBanner,
          className,
        )}
        role="alert"
      >
        <span>MoneyMoney locked (offline cache)</span>
        <button
          type="button"
          className={styles.syncBannerButton}
          onClick={moneyMoney.refresh}
        >
          Retry
        </button>
        <button
          type="button"
          className={styles.syncBannerButton}
          onClick={moneyMoney.continueWithCache}
        >
          Use Cache
        </button>
      </div>
    );
  }

  return null;
}
