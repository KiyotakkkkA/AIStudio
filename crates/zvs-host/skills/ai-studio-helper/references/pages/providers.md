# «Провайдеры» → «AI-провайдеры»

«Текст» supplies chat models. «Эмбеддинги» supplies vectors for indexing and retrieval. «Изображения» concerns image generation. If it shows «Провайдеров изображений пока нет», the available families cannot generate images. A model with «зрение» can accept visual input without producing images. «Аккаунты» manages vendor sessions.

## «Настройка подключения»

Use «Поиск подключений» to reuse an entry or «Новое подключение» to start. Set «Тип подключения» before credentials because the fields change by family.

- «Совместимый с OpenAI (API)» takes a compatible «Базовый адрес» and «API-токен» from «Секреты». «Без API-токена» fits only a service accepting anonymous requests. «Совместимый с Anthropic (API)» requires a secret. Match the actual protocol and base path.
- «OpenAI (подписка ChatGPT)», «GitHub Copilot (подписка)», «Qwen (веб)» and «Z.ai (веб)» use «Связанный аккаунт» of the matching family. Manage login in «Аккаунты».
- «Локальные модели» uses installed files from «Загрузки». Under «Текст» it searches only «Модели генерации». Under «Эмбеддинги» it searches only «Модели эмбеддингов». No server URL, API token or folder selection is required.

Set a distinctive «Название подключения». Under «Возможности» select supported uses, including «Генерация текста» for chat. Check that the connection is enabled. «Проверить связь» tests the current form. «Найти модели» is the local equivalent. «Сохранить подключение» persists edits. «Обновить все» refreshes existing connections. «Действия с подключением» includes «Удалить подключение». Check dependent conversations and stores first.

## Model list

«Сохранённый список моделей» can be older than the latest service state. After discovery inspect «Список моделей получен». Clear «Фильтр моделей» and choose «Все модели» before diagnosing a missing row. «Только выбранные» narrows to selected IDs. «Доступные» and «Недоступные» filter by availability. Select intended rows and save. Sort by name, size, context or availability.

«Контекст, токены» is the model window. For a local text model, «Найти модели» refreshes it from GGUF metadata. For an unexpected 8.2k limit see `references/usecases/local-server.md`. «инструменты» indicates tool calls, «стриминг» progressive output, «рассуждения» reasoning, «авторежим рассуждений» adaptive reasoning and «код» coding capability. Availability and selection are separate checks.

## «Расширенные настройки провайдера»

Where supported, «Температура» adjusts randomness, Top K caps candidate count and Top P limits cumulative probability. Change one value at a time on a repeatable prompt. «Бюджет ответа» limits output tokens. «Таймаут запроса» controls waiting time. Neither corrects invalid credentials. Keep defaults for a first connection.
