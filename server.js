'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = __dirname;
const MAX_BODY = 64 * 1024;

const countries = [
  { id: 'ua', name: 'Україна' },
  { id: 'pl', name: 'Polska' },
];

const cities = [
  { id: 'kyiv', countryId: 'ua', name: 'Київ' },
  { id: 'lviv', countryId: 'ua', name: 'Львів' },
  { id: 'odesa', countryId: 'ua', name: 'Одеса' },
  { id: 'warszawa', countryId: 'pl', name: 'Warszawa' },
  { id: 'krakow', countryId: 'pl', name: 'Kraków' },
];

const districts = [
  { id: 'kyiv-podil', cityId: 'kyiv', name: 'Поділ' },
  { id: 'kyiv-pechersk', cityId: 'kyiv', name: 'Печерськ' },
  { id: 'lviv-center', cityId: 'lviv', name: 'Центр' },
  { id: 'odesa-arkadia', cityId: 'odesa', name: 'Аркадія' },
  { id: 'waw-srodmiescie', cityId: 'warszawa', name: 'Śródmieście' },
  { id: 'krk-kazimierz', cityId: 'krakow', name: 'Kazimierz' },
];

const pickupPoints = [
  { id: 'pp-podil', districtId: 'kyiv-podil', name: 'PikaDrop Podil', address: 'вул. Сагайдачного, 12, Київ', working_hours: 'Пн–Нд 10:00–20:00', photo_url: '/img/pickup-pp-podil.svg' },
  { id: 'pp-pechersk', districtId: 'kyiv-pechersk', name: 'PikaDrop Pechersk', address: 'вул. Лесі Українки, 5, Київ', working_hours: 'Пн–Сб 09:00–19:00', photo_url: '/img/pickup-pp-pechersk.svg' },
  { id: 'pp-lviv', districtId: 'lviv-center', name: 'PikaDrop Lviv', address: 'пл. Ринок, 8, Львів', working_hours: 'Пн–Нд 10:00–21:00', photo_url: '/img/pickup-pp-lviv.svg' },
  { id: 'pp-odesa', districtId: 'odesa-arkadia', name: 'PikaDrop Arkadia', address: 'вул. Генуезька, 3, Одеса', working_hours: 'Пн–Нд 11:00–20:00', photo_url: '/img/pickup-pp-odesa.svg' },
  { id: 'pp-waw', districtId: 'waw-srodmiescie', name: 'PikaDrop Warszawa', address: 'ul. Marszałkowska 21, Warszawa', working_hours: 'Pn–Pt 10:00–19:00', photo_url: '/img/pickup-pp-waw.svg' },
  { id: 'pp-krk', districtId: 'krk-kazimierz', name: 'PikaDrop Kraków', address: 'ul. Szeroka 14, Kraków', working_hours: 'Pn–Nd 10:00–18:00', photo_url: '/img/pickup-pp-krk.svg' },
];

