import { ipcBridge } from '@/common';
import type { ConversationRuntimeDiagnostics } from '@/common/adapter/ipcBridge';
import { isBackendHttpError } from '@/common/adapter/httpBridge';
import type { TMessage } from '@/common/chat/chatLib';
import type { TChatConversation } from '@/common/config/storage';
import { Button } from '@arco-design/web-react';
import type { SlashCommandMenuItem } from '@/renderer/components/chat/SlashCommandMenu';
import { getConversationOrNull } from '@/renderer/pages/conversation/utils/conversationCache';
import { loadAllConversationMessagesPaged } from '@/renderer/utils/chat/messagePagination';
import {
  buildConversationDiagnosticExport,
  buildDefaultExportFileName,
  formatConversationDiagnosticMarkdown,
  getDefaultExportFileNameSource,
  joinFilePath,
  normalizeExportFileName,
  resolveExportBaseDirectory,
} from '@/renderer/utils/chat/conversationExport';
import { copyText } from '@/renderer/utils/ui/clipboard';
import React, {
  useCallback,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';

type ExportFlowStep = 'closed' | 'menu' | 'filename';

type MessageApi = {
  success?: (content: ReactNode | { content: ReactNode; duration?: number }) => void;
  error?: (content: ReactNode | { content: ReactNode; duration?: number }) => void;
};

type UseConversationExportOptions = {
  conversation_id?: string;
  workspace?: string;
  t: (key: string, options?: Record<string, unknown>) => string;
  messageApi: MessageApi;
};

type UseConversationExportResult = {
  step: ExportFlowStep;
  activeIndex: number;
  filename: string;
  loading: boolean;
  menuItems: SlashCommandMenuItem[];
  isOpen: boolean;
  pathPreview: string;
  openExportFlow: () => Promise<void>;
  selectDirectory: () => Promise<void>;
  closeExportFlow: () => void;
  showMenu: () => void;
  setFilename: (value: string) => void;
  setActiveIndex: (value: number) => void;
  onSelectMenuItem: (key: string) => void;
  handleKeyDown: (event: ReactKeyboardEvent) => boolean;
  submitFilename: () => Promise<void>;
};

export function useConversationExport(options: UseConversationExportOptions): UseConversationExportResult {
  const { conversation_id, workspace, t, messageApi } = options;
  const [step, setStep] = useState<ExportFlowStep>('closed');
  const [activeIndex, setActiveIndex] = useState(0);
  const [filename, setFilename] = useState('');
  const [baseDirectory, setBaseDirectory] = useState('');
  const [loading, setLoading] = useState(false);
  const conversationRef = useRef<TChatConversation | null>(null);
  const messagesRef = useRef<TMessage[] | null>(null);
  const transcriptRef = useRef<string | null>(null);

  const closeExportFlow = useCallback(() => {
    setStep('closed');
    setActiveIndex(0);
    setLoading(false);
  }, []);

  const showMenu = useCallback(() => {
    setStep('menu');
    setActiveIndex(0);
  }, []);

  const loadConversation = useCallback(async (): Promise<TChatConversation | null> => {
    if (!conversation_id) {
      return null;
    }
    if (conversationRef.current?.id === conversation_id) {
      return conversationRef.current;
    }

    const conversation = await getConversationOrNull(conversation_id);
    conversationRef.current = conversation;
    transcriptRef.current = null;
    return conversation;
  }, [conversation_id]);

  const loadTranscript = useCallback(async (): Promise<string | null> => {
    if (!conversation_id) {
      return null;
    }
    if (transcriptRef.current) {
      return transcriptRef.current;
    }

    const conversation = await ipcBridge.conversation.get.invoke({ id: conversation_id });
    conversationRef.current = conversation;
    if (!conversation) {
      return null;
    }

    const [messagesResult, auditResult, runtimeResult] = await Promise.allSettled([
      loadAllConversationMessagesPaged(conversation_id),
      ipcBridge.database.getConversationCompactionAudit.invoke({ conversation_id }),
      ipcBridge.database.getConversationRuntimeDiagnostics.invoke({ conversation_id }),
    ]);
    if (messagesResult.status === 'rejected') throw messagesResult.reason;
    messagesRef.current = messagesResult.value;
    const rejected = [auditResult, runtimeResult].filter((result) => result.status === 'rejected');
    const denied = rejected.find(
      (result) => isBackendHttpError(result.reason) && [401, 403].includes(result.reason.status)
    );
    if (denied) throw denied.reason;
    const missing = rejected.find((result) => isBackendHttpError(result.reason) && result.reason.status === 404);
    if (missing) {
      // Distinguish an old backend's missing route from a deleted/inaccessible conversation.
      const current = await ipcBridge.conversation.get.invoke({ id: conversation_id });
      if (!current) throw missing.reason;
    }
    const failure = (result: PromiseRejectedResult): 'unsupported' | 'unavailable' =>
      isBackendHttpError(result.reason) && [404, 405, 501].includes(result.reason.status)
        ? 'unsupported'
        : 'unavailable';
    const runtimeDiagnostics: ConversationRuntimeDiagnostics =
      runtimeResult.status === 'fulfilled'
        ? runtimeResult.value
        : {
            schemaVersion: 1,
            status: failure(runtimeResult),
            snapshotCutoff: null,
            coverage: {
              reasons: [failure(runtimeResult) === 'unsupported' ? 'backend_unsupported' : 'collection_failed'],
            },
            components: [],
            events: [],
          };
    const diagnostic = buildConversationDiagnosticExport(
      conversation,
      messagesResult.value,
      auditResult.status === 'fulfilled' ? auditResult.value.items : [],
      {
        runtimeDiagnostics,
        compactionAuditCollection:
          auditResult.status === 'fulfilled'
            ? { status: 'complete', reasons: [] }
            : { status: failure(auditResult), reasons: ['collection_failed'] },
      }
    );
    const transcript = formatConversationDiagnosticMarkdown(diagnostic);
    transcriptRef.current = transcript;
    return transcript;
  }, [conversation_id]);

  const openExportFlow = useCallback(async () => {
    if (!conversation_id) {
      messageApi.error?.(t('messages.export.unavailable'));
      return;
    }

    try {
      conversationRef.current = null;
      messagesRef.current = null;
      transcriptRef.current = null;
      const conversation = await loadConversation();
      if (!conversation) {
        messageApi.error?.(t('messages.export.unavailable'));
        return;
      }

      let desktopPath = '';
      if (!workspace?.trim()) {
        try {
          desktopPath = await ipcBridge.application.getPath.invoke({ name: 'desktop' });
        } catch {
          desktopPath = '';
        }
      }

      setBaseDirectory(resolveExportBaseDirectory(workspace, desktopPath));
      const messages = await loadAllConversationMessagesPaged(conversation_id);
      messagesRef.current = messages;
      setFilename(buildDefaultExportFileName(conversation.id, getDefaultExportFileNameSource(conversation, messages)));
      setActiveIndex(0);
      setStep('menu');
    } catch (error) {
      console.error('[useConversationExport] Failed to open export flow:', error);
      messageApi.error?.(t('messages.export.prepareFailed'));
    }
  }, [conversation_id, loadConversation, messageApi, t, workspace]);

  const selectDirectory = useCallback(async () => {
    try {
      const folders = await ipcBridge.dialog.showOpen.invoke({
        properties: ['openDirectory', 'createDirectory'],
        defaultPath: baseDirectory || undefined,
      });
      if (folders?.[0]) {
        setBaseDirectory(folders[0]);
      }
    } catch (error) {
      console.error('[useConversationExport] Failed to select export directory:', error);
      messageApi.error?.(t('messages.export.saveFailed'));
    }
  }, [baseDirectory, messageApi, t]);

  const handleCopy = useCallback(async () => {
    try {
      setLoading(true);
      const transcript = await loadTranscript();
      if (!transcript) {
        messageApi.error?.(t('messages.export.unavailable'));
        closeExportFlow();
        return;
      }
      await copyText(transcript);
      messageApi.success?.(t('messages.export.copySuccess'));
      closeExportFlow();
    } catch (error) {
      console.error('[useConversationExport] Failed to copy export:', error);
      messageApi.error?.(t('messages.export.copyFailed'));
    } finally {
      setLoading(false);
    }
  }, [closeExportFlow, loadTranscript, messageApi, t]);

  const handleSave = useCallback(async () => {
    try {
      setLoading(true);
      const transcript = await loadTranscript();
      if (!transcript) {
        messageApi.error?.(t('messages.export.unavailable'));
        closeExportFlow();
        return;
      }

      const normalizedFileName = normalizeExportFileName(filename);
      const targetPath = joinFilePath(baseDirectory, normalizedFileName);
      const success = await ipcBridge.fs.writeFile.invoke({
        path: targetPath,
        data: transcript,
        workspace: baseDirectory,
      });

      if (!success) {
        messageApi.error?.(t('messages.export.saveFailed'));
        return;
      }

      messageApi.success?.({
        content: (
          <div className='flex flex-col gap-8px'>
            <div>{t('messages.export.saveSuccess', { path: targetPath })}</div>
            <div className='flex justify-end'>
              <Button
                size='mini'
                type='text'
                onClick={() => {
                  void copyText(targetPath)
                    .then(() => {
                      messageApi.success?.(t('common.copySuccess'));
                    })
                    .catch(() => {
                      messageApi.error?.(t('common.copyFailed'));
                    });
                }}
              >
                {t('messages.copy')}
              </Button>
            </div>
          </div>
        ),
        duration: 5000,
      });
      closeExportFlow();
    } catch (error) {
      console.error('[useConversationExport] Failed to save export:', error);
      messageApi.error?.(t('messages.export.saveFailed'));
    } finally {
      setLoading(false);
    }
  }, [baseDirectory, closeExportFlow, filename, loadTranscript, messageApi, t]);

  const onSelectMenuItem = useCallback(
    (key: string) => {
      if (loading) {
        return;
      }
      if (key === 'copy') {
        void handleCopy();
        return;
      }
      if (key === 'save') {
        setStep('filename');
      }
    },
    [handleCopy, loading]
  );

  const submitFilename = useCallback(async () => {
    if (loading) {
      return;
    }
    if (!baseDirectory) {
      messageApi.error?.(t('messages.export.unavailable'));
      return;
    }
    await handleSave();
  }, [baseDirectory, handleSave, loading, messageApi, t]);

  const menuItems = useMemo<SlashCommandMenuItem[]>(
    () => [
      {
        key: 'copy',
        label: t('messages.export.copyLabel'),
        description: t('messages.export.copyDescription'),
      },
      {
        key: 'save',
        label: t('messages.export.saveLabel'),
        description: t('messages.export.saveDescription'),
      },
    ],
    [t]
  );

  const handleKeyDown = useCallback(
    (event: ReactKeyboardEvent) => {
      if (step === 'closed') {
        return false;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        if (step === 'filename') {
          showMenu();
        } else {
          closeExportFlow();
        }
        return true;
      }

      if (step === 'menu') {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setActiveIndex((prev) => (prev + 1) % menuItems.length);
          return true;
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          setActiveIndex((prev) => (prev - 1 + menuItems.length) % menuItems.length);
          return true;
        }
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          const activeMenuItem = menuItems[activeIndex] ?? menuItems[0];
          if (activeMenuItem) {
            onSelectMenuItem(activeMenuItem.key);
          }
          return true;
        }
        return false;
      }

      if (step === 'filename' && event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        void submitFilename();
        return true;
      }

      return false;
    },
    [activeIndex, closeExportFlow, menuItems, onSelectMenuItem, showMenu, step, submitFilename]
  );

  return {
    step,
    activeIndex,
    filename,
    loading,
    menuItems,
    isOpen: step !== 'closed',
    pathPreview: baseDirectory
      ? joinFilePath(baseDirectory, normalizeExportFileName(filename))
      : normalizeExportFileName(filename),
    openExportFlow,
    selectDirectory,
    closeExportFlow,
    showMenu,
    setFilename,
    setActiveIndex,
    onSelectMenuItem,
    handleKeyDown,
    submitFilename,
  };
}
