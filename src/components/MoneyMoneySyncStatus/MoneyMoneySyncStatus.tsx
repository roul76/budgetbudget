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
        <span>MoneyMoney locked</span>
        <button
          type="button"
          className={styles.syncBannerButton}
          onClick={moneyMoney.refresh}
          data-tooltip="Retry syncing with MoneyMoney"
          aria-label="Retry syncing with MoneyMoney"
        >
          Retry
        </button>
        <button
          type="button"
          className={styles.syncBannerButton}
          onClick={moneyMoney.continueWithCache}
          data-tooltip="Dismiss warning and continue with cached data"
          aria-label="Ignore sync error and continue with cached data"
        >
          Ignore
        </button>
      </div>
    );
  }

  return null;
}
