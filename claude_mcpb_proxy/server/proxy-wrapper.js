#!/usr/bin/env node
// Claude Desktop starts this over stdio. It checks the settings from the extension's
// user_config (passed in as environment variables by manifest.json) and then runs the
// bundled mcp-remote, which proxies stdio to the remote MCP endpoint.
//
// mcp-remote runs IN THIS PROCESS (a dynamic import, with its command line put in
// process.argv), not as a child process. Claude Desktop runs extensions on its built-in
// Node.js, where process.execPath is Claude.exe itself, not node: spawning
// process.execPath starts a copy of the Claude app, which exits at once, and the
// extension dies right after "initialize" with "Server transport closed unexpectedly".
// Running in-process also keeps the bearer token off any process command line.

const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");

// An optional user_config value left empty can arrive as the literal "${user_config.x}"
// placeholder rather than "": treat that as not set.
function setting(name, dflt) {
  const v = (process.env[name] || "").trim();
  return v === "" || v.startsWith("${") ? dflt : v;
}

const remoteUrl = setting("REMOTE_MCP_URL", "");
const transport = setting("REMOTE_TRANSPORT", "http-only");
const allowHttp = setting("REMOTE_ALLOW_HTTP", "false").toLowerCase() === "true";
const bearerToken = setting("REMOTE_AUTH_BEARER_TOKEN", "");

function fail(message) {
  // stderr goes to Claude Desktop's log for the extension (see README, "Troubleshooting")
  console.error(message);
  process.exit(1);
}

if (!remoteUrl) fail("REMOTE_MCP_URL is required. Set the server URL in the extension's settings.");
if (remoteUrl.includes("example.com")) fail("The server URL is still a placeholder. Set it in the extension's settings.");

let parsed;
try {
  parsed = new URL(remoteUrl);
} catch {
  fail(`Not a URL: ${remoteUrl}`);
}

const transports = ["http-only", "sse-only", "http-first", "sse-first"];
if (!transports.includes(transport)) fail(`Unknown transport "${transport}"; use one of ${transports.join(", ")}.`);

// Plain http is fine on this machine; anywhere else it needs an explicit opt-in.
const local = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
if (parsed.protocol === "http:" && !local && !allowHttp) {
  fail(`${remoteUrl} is plain http to another machine. Use https, or turn on "Allow plain http" for a trusted private network.`);
}
if (parsed.protocol !== "http:" && parsed.protocol !== "https:") fail(`Unsupported URL scheme: ${parsed.protocol}`);

let mcpRemoteEntry;
try {
  const pkgPath = require.resolve("mcp-remote/package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const bin = typeof pkg.bin === "string" ? pkg.bin : pkg.bin && pkg.bin["mcp-remote"];
  if (!bin) throw new Error("mcp-remote package does not expose a mcp-remote bin entry");
  mcpRemoteEntry = path.join(path.dirname(pkgPath), bin);
} catch (err) {
  fail(`Failed to locate the bundled mcp-remote (run npm install before packing).\n${err && err.stack ? err.stack : err}`);
}

const args = [remoteUrl, "--transport", transport];
if (parsed.protocol === "http:") args.push("--allow-http");
if (bearerToken) args.push("--header", `Authorization:Bearer ${bearerToken}`);

// mcp-remote reads its command line from process.argv: node <entry> <args>
process.argv = [process.argv[0], mcpRemoteEntry, ...args];
console.error(`Proxying to ${remoteUrl} (${transport})`);
import(pathToFileURL(mcpRemoteEntry).href).catch((err) => {
  fail(`mcp-remote failed to start.\n${err && err.stack ? err.stack : err}`);
});
