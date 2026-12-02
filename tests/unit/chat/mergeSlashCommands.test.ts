/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { buildGuidSlashCommands } from '@/common/chat/slash/guidSlashCommands';
import { buildSkillSlashCommands, mergeSlashCommands } from '@/common/chat/slash/mergeSlashCommands';
import type { SlashCommandItem } from '@/common/chat/slash/types';
import {
  capabilityToken,
  findCapabilityQueryAtCaret,
  insertCapabilityMention,
  reconcileCapabilityMentions,
  removeCapabilityMention,
  toApiCapabilityMentions,
} from '@/common/chat/slash/capabilities';

const builtin = (name: string): SlashCommandItem => ({
  name,
  description: `builtin ${name}`,
  kind: 'builtin',
  source: 'builtin',
});
const acp = (name: string): SlashCommandItem => ({ name, description: `acp ${name}`, kind: 'template', source: 'acp' });

describe('capability ranges use the caret and UTF-16, not whole-message slash commands', () => {
  it.each(['请使用 /报整理', '前文\n/报整理', '/报整理'])('retains text to the right of the caret: %s', (text) => {
    const start = text.indexOf('/');
    const query = findCapabilityQueryAtCaret(text, start + 2)!;
    const result = insertCapabilityMention(text, query, { kind: 'skill', key: 'report', name: 'report' }, []);
    expect(result.value).toBe(text.slice(0, start) + '[Skill · report ×]整理');
    expect(result.mentions[0]).toMatchObject({ start, end: start + 18 });
    expect(result.caret).toBe(start + 18);
  });
  it.each(['https://example.test/', 'C:/work/', './src/', '2026/12/', '`/code', '```ts\n/report', '/foo/bar'])(
    'keeps ordinary slash text: %s',
    (text) => {
      expect(findCapabilityQueryAtCaret(text, text.length)).toBeNull();
    }
  );
  it('keeps references through emoji and prefix edits but does not bind hand-typed tokens', () => {
    const token = capabilityToken({ kind: 'skill', name: 'report' });
    const selected = insertCapabilityMention(
      '🙂 /',
      { start: 3, end: 4, query: '' },
      { kind: 'skill', key: 'report', name: 'report' },
      []
    );
    expect(toApiCapabilityMentions(selected.mentions)).toEqual([{ kind: 'skill', key: 'report', start: 3, end: 21 }]);
    expect(reconcileCapabilityMentions(selected.value, '前言 ' + selected.value, selected.mentions)[0]).toMatchObject({
      start: 6,
      end: 24,
    });
    expect(reconcileCapabilityMentions('', token, [])).toEqual([]);
  });
  it('invalidates a token whose body was edited, preserving the ordinary text', () => {
    const token = capabilityToken({ kind: 'skill', name: 'report' });
    expect(
      reconcileCapabilityMentions(token, token.replace('report', 'changed'), [
        { kind: 'skill', key: 'report', name: 'report', start: 0, end: 18 },
      ])
    ).toEqual([]);
  });
  it('removes one of two same-name capabilities without losing the other identity', () => {
    const first = insertCapabilityMention(
      '/',
      { start: 0, end: 1, query: '' },
      { kind: 'skill', key: 'report', name: 'report' },
      []
    );
    const second = insertCapabilityMention(
      first.value + ' /',
      { start: 19, end: 20, query: '' },
      { kind: 'mcp', key: 'server-id', name: 'report' },
      first.mentions
    );
    const result = removeCapabilityMention(second.value, second.mentions[0], second.mentions);
    expect(result.value).toBe(' [MCP · report ×]');
    expect(result.mentions[0]).toMatchObject({ kind: 'mcp', key: 'server-id', start: 1, end: 17 });
  });
  it('rejects malformed saved references instead of silently sending plain text', () => {
    expect(() => toApiCapabilityMentions({} as never)).toThrow('CAPABILITY_INVALID');
  });
});

describe('buildSkillSlashCommands', () => {
  it('returns nothing when no skills are loaded', () => {
    expect(buildSkillSlashCommands(undefined, new Map(), 'Skill')).toEqual([]);
    expect(buildSkillSlashCommands([], new Map(), 'Skill')).toEqual([]);
  });

  it('maps each loaded skill to an insert-style template command', () => {
    const commands = buildSkillSlashCommands(['cron', 'officecli'], new Map([['cron', 'Scheduled tasks']]), 'Skill');

    expect(commands).toEqual([
      { name: 'cron', description: 'Scheduled tasks', kind: 'template', source: 'skill', selectionBehavior: 'insert' },
      // No indexed description → falls back to the provided label.
      { name: 'officecli', description: 'Skill', kind: 'template', source: 'skill', selectionBehavior: 'insert' },
    ]);
  });
});

describe('mergeSlashCommands', () => {
  it('keeps priority builtin > acp > skills on name collisions', () => {
    const skills = buildSkillSlashCommands(['copy', 'cron'], new Map(), 'Skill');
    const merged = mergeSlashCommands([builtin('copy')], [acp('copy'), acp('review')], skills);

    // `copy` exists in all three groups; builtin wins.
    expect(merged.find((c) => c.name === 'copy')?.source).toBe('builtin');
    // ACP-only command survives.
    expect(merged.find((c) => c.name === 'review')?.source).toBe('acp');
    // Skill-only command is appended.
    expect(merged.find((c) => c.name === 'cron')?.source).toBe('skill');
    // No duplicates.
    expect(merged.map((c) => c.name)).toEqual(['copy', 'review', 'cron']);
  });

  it('surfaces session skills when there are no other commands', () => {
    const skills = buildSkillSlashCommands(['cron'], new Map([['cron', 'Scheduled tasks']]), 'Skill');
    const merged = mergeSlashCommands([], [], skills);

    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ name: 'cron', source: 'skill', selectionBehavior: 'insert' });
  });
});

describe('buildGuidSlashCommands', () => {
  it('uses agent metadata commands before selected skill fallbacks', () => {
    const commands = buildGuidSlashCommands({
      builtinCommands: [builtin('open')],
      agentCommands: [acp('review'), acp('cron')],
      selectedSkills: ['cron', 'officecli'],
      descriptionByName: new Map([
        ['cron', 'Scheduled tasks'],
        ['officecli', 'Office automation'],
      ]),
      skillFallbackDescription: 'Skill',
    });

    expect(commands.map((command) => `${command.source}:${command.name}`)).toEqual([
      'builtin:open',
      'acp:review',
      'acp:cron',
    ]);
  });

  it('falls back to selected skills when agent metadata has no commands', () => {
    const commands = buildGuidSlashCommands({
      builtinCommands: [builtin('open')],
      agentCommands: [],
      selectedSkills: ['cron'],
      descriptionByName: new Map([['cron', 'Scheduled tasks']]),
      skillFallbackDescription: 'Skill',
    });

    expect(commands.map((command) => `${command.source}:${command.name}`)).toEqual(['builtin:open', 'skill:cron']);
  });
});
