"""Prompt do dowolnego modelu AI i odczyt jego odpowiedzi (JSON z oceną dalszego wzrostu 1–5)."""
import json
import re

from .regresja import Z_NAZWA, ZAKRES_NAZWA, powod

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


def _dane(k):
    """Wszystkie wyliczenia programu dla AI, po jednym w wierszu; brakujące pominięte."""
    i, w, o = k["info"], k["info"].get("waluta") or "", []
    rynek = "WIG" if k["rynek"] == "WIG" else "S&P 500"
    for x in k["linie"]:
        wb = k["wobec"].get(x["w"])
        o.append(f"linia regresji {ZAKRES_NAZWA[x['w']]}: {_p(x['kat'], 2)} na tydzień, {_p(x['razem'], 0)} przez cały zakres; kurs {_p(x['z'], 0)} wobec linii; typowe wahania ±{x['s'] * 100:.0f} %" + (f"; wynik wobec {rynek}: {_p(wb, 0)}" if wb is not None else ""))
    if k["sygnaly"]:
        o.append("sygnały za wzrostem: " + (", ".join(n for n, t in k["sygnaly"] if t) or "brak") + "; przeciw: " + (", ".join(n for n, t in k["sygnaly"] if not t) or "brak"))
    if k.get("rozrzut"):
        q = k["rozrzut"]
        o.append(f"historia podobnie zmiennych papierów po 12 miesiącach: 1 na 10 najgorszych {q['zle']} % lub gorzej, środek {q['srodek']:+d} %, 1 na 10 najlepszych {q['dobre']:+d} % lub lepiej; spadek o 20 % po drodze w {q['spadek']} % przypadków")
    if k.get("szansa"):
        q = k["szansa"]
        o.append(f"częstość wyższego kursu po roku przy takim układzie linii: {q['m12'] or q['zw12']} %, zwykle {q['zw12']} %")
    if k["z"]:
        o.append("czas w kanale prostej regresji (± 2 odchylenia samej prostej; dużo = równy wzrost): " + "; ".join(f"{Z_NAZWA[z]}: prosta {_p(x['rok'], 0)} na rok, {x['czas'] * 100:.0f} % czasu w kanale, {powod(x) or 'spełnia moje warunki'}" + (f", miejsce {k['miejsca'][z]} w moim rankingu" if k["miejsca"].get(z) else "") for z, x in k["z"].items()))
    o.append(f"zmiana kursu z 6 miesięcy: {_p(k.get('r6'), 0)}; beta do {rynek}: {_l(k.get('bt'))}")
    p = k.get("prognozy") or {}
    pr = [f"{n} {_p(p[a], 0)}" for a, n in (("przych0", "przychody ten rok"), ("przych1", "przychody następny rok"), ("zysk0", "zysk na akcję ten rok"), ("zysk1", "zysk na akcję następny rok"), ("zysk5", "zysk na akcję przez 5 lat, na rok"), ("rew", "zmiana prognozy zysku z 90 dni")) if p.get(a) is not None]
    if pr:
        o.append(f"prognozy analityków ({p.get('zrodlo')}): " + ", ".join(pr))
    if k.get("zgoda"):
        o.append(f"kurs a prognozy: linia z 1 roku {_p(k['zgoda']['kurs'], 0)}, prognozowany zysk {_p(k['zgoda']['zysk'], 0)} – {k['zgoda']['opis']}")
    s = k.get("wsk") or {}
    ws = [f"{n} {f(s[a][0])}" for a, n, f in (("przych5", f"przychody łącznie przez {(s.get('przych5') or [0, 5])[1]} lat(a)", lambda x: _p(x, 0)), ("przych1", "przychody r/r", lambda x: _p(x, 0)), ("zysk1", "zysk r/r", lambda x: _p(x, 0)), ("roe", "ROE", lambda x: _p(x, 0)),
          ("roic", "ROIC", lambda x: _p(x, 0)), ("de", "dług ÷ kapitał własny", _l), ("fcf", "wolna gotówka", lambda x: _kw(x, w)), ("peg", "PEG", _l)) if s.get(a)]
    if ws:
        o.append("wskaźniki: " + ", ".join(ws))
    if i.get("typ") != "ETF":
        o.append(f"C/Z {_l(i.get('pe'))}, prognozowane C/Z {_l(i.get('fpe'))}, cena/przychody {_l(i.get('ps'))}, marża operacyjna {_p(i.get('marza_op'), 0)}")
        o.append("wyniki roczne: " + ("; ".join(f"{r[0]}: przychody {_kw(r[1], w)}, zysk netto {_kw(r[2], w)}" for r in k["lata"]) or "brak"))
    if i.get("raport"):
        o.append(f"następny raport: {i['raport']}")
    if i.get("sklad"):
        o.append("największe pozycje funduszu: " + ", ".join(f"{a} {b * 100:.1f} %" for a, b in i["sklad"]))
    return "\n".join(f"- {x}" for x in o)


