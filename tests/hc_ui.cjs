const { chromium } = require('/tmp/pw/node_modules/playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:8812'; const URL = BASE + '/hillclimb/';
const OUT = '/workspace/zakarpattia-runner/screens/';
const SAVE = { coins: 3760, owned: { jeep: true, viz: true }, maps: {}, up: { jeep: { engine: 2, suspension: 5, tires: 1 } }, best: { polonyna: { jeep: 1240 } }, veh: 'jeep', map: 'polonyna', muted: false, total: 1200, mode: 'classic' };
(async () => {
  const br = await chromium.launch({ executablePath: '/home/box/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  async function open(w, h, save) {
    const ctx = await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: w < 600 || h < 500 });
    const pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push('pageerror ' + e)); pg.on('console', m => { if (m.type() === 'error') errs.push('console ' + m.text()); });
    await pg.goto(URL); await pg.evaluate(s => localStorage.setItem('zhc_save_v2', JSON.stringify(s)), save || SAVE); await pg.goto(URL); await pg.waitForTimeout(1500);
    return pg;
  }
  const tab = async (pg, t) => { await pg.click('.dk[data-tab=' + t + ']'); await pg.waitForTimeout(350); };
  const only = process.argv[3];
  // landscape 844x390
  let pg = await open(844, 390);
  await pg.screenshot({ path: OUT + 'ui_tuning.png' });
  await tab(pg, 'stage'); await pg.screenshot({ path: OUT + 'ui_stage.png' });
  await tab(pg, 'veh'); await pg.screenshot({ path: OUT + 'ui_vehicle.png' });
  await tab(pg, 'mode'); await pg.screenshot({ path: OUT + 'ui_mode.png' });
  // functional
  await tab(pg, 'stage'); await pg.click('.hc-card.stagec:nth-child(2)'); await pg.waitForTimeout(300);
  console.log('map after click', await pg.evaluate(() => HC.save.map));
  await tab(pg, 'veh'); await pg.click('.hc-card.vehc:nth-child(2)'); await pg.waitForTimeout(300);
  console.log('veh after click', await pg.evaluate(() => HC.save.veh));
  await pg.click('.hc-card.vehc:nth-child(3)'); await pg.waitForTimeout(300); // tractor 3500 unaffordable? coins 3760 -> buys
  console.log('tractor bought', await pg.evaluate(() => [HC.save.veh, HC.save.coins, !!HC.save.owned.tractor]));
  await tab(pg, 'tune');
  const before = await pg.evaluate(() => [HC.save.coins, JSON.stringify(HC.save.up)]);
  await pg.click('.hc-card.up:nth-child(1)'); await pg.waitForTimeout(300);
  console.log('upgrade', before, await pg.evaluate(() => [HC.save.coins, JSON.stringify(HC.save.up)]));
  await pg.screenshot({ path: OUT + 'ui_tuning_afford.png' });
  await pg.evaluate(() => { HC.save.coins = 10; HC.ui.render(); });
  await pg.click('.hc-card.up:nth-child(2)'); await pg.waitForTimeout(150); await pg.screenshot({ path: OUT + 'ui_tuning_poor.png' });
  await pg.evaluate(() => { HC.save.coins = 3760; HC.save.veh = 'jeep'; HC.ui.render(); });
  await tab(pg, 'mode'); await pg.click('.hc-card.mode:nth-child(2)'); console.log('mode', await pg.evaluate(() => HC.save.mode));
  await pg.click('#btn-lb'); await pg.waitForTimeout(800); await pg.screenshot({ path: OUT + 'ui_leaderboard.png' }); await pg.click('#lb-close');
  await pg.click('#btn-settings'); await pg.waitForTimeout(300); await pg.screenshot({ path: OUT + 'ui_settings.png' });
  await pg.click('#btn-name'); await pg.fill('#name-in', 'Тест Гравець'); await pg.click('#name-ok'); await pg.waitForTimeout(300);
  console.log('name', await pg.evaluate(() => HC.online.name)); await pg.click('#set-close');
  // start gameplay (adventure mode set) then classic
  await pg.click('#btn-start'); await pg.waitForTimeout(1500);
  console.log('state adv', await pg.evaluate(() => [__hc.state, __hc.mode]));
  await pg.evaluate(() => { __hc.finish && __hc.finish(); }); await pg.waitForTimeout(1200);
  await pg.screenshot({ path: OUT + 'ui_result.png' });
  console.log('state after finish', await pg.evaluate(() => __hc.state));
  await pg.click('#r-menu'); await pg.waitForTimeout(400);
  console.log('menu visible', await pg.evaluate(() => !document.getElementById('menu').classList.contains('hidden')));
  await tab(pg, 'mode'); await pg.click('.hc-card.mode:nth-child(1)'); await pg.click('#btn-start'); await pg.waitForTimeout(1200);
  console.log('state classic', await pg.evaluate(() => [__hc.state, __hc.mode]));
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300); await pg.screenshot({ path: OUT + 'ui_pause.png' });
  await pg.click('#p-menu'); await pg.waitForTimeout(300);
  await pg.close();
  // portrait
  pg = await open(390, 844);
  await pg.click('#rot-ok'); await pg.waitForTimeout(300);
  await pg.screenshot({ path: OUT + 'ui_portrait.png' });
  await tab(pg, 'stage'); await pg.screenshot({ path: OUT + 'ui_portrait_stage.png' });
  await tab(pg, 'veh'); await pg.screenshot({ path: OUT + 'ui_portrait_vehicle.png' });
  await tab(pg, 'mode'); await pg.screenshot({ path: OUT + 'ui_portrait_mode.png' });
  await pg.close();
  pg = await open(1280, 720);
  await pg.screenshot({ path: OUT + 'ui_desktop_tuning.png' });
  await tab(pg, 'stage'); await pg.screenshot({ path: OUT + 'ui_desktop_stage.png' });
  await tab(pg, 'veh'); await pg.screenshot({ path: OUT + 'ui_desktop_vehicle.png' });
  await pg.close();
  console.log('ERRORS', JSON.stringify(errs));
  await br.close();
})();
