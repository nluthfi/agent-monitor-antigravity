import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  useApp,
  useHostStyles,
  type McpUiHostContext,
} from '@modelcontextprotocol/ext-apps/react';
import { z } from 'zod';
import type { SessionSnapshot } from '../shared/types';
import { HeaderBar } from './components/HeaderBar';
import { ContextMemory } from './components/ContextMemory';
import { TaskProgress } from './components/TaskProgress';
import { FilesArtifacts } from './components/FilesArtifacts';
import { SubagentActivity } from './components/SubagentActivity';

const POLL_INTERVAL_MS = 2000;
const ToggleAuxPaneResult = z.object({ isError: z.boolean().optional() }).passthrough();

function toFileUri(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  if (normalized.startsWith('/')) return `file://${encodeURI(normalized)}`;
  return `file:///${encodeURI(normalized)}`;
}

function buildMarkdownSummary(snapshot: SessionSnapshot): string {
  const cm = snapshot.contextMemory;
  const done = snapshot.tasks.filter((t) => t.status === 'done').length;
  return [
    `## Agent Monitor — ${snapshot.session.title}`,
    `- **Status**: ${snapshot.session.status} | **Model**: ${cm.model}`,
    `- **Context Memory**: ${cm.fillPct.toFixed(1)}% (${cm.currentTokens.toLocaleString()} / ${cm.limitTokens.toLocaleString()} tokens, ${cm.status})`,
    `- **Tokens (latest / total)**: Input ${cm.latestInput.toLocaleString()} / ${cm.totalInput.toLocaleString()}, Cache Read ${cm.latestCacheRead.toLocaleString()} / ${cm.totalCacheRead.toLocaleString()} (${cm.cacheHitRatePct.toFixed(1)}% hit), Output ${cm.latestOutput.toLocaleString()} / ${cm.totalOutput.toLocaleString()}`,
    `- **Tasks**: ${done}/${snapshot.tasks.length} completed`,
    `- **Tracked Files & Artifacts**: ${snapshot.files.length}`,
    `- **Subagents Invoked**: ${snapshot.subagents.length}`,
  ].join('\n');
}

function extractSnapshot(result: unknown): SessionSnapshot | null {
  const sc = (result as { structuredContent?: { snapshot?: SessionSnapshot | null } })
    ?.structuredContent;
  return sc?.snapshot ?? null;
}

export const App: React.FC = () => {
  const [snapshot, setSnapshot] = useState<SessionSnapshot | null>(null);
  const [hostContext, setHostContext] = useState<McpUiHostContext | undefined>(undefined);
  const [pinned, setPinned] = useState(false);
  const [paused, setPaused] = useState(false);
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  const inFlightRef = useRef(false);

  const { app, isConnected, error } = useApp({
    appInfo: { name: 'Agent Monitor', version: '0.1.0' },
    capabilities: {},
    onAppCreated: (createdApp) => {
      createdApp.ontoolresult = (result) => {
        const next = extractSnapshot(result);
        if (next) setSnapshot(next);
      };
      createdApp.onhostcontextchanged = (ctx) => {
        setHostContext((prev) => ({ ...prev, ...ctx }));
      };
    },
  });

  useHostStyles(app, hostContext ?? app?.getHostContext());

  const fetchSnapshot = useCallback(
    async (sessionIdOverride?: string) => {
      if (!app || !isConnected || inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        const targetId = sessionIdOverride ?? (pinned ? selectedId : undefined);
        const result = await app.callServerTool({
          name: 'get_session_snapshot',
          arguments: targetId ? { sessionId: targetId } : {},
        });
        const next = extractSnapshot(result);
        if (next) {
          setSnapshot(next);
          if (!pinned) setSelectedId(next.session.id);
        }
      } catch {
        // Silently skip transient poll errors (e.g. view closing or server restart).
      } finally {
        inFlightRef.current = false;
      }
    },
    [app, isConnected, pinned, selectedId],
  );

  // Initial fetch if view opened without an initial tool result.
  useEffect(() => {
    if (isConnected && !snapshot) {
      void fetchSnapshot();
    }
  }, [isConnected, snapshot, fetchSnapshot]);

  // Live 2s polling while unpaused.
  useEffect(() => {
    if (!isConnected || paused) return;
    const timer = window.setInterval(() => {
      void fetchSnapshot();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isConnected, paused, fetchSnapshot]);

  const handleSelectSession = (id: string) => {
    setSelectedId(id);
    setPinned(true);
    void fetchSnapshot(id);
  };

  const handleTogglePin = () => {
    setPinned((prev) => {
      const next = !prev;
      if (!next) void fetchSnapshot(undefined);
      return next;
    });
  };

  const handleCopySummary = async () => {
    if (!snapshot) return;
    const text = buildMarkdownSummary(snapshot);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const handleOpenFile = async (filePath: string) => {
    if (!app) return;
    try {
      await app.request(
        {
          method: 'com.google.antigravity/toggle-aux-pane',
          params: { tabType: 'fileView', uri: toFileUri(filePath) },
        },
        ToggleAuxPaneResult,
      );
    } catch {
      // Ignored on global view or hosts without toggle-aux-pane.
    }
  };

  if (error) {
    return (
      <div className="monitor-shell">
        <div className="panel">
          <div className="empty-state">Failed to connect to Antigravity: {error.message}</div>
        </div>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="monitor-shell">
        <div className="panel">
          <div className="empty-state">
            {isConnected ? 'Loading Antigravity session telemetry…' : 'Connecting to Agent Monitor…'}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="monitor-shell">
      <HeaderBar
        sessions={snapshot.sessions}
        currentSessionId={snapshot.session.id}
        pinned={pinned}
        paused={paused}
        copied={copied}
        onSelectSession={handleSelectSession}
        onTogglePin={handleTogglePin}
        onTogglePause={() => setPaused((p) => !p)}
        onCopySummary={() => void handleCopySummary()}
      />
      <ContextMemory stats={snapshot.contextMemory} />
      <TaskProgress tasks={snapshot.tasks} />
      <FilesArtifacts files={snapshot.files} onOpenFile={(p) => void handleOpenFile(p)} />
      <SubagentActivity subagents={snapshot.subagents} />
    </div>
  );
};
