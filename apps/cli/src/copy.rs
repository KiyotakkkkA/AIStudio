pub const TITLE: &str = "AI Studio CLI";
pub const SUBTITLE: &str = "Консольная версия";
pub const CONNECTING: &str = "Запуск AI Studio CLI…";
pub const APP_UNREACHABLE: &str = "Не удалось установить соединение с AI Studio Desktop";
pub const PROTOCOL_MISMATCH: &str = "Версии консольного клиента и AI Studio Desktop несовместимы";
pub const BROWSER_DISCONNECTED: &str = "Нет соединения с интегрированным браузером приложения";
pub const HOST_RETRY: &str = "Нажмите Enter для повторного запуска";
pub const DISCONNECTED: &str = "Соединение с приложением потеряно";
pub const BOOT_FAILED: &str = "Не удалось открыть данные AI Studio CLI";
pub const NO_TERMINAL: &str = "Консольная версия работает только в интерактивном терминале";
pub const USAGE_COMMANDS: &str = "Использование";
pub const USAGE_UNKNOWN: &str = "Неизвестный аргумент";
pub const USAGE_MCP_SHORT: &str = "подключить MCP-сервер";
pub const USAGE_MCP_MORE: &str = "Подробнее о подключении MCP-серверов: aistudio mcp --help";
pub const USAGE_MCP: &str =
    "Подключение MCP-сервера (в сессии — /mcp add, сведения о сервере — /mcp inspect <имя>):
  <адрес> вида http:// или https:// подключает http-сервер; если сервер требует вход,
  открывается браузер. Иначе первое слово — команда stdio-сервера, остальные — её аргументы.
  Ключи указываются до имени сервера:
  -e, --env КЛЮЧ=значение        переменная окружения stdio-сервера
  -H, --header \"Имя: значение\"   заголовок http-сервера
  Сервер запускается сразу после добавления. Секреты из хранилища подключаются
  только в приложении.

Примеры:
  aistudio mcp add docs https://mcp.example.com/mcp
  aistudio mcp add -e ROOT=D:\\work files npx -y @modelcontextprotocol/server-filesystem D:\\work";
pub const USAGE_RESUME_MISSING: &str = "После --resume укажите идентификатор диалога";
pub const USAGE_RESUME_INVALID: &str = "Недопустимый идентификатор диалога";
pub const RESUME_HINT: &str = "Продолжить этот диалог";

pub const ACCESS_TITLE: &str = "Доступ к папке";
pub const ACCESS_BODY: &str =
    "Диалоги этой сессии будут работать с файлами в папке. Разрешить доступ?";
pub const ACCESS_CONVERSATION: &str = "Разрешить для этого диалога";
pub const ACCESS_ALWAYS: &str = "Разрешить всегда";
pub const ACCESS_DENY: &str = "Отказать и выйти";
pub const ACCESS_SAVING: &str = "Сохранение доступа к папке…";
pub const ACCESS_SAVE_FAILED: &str = "Не удалось сохранить доступ к папке";
pub const ACCESS_DENIED: &str = "Доступ к папке не предоставлен. Сессия завершена.";

pub const INPUT_PLACEHOLDER: &str = "Сообщение…";
pub const WORKSPACE: &str = "Рабочая папка";
pub const MODEL: &str = "Модель";
pub const NO_MODEL: &str = "не выбрана";
pub const NO_PROVIDER: &str =
    "Нет включённого провайдера с текстовыми моделями. Подключение — /connect.";

pub const YOU: &str = "Вы";
pub const REASONING: &str = "Рассуждение";
pub const WORKING: &str = "Обработка запроса";
pub const CANCELLING: &str = "Остановка…";
pub const CANCELLED: &str = "Запрос остановлен";
pub const FAILED: &str = "Не удалось получить ответ";
pub const NEW_CHAT: &str = "Новый диалог в этой папке";
pub const CHAT_CLEARED: &str = "Экран очищен";

pub const HINT_IDLE: &str =
    "Enter — отправить · ? — сочетания клавиш · Esc Esc — выход · PgUp/PgDn — прокрутка";
pub const HINT_RUNNING: &str = "Enter — в очередь · Esc — остановить · PgUp/PgDn — прокрутка";
pub const HINT_PROMPT: &str = "↑/↓ — выбор · Enter — подтвердить · Esc — отклонить";
pub const HINT_PALETTE: &str = "↑/↓ — выбор · Tab — дополнить · Enter — выполнить · Esc — закрыть";
pub const COPIED: &str = "Скопировано в буфер обмена";
pub const COPY_FAILED: &str = "Не удалось скопировать текст";
pub const EXIT_AGAIN: &str = "Нажмите Esc ещё раз для выхода";

pub const APPROVAL_TITLE: &str = "Требуется подтверждение";
pub const APPROVE: &str = "Разрешить";
pub const APPROVE_ALWAYS_HERE: &str = "Разрешить всегда в этой папке";
pub const APPROVE_ALWAYS_EVERYWHERE: &str = "Разрешить всегда";
pub const APPROVE_FILES_HERE: &str = "Разрешить такие изменения во всей папке";
pub const APPROVE_FILES_EXACT: &str = "Разрешить всегда для этих файлов";
pub const DENY: &str = "Отклонить";
pub const RULE_ADDED: &str = "Добавлено правило";
pub const COMMAND: &str = "Команда";
pub const IN_FOLDER: &str = "Папка";
pub const CHANGES: &str = "Изменения";

