let socialFilter = "all";
let socialAccountId = "";
let socialWindow = 7;

const socialCount = new Intl.NumberFormat("en-IN");
const metricCount = (value) =>
  value == null ? "—" : socialCount.format(value);

function metricLabels(platform) {
  return [
    platform.visibility,
    platform.reach,
    "Engagements",
    platform.audience,
  ];
}

function socialBadge(platform) {
  return '<span class="social-badge">' + icon(platform.icon, 19) + "</span>";
}

function socialTheme(platform) {
  return (
    'style="--channel:' +
    platform.color +
    ";--channel-tint:" +
    platform.tint +
    '"'
  );
}

function reportingStart(snapshot) {
  const start = new Date(snapshot.end + "T00:00:00Z");
  start.setUTCDate(start.getUTCDate() - snapshot.days + 1);
  return start.toISOString().slice(0, 10);
}

function reportingLabel(snapshot) {
  return (
    fmt(reportingStart(snapshot), {
      day: "numeric",
      month: "short",
      year: "numeric",
    }) +
    " – " +
    fmt(snapshot.end, { day: "numeric", month: "short", year: "numeric" })
  );
}

function visibilityTrend(snapshots, platform) {
  const points = snapshots
    .filter((row) => row.metrics.visibility != null)
    .slice(0, 6)
    .reverse();
  if (!points.length)
    return emptyView(
      "Log " + platform.visibility.toLowerCase() + " to see a trend.",
      "chart-no-axes-combined",
    );
  const max = Math.max(1, ...points.map((row) => row.metrics.visibility));
  return (
    '<div class="social-trend" style="--points:' +
    points.length +
    '">' +
    points
      .map((row) => {
        const value = row.metrics.visibility;
        return (
          '<div class="social-bar-group" title="' +
          esc(reportingLabel(row)) +
          '"><div class="social-column"><span class="social-bar" style="--bar-height:' +
          (100 * value) / max +
          '%"></span></div><b>' +
          metricCount(value) +
          "</b><small>" +
          fmt(row.end) +
          "</small></div>"
        );
      })
      .join("") +
    "</div>"
  );
}

function socialDetail(account) {
  const platform = socialPlatforms[account.platform];
  const rows = db.socialSnapshots
    .filter((row) => row.account === account.id)
    .sort((a, b) => b.end.localeCompare(a.end));
  const snapshots = rows.filter((row) => row.days === socialWindow);
  const latest = snapshots[0];
  const previous =
    latest && snapshots.find((row) => row.end < reportingStart(latest));
  const labels = metricLabels(platform);
  const cards = socialMetrics
    .map((key, index) => {
      const value = latest?.metrics[key];
      const prior = previous?.metrics[key];
      const delta = value != null && prior != null ? value - prior : null;
      const note =
        delta == null
          ? "&nbsp;"
          : (delta > 0 ? "+" : "") +
            socialCount.format(delta) +
            " vs prior period";
      return (
        '<div class="social-stat"><span>' +
        labels[index] +
        "</span><strong>" +
        metricCount(value) +
        '</strong><small class="' +
        (delta > 0 ? "social-up" : delta < 0 ? "social-down" : "") +
        '">' +
        note +
        "</small></div>"
      );
    })
    .join("");
  const url = socialPageUrl(account.platform, account.url);
  return (
    '<section class="box social-detail" ' +
    socialTheme(platform) +
    ">" +
    '<div class="between social-section-head"><div class="social-account-title">' +
    socialBadge(platform) +
    "<div><h2>" +
    esc(account.title) +
    "</h2><p>" +
    platform.name +
    " · Manual analytics</p></div></div>" +
    wrap(
      url
        ? '<a class="outline social-link" href="' +
            esc(url) +
            '" target="_blank" rel="noopener noreferrer">Open page ' +
            icon("external-link", 14) +
            "</a>"
        : "",
      act("socialEdit:" + account.id, "Edit page", "pencil"),
      act("socialLog:" + account.id, "Log metrics", "plus", "primary"),
    ) +
    "</div>" +
    '<div class="between social-period"><div><h3>Visibility</h3><p>' +
    (latest ? reportingLabel(latest) : "No metrics for this reporting window") +
    "</p></div>" +
    '<div class="switch" aria-label="Reporting window">' +
    [7, 30]
      .map((days) =>
        btn(
          "socialWindow:" + days,
          days + " days",
          socialWindow === days ? "selected" : "",
        ),
      )
      .join("") +
    "</div></div>" +
    '<div class="social-stats">' +
    cards +
    "</div>" +
    '<div class="social-insights"><div><h3>' +
    platform.visibility +
    " over time</h3><p>Period ending</p>" +
    visibilityTrend(snapshots, platform) +
    "</div>" +
    "<div><h3>Reporting history</h3><p>" +
    socialWindow +
    '-day entries</p><div class="social-history">' +
    (snapshots
      .map((row) =>
        line(
          "socialSnapshot:" + row.id,
          reportingLabel(row),
          platform.visibility + " · " + metricCount(row.metrics.visibility),
          "",
          "calendar-days",
        ),
      )
      .join("") || emptyView("No entries yet", "calendar-days")) +
    "</div></div></div></section>"
  );
}

