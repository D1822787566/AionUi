import React from 'react';
import { Button, Tooltip } from '@arco-design/web-react';
import { Book } from '@icon-park/react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { useExampleCenterEnabled } from '@/renderer/pages/ExampleCenter/useExampleCenter';

export default function SiderExampleEntry({ collapsed, onSelect }: { collapsed: boolean; onSelect?: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const enabled = useExampleCenterEnabled();
  if (!enabled) return null;
  return (
    <Tooltip content={collapsed ? t('settings.exampleCenter.title') : ''} position='right'>
      <Button
        aria-label={t('settings.exampleCenter.title')}
        type='text'
        icon={<Book size={18} />}
        long
        className={`${collapsed ? 'justify-center' : 'justify-start'} min-h-34px rd-8px text-t-primary ${pathname.startsWith('/example-center') ? 'bg-fill-3' : ''}`}
        onClick={() => {
          void navigate('/example-center');
          onSelect?.();
        }}
      >
        {!collapsed && t('settings.exampleCenter.title')}
      </Button>
    </Tooltip>
  );
}
