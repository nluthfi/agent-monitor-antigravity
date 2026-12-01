import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  SessionSnapshot,
  SessionSummary,
  SubagentItem,
  TrackedFile,
} from '../shared/types.js';
import { getContextLimit, parseTranscriptLines, type ParsedTranscript } from './parser.js';

const ACTIVE_THRESHOLD_MS = 30_000;

interface CachedParse {
  mtimeMs: number;
  size: number;
  parsed: ParsedTranscript;
}

const parseCache = new Map<string, CachedParse>();

export function getBrainDir(): string {
  if (process.env.ANTIGRAVITY_BRAIN_DIR) return process.env.ANTIGRAVITY_BRAIN_DIR;
  return path.join(os.homedir(), '.gemini', 'antigravity', 'brain');
}

function readParsedTranscript(sessionDir: string): { parsed: ParsedTranscript; mtimeMs: number } | null {
  const transcriptPath = path.join(sessionDir, '.system_generated', 'logs', 'transcript.jsonl');
  let stat: fs.Stats;
  try {
    stat = fs.statSync(transcriptPath);
  } catch {
    return null;
  }

  const cached = parseCache.get(transcriptPath);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return { parsed: cached.parsed, mtimeMs: stat.mtimeMs };
  }

  let content: string;
  try {
    content = fs.readFileSync(transcriptPath, 'utf8');
  } catch {
    return null;
  }

  const parsed = parseTranscriptLines(content.split('\n'), sessionDir);
  parseCache.set(transcriptPath, { mtimeMs: stat.mtimeMs, size: stat.size, parsed });
  return { parsed, mtimeMs: stat.mtimeMs };
}

function enrichFiles(files: TrackedFile[], sessionDir: string): TrackedFile[] {
  const result = files.map((f) => {
    let sizeBytes: number | null = null;
    try {
      sizeBytes = fs.statSync(f.path).size;
    } catch {
      sizeBytes = null;
    }
    return { ...f, sizeBytes };
  });

  // Also include root-level markdown artifacts in the session directory if not already tracked.
  const seen = new Set(result.map((f) => f.path.replace(/\\/g, '/').toLowerCase()));
  try {
    for (const entry of fs.readdirSync(sessionDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
      const fullPath = path.join(sessionDir, entry.name);
      const key = fullPath.replace(/\\/g, '/').toLowerCase();
      if (seen.has(key)) continue;
      const st = fs.statSync(fullPath);
      result.push({
        name: entry.name,
        path: fullPath,
        kind: 'artifact',
        actions: ['Write'],
        lastAction: 'Write',
        sizeBytes: st.size,
        updatedAt: st.mtime.toISOString(),
      });
    }
  } catch {
    // Ignore unreadable session directory.
  }

  return result.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function enrichSubagents(
  parsed: ParsedTranscript,
  brainDir: string,
  nowMs: number,
): SubagentItem[] {
  return parsed.subagents.map((ref) => {
    if (ref.conversationId) {
      const childDir = path.join(brainDir, ref.conversationId);
      const child = readParsedTranscript(childDir);
      if (child) {
        const cp = child.parsed;
        const isRunning = nowMs - child.mtimeMs < ACTIVE_THRESHOLD_MS;
        const startMs = cp.firstTimestamp ? Date.parse(cp.firstTimestamp) : child.mtimeMs;
        const endMs = isRunning
          ? nowMs
          : cp.lastTimestamp
            ? Date.parse(cp.lastTimestamp)
            : child.mtimeMs;
        const durationSec = Math.max(0, Math.round((endMs - startMs) / 1000));
        const tokens = cp.contextMemory.currentTokens;
        const limit = getContextLimit(cp.model);
        const contextPct = limit > 0 ? Math.round((tokens / limit) * 1000) / 10 : 0;

        return {
          id: ref.id,
          conversationId: ref.conversationId,
          role: ref.role,
          typeName: ref.typeName,
          promptSnippet: ref.promptSnippet,
          status: isRunning ? 'Running' : 'Completed',
          model: cp.model !== 'unknown' ? cp.model : ref.modelFallback,
          durationSec,
          tokens,
          contextPct,
        };
      }
    }

    const startMs = ref.createdAt ? Date.parse(ref.createdAt) : nowMs;
    const isRunning = nowMs - startMs < ACTIVE_THRESHOLD_MS;
    return {
      id: ref.id,
      conversationId: ref.conversationId,
      role: ref.role,
      typeName: ref.typeName,
      promptSnippet: ref.promptSnippet,
      status: isRunning ? 'Running' : 'Completed',
      model: ref.modelFallback,
      durationSec: isRunning ? Math.max(0, Math.round((nowMs - startMs) / 1000)) : 0,
      tokens: 0,
      contextPct: 0,
    };
  });
}

export function scanSessions(brainDir = getBrainDir()): {
  sessions: SessionSummary[];
  entries: Map<string, { dir: string; parsed: ParsedTranscript; mtimeMs: number }>;
} {
  const nowMs = Date.now();
  const entries = new Map<string, { dir: string; parsed: ParsedTranscript; mtimeMs: number }>();
  const childIds = new Set<string>();

  let dirs: fs.Dirent[];
  try {
    dirs = fs.readdirSync(brainDir, { withFileTypes: true });
  } catch {
    return { sessions: [], entries };
  }

  for (const d of dirs) {
    if (!d.isDirectory()) continue;
    const sessionDir = path.join(brainDir, d.name);
    const res = readParsedTranscript(sessionDir);
    if (!res) continue;
    entries.set(d.name, { dir: sessionDir, parsed: res.parsed, mtimeMs: res.mtimeMs });
    for (const sub of res.parsed.subagents) {
      if (sub.conversationId) childIds.add(sub.conversationId);
    }
  }

  const sessions: SessionSummary[] = [];
  for (const [id, info] of entries) {
    if (childIds.has(id)) continue;
    sessions.push({
      id,
      title: info.parsed.title,
      model: info.parsed.model,
      status: nowMs - info.mtimeMs < ACTIVE_THRESHOLD_MS ? 'active' : 'idle',
      lastActivityAt: new Date(info.mtimeMs).toISOString(),
      contextFillPct: info.parsed.contextMemory.fillPct,
    });
  }

  sessions.sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
  return { sessions: sessions.slice(0, 30), entries };
}

export function getSessionSnapshot(sessionId?: string, brainDir = getBrainDir()): SessionSnapshot | null {
  const { sessions, entries } = scanSessions(brainDir);
  if (sessions.length === 0) return null;

  const targetSummary =
    (sessionId ? sessions.find((s) => s.id === sessionId) : null) || sessions[0];
  const info = entries.get(targetSummary.id);
  if (!info) return null;

  const nowMs = Date.now();
  return {
    session: targetSummary,
    sessions,
    contextMemory: info.parsed.contextMemory,
    tasks: info.parsed.tasks,
    files: enrichFiles(info.parsed.files, info.dir),
    subagents: enrichSubagents(info.parsed, brainDir, nowMs),
    generatedAt: new Date(nowMs).toISOString(),
  };
}
