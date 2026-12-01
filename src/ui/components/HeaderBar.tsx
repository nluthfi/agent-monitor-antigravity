import React from 'react';
import type { SessionSummary } from '../../shared/types';

interface HeaderBarProps {
  sessions: SessionSummary[];
  currentSessionId: string;
  pinned: boolean;
  paused: boolean;
  copied: boolean;
  onSelectSession: (id: string) => void;
  onTogglePin: () => void;
  onTogglePause: () => void;
  onCopySummary: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  sessions,
  currentSessionId,
  pinned,
  paused,
  copied,
  onSelectSession,
  onTogglePin,
  onTogglePause,
  onCopySummary,
}) => {
  return (
    <div className="header-bar">
      <select
        className="session-select"
        aria-label="Select session"
        value={currentSessionId}
        onChange={(e) => onSelectSession(e.target.value)}
      >
        {sessions.map((s) => (
          <option key={s.id} value={s.id}>
            {s.title} · {s.status} · {s.model}
          </option>
        ))}
      </select>

      <button
        type="button"
        className={`hdr-btn ${pinned ? 'active' : ''}`}
        onClick={onTogglePin}
        title={pinned ? 'Pinned to this session (click to auto-follow active)' : 'Auto-following active session (click to pin)'}
      >
        {pinned ? 'Pinned' : 'Pin'}
      </button>

      <button
        type="button"
        className={`hdr-btn ${paused ? 'warn' : ''}`}
        onClick={onTogglePause}
      >
        {paused ? 'Resume' : 'Pause'}
      </button>

      <button type="button" className="hdr-btn" onClick={onCopySummary}>
        {copied ? 'Copied' : 'Copy Summary'}
      </button>
    </div>
  );
};
