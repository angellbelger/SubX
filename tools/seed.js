// returns JS that seeds realistic synthetic solves (for screenshots / perf testing)
module.exports = `(async () => {
  const st = window.__store; const DAY = 86400000; const now = Date.now();
  const mk = async (name, event, mode, n, base, end, spread, days, extra = {}) => {
    const s = await window.cf.sessions.create({ name, event, mode, ...extra });
    const list = [];
    for (let i = 0; i < n; i++) {
      const t = i / n; const mean = base + (end - base) * Math.pow(t, 0.6);
      let v = mean * (1 + (Math.random() + Math.random() + Math.random() - 1.5) * spread);
      if (Math.random() < 0.04) v *= 1.5;
      const day = Math.floor(days * (1 - t)); const ts = now - day * DAY - Math.floor(Math.random() * 6) * 3600000 - (n - i) * 1000;
      const r = Math.random(); const pen = r < 0.02 ? -1 : r < 0.05 ? 2000 : 0;
      list.push({ session_id: s.id, event, time_ms: Math.round(v), penalty: pen, scramble: "R U R' U' F2 D L2 B' R2 U2 F' D2 L", created_at: ts, source: 'timer' });
    }
    list.sort((a, b) => a.created_at - b.created_at);
    await window.cf.solves.addBulk(list);
  };
  await mk('Daily grind 3x3', '333', 'standard', 2400, 24000, 13500, 0.16, 330);
  await mk('Ao12 push', '333', 'average', 180, 14500, 13200, 0.12, 20, { goal_type: 'ao12', goal_value: 13000 });
  await mk('2x2 practice', '222', 'standard', 400, 7000, 4200, 0.3, 150);
  await mk('OH sessions', '333oh', 'standard', 300, 42000, 27000, 0.15, 200);
  await mk('4x4 reduction', '444', 'standard', 220, 85000, 61000, 0.12, 180);
  await mk('Pyra', 'pyram', 'standard', 150, 9000, 6000, 0.3, 90);
  await mk('Warm-up', '333', 'warmup', 30, 15000, 14000, 0.12, 3, { target_count: 12 });
  await st.reloadAll();
  const s = st.sessions.find((x) => x.name === 'Daily grind 3x3'); await st.selectSession(s.id);
  return st.solves.length;
})()`;
