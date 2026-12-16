const presets = [
  ["Founder sync", "messages-square", 15],
  ["Revenue review", "chart-no-axes-combined", 30],
  ["Weekly planning", "calendar-days", 45],
];
function meetingPresets() {
  return (
    '<div class="presets">' +
    presets
      .map(([title, glyph, duration], i) =>
        btn(
          "preset:" + i,
          icon(glyph, 21) +
            "<span>" +
            title +
            "<small>" +
            duration +
            " min · Agenda included</small></span>" +
            icon("plus", 17),
          "preset",
        ),
      )
      .join("") +
    "</div>"
  );
}
function meetingDraft(i) {
  const [title, , duration] = presets[i];
  const tasks = db.tasks
    .filter((t) => t.status !== 3)
    .sort((a, b) => a.date.localeCompare(b.date));
  const items = (rows) =>
    rows
      .slice(0, 5)
      .map((t) => "• " + t.title + " — " + names[t.owner])
      .join("\n");
  const rows = calc.receipts.filter((r) =>
    r.date.startsWith(date().slice(0, 7)),
  );
  const agenda = [
    "Progress and blockers\n" +
      (items(tasks.filter((t) => t.status === 1)) ||
        "• What needs a decision?") +
      "\n\nReady for review\n" +
      (items(tasks.filter((t) => t.status === 2)) ||
        "• Confirm next priorities"),
    "Revenue this month · " +
      money(sum(rows)) +
      "\n" +
      [...new Set(rows.map((r) => r.title))]
        .map(
          (p) =>
            "• " + p + " — " + money(sum(rows.filter((r) => r.title === p))),
        )
        .join("\n") +
      "\n\n• Which product needs attention?\n• Pick the next growth experiment",
    "Priorities for the week\n" +
      (items(tasks) || "• Agree on the top three outcomes") +
      "\n\n• Confirm owners and deadlines",
  ][i];
  return { title, duration, notes: agenda.slice(0, 4000) };
}
function quickEntry() {
  return (
    '<form id="quick">' +
    icon("plus", 19) +
    '<input name="quickTitle" required maxlength="100" placeholder="Quick task…" aria-label="Quick task">' +
    voiceButton("quickTitle") +
    '<select name="due" aria-label="Due date"><option value="0">Today</option><option value="1">Tomorrow</option><option value="7">In a week</option></select><button class="primary">Add</button></form>'
  );
}
function bindQuickEntry() {
  const form = $("#quick");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const title = form.elements.quickTitle.value.trim();
    if (!title) return;
    const item = {
      title,
      owner: owner < 0 ? db.role : owner,
      date: date(+form.elements.due.value),
      tag: tag || "General",
      status: 0,
      progress: 0,
      notes: "",
    };
    const prev = query;
    query = "";
    if (await commit({ action: "save", type: "tasks", item })) {
      $("#quick")?.elements.quickTitle.focus();
      toast("Task added for " + names[item.owner]);
    } else query = prev;
  };
}
async function saveEditor(type, id, item) {
  const before = historyView;
  if (type === "meetings") {
    historyView = !future(item);
    item.participants = selectedIds(item, "participant");
  }
  if (!(await commit({ action: "save", type, id, item }))) {
    historyView = before;
    return false;
  }
  return true;
}
function meetingTools(t) {
  return (
    '<div class="chips">' +
    voiceButton("notes") +
    btn("draftRecap", icon("list", 15) + "Draft summary", "chip") +
    "</div>" +
    '<label>Meeting summary<textarea name="recap" maxlength="4000" placeholder="Decisions, outcomes and next steps">' +
    esc(t.recap || "") +
    "</textarea></label>" +
    '<div class="chips">' +
    btn("copyRecap", icon("copy", 15) + "Copy recap", "chip") +
    btn("follow", icon("list-plus", 15) + "Save & draft task", "chip") +
    "</div>"
  );
}
function draftSummary(notes) {
  const lines = notes
    .split(/\n+|(?<=[.!?])\s+/)
    .map((l) => l.replace(/^[•*-]\s*/, "").trim())
    .filter(Boolean);
  const key =
    /\b(decision|decided|agreed|approved|next step|action|follow[- ]?up|will|deadline|blocked|due)\b/i;
  const highlights = lines.filter((l) => key.test(l));
  return [...new Set(highlights.length ? highlights : lines)]
    .slice(0, 5)
    .map((l) => "• " + l)
    .join("\n")
    .slice(0, 4000);
}
function bindMeeting(id) {
  const form = $("dialog form"),
    f = form.elements;
  const notice = (text) => {
    $("#error").textContent = text;
  };
  const draft = form.querySelector("[data-act=draftRecap]");
  draft.onclick = () => {
    const text = draftSummary(f.notes.value);
    if (!text) return notice("Add or dictate notes first.");
    if (
      f.recap.value.trim() &&
      f.recap.value !== text &&
      !confirm("Replace the current summary with a draft from your notes?")
    )
      return;
    f.recap.value = text;
    f.recap.focus();
    notice("");
  };
  form.querySelector("[data-act=copyRecap]").onclick = async (e) => {
    const b = e.currentTarget;
    if (!f.recap.value.trim()) return notice("Write or draft a summary first.");
    try {
      await navigator.clipboard.writeText(
        [f.title.value, f.date.value, f.recap.value].join("\n"),
      );
      b.textContent = "Copied";
    } catch {
      f.recap.select();
      notice("Summary selected. Copy it using your device.");
    }
  };
  form.querySelector("[data-act=follow]").onclick = async () => {
    if (!form.reportValidity()) return;
    const item = Object.fromEntries(new FormData(form));
    item.duration = Number(item.duration);
    const notes = item.recap.trim() || item.notes;
    const action = notes
      .split("\n")
      .find((l) => /\b(action|next step|follow[- ]?up|will)\b/i.test(l));
    if (await saveEditor("meetings", id, item)) {
      edit(0, undefined, 0, {
        title: (
          action?.replace(
            /^[•*-]?\s*(action|next step|follow[- ]?up)?\s*:?\s*/i,
            "",
          ) || "Follow up on " + item.title
        ).slice(0, 100),
        notes: (item.title + " · " + item.date + "\n" + notes).slice(0, 4000),
        date: date(1),
        project: item.project,
        tag: "Follow-up",
      });
    }
  };
}
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let listening;
function voiceButton(name) {
  return Recognition
    ? btn(
        "dictate:" + name,
        icon("mic", 16) + (name !== "quickTitle" ? "Dictate" : ""),
        "chip mic",
        "Dictate " + (name === "quickTitle" ? "task" : name),
      )
    : "";
}
function stopVoice() {
  if (!listening) return;
  const { rec, button, html } = listening;
  listening = null;
  button.innerHTML = html;
  button.classList.remove("recording");
  rec.abort();
}
function dictate(button, name) {
  if (listening) {
    stopVoice();
    return;
  }
  if (
    !confirm(
      "Start dictation in English? Your browser may send audio to its speech service. Only dictate information you have permission to share.",
    )
  )
    return;
  const rec = new Recognition(),
    target = button.closest("form").elements[name];
  listening = { rec, button, html: button.innerHTML };
  button.classList.add("recording");
  button.textContent = "Stop";
  const error = () => {
    if (listening?.rec !== rec) return;
    stopVoice();
    const msg =
      "Voice input unavailable. Check microphone access or type instead.";
    if (dialog.open) $("#error").textContent = msg;
    else toast(msg);
  };
  rec.lang = "en-IN";
  rec.onresult = (e) => {
    if (listening?.rec !== rec || !target.isConnected) return;
    const text = e.results[0][0].transcript.trim();
    target.value = (
      target.value.trimEnd() +
      (target.value.trim() ? (name === "notes" ? "\n" : " ") : "") +
      text
    ).slice(0, target.maxLength);
    target.focus();
  };
  rec.onerror = error;
  rec.onend = () => {
    if (listening?.rec === rec) stopVoice();
  };
  try {
    rec.start();
  } catch {
    error();
  }
}
document.querySelector("dialog").addEventListener("close", stopVoice);

