# Add a remote MCP server

Use the endpoint supplied by the server administrator. Verify the service identity and intended access before providing authentication. Prefer HTTPS for a remote service.

1. In «Коннекторы» choose «Добавить сервер». Set «Имя», «Транспорт» to http and «Адрес» to the full MCP URL, including the documented path.
2. Under «Заголовки» use the exact header name the service expects. For sensitive values choose «Брать значение из секрета» and the appropriate alias. Follow the required value format without putting tokens in chat or the URL.
3. Choose «Вручную» for testing, enable the server, run «Проверить связь» and «Сохранить». Complete «Войти» if the server requires interactive authorization.
4. Check the live connection and exposed tool names. Test a harmless read, then decide whether «При запуске приложения» is appropriate.

For «Нужна повторная авторизация» renew login. For a connection error check URL, network, required header and journal. If the server connects but a call is denied, inspect the individual tool's permission.
