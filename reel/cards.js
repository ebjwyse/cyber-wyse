const { chromium } = require('playwright'); const fs = require('fs');
const items = JSON.parse(fs.readFileSync(process.env.ITEMS || '/home/claude/reel/all-items.json'));
const AREAS = [['agents','Agents & governance','What an agent may do, what needs a person, and what it cost.'],['trust','Trust & evaluation','Whether an answer can be believed, and whether a prompt still does what it did last week.'],['security','Security','The attacker’s view of an AI stack.'],['local','Local AI & infrastructure','Running models on your own hardware.'],['builds','Builds & experiments','Games, plugins, parsers and small sites.']];
const css = `*{margin:0;box-sizing:border-box}body{width:1920px;height:1080px;background:#0a0a0c;color:#f0f0f0;font-family:'DM Sans';overflow:hidden;position:relative}
.grid{position:absolute;inset:0;background-image:linear-gradient(rgba(0,229,180,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(0,229,180,.035) 1px,transparent 1px);background-size:80px 80px}
.glow{position:absolute;width:1400px;height:1400px;left:-300px;top:-500px;background:radial-gradient(circle,rgba(0,229,180,.10),transparent 60%)}
.brand{position:absolute;left:140px;top:90px;font:28px 'Share Tech Mono';color:#00e5b4;letter-spacing:.04em}.brand span{color:#d4af37}
.wrap{position:absolute;left:140px;right:140px;top:50%;transform:translateY(-50%)}
.label{font:30px 'Share Tech Mono';color:#00e5b4;letter-spacing:.18em;text-transform:uppercase;margin-bottom:34px}.label b{color:#d4af37;font-weight:400}
h1{font-family:'Syne';font-weight:800;font-size:132px;line-height:1.0;letter-spacing:-.03em}
.sub{font-size:52px;color:#9a9aa8;margin-top:34px;line-height:1.25;max-width:1500px;font-weight:400}
.areas{position:absolute;left:140px;bottom:90px;display:flex;gap:44px;font:24px 'Share Tech Mono';letter-spacing:.14em;text-transform:uppercase;color:#3c3c46}.areas .on{color:#00e5b4}
.num{position:absolute;right:140px;bottom:70px;font-family:'Syne';font-weight:800;font-size:200px;color:rgba(255,255,255,.04);line-height:1}
.count{font:30px 'Share Tech Mono';color:#d4af37;letter-spacing:.14em;text-transform:uppercase;margin-top:40px}`;
const areaRow = k => `<div class="areas">${AREAS.map(([a,n]) => `<span class="${a===k?'on':''}">${n.replace(/ &.*| &.*/,'').replace('Local AI & infrastructure','Local AI')}</span>`).join('')}</div>`;
const page = inner => `<html><head><style>${css}</style></head><body><div class="grid"></div><div class="glow"></div><div class="brand">cyber<span>-</span>wyse.com</div>${inner}</body></html>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport:{ width:1920, height:1080 } }); fs.mkdirSync('/home/claude/reel/cards', { recursive:true });
  const shot = async (name, html) => { await p.setContent(html); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(150); await p.screenshot({ path:`/home/claude/reel/cards/${name}.png` }); };
  const short = n => n.split(' &')[0].split(' & ')[0];
  for (const it of items) {
    const area = AREAS.find(a => a[0] === it.area);
    const size = it.head.length > 26 ? 104 : 132;
    await shot('t-' + it.slug, page(`<div class="wrap"><div class="label">// ${it.num} &nbsp;·&nbsp; ${area[1].replace('&','&amp;')} &nbsp;·&nbsp; <b>${it.date}</b></div><h1 style="font-size:${size}px">${it.head}</h1>${it.sub ? `<div class="sub">${it.sub}</div>` : ''}</div>${areaRow(it.area)}<div class="num">${it.num}</div>`));
  }
  for (const [k,n,blurb] of AREAS) { const c = items.filter(i => i.area === k).length;
    await shot('a-' + k, page(`<div class="wrap"><div class="label">// ${k}</div><h1 style="font-size:128px">${n.replace('&','&amp;')}</h1><div class="sub">${blurb}</div><div class="count">${c} pieces</div></div>${areaRow(k)}`)); }
  await shot('intro', page(`<div class="wrap"><div class="label">// building with AI, in the open</div><h1 style="font-size:116px">Thirty-four things,<br><span style="color:#00e5b4">built and shipped.</span></h1><div class="sub">Agents, evaluation, security, local AI and games &mdash; each one built with AI as a collaborator and written up so you could follow the same path.</div></div>`));
  await shot('outro', page(`<div class="wrap"><div class="label">// the producer behind it</div><h1 style="font-size:140px;white-space:nowrap">Eamon Wyse</h1><div class="sub">Producer &middot; AI, games and creative technology &middot; thirty years shipping for Apple, Google, Autodesk and Wells Fargo.</div><div class="count" style="color:#00e5b4;font-size:36px;margin-top:60px;text-transform:none;letter-spacing:.06em">cyber-wyse.com &nbsp;&middot;&nbsp; eamon@cyber-wyse.com</div></div>`));
  await b.close();
})();
