"use strict";
// Preview the static release on loopback. Never serve the working tree or .git.
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const types = {
  "index.html": "text/html; charset=utf-8",
  "loader.js": "text/javascript; charset=utf-8",
  "manifest.json": "application/json",
  "north.webp": "image/webp"
};
function preview(root) {
  const { sizes } = JSON.parse(fs.readFileSync(path.join(root, "manifest.json")));
  const server = http.createServer((req, res) => {
    const name = req.url.split("?")[0].slice(1) || "index.html";
    const chunk = /^data\/([0-9a-f]{64})\.bin$/.exec(name);
    const asset = chunk && sizes[chunk[1]];
    if (req.headers.host !== "127.0.0.1:" + server.address().port ||
        !["HEAD", "GET"].includes(req.method) || (!asset && !Object.hasOwn(types, name))) {
      res.writeHead(404).end(); return;
    }
    const file = path.join(root, name);
    if (!fs.existsSync(file) || !fs.lstatSync(file).isFile() || fs.realpathSync(file) !== file) {
      res.writeHead(404).end(); return;
    }
    res.writeHead(200, {
      "Content-Type": asset ? "application/octet-stream" : types[name],
      "Content-Length": fs.statSync(file).size,
      "Cache-Control": asset ? "public, max-age=31536000, immutable" : "no-store"
    });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
  });
  return server;
}
if (require.main === module) {
  const root = fs.existsSync(path.join(__dirname, "manifest.json")) ? __dirname : require("./bundle.cjs").site;
  const server = preview(root);
  server.listen(4178, "127.0.0.1", () => console.log("NADIR   http://127.0.0.1:4178/   Ctrl+C to stop"));
}
module.exports = { preview };
