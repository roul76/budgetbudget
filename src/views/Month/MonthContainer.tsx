import React, {
  useRef,
  useEffect,
  useState,
  useMemo,
  useCallback,
  memo,
} from 'react';
import {
  useIsVisible,
  useSetVisibleMonth,
  MonthContextProvider,
} from '../../lib';
import { ConfirmDialog } from '../../components';
import Header from './Header';
import Overview from './Overview';
import Categories from './Categories';
import { Props } from './Types';
import styles from './Month.module.scss';
import useActions from './useActions';
import format from 'date-fns/format';

/* Keep recently viewed months mounted briefly to avoid flicker when swiping back,
   then release their DOM/memory once scrolled far out of view */
const UNMOUNT_DELAY_MS = 2500;

function MonthContainer(props: Props) {
  const {
    date,
    month,
    prevMonth,
    budget,
    prevBudget,
    numberFormatter,
    collapsedCategories,
    defaultOverspendRollover = false,
    saveCount = 0,
    initialVisible = false,
  } = props;
  const isVisible = useIsVisible();
  const setVisibleMonth = useSetVisibleMonth();
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(initialVisible);
  const [shouldRenderContent, setShouldRenderContent] = useState(initialVisible);
  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false);
  const [copiedCategoryIds, setCopiedCategoryIds] = useState<Set<string>>(
    () => new Set(),
  );

  /* Clear copied highlight indicators once the budget file has been saved */
  useEffect(() => {
    if (saveCount > 0) {
      setCopiedCategoryIds((prev) => (prev.size > 0 ? new Set() : prev));
    }
  }, [saveCount]);

  /* Register section element with the IntersectionObserver */
  useEffect(() => {
    if (!ref.current) {
      return;
    }
    return isVisible(ref.current, setVisible);
  }, [isVisible]);

  /* Update top month indicator immediately when entering/leaving the viewport */
  useEffect(() => {
    if (visible) {
      return setVisibleMonth(month.key);
    }
  }, [month.key, visible, setVisibleMonth]);

  /* Delay unmounting table DOM so swiping back feels instantaneous */
  useEffect(() => {
    if (visible) {
      setShouldRenderContent(true);
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setShouldRenderContent(false);
    }, UNMOUNT_DELAY_MS);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [visible]);

  const { setBudgeted, setBudgetedBatch } = useActions(props);

  /* Memoize month calculation so unaffected months do not recompute on unrelated renders */
  const data = useMemo(
    () => (shouldRenderContent ? month.get() : undefined),
    [shouldRenderContent, month],
  );

  /* Clear copied indicator only when a category budget is actually changed */
  const handleSetBudgeted = useCallback(
    ({ amount, id }: { amount: number; id: string }) => {
      const prevAmount = budget?.categories?.[id]?.amount || 0;
      setBudgeted({ amount, id });

      if (prevAmount === amount) {
        return;
      }

      setCopiedCategoryIds((prev) => {
        if (!prev.has(id)) {
          return prev;
        }
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    },
    [budget, setBudgeted],
  );

  const stableActions = useMemo(
    () => ({
      setBudgeted: handleSetBudgeted,
      setBudgetedBatch,
    }),
    [handleSetBudgeted, setBudgetedBatch],
  );

  /* Valid leaf expense category UUIDs (includes hidden categories, excludes income & stale UUIDs) */
  const validExpenseCategoryIds = useMemo(() => {
    const categoryTree = props.allCategories || props.categories;
    const ids = new Set<string>();
    for (let i = 0; i < categoryTree.length; i++) {
      if (!categoryTree[i].group) {
        ids.add(categoryTree[i].uuid);
      }
    }
    return ids;
  }, [props.allCategories, props.categories]);

  /* Build lookup map of non-zero budgeted categories from previous month (including hidden ones) */
  const prevBudgetsMap = useMemo(() => {
    const map = new Map<string, number>();
    if (prevBudget?.categories) {
      Object.entries(prevBudget.categories).forEach(([uuid, entry]) => {
        const amount = entry?.amount || 0;
        if (amount !== 0 && validExpenseCategoryIds.has(uuid)) {
          map.set(uuid, amount);
        }
      });
    }
    return map;
  }, [prevBudget, validExpenseCategoryIds]);

  /* Check whether copyable budgets exist (previous month != 0 && current month == 0, including hidden categories) */
  const canCopyFromPrevMonth = useMemo(() => {
    if (!data || prevBudgetsMap.size === 0) {
      return false;
    }
    const currentCategories = budget?.categories || {};
    let hasCopyable = false;
    prevBudgetsMap.forEach((prevAmount, uuid) => {
      const currentAmount = currentCategories[uuid]?.amount || 0;
      if (prevAmount !== 0 && currentAmount === 0) {
        hasCopyable = true;
      }
    });
    return hasCopyable;
  }, [data, budget, prevBudgetsMap]);

  /* Check whether any budgets != 0 are set in the current month (including hidden categories) */
  const canResetBudgets = useMemo(() => {
    if (!data) {
      return false;
    }
    if (budget?.categories) {
      const hasBudgetEntry = Object.values(budget.categories).some(
        (entry) => (entry?.amount || 0) !== 0,
      );
      if (hasBudgetEntry) {
        return true;
      }
    }
    return data.categories.some((cat) => !cat.group && cat.budgeted !== 0);
  }, [data, budget]);

  const formattedZero = useMemo(() => numberFormatter.format(0), [
    numberFormatter,
  ]);

  /* Copy handler for all categories (including collapsed and hidden ones) */
  const handleCopyFromPrevMonth = useCallback(() => {
    if (!data || prevBudgetsMap.size === 0) {
      return;
    }

    const currentCategories = budget?.categories || {};
    const updates: { categoryId: string; amount: number }[] = [];
    prevBudgetsMap.forEach((prevAmount, uuid) => {
      const currentAmount = currentCategories[uuid]?.amount || 0;
      if (prevAmount !== 0 && currentAmount === 0) {
        updates.push({ categoryId: uuid, amount: prevAmount });
      }
    });

    if (updates.length > 0) {
      setBudgetedBatch(updates);
      setCopiedCategoryIds((prev) => {
        const next = new Set(prev);
        updates.forEach(({ categoryId }) => next.add(categoryId));
        return next;
      });
    }
  }, [data, budget, prevBudgetsMap, setBudgetedBatch]);

  /* Open reset confirmation modal */
  const handleOpenResetDialog = useCallback(() => {
    if (!data) {
      return;
    }
    setIsResetDialogOpen(true);
  }, [data]);

  /* Execute reset across all categories (including collapsed and hidden ones) */
  const handleConfirmResetBudgets = useCallback(() => {
    setIsResetDialogOpen(false);
    if (!data) {
      return;
    }

    const resetIds = new Set<string>();
    if (budget?.categories) {
      Object.entries(budget.categories).forEach(([uuid, entry]) => {
        if ((entry?.amount || 0) !== 0) {
          resetIds.add(uuid);
        }
      });
    }
    data.categories.forEach((cat) => {
      if (!cat.group && cat.budgeted !== 0) {
        resetIds.add(cat.uuid);
      }
    });

    const updates = Array.from(resetIds).map((categoryId) => ({
      categoryId,
      amount: 0,
    }));

    setBudgetedBatch(updates);
    setCopiedCategoryIds(new Set());
  }, [data, budget, setBudgetedBatch]);

  /* Track groups whose hidden or collapsed leaf categories received copied budgets */
  const copiedGroupIds = useMemo(() => {
    const groupIds = new Set<string>();
    if (!copiedCategoryIds.size) {
      return groupIds;
    }

    const categoryTree = props.allCategories || props.categories;
    const stack: { uuid: string; indentation: number }[] = [];
    for (let i = 0; i < categoryTree.length; i++) {
      const cat = categoryTree[i];
      while (
        stack.length > 0 &&
        stack[stack.length - 1].indentation >= cat.indentation
      ) {
        stack.pop();
      }

      if (cat.group) {
        stack.push({ uuid: cat.uuid, indentation: cat.indentation });
      } else if (copiedCategoryIds.has(cat.uuid)) {
        for (let j = 0; j < stack.length; j++) {
          groupIds.add(stack[j].uuid);
        }
      }
    }

    return groupIds;
  }, [props.allCategories, props.categories, copiedCategoryIds]);

  const handleCancelResetBudgets = useCallback(() => {
    setIsResetDialogOpen(false);
  }, []);

  const formattedMonthYear = format(date, 'MMMM yyyy');

  return (
    <MonthContextProvider value={month}>
      <div className={styles.month}>
        <section
          ref={ref}
          className={styles.monthInner}
          aria-label={formattedMonthYear}
        >
          <Header visible={visible}>
            <Overview
              month={month}
              data={data}
              numberFormatter={numberFormatter}
              defaultOverspendRollover={defaultOverspendRollover}
              canCopyFromPrevMonth={canCopyFromPrevMonth}
              onCopyFromPrevMonth={handleCopyFromPrevMonth}
              canResetBudgets={canResetBudgets}
              onResetBudgets={handleOpenResetDialog}
            />
          </Header>
          {data ? (
            <Categories
              month={month}
              date={date}
              monthKey={props.monthKey}
              dispatch={props.dispatch}
              collapsedCategories={collapsedCategories}
              categories={props.categories}
              numberFormatter={numberFormatter}
              budgetCategories={data.categories}
              copiedCategoryIds={copiedCategoryIds}
              copiedGroupIds={copiedGroupIds}
              actions={stableActions}
            />
          ) : null}
        </section>
      </div>
      <ConfirmDialog
        isOpen={isResetDialogOpen}
        title="Reset Budgets"
        confirmLabel={`Reset to ${formattedZero}`}
        cancelLabel="Cancel"
        danger
        onConfirm={handleConfirmResetBudgets}
        onCancel={handleCancelResetBudgets}
      >
        Reset all budgets in <strong>{formattedMonthYear}</strong> to{' '}
        <strong>{formattedZero}</strong>?<br />This will clear all budgeted amounts for this month,
        including collapsed and hidden categories.
      </ConfirmDialog>
    </MonthContextProvider>
  );
}

export default memo(MonthContainer);
