import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { SWRConfig } from 'swr';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import '@arco-design/web-react/dist/css/arco.css';
import 'virtual:uno.css';
import '@/renderer/styles/themes/index.css';
import '@/renderer/styles/arco-override.css';
import zh from '@/renderer/services/i18n/locales/zh-CN';
import PluginManagement from '@/renderer/pages/settings/ExtensionSettingsPage/PluginManagement';
import InteractiveModeToggle from '@/renderer/components/Markdown/InteractiveAnswer/InteractiveModeToggle';
import MarkdownView from '@/renderer/components/Markdown';
import { InteractiveAnswerContext } from '@/renderer/components/Markdown/InteractiveAnswer/context';
await i18next
  .use(initReactI18next)
  .init({ lng: 'zh-CN', resources: { 'zh-CN': { translation: zh } }, interpolation: { escapeValue: false } });
const fixture = await fetch('/oia-fixture-data').then((r) => r.json());
createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <SWRConfig value={{ dedupingInterval: 0 }}>
      <main className='max-w-1000px mx-auto p-24px'>
        <PluginManagement embedded />
        <section className='mt-24px border-t border-b-base pt-16px'>
          <div className='flex items-center justify-between'>
            <h2>回答区域验收</h2>
            <InteractiveModeToggle conversation='browser-conversation' />
          </div>
          <InteractiveAnswerContext.Provider
            value={{ conversation: 'browser-conversation', message: 'browser-message', settled: true }}
          >
            <MarkdownView>{fixture.text}</MarkdownView>
          </InteractiveAnswerContext.Provider>
        </section>
      </main>
    </SWRConfig>
  </BrowserRouter>
);
