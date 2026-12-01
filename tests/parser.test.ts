import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTranscriptLines } from '../src/server/parser.ts';

test('computes context fill, cache hit rate, cumulative totals, and breakdown', () => {
  const lines = [
    JSON.stringify({
      type: 'USER_INPUT',
      created_at: '2026-12-01T14:00:00Z',
      content: '<USER_REQUEST>Build agent monitor</USER_REQUEST>',
    }),
    JSON.stringify({
      type: 'PLANNER_RESPONSE',
      created_at: '2026-12-01T14:00:02Z',
      model: 'gemini-4-neon-medium',
      input_tokens: 36360,
      cache_read_tokens: 137354,
      output_tokens: 1784,
      thinking: 'a'.repeat(400),
      tool_calls: [
        { name: 'read_file', args: { Path: JSON.stringify('f:\\Project\\TASKS.md') } },
        { name: 'run_command', args: { CommandLine: JSON.stringify('ls') } },
      ],
    }),
    JSON.stringify({ type: 'GENERIC', content: 'f'.repeat(800) }),
    JSON.stringify({ type: 'GENERIC', content: 'o'.repeat(1200) }),
    JSON.stringify({
      type: 'PLANNER_RESPONSE',
      created_at: '2026-12-01T14:00:05Z',
      model: 'gemini-4-neon-medium',
      input_tokens: 2786,
      cache_read_tokens: 26117,
      output_tokens: 24,
      thinking: 'b'.repeat(324),
      tool_calls: [
        {
          name: 'update_steps',
          args: {
            steps: JSON.stringify([
              { title: 'Task 1', status: 'in_progress' },
              { title: 'Task 2', status: 'pending' },
            ]),
          },
        },
        {
          name: 'invoke_subagent',
          args: {
            Role: JSON.stringify('Task 1 Developer'),
            TypeName: JSON.stringify('Developer'),
            Prompt: JSON.stringify('Implement core parser'),
          },
        },
      ],
    }),
    JSON.stringify({ type: 'GENERIC', content: 'OK' }),
    JSON.stringify({
      type: 'GENERIC',
      content: 'Created the following subagent:\n{\n  "conversationId": "11dc5fe4-1234-5678-9abc-def012345678"\n}',
    }),
  ];

  const parsed = parseTranscriptLines(lines, 'C:\\Users\\demo\\.gemini\\antigravity\\brain\\root-id');

  assert.equal(parsed.title, 'Build agent monitor');
  assert.equal(parsed.contextMemory.currentTokens, 28903);
  assert.equal(parsed.contextMemory.fillPct, 2.9);
  assert.equal(parsed.contextMemory.status, 'Normal');
  assert.equal(parsed.contextMemory.cacheHitRatePct, 90.4);
  assert.equal(parsed.contextMemory.totalInput, 39146);
  assert.equal(parsed.contextMemory.totalCacheRead, 163471);
  assert.equal(parsed.contextMemory.totalOutput, 1808);

  assert.equal(parsed.contextMemory.breakdown.filesRead, 200);
  assert.equal(parsed.contextMemory.breakdown.modelThinking, 181);
  assert.equal(parsed.tasks.length, 2);
  assert.equal(parsed.tasks[0].status, 'in_progress');

  assert.equal(parsed.files.length, 1);
  assert.equal(parsed.files[0].name, 'TASKS.md');
  assert.equal(parsed.files[0].kind, 'file');
  assert.deepEqual(parsed.files[0].actions, ['Read']);

  assert.equal(parsed.subagents.length, 1);
  assert.equal(parsed.subagents[0].role, 'Task 1 Developer');
  assert.equal(parsed.subagents[0].conversationId, '11dc5fe4-1234-5678-9abc-def012345678');
});

test('classifies artifacts, deduplicates actions, and flags warning/critical thresholds', () => {
  const sessionDir = 'C:\\Users\\demo\\.gemini\\antigravity\\brain\\sess-1';
  const lines = [
    JSON.stringify({
      type: 'PLANNER_RESPONSE',
      model: 'claude-sonnet-4',
      input_tokens: 185000,
      cache_read_tokens: 0,
      output_tokens: 100,
      tool_calls: [
        {
          name: 'write_file',
          args: {
            Path: JSON.stringify(`${sessionDir}\\implementation_plan.md`),
            ArtifactMetadata: JSON.stringify({ UserFacing: true }),
          },
        },
        {
          name: 'edit_file',
          args: {
            Path: JSON.stringify(`${sessionDir}\\implementation_plan.md`),
          },
        },
      ],
    }),
    '{broken trailing json line',
  ];

  const parsed = parseTranscriptLines(lines, sessionDir);
  assert.equal(parsed.contextMemory.limitTokens, 200_000);
  assert.equal(parsed.contextMemory.status, 'Critical');
  assert.equal(parsed.files.length, 1);
  assert.equal(parsed.files[0].kind, 'artifact');
  assert.deepEqual(parsed.files[0].actions, ['Write', 'Edit']);
});
