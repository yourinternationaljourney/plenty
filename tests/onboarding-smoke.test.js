const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./harness');

const answers = () => ({ currency: '€', weeklyBudget: '60.25', buffer: '0',
  household: '2', people: '2', meals: [], stores: ['Jumbo', 'Albert Heijn'], starter: false });
const setupUi = () => {
  const app = loadEngine();
  const focus = [];
  app.document = { querySelectorAll: () => [], getElementById: (id) => ({ focus: () => focus.push(id) }) };
  app.S.ui.mode = 'onboarding';
  app.S.ui.ob = { step: 0, a: answers() };
  return { app, focus };
};

test('setup preserves a decimal budget, zero buffer and a grocery-only week', () => {
  const app = loadEngine();
  const { settings } = app.settingsFromOnboarding(answers());
  assert.equal(settings.weeklyBudget, 60.25);
  assert.equal(settings.buffer, 0);
  assert.equal(Object.values(settings.targets).every((n) => n === 0), true);
  assert.equal(app.settingsFromOnboarding({ weeklyBudget: '0' }).settings.weeklyBudget, 0);
});

test('budget validation keeps the step and focuses the exact incorrect field', () => {
  const { app, focus } = setupUi();
  app.obNavigate(1); // No name or country required.
  assert.equal(app.S.ui.ob.step, 1);
  assert.equal(focus.at(-1), 'ob_title');
  app.S.ui.ob.a.buffer = '61';
  app.obNavigate(1);
  assert.equal(app.S.ui.ob.step, 1);
  assert.equal(focus.at(-1), 'ob_buffer');
  assert.match(app.viewOnboarding(), /role="alert"/);
  app.S.ui.ob.a.buffer = '';
  app.obNavigate(1);
  assert.equal(app.S.ui.ob.step, 2);
  assert.equal(app.S.ui.ob.a.buffer, 0);
  assert.equal(app.S.ui.ob.error, '');
  assert.equal(app.obCheckBudget({ ...answers(), weeklyBudget: '1e308' }).field, 'weeklyBudget');
  assert.equal(app.obCheckBudget({ ...answers(), people: '1.5' }).field, 'people');
});

test('returning to budget preserves store separators and announces the current step', () => {
  const { app } = setupUi();
  app.S.ui.ob.step = 2;
  app.obNavigate(-1);
  const html = app.viewOnboarding();
  assert.match(html, /aria-current="step">Budget/);
  assert.match(html, /value="Jumbo, Albert Heijn"/);
  assert.match(html, /for="ob_weeklyBudget"/);
});

test('finish handles a storage failure, safely retries and ignores a second click', async () => {
  const { app, focus } = setupUi();
  app.S.ui.ob.step = 3;
  const made = [];
  let fail = true;
  app.Store.createProfile = async (name) => { made.push(name); return 'sample-profile'; };
  app.Store.set = async (key, _, profile) => {
    assert.equal(profile, 'sample-profile');
    if (key === 'app/settings' && fail) { fail = false; throw Error('Storage unavailable'); }
  };
  const first = app.finishOnboarding();
  await app.finishOnboarding();
  await first;
  assert.equal(made.length, 1);
  assert.equal(made[0], 'My household');
  assert.match(app.S.ui.ob.error, /couldn’t finish setup/);
  assert.equal(focus.at(-1), 'ob-finish-button');
  await app.finishOnboarding();
  assert.equal(made.length, 1);
  assert.equal(app.S.ui.mode, 'app');
  assert.equal(app.S.ui.tab, 'home');
});

test('temporary browser storage is identified before the grocery week is set up', () => {
  const { app } = setupUi();
  app.S.ui.storage = 'memory';
  assert.match(app.viewOnboarding(), /last only until you reload or close this tab/);
});
