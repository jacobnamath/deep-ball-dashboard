import { useEffect, useState } from "react";
import { buildRows, matchesFilter, plural } from "./stats.js";
import PlayerPanel from "./PlayerPanel.jsx";

const FILTERS = [
  {
    value: "all",
    label: "All deep targets",
    note: "Every target that traveled 20+ air yards, plus defensive pass interference calls drawn 20+ yards downfield.",
  },
  {
    value: "contested",
    label: "Contested",
    note: "FTN's charters watched the play and marked that at least one defender was in position to make a play on the ball at the catch point. It could be one defender or several, so it doesn't strictly mean 1-on-1.",
  },
  {
    value: "uncontested",
    label: "Uncontested",
    note: "The charter judged no defender was in position to challenge the catch. Usually the receiver was open or the defender was trailing. It's a judgment call, not a measured distance.",
  },
];

const PAGE_SIZES = [10, 20, 50, 100];

const pct = (x) => (x == null ? "—" : (x * 100).toFixed(1) + "%");
const num = (x) => (x == null ? "—" : x.toFixed(1));
const int = (x) => (x == null ? "—" : Math.round(x).toLocaleString());

// Columns. "labels" changes the header with the filter buttons;
// "views" limits a column to certain filters (no "views" = always shown).
const COLUMNS = [
  {
    key: "receiver", label: "Player", tip: "Receiver", align: "left",
    render: (r) => (
      <span className="player">
        {r.logo && <img src={r.logo} alt="" />}
        {r.receiver}
      </span>
    ),
  },
  { key: "team", label: "Team", tip: "Current team" },
  {
    key: "deep_targets",
    labels: { all: "Deep tgts", contested: "Contested tgts", uncontested: "Uncontested tgts" },
    tip: "Targets 20+ air yards, including DPIs drawn 20+ yards downfield, in the selected view",
  },
  {
    key: "deep_per_game", format: num,
    labels: { all: "Deep / G", contested: "Contested / G", uncontested: "Uncontested / G" },
    tip: "Per game, in the selected view",
  },
  {
    key: "deep_share", label: "Deep %", format: pct, shade: true, views: ["all"],
    tip: "Share of all his targets that were deep",
  },
  {
    key: "share_of_deep", label: "% of deep tgts", format: pct,
    views: ["contested", "uncontested"],
    tip: "Share of his deep targets that fall in the selected view",
  },
  {
    key: "catches",
    labels: { all: "Catches", contested: "Contested catches", uncontested: "Uncontested catches" },
    tip: "Deep catches in the selected view",
  },
  {
    key: "catch_rate", format: pct, shade: true,
    labels: { all: "Catch %", contested: "Contested catch %", uncontested: "Uncontested catch %" },
    tip: "Catches ÷ throws in the selected view (DPIs don't count as throws)",
  },
  {
    key: "dpi",
    labels: { all: "DPIs", contested: "Contested DPIs", uncontested: "Uncontested DPIs" },
    tip: "Defensive pass interference calls drawn, in the selected view",
  },
  {
    key: "dpi_rate", format: pct, shade: true,
    labels: { all: "DPI %", contested: "Contested DPI %", uncontested: "Uncontested DPI %" },
    tip: "DPIs ÷ targets in the selected view",
  },
  {
    key: "contested", label: "Contested", views: ["all"],
    tip: "Deep targets FTN charted as contested (a defender in position to make a play on the ball)",
  },
  {
    key: "deep_yards", format: int,
    labels: { all: "Deep yds", contested: "Contested yds", uncontested: "Uncontested yds" },
    tip: "Receiving yards on deep catches in the selected view, including yards after the catch. DPI yards not included.",
  },
  { key: "rec_yards", label: "Rec yds", format: int, tip: "Total receiving yards (official), all targets" },
];

// what one target is called in each view
const TARGET_NAME = {
  all: "deep target",
  contested: "contested deep target",
  uncontested: "uncontested deep target",
};

// "A", "A and B", "A, B and C"
function listJoin(items) {
  if (items.length <= 1) return items.join("");
  return items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
}

