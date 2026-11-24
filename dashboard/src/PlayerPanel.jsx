import { plural } from "./stats.js";

// Pop-up listing every deep target for one player.
export default function PlayerPanel({ player, plays, filterLabel, onClose }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="panel" role="dialog" aria-label={`${player.receiver} deep targets`} onClick={(e) => e.stopPropagation()}>
        <div className="panel-head">
          <h2>
            {player.logo && <img src={player.logo} alt="" />}
            {player.receiver}
            <span className="team">{player.team}</span>
          </h2>
          <button className="close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <div className="panel-body">
          <p className="panel-summary">
            {filterLabel}: {plural(plays.length, "deep target")}, {plural(player.catches, "catch", "catches")},{" "}
            {plural(player.dpi, "DPI")}
          </p>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Wk</th>
                  <th>Opp</th>
                  <th title="For DPIs, this is the penalty yardage (spot of the foul)">Air yds</th>
                  <th>Result</th>
                  <th>Yds</th>
                  <th>Contested</th>
                  <th className="left">Play</th>
                </tr>
              </thead>
              <tbody>
                {plays.map((p, i) => (
                  <tr key={i}>
                    <td>{p.week}</td>
                    <td>{p.opp}</td>
                    <td>{p.depth}</td>
                    <td className={`result ${p.outcome.toLowerCase()}`}>
                      <span>
                        {p.outcome}
                        {p.td ? ", TD" : ""}
                      </span>
                    </td>
                    <td>{p.outcome === "Catch" || p.outcome === "DPI" ? p.yards : "—"}</td>
                    <td>{p.contested === true ? "Yes" : p.contested === false ? "No" : "—"}</td>
                    <td className="left desc">{p.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
