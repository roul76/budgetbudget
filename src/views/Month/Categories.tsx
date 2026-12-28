import React, { memo } from 'react';
import classNames from 'classnames';
import { BudgetCategoryRow, BudgetCategoryGroup } from '../../budget';
import { Row } from '../../components';
import { Props } from './Types';
import styles from './Month.module.scss';
import { NumberFormatter, mapCategories } from '../../lib';
import { ActionCreators } from './useActions';
import BudgetInput from './BudgetInput';

type CategoriesProps = Omit<Props, 'budget'> & {
  budgetCategories?: (BudgetCategoryRow | BudgetCategoryGroup)[];
  copiedCategoryIds?: Set<string>;
  copiedGroupIds?: Set<string>;
  actions: ActionCreators;
};

type BudgetRowProps = BudgetCategoryRow & {
  actions: CategoriesProps['actions'];
  numberFormatter: NumberFormatter;
  groupClosed: boolean;
  odd: boolean;
  isCopied?: boolean;
};

const BudgetRow = memo(function BudgetRow({
  numberFormatter,
  groupClosed,
  name,
  odd,
  uuid,
  budgeted,
  spend,
  balance,
  actions: { setBudgeted },
  indentation,
  isCopied,
}: BudgetRowProps) {
  const { format } = numberFormatter;

  return (
    <Row
      odd={odd}
      className={styles.budgetRow}
      indent={indentation}
      leaf={true}
      aria-label={name}
      groupClosed={groupClosed}
    >
      <span
        role="gridcell"
        aria-label="budgeted"
        className={classNames(
          budgeted === 0 && styles.zero,
          isCopied && styles.copiedCell,
        )}
      >
        <BudgetInput
          onChange={setBudgeted}
          value={budgeted}
          categoryId={uuid}
          numberFormatter={numberFormatter}
        />
      </span>
      <span
        role="gridcell"
        aria-label="spend"
        className={classNames(spend === 0 && styles.zero)}
      >
        {format(spend)}
      </span>
      <span
        role="gridcell"
        aria-label="balance"
        className={classNames(
          balance === 0 && styles.zero,
          balance < 0 && styles.negativeBalance,
        )}
      >
        {format(balance)}
      </span>
    </Row>
  );
});

function Categories({
  budgetCategories = [],
  copiedCategoryIds,
  copiedGroupIds,
  numberFormatter,
  actions,
  collapsedCategories = [],
}: CategoriesProps) {
  const { format } = numberFormatter;
  return (
    <div role="grid">
      {mapCategories(
        budgetCategories,
        collapsedCategories,
        (entry, i, groupClosed) => {
          if (entry.group) {
            const {
              uuid,
              indentation,
              budgeted,
              spend,
              balance,
              name,
              hasHiddenActivity,
              allLeafCategoriesHidden,
            } = entry;
            const isCollapsed = collapsedCategories.includes(uuid);
            const highlightGroupTotals = Boolean(
              allLeafCategoriesHidden || isCollapsed,
            );
            const isGroupCopied = Boolean(
              highlightGroupTotals && copiedGroupIds?.has(uuid),
            );
            const hiddenWarningText =
              'Hidden categories in this group contain budgeted amounts or expenses';
            return (
              <Row
                odd={!(i % 2)}
                role="rowheader"
                aria-label={name}
                key={uuid}
                className={classNames(
                  styles.budgetRow,
                  styles.budgetRowGroup,
                  highlightGroupTotals && styles.groupTotalsHighlighted,
                )}
                indent={indentation}
                groupClosed={groupClosed}
              >
                {hasHiddenActivity && (
                  <span
                    tabIndex={0}
                    className={styles.hiddenActivityWarning}
                    data-tooltip={hiddenWarningText}
                    aria-label={hiddenWarningText}
                  >
                    ⚠
                  </span>
                )}
                <span
                  role="columnheader"
                  aria-label="budgeted"
                  className={classNames(
                    budgeted === 0 && styles.zero,
                    highlightGroupTotals &&
                      budgeted < 0 &&
                      styles.negativeBalance,
                    isGroupCopied && styles.copiedCell,
                  )}
                >
                  {format(budgeted)}
                </span>
                <span
                  role="columnheader"
                  aria-label="spend"
                  className={classNames(spend === 0 && styles.zero)}
                >
                  {format(spend)}
                </span>
                <span
                  role="columnheader"
                  aria-label="balance"
                  className={classNames(
                    balance === 0 && styles.zero,
                    balance < 0 && styles.negativeBalance,
                  )}
                >
                  {format(balance)}
                </span>
              </Row>
            );
          }

          return (
            <BudgetRow
              {...entry}
              key={entry.uuid}
              actions={actions}
              odd={!(i % 2)}
              groupClosed={groupClosed}
              isCopied={copiedCategoryIds?.has(entry.uuid)}
              numberFormatter={numberFormatter}
            />
          );
        },
      )}
    </div>
  );
}

export default memo(Categories);
