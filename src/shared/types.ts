export type ContextStatus = 'Normal' | 'Warning' | 'Critical';
export type SessionStatus = 'active' | 'idle';
export type StepStatus = 'pending' | 'in_progress' | 'done' | 'skipped' | 'failed';
export type FileAction = 'Read' | 'Write' | 'Edit';
export type FileKind = 'file' | 'artifact';
export type SubagentStatus = 'Running' | 'Completed';

export interface SessionSummary {
  id: string;
  title: string;
  model: string;
  status: SessionStatus;
  lastActivityAt: string;
  contextFillPct: number;
}

export interface CategoryBreakdown {
  totalEstimated: number;
  userMessages: number;
  modelThinking: number;
  filesRead: number;
  toolOutputs: number;
}

export interface ContextMemoryStats {
  currentTokens: number;
  limitTokens: number;
  fillPct: number;
  status: ContextStatus;
  latestInput: number;
  totalInput: number;
  latestCacheRead: number;
  totalCacheRead: number;
  latestOutput: number;
  totalOutput: number;
  cacheHitRatePct: number;
  model: string;
  breakdown: CategoryBreakdown;
}

export interface TaskStep {
  title: string;
  status: StepStatus;
}

export interface TrackedFile {
  name: string;
  path: string;
  kind: FileKind;
  actions: FileAction[];
  lastAction: FileAction;
  sizeBytes: number | null;
  updatedAt: string;
}

export interface SubagentItem {
  id: string;
  conversationId: string | null;
  role: string;
  typeName: string;
  promptSnippet: string;
  status: SubagentStatus;
  model: string;
  durationSec: number;
  tokens: number;
  contextPct: number;
}

export interface SessionSnapshot {
  session: SessionSummary;
  sessions: SessionSummary[];
  contextMemory: ContextMemoryStats;
  tasks: TaskStep[];
  files: TrackedFile[];
  subagents: SubagentItem[];
  generatedAt: string;
}
