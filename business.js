// Shared by the dashboard and the authenticated reporting API. Monetary units are paise.
const Business = (() => {
  const verticals = [
    ["TBS", "Trade Bureau Services", "#387af0", "landmark"],
    ["CYB", "Cybersecurity", "#e25d68", "shield-check"],
    ["AIT", "AI / IT", "#7954ed", "cpu"],
    ["BIZ", "Business Intelligence", "#0d9f93", "chart-column"],
    ["HR", "HR", "#e89d27", "users"],
  ].map(([id, title, color, glyph]) => ({ id, title, color, glyph }));
  const stages = [
    "Lead",
    "Initial discussion",
    "Requirement confirmed",
    "Proposal submitted",
    "Negotiation",
    "Won",
    "On hold",
    "Lost",
  ];
  const add = (rows, key = "paise") => rows.reduce((n, r) => n + r[key], 0);
  const open = (p) => !p.archived && stages.indexOf(p.stage) < 5;
  const shortDate = (d) =>
    d.toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
  const today = (n = 0) => shortDate(new Date(Date.now() + n * 86400000));
  const confidential = (s) =>
    /[^\s@]+@[^\s@]+\.[a-z]+|(?:^|[^\w-])(?:\+?\d[ ().-]*){10,15}(?!\w)/i.test(
      s || "",
    );
  function ledger(db, day = today()) {
    const byProject = new Map(db.projects.map((p) => [p.id, p])),
      products = new Map(db.products.map((p) => [p.id, p]));
    const applied = new Map(),
      used = new Map();
    for (const a of db.allocations)
      if (!a.void) {
        applied.set(a.invoice, (applied.get(a.invoice) || 0) + a.paise);
        used.set(a.receipt, (used.get(a.receipt) || 0) + a.paise);
      }
    const invoices = db.invoices.map((r) => {
      const paid = applied.get(r.id) || 0,
        balance = r.state === "Issued" ? r.paise - paid : 0;
      return {
        ...r,
        paid,
        balance,
        overdue: balance > 0 && r.due < day,
        status:
          r.state !== "Issued"
            ? r.state
            : !balance
              ? "Paid"
              : paid
                ? "Partially paid"
                : "Issued",
        vertical: byProject.get(r.project)?.vertical,
      };
    });
    const receipts = db.revenue
      .filter((r) => !r.void)
      .map((r) => ({
        ...r,
        available: r.paise - (used.get(r.id) || 0),
        vertical:
          byProject.get(r.project)?.vertical ||
          products.get(r.product)?.vertical ||
          "",
      }));
    function numbers(projects, inv, rev) {
      const won = projects.filter((p) => p.stage === "Won");
      const issued = inv.filter((r) => r.state === "Issued");
      const billed = add(issued),
        confirmed = add(won, "agreed");
      return {
        billed,
        confirmed,
        collected: add(rev),
        outstanding: add(issued, "balance"),
        overdue: add(
          issued.filter((r) => r.overdue),
          "balance",
        ),
        pipeline: add(projects.filter(open), "estimate"),
        unbilled: won.reduce(
          (n, p) =>
            n +
            Math.max(
              0,
              p.agreed - add(issued.filter((i) => i.project === p.id)),
            ),
          0,
        ),
      };
    }
    function project(p) {
      const inv = invoices.filter((i) => i.project === p.id),
        rev = receipts.filter((i) => i.project === p.id);
      const totals = numbers([p], inv, rev),
        ms = db.milestones
          .filter((m) => m.project === p.id)
          .sort((a, b) => a.position - b.position),
        delivery = ms.length
          ? add(
              ms.filter((m) => m.done),
              "weight",
            )
          : null;
      const risks = [],
        attention = [];
      if (totals.overdue) risks.push("Overdue payment");
      if (p.blocker) risks.push("Open blocker");
      if (ms.some((m) => m.due && m.due < day && !m.done))
        risks.push("Missed milestone");
      if (p.deliveryDate && p.deliveryDate < day && !p.accepted)
        risks.push("Delivery overdue");
      if (p.next && p.due <= day)
        risks.push(p.due < day ? "Follow-up overdue" : "Follow-up today");
      if (p.next && p.due > day && p.due <= today(3))
        attention.push("Follow-up approaching");
      if (open(p) && shortDate(new Date(p.updated)) <= today(-7))
        attention.push("Inactive for 7 days");
      if (open(p) && p.closeDate && p.closeDate < day)
        attention.push("Closing date passed");
      const payment = p.agreed
        ? Math.round((totals.collected * 100) / p.agreed)
        : null;
      const health = p.archived
        ? "Archived"
        : p.stage === "Lost"
          ? "Lost"
          : risks.length
            ? "At risk"
            : p.stage === "On hold"
              ? "On hold"
              : p.accepted &&
                  p.stage === "Won" &&
                  !totals.outstanding &&
                  totals.collected >= p.agreed
                ? "Completed"
                : attention.length
                  ? "Attention"
                  : "On track";
      return {
        ...totals,
        inv,
        rev,
        ms,
        delivery,
        payment,
        health,
        reasons: [...risks, ...attention],
      };
    }
    return { invoices, receipts, numbers, project };
  }
  return { verticals, stages, ledger, open, add, today, confidential };
})();
if (typeof module !== "undefined") module.exports = Business;
