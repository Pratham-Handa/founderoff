const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { PGlite } = require("@electric-sql/pglite"),
  storage = require("./storage"),
  B = require("./business");
const dir = fs.mkdtempSync(
  path.join(require("node:os").tmpdir(), "relay-business-"),
);
const day = B.today();
const legacy = {
  version: 4,
  tasks: [
    {
      id: "t",
      title: "Check",
      date: day,
      comments: [{ role: 0, text: "Hi", at: 1 }],
      status: 1,
      owner: 0,
      progress: 30,
      tag: "General",
      notes: "",
    },
  ],
  meetings: [
    {
      id: "m",
      date: day,
      time: "10:00",
      duration: 15,
      title: "Review",
      notes: "",
    },
  ],
  products: [{ id: "prod", title: "Plan" }],
  revenue: [
    {
      id: "receipt",
      title: "Plan",
      date: day,
      amount: 12.34,
      commissionRate: 0.05,
      ref: "a",
    },
  ],
};
fs.writeFileSync(path.join(dir, "workspace.json"), JSON.stringify(legacy));
const port = "4193",
  origin = "http://127.0.0.1:" + port;
const server = require("node:child_process").spawn(
  process.execPath,
  ["server.js"],
  {
    env: {
      ...process.env,
      PORT: port,
      HOST: "127.0.0.1",
      MEMBER_KEY: "test-member",
      FOUNDER_KEY: "test-founder",
      DATABASE_URL: "",
      VERCEL: "",
      RELAY_DATA: dir,
    },
  },
);
let browser, db;
async function run() {
  await new Promise((ok, no) => {
    server.stdout.once("data", ok);
    server.once("exit", no);
  });
  const engine = new PGlite();
  await engine.query(
    "create table relay_workspace(id integer primary key,data jsonb)",
  );
  await engine.query("insert into relay_workspace values(1,$1::jsonb)", [
    JSON.stringify(legacy),
  ]);
  await storage.initialize(engine);
  const original = await storage.load(engine);
  assert.deepEqual(original.migration, {
    paise: 1234,
    rows: 1,
    commission: 62,
  });
  assert.equal(original.meetings[0].code[0], "M");
  assert.deepEqual(original.tasks[0].comments, legacy.tasks[0].comments);
  assert.deepEqual(
    (await engine.query("select data from relay_backup_v1")).rows[0].data,
    legacy,
  );
  await storage.initialize(engine);
  assert.equal(
    (await storage.load(engine)).meetings[0].code,
    original.meetings[0].code,
  );
  const initial = await fetch(origin + "/api");
  assert.equal((await initial.json()).role, null);
  const login = async (password) =>
    (
      await fetch(origin + "/api", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "login", password }),
      })
    ).headers
      .get("set-cookie")
      .split(";")[0];
  const member = await login("test-member"),
    founder = await login("test-founder");
  async function request(body, expected = 200, cookie = member) {
    const res = await fetch(origin + "/api", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ version: db?.version, ...body }),
    });
    const value = await res.json();
    assert.equal(
      res.status,
      expected,
      JSON.stringify([body.type, body.action, value.error]),
    );
    if (value.version) db = value;
    return value;
  }
  db = await (
    await fetch(origin + "/api", { headers: { cookie: member } })
  ).json();
  const save = (type, item, id) => request({ action: "save", type, item, id });
  await save("companies", {});
  const company = db.companies[0].id;
  const base = {
    company,
    stage: "Won",
    agreed: 100,
    estimate: 110,
    confirmed: true,
    category: "Delivery",
    owner: 0,
    vertical: "AIT",
    situation: "Before",
  };
  await save("projects", base);
  const pid = db.projects[0].id;
  await save("projects", {
    ...base,
    stage: "Negotiation",
    agreed: 0,
    vertical: "CYB",
  });
  const other = db.projects[0].id;
  for (let i = 0; i < 2; i++)
    await save("contacts", {
      initial: "R",
      company,
      position: "Finance",
      projects: [pid],
    });
  assert.notEqual(db.contacts[0].code, db.contacts[1].code);
  const contact = db.contacts[0].id;
  await save("meetings", {
    project: pid,
    title: "Review",
    notes: "Delivery",
    time: "10:00",
    duration: 15,
    date: day,
    participants: [contact],
  });
  const m = db.meetings[0];
  const complete = {
    type: "meetings",
    id: m.id,
    action: "complete",
    item: {
      ...m,
      situation: "Revised",
      projectRev: db.projects.find((p) => p.id === pid).rev,
    },
  };
  await request(complete, 400);
  complete.item = {
    ...complete.item,
    next: "Send update",
    due: day,
    makeTask: true,
  };
  await request(complete);
  assert.equal(db.projects.find((p) => p.id === pid).situation, "Revised");
  assert.equal(db.events[0].previous, "Before");
  assert.equal(db.tasks.filter((t) => t.meeting === m.id).length, 1);
  await request(complete, 400);
  const milestones = {
    type: "projects",
    id: pid,
    action: "milestones",
    item: {
      rows: [
        { title: "Design", done: true, weight: 20 },
        { title: "Deliver", weight: 80 },
      ],
      confirmed: true,
    },
  };
  await request(milestones);
  assert.equal(
    B.ledger(db).project(db.projects.find((p) => p.id === pid)).delivery,
    20,
  );
  const invoice = {
    project: pid,
    state: "Issued",
    amount: 60,
    date: B.today(-2),
    due: B.today(-1),
    confirmed: true,
  };
  await save("invoices", invoice);
  const bill = db.invoices[0].id;
  await save("invoices", { ...invoice, amount: 40, due: day });
  await request({ action: "save", type: "invoices", item: invoice }, 400);
  const pay = {
    action: "payment",
    type: "invoices",
    id: bill,
    item: { confirmed: true, date: day, amount: 12.34, receipt: "receipt" },
  };
  await request(pay);
  assert.equal(db.revenue.length, 1);
  await request(pay, 400);
  await request({ ...pay, item: { confirmed: true, date: day, amount: 7.66 } });
  const report = await request({ action: "report", project: pid });
  assert.equal(report.metrics.collected, 2000);
  assert.equal(report.metrics.outstanding, 8000);
  assert.equal(report.metrics.overdue, 4000);
  assert.equal(report.projects[0].health, "At risk");
  assert.equal(
    (await request({ action: "report", project: other })).metrics.collected,
    0,
  );
  assert.equal((await request({ action: "report" })).metrics.pipeline, 11000);
  await request({ action: "void", type: "invoices", id: bill }, 403);
  await request({ action: "void", type: "invoices", id: bill }, 400, founder);
  await request({ action: "archive", type: "companies", id: company }, 403);
  await request(
    { action: "save", type: "projects", id: pid, rev: 1, item: base },
    409,
  );
  await request(
    {
      action: "save",
      type: "projects",
      item: { ...base, situation: "test@example.com" },
    },
    400,
  );
  await request(
    {
      action: "save",
      type: "socialAccounts",
      item: {
        platform: "instagram",
        title: "Example",
        url: "https://instagram.com.evil.example/example",
      },
    },
    400,
  );
  await save("socialAccounts", {
    platform: "instagram",
    title: "Example Instagram",
    url: "https://instagram.com/example/?utm_source=test",
  });
  const social = db.socialAccounts[0];
  assert.equal(social.url, "https://www.instagram.com/example");
  const metrics = {
    account: social.id,
    days: 7,
    end: day,
    visibility: 420,
    followers: 0,
    reach: "",
  };
  await save("socialSnapshots", metrics);
  assert.deepEqual(db.socialSnapshots[0].metrics, {
    visibility: 420,
    followers: 0,
  });
  await request(
    { action: "save", type: "socialSnapshots", item: metrics },
    400,
  );
  await request(
    {
      action: "save",
      type: "socialSnapshots",
      item: { ...metrics, end: B.today(1) },
    },
    400,
  );
  await request(
    { action: "archive", type: "socialAccounts", id: social.id },
    403,
  );
  const next = JSON.parse(fs.readFileSync(path.join(dir, "workspace-v2.json")));
  next.version = original.version + 1;
  assert(await storage.writeSQL(engine, next, original));
  const loaded = await storage.load(engine);
  assert.equal(loaded.socialAccounts[0].id, social.id);
  assert.equal(loaded.socialSnapshots[0].metrics.visibility, 420);
  assert.equal(loaded.allocations.length, 2);
  assert.deepEqual(loaded.meetings.find((r) => r.id === m.id).participants, [
    contact,
  ]);
  assert.deepEqual(
    B.ledger(loaded).project(loaded.projects.find((p) => p.id === pid))
      .outstanding,
    8000,
  );
  assert.equal(await storage.writeSQL(engine, next, original), false);
  const bad = structuredClone(loaded);
  bad.version++;
  bad.tasks[0].project = "missing";
  await assert.rejects(storage.writeSQL(engine, bad, loaded));
  assert.equal((await storage.load(engine)).version, loaded.version);
  await engine.close();
  console.log(
    "PostgreSQL migration, reconciliation, rollback, coded relationships, progress, completion and billing passed.",
  );
  browser = await require("playwright").chromium.launch({ channel: "chrome" });
  const p = await browser.newPage({ viewport: { width: 1400, height: 920 } });
  const errors = [];
  p.on("pageerror", (e) => {
    console.error(e);
    errors.push(e);
  });
  p.setDefaultTimeout(4000);
  await p.goto(origin);
  await p.fill("[name=password]", "test-founder");
  await p.click("dialog .primary");
  await p.waitForSelector(".kpis");
  if (process.env.RELAY_SHOTS) await p.screenshot({ path: ".relay/v2.png" });
  for (const width of [320, 390, 768, 1024, 1440]) {
    await p.setViewportSize({ width, height: 850 });
    for (const hash of [
      "overview",
      "verticals",
      "verticals/AIT",
      "companies/" + company,
      "project/" + pid,
      "billing",
      "people",
      "settings",
      "socials",
    ]) {
      await p.goto(origin + "/#" + hash);
      await p.waitForFunction(
        (h) =>
          document.querySelector(".office b")?.textContent.toLowerCase() === h,
        hash.split("/")[0],
      );
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        hash + " at " + width,
      );
      if (process.env.RELAY_SHOTS && hash === "overview" && width === 390)
        await p.screenshot({ path: ".relay/v2-mobile.png" });
    }
  }
  await p.click('[data-act="socialAdd"]');
  await p.selectOption('[name="platform"]', "linkedin");
  await p.fill('[name="title"]', "Example LinkedIn");
  await p.fill('[name="url"]', "linkedin.com/company/example");
  await p.click('dialog button[type="submit"], dialog form .primary');
  await p.getByRole("heading", { name: "Example LinkedIn" }).waitFor();
  await p.click('[data-act^="socialLog:"]');
  await p.fill('[name="visibility"]', "765");
  await p.click("dialog form .primary");
  await p
    .locator(".social-stat")
    .filter({ hasText: "Impressions" })
    .getByText("765")
    .waitFor();
  await p.click('[data-act="socialFilter:instagram"]');
  await p
    .locator(".social-stat")
    .filter({ hasText: "Views" })
    .getByText("420")
    .waitFor();
  await p.click('[data-act="socialFilter:facebook"]');
  await p.getByText("Add a page to start tracking its visibility.").waitFor();
  await p.click('[data-act="page:5"]:visible');
  await p.click('[data-act="company"]');
  await p.click('[data-act="createCompany"]');
  await p.click('[data-act^="project::"]');
  await p.fill("[name=category]", "Automation");
  await p.fill("[name=estimate]", "2200");
  await p.click("dialog .primary");
  await p.waitForSelector('[data-act^="brief:"]');
  await p.click('[data-act^="scheduleFor"]');
  await p.fill("[name=situation]", "Proposal ready");
  await p.check("[name=noFollow]");
  p.once("dialog", (d) => d.accept());
  await p.click("[data-act=finishMeeting]");
  await p.waitForSelector("dialog", { state: "hidden" });
  assert.match(await p.innerText("main"), /Proposal ready/);
  assert.deepEqual(errors, []);
  console.log(
    "Founder navigation, screen widths and coded UI workflow passed.",
  );
}
run()
  .catch((e) => {
    console.error(e.message, e.stack?.split("\n").slice(1, 4));
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
    server.kill();
  });
