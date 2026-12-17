const $ = (s) => document.querySelector(s),
  main = $("main"),
  dialog = $("dialog");
const pages = [
    "tasks",
    "revenue",
    "meetings",
    "overview",
    "verticals",
    "companies",
    "billing",
    "people",
    "settings",
    "project",
    "socials",
  ],
  labels = [
    "Task board",
    "Revenue",
    "Meetings",
    "Overview",
    "Verticals",
    "Companies",
    "Billing",
    "People",
    "Settings",
    "Project",
    "Socials",
  ],
  singular = ["task", "revenue entry", "meeting"],
  names = ["Member", "Founder"],
  stages = ["To do", "In progress", "In review", "Done"],
  colors = ["#9399ab", "#547ff5", "#f2aa33", "#29b583"];
let db,
  page = 0,
  list = false,
  query = "",
  owner = -1,
  tag = "",
  month = "",
  timer,
  drag,
  historyView = false;
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const icon = (name, size = 18) =>
  '<i data-lucide="' +
  name +
  '" width="' +
  size +
  '" height="' +
  size +
  '"></i>';
const icons = () => lucide.createIcons({ attrs: { "stroke-width": 1.85 } });
const btn = (act, label, cls = "", hint = "") =>
  '<button type="button" class="' +
  cls +
  '" data-act="' +
  act +
  '" ' +
  (hint ? 'aria-label="' + hint + '" title="' + hint + '"' : "") +
  ">" +
  label +
  "</button>";
const avatar = (i) =>
  '<span class="avatar a' +
  i +
  '" title="' +
  names[i] +
  '">' +
  (i ? "F" : "M") +
  "</span>";
const date = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toLocaleDateString("sv-SE");
};
const dt = (d) => new Date(d + "T00:00:00");
const fmt = (d, opt = { month: "short", day: "numeric" }) =>
  dt(d).toLocaleDateString("en-US", opt);
const when = (d) =>
  d === date() ? "Today" : d === date(1) ? "Tomorrow" : fmt(d);
const time = (m) =>
  new Date(m.date + "T" + m.time).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
const money = (v) =>
  "₹" + v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const meetings = () =>
  [...db.meetings].sort((a, b) =>
    (a.date + a.time).localeCompare(b.date + b.time),
  );
const future = (m) =>
  !m.completed &&
  +new Date(m.date + "T" + m.time) + m.duration * 60000 > Date.now();
const bar = (n, c = "var(--purple)") =>
  '<span class="track"><span style="width:' +
  n +
  "%;background:" +
  c +
  '"></span></span>';