pub const FOLDER_REQUEST_TITLE: &str = "Запрос доступа к папке";
pub const FOLDER_ONCE: &str = "Разрешить один раз";
pub const FOLDER_CONVERSATION: &str = "Разрешить для этого диалога";
pub const FOLDER_ALWAYS: &str = "Разрешить всегда";

pub const VERIFY_TITLE: &str = "Проверка браузера";
pub const VERIFY_BODY: &str = "Провайдер запросил проверку браузера. Завершите проверку в открытом окне для продолжения ответа.";
pub const VERIFY_SITE: &str = "Сайт";
pub const CONSENT_PENDING: &str = "Ожидает подтверждения в приложении";
pub const HINT_VERIFY: &str = "Enter — показать окно проверки · Esc — остановить ответ";

pub const SHELL_MODE: &str = "Командная строка";
pub const HINT_SHELL: &str = "Enter — выполнить в рабочей папке · Esc — очистить";
pub const HINT_SHELL_RUNNING: &str = "Esc — остановить команду";
pub const SHELL_RUNNING: &str = "выполняется";
pub const SHELL_DONE: &str = "завершено";
pub const SHELL_EXIT: &str = "код выхода";
pub const SHELL_STOPPED: &str = "остановлено";
pub const SHELL_FAILED: &str = "Не удалось запустить команду";
pub const SHELL_BUSY: &str = "Команда выполняется. Esc — остановить";

pub const QUESTION_TITLE: &str = "Вопрос";
pub const QUESTION_OTHER: &str = "Другой вариант";
pub const QUESTION_TEXT_HINT: &str = "Enter — отправить ответ";
pub const QUESTION_MULTI_HINT: &str = "Пробел — отметить · Enter — далее · Esc — пропустить";
pub const QUESTION_SKIPPED: &str = "Вопрос пропущен";

pub const TOOL_RUNNING: &str = "выполняется";
pub const TOOL_AWAITING_APPROVAL: &str = "ожидание подтверждения";
pub const TOOL_AWAITING_ANSWER: &str = "ожидание ответа";
pub const TOOL_SUCCEEDED: &str = "выполнено";
pub const TOOL_FAILED: &str = "ошибка";
pub const TOOL_REFUSED: &str = "запрещено";
pub const TOOL_DENIED: &str = "отклонено";
pub const TOOL_CANCELLED: &str = "отменено";
pub const ARGUMENTS: &str = "Аргументы";
pub const RESULT: &str = "Результат";
pub const TRUNCATED: &str = "Результат сокращён";
pub const MORE_LINES: &str = "ещё строк:";

pub const COMMANDS_TITLE: &str = "Команды";
pub const HELP_TITLE: &str = "Справка";
pub const UNKNOWN_COMMAND: &str = "Неизвестная команда";
pub const BUSY: &str = "Обработка запроса. Esc — остановить";

