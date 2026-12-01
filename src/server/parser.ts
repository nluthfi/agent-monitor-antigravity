import path from 'node:path';
import type {
  CategoryBreakdown,
  ContextMemoryStats,
  ContextStatus,
  FileAction,
  FileKind,
  StepStatus,
  TaskStep,
  TrackedFile,
} from '../shared/types.js';

export interface RawToolCall {
  name?: string;
  args?: Record<string, unknown>;
}

export interface RawTranscriptEntry {
  step_index?: number;
  source?: string;
  type?: string;
  status?: string;
  created_at?: string;
  content?: unknown;
  model?: string;
  input_tokens?: number;
  cache_read_tokens?: number;
  output_tokens?: number;
  thinking?: string;
  tool_calls?: RawToolCall[];
}

export interface ParsedSubagentRef {
  id: string;
  conversationId: string | null;
  role: string;
  typeName: string;
  promptSnippet: string;
  createdAt: string;
  modelFallback: string;
}

export interface ParsedTranscript {
  title: string;
  model: string;
  firstTimestamp: string | null;
  lastTimestamp: string | null;
  contextMemory: ContextMemoryStats;
  tasks: TaskStep[];
  files: TrackedFile[];
  subagents: ParsedSubagentRef[];
}

const VALID_STEP_STATUSES = new Set<StepStatus>([
  'pending',
  'in_progress',
  'done',
  'skipped',
  'failed',
]);

const FILE_TOOL_ACTION: Record<string, FileAction> = {
  read_file: 'Read',
  write_file: 'Write',
  edit_file: 'Edit',
};

export function estimateTokens(text: unknown): number {
  if (typeof text !== 'string' || text.length === 0) return 0;
  return Math.ceil(text.length / 4);
}

export function safeParseArg<T = unknown>(raw: unknown): T | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') return raw as T;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    return raw as unknown as T;
  }
}

export function getContextLimit(model: string): number {
  const m = (model || '').toLowerCase();
  if (m.includes('gemini')) return 1_000_000;
  if (m.includes('claude')) return 200_000;
  if (m.includes('gpt-4.1') || m.includes('gpt-5')) return 1_000_000;
  if (m.includes('gpt-') || m.includes('o1') || m.includes('o3') || m.includes('o4')) {
    return 200_000;
  }
  return 1_000_000;
}

function getContextStatus(fillPct: number): ContextStatus {
  if (fillPct >= 90) return 'Critical';
  if (fillPct >= 75) return 'Warning';
  return 'Normal';
}

function normalizePathKey(filePath: string): string {
  return filePath.replace(/\\/g, '/').toLowerCase();
}

