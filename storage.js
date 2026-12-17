const fs = require("node:fs"),
  path = require("node:path");
const { tables, migrate, reconcile } = require("./records");
const dir = process.env.RELAY_DATA || ".relay",
  legacy = path.join(dir, "workspace.json"),
  file = path.join(dir, "workspace-v2.json");
const links = {
  projects: { company: "companies", vertical: "verticals" },
  contacts: { company: "companies" },
  milestones: { project: "projects" },
  meetings: { project: "projects" },
  tasks: { project: "projects" },
  products: { vertical: "verticals" },
  revenue: { project: "projects", product: "products" },
  invoices: { project: "projects" },
  allocations: { receipt: "revenue", invoice: "invoices" },
  socialSnapshots: { account: "socialAccounts" },
  participants: { meeting: "meetings", contact: "contacts" },
  assignments: { project: "projects", contact: "contacts" },
  comments: { task: "tasks" },
};
const groups = [...tables, "participants", "assignments", "comments"];
const ddl = [
  "CREATE TABLE IF NOT EXISTS relay_meta (id int primary key, version bigint not null, migration jsonb not null)",
  "CREATE TABLE IF NOT EXISTS relay_backup_v1 (id int primary key, data jsonb not null, saved_at timestamptz default now())",
  ...groups.map((k) => {
    const cols = [
      "id text primary key",
      "data jsonb not null",
      "rev int generated always as (coalesce((data->>'rev')::int,1)) stored",
    ];
    if (
      ["companies", "contacts", "meetings", "invoices", "projects"].includes(k)
    )
      cols.push(
        "code text generated always as (data->>'code') stored unique not null",
      );
    if (["invoices", "revenue", "allocations"].includes(k))
      cols.push(
        "paise bigint generated always as ((data->>'paise')::bigint) stored not null check(paise>=0)",
      );
    if (k === "projects")
      cols.push(
        "stage text generated always as (data->>'stage') stored",
        "agreed bigint generated always as ((data->>'agreed')::bigint) stored",
        "estimate bigint generated always as ((data->>'estimate')::bigint) stored",
      );
    for (const [col, parent] of Object.entries(links[k] || {}))
      cols.push(
        col +
          "_id text generated always as (nullif(data->>'" +
          col +
          "','')) stored references relay_" +
          parent +
          "(id) deferrable initially deferred",
      );
    return (
      "CREATE TABLE IF NOT EXISTS relay_" + k + " (" + cols.join(",") + ")"
    );
  }),
  "CREATE INDEX IF NOT EXISTS relay_events_project ON relay_events ((data->>'project'), (data->>'at'))",
  "CREATE INDEX IF NOT EXISTS relay_receipt_project ON relay_revenue(project_id)",
];
function split(db) {
  const out = Object.fromEntries(groups.map((k) => [k, []]));
  if (!db) return out;
  for (const k of tables)
    for (const r of db[k]) {
      const row = { ...r };
      const join = (prop, table, from, to) => {
        (row[prop] || []).forEach((x, i) =>
          out[table].push({
            id: r.id + "-" + i,
            [from]: r.id,
            [to]: x,
            position: i,
          }),
        );
        delete row[prop];
      };
      if (k === "meetings")
        join("participants", "participants", "meeting", "contact");
      if (k === "contacts")
        join("projects", "assignments", "contact", "project");
      if (k === "tasks") join("comments", "comments", "task", "body");
      out[k].push(row);
    }
  return out;
}
async function saveRows(c, before, after) {
  const a = split(before),
    b = split(after);
  for (const k of groups) {
    const prev = new Map(a[k].map((r) => [r.id, r]));
    const changed = b[k].filter((r) => {
      const old = prev.get(r.id);
      prev.delete(r.id);
      return !old || JSON.stringify(old) !== JSON.stringify(r);
    });
    if (prev.size)
      await c.query(
        "delete from relay_" +
          k +
          " where id in (select jsonb_array_elements_text($1::jsonb))",
        [JSON.stringify([...prev.keys()])],
      );
    if (changed.length)
      await c.query(
        "insert into relay_" +
          k +
          " (id,data) select v->>'id',v from jsonb_array_elements($1::jsonb) v on conflict(id) do update set data=excluded.data",
        [JSON.stringify(changed)],
      );
  }
}
async function load(c) {
  const { rows } = await c.query(
    groups
      .map((k) => "select '" + k + "' as kind,data from relay_" + k)
      .join(" union all ") +
      " union all select 'meta',jsonb_build_object('version',version,'migration',migration) from relay_meta where id=1",
  );
  const d = Object.fromEntries(groups.map((k) => [k, []]));
  for (const { kind, data } of rows)
    if (kind === "meta") Object.assign(d, data);
    else d[kind].push(data);
  for (const [table, base, prop, from, to] of [
    ["comments", "tasks", "comments", "task", "body"],
    ["participants", "meetings", "participants", "meeting", "contact"],
    ["assignments", "contacts", "projects", "contact", "project"],
  ]) {
    const map = new Map(d[base].map((r) => [r.id, (r[prop] = [])]));
    for (const row of d[table].sort((a, b) => a.position - b.position))
      map.get(row[from]).push(row[to]);
    delete d[table];
  }
  for (const k of tables)
    d[k].sort(
      (a, b) =>
        (b.at || b.created || 0) - (a.at || a.created || 0) ||
        a.id.localeCompare(b.id),
    );
  return { ...d, schema: 2 };
}
async function transaction(c, fn) {
  await c.query("begin");
  try {
    const result = await fn();
    await c.query("commit");
    return result;
  } catch (e) {
    await c.query("rollback");
    throw e;
  }
}
async function initialize(c) {
  await transaction(c, async () => {
    await c.query("select pg_advisory_xact_lock(482167)");
    for (const statement of ddl) await c.query(statement);
    if ((await c.query("select id from relay_meta where id=1")).rows.length)
      return;
    let old = {};
    if (
      (await c.query("select to_regclass('relay_workspace') as rel")).rows[0]
        .rel
    ) {
      await c.query("lock table relay_workspace in share mode");
      old =
        (await c.query("select data from relay_workspace where id=1")).rows[0]
          ?.data || {};
    }
    await c.query(
      "insert into relay_backup_v1(id,data) values(1,$1::jsonb) on conflict do nothing",
      [JSON.stringify(old)],
    );
    const d = migrate(old);
    const audit = reconcile(old, d);
    await saveRows(c, null, d);
    await c.query("insert into relay_meta values(1,$1,$2::jsonb)", [
      d.version,
      JSON.stringify(audit),
    ]);
    reconcile(old, await load(c));
  });
}
async function writeSQL(c, next, before) {
  return transaction(c, async () => {
    const { rows } = await c.query(
      "update relay_meta set version=$1 where id=1 and version=$2 returning id",
      [next.version, next.version - 1],
    );
    if (!rows.length) return false;
    await saveRows(c, before, next);
    return true;
  });
}
let pool, ready;
async function pg(fn) {
  pool ??= new (require("pg").Pool)({
    connectionString: process.env.DATABASE_URL,
    max: 3,
    idleTimeoutMillis: 5000,
    connectionTimeoutMillis: 10000,
  });
  const c = await pool.connect();
  try {
    ready ??= initialize(c).catch((e) => {
      ready = null;
      throw e;
    });
    await ready;
    return await fn(c);
  } finally {
    c.release();
  }
}
function localSave(d) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file + ".tmp", JSON.stringify(d));
  fs.renameSync(file + ".tmp", file);
}
function local() {
  if (fs.existsSync(file)) {
    const data = JSON.parse(fs.readFileSync(file));
    for (const table of tables) data[table] ??= [];
    return data;
  }
  const old = fs.existsSync(legacy) ? JSON.parse(fs.readFileSync(legacy)) : {};
  const d = migrate(old);
  d.migration = reconcile(old, d);
  localSave(d);
  return d;
}
async function read() {
  if (process.env.DATABASE_URL) return pg(load);
  if (process.env.VERCEL) throw Error("Missing database");
  return local();
}
async function write(next, before) {
  if (process.env.DATABASE_URL) return pg((c) => writeSQL(c, next, before));
  if (local().version !== next.version - 1) return false;
  localSave(next);
  return true;
}
async function currentVersion() {
  if (process.env.DATABASE_URL)
    return pg(async (c) =>
      Number(
        (await c.query("select version from relay_meta where id=1")).rows[0]
          .version,
      ),
    );
  return local().version;
}
module.exports = { read, write, initialize, load, writeSQL, currentVersion };
