# Improve retrieval without guessing

1. Check «Документы» for the expected source. If absent, verify masks, access and indexing progress. Use «Сверить» after changes. Run «Обновить индекс» or «Переиндексировать» when required. Preserve originals.
2. In «Проверка поиска» test an exact identifier and a paraphrase. Compare «Гибридный» with «Только векторы». Inspect «Соседние фрагменты». A boundary problem may call for different chunking in a new test store.
3. If a scan has little extracted text, install an OCR model in «Загрузки», enable «OCR для сканов и изображений», select its language and reprocess the affected documents.
4. If the right passage is dimmed, lower «Мин. оценка» for the test. Check for new false matches before changing «Порог релевантности для чата». For noisy ranking try «Переранжирование результатов».
5. In «Качество» save several questions and expected documents. Run the same depth before and after each change. Compare ranks, then «Проверить в чате» with the same text model.

If related documents are missing, examine link direction in «Связи» and turn on «Использовать связи» in chat. Verify whether each cited document was ranked or added through a link.