def prompt(k, dzis):
    """`k` = karta z Api.karta."""
    etf = k["info"].get("typ") == "ETF"
    i, w = k["info"], k["info"].get("waluta") or ""
    return f"""Jesteś doświadczonym analitykiem giełdowym. Dziś jest {dzis}. Przeszukaj internet i oceń, czy wzrost kursu {"tego ETF-u" if etf else "tej spółki"} ma szansę trwać przez najbliższe 3–12 miesięcy.

{"ETF" if etf else "Spółka"}: {i['nazwa']} ({k['t']}), {i.get('sektor') or '?'} / {i.get('branza') or '?'}
Kapitalizacja: {_kw(i.get('mc'), w)}

Moje wyliczenia (nie powtarzaj ich, użyj w ocenie; częstości pochodzą z historii i słabo odróżniają spółki, więc nie traktuj ich jak prognozy):
{_dane(k)}

Sprawdź w źródłach: {"skład i koszt funduszu, które spółki i branże dają wzrost, czy ich wyniki to potwierdzają, wycenę całego indeksu" if etf else "ostatni raport i prognozy zarządu, co konkretnie podnosi kurs, czy wyniki to potwierdzają, konkurencję, zadłużenie, emisje akcji"}, najbliższe ważne daty.
Oceń też: (1) sentyment – czy nastawienie do niej w ostatnich tygodniach się poprawia, czy psuje i dlaczego (wiadomości, zmiany rekomendacji i prognoz, zachowanie branży); (2) czy moje wyliczenia, prognozy analityków i to, co znalazłeś, układają się w spójną całość; (3) czy szansa na dalszy wzrost jest większa, typowa czy mniejsza niż zwykle dla takiego papieru – bez podawania procentów.
Zasady: tylko fakty z linkiem do źródła; czego nie znajdziesz, wpisz „brak danych”; nie podawaj cen docelowych; bądź krytyczny, bo sam silny wzrost kursu nie jest argumentem.

Ocena dalszego wzrostu: 1 = {OCENY[1]}, 2 = {OCENY[2]}, 3 = {OCENY[3]}, 4 = {OCENY[4]}, 5 = {OCENY[5]}.

Odpowiedz po polsku wyłącznie tym JSON-em, bez tekstu przed nim i po nim:
{{
  "ticker": "{k['t']}",
  "model": "nazwa modelu",
  "ocena_wzrostu": 0,
  "pewnosc": "niska | srednia | wysoka",
  "podsumowanie": "2–3 zdania: dlaczego taka ocena",
  "czy_ma_sens": "tak | niepewne | nie",
  "czy_ma_sens_opis": "czy regresja, prognozy analityków i wiadomości do siebie pasują; co się nie zgadza",
  "sentyment": "poprawia się | bez zmian | psuje się",
  "sentyment_opis": "1–2 zdania z konkretnym powodem",
  "szansa_wzrostu": "większa | typowa | mniejsza",
  "szansa_opis": "dlaczego",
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
    ze = lambda k, *w: next((x for x in w if x in s(k).lower()), "") if "|" not in s(k) else ""   # przepisany szablon = brak odpowiedzi
    dod = {"sens": ze("czy_ma_sens", "niepewne", "tak", "nie"), "sens_opis": s("czy_ma_sens_opis"), "sentyment": ze("sentyment", "poprawia się", "bez zmian", "psuje się"), "sentyment_opis": s("sentyment_opis"),
           "szansa": ze("szansa_wzrostu", "większa", "typowa", "mniejsza"), "szansa_opis": s("szansa_opis")}
    return {**dod, "data": dzis, "model": s("model") if s("model") not in ("", "nazwa modelu") else "AI", "ocena": o, "pewnosc": s("pewnosc"), "podsumowanie": s("podsumowanie"),
            "powody": _lista(d.get("dlaczego_rosnie")), "naped": _lista(d.get("co_napedzi_dalej")), "ryzyka": _lista(d.get("ryzyka")), "koniec": s("koniec_wzrostu_jesli"), "daty": _lista(d.get("daty"))}
