# EBS 수능특강 Light 영어 단어 → vocab.html 의 vocab-data 안 '수특 라이트' 블록(%light 파트)을 채운다.
#
#   python3 tools/suteuk_light.py
#
# 원본은 tools/data/suteuk_light.tsv (챕터 · 쪽 · 구분 · 영단어 · 뜻). 새 사진을 받으면 tsv 에 줄을 더하고 CHAPTER 에 제목을 추가한다.
# 기준(사용자 지정): 각 쪽의 Words & Phrases 전부(구분 '단어') + 지문 바로 아래 *, **, *** 단어(구분 '각주'). 사진 5쪽 = 챕터 1개.
# 같은 챕터 안에서 또 나온 단어는 처음 나온 쪽에 하나로 합치고, 뜻이 다르면 " / "로 함께 적는다. 다른 챕터면 따로 넣는다.
# 그룹 이름 SL{챕터:02d}-{쪽} → 화면에는 "p.8". 단어 ID = "그룹:영단어"(학습 기록 키)라 이미 넣은 단어의 쪽·철자는 바꾸지 않는다.
import csv, os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
TSV = os.path.join(ROOT, "tools", "data", "suteuk_light.tsv")
HTML = os.path.join(ROOT, "vocab.html")
CHAPTER = {1: "글의 목적 파악", 2: "심경·분위기 파악", 3: "요지·주장 파악", 4: "함축적 의미 파악",
           6: "도표·실용문 내용 (불)일치", 7: "내용 불일치", 8: "어법 정확성 파악"}   # 5는 사진에 제목이 안 보여 비워 둠
BEGIN = "// ===== 수특 라이트 시작 (tools/suteuk_light.py 가 채움 · 직접 고치지 않는다) ====="
END = "// ===== 수특 라이트 끝 ====="

chapters = {}
with open(TSV, encoding="utf-8", newline="") as f:
    for r in csv.DictReader(f, delimiter="\t", quoting=csv.QUOTE_NONE):
        ch, page, w, m = int(r["챕터"]), int(r["쪽"]), r["영단어"].strip(), r["뜻"].strip()
        assert w and m and "|" not in w + m and r["구분"] in ("단어", "각주"), r
        words = chapters.setdefault(ch, {})          # 영단어 → [쪽, [뜻...]]
        old = words.setdefault(w, [page, []])
        if m not in old[1]:
            old[1].append(m)

out, total = [BEGIN, "%light 수특 라이트"], 0
for ch in sorted(chapters):
    out.append(f"@챕터 {ch}" + (f" | {CHAPTER[ch]}" if ch in CHAPTER else ""))
    pages = {}
    for w, (page, ms) in chapters[ch].items():
        pages.setdefault(page, []).append(f"{w}|{' / '.join(ms)}")
    for page in sorted(pages):
        out += [f"#SL{ch:02d}-{page}"] + pages[page]
    total += len(chapters[ch])
    print(f"챕터 {ch}: {len(chapters[ch])}개")
out.append(END)

html = open(HTML, encoding="utf-8").read()
assert html.count(BEGIN) == 1 and html.count(END) == 1
a, b = html.index(BEGIN), html.index(END) + len(END)
open(HTML, "w", encoding="utf-8").write(html[:a] + "\n".join(out) + html[b:])
print("합계", total)
