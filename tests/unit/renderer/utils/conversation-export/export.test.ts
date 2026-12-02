import { describe, expect, it } from 'vitest';

import type { TMessage } from '@/common/chat/chatLib';
import type { TChatConversation } from '@/common/config/storage';
import {
  buildConversationDiagnosticExport,
  formatConversationDiagnosticMarkdown,
} from '@/renderer/utils/chat/conversationExport';

describe('buildConversationDiagnosticExport', () => {
  it('exports the persisted capability selection and call receipts without converting them to current settings', () => {
    const receipts = [
      {
        kind: 'mcp',
        key: 'server-id',
        name: 'Historical name',
        start: 0,
        end: 22,
        temporary: true,
        status: 'used',
        calls: [
          { tool: 'lookup', status: 'failed' },
          { tool: 'lookup', status: 'used' },
        ],
      },
    ];
    const conversation = {
      id: 'ccs',
      name: 'CCS',
      type: 'aionrs',
      extra: { skills: [] },
    } as unknown as TChatConversation;
    const messages = [
      {
        id: 'user-message',
        msg_id: 'user-message',
        conversation_id: 'ccs',
        type: 'text',
        position: 'right',
        content: { content: '[MCP · Historical name ×]', capability_mentions: receipts },
      },
    ] as TMessage[];
    const exported = buildConversationDiagnosticExport(conversation, messages);
    expect(exported.persistedMessages[0].content).toEqual(messages[0].content);
    expect(formatConversationDiagnosticMarkdown(exported)).toContain('Historical name');
    expect(exported.conversation.savedSkills).toEqual([]);
  });
  it('keeps original tool data supplied by the compaction audit', () => {
    const conversation = { id: 'conversation-1', name: 'Audit test', type: 'aionrs' } as unknown as TChatConversation;
    const messages = [
      {
        id: 'tip-1',
        type: 'tips',
        created_at: 1,
        content: { content: 'Microcompact: cleared 1 tool results (~4 tokens freed)', type: 'info' },
      },
    ] as unknown as TMessage[];

    const diagnostic = buildConversationDiagnosticExport(conversation, messages, [
      {
        kind: 'microcompact',
        created_at: '2026-05-03T12:00:00Z',
        affected_tool_results: 1,
        estimated_tokens_freed: 4,
        tool_results: [
          {
            tool_use_id: 'tool-1',
            tool_name: 'Read',
            input: { path: 'notes.md' },
            output: 'original tool output',
            is_error: false,
            turn_id: 'turn-1',
          },
        ],
      },
    ]);

    expect(diagnostic.schemaVersion).toBe(4);
    expect(diagnostic.coverage.completeToolExecutionHistory).toBe(true);
    expect(diagnostic.coverage.preCompactionToolExecutionRecords).toBe(1);
    expect(diagnostic.toolExecutions).toContainEqual(
      expect.objectContaining({
        source: 'compaction_audit',
        callId: 'aionrs-tool-1',
        output: 'original tool output',
      })
    );
    expect(formatConversationDiagnosticMarkdown(diagnostic)).toContain('original tool output');
  });
});

describe('runtime diagnostic export coverage', () => {
  const conversation = {
    id: 'fixture',
    name: 'Fixture',
    type: 'aionrs',
    extra: { skills: [] },
  } as unknown as TChatConversation;
  it('distinguishes an obtained empty skill selection from unknown history', () => {
    const saved = buildConversationDiagnosticExport(conversation, []);
    const unknown = buildConversationDiagnosticExport({ ...conversation, extra: {} } as TChatConversation, []);
    expect(saved.conversation.savedSkills).toEqual([]);
    expect(unknown.conversation.savedSkills).toBeNull();
    expect(saved.runtimeDiagnostics).toMatchObject({ status: 'unavailable', coverage: { reasons: ['not_collected'] } });
  });
  it('failed audit collection cannot claim complete tool history', () => {
    const result = buildConversationDiagnosticExport(conversation, [], [], {
      compactionAuditCollection: { status: 'unavailable', reasons: ['collection_failed'] },
    });
    expect(result.coverage.completeToolExecutionHistory).toBe(false);
    expect(formatConversationDiagnosticMarkdown(result)).toContain('collection_failed');
  });
  it('formats metadata, source manifests and chronological requests without losing messages', () => {
    const result = buildConversationDiagnosticExport(
      conversation,
      [{ id: 'm', type: 'text', content: { content: 'original conversation' } }] as unknown as TMessage[],
      [],
      {
        runtimeDiagnostics: {
          schemaVersion: 1,
          status: 'partial',
          snapshotCutoff: '2026-11-23T00:00:00Z',
          coverage: { reasons: ['truncated_tail'] },
          components: [{ component: 'aioncore', version: 'fixture' }],
          events: [{ event: 'turn_start', identity: { backend_turn_id: 'turn-1' } }],
        },
      }
    );
    const markdown = formatConversationDiagnosticMarkdown(result);
    expect(markdown).toContain('Runtime diagnostics: partial');
    expect(markdown).toContain('original conversation');
    const sectionPositions = [
      'Export metadata',
      'Coverage',
      'Component environment',
      'Request timeline',
      'Runtime diagnostic events',
      'Compaction audit',
      'Tool executions',
      'Persisted conversation messages',
    ].map((title) => markdown.indexOf('## ' + title));
    expect(sectionPositions.every((position) => position >= 0)).toBe(true);
    expect(sectionPositions).toEqual(sectionPositions.toSorted((a, b) => a - b));
  });
});
