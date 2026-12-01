# Agent Monitor for Antigravity

Live telemetry plugin (MCP App) for **Google Antigravity** that monitors active sessions directly in the side pane or sidebar.

## Features

- **Header Controls**: Session switcher, **Pin / Unpin** (auto-follow active session or lock to one), **Pause / Resume** (2s polling), and **Copy Summary** (Markdown).
- **Context Memory**: Live context fill %, progress bar (`0% / 75% / 90% / 100%`), `Normal / Warning / Critical` status badge, Input / Cache Read / Output token metrics, Cache Hit Rate, and estimated Category Breakdown (`User Messages`, `Model Thinking`, `Files Read`, `Tool Outputs`).
- **Task Progress**: Completed step ratio, active badge, progress bar, and live step list parsed from `update_steps`.
- **Files & Artifacts**: Search filter, `All / Files / Artifacts` filter pills, action filter (`Read / Write / Edit`), file sizes, and click-to-open directly in Antigravity's side pane.
- **Subagent Activity**: Tracks `invoke_subagent` calls with role, status (`Running / Completed`), prompt snippet, model, elapsed duration, and child transcript token usage.
- **Theme-Aware**: Adapts automatically to Antigravity's dark/light host CSS variables.

## Installation

Clone directly into your Antigravity plugins directory and build:

```bash
git clone https://github.com/nluthfi/agent-monitor-antigravity.git ~/.gemini/config/plugins/agent-monitor
cd ~/.gemini/config/plugins/agent-monitor
npm install
npm run build
```

Antigravity automatically discovers the plugin:
- **Side Pane**: Click **`+`** in the side pane tab bar → **Agent Monitor**
- **Sidebar**: Click **Agent Monitor** in the left sidebar

## Development

```bash
npm run typecheck
npm test
npm run build
```
