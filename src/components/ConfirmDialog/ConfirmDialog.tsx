import React, { useEffect, useRef, ReactNode } from 'react';
import ReactDOM from 'react-dom';
import classNames from 'classnames';
import Button from '../Button';
import styles from './ConfirmDialog.module.scss';

type Props = {
  isOpen: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  secondaryLabel?: string;
  danger?: boolean;
  secondaryDanger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onSecondary?: () => void;
};

export default function ConfirmDialog({
  isOpen,
  title,
  children,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  secondaryLabel,
  danger = false,
  secondaryDanger = false,
  onConfirm,
  onCancel,
  onSecondary,
}: Props) {
  const cancelButtonRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    /* Focus the cancel action by default to prevent accidental confirmation */
    const cancelBtn = cancelButtonRef.current?.querySelector('button');
    cancelBtn?.focus();

    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        ev.preventDefault();
        onCancel();
      } else if (
        ev.key === 'Enter' &&
        !danger &&
        !ev.metaKey &&
        !ev.ctrlKey &&
        !ev.altKey
      ) {
        const active = document.activeElement as HTMLElement | null;
        if (!active || active.tagName !== 'BUTTON') {
          ev.stopPropagation();
          ev.preventDefault();
          onConfirm();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, danger, onConfirm, onCancel]);

  if (!isOpen) {
    return null;
  }

  return ReactDOM.createPortal(
    <div
      className={styles.backdrop}
      onMouseDown={(ev) => {
        if (ev.target === ev.currentTarget) {
          onCancel();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        className={styles.dialog}
      >
        <h4 id="confirm-dialog-title" className={styles.title}>
          {title}
        </h4>
        <div className={styles.message}>{children}</div>
        <div className={styles.actions}>
          <div ref={cancelButtonRef}>
            <Button
              type="button"
              className={styles.dialogButton}
              onClick={onCancel}
            >
              {cancelLabel}
            </Button>
          </div>
          {secondaryLabel && onSecondary && (
            <Button
              type="button"
              className={classNames(
                styles.dialogButton,
                secondaryDanger && styles.subtleDangerButton,
              )}
              onClick={onSecondary}
            >
              {secondaryLabel}
            </Button>
          )}
          <Button
            type="button"
            primary={!danger}
            className={classNames(
              styles.dialogButton,
              !danger && styles.primaryButton,
              danger && styles.dangerButton,
            )}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
