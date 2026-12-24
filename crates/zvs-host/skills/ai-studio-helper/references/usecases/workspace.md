# Work with a project folder

1. In the intended conversation open «Рабочая папка» → «Выбрать папку». Select the project directory. Access extends to subfolders. Studio blocks system folders, drive roots, network and removable drives and app data. Wait for any active request to finish before switching folders. Check the full path, scope and any «Будут созданы:» list in «Доступ к рабочей папке» before «Предоставить доступ». Choose «Запретить» for the wrong folder.
2. Open «Файлы» through «Вкладки» if needed. Verify a known file. For «Нет доступа» check the folder still exists and inspect «Разрешения рабочих папок». Use Ctrl+K and @ to find a file by name.
3. Start with a read-only request such as “Identify the project entry point and cite the file.” For edits specify which files may change. Check command sandbox and individual action approvals.
4. In «Изменения Git» verify branch, paths and diff. Use «Создать коммит» only after reviewing included changes. Publishing via «Создать коммит и отправить» requires an intended remote and explicit user intent.
5. «Сменить папку» selects another directory. «Отключить папку» detaches it from this conversation. To remove retained grants review «Параметры» → «Общие» → «Разрешения рабочих папок» in both scopes.