pub const CMD_HELP: &str = "Список команд и клавиш";
pub const CMD_RENAME: &str = "Переименовать открытый диалог";
pub const CMD_PIN: &str = "Закрепить или открепить открытый диалог";
pub const CMD_BRANCH: &str = "Создать ветку открытого диалога";
pub const RENAME_USAGE: &str = "Укажите название диалога: /rename <название>";
pub const BRANCH_USAGE: &str = "Укажите идентификатор сообщения: /branch [идентификатор]";
pub const BRANCH_EMPTY: &str = "В диалоге нет завершённых сообщений";
pub const BRANCH_CREATED: &str = "Ветка создана";
pub const DIALOG_RENAMED: &str = "Диалог переименован";
pub const DIALOG_PINNED: &str = "Диалог закреплён";
pub const DIALOG_UNPINNED: &str = "Диалог откреплён";
pub const CMD_NEW: &str = "Начать новый диалог в этой папке";
pub const CMD_CLEAR: &str = "Очистить экран";
pub const CMD_EXIT: &str = "Завершить сессию";
pub const CMD_MODELS: &str = "Провайдеры и модели";
pub const CMD_CONNECT: &str = "Подключение провайдера";
pub const CMD_DESKTOP: &str = "Открыть диалог в приложении";
pub const CONNECT_TITLE: &str = "Подключение провайдера";
pub const CONNECT_LINKING: &str = "Вход в аккаунт";
pub const CONNECT_CANCEL_HINT: &str = "Esc — отменить";
pub const CONNECT_LINKED: &str = "подключён. Модель доступна через /models";
pub const CONNECT_CONNECTED: &str = "подключён";
pub const CONNECT_HINT_BROWSER: &str = "Вход во встроенном браузере приложения";
pub const CONNECT_HINT_OPENAI: &str = "Вход в системном браузере";
pub const CONNECT_HINT_COPILOT: &str = "Требуется GitHub Copilot CLI";
pub const DESKTOP_OPENED: &str = "Диалог открыт в приложении";
pub const DESKTOP_NO_CONVERSATION: &str = "Нет открытого диалога. Выбор диалога — /resume.";
pub const DESKTOP_FAILED: &str = "Не удалось открыть приложение AI Studio Desktop";
pub const COPILOT_EFFORT_LOW: &str = "Низкое";
pub const COPILOT_EFFORT_HIGH: &str = "Высокое";
pub const COPILOT_EFFORT_LOW_HINT: &str = "Низкий уровень рассуждения";
pub const COPILOT_EFFORT_AUTO_HINT: &str = "Уровень рассуждения по умолчанию для выбранной модели";
pub const COPILOT_EFFORT_HIGH_HINT: &str = "Высокий уровень рассуждения";
pub const CMD_RESUME: &str = "Продолжить диалог этой папки";
pub const CMD_STATUS: &str = "Активность";
pub const ACTIVITY_TITLE: &str = "Активность";
pub const ACTIVITY_FAILED: &str = "Не удалось загрузить активность.";
pub const ACTIVITY_TOTAL: &str = "За всё время";
pub const ACTIVITY_PEAK: &str = "Пик за день";
pub const ACTIVITY_LONGEST_TURN: &str = "Самый долгий ответ";
pub const ACTIVITY_LONGEST_STREAK: &str = "Самая длинная серия";
pub const ACTIVITY_CURRENT_STREAK: &str = "Текущая серия";
pub const ACTIVITY_DAY_LABELS: [&str; 7] = ["пн ", "   ", "ср ", "   ", "пт ", "   ", "   "];
pub const ACTIVITY_LESS: &str = "Меньше";
pub const ACTIVITY_MORE: &str = "Больше";
pub const ACTIVITY_MONTHS: [&str; 12] = [
    "янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек",
];
pub const CMD_CONTEXT: &str = "Заполнение контекста";
pub const CMD_DESKTOP_DIALOG: &str = "Открыть текущий диалог в приложении";
pub const CMD_SKILLS_INSPECT: &str = "Просмотреть сведения о навыке";
pub const SKILL_NOT_FOUND: &str = "Навык не найден";
pub const SKILL_INSPECT_USAGE: &str = "Укажите название навыка: /skills inspect <название>";
pub const CMD_SKILLS: &str = "Навыки";
pub const CMD_PROCESSES: &str = "Фоновые процессы агента";
pub const CMD_NOTES: &str = "Заметки диалога";
pub const CMD_GOAL: &str = "Работа над целью: <цель>";
pub const CMD_GOAL_STOP: &str = "Остановить цель";
pub const CMD_GOAL_CONTINUE: &str = "Продолжить приостановленную цель";
pub const GOAL_HINT: &str = "Укажите цель после команды: /goal <цель>";
pub const GOAL_RUNNING: &str = "Выполняется работа над целью. /goal stop или Ctrl+C — остановить";
pub const GOAL_NOT_STOPPABLE: &str = "Нет выполняемой или приостановленной цели";
pub const GOAL_NOT_PAUSED: &str = "Нет приостановленной цели";
pub const GOAL_STOP_CONFIRM: &str = "Нажмите Ctrl+C ещё раз, чтобы остановить цель";
pub const GOAL_STOPPING: &str = "Остановка цели…";
pub const GOAL_STOPPED: &str = "Цель остановлена";
pub const GOAL_PAUSED: &str = "Цель приостановлена";
pub const GOAL_FAILED: &str = "Цель завершилась ошибкой";
pub const GOAL_CONTINUED: &str = "Работа над целью продолжена";
pub const GOAL_DONE: &str = "Цель достигнута";
pub const GOAL_EVIDENCE: &str = "Подтверждение";
pub const GOAL_FOOTER: &str = "Цель";
pub const GOAL_REASON_ROUNDS: &str = "исчерпан лимит раундов";
pub const GOAL_REASON_TOKENS: &str = "исчерпан лимит токенов";
pub const GOAL_REASON_MINUTES: &str = "исчерпан лимит времени";
pub const GOAL_REASON_REPETITION: &str = "повторяющиеся вызовы";
pub const GOAL_REASON_RESTART: &str = "приложение было перезапущено";
pub const GOAL_REASON_ERROR: &str = "обработка запроса завершилась ошибкой";
pub const CMD_MCP: &str = "MCP-серверы";
pub const CMD_MCP_ADD: &str = "Подключить MCP-сервер: <имя> <адрес | команда [аргументы]>";
pub const CMD_MCP_INSPECT: &str = "Сведения о сервере и его инструменты: <имя>";
pub const CMD_PERMISSIONS: &str = "Режим подтверждения действий";
pub const CMD_SHORTCUTS: &str = "Сочетания клавиш и их переназначение";
pub const CMD_STOP_SUBAGENT: &str = "Остановить последнего запущенного субагента";
pub const SUBAGENT_NONE: &str = "Нет выполняющихся субагентов";
pub const SUBAGENT_STOPPING: &str = "Остановка субагента…";
pub const SUBAGENT_TITLE: &str = "Субагент";
pub const SUBAGENT_EXPLORE: &str = "Исследование";
pub const SUBAGENT_GENERAL: &str = "Общая задача";
pub const SUBAGENT_RUNNING: &str = "Выполняется";
pub const SUBAGENT_QUEUED: &str = "В очереди";
pub const SUBAGENT_PARTIAL: &str = "Частичный результат";
pub const SUBAGENT_STOPPED: &str = "Остановлен";
pub const SUBAGENT_FAILED: &str = "Ошибка";
pub const SUBAGENT_DONE: &str = "Завершён";
pub const SUBAGENT_REPORT: &str = "Отчёт";

