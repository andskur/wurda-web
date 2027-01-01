#!/usr/bin/env node
// Minimal static HTTP server matching GitHub Pages routing behavior:
// - Exact files return HTTP 200 with appropriate Content-Type
// - Directory requests without a trailing slash redirect 301 to /dir/ (keeping ?query)
//   when dir/index.html exists
// - Directory requests with a trailing slash return HTTP 200 dir/index.html
// - Extensionless requests return HTTP 200 with <path>.html when that file exists
// - Everything else returns HTTP 404 serving dist/404.html (never falling back with 200)

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.resolve(rootDir, "dist");

function parseArgs(argv) {
  let host = "127.0.0.1";
  let port = 4173;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--host" && argv[i + 1]) {
      host = argv[i + 1];
      i += 1;
    } else if (argv[i] === "--port" && argv[i + 1]) {
      port = Number(argv[i + 1]);
      i += 1;
    }
  }
  return { host, port };
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".wpk": "application/octet-stream",
  ".minisig": "text/plain; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".ico": "image/x-icon",
};

function sendFile(res, statusCode, filePath, method = "GET") {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
  const stat = fs.statSync(filePath);
  res.writeHead(statusCode, {
    "Content-Type": contentType,
    "Content-Length": stat.size,
  });
  if (method === "HEAD") {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

function safeResolve(urlPathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPathname);
  } catch {
    return null;
  }
  const normalized = path.posix.normalize(decoded);
  if (normalized.includes("\0")) return null;
  const rel = normalized.replace(/^\/+/, "");
  const candidate = path.resolve(distDir, rel);
  if (candidate !== distDir && !candidate.startsWith(`${distDir}${path.sep}`)) {
    return null;
  }
  return candidate;
}

const { host, port } = parseArgs(process.argv.slice(2));
const notFoundPath = path.join(distDir, "404.html");

const server = http.createServer((req, res) => {
  const rawUrl = req.url ?? "/";
  const qIndex = rawUrl.indexOf("?");
  const rawPathname = qIndex === -1 ? rawUrl : rawUrl.slice(0, qIndex);
  const rawSearch = qIndex === -1 ? "" : rawUrl.slice(qIndex);

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Method Not Allowed");
    return;
  }

  const target = safeResolve(rawPathname);
  if (!target) {
    if (fs.existsSync(notFoundPath)) {
      sendFile(res, 404, notFoundPath, req.method);
    } else {
      res.writeHead(404);
      res.end("Not Found");
    }
    return;
  }

  if (fs.existsSync(target)) {
    const stat = fs.statSync(target);
    if (stat.isFile()) {
      sendFile(res, 200, target, req.method);
      return;
    }
    if (stat.isDirectory()) {
      const indexFile = path.join(target, "index.html");
      if (fs.existsSync(indexFile)) {
        if (!rawPathname.endsWith("/")) {
          res.writeHead(301, {
            Location: `${rawPathname}/${rawSearch}`,
          });
          res.end();
          return;
        }
        sendFile(res, 200, indexFile, req.method);
        return;
      }
    }
  }

  // GitHub Pages serves <path>.html with HTTP 200 for extensionless URLs (including %2F as /).
  if (!rawPathname.endsWith("/") && target !== distDir) {
    const htmlCandidate = `${target}.html`;
    if (
      htmlCandidate.startsWith(`${distDir}${path.sep}`) &&
      fs.existsSync(htmlCandidate) &&
      fs.statSync(htmlCandidate).isFile()
    ) {
      sendFile(res, 200, htmlCandidate, req.method);
      return;
    }
  }

  if (fs.existsSync(notFoundPath)) {
    sendFile(res, 404, notFoundPath, req.method);
    return;
  }
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
});

server.listen(port, host, () => {
  console.log(`Serving ${distDir} (GitHub Pages mode) at http://${host}:${port}`);
});

function shutdown() {
  server.close(() => process.exit(0));
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
