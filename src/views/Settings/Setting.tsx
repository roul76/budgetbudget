import React, { ReactNode } from 'react';
import styles from './Settings.module.scss';

type Props = {
  children: ReactNode;
  label: string;
  hint?: string;
  id?: string;
};

export default function Setting({ children, label, hint, id }: Props) {
  return (
    <div className={styles.setting}>
      <label className={styles.label} htmlFor={id}>
        {label}:
      </label>
      <div className={styles.inputWrap}>
        {children}
        {hint && <p className={styles.hint}>{hint}</p>}
      </div>
    </div>
  );
}
