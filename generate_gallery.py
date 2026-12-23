#!/usr/bin/env python3
"""
Сканирует папку images/ и создаёт gallery.json
со списком всех художников и их работ.
Запускай каждый раз, когда добавляешь новые картинки.
"""
import os
import json
from pathlib import Path

IMAGES_DIR = Path("images")
OUTPUT = Path("gallery.json")
EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp"}

def scan():
    data = {}
    if not IMAGES_DIR.exists():
        print(f"[!] Папка {IMAGES_DIR} не найдена. Создай её и положи туда работы.")
        return data

    for artist_dir in sorted(IMAGES_DIR.iterdir()):
        if not artist_dir.is_dir():
            continue
        if artist_dir.name.startswith("."):
            continue

        files = []
        for f in sorted(artist_dir.iterdir()):
            if f.is_file() and f.suffix.lower() in EXTENSIONS:
                files.append(f.name)

        if files:
            data[artist_dir.name] = files
            print(f"  ✓ {artist_dir.name}: {len(files)} работ")
        else:
            print(f"  ⚠ {artist_dir.name}: нет картинок, пропускаю")

    return data

def main():
    print(f"Сканирую {IMAGES_DIR}/ ...")
    data = scan()

    with open(OUTPUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

    total = sum(len(v) for v in data.values())
    print(f"\nГотово! Художников: {len(data)}, всего работ: {total}")
    print(f"Сохранено в {OUTPUT}")

if __name__ == "__main__":
    main()