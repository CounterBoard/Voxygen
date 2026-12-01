export function createTerritoryMetricsService() {
async function calculateTerritoryScores(env, territoryId) {
  const [players, inspectors] = await Promise.all([
    env.DB.prepare(`SELECT integrity,comfort,atmosphere,detail,role,created_at,id FROM ratings WHERE territory_id=? ORDER BY created_at DESC,id DESC`).bind(territoryId).all(),
    env.DB.prepare(`SELECT integrity,comfort,atmosphere,detail,created_at,id FROM inspector_ratings WHERE territory_id=? ORDER BY created_at DESC,id DESC`).bind(territoryId).all(),
  ]);
  const avg = rows => {
    if (!rows.length) return 0;
    let scoreSum = 0, weightSum = 0;
    for (const r of rows) {
      const weight = String(r.role||'user')==='resident' ? (1/3) : 1;
      const score = (Number(r.integrity||0)+Number(r.comfort||0)+Number(r.atmosphere||0)+Number(r.detail||0))*0.5;
      scoreSum += score * weight;
      weightSum += weight;
    }
    return weightSum ? scoreSum / weightSum : 0;
  };
  const weighted = (rows, recentCount) => {
    if (!rows.length) return 0;
    const recent = rows.slice(0, recentCount);
    const old = rows.slice(recentCount);
    const recentAvg = avg(recent);
    if (!old.length) return recentAvg;
    return recentAvg * 0.5 + avg(old) * 0.5;
  };
  return { curator: weighted(inspectors.results||[], 2), community: weighted(players.results||[], 5), votes: (players.results||[]).length };
}

  return { calculateTerritoryScores };
}
