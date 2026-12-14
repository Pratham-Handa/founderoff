const { randomBytes, createHmac, timingSafeEqual } = require("node:crypto");
const store = require("../storage");
const { parseBatch, norm } = require("../imports");
const token = () => randomBytes(24).toString("hex");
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
    return { ...item, time: x.time, duration: num(x.duration, 1440) };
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
    const keys = req.localKeys ?? [process.env.MEMBER_KEY, process.env.FOUNDER_KEY];
    if (
      keys.some((k) => !k || k.length < 10) ||
      keys[0] === keys[1] ||
      (process.env.VERCEL && !process.env.DATABASE_URL)
    )
      return send(503, { error: req.localKeys
        ? "Check .env. MEMBER_KEY and FOUNDER_KEY must be different and at least 10 characters each."
        : "Configure distinct keys and storage." });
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
    const reply = () => send(200, role === null ? { role } : { role, ...db });
    if (req.method === "GET") {
      if (role !== null) db = await store.read();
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
    const { action, type, id, item, password, version } = body;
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
    db = await store.read();
    if (role === null) return send(401, { error: "Sign in again." });
    if (action === "delete" && !role)
      return send(403, { error: "Only the founder can delete." });
    if (db.version !== version)
      return send(409, {
        error: "Workspace changed. Reopen this item to see the latest version.",
      });

    async function persist(changes) {
      const next = { ...db, ...changes, version: db.version + 1 };
      if (!(await store.write(next)))
        return send(409, {
          error: "Workspace changed. Refresh and try again.",
        });
      db = next;
      reply();
    }
    if (action === "preview" || action === "import") {
      let result;
      try {
        result = parseBatch(db, item);
      } catch (e) {
        return send(400, { error: e.message });
      }
      const { items, skipped, total } = result;
      if (action === "preview") return send(200, { items, skipped, total });
      if (!items.length) return reply();
      return await persist({
        revenue: [...items.map((r) => ({ ...r, id: token() })), ...db.revenue],
      });
    }
    if (type === "products") {
      if (action === "delete") {
        const product = db.products.find((p) => p.id === id);
        check(product);
        if (db.revenue.some((r) => r.title === product.title))
          return send(400, { error: "This product has revenue entries." });
        return await persist({
          products: db.products.filter((p) => p.id !== id),
        });
      }
      check(
        action === "save" &&
          typeof item.title === "string" &&
          item.title.trim() &&
          item.title.length <= 100,
      );
      if (db.products.some((p) => norm(p.title) === norm(item.title)))
        return send(400, { error: "Product already exists." });
      return await persist({
        products: [...db.products, { title: item.title.trim(), id: token() }],
      });
    }
    check(["tasks", "meetings", "revenue"].includes(type));
    const list = db[type].slice(),
      i = list.findIndex((v) => v.id === id);
    check(id ? i >= 0 : action === "save");
    if (action === "delete") list.splice(i, 1);
    else if (action === "comment") {
      check(
        type === "tasks" &&
          typeof item === "string" &&
          item.trim() &&
          item.length <= 2000,
      );
      list[i] = {
        ...list[i],
        comments: [
          ...list[i].comments,
          { role, text: item.trim(), at: Date.now() },
        ],
      };
    } else {
      check(action === "save");
      const row = { ...clean(type, item), id: id || token() };
      if (type === "revenue") {
        check(!list[i]?.ref);
        const product = db.products.find(
          (p) => norm(p.title) === norm(row.title),
        );
        if (!product) return send(400, { error: "Add the product first." });
        row.title = product.title;
      }
      if (type === "tasks") row.comments = list[i]?.comments || [];
      if (id) list[i] = row;
      else list.unshift(row);
    }

    return await persist({ [type]: list });
  } catch (e) {
    send(400, {
      error: e.message.startsWith("Workspace capacity")
        ? e.message
        : "Unable to complete request. Check inputs and storage.",
    });
  }
};
