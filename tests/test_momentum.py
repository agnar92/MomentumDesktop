import datetime as dt
import json
import threading
import time
import urllib.error
import urllib.request

import pytest

from desktop import analiza, app, dane
from desktop import regresja as R
from desktop.finviz import parse_karta
from desktop.store import Store

START = dt.date(2021, 1, 4)


def seria(n, wzrost=0.01, c=None):
    c = c or [100 * (1 + wzrost) ** i for i in range(n)]
    return {"d": [(START + dt.timedelta(days=7 * i)).isoformat() for i in range(n)], "o": c, "c": c, "h": [x * 1.01 for x in c], "l": [x * 0.99 for x in c]}


def test_linia():
    c = [100 * 1.02 ** i for i in range(40)]
    x = R.linia(c)
    assert x["kat"] == pytest.approx(0.02) and x["z"] == pytest.approx(0) and len(x["v"]) == 30
    assert R.linia(c[:-1] + [c[-1] * 1.3])["z"] > 0.1
    assert R.linia(c[:29]) is None


def test_zamkniete_tygodnie():
    d = ["2026-12-14", "2026-12-21", "2026-12-28"]
    assert R.zamkniete(d, dt.date(2027, 1, 1)) == 2      # piątek: tydzień jeszcze trwa
    assert R.zamkniete(d, dt.date(2027, 1, 2)) == 3


def test_beta():
    spy = seria(200, c=[100 + 10 * (i % 13) for i in range(200)])
    m = R.miesiace(spy["d"], spy["c"])
    k, v = sorted(m), [50.0]
    for a, b in zip(k, k[1:]):
        v.append(v[-1] * (1 + 1.5 * (m[b] / m[a] - 1)))
    w = dict(zip(k, v))
    s = seria(200, c=[w[(dt.date.fromisoformat(d) + dt.timedelta(days=4)).isoformat()[:7]] for d in spy["d"]])
    assert R.beta(s, spy) == pytest.approx(1.5)
    assert R.beta({q: x[-60:] for q, x in s.items()}, spy) is None


def test_ichimoku():
    s = seria(130, c=[100.0 + i for i in range(130)])
    s["h"], s["l"] = [x + 1 for x in s["c"]], [x - 1 for x in s["c"]]
    k = R.ichimoku(s)
    assert all(len(k[q]) == 156 for q in ("x", "kurs", "tenkan", "kijun", "a", "b", "chikou"))
    assert k["tenkan"][129] == (230 + 220) / 2 and k["kijun"][129] == (230 + 203) / 2 and k["b"][155] == (230 + 177) / 2
    assert k["chikou"][103] == s["c"][129] and k["odczyt"]["chmura"] == "nad"
    assert R.ichimoku(seria(77)) is None


def w(t, kt, **k):
    return {"t": t, "n": t, "mc": 2e10, "bt": 1.0, "kt": kt, "r6": 0.5, "cena": 10, **k}


def test_ranking_i_miejsce():
    rows = [w(f"A{i}", 0.05 - i / 1000) for i in range(40)]
    r = R.ranking(rows[::-1] + [w("B", 1, bt=2), w("C", 1, mc=9e9), w("D", 1, bt=None)])
    assert [x["t"] for x in r] == [x["t"] for x in rows]
    assert R.miejsce(r, rows[9])["co"] == "kup" and R.miejsce(r, rows[10])["co"] == "nie"
    assert R.miejsce(r, rows[29], True)["co"] == "trzymaj" and R.miejsce(r, rows[30], True)["co"] == "sprzedaj"
    assert R.miejsce(r, w("Z", 0.0495))["m"] == 2                      # spółka spoza skanu
    assert "beta" in R.miejsce(r, w("B", 1, bt=2), True)["opis"] and "USA" in R.miejsce(r, w("E", 1, usa=False))["opis"]


