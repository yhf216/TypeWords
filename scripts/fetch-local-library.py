"""Download pinned library sources, verifying their Git blob checksums.

Raw downloads stay in .local/sources and are resumable. Run from the repository
root; Python's standard library is sufficient.
"""
from concurrent.futures import ThreadPoolExecutor, as_completed
import hashlib
import json
from pathlib import Path
import time
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / '.local/sources'
CONFIG = json.loads((ROOT / 'scripts/library-sources.json').read_text(encoding='utf-8'))

def request(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'TypeWords-local-library'}), timeout=90) as response:
        return response.read()

def matches(data, expected):
    return hashlib.sha1(f'blob {len(data)}\0'.encode() + data).hexdigest() == expected

def download(job):
    url, path, expected = job
    if path.exists() and matches(path.read_bytes(), expected): return
    for attempt in range(4):
        try:
            data = request(url)
            if not matches(data, expected): raise ValueError('Source Git blob checksum mismatch')
            path.parent.mkdir(parents=True, exist_ok=True)
            temporary = path.with_suffix(path.suffix + '.part')
            temporary.write_bytes(data)
            temporary.replace(path)
            return
        except Exception:
            if attempt == 3: raise
            time.sleep(1 + attempt)

jobs = []
for project in CONFIG['projects']:
    cache = SOURCES / project['treeFile']
    if not cache.exists():
        tree = json.loads(request(f"https://api.github.com/repos/{project['repository']}/git/trees/{project['commit']}?recursive=1"))
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps({'repository': project['repository'], 'commit': project['commit'], 'tree': tree['tree']}), encoding='utf-8')
    metadata = json.loads(cache.read_text(encoding='utf-8'))
    if metadata['commit'] != project['commit']: raise ValueError('Cached source revision does not match the pinned revision')
    for entry in metadata['tree']:
        path = entry['path']
        include = path in project['files'] or any(path.startswith(prefix) and path.endswith(suffix) for prefix, suffix in project.get('patterns', []))
        if entry['type'] == 'blob' and include:
            jobs.append((f"https://raw.githubusercontent.com/{project['repository']}/{project['commit']}/{urllib.parse.quote(path)}", SOURCES / project['directory'] / path, entry['sha']))
for book in CONFIG['readers']:
    jobs.append((book['url'], SOURCES / 'readers' / f"pg{book['id']}.txt", book['blobSha']))
with ThreadPoolExecutor(max_workers=8) as pool:
    for index, future in enumerate(as_completed([pool.submit(download, job) for job in jobs]), 1):
        future.result()
        if index % 25 == 0 or index == len(jobs): print(f'{index}/{len(jobs)} source files verified', flush=True)
print('Source download complete. Run extract-qwerty-catalog.cjs and build-local-library.py next.', flush=True)
