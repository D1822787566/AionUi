import { Button, Input, Message, Modal, Popover } from '@arco-design/web-react';
import { FileText, Search } from '@icon-park/react';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePromptTemplates } from './data';
import PromptLibrary from './Library';
import { promptMatches, type PromptChoice, type PromptTab } from './types';
import type { PromptAnchor, PromptInsertion } from './usePromptInsertion';
import styles from './PromptTemplates.module.css';

const quickTabs: PromptTab[] = ['all', 'favorites', 'public', 'personal'];

export default function PromptTrigger({
  insertion,
  disabled,
}: {
  insertion: PromptInsertion;
  disabled?: boolean;
}): React.ReactElement | null {
  const { t } = useTranslation();
  const data = usePromptTemplates();
  const [hover, setHover] = useState(false);
  const [modal, setModal] = useState<'picker' | 'library'>();
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<PromptTab>('all');
  const anchor = useRef<PromptAnchor | undefined>(undefined);
  const token = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      token.current++;
    };
  }, []);
  const capture = async (command = false): Promise<void> => {
    const request = ++token.current;
    const early = insertion.capture(command);
    anchor.current = early;
    await data?.load(true);
    if (request === token.current && mounted.current && early) anchor.current = insertion.bind(early) ?? early;
  };
  const open = (kind: 'picker' | 'library', command = false): void => {
    if (disabled) return;
    void capture(command);
    setHover(false);
    setModal(kind);
  };
  useEffect(() => {
    if (insertion.request) open('picker', insertion.request.command);
  }, [insertion.request]);
  useEffect(() => {
    if (anchor.current && !anchor.current.userId) anchor.current = insertion.bind(anchor.current) ?? anchor.current;
  }, [data?.userId]);
  const use = async (choice: PromptChoice): Promise<boolean> => {
    const inserted = await insertion.insert(choice, anchor.current);
    if (inserted) {
      setHover(false);
      setModal(undefined);
      token.current++;
    } else Message.warning(t('conversation.promptTemplates.errors.PROMPT_TARGET_CHANGED'));
    return inserted;
  };
  if (!data) return null;
  const filtered = data.choices(tab).filter((item) => promptMatches(item, query, ''));
  const content = (
    <div className={styles.quick}>
      <header>
        <strong>{t('conversation.promptTemplates.title')}</strong>
        <small>{t('conversation.promptTemplates.quickHint')}</small>
      </header>
      <Input
        size='small'
        prefix={<Search />}
        value={query}
        onChange={setQuery}
        maxLength={200}
        allowClear
        placeholder={t('conversation.promptTemplates.searchShort')}
        aria-label={t('conversation.promptTemplates.searchShort')}
      />
      <div className={styles.tags}>
        {quickTabs.map((value) => (
          <Button
            size='mini'
            key={value}
            type={tab === value ? 'secondary' : 'text'}
            aria-pressed={tab === value}
            onClick={() => setTab(value)}
          >
            {t(
              value === 'public'
                ? 'conversation.promptTemplates.publicShort'
                : value === 'personal'
                  ? 'conversation.promptTemplates.personalShort'
                  : `conversation.promptTemplates.${value}`
            )}
          </Button>
        ))}
      </div>
      <div className={styles.quickList}>
        {filtered.slice(0, 10).map((item) => (
          <Button type='text' className={styles.quickRow} key={item.key} onClick={() => void use(item)}>
            <FileText size={14} />
            <span className={styles.quickText}>
              <strong>{item.name}</strong>
              <small>{item.body.replace(/\s+/g, ' ').slice(0, 100)}</small>
            </span>
            <small>
              {t(
                item.kind === 'personal'
                  ? 'conversation.promptTemplates.personalShort'
                  : 'conversation.promptTemplates.publicShort'
              )}
            </small>
          </Button>
        ))}
        {!filtered.length && (
          <p className={styles.muted}>
            {t(data.loading ? 'conversation.promptTemplates.loading' : 'conversation.promptTemplates.noMatches')}
          </p>
        )}
      </div>
      <footer>
        <Button type='text' size='mini' onClick={() => open('picker')}>
          {t('conversation.promptTemplates.allTemplates')}
        </Button>
        <Button type='text' size='mini' onClick={() => open('library')}>
          {t('conversation.promptTemplates.manage')}
        </Button>
      </footer>
    </div>
  );
  return (
    <>
      <Popover
        trigger='hover'
        position='tl'
        style={{ width: 398, maxWidth: 'calc(100vw - 24px)' }}
        triggerProps={{ autoFitPosition: true }}
        content={content}
        popupVisible={hover && !modal}
        onVisibleChange={(visible) => {
          setHover(visible);
          if (visible) void capture();
        }}
      >
        <Button
          type='text'
          size='mini'
          disabled={disabled}
          icon={<FileText />}
          className={styles.trigger}
          aria-haspopup='dialog'
          aria-expanded={Boolean(modal)}
          onMouseDown={(event) => {
            event.preventDefault();
            anchor.current = insertion.capture();
          }}
          onClick={() => open('picker')}
        >
          {t('conversation.promptTemplates.title')}
        </Button>
      </Popover>
      {modal && (
        <Modal
          visible
          title={t('conversation.promptTemplates.title')}
          footer={null}
          focusLock
          autoFocus
          maskClosable={false}
          className={styles.libraryModal}
          style={{ width: modal === 'picker' ? 'min(880px, calc(100vw - 24px))' : 'min(1120px, calc(100vw - 24px))' }}
          onCancel={() => {
            setModal(undefined);
            token.current++;
          }}
        >
          <PromptLibrary picker={modal === 'picker'} onUse={use} onClose={() => setModal(undefined)} />
        </Modal>
      )}
    </>
  );
}
