import React, { useCallback, useMemo } from 'react';
import { Props } from './Types';
import IncomeCategories from './IncomeCategories';
import { Category, MoneyMoneyRes } from '../../../moneymoney';
import { filterEmptyCategoryGroups } from '../../../lib';
import Setting from '../Setting';
import { ACTION_SETTINGS_SET_HIDDEN_CATEGORIES } from '../../../budget';
import styles from '../Settings.module.scss';

function getDescendantCategoryIds(
  categories: Category[],
  groupIndex: number,
  incomeIds: Set<string | null>,
): string[] {
  const groupIndent = categories[groupIndex].indentation;
  const ids: string[] = [];
  for (let i = groupIndex + 1; i < categories.length; i++) {
    const cat = categories[i];
    if (cat.indentation <= groupIndent) {
      break;
    }
    if (!cat.group && !incomeIds.has(cat.uuid)) {
      ids.push(cat.uuid);
    }
  }
  return ids;
}

export default function CategorySettings({
  moneyMoney: { readCategories },
  ...props
}: Omit<Props, 'categories'> & {
  moneyMoney: MoneyMoneyRes;
}) {
  const [categories] = readCategories();
  const hiddenCategories = useMemo(
    () => props.state.settings.hiddenCategories || [],
    [props.state.settings.hiddenCategories],
  );
  const hiddenSet = useMemo(() => new Set(hiddenCategories), [hiddenCategories]);
  const incomeIds = useMemo(
    () => new Set(props.state.settings.incomeCategories.map(({ id }) => id)),
    [props.state.settings.incomeCategories],
  );

  const visibleCategories = useMemo(
    () =>
      filterEmptyCategoryGroups(
        categories.filter((cat) => !incomeIds.has(cat.uuid)),
      ),
    [categories, incomeIds],
  );

  const groupDescendantsMap = useMemo(() => {
    const map = new Map<string, string[]>();
    visibleCategories.forEach((cat, idx) => {
      if (cat.group) {
        map.set(
          cat.uuid,
          getDescendantCategoryIds(visibleCategories, idx, incomeIds),
        );
      }
    });
    return map;
  }, [visibleCategories, incomeIds]);

  const toggleHidden = useCallback(
    (uuid: string) => {
      const next = hiddenSet.has(uuid)
        ? hiddenCategories.filter((id) => id !== uuid)
        : hiddenCategories.concat(uuid);
      props.dispatch({
        type: ACTION_SETTINGS_SET_HIDDEN_CATEGORIES,
        payload: next,
      });
    },
    [hiddenCategories, hiddenSet, props],
  );

  const toggleGroupHidden = useCallback(
    (groupUuid: string) => {
      const descendantIds = groupDescendantsMap.get(groupUuid) || [];
      if (!descendantIds.length) {
        return;
      }
      const allSelected = descendantIds.every((id) => hiddenSet.has(id));
      const descendantSet = new Set(descendantIds);
      const next = allSelected
        ? hiddenCategories.filter((id) => !descendantSet.has(id))
        : Array.from(new Set([...hiddenCategories, ...descendantIds]));
      props.dispatch({
        type: ACTION_SETTINGS_SET_HIDDEN_CATEGORIES,
        payload: next,
      });
    },
    [groupDescendantsMap, hiddenCategories, hiddenSet, props],
  );

  return (
    <>
      <IncomeCategories {...props} categories={categories} />
      <hr />
      <Setting
        label="Hidden categories"
        hint="Selected categories are excluded from the budget table (useful for internal transfers or irrelevant MoneyMoney categories). Selecting a group toggles all categories within it."
      >
        <ul className={styles.accountList}>
          {visibleCategories.map(({ uuid, name, indentation, group, icon }) => {
            if (group) {
              const descendants = groupDescendantsMap.get(uuid) || [];
              const selectedCount = descendants.filter((id) =>
                hiddenSet.has(id),
              ).length;
              const allSelected =
                descendants.length > 0 && selectedCount === descendants.length;
              const someSelected =
                selectedCount > 0 && selectedCount < descendants.length;

              return (
                <li key={uuid} style={{ '--indentation': indentation } as any}>
                  <label className={styles.accountListEntry}>
                    <input
                      type="checkbox"
                      disabled={descendants.length === 0}
                      checked={allSelected}
                      ref={(el) => {
                        if (el) {
                          el.indeterminate = someSelected;
                        }
                      }}
                      onChange={() => toggleGroupHidden(uuid)}
                    />
                    <img src={icon} alt="" className={styles.accountListIcon} />
                    <strong>{name}</strong>
                  </label>
                </li>
              );
            }

            return (
              <li key={uuid} style={{ '--indentation': indentation } as any}>
                <label className={styles.accountListEntry}>
                  <input
                    type="checkbox"
                    checked={hiddenSet.has(uuid)}
                    onChange={() => toggleHidden(uuid)}
                  />
                  <img src={icon} alt="" className={styles.accountListIcon} />
                  {name}
                </label>
              </li>
            );
          })}
        </ul>
      </Setting>
    </>
  );
}
