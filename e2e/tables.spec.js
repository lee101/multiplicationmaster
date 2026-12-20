import { test, expect } from '@playwright/test';

test.beforeEach(async ({ context }) => {
  await context.route(/googlesyndication|twohelixes|doubleclick/, (r) => r.abort());
});

async function answerCurrent(page, correct) {
  const nums = await page.locator('.tt-eq span').allTextContents();
  const ans = Number(nums[0]) * Number(nums[2]);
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
