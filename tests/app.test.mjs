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
  const app = await _electron.launch({ args: ['.', '--no-sandbox', '--enable-unsafe-swiftshader', `--user-data-dir=${dir}`], env });
  try {
    const p = await app.firstWindow(); p.on('pageerror', e => errors.push(e.message));
    await p.waitForSelector('#busy', { state: 'hidden', timeout: 60000 });
    await p.click('[data-lang=en]'); assert.equal(await p.textContent('h1'), 'Print Atelier');
    assert.match(await p.textContent('#version'), /Print Atelier \d+\.\d+\.\d+/); assert.equal(await p.isVisible('#checkupdate'), false); // only installed copies update
    await p.click('#findtips'); await p.waitForSelector('#wins .win'); await p.click('#wins .win button'); assert.ok(await p.isVisible('#wintools'));
    const ready = () => p.waitForSelector('#busy', { state: 'hidden' });
    await p.fill('#w-0-w', '0.5'); await p.press('#w-0-w', 'Tab'); await p.waitForSelector('.win.bad'); // too small a window detaches nothing
    await p.click('#winfit'); await p.waitForSelector('.win.bad', { state: 'detached' }); await ready();
    await p.click('#docut'); await p.waitForSelector('#pieces li'); assert.match(await p.textContent('#pieces'), /extremity/);
    await p.fill('#aitext', '{"layer_mm":0.16,"walls":4}'); await p.click('#applyai'); assert.match(await p.textContent('#aimsg'), /2 settings applied/);
    await p.click('[data-lang=fr]'); assert.match(await p.textContent('#pieces'), /Morceau 1/); assert.match(await p.textContent('#aimsg'), /2 réglages appliqués/); assert.equal(await p.inputValue('#s-walls'), '4');
    if (process.env.SHOT) { await p.click('[data-lang=en]'); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(2500); await p.screenshot({ path: process.env.SHOT }); }
    // The 3D view must come back after a graphics reset.
    const colours = () => p.evaluate(() => new Promise(r => requestAnimationFrame(() => { const c = document.querySelector('canvas'), k = document.createElement('canvas'); k.width = c.width; k.height = c.height; const x = k.getContext('2d'); document.getElementById('recentre').click(); requestAnimationFrame(() => { x.drawImage(c, 0, 0); r(new Set(new Uint32Array(x.getImageData(0, 0, k.width, k.height).data.buffer)).size); }); })));
    const alive = () => p.waitForFunction(() => { const g = document.querySelector('canvas').getContext('webgl2'); return g && !g.isContextLost() && !!g.getExtension('WEBGL_lose_context'); });
    await alive(); // software rendering may already have reset once by itself
    await p.evaluate(() => { const e = document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context'); window.__lose = e; e.loseContext(); });
    await p.waitForTimeout(300); await p.evaluate(() => window.__lose.restoreContext()); await alive();
    let n = 0; for (let i = 0; i < 20 && n <= 100; i++) { await p.waitForTimeout(300); n = await colours(); }
    assert.ok(n > 100, 'the 3D view is empty');
    await app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); }, file);
    await p.click('#export'); await p.waitForSelector('#openfile', { state: 'visible' });
    assert.ok(existsSync(file) && statSync(file).size > 50000); assert.deepEqual(errors, []);
  } finally { await app.close(); }
});
