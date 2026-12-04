const repository = "https://api.github.com/repos/eitu-jerry/HOLOCA";
const workflow = repository + "/actions/workflows/pages.yml";
const refreshIntervalMs = 20 * 60 * 1000;

async function github(url, token, body) {
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "holoca-refresh-worker",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    throw new Error(`GitHub ${body ? "dispatch" : "lookup"} returned HTTP ${response.status}`);
  }
  return response;
}

export default {
  async scheduled(controller, env) {
    if (!env.GITHUB_TOKEN) {
      throw new Error("Missing Cloudflare secret GITHUB_TOKEN");
    }

    const cutoff = new Date(controller.scheduledTime - refreshIntervalMs);
    const params = new URLSearchParams({
      branch: "main",
      per_page: "20",
      created: `>=${new Date(cutoff.getTime() - refreshIntervalMs).toISOString()}`,
    });
    const response = await github(`${workflow}/runs?${params}`, env.GITHUB_TOKEN);
    const { workflow_runs: runs } = await response.json();

    if (runs.some(run => run.status !== "completed")) {
      console.log("Pages workflow is already active");
      return;
    }

    for (const run of runs) {
      if (run.conclusion !== "success" || Date.parse(run.updated_at) < cutoff.getTime()) {
        continue;
      }
      const jobsResponse = await github(`${repository}/actions/runs/${run.id}/jobs`, env.GITHUB_TOKEN);
      const { jobs } = await jobsResponse.json();
      if (jobs.some(job => job.name === "deploy" && job.conclusion === "success")) {
        console.log("Pages deployment already succeeded within the refresh interval");
        return;
      }
    }

    await github(`${workflow}/dispatches`, env.GITHUB_TOKEN, { ref: "main" });
    console.log("Requested a Pages refresh on main");
  },
};
