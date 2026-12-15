import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pack } from './draw.mjs';

const browser = await chromium.launch({args:['--disable-gpu']});
try {
  const context = await browser.newContext({permissions:['clipboard-read','clipboard-write']});
  const root = 'http://localhost/';
  const start = 1692803367000 + 1000011 * 3000;
  let requests = 0;
  const files = new Map([['','text/html'],['style.css','text/css'],['app.mjs','text/javascript'],['draw.mjs','text/javascript']]);
  await context.route('**/*', async route=>{
    if (/^https:\/\/api[23]?\.drand\.sh\/v2\/beacons\/quicknet\/rounds\/1000012$/.test(route.request().url())) {
      requests++;
      return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{
        round:1000012,signature:'8f3a8521058b7b7084e1ad48aeebe482e5a3797202c8cd5588b002025f7895cb2432c094011544dc37155595755635c0'
      }});
    }
    const path = route.request().url().slice(root.length).split('#')[0];
    if (!files.has(path)) return route.abort();
    await route.fulfill({body:await readFile(path || 'index.html'),contentType:files.get(path)+'; charset=utf-8'});
  });
  const page = await context.newPage();
  page.setDefaultTimeout(3500);
  page.on('pageerror',console.error);
  await page.clock.setFixedTime(new Date(start + 299999));
  await page.goto(root);
  await page.fill('#url','https://m.facebook.com/groups/23/posts/456/?ref=1');
  const entries = Array.from({length:100},(_,i)=>'Participant '+String(i).padStart(2,'0'));
  await page.fill('#names',entries.join('\n'));
  assert.ok(await page.isDisabled('button.primary'));
  assert.match(await page.textContent('#lengthHint'), /too long/);
  await page.evaluate(()=>document.querySelector('#form').requestSubmit());
  assert.equal(requests,0);
  await page.fill('#names',entries.slice(0,80).join('\n'));
  assert.match(await page.textContent('#lengthHint'), /Close to/);
  assert.ok(await page.isEnabled('button.primary'));
  await page.fill('#names',"Zoë\nJo O'Neil\nJO ONEIL\n李明\nMaya\nChris");
  assert.equal(await page.textContent('#count'),'5 people');
  const count = await page.textContent('#characters');
  assert.equal(await page.textContent('#lengthHint'),'');
  await page.click('button.primary');
  await page.waitForSelector('#winner');
  const result = await page.textContent('#scores');
  await page.click('#copy');
  const link = await page.evaluate(()=>navigator.clipboard.readText());
  assert.equal(link,page.url());
  assert.equal(count,link.length+' / 2,000 characters');
  const mobile = await context.newPage();
  mobile.setDefaultTimeout(3500);
  await mobile.setViewportSize({width:360,height:740});
  await mobile.goto(link);
  await mobile.waitForSelector('#winner');
  assert.ok(await mobile.isHidden('#places'));
  await mobile.click('#alternates summary');
  const places = await mobile.locator('#places li').allTextContents();
  const ranked = await mobile.locator('#scores li').evaluateAll(items=>items.map(i=>i.firstChild.textContent));
  assert.deepEqual(places,['2nd'+ranked[1],'3rd'+ranked[2],'4th'+ranked[3]]);
  assert.equal(mobile.url(),link);
  assert.ok(await mobile.isHidden('#proof'));
  assert.ok(await mobile.isHidden('#scores'));
  await mobile.click('#entries summary');
  assert.deepEqual(await mobile.locator('#roster li').allTextContents(),['Chris',"Jo O'Neil",'Maya','Zoë','李明']);
  assert.ok(await mobile.isHidden('#scores'));
  await mobile.click('#technical summary');
  assert.ok(await mobile.isVisible('#proof'));
  assert.equal(await mobile.textContent('#scores'),result);
  assert.ok(await mobile.isHidden('#form'));
  assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=360));
  await page.click('.new');
  assert.equal(page.url(),root);
  assert.ok(await page.isHidden('#result'));
  await page.fill('#url','https://example.com/');
  await page.fill('#names','Alice\nBob');
  await page.click('button.primary');
  await page.waitForSelector('#winner');
  assert.equal(await page.locator('#places li').count(),1);
  await page.click('.new');
  await page.click('.tip summary');
  assert.ok(await page.isVisible('.tip p'));
  for (const url of ['https://example.org/gift?id=2','https://www.facebook.com/marketplace/item/987']) {
    await page.goto(root);
    await page.fill('#names','Alice\nBob');
    await page.fill('#url',url);
    await page.click('button.primary');
    await page.waitForSelector('#winner');
    await mobile.goto(page.url());
    await mobile.waitForSelector('#winner');
    assert.equal(await mobile.textContent('#meta'),'2 people · '+url);
    assert.equal(await mobile.textContent('#scores'),await page.textContent('#scores'));
  }
  assert.ok(requests >= 7);
  const longLink = root+'#'+pack([2,'456',entries,start]);
  assert.ok(longLink.length > 2000);
  await mobile.goto(longLink);
  await mobile.waitForSelector('#winner');
  assert.equal(await mobile.locator('#roster li').count(),100);
  await mobile.goto(root+'#'+pack([1,'123',['A','B']]));
  await mobile.waitForSelector('#winner');
  assert.match(await mobile.textContent('#proof'),/Legacy/);
  console.log('Desktop draw, signed round, clipboard, mobile replay and legacy links passed.');
} finally { await browser.close(); }
