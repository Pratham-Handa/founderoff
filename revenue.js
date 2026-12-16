let productFilter = "",
  week = "",
  pending;
const headers = ["Transaction ID", "Product", "Date", "Amount"];
async function template() {
  const book = new ExcelJS.Workbook(),
    ws = book.addWorksheet("Revenue");
  ws.addRow(headers);
  ws.columns.forEach((col, i) => {
    col.width = [26, 34, 18, 20][i];
    col.numFmt = ["@", "@", "yyyy-mm-dd", "#,##0.00"][i];
  });
  ws.getRow(1).height = 26;
  ws.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF6446D9" },
    };
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));
  a.download = "Relay-revenue.xlsx";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
async function readWorkbook(file) {
  if (
    !file ||
    file.size > 4 * 1024 * 1024 ||
    !file.name.toLowerCase().endsWith(".xlsx")
  )
    throw Error("Choose an .xlsx up to 4 MB.");
  const book = new ExcelJS.Workbook();
  try {
    await book.xlsx.load(await file.arrayBuffer());
  } catch {
    throw Error("Cannot read this workbook. Save as an unencrypted .xlsx.");
  }
  if (!book.worksheets.length) throw Error("No worksheets found.");
  return book;
}
const paidHeaders = [
  "Registration ID",
  "Date",
  "Status",
  "Base Amount",
  "Discount",
  "Net Amount Received",
];
function identifySheet(ws) {
  for (let n = 1; n <= Math.min(20, ws.rowCount); n++) {
    const values = ws
      .getRow(n)
      .values.map((v) => String(v).trim().toLowerCase());
    for (const [format, labels] of [
      ["paid", paidHeaders],
      [
        "paid",
        [
          "Order ID",
          "Order Date",
          ...paidHeaders.slice(2),
          "Razorpay Payment ID",
        ],
      ],
      ["template", headers],
    ]) {
      const cols = labels.map((label) => values.indexOf(label.toLowerCase()));
      if (cols.some((i) => i < 1 || values.lastIndexOf(values[i]) !== i))
        continue;
      if (format === "template" && values.filter(Boolean).length !== 4)
        continue;
      return { format, cols, header: n };
    }
  }
  return null;
}
function readRows(ws, { format, cols, header }, product) {
  const rows = [];
  if (ws.rowCount - header > 5001)
    throw Error("Use up to 5,000 transactions per upload.");
  ws.eachRow((row, n) => {
    if (n <= header) return;
    const values = cols.map((c) => row.getCell(c).value);
    const paid = format === "paid";
    const [ref] = values;
    const d = values[paid ? 1 : 2];
    const fail = (msg) => {
      throw Error("Row " + n + " · " + msg);
    };
    if (paid) {
      const status = String(values[2] ?? "")
        .trim()
        .toUpperCase();
      if (!status) {
        if (
          (!ref || /^grand total$|^total$/i.test(row.getCell(1).text.trim())) &&
          !d &&
          row.getCell(cols[5]).formula?.toUpperCase().startsWith("SUM(")
        )
          return;
        fail("Missing payment status.");
      }
      if (cols.length === 7 && status === "CONFIRMED / INVOICE SENT") {
        if (!/^pay_\w+$/.test(String(values[6] ?? "").trim()))
          fail(
            "Confirmed order has no valid payment ID. Check the sales register.",
          );
      } else if (status !== "PAID") return;
    }
    if (typeof ref === "number" && !Number.isSafeInteger(ref))
      fail("Store IDs as text.");
    if (typeof ref !== "string" && typeof ref !== "number")
      fail("Missing or invalid ID.");
    if (!(d instanceof Date) && typeof d !== "string")
      fail("Use an Excel date or YYYY-MM-DD.");
    const item = {
      sourceRow: n,
      ref: String(ref),
      date: d instanceof Date ? d.toISOString().slice(0, 10) : d,
    };
    if (paid) {
      const net = row.getCell(cols[5]);
      if (net.formula) {
        const expression =
          row.getCell(cols[3]).address + "-" + row.getCell(cols[4]).address;
        if (net.formula.replace(/[\s$]/g, "").toUpperCase() !== expression)
          fail("Unsupported net formula. Expected base minus discount.");
      } else item.net = net.value;
      if (
        ![values[3], values[4]].every((v) =>
          ["string", "number"].includes(typeof v),
        )
      )
        fail("Use plain base and discount amounts.");
      Object.assign(item, {
        title: product,
        status: "PAID",
        base: values[3],
        discount: values[4],
      });
    } else {
      if (
        typeof values[1] !== "string" ||
        !["number", "string"].includes(typeof values[3])
      )
        fail("Use plain product and amount values.");
      Object.assign(item, { title: values[1], amount: values[3] });
    }
    rows.push(item);
  });
  if (!rows.length)
    throw Error("No eligible transactions found on this worksheet.");
  return rows;
}
function upload() {
  pending = null;
  let book,
    formats = [],
    selection = 0;
  modal(
    "Import revenue",
    '<form><label>Excel workbook<input type="file" accept=".xlsx" required name="file"></label>' +
      '<label hidden id="tabs">Worksheet<select name="sheet"></select></label>' +
      '<label hidden id="assign">Product<select name="product"><option value="">Choose product</option>' +
      db.products
        .map(
          (p) =>
            '<option value="' +
            p.id +
            '" ' +
            (p.id === productFilter ? "selected" : "") +
            ">" +
            esc(p.title) +
            "</option>",
        )
        .join("") +
      "</select></label>" +
      '<div class="pair"><label>Report<select name="period"><option>Weekly</option><option>Monthly</option><option>Cumulative</option></select></label><label><span id="startLabel">Week starting</span><input type="date" required name="start" value="' +
      (week || date(-6)) +
      '"></label></div>' +
      '<p id="sheetInfo">Choose a workbook to see its worksheets.</p>' +
      btn(
        "template",
        icon("download", 16) + "Blank Excel template",
        "outline",
      ) +
      save("Preview import") +
      "</form>",
    async (v) => {
      const chosen = selection;
      try {
        submit.disabled = true;
        const ws = book.worksheets[v.sheet];
        const info = formats[v.sheet];
        const batch = {
          period: v.period,
          start: v.start + (v.period === "Weekly" ? "" : "-01"),
          format: info.format,
          rows: readRows(
            ws,
            info,
            db.products.find((p) => p.id === v.product)?.title,
          ),
        };
        const { items, skipped } = await api({
          action: "preview",
          item: batch,
        });
        if (!form.isConnected || !dialog.open || selection !== chosen) return;
        pending = batch;
        const months = [
          ...new Set(items.map((r) => r.date.slice(0, 7))),
        ].sort();
        modal(
          "Review import",
          "<p>" +
            esc(ws.name) +
            " · " +
            items.length +
            " new · " +
            skipped +
            " duplicates skipped</p>" +
            report(items) +
            months
              .map(
                (m) =>
                  '<div class="between monthTotal">' +
                  fmt(m + "-01", { month: "short", year: "numeric" }) +
                  "<b>" +
                  money(sum(items.filter((r) => r.date.startsWith(m)))) +
                  "</b></div>",
              )
              .join("") +
            (items.length
              ? btn(
                  "confirmImport",
                  "Import " + items.length + " transactions",
                  "primary",
                )
              : "<p>Nothing new to import.</p>") +
            '<button type="button" class="outline" id="backToSheets">Back</button>',
        );
        $("#backToSheets").onclick = () => {
          pending = null;
          modal("Import revenue", "");
          $("#error").before(form);
          dialog.scrollTop = 0;
        };
      } catch (e) {
        if (form.isConnected && chosen === selection)
          $("#error").textContent = e.message;
      } finally {
        if (chosen === selection) submit.disabled = false;
      }
    },
  );
  const form = $("dialog form"),
    fields = form.elements,
    submit = form.querySelector(".primary"),
    tabs = fields.sheet,
    info = $("#sheetInfo");
  submit.disabled = true;
  function periodChanged() {
    const weekly = fields.period.value === "Weekly",
      all = fields.period.value === "Cumulative",
      el = fields.start;
    $("#startLabel").textContent = weekly
      ? "Week starting"
      : all
        ? "Through month"
        : "Report month";
    if (weekly !== (el.type === "date")) {
      el.type = weekly ? "date" : "month";
      el.value = weekly ? week || date(-6) : month || date().slice(0, 7);
    }
  }
  function showSheet() {
    const spec = formats[tabs.value],
      paid = spec?.format === "paid";
    $("#error").textContent = "";
    $("#assign").hidden = !paid;
    fields.product.required = paid;
    fields.product.disabled = !paid;
    submit.disabled = !spec;
    const supported = book.worksheets
      .filter((_, i) => formats[i])
      .map((w) => w.name);
    info.textContent = !spec
      ? supported.length
        ? "Choose a transaction sheet instead. Available: " +
          supported.join(", ") +
          "."
        : "No compatible sheet found. Use the blank template or a paid sales register."
      : paid
        ? "Paid rows only · Base minus discount · 5% commission. Cumulative includes earlier months."
        : "Template detected. Only this worksheet will be imported.";
    if (paid) {
      fields.period.value = "Cumulative";
      periodChanged();
      const ws = book.worksheets[tabs.value];
      const dates = [];
      ws.eachRow((r, n) => {
        if (n > spec.header) {
          const d = r.getCell(spec.cols[1]).value;
          if (d instanceof Date) dates.push(d.toISOString().slice(0, 7));
        }
      });
      const cutoff = ws
        .getCell("A1")
        .text.match(/\bTILL\s+\d{1,2}\s+([A-Z]+)\s+(\d{4})\b/i);
      const m =
        cutoff &&
        "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC"
          .split(" ")
          .indexOf(cutoff[1].slice(0, 3).toUpperCase()) + 1;
      fields.start.value = m
        ? cutoff[2] + "-" + String(m).padStart(2, "0")
        : month || dates.sort().pop() || date().slice(0, 7);
    }
  }
  fields.period.onchange = periodChanged;
  tabs.onchange = showSheet;
  form.addEventListener("change", () => {
    selection++;
    submit.disabled = !formats[tabs.value];
  });
  fields.file.onchange = async () => {
    const file = fields.file.files[0];
    book = null;
    formats = [];
    tabs.replaceChildren();
    $("#tabs").hidden = $("#assign").hidden = true;
    fields.product.disabled = true;
    $("#error").textContent = "";
    submit.disabled = true;
    info.textContent = file
      ? "Reading worksheets…"
      : "Choose a workbook to see its worksheets.";
    if (!file) return;
    try {
      const loaded = await readWorkbook(file);
      if (!form.isConnected || fields.file.files[0] !== file) return;
      book = loaded;
      formats = book.worksheets.map(identifySheet);
      book.worksheets.forEach((ws, i) =>
        tabs.add(
          new Option(
            ws.name +
              (ws.state === "hidden" || ws.state === "veryHidden"
                ? " (hidden)"
                : ""),
            String(i),
          ),
        ),
      );
      const preferred = formats.findIndex((f) => f?.format === "paid");
      tabs.selectedIndex =
        preferred >= 0 ? preferred : Math.max(0, formats.findIndex(Boolean));
      $("#tabs").hidden = false;
      showSheet();
    } catch (e) {
      if (form.isConnected && fields.file.files[0] === file) {
        info.textContent = "";
        $("#error").textContent = e.message;
      }
    }
  };
}
function productModal(thenUpload = false) {
  modal(
    thenUpload ? "Add a product before importing" : "Add product",
    "<form>" +
      field("Product name", "title", "", "text", 'maxlength="100"') +
      pickVertical("") +
      save("Add product") +
      "</form>",
    async (item) => {
      if (await commit({ action: "save", type: "products", item })) {
        productFilter = "";
        render();
        if (thenUpload) upload();
      }
    },
  );
}
function revenue() {
  const product = db.products.find((p) => p.id === productFilter);
  const rows = calc.receipts
    .filter(
      (r) =>
        (revScope === "all" || r.vertical === revScope) &&
        (!product || r.title === product.title) &&
        r.date.startsWith(month) &&
        (!week ||
          (r.date >= week &&
            Date.parse(r.date) < Date.parse(week) + 604800000)),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const options = db.products
    .map(
      (p) =>
        '<option value="' +
        p.id +
        '" ' +
        (product === p ? "selected" : "") +
        ">" +
        esc(p.title) +
        "</option>",
    )
    .join("");
  return (
    '<div class="revFilters"><select id="revScope" aria-label="Revenue vertical">' +
    opts(
      [
        ["all", "All verticals"],
        ["", "Unassigned"],
        ...V.map((v) => [v.id, v.title]),
      ],
      revScope,
    ) +
    '</select><select id="product" aria-label="Product"><option value="">All products</option>' +
    options +
    '</select><div class="switch">' +
    ["All time", "Weekly", "Monthly"]
      .map((v, i) =>
        btn(
          "period:" + i,
          v,
          i === (week ? 1 : month ? 2 : 0) ? "selected" : "",
        ),
      )
      .join("") +
    "</div>" +
    (week
      ? '<label>Week starting <input id="week" type="date" value="' +
        week +
        '"></label>'
      : month
        ? '<input aria-label="Report month" id="month" type="month" value="' +
          month +
          '">'
        : "") +
    (db.products.length
      ? btn("new:1", icon("plus", 16) + "Manual entry", "outline")
      : "") +
    '</div><div class="split"><section class="panel">' +
    report(
      rows,
      product
        ? [product]
        : db.products.filter(
            (p) => revScope === "all" || (p.vertical || "") === revScope,
          ),
    ) +
    (product
      ? btn("mapProduct:" + product.id, "Assign vertical", "chip")
      : "") +
    (!db.products.length
      ? "<p>Add your first product to start tracking revenue.</p>"
      : "") +
    (product && db.role && !db.revenue.some((r) => r.title === product.title)
      ? btn("removeProduct:" + product.id, "Delete product", "danger")
      : "") +
    '</section><section class="panel"><div class="between"><h3>Transactions</h3>' +
    btn("template", icon("download", 16) + "Template", "bareText") +
    "</div>" +
    (rows
      .map((r) =>
        btn(
          "receipt:" + r.id,
          '<div class="grow">' +
            esc(r.title) +
            "<p>" +
            fmt(r.date, { month: "short", day: "numeric", year: "numeric" }) +
            " · " +
            (r.period || "Manual") +
            "</p></div>" +
            money(r.amount) +
            icon("chevron-right", 16),
          "line",
        ),
      )
      .join("") ||
      '<div class="blank">' +
        icon("file-spreadsheet", 34) +
        "<p>No transactions for this period</p></div>") +
    "</section></div>"
  );
}
