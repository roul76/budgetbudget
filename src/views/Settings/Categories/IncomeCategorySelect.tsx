import React, { useCallback, useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { Props as P } from './Types';
import { Category } from '../../../moneymoney';
import { ACTION_SETTINGS_UPDATE_INCOME_CATEGORY } from '../../../budget';
import styles from './Categories.module.scss';

type Props = {
  dispatch: P['dispatch'];
  categoryId: string | null;
  incomeCategoryIds: (string | null)[];
  categories: Category[];
};

export default function IncomeCategorySelect({
  categoryId,
  incomeCategoryIds,
  categories,
  dispatch,
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const handleSelect = useCallback(
    (value: string) => {
      setIsOpen(false);
      dispatch({
        type: ACTION_SETTINGS_UPDATE_INCOME_CATEGORY,
        payload: {
          oldCategoryId: categoryId,
          categoryId: value,
        },
      });
    },
    [categoryId, dispatch],
  );

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleOutsideClick = (ev: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(ev.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    const handleEscape = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        setIsOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  const selectedCategory = categoryId
    ? categories.find((cat) => cat.uuid === categoryId)
    : undefined;

  return (
    <div ref={containerRef} className={styles.incomeCategoryDropdown}>
      <button
        type="button"
        className={styles.incomeCategoryTrigger}
        title={selectedCategory?.name}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <span className={styles.incomeCategoryTriggerContent}>
          {selectedCategory ? (
            <>
              <img
                src={selectedCategory.icon}
                alt=""
                className={styles.incomeCategoryIcon}
              />
              <span className={styles.incomeCategoryTriggerLabel}>
                {selectedCategory.name}
              </span>
            </>
          ) : categoryId ? (
            <span className={styles.incomeCategoryTriggerLabel}>
              - currently unused -
            </span>
          ) : (
            <span className={styles.incomeCategoryTriggerLabel}>
              [please select]
            </span>
          )}
        </span>
        <span className={styles.incomeCategoryChevron}>▼</span>
      </button>

      {isOpen && (
        <ul role="listbox" className={styles.incomeCategoryMenu}>
          {categories.map(({ uuid, name, group, indentation, icon }) => {
            if (categoryId !== uuid && incomeCategoryIds.includes(uuid)) {
              return null;
            }
            return (
              <li
                key={uuid}
                style={{ '--indentation': indentation } as React.CSSProperties}
              >
                {group ? (
                  <span className={styles.incomeCategoryGroup}>
                    <img
                      src={icon}
                      alt=""
                      className={styles.incomeCategoryIcon}
                    />
                    {name}
                  </span>
                ) : (
                  <button
                    type="button"
                    role="option"
                    aria-selected={categoryId === uuid}
                    className={classNames(
                      styles.incomeCategoryOption,
                      categoryId === uuid && styles.incomeCategoryOptionSelected,
                    )}
                    onClick={() => handleSelect(uuid)}
                  >
                    <img
                      src={icon}
                      alt=""
                      className={styles.incomeCategoryIcon}
                    />
                    {name}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
