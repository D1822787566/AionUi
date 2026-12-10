import type { CapabilityMention, CapabilityReceipt } from '@/common/chat/slash/capabilities';
import { capabilityMentionMatchesText, isCapabilityMentionArray } from '@/common/chat/slash/capabilities';
import { Button, Popover } from '@arco-design/web-react';
import { CloseSmall, Lightning, Shield } from '@icon-park/react';
import React from 'react';
import { useTranslation } from 'react-i18next';
import styles from './capabilities.module.css';

/** Only stored identities with matching, non-overlapping text become widgets. */
export function matchedCapabilities<T extends CapabilityMention>(text: string, mentions: T[]): T[] {
  return mentions
    .filter(
      (mention) =>
        isCapabilityMentionArray([mention]) &&
        capabilityMentionMatchesText(text, mention) &&
        !mentions.some((other) => other !== mention && other.start < mention.end && other.end > mention.start)
    )
    .sort((a, b) => a.start - b.start);
}

export function CapabilityToken({ mention, onRemove }: { mention: CapabilityMention; onRemove?: () => void }) {
  const { t } = useTranslation();
  const icon = mention.kind === 'skill' ? <Lightning size={14} aria-hidden /> : <Shield size={14} aria-hidden />;
  return (
    <span
      className={`${styles.token} ${onRemove ? styles.removable : ''}`}
      data-capability-kind={mention.kind}
      role='group'
      aria-label={`${mention.kind === 'skill' ? 'Skill' : 'MCP'} · ${mention.name}`}
      title={`${mention.kind === 'skill' ? 'Skill' : 'MCP'}${mention.temporary ? ` · ${t('conversation.capabilities.temporary')}` : ''}`}
    >
      {icon}
      <span className={styles.name}>{mention.name}</span>
      {onRemove && (
        <Button
          type='text'
          size='mini'
          className={styles.remove}
          icon={<CloseSmall size={12} />}
          aria-label={t('conversation.capabilities.remove', { name: mention.name })}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onRemove}
        />
      )}
    </span>
  );
}

export function CapabilityHistoryToken({ receipt }: { receipt: CapabilityReceipt }) {
  const { t } = useTranslation();
  return (
    <Popover
      trigger='click'
      content={
        <div className='max-w-320px whitespace-pre-wrap'>
          <div>{t(`conversation.capabilities.status.${receipt.status}`)}</div>
          {receipt.reason && <div>{receipt.reason}</div>}
          {receipt.calls?.map((call, index) => (
            <div key={index}>
              {call.tool}: {t(`conversation.capabilities.status.${call.status}`)}
            </div>
          ))}
          {receipt.tool && !receipt.calls?.length && <div>{receipt.tool}</div>}
        </div>
      }
    >
      <Button
        type='text'
        className={styles.history}
        aria-label={`${receipt.kind === 'skill' ? 'Skill' : 'MCP'} · ${receipt.name}`}
      >
        <CapabilityToken mention={receipt} />
      </Button>
    </Popover>
  );
}
