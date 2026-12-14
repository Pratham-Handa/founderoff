const fs = require("node:fs");
const { parseEnv } = require("node:util");
const envPath = require("node:path").join(__dirname, ".env");
const keyNames = ["MEMBER_KEY", "FOUNDER_KEY"];
const inherited = keyNames.map(name => process.env[name]);
if (fs.existsSync(envPath)) process.loadEnvFile(envPath);
const assets = require("./assets"),
  api = require("./api/relay");
const mime = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
  svg: "image/svg+xml",
  woff2: "font/woff2",
};
require("node:http")
  .createServer((req, res) => {
    if (req.url === "/api") {
      // Read both keys from one snapshot. Explicit environment overrides win.
      let config = {};
      try {
        config = parseEnv(fs.readFileSync(envPath, "utf8"));
      } catch {
        // Missing file-backed keys will fail validation in the API.
      }
      req.localKeys = keyNames.map((name, i) => inherited[i] ?? config[name]);
      return api(req, res);
    }
    const name = req.url === "/" ? "index.html" : req.url.slice(1);
    if (!Object.hasOwn(assets, name)) {
      res.writeHead(404);
      return res.end();
    }
    res.setHeader("Content-Type", mime[name.split(".").pop()]);
    res.end(fs.readFileSync(assets[name]));
  })
  .listen(process.env.PORT || 4173, process.env.HOST || "127.0.0.1", () =>
    console.log("Relay ready"),
  );
