# «Коннекторы»

«MCP-серверы» lists configured servers. «Поиск серверов» filters them. «Каталог» or «Открыть каталог» opens «Каталог MCP-серверов». A preset fills a form for review. «Добавить сервер» starts manual configuration.

## «Настройка сервера»

Set «Имя», «Включён», «Транспорт» and «Запуск». «Вручную» gives control over startup. «При запуске приложения» starts with Studio. Use manual startup for an unfamiliar server.

- stdio runs a local process. «Команда» is the executable. «Аргументы» takes space-separated arguments with quoted values containing spaces. «Окружение» supplies environment variables at launch. Use unique names starting with a letter or underscore, followed by letters, digits or underscores.
- http connects to a full HTTP or HTTPS «Адрес». «Заголовки» supplies headers expected by the server. Verify the destination before adding credentials.
- For sensitive rows use «Брать значение из секрета» and «Выберите секрет». «Сделать обычным значением» is for public configuration. Avoid exposing keys in command arguments, URLs or plain rows.

Review «Инструкции сервера» as third-party material. Use «Проверить связь» and «Сохранить». Check «Подключён» and the exposed «Инструменты». «Нужна повторная авторизация» calls for renewed login. «Сбой · перезапуск» calls for checking the journal and launch parameters.

«Состояние» shows uptime, session restarts, calls and errors over 24 hours and median latency. «Действия с сервером» → «Удалить сервер» stops the server and removes its tools from the registry. Skills relying on them lose those actions.