function toast(s) {
  $("aside").textContent = s;
  clearTimeout(timer);
  timer = setTimeout(() => ($("aside").textContent = ""), 3500);
}
async function api(payload) {
  const r = await fetch(
    "/api",
    payload
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            version: db.version,
            rev: db[payload.type]?.find?.((r) => r.id === payload.id)?.rev,
            ...payload,
          }),
        }
      : db?.role != null
        ? { headers: { "x-relay-version": db.role + "-" + db.version } }
        : {},
  );
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Unable to update");
  if (data.unchanged) return db;
  while (data.receiptCount && data.receiptCount > data.revenue.length) {
    const page = await fetch("/api", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "receipts",
        offset: data.revenue.length,
        version: data.version,
      }),
    });
    const extra = await page.json();
    if (!page.ok || !extra.rows?.length)
      throw Error("Workspace updated. Refresh to reload receipts.");
    data.revenue.push(...extra.rows);
  }
  return data;
}
async function refresh() {
  if (
    (document.hidden && (!db || db.role === null || !setting("notify"))) ||
    dialog.open
  )
    return;
  const previous = db;
  try {
    const next = await api();
    if (previous !== db) return;
    if (
      !dialog.open &&
      !drag &&
      (!db ||
        next.version !== db.version ||
        next.role !== db.role ||
        (db.role !== null && lastSchedule !== scheduleKey()))
    ) {
      const draft = db?.role === next.role ? $("#quick")?.elements : null;
      const search = document.activeElement?.id === "q";
      db = next;
      render();
      const quick = $("#quick");
      if (draft && quick) {
        quick.elements.quickTitle.value = draft.quickTitle.value;
        quick.elements.due.value = draft.due.value;
        if (search) $("#q").focus();
      }
    }
  } catch (e) {
    toast(
      e.message.startsWith("Check .env")
        ? e.message
        : "Connection lost. Retrying…",
    );
  }
}
async function commit(p) {
  try {
    db = await api(p);
    dialog.close();
    render();
    return true;
  } catch (e) {
    if (dialog.open) {
      $("#error").textContent = e.message;
      $("#error").scrollIntoView({ block: "nearest" });
    } else {
      toast(e.message);
      refresh();
    }
    return false;
  }
}
let lastSchedule;
function scheduleKey() {
  return (
    date() +
    "|" +
    db.meetings
      .filter(future)
      .map((m) => m.id)
      .join(",")
  );
}
function render() {
  stopVoice();
  if (db.role === null) {
    document.body.classList.remove("workspace");
    $("header").innerHTML = "";
    main.innerHTML = "";
    account();

    return;
  }
  lastSchedule = scheduleKey();
  shell();
  main.innerHTML =
    page >= 3
      ? businessPage()
      : '<div class="heading"><h1>' +
        labels[page] +
        "</h1>" +
        (page === 1
          ? '<div class="row">' +
            btn("product", icon("plus", 16) + "Add product", "outline") +
            btn("upload", icon("upload", 17) + "Import Excel", "primary") +
            "</div>"
          : page === 3
            ? ""
            : btn(
                "new:" + page,
                icon("plus", 19) + "New " + singular[page],
                "primary",
              )) +
        "</div>" +
        [board, revenue, schedule][page]();
  icons();
  if (page === 0) bindQuickEntry();
}
function summary() {
  const done = db.tasks.filter((t) => t.status === 3).length,
    total = db.tasks.length,
    pct = total ? Math.round((done * 100) / total) : 0;
  const m = meetings().find(future);
  return (
    '<section class="summary"><div class="hero"><div class="ring" style="--n:' +
    pct +
    '%"><strong>' +
    pct +
    "%</strong></div><div><h2>Overall progress</h2><p><b>" +
    done +
    " of " +
    total +
    "</b> tasks completed</p></div></div>" +
    btn(
      m ? "open:2:" + m.id : "new:2",
      '<div class="nextlabel">' +
        icon("calendar-days", 17) +
        "Next meeting</div><h2>" +
        esc(m?.title || "Schedule a meeting") +
        "</h2><span>" +
        (m
          ? when(m.date) +
            " · " +
            time(m) +
            " <small>·</small> " +
            m.duration +
            " min"
          : "No upcoming meetings") +
        "</span>" +
        icon("arrow-up-right", 19),
      "next",
    ) +
    "</section>"
  );
}
function board() {
  return (
    summary() +
    '<div class="tools"><div class="switch">' +
    btn("board", icon("columns-3", 16) + "Board", !list ? "selected" : "") +
    btn("list", icon("list", 17) + "List", list ? "selected" : "") +
    '</div><div class="row"><label class="search">' +
    icon("search", 17) +
    '<input id="q" aria-label="Search tasks" placeholder="Search tasks…" value="' +
    esc(query) +
    '"></label>' +
    btn(
      "filter",
      icon("sliders-horizontal", 16) +
        "Filter" +
        (tag || owner >= 0 ? " •" : ""),
      "outline" + (tag || owner >= 0 ? " on" : ""),
    ) +
    "</div></div>" +
    quickEntry() +
    '<div id="results">' +
    results() +
    "</div>"
  );
}
function results() {
  const tasks = db.tasks.filter(
    (t) =>
      (owner < 0 || owner === t.owner) &&
      (!tag || tag === t.tag) &&
      (t.title + " " + t.tag).toLowerCase().includes(query.toLowerCase()),
  );
  return (
    '<div class="' +
    (list ? "rows" : "columns") +
    '">' +
    stages
      .map((s, i) => {
        const group = tasks.filter((t) => t.status === i);
        return (
          '<section data-stage="' +
          i +
          '"><div class="stage"><i style="background:' +
          colors[i] +
          '"></i>' +
          s +
          "<span>" +
          group.length +
          "</span>" +
          btn("new:0:" + i, icon("plus", 18), "bare", "Add to " + s) +
          "</div>" +
          group.map(card).join("") +
          (group.length
            ? ""
            : btn("new:0:" + i, icon("plus", 16) + "Add task", "empty")) +
          "</section>"
        );
      })
      .join("") +
    "</div>"
  );
}
const tags = ["AI Agents", "Product", "Growth", "Automation"];
function card(t) {
  const c = tags.indexOf(t.tag);
  return (
    '<article draggable="true" data-id="' +
    t.id +
    '"><div class="between"><span class="tag t' +
    c +
    '">' +
    esc(t.tag) +
    "</span>" +
    btn("more:" + t.id, icon("ellipsis", 19), "bare", "Task actions") +
    "</div>" +
    btn(
      "open:0:" + t.id,
      esc(stitch(projectOf(t.project)?.code, t.title)),
      "title",
    ) +
    (t.status === 1 || t.status === 2
      ? '<div class="progress">' +
        bar(t.progress, t.status === 2 ? "#efad3e" : undefined) +
        t.progress +
        "%</div>"
      : "") +
    '<footer><span class="' +
    (t.status < 3 && t.date < date() ? "late" : "") +
    '">' +
    icon(t.status === 3 ? "circle-check" : "calendar-days", 15) +
    when(t.date) +
    "</span>" +
    (t.comments.length
      ? "<span>" + icon("message-square", 14) + t.comments.length + "</span>"
      : "") +
    avatar(t.owner) +
    "</footer></article>"
  );
}
function meetingRow(m) {
  return btn(
    "open:2:" + m.id,
    '<div class="stamp">' +
      fmt(m.date, { month: "short" }) +
      "<b>" +
      dt(m.date).getDate() +
      '</b></div><div class="grow"><h3>' +
      esc(stitch(m.code, projectOf(m.project)?.code, m.title)) +
      "</h3><p>" +
      when(m.date) +
      " · " +
      time(m) +
      " · " +
      m.duration +
      " min" +
      (m.completed ? " · Completed" : "") +
      (m.participants?.length
        ? " · " + m.participants.map((i) => labelOf("contacts", i)).join(", ")
        : "") +
      "</p>" +
      (m.recap ? '<div class="snippet">' + esc(m.recap) + "</div>" : "") +
      "</div>" +
      icon("chevron-right"),
    "line",
  );
}
function schedule() {
  return (
    meetingPresets() +
    '<div class="switch">' +
    btn("upcoming", "Upcoming", historyView ? "" : "selected") +
    btn("past", "Past", historyView ? "selected" : "") +
    '</div><section class="panel">' +
    meetings()
      .filter((m) => future(m) !== historyView)
      .sort((a, b) =>
        historyView ? (b.date + b.time).localeCompare(a.date + a.time) : 0,
      )
      .map(meetingRow)
      .join("") +
    (!meetings().some((m) => future(m) !== historyView)
      ? "<p>No meetings here.</p>"
      : "") +
    "</section>"
  );
}
const sum = (rows) =>
  rows.reduce((s, r) => s + Math.round(r.amount * 100), 0) / 100;