pub fn subagent_title(label: &str) -> String {
    format!("{SUBAGENT_TITLE}: {label}")
}
pub const CMD_EFFORT: &str = "Режим рассуждения";
pub const CMD_THEME: &str = "Тема оформления";

pub const THEME_TITLE: &str = "Тема оформления";
pub const THEME_CURRENT: &str = "текущая";
pub const THEME_SET: &str = "Тема изменена";
pub const THEME_SAVE_FAILED: &str = "Не удалось сохранить тему оформления";
pub const THEME_EMBER: &str = "Янтарь";
pub const THEME_GRAPHITE: &str = "Графит";
pub const THEME_MOSS: &str = "Мох";
pub const THEME_DUSK: &str = "Сумерки";
pub const THEME_FROST: &str = "Иней";
pub const THEME_HINT_EMBER: &str = "Тёплая оранжевая гамма. Тема по умолчанию.";
pub const THEME_HINT_GRAPHITE: &str = "Нейтральная серая гамма с синим акцентом.";
pub const THEME_HINT_MOSS: &str = "Приглушённая зелёная гамма.";
pub const THEME_HINT_DUSK: &str = "Фиолетовая гамма.";
pub const THEME_HINT_FROST: &str = "Холодная бирюзовая гамма.";
pub const HINT_THEME: &str = "↑/↓ — предпросмотр · Enter — применить · Esc — отмена";

pub const EFFORT_TITLE: &str = "Режим рассуждения";
pub const EFFORT_FAST: &str = "Быстрый";
pub const EFFORT_AUTO: &str = "Авто";
pub const EFFORT_THINKING: &str = "Рассуждение";
pub const EFFORT_HINT_FAST: &str = "Ответ без этапа рассуждения.";
pub const EFFORT_HINT_AUTO: &str = "Рассуждение используется при необходимости.";
pub const EFFORT_HINT_THINKING: &str = "Рассуждение перед каждым ответом.";
pub const EFFORT_SET: &str = "Режим рассуждения изменён";
pub const EFFORT_CURRENT: &str = "текущий";
pub const EFFORT_UNSUPPORTED: &str = "Модель не поддерживает выбор режима рассуждения";

pub const KEYS_TITLE: &str = "Клавиши";
pub const KEYS: &[(&str, &str)] = &[
    ("/", KEY_COMMANDS),
    ("@", KEY_ATTACH),
    ("?", KEY_HELP),
    ("!", KEY_SHELL),
    ("Enter", "отправить сообщение"),
    ("Shift+Enter", "новая строка"),
    ("Ctrl+A", KEY_SELECT_ALL),
    ("Ctrl+← / Ctrl+→", KEY_WORD_MOVE),
    ("Ctrl+Backspace", KEY_DELETE_WORD),
    ("↑ / ↓", "история ввода"),
    ("Esc", "остановить ответ"),
    ("Esc Esc", "выйти"),
    ("Колесо, PgUp / PgDn", "прокрутка"),
    ("Выделение мышью", "скопировать текст"),
    ("Ctrl+C", "скопировать выделение или выйти"),
];

pub const SHORTCUTS_TITLE: &str = "Сочетания клавиш";
pub const KEYS_COMPOSE: &str = "Ввод";
pub const KEYS_SESSION: &str = "Сеанс";
pub const KEYS_TRANSCRIPT: &str = "Просмотр";
pub const KEY_COMMANDS: &str = "Команды";
pub const KEY_ATTACH: &str = "Добавить вложение";
pub const KEY_HELP: &str = "Показать сочетания клавиш";
pub const KEY_SELECT_ALL: &str = "Выделить весь ввод";
pub const KEY_WORD_MOVE: &str = "Перейти по словам";
pub const KEY_DELETE_WORD: &str = "Удалить слово слева";
pub const KEY_SHELL: &str = "Команда в рабочей папке";
pub const KEY_NEWLINE: &str = "Новая строка";
pub const KEY_QUEUE: &str = "Выбор в очереди";
pub const KEY_QUEUE_SEND: &str = "Отправить очередь сейчас";
pub const KEY_HISTORY: &str = "История ввода";
pub const KEY_COMPLETE: &str = "Дополнить команду";
pub const KEY_CLEAR_INPUT: &str = "Очистить строку";
pub const KEY_SEND: &str = "Отправить сообщение";
pub const KEY_STOP: &str = "Остановить ответ";
pub const KEY_NEW_CHAT: &str = "Новый диалог";
pub const KEY_MODELS: &str = "Модели";
pub const KEY_EFFORT: &str = "Режим рассуждения";
pub const KEY_RESUME: &str = "Продолжить диалог";
pub const KEY_PERMISSIONS: &str = "Подтверждение действий";
pub const KEY_QUIT: &str = "Выход";
pub const KEY_DETAILS: &str = "Подробности инструментов";
pub const KEY_SCROLL: &str = "Прокрутка";
pub const KEY_CLEAR_SCREEN: &str = "Очистить экран";
pub const KEY_CONTEXT: &str = "Контекст";
pub const KEY_MOUSE: &str = "Мышь";
pub const KEY_COPY: &str = "Выделить и скопировать";
pub const KEYS_CUSTOMIZE: &str = "переназначить";
pub const KEYS_THEME: &str = "тема оформления";
pub const HINT_KEYS: &str = "? / Esc — закрыть";
pub const SHORTCUT_COLUMN_KEYS: &str = "Сочетание";
pub const SHORTCUT_COLUMN_ACTION: &str = "Действие";
pub const SHORTCUT_DETAILS: &str = "Показать или скрыть подробности инструментов";
pub const SHORTCUT_QUEUE_PREVIOUS: &str = "Выбрать предыдущее сообщение в очереди";
pub const SHORTCUT_QUEUE_NEXT: &str = "Выбрать следующее сообщение в очереди";
pub const SHORTCUT_QUEUE_EDIT: &str = "Изменить выбранное сообщение в очереди";
pub const SHORTCUT_QUEUE_REMOVE: &str = "Удалить выбранное сообщение из очереди";
pub const SHORTCUT_QUEUE_SEND: &str = "Отправить все сообщения из очереди сейчас";

