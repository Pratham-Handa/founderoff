const { randomBytes, randomInt } = require("node:crypto");
const B = require("./business");
const uid = () => randomBytes(16).toString("hex");
const tables = [
  "verticals",
  "companies",
  "projects",
  "contacts",
  "milestones",
  "meetings",
  "tasks",
  "products",
  "revenue",
  "invoices",
  "allocations",
  "events",
  "reads",
  "socialAccounts",
  "socialSnapshots",
];
const fail = (ok, message = "Invalid record.") => {
  if (!ok) throw Object.assign(Error(message), { public: true });
};
function code(db, prefix) {
  const used = new Set(
    [
      ...db.companies,
      ...db.projects,
      ...db.meetings,
      ...db.invoices,
      ...db.events,
    ].map((r) => r.code),
  );
  for (let i = 0; ; i++) {
    const v =
      prefix +
      "-" +
      String(randomInt(10 ** Math.min(10, 4 + Math.floor(i / 20)))).padStart(
        4,
        "0",
      );
    if (!used.has(v)) return v;
  }
}
const cents = (n) => {
  fail(
    (typeof n === "number" || typeof n === "string") &&
      /^\d{1,13}(\.\d{1,2})?$/.test(String(n)),
    "Enter a valid INR amount with up to two decimal places.",
  );
  return Math.round(Number(n) * 100);
};
function migrate(old = {}) {
  const db = { schema: 2, version: old.version || 1, verticals: B.verticals };
  for (const k of tables.slice(1))
    db[k] = (old[k] || []).map((r) => ({ ...r, rev: 1, legacy: true }));
  for (const m of db.meetings) m.code = code(db, "M");
  for (const r of db.revenue) {
    r.paise = cents(r.amount);
    r.product = db.products.find((p) => p.title === r.title)?.id || null;
  }
  return db;
}
function reconcile(old, db) {
  for (const key of ["products", "tasks", "meetings", "revenue"]) {
    const before = old[key] || [],
      after = new Map(db[key].map((r) => [r.id, r]));
    fail(
      before.length === after.size &&
        before.every((r) => {
          const x = after.get(r.id);
          return (
            x &&
            Object.keys(r).every((k) =>
              require("node:util").isDeepStrictEqual(x[k], r[k]),
            )
          );
        }),
      "Migration reconciliation failed for " + key,
    );
  }
  const totals = (rows) => [
    rows.reduce((n, r) => n + Math.round(r.amount * 100), 0),
    rows.reduce(
      (n, r) => n + Math.round(r.amount * 100) * (r.commissionRate || 0),
      0,
    ),
  ];
  const a = totals(old.revenue || []),
    b = totals(db.revenue);
  fail(
    a[0] === b[0] &&
      Math.round(a[1]) === Math.round(b[1]) &&
      B.add(db.revenue) === a[0],
    "Financial reconciliation failed.",
  );
  return { rows: db.revenue.length, paise: a[0], commission: Math.round(a[1]) };
}
module.exports = { uid, tables, code, fail, cents, migrate, reconcile };