function report(rows, catalog = []) {
  const products = [...new Set([...catalog, ...rows].map((r) => r.title))]
    .map((name) => [name, sum(rows.filter((r) => r.title === name))])
    .sort((a, b) => b[1] - a[1]);
  return (
    "<h3>Product revenue</h3><h1>" +
    money(sum(rows)) +
    "</h1>" +
    (rows.some((r) => r.commissionRate)
      ? '<p class="commission">5% commission on paid sales · <b>' +
        money(
          Math.round(
            rows
              .filter((r) => r.commissionRate === 0.05)
              .reduce(
                (n, r) => n + (r.paise ?? Math.round(r.amount * 100)),
                0,
              ) / 20,
          ) / 100,
        ) +
        "</b></p>"
      : "") +
    products
      .map(
        ([name, v], i) =>
          '<div class="metric"><div class="between">' +
          esc(name) +
          "<b>" +
          money(v) +
          "</b></div>" +
          bar(
            (100 * v) / (products[0][1] || 1),
            ["#7958ed", "#5197ef", "#21b798", "#eeaa46"][i % 4],
          ) +
          "</div>",
      )
      .join("")
  );
}
const taskLine = (t) =>
  btn(
    "open:0:" + t.id,
    avatar(t.owner) +
      '<div class="grow">' +
      esc(t.title) +
      "</div>" +
      icon("chevron-right", 16),
    "line",
  );
const reviews = () =>
  db.tasks
    .filter((t) => t.status === 2)
    .map(taskLine)
    .join("") || "<p>All caught up</p>";
