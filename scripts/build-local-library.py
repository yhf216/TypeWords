"""Build UTF-8 study books and a shared offline dictionary from pinned sources.

Run fetch-local-library.py and extract-qwerty-catalog.cjs first. No third-party
Python packages are needed. Large raw downloads remain in the ignored .local.
"""
import csv
import hashlib
import html
import json
from pathlib import Path
import re
import unicodedata
import zipfile

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / '.local/sources'
PUBLIC = ROOT / 'public'
WORDS = PUBLIC / 'dicts/en/word'

def key(text):
    return unicodedata.normalize('NFC', str(text)).replace('’', "'").strip().lower()

def bucket(text):
    value = 2166136261
    for char in text:
        value = ((value ^ ord(char)) * 16777619) & 0xffffffff
    return f'{value & 255:02x}'

def clean(value):
    return html.unescape(re.sub(r'<[^>]*>', '', str(value or ''))).strip()

def identifier(word):
    return 'local-' + hashlib.sha256(key(word).encode('utf-8')).hexdigest()[:16]

def save(path, data, rows=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    text = '[\n' + ',\n'.join(json.dumps(row, ensure_ascii=False, separators=(',', ':')) for row in data) + '\n]\n' if rows else json.dumps(data, ensure_ascii=False, indent=2) + '\n'
    path.write_text(text, encoding='utf-8')

def score(word):
    return len(word.get('sentences', [])) * 10 + len(word.get('phrases', [])) + len(word.get('synos', [])) + bool(word.get('etymology')) * 10

def rich_word(row):
    word = clean(row['headWord'])
    content = row.get('content', {}).get('word', {}).get('content', {})
    result = {
        'id': identifier(word), 'word': word,
        'phonetic0': clean(content.get('ukphone')), 'phonetic1': clean(content.get('usphone')),
        'trans': [{'pos': clean(t.get('pos')), 'cn': clean(t.get('tranCn'))} for t in content.get('trans', []) if clean(t.get('tranCn'))],
        'sentences': [{'c': clean(s.get('sContent')), 'cn': clean(s.get('sCn'))} for s in content.get('sentence', {}).get('sentences', []) if clean(s.get('sContent'))],
        'phrases': [{'c': clean(p.get('pContent')), 'cn': clean(p.get('pCn'))} for p in content.get('phrase', {}).get('phrases', []) if clean(p.get('pContent'))],
        'synos': [{'pos': clean(s.get('pos')), 'cn': clean(s.get('tran')), 'ws': [clean(w.get('w')) for w in s.get('hwds', []) if clean(w.get('w'))]} for s in content.get('syno', {}).get('synos', [])],
        'relWords': {'root': word, 'rels': [{'pos': clean(r.get('pos')), 'words': [{'c': clean(w.get('hwd')), 'cn': clean(w.get('tran'))} for w in r.get('words', [])]} for r in content.get('relWord', {}).get('rels', [])]},
        'etymology': [],
    }
    english = [clean(t.get('tranOther')) for t in content.get('trans', []) if clean(t.get('tranOther'))]
    if english:
        result['definition'] = '\n'.join(english)
    return result

def compact(word):
    return {field: word[field] for field in ('id', 'word', 'phonetic0', 'phonetic1', 'trans')}

def translation_lines(text):
    result = []
    for line in text.replace('\\n', '\n').splitlines():
        match = re.match(r'^([a-zA-Z./&]+\.)\s*(.+)$', line.strip())
        result.append({'pos': match[1] if match else '', 'cn': match[2] if match else line.strip()})
    return [item for item in result if item['cn']]

def main():
    rich = {}
    for word in json.loads((WORDS / 'CET4_T.json').read_text(encoding='utf-8')):
        rich[key(word['word'])] = word
    rich_books = {}
    for path in sorted((SRC / 'rich/book').glob('*.zip')):
        with zipfile.ZipFile(path) as archive:
            content = archive.read(next(n for n in archive.namelist() if n.endswith('.json'))).decode('utf-8-sig')
        records = [json.loads(line) for line in content.splitlines() if line.strip()]
        book_id = records[0]['bookId']
        words = []
        seen = set()
        for row in records:
            word = rich_word(row)
            normalized = key(word['word'])
            if not normalized or normalized in seen:
                continue
            seen.add(normalized)
            words.append(word)
            if normalized not in rich or score(word) > score(rich[normalized]):
                rich[normalized] = word
        rich_books[book_id] = words
    print(f'Converted {len(rich_books)} detailed source books; {len(rich)} distinct rich entries.', flush=True)

    existing = {row['id']: row for row in json.loads((PUBLIC / 'list/word.json').read_text(encoding='utf-8'))}
    catalog = []
    used_rich = set()
    qwerty = json.loads((SRC / 'qwerty-catalog.json').read_text(encoding='utf-8'))
    invalid_entries = []
    for metadata in qwerty:
        if metadata.get('languageCategory') != 'en' or metadata.get('language') != 'en':
            continue
        filename = metadata['url'].rsplit('/', 1)[-1]
        raw = json.loads((SRC / 'qwerty/public/dicts' / filename).read_text(encoding='utf-8'))
        words, seen = [], set()
        for item in raw:
            name = clean(item.get('name'))
            if not name:
                invalid_entries.append({'file': filename, 'reason': 'Source entry has no word name'})
                continue
            normalized = key(name)
            if not normalized or normalized in seen:
                continue
            seen.add(normalized)
            translations = item.get('trans') or []
            if isinstance(translations, str): translations = [translations]
            word = {'id': identifier(name), 'word': name, 'phonetic0': clean(item.get('ukphone')), 'phonetic1': clean(item.get('usphone')), 'trans': [{'pos': '', 'cn': clean(t)} for t in translations if clean(t)]}
            words.append(word)
            if normalized not in rich:
                rich[normalized] = word
        book_id = filename.removesuffix('.json').removesuffix('_T')
        if book_id in rich_books:
            used_rich.add(book_id)
        elif filename == 'CET4_T.json':
            used_rich.add('CET4_3')
        elif filename == 'CET6_T.json':
            used_rich.add('CET6_3')
        resource_id = 1 if metadata['id'] == 'cet4' else 'local-ielts' if metadata['id'] == 'ielts' else 'qwerty-' + metadata['id']
        row = {
            'id': resource_id, 'enName': metadata['id'], 'name': 'IELTS 雅思' if resource_id == 'local-ielts' else metadata['name'],
            'description': metadata.get('description', ''), 'url': filename if resource_id in (1, 'local-ielts') else 'QL_' + filename,
            'length': len(words), 'language': 'en', 'translateLanguage': 'zh-CN', 'version': 2, 'type': 'word',
            'category': metadata['category'], 'tags': metadata.get('tags', []), 'recommended': False,
        }
        if resource_id == 1:
            row = {**existing[1], 'version': 2}
        else:
            if resource_id == 'local-ielts':
                previous = {key(w['word']): w for w in json.loads((WORDS / row['url']).read_text(encoding='utf-8'))}
                words = [{**rich.get(key(w['word']), w), **w, 'id': previous.get(key(w['word']), w)['id']} for w in words]
                row['description'] = '雅思3575词，已补充双语例句、短语、近义词及同根词信息。'
            save(WORDS / row['url'], words, rows=True)
        catalog.append(row)

    book_list = json.loads((SRC / 'rich/bookLists.txt').read_text(encoding='utf-8'))
    descriptions = {}
    def collect(obj):
        if isinstance(obj, dict):
            if 'id' in obj and 'title' in obj:
                descriptions[obj['id']] = obj
            for value in obj.values(): collect(value)
        elif isinstance(obj, list):
            for value in obj: collect(value)
    collect(book_list)
    for book_id, words in rich_books.items():
        if book_id in used_rich:
            continue
        info = descriptions.get(book_id, {})
        prefix = book_id.split('_')[0]
        category = '国际考试' if prefix.startswith(('IELTS', 'TOEFL', 'GRE', 'GMAT', 'SAT')) else '青少年英语' if prefix.startswith(('PEP', 'BeiShi', 'WaiYan')) else '中国考试'
        row = {'id': 'kaj-' + book_id, 'enName': book_id, 'name': info.get('title', book_id), 'description': clean(info.get('introduce')) or '含双语例句、短语及近义词的本地词库。', 'url': 'KJ_' + book_id + '.json', 'length': len(words), 'language': 'en', 'translateLanguage': 'zh-CN', 'version': 1, 'type': 'word', 'category': category, 'tags': [prefix]}
        save(WORDS / row['url'], [compact(word) for word in words], rows=True)
        catalog.append(row)
    catalog = list({str(row['id']): row for row in catalog}.values())
    catalog.sort(key=lambda row: (row['id'] != 'local-ielts', 'ielts' not in (row['enName'] + row['name']).lower(), row['id'] != 1))
    save(PUBLIC / 'list/word.json', catalog)
    recommended = [row for row in catalog if row['id'] in ('local-ielts', 1, 'qwerty-cet6', 'qwerty-toefl', 'qwerty-gre', 'qwerty-gmat', 'qwerty-kaoyan', 'qwerty-IELTS_tinglichangjing', 'qwerty-IELTSVocabularyBible')]
    save(PUBLIC / 'list/recommend_word.json', recommended)
    print(f'Generated {len(catalog)} study books with {sum(row["length"] for row in catalog)} total study entries.', flush=True)

    destination = PUBLIC / 'dictionary'
    destination.mkdir(parents=True, exist_ok=True)
    handles = {f'{i:02x}': (destination / f'{i:02x}.json').open('w', encoding='utf-8') for i in range(256)}
    for handle in handles.values(): handle.write('{\n')
    first = set(handles)
    seen = set()
    examples = 0
    def output(normalized, word):
        nonlocal examples
        if not normalized or normalized in seen: return
        seen.add(normalized)
        examples += bool(word.get('sentences'))
        shard = bucket(normalized)
        handle = handles[shard]
        if shard not in first: handle.write(',\n')
        first.discard(shard)
        handle.write(json.dumps(normalized, ensure_ascii=False) + ':' + json.dumps(word, ensure_ascii=False, separators=(',', ':')))
    with (SRC / 'ecdict/ecdict.csv').open(encoding='utf-8-sig', newline='') as handle:
        for item in csv.DictReader(handle):
            name = item['word'].strip()
            normalized = key(name)
            word = {'id': identifier(name), 'word': name, 'phonetic0': item['phonetic'], 'phonetic1': item['phonetic'], 'trans': translation_lines(item['translation'])}
            if item.get('definition'): word['definition'] = item['definition'].replace('\\n', '\n')
            if normalized in rich:
                detail = rich[normalized]
                word = {**word, **detail, 'phonetic0': detail.get('phonetic0') or item['phonetic'], 'phonetic1': detail.get('phonetic1') or item['phonetic'], 'definition': detail.get('definition') or word.get('definition', '')}
            if word.get('trans') or word.get('definition'):
                output(normalized, word)
    for normalized, word in rich.items(): output(normalized, word)
    for handle in handles.values():
        handle.write('\n}\n')
        handle.close()
    sources = []
    for filename, label, license_name in [('RealKai42-qwerty-learner-tree.json', 'Qwerty Learner', 'GPL-3.0'), ('kajweb-dict-tree.json', 'kajweb/dict', 'Source repository does not specify a license'), ('skywind3000-ECDICT-tree.json', 'ECDICT', 'MIT')]:
        metadata = json.loads((SRC / filename).read_text(encoding='utf-8'))
        sources.append({'name': label, 'repository': 'https://github.com/' + metadata['repository'], 'commit': metadata['commit'], 'license': license_name})
    manifest = {'generatedAt': '2026-11-29', 'books': len(catalog), 'studyEntries': sum(row['length'] for row in catalog), 'dictionaryEntries': len(seen), 'entriesWithExamples': examples, 'shards': 256, 'hash': 'FNV-1a UTF-32 code points, low byte', 'skippedInvalidEntries': invalid_entries, 'sources': sources}
    save(PUBLIC / 'library-manifest.json', manifest)
    licenses = PUBLIC / 'library-licenses'
    licenses.mkdir(exist_ok=True)
    for source, name in [('qwerty/LICENSE', 'Qwerty-Learner-LICENSE.txt'), ('ecdict/LICENSE', 'ECDICT-LICENSE.txt')]:
        (licenses / name).write_bytes((SRC / source).read_bytes())
    print(json.dumps(manifest, ensure_ascii=False, indent=2), flush=True)

if __name__ == '__main__':
    main()
