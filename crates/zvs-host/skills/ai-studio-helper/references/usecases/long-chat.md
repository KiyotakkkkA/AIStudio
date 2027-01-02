# Continue a long conversation

If the total window of a downloaded model looks unexpectedly small (e.g. 8.2k), refresh its metadata first using `references/usecases/local-server.md`.

1. Inspect «Контекстное окно» and «Статистика». Compare «История», «Инструменты», «Системный промпт» and «Резерв под ответ». Check «История в следующем запросе» for omitted or summarized messages.
2. Preserve exact constraints, source paths and unresolved questions in a short handoff. Keep important messages accessible through «Закрепить». A pin is a navigation aid and does not guarantee inclusion in model context.
3. Remove irrelevant attachments or disconnect unused stores. In «Параметры» → «Общие» check «Автоматическое сжатие» and the provider order under «Модель для сводок». Compression starts above 80% when enabled. To compress on demand use /compact; «Отменить сжатие» reverts it.
4. For a different direction use «Создать ветку в новом диалоге». For minimal history use «Новый чат» and supply the handoff plus only necessary sources.
5. Ask the model to restate the constraints and verify against the originals. A context estimate and cumulative «Расход по ответам» measure different things. Repeated inputs can make cumulative usage larger than the context window.
