"""Validate catalog counts, dictionary shards and stable IELTS study identifiers."""
import json
from pathlib import Path
import subprocess
import importlib.util

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('library', ROOT / 'scripts/build-local-library.py')
library = importlib.util.module_from_spec(spec)
spec.loader.exec_module(library)
catalog = json.loads((ROOT / 'public/list/word.json').read_text(encoding='utf-8'))
manifest = json.loads((ROOT / 'public/library-manifest.json').read_text(encoding='utf-8'))
assert len({str(row['id']) for row in catalog}) == len(catalog)
for row in catalog:
    words = json.loads((ROOT / 'public/dicts/en/word' / row['url']).read_text(encoding='utf-8'))
    assert len(words) == row['length'], row['url']
    assert len({str(word['id']) for word in words}) == len(words), row['url']
    assert all(word['word'].strip() and isinstance(word['trans'], list) for word in words), row['url']
old = json.loads(subprocess.check_output(['git', '-c', f'safe.directory={ROOT.as_posix()}', 'show', '970acea:public/dicts/en/word/IELTS_3_T.json'], cwd=ROOT))
current = json.loads((ROOT / 'public/dicts/en/word/IELTS_3_T.json').read_text(encoding='utf-8'))
assert {word['word']: word['id'] for word in old} == {word['word']: word['id'] for word in current}, 'IELTS study identifiers changed'
assert sum(bool(word.get('sentences')) for word in current) >= 3500, 'IELTS example coverage regressed'
dictionary_count = 0
for path in (ROOT / 'public/dictionary').glob('*.json'):
    shard = json.loads(path.read_text(encoding='utf-8'))
    assert all(library.bucket(key) == path.stem for key in shard), path.name
    dictionary_count += len(shard)
assert dictionary_count == manifest['dictionaryEntries']
for row in json.loads((ROOT / 'public/list/article.json').read_text(encoding='utf-8')):
    articles = json.loads((ROOT / 'public/dicts/en/article' / row['url']).read_text(encoding='utf-8'))
    assert len(articles) == row['length'] and all(article['text'].strip() for article in articles), row['url']
print(f'Validated {len(catalog)} study books, {dictionary_count} lookup entries, reading passages, and unchanged IELTS progress IDs.')
