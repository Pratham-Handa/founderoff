const fs = require("node:fs");
const empty = () => ({
  tasks: [],
  meetings: [],
  products: [],
  revenue: [],
  version: 1,
});
const file = (process.env.RELAY_DATA || ".relay") + "/workspace.json";
let sql, ready;
function localRead() {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : empty();
}
async function read() {
  if (!process.env.DATABASE_URL) {
    if (process.env.VERCEL) throw Error("Missing DATABASE_URL");
    return localRead();
  }
  sql ??= require("@neondatabase/serverless").neon(process.env.DATABASE_URL);
  ready ??= (async () => {
    await sql`CREATE TABLE IF NOT EXISTS relay_workspace (id integer PRIMARY KEY, data jsonb NOT NULL)`;
    await sql`INSERT INTO relay_workspace VALUES(1,${JSON.stringify(empty())}::jsonb) ON CONFLICT DO NOTHING`;
  })().catch((e) => {
    ready = null;
    throw e;
  });
  await ready;
  return (await sql`SELECT data FROM relay_workspace WHERE id=1`)[0].data;
}
async function write(db) {
  const data = JSON.stringify(db);
  if (Buffer.byteLength(data) > 3500000)
    throw new Error("Workspace capacity reached. Contact the owner.");
  if (sql)
    return (
      (
        await sql`UPDATE relay_workspace SET data=${data}::jsonb WHERE id=1 AND (data->>'version')::int=${db.version - 1} RETURNING id`
      ).length === 1
    );
  if (localRead().version !== db.version - 1) return false;
  fs.mkdirSync(require("node:path").dirname(file), { recursive: true });
  fs.writeFileSync(file + ".tmp", data);
  fs.renameSync(file + ".tmp", file);
  return true;
}
module.exports = { read, write };
