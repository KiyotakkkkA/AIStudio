# Add a local MCP server

1. Obtain the trusted server's launch instructions. Check «Параметры» → «Компоненты» for the required Node.js or uv runtime. Verify «Подключено» before configuring a command that depends on it.
2. Open «Коннекторы» → «Каталог» for a matching preset or «Добавить сервер» for a blank form. Set «Имя», «Транспорт» to stdio and «Запуск» to «Вручную» for initial testing.
3. Put only the executable in «Команда». Put the remaining arguments in «Аргументы», quoting paths containing spaces. Review any package that the command would download or run. Limit directory access to the intended project.
4. In «Окружение» add required variable names. For credentials select «Брать значение из секрета» and the existing alias. Check «Включён», use «Проверить связь» and «Сохранить».
5. Connect the saved server if stopped. Verify «Подключён» and look for its tools in «Инструменты» → «MCP-серверы». Try a read-only action.

If the handshake fails, check executable discovery, argument quoting, missing environment rows and the server journal. Verify the program actually speaks MCP over stdio. A successful runtime installation alone cannot confirm that.
