# PikaDrop — рабочая демо-сборка

Telegram Mini App магазин: оригинальный фронтенд из [`tryzubtrz.github.io`](https://tryzubtrz.github.io/) + бэкенд с демо-данными на чистом Node.

Сервер сам раздаёт статику, поэтому фронтенд и API работают на одном origin — CORS и отдельный хостинг не нужны.

## Запуск

```bash
node server.js
```

Открыть <http://localhost:8080>. Нужен Node ≥ 18, `npm install` для запуска не требуется.

В архиве `pikadrop.zip` папка `vendor/` уже заполнена — всё работает офлайн сразу.
При клоне из git `vendor/` пустая (она в `.gitignore`): сначала выполните `npm run vendor` — скрипт скачает React, Babel, Telegram SDK и шрифты.

Порт меняется переменной окружения: `PORT=3000 node server.js`.

## Что внутри

| Файл | Назначение |
| --- | --- |
| `server.js` | HTTP-сервер, API, демо-данные, страница демо-оплаты, генерация SVG-картинок |
| `index.html` | фронтенд из вашего репозитория с минимальными правками (список ниже) |
| `index.original.html` | нетронутая копия оригинала — для сравнения |
| `vendor/` | React 18.3.1, ReactDOM 18.3.1, Babel 7.26.4, telegram-web-app.js, шрифты |
| `tools/fetch-vendor.mjs` | скачивает содержимое `vendor/` (нужно после клона из git) |
| `tests/api.test.mjs` | сквозной API-тест, без зависимостей |
| `tests/ui.test.mjs` | UI-тест в jsdom: язык → каталог → карточка → wishlist → покупка |

Страница не делает внешних сетевых запросов: скрипты, шрифты и картинки локальные.

## Демо-данные

6 товаров, 2 страны (Україна, Polska), 5 городов, 6 районов, 6 точек выдачи, 6 отзывов.
У товара `Tote Bag «Static»` остаток 0 — на нём видно блокировку покупки «Распродано».

Данные хранятся в памяти и сбрасываются при перезапуске сервера.

## API

Все маршруты отдают JSON. Пользователь определяется по заголовку `X-Telegram-Init-Data`, вне Telegram — по cookie `pd_uid`.

| Метод | Путь | Описание |
| --- | --- | --- |
| GET | `/api/users/me` | текущий пользователь (`locale`) |
| PATCH | `/api/users/me` | сохранить выбранную локаль |
| GET | `/api/locations/countries` | страны |
| GET | `/api/locations/countries/:id/cities` | города страны |
| GET | `/api/locations/cities/:id/districts` | районы города |
| GET | `/api/products` | каталог; параметры `districtId`, `search`, `sort` |
| GET | `/api/products/:id` | товар: галерея, `pickup_points`, `reviews`, остаток |
| POST | `/api/products/:id/wishlist` | добавить в избранное |
| DELETE | `/api/products/:id/wishlist` | убрать из избранного |
| GET | `/api/wishlist` | избранное пользователя |
| POST | `/api/orders/create-invoice` | создать заказ → `{ orderId, invoiceUrl }` |
| GET | `/api/orders/:id` | статус заказа (`pending` / `paid`) |

`sort`: `newest`, `popular`, `price_asc`, `price_desc`.

Не-API маршруты: `GET /invoice/:id` (страница демо-оплаты), `POST /invoice/:id/pay` (подтверждение), `GET /img/*.svg` (генерируемые картинки товаров и точек выдачи), статика.

Первые 10 маршрутов вызывает оригинальный фронтенд. `GET /api/wishlist` и `GET /api/orders/:id` добавлены для восстановления избранного и отслеживания оплаты вне Telegram.

## Правки фронтенда

Оригинал сохранён в `index.original.html`, сравнить: `diff -u index.original.html index.html`.

1. `API_URL` → `""` (same-origin вместо `https://your-backend-domain.example.com`).
2. Скрипты React/ReactDOM/Babel/Telegram загружаются из `vendor/`, шрифты — из `vendor/fonts.css`.
3. **Babel зафиксирован на 7.26.4.** В оригинале `@babel/standalone` подключён без версии; сейчас unpkg отдаёт по этому пути Babel 8, который ломает страницу (ESM-сборка в обычном `<script>`). В вашем репозитории стоит сделать так же.
4. Исправлена подпись сортировки: пункт `newest` был подписан тем же ключом `sortPopular`, что и `popular`. Добавлен ключ `sortNewest` для всех 8 локалей.
5. Избранное восстанавливается с сервера при открытии карточки (`GET /api/wishlist`).
6. Покупка вне Telegram: открывается страница оплаты, статус заказа опрашивается, карточка обновляется после оплаты. Ветка Telegram `openInvoice` используется только при реальном `initData` — вне Telegram SDK бросает «openInvoice is not supported in version».

## Проверка

```bash
node tests/api.test.mjs          # 15 проверок, без зависимостей
npm install                      # только для UI-теста (jsdom)
node tests/ui.test.mjs           # 12 проверок в jsdom
```

Оба набора ждут сервер на `http://localhost:8080`; адрес меняется через `BASE_URL`.

## Ограничения демо

- Данные в памяти, без БД — перезапуск сбрасывает заказы, избранное и остатки.
- Подпись Telegram `initData` **не проверяется**: пользователь берётся из заголовка как есть.
- Реальных инвойсов нет: `/invoice/:id` — заглушка, списания не происходит.
- Нет админки, загрузки файлов, rate limiting и HTTPS.

## Что нужно для продакшена

1. Проверять `initData` по HMAC-SHA256 с секретом `HMAC_SHA256(bot_token, "WebAppData")` и отклонять просроченный `auth_date`.
2. Создавать инвойсы через Bot API `createInvoiceLink` (провайдер платежей из @BotFather), отдавать ссылку в `invoiceUrl`.
3. Списывать остаток по webhook `successful_payment`, а не по факту открытия страницы; операцию делать идемпотентной по `telegram_payment_charge_id`.
4. Хранить данные в БД, добавить админку товаров и точек выдачи, HTTPS и ограничения частоты запросов.