function modal(title, body, submit) {
  stopVoice();
  dialog.classList.toggle("login", db.role === null);
  dialog.innerHTML =
    (db.role === null
      ? '<img class="login-art" src="/peak.svg" width="480" height="160" alt="">'
      : "") +
    '<div class="between"><h2>' +
    title +
    "</h2>" +
    (db.role !== null ? btn("close", icon("x"), "bare", "Close") : "") +
    "</div>" +
    body +
    '<p id="error" role="alert"></p>';
  if (submit)
    dialog.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      submit(Object.fromEntries(new FormData(e.target)));
    };
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  icons();
}
const save = (label) => '<button class="primary">' + label + "</button>";
const field = (label, key, value, type = "text", attrs = "") =>
  "<label>" +
  label +
  '<input required name="' +
  key +
  '" type="' +
  type +
  '" value="' +
  esc(value) +
  '" ' +
  attrs +
  "></label>";
const select = (label, key, values, index) =>
  "<label>" +
  label +
  '<select name="' +
  key +
  '">' +
  values
    .map(
      (v, i) =>
        '<option value="' +
        i +
        '" ' +
        (i === index ? "selected" : "") +
        ">" +
        esc(v) +
        "</option>",
    )
    .join("") +
  "</select></label>";
function account() {
  modal(
    "Relay · " + (db.role === null ? "Sign in" : names[db.role]),
    (db.role === 1
      ? ""
      : "<form>" +
        field(
          db.role === 0 ? "Founder access key" : "Access key",
          "password",
          "",
          "password",
          'autocomplete="current-password"',
        ) +
        save("Sign in") +
        "</form>") +
      (db.role !== null ? btn("logout", "Sign out", "outline") : ""),
    db.role === 1 ? null : (v) => commit({ action: "login", ...v }),
  );
}
function edit(idx, id, stage = 0, draft = {}) {
  const type = pages[idx],
    t = db[type].find((r) => r.id === id) || {
      status: stage,
      owner: db.role,
      progress: [0, 10, 90, 100][stage],
      ...draft,
    };
  if (idx === 2 && t.completed) return completedMeeting(t);
  const choices = [
    ...new Set(
      idx === 0
        ? [...tags, ...db.tasks.map((t) => t.tag)]
        : db.products.map((r) => r.title),
    ),
  ];
  const suggestions =
    '<datalist id="choices">' +
    choices.map((c) => '<option value="' + esc(c) + '"></option>').join("") +
    "</datalist>";
  let body =
    "<form>" +
    field(
      idx === 1 ? "Product" : "Title",
      "title",
      t.title ||
        (idx === 1
          ? db.products.find((p) => p.id === productFilter)?.title || ""
          : ""),
      "text",
      'maxlength="100" ' + (idx === 1 ? 'list="choices"' : ""),
    ) +
    suggestions +
    pickProject(t.project) +
    (t.legacy || idx === 2 ? privacy : "");
  if (!idx)
    body +=
      '<div class="pair">' +
      field(
        "Category",
        "tag",
        t.tag || tag || "General",
        "text",
        'list="choices" maxlength="30"',
      ) +
      select("Assigned to", "owner", names, t.owner) +
      "</div>";
  const start = new Date(
    Math.ceil((Date.now() + 15 * 60000) / 900000) * 900000,
  );
  const defaultDate =
    idx === 1
      ? week || (month ? month + "-01" : date())
      : idx === 2
        ? start.toLocaleDateString("sv-SE")
        : date();
  body +=
    '<div class="pair">' +
    field(!idx ? "Due date" : "Date", "date", t.date || defaultDate, "date") +
    [
      select("Status", "status", stages, t.status),
      field(
        "Amount (₹)",
        "amount",
        t.amount ?? "",
        "number",
        'min="0" step="0.01"',
      ),
      field(
        "Start time",
        "time",
        t.time || start.toTimeString().slice(0, 5),
        "time",
      ),
    ][idx] +
    "</div>";
  if (!idx)
    body +=
      "<label>Progress <output>" +
      t.progress +
      '%</output><input type="range" name="progress" value="' +
      t.progress +
      '"></label>';
  if (idx === 2)
    body += field(
      "Duration (minutes)",
      "duration",
      t.duration || 30,
      "number",
      'min="1" max="1440"',
    );
  body +=
    '<label>Notes<textarea name="notes" maxlength="4000">' +
    esc(t.notes || "") +
    "</textarea></label>" +
    (idx === 2
      ? meetingTools(t) + extraMeeting(t)
      : idx === 0
        ? voiceButton("notes")
        : "") +
    '<div class="row">' +
    (id && db.role
      ? btn("remove:" + idx + ":" + id, icon("trash-2"), "danger", "Delete")
      : "") +
    save("Save " + singular[idx]) +
    "</div></form>";
  if (!idx && id)
    body +=
      "<h3>Updates</h3>" +
      t.comments
        .map(
          (c) =>
            '<p class="comment"><b>' +
            names[c.role] +
            "</b> · " +
            new Date(c.at).toLocaleString() +
            "<br>" +
            esc(c.text) +
            "</p>",
        )
        .join("") +
      '<div class="row"><textarea id="note" placeholder="Add an update…" maxlength="2000"></textarea>' +
      btn("comment:" + id, icon("send"), "outline", "Post update") +
      "</div>";
  modal((id ? "Edit " : "New ") + singular[idx], body, (item) => {
    for (const k of ["progress", "owner", "status", "amount", "duration"])
      if (k in item) item[k] = Number(item[k]);
    saveEditor(type, id, item);
  });
  if (idx === 2) {
    bindMeeting(id);
    wireMeeting(t);
  }
  if (!idx && t.status === 2 && id && db.role) {
    const form = $("dialog form");
    form.insertAdjacentHTML(
      "afterbegin",
      wrap(
        act("approveReview", "Approve", "check", "chip"),
        act("returnReview", "Return to progress", "undo-2", "chip"),
      ),
    );
    for (const [action, value] of [
      ["approveReview", 3],
      ["returnReview", 1],
    ])
      form.querySelector("[data-act=" + action + "]").onclick = () => {
        form.elements.status.value = value;
        form.elements.status.onchange();
        form.requestSubmit();
      };
    icons();
  }
  if (!idx) {
    const s = $("[name=status]"),
      p = $("[name=progress]");
    s.onchange = () => {
      p.value = [
        0,
        Math.max(1, Math.min(+p.value, 99)),
        Math.max(+p.value, 90),
        100,
      ][s.value];
      $("output").textContent = p.value + "%";
    };
    p.oninput = () => {
      $("output").textContent = p.value + "%";
      s.value =
        p.value === "0" ? 0 : p.value === "100" ? 3 : s.value === "2" ? 2 : 1;
    };
  }
}
function move(id, status) {
  const t = db.tasks.find((t) => t.id === id);
  if (t && t.status !== status)
    commit({
      action: "save",
      type: "tasks",
      id,
      item: {
        ...t,
        comments: undefined,
        status,
        progress: [
          0,
          Math.max(1, Math.min(t.progress, 99)),
          Math.max(90, t.progress),
          100,
        ][status],
      },
    });
}
function navigate() {
  page = pages.indexOf(route()[0]);
  if (page < 0) page = 3;
  if (db) {
    if (dialog.open) dialog.close();
    render();
    window.scrollTo(0, 0);
  }
}
window.onhashchange = navigate;
dialog.oncancel = (e) => {
  if (db.role === null) e.preventDefault();
};
document.onclick = async (e) => {
  const b = e.target.closest("[data-act]"),
    a = e.target.closest("article");
  if (!b) {
    if (a) edit(0, a.dataset.id);
    return;
  }
  const [act, x, id, z] = b.dataset.act.split(":"),
    n = Number(x);
  if (handleAction(act, x, id, z, b)) return;
  switch (act) {
    case "product":
      productModal();
      break;
    case "period":
      week = n === 1 ? date(-6) : "";
      month = n === 2 ? date().slice(0, 7) : "";
      render();
      break;
    case "upload":
      if (!db.products.length) productModal(true);
      else upload();
      break;
    case "template":
      template();
      break;
    case "confirmImport":
      if (await commit({ action: "import", item: pending })) {
        pending = null;
        month = week = productFilter = "";
        render();
        toast("Revenue imported");
      }
      break;
    case "detail":
      receiptForm(x);
      break;
    case "removeProduct":
      modal(
        "Delete product?",
        btn("deleteProduct:" + x, "Confirm deletion", "danger"),
      );
      break;
    case "deleteProduct":
      if (await commit({ action: "delete", type: "products", id: x })) {
        productFilter = "";
        render();
      }
      break;
    case "page":
      dialog.close();
      location.hash = pages[n];
      break;
    case "board":
    case "list":
      list = act === "list";
      render();
      break;
    case "past":
    case "upcoming":
      historyView = act === "past";
      render();
      break;
    case "all":
      month = "";
      render();
      break;
    case "new":
      edit(n, undefined, Number(id || 0));
      break;
    case "open":
      edit(n, id);
      break;
    case "account":
      account();
      break;
    case "logout":
      commit({ action: "logout" });
      break;
    case "close":
      dialog.close();
      break;
    case "alerts":
      showAlerts();
      break;
    case "preset":
      edit(2, undefined, 0, meetingDraft(n));
      break;
    case "dictate":
      dictate(b, x);
      break;
    case "comment": {
      const note = $("#note").value;
      if (note.trim()) {
        const form = $("dialog form");
        try {
          db = await api({
            action: "comment",
            type: "tasks",
            id: x,
            item: note,
          });
          render();
          const values = new FormData(form);
          edit(0, x);
          for (const [key, val] of values)
            $("dialog form").elements[key].value = val;
          $("output").textContent = values.get("progress") + "%";
          dialog.scrollTop = dialog.scrollHeight;
        } catch (e) {
          $("#error").textContent = e.message;
        }
      }
      break;
    }
    case "more": {
      const t = db.tasks.find((t) => t.id === x);
      modal(
        esc(t.title),
        btn("open:0:" + x, icon("pencil", 16) + "Edit task", "outline") +
          "<h3>Move to</h3>" +
          stages
            .map((s, i) =>
              i === t.status
                ? ""
                : btn(
                    "move:" + i + ":" + x,
                    '<i style="background:' + colors[i] + '"></i>' + s,
                    "line",
                  ),
            )
            .join("") +
          (db.role ? btn("remove:0:" + x, "Delete task", "danger") : ""),
      );
      break;
    }
    case "move":
      dialog.close();
      move(id, n);
      break;
    case "remove":
      modal(
        "Delete " + singular[n] + "?",
        "<p>" +
          esc(db[pages[n]].find((r) => r.id === id).title) +
          "</p>" +
          btn("delete:" + x + ":" + id, "Confirm deletion", "danger"),
      );
      break;
    case "delete":
      commit({ action: "delete", type: pages[n], id });
      break;
    case "filter": {
      const options = [
        "All categories",
        ...new Set(db.tasks.map((t) => t.tag)),
      ];
      modal(
        "Filter tasks",
        "<form>" +
          select("Assigned to", "owner", ["Everyone", ...names], owner + 1) +
          select(
            "Category",
            "tag",
            options,
            Math.max(0, options.indexOf(tag)),
          ) +
          '<div class="row">' +
          btn("reset", "Reset", "outline") +
          save("Apply filters") +
          "</div></form>",
        (v) => {
          owner = v.owner - 1;
          tag = +v.tag ? options[v.tag] : "";
          dialog.close();
          render();
        },
      );
      break;
    }
    case "reset":
      owner = -1;
      tag = query = "";
      dialog.close();
      render();
  }
};
main.oninput = (e) => {
  if (e.target.id === "q") {
    query = e.target.value;
    $("#results").innerHTML = results();
    icons();
  }
};
main.onchange = (e) => {
  if (e.target.id === "range") {
    dashRange = e.target.value;
    render();
  }
  if (e.target.id === "revScope") {
    revScope = e.target.value;
    productFilter = "";
    render();
  }
  if (e.target.id === "product") {
    productFilter = e.target.value;
    render();
  }
  if (e.target.id === "week") {
    week = e.target.value;
    render();
  }
  if (e.target.id === "month") {
    month = e.target.value;
    render();
  }
};
main.ondragstart = (e) => {
  drag = e.target.closest("article")?.dataset.id;
  if (drag) e.dataTransfer.setData("text/plain", drag);
};
main.ondragover = (e) => {
  const el = e.target.closest("[data-stage]");
  if (el && drag) {
    e.preventDefault();
    $(".over")?.classList.remove("over");
    el.classList.add("over");
  }
};
main.ondragend = () => {
  drag = null;
  $(".over")?.classList.remove("over");
};
main.ondrop = (e) => {
  e.preventDefault();
  const el = e.target.closest("[data-stage]");
  if (el && drag) move(drag, +el.dataset.stage);
  main.ondragend();
};
navigate();
refresh();
setInterval(refresh, 5000);
