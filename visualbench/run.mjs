// Visual bench: screenshots key pages + game states at 4 viewports and reports
// overflow, small tap targets, broken images and JS errors.
// Usage: BASE=http://127.0.0.1:8339 node visualbench/run.mjs   (start server with DEV=true)
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const BASE = process.env.BASE || "http://127.0.0.1:8339";
const OUT = "visualbench/shots";
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null;
const VIEWPORTS = [
  { name: "phone-se", width: 320, height: 568, mobile: true },
  { name: "phone", width: 390, height: 844, mobile: true },
  { name: "tablet", width: 820, height: 1180, mobile: true },
  { name: "desktop", width: 1366, height: 800, mobile: false },
];

// Each state: a path and an optional in-page action that drives the SPA.
const STATES = [
  { name: "home", path: "/" },
  { name: "difficulties", path: "/", act: "views.difficulties()" },
  { name: "levels", path: "/", act: "views.levels(EASY)" },
  { name: "level1", path: "/", act: "window.__gs = views.level(1)" },
  { name: "level-mult", path: "/", act: "window.__gs = views.level(LEVELS.findIndex(function(l){return l.formula[1]==='*'})+1)" },
  { name: "donelevel", path: "/", act: "window.__gs = views.level(1); window.__gs.endHandler.gameOver()" },
  { name: "tt-hub", path: "/times-tables" },
  { name: "tt-hub-shop", path: "/times-tables", act: "var s=ttTrainer.state(); s.coins=64; s.freezes=1; ttTrainer.hub(); window.scrollTo(0, document.querySelector('.tt-shop').offsetTop-300)" },
  { name: "tt-7", path: "/times-tables/7" },
  { name: "tt-play", path: "/times-tables/7", act: "document.querySelector('[data-act=go]').click()" },
  { name: "tt-teach", path: "/times-tables/7", act: "document.querySelector('[data-act=go]').click(); var s=document.querySelectorAll('.tt-eq span'); var ans=+s[0].textContent*+s[2].textContent; [].find.call(document.querySelectorAll('.tt-choice'),function(b){return +b.dataset.v!==ans}).click()" },
  { name: "tt-keypad", path: "/times-tables/8", act: "var st=ttTrainer.state(); st.mode='keypad'; document.querySelector('[data-act=go]').click(); document.querySelector('[data-k=\"4\"]').click()" },
  { name: "tt-result", path: "/times-tables/3", act: "ttTrainer.state().joined={}; document.querySelector('[data-act=go]').click(); (function loop(n){ if(!n) return; var s=document.querySelectorAll('.tt-eq span'); if(!s.length) return; var ans=+s[0].textContent*+s[2].textContent; var b=[].find.call(document.querySelectorAll('.tt-choice'),function(b){return +b.dataset.v===ans}); if(b){b.click();} else { ans.toString().split('').forEach(function(d){document.querySelector('[data-k=\"'+d+'\"]').click()}); } setTimeout(function(){loop(n-1)},800); })(12)", wait: 11000 },
  { name: "tt-sprint", path: "/times-tables/4", act: "document.querySelector('[data-act=sprint]').click()" },
  { name: "tt-sprint-end", path: "/times-tables/4", act: "document.querySelector('[data-act=sprint]').click(); ttTrainer._endSprint()" },
  { name: "chart", path: "/multiplication-chart", act: "document.querySelector('td[data-r=\"7\"][data-c=\"8\"]').click()" },
  { name: "worksheet", path: "/times-tables/7/worksheet" },
  { name: "tt-div-teach", path: "/times-tables/6", act: "var s=ttTrainer.state(); for(var k=1;k<=12;k++){s.facts[Math.min(6,k)+'x'+Math.max(6,k)]={b:4,n:5,c:5,w:0,t:0,ms:2000}} s.mode='choices'; var r=Math.random; Math.random=function(){return 0.1}; document.querySelector('[data-act=go]').click(); Math.random=r; var s2=document.querySelectorAll('.tt-eq span'); var ans=+s2[0].textContent/+s2[2].textContent; [].find.call(document.querySelectorAll('.tt-choice'),function(b){return +b.dataset.v!==ans}).click()" },
  { name: "tt-report", path: "/times-tables", act: "ttTrainer.report()" },
  { name: "tt-report-share", path: "/times-tables", act: "ttTrainer.report(); window.scrollTo(0, document.querySelector('.tt-share').offsetTop-300)" },
  { name: "blog", path: "/blog" },
  { name: "blogpost", path: "/blog/multiplication-tricks" },
  { name: "privacy", path: "/privacy" },
  { name: "howto", path: "/how-to-play" },
];

mkdirSync(OUT, { recursive: true });
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
// Fall back to any fully-installed headless shell (other agents share the browser cache).
function pickExe() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const root = join(homedir(), "Library/Caches/ms-playwright");
  if (!existsSync(root)) return undefined;
  for (const d of readdirSync(root).filter((d) => d.startsWith("chromium_headless_shell-")).sort().reverse()) {
    const exe = join(root, d, "chrome-headless-shell-mac-arm64", "chrome-headless-shell");
    if (existsSync(join(root, d, "INSTALLATION_COMPLETE")) && existsSync(exe)) return exe;
  }
}
const browser = await chromium.launch({ executablePath: pickExe() });
const problems = [];

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    isMobile: vp.mobile, hasTouch: vp.mobile, deviceScaleFactor: 1,
  });
  await ctx.route(/googlesyndication|twohelixes|doubleclick|google-analytics/, (r) => r.abort());
  for (const st of STATES) {
    if (ONLY && !ONLY.includes(st.name)) continue;
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(BASE + st.path, { waitUntil: "load" });
    if (st.act) {
      await page.waitForFunction(() => (window.views && window.jQuery) || window.ttTrainer || document.getElementById('chart'));
      await page.evaluate(st.act);
      await page.waitForTimeout(st.wait || 600);
    }
    const r = await page.evaluate((mobile) => {
      const de = document.documentElement;
      const small = [];
      if (mobile) {
        for (const el of document.querySelectorAll("a, button, input, select")) {
          const b = el.getBoundingClientRect();
          if (!b.width || !b.height || getComputedStyle(el).visibility === "hidden") continue;
          if (el.closest("p, li, footer") && el.tagName === "A") continue;
          if (b.height < 40 || b.width < 40)
            small.push(`${el.tagName.toLowerCase()}:${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 20)} ${Math.round(b.width)}x${Math.round(b.height)}`);
        }
      }
      const broken = [...document.images].filter((i) => i.complete && !i.naturalWidth).map((i) => i.src);
      return { overflow: de.scrollWidth - de.clientWidth, small, broken };
    }, vp.mobile);
    const tag = `${vp.name} ${st.name}`;
    if (r.overflow > 0) problems.push(`${tag}: horizontal overflow ${r.overflow}px`);
    if (r.broken.length) problems.push(`${tag}: broken images ${r.broken.join(",")}`);
    if (r.small.length) problems.push(`${tag}: small tap targets ${r.small.slice(0, 5).join("; ")}`);
    if (errors.length) problems.push(`${tag}: JS errors ${errors.slice(0, 3).join(" | ")}`);
    await page.screenshot({ path: join(OUT, `${vp.name}_${st.name}.png`), fullPage: false });
    await page.close();
  }
  await ctx.close();
}
await browser.close();
console.log(problems.length ? problems.join("\n") : "no problems detected");