pub const QUEUE_TITLE: &str = "Очередь";
pub const QUEUE_SENDING: &str = "отправка после текущего шага";
pub const QUEUE_SELECT: &str = "выбор";
pub const QUEUE_EDIT: &str = "изменить";
pub const QUEUE_REMOVE: &str = "удалить";
pub const QUEUE_SEND: &str = "отправить все сейчас";
pub const QUEUE_ADDED: &str = "Сообщение добавлено в очередь";
pub const QUEUE_FULL: &str = "В очереди допускается не более 10 сообщений";
pub const QUEUE_EMPTY: &str = "Очередь пуста";
pub const QUEUE_EDITING: &str = "Изменение сообщения в очереди: Enter — сохранить, Esc — отмена";
pub const QUEUE_SAVED: &str = "Сообщение в очереди изменено";

pub fn queued(count: usize) -> String {
    crate::format::plural(count as u64, "сообщение", "сообщения", "сообщений")
}
pub const SHORTCUT_CLEAR_INPUT: &str = "Очистить строку ввода";
pub const SHORTCUT_NONE: &str = "не назначено";
pub const SHORTCUT_PRESS: &str = "нажмите сочетание…";
pub const SHORTCUTS_RESET: &str = "Восстановить сочетания по умолчанию";
pub const SHORTCUT_SET: &str = "Назначено";
pub const SHORTCUT_MOVED: &str = "снято с действия";
pub const SHORTCUT_REMOVED: &str = "Сочетание удалено";
pub const SHORTCUT_INVALID: &str =
    "Допустимы сочетания Ctrl или Alt с буквой, стрелкой или Enter, а также клавиши F1–F12";
pub const SHORTCUT_RESERVED: &str =
    "Это сочетание используется терминалом и не может быть назначено";
pub const SHORTCUTS_RESTORED: &str = "Восстановлены сочетания по умолчанию";
pub const SHORTCUTS_SAVE_FAILED: &str = "Не удалось сохранить сочетания клавиш";
pub const HINT_CAPTURE: &str = "Нажмите новое сочетание · Backspace — удалить · Esc — отмена";

pub const MODE: &str = "Подтверждение действий";
pub const MODE_ALWAYS_ASK: &str = "Всегда спрашивать";
pub const MODE_SAFETY_ASK: &str = "Только опасные действия";
pub const MODE_AUTO_BYPASS: &str = "Автопроверка";
pub const MODE_NO_RESTRICTIONS: &str = "Без ограничений";
pub const RECOMMENDED: &str = "рекомендуется";
pub const QUESTION_PROGRESS: &str = "из";

pub const SEARCH_PLACEHOLDER: &str = "Поиск…";
pub const LIST_NAME: &str = "Название";
pub const LIST_STATUS: &str = "Статус";
pub const LIST_SOURCE: &str = "Источник";
pub const LIST_FILES: &str = "Файлы";
pub const LIST_TRANSPORT: &str = "Транспорт";
pub const LIST_DESCRIPTION: &str = "Описание";
pub const TOOL_READ_ACTION: &str = "Чтение";
pub const TOOL_LIST_ACTION: &str = "Список файлов";
pub const TOOL_EDIT_ACTION: &str = "Изменение файлов";
pub const LOADING: &str = "Загрузка…";
pub const NOTHING_FOUND: &str = "Ничего не найдено";
pub const HINT_PANEL: &str =
    "↑/↓ выбор · Enter действие · Пробел подробности · Tab вкладки · Esc назад";
pub const HINT_DETAIL: &str = "Esc назад · ↑/↓ прокрутка · PgUp/PgDn страница";
pub const HINT_REFERENCE_COMMANDS: &str = "↑/↓ выбор · Enter вставить · Tab клавиши · Esc закрыть";
pub const HINT_REFERENCE_KEYS: &str = "↑/↓ выбор · Enter переназначить · Tab команды · Esc закрыть";
pub const HINT_ATTACHMENTS: &str = "↑/↓ выбор · Enter добавить · Esc закрыть";
pub const SKILL_AUTHOR: &str = "Автор";
pub const SKILL_VERSION: &str = "Версия";
pub const SKILL_INSTRUCTIONS: &str = "Инструкции";
pub const TAB_ALL: &str = "Все";

