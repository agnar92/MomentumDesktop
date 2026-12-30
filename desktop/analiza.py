"""Prompt do dowolnego modelu AI i odczyt jego odpowiedzi (JSON z oceną dalszego wzrostu 1–5)."""
import json
import re

OCENY = {1: "wzrost raczej się skończył", 2: "słaby potencjał", 3: "trudno powiedzieć", 4: "dobry potencjał", 5: "bardzo dobry potencjał"}


def _p(x, k=1):
    return "brak" if x is None else f"{x * 100:+.{k}f} %".replace(".", ",")


def _kw(x, wal=""):
    if x is None:
        return "brak"
    for d, n in ((1e9, "mld"), (1e6, "mln")):
        if abs(x) >= d:
            return f"{x / d:.1f} {n} {wal}".replace(".", ",").strip()
    return f"{x:.0f} {wal}".strip()


def _l(x):
    return "brak" if x is None else f"{x:.1f}".replace(".", ",")


def prompt(k, dzis):
    """`k` = karta z Api.karta."""
    etf = k["info"].get("typ") == "ETF"
    i, w = k["info"], k["info"].get("waluta") or ""
    lata = "; ".join(f"{r[0]}: przychody {_kw(r[1], w)}, zysk netto {_kw(r[2], w)}" for r in k["lata"]) or "brak"
    return f"""Jesteś doświadczonym analitykiem giełdowym. Dziś jest {dzis}. Przeszukaj internet i oceń, czy wzrost kursu {"tego ETF-u" if etf else "tej spółki"} ma szansę trwać przez najbliższe 3–12 miesięcy.

{"ETF" if etf else "Spółka"}: {i['nazwa']} ({k['t']}), {i.get('sektor') or '?'} / {i.get('branza') or '?'}
Kapitalizacja: {_kw(i.get('mc'), w)}

Moje dane (nie powtarzaj ich, użyj w ocenie):
- linia regresji z 30 tygodni rośnie o {_p(k.get('kt'))} na tydzień; kurs jest {_p(k.get('z'), 0)} względem linii
- zmiana kursu z 6 miesięcy: {_p(k.get('r6'), 0)}; beta do {'WIG' if k['t'].endswith('.WA') else 'S&P 500'}: {_l(k.get('bt'))}
- C/Z {_l(i.get('pe'))}, prognozowane C/Z {_l(i.get('fpe'))}, cena/przychody {_l(i.get('ps'))}
- przychody r/r {_p(i.get('wzrost_przych'), 0)}, zysk r/r {_p(i.get('wzrost_zysku'), 0)}, marża operacyjna {_p(i.get('marza_op'), 0)}
- wyniki roczne: {lata}

Sprawdź w źródłach: {"skład i koszt funduszu, które spółki i branże dają wzrost, czy ich wyniki to potwierdzają, wycenę całego indeksu" if etf else "ostatni raport i prognozy zarządu, co konkretnie podnosi kurs, czy wyniki to potwierdzają, konkurencję, zadłużenie, emisje akcji"}, najbliższe ważne daty.
Zasady: tylko fakty z linkiem do źródła; czego nie znajdziesz, wpisz „brak danych”; nie podawaj cen docelowych; bądź krytyczny, bo sam silny wzrost kursu nie jest argumentem.

Ocena dalszego wzrostu: 1 = {OCENY[1]}, 2 = {OCENY[2]}, 3 = {OCENY[3]}, 4 = {OCENY[4]}, 5 = {OCENY[5]}.

Odpowiedz po polsku wyłącznie tym JSON-em, bez tekstu przed nim i po nim:
{{
  "ticker": "{k['t']}",
  "model": "nazwa modelu",
  "ocena_wzrostu": 0,
  "pewnosc": "niska | srednia | wysoka",
  "podsumowanie": "2–3 zdania: dlaczego taka ocena",
  "dlaczego_rosnie": [{{"tekst": "…", "zrodlo": "link"}}],
  "co_napedzi_dalej": [{{"tekst": "…", "zrodlo": "link"}}],
  "ryzyka": [{{"tekst": "…", "zrodlo": "link"}}],
  "koniec_wzrostu_jesli": "co musiałoby się stać, żeby uznać, że wzrost się skończył",
  "daty": [{{"data": "RRRR-MM-DD", "tekst": "…"}}]
}}"""


def _json(tekst):
    t = tekst.replace("\u00a0", " ")
    for proba in (t, re.sub(r"\\([_\[\]#*&.\-])", r"\1", t).replace("“", '"').replace("”", '"')):
        for m in re.finditer(r"\{", proba):
            s = re.sub(r",(\s*[}\]])", r"\1", proba[m.start():])
            try:
                d, _ = json.JSONDecoder().raw_decode(s)
            except ValueError:
                continue
            if isinstance(d, dict) and "ocena_wzrostu" in d:
                return d
    return None


def _lista(x):
    out = []
    for e in x if isinstance(x, list) else [x] if x else []:
        e = e if isinstance(e, dict) else {"tekst": e}
        t = str(e.get("tekst") or "").strip()
        if t:
            z = str(e.get("zrodlo") or "").strip()
            m = re.search(r"https?://[^\s)\]>\"]+", z)
            out.append({"tekst": t, "zrodlo": m.group(0) if m else "", "data": str(e.get("data") or "")})
    return out


def odczytaj(tekst, dzis):
    """Wklejona odpowiedź -> wpis analizy. ValueError, gdy nie ma w niej JSON-a z oceną 1–5."""
    d = _json(tekst or "")
    if d is None:
        raise ValueError("Nie znalazłem JSON-a z polem „ocena_wzrostu”. Wklej całą odpowiedź modelu.")
    m = re.search(r"\d+", str(d["ocena_wzrostu"]))
    o = int(m.group(0)) if m else 0
    if not 1 <= o <= 5:
        raise ValueError("Ocena dalszego wzrostu musi być liczbą od 1 do 5.")
    s = lambda k: str(d.get(k) or "").strip()
    return {"data": dzis, "model": s("model") if s("model") not in ("", "nazwa modelu") else "AI", "ocena": o, "pewnosc": s("pewnosc"), "podsumowanie": s("podsumowanie"),
            "powody": _lista(d.get("dlaczego_rosnie")), "naped": _lista(d.get("co_napedzi_dalej")), "ryzyka": _lista(d.get("ryzyka")), "koniec": s("koniec_wzrostu_jesli"), "daty": _lista(d.get("daty"))}
