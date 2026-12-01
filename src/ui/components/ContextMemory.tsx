import React from 'react';
import type { ContextMemoryStats } from '../../shared/types';

interface ContextMemoryProps {
  stats: ContextMemoryStats;
}

const fmt = (n: number) => n.toLocaleString('en-US');

export const ContextMemory: React.FC<ContextMemoryProps> = ({ stats }) => {
  const statusClass = stats.status.toLowerCase();
  const bd = stats.breakdown;
  const totalEst = bd.totalEstimated || 1;

  const categories = [
    { label: 'User Messages', tokens: bd.userMessages, color: 'var(--accent-blue)' },
    { label: 'Model Thinking', tokens: bd.modelThinking, color: 'var(--accent-purple)' },
    { label: 'Files Read', tokens: bd.filesRead, color: 'var(--accent-green)' },
    { label: 'Tool Outputs', tokens: bd.toolOutputs, color: 'var(--accent-orange)' },
  ];

  return (
    <section className="panel">
      <div className="panel-header">
        <h2 className="panel-title">Context Memory</h2>
        <span className={`badge badge-${statusClass}`}>{stats.status}</span>
      </div>

      <div>
        <div className="fill-row">
          <span className="fill-pct">{stats.fillPct.toFixed(1)}% context fill</span>
          <span className="fill-tokens">
            {fmt(stats.currentTokens)} / {fmt(stats.limitTokens)} tokens
          </span>
        </div>
        <div className="progress-track" style={{ marginTop: 6 }}>
          <div
            className={`progress-fill ${statusClass}`}
            style={{ width: `${Math.max(stats.fillPct > 0 ? 1.5 : 0, Math.min(100, stats.fillPct))}%` }}
          />
        </div>
        <div className="progress-ticks">
          <span>0%</span>
          <span>75%</span>
          <span>90%</span>
          <span>100%</span>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat-card">
          <span className="stat-label">Input Tokens</span>
          <span className="stat-value">{fmt(stats.latestInput)}</span>
          <span className="stat-sub">Total: {fmt(stats.totalInput)}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Cache Read</span>
          <span className="stat-value">{fmt(stats.latestCacheRead)}</span>
          <span className="stat-sub">Total: {fmt(stats.totalCacheRead)}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Output Tokens</span>
          <span className="stat-value">{fmt(stats.latestOutput)}</span>
          <span className="stat-sub">Total: {fmt(stats.totalOutput)}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Cache Hit Rate</span>
          <span className="stat-value">{stats.cacheHitRatePct.toFixed(1)}%</span>
          <span className="stat-sub" title={stats.model}>
            {stats.model}
          </span>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div className="breakdown-header">
          <span>Category Breakdown (est.)</span>
          <span>{fmt(bd.totalEstimated)} tok</span>
        </div>

        <div className="stacked-bar">
          {categories.map((c) => {
            const pct = (c.tokens / totalEst) * 100;
            if (pct <= 0) return null;
            return (
              <div
                key={c.label}
                className="stacked-seg"
                style={{ width: `${pct}%`, background: c.color }}
                title={`${c.label}: ${fmt(c.tokens)} tok (${pct.toFixed(1)}%)`}
              />
            );
          })}
        </div>

        <div className="breakdown-list">
          {categories.map((c) => {
            const pct = bd.totalEstimated > 0 ? (c.tokens / bd.totalEstimated) * 100 : 0;
            return (
              <div key={c.label} className="breakdown-row">
                <span className="breakdown-left">
                  <span className="dot" style={{ background: c.color }} />
                  {c.label}
                </span>
                <span className="breakdown-right">
                  <span className="breakdown-tok">{fmt(c.tokens)}</span>
                  <span className="breakdown-pct">{pct.toFixed(1)}%</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
