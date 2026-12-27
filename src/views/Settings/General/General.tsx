import React, { useCallback } from 'react';
import Setting from '../Setting';
import NameSetting from './Name';
import AccountSetting from './Account';
import FractionDigitsSetting from './FractionDigits';
import StartDateSetting from './StartDate';
import StartBalanceSetting from './StartBalance';
import CurrencySetting from './Currency';
import { Props } from './Types';
import { NumberFormatter } from '../../../lib/createNumberFormatter';
import IgnorePendingTransactionsSetting from './IgnorePendingTransactions';
import Input from '../Input';
import {
  ACTION_SETTINGS_SET_DEFAULT_OVERSPEND_ROLLOVER,
  ACTION_SETTINGS_SET_MONTH_START_DAY,
} from '../../../budget';

export default function Settings(
  props: Props & { numberFormatter: NumberFormatter },
) {
  const {
    defaultOverspendRollover = false,
    monthStartDay = 1,
  } = props.state.settings;

  const handleMonthStartDayChange = useCallback(
    (ev: React.ChangeEvent<HTMLInputElement>) => {
      const parsed = parseInt(ev.target.value, 10);
      if (!isNaN(parsed)) {
        props.dispatch({
          type: ACTION_SETTINGS_SET_MONTH_START_DAY,
          payload: parsed,
        });
      }
    },
    [props],
  );

  return (
    <>
      <NameSetting {...props} />
      <CurrencySetting {...props} />
      <hr />
      <Setting label="Accounts">
        <AccountSetting {...props} />
      </Setting>
      <hr />
      <FractionDigitsSetting {...props} />
      <hr />
      <IgnorePendingTransactionsSetting {...props} />
      <hr />
      <Setting
        label="Rollover overspending"
        hint="Carry negative category balances into the following month instead of deducting them from To Budget."
        id="setting-default-rollover"
      >
        <input
          type="checkbox"
          id="setting-default-rollover"
          checked={defaultOverspendRollover}
          onChange={(ev) =>
            props.dispatch({
              type: ACTION_SETTINGS_SET_DEFAULT_OVERSPEND_ROLLOVER,
              payload: ev.target.checked,
            })
          }
        />
      </Setting>
      <Setting
        label="Month start day (1–28)"
        hint="Shift the monthly cycle to start on a specific day (e.g. payday on the 25th assigns transactions from the 25th onward to the next month)."
        id="setting-month-start-day"
      >
        <Input
          type="number"
          id="setting-month-start-day"
          min="1"
          max="28"
          value={monthStartDay}
          onChange={handleMonthStartDayChange}
        />
      </Setting>
      <hr />
      <StartDateSetting {...props} />
      <StartBalanceSetting {...props} />
    </>
  );
}