function sortRows(rows, key, dir) {
  return [...rows].sort((a, b) => {
    const x = a[key];
    const y = b[key];
    if (x == null && y == null) return 0;
    if (x == null) return 1; // missing values always go to the bottom
    if (y == null) return -1;
    const diff = typeof x === "string" ? x.localeCompare(y) : x - y;
    return dir === "asc" ? diff : -diff;
  });
}

// Shade a rate against the other qualified receivers:
// middle value = no color, higher = greener, lower = redder.
// Uses the 5th-95th percentile range so one small-sample outlier doesn't stretch the scale.
function shadeScale(rows, key) {
  const vals = rows.map((r) => r[key]).filter((v) => v != null).sort((a, b) => a - b);
  if (vals.length < 3) return () => undefined;
  const at = (p) => vals[Math.min(vals.length - 1, Math.floor(p * (vals.length - 1)))];
  const lo = at(0.05);
  const mid = at(0.5);
  const hi = at(0.95);
  return (v) => {
    if (v == null) return undefined;
    if (v >= mid) {
      const t = hi > mid ? Math.min(1, (v - mid) / (hi - mid)) : 0;
      return t > 0 ? `rgba(30, 122, 75, ${(0.38 * t).toFixed(3)})` : undefined;
    }
    const t = mid > lo ? Math.min(1, (mid - v) / (mid - lo)) : 0;
    return t > 0 ? `rgba(179, 51, 46, ${(0.32 * t).toFixed(3)})` : undefined;
  };
}

