import assert from 'node:assert/strict';

const BASE = process.env.BASE_URL || 'http://localhost:8080';
let cookie = '';
let passed = 0;
const failures = [];

async function req(path, options = {}) {
  const res = await fetch(BASE + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) },
    redirect: 'manual',
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  const type = res.headers.get('content-type') || '';
  const body = type.includes('json') ? await res.json() : await res.text();
  return { status: res.status, body, headers: res.headers };
}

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

console.log('API test against ' + BASE);

await check('GET / serves the app shell', async () => {
  const r = await req('/');
  assert.equal(r.status, 200);
  assert.match(r.body, /<div id="root"><\/div>/);
  assert.match(r.body, /vendor\/babel\.min\.js/);
});

await check('countries -> cities -> districts chain', async () => {
  const countries = await req('/api/locations/countries');
  assert.equal(countries.status, 200);
  assert.equal(countries.body.length, 2);
  const cities = await req('/api/locations/countries/ua/cities');
  assert.equal(cities.body.length, 3);
  const districts = await req('/api/locations/cities/kyiv/districts');
  assert.equal(districts.body.length, 2);
  assert.deepEqual(districts.body.map((d) => d.id), ['kyiv-podil', 'kyiv-pechersk']);
});

await check('catalog returns 6 products with card fields', async () => {
  const r = await req('/api/products');
  assert.equal(r.body.length, 6);
  for (const p of r.body) {
    assert.ok(p.id && p.title && typeof p.price_amount === 'number' && p.currency);
    assert.ok(Array.isArray(p.product_images) && p.product_images.length > 0);
  }
});

await check('sort=newest / popular / price_asc / price_desc', async () => {
  const newest = (await req('/api/products?sort=newest')).body;
  assert.equal(newest[0].id, 'p-cap-bolt');
  const popular = (await req('/api/products?sort=popular')).body;
  assert.equal(popular[0].id, 'p-stickers-volt');
  const asc = (await req('/api/products?sort=price_asc')).body.map((p) => p.price_amount);
  assert.deepEqual(asc, [...asc].sort((a, b) => a - b));
  const desc = (await req('/api/products?sort=price_desc')).body.map((p) => p.price_amount);
  assert.deepEqual(desc, [...desc].sort((a, b) => b - a));
});

await check('search and district filter', async () => {
  const search = (await req('/api/products?search=hoodie')).body;
  assert.equal(search.length, 1);
  assert.equal(search[0].id, 'p-hoodie-core');
  const byDistrict = (await req('/api/products?districtId=kyiv-podil')).body;
  assert.equal(byDistrict.length, 1);
  assert.equal(byDistrict[0].id, 'p-pin-lightning');
  assert.equal((await req('/api/products?search=nothing-matches')).body.length, 0);
});

await check('product detail has pickup point, reviews, gallery', async () => {
  const r = await req('/api/products/p-pin-lightning');
  assert.equal(r.status, 200);
  assert.equal(r.body.pickup_points.name, 'PikaDrop Podil');
  assert.ok(r.body.pickup_points.address && r.body.pickup_points.working_hours);
  assert.equal(r.body.reviews.length, 2);
  assert.equal(r.body.product_images.length, 2);
  assert.equal(r.body.weight_g, 18);
});

await check('unknown product -> 404 with error', async () => {
  const r = await req('/api/products/does-not-exist');
  assert.equal(r.status, 404);
  assert.equal(r.body.error, 'Product not found');
});

await check('wishlist add -> list -> remove', async () => {
  await req('/api/products/p-pin-lightning/wishlist', { method: 'DELETE' });
  assert.ok(!(await req('/api/wishlist')).body.some((p) => p.id === 'p-pin-lightning'));
  const add = await req('/api/products/p-pin-lightning/wishlist', { method: 'POST', body: '{}' });
  assert.equal(add.status, 200);
  const list = (await req('/api/wishlist')).body;
  assert.ok(list.some((p) => p.id === 'p-pin-lightning'));
  const del = await req('/api/products/p-pin-lightning/wishlist', { method: 'DELETE' });
  assert.equal(del.status, 200);
  assert.ok(!(await req('/api/wishlist')).body.some((p) => p.id === 'p-pin-lightning'));
});

await check('locale persists on /api/users/me', async () => {
  const patch = await req('/api/users/me', { method: 'PATCH', body: JSON.stringify({ locale: 'ru' }) });
  assert.equal(patch.status, 200);
  assert.equal((await req('/api/users/me')).body.locale, 'ru');
});

let orderId = '';
await check('create invoice -> pending order', async () => {
  const r = await req('/api/orders/create-invoice', { method: 'POST', body: JSON.stringify({ productId: 'p-pin-lightning' }) });
  assert.equal(r.status, 200);
  assert.ok(r.body.orderId && r.body.invoiceUrl.includes('/invoice/'));
  orderId = r.body.orderId;
  const order = await req('/api/orders/' + orderId);
  assert.equal(order.body.status, 'pending');
  assert.equal(order.body.amount, 320);
});

await check('invoice page renders, payment decrements stock and bumps counter', async () => {
  const before = (await req('/api/products/p-pin-lightning')).body;
  const page = await req('/invoice/' + orderId);
  assert.equal(page.status, 200);
  assert.match(page.body, /Оплатить \(демо\)/);
  const pay = await req('/invoice/' + orderId + '/pay', { method: 'POST', body: '' });
  assert.equal(pay.status, 303);
  assert.equal((await req('/api/orders/' + orderId)).body.status, 'paid');
  const after = (await req('/api/products/p-pin-lightning')).body;
  assert.equal(after.stock, before.stock - 1);
  assert.equal(after.purchase_count, before.purchase_count + 1);
  assert.match((await req('/invoice/' + orderId)).body, /Оплачено/);
});

await check('paying twice does not decrement stock again', async () => {
  const before = (await req('/api/products/p-pin-lightning')).body;
  await req('/invoice/' + orderId + '/pay', { method: 'POST', body: '' });
  const after = (await req('/api/products/p-pin-lightning')).body;
  assert.equal(after.stock, before.stock);
  assert.equal(after.purchase_count, before.purchase_count);
});

await check('sold out product blocks ordering', async () => {
  const product = (await req('/api/products/p-tote-static')).body;
  assert.equal(product.stock, 0);
  const r = await req('/api/orders/create-invoice', { method: 'POST', body: JSON.stringify({ productId: 'p-tote-static' }) });
  assert.equal(r.status, 409);
  assert.equal(r.body.error, 'Sold out');
});

await check('static assets, generated images and traversal guard', async () => {
  assert.equal((await req('/vendor/babel.min.js')).status, 200);
  assert.equal((await req('/vendor/fonts.css')).status, 200);
  const img = await req('/img/p-pin-lightning-1.svg');
  assert.equal(img.status, 200);
  assert.match(img.body, /<svg/);
  assert.equal((await req('/img/pickup-pp-podil.svg')).status, 200);
  const traversal = await fetch(BASE + '/..%2f..%2fetc/passwd');
  assert.ok(traversal.status === 403 || traversal.status === 404);
});

await check('unknown api route -> 404 json', async () => {
  const r = await req('/api/nope');
  assert.equal(r.status, 404);
  assert.equal(r.body.error, 'Not found');
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log('Failed: ' + failures.join(', '));
  process.exit(1);
}
