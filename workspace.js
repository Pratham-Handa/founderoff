// Dashboard views and shared controls
const V = Business.verticals,
  salesStages = Business.stages,
  rs = (v) => money(v / 100);
const getRow = (k, id) => db[k]?.find((r) => r.id === id);
const projectOf = (id) => getRow("projects", id);
const labelOf = (k, id) => getRow(k, id)?.code || "Unassigned";
const vOf = (id) => V.find((v) => v.id === id);
const active = (k) => db[k].filter((r) => !r.archived);
const projLabel = (p) =>
  p.code + " · " + labelOf("companies", p.company) + " · " + p.vertical;
const route = () => location.hash.slice(1).split("/");
const jump = (url, html, cls = "") => btn("go:" + url, html, cls);
const act = (key, name, glyph, cls = "outline") =>
  btn(key, (glyph ? icon(glyph, 16) : "") + name, cls);
const muted = (s) => '<p class="dim">' + s + "</p>";
const emptyView = (message, glyph = "inbox") =>
  '<div class="vacant">' + icon(glyph, 24) + message + "</div>";
const panel = (title, content, extra = "") =>
  '<section class="box"><div class="between"><h3>' +
  title +
  "</h3>" +
  extra +
  "</div>" +
  content +
  "</section>";
const stitch = (...parts) => parts.filter(Boolean).join(" · ");
const stack = (title, detail) =>
  '<div class="grow">' +
  title +
  (detail ? "<p>" + detail + "</p>" : "") +
  "</div>";
const line = (key, title, detail, right = "", glyph = "") =>
  btn(
    key,
    (glyph ? icon(glyph, 18) : "") +
      stack(title, detail) +
      right +
      icon("chevron-right", 15),
    "line",
  );
const badge = (s, c = "") =>
  '<span class="pill ' + c + '">' + esc(s) + "</span>";
const wrap = (...buttons) =>
  '<div class="chips">' + buttons.join("") + "</div>";
const head = (title, actions = "", small = "") =>
  '<div class="heading"><div><h1>' +
  title +
  "</h1>" +
  small +
  "</div>" +
  wrap(actions) +
  "</div>";
const opts = (values, current) =>
  values
    .map((v) => {
      const [id, label] = Array.isArray(v) ? v : [v, v];
      return (
        '<option value="' +
        esc(id) +
        '" ' +
        (String(current) === String(id) ? "selected" : "") +
        ">" +
        esc(label) +
        "</option>"
      );
    })
    .join("");
const choose = (label, key, values, current, blank = null) =>
  "<label>" +
  label +
  '<select name="' +
  key +
  '" ' +
  (blank === null ? "required" : "") +
  ">" +
  opts(blank === null ? values : [["", blank], ...values], current) +
  "</select></label>";
const projectOptions = () =>
  active("projects").map((p) => [p.id, projLabel(p)]);
const companyOptions = () => active("companies").map((c) => [c.id, c.code]);
const pickProject = (id, required = false) =>
  choose(
    "Project",
    "project",
    projectOptions(),
    id,
    required ? null : "Unassigned",
  );
const pickVertical = (v, required = false) =>
  choose(
    "Vertical",
    "vertical",
    V.map((v) => [v.id, v.title]),
    v,
    required ? null : "Unassigned",
  );
let calc,
  viewStyle = "Table",
  dashRange = "This month",
  revScope = "all",
  filters = [];