def test_udzial():
    assert R.udzial([seria(60)])["u"] == 1
    s = seria(60)
    s["c"] = [100 if int(d[5:7]) % 2 else 150 for d in s["d"]]
    x = R.udzial([s])
    assert x["u"] == pytest.approx(0.25 / x["zm"]) and x["u"] < 0.3


def test_symbol():
    assert [dane.symbol(x) for x in (" nvda.us", "ALE.PL", "BRK.B", "ale.wa", "PANW")] == ["NVDA", "ALE.WA", "BRK-B", "ALE.WA", "PANW"]


class Odp:
    def __init__(self, text):
        self.text = text

    def raise_for_status(self):
        pass


def strona(od, razem=855, mc="20B"):
    return Odp(f"<div>#{od} / {razem} Total</div>" + "".join(f'<div class="fv-table_row" data-row-key="T{i}"><div data-column-id="company">Firma {i}</div><div data-column-id="marketCap">{mc}</div></div>' for i in range(od, od + 20)))


def test_kandydaci():
    k = dane.kandydaci(get=lambda u, params, **q: strona(params["r"]), pauza=0, log=lambda m: None)
    assert len(k) == 120 and k[0] == {"t": "T1", "n": "Firma 1", "s": None, "mc": 2e10}
    for zla in (strona(1, 9000), strona(1, mc="2B"), Odp("<html></html>")):
        with pytest.raises(ValueError):
            dane.kandydaci(get=lambda u, params, **q: zla, pauza=0, log=lambda m: None)


def test_parse_karta():
    k = parse_karta('<h2>Firma Inc</h2><a href="screener?f=sec_technology">Technology</a><table class="js-snapshot-table snapshot-table2"><tr><td>Market Cap</td><td>412.19B</td><td>P/E</td><td>-</td></tr>'
                    '<tr><td>Oper. Margin</td><td>3.44%</td><td>Sales Q/Q</td><td>-39.25%</td></tr></table>')
    assert k == {"mc": pytest.approx(412.19e9), "marza_op": pytest.approx(0.0344), "wzrost_przych": pytest.approx(-0.3925), "sektor": "Technology", "nazwa": "Firma Inc"}


def skan(n=60, odwrotnie=False, bez=0):
    k = [{"t": f"T{i}", "n": f"Firma {i}", "s": None, "mc": 2e10} for i in range(n)]
    px = {f"T{i}": seria(200, 0.02 - (n - i if odwrotnie else i) / 10000) for i in range(n - bez)} | {"SPY": seria(200, c=[100 + i % 13 for i in range(200)])}
    return dict(kand=lambda **q: k, tyg=lambda t, **q: {x: px[x] for x in t if x in px}, log=lambda m: None)


def test_lista():
    d = dane.lista(**skan())
    assert [x["t"] for x in R.ranking(d["rows"])[:3]] == ["T0", "T1", "T2"] and d["udzial"]["u"] == 1 and d["rynek"] is not None
    for zly in (skan(odwrotnie=True), skan(bez=30)):
        with pytest.raises(ValueError):
            dane.lista(**zly)


ODP = {"ticker": "T0", "model": "Test", "ocena_wzrostu": 4, "pewnosc": "srednia", "podsumowanie": "OK", "dlaczego_rosnie": [{"tekst": "Popyt", "zrodlo": "[x](https://a.pl/b)"}], "ryzyka": ["Drogo"], "daty": [{"data": "2027-02-01", "tekst": "Raport"}]}


def test_odczytaj():
    a = analiza.odczytaj("Oto: ```json\n" + json.dumps(ODP)[:-1] + ",}\n```", "2026-12-29")
    assert (a["ocena"], a["model"], a["powody"][0]["zrodlo"], a["ryzyka"][0]["tekst"], a["daty"][0]["data"]) == (4, "Test", "https://a.pl/b", "Drogo", "2027-02-01")
    assert analiza.odczytaj('{\\"ocena_wzrostu\\": 1}'.replace('\\"', "”"), "x")["ocena"] == 1
    for zle in ("", "brak", '{"ocena_wzrostu": 0}', '{"ocena_wzrostu": 9}'):
        with pytest.raises(ValueError):
            analiza.odczytaj(zle, "x")


