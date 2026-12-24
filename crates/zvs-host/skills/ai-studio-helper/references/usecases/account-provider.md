# Connect a vendor account

1. Go to «Провайдеры» → «Аккаунты» → «Войти». In «Выберите вендора» select the intended service. If asked «Заменить привязанный аккаунт?», stop and confirm the intended identity. Only one session per vendor is supported. Existing connections can lose their binding.
2. For OpenAI authorize the ChatGPT subscription on the vendor site in the system browser. GitHub Copilot requires GitHub Copilot CLI. For Qwen or Z.ai enable «Параметры» → «Браузер» → «Встроенный браузер» and complete sign-in there. Enter codes and credentials only in the vendor flow.
3. Return to «Аккаунты». Check «Состояние», «Сессия» and «Проверить сессию». Look for a linked state. «Почта не раскрыта вендором» alone does not imply failure.
4. In «Чат» use the offered shortcut for the linked account if present. Otherwise open «Провайдеры» → «Текст» → «Новое подключение». Pick the matching account family, set «Название подключения», choose «Связанный аккаунт» and verify «Генерация текста».
5. «Проверить связь», select an available model and «Сохранить подключение». Choose it in «Провайдер и модель» and test a short message.

If the session is active but the picker is empty, check «Подключения» on the account card. A login can exist before any provider uses it.
