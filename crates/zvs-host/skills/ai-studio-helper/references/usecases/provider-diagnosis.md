# Isolate a provider failure

Start with the first failing stage. Ask for the status and adapter label, never a raw request or credential.

- No connection in chat. Check «Провайдеры» → «Текст», enabled state, «Генерация текста» and whether edits were saved. A connection only under «Эмбеддинги» cannot answer messages.
- «Не проверялся» or a stale list. For «Локальные модели» run «Найти модели» after installing the correct category in «Загрузки» (generation for text, embeddings for search). Check llama.cpp if a listed model fails to start. For other connections run «Проверить связь». Remove «Фильтр моделей», switch to «Все модели», inspect «Доступность», select an available row and save again.
- «Ключ отклонён». Verify protocol, destination and the secret alias. If the secret has no saved value, enter it locally. For «Нужна повторная привязка» use the account card instead.
- «Провайдер недоступен». Check the service, base path and network. For a local endpoint confirm the process is running. Increase «Таймаут запроса» only for a reachable but slow service.
- «Слишком много запросов». Pause retries and check service limits. Repeated probing can extend the problem.
- «Работает с ограничениями». Inspect the displayed detail and test one available model. A successful list request does not guarantee every capability.
- Text works but tools or images fail. Check «инструменты» or «зрение» for the chosen model. Test plain text, then one small input.

If reproducible, record version, time, connection type and sanitized error. Check the matching run in «Запуски и логи».
