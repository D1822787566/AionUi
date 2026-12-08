import { ipcBridge } from '@/common';
import type { ConversationCapabilities } from '@/common/adapter/ipcBridge';
import type { SlashCommandItem } from '@/common/chat/slash/types';
import useSWR from 'swr';
import { useMemo } from 'react';

/** All entry points share catalogue identities, cache keys and saved revision. */
export function useCapabilityDirectory(conversationId?: string) {
  const state = useSWR(conversationId ? ['conversation-capabilities', conversationId] : null, () =>
    ipcBridge.conversation.getCapabilities.invoke({ conversation_id: conversationId! })
  );
  const skills = useSWR('skills-index', () => ipcBridge.fs.listAvailableSkills.invoke());
  const mcps = useSWR('mcp-index', () => ipcBridge.mcpService.listServers.invoke());
  const commands = useMemo<SlashCommandItem[]>(
    () => [
      ...(skills.data ?? []).map((skill) => ({
        name: skill.name,
        description: skill.description,
        kind: 'template' as const,
        source: 'skill' as const,
        selectionBehavior: 'insert' as const,
        capability: { kind: 'skill' as const, key: skill.name, temporary: !state.data?.skill_ids.includes(skill.name) },
      })),
      ...(mcps.data ?? []).map((server) => ({
        name: server.name,
        description: server.description ?? '',
        kind: 'template' as const,
        source: 'mcp' as const,
        selectionBehavior: 'insert' as const,
        capability: { kind: 'mcp' as const, key: server.id, temporary: !state.data?.mcp_ids.includes(server.id) },
      })),
    ],
    [skills.data, mcps.data, state.data]
  );
  return {
    capabilities: state.data,
    commands,
    error: state.error || skills.error || mcps.error,
    loading: !skills.data || !mcps.data || (Boolean(conversationId) && !state.data),
    refresh: () => Promise.all([state.mutate(), skills.mutate(), mcps.mutate()]),
    refreshState: () => state.mutate(),
    saved: (value: ConversationCapabilities) => state.mutate(value, false),
  };
}
