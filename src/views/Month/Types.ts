import { NumberFormatter } from '../../lib';
import { MonthData, Action, Budget } from '../../budget';
import { Dispatch } from 'react';
import { Category } from '../../moneymoney';

export type Props = {
  dispatch: Dispatch<Action>;
  monthKey: string;
  collapsedCategories?: string[];
  defaultOverspendRollover?: boolean;
  date: Date;
  categories: Category[];
  allCategories?: Category[];
  numberFormatter: NumberFormatter;
  month: MonthData;
  prevMonth?: MonthData;
  budget?: Budget;
  prevBudget?: Budget;
  saveCount?: number;
  initialVisible?: boolean;
};
