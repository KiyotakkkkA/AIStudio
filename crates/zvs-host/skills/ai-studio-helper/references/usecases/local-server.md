# Chat through a local compatible server

First verify that the user's server is running, exposes an OpenAI-compatible API and has a text model loaded. Obtain the actual local base address from that server. A model file on disk alone cannot answer an API request.

1. Choose «Провайдеры» → «Текст» → «Новое подключение» → «Совместимый с OpenAI (API)».
2. Give the connection a name and enter the server's exact «Базовый адрес», including port and API prefix. A browser interface address may differ. Keep a local-only endpoint local.
3. Choose «Без API-токена» only when the server explicitly permits it. Otherwise store its token in «Секреты» and select it. Keep «Генерация текста» enabled.
4. Run «Проверить связь», select a discovered text model and «Сохранить подключение». Verify a reply in «Чат».

If unreachable, check the running process, host, port and base path. If connected with no usable models, check server-side model loading and discovery. «Локальные модели» under «Эмбеддинги» serves document search.
