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
import {
  Action,
  ACTION_SETTINGS_SET_CATEGORY_COLLAPSED,
  ACTION_SETTINGS_SET_CATEGORIES_COLLAPSED,
} from '../../budget';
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
  const {
    groupsWithChildren,
    descendantGroupsMap,
    directChildGroupsMap,
  } = useMemo(() => {
    const withChildren = new Set<string>();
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
          withChildren.add(cat.uuid);
          break;
        }
      }
    }

    const allDescendantsMap = new Map<string, string[]>();
    const directChildrenMap = new Map<string, string[]>();

    for (let i = 0; i < categories.length; i++) {
      const cat = categories[i];
      if (!cat.group || !withChildren.has(cat.uuid)) {
        continue;
      }
      let directIndent = Infinity;
      const descendantEntries: { uuid: string; indentation: number }[] = [];
      for (let j = i + 1; j < categories.length; j++) {
        const next = categories[j];
        if (next.indentation <= cat.indentation) {
          break;
        }
        if (next.group && withChildren.has(next.uuid)) {
          descendantEntries.push({
            uuid: next.uuid,
            indentation: next.indentation,
          });
          if (next.indentation < directIndent) {
            directIndent = next.indentation;
          }
        }
      }
      if (descendantEntries.length > 0) {
        allDescendantsMap.set(
          cat.uuid,
          descendantEntries.map((entry) => entry.uuid),
        );
        directChildrenMap.set(
          cat.uuid,
          descendantEntries
            .filter((entry) => entry.indentation === directIndent)
            .map((entry) => entry.uuid),
        );
      }
    }

    return {
      groupsWithChildren: withChildren,
      descendantGroupsMap: allDescendantsMap,
      directChildGroupsMap: directChildrenMap,
    };
  }, [categories]);

  const collapsedSet = useMemo(
    () => new Set(collapsedCategories),
    [collapsedCategories],
  );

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

  const toggleSubtreeCollapsed = useCallback(
    (groupUuid: string, collapsed: boolean) => {
      const ids = collapsed
        ? descendantGroupsMap.get(groupUuid)
        : [groupUuid, ...(directChildGroupsMap.get(groupUuid) || [])];
      if (!ids || !ids.length) {
        return;
      }
      dispatch({
        type: ACTION_SETTINGS_SET_CATEGORIES_COLLAPSED,
        payload: {
          ids,
          collapsed,
        },
      });
    },
    [dispatch, descendantGroupsMap, directChildGroupsMap],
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
            const directGroups = group ? directChildGroupsMap.get(uuid) : undefined;
            const hasSubtreeGroups = Boolean(directGroups && directGroups.length > 0);
            const isGroupCollapsed = collapsedSet.has(uuid);
            const hasCollapsedSubgroups =
              isGroupCollapsed ||
              Boolean(
                directGroups && directGroups.some((id) => collapsedSet.has(id)),
              );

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
                    {hasSubtreeGroups && (
                      <button
                        type="button"
                        className={styles.showHide}
                        onClick={() =>
                          toggleSubtreeCollapsed(uuid, !hasCollapsedSubgroups)
                        }
                        data-tooltip={
                          hasCollapsedSubgroups ? 'Expand All' : 'Collapse All'
                        }
                        aria-label={
                          hasCollapsedSubgroups
                            ? `Expand all in ${name}`
                            : `Collapse all in ${name}`
                        }
                      >
                        {hasCollapsedSubgroups ? '+' : '−'}
                      </button>
                    )}
                    {isGroupCollapsed ? (
                      <button
                        type="button"
                        className={styles.showHide}
                        name={uuid}
                        onClick={showCategory}
                        data-tooltip={`Expand ${name}`}
                        aria-label={`Expand ${name}`}
                      >
                        ▸
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={styles.showHide}
                        name={uuid}
                        onClick={hideCategory}
                        data-tooltip={`Collapse ${name}`}
                        aria-label={`Collapse ${name}`}
                      >
                        ▾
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
