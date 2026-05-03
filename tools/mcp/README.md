# moonberry-mcp-dev

Local MCP server for live observability + control of the running Moonberry Pi
demo. Bridges Claude Code (or any MCP client) to the browser game over a
localhost WebSocket.

## How it works

```
┌──────────────┐  stdio  ┌────────────────┐  WS :8765  ┌─────────────┐
│ Claude Code  │ ──────▶ │ moonberry-mcp  │ ◀─────────▶│ Browser tab │
│ (MCP client) │ ◀────── │ (this server)  │            │ (Vite dev)  │
└──────────────┘         └────────────────┘            └─────────────┘
```

- The browser opens `ws://localhost:8765` on first paint (only in dev mode,
  via `app/src/lib/dev/dev-bridge.ts`).
- Every `logEvent(...)` call in the game streams over the WS to this process.
- MCP tool calls from Claude Code translate into commands the browser executes
  (set traffic, set time scale, reload scenario, etc.) or queries the WS for
  a state snapshot.

## Setup

1. Install dependencies (once):
   ```sh
   cd tools/mcp
   npm install
   ```

2. The repo already includes `.mcp.json` at the project root so Claude Code
   auto-discovers the `moonberry-dev` server. Restart Claude Code in the
   project directory after the first `npm install`.

3. Start the game in another terminal:
   ```sh
   cd app
   npm run dev
   ```
   Open `http://localhost:5173`. The browser will connect to the MCP server
   automatically (look for `[dev-bridge] connected` in the DevTools console).

## Tools available

| Tool | Purpose |
|---|---|
| `recent_events` | Filtered tail of the structured event log |
| `state` | Live snapshot: scenario, RPS, agents, server stats |
| `set_traffic` | Change the TRAFFIC × multiplier |
| `set_time_scale` | Change playback speed (0/1/4/16) |
| `set_cpu_speed` | Tune the server's per-core vHz |
| `set_core_count` | Tune the server's core count |
| `reload_scenario` | Reset the sim |
| `open_popup` / `close_popup` | Drive the popup state |
| `wait` | Sleep N seconds, return events captured during |
| `clear_events` | Clear the ring buffer |
| `connection_status` | Is the browser connected? How many events? |

## Typical debugging session

```
state                                    # see what's running
clear_events                             # fresh slate
set_traffic 5                            # ramp population
wait 30 category=server.loopback level=warn
                                         # 30s of events filtered to misses/drops
state                                    # snapshot after the burst
```

## Port conflict

Override the WS port: `MCP_DEV_PORT=9000 node server.mjs` (and update `.mcp.json`
+ the dev-bridge default if you want it permanent).

## Troubleshooting

- **`connection_status` shows `connected: false`** — the browser tab isn't
  open, or it's a production build, or the WS is blocked. Check DevTools
  console for `[dev-bridge]` messages.
- **No events arriving** — ensure you're on a dev build (`vite dev`, not
  `vite preview`), `import.meta.env.DEV` must be true.
- **MCP server not auto-discovered** — verify `.mcp.json` exists at the repo
  root and that Claude Code was restarted after `npm install`.