export default function App() {
  const [meta, setMeta] = useState(null);
  const [receivers, setReceivers] = useState([]);
  const [deepTargets, setDeepTargets] = useState([]);
  const [filter, setFilter] = useState("all");
  const [sortKey, setSortKey] = useState("deep_targets");
  const [sortDir, setSortDir] = useState("desc");
  const [minDeep, setMinDeep] = useState(5);
  const [team, setTeam] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selectedId, setSelectedId] = useState(null);

  useEffect(() => {
    Promise.all([
      fetch("/data/meta.json").then((res) => res.json()),
      fetch("/data/receivers.json").then((res) => res.json()),
      fetch("/data/deep_targets.json").then((res) => res.json()),
    ]).then(([m, r, d]) => {
      setMeta(m);
      setReceivers(r);
      setDeepTargets(d);
    });
  }, []);

  if (!meta) return <p className="page">Loading…</p>;

  function clickHeader(key) {
    if (key === sortKey) {
      setSortDir(sortDir === "desc" ? "asc" : "desc");
    } else {
      setSortKey(key);
      setSortDir(key === "receiver" || key === "team" ? "asc" : "desc");
    }
    setPage(1);
  }

  // every team that appears in the data, A to Z
  const teams = [...new Set(receivers.map((r) => r.team))].sort();

  // columns for the current view, with their header text
  const columns = COLUMNS.filter((c) => !c.views || c.views.includes(filter));
  const labelOf = (c) => (c.labels ? c.labels[filter] : c.label);

  // everyone with enough deep targets (the shading compares against this group)
  const qualified = buildRows(receivers, deepTargets, filter).filter((r) => r.deep_targets >= minDeep);

  // what the table shows: qualified receivers on the chosen team, sorted
  const rows = sortRows(
    qualified.filter((r) => team === "ALL" || r.team === team),
    sortKey,
    sortDir
  );

  // one color function per shaded column
  const shades = {};
  for (const c of columns) {
    if (c.shade) shades[c.key] = shadeScale(qualified, c.key);
  }

  // paging
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * pageSize;
  const pageRows = rows.slice(start, start + pageSize);

  // the clicked player and his deep targets (matching the current filter)
  const selected = rows.find((r) => r.receiver_id === selectedId) ?? null;
  const selectedPlays = selected
    ? deepTargets
        .filter((t) => t.receiver_id === selectedId && matchesFilter(t, filter))
        .sort((a, b) => a.week - b.week)
    : [];
  const filterInfo = FILTERS.find((f) => f.value === filter);

  return (
    <main>
      <header className="masthead">
        <div className="masthead-inner">
          <h1>Deep Ball Dashboard</h1>
          <p>
            Every target thrown 20 or more yards downfield, 2026 regular season through Week{" "}
            {meta.through_week}.
          </p>
          <p className="updated">Updated {meta.updated}</p>
        </div>
        <div className="deep-line" aria-hidden="true">
          <span>20 yards</span>
        </div>
      </header>

      <div className="page">
        <div className="toolbar">
          <div className="segmented">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                className={filter === f.value ? "active" : ""}
                onClick={() => {
                  setFilter(f.value);
                  setPage(1);
                  // if the sorted column isn't in the new view, go back to the default sort
                  const sorted = COLUMNS.find((c) => c.key === sortKey);
                  if (sorted?.views && !sorted.views.includes(f.value)) {
                    setSortKey("deep_targets");
                    setSortDir("desc");
                  }
                }}
              >
                {f.label}
              </button>
            ))}
          </div>

          <label>
            Minimum {TARGET_NAME[filter]}s
            <span className="slider-row">
              <input
                type="range"
                min="1"
                max="30"
                value={minDeep}
                onChange={(e) => {
                  setMinDeep(Number(e.target.value));
                  setPage(1);
                }}
              />
              <b>{minDeep}</b>
            </span>
          </label>

          <label>
            Team
            <select
              value={team}
              onChange={(e) => {
                setTeam(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">All teams</option>
              {teams.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        </div>

        <p className="filter-note">{filterInfo.note}</p>

        <p className="count">
          {plural(rows.length, "receiver")} with at least {plural(minDeep, TARGET_NAME[filter])}
          {team !== "ALL" ? ` on ${team}` : ""}. Click a player to see each throw.
        </p>
        <p className="shade-note">
          {listJoin(columns.filter((c) => c.shade).map(labelOf))} are shaded against all qualified
          receivers: greener is above the middle of the group, redder is below.
        </p>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th className="rank" title="Rank in the current sort">#</th>
                {columns.map((c) => (
                  <th
                    key={c.key}
                    title={c.tip}
                    className={c.align === "left" ? "left" : ""}
                    onClick={() => clickHeader(c.key)}
                  >
                    {labelOf(c)}
                    {sortKey === c.key ? (sortDir === "desc" ? " ▼" : " ▲") : ""}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageRows.map((r, i) => (
                <tr
                  key={r.receiver_id}
                  className="clickable"
                  tabIndex={0}
                  onClick={() => setSelectedId(r.receiver_id)}
                  onKeyDown={(e) => e.key === "Enter" && setSelectedId(r.receiver_id)}
                >
                  <td className="rank">{start + i + 1}</td>
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      className={c.align === "left" ? "left" : ""}
                      style={c.shade ? { background: shades[c.key](r[c.key]) } : undefined}
                    >
                      {c.render ? c.render(r) : c.format ? c.format(r[c.key]) : r[c.key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="pager">
          <button onClick={() => setPage(currentPage - 1)} disabled={currentPage === 1}>
            Previous
          </button>
          <span>
            Page {currentPage} of {totalPages}
          </span>
          <button onClick={() => setPage(currentPage + 1)} disabled={currentPage === totalPages}>
            Next
          </button>
          <label>
            Rows per page
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
            >
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>

        <footer>
          <p>
            Built by{" "}
            <a href="https://namath-website.vercel.app" target="_blank" rel="noreferrer">
              Jacob Namath
            </a>
            .
          </p>
          <p>
            Data: nflverse play-by-play (nflfastR). Contested-ball charting: FTN Data via nflverse
            (CC-BY-SA 4.0). Deep means 20+ air yards; Hail Marys are excluded.
          </p>
        </footer>
      </div>

      {selected && (
        <PlayerPanel
          player={selected}
          plays={selectedPlays}
          filterLabel={filterInfo.label}
          onClose={() => setSelectedId(null)}
        />
      )}
    </main>
  );
}