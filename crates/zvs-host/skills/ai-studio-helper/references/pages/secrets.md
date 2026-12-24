# «Секреты»

Use «Поиск секретов» to find the reusable credential by name. Choose «Создать секрет» for a new one. «Импорт .env» is disabled. Enter credentials directly into the form, never into a conversation.

- «Отображаемое имя» is the selector label other forms use. Give it a unique purpose and environment, up to 128 characters. Never include part of the key.
- «Значение» is the sensitive field. It is required for a new secret. A masked hint on an existing entry identifies a saved value. Leave the field blank for a metadata-only edit when optional.
- «Теги» aid organization and «Заметка» can record the owner or renewal process without sensitive data.
- «Напоминание о ротации» can be «Никогда», «Каждые 30 дней», «Каждые 60 дней», «Каждые 90 дней», «Каждые 180 дней» or «Каждый год». A reminder flags «Ротация просрочена». The issuer still has to issue a replacement.

Choose «Сохранить секрет». «Остаться» preserves the editing session when navigating away with unsaved changes. «Не сохранять» discards those changes.

Check usage before deletion through «Действия с секретом». «Секрет используется» identifies dependencies such as a provider, vector store, MCP server or integration. Reassign them and test before removing the old secret. «Журнал доступа» currently displays «Журнал доступа недоступен». Usage references are not an audit trail.