class Zrodlo:
    siec = True

    @staticmethod
    def lista(moje, log, postep):
        d = dane.lista(moje, **skan())
        return d

    def spolka(self, t):
        if not self.siec:
            raise OSError("brak sieci")
        return {"t": t, "info": {**dict.fromkeys(dane.INFO), "nazwa": "Firma", "mc": 2e10, "gielda": "NMS"}, "lata": [["2025-12", 5e9, -1e8]], "tyg": seria(200, 0.02), "spy": seria(200, c=[100 + i % 13 for i in range(200)]), "qqq": seria(150)}

    def szukaj(self, q):
        return [{"t": q.upper(), "n": "x", "g": "y"}]


@pytest.fixture
def api(tmp_path):
    a = app.Api(Store(tmp_path), Zrodlo())
    assert a.pobierz()
    for _ in range(100):
        if not a.stan()["zadanie"]["trwa"]:
            break
        time.sleep(0.02)
    return a


def test_api(api):
    s = api.stan()
    assert not s["zadanie"]["blad"] and [x["m"] for x in s["rows"]] == list(range(1, 31))
    k = api.karta("t0")
    assert k["miejsce"]["m"] == 1 and {len(v) for v in k["kurs"].values()} == {200} and len(k["ichimoku"]["x"]) == 226
    assert k["kurs"]["qqq"][0] == 100 and k["kurs"]["qqq"][-1] is None and k["kurs"]["spy"][-1] == 100 + 199 % 13
    assert "ocena_wzrostu" in k["prompt"] and "Firma" in k["prompt"] and "None" not in k["prompt"]
    api.zapisz({"t": "T0", "mam": True, "nazwa": "Firma"})
    api.zapisz({"t": "T45", "mam": True})
    api.dodaj_analize({"t": "T0", "tekst": json.dumps(ODP)})
    api.dodaj_analize({"t": "T0", "tekst": json.dumps({**ODP, "ocena_wzrostu": 2})})
    r = {x["t"]: x for x in api.stan()["rows"]}
    assert r["T0"]["ocena"] == 2 and r["T0"]["co"] == "trzymaj" and r["T45"]["co"] == "sprzedaj"
    assert len(api.karta("T0")["wpis"]["analizy"]) == 1
    assert api.zapisz({"t": "T0", "ocena": 5})["ocena"] == 5 and api.stan()["rows"][0]["ocena"] == 5
    assert api.usun_analize({"t": "T0", "model": "Test"})["analizy"] == []
    api.zrodlo.siec = False
    assert api.karta("T0", odswiez=True)["stare"]
    with pytest.raises(OSError):
        api.karta("NOWA")
    with pytest.raises(ValueError):
        api.karta("../../etc")


def test_serwer(api):
    srv, url = app.make_server(api, token="tok")
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    baza = url.split("/index")[0]

    def z(p, tok="tok", cialo=None):
        r = urllib.request.Request(baza + p, data=cialo and json.dumps(cialo).encode(), headers={"X-Token": tok})
        try:
            with urllib.request.urlopen(r) as o:
                return o.status, o.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read()
    try:
        assert b"Momentum" in z("/")[1] and z("/../app.py")[0] == 404
        assert z("/api/stan", tok="zly")[0] == 403 and z("/api/stan")[0] == 200
        assert json.loads(z("/api/zapisz", cialo={"t": "T1", "notatka": "hej"})[1])["notatka"] == "hej"
        assert z("/api/analiza", cialo={"t": "T1", "tekst": "nic"})[0] == 400 and z("/api/nie")[0] == 404
    finally:
        srv.shutdown()
        srv.server_close()