function resetCalc() {
  calc = Business.ledger(db, date());
  filters = [];
}
function drill(name, rows, formatter, html, cls = "") {
  const n = filters.push({ name, rows, formatter }) - 1;
  return btn("inspect:" + n, html, cls);
}
const navItems = [
  [3, "Overview", "layout-dashboard"],
  [4, "Verticals", "layers"],
  [5, "Companies", "building-2"],
  [1, "Revenue", "chart-no-axes-combined"],
  [6, "Billing", "receipt"],
  [2, "Meetings", "calendar-days"],
  [0, "Tasks", "square-check-big"],
  [7, "People", "users"],
  [10, "Socials", "chart-line"],
  [8, "Settings", "settings"],
];
function shell() {
  resetCalc();
  const navButton = ([n, label, glyph]) =>
    btn(
      "page:" + n,
      icon(glyph, 19) + "<span>" + label + "</span>",
      page === n || (n === 4 && page === 9) ? "chosen" : "",
      label,
    );
  const logo =
    '<div class="logo"><svg width="32" height="32" viewBox="0 0 34 34"><path fill="#6c4df6" d="M2 17 12 3h19L21 17H2Zm1 14 8-11h18l-8 11z"/></svg><span>Relay</span></div>';
  const side =
    '<div class="side">' +
    logo +
    btn("fold", icon("panel-left", 17), "fold", "Toggle sidebar") +
    '<div class="navset">' +
    navItems.filter(([n]) => n !== 8).map(navButton).join("") +
    '</div><div class="sideFoot">' +
    navButton(navItems.find(([n]) => n === 8)) +
    btn(
      "account",
      avatar(db.role) +
        stack(names[db.role], db.role ? "Administrator" : "Member"),
      "sideAccount",
      "Account",
    ) +
    "</div></div>";
  const mobile =
    '<div class="mobilebar">' +
    [3, 1, 2, 0]
      .map((n) => navButton(navItems.find((t) => t[0] === n)))
      .join("") +
    btn("moreNav", icon("menu", 19) + "<span>More</span>") +
    "</div>";
  $("header").innerHTML =
    side +
    mobile +
    '<div class="topline"><div class="office">' +
    icon("briefcase-business", 17) +
    " Founder’s Office " +
    icon("chevron-right", 14) +
    "<b>" +
    labels[page] +
    '</b></div><div class="row">' +
    btn(
      "findCode",
      icon("search", 16) + "<span>Search codes</span>",
      "lookup",
      "Search codes",
    ) +
    btn("alerts", bellContent(), "bell", "Notifications") +
    "<em></em>" +
    act("addMenu", "Add", "plus", "primary") +
    "</div></div>";
  document.body.classList.add("workspace");
}
function businessPage() {
  if (page === 10) return socialsPage();
  const [, id, tab] = route();
  if (page === 3) return home();
  if (page === 4)
    return vOf(id) ? workspace(vOf(id), null, tab) : verticalDirectory();
  if (page === 9 && projectOf(id)) return workspace(null, projectOf(id), tab);
  if (page === 5) return companies(getRow("companies", id));
  if (page === 6) return billing();
  if (page === 7)
    return (
      head("People", act("person", "Add person", "plus", "primary")) +
      panel("Contact directory", peopleRows(active("contacts")))
    );
  if (page === 8) return settings();
  return home();
}
function eventRow(e) {
  const p = projectOf(e.project);
  const title = stitch(
    e.code,
    p && p.code !== e.code ? p.code : "",
    esc(e.label),
    e.paise ? rs(e.paise) : "",
  );
  return line(
    p
      ? "go:project/" + p.id
      : e.company
        ? "go:companies/" + e.company
        : "event:" + e.id,
    title,
    stitch(
      new Date(e.at).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      }),
      names[e.role],
    ),
    "",
    "activity",
  );
}
function receiptLine(r) {
  return line(
    "receipt:" + r.id,
    esc(r.title),
    stitch(fmt(r.date), r.vertical || "Unassigned", projectOf(r.project)?.code),
    rs(r.paise),
    "banknote",
  );
}
function billLine(i) {
  return line(
    "invoice:" + i.id,
    stitch(i.code, projectOf(i.project)?.code),
    stitch(i.kind, i.status, i.overdue ? "Overdue" : "Due " + fmt(i.due)),
    rs(i.balance || i.paise),
    "receipt",
  );
}
function projLine(p) {
  return line(
    "go:project/" + p.id,
    p.code,
    stitch(labelOf("companies", p.company), p.vertical, p.stage),
    rs(p.stage === "Won" ? p.agreed : p.estimate),
    "folder",
  );
}
function numbersFor(ps, inv, rev, period = false) {
  const timed = (r) =>
    !period ||
    dashRange === "All time" ||
    r.date.startsWith(date().slice(0, 7));
  const issued = inv.filter((i) => i.state === "Issued"),
    bills = issued.filter(timed),
    sales = rev.filter(timed);
  const metrics = calc.numbers(ps, inv, rev);
  const result = [
    [
      "Collected",
      Business.add(sales),
      sales,
      receiptLine,
      "wallet",
      period ? dashRange : "All time",
    ],
    [
      "Billed",
      Business.add(bills),
      bills,
      billLine,
      "file-text",
      period ? dashRange : "All time",
    ],
    [
      "Outstanding",
      metrics.outstanding,
      inv.filter((i) => i.balance),
      billLine,
      "clock-3",
      metrics.overdue ? rs(metrics.overdue) + " overdue" : "Open balance",
    ],
    [
      "Pipeline value",
      metrics.pipeline,
      ps.filter(Business.open),
      projLine,
      "trending-up",
      "Open opportunities",
    ],
  ];
  return (
    '<div class="kpis">' +
    result
      .map(([label, value, rows, formatter, glyph, hint]) =>
        drill(
          label,
          rows,
          formatter,
          "<div>" +
            icon(glyph, 18) +
            label +
            icon("arrow-up-right", 15) +
            "</div><strong>" +
            rs(value) +
            "</strong><small>" +
            hint +
            "</small>",
          "kpi",
        ),
      )
      .join("") +
    "</div>"
  );
}
function vIcon(v) {
  return (
    '<span class="vIcon" style="--tint:' +
    (v?.color || "#8790a9") +
    '">' +
    icon(v?.glyph || "folder", 17) +
    "</span>"
  );
}
function rowChart(rows) {
  const groups = [...V, { title: "Unassigned", id: "", color: "#98a1b7" }]
    .map((v) => ({ ...v, rows: rows.filter((r) => r.vertical === v.id) }))
    .filter((v) => v.id || v.rows.length);
  const max = Math.max(1, ...groups.map((v) => Business.add(v.rows)));
  return groups
    .map((v) =>
      drill(
        v.title,
        v.rows,
        receiptLine,
        vIcon(v) +
          "<span>" +
          v.title +
          "</span>" +
          bar((Business.add(v.rows) * 100) / max, v.color) +
          "<strong>" +
          rs(Business.add(v.rows)) +
          "</strong>",
        "barRow",
      ),
    )
    .join("");
}
function pipeline(ps) {
  const counts = salesStages
    .slice(0, 6)
    .map((s) => ps.filter((p) => p.stage === s && !p.archived));
  const colors = [
    "#abb5ce",
    "#8ca4fa",
    "#6991fa",
    "#906bea",
    "#6246df",
    "#15ae94",
  ];
  return counts
    .map((rows, i) =>
      drill(
        salesStages[i],
        rows,
        projLine,
        '<i style="background:' +
          colors[i] +
          '"></i><span>' +
          salesStages[i] +
          "</span><small>" +
          rows.length +
          "</small><strong>" +
          rs(Business.add(rows, i === 5 ? "agreed" : "estimate")) +
          "</strong>",
        "pipeRow",
      ),
    )
    .join("");
}
function businessNotices() {
  const out = [],
    day = date();
  const add = (r, reason, act, detail, glyph) =>
    out.push({
      key: r.id + reason + day,
      title: stitch(r.code, reason),
      act,
      detail,
      glyph,
    });
  for (const i of calc.invoices)
    if (i.balance && (i.due <= date(3) || (i.follow && i.follow <= day)))
      add(
        i,
        i.overdue
          ? "Overdue"
          : i.due === day
            ? "Collection today"
            : i.follow && i.follow <= day
              ? "Collection follow-up"
              : "Due soon",
        "invoice:" + i.id,
        stitch(rs(i.balance), projectOf(i.project).code, fmt(i.due)),
        "receipt",
      );
  for (const p of active("projects")) {
    const s = calc.project(p);
    if (!["Lost", "Completed"].includes(s.health))
      for (const reason of s.reasons)
        if (reason !== "Overdue payment")
          add(
            p,
            reason,
            "go:project/" + p.id,
            stitch(p.vertical, p.due && fmt(p.due)),
            "flag",
          );
  }
  for (const c of active("contacts"))
    if (c.follow && c.follow <= day)
      add(c, "Contact follow-up", "person:" + c.id, fmt(c.follow), "user");
  for (const m of db.meetings)
    if (!m.completed && !future(m) && (!m.recap || m.project))
      add(
        m,
        "Meeting update due",
        "open:2:" + m.id,
        stitch(projectOf(m.project)?.code, fmt(m.date)),
        "notebook",
      );
  return out;
}
function home() {
  const ps = db.projects,
    inv = calc.invoices,
    rev = calc.receipts;
  const todayMeet = meetings().filter((m) => m.date === date());
  const warnings = businessNotices(),
    review = db.tasks.filter((t) => t.status === 2),
    tasks = db.tasks.filter((t) => t.status < 2 && t.date <= date());
  const attention = warnings
    .map((n) => line(n.act, n.title, n.detail, "", n.glyph))
    .concat(review.map(taskLine), tasks.map(taskLine));
  const due = inv.filter((i) => i.balance && i.due === date()),
    late = inv.filter((i) => i.overdue);
  const brief = wrap(
    drill(
      "Due today",
      due,
      billLine,
      rs(Business.add(due, "balance")) + " due today",
      "chip",
    ),
    drill("Overdue", late, billLine, late.length + " overdue", "chip"),
    drill("Review", review, taskLine, review.length + " for review", "chip"),
  );
  return (
    head(
      "Business overview",
      '<select id="range" aria-label="Reporting period">' +
        opts(["This month", "All time"], dashRange) +
        "</select>",
      muted(
        fmt(date(), {
          weekday: "long",
          month: "long",
          day: "numeric",
          year: "numeric",
        }),
      ),
    ) +
    numbersFor(ps, inv, rev, true) +
    '<div class="dashGrid">' +
    panel(
      "Revenue by vertical",
      rowChart(
        rev.filter(
          (r) =>
            dashRange === "All time" || r.date.startsWith(date().slice(0, 7)),
        ),
      ),
      jump("verticals", "View all " + icon("arrow-right", 15), "textBtn"),
    ) +
    panel(
      "Business pipeline",
      pipeline(ps),
      jump(
        "verticals/projects",
        "Projects " + icon("arrow-right", 15),
        "textBtn",
      ),
    ) +
    panel(
      "Needs attention",
      brief +
        (attention.slice(0, 4).join("") ||
          emptyView("No urgent items", "circle-check")),
      btn("alerts", "All alerts", "textBtn"),
    ) +
    panel(
      "Today’s meetings",
      todayMeet.map(meetingRow).join("") ||
        emptyView("No meetings scheduled today", "calendar-days"),
      act("new:2", "Schedule", "plus", "textBtn"),
    ) +
    "</div>" +
    panel(
      "Recent activity",
      db.events.slice(0, 5).map(eventRow).join("") ||
        emptyView("Your latest updates will appear here", "activity"),
      btn("history", "View history", "textBtn"),
    )
  );
}
function verticalDirectory() {
  if (route()[1] === "projects")
    return (
      head("All projects", act("project", "New project", "plus", "primary")) +
      projectList(active("projects"))
    );
  return (
    head("Verticals", act("project", "New project", "plus", "primary")) +
    '<div class="vGrid">' +
    V.map((v) => {
      const ps = active("projects").filter((p) => p.vertical === v.id);
      return jump(
        "verticals/" + v.id,
        vIcon(v) +
          stack(v.title, stitch(v.id, ps.length + " projects")) +
          '<div class="between"><span>Collected</span><strong>' +
          rs(Business.add(calc.receipts.filter((r) => r.vertical === v.id))) +
          "</strong></div>" +
          bar(
            ps.length
              ? (ps.filter((p) => p.stage === "Won").length / ps.length) * 100
              : 0,
            v.color,
          ) +
          muted(ps.filter((p) => p.stage === "Won").length + " won"),
        "vItem",
      );
    }).join("") +
    "</div>" +
    projectList(active("projects"))
  );
}
const pillHealth = (s) =>
  badge(
    s.health,
    {
      "At risk": "red",
      Attention: "amber",
      Completed: "blue",
      "On track": "green",
    }[s.health] || "",
  );
