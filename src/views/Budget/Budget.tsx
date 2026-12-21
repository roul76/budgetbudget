import React, {
  Dispatch,
  useRef,
  useState,
  useCallback,
  useEffect,
} from 'react';
import isSameMonth from 'date-fns/isSameMonth';
import differenceInCalendarMonths from 'date-fns/differenceInCalendarMonths';
import { BudgetState, Action, useBudgetData } from '../../budget';
import { Content, InfiniteSlider, ScrollTo } from '../../components';
import {
  HeaderHeightProvider,
  VisibleMothContextProvider,
  getToday,
  MonthsContextProvider,
  NumberFormatter,
} from '../../lib';
import Month from '../Month';
import BudgetHeader from './Header';
import CategorySidebar from '../CategorySidebar/CategorySidebar';
import styles from './Budget.module.scss';
import { MoneyMoneyRes } from '../../moneymoney';

type Props = {
  state: BudgetState;
  dispatch: Dispatch<Action>;
  moneyMoney: MoneyMoneyRes;
  numberFormatter: NumberFormatter;
};

export default function Budget({
  state,
  dispatch,
  moneyMoney,
  numberFormatter,
}: Props) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const sidebarRef = useRef<HTMLDivElement | null>(null);
  const onSliderScrollRef = useRef<((target: HTMLDivElement) => void) | null>(
    null,
  );
  const [scrollTo, setScrollTo] = useState<ScrollTo | null>(null);
  const { months, extendFuture, categories } = useBudgetData(state, moneyMoney);

  const handleHeaderMonthClick = useCallback(
    (key: string) => {
      if (!scrollTo) {
        return;
      }
      const index = months.findIndex(({ key: k }) => key === k);
      if (index === -1) {
        const target = new Date(key);
        const last = months[months.length - 1].date;
        const difference = differenceInCalendarMonths(target, last);
        extendFuture(difference + 2);
        window.requestAnimationFrame(() => {
          scrollTo(months.length + difference - 1);
        });
      } else {
        scrollTo(index);
      }
    },
    [months, extendFuture, scrollTo],
  );

  useEffect(() => {
    if (scrollTo) {
      const today = getToday();
      const todayIndex = months.findIndex(({ date }) => isSameMonth(today, date));
      if (todayIndex !== -1) {
        /* Place previous month on the left so current month sits on the right (2-col) or center (3-col) */
        scrollTo(Math.max(todayIndex - 1, 0), 'auto');
      }
    }
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [scrollTo]);

  const loadMore = useCallback(() => {
    extendFuture(12);
  }, [extendFuture]);

  return (
    <MonthsContextProvider value={months}>
      <VisibleMothContextProvider>
        <HeaderHeightProvider>
          <Content
            header={
              <BudgetHeader
                onClick={handleHeaderMonthClick}
                scrollRef={onSliderScrollRef}
                scrollContainerRef={scrollContainerRef}
              />
            }
          >
            <div ref={scrollContainerRef} className={styles.scrollWrapper}>
              <div className={styles.scrollInner}>
                <CategorySidebar
                  innerRef={sidebarRef}
                  budgetName={state.name}
                  dispatch={dispatch}
                  collapsedCategories={state.settings.collapsedCategories}
                  categories={categories || []}
                />
                <InfiniteSlider
                  innerRef={scrollContainerRef}
                  onScrollRef={onSliderScrollRef}
                  className={styles.budgetSlider}
                  loadMore={loadMore}
                  getScrollTo={setScrollTo}
                >
                  {months.map((month) => (
                    <Month
                      key={month.key}
                      monthKey={month.key}
                      date={month.date}
                      dispatch={dispatch}
                      collapsedCategories={state.settings.collapsedCategories}
                      month={month}
                      categories={categories || []}
                      numberFormatter={numberFormatter}
                    />
                  ))}
                </InfiniteSlider>
              </div>
            </div>
          </Content>
        </HeaderHeightProvider>
      </VisibleMothContextProvider>
    </MonthsContextProvider>
  );
}
