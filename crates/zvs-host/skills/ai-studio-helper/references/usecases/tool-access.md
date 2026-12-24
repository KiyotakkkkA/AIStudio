# Diagnose a tool call

1. If absent, check «Провайдеры» for «инструменты» on the selected model. In «Инструменты» reset filters and find the action by source. Reconnect a stopped MCP server, enable the intended plugin account or select the required / command.
2. If listed but unavailable, inspect «Разрешение», the access summary and the source. Verify the exact folder, site or application. A broad confirmation setting cannot restore a disconnected server.
3. In «Подтверждение действий», «Ручное подтверждение» asks for each agent action. «Подтверждение опасных действий» prompts for potentially dangerous ones. «Автоматическая проверка» uses «Модель-арбитр» and can fall back to manual review. «Без подтверждений» still honors configured restrictions. Avoid disabling checks as a troubleshooting shortcut.
4. For a pending request, inspect «Аргументы», target, command and side effects. In «Задачи» verify scope and expiry before «Разрешить» or «Отказать». For repeated prompts check «Параметры» → «Общие» → «Разрешения на действия» and whether the rule matches.
5. Retest one harmless operation. Expand «Основание запуска» where available to see which decision applied. For incorrect parameters compare «Входная схема» with actual arguments.
