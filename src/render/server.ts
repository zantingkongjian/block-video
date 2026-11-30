import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import path from "node:path";
import { packageRoot } from "../root.js";

const HTML = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"></head>
<body style="margin:0;background:#000;overflow:hidden">
<canvas id="c"></canvas>
<script src="/renderer.js"></script>
</body></html>`;

export interface PreviewServer {
  url: string;
  close: () => Promise<void>;
}

export function startServer(opts: { fontFile?: string; ldrawDir?: string }): Promise<PreviewServer> {
  const root = packageRoot();
  const rendererJs = path.join(root, "dist", "renderer.js");
  if (!existsSync(rendererJs)) throw new Error("缺少 dist/renderer.js，先运行 npm run build");
  const server: Server = createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    if (url.pathname === "/" || url.pathname === "/index.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(HTML);
      return;
    }
    if (url.pathname === "/renderer.js") {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" });
      createReadStream(rendererJs).pipe(res);
      return;
    }
    if (url.pathname === "/font" && opts.fontFile && existsSync(opts.fontFile)) {
      res.writeHead(200, { "content-type": "font/otf", "cache-control": "no-store" });
      createReadStream(opts.fontFile).pipe(res);
      return;
    }
    if (url.pathname.startsWith("/ldraw/") && opts.ldrawDir) {
      const rel = decodeURIComponent(url.pathname.slice("/ldraw/".length));
      const file = path.resolve(opts.ldrawDir, rel);
      const base = path.resolve(opts.ldrawDir);
      if (!file.startsWith(base) || !existsSync(file) || !statSync(file).isFile()) {
        res.writeHead(404);
        res.end();
        return;
      }
      createReadStream(file).pipe(res);
      return;
    }
    res.writeHead(404);
    res.end("not found");
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}/`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}