const products = [
  {
    id: 'p-pin-lightning', title: 'Pika Pin «Lightning»', price_amount: 320, currency: 'UAH', stock: 12,
    purchase_count: 47, weight_g: 18, width_mm: 32, height_mm: 40, pickup_point_id: 'pp-podil',
    created_at: '2026-12-20T10:00:00Z',
    description: 'Эмалевая булавка-молния на жёлтой подложке. Крепление — бабочка, латунь с никелевым покрытием.',
    accent: '#f7d51a',
    reviews: [
      { id: 'r1', rating: 5, comment: 'Эмаль ровная, крепление держит плотно.' },
      { id: 'r2', rating: 4, comment: 'Меньше, чем ожидал, но качество хорошее.' },
    ],
  },
  {
    id: 'p-stickers-volt', title: 'Sticker Pack «Volt»', price_amount: 150, currency: 'UAH', stock: 40,
    purchase_count: 128, weight_g: 25, width_mm: 105, height_mm: 148, pickup_point_id: 'pp-pechersk',
    created_at: '2026-12-10T10:00:00Z',
    description: 'Набор из 8 виниловых стикеров. Водостойкие, подходят для ноутбука и бутылки.',
    accent: '#ff9f1a',
    reviews: [{ id: 'r3', rating: 5, comment: 'Клеятся отлично, цвета яркие.' }],
  },
  {
    id: 'p-hoodie-core', title: 'Hoodie «PikaDrop Core»', price_amount: 1890, currency: 'UAH', stock: 5,
    purchase_count: 23, weight_g: 620, width_mm: 560, height_mm: 700, pickup_point_id: 'pp-lviv',
    created_at: '2026-12-27T10:00:00Z',
    description: 'Худи из футера с начёсом, плотность 340 г/м². Печать шелкографией, размеры S–XL.',
    accent: '#7c5cff',
    reviews: [{ id: 'r4', rating: 5, comment: 'Тёплое, размер соответствует таблице.' }],
  },
  {
    id: 'p-tote-static', title: 'Tote Bag «Static»', price_amount: 490, currency: 'UAH', stock: 0,
    purchase_count: 61, weight_g: 180, width_mm: 380, height_mm: 420, pickup_point_id: 'pp-odesa',
    created_at: '2026-11-28T10:00:00Z',
    description: 'Сумка-шоппер из плотного канваса, длинные ручки. Демонстрационный товар без остатка.',
    accent: '#4ecdc4',
    reviews: [{ id: 'r5', rating: 4, comment: 'Вмещает ноутбук 15", ручка крепкая.' }],
  },
  {
    id: 'p-cap-bolt', title: 'Cap «Yellow Bolt»', price_amount: 59, currency: 'PLN', stock: 8,
    purchase_count: 15, weight_g: 95, width_mm: 190, height_mm: 120, pickup_point_id: 'pp-waw',
    created_at: '2026-12-29T10:00:00Z',
    description: 'Кепка с вышивкой-молнией, регулируемый ремешок. Хлопок 100%.',
    accent: '#f7d51a',
    reviews: [],
  },
  {
    id: 'p-keychain-ampere', title: 'Keychain «Ampere»', price_amount: 39, currency: 'PLN', stock: 3,
    purchase_count: 9, weight_g: 22, width_mm: 35, height_mm: 55, pickup_point_id: 'pp-krk',
    created_at: '2026-12-05T10:00:00Z',
    description: 'Брелок из акрила 3 мм с двусторонней печатью и стальным кольцом.',
    accent: '#ff5c5c',
    reviews: [{ id: 'r6', rating: 5, comment: 'Печать с двух сторон, приятная деталь.' }],
  },
];

products.forEach((p) => {
  p.product_images = [
    { url: `/img/${p.id}-1.svg`, position: 0 },
    { url: `/img/${p.id}-2.svg`, position: 1 },
  ];
});

const users = new Map();
const wishlists = new Map();
const orders = new Map();

function newUser(id) {
  const user = { id, locale: null, createdAt: new Date().toISOString() };
  users.set(id, user);
  wishlists.set(id, new Set());
  return user;
}

function publicProduct(p) {
  return {
    id: p.id, title: p.title, description: p.description,
    price_amount: p.price_amount, currency: p.currency, stock: p.stock,
    purchase_count: p.purchase_count, weight_g: p.weight_g,
    width_mm: p.width_mm, height_mm: p.height_mm,
    created_at: p.created_at, product_images: p.product_images,
  };
}

function detailedProduct(p) {
  const pickup = pickupPoints.find((pp) => pp.id === p.pickup_point_id) || null;
  return { ...publicProduct(p), pickup_points: pickup, reviews: p.reviews };
}

function telegramUserId(initData) {
  if (!initData) return null;
  try {
    const params = new URLSearchParams(initData);
    const user = JSON.parse(params.get('user') || 'null');
    return user && user.id ? 'tg:' + user.id : null;
  } catch {
    return null;
  }
}

