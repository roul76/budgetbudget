import React, { memo } from 'react';
import cx from 'classnames';
import classNames from 'classnames';
import format from 'date-fns/format';
import subMonths from 'date-fns/subMonths';
import styles from './Month.module.scss';
import { Props as CommonProps } from './Types';
import { MonthData, DetailedMonthData } from '../../budget';

function ListItem({
  amount,
  title,
  className,
}: {
  amount: string;
  title: string;
  className?: string;
}) {
  return (
    <li aria-label={`${amount} ${title}`} className={className}>
      <span>{amount}</span>
      <span>{title}</span>
    </li>
  );
}

type Props = {
  month: MonthData;
  data?: DetailedMonthData;
  defaultOverspendRollover?: boolean;
  canCopyFromPrevMonth?: boolean;
  onCopyFromPrevMonth?: () => void;
  canResetBudgets?: boolean;
  onResetBudgets?: () => void;
} & Pick<CommonProps, 'numberFormatter'>;

function Overview({
  month: { name, date },
  data,
  numberFormatter,
  defaultOverspendRollover = false,
  canCopyFromPrevMonth,
  onCopyFromPrevMonth,
  canResetBudgets,
  onResetBudgets,
}: Props) {
  const budgetClasses = data
    ? classNames(
      data.toBudget !== 0 && styles.bigBudget,
      data.toBudget < 0 && styles.negative,
    )
    : '';

  const prevMonthName = format(subMonths(date, 1), 'MMM');
  const prevMonthFullName = format(subMonths(date, 1), 'MMMM');

  return (
    <div>
      <h3 className={styles.title}>{name}</h3>
      {data && (
        <>
          <ul
            className={cx(
              styles.headTable,
              styles.headTableVisible,
              data.uncategorized.amount === 0 && styles.headTableNoUncategorized,
            )}
          >
            <ListItem
              amount={numberFormatter.format(data.availableThisMonth.amount)}
              title="Available Funds"
            />
            {!defaultOverspendRollover && (
              <ListItem
                amount={numberFormatter.format(data.overspendPrevMonth)}
                title={`Overspend in ${prevMonthName}`}
              />
            )}
            {data.uncategorized.amount !== 0 && (
              <ListItem
                amount={numberFormatter.format(data.uncategorized.amount)}
                title="Uncategorized"
              />
            )}
            <ListItem
              amount={numberFormatter.format(
                data.total.budgeted === 0 ? 0 : data.total.budgeted * -1,
              )}
              title="Budgeted"
            />
            <ListItem
              className={budgetClasses}
              amount={numberFormatter.format(data.toBudget)}
              title={data.toBudget >= 0 ? 'To Budget' : 'Overbudgeted'}
            />
          </ul>
          <div className={classNames(styles.budgetTotals)}>
            <div>
              <div className={styles.budgetHeaderLabelRow}>
                {canCopyFromPrevMonth && onCopyFromPrevMonth && (
                  <button
                    type="button"
                    className={styles.headerActionButton}
                    onClick={onCopyFromPrevMonth}
                    data-tooltip={`Copy from ${prevMonthFullName}`}
                    aria-label={`Copy budgets from ${prevMonthFullName}`}
                  >
                    ⇥
                  </button>
                )}
                {canResetBudgets && onResetBudgets && (
                  <button
                    type="button"
                    className={classNames(
                      styles.headerActionButton,
                      styles.resetBudgetButton,
                    )}
                    onClick={onResetBudgets}
                    data-tooltip={`Reset ${name} to ${numberFormatter.format(0)}`}
                    aria-label={`Reset all budgets in ${name}`}
                  >
                    ⊘
                  </button>
                )}
                <span>Budgeted</span>
              </div>
              <span className={styles.budgetTotalValue}>
                {numberFormatter.format(data.total.budgeted)}
              </span>
            </div>
            <div>
              <div className={styles.budgetHeaderLabelRow}>
                <span>Spend</span>
              </div>
              <span className={styles.budgetTotalValue}>
                {numberFormatter.format(data.total.spend)}
              </span>
            </div>
            <div>
              <div className={styles.budgetHeaderLabelRow}>
                <span>Balance</span>
              </div>
              <span className={styles.budgetTotalValue}>
                {numberFormatter.format(data.total.balance)}
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default memo(Overview);
