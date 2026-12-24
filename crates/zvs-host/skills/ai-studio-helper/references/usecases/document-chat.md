# Ask questions about a document collection

1. Prepare an embedding provider and a chat text model. Choose a small permitted test folder with one document containing a distinctive sentence and a known fact.
2. In «Векторные хранилища» choose «Создать хранилище». Set «Название» and «Описание». Select «Провайдер» and «Модель эмбеддингов». Use «Заполнить автоматически» when available. Verify dimension and metric, then «Сохранить».
3. Under «Документы» → «Источники» choose «Папки» or «Файлы». Set inclusion and exclusion masks before adding sources. Start «Обновить индекс» or the offered indexing action. Wait until the document appears and indexing finishes.
4. Under «Проверка поиска» enter the distinctive sentence and click «Найти». Confirm the expected file and passage appear before testing chat.
5. In «Чат» open «Добавить контекст» → «Подключить векторное хранилище». Select the store in «Источники из хранилища», choose «Перед ответом» and «Готово». Check the attached store name.
6. Ask “According to the attached documents, what is the renewal period? Cite the source and say if it is missing.” Substitute the known fact. Open «Источники ответа» and compare the quotation with the original.

If search works but chat misses the fact, check the selected conversation, store and threshold. If search itself fails, fix the index first.