function cleanUserTitle(raw: string): string {
  const cleaned = raw
    .replace(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i, '$1')
    .replace(/<[^>]+>[\s\S]*?<\/[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Untitled session';
  return cleaned.length > 48 ? `${cleaned.slice(0, 48).trimEnd()}…` : cleaned;
}

function extractSubagentConversationId(content: unknown): string | null {
  if (typeof content !== 'string') return null;
  const match = content.match(/"conversationId"\s*:\s*"([a-f0-9-]+)"/i);
  return match ? match[1] : null;
}

function classifyFileKind(filePath: string, sessionDir: string, hasArtifactMeta: boolean): FileKind {
  if (hasArtifactMeta) return 'artifact';
  if (!sessionDir) return 'file';
  const normFile = normalizePathKey(filePath);
  const normSession = normalizePathKey(sessionDir).replace(/\/+$/, '') + '/';
  if (normFile.startsWith(normSession) && !normFile.includes('/.system_generated/')) {
    return 'artifact';
  }
  return 'file';
}

export function parseTranscriptLines(lines: string[], sessionDir = ''): ParsedTranscript {
  const entries: RawTranscriptEntry[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      entries.push(JSON.parse(trimmed) as RawTranscriptEntry);
    } catch {
      // Skip malformed or half-written trailing line during live writes.
    }
  }

  let title = 'Untitled session';
  let titleSet = false;
  let model = 'unknown';
  let firstTimestamp: string | null = null;
  let lastTimestamp: string | null = null;

  let latestInput = 0;
  let totalInput = 0;
  let latestCacheRead = 0;
  let totalCacheRead = 0;
  let latestOutput = 0;
  let totalOutput = 0;

  const breakdown: CategoryBreakdown = {
    totalEstimated: 0,
    userMessages: 0,
    modelThinking: 0,
    filesRead: 0,
    toolOutputs: 0,
  };

  let tasks: TaskStep[] = [];
  const filesMap = new Map<string, TrackedFile>();
  const subagents: ParsedSubagentRef[] = [];

  // Map tool output GENERIC steps back to the tool_calls that triggered them.
  let pendingToolNames: string[] = [];
  let pendingSubagents: { toolIndex: number; ref: ParsedSubagentRef }[] = [];
  let pendingOffset = 0;

  for (const entry of entries) {
    if (entry.created_at) {
      if (!firstTimestamp) firstTimestamp = entry.created_at;
      lastTimestamp = entry.created_at;
    }

    if (entry.type === 'USER_INPUT') {
      const text = typeof entry.content === 'string' ? entry.content : '';
      if (!titleSet && text.trim()) {
        title = cleanUserTitle(text);
        titleSet = true;
      }
      breakdown.userMessages += estimateTokens(text);
      continue;
    }

    if (entry.type === 'PLANNER_RESPONSE') {
      if (entry.model) model = entry.model;
      const inTok = Number(entry.input_tokens) || 0;
      const cacheTok = Number(entry.cache_read_tokens) || 0;
      const outTok = Number(entry.output_tokens) || 0;

      if (inTok > 0 || cacheTok > 0 || outTok > 0) {
        latestInput = inTok;
        latestCacheRead = cacheTok;
        latestOutput = outTok;
        totalInput += inTok;
        totalCacheRead += cacheTok;
        totalOutput += outTok;
      }

      breakdown.modelThinking += estimateTokens(entry.thinking);

      pendingToolNames = [];
      pendingSubagents = [];
      pendingOffset = 0;

      const calls = Array.isArray(entry.tool_calls) ? entry.tool_calls : [];
      calls.forEach((tc, idx) => {
        const name = tc.name || '';
        pendingToolNames.push(name);
        const args = tc.args || {};

        if (name === 'update_steps') {
          const parsed = safeParseArg<Array<{ title?: string; status?: string }>>(args.steps);
          if (Array.isArray(parsed)) {
            tasks = parsed
              .filter((s) => s && typeof s.title === 'string')
              .map((s) => ({
                title: s.title!.trim(),
                status: VALID_STEP_STATUSES.has(s.status as StepStatus)
                  ? (s.status as StepStatus)
                  : 'pending',
              }));
          }
        } else if (name in FILE_TOOL_ACTION) {
          const rawPath = safeParseArg<string>(args.Path ?? args.path);
          if (typeof rawPath === 'string' && rawPath.trim()) {
            const cleanPath = rawPath.trim();
            const action = FILE_TOOL_ACTION[name];
            const hasArtifactMeta = Boolean(args.ArtifactMetadata);
            const kind = classifyFileKind(cleanPath, sessionDir, hasArtifactMeta);
            const key = normalizePathKey(cleanPath);
            const existing = filesMap.get(key);
            if (existing) {
              if (!existing.actions.includes(action)) existing.actions.push(action);
              existing.lastAction = action;
              existing.updatedAt = entry.created_at || existing.updatedAt;
              if (kind === 'artifact') existing.kind = 'artifact';
            } else {
              filesMap.set(key, {
                name: path.win32.basename(cleanPath.replace(/\//g, '\\')),
                path: cleanPath,
                kind,
                actions: [action],
                lastAction: action,
                sizeBytes: null,
                updatedAt: entry.created_at || '',
              });
            }
          }
        } else if (name === 'invoke_subagent') {
          const role = String(safeParseArg<string>(args.Role) || 'Subagent').trim();
          const typeName = String(safeParseArg<string>(args.TypeName) || 'agent').trim();
          const prompt = String(safeParseArg<string>(args.Prompt) || '')
            .replace(/\s+/g, ' ')
            .trim();
          const ref: ParsedSubagentRef = {
            id: `${entry.step_index ?? 0}-${idx}`,
            conversationId: null,
            role,
            typeName,
            promptSnippet: prompt.length > 160 ? `${prompt.slice(0, 160).trimEnd()}…` : prompt,
            createdAt: entry.created_at || '',
            modelFallback: model,
          };
          subagents.push(ref);
          pendingSubagents.push({ toolIndex: idx, ref });
        }
      });
      continue;
    }

    if (entry.type === 'GENERIC') {
      const toolName = pendingToolNames[pendingOffset] || '';
      const tok = estimateTokens(entry.content);
      if (toolName === 'read_file') {
        breakdown.filesRead += tok;
      } else {
        breakdown.toolOutputs += tok;
      }

      const subEntry = pendingSubagents.find((s) => s.toolIndex === pendingOffset);
      if (subEntry) {
        const convId = extractSubagentConversationId(entry.content);
        if (convId) subEntry.ref.conversationId = convId;
      }
      pendingOffset++;
    }
  }

  breakdown.totalEstimated =
    breakdown.userMessages +
    breakdown.modelThinking +
    breakdown.filesRead +
    breakdown.toolOutputs;

  const currentTokens = latestInput + latestCacheRead;
  const limitTokens = getContextLimit(model);
  const fillPct = limitTokens > 0 ? Math.min(100, (currentTokens / limitTokens) * 100) : 0;
  const cacheHitRatePct = currentTokens > 0 ? (latestCacheRead / currentTokens) * 100 : 0;

  return {
    title,
    model,
    firstTimestamp,
    lastTimestamp,
    contextMemory: {
      currentTokens,
      limitTokens,
      fillPct: Math.round(fillPct * 10) / 10,
      status: getContextStatus(fillPct),
      latestInput,
      totalInput,
      latestCacheRead,
      totalCacheRead,
      latestOutput,
      totalOutput,
      cacheHitRatePct: Math.round(cacheHitRatePct * 10) / 10,
      model,
      breakdown,
    },
    tasks,
    files: Array.from(filesMap.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    subagents,
  };
}
