# Connect a repository account

Choose «Плагины» → «Разработка» and open GitHub or GitLab. This supplies service actions. A local checkout for file editing is configured separately through «Рабочая папка».

1. Add a named account. For «Токен доступа» select a secret with the minimum required scope. For browser login choose «Войти» and complete authorization on the vendor site. If a device code expires, restart the flow.
2. Use «Проверить подключение» and finish connecting. In the account's repository picker use «Загрузить репозитории» and «Добавить репозиторий» for the intended owner and project. Check «Отслеживаемые репозитории» and save edits.
3. In «Чат» use / to select the plugin and intended account. Ask for a read-only check such as the titles of open issues in one repository. Verify the owner and project in the returned data.

If a project is absent, check the signed-in identity and repository access before expanding token scope. For a failed action inspect «Журнал» and its entry in «Инструменты». Confirm changes or publication separately.
