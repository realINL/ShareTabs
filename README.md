# ShareTabs

Расширение Chrome для общего статуса объявлений на Авито и Циан: участники группы видят, кто уже смотрел объявление и какое по нему принято решение.

- Техническое задание: [`docs/TZ.md`](docs/TZ.md)
- Развёртывание и настройка: [`docs/DEPLOY.md`](docs/DEPLOY.md)
- Клиент: `extension/` (Manifest V3)
- Сервер: `server/` (Node.js + Fastify + Postgres, миграции)
- Инфраструктура: `docker-compose.yml`, `Caddyfile`

## Быстрый старт сервера

```bash
cp .env.example .env
# отредактируйте .env: пароль Postgres, API_TOKEN, DOMAIN, ACME_EMAIL
docker compose up -d --build
```

Caddy автоматически выпустит TLS-сертификат для `DOMAIN`. API доступен по адресу `https://<DOMAIN>/api`.

Для локальной сети (тест с нескольких устройств, HTTP):

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build postgres api
```

API будет доступен на `http://<IP-машины>:8080`. Подробности — в [`docs/DEPLOY.md`](docs/DEPLOY.md).

Для локальной разработки без домена:

```bash
docker run -d --name sharetabs-pg \
  -e POSTGRES_USER=sharetabs -e POSTGRES_PASSWORD=sharetabs \
  -e POSTGRES_DB=sharetabs -p 5432:5432 postgres:16-alpine

cd server
DATABASE_URL=postgres://sharetabs:sharetabs@localhost:5432/sharetabs \
API_TOKEN=dev-token-123 \
npm start
```

API поднимется на `http://localhost:8080`. Миграции применяются автоматически при старте.

## Установка расширения

1. Откройте `chrome://extensions`.
2. Включите «Режим разработчика».
3. «Загрузить распакованное расширение» → выберите папку `extension`.
4. Нажмите на иконку расширения (или «Настройки») и заполните:
   - **никнейм** — так вас увидят другие участники;
   - **URL сервера** — например `https://sharetabs.example.com` (для локальной разработки `http://127.0.0.1:8080`);
   - **токен** — общий `API_TOKEN` из `.env`.
5. Нажмите «Проверить связь», затем «Сохранить». Chrome запросит доступ к домену сервера — разрешите его.

Все участники используют один и тот же токен. Никнейм хранится локально и подписывает изменения.

## Как это работает

- На выдаче Авито/Циан у объявлений появляются цветные бейджи. Неразобранные — зелёное «Новое».
- Клик по бейджу открывает поповер: статус, комментарий, автор и время.
- На странице объявления — плавающая панель; при открытии автоматически ставится «Просмотрено», если записи ещё нет.
- Панель слева снизу фильтрует выдачу по статусам и показывает состояние синхронизации.
- Статусы обновляются опросом раз в 10 секунд; офлайн-изменения встают в очередь и досылаются позже.
- Конфликты одновременного редактирования решаются через `409` и показ актуальных данных.
- В настройках есть экспорт сохранённых объявлений в CSV/JSON с фильтрами по статусам и сайту (и API `GET /api/listings/export`).

## Тесты

```bash
npm install                # jsdom для тестов расширения
npm --prefix server install

npm run test:extension     # парсеры URL/id, статусы, UI и content scripts
npm --prefix server test   # валидация + API (нужен TEST_DATABASE_URL)

# интеграционные тесты API против Postgres:
TEST_DATABASE_URL=postgres://test:test@localhost:5432/sharetabs_test \
  npm --prefix server test
```

## Обслуживание

- Логи API: JSON, без токенов.
- Бэкапы: настройте ежедневный `pg_dump` (том `pgdata`).
- Обновление: `docker compose up -d --build`.
- Ротация токена: измените `API_TOKEN` в `.env`, перезапустите API и раздайте новый токен участникам.

## Ограничения MVP

Нет дашборда, истории изменений, цен и картинок, авто-детекта снятых объявлений, публикации в Chrome Web Store. Полный список — в разделе 5.2 ТЗ.
