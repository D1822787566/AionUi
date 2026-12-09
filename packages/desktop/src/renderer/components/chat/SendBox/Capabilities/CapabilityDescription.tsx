import { Tooltip } from '@arco-design/web-react';
import React, { useId } from 'react';
import styles from './capabilities.module.css';

/** Keep descriptions readable without changing selection or disabling their trigger. */
export default function CapabilityDescription({
  description,
  disabled,
  children,
}: {
  description?: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <Tooltip
      content={
        <div id={id} className={styles.descriptionText}>
          {description}
        </div>
      }
      disabled={!description?.trim()}
      position='right'
      trigger={['hover', 'focus']}
      escToClose
      getPopupContainer={() => document.body}
      style={{ maxWidth: 'min(360px, calc(100vw - 32px))' }}
      triggerProps={{ mouseEnterDelay: 300, autoFitPosition: true }}
    >
      <div
        className={styles.descriptionTarget}
        data-capability-description=''
        tabIndex={disabled ? 0 : undefined}
        aria-describedby={description?.trim() ? id : undefined}
      >
        {children}
      </div>
    </Tooltip>
  );
}
