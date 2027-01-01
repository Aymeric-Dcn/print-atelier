// Drives the real desktop app: cut, AI advice, language switch, save.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron } from 'playwright';

test('full path from artwork to .3mf', { timeout: 120000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'atelier-')), file = join(dir, 'Totem.3mf'), errors = [];
  const env = { ...process.env }; delete env.NODE_OPTIONS;
  const start = () => _electron.launch({ args: ['.', '--no-sandbox', '--enable-unsafe-swiftshader', `--user-data-dir=${dir}`], env });
  let app = await start();
  try {
    const p = await app.firstWindow(); p.on('pageerror', e => errors.push(e.message));
    await p.waitForSelector('#busy', { state: 'hidden', timeout: 60000 });
    await p.click('[data-lang=en]'); assert.equal(await p.textContent('h1'), 'Print Atelier');
    assert.match(await p.textContent('#version'), /Print Atelier \d+\.\d+\.\d+/); assert.equal(await p.isVisible('#checkupdate'), false); // only installed copies update
    const ready = async () => { await p.waitForTimeout(200); await p.waitForSelector('#busy', { state: 'hidden' }); await p.waitForTimeout(200); }, tab = k => p.click(`[data-tab=${k}]`), wins = () => p.locator('#wins .win').count();
    await tab('cut'); await p.click('#findtips'); await p.waitForSelector('#wins .win'); await ready(); const found = await wins(); await p.click('#wins .win button'); assert.ok(await p.isVisible('#wintools'));
    await p.fill('#win-w', '0.3'); await p.press('#win-w', 'Tab'); await p.waitForSelector('.win.bad'); // too small a window detaches nothing
    await p.click('[data-act=repair]'); await p.waitForSelector('.win.bad', { state: 'detached' }); await ready();
    await p.click('#windel'); await ready(); assert.equal(await wins(), found - 1); await p.click('#undo'); await ready(); assert.equal(await wins(), found);
    await p.click('#redo'); await ready(); assert.equal(await wins(), found - 1); await p.keyboard.press('Control+z'); await ready(); assert.equal(await wins(), found);
    await tab('art'); await p.fill('#height', '40'); await p.press('#height', 'Tab'); await ready(); assert.equal(await wins(), found, 'a new height keeps the extremities');
    await p.click('#undo'); await ready(); assert.equal(await p.inputValue('#height'), '55');
    await tab('cut'); await p.click('#docut'); await p.waitForSelector('#pieces li'); assert.match(await p.textContent('#pieces'), /detached/);
    await p.click('#pieces li'); assert.equal(await p.locator('#pieces li.on').count(), 1);
    // Cutting is never a dead end: change the cuts and cut again, several times.
    for (let i = 0; i < 3; i++) { await ready(); await p.click('#docut'); await p.waitForSelector('#cutedit', { state: 'visible' }); await p.click('#addcut'); assert.ok(await p.isEnabled('#findtips')); await p.click('#docut'); await p.waitForSelector('#cutres', { state: 'visible' }); }
    assert.equal(await p.isVisible('#cuterr'), false);
    await tab('set'); await p.fill('#aitext', '{"layer_mm":0.16,"walls":4}'); await p.click('#applyai'); assert.match(await p.textContent('#aimsg'), /2 settings applied/);
    await p.click('[data-lang=fr]'); assert.match(await p.textContent('#pieces'), /Morceau 1/); assert.match(await p.textContent('#aimsg'), /2 réglages appliqués/); assert.equal(await p.inputValue('#s-walls'), '4');
    if (process.env.SHOT) { await p.click('[data-lang=en]'); await tab('cut'); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(2500); await p.screenshot({ path: process.env.SHOT }); }
    // The 3D view must come back after a graphics reset.
    const colours = () => p.evaluate(() => new Promise(r => requestAnimationFrame(() => { const c = document.querySelector('canvas'), k = document.createElement('canvas'); k.width = c.width; k.height = c.height; const x = k.getContext('2d'); document.getElementById('recentre').click(); requestAnimationFrame(() => { x.drawImage(c, 0, 0); r(new Set(new Uint32Array(x.getImageData(0, 0, k.width, k.height).data.buffer)).size); }); })));
    const alive = () => p.waitForFunction(() => { const g = document.querySelector('canvas').getContext('webgl2'); return g && !g.isContextLost() && !!g.getExtension('WEBGL_lose_context'); });
    await alive(); // software rendering may already have reset once by itself
    await p.evaluate(() => { const e = document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context'); window.__lose = e; e.loseContext(); });
    await p.waitForTimeout(300); await p.evaluate(() => window.__lose.restoreContext()); await alive();
    let n = 0; for (let i = 0; i < 20 && n <= 100; i++) { await p.waitForTimeout(300); n = await colours(); }
    assert.ok(n > 100, 'the 3D view is empty');
    await app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); }, file);
    await tab('out'); await p.click('#export'); await p.waitForSelector('#openfile', { state: 'visible' }); await p.waitForTimeout(1500);
    assert.ok(existsSync(file) && statSync(file).size > 50000); assert.ok((await p.textContent('#outmsg')).includes(dir), 'the folder is shown'); assert.deepEqual(errors, []);
    // Closed and reopened, the work is still there.
    await app.close(); app = await start(); const q = await app.firstWindow(); await q.waitForSelector('#pieces li', { state: 'attached', timeout: 60000 }); assert.equal(await q.inputValue('#s-walls'), '4'); assert.equal(await q.locator('#wins .win').count(), found);
    // The 3D engine dies during a cut: the app restarts by itself, and cutting works again.
    await q.waitForSelector('#busy', { state: 'hidden' }); await q.waitForTimeout(1500); await q.click('[data-tab=cut]'); if (await q.isVisible('#cutres')) await q.click('#docut'); await q.waitForTimeout(1500);
    await q.evaluate(() => { window.__old = true; let n = 0; Object.defineProperty(document.getElementById('dowel'), 'value', { get() { if (document.getElementById('busy').hidden || n++) return '8'; throw new WebAssembly.RuntimeError('Aborted()'); } }); });
    await q.click('#docut'); await q.waitForFunction(() => !window.__old && document.querySelector('#wins .win') && document.getElementById('busy').hidden, null, { timeout: 30000 });
    assert.equal(await q.locator('#wins .win').count(), found); await q.click('#docut'); await q.waitForSelector('#cutres', { state: 'visible' });
  } finally { await app.close(); }
});
