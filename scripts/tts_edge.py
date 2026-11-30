#!/usr/bin/env python3
"""Optional TTS helper. Requires the third-party `edge-tts` package (GPL-3.0), which is not vendored.

Word timings come from the service's WordBoundary events. Commercial terms for
the online voices are unclear — see NOTICE.
"""
import argparse
import asyncio
import json
import sys


async def main() -> None:
    import edge_tts

    parser = argparse.ArgumentParser()
    parser.add_argument("--text-file", required=True)
    parser.add_argument("--voice", required=True)
    parser.add_argument("--rate", default="+0%")
    parser.add_argument("--out", required=True)
    parser.add_argument("--words", required=True)
    args = parser.parse_args()
    text = open(args.text_file, encoding="utf-8").read().strip()
    communicate = edge_tts.Communicate(text, args.voice, rate=args.rate, boundary="WordBoundary")
    words = []
    with open(args.out, "wb") as handle:
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                handle.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                start = chunk["offset"] / 1e7
                end = (chunk["offset"] + chunk["duration"]) / 1e7
                words.append({"w": chunk["text"], "s": start, "e": end})
    with open(args.words, "w", encoding="utf-8") as handle:
        json.dump(words, handle, ensure_ascii=False)


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except ModuleNotFoundError:
        sys.stderr.write("edge-tts is not installed. pip install edge-tts, or render with --no-tts.\n")
        sys.exit(2)
