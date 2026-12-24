# Connect with an API key

Prerequisites are an issued API credential, the service's protocol and its API base address. Ask only for the provider family or a sanitized hostname. Keep the actual credential out of chat.

1. Open «Секреты» → «Создать секрет». Set «Отображаемое имя» to a recognizable alias such as Studio test. Paste the credential only into «Значение». Choose a renewal reminder if appropriate and click «Сохранить секрет». Verify the alias appears in «Поиск секретов».
2. Open «Провайдеры» → «Текст» → «Новое подключение». In «Тип подключения» choose «Совместимый с OpenAI (API)» or «Совместимый с Anthropic (API)» according to the service. Set «Название подключения».
3. Verify «Базовый адрес». The suggested OpenAI API base is https://api.openai.com/v1 and the Anthropic base is https://api.anthropic.com. For another vendor use its documented base including any required path. Never send a key to an unverified host.
4. In «API-токен» → «Выберите секрет» pick the alias. Keep «Генерация текста» selected under «Возможности». Click «Проверить связь».
5. Inspect the returned models. Choose an available text model and use «Сохранить подключение». In «Чат» → «Провайдер и модель» choose that connection and model, then send a short test.

If «Ключ отклонён» appears, check issuer, alias and destination before rotating a key. If the form asks for «Связанный аккаунт», recheck «Тип подключения».
