"""Generate online speech from a bounded JSON request on stdin; never invoke a shell."""
import asyncio
import json
import sys
from pathlib import Path

import edge_tts


async def main():
    request = json.load(sys.stdin)
    text = request['text']
    voice = request['voice']
    if not isinstance(text, str) or not 1 <= len(text) <= 2000:
        raise ValueError('Invalid speech text')
    output = Path(request['output']).resolve()
    cache_root = (Path(__file__).resolve().parent.parent / '.local' / 'tts-cache' / 'online').resolve()
    if output.parent != cache_root or output.suffix != '.mp3':
        raise ValueError('Invalid cache destination')
    communicate = edge_tts.Communicate(text, voice, connect_timeout=3, receive_timeout=5)
    await asyncio.wait_for(communicate.save(str(output)), timeout=7)


if __name__ == '__main__':
    sys.stdin.reconfigure(encoding='utf-8')
    asyncio.run(main())
