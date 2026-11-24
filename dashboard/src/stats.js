// "1 receiver" vs "2 receivers"
export const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

// Does one deep target match the current filter?
// filter: "all", "contested" or "uncontested"
export function matchesFilter(t, filter) {
  if (filter === "contested") return t.contested === true;
  if (filter === "uncontested") return t.contested === false;
  return true;
}

// Build one row per receiver from his deep targets.
export function buildRows(receivers, deepTargets, filter = "all") {
  // counted from ALL deep targets, so they don't change when you switch the filter
  const contestedCount = {};
  const allDeepCount = {};
  for (const t of deepTargets) {
    allDeepCount[t.receiver_id] = (allDeepCount[t.receiver_id] || 0) + 1;
    if (t.contested === true) {
      contestedCount[t.receiver_id] = (contestedCount[t.receiver_id] || 0) + 1;
    }
  }

  // 1. keep only the deep targets that match the filter
  const keep = deepTargets.filter((t) => matchesFilter(t, filter));

  // 2. group those targets by receiver
  const byReceiver = {};
  for (const t of keep) {
    if (!byReceiver[t.receiver_id]) byReceiver[t.receiver_id] = [];
    byReceiver[t.receiver_id].push(t);
  }

  // 3. one row per receiver who has at least one matching deep target
  return receivers
    .filter((r) => byReceiver[r.receiver_id])
    .map((r) => {
      const plays = byReceiver[r.receiver_id];
      const deep = plays.length;
      const dpi = plays.filter((p) => p.outcome === "DPI").length;
      const catches = plays.filter((p) => p.outcome === "Catch").length;
      const throws = deep - dpi;

      return {
        ...r,
        deep_targets: deep,
        deep_per_game: r.games ? deep / r.games : null,
        deep_share: deep / r.targets,
        catches,
        deep_yards: plays
          .filter((p) => p.outcome === "Catch")
          .reduce((sum, p) => sum + (p.yards ?? 0), 0),
        catch_rate: throws > 0 ? catches / throws : null,
        dpi,
        dpi_rate: dpi / deep,
        contested: contestedCount[r.receiver_id] || 0,
        share_of_deep: deep / allDeepCount[r.receiver_id], // e.g. contested ÷ all his deep targets
      };
    });
}