# «Параметры» → «Общие»

## «Работа приложения»

- «Автозапуск» starts Studio at Windows sign-in. «Значок в области уведомлений» keeps it running in the notification area after the window closes. Change the latter if closing the window leaves the app active.
- «Лимит вызовов инструментов на ответ» applies to one model response. Choose «Ограниченно» and set «Число вызовов» from 1 to 200 for a predictable stopping point. «Без ограничений» removes this particular cap. It does not grant access or increase context size.
- «Использование песочницы при выполнении команд» sets the boundary for commands. «Только чтение» suits inspection. «Запись в проект» allows changes in the project. «Без песочницы» removes sandbox isolation. Check the working folder and requested operation before broadening access.

## Permissions

«Разрешения рабочих папок» lists directory grants. Search with «Поиск папок», compare «Постоянные» and «В диалогах», inspect linked conversations and last use, then use «Отозвать» for the intended grant. Check remaining conversation grants separately.

«Разрешения на действия» stores rules for commands and file changes. Inspect the scope and any «не действует» marker. «Удалить правило» removes one rule. Review a group of proposed changes before «Подтвердить» because they take effect immediately.

«Модель-арбитр» evaluates actions outside rules under «Автоматическая проверка». Select «Провайдер» and «Модель» from enabled text providers. «Сбросить» clears the choice. The conversation's «Подтверждение действий» determines when review occurs. An automatic check can still request manual input.

## «Взаимодействие с ассистентом»

«Модель для сводок» creates conversation summaries and short recaps. In «Предпочтительные модели» order up to five provider/model pairs with «Выше» and «Ниже». The first available entry wins, falling back to the conversation model. Choose providers appropriate for the conversation content.

«Автоматическое сжатие» compresses the conversation above 80% of available context. Preserve exact requirements in a note before long work. «Краткие итоги» summarizes requests involving tools or goal mode. These recaps serve a different purpose from freeing context.

## «Делегирование задач»

«Субагенты» allows separate tasks. Open «Настройки субагентов» for its own «Предпочтительные модели» list of up to five entries. Use «Добавить» after choosing a provider and model. Reorder or use «Удалить модель из списка». The same first-available and conversation fallback apply. «Лимит параллельных субагентов» accepts 1–4, default 2. Account models run sequentially. A queued task may simply be waiting for a slot.
