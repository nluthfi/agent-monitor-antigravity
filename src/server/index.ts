import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { getSessionSnapshot } from './scanner.js';
import type { SessionSnapshot } from '../shared/types.js';

const APP_URI = 'ui://agent-monitor/app.html';
const APP_MIME = 'text/html;profile=mcp-app';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function readAppHtml(): string {
  const htmlPath = process.env.AGENT_MONITOR_HTML || path.join(__dirname, 'index.html');
  return fs.readFileSync(htmlPath, 'utf8');
}

function formatTextSummary(snapshot: SessionSnapshot | null): string {
  if (!snapshot) return 'No Antigravity sessions found in local brain directory.';
  const cm = snapshot.contextMemory;
  const doneSteps = snapshot.tasks.filter((t) => t.status === 'done').length;
  return [
    `Agent Monitor — ${snapshot.session.title} (${snapshot.session.status})`,
    `Model: ${cm.model} | Context: ${cm.fillPct}% (${cm.currentTokens.toLocaleString()} / ${cm.limitTokens.toLocaleString()} tokens, ${cm.status})`,
    `Tokens (latest): Input ${cm.latestInput.toLocaleString()}, Cache Read ${cm.latestCacheRead.toLocaleString()} (${cm.cacheHitRatePct}% hit), Output ${cm.latestOutput.toLocaleString()}`,
    `Tasks: ${doneSteps}/${snapshot.tasks.length} | Files: ${snapshot.files.length} | Subagents: ${snapshot.subagents.length}`,
  ].join('\n');
}

const server = new Server(
  { name: 'agent-monitor', version: '0.1.0' },
  { capabilities: { tools: {}, resources: {} } },
);

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    {
      uri: APP_URI,
      name: 'Agent Monitor UI',
      description: 'Interactive telemetry dashboard for Antigravity sessions.',
      mimeType: APP_MIME,
      _meta: {
        ui: {
          prefersBorder: false,
        },
      },
    },
  ],
}));

server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
  if (req.params.uri !== APP_URI) {
    throw new Error(`Unknown resource URI: ${req.params.uri}`);
  }
  return {
    contents: [
      {
        uri: APP_URI,
        mimeType: APP_MIME,
        text: readAppHtml(),
      },
    ],
  };
});

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'open_agent_monitor',
      title: 'Agent Monitor',
      description:
        'Open the live Agent Monitor dashboard showing context memory, task progress, tracked files & artifacts, and subagent activity.',
      inputSchema: {
        type: 'object',
        properties: {
          sessionId: {
            type: 'string',
            description: 'Optional Antigravity conversation ID to inspect. Defaults to the most recently active session.',
          },
        },
      },
      _meta: {
        ui: {
          resourceUri: APP_URI,
        },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: 'Agent Monitor' },
            { type: 'global', title: 'Agent Monitor' },
          ],
        },
      },
    },
    {
      name: 'get_session_snapshot',
      title: 'Get Session Snapshot',
      description: 'App-only tool that returns refreshed telemetry for the requested or latest active Antigravity session.',
      inputSchema: {
        type: 'object',
        properties: {
          sessionId: { type: 'string' },
        },
      },
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: rawArgs } = req.params;
  const sessionId =
    rawArgs && typeof rawArgs.sessionId === 'string' && rawArgs.sessionId.trim()
      ? rawArgs.sessionId.trim()
      : undefined;

  if (name === 'open_agent_monitor' || name === 'get_session_snapshot') {
    const snapshot = getSessionSnapshot(sessionId);
    return {
      content: [{ type: 'text', text: formatTextSummary(snapshot) }],
      structuredContent: snapshot ? { snapshot } : { snapshot: null },
    };
  }

  throw new Error(`Unknown tool: ${name}`);
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('agent-monitor MCP server failed:', err);
  process.exit(1);
});
