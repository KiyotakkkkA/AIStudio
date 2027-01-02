# From first launch to a verified reply

1. Open «Чат» → «Новый чат» and check «Провайдер и модель». If a text model is available, choose it and skip setup. If «Модель не выбрана» appears, choose the route matching what the user already has.
2. For an API key, use the API connection guide. For a supported subscription or web login, use the account guide. For downloaded models or a running compatible server, see `references/usecases/local-server.md`. Offer local generation if the user has no credentials. Do not assume a paid subscription includes API credentials.
3. Return to «Чат». Choose «Провайдер» then «Модель». Leave attachments, folder access and knowledge sources empty for this test.
4. In «Сообщение» type “Reply with just the number of days in a week.” Use «Отправить» or Enter. A completed answer with 7 verifies text generation end to end. A successful connection check alone verifies less.
5. If the picker is empty, check saved text capability and selected models. If sending fails, use the provider diagnosis guide. Once the test works, add one feature at a time so failures can be isolated.