function notices() {
  const out = businessNotices();
  for (const m of meetings()) {
    const mins = Math.ceil(
      (new Date(m.date + "T" + m.time) - Date.now()) / 60000,
    );
    if (mins <= 15 && future(m))
      out.push({
        key: m.id + m.date + m.time,
        act: "open:2:" + m.id,
        title: stitch(m.code, projectOf(m.project)?.code, m.title),
        detail: mins > 0 ? "Starts in " + mins + " min" : "In progress",
        glyph: "calendar-clock",
      });
  }
  for (const t of db.tasks) {
    const base = { act: "open:0:" + t.id, title: t.title };
    if (t.status === 2)
      out.push({
        ...base,
        key: t.id + "review" + t.comments.length,
        detail: "Ready for review",
        glyph: "list-checks",
      });
    else if (t.status !== 3 && t.date <= date() && t.owner === db.role)
      out.push({
        ...base,
        key: t.id + t.date + date(),
        detail: t.date === date() ? "Due today" : "Overdue · " + fmt(t.date),
        glyph: "clock",
      });
    const c = t.comments.at(-1);
    if (c && c.role !== db.role)
      out.push({
        ...base,
        key: t.id + c.at,
        detail: names[c.role] + " · " + c.text.slice(0, 80),
        glyph: "message-square",
      });
  }
  return out;
}
function setting(name, value) {
  try {
    const k = "relay:" + db.role + ":" + name;
    if (value !== undefined) localStorage.setItem(k, JSON.stringify(value));
    return JSON.parse(localStorage.getItem(k));
  } catch {
    return null;
  }
}
function bellContent() {
  const seen = new Set(db.seen || []);
  const count = notices().filter((n) => !seen.has(n.key)).length;
  return icon("bell", 20) + (count ? "<b>" + count + "</b>" : "");
}
function showAlerts() {
  const all = notices(),
    seen = new Set(db.seen || []);
  modal(
    "Notifications",
    '<div class="chips">' +
      btn("read", "Mark all read", "chip") +
      (window.Notification
        ? btn(
            "notify",
            setting("notify")
              ? "Disable desktop alerts"
              : "Enable desktop alerts",
            "chip",
          )
        : "") +
      "</div>" +
      (all
        .map((n) =>
          btn(
            n.act,
            icon(n.glyph) +
              '<div class="grow">' +
              esc(n.title) +
              "<p>" +
              esc(n.detail) +
              "</p></div>" +
              (!seen.has(n.key) ? '<span class="unread"></span>' : ""),
            "line",
          ),
        )
        .join("") || "<p>All caught up</p>"),
  );
  const mark = (keys) => {
    db.seen = [...new Set([...seen, ...keys])].slice(-1000);
    api({ action: "seen", item: db.seen }).catch(() =>
      toast("Read state could not sync."),
    );
    $(".bell").innerHTML = bellContent();
    icons();
  };
  dialog
    .querySelectorAll(".line")
    .forEach((el, i) => (el.onclick = () => mark([all[i].key])));
  $("[data-act=read]").onclick = () => {
    mark(all.map((n) => n.key));
    showAlerts();
  };
  const enable = $("[data-act=notify]");
  if (enable)
    enable.onclick = async () => {
      if (setting("notify")) setting("notify", false);
      else {
        try {
          if ((await Notification.requestPermission()) !== "granted")
            throw Error();
          new Notification("Relay alerts enabled", {
            body: "Keep Relay open for reminders.",
          });
          setting(
            "sent",
            all.map((n) => n.key),
          );
          setting("notify", true);
        } catch {
          $("#error").textContent =
            "Desktop alerts unavailable. Check browser permissions or use the bell.";
          return;
        }
      }
      showAlerts();
    };
}
function checkReminders() {
  if (db?.role == null) return;
  const all = notices();
  const bell = $(".bell");
  if (bell) {
    bell.innerHTML = bellContent();
    icons();
  }
  if (
    !setting("notify") ||
    !window.Notification ||
    Notification.permission !== "granted"
  )
    return;
  const sent = new Set(setting("sent") || []);
  const fresh = all.filter((n) => !sent.has(n.key));
  if (!fresh.length) return;
  try {
    new Notification("Relay", {
      tag: "relay-alert",
      body:
        fresh.length === 1
          ? fresh[0].detail.split(" · ")[0] + " · Open Relay"
          : fresh.length + " new notifications",
    });
    setting("sent", [...sent, ...fresh.map((n) => n.key)].slice(-1000));
  } catch {
    setting("notify", false);
  }
}
setInterval(checkReminders, 30000);