function parseCookies(header) {
  const out = {};
  (header || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

function resolveUser(req, res) {
  const tgId = telegramUserId(req.headers['x-telegram-init-data']);
  if (tgId) return users.get(tgId) || newUser(tgId);
  const uid = parseCookies(req.headers.cookie).pd_uid;
  if (uid && users.has(uid)) return users.get(uid);
  const id = 'anon:' + crypto.randomUUID();
  res.setHeader('Set-Cookie', `pd_uid=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000`);
  return newUser(id);
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('Invalid JSON'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function listProducts(query) {
  let items = products.slice();
  const districtId = query.get('districtId');
  if (districtId) {
    const pointIds = pickupPoints.filter((pp) => pp.districtId === districtId).map((pp) => pp.id);
    items = items.filter((p) => pointIds.includes(p.pickup_point_id));
  }
  const search = (query.get('search') || '').trim().toLowerCase();
  if (search) {
    items = items.filter((p) => (p.title + ' ' + p.description).toLowerCase().includes(search));
  }
  const sort = query.get('sort') || 'newest';
  const comparators = {
    newest: (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
    popular: (a, b) => b.purchase_count - a.purchase_count,
    price_asc: (a, b) => a.price_amount - b.price_amount,
    price_desc: (a, b) => b.price_amount - a.price_amount,
  };
  items.sort(comparators[sort] || comparators.newest);
  return items.map(publicProduct);
}

function markPaid(order) {
  if (order.status === 'paid') return false;
  const product = products.find((p) => p.id === order.productId);
  order.status = 'paid';
  order.paidAt = new Date().toISOString();
  if (product) {
    product.stock = Math.max(0, product.stock - 1);
    product.purchase_count += 1;
  }
  return true;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function invoicePage(order) {
  const product = products.find((p) => p.id === order.productId);
  const paid = order.status === 'paid';
  const title = product ? product.title : order.productId;
  return `<!doctype html>
<html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${paid ? 'Оплачено' : 'Оплата'} — PikaDrop</title>
<style>
body{margin:0;background:#0b0b0d;color:#f5f5f0;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}
.box{max-width:420px;width:100%;background:#16161a;border:1px solid #2a2a31;border-radius:14px;padding:24px}
h1{font-size:20px;margin:0 0 4px;text-transform:uppercase}
.dim{color:#9a9aa2;font-size:14px}
.price{font-family:ui-monospace,monospace;font-weight:700;color:#f7d51a;font-size:28px;margin:16px 0}
button{background:#f7d51a;color:#0b0b0d;border:none;border-radius:14px;font-weight:800;font-size:16px;padding:16px;width:100%;cursor:pointer}
.ok{background:rgba(78,205,196,.1);border:1px solid #4ecdc4;color:#4ecdc4;border-radius:12px;padding:14px;font-weight:700;text-align:center}
.note{margin-top:16px;font-size:12px;color:#9a9aa2;line-height:1.5}
</style></head>
<body><div class="box">
<h1>PikaDrop</h1>
<div class="dim">Демо-оплата · заказ ${escapeHtml(order.id)}</div>
<div style="margin-top:16px;font-weight:700">${escapeHtml(title)}</div>
<div class="price">${order.amount} ${escapeHtml(order.currency)}</div>
${paid
    ? '<div class="ok">✓ Оплачено</div><div class="note">Остаток товара уменьшен, счётчик покупок увеличен. Вернитесь в приложение — карточка обновится автоматически.</div>'
    : `<form method="POST" action="/invoice/${escapeHtml(order.id)}/pay"><button type="submit">Оплатить (демо)</button></form>
<div class="note">Это заглушка платёжной страницы: реального списания нет. В продакшене здесь открывается инвойс Telegram Payments через bot token.</div>`}
</div></body></html>`;
}

function productImageSvg(product, variant) {
  const label = variant === 1 ? product.title : 'PikaDrop';
  const accent = product.accent;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#1e1e24"/><stop offset="1" stop-color="#0b0b0d"/></linearGradient></defs>
<rect width="600" height="600" fill="url(#g)"/>
<circle cx="300" cy="250" r="120" fill="${accent}" opacity="0.18"/>
<path d="M320 130 L230 290 h70 l-30 180 100-190 h-70 z" fill="${accent}"/>
<text x="300" y="470" fill="#f5f5f0" font-family="sans-serif" font-size="30" font-weight="700" text-anchor="middle">${escapeHtml(label)}</text>
<text x="300" y="510" fill="#9a9aa2" font-family="monospace" font-size="20" text-anchor="middle">${escapeHtml(product.id)}</text>
</svg>`;
}

function pickupImageSvg(point) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 260" width="600" height="260">
<rect width="600" height="260" fill="#1e1e24"/>
<rect x="0" y="200" width="600" height="60" fill="#16161a"/>
<rect x="60" y="90" width="150" height="110" fill="#2a2a31"/>
<rect x="240" y="60" width="180" height="140" fill="#2a2a31"/>
<rect x="450" y="110" width="100" height="90" fill="#2a2a31"/>
<circle cx="300" cy="40" r="16" fill="#f7d51a"/>
<text x="300" y="240" fill="#9a9aa2" font-family="sans-serif" font-size="18" text-anchor="middle">${escapeHtml(point.name)}</text>
</svg>`;
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
};

function serveStatic(pathname, res) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const filePath = path.join(ROOT, rel);
  if (!filePath.startsWith(ROOT + path.sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
}

async function handleApi(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean);
  const method = req.method;
  const seg = (i) => parts[i];

  if (method === 'GET' && url.pathname === '/api/users/me') {
    return sendJson(res, 200, resolveUser(req, res));
  }
  if (method === 'PATCH' && url.pathname === '/api/users/me') {
    const user = resolveUser(req, res);
    const body = await readJsonBody(req);
    if (typeof body.locale === 'string') user.locale = body.locale;
    return sendJson(res, 200, user);
  }
  if (method === 'GET' && url.pathname === '/api/locations/countries') {
    return sendJson(res, 200, countries);
  }
  if (method === 'GET' && parts[1] === 'locations' && parts[2] === 'countries' && parts[4] === 'cities') {
    return sendJson(res, 200, cities.filter((c) => c.countryId === seg(3)).map(({ id, name }) => ({ id, name })));
  }
  if (method === 'GET' && parts[1] === 'locations' && parts[2] === 'cities' && parts[4] === 'districts') {
    return sendJson(res, 200, districts.filter((d) => d.cityId === seg(3)).map(({ id, name }) => ({ id, name })));
  }
  if (method === 'GET' && url.pathname === '/api/products') {
    return sendJson(res, 200, listProducts(url.searchParams));
  }
  if (method === 'GET' && url.pathname === '/api/wishlist') {
    const user = resolveUser(req, res);
    const ids = wishlists.get(user.id) || new Set();
    return sendJson(res, 200, products.filter((p) => ids.has(p.id)).map(publicProduct));
  }
  if (parts[1] === 'products' && parts[3] === 'wishlist') {
    const user = resolveUser(req, res);
    const product = products.find((p) => p.id === seg(2));
    if (!product) return sendJson(res, 404, { error: 'Product not found' });
    const set = wishlists.get(user.id);
    if (method === 'POST') {
      await readJsonBody(req);
      set.add(product.id);
      return sendJson(res, 200, { productId: product.id, wishlisted: true });
    }
    if (method === 'DELETE') {
      set.delete(product.id);
      return sendJson(res, 200, { productId: product.id, wishlisted: false });
    }
  }
  if (method === 'GET' && parts[1] === 'products' && parts.length === 3) {
    const product = products.find((p) => p.id === seg(2));
    if (!product) return sendJson(res, 404, { error: 'Product not found' });
    return sendJson(res, 200, detailedProduct(product));
  }
  if (method === 'POST' && url.pathname === '/api/orders/create-invoice') {
    const user = resolveUser(req, res);
    const body = await readJsonBody(req);
    const product = products.find((p) => p.id === body.productId);
    if (!product) return sendJson(res, 404, { error: 'Product not found' });
    if (product.stock <= 0) return sendJson(res, 409, { error: 'Sold out' });
    const id = 'ord-' + crypto.randomBytes(6).toString('hex');
    orders.set(id, {
      id, productId: product.id, userId: user.id,
      amount: product.price_amount, currency: product.currency,
      status: 'pending', createdAt: new Date().toISOString(),
    });
    const origin = `http://${req.headers.host || 'localhost:' + PORT}`;
    return sendJson(res, 200, { orderId: id, invoiceUrl: `${origin}/invoice/${id}` });
  }
  if (method === 'GET' && parts[1] === 'orders' && parts.length === 3) {
    const order = orders.get(seg(2));
    if (!order) return sendJson(res, 404, { error: 'Order not found' });
    return sendJson(res, 200, order);
  }
  return sendJson(res, 404, { error: 'Not found' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
      return;
    }
    const invoiceMatch = url.pathname.match(/^\/invoice\/([\w-]+)(\/pay)?$/);
    if (invoiceMatch) {
      const order = orders.get(invoiceMatch[1]);
      if (!order) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Order not found');
        return;
      }
      if (invoiceMatch[2]) {
        if (req.method !== 'POST') {
          res.writeHead(405, { Allow: 'POST' }).end('Method not allowed');
          return;
        }
        await readJsonBody(req).catch(() => ({}));
        markPaid(order);
        res.writeHead(303, { Location: `/invoice/${order.id}` }).end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(invoicePage(order));
      return;
    }
    const imgMatch = url.pathname.match(/^\/img\/(.+)\.svg$/);
    if (imgMatch) {
      const name = imgMatch[1];
      let svg = null;
      const productMatch = name.match(/^(.*)-([12])$/);
      if (productMatch) {
        const product = products.find((p) => p.id === productMatch[1]);
        if (product) svg = productImageSvg(product, Number(productMatch[2]));
      }
      if (!svg && name.startsWith('pickup-')) {
        const point = pickupPoints.find((pp) => pp.id === name.slice(7));
        if (point) svg = pickupImageSvg(point);
      }
      if (!svg) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600' });
      res.end(svg);
      return;
    }
    if (req.method !== 'GET') {
      res.writeHead(405, { Allow: 'GET' }).end('Method not allowed');
      return;
    }
    serveStatic(url.pathname, res);
  } catch (err) {
    const status = err.status || 500;
    if (!res.headersSent) sendJson(res, status, { error: err.message || 'Internal error' });
    else res.end();
    if (status >= 500) console.error(err);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`PikaDrop demo server: http://localhost:${PORT}`);
  console.log(`${products.length} products, ${countries.length} countries, ${cities.length} cities, ${districts.length} districts, ${pickupPoints.length} pickup points`);
  console.log('Demo data is in memory and resets on restart. No real payments.');
});
