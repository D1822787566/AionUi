import React from 'react';
import { Button, Tooltip } from '@arco-design/web-react';
import { Book } from '@icon-park/react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { useExampleCenterEnabled } from '@/renderer/pages/ExampleCenter/useExampleCenter';
import type { SiderTooltipProps } from '@/renderer/utils/ui/siderTooltip';
import styles from './SiderExampleEntry.module.css';

type SiderExampleEntryProps = {
  collapsed: boolean;
  isMobile?: boolean;
  siderTooltipProps: SiderTooltipProps;
  onSelect?: () => void;
};

export default function SiderExampleEntry({
  collapsed,
  isMobile = false,
  siderTooltipProps,
  onSelect,
}: SiderExampleEntryProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const enabled = useExampleCenterEnabled();
  if (!enabled) return null;
  const active = pathname.startsWith('/example-center');
  return (
    <Tooltip {...siderTooltipProps} content={t('settings.exampleCenter.title')} position='right'>
      <Button
        aria-label={t('settings.exampleCenter.title')}
        aria-current={active ? 'page' : undefined}
        type='text'
        long
        className={`${styles.entry} ${collapsed ? styles.collapsed : ''} ${active ? styles.selected : ''} ${isMobile ? 'sider-footer-btn-mobile' : ''}`}
        onClick={() => {
          void navigate('/example-center');
          onSelect?.();
        }}
      >
        <span className={styles.icon}>
          <Book theme='outline' size={collapsed ? 20 : 16} fill='currentColor' />
        </span>
        {!collapsed && <span className={styles.label}>{t('settings.exampleCenter.title')}</span>}
      </Button>
    </Tooltip>
  );
}
