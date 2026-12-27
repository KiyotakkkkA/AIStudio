# Transfer Studio data

1. Wait for active tasks to finish and check available disk space. Open «Параметры» → «Данные» → «Экспорт данных». Select required categories. Review related categories included automatically.
2. Choose «Экспортировать» and save a .dbox outside the application data directory. Treat the archive as private. Wait for «Архив сохранён». If data changed during export, retry while idle.
3. On the destination open «Импорт данных» → «Выбрать файл» or drop the archive. Wait for validation and review «Содержимое архива», creation date and «Уже импортировано» markers.
4. Include dependencies for linked providers and conversations. Choose «Импортировать» and wait for «Данные импортированы». For missing dependencies or memory limits resolve that specific category before retrying.
5. Open a sample conversation, check an attachment and note, verify a store search and test a provider. Reconnect accounts or credentials as needed. A conversation or project whose working folder is absent shows «Рабочая папка недоступна»; use «Выбрать папку» to reconnect it. Keep the source intact until verification succeeds.

A .dbox transfers selected categories. Keep separate copies of original working folders and an independent way to recover secrets.
