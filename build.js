const fs = require("node:fs");
fs.mkdirSync("dist", { recursive: true });
for (const [name, path] of Object.entries(require("./assets")))
  fs.copyFileSync(path, "dist/" + name);