pub const MODELS_TITLE: &str = "Модели";
pub const MODEL_SELECTED: &str = "Выбрана модель";
pub const MODEL_CURRENT: &str = "текущая";
pub const CONTEXT_WINDOW: &str = "Окно контекста";
pub const UNAVAILABLE: &str = "недоступна";

pub const RESUME_TITLE: &str = "Диалоги этой папки";
pub const TAB_RECENT: &str = "Недавние";
pub const TAB_PINNED: &str = "Закреплённые";
pub const RESUMED: &str = "Диалог продолжен";
pub const NO_CONVERSATIONS: &str = "В этой папке нет диалогов";

pub const CONTEXT_TITLE: &str = "Контекст";
pub const TAB_SUMMARY: &str = "Сводка";
pub const TAB_TOOLS: &str = "Инструменты";
pub const CONTEXT_USED: &str = "Занято";
pub const CONTEXT_SYSTEM: &str = "Системный промпт";
pub const CONTEXT_TOOLS: &str = "Описания инструментов";
pub const CONTEXT_HISTORY: &str = "История";
pub const CONTEXT_RESERVED: &str = "Резерв для ответа";
pub const CONTEXT_FREE: &str = "Свободно";
pub const CONTEXT_TRIMMED: &str = "Сокращено сообщений";
pub const LIMIT_USED: &str = "использовано";
pub const LIMIT_RESETS: &str = "Обновится";
pub const CONTEXT_NEEDS_MODEL: &str = "Модель не выбрана. Выбор модели — /models.";

pub const SKILLS_TITLE: &str = "Навыки";
pub const PROCESSES_TITLE: &str = "Фоновые процессы";
pub const PROCESS_OUTPUT_TITLE: &str = "Детали процесса";
pub const PROCESS_STATUS: &str = "Статус";
pub const PROCESS_RUNTIME: &str = "Время работы";
pub const PROCESS_COMMAND: &str = "Команда";
pub const PROCESS_FOLDER: &str = "Папка";
pub const PROCESS_EXIT_CODE: &str = "Код выхода";
pub const PROCESS_OUTPUT_HEADING: &str = "Вывод";
pub const TAB_RUNNING: &str = "Работают";
pub const PROCESSES_EMPTY: &str = "Фоновых процессов нет";
pub const PROCESS_OUTPUT_EMPTY: &str = "Вывода нет";
pub const PROCESS_STOP_CONFIRM_KEY: &str = "Нажмите x ещё раз, чтобы остановить процесс";
pub const PROCESSES_NO_CONVERSATION: &str = "Нет открытого диалога";
pub const NOTES_TITLE: &str = "Заметки";
pub const NOTE_TITLE: &str = "Заметка";
pub const NOTES_EMPTY: &str = "Заметок нет";
pub const NOTE_SOURCE: &str = "Заметка";
pub const NOTE_INVALID: &str = "ошибка";
pub const NOTE_REMOVED: &str = "Заметка удалена";
pub const NOTE_DELETE_CONFIRM: &str =
    "Повторное нажатие Delete удалит заметку без возможности восстановления";
pub const NOTE_CONTEXT: &str = "Контекст";
pub const NOTE_READ_WHEN: &str = "Условия чтения";
pub const NOTE_UPDATE_WHEN: &str = "Условия обновления";
pub const NOTE_DELETE_WHEN: &str = "Условия удаления";
pub const NOTE_UPDATED: &str = "Изменена";
pub const HINT_NOTES: &str = "↑/↓ — выбор · Enter — открыть · Delete — удалить · Esc — закрыть";
pub const HINT_NOTE: &str = "← — к списку · ↑/↓ — прокрутка · Delete — удалить · Esc — закрыть";
pub const PROCESS_STOP_CONFIRM: &str = "Нажмите Delete ещё раз, чтобы остановить процесс";
pub const PROCESS_STOPPED: &str = "Процесс остановлен";
pub const PROCESS_RUNNING: &str = "выполняется";
pub const PROCESS_STOPPED_STATE: &str = "остановлен";
pub const PROCESS_FAILED: &str = "ошибка";
pub const PROCESS_TIMED_OUT: &str = "превышено время";
pub const PROCESS_EXITED: &str = "завершён";
pub const PROCESS_IN_BACKGROUND: &str = "в фоне";
pub const PROCESS_ENDED_EVENT: &str = "Фоновый процесс завершён";
pub const PROCESS_NO_CODE: &str = "нет";

pub fn process_event(event: &zvs_contract::ChatEventDto) -> String {
    let lines: Vec<String> = event
        .shells
        .iter()
        .map(|ended| {
            let code = ended
                .shell
                .exit_code
                .map_or_else(|| PROCESS_NO_CODE.to_owned(), |code| code.to_string());
            format!(
                "{PROCESS_ENDED_EVENT}: {} · код выхода {code}",
                ended.shell.argv.join(" ")
            )
        })
        .collect();
    lines.join("\n")
}
pub const PROCESS_TRUNCATED: &str = "Начало вывода удалено";
pub const HINT_PROCESSES: &str =
    "↑/↓ — выбор · ←/→ — вкладки · Enter — вывод · Delete — остановить · Esc — закрыть";
