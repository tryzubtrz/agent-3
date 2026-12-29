import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';

const BASE = process.env.BASE_URL || 'http://localhost:8080';
let cookie = '';
let passed = 0;
let capCountAfter = 0;
const failures = [];
const scriptErrors = [];
const cssNoise = [];

async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log('  ok   ' + name);
  } catch (err) {
    failures.push(name);
    console.log('  FAIL ' + name + ' :: ' + err.message);
  }
}

function makeDom() {
  const fetchLog = [];
  const opened = [];
  const alerts = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => {
    if (/Could not parse CSS/i.test(e.message)) cssNoise.push(e.message);
    else scriptErrors.push(e.message + (e.detail ? ' | ' + e.detail : ''));
  });
  virtualConsole.on('error', (m) => scriptErrors.push(String(m)));

  const domPromise = JSDOM.fromURL(BASE + '/', {
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(window) {
      window.fetch = async (input, init = {}) => {
        const raw = typeof input === 'string' ? input : input.url;
        const url = new URL(raw, BASE).toString();
        fetchLog.push((init.method || 'GET') + ' ' + url.replace(BASE, ''));
        const res = await fetch(url, {
          ...init,
          headers: { ...(init.headers || {}), ...(cookie ? { Cookie: cookie } : {}) },
          redirect: 'manual',
        });
        const sc = res.headers.get('set-cookie');
        if (sc) cookie = sc.split(';')[0];
        return res;
      };
      window.open = (url) => { opened.push(url); return null; };
      window.alert = (m) => { alerts.push(m); };
      window.scrollTo = () => {};
    },
  });
  return domPromise.then((dom) => ({ dom, fetchLog, opened, alerts }));
}

async function waitFor(desc, fn, timeout = 30000) {
  const start = Date.now();
  for (;;) {
    let value;
    try { value = fn(); } catch { value = null; }
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error('timeout waiting for ' + desc);
    await new Promise((r) => setTimeout(r, 100));
  }
}

