const B = require("./business");
const { fail, code, uid, cents } = require("./records");
const { parseBatch, norm } = require("./imports");
const { socialPageUrl, socialMetrics } = require("./social-platforms");
function text(v, max = 500, required = false) {
  const s = v ?? "";
  fail(
    typeof s === "string" && s.length <= max && (!required || s.trim()),
    "Check required fields and text length.",
  );
  fail(
    !B.confidential(s),
    "Remove phone numbers or email addresses. Use codes only.",
  );
  return s.trim();
}
function date(v, required = false) {
  if (!required && !v) return "";
  fail(
    typeof v === "string" &&
      /^\d{4}-\d\d-\d\d$/.test(v) &&
      Number.isFinite(Date.parse(v)) &&
      new Date(v).toISOString().startsWith(v),
    "Check the date.",
  );
  return v;
}
function mutate(
  db,
  role,
  { action, type, id, item: x = {}, version, rev },
  clean,
) {
  const now = Date.now(),
    founder = () =>
      fail(role === 1, "Only the founder can perform this action.");
  const find = (k, id) => db[k].find((r) => r.id === id);
  function get(k, id) {
    const r = find(k, id);
    fail(r && !r.archived, "Choose an active record.");
    return r;
  }
  const allowed = [
    "companies",
    "projects",
    "contacts",
    "meetings",
    "tasks",
    "products",
    "revenue",
    "invoices",
    "allocations",
    "socialAccounts",
    "socialSnapshots",
  ];
  fail(
    allowed.includes(type) || ["preview", "import", "seen"].includes(action),
  );
  const old = id && get(type, id);
  if (
    action !== "seen" &&
    (rev != null && old ? rev !== old.rev : version !== db.version)
  )
    throw Object.assign(
      Error("Record changed. Reopen it to see the latest version."),
      { conflict: true },
    );
  function put(k, data, prev) {
    const row = {
      ...prev,
      ...data,
      id: prev?.id || uid(),
      created: prev?.created || now,
      updated: now,
      rev: (prev?.rev || 0) + 1,
    };
    if (prev) Object.assign(prev, row);
    else db[k].unshift(row);
    return prev || row;
  }
  const log = (r, label, detail = "", extra = {}) =>
    db.events.unshift({
      id: uid(),
      at: now,
      role,
      label,
      detail,
      code: r.code || "",
      entity: r.id,
      project: r.project || (db.projects.includes(r) ? r.id : ""),
      company: r.company || (db.companies.includes(r) ? r.id : ""),
      ...extra,
    });
  const project = (id) => get("projects", id);
  const stats = (p) => B.ledger(db).project(p);
  const checkLinks = (p, ids) => {
    fail(Array.isArray(ids) && ids.length <= 100);
    for (const i of ids)
      fail(
        get("contacts", i).company === p.company,
        "Participant belongs to a different company.",
      );
    return [...new Set(ids)];
  };
  const confirm = () => fail(x.confirmed === true, "Confirm the change first.");
  const person = (v) => {
    fail([0, 1].includes(Number(v)));
    return +v;
  };
  if (type === "socialAccounts" || type === "socialSnapshots") {
    if (action === "delete" || action === "archive") {
      founder();
      fail(old);
      if (type === "socialAccounts") put(type, { archived: true }, old);
      else
        db.socialSnapshots = db.socialSnapshots.filter((row) => row.id !== id);
      return;
    }
    fail(action === "save");
    if (type === "socialAccounts") {
      const platform = old?.platform ?? x.platform;
      const url = socialPageUrl(platform, x.url);
      fail(url, "Enter a public profile or page link for this platform.");
      fail(
        !db.socialAccounts.some(
          (row) => row.id !== id && row.url.toLowerCase() === url.toLowerCase(),
        ),
        "This page is already in the workspace.",
      );
      put(type, { platform, url, title: text(x.title, 100, true) }, old);
      return;
    }
    const account = get("socialAccounts", old?.account ?? x.account);
    const end = date(x.end, true);
    const days = Number(x.days);
    fail(
      [7, 30].includes(days) && end <= B.today(),
      "Choose a valid reporting period through today.",
    );
    fail(
      !db.socialSnapshots.some(
        (row) =>
          row.id !== id &&
          row.account === account.id &&
          row.end === end &&
          row.days === days,
      ),
      "This period already has an entry. Open it from History to edit.",
    );
    const metrics = {};
    for (const key of socialMetrics) {
      const value = x[key];
      if (value === "" || value == null) continue;
      fail(
        (typeof value === "number" || typeof value === "string") &&
          /^\d{1,12}$/.test(String(value)),
        "Metrics must be whole numbers from zero to 999,999,999,999.",
      );
      metrics[key] = Number(value);
    }
    fail(Object.keys(metrics).length, "Enter at least one metric.");
    put(type, { account: account.id, end, days, metrics }, old);
    return;
  }
  if (action === "seen") {
    fail(
      Array.isArray(x) &&
        x.length <= 1000 &&
        x.every((v) => typeof v === "string" && v.length < 240),
    );
    put(
      "reads",
      { role, keys: x },
      db.reads.find((r) => r.role === role),
    );
    return;
  }
  if (action === "preview" || action === "import") {
    let result;
    try {
      result = parseBatch(db, x);
    } catch (e) {
      fail(false, e.message);
    }
    if (action === "preview") return result;
    const batch = result.items.map((r) => ({
      ...r,
      id: uid(),
      rev: 1,
      created: now,
      paise: cents(r.amount),
      product: db.products.find((p) => p.title === r.title).id,
    }));
    if (batch.length) {
      db.revenue.unshift(...batch);
      log({}, "Revenue imported", batch.length + " transactions");
    }
    return;
  }
  if (action === "delete" || action === "void" || action === "archive") {
    founder();
    fail(old);
    if (["revenue", "invoices", "allocations"].includes(type)) {
      fail(!old.void && old.state !== "Void");
      fail(
        !db.allocations.some(
          (a) => !a.void && (a.receipt === id || a.invoice === id),
        ),
        "Reverse the allocations first.",
      );
      put(
        type,
        { void: true, ...(type === "invoices" ? { state: "Void" } : {}) },
        old,
      );
      log(old, "Voided " + type, text(x.reason || "Founder correction"), {
        paise: old.paise,
      });
      return;
    }
    if (type === "products")
      fail(
        !db.revenue.some((r) => r.product === id),
        "Product has a sales history.",
      );
    if (type === "projects")
      fail(
        !stats(old).outstanding &&
          !db.invoices.some((i) => i.project === id && i.state === "Draft"),
        "Resolve open billing first.",
      );
    if (type === "meetings")
      fail(!old.completed, "Completed meetings belong to permanent history.");
    if (type === "companies")
      fail(
        !db.projects.some((p) => p.company === id && !p.archived) &&
          !db.contacts.some((c) => c.company === id && !c.archived),
        "Archive related projects and people first.",
      );
    log(old, "Archived " + type);
    if (["companies", "projects", "contacts"].includes(type))
      put(type, { archived: true }, old);
    else db[type] = db[type].filter((r) => r.id !== id);
    return;
  }
  if (action === "comment") {
    fail(type === "tasks" && old);
    put(
      type,
      {
        comments: [
          ...old.comments,
          { role, text: text(x, 2000, true), at: now },
        ],
      },
      old,
    );
    return;
  }
  if (action === "milestones") {
    fail(
      type === "projects" &&
        old &&
        Array.isArray(x.rows) &&
        x.rows.length &&
        x.rows.length <= 100,
    );
    confirm();
    const before = db.milestones.filter((m) => m.project === id);
    const rows = x.rows.map((r) => {
      const prev = before.find((m) => m.id === r.id);
      fail(!r.id || prev);
      fail(Number.isInteger(+r.weight) && +r.weight > 0);
      return {
        id: prev?.id || uid(),
        project: id,
        title: text(r.title, 100, true),
        weight: +r.weight,
        due: date(r.due),
        done: r.done === true,
        rev: (prev?.rev || 0) + 1,
      };
    });
    fail(
      new Set(rows.map((m) => m.id)).size === rows.length &&
        B.add(rows, "weight") === 100,
      "Milestone weights must total 100%.",
    );
    if (before.some((m) => !rows.some((r) => r.id === m.id))) founder();
    rows.forEach((r, index) => (r.position = index));
    if (x.accepted) {
      founder();
      fail(
        rows.every((r) => r.done),
        "Finish every milestone before accepting delivery.",
      );
    }
    if (old.accepted && !x.accepted) founder();
    db.milestones = db.milestones.filter((m) => m.project !== id).concat(rows);
    put(type, { accepted: !!x.accepted }, old);
    log(old, "Milestones updated", stats(old).delivery + "% delivered");
    return;
  }
  if (action === "payment") {
    fail(type === "invoices" && old?.state === "Issued");
    confirm();
    const p = project(old.project),
      paise = cents(x.amount),
      day = date(x.date, true);
    const ledger = B.ledger(db);
    fail(
      day <= B.today() &&
        paise > 0 &&
        paise <= ledger.invoices.find((i) => i.id === id).balance,
      "Check payment date and remaining balance.",
    );
    let receipt;
    if (x.receipt) {
      receipt = get("revenue", x.receipt);
      const available = ledger.receipts.find((r) => r.id === receipt.id);
      fail(
        available &&
          available.available >= paise &&
          (!receipt.project || receipt.project === p.id) &&
          (!available.vertical || available.vertical === p.vertical),
        "Check the receipt balance and vertical.",
      );
      if (!receipt.project)
        put("revenue", { project: p.id, legacy: false }, receipt);
    } else
      receipt = put("revenue", {
        project: p.id,
        paise,
        amount: paise / 100,
        title: p.code,
        date: day,
        period: "Payment",
        notes: "",
      });
    put("allocations", {
      invoice: id,
      receipt: receipt.id,
      project: p.id,
      paise,
      date: receipt.date,
    });
    put(type, {}, old);
    log(old, x.receipt ? "Receipt allocated" : "Payment recorded", "", {
      paise,
    });
    return;
  }
  if (action === "classify") {
    fail(type === "revenue" && old && !old.void && !old.project);
    confirm();
    const p = project(x.project),
      v = find("products", old.product)?.vertical;
    fail(
      !v || v === p.vertical,
      "Choose a project in this product’s vertical.",
    );
    put(type, { project: p.id, legacy: false }, old);
    log(old, "Receipt linked", "", { paise: old.paise });
    return;
  }
  fail(action === "save" || (action === "complete" && type === "meetings"));
  if (type === "companies") {
    fail(!old);
    const r = put(type, { code: code(db, "C") });
    log(r, "Company created");
    return;
  }
  if (type === "contacts") {
    const company = get("companies", old?.company || x.company),
      initial = old?.initial || text(x.initial, 1, true).toUpperCase();
    fail(/^[A-Z]$/.test(initial), "Use one letter for the initial.");
    const projects = [...new Set(x.projects || [])];
    fail(projects.every((i) => project(i).company === company.id));
    const seq =
      db.contacts.filter(
        (c) => c.company === company.id && c.initial === initial,
      ).length + 1;
    const c = put(
      type,
      {
        initial,
        company: company.id,
        code:
          old?.code ||
          initial +
            "-" +
            company.code.replace("-", "") +
            "-" +
            String(seq).padStart(2, "0"),
        projects,
        position: text(x.position, 70, true),
        authority: text(x.authority, 50),
        relationship: text(x.relationship, 50),
        follow: date(x.follow),
      },
      old,
    );
    log(c, "Contact " + (old ? "updated" : "added"));
    return;
  }
  function stage(p, value, reason, agreed) {
    fail(B.stages.includes(value));
    if (p.stage !== value) {
      fail(!p.stage || text(reason, 500, true));
      if (value === "Won") {
        confirm();
        fail(agreed > 0, "Confirm an agreed value.");
      }
      if (p.stage === "Won" && value !== "Won")
        fail(
          !stats(p).billed && !stats(p).collected,
          "Resolve recorded business before reopening.",
        );
      log(p, (p.stage ? p.stage + " → " : "") + value, text(reason));
    }
  }
  if (type === "projects") {
    const company = get("companies", old?.company || x.company).id,
      vertical = get("verticals", old?.vertical || x.vertical).id;
    const agreed = cents(x.agreed || 0);
    if (old && old.agreed !== agreed) {
      confirm();
      fail(agreed >= stats(old).billed, "Agreed value is below billed amount.");
    }
    const p = old || put(type, { company, vertical, code: code(db, "P") });
    stage(p, x.stage, x.reason, agreed);
    if (x.stage === "Won") fail(agreed > 0, "Enter an agreed value.");
    const next = text(x.next);
    const data = {
      stage: x.stage,
      category: text(x.category, 80, true),
      owner: person(x.owner),
      estimate: cents(x.estimate || 0),
      agreed,
      closeDate: date(x.closeDate),
      deliveryDate: date(x.deliveryDate),
      situation: text(x.situation, 2000),
      blocker: text(x.blocker),
      next,
      due: next ? date(x.due, true) : "",
    };
    if (data.situation !== p.situation || old)
      log(p, old ? "Project updated" : "Project opened", data.situation, {
        previous: p.situation || "",
        next,
        previousAgreed: p.agreed || 0,
        agreed,
      });
    put(type, data, p);
    return;
  }
  if (type === "invoices") {
    fail(
      !old || old.state === "Draft",
      "Issued invoices must be voided for corrections.",
    );
    const p = project(old?.project || x.project),
      paise = cents(x.amount);
    fail(
      ["Draft", "Issued"].includes(x.state) &&
        paise > 0 &&
        date(x.due, true) >= date(x.date, true),
      "Check issue date, due date and amount.",
    );
    if (x.state === "Issued") {
      confirm();
      fail(
        x.date <= B.today() && p.stage === "Won" && paise <= stats(p).unbilled,
        "Issue only against won, unbilled business through today.",
      );
    }
    const bill = put(
      type,
      {
        code: old?.code || code(db, "B"),
        state: x.state,
        project: p.id,
        date: x.date,
        due: x.due,
        paise,
        follow: date(x.follow),
        kind: text(x.kind, 50),
      },
      old,
    );
    log(bill, x.state === "Draft" ? "Invoice draft" : "Invoice issued", "", {
      paise,
    });
    return;
  }
  if (type === "products") {
    const title = old?.title || text(x.title, 100, true),
      vertical = x.vertical ? get("verticals", x.vertical).id : "";
    fail(
      !db.products.some((p) => p !== old && norm(p.title) === norm(title)),
      "Product already exists.",
    );
    fail(
      !vertical ||
        !db.revenue.some(
          (r) =>
            r.product === id &&
            r.project &&
            find("projects", r.project)?.vertical !== vertical,
        ),
      "Linked project belongs to another vertical.",
    );
    put(type, { title, vertical, legacy: false }, old);
    return;
  }
  fail(["tasks", "meetings", "revenue"].includes(type));
  const row = clean(type, x);
  text(row.title, 100, true);
  text(row.notes, 4000);
  const p = x.project ? project(x.project) : null;
  row.project = p?.id || "";
  row.legacy = false;
  if (type === "revenue") {
    fail(!old, "Void the original receipt before replacing it.");
    const product = db.products.find((t) => norm(t.title) === norm(row.title));
    fail(product, "Add the product first.");
    fail(
      !p || !product.vertical || product.vertical === p.vertical,
      "Check product vertical.",
    );
    row.title = product.title;
    row.product = product.id;
    row.paise = cents(x.amount);
    log(put(type, row), "Revenue recorded", "", { paise: row.paise });
    return;
  }
  if (type === "tasks") {
    text(row.tag, 30);
    if (row.status === 3 && old?.status === 2) founder();
    if (old?.status === 2 && role === 0)
      fail(row.status === 2, "Only founder can approve or return a review.");
    row.comments = old?.comments || [];
    const review = old?.status === 2;
    const t = put(type, row, old);
    if (
      row.status === 3 &&
      p &&
      t.meeting &&
      db.meetings.some(
        (m) => m.id === t.meeting && m.next === p.next && p.due === t.date,
      )
    ) {
      put("projects", { next: "", due: "" }, p);
    }
    log(
      t,
      review && row.status === 3
        ? "Review approved"
        : review && row.status === 1
          ? "Review returned"
          : row.status === 3
            ? "Task completed"
            : "Task saved",
    );
    return;
  }
  fail(!old?.completed, "Completed meetings are preserved in the timeline.");
  row.code = old?.code || code(db, "M");
  row.participants = p ? checkLinks(p, x.participants || []) : [];
  row.recap = text(row.recap, 4000);
  for (const k of ["situation", "decisions", "impact", "blocker", "next"])
    row[k] = text(x[k], ["next", "blocker"].includes(k) ? 500 : 2000);
  row.due = date(x.due);
  row.noFollow = !!x.noFollow;
  const meeting = put(type, row, old);
  if (action === "complete") {
    fail(
      p && row.situation && (row.noFollow || (row.next && row.due)),
      "Select a project and enter a situation and follow-up, or choose no follow-up.",
    );
    fail(p.rev === x.projectRev, "Project changed. Reopen the meeting.");
    fail(
      !row.noFollow || !row.next,
      "Clear the next action or uncheck no follow-up.",
    );
    const value = x.stage || p.stage,
      agreed =
        value === "Won" && p.stage !== "Won" ? cents(x.agreed || 0) : p.agreed;
    if (value !== p.stage) {
      confirm();
      stage(p, value, x.reason, agreed);
    }
    meeting.completed = now;
    if (!meeting.recap)
      meeting.recap = [row.situation, row.decisions, row.next]
        .filter(Boolean)
        .join("\n")
        .slice(0, 4000);
    log(meeting, "Meeting completed", row.situation, {
      previous: p.situation || "",
      decisions: row.decisions,
      next: row.next,
      impact: row.impact,
      participants: row.participants,
      recap: meeting.recap,
    });
    put(
      "projects",
      {
        stage: value,
        agreed,
        situation: row.situation,
        next: row.next,
        due: row.noFollow ? "" : row.due,
        blocker: row.blocker,
      },
      p,
    );
    for (const cid of row.participants) {
      const c = get("contacts", cid);
      put(
        "contacts",
        {
          projects: [...new Set([...c.projects, p.id])],
          follow: row.noFollow ? c.follow : row.due,
        },
        c,
      );
    }
    if (row.next && x.makeTask)
      put("tasks", {
        title: row.next.slice(0, 100),
        tag: "Follow-up",
        project: p.id,
        meeting: meeting.id,
        date: row.due,
        status: 0,
        progress: 0,
        comments: [],
        owner: p.owner,
        notes: meeting.recap,
      });
  } else log(meeting, "Meeting saved");
}
module.exports = mutate;
