#!/usr/bin/env python3
"""Build movies.json playlists for the LOW-POLY GALLERY cinema room.

Folder layout:
    movies/
      Catanh/
        01-intro.mp4
        02-scene.webm
        03-loop.gif
      Another Film/
        film.mp4

Each immediate subfolder becomes one film reel. Every supported media file
inside that folder (including nested subfolders) becomes one playlist item.
Files are ordered naturally by relative path, so 2-video.mp4 comes before
10-video.mp4. GIFs are expanded to PNG frames for deterministic playback.
"""

from __future__ import annotations

import hashlib
import json
import re
import shutil
import subprocess
from pathlib import Path
from urllib.parse import quote

try:
    from PIL import Image, ImageSequence
except ImportError:  # Видео можно индексировать и без Pillow; GIF требует Pillow.
    Image = None
    ImageSequence = None

ROOT = Path(__file__).resolve().parent
MOVIES_DIR = ROOT / "movies"
OUTPUT = ROOT / "movies.json"
GENERATED_DIR = MOVIES_DIR / "_generated"
MOBILE_VIDEO_DIR = GENERATED_DIR / "mobile_video"
FFMPEG = shutil.which("ffmpeg")
FFPROBE = shutil.which("ffprobe")

VIDEO_EXTENSIONS = {".mp4", ".webm", ".ogv", ".ogg", ".mov", ".m4v"}
GIF_EXTENSIONS = {".gif"}
SUPPORTED_EXTENSIONS = VIDEO_EXTENSIONS | GIF_EXTENSIONS


def url_path(path: Path) -> str:
    """Return a URL-safe path relative to the project root."""
    relative = path.relative_to(ROOT).as_posix()
    return "/".join(quote(part, safe="@:+,;=-_.~()") for part in relative.split("/"))


def safe_folder_name(name: str) -> str:
    cleaned = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in name).strip("_")
    return cleaned or "film"


def natural_sort_key(value: str) -> list[object]:
    """Case-insensitive natural sort: clip2 before clip10."""
    return [int(part) if part.isdigit() else part.casefold() for part in re.split(r"(\d+)", value)]


def scan_film_folder(folder: Path) -> list[Path]:
    """Return every supported media file in this reel folder."""
    files = [
        item for item in folder.rglob("*")
        if item.is_file()
        and item.suffix.lower() in SUPPORTED_EXTENSIONS
        and GENERATED_DIR not in item.parents
        and "_generated" not in item.parts
    ]
    return sorted(
        files,
        key=lambda item: (
            natural_sort_key(item.name),
            natural_sort_key(item.relative_to(folder).as_posix()),
        ),
    )



def probe_video(source: Path) -> dict | None:
    """Read codecs and dimensions. Return None if ffprobe is unavailable or fails."""
    if not FFPROBE:
        return None
    try:
        result = subprocess.run(
            [FFPROBE, "-v", "error", "-show_streams", "-of", "json", str(source)],
            check=True, capture_output=True, text=True, timeout=30,
        )
        data = json.loads(result.stdout or "{}")
        streams = data.get("streams", [])
        video = next((stream for stream in streams if stream.get("codec_type") == "video"), None)
        audio = next((stream for stream in streams if stream.get("codec_type") == "audio"), None)
        if not video:
            return {"compatible": False, "reason": "no video stream"}
        width = int(video.get("width") or 0)
        height = int(video.get("height") or 0)
        compatible = (
            source.suffix.lower() == ".mp4"
            and video.get("codec_name") == "h264"
            and video.get("pix_fmt") in {"yuv420p", "yuvj420p"}
            and (video.get("profile") or "").lower() in {"baseline", "constrained baseline"}
            and width <= 1920 and height <= 1080
            and (audio is None or audio.get("codec_name") == "aac")
        )
        return {
            "compatible": compatible,
            "width": width,
            "height": height,
            "video_codec": video.get("codec_name"),
            "profile": video.get("profile"),
            "pixel_format": video.get("pix_fmt"),
            "audio_codec": audio.get("codec_name") if audio else None,
        }
    except Exception as error:
        print(f"    [WARN] Не удалось проверить кодек {source.name}: {error}")
        return None


def make_mobile_video(source: Path, reel_folder: Path) -> Path:
    """Keep mobile-safe H.264/AAC MP4; transcode other formats/codecs when FFmpeg exists."""
    info = probe_video(source)
    if info and info.get("compatible"):
        return source

    if not FFMPEG:
        print(
            f"    [WARN] FFmpeg не найден: {source.name} останется оригиналом. "
            "На телефоне он может не поддерживаться. Установите FFmpeg и повторите генерацию."
        )
        return source

    relative_key = source.relative_to(reel_folder).as_posix()
    digest = hashlib.sha1(relative_key.encode("utf-8")).hexdigest()[:10]
    output_dir = MOBILE_VIDEO_DIR / safe_folder_name(reel_folder.name)
    output_dir.mkdir(parents=True, exist_ok=True)
    target = output_dir / f"{safe_folder_name(source.stem)}_{digest}.mp4"

    # Baseline H.264 + yuv420p + AAC-LC is broadly supported by iOS and Android.
    # Scale only when needed; preserve the original aspect ratio and avoid upscaling.
    scale_filter = (
        "scale=w='min(1920,iw)':h='min(1080,ih)':"
        "force_original_aspect_ratio=decrease:force_divisible_by=2"
    )
    command = [
        FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", str(source),
        "-map", "0:v:0", "-map", "0:a?", "-vf", scale_filter,
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "22",
        "-profile:v", "baseline", "-level", "4.0", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k", "-ac", "2", "-ar", "44100",
        "-movflags", "+faststart", "-sn", "-dn", str(target),
    ]
    try:
        subprocess.run(command, check=True, capture_output=True, text=True, timeout=60 * 60)
        if not target.exists() or target.stat().st_size == 0:
            raise RuntimeError("FFmpeg не создал выходной файл")
        print(f"    [MOBILE] {source.name} → {target.relative_to(ROOT)}")
        return target
    except Exception as error:
        print(f"    [ERROR] Не удалось преобразовать {source.name}: {error}")
        print("    [WARN] В плейлист добавлен оригинал; мобильный браузер может его не открыть.")
        return source


