import React from 'react';
import type { SubagentItem } from '../../shared/types';

interface SubagentActivityProps {
  subagents: SubagentItem[];
}

function formatDuration(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

export const SubagentActivity: React.FC<SubagentActivityProps> = ({ subagents }) => {
  return (
    <section className="panel">
      <div className="panel-header">
        <h2 className="panel-title">Subagent Activity</h2>
        <span className="panel-meta">{subagents.length} subagent(s) invoked</span>
      </div>

      {subagents.length === 0 ? (
        <div className="empty-state">No subagents invoked in this session.</div>
      ) : (
        <div className="subagent-list">
          {subagents.map((sub) => (
            <div key={sub.id} className="subagent-card">
              <div className="subagent-top">
                <div className="subagent-title-wrap">
                  <span className="subagent-role" title={sub.role}>
                    {sub.role}
                  </span>
                  <span className="badge badge-neutral">{sub.typeName}</span>
                </div>
                <span
                  className={`badge ${sub.status === 'Running' ? 'badge-blue' : 'badge-normal'}`}
                >
                  {sub.status}
                </span>
              </div>

              {sub.promptSnippet && <div className="subagent-prompt">{sub.promptSnippet}</div>}

              <div className="subagent-meta">
                <span>
                  {sub.model} · {formatDuration(sub.durationSec)}
                </span>
                <span>
                  {sub.tokens.toLocaleString('en-US')} tok ({sub.contextPct.toFixed(1)}%)
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