const click = (window, el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

function setValue(window, el, value) {
  const proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
  el.dispatchEvent(new window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
}

const byText = (doc, selector, text) => [...doc.querySelectorAll(selector)].find((e) => e.textContent.includes(text));

console.log('UI test against ' + BASE);
const { dom, fetchLog, opened, alerts } = await makeDom();
const { window } = dom;
const doc = window.document;

await check('language screen renders 8 tiles', async () => {
  const tiles = await waitFor('language tiles', () => {
    const t = doc.querySelectorAll('.lang-tile');
    return t.length ? t : null;
  });
  assert.equal(tiles.length, 8);
  assert.match(doc.body.textContent, /PikaDrop/);
});

await check('choosing Russian opens the catalog with 6 cards', async () => {
  click(window, byText(doc, '.lang-tile', 'Русский'));
  const cards = await waitFor('catalog cards', () => {
    const c = doc.querySelectorAll('.grid-catalog .card');
    return c.length === 6 ? c : null;
  });
  assert.equal(cards.length, 6);
  assert.match(doc.body.textContent, /Куплено \d+ раз/);
});

await check('sort select labels newest and popular differently', async () => {
  const select = [...doc.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'newest'));
  const labels = Object.fromEntries([...select.options].map((o) => [o.value, o.textContent]));
  assert.equal(labels.newest, 'Новинки');
  assert.equal(labels.popular, 'Популярные');
  assert.equal(labels.price_asc, 'Цена: сначала дешевле');
});

await check('location selects cascade country -> city -> district', async () => {
  const selects = [...doc.querySelectorAll('select')].filter((s) => ![...s.options].some((o) => o.value === 'newest'));
  setValue(window, selects[0], 'ua');
  const citySelect = await waitFor('cities loaded', () => selects[1].options.length > 1 ? selects[1] : null);
  setValue(window, citySelect, 'kyiv');
  const districtSelect = await waitFor('districts loaded', () => selects[2].options.length > 1 ? selects[2] : null);
  assert.deepEqual([...districtSelect.options].slice(1).map((o) => o.textContent), ['Поділ', 'Печерськ']);
  setValue(window, districtSelect, 'kyiv-podil');
  await waitFor('filtered catalog', () => doc.querySelectorAll('.grid-catalog .card').length === 1);
  assert.match(doc.querySelector('.grid-catalog .card').textContent, /Pika Pin/);
  setValue(window, selects[0], '');
  await waitFor('catalog restored', () => doc.querySelectorAll('.grid-catalog .card').length === 6);
});

await check('search filters the catalog', async () => {
  const input = doc.querySelector('input.input');
  setValue(window, input, 'hoodie');
  await waitFor('search result', () => doc.querySelectorAll('.grid-catalog .card').length === 1);
  assert.match(doc.querySelector('.grid-catalog .card').textContent, /Hoodie/);
  setValue(window, input, '');
  await waitFor('catalog restored', () => doc.querySelectorAll('.grid-catalog .card').length === 6);
});

await check('product detail shows gallery, pickup point and reviews', async () => {
  click(window, byText(doc, '.grid-catalog .card', 'Pika Pin'));
  await waitFor('product detail', () => byText(doc, 'h2', 'Pika Pin'));
  await waitFor('pickup point', () => doc.body.textContent.includes('PikaDrop Podil'));
  assert.equal(doc.querySelectorAll('img[src^="/img/p-pin-lightning"]').length, 2);
  assert.match(doc.body.textContent, /вул\. Сагайдачного, 12/);
  assert.match(doc.body.textContent, /Отзывы/);
  assert.match(doc.body.textContent, /★★★★★/);
  assert.match(doc.body.textContent, /Вес: 18g/);
});

await check('wishlist toggle reaches the server', async () => {
  await fetch(BASE + '/api/products/p-pin-lightning/wishlist', { method: 'DELETE', headers: { Cookie: cookie } });
  click(window, byText(doc, 'button', '← back'));
  await waitFor('catalog', () => doc.querySelectorAll('.grid-catalog .card').length === 6);
  click(window, byText(doc, '.grid-catalog .card', 'Pika Pin'));
  const add = await waitFor('wishlist add button', () => byText(doc, 'button', 'В избранное'));
  click(window, add);
  await waitFor('wishlist label flipped', () => byText(doc, 'button', 'Убрать из избранного'));
  const res = await fetch(BASE + '/api/wishlist', { headers: { Cookie: cookie } });
  const list = await res.json();
  assert.ok(list.some((p) => p.id === 'p-pin-lightning'));
});

await check('sold out product disables the buy button', async () => {
  click(window, byText(doc, 'button', '← back'));
  await waitFor('catalog', () => doc.querySelectorAll('.grid-catalog .card').length === 6);
  click(window, byText(doc, '.grid-catalog .card', 'Tote Bag'));
  const btn = await waitFor('sold out button', () => {
    const b = doc.querySelector('.btn-primary');
    return b && b.textContent === 'Распродано' ? b : null;
  });
  assert.equal(btn.disabled, true);
  click(window, byText(doc, 'button', '← back'));
  await waitFor('catalog', () => doc.querySelectorAll('.grid-catalog .card').length === 6);
});

await check('buy outside Telegram opens invoice page and refreshes after payment', async () => {
  click(window, byText(doc, '.grid-catalog .card', 'Cap'));
  await waitFor('cap detail', () => byText(doc, 'h2', 'Cap'));
  const before = await (await fetch(BASE + '/api/products/p-cap-bolt')).json();
  const buy = await waitFor('buy button enabled', () => {
    const b = doc.querySelector('.btn-primary');
    return b && b.textContent === 'Купить' && !b.disabled ? b : null;
  });
  click(window, buy);
  await waitFor('invoice opened', () => opened.length > 0);
  const invoiceUrl = opened[0];
  assert.match(invoiceUrl, /\/invoice\/ord-/);
  const orderId = invoiceUrl.split('/invoice/')[1];
  const page = await fetch(invoiceUrl);
  assert.match(await page.text(), /Оплатить \(демо\)/);
  const pay = await fetch(`${BASE}/invoice/${orderId}/pay`, { method: 'POST', redirect: 'manual' });
  assert.equal(pay.status, 303);
  await waitFor('product refetched after payment', () => {
    const payIndex = fetchLog.findIndex((l) => l.includes('/api/orders/') && l.startsWith('GET'));
    return payIndex >= 0 && fetchLog.slice(payIndex).includes('GET /api/products/p-cap-bolt');
  }, 15000);
  await waitFor('buy button re-enabled', () => doc.querySelector('.btn-primary').textContent === 'Купить');
  const after = await (await fetch(BASE + '/api/products/p-cap-bolt')).json();
  assert.equal(after.stock, before.stock - 1);
  assert.equal(after.purchase_count, before.purchase_count + 1);
  capCountAfter = after.purchase_count;
  assert.deepEqual(alerts, []);
});

await check('catalog badge reflects the new purchase count', async () => {
  click(window, byText(doc, 'button', '← back'));
  const card = await waitFor('cap card', () => byText(doc, '.grid-catalog .card', 'Cap'));
  assert.match(card.textContent, new RegExp('Куплено ' + capCountAfter + ' раз'));
});

dom.window.close();

await check('locale persists and wishlist survives a page reload', async () => {
  const second = await makeDom();
  const w = second.dom.window;
  const d = w.document;
  await waitFor('catalog on reload', () => d.querySelectorAll('.grid-catalog .card').length === 6);
  assert.equal(d.querySelectorAll('.lang-tile').length, 0);
  click(w, byText(d, '.grid-catalog .card', 'Pika Pin'));
  await waitFor('wishlist restored from server', () => byText(d, 'button', 'Убрать из избранного'));
  second.dom.window.close();
});

await check('no script errors or alerts', async () => {
  assert.deepEqual(scriptErrors, []);
  assert.deepEqual(alerts, []);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (cssNoise.length) console.log(`(jsdom CSS parser warnings ignored: ${cssNoise.length})`);
if (failures.length) {
  console.log('Failed: ' + failures.join(', '));
  process.exit(1);
}
