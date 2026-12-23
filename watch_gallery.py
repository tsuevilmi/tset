#!/usr/bin/env python3
"""Watch source media and rebuild local catalogs. Run from any directory."""
from pathlib import Path
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parent
EXTENSIONS = {'.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.mp4', '.webm', '.ogv', '.ogg', '.mov', '.m4v'}

def snapshot():
    result = {}
    for folder in ('images', 'movies'):
        base = ROOT / folder
        if not base.exists():
            continue
        for path in base.rglob('*'):
            if '_generated' in path.relative_to(base).parts or not path.is_file() or path.suffix.lower() not in EXTENSIONS:
                continue
            try:
                stat = path.stat()
                result[str(path.relative_to(ROOT))] = (stat.st_size, stat.st_mtime_ns)
            except FileNotFoundError:
                pass
    return result

def build():
    for script in ('generate_gallery.py', 'generate_movies.py'):
        subprocess.run([sys.executable, str(ROOT / script)], cwd=ROOT, check=True)

def main():
    if '--once' in sys.argv:
        build()
        return
    print('Watching images/ and movies/. Ctrl+C to stop.', flush=True)
    previous = snapshot()
    try:
        while True:
            time.sleep(1)
            current = snapshot()
            if current != previous:
                time.sleep(2)
                current = snapshot()
                try:
                    build()
                    previous = current
                except subprocess.CalledProcessError as exc:
                    print(f'Build failed: {exc}; retrying.', flush=True)
                    time.sleep(3)
    except KeyboardInterrupt:
        print('\nStopped.')

if __name__ == '__main__':
    main()
