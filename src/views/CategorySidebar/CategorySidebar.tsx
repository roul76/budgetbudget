import React, {
  MutableRefObject,
  useCallback,
  useMemo,
  Dispatch,
  memo,
} from 'react';
import { Sidebar, Row } from '../../components';
import { Category } from '../../moneymoney';
import styles from './CategorySidebar.module.scss';
import { Action, ACTION_SETTINGS_SET_CATEGORY_COLLAPSED } from '../../budget';
import { mapCategories } from '../../lib';

type Props = {
  categories: Category[];
  innerRef?: MutableRefObject<HTMLDivElement | null>;
  budgetName: string;
  isModified?: boolean;
  collapsedCategories?: string[];
  dispatch: Dispatch<Action>;
  onOpenSettings?: () => void;
};

function CategorySidebar({
  categories,
  innerRef,
  budgetName,
  isModified = false,
  collapsedCategories = [],
  dispatch,
  onOpenSettings,
}: Props) {
  const groupsWithChildren = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < categories.length; i++) {
      const cat = categories[i];
      if (!cat.group) {
        continue;
      }
      for (let j = i + 1; j < categories.length; j++) {
        const next = categories[j];
        if (next.indentation <= cat.indentation) {
          break;
        }
        if (!next.group) {
          set.add(cat.uuid);
          break;
        }
      }
    }
    return set;
  }, [categories]);

  const showCategory = useCallback(
    (ev: React.MouseEvent<HTMLButtonElement, MouseEvent>) => {
      dispatch({
        type: ACTION_SETTINGS_SET_CATEGORY_COLLAPSED,
        payload: {
          id: ev.currentTarget.name,
          collapsed: false,
        },
      });
    },
    [dispatch],
  );

  const hideCategory = useCallback(
    (ev: React.MouseEvent<HTMLButtonElement, MouseEvent>) => {
      dispatch({
        type: ACTION_SETTINGS_SET_CATEGORY_COLLAPSED,
        payload: {
          id: ev.currentTarget.name,
          collapsed: true,
        },
      });
    },
    [dispatch],
  );

  return (
    <div className={styles.sidebarWrap}>
      <div className={styles.sidebarHeader}>
        <div className={styles.budgetTitleGroup}>
          <h3>{budgetName}</h3>
          {isModified && <span className={styles.modifiedLabel}>Modified</span>}
        </div>
        {onOpenSettings && (
          <button
            type="button"
            className={styles.settingsButton}
            onClick={onOpenSettings}
            data-tooltip="Budget Settings (⌥⌘,)"
            aria-label="Budget Settings"
          >
            ⚙
          </button>
        )}
      </div>
      <Sidebar innerRef={innerRef} className={styles.categorySidebar}>
        {mapCategories(
          categories,
          collapsedCategories,
          ({ uuid, name, group, indentation, icon }, i, groupClosed) => {
            const hasChildren = group && groupsWithChildren.has(uuid);
            return (
              <Row
                key={uuid}
                indent={indentation}
                leaf={!group}
                odd={!(i % 2)}
                groupClosed={groupClosed}
                className={styles.row}
              >
                {!group && (
                  <span
                    style={{ backgroundImage: `url(${icon})` }}
                    className={styles.icon}
                  />
                )}
                <span className={styles.title}>{name}</span>
                {hasChildren && (
                  <>
                    <span className={styles.spacer} />
                    {collapsedCategories.includes(uuid) ? (
                      <button
                        className={styles.showHide}
                        name={uuid}
                        onClick={showCategory}
                      >
                        Show
                      </button>
                    ) : (
                      <button
                        className={styles.showHide}
                        name={uuid}
                        onClick={hideCategory}
                      >
                        Hide
                      </button>
                    )}
                  </>
                )}
              </Row>
            );
          },
        )}
      </Sidebar>
    </div>
  );
}

export default memo(CategorySidebar);
