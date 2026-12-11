"""전국생활쓰레기배출정보 CSV → 앱에 넣을 압축 JSON.
같은 시군구 안에서 배출 일정이 같은 구역끼리 묶고, 반복 문자열은 사전(S)으로 뺀다."""
import csv, io, sys, json, collections
src, out = sys.argv[1], sys.argv[2]
rows = list(csv.DictReader(io.StringIO(open(src, "rb").read().decode("cp949"))))
SCHED = ['배출장소유형','생활쓰레기배출요일','생활쓰레기배출시작시각','생활쓰레기배출종료시각','음식물쓰레기배출요일','음식물쓰레기배출시작시각','음식물쓰레기배출종료시각','재활용품배출요일','재활용품배출시작시각','재활용품배출종료시각','미수거일']
TEXT = ['배출장소','생활쓰레기배출방법','음식물쓰레기배출방법','재활용품배출방법','일시적다량폐기물배출방법','일시적다량폐기물배출장소','일시적다량폐기물배출시작시각','일시적다량폐기물배출종료시각','관리부서명','관리부서전화번호']
strs, idx = [], {}
def s(v):
    v = (v or "").strip()
    if v not in idx: idx[v] = len(strs); strs.append(v)
    return idx[v]
regions = collections.OrderedDict()
for r in rows:
    regions.setdefault((r['시도명'].strip(), r['시군구명'].strip()), collections.OrderedDict()).setdefault(tuple(r[f] for f in SCHED), []).append(r)
data = {}
for (sido, sgg), groups in regions.items():
    zs = []
    for key, rs in sorted(groups.items(), key=lambda kv: -len(kv[1])):
        common = lambda f: collections.Counter(x[f].strip() for x in rs).most_common(1)[0][0]
        names = []
        for x in rs:
            n = x['관리구역명'].strip()
            if n in ('', '없음'): n = x['관리구역대상지역명'].strip()
            if n and n != '없음' and n not in names: names.append(n)
        date = max(x['데이터기준일자'] for x in rs)
        zs.append([[s(v) for v in key], [s(common(f)) for f in TEXT], [s(n[:40]) for n in names[:6]], len(names), date])
    data.setdefault(sido, {})[sgg] = zs
json.dump({"S": strs, "R": data}, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("regions", sum(len(v) for v in data.values()), "groups", sum(len(z) for v in data.values() for z in v.values()), "strings", len(strs))
