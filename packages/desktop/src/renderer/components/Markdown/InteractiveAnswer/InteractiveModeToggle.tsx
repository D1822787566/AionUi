import React, { useEffect, useRef, useState } from 'react';
import { Message, Switch, Tooltip } from '@arco-design/web-react';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';
import { interactiveApi } from '@/common/chat/interactive/api';
import { useInteractiveRuntime } from './useInteractiveRuntime';
type ControlProps = {
  checked: boolean;
  disabled: boolean;
  busy?: boolean;
  unavailable?: boolean;
  onChange: (enabled: boolean) => void;
};
function ModeControl({ checked, disabled, busy, unavailable, onChange }: ControlProps) {
  const { t } = useTranslation();
  return (
    <Tooltip content={t(unavailable ? 'conversation.interactive.unavailable' : 'conversation.interactive.hint')}>
      <span className='flex items-center gap-6px text-12px text-t-primary'>
        <span>{t('conversation.interactive.title')}</span>
        <Switch
          size='small'
          aria-label={t('conversation.interactive.title')}
          checked={checked}
          loading={busy}
          disabled={disabled}
          onChange={onChange}
        />
      </span>
    </Tooltip>
  );
}

/** Draft selection is carried by the create request, never written after the first send. */
export function DraftInteractiveModeToggle({
  enabled,
  available,
  disabled,
  onChange,
}: {
  enabled: boolean;
  available: boolean;
  disabled: boolean;
  onChange: (enabled: boolean) => void;
}) {
  return (
    <ModeControl
      checked={available && enabled}
      disabled={disabled || !available}
      unavailable={!available}
      onChange={onChange}
    />
  );
}

export default function InteractiveModeToggle({ conversation }: { conversation: string }) {
  const { t } = useTranslation();
  const { available } = useInteractiveRuntime();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const { data, mutate } = useSWR(
    ['interactive-mode', conversation, available],
    () => interactiveApi.mode.invoke({ conversation }),
    { shouldRetryOnError: false }
  );
  useEffect(() => {
    setBusy(false);
    lock.current = false;
  }, [conversation]);
  return (
    <ModeControl
      checked={data?.enabled ?? false}
      busy={busy}
      unavailable={!!data?.reason}
      disabled={busy || !data || (!data.available && !data.enabled)}
      onChange={async (enabled) => {
        if (lock.current) return;
        lock.current = true;
        setBusy(true);
        try {
          const next = await interactiveApi.setMode.invoke({ conversation, enabled });
          await mutate(next, false);
        } catch {
          Message.error(t('conversation.interactive.failed'));
        } finally {
          lock.current = false;
          setBusy(false);
        }
      }}
    />
  );
}
