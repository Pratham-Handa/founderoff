const privacy =
  '<p class="privacy">Use codes only. Keep names, emails and phone numbers outside Relay.</p>';
const input = (label, key, value = "", type = "text", attrs = "") =>
  "<label>" +
  label +
  '<input type="' +
  type +
  '" name="' +
  key +
  '" value="' +
  esc(value ?? "") +
  '" ' +
  attrs +
  "></label>";
const area = (label, key, value = "", max = 500) =>
  "<label>" +
  label +
  '<textarea maxlength="' +
  max +
  '" name="' +
  key +
  '">' +
  esc(value) +
  "</textarea></label>" +
  voiceButton(key);
const pair = (a, b) => '<div class="pair">' + a + b + "</div>";
const checkBox = (name, label, on = false) =>
  '<label class="tick"><input type="checkbox" name="' +
  name +
  '" ' +
  (on ? "checked" : "") +
  ">" +
  label +
  "</label>";
const cash = (label, key, value) =>
  input(
    label + " (₹)",
    key,
    value == null ? "" : value / 100,
    "number",
    'min="0" step="0.01"',
  );
const codeSelect = (items, key, selected = []) =>
  '<div class="checks">' +
  items
    .map((r) => checkBox(key + "_" + r.id, r.code, selected.includes(r.id)))
    .join("") +
  "</div>";
const selectedIds = (values, prefix) =>
  Object.keys(values)
    .filter((k) => k.startsWith(prefix + "_"))
    .map((k) => k.slice(prefix.length + 1));
