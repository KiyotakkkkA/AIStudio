# «Векторные хранилища»

«Создать хранилище» opens «Новое хранилище». Use «Название» and «Описание» to distinguish document collections. Set up an enabled embedding provider first.

## «Эмбеддинги и индексация»

«Заполнить автоматически» offers a starting configuration. Verify «Провайдер», «Модель эмбеддингов», «Размерность» and «Метрика» before «Сохранить». They are fixed at creation. Dimension must equal the number of values returned by the model. If unknown, check the model specification. Use a separate store to change fixed choices safely.

- «Косинусное сходство» compares direction and suits many text models. «Евклидово расстояние» measures distance, with smaller values closer. «Скалярное произведение» also depends on vector length. Follow the model's recommendation.
- «Размер фрагмента» balances surrounding context against precise matches. «Перекрытие» repeats content across boundaries at the cost of index size. Adjust both before indexing.

## «Расширенные настройки»

«Режим поиска» offers «Гибридный: векторы и ключевые слова» for semantic and exact matches or «Только векторы» for semantic matches. «Порог релевантности для чата» affects which results reach chat. «Префикс запроса» and «Префикс документа» are model-specific instructions prepended to each input type. Use only documented prefixes.

«Переранжирование результатов» uses «Модель переранжирования» to reorder a shortlist. Raising «Кандидатов до переранжирования» gives it more to evaluate and adds work. «OCR для сканов и изображений» uses a local «Модель OCR» on pages with little extractable text. Choose «Язык распознавания» automatically or use «Русский», «Английский» or «Русский и английский». Install missing models in «Загрузки».

## «Документы»

In «Источники», use «Папки» or «Файлы». Originals stay in place. Under «Фильтры и путь вручную», comma-separated masks in «Включать файлы» and «Пропускать» affect subsequently added sources. «Путь к папке» and «Добавить» allow manual entry.

«Сверить» checks state. «Сверить все» covers the list. «Обновить индекс» processes changes. «Переиндексировать» rebuilds when required. Monitor «Нагрузка на систему» and progress. A document appears after all its fragments finish. «Ожидает индексации» or «Нужна сверка» calls for the corresponding action. For «Недоступно» inspect «Технические сведения» and provider access before clearing or deleting anything.
