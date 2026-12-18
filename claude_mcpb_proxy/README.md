# Example Claude Remote HTTP MCP Proxy (MCPB)

This MCP Bundle installs into Claude Desktop and forwards local stdio MCP traffic to a remote MCP endpoint using [`mcp-remote`](https://github.com/geelen/mcp-remote) (MIT, bundled). Customize `manifest.json` and `package.json` where it says `EDIT THIS` to create your own bundle with your own name and branding.

## What it does

- Claude Desktop starts `server/proxy-wrapper.js` over stdio, on its built-in Node.js.
- The wrapper checks the extension's settings, then runs the bundled `mcp-remote` in the same process, which proxies stdio to the remote endpoint (streamable HTTP by default, or SSE).
- The URL, transport, plain-http opt-in and an optional bearer token are **settings chosen at install time** (`user_config` in the manifest), so one `.mcpb` works for any server; nobody has to edit the manifest and repack to change the URL.

| Setting | Default | Meaning |
|---|---|---|
| MCP server URL | `http://127.0.0.1:5000/mcp` | the endpoint; the default is this repo's server (`MapMcp("/mcp")`) run locally |
| Transport | `http-only` | `http-only` (streamable HTTP), `sse-only`, `http-first`, `sse-first` |
| Allow plain http to another machine | off | plain http to localhost always works; anything else needs https unless this is on |
| Bearer token | empty | sent as `Authorization: Bearer <token>`; stored as a secret by Claude Desktop |

If the server uses OAuth instead, leave the token empty: `mcp-remote` runs the browser sign-in itself and keeps its tokens in `~/.mcp-auth`.

## Edit the config files

At minimum change `name`, `display_name` and `description` in `manifest.json` (and `name` in `package.json`), and the default URL if you want one. Bump `version` in `manifest.json` whenever you ship a change, so Claude Desktop treats it as an update.

## Build the bundle

From this project directory (Node 18+):

```powershell
npm install --ignore-scripts
npm run pack
```

This produces a `.mcpb` file (about 1 MB) in the project directory. `.mcpbignore` keeps the README, `node_modules/.bin` and old bundles out of it. To check the manifest only: `npx @anthropic-ai/mcpb validate manifest.json`.

`mcp-remote` is pinned to an exact, tested version. Upgrade it on purpose, and re-test, rather than with a caret range.

## Install in Claude Desktop

1. Open Claude Desktop Settings.
2. Go to Extensions.
3. Open Advanced settings and choose Install extension.
4. Select the `.mcpb` file you just built (or drag it onto the Extensions page), then fill in the settings.

(NB: if you're iterating on config as a developer, you can skip the pack step and load the unpacked extension directly from the project directory.)

## Testing without Claude Desktop

The wrapper is a normal stdio MCP server, so you can drive it from a terminal:

```powershell
$env:REMOTE_MCP_URL = "http://127.0.0.1:5000/mcp"
npx @modelcontextprotocol/inspector node server/proxy-wrapper.js
```

## Pitfalls

- **Do not spawn `process.execPath`.** Claude Desktop runs extensions on its built-in Node.js, where `process.execPath` is `Claude.exe`, and that refuses to act as Node. A wrapper that spawns `process.execPath` to run `mcp-remote` therefore works from a terminal but dies in Claude Desktop right after `initialize`, with "Server transport closed unexpectedly". This wrapper imports `mcp-remote` into its own process instead. That also keeps the bearer token off any process command line.
- **Odd boxes in the install dialog.** On Windows the "Save these settings" dialog may show `FSI`, `PDI` or `LRI` boxes around the extension name and values. They are invisible Unicode direction marks that Claude Desktop adds; that dialog draws them. They are not in your manifest and do not end up in the saved values.

## Troubleshooting

Claude Desktop logs each extension's stderr, and the wrapper writes its errors there:

- Windows: `%APPDATA%\Claude\logs\mcp-server-<display name>.log` (and `mcp.log`)
- macOS: `~/Library/Logs/Claude/mcp-server-<display name>.log`

## Notes

- Plain http should only be used for trusted endpoints: this machine, a private network or a VPN.
