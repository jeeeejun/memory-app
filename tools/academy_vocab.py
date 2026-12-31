# 학원 모의고사 단어장(1~12회) → vocab.html 의 vocab-data 안 '학원 단어장' 블록을 채운다.
#
#   python3 tools/academy_vocab.py --xlsx 단어장.xlsx   엑셀 → tools/data/academy_vocab.tsv 를 다시 만들고 vocab.html 을 채움 (openpyxl 필요)
#   python3 tools/academy_vocab.py                      tsv → vocab.html 만 채움
#
# 엑셀 모양: 시트 "1회"~"12회". 시트 안에서 문항 번호 줄(1, 2, … "16~17", "41~42", "43~45") → 'voca' 줄 → [영단어, 뜻] 줄들.
# 정리 규칙 (엑셀 → tsv, tsv 는 엑셀 내용을 그대로 옮긴 원본 역할):
#   - 앞뒤 공백과 겹친 공백 정리
#   - 단어 뒤에 붙은 품사 표시 떼기: "temporarily ad" → "temporarily" (ad · a · prep)
#   - 엑셀 수식 오류(#NAME?)는 셀의 수식 글자에서 뜻을 살린다: "=- 완전 새것인" → "완전 새것인"
#   - 문항 "16-17" → "16~17"
# 채우기 규칙 (tsv → vocab.html):
#   - 회차마다 따로 넣는다. 다른 회에 또 나온 단어도 그 회에 또 넣는다(학습 기록도 회차별).
#   - 같은 회 안에서 또 나오면 처음 나온 문항에 하나로 합친다. 뜻이 다르면 " / "로 함께 적는다(예: prime → 주요한, 대표적인 / 준비시키다).
#   - 출처 줄 "@1회 | 25년 3모" (회차 | 어느 시험인지, EXAM 표). 모두 고2 모의고사 → vocab.html 의 '%g2 고2 모고' 파트.
#   - 그룹 이름 H{회:02d}-{문항} (예: H01-18, H03-16~17) → 화면에는 "18번", "16~17번".
#   - 단어 ID = "그룹:영단어" (학습 기록 키). 이미 넣은 단어의 회·문항·철자를 바꾸면 그 단어의 기록이 초기화된다.
import csv, os, re, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
TSV = os.path.join(ROOT, "tools", "data", "academy_vocab.tsv")
HTML = os.path.join(ROOT, "vocab.html")
# 회차 → 시험 (모두 고2 전국연합학력평가). 1~5회는 사용자가 알려 준 대로, 6~12회는 같은 규칙(같은 달을 최근 해부터)으로 잇되
# 각 회의 18·21번 단어를 기출 지문 주제와 대조해 확인했다(예: 12회 18번 상품권 기부 요청·21번 최고 수행을 위한 동기 = 22년 11모).
EXAM = {1: "25년 3모", 2: "24년 3모", 3: "23년 3모", 4: "25년 6모", 5: "24년 6모", 6: "23년 6모",
        7: "25년 9모", 8: "24년 9모", 9: "23년 9모", 10: "24년 10모", 11: "23년 11모", 12: "22년 11모"}
BEGIN = "// ===== 학원 단어장 1~12회 시작 (tools/academy_vocab.py 가 채움 · 직접 고치지 않는다) ====="
END = "// ===== 학원 단어장 끝 ====="
GRP = re.compile(r"\s*(\d+)\s*(?:[~\-]\s*(\d+))?\s*")
POS = re.compile(r"\s+(ad|a|prep)$")


def tidy(s):
    return re.sub(r"\s+", " ", str(s)).strip()