function socialsPage() {
  const accounts = db.socialAccounts.filter((account) => !account.archived);
  const visible = accounts.filter(
    (account) => socialFilter === "all" || account.platform === socialFilter,
  );
  const selected =
    visible.find((account) => account.id === socialAccountId) || visible[0];
  const filter = (key) => {
    const platform = socialPlatforms[key];
    const count =
      key === "all"
        ? accounts.length
        : accounts.filter((account) => account.platform === key).length;
    return btn(
      "socialFilter:" + key,
      (platform ? socialBadge(platform) : icon("layout-grid", 17)) +
        "<span>" +
        (platform?.name ?? "All platforms") +
        "</span><small>" +
        count +
        "</small>",
      "social-tab" + (key === socialFilter ? " selected" : ""),
    );
  };
  const tiles = visible.map((account) => {
    const platform = socialPlatforms[account.platform];
    const recent = db.socialSnapshots
      .filter((row) => row.account === account.id)
      .sort((a, b) => b.end.localeCompare(a.end))[0];
    const label = recent
      ? "Updated through " + fmt(recent.end)
      : "Awaiting metrics";
    return (
      '<div class="social-tile" ' +
      socialTheme(platform) +
      ">" +
      btn(
        "socialAccount:" + account.id,
        socialBadge(platform) +
          stack(esc(account.title), platform.name + " · " + label) +
          icon("chevron-right", 16),
        "social-select" + (selected?.id === account.id ? " selected" : ""),
      ) +
      "</div>"
    );
  });
  return (
    head(
      "Socials",
      act("socialAdd", "Add page", "plus", "primary"),
      muted("Track account visibility and audience growth."),
    ) +
    '<div class="social-tabs">' +
    ["all", ...Object.keys(socialPlatforms)].map(filter).join("") +
    "</div>" +
    (tiles.length
      ? '<div class="social-accounts">' +
        tiles.join("") +
        "</div>" +
        socialDetail(selected)
      : panel(
          "Social pages",
          emptyView(
            "Add a page to start tracking its visibility.",
            "chart-no-axes-combined",
          ),
        ))
  );
}

function socialEdit(id) {
  const account = db.socialAccounts.find((row) => row.id === id);
  editor(
    account ? "Edit page" : "Add social page",
    (account
      ? muted(socialPlatforms[account.platform].name)
      : choose(
          "Platform",
          "platform",
          Object.entries(socialPlatforms).map(([key, value]) => [
            key,
            value.name,
          ]),
          socialFilter,
        )) +
      input(
        "Page name",
        "title",
        account?.title,
        "text",
        'required maxlength="100"',
      ) +
      input(
        "Public page or profile link",
        "url",
        account?.url,
        "text",
        'required maxlength="300" inputmode="url"',
      ) +
      (account && db.role
        ? act(
            "socialArchive:" + account.id,
            "Archive page",
            "archive",
            "danger",
          )
        : ""),
    "Save page",
    async (item) => {
      if (
        !(await commit({
          action: "save",
          type: "socialAccounts",
          id: account?.id,
          item,
        }))
      )
        return;
      const saved =
        account?.id ||
        db.socialAccounts.find(
          (row) => row.url === socialPageUrl(item.platform, item.url),
        )?.id;
      socialAccountId = saved;
      socialFilter = account?.platform || item.platform;
      render();
    },
  );
}

function socialLog(accountId, snapshotId) {
  const account = db.socialAccounts.find(
    (row) => row.id === accountId && !row.archived,
  );
  if (!account) return;
  const snapshot = db.socialSnapshots.find(
    (row) => row.id === snapshotId && row.account === accountId,
  );
  const platform = socialPlatforms[account.platform];
  const labels = metricLabels(platform);
  editor(
    snapshot ? "Edit metrics" : "Log metrics",
    muted(esc(account.title) + " · " + platform.name) +
      pair(
        choose(
          "Reporting window",
          "days",
          [
            [7, "7 days"],
            [30, "30 days"],
          ],
          snapshot?.days ?? socialWindow,
        ),
        field(
          "Period ending",
          "end",
          snapshot?.end ?? Business.today(),
          "date",
          'max="' + Business.today() + '"',
        ),
      ) +
      muted(
        "Use totals from the selected period. Use the follower or connection count on the final day. Leave unavailable metrics blank.",
      ) +
      socialMetrics
        .map((key, index) =>
          input(
            labels[index],
            key,
            snapshot?.metrics[key],
            "number",
            'min="0" max="999999999999" step="1"',
          ),
        )
        .join("") +
      (snapshot && db.role
        ? act(
            "socialRemove:" + snapshot.id,
            "Delete entry",
            "trash-2",
            "danger",
          )
        : ""),
    "Save metrics",
    async (item) => {
      if (
        await commit({
          action: "save",
          type: "socialSnapshots",
          id: snapshotId,
          item: { ...item, account: accountId },
        })
      ) {
        socialWindow = Number(item.days);
        render();
      }
    },
  );
}

function handleSocialAction(action, id, second) {
  switch (action) {
    case "socialFilter":
      socialFilter = id;
      render();
      return true;
    case "socialAccount":
      socialAccountId = id;
      render();
      return true;
    case "socialWindow":
      socialWindow = Number(id);
      render();
      return true;
    case "socialAdd":
      socialEdit();
      return true;
    case "socialEdit":
      socialEdit(id);
      return true;
    case "socialLog":
      socialLog(id, second);
      return true;
    case "socialSnapshot": {
      const snapshot = db.socialSnapshots.find((row) => row.id === id);
      if (snapshot) socialLog(snapshot.account, snapshot.id);
      return true;
    }
    case "socialArchive":
    case "socialRemove": {
      const isPage = action === "socialArchive";
      if (
        confirm(
          isPage
            ? "Archive this page and keep its reporting history?"
            : "Delete this reporting entry?",
        )
      )
        commit({
          action: isPage ? "archive" : "delete",
          type: isPage ? "socialAccounts" : "socialSnapshots",
          id,
        });
      return true;
    }
    default:
      return false;
  }
}
