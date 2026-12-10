#!/usr/bin/env python3
"""Prepare the built-in study sounds for the app.

assets/sounds/*.mp3 (originals)  ->  public/sounds/<id>.mp3 + public/sounds/sounds.json

- same loudness for all sounds (EBU R128 loudnorm, -27 LUFS), so you do not
  have to search the right volume for every sound
- at most 75 s: the browser keeps a playing sound unpacked in memory
  (75 s stereo = ~27 MB); longer files are cut, the loop is made seamless
  in the browser with a cross-fade
- 96 kbit/s MP3, plays everywhere

Usage: python3 scripts/make_sounds.py   (needs ffmpeg)
"""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "sounds"
DST = ROOT / "public" / "sounds"
MAX_SECONDS = 75

# file prefix -> id, German name, emoji, credit (Pixabay user)
SOUNDS = [
    ("dragon-studio-calming-rain-loop", "rain", "Regen", "🌧️", "Dragon Studio"),
    ("freesound_community-rain-on-concrete-sound", "rain-city", "Regen auf Beton", "🏙️", "freesound_community"),
    ("freesound_community-rain-and-birds", "rain-birds", "Regen & Vögel", "🐦", "freesound_community"),
    ("audiopapkin-forest-ambience", "forest", "Wald", "🌲", "audiopapkin"),
    ("freesound_community-rainforest", "rainforest", "Regenwald", "🌴", "freesound_community"),
    ("jia-mei-summer-bird-chipping", "birds", "Vogelgezwitscher", "🐤", "Jia Mei"),
    ("audiovisuaiseu-ocean-waves", "ocean", "Meereswellen", "🌊", "audiovisuaiseu"),
    ("soundreality-wind-blowing", "wind", "Wind", "🌬️", "SoundReality"),
    ("king_of_the_christmas-fireplace-loop-original-noise", "fire", "Kaminfeuer", "🔥", "king_of_the_christmas"),
    ("freesound_community-catpurr", "purr", "Katze schnurrt", "🐈", "freesound_community"),
]


def duration(path: Path) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        capture_output=True, text=True, check=True,
    )
    return float(out.stdout.strip())


def main() -> None:
    DST.mkdir(parents=True, exist_ok=True)
    out = []
    for prefix, sid, name, emoji, credit in SOUNDS:
        src = next(SRC.glob(prefix + "*.mp3"), None)
        if not src:
            print("missing:", prefix)
            continue
        dst = DST / f"{sid}.mp3"
        length = min(duration(src), MAX_SECONDS)
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error", "-i", str(src), "-t", f"{length:.2f}",
                "-af", "loudnorm=I=-27:TP=-2:LRA=11", "-ar", "44100", "-ac", "2",
                "-c:a", "libmp3lame", "-b:a", "96k", str(dst),
            ],
            check=True,
        )
        out.append({
            "id": sid, "name": name, "emoji": emoji, "file": dst.name,
            "seconds": round(duration(dst), 1), "credit": credit,
            "source": f"Pixabay: {src.name}",
        })
        print(f"{name:18s} {length:6.1f} s  {dst.stat().st_size / 1e6:5.2f} MB")
    (DST / "sounds.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
    total = sum((DST / s["file"]).stat().st_size for s in out)
    print(f"-> {len(out)} sounds, {total / 1e6:.1f} MB in {DST}")


if __name__ == "__main__":
    main()