function editor(title, body, label, submit) {
  modal(
    title,
    '<form class="businessForm">' + body + save(label) + "</form>",
    submit,
  );
}
function ensureProject() {
  if (active("projects").length) return true;
  projectForm();
  return false;
}
function companyForm() {
  modal(
    "New company",
    privacy +
      "<p>Relay will generate a unique company code. Reuse it across verticals.</p>" +
      act("createCompany", "Generate company code", "plus", "primary"),
  );
}
async function createCompany() {
  if (await commit({ type: "companies", action: "save", item: {} })) {
    const c = db.companies[0];
    modal(
      c.code,
      muted("Company created. Keep your identity key outside Relay.") +
        wrap(
          act(
            "project::" + c.id + ":" + (vOf(route()[1])?.id || ""),
            "New project",
            "plus",
            "primary",
          ),
          jump("companies/" + c.id, "Open company", "outline"),
        ),
    );
  }
}
function projectForm(id, cid, vid) {
  if (!active("companies").length) return companyForm();
  const p = projectOf(id) || {};
  editor(
    id ? "Edit " + p.code : "New project",
    privacy +
      (id
        ? muted(projLabel(p))
        : pair(
            choose("Company", "company", companyOptions(), cid),
            pickVertical(vid, true),
          )) +
      input(
        "Service category",
        "category",
        p.category,
        "text",
        'required maxlength="80" placeholder="e.g. Workflow automation"',
      ) +
      pair(
        choose("Stage", "stage", salesStages, p.stage),
        select("Owner", "owner", names, p.owner ?? db.role),
      ) +
      input(
        "Reason for stage change",
        "reason",
        "",
        "text",
        'maxlength="500"',
      ) +
      pair(
        cash("Estimated", "estimate", p.estimate),
        cash("Agreed", "agreed", p.agreed),
      ) +
      pair(
        input("Expected close", "closeDate", p.closeDate, "date"),
        input("Delivery date", "deliveryDate", p.deliveryDate, "date"),
      ) +
      area("Current situation", "situation", p.situation, 2000) +
      area("Blocker or risk", "blocker", p.blocker) +
      input("Next action", "next", p.next) +
      input("Follow-up date", "due", p.due, "date"),
    "Save project",
    async (item) => {
      if (p.stage && p.stage !== item.stage && !item.reason.trim())
        return ($("#error").textContent = "Enter a reason for changing stage.");
      if (item.stage === "Won" && !+item.agreed)
        return ($("#error").textContent =
          "Enter the agreed amount for won business.");
      if (
        +item.agreed !== (p.agreed || 0) / 100 ||
        (item.stage === "Won" && p.stage !== "Won")
      ) {
        if (
          !confirm(
            "Confirm " +
              money(+item.agreed) +
              " agreed value and " +
              item.stage +
              " stage?",
          )
        )
          return;
        item.confirmed = true;
      }
      if (await commit({ type: "projects", action: "save", item, id })) {
        const project = id || db.projects[0].id;
        location.hash = "project/" + project;
        if (item.stage === "Won" && p.stage !== "Won") milestoneForm(project);
      }
    },
  );
}
function personForm(id, cid, pid) {
  if (!active("companies").length) return companyForm();
  const c = getRow("contacts", id) || {},
    company = c.company || cid || active("companies")[0].id;
  const past = meetings()
    .filter((m) => m.participants?.includes(id))
    .reverse();
  editor(
    c.code || "New person",
    privacy +
      (id
        ? muted(labelOf("companies", company))
        : pair(
            input(
              "Initial",
              "initial",
              "",
              "text",
              'required pattern="[A-Za-z]" maxlength="1"',
            ),
            choose("Company", "company", companyOptions(), company),
          )) +
      input(
        "Functional role",
        "position",
        c.position,
        "text",
        'required maxlength="70"',
      ) +
      pair(
        choose(
          "Authority",
          "authority",
          ["Decision maker", "Influencer", "Contributor", "Unknown"],
          c.authority,
        ),
        choose(
          "Relationship",
          "relationship",
          ["Active", "Follow-up required", "Inactive"],
          c.relationship,
        ),
      ) +
      input("Follow up", "follow", c.follow, "date") +
      '<div id="contactProjects"></div>',
    "Save person",
    (item) =>
      commit({
        type: "contacts",
        action: "save",
        id,
        item: { ...item, projects: selectedIds(item, "link") },
      }),
  );
  const show = (key) =>
    ($("#contactProjects").innerHTML =
      "Projects" +
      codeSelect(
        active("projects").filter((p) => p.company === key),
        "link",
        c.projects || [pid],
      ));
  show(company);
  if (!id) $("[name=company]").onchange = (e) => show(e.target.value);
  if (id)
    dialog.insertAdjacentHTML(
      "beforeend",
      archive("contacts", c) +
        "<h3>Meetings</h3>" +
        past.map(meetingRow).join(""),
    );
  icons();
}
function milestoneForm(id) {
  const p = projectOf(id),
    list = calc.project(p).ms;
  const row = (m) =>
    '<div class="ms" data-key="' +
    (m.id || "") +
    '">' +
    input("Milestone", "msTitle", m.title, "text", 'required maxlength="100"') +
    input(
      "Weight %",
      "weight",
      m.weight,
      "number",
      'required min="1" max="100"',
    ) +
    input("Deadline", "deadline", m.due, "date") +
    checkBox("done", "Done", m.done) +
    (db.role || !m.id
      ? btn("dropMs", icon("x", 15), "bare", "Remove milestone")
      : "") +
    "</div>";
  const defaults = [
    "Requirements",
    "Planning",
    "Development",
    "Testing",
    "Delivery and acceptance",
  ].map((title, i) => ({ title, weight: [10, 15, 40, 20, 15][i] }));
  editor(
    "Delivery · " + p.code,
    muted("Weights must add up to 100%. Only completed milestones count.") +
      '<div id="msRows">' +
      (list.length ? list : defaults).map(row).join("") +
      "</div>" +
      act("newMs", "Add milestone", "plus") +
      (db.role ? checkBox("accepted", "Delivery accepted", p.accepted) : ""),
    "Confirm milestones",
    (x) => {
      const rows = Array.from(dialog.querySelectorAll(".ms"), (el) => {
        const [title, w, d, done] = el.querySelectorAll("input");
        return {
          id: el.dataset.key,
          title: title.value,
          weight: +w.value,
          due: d.value,
          done: done.checked,
        };
      });
      commit({
        type: "projects",
        id,
        action: "milestones",
        item: {
          rows,
          confirmed: true,
          accepted: db.role ? !!x.accepted : p.accepted,
        },
      });
    },
  );
  $("[data-act=newMs]").onclick = () => {
    $("#msRows").insertAdjacentHTML("beforeend", row({}));
    icons();
  };
}
function billForm(id, pid) {
  if (!ensureProject()) return;
  const i = calc.invoices.find((r) => r.id === id);
  if (i && i.state !== "Draft") {
    const allocations = db.allocations.filter((a) => a.invoice === id);
    modal(
      i.code + " · " + i.status,
      muted(stitch(projLabel(projectOf(i.project)), i.kind)) +
        "<h2>" +
        rs(i.paise) +
        "</h2>" +
        muted("Issued " + i.date + " · Due " + i.due) +
        muted(
          "Paid " +
            rs(i.paid) +
            " · Open " +
            rs(i.balance) +
            (i.follow ? " · Follow-up " + i.follow : ""),
        ) +
        (i.balance
          ? act("pay:" + id, "Record payment", "plus", "primary")
          : "") +
        "<h3>Payments</h3>" +
        allocations
          .map(
            (a) =>
              '<div class="between payment">' +
              esc(a.date) +
              " · " +
              rs(a.paise) +
              (a.void
                ? badge("Reversed")
                : db.role
                  ? btn(
                      "void:allocations:" + a.id,
                      "Reverse allocation",
                      "chip",
                    )
                  : "") +
              "</div>",
          )
          .join("") +
        (db.role && !i.void
          ? btn("void:invoices:" + id, "Void invoice", "danger")
          : ""),
    );
    return;
  }
  const options = projectOptions().filter(
    ([key]) => !vOf(route()[1]) || projectOf(key).vertical === route()[1],
  );
  if (!options.length) return projectForm("", "", route()[1]);
  const p = projectOf(i?.project || pid) || projectOf(options[0][0]);
  editor(
    i?.code || "Record invoice",
    (i ? muted(projLabel(p)) : choose("Project", "project", options, p.id)) +
      pair(
        choose(
          "Type",
          "kind",
          ["Advance", "Milestone", "Retainer", "Final", "Other"],
          i?.kind,
        ),
        choose("Status", "state", ["Draft", "Issued"], i?.state),
      ) +
      cash("Invoice amount", "amount", i?.paise || calc.project(p).unbilled) +
      pair(
        field("Issue date", "date", i?.date || date(), "date"),
        field("Due date", "due", i?.due || date(14), "date"),
      ) +
      input("Collection follow-up", "follow", i?.follow || date(11), "date"),
    "Confirm invoice",
    (item) =>
      commit({
        type: "invoices",
        id,
        action: "save",
        item: { ...item, confirmed: true },
      }),
  );
  if (!i)
    $("[name=project]").onchange = (e) =>
      ($("[name=amount]").value =
        calc.project(projectOf(e.target.value)).unbilled / 100);
}
function paymentForm(id) {
  const i = calc.invoices.find((r) => r.id === id);
  const rows = calc.receipts.filter(
    (r) =>
      r.available > 0 &&
      (!r.project || r.project === i.project) &&
      (!r.vertical || r.vertical === i.vertical),
  );
  editor(
    "Payment · " + i.code,
    muted("Outstanding " + rs(i.balance)) +
      choose(
        "Source",
        "receipt",
        rows.map((r) => [
          r.id,
          stitch(r.title, r.date, rs(r.available), r.ref || r.id.slice(-6)),
        ]),
        "",
        "New payment",
      ) +
      muted(
        "Existing receipts count once. Assigning a receipt links its entire value to this project.",
      ) +
      cash("Amount", "amount", i.balance) +
      field("Received on", "date", date(), "date"),
    "Confirm payment",
    (item) =>
      commit({
        type: "invoices",
        id,
        action: "payment",
        item: { ...item, confirmed: true },
      }),
  );
  $("[name=receipt]").onchange = (e) => {
    const r = rows.find((r) => r.id === e.target.value);
    $("[name=date]").value = r?.date || date();
    $("[name=date]").readOnly = !!r;
    $("[name=amount]").value =
      Math.min(i.balance, r?.available || i.balance) / 100;
  };
}
function receiptForm(id) {
  const r = getRow("revenue", id);
  modal(
    "Receipt · " + rs(r.paise),
    muted(
      stitch(
        esc(r.title),
        r.date,
        esc(r.period || "Manual"),
        projectOf(r.project)?.code,
      ),
    ) +
      (r.ref ? muted("Reference · " + esc(r.ref)) : "") +
      (!r.project && projectOptions().length
        ? "<form>" +
          privacy +
          pickProject("", true) +
          save("Confirm project link") +
          "</form>"
        : "") +
      (db.role ? btn("void:revenue:" + id, "Void receipt", "danger") : ""),
    r.project || !projectOptions().length
      ? null
      : (item) =>
          commit({
            action: "classify",
            type: "revenue",
            id,
            item: { ...item, confirmed: true },
          }),
  );
}
function summaryText(p) {
  const s = calc.project(p);
  return [
    projLabel(p),
    p.stage + " · " + s.health,
    "Estimated " + rs(p.estimate) + " · Agreed " + rs(p.agreed),
    "Delivered " +
      pctLabel(s.delivery) +
      " · Collected " +
      rs(s.collected) +
      " · Outstanding " +
      rs(s.outstanding),
    p.situation,
    p.blocker && "Blocker · " + p.blocker,
    p.next && stitch("Next · " + p.next, names[p.owner], p.due),
  ]
    .filter(Boolean)
    .join("\n");
}
function brief(id) {
  const text = summaryText(projectOf(id));
  modal(
    "Founder brief",
    '<textarea id="briefText" readonly>' +
      esc(text) +
      "</textarea>" +
      act("copyBrief", "Copy brief", "copy", "primary"),
  );
  $("#briefText").style.height = "240px";
  $("[data-act=copyBrief]").onclick = async (e) => {
    const b = e.currentTarget;
    try {
      await navigator.clipboard.writeText(text);
      b.textContent = "Copied";
    } catch {
      $("#briefText").select();
    }
  };
}
function meetingStart(cid, pid) {
  if (!ensureProject()) return;
  const choices = active("projects").filter(
    (p) =>
      (!cid || p.company === cid) &&
      (!vOf(route()[1]) || p.vertical === route()[1]),
  );
  const open = (p) => {
    const previous = meetings()
      .filter((m) => m.project === p.id)
      .at(-1);
    const tasks = db.tasks.filter((t) => t.project === p.id && t.status < 3);
    edit(2, undefined, 0, {
      project: p.id,
      title: p.code + " · Project review",
      participants: previous?.participants || [],
      notes: [
        p.situation,
        previous?.recap,
        "Outstanding · " + rs(calc.project(p).outstanding),
        "Review commitments",
        p.next,
        ...tasks.map((t) => "• " + t.title),
        "Confirm next steps",
      ]
        .filter(Boolean)
        .join("\n")
        .slice(0, 4000),
      blocker: p.blocker,
    });
  };
  if (pid) return open(projectOf(pid));
  if (choices.length === 1) return open(choices[0]);
  if (!choices.length) return projectForm("", cid, route()[1]);
  editor(
    "Schedule meeting",
    choose(
      "Project",
      "project",
      choices.map((p) => [p.id, projLabel(p)]),
    ),
    "Prepare agenda",
    (x) => open(projectOf(x.project)),
  );
}
function extraMeeting(t) {
  return (
    '<div id="attendees"></div><details id="outcome" ' +
    (t.project ? "open" : "") +
    "><summary>Situation & decisions</summary>" +
    area("Current situation", "situation", t.situation, 2000) +
    area("Decisions", "decisions", t.decisions, 2000) +
    area("Commercial impact", "impact", t.impact, 2000) +
    area("Blockers", "blocker", t.blocker) +
    area("Next action", "next", t.next) +
    input("Follow-up date", "due", t.due, "date") +
    checkBox("noFollow", "No follow-up needed", t.noFollow) +
    checkBox("makeTask", "Create a follow-up task", true) +
    choose("Stage change", "stage", salesStages, "", "Keep current stage") +
    input("Reason", "reason") +
    cash("Agreed value if moving to Won", "agreed") +
    "</details>" +
    act("finishMeeting", "Complete meeting", "circle-check", "outline")
  );
}
function wireMeeting(t) {
  const f = $("dialog form"),
    project = f.elements.project;
  const update = () => {
    const p = projectOf(project.value);
    $("#attendees").innerHTML = p
      ? "Participants" +
        codeSelect(
          active("contacts").filter((c) => c.company === p.company),
          "participant",
          t.participants,
        )
      : "";
    if (p) $("#outcome").open = true;
  };
  project.onchange = update;
  update();
  $("[data-act=finishMeeting]").onclick = () => {
    if (!f.reportValidity()) return;
    const x = Object.fromEntries(new FormData(f));
    const p = projectOf(x.project);
    if (
      !p ||
      !x.situation.trim() ||
      (!x.noFollow && (!x.next.trim() || !x.due))
    ) {
      $("#outcome").open = true;
      $("#error").textContent =
        "Choose a project, describe the situation and set a dated action or no follow-up.";
      $("#error").scrollIntoView();
      return;
    }
    const recap = f.elements.recap;
    const draft = [
      x.situation,
      x.decisions,
      x.impact,
      x.blocker && "Blocker · " + x.blocker,
      x.next && "Next · " + x.next,
    ]
      .filter(Boolean)
      .join("\n")
      .slice(0, 4000);
    if (!recap.value.trim()) recap.value = draft;
    if (
      !confirm(
        "Complete " +
          p.code +
          " and update the situation" +
          (x.stage
            ? " · " +
              x.stage +
              (x.stage === "Won" ? " · " + money(+x.agreed) : "")
            : "") +
          "?\n\n" +
          recap.value,
      )
    )
      return;
    commit({
      action: "complete",
      type: "meetings",
      id: t.id,
      item: {
        ...x,
        recap: recap.value,
        duration: +x.duration,
        participants: selectedIds(x, "participant"),
        projectRev: p.rev,
        confirmed: true,
      },
    }).then((ok) => {
      if (ok) {
        historyView = true;
        render();
        if (x.stage === "Won" && p.stage !== "Won") milestoneForm(p.id);
      }
    });
  };
}
function completedMeeting(t) {
  const info = [
    ["Discussion", t.notes],
    ["Summary", t.recap],
    ["Decisions", t.decisions],
    ["Situation", t.situation],
    ["Commercial impact", t.impact],
    ["Blockers", t.blocker],
    ["Follow-up", stitch(t.next, t.due)],
  ];
  modal(
    t.code + " · " + labelOf("projects", t.project),
    muted(
      stitch(t.date, ...t.participants.map((id) => labelOf("contacts", id))),
    ) +
      info
        .map(([title, v]) =>
          v
            ? "<h3>" + title + '</h3><p class="situation">' + esc(v) + "</p>"
            : "",
        )
        .join("") +
      jump("project/" + t.project, "Open project", "outline"),
  );
}
let historyRows = [];
async function historyPanel(project, company, offset = 0) {
  try {
    const { rows, total } = await api({
      action: "history",
      project,
      company,
      offset,
    });
    historyRows = rows;
    const key = "history:" + (project || "") + ":" + (company || "") + ":";
    modal(
      "Activity history",
      rows
        .map((e) =>
          btn(
            "event:" + e.id,
            stack(
              stitch(e.code, esc(e.label)),
              stitch(new Date(e.at).toLocaleString(), names[e.role]),
            ) + icon("chevron-right", 15),
            "line",
          ),
        )
        .join("") +
        wrap(
          offset ? btn(key + (offset - 20), "Previous", "outline") : "",
          offset + 20 < total
            ? btn(key + (offset + 20), "Next", "outline")
            : "",
        ),
    );
  } catch (e) {
    toast(e.message);
  }
}
function handleAction(act, x, id, z, b) {
  if (handleSocialAction(act, x, id)) return true;
  const v = route()[0] === "verticals" ? vOf(route()[1])?.id : null;
  const p = route()[0] === "project" ? projectOf(route()[1]) : null;
  switch (act) {
    case "go":
      dialog.close();
      location.hash = x;
      return true;
    case "fold":
      document.body.classList.toggle("folded");
      return true;
    case "moreNav":
      modal(
        "More",
        navItems
          .map(([n, label, g]) => line("go:" + pages[n], label, "", "", g))
          .join(""),
      );
      return true;
    case "addMenu":
      modal(
        "Quick add",
        [
          ["company", "Company", "building-2"],
          [
            "project::" + (p?.company || "") + ":" + (v || p?.vertical || ""),
            "Project",
            "folder",
          ],
          [
            "person::" + (p?.company || "") + ":" + (p?.id || ""),
            "Person",
            "user-plus",
          ],
          ["invoice::" + (p?.id || ""), "Invoice", "receipt"],
          [p ? "scheduleFor::" + p.id : "new:2", "Meeting", "calendar-days"],
          ["linkedTask:" + (p?.id || ""), "Task", "square-check"],
          ["product", "Product", "package"],
          ["upload", "Import revenue", "upload"],
        ]
          .map(([key, title, g]) => line(key, title, "", "", g))
          .join(""),
      );
      return true;
    case "findCode": {
      const rows = [
        ...active("companies").map((c) => [c.code, companyLine(c)]),
        ...active("projects").map((p) => [projLabel(p), projLine(p)]),
        ...active("contacts").map((c) => [
          c.code,
          line("person:" + c.id, c.code),
        ]),
        ...db.meetings.map((m) => [m.code, meetingRow(m)]),
        ...calc.invoices.map((i) => [i.code, billLine(i)]),
      ];
      modal(
        "Search codes",
        '<input id="codeQuery" placeholder="Company, person, project, meeting or bill" aria-label="Code"><div id="matches"></div>',
      );
      const q = $("#codeQuery");
      q.oninput = () => {
        $("#matches").innerHTML =
          rows
            .filter(([s]) => s.includes(q.value.trim().toUpperCase()))
            .slice(0, 30)
            .map((r) => r[1])
            .join("") || muted("No matching codes");
        icons();
      };
      q.oninput();
      q.focus();
      return true;
    }
    case "inspect": {
      const f = filters[x];
      modal(
        f.name,
        f.rows.map(f.formatter).join("") || emptyView("No matching records"),
      );
      return true;
    }
    case "company":
      companyForm();
      return true;
    case "createCompany":
      createCompany();
      return true;
    case "project":
      projectForm(x, id, z);
      return true;
    case "person":
      if (v && !id) {
        const ps = active("projects").filter((q) => q.vertical === v);
        if (!ps.length) return (projectForm("", "", v), true);
        editor(
          "Associate person",
          choose(
            "Project",
            "project",
            ps.map((q) => [q.id, q.code]),
          ),
          "Continue",
          (item) =>
            personForm("", projectOf(item.project).company, item.project),
        );
        return true;
      }
      personForm(x, id, z);
      return true;
    case "layout":
      viewStyle = x;
      render();
      return true;
    case "scheduleFor":
      meetingStart(x, id);
      return true;
    case "linkedTask":
      if (v && !x) {
        const choices = projectOptions().filter(
          ([key]) => projectOf(key).vertical === v,
        );
        if (!choices.length) return (projectForm("", "", v), true);
        editor(
          "Follow up",
          choose("Project", "project", choices),
          "Prepare task",
          (item) => handleAction("linkedTask", item.project),
        );
        return true;
      }
      edit(0, undefined, 0, {
        project: x || "",
        date: projectOf(x)?.due || date(1),
        title: projectOf(x)?.next?.slice(0, 100) || "",
        tag: "Follow-up",
      });
      return true;
    case "brief":
      brief(x);
      return true;
    case "milestones":
      milestoneForm(x);
      return true;
    case "dropMs":
      b.closest(".ms").remove();
      return true;
    case "invoice":
      billForm(x, id);
      return true;
    case "pay":
      paymentForm(x);
      return true;
    case "receipt":
      receiptForm(x);
      return true;
    case "mapProduct": {
      const prod = getRow("products", x);
      editor(
        "Classify product",
        privacy + muted(esc(prod.title)) + pickVertical(prod.vertical),
        "Save vertical",
        (item) => commit({ action: "save", type: "products", id: x, item }),
      );
      return true;
    }
    case "archive":
    case "void":
      editor(
        act === "archive" ? "Archive record?" : "Reverse financial record?",
        muted(
          x === "allocations"
            ? "This frees the receipt for reuse. Void the receipt separately to reverse cash."
            : "This action will appear in history.",
        ) + input("Reason", "reason", "", "text", "required"),
        "Confirm",
        async (item) => {
          if (
            (await commit({ action: act, type: x, id, item })) &&
            act === "archive"
          )
            location.hash = "overview";
        },
      );
      return true;
    case "history":
      historyPanel(x, id, +z || 0);
      return true;
    case "event": {
      const e = [...db.events, ...historyRows].find((e) => e.id === x);
      modal(
        esc(e.label),
        muted(stitch(e.code, new Date(e.at).toLocaleString(), names[e.role])) +
          ["previous", "detail", "decisions", "impact", "next", "recap"]
            .map((k) =>
              e[k] ? "<h3>" + k + "</h3><p>" + esc(e[k]) + "</p>" : "",
            )
            .join("") +
          (e.paise ? rs(e.paise) : ""),
      );
      return true;
    }
    default:
      return false;
  }
}
