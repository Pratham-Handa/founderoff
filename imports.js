function validDate(d) {
  return (
    typeof d === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(d) &&
    Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().startsWith(d)
  );
}
const norm = (s) => s.trim().toLowerCase();
function parseBatch(db, { rows, period, start, format }) {
  if (
    !["Weekly", "Monthly", "Cumulative"].includes(period) ||
    !validDate(start) ||
    !Array.isArray(rows) ||
    !rows.length ||
    rows.length > 5000
  )
    throw Error("Choose a period and provide 1–5,000 rows.");
  const end = new Date(start);
  if (period === "Weekly") end.setUTCDate(end.getUTCDate() + 7);
  else {
    if (!start.endsWith("-01")) throw Error("Use a calendar month.");
    end.setUTCMonth(end.getUTCMonth() + 1);
  }
  const seen = new Map(),
    items = [];
  const key = (r) => JSON.stringify([r.title, r.ref]);
  for (const r of db.revenue) if (r.ref) seen.set(key(r), r);
  let skipped = 0,
    paise = 0;
  for (const [index, row] of rows.entries()) {
    const fail = (msg) => {
      throw Error(
        "Row " +
          (Number.isInteger(row?.sourceRow) ? row.sourceRow : index + 2) +
          " · " +
          msg,
      );
    };
    if (
      !row ||
      !validDate(row.date) ||
      (period !== "Cumulative" && row.date < start) ||
      new Date(row.date) >= end
    )
      fail("Date outside this period or invalid.");
    const title =
      typeof row.title === "string" &&
      db.products.find((p) => norm(p.title) === norm(row.title))?.title;
    if (!title) fail("Add the product first or check its name.");
    if (typeof row.ref !== "string" || !row.ref.trim() || row.ref.length > 100)
      fail("Enter a transaction ID.");
    const validMoney = (v) =>
      ["number", "string"].includes(typeof v) &&
      /^\d{1,10}(\.\d{1,2})?$/.test(String(v));
    const paid = format === "paid";
    let amount = row.amount;
    if (paid) {
      if (
        row.status !== "PAID" ||
        !validMoney(row.base) ||
        !validMoney(row.discount)
      )
        fail("Check paid status, base amount and discount.");
      amount =
        (Math.round(row.base * 100) - Math.round(row.discount * 100)) / 100;
      if (
        row.net !== undefined &&
        (!validMoney(row.net) || Number(row.net) !== amount)
      )
        fail("Net amount differs from base minus discount.");
    }
    if (!validMoney(amount))
      fail("Use a nonnegative INR amount with up to two decimals.");
    const r = {
      title,
      date: row.date,
      ref: row.ref.trim(),
      amount: Number(amount),
      ...(paid ? { commissionRate: 0.05 } : {}),
      period,
      notes: "",
    };
    const old = seen.get(key(r));
    if (old) {
      if (old.date !== r.date || old.amount !== r.amount)
        fail("Transaction " + r.ref + " has a conflicting date or amount.");
      skipped++;
      continue;
    }
    seen.set(key(r), r);
    items.push(r);
    paise += Math.round(100 * r.amount);
    if (!Number.isSafeInteger(paise)) fail("Batch total too large.");
  }
  return { items, skipped, total: paise / 100 };
}
module.exports = { parseBatch, norm };
