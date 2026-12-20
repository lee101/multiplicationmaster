import { test, expect } from '@playwright/test';

test.beforeEach(async ({ context }) => {
  await context.route(/googlesyndication|twohelixes|doubleclick/, (r) => r.abort());
});

async function answerCurrent(page, correct) {
  const nums = await page.locator('.tt-eq span').allTextContents();
  const ans = nums[1] === '÷' ? Number(nums[0]) / Number(nums[2]) : Number(nums[0]) * Number(nums[2]);
  const choices = page.locator('.tt-choice');
  if (await choices.count()) {
    const vals = (await choices.allTextContents()).map(Number);
    const idx = correct ? vals.indexOf(ans) : vals.findIndex((v) => v !== ans);
    await choices.nth(idx).click();
  } else {
    const typed = String(correct ? ans : ans + 1);
    for (const d of typed) await page.locator(`[data-k="${d}"]`).click();
    if (!correct) await page.locator('[data-k="ok"]').click();
  }
  return ans;
}

test('plays a full 7x round, earns stars and saves progress', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/times-tables/7');
  await expect(page.locator('h1')).toHaveText('7 Times Table Game');
  await page.locator('[data-act=go]').click();
  for (let i = 0; i < 10; i++) {
    await expect(page.locator('.tt-eq')).toBeVisible();
    await expect(page.locator('#tt-ans')).toHaveText('?');
    await answerCurrent(page, true);
  }
  await expect(page.locator('.tt-result')).toBeVisible();
  await expect(page.locator('.tt-stars .on')).toHaveCount(3);
  await expect(page.locator('.tt-big')).toContainText('10 / 10 correct');
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('mm_tt_v1')));
  expect(st.rounds).toBe(1);
  expect(st.coins).toBeGreaterThan(10);
  expect(Object.keys(st.facts).length).toBeGreaterThanOrEqual(6);
  // Progress survives reload and shows on the hub ring.
  await page.goto('/times-tables');
  const card7 = page.locator('.tt-card[data-table="7"]');
  await expect(card7).toHaveAttribute('aria-label', /7 times table, [1-9]\d* percent mastered/);
  expect(errors).toEqual([]);
});

test('wrong answer teaches with a dot array and re-asks the fact', async ({ page }) => {
  await page.goto('/times-tables/6');
  await page.locator('[data-act=go]').click();
  const nums = await page.locator('.tt-eq span').allTextContents();
  const a = Number(nums[0]), b = Number(nums[2]);
  await answerCurrent(page, false);
  await expect(page.locator('.tt-teach')).toBeVisible();
  await expect(page.locator('.tt-teach__title')).toContainText(`${a} × ${b} = ${a * b}`);
  await expect(page.locator('.tt-dots i')).toHaveCount(a * b);
  await page.locator('[data-act=next]').click();
  // The missed fact is queued again within the next few questions.
  let seen = false;
  for (let i = 0; i < 4 && !seen; i++) {
    const n = await page.locator('.tt-eq span').allTextContents();
    const x = Number(n[0]), y = Number(n[2]);
    if ((x === a && y === b) || (x === b && y === a)) seen = true;
    await answerCurrent(page, true);
    await page.waitForTimeout(900);
  }
  expect(seen).toBe(true);
});

test('keyboard works for keypad mode', async ({ page }) => {
  await page.goto('/times-tables/9');
  await page.evaluate(() => { window.ttTrainer.state().mode = 'keypad'; });
  await page.locator('[data-act=go]').click();
  const nums = await page.locator('.tt-eq span').allTextContents();
  const ans = Number(nums[0]) * Number(nums[2]);
  await page.keyboard.type(String(ans));
  await expect(page.locator('#tt-ans')).toHaveClass(/is-ok/);
});

test('report renders the 12x12 grid and reset clears progress', async ({ page }) => {
  await page.goto('/times-tables');
  await page.evaluate(() => window.ttTrainer.report());
  await expect(page.locator('.tt-heat__c[role=cell]')).toHaveCount(144);
  page.once('dialog', (d) => d.accept());
  await page.locator('[data-act=reset]').click();
  await expect(page.locator('.tt-hub')).toBeVisible();
});

test('home page promotes the trainer', async ({ page }) => {
  await page.goto('/');
  await page.locator('.mm-tt-promo').click();
  await expect(page).toHaveURL(/\/times-tables$/);
});

test('60s sprint counts answers, records a best and shows it on the start screen', async ({ page }) => {
  await page.goto('/times-tables/5');
  await page.locator('[data-act=sprint]').click();
  await expect(page.locator('.tt-time')).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await expect(page.locator('#tt-ans')).toHaveText('?');
    await answerCurrent(page, true);
  }
  await page.waitForTimeout(400);
  await page.evaluate(() => window.ttTrainer._endSprint());
  await expect(page.locator('.tt-score b')).toHaveText('3');
  await expect(page.locator('.tt-result h2')).toContainText('New record');
  const best = await page.evaluate(() => JSON.parse(localStorage.getItem('mm_tt_v1')).best['5']);
  expect(best).toBe(3);
  await page.goto('/times-tables/5');
  await expect(page.locator('[data-act=sprint]')).toContainText('best 3');
});

