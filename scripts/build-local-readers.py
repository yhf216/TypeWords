"""Convert complete Gutenberg texts into manageable original-English passages."""
import hashlib
import json
from pathlib import Path
import re
import shutil

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / 'public'
config = json.loads((ROOT / 'scripts/library-sources.json').read_text(encoding='utf-8'))
catalog = json.loads((PUBLIC / 'list/article.json').read_text(encoding='utf-8'))
catalog = [row for row in catalog if not str(row['id']).startswith('reader-pg')]
for row in catalog:
    path = PUBLIC / 'dicts/en/article' / row['url']
    if path.exists():
        row['length'] = len(json.loads(path.read_text(encoding='utf-8')))
        if row.get('enName') == 'nce1': row['description'] = '仓库随附的新概念英语1示例课文，共5篇。'
source_directory = PUBLIC / 'reading-sources'
source_directory.mkdir(exist_ok=True)
for book in config['readers']:
    source = ROOT / '.local/sources/readers' / f"pg{book['id']}.txt"
    data = source.read_bytes()
    if hashlib.sha1(f'blob {len(data)}\0'.encode() + data).hexdigest() != book['blobSha']: raise ValueError('Reader checksum mismatch')
    text = data.decode('utf-8-sig').replace('\r\n', '\n')
    start = re.search(r'\*\*\*\s*START OF (?:THIS |THE )?PROJECT GUTENBERG[^\n]*\n', text, re.I)
    end = re.search(r'\*\*\*\s*END OF (?:THIS |THE )?PROJECT GUTENBERG', text, re.I)
    if not start or not end: raise ValueError(f'Gutenberg body markers missing in {source.name}')
    body = text[start.end():end.start()].strip()
    paragraphs = [' '.join(line.strip() for line in block.splitlines()).strip() for block in re.split(r'\n\s*\n', body) if block.strip()]
    chunks, current, count = [], [], 0
    for paragraph in paragraphs:
        if count >= 650:
            chunks.append('\n\n'.join(current))
            current, count = [], 0
        current.append(paragraph)
        count += len(paragraph.split())
    if current: chunks.append('\n\n'.join(current))
    articles = [{'id': f"pg{book['id']}-{index:04d}", 'title': f"{book['title']} · {index:03d}", 'titleTranslate': f"{book['translation']} · 阅读片段{index}", 'text': chunk, 'textTranslate': '', 'audioSrc': '', 'lrcPosition': []} for index, chunk in enumerate(chunks, 1)]
    path = PUBLIC / 'dicts/en/article' / f"PG_{book['id']}.json"
    path.write_text(json.dumps(articles, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    shutil.copyfile(source, source_directory / source.name)
    catalog.append({'id': f"reader-pg{book['id']}", 'enName': f"pg{book['id']}", 'name': book['translation'] + '（英文原著）', 'description': '完整英文原著，按阅读片段分组；不含人工中文译文，支持例句查词和朗读。', 'url': path.name, 'length': len(articles), 'language': 'en', 'translateLanguage': 'en', 'version': 1, 'type': 'article', 'category': '英文原著', 'tags': ['阅读', '英文原文']})
(PUBLIC / 'list/article.json').write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
(PUBLIC / 'list/recommend_article.json').write_text(json.dumps(catalog[:4], ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(f'Reading library: {len(catalog)} books, {sum(row["length"] for row in catalog)} passages.')
