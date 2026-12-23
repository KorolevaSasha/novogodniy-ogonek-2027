"""Подготавливает каталог Pages. Ссылка комнаты остаётся постоянной."""

import pathlib
import re
import shutil
import sys

source, target = map(pathlib.Path, sys.argv[1:3])
revision = sys.argv[3]
if not re.fullmatch(r"[a-zA-Z0-9_-]+", revision):
    raise ValueError("Недопустимый номер версии")
shutil.copytree(source, target)
# Версия в пути каждого модуля также версионирует относительные импорты,
# локальные аудиозаписи и изображения, указанные в CSS или через import.meta.
release = target / "releases" / revision
release.mkdir(parents=True)
for item in source.iterdir():
    if item.is_dir():
        shutil.copytree(item, release / item.name)
    elif item.suffix.lower() in {".js", ".css", ".mjs"}:
        shutil.copy2(item, release / item.name)
html = (source / "index.html").read_text(encoding="utf-8")
html = re.sub(r"""((?:src|href)=["'])\./([^"']+\.(?:css|js|mjs))(["'])""",
              rf"\1./releases/{revision}/\2\3", html)
(target / "index.html").write_text(html, encoding="utf-8")
