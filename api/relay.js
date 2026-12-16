const { createHmac, timingSafeEqual } = require("node:crypto");
const store = require("../storage");
const mutate = require("../operations");
const B = require("../business");
function sign(text, key) {
  return createHmac("sha256", key).update(text).digest("hex");
}
function same(a, b) {
  return (
    typeof a === "string" &&
    a.length === b.length &&
    Buffer.byteLength(a) === Buffer.byteLength(b) &&
    timingSafeEqual(Buffer.from(a), Buffer.from(b))
  );
}
function check(ok) {
  if (!ok) throw Error("Check the fields and try again.");
}
function clean(type, x) {
  const str = (v, n) => {
    check(typeof v === "string" && v.length <= n);
    return v.trim();
  };
  const num = (v, max) => {
    check(Number.isInteger(v) && v >= 0 && v <= max);
    return v;
  };
  const item = {
    title: str(x.title, 100),
    notes: str(x.notes, 4000),
    date: str(x.date, 10),
  };
  check(
    item.title &&
      /^\d{4}-\d\d-\d\d$/.test(item.date) &&
      new Date(item.date).toISOString().startsWith(item.date),
  );
  if (type === "tasks") {
    const status = num(x.status, 3);
    return {
      ...item,
      status,
      tag: str(x.tag, 30) || "General",
      owner: num(x.owner, 1),
      progress: status === 0 ? 0 : status === 3 ? 100 : num(x.progress, 100),
    };
  }
  if (type === "meetings") {
    check(/^([01]\d|2[0-3]):[0-5]\d$/.test(x.time) && x.duration > 0);
    return {
      ...item,
      time: x.time,
      duration: num(x.duration, 1440),
      recap: str(x.recap ?? "", 4000),
    };
  }
  check(Number.isFinite(x.amount) && x.amount >= 0 && x.amount <= 1e12);
  return { ...item, amount: Math.round(x.amount * 100) / 100 };
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Frame-Options", "DENY");
  const send = (status, data) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  };
  try {
    const keys = req.localKeys ?? [
      process.env.MEMBER_KEY,
      process.env.FOUNDER_KEY,
    ];
    if (
      keys.some((k) => !k || k.length < 10) ||
      keys[0] === keys[1] ||
      (process.env.VERCEL && !process.env.DATABASE_URL)
    )
      return send(503, {
        error: req.localKeys
          ? "Check .env. MEMBER_KEY and FOUNDER_KEY must be different and at least 10 characters each."
          : "Configure distinct keys and storage.",
      });
    const cookie = req.headers.cookie?.match(
      /(?:^|; *)relay=([01])\.(\d+)\.([a-f0-9]+)/,
    );
    let role = null,
      db;
    if (
      cookie &&
      Number(cookie[2]) > Date.now() &&
      same(cookie[3], sign(cookie[1] + "." + cookie[2], keys[cookie[1]]))
    )
      role = +cookie[1];
    function reply() {
      if (role === null) return send(200, { role });
      const { reads, events, ...data } = db;
      if (data.revenue.length > 1200) {
        data.receiptCount = data.revenue.length;
        data.revenue = data.revenue.slice(0, 1200);
      }
      return send(200, {
        ...data,
        role,
        seen: reads.find((r) => r.role === role)?.keys || [],
        events: events.slice(0, 15),
      });
    }
    if (req.method === "GET") {
      if (role !== null) {
        const known = req.headers["x-relay-version"];
        if (known && known === role + "-" + (await store.currentVersion()))
          return send(200, { unchanged: true });
        db = await store.read();
      }
      return reply();
    }
    if (
      req.method !== "POST" ||
      req.headers["content-type"] !== "application/json" ||
      (req.headers.origin &&
        new URL(req.headers.origin).host !== req.headers.host)
    )
      return send(403, {});
    let body = req.body;
    if (body === undefined) {
      let raw = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        raw += chunk;
        check(raw.length <= 2500000);
      }
      body = JSON.parse(raw);
    }
    const { action, password } = body;
    if (action === "login" || action === "logout") {
      role = null;
      if (action === "login") {
        role = keys.findIndex((k) => same(password, k));
        if (role < 0) return send(403, { error: "Incorrect access key." });
        db = await store.read();
      }
      const value = role + "." + (Date.now() + 12 * 3600000);
      res.setHeader(
        "Set-Cookie",
        "relay=" +
          (role === null ? "" : value + "." + sign(value, keys[role])) +
          "; Max-Age=" +
          (role === null ? 0 : 43200) +
          "; HttpOnly; SameSite=Strict; Path=/" +
          (process.env.VERCEL ? "; Secure" : ""),
      );
      return reply();
    }
    if (role === null) return send(401, { error: "Sign in again." });
    if (["delete", "archive", "void"].includes(action) && !role)
      return send(403, { error: "Only the founder can delete or void." });
    db = await store.read();
    if (action === "receipts") {
      if (body.version !== db.version)
        return send(409, { error: "Receipts changed. Refresh to reload." });
      const start = Math.max(0, Number(body.offset) || 0);
      return send(200, { rows: db.revenue.slice(start, start + 1200) });
    }
    if (action === "history") {
      const start = Math.max(0, Number(body.offset) || 0);
      const rows = db.events.filter(
        (e) =>
          (!body.project || e.project === body.project) &&
          (!body.company ||
            e.company === body.company ||
            db.projects.some(
              (p) => p.id === e.project && p.company === body.company,
            )),
      );
      return send(200, {
        rows: rows.slice(start, start + 20),
        total: rows.length,
      });
    }
    if (action === "report") {
      const { invoices, receipts, numbers, project } = B.ledger(db);
      const match = (r) =>
        (!body.vertical || r.vertical === body.vertical) &&
        (!body.project || (r.project || r.id) === body.project);
      const projects = db.projects.filter(match);
      return send(200, {
        metrics: numbers(
          projects,
          invoices.filter(match),
          receipts.filter(match),
        ),
        projects: projects.map((p) => ({ code: p.code, ...project(p) })),
      });
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      const next = structuredClone(db);
      const result = mutate(next, role, body, clean);
      if (result) return send(200, result);
      next.version++;
      if (await store.write(next, db)) {
        db = next;
        return reply();
      }
      db = await store.read();
    }
    return send(409, { error: "Workspace changed. Refresh and retry." });
  } catch (e) {
    if (e.conflict) return send(409, { error: e.message });
    if (e.public)
      return send(e.message.startsWith("Only the founder") ? 403 : 400, {
        error: e.message,
      });
    console.error("Relay request failed", e.code || e.name);
    return send(400, { error: "Check the fields and storage connection." });
  }
};
