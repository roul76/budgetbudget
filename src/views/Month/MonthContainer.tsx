import React, { useRef, useEffect, useState, useMemo, memo } from 'react';
import {
  useIsVisible,
  useSetVisibleMonth,
  MonthContextProvider,
} from '../../lib';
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
  const { date, month, numberFormatter, collapsedCategories } = props;
  const isVisible = useIsVisible();
  const setVisibleMonth = useSetVisibleMonth();
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [shouldRenderContent, setShouldRenderContent] = useState(false);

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
      return setVisibleMonth(date);
    }
  }, [date, visible, setVisibleMonth]);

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

  const actions = useActions(props);

  const { setBudgeted, toggleRollover } = useActions(props);
  const stableActions = useMemo(
    () => ({ setBudgeted, toggleRollover }),
    [setBudgeted, toggleRollover],
  );

  /* Memoize month calculation so unaffected months do not recompute on unrelated renders */
  const data = useMemo(
    () => (shouldRenderContent ? month.get() : undefined),
    [shouldRenderContent, month],
  );

  return (
    <MonthContextProvider value={month}>
      <div className={styles.month}>
        <section
          ref={ref}
          className={styles.monthInner}
          aria-label={format(date, 'MMMM yyyy')}
        >
          <Header>
            <Overview
              month={month}
              data={data}
              numberFormatter={numberFormatter}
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
              actions={stableActions}
            />
          ) : null}
        </section>
      </div>
    </MonthContextProvider>
  );
}

export default memo(MonthContainer);
