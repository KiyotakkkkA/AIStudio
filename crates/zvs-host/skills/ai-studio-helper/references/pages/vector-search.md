# Testing knowledge in «Векторные хранилища»

## «Проверка поиска»

Enter a known phrase in «Запрос», pick «Гибридный» or «Только векторы» and use «Найти». Inspect the source path, matching method and «Соседние фрагменты». «Предыдущий» and «Следующий» recover context across a split. «Мин. оценка» initially reflects the chat threshold. Lower-scoring matches appear dimmed. Keyword-only matches are exempt from this cutoff.

## «Качество»

In «Контрольные вопросы» pair a «Вопрос» with an «Ожидаемый документ» and use «Добавить вопрос». Choose «Глубина, фрагментов» and «Запустить проверку». Compare the rank of the expected document across vector and hybrid search and, if enabled, with and without reranking. A high rank measures retrieval. Check answer quality separately with «Модель для проверки» and «Проверить в чате».

## «Связи»

Choose «Документ-источник», «Тип связи» and «Документ-цель», then «Связать». Links stay within a store. «Цитирует», «Произошло из» and «Связано вручную» are directional. «Встречается вместе» is symmetric. Verify «Откуда» and «Куда» before removing a link.

## «Поиск по знаниям» in chat

«Перед ответом» selects fragments on every request. «Гибрид» starts there and allows additional model searches. «Решает модель» delegates the decision, query and follow-up reading to the model. Without tool calls, search runs before the answer. This choice controls timing, independently of vector versus keyword matching. «Использовать связи» adds related material after primary matches. A linked source may have been included without ranking.
