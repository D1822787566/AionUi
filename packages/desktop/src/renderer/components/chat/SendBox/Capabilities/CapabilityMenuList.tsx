import React from 'react';
import AionInlineSearchInput from '@/renderer/components/base/AionInlineSearchInput';

/**
 * Shared shell for the skills / MCP submenu popups: an optional pinned search
 * box on top and a single scroll container below (`.dropdown-search-scroll`,
 * see arco-override.css), mirroring RuntimeSelectorModelList's layout so the
 * search box never scrolls away with the list.
 */
const CapabilityMenuList: React.FC<{
  showSearch: boolean;
  query: string;
  onQueryChange: (value: string) => void;
  placeholder: string;
  searchTestId: string;
  emptyText: string;
  isEmpty: boolean;
  children: React.ReactNode;
}> = ({ showSearch, query, onQueryChange, placeholder, searchTestId, emptyText, isEmpty, children }) => (
  <>
    {showSearch ? (
      <div className='px-6px pt-4px pb-6px' style={{ background: 'var(--color-bg-popup)' }}>
        <AionInlineSearchInput
          value={query}
          onChange={onQueryChange}
          placeholder={placeholder}
          data-testid={searchTestId}
        />
      </div>
    ) : null}
    <div className='dropdown-search-scroll max-h-320px overflow-y-auto'>
      {isEmpty ? <div className='px-12px py-10px text-12px text-t-tertiary text-center'>{emptyText}</div> : children}
    </div>
  </>
);

export default CapabilityMenuList;
