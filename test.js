const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const dir = fs.mkdtempSync(
  require("node:path").join(require("node:os").tmpdir(), "relay-"),
);
const server = require("node:child_process").spawn(
  process.execPath,
  ["server.js"],
  {
    env: {
      ...process.env,
      PORT: "4189",
      HOST: "127.0.0.1",
      MEMBER_KEY: "test-member",
      FOUNDER_KEY: "test-founder",
      RELAY_DATA: dir,
      DATABASE_URL: "",
      VERCEL: "",
    },
  },
);
const url = "http://127.0.0.1:4189";
(async () => {
  let browser;
  try {
    await new Promise((ok, fail) => {
      server.stdout.once("data", ok);
      server.once("exit", fail);
    });
    browser = await chromium.launch({ channel: "chrome" });
    const errors = [];
    async function login(role, width) {
      const p = await browser.newPage({ viewport: { width, height: 850 } });
      p.setDefaultTimeout(3500);
      p.on("pageerror", (e) => errors.push(e));
      await p.goto(url);
      if (role === "member") {
        await p.fill("[name=password]", "invalid");
        await p.click("dialog .primary");
        await p.waitForSelector("#error:not(:empty)");
        assert.match(await p.innerText("#error"), /Incorrect access key/);
        for (const [w, h] of [
          [320, 568],
          [390, 844],
          [768, 1024],
          [844, 390],
          [1366, 768],
        ]) {
          await p.setViewportSize({ width: w, height: h });
          assert(
            await p.evaluate(() => {
              const d = document.querySelector("dialog");
              const img = d.querySelector("img").getBoundingClientRect();
              const heading = d.querySelector("h2").getBoundingClientRect();
              return (
                d.scrollWidth <= d.clientWidth + 1 &&
                (!img.height || img.bottom + 20 <= heading.top)
              );
            }),
            "Sign-in layout at " + w,
          );
        }
        await p.setViewportSize({ width, height: 850 });
      }
      await p.fill("[name=password]", "test-" + role);
      await p.click("dialog .primary");
      await p.waitForSelector(".columns");
      return p;
    }
    const p = await login("member", 390);
    for (const [i, title] of ["Review me", "Sales", "Sync"].entries()) {
      await p.click('[data-act="page:' + i + '"]');
      if (i === 1) {
        await p.click('[data-act="product"]');
        await p.fill("[name=title]", title);
        await p.click("dialog .primary");
        await p.click('[data-act="new:1"]');
      } else await p.click(".heading button");
      await p.fill("[name=title]", title);
      if (i === 1) await p.fill("[name=amount]", "1500");
      if (!i) await p.selectOption("[name=status]", "2");
      await p.click("dialog .primary");
      await p.waitForSelector("dialog", { state: "hidden" });
      assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    }
    await p.click('[data-act="upcoming"]');
    await p.click(".panel .line");
    await p.fill("[name=date]", "2020-01-01");
    await p.click("dialog .primary");
    await p.waitForSelector("dialog", { state: "hidden" });
    await p.click('[data-act="past"]');
    assert.match(await p.innerText(".panel"), /Sync/);
    await p.click('[data-act="page:1"]');
    const download = p.waitForEvent("download");
    await p.click('[data-act="template"]');
    const book = new (require("exceljs").Workbook)();
    await book.xlsx.readFile(await (await download).path());
    const ws = book.worksheets[0];
    assert.equal(ws.rowCount, 1);
    ws.addRow(["0001", "Sales", new Date("2026-12-14T00:00:00Z"), 100.12]);
    async function preview(monthly) {
      await p.click('[data-act="upload"]');
      if (monthly) await p.selectOption("[name=period]", "Monthly");
      await p.fill("[name=start]", monthly ? "2026-12" : "2026-12-14");
      await p.setInputFiles("[name=file]", {
        name: "sales.xlsx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        buffer: await book.xlsx.writeBuffer(),
      });
      await p.click("dialog .primary");
      await p.waitForSelector("[data-act=confirmImport], #error:not(:empty)");
    }
    await preview(false);
    assert.equal(await p.innerText("#error"), "");
    await p.click("[data-act=confirmImport]");
    await p.waitForSelector("dialog", { state: "hidden" });
    ws.addRow(["0002", "Sales", "2026-12-28", 10.23]);
    await preview(true);
    assert.match(await p.innerText("dialog"), /1 duplicate/);
    await p.click("[data-act=confirmImport]");
    await p.waitForSelector("dialog", { state: "hidden" });
    assert.match(await p.innerText(".panel h1"), /1,610.35/);
    await p.click('[data-act="period:1"]');
    await p.fill("#week", "2026-12-14");
    await p.waitForSelector('[data-act^="detail:"]');
    assert.equal(await p.locator('[data-act^="detail:"]').count(), 1);
    await p.click('[data-act="new:1"]');
    assert.equal(await p.inputValue("[name=date]"), "2026-12-14");
    await p.click("[data-act=close]");
    await p.click('[data-act="period:2"]');
    await p.fill("#month", "2026-12");
    assert.equal(await p.locator('[data-act^="detail:"]').count(), 2);
    await p.click('[data-act="period:0"]');
    ws.getCell("D2").value = 123;
    await preview(true);
    assert.match(await p.innerText("#error"), /conflicting/);
    await p.click("[data-act=close]");
    await p.reload();
    await p.waitForSelector(".panel h1");
    assert.match(await p.innerText(".panel h1"), /1,610.35/);
    await p.click('[data-act="page:3"]');
    await p.getByText("Review me").first().click();
    await p.fill("#note", "Please approve");
    await p.click('[data-act^="comment"]');
    await p.waitForSelector(".comment");
    assert.equal(await p.locator(".danger").count(), 0);
    const db = await (await p.request.get(url + "/api")).json();
    for (const type of ["tasks", "meetings", "revenue", "products"]) {
      const r = await p.request.post(url + "/api", {
        data: {
          action: "delete",
          type,
          id: db[type][0].id,
          version: db.version,
        },
      });
      assert.equal(r.status(), 403);
    }
    const f = await login("founder", 1366);
    for (const width of [320, 375, 560, 600, 768, 961, 1280, 1440]) {
      await f.setViewportSize({ width, height: 800 });
      for (const i of [1, 2, 3, 0]) {
        await f.click('[data-act="page:' + i + '"]');
        await f.waitForSelector(
          [".columns", ".revFilters", ".panel", ".summary"][i],
        );
        assert(
          await f.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          "Page " + i + " overflows at " + width,
        );
        if (i !== 3) {
          await f.click(i === 1 ? '[data-act="upload"]' : ".heading button");
          assert(
            await f
              .locator("dialog")
              .evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
            "Dialog " + i + " overflows at " + width,
          );
          await f.click('[data-act="close"]');
        }
      }
    }
    await f.click('[data-act="list"]');
    await f.fill("#q", "unmatched");
    assert.equal(await f.locator("article").count(), 0);
    await f.fill("#q", "review");
    assert.equal(await f.locator("article").count(), 1);
    await f.click('[data-act="board"]');
    await f.click('[data-act="filter"]');
    await f.selectOption("[name=owner]", "2");
    await f.click("dialog .primary");
    assert.equal(await f.locator("article").count(), 0);
    await f.click('[data-act="filter"]');
    await f.click('[data-act="reset"]');
    await f.dragAndDrop("article", '[data-stage="1"]');
    await f.waitForSelector('[data-stage="1"] article');
    const stale = await p.request.post(url + "/api", {
      data: {
        action: "save",
        type: "tasks",
        id: db.tasks[0].id,
        item: db.tasks[0],
        version: db.version,
      },
    });
    assert.equal(stale.status(), 409);
    await f.click("article .title");
    assert.match(await f.innerText(".comment"), /Please approve/);
    await f.selectOption("[name=status]", "3");
    await f.click("dialog .primary");
    await f.click('[data-stage="3"] .title');
    await f.click("dialog .danger");
    await f.click('[data-act^="delete"]');
    await f.waitForSelector("article", { state: "detached" });
    assert.equal(
      (await (await f.request.get(url + "/api")).json()).tasks.length,
      0,
    );
    assert.deepEqual(errors, []);
    await f.click('[data-act="account"]');
    await f.click('[data-act="logout"]');
    await f.waitForSelector("dialog.login");
    assert.equal((await (await f.request.get(url + "/api")).json()).role, null);
    console.log(
      "Mobile, desktop, Excel preview, repeat import, conflict, persistence, review and role checks passed.",
    );
  } finally {
    await browser?.close();
    server.kill();
  }
})();
