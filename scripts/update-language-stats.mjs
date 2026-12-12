const username = process.env.GITHUB_USERNAME || "anyelo888ra-ux";
const token = process.env.PROFILE_STATS_TOKEN;

if (!token) {
  throw new Error("Missing GitHub token. Add a fine-grained token as PROFILE_STATS_TOKEN in Settings > Secrets and variables > Actions. It must have access to your repositories and Metadata read permission.");
}

const headers = {
  Accept: "application/vnd.github+json",
  Authorization: `Bearer ${token}`,
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "profile-language-analytics"
};

async function github(path) {
  const response = await fetch(`https://api.github.com${path}`, { headers });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`GitHub API ${response.status} for ${path}: ${body.slice(0, 400)}`);
  }
  return response.json();
}

async function getAllOwnedRepos() {
  const repos = [];
  for (let page = 1; ; page++) {
    const batch = await github(`/user/repos?visibility=all&affiliation=owner&per_page=100&page=${page}&sort=full_name`);
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  return repos.filter(repo => repo.owner?.login?.toLowerCase() === username.toLowerCase() && !repo.fork);
}

const repos = await getAllOwnedRepos();
const totals = new Map();
const repoCounts = new Map();
let scanned = 0;

for (const repo of repos) {
  const languages = await github(`/repos/${username}/${repo.name}/languages`);
  scanned++;
  for (const [language, bytes] of Object.entries(languages)) {
    totals.set(language, (totals.get(language) || 0) + bytes);
    repoCounts.set(language, (repoCounts.get(language) || 0) + 1);
  }
}

const totalBytes = [...totals.values()].reduce((sum, value) => sum + value, 0);
const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]);
const fmt = n => n.toLocaleString("en-US");
const rows = sorted.map(([language, bytes]) => {
  const pct = totalBytes ? (bytes / totalBytes * 100) : 0;
  const bar = "█".repeat(Math.max(1, Math.round(pct / 2)));
  return `| ${language} | ${pct.toFixed(2)}% | ${bar} | ${repoCounts.get(language)} | ${fmt(bytes)} |`;
});

const generated = [
  `**Repositories analyzed:** ${scanned} owned repositories (forks excluded) · **Languages detected:** ${sorted.length} · **Total source bytes:** ${fmt(totalBytes)}`,
  "",
  "| Language | Share | Distribution | Repositories | Bytes |",
  "|---|---:|:---|---:|---:|",
  ...(rows.length ? rows : ["| No language data yet | — | — | 0 | 0 |"]),
  "",
  `<sub>Generated automatically on ${new Date().toISOString().slice(0, 10)} using GitHub's repository languages API. Percentages are based on reported source bytes, not lines of code.</sub>`
].join("\n");

const fs = await import("node:fs/promises");
const readmePath = "README.md";
let readme = await fs.readFile(readmePath, "utf8");
const start = "<!-- LANGUAGE_STATS_START -->";
const end = "<!-- LANGUAGE_STATS_END -->";
const startAt = readme.indexOf(start);
const endAt = readme.indexOf(end);
if (startAt < 0 || endAt < 0 || endAt < startAt) {
  throw new Error("README language-statistics markers are missing or misplaced.");
}
readme = readme.slice(0, startAt + start.length) + "\n" + generated + "\n" + readme.slice(endAt);
await fs.writeFile(readmePath, readme);
console.log(`Updated language analytics for ${scanned} owned non-fork repositories.`);
