# Set up embeddings

Choose local processing for documents that must stay on the machine during embedding. A remote embedding service receives document text for vectorization. A remote chat model may separately receive retrieved passages.

1. For local processing, open «Загрузки» and inspect «Локальные движки» and «Модели эмбеддингов». Check hardware and disk space, install llama.cpp and an embedding model such as BGE-M3, and wait for «Установлено».
2. Open «Провайдеры» → «Эмбеддинги» → «Новое подключение». For local use select «Локальные модели», name the connection and use «Найти модели». Only installed «Модели эмбеддингов» appear. If the list is empty, check the installation in that category, clear filters and repeat «Найти модели».
3. For a remote service instead choose an adapter supporting «Эмбеддинги». Supply its base address and secret where required, select that capability and run «Проверить связь».
4. Select an available embedding model and «Сохранить подключение». Verify it appears in «Векторные хранилища» → «Создать хранилище» → «Модель эмбеддингов».

Confirm dimension and metric before saving the store. Select a separate text model in chat for the actual answer.
