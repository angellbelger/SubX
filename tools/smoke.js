// Dev-only: drives the app headlessly and captures screenshots of each view.
const fs = require('fs'); const path = require('path');
module.exports = (win, app) => {
  const out = process.env.CF_SHOTS || '/tmp/shots';
  const steps = JSON.parse(process.env.CF_STEPS || '[]');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  win.webContents.once('did-finish-load', async () => {
    await wait(2500);
    for (const st of steps) {
      try {
        if (st.js) { const r = await win.webContents.executeJavaScript(st.js); if (st.save && typeof r === 'string') fs.writeFileSync(path.join(out, st.save), Buffer.from(r.split(',')[1], 'base64')); else if (r !== undefined) console.log('[js]', JSON.stringify(r).slice(0, 2000)); }
        if (st.key) for (const k of st.key) { win.webContents.sendInputEvent(k); await wait(k.wait || 30); }
        await wait(st.wait || 1200);
        if (st.shot) { const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(out, `${st.shot}.png`), img.toPNG()); console.log('[shot]', st.shot); }
      } catch (e) { console.log('[step-error]', e.message); }
    }
    app.quit();
  });
};