const pctLabel = (n) => (n == null ? "Not estimated" : n + "%");
function projectList(ps) {
  const toolbar =
    '<div class="switch">' +
    ["Table", "Pipeline", "Cards"]
      .map((x) => btn("layout:" + x, x, viewStyle === x ? "selected" : ""))
      .join("") +
    "</div>";
  const cards = (rows) =>
    rows
      .map((p) => {
        const s = calc.project(p);
        return jump(
          "project/" + p.id,
          '<div class="between"><b>' +
            p.code +
            "</b>" +
            pillHealth(s) +
            "</div>" +
            muted(
              stitch(labelOf("companies", p.company), p.vertical, p.stage),
            ) +
            "<strong>" +
            rs(p.stage === "Won" ? p.agreed : p.estimate) +
            "</strong>" +
            bar(s.delivery || 0) +
            muted("Delivery · " + pctLabel(s.delivery)) +
            muted(esc(p.next || "No next action")),
          "projectCard",
        );
      })
      .join("");
  const table =
    '<div class="scrollTable"><table><thead><tr>' +
    [
      "Project",
      "Company",
      "Stage",
      "Value",
      "Delivery",
      "Health",
      "Next action",
    ]
      .map((h) => "<th>" + h + "</th>")
      .join("") +
    "</tr></thead><tbody>" +
    ps
      .map((p) => {
        const s = calc.project(p);
        return (
          "<tr>" +
          [
            jump("project/" + p.id, p.code, "textBtn"),
            jump(
              "companies/" + p.company,
              labelOf("companies", p.company),
              "textBtn",
            ),
            p.stage,
            rs(p.stage === "Won" ? p.agreed : p.estimate),
            pctLabel(s.delivery),
            pillHealth(s),
            esc(p.next || "—"),
          ]
            .map((t) => "<td>" + t + "</td>")
            .join("") +
          "</tr>"
        );
      })
      .join("") +
    "</tbody></table></div>";
  return panel(
    "Projects",
    !ps.length
      ? emptyView("No projects yet", "folder")
      : viewStyle === "Table"
        ? table
        : viewStyle === "Cards"
          ? '<div class="vGrid">' + cards(ps) + "</div>"
          : '<div class="pipelineBoard">' +
            salesStages
              .map(
                (s) =>
                  "<div><h4>" +
                  s +
                  "</h4>" +
                  cards(ps.filter((p) => p.stage === s)) +
                  "</div>",
              )
              .join("") +
            "</div>",
    toolbar,
  );
}
function companyLine(c) {
  return line(
    "go:companies/" + c.id,
    c.code,
    db.projects.filter((p) => p.company === c.id).length + " projects",
    c.archived ? "Archived" : "",
    "building-2",
  );
}
function peopleRows(rows) {
  return (
    rows
      .map((c) => {
        const last = meetings()
          .filter((m) => m.completed && m.participants?.includes(c.id))
          .at(-1);
        return line(
          "person:" + c.id,
          c.code,
          stitch(
            esc(c.position),
            esc(c.authority),
            last && "Last " + fmt(last.date),
            c.follow && "Follow up " + fmt(c.follow),
          ),
          badge(c.relationship || "Active"),
          "user",
        );
      })
      .join("") || emptyView("No people linked", "users")
  );
}
function companies(c) {
  if (!c)
    return (
      head("Companies", act("company", "New company", "plus", "primary")) +
      panel(
        "Company directory",
        active("companies").map(companyLine).join("") ||
          emptyView("Generate a code for your first company", "building-2"),
      )
    );
  const ps = db.projects.filter((p) => p.company === c.id),
    linked = (r) => ps.some((p) => r.project === p.id);
  return (
    head(
      c.code,
      act("person::" + c.id, "Add person", "user-plus") +
        act("project::" + c.id, "New project", "plus", "primary"),
      muted("Company · All verticals"),
    ) +
    numbersFor(ps, calc.invoices.filter(linked), calc.receipts.filter(linked)) +
    projectList(ps) +
    panel(
      "People",
      peopleRows(active("contacts").filter((t) => t.company === c.id)),
    ) +
    panel(
      "Meetings",
      meetings().filter(linked).reverse().map(meetingRow).join("") ||
        emptyView("No meetings"),
      ps.length
        ? act("scheduleFor:" + c.id, "Schedule", "plus", "textBtn")
        : "",
    ) +
    panel(
      "Relationship history",
      db.events
        .filter((e) => e.company === c.id || linked(e))
        .slice(0, 5)
        .map(eventRow)
        .join(""),
      btn("history::" + c.id, "Full history", "textBtn"),
    ) +
    archive("companies", c)
  );
}
function workspace(v, p, tab = "Overview") {
  const ps = p ? [p] : db.projects.filter((r) => r.vertical === v.id);
  const linked = (r) => ps.some((q) => q.id === r.project);
  const inv = calc.invoices.filter(linked),
    rev = calc.receipts.filter((r) => (v ? r.vertical === v.id : linked(r)));
  const meetingsIn = meetings().filter(linked),
    ts = db.tasks.filter(linked),
    contacts = active("contacts").filter((c) =>
      c.projects.some((id) => ps.some((q) => q.id === id)),
    );
  const link = p ? "project/" + p.id : "verticals/" + v.id;
  const tabs = [
    "Overview",
    p ? "Timeline" : "Projects",
    "Meetings",
    "People",
    "Billing",
    "Tasks",
  ];
  const title = p
    ? head(
        p.code,
        act("brief:" + p.id, "Brief", "file-text") +
          act("project:" + p.id, "Edit project", "pencil", "primary"),
        wrap(
          jump(
            "companies/" + p.company,
            labelOf("companies", p.company),
            "textBtn",
          ),
          jump("verticals/" + p.vertical, vOf(p.vertical).title, "textBtn"),
          esc(p.category),
        ),
      )
    : head(
        v.title,
        act("project:::" + v.id, "New project", "plus", "primary"),
        muted(v.id),
      );
  const nav =
    '<div class="tabs">' +
    tabs
      .map((t) => jump(link + "/" + t, t, t === tab ? "chosen" : ""))
      .join("") +
    "</div>";
  let content = "";
  const pid = p?.id || "";
  if (tab === "Projects") content = projectList(ps.filter((p) => !p.archived));
  else if (tab === "Timeline")
    content = panel(
      "Project timeline",
      db.events
        .filter(linked)
        .map((e) =>
          line(
            "event:" + e.id,
            stitch(e.code, esc(e.label)),
            stitch(
              new Date(e.at).toLocaleDateString(),
              esc(e.detail?.slice(0, 110)),
            ),
          ),
        )
        .join("") || muted("Open full history to see earlier events."),
      btn("history:" + pid, "Full history", "textBtn"),
    );
  else if (tab === "Tasks")
    content = panel(
      "Tasks",
      ts.map(taskLine).join("") || emptyView("No linked tasks"),
      act("linkedTask:" + pid, "Add task", "plus", "textBtn"),
    );
  else if (tab === "People")
    content = panel(
      "People",
      peopleRows(contacts),
      act(
        "person::" + (p?.company || "") + ":" + pid,
        "Add person",
        "plus",
        "textBtn",
      ),
    );
  else if (tab === "Billing") content = billing(ps, inv, rev, pid);
  else if (tab === "Meetings")
    content = panel(
      "Meetings",
      meetingsIn.reverse().map(meetingRow).join("") || emptyView("No meetings"),
      act("scheduleFor::" + pid, "Schedule", "plus", "textBtn"),
    );
  else if (v) {
    const cs = active("companies").filter((c) =>
      ps.some((q) => q.company === c.id && !q.archived),
    );
    const metrics = [
      ["Companies", cs, companyLine],
      [
        "Active projects",
        ps.filter(
          (q) =>
            !q.archived &&
            !["Completed", "Lost", "On hold"].includes(calc.project(q).health),
        ),
        projLine,
      ],
      [
        "Confirmed",
        ps.filter((q) => q.stage === "Won"),
        projLine,
        rs(calc.numbers(ps, inv, rev).confirmed),
      ],
      ["Meetings held", meetingsIn.filter((m) => m.completed), meetingRow],
      ["Follow-ups", ps.filter((q) => q.next && !q.archived), projLine],
      [
        "Intervention",
        ps.filter((q) => calc.project(q).reasons.length),
        projLine,
      ],
    ];
    content =
      numbersFor(ps, inv, rev) +
      '<div class="ministats">' +
      metrics
        .map(([name, rows, fn, value]) =>
          drill(name, rows, fn, name + "<b>" + (value || rows.length) + "</b>"),
        )
        .join("") +
      "</div>" +
      projectList(ps.filter((p) => !p.archived));
  } else {
    const s = calc.project(p);
    const actions = wrap(
      act("scheduleFor::" + pid, "Meeting", "calendar-plus"),
      act("linkedTask:" + pid, "Follow up", "list-plus"),
      act("invoice::" + pid, "Invoice", "receipt"),
      act("milestones:" + pid, "Milestones", "flag"),
    );
    content =
      actions +
      '<div class="dashGrid">' +
      panel(
        "Current situation",
        '<div class="situation">' +
          esc(p.situation || "No update yet") +
          "</div>" +
          muted(
            stitch(
              "Owner · " + names[p.owner],
              p.closeDate && "Close " + fmt(p.closeDate),
              p.deliveryDate && "Deliver " + fmt(p.deliveryDate),
            ),
          ) +
          "<h4>Next action</h4>" +
          esc(p.next || "None scheduled") +
          muted(p.due ? fmt(p.due) : "") +
          (s.reasons.length
            ? '<p class="warn">' +
              esc([...s.reasons, p.blocker].filter(Boolean).join(" · ")) +
              "</p>"
            : ""),
        pillHealth(s),
      ) +
      panel(
        "Progress",
        '<div class="between">Commercial stage' +
          badge(p.stage) +
          "</div>" +
          [
            ["Delivery", s.delivery],
            ["Collected / agreed", s.payment],
          ]
            .map(
              ([label, value]) =>
                '<div class="metric"><div class="between">' +
                label +
                "<b>" +
                pctLabel(value) +
                "</b></div>" +
                bar(Math.min(100, value || 0)) +
                "</div>",
            )
            .join("") +
          muted(
            stitch(
              p.accepted ? "Delivery accepted" : "",
              s.payment >= 100
                ? "Fully collected"
                : s.collected
                  ? "Partially paid"
                  : s.billed
                    ? "Invoiced"
                    : "Unbilled",
            ),
          ),
      ) +
      "</div>" +
      '<div class="ministats">' +
      [
        ["Estimate", p.estimate],
        ["Agreed", p.agreed],
        ["Billed", s.billed],
        ["Collected", s.collected],
        ["Outstanding", s.outstanding],
        ["Unbilled", s.unbilled],
      ]
        .map(([k, a], i) =>
          i < 2
            ? btn("project:" + p.id, k + "<b>" + rs(a) + "</b>")
            : jump(link + "/Billing", k + "<b>" + rs(a) + "</b>"),
        )
        .join("") +
      "</div>" +
      panel(
        "Delivery milestones",
        s.ms
          .map((m) =>
            line(
              "milestones:" + pid,
              esc(m.title),
              m.due && fmt(m.due),
              m.weight + "%",
              m.done ? "circle-check" : "circle",
            ),
          )
          .join("") || emptyView("No delivery estimate yet", "flag"),
        btn("milestones:" + pid, "Configure", "textBtn"),
      ) +
      panel(
        "Meeting history",
        meetingsIn.reverse().map(meetingRow).join("") ||
          emptyView("No meetings"),
        btn("history:" + pid, "Full timeline", "textBtn"),
      ) +
      archive("projects", p);
  }
  return title + nav + content;
}
function billing(
  ps = db.projects,
  inv = calc.invoices,
  rev = calc.receipts,
  pid = "",
) {
  const n = calc.numbers(ps, inv, rev);
  return (
    head(
      "Billing",
      act("invoice::" + pid, "Record invoice", "plus", "primary"),
    ) +
    numbersFor(ps, inv, rev) +
    wrap(
      drill(
        "Overdue",
        inv.filter((i) => i.overdue),
        billLine,
        "Overdue " + rs(n.overdue),
        "chip",
      ),
      drill(
        "Unbilled",
        ps.filter((p) => calc.project(p).unbilled),
        projLine,
        "Unbilled " + rs(n.unbilled),
        "chip",
      ),
    ) +
    panel(
      "Invoices",
      inv.map(billLine).join("") ||
        emptyView("No invoices recorded", "receipt"),
    ) +
    panel(
      "Collections",
      rev.map(receiptLine).join("") || emptyView("No receipts yet", "wallet"),
    )
  );
}
function archive(type, r) {
  return db.role && !r.archived
    ? btn("archive:" + type + ":" + r.id, "Archive " + r.code, "danger")
    : "";
}
function settings() {
  const legacy = ["tasks", "meetings", "products", "revenue"].flatMap((k) =>
    db[k]
      .filter((r) => r.legacy && !r.void && !r.project)
      .map((r) =>
        k === "tasks"
          ? taskLine(r)
          : k === "meetings"
            ? meetingRow(r)
            : k === "products"
              ? line("mapProduct:" + r.id, esc(r.title), "Product")
              : receiptLine(r),
      ),
  );
  return (
    head("Settings") +
    panel(
      "Workspace",
      muted("INR · " + names[db.role] + " · Code-only directory") +
        wrap(
          btn("alerts", "Notifications", "chip"),
          btn("account", "Account", "chip"),
          btn("history", "Activity history", "chip"),
        ),
    ) +
    panel(
      "Migration review",
      muted(
        "Check previous entries for names and contact details before linking them. " +
          db.migration.rows +
          " original receipts · " +
          rs(db.migration.paise) +
          " reconciled.",
      ) + (legacy.join("") || emptyView("No records awaiting review")),
    )
  );
}