pub const HINT_PROCESS_OUTPUT: &str =
    "← — назад · Esc/Enter/Space — закрыть · x — остановить · ↑/↓ — прокрутка · End — следить";
pub const TAB_ENABLED: &str = "Включённые";
pub const TAB_DISABLED: &str = "Выключенные";
pub const SKILL_ON: &str = "включён";
pub const SKILL_OFF: &str = "выключен";
pub const SKILL_INVALID: &str = "содержит ошибки";
pub const SKILL_ENABLED: &str = "Навык включён";
pub const SKILL_DISABLED: &str = "Навык выключен";
pub const SOURCE_LOCAL: &str = "локальный";
pub const SOURCE_IMPORTED: &str = "импортированный";
pub const SOURCE_BUNDLED: &str = "встроенный";

pub const MCP_TITLE: &str = "MCP-серверы";
pub const TAB_CONNECTED: &str = "Подключённые";
pub const TAB_STOPPED: &str = "Остановленные";
pub const MCP_DISABLED: &str = "выключен";
pub const MCP_STOPPED: &str = "остановлен";
pub const MCP_STARTING: &str = "запуск";
pub const MCP_CONNECTED: &str = "подключён";
pub const MCP_FAILED: &str = "ошибка";
pub const MCP_STARTED: &str = "Сервер запущен";
pub const MCP_HALTED: &str = "Сервер остановлен";
pub const MCP_SIGN_IN_REQUIRED: &str = "требуется вход";
pub const MCP_SIGN_IN_HINT: &str = "Enter — войти через браузер";
pub const MCP_EMPTY: &str = "MCP-серверов нет. Подключение — /mcp add.";
pub const MCP_SERVER: &str = "Сервер";
pub const MCP_ADDING: &str = "Подключение сервера";
pub const MCP_STARTING_SERVER: &str = "Запуск сервера";
pub const MCP_NOT_STARTED: &str = "добавлен, но не запущен";
pub const MCP_SIGNING_IN: &str = "Вход на сервер";
pub const MCP_IN_BROWSER: &str = "в браузере";
pub const MCP_SIGNED_IN: &str = "Вход выполнен";
pub const MCP_SIGN_IN_CANCEL: &str = "Ctrl+C — отменить";
pub const MCP_SIGN_IN_CANCELLED: &str = "Вход отменён";
pub const MCP_ADD_USAGE: &str = "Формат: /mcp add [-e КЛЮЧ=значение] [-H \"Имя: значение\"] <имя> <адрес | команда [аргументы]>";
pub const MCP_ADD_UNKNOWN: &str = "Неизвестная подкоманда /mcp. Доступно: /mcp, /mcp add";
pub const MCP_ADD_QUOTE: &str = "Не закрыта кавычка";
pub const CMD_MCP_AUTH: &str = "Войти в аккаунт MCP-сервера через браузер";
pub const MCP_AUTH_USAGE: &str = "Укажите имя сервера: /mcp auth <имя>";
pub const MCP_INSPECT_USAGE: &str = "Формат: /mcp inspect <имя>";
pub const MCP_NOT_FOUND: &str = "Сервер не найден";
pub const THEME_NOT_FOUND: &str = "Тема не найдена";
pub const RESUME_NOT_FOUND: &str = "Диалог не найден";
pub const MCP_ADDRESS: &str = "Адрес";
pub const MCP_COMMAND: &str = "Команда";
pub const MCP_NAMESPACE: &str = "Пространство имён";
pub const MCP_REPORTED_AS: &str = "Сервер сообщает";
pub const MCP_PROTOCOL: &str = "Протокол";
pub const MCP_STARTUP: &str = "Запуск";
pub const MCP_STARTUP_LAUNCH: &str = "вместе с приложением";
pub const MCP_STARTUP_MANUAL: &str = "вручную";
pub const MCP_SIGN_IN: &str = "Вход";
pub const MCP_SIGN_IN_NONE: &str = "не требуется";
pub const MCP_SIGN_IN_DONE: &str = "выполнен";
pub const MCP_ENV: &str = "Переменные окружения";
pub const MCP_HEADERS: &str = "Заголовки";
pub const MCP_SECRET: &str = "секрет";
pub const MCP_LAST_CONNECTED: &str = "Последнее подключение";
pub const MCP_ERROR: &str = "Ошибка";
pub const MCP_INSTRUCTIONS: &str = "Инструкции сервера";
pub const MCP_TOOLS: &str = "Инструменты";
pub const MCP_RESOURCES: &str = "Ресурсы";
pub const MCP_PROMPTS: &str = "Промпты";
pub const MCP_READ_ONLY: &str = "только чтение";
pub const MCP_DESTRUCTIVE: &str = "изменяет данные";
pub const MCP_EXPAND: &str = "показать";
pub const MCP_COLLAPSE: &str = "скрыть";
pub const MCP_ADD_ENV: &str = "Переменная окружения задаётся как КЛЮЧ=значение";
pub const MCP_ADD_HEADER: &str = "Заголовок задаётся как «Имя: значение»";
pub const MCP_ADD_HTTP_EXTRA: &str =
    "Для http-сервера не указываются аргументы и переменные окружения";
pub const MCP_ADD_STDIO_HEADERS: &str = "Заголовки указываются только для http-сервера";

