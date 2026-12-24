# Rotate a shared credential

1. Find the old entry in «Секреты». Identify all consumers before making changes. A rotation reminder does not renew a credential.
2. If the issuer allows overlap, issue a replacement and use «Создать секрет» with a distinguishable alias. Enter the value privately. Keep the old entry until verification.
3. Move one consumer at a time. For a provider change «API-токен», test and save. For MCP change the secret row in «Окружение» or «Заголовки», save and reconnect. For a plugin check the account's secret field and «Проверить подключение».
4. Test actual use with a harmless request. For failures restore the previous selection while it remains valid. When all consumers work, revoke the old credential at its issuer and remove the unused Studio entry.
5. If replacing in place, edit «Значение» and «Сохранить секрет». This affects all references to that entry. Retest every consumer.

«Секрет используется» means a reference still exists. Locate it before retrying deletion. If a credential has been exposed, prioritize revocation with its issuer and never ask the user to reproduce it.