def from_xlsx(path):
    import openpyxl  # 엑셀을 다시 읽을 때만 필요
    vals = openpyxl.load_workbook(path, data_only=True)
    forms = openpyxl.load_workbook(path, data_only=False)
    rows, fixed = [], []
    for ws in vals.worksheets:
        m = re.fullmatch(r"\s*(\d+)\s*회\s*", ws.title)
        assert m, f"시트 이름이 'N회'가 아님: {ws.title!r}"
        rnd, q = int(m.group(1)), None
        fws = forms[ws.title]
        for r in range(1, ws.max_row + 1):
            a, b = ws.cell(r, 1).value, ws.cell(r, 2).value
            if a is None and b is None:
                continue
            if b is None:
                if isinstance(a, (int, float)) or (isinstance(a, str) and GRP.fullmatch(a)):
                    g = GRP.fullmatch(str(int(a)) if isinstance(a, float) else str(a))
                    q = g.group(1) + ("~" + g.group(2) if g.group(2) else "")
                continue  # 'voca' 같은 머리 줄
            assert q is not None, (ws.title, r)
            w, mean = tidy(a), tidy(b)
            if mean.startswith("#"):  # 수식 오류 → 수식 글자에서 뜻 살리기
                f = str(fws.cell(r, 2).value or "")
                mean = tidy(re.sub(r"^=\s*-?\s*", "", f))
                fixed.append((rnd, q, w, mean))
            if POS.search(w):
                fixed.append((rnd, q, w, "→ " + POS.sub("", w)))
                w = POS.sub("", w)
            assert w and mean and not mean.startswith("#"), (ws.title, r, w, mean)
            rows.append((rnd, q, w, mean))
    rows.sort(key=lambda x: x[0])  # 시트 순서가 섞여 있어도 회차 순으로 (같은 회 안의 순서는 그대로)
    os.makedirs(os.path.dirname(TSV), exist_ok=True)
    with open(TSV, "w", encoding="utf-8", newline="") as f:
        wr = csv.writer(f, delimiter="\t", lineterminator="\n")
        wr.writerow(["회", "문항", "영단어", "뜻"])
        wr.writerows(rows)
    print(f"엑셀 → {os.path.relpath(TSV, ROOT)}: {len(rows)}줄, 고친 곳 {len(fixed)}개")
    for x in fixed:
        print("   ", x)


def load_tsv():
    with open(TSV, encoding="utf-8") as f:
        rd = csv.reader(f, delimiter="\t")
        head = next(rd)
        assert head == ["회", "문항", "영단어", "뜻"], head
        return [(int(r[0]), r[1], r[2], r[3]) for r in rd if r]


def build(rows):
    rounds = {}  # 회 → [(문항, [(영단어, 뜻)])], 문항은 처음 나온 순서
    merged = 0
    for rnd, q, w, mean in rows:
        assert not re.match(r"[@#%/]", w) and "|" not in w and "|" not in mean and "</" not in w + mean, (rnd, q, w, mean)
        groups = rounds.setdefault(rnd, [])
        seen = {k.lower(): (gi, wi) for gi, (_, ws) in enumerate(groups) for wi, (k, _) in enumerate(ws)}
        if w.lower() in seen:  # 같은 회 안에서 또 나옴 → 처음 나온 곳에 합침
            gi, wi = seen[w.lower()]
            k, old = groups[gi][1][wi]
            parts = [p.strip() for p in old.split(" / ")]
            sub = lambda x: {t.strip() for t in x.split(",")}
            if not any(sub(mean) <= sub(p) for p in parts):  # 이미 있는 뜻이면 그대로, 더 자세한 뜻이면 바꿔 넣음
                parts = [p for p in parts if not sub(p) <= sub(mean)] + [mean]
                groups[gi][1][wi] = (k, " / ".join(parts))
            merged += 1
            continue
        for g, ws in groups:
            if g == q:
                ws.append((w, mean))
                break
        else:
            groups.append((q, [(w, mean)]))
    lines, total = [BEGIN], 0
    for rnd in sorted(rounds):
        lines.append(f"@{rnd}회 | {EXAM[rnd]}" if rnd in EXAM else f"@{rnd}회")
        for q, ws in rounds[rnd]:
            lines.append(f"#H{rnd:02d}-{q}")
            lines += [f"{w}|{m}" for w, m in ws]
            total += len(ws)
        print(f"  {rnd}회: {sum(len(ws) for _, ws in rounds[rnd])}개")
    lines.append(END)
    print(f"학원 단어장 {len(rounds)}회 {total}개 (같은 회 안에서 합친 단어 {merged}개)")
    return "\n".join(lines)


def main():
    if "--xlsx" in sys.argv:
        from_xlsx(sys.argv[sys.argv.index("--xlsx") + 1])
    block = build(load_tsv())
    s = open(HTML, encoding="utf-8").read()
    i, j = s.find(BEGIN), s.find(END)
    assert i >= 0 and j > i, "vocab.html 에 학원 단어장 표시 줄(BEGIN/END)이 없음"
    s = s[:i] + block + s[j + len(END):]
    open(HTML, "w", encoding="utf-8").write(s)
    print("vocab.html 채움")


if __name__ == "__main__":
    main()