def extract_gif(source: Path, reel_folder: Path) -> dict:
    if Image is None or ImageSequence is None:
        raise RuntimeError("Для обработки GIF установите Pillow: python -m pip install pillow")

    relative_key = source.relative_to(reel_folder).as_posix()
    digest = hashlib.sha1(relative_key.encode("utf-8")).hexdigest()[:8]
    output_dir = GENERATED_DIR / safe_folder_name(reel_folder.name) / f"{safe_folder_name(source.stem)}_{digest}"
    if output_dir.exists():
        shutil.rmtree(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    frames: list[str] = []
    durations: list[int] = []
    width = height = 0
    loop = 0

    with Image.open(source) as gif:
        width, height = gif.size
        loop = int(gif.info.get("loop", 0) or 0)
        for index, frame in enumerate(ImageSequence.Iterator(gif)):
            # convert() asks Pillow for the fully composited RGBA view of this frame.
            rgba = frame.convert("RGBA")
            target = output_dir / f"frame_{index:05d}.png"
            rgba.save(target, format="PNG", optimize=True)
            frames.append(url_path(target))
            duration = int(frame.info.get("duration", gif.info.get("duration", 100)) or 100)
            durations.append(max(20, min(duration, 10000)))

    return {
        "type": "gif",
        "frames": frames,
        "durations": durations,
        "width": width,
        "height": height,
        "loop": loop,
    }


def build_media_item(source: Path, reel_folder: Path, index: int) -> dict:
    item = {
        "id": f"{index + 1}_{safe_folder_name(source.stem)}",
        "title": source.stem,
        "filename": source.name,
    }
    if source.suffix.lower() in GIF_EXTENSIONS:
        item.update(extract_gif(source, reel_folder))
    else:
        playback_source = make_mobile_video(source, reel_folder)
        item.update({"type": "video", "src": url_path(playback_source)})
    return item


def main() -> None:
    MOVIES_DIR.mkdir(parents=True, exist_ok=True)
    if FFMPEG:
        print(f"[INFO] FFmpeg найден: {FFMPEG}")
    else:
        print("[WARN] FFmpeg не найден. Видео не будут преобразованы для мобильных браузеров.")
    if FFPROBE:
        print(f"[INFO] ffprobe найден: {FFPROBE}")
    # Rebuild generated GIF frames and mobile MP4 copies from scratch so removed/renamed files cannot
    # leave stale frame folders behind.
    if GENERATED_DIR.exists():
        shutil.rmtree(GENERATED_DIR)
    GENERATED_DIR.mkdir(parents=True, exist_ok=True)

    catalog = []
    folders = sorted(
        (item for item in MOVIES_DIR.iterdir() if item.is_dir() and item.name != "_generated"),
        key=lambda item: item.name.casefold(),
    )

    total_items = 0
    for folder in folders:
        media_files = scan_film_folder(folder)
        if not media_files:
            print(f"[SKIP] {folder.name}: видео или GIF не найден")
            continue

        items = []
        for index, media_file in enumerate(media_files):
            try:
                item = build_media_item(media_file, folder, index)
            except Exception as error:
                print(f"[ERROR] {folder.name}/{media_file.name}: {error}")
                continue
            items.append(item)
            print(f"  [ITEM {len(items)}] {media_file.relative_to(folder)} ({item['type']})")

        if not items:
            print(f"[SKIP] {folder.name}: не удалось подготовить ни одного медиафайла")
            continue

        catalog.append({
            "id": safe_folder_name(folder.name),
            "title": folder.name,
            "items": items,
        })
        total_items += len(items)
        print(f"[OK] {folder.name}: одна плёнка, {len(items)} видео/GIF")

    data = {"movies": catalog}
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nГотово: {len(catalog)} плёнок и {total_items} элементов плейлиста записано в {OUTPUT.name}")
    print("Порядок воспроизведения: по имени файла (с учётом чисел).")
    print("Видео, не совместимые с мобильными браузерами, преобразуются в MP4 H.264/AAC,")
    print("если FFmpeg установлен. GIF по-прежнему раскладываются на PNG-кадры.")
    print("Перезагрузите страницу галереи, чтобы обновить полку в кинозале.")


if __name__ == "__main__":
    main()
