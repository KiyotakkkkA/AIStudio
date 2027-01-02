# Run a text model locally

## Studio downloads

1. In «Загрузки» install llama.cpp under «Локальные движки» and Qwen3.5 9B under «Модели генерации». Wait for «Установлено».
2. Open «Провайдеры» → «Текст». Open an existing local connection or choose «Новое подключение» → «Локальные модели» and enter «Название подключения».
3. Click «Найти модели». Check «Контекст, токены», select the model and use «Сохранить подключение» if there are pending edits. Discovery reads installed generation models from the Studio catalog. A GGUF copied into an arbitrary folder will not appear.
4. In «Чат» → «Провайдер и модель» choose the connection and model. Send a short prompt to verify that the engine starts and generates a reply.

### Context stuck at 8.2k

On the existing local text connection, run «Найти модели» again, check the model row and return to «Чат» to verify «Контекстное окно». Studio reads the architecture-specific context length from the GGUF and uses it to start llama.cpp. For example, a Qwen3.5 9B file reporting `qwen35.context_length = 262144` can display 262.1k. Check the installed file's reported value before quoting a limit.

If the metadata is missing or unreadable, Studio falls back to 8192 tokens (8.2k). There is no manual context slider. «Бюджет ответа» limits the generated reply. History, tools, system instructions and reply reserve all use space in the window. Large windows may require more memory.

## Existing OpenAI-compatible server

First verify that the user's server is running, exposes an OpenAI-compatible API and has a text model loaded. Obtain the actual local base address from that server. A model file on disk alone cannot answer an API request.

1. Choose «Провайдеры» → «Текст» → «Новое подключение» → «Совместимый с OpenAI (API)».
2. Give the connection a name and enter the server's exact «Базовый адрес», including port and API prefix. A browser interface address may differ. Keep a local-only endpoint local.
3. Choose «Без API-токена» only when the server explicitly permits it. Otherwise store its token in «Секреты» and select it. Keep «Генерация текста» enabled.
4. Run «Проверить связь», select a discovered text model and «Сохранить подключение». Verify a reply in «Чат».

If unreachable, check the running process, host, port and base path. If connected with no usable models, check server-side model loading and discovery. «Локальные модели» under «Эмбеддинги» serves document search.
