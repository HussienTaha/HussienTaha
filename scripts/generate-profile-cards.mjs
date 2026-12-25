// Generates the GitHub profile summary cards in this repository from the
// public GitHub API. Run by .github/workflows/profile-summary-cards.yml;
// the generated SVGs are committed to profile-summary-card-output/tokyonight/.
import { mkdir, writeFile } from "node:fs/promises";

const username = process.env.USERNAME || "HussienTaha";
const token = process.env.GITHUB_TOKEN || "";
const outDir = "profile-summary-card-output/tokyonight";

const C = {
  bg: "#1a1b27",
  border: "#2f354d",
  title: "#7aa2f7",
  text: "#c0caf5",
  muted: "#565f89",
  green: "#9ece6a",
  purple: "#bb9af7",
  yellow: "#e0af68",
  red: "#f7768e",
  cyan: "#7dcfff",
};
const LANG_COLORS = {
  JavaScript: "#f1e05a",
  TypeScript: "#3178c6",
  HTML: "#e34c26",
  CSS: "#563d7c",
  Python: "#3572a5",
  Java: "#b07219",
  "C#": "#178600",
  Shell: "#89e051",
};
const PALETTE = [C.yellow, C.cyan, C.red, C.green, C.purple, "#ff9e64"];

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function api(path) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "profile-summary-cards",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) throw new Error(`GitHub API ${path} failed: ${res.status}`);
  return res.json();
}

const searchTotal = async (q) =>
  (await api(`/search/issues?q=${encodeURIComponent(q)}&per_page=1`)).total_count;

function card(width, height, title, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="10" fill="${C.bg}" stroke="${C.border}"/>
  <text x="24" y="38" font-family="Segoe UI, Ubuntu, sans-serif" font-size="19" font-weight="600" fill="${C.title}">${esc(title)}</text>
  ${body}
</svg>
`;
}

function rows(items, x, y, valueX) {
  return items
    .map(
      ([label, value], i) => `
  <text x="${x}" y="${y + i * 30}" font-family="Segoe UI, Ubuntu, sans-serif" font-size="15" fill="${C.text}">${esc(label)}</text>
  <text x="${valueX}" y="${y + i * 30}" text-anchor="end" font-family="Segoe UI, Ubuntu, sans-serif" font-size="15" font-weight="600" fill="${C.green}">${esc(value)}</text>`
    )
    .join("");
}

async function main() {
  const user = await api(`/users/${username}`);

  const repos = [];
  for (let page = 1; ; page++) {
    const batch = await api(
      `/users/${username}/repos?type=owner&per_page=100&page=${page}`
    );
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  const own = repos.filter((r) => !r.private && !r.fork);
  const stars = own.reduce((sum, r) => sum + r.stargazers_count, 0);

  const langCounts = new Map();
  for (const r of own) {
    if (r.language) langCounts.set(r.language, (langCounts.get(r.language) || 0) + 1);
  }
  const languages = [...langCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5);
  const langTotal = languages.reduce((sum, [, n]) => sum + n, 0) || 1;

  const prSearch = await api(
    `/search/issues?q=${encodeURIComponent(`author:${username} type:pr`)}&per_page=100`
  );
  const contributedTo = new Set(prSearch.items.map((i) => i.repository_url)).size;
  const [issues, commits] = await Promise.all([
    searchTotal(`author:${username} type:issue`),
    api(`/search/commits?q=${encodeURIComponent(`author:${username}`)}&per_page=1`).then(
      (r) => r.total_count
    ),
  ]);

  const profileCard = card(
    520,
    220,
    `${username} — GitHub Profile`,
    rows(
      [
        ["Public repositories", user.public_repos],
        ["Followers", user.followers],
        ["Following", user.following],
        ["Joined GitHub", user.created_at.slice(0, 4)],
      ],
      24,
      82,
      496
    )
  );

  const R = 68;
  const CIRC = 2 * Math.PI * R;
  let offset = 0;
  const segments = languages
    .map(([lang, n], i) => {
      const len = (n / langTotal) * CIRC;
      const seg = `<circle cx="110" cy="128" r="${R}" fill="none" stroke="${LANG_COLORS[lang] || PALETTE[i % PALETTE.length]}" stroke-width="26" stroke-dasharray="${len.toFixed(2)} ${(CIRC - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 110 128)"/>`;
      offset += len;
      return seg;
    })
    .join("\n  ");
  const legend = languages
    .map(([lang, n], i) => {
      const y = 82 + i * 30;
      const pct = ((n / langTotal) * 100).toFixed(1);
      return `<rect x="218" y="${y - 12}" width="13" height="13" rx="3" fill="${LANG_COLORS[lang] || PALETTE[i % PALETTE.length]}"/>
  <text x="240" y="${y}" font-family="Segoe UI, Ubuntu, sans-serif" font-size="15" fill="${C.text}">${esc(lang)}</text>
  <text x="496" y="${y}" text-anchor="end" font-family="Segoe UI, Ubuntu, sans-serif" font-size="15" fill="${C.muted}">${pct}%</text>`;
    })
    .join("\n  ");
  const languagesCard = card(
    520,
    220,
    "Top Languages by Repo",
    `<circle cx="110" cy="128" r="${R}" fill="none" stroke="${C.border}" stroke-width="26"/>
  ${segments}
  ${legend}`
  );

  const statsCard = card(
    520,
    220,
    "Stats",
    rows(
      [
        ["Total Stars", stars],
        ["Total Commits", commits],
        ["Total PRs", prSearch.total_count],
        ["Total Issues", issues],
        ["Contributed to", contributedTo],
      ],
      24,
      76,
      496
    )
  );

  await mkdir(outDir, { recursive: true });
  await writeFile(`${outDir}/0-profile-details.svg`, profileCard);
  await writeFile(`${outDir}/1-repos-per-language.svg`, languagesCard);
  await writeFile(`${outDir}/2-stats.svg`, statsCard);
  console.log(
    `Cards updated for ${username}: ${prSearch.total_count} PRs, ${commits} commits, ${stars} stars.`
  );
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