test('third round of the day completes the daily goal with bonus coins', async ({ page }) => {
  await page.goto('/times-tables');
  await page.evaluate(() => {
    const d = new Date(), p = (n) => (n < 10 ? '0' : '') + n;
    const key = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    const s = { v: 1, facts: {}, coins: 0, days: {}, streak: { last: '', count: 0, best: 0 }, mode: 'auto', mute: true, rounds: 2 };
    s.days[key] = { q: 20, c: 20, ms: 1000, r: 2 };
    localStorage.setItem('mm_tt_v1', JSON.stringify(s));
  });
  await page.reload();
  await expect(page.locator('.tt-stats')).toContainText('2/3 today');
  await page.locator('[data-act=sprint]').click();
  await page.evaluate(() => window.ttTrainer._endSprint());
  await expect(page.locator('.tt-goal')).toContainText('Daily goal done');
  await page.locator('[data-act=hub]').click();
  await expect(page.locator('.tt-chip--done')).toContainText('3/3 today');
});

test('streak freeze can be bought with coins and saves a missed day', async ({ page }) => {
  await page.goto('/times-tables');
  const p = (n) => (n < 10 ? '0' : '') + n;
  const fmt = (d) => d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  const twoDaysAgo = fmt(new Date(Date.now() - 2 * 864e5));
  await page.evaluate((last) => {
    localStorage.setItem('mm_tt_v1', JSON.stringify({ v: 1, facts: {}, coins: 35, days: {}, streak: { last, count: 5, best: 5 }, mode: 'auto', mute: true, rounds: 4 }));
  }, twoDaysAgo);
  await page.reload();
  await expect(page.locator('.tt-stats')).toContainText('0 days');
  await page.locator('[data-act=buy-freeze]').click();
  await expect(page.locator('.tt-stats')).toContainText('5 days');
  await expect(page.locator('[data-act=buy-freeze]')).toBeDisabled();
  // Playing today continues the streak, consuming the freeze.
  await page.locator('.tt-card[data-table="2"]').click();
  await answerCurrent(page, true);
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('mm_tt_v1')));
  expect(st.streak.count).toBe(6);
  expect(st.freezes).toBe(0);
  expect(st.coins).toBeGreaterThanOrEqual(5);
});

test('known facts are sometimes asked as division and checked correctly', async ({ page }) => {
  await page.goto('/times-tables/7');
  await page.evaluate(() => {
    const facts = {};
    for (let k = 1; k <= 12; k++) facts[Math.min(7, k) + 'x' + Math.max(7, k)] = { b: 4, n: 5, c: 5, w: 0, t: 0, ms: 2000 };
    localStorage.setItem('mm_tt_v1', JSON.stringify({ v: 1, facts, coins: 0, days: {}, streak: { last: '', count: 0, best: 0 }, mode: 'auto', mute: true, rounds: 3 }));
  });
  await page.reload();
  await page.evaluate(() => { Math.random = () => 0.1; }); // force the division branch
  await page.locator('[data-act=go]').click();
  const nums = await page.locator('.tt-eq span').allTextContents();
  expect(nums[1]).toBe('÷');
  expect(Number(nums[0]) % Number(nums[2])).toBe(0);
  const ans = await answerCurrent(page, true);
  await expect(page.locator('#tt-ans')).toHaveText(String(ans));
  await expect(page.locator('#tt-ans')).toHaveClass(/is-ok/);
});

test('trainer keeps working offline after the first visit', async ({ page, context }) => {
  await page.goto('/times-tables/7');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload(); // now controlled by the service worker
  await page.evaluate(async () => {
    // wait until install has cached the pages
    for (let i = 0; i < 50; i++) { const c = await caches.keys(); if (c.length && (await (await caches.open(c[0])).match('/times-tables/7'))) return; await new Promise((r) => setTimeout(r, 100)); }
  });
  await context.setOffline(true);
  await page.goto('/times-tables/7');
  await expect(page.locator('h1')).toHaveText('7 Times Table Game');
  await page.locator('[data-act=go]').click();
  await expect(page.locator('.tt-eq')).toBeVisible();
  await page.goto('/times-tables/3');
  await expect(page.locator('h1')).toHaveText('3 Times Table Game');
  await context.setOffline(false);
});

test('progress link moves progress to another device', async ({ page, browser, baseURL }) => {
  await page.goto('/times-tables/7');
  await page.locator('[data-act=go]').click();
  for (let i = 0; i < 10; i++) { await expect(page.locator('#tt-ans')).toHaveText('?'); await answerCurrent(page, true); }
  await expect(page.locator('.tt-result')).toBeVisible();
  const m7 = await page.evaluate(() => window.ttTrainer.mastery(7));
  await page.locator('[data-act=report]').click();
  const link = await page.locator('.tt-share__url').inputValue();
  expect(link).toMatch(/\/times-tables#p=1~[-0-5]{78}~/);
  const ctx2 = await browser.newContext();
  const p2 = await ctx2.newPage();
  p2.once('dialog', (d) => d.accept());
  await p2.goto(link);
  await expect(p2.locator('.tt-card[data-table="7"]')).toHaveAttribute('aria-label', new RegExp(`7 times table, ${m7} percent`));
  expect(p2.url()).not.toContain('#p=');
  await ctx2.close();
});
