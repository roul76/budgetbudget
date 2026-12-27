import startOfMonth from 'date-fns/startOfMonth';
import subMonths from 'date-fns/subMonths';
import getToday from './getToday';
import getSharedSettings from './getSharedSettings';
import { BudgetState } from '../budget';

const appDefaults = getSharedSettings().getAppSettings();

const settings: BudgetState['settings'] = {
  accounts: [],
  currency: appDefaults.defaultCurrency || 'EUR',
  incomeCategories: [],
  fractionDigits: appDefaults.defaultFractionDigits ?? 2,
  ignorePendingTransactions: appDefaults.defaultIgnorePending ?? false,
  startDate: startOfMonth(subMonths(getToday(), 1)).getTime(),
  startBalance: 0,
  defaultOverspendRollover: false,
  monthStartDay: 1,
  hiddenCategories: [],
};

export default settings;