pub const PERMISSIONS_TITLE: &str = "Подтверждение действий";
pub const TAB_MODE: &str = "Режим";
pub const TAB_SUMMARIZERS: &str = "Модели для сжатия";
pub const SUMMARIZER_PRIORITY: &str = "Приоритет";
pub const SUMMARIZER_LIMIT: &str = "Достигнут предел числа моделей для сжатия";
pub const MODEL_UNAVAILABLE_HINT: &str = "Провайдер не предоставляет эту модель";
pub const TAB_JUDGE: &str = "Модель-арбитр";
pub const JUDGE_NONE: &str = "Не выбрана";
pub const MODE_SET: &str = "Режим подтверждения изменён";
pub const JUDGE_SET: &str = "Модель-арбитр изменена";
pub const MODE_CURRENT: &str = "текущий";
pub const NO_RESTRICTIONS_CONFIRM: &str = "Модель сможет удалять и перезаписывать файлы, отправлять формы и запускать программы без подтверждения. Нажмите Enter ещё раз, чтобы отключить подтверждения.";
pub const MODE_HINT_ALWAYS_ASK: &str =
    "Подтверждение требуется перед каждым действием инструмента.";
pub const MODE_HINT_SAFETY_ASK: &str = "Подтверждение требуется для потенциально опасных действий.";
pub const MODE_HINT_AUTO_BYPASS: &str =
    "Действия проверяются автоматически. При необходимости запрашивается подтверждение.";
pub const MODE_HINT_NO_RESTRICTIONS: &str =
    "Действия выполняются без подтверждения с учётом установленных ограничений.";
pub const JUDGE_HINT: &str = "Автоматически оценивает действия, не определённые правилами.";

pub const CMD_SUBAGENTS: &str = "Субагенты: список, подробности и остановка";
pub const CMD_SUBAGENTS_LIST: &str = "Список субагентов и текущая работа";
pub const CMD_SUBAGENTS_STOP: &str = "Остановить выбранного субагента";
pub const CMD_GOAL_PLAN: &str = "Показать план работы над целью";
pub const GOAL_PLAN_TITLE: &str = "План работы над целью";
pub const GOAL_PLAN_EMPTY: &str = "Плана работы над целью нет";
pub const SUBAGENTS_TITLE: &str = "Субагенты";
pub const SUBAGENT_DETAILS: &str = "Текущая работа субагента";
pub const SUBAGENT_NOT_FOUND: &str = "Субагент не найден";
pub const SUBAGENTS_USAGE: &str = "Доступно: /subagents list [id], /subagents stop [id]";
pub const MODAL_HINT: &str = "↑/↓, PgUp/PgDn, колесо — прокрутка · Esc — закрыть";
pub const IMAGE_PROVIDER_WARNING: &str = "Выбранный провайдер не поддерживает изображения. Для смены провайдера требуется удалить изображения из поля ввода.";
pub const ATTACHMENTS_TITLE: &str = "Вложения";
pub const ATTACHMENTS_LIMIT: &str =
    "Допустимо не более 5 изображений и 64 хранилищ в одном сообщении";
pub const ATTACHMENTS_BUSY: &str = "Отправка сообщения с вложениями недоступна во время обработки запроса или редактирования очереди";
pub const IMAGE_KIND: &str = "изображение";
pub const STORE_KIND: &str = "хранилище";

pub const GOAL_STEP_QUEUED: &str = "ожидает";
pub const GOAL_STEP_DONE: &str = "завершён";

pub const CMD_COMPACT: &str = "Сжать диалог: [указания для сводки]";
pub const CMD_CONFIG: &str = "Настройки";
pub const COMPACTING: &str = "Сжатие диалога";
pub const COMPACT_NO_CONVERSATION: &str = "Нет диалога для сжатия";
pub const COMPACT_DONE: &str = "Диалог сжат";
pub const AUTO_COMPACTED: &str = "Контекст сжат автоматически";
pub const COMPACTION_MARK: &str = "Предыдущие сообщения сжаты";
pub const RECAP_LABEL: &str = "Итог";
pub const WEB_SOURCES: &str = "Источники";
pub const MORE: &str = "ещё";
pub const CONFIG_TITLE: &str = "Настройки";
pub const TAB_CONVERSATIONS: &str = "Диалоги";
pub const TAB_GENERAL: &str = "Общие";
pub const CONFIG_AUTO_COMPACT: &str = "Автоматическое сжатие";
pub const CONFIG_AUTO_COMPACT_HINT: &str =
    "Сжатие диалога при заполнении более 80 % доступного контекста";
pub const CONFIG_RECAPS: &str = "Краткие итоги";
pub const CONFIG_RECAPS_HINT: &str =
    "Краткие итоги запросов с вызовами инструментов или в режиме цели";
pub const CONFIG_AUTO_COPY: &str = "Автоматическое копирование выделенного текста";
pub const CONFIG_AUTO_COPY_HINT: &str =
    "Копирование выделенного мышью текста при отпускании кнопки";
pub const CONFIG_ON: &str = "Включено";
pub const CONFIG_OFF: &str = "Выключено";
pub const SELECTION_HINT: &str = "Ctrl+C — копировать выделение, Esc — снять выделение";
pub const PREFERENCES_SAVE_FAILED: &str = "Не удалось сохранить настройки консольной версии";
