const socialPlatforms = {
  instagram: {
    name: "Instagram",
    host: "instagram.com",
    icon: "camera",
    visibility: "Views",
    reach: "Accounts reached",
    audience: "Followers",
    color: "#b62979",
    tint: "#fcebf5",
  },
  facebook: {
    name: "Facebook",
    host: "facebook.com",
    icon: "thumbs-up",
    visibility: "Views",
    reach: "Reach",
    audience: "Followers",
    color: "#1861cc",
    tint: "#eaf2ff",
  },
  linkedin: {
    name: "LinkedIn",
    host: "linkedin.com",
    icon: "briefcase-business",
    visibility: "Impressions",
    reach: "Members reached",
    audience: "Followers / connections",
    color: "#086986",
    tint: "#e6f4fa",
  },
};
const socialMetrics = ["visibility", "reach", "engagements", "followers"];

function socialPageUrl(platform, value) {
  if (
    !Object.hasOwn(socialPlatforms, platform) ||
    typeof value !== "string" ||
    value.length > 300
  )
    return null;
  try {
    const input = value.trim();
    const url = new URL(/^[a-z]+:/i.test(input) ? input : "https://" + input);
    const { host } = socialPlatforms[platform];
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      ![
        host,
        "www." + host,
        ...(platform === "facebook" ? ["m.facebook.com"] : []),
      ].includes(url.hostname)
    )
      return null;
    const path = url.pathname.replace(/\/+$/, "");
    const legacyId = url.searchParams.get("id");
    if (
      platform === "instagram" &&
      (!/^\/[a-z0-9._]+$/i.test(path) ||
        /^\/(explore|reels?|p|accounts|stories|direct)$/i.test(path))
    )
      return null;
    if (
      platform === "linkedin" &&
      !/^\/(company|in|showcase|school)\/[a-z0-9%_-]+$/i.test(path)
    )
      return null;
    if (platform === "facebook") {
      if (path === "/profile.php" && /^\d+$/.test(legacyId || ""))
        return "https://www.facebook.com/profile.php?id=" + legacyId;
      if (/^\/(people|pages)\/[a-z0-9%_.-]+\/\d+$/i.test(path))
        return "https://www.facebook.com" + path;
      if (
        !/^\/[a-z0-9._-]+$/i.test(path) ||
        /^\/(profile\.php|login|share|groups|watch|reels?|events)$/i.test(path)
      )
        return null;
    }
    return "https://www." + host + path;
  } catch {
    return null;
  }
}
if (typeof module !== "undefined")
  module.exports = { socialPlatforms, socialPageUrl, socialMetrics };
