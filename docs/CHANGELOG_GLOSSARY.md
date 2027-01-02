# Studio release-note glossary

Use this with the [writing guide](../CONVENTIONS.md#release-notes). The Russian
terms are reader-facing. Quoted terms are UI labels. Lowercase terms describe
objects and can be inflected. Paths below start at `apps/studio/src/renderer/features/`
unless another root is given. Check the release's [navigation labels](../apps/studio/src/renderer/app/navigation.ts)
and the component that renders the affected control.

## Before writing

1. Locate the changed object in the release diff. Use the source column to
   identify its module, then check the label and the conditions for seeing it.
2. Identify who acts, what changes on screen and how someone would find it.
   Confirm whether a change affects the whole page, a panel or one message.
3. If the term is ambiguous, follow the component's caller or the host action.
   If two interpretations remain, ask which object changed and name both choices.

   Never guess from a filename. When names change, record the new name and
   version here. Keep historical names in the releases that used them.

4. Group changes by task, then select the section and marker. Use the glossary
   internally. Keep source paths, internal identifiers and glossary links out of
   the reader's release notes.

## Startup

«Обновление данных» is the window shown when Studio migrates local data at startup. The percentage and byte counts refer to the current step. See `apps/studio/src/boot/`.

«Восстановление» shows «Запуск приостановлен», the reason and the data location when Studio cannot start. See `apps/studio/src/recovery/`.

## Command palette

«Палитра команд» is the title-bar search (Ctrl + K). «Быстрые действия» opens creation forms or a new dialog. «Недавние переходы» lists recent selections. The `>` and `@` prefixes filter commands and working-folder files respectively. See `../app/StudioSearch.tsx`.

## Chat and panels

| User term                                               | What to look for                                                                                                                                 | Source                                                          |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| «Чат», диалог                                           | «Чат» is the page. A saved exchange has a title and appears as one диалог in the list.                                                           | `chat/ConversationList.tsx`                                     |
| «Голосовой чат», «Голосовые пакеты»                     | Voice mode in the current conversation and the downloadable voices for spoken answers.                                                           | `voice/VoiceChat.tsx`, `downloads/downloadPresentation.ts`      |
| диаграмма Mermaid, «Показать код», «Показать диаграмму» | A Mermaid code block in a message switches between the diagram and its source.                                                                   | `chat/ChatMarkdown.tsx`, `../ui/molecules/CodeView.tsx`         |
| «Развернуть код», «Развернуть диаграмму»                | Open the current view of a code block in the preview overlay.                                                                                    | `../ui/molecules/CodeView.tsx`                                  |
| список диалогов                                         | The list on the left. Hovering over a title reveals the last update and an optional folder path.                                                 | `chat/ConversationList.tsx`                                     |
| «Архивировать», «Архив диалогов»                        | A dialog hidden from the list of dialogs. It is restored or deleted in «Параметры» → «Данные». Distinct from the .dbox file of «Экспорт данных». | `chat/archive/`                                                 |
| проект, «Настройки проекта»                             | A group in the list of dialogs with shared instructions, files, notes and memory. Its working folder is optional.                                | `projects/`                                                     |
| «Файлы проекта»                                         | A section of the panel «Контекст» with the files added in «Настройки проекта». Distinct from the panel «Файлы» of a working folder.              | `chat/RunContext.tsx`                                           |
| общая память, память проекта, память диалога            | Saved facts by reach: every dialog, one project or one dialog. Longer texts are «Заметки».                                                       | `memory/`                                                       |
| лента сообщений                                         | The scrollable messages in the open dialog. Its width can change even when the window stays the same size.                                       | `chat/ChatThread.tsx`                                           |
| меню «Вкладки»                                          | The compact replacement for panel buttons above the messages. Browser tabs belong to «Браузер».                                                  | `chat/thread/ThreadHeader.tsx`                                  |
| панель, «Расположение панели»                           | A docked or floating area such as «Файлы», «Заметки» or «Терминал». Use the panel name when only one is affected.                                | `chat/PanelControls.tsx`, `chat/notes/`, `terminal/`            |
| рабочая папка                                           | The folder selected for a dialog. «Рабочее пространство» is a group in the main navigation.                                                      | `chat/ChatWorkingFolder.tsx`, `chat/workingFolderCopy.ts`       |
| «Файлы», «Изменения Git»                                | The first panel lists files. The second shows changes and commit actions. Both depend on a working folder.                                       | `chat/explorer/`, `chat/git/`                                   |
| анкета                                                  | Several fields inside a model response with «Отправить ответы». Fields can be calculated and choices can carry «Рекомендуется».                  | `chat/widgets/Questionnaire.tsx`, `chat/widgets/spec.ts`        |
| компонент в ответе, «Запросить исправление»             | A chart, table, timeline, checklist, quiz or calculator inside a model response. A failed one shows its source and a repair request.             | `chat/widgets/ChatWidget.tsx`, `chat/widgets/WidgetProblem.tsx` |
| уточняющий вопрос                                       | A request for input during a task. A recommendation can also appear here. Check which surface the diff changes.                                  | `chat/ChatQuestionCard.tsx`, `chat/questionCopy.ts`             |
| цитата, вложение, «Источники ответа»                    | A quotation points to a fragment. An attachment is a file. Sources are the materials used for a response.                                        | `chat/ChatMessage.tsx`                                          |
| «Статистика», «Состав системного промпта»               | The dialog's context breakdown. Distinguish token counts from the text of an instruction.                                                        | `chat/stats/`, `chat/ChatContextMeter.tsx`                      |
| «Работа заняла…»                                        | One group of actions in a response. Its elapsed time can differ from the time for the whole response.                                            | `chat/ToolWorkGroup.tsx`                                        |

## Tasks and runs

«Задачи» and «Запуски и логи» share the «Детали запуска» panel. In 1.6.0 both pages list «Статус» above «Вид» in the left filter panel. «Запуски и логи» also lists «Период» above «Статус». See `tasks/TaskFilterRail.tsx`, `tasks/RunsWorkspace.tsx` and `tasks/taskPanels.ts`.

## Actions and permissions

| User term                                   | What to look for                                                                                                                                   | Source                                                        |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| модель, агент                               | The model generates a response or an анкета. The agent operates tools, browser pages and applications. Name the actor when an action is automatic. | `chat/`, `browser/`, `computer/`                              |
| «Браузер», вкладка браузера, форма на сайте | A web page, its controls and navigation. A form submitted on a site is distinct from an анкета in a response.                                      | `browser/`, `crates/zvs-host/src/browser/`                    |
| управление приложениями                     | Actions on a desktop window, screen captures and selecting a target window.                                                                        | `computer/`                                                   |
| «Инструменты»                               | «Фильтры» groups «Разрешение» (без подтверждения, с подтверждением, запрещено) and «Источники». One invocation is a вызов инструмента.             | `tools/`, `chat/toolPresentation.ts`                          |
| «Сводка доступа»                            | In a tool's details on «Инструменты»: the effective decision per scope and its reason. Check the scope before claiming it applies everywhere.      | `permissions/ToolAccess.tsx`, `tools/ToolRowDetails.tsx`      |
| разрешение, подтверждение                   | A permission grants access within a scope. A confirmation concerns a particular action. A persistent permission can still require confirmation.    | `access/`, `permissions/`                                     |
| подзадача                                   | Work delegated by the agent with its own budget. «Задачи» is a separate page.                                                                      | `subagents/`, `crates/zvs-host/src/services/chat/subagent.rs` |
| «Коннекторы», сервер MCP                    | A connector links Studio to a server. Name the server when discussing tools, resources or prompts it provides.                                     | `connections/`, `crates/zvs-host/src/services/mcp.rs`         |
| «Навыки», «Плагины»                         | A skill supplies instructions for a task. A plugin connects an account of an external service. Check which one the user configures.                | `skills/`, `plugins/`                                         |

## Downloads

On «Загрузки», «Фильтры» groups «Вид» and «Состояние». «Детали загрузки» shows the selected item. See `downloads/DownloadsWorkspace.tsx` and `downloads/DownloadFilterRail.tsx`.

Under «Провайдеры», «Локальные модели» lists installed «Модели генерации» on «Текст» and «Модели эмбеддингов» on «Эмбеддинги». See `providers/ConnectionCard.tsx` and `downloads/downloadPresentation.ts`.

## Documents and settings

«Профиль» shows usage statistics and the «Активность по токенам» calendar. See `features/profile/`.

Under «Параметры» → «Внешний вид» → «Интерфейс», «Включить праздничные оформления» selects «Нет», «Пользовательские» or «Авто». «Новый год» and «Хэллоуин» are mutually exclusive. See `preferences/PreferencesWorkspace.tsx` and `ui/holiday/`.

| User term                                  | What to look for                                                                                                         | Source                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| просмотр документа, «Мастерская»           | Viewing, quoting and zooming a document belong to the viewer. Editing a PDF belongs to the workshop.                     | `apps/studio/src/renderer/viewer/`, `workshop/pdf-editor/`   |
| «Векторные хранилища», хранилище, фрагмент | A searchable collection, a particular store and an indexed passage. A working folder by itself is not a store.           | `vector-stores/`                                             |
| «Провайдеры», учётная запись, модель       | The service, the identity used to sign in and the model selected for a response. Specify which one changed.              | `providers/`, `chat/ChatAccountProviderSetup.tsx`            |
| «Параметры» → «Общие»                      | Global settings. Quote the actual switch label if a setting is difficult to find.                                        | `preferences/`                                               |
| «Что нового?»                              | The release history. Each version has dated groups. Palette and gear markers describe the effect of an individual entry. | `changelog/`, `apps/studio/src/renderer/app/titleBarCopy.ts` |
