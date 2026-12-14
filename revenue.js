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
async function readRows(file) {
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
  const ws = book.worksheets[0];
  if (book.worksheets.length !== 1 || !ws)
    throw Error("Use a single worksheet.");
  if (ws.rowCount > 5001)
    throw Error("Use up to 5,000 transactions per upload.");
  const names = ws.getRow(1).values.map((v) => String(v).trim().toLowerCase());
  const columns = headers.map((h) => names.indexOf(h.toLowerCase()));
  if (columns.includes(-1) || names.filter(Boolean).length !== 4)
    throw Error("Use exactly the four template headings in row 1.");
  const rows = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    if (n !== rows.length + 2)
      throw Error("Remove blank rows before row " + n + ".");
    const [ref, title, d, amount] = columns.map((c) => row.getCell(c).value);
    if (
      [ref, title, amount].some((v) => v !== null && typeof v === "object") ||
      (typeof d === "object" && !(d instanceof Date))
    )
      throw Error(
        "Row " + n + " · Use plain values and dates. Paste formulas as values.",
      );
    if (typeof ref === "number" && !Number.isSafeInteger(ref))
      throw Error("Row " + n + " · Store transaction IDs as text.");
    rows.push({
      ref: String(ref ?? ""),
      title,
      date: d instanceof Date ? d.toISOString().slice(0, 10) : d,
      amount,
    });
  });
  return rows;
}
function upload() {
  pending = null;
  modal(
    "Import revenue",
    '<form><div class="pair"><label>Report<select name="period"><option>Weekly</option><option>Monthly</option></select></label><label><span id="startLabel">Week starting</span><input type="date" required name="start" value="' +
      (week || date(-6)) +
      '"></label></div><label>Excel workbook<input type="file" accept=".xlsx" required name="file"></label><p>One transaction per row. Use the same ID across reports. Dates must fall within the selected period.</p>' +
      btn(
        "template",
        icon("download", 16) + "Blank Excel template",
        "outline",
      ) +
      save("Preview import") +
      "</form>",
    async (v) => {
      const form = $("dialog form");
      try {
        form.querySelector(".primary").disabled = true;
        const batch = {
          period: v.period,
          start: v.start + (v.period === "Monthly" ? "-01" : ""),
          rows: await readRows(v.file),
        };
        const { items, skipped, total } = await api({
          action: "preview",
          item: batch,
        });
        if (!form.isConnected || !dialog.open) return;
        pending = batch;
        modal(
          "Review import",
          "<p>" +
            items.length +
            " new · " +
            skipped +
            " duplicates skipped</p>" +
            report(items) +
            (items.length
              ? btn(
                  "confirmImport",
                  "Import " + items.length + " transactions",
                  "primary",
                )
              : "<p>Nothing new to import.</p>") +
            btn("upload", "Back", "outline"),
        );
      } catch (e) {
        if (form.isConnected) $("#error").textContent = e.message;
      } finally {
        form.querySelector(".primary").disabled = false;
      }
    },
  );
  $("[name=period]").onchange = (e) => {
    const monthly = e.target.value === "Monthly",
      el = $("[name=start]");
    $("#startLabel").textContent = monthly ? "Report month" : "Week starting";
    el.type = monthly ? "month" : "date";
    el.value = monthly ? month || date().slice(0, 7) : week || date(-6);
  };
}
function productModal() {
  modal(
    "Add product",
    "<form>" +
      field("Product name", "title", "", "text", 'maxlength="100"') +
      save("Add product") +
      "</form>",
    async (item) => {
      if (await commit({ action: "save", type: "products", item })) {
        productFilter = "";
        render();
      }
    },
  );
}
function revenue() {
  const product = db.products.find((p) => p.id === productFilter);
  const rows = db.revenue
    .filter(
      (r) =>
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
    '<div class="revFilters"><select id="product" aria-label="Product"><option value="">All products</option>' +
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
    report(rows, product ? [product] : db.products) +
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
          (r.ref ? "detail:" : "open:1:") + r.id,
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
