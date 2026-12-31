# «Навыки»

Use «Поиск навыков» by name. Inspect «Сведения о навыке», «Версия», «Автор», source and «Включён». «встроенный» ships with Studio, «импортирован» came from a folder and «локальный» was created locally. App settings can disable browser or device skills.

## «Описание и инструкции»

- «Название» is visible to users. «Идентификатор» is a stable folder key. Start with a lowercase Latin letter and use lowercase letters, digits and single hyphens, at most 64 characters.
- «Описание» tells the model when to use the skill. Include user goals and boundaries in one line of up to 1,024 characters. «Инструкции SKILL.md» holds the actual workflow, decisions, checks and expected result.
- In «Файлы навыка», «Добавить файл» creates «Справочные материалы» under references/, «Скрипты» under scripts/ or «Ресурсы» under assets/. Keep files within 1 MB each, 10 MB total and 200 files. «Обязательные файлы» accompany loading. «Файлы перед запуском скриптов» specifies prerequisites for individual scripts.

Use «Создать навык» or «Импорт папки» from a folder containing SKILL.md. Review instructions and scripts before enabling unfamiliar material. «Применить» stages file changes where shown. «Сохранить» commits the edit. Resolve reported fields if the skill has errors.

Studio updates unmodified bundled skills automatically at startup when a newer version ships with the app. Disabled skills stay disabled. Locally edited skills are kept. To replace one, open its details and review the warning before confirming «Обновить».

«Действия с навыком» includes «Изменить», «Дублировать», «Экспорт в папку» and «Удалить навык» where available. Duplicate before customizing a bundled skill. Deleting a skill removes its folder and files.
