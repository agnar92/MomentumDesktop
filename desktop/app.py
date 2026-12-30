"""Lokalny serwer strony, okno programu i zapis danych (folder data/)."""
import datetime as dt
import json
import re
import secrets
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from . import analiza, dane
from . import regresja as R
from .store import read, write

TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8"}
SWIEZE = 12 * 3600    # karta spółki młodsza niż 12 godzin nie jest pobierana ponownie
SWIEZE_NIEPELNE = 600   # karta bez informacji o spółce (Yahoo odmówiło): ponowna próba po 10 minutach


def static_dir():
    """Folder strony: obok modułu albo w paczce PyInstallera."""
    return Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent)) / "desktop" / "strona"


def rynek(t):
    return "GPW" if t.endswith(".WA") else "USA"


LISTY = {"USA": "lista", "GPW": "lista_gpw"}   # plik ostatniego skanu


def dzis():
    return dt.date.today().isoformat()


class Api:
    """`store.cache("lista")` i `lista_gpw` = ostatnie skany, `wig` = notowania indeksu WIG, `spolki` = {ticker: {mam, szt, nazwa, mc, ocena, notatka, analizy}}, data/karty/ = pobrane karty."""

    def __init__(self, store, zrodlo=dane):
        self.store, self.zrodlo = store, zrodlo
        self.lock, self.wig_lock = threading.RLock(), threading.Lock()
        self.zad = {"trwa": False, "rynek": "USA", "postep": 0.0, "log": "", "blad": ""}
        self.last_ping = time.time()

    # ---------- odczyt ----------
    def _wpisy(self):
        return self.store.cache("spolki")

    def _wpis(self, t):
        w = self._wpisy().get(t, {})
        return {"mam": bool(w.get("mam")), "szt": w.get("szt"), "ocena": w.get("ocena"), "notatka": w.get("notatka", ""), "analizy": w.get("analizy", [])}

    def _lista(self, r):
        return self.store.cache(LISTY[r if r in LISTY else "USA"])

    def _wig(self):
        """Tygodnie WIG; notowania z ostatnich 12 godzin nie są pobierane ponownie, bez połączenia z BiznesRadar zostają ostatnie zapisane."""
        with self.wig_lock:
            z = self.store.cache("wig")
            if time.time() - z.get("czas", 0) > SWIEZE:
                try:
                    z = {"czas": time.time(), "dni": self.zrodlo.wig_dzienny(z.get("dni"))}
                    self.store.save_cache("wig", z)
                except Exception:   # następna próba za 10 minut, żeby każda karta nie czekała na niedziałający serwis
                    z = {"czas": time.time() - SWIEZE + SWIEZE_NIEPELNE, "dni": z.get("dni") or dane._start()["dni"]}
                    self.store.save_cache("wig", z)
            return dane.wig_tygodnie(z["dni"])

    def _pozycje(self, r, sp, rows):
        """(udziały i nadwyżki trzymanych spółek z rynku `r`, tickery bez liczby akcji). Bez kompletu liczb i kursów udziałów nie liczymy, bo byłyby zawyżone."""
        ceny = {x["t"]: x.get("cena") for x in rows}
        ma = [t for t, w in sp.items() if w.get("mam") and rynek(t) == r]
        brak = sorted(t for t in ma if not sp[t].get("szt"))
        if brak or any(not ceny.get(t) for t in ma):
            return {}, brak
        return R.zmniejsz({t: (sp[t]["szt"], ceny[t]) for t in ma}), []

    def stan(self, r="USA"):
        r = r if r in LISTY else "USA"
        ls, sp = self._lista(r), self._wpisy()
        rank = R.ranking(ls.get("rows", []))
        wid = rank[:R.TRZYMAJ]
        ma = {t for t, w in sp.items() if w.get("mam") and rynek(t) == r}
        m4 = R.zmiana_miejsca(ls.get("rows", []))
        poz, brak = self._pozycje(r, sp, ls.get("rows", []))
        rows = []
        for w in wid + [x for x in ls.get("rows", []) if x["t"] in ma and x not in wid]:
            s = sp.get(w["t"], {})
            a = s.get("analizy") or []
            rows.append({**w, **R.miejsce(rank, w, w["t"] in ma), "mam": w["t"] in ma, "m4": m4.get(w["t"]), "poz": poz.get(w["t"]), "maly_obrot": r == "GPW" and (w.get("obrot") or 0) < R.OBROT_MIN, "ocena": s.get("ocena") or (a[-1]["ocena"] if a else None)})
        jest = {r["t"] for r in rows}
        nowe = [{"t": t, "n": sp[t].get("nazwa") or t} for t in sorted(ma - jest)]   # dodane po ostatnim skanie
        with self.lock:
            zad = dict(self.zad)
        return {"r": r, "ile": len(ls.get("rows", [])), "brak_szt": brak, "data": ls.get("data"), "tydzien": ls.get("tydzien"), "udzial": ls.get("udzial"), "rynek": ls.get("rynek"), "rows": rows, "nowe": nowe, "zadanie": zad}

    def karta(self, t, odswiez=False):
        s = dane.symbol(t)
        if not re.fullmatch(r"[A-Z0-9^][A-Z0-9.\-=^]{0,14}", s):
            raise ValueError("Wpisz ticker, np. NVDA albo ALE.WA.")
        p = self.store.dir / "karty" / f"{s}.json"
        z = read(p, None)
        stare = False
        if odswiez or "indeksy" not in (z or {}) or time.time() - z.get("czas", 0) > (SWIEZE_NIEPELNE if z.get("niepelne") else SWIEZE):
            try:
                z = {"czas": time.time(), **self.zrodlo.spolka(s, self._wig)}
                p.parent.mkdir(exist_ok=True)
                write(p.with_name(f"{z['t']}.json"), z)
            except Exception:
                if "indeksy" not in (z or {}):   # brak karty albo zapis starszej wersji programu
                    raise
                stare = True   # brak sieci: pokaż ostatnio zapisane dane
        return self._zloz(z, stare)

    def _zloz(self, z, stare=False):
        ty, i, t = z["tyg"], z["info"], z["t"]
        ln = R.linia(ty["c"])
        w = dane.wiersz({"t": t, "mc": i.get("mc"), "usa": i.get("gielda") in dane.GIELDY_USA if i.get("gielda") else "." not in t}, ty, z["indeksy"].get("WIG" if rynek(t) == "GPW" else "SPY") or {"d": [], "c": []})
        ls = self._lista(rynek(t))
        rank = R.ranking(ls.get("rows", []))
        zl = next((x for x in rank if x["t"] == t), None)
        wp = self._wpis(t)
        poz, _ = self._pozycje(rynek(t), self._wpisy(), ls.get("rows", []))
        k = {"t": t, "poz": poz.get(t), "maly_obrot": rynek(t) == "GPW" and (w["obrot"] or 0) < R.OBROT_MIN, "info": i, "lata": z["lata"], "kt": w["kt"], "bt": w["bt"], "r6": w["r6"], "z": ln and ln["z"], "s": ln and ln["s"], "r2": ln and ln["r2"], "cena": i.get("cena") or w["cena"], "stare": stare, "niepelne": bool(z.get("niepelne")),
             "pobrano": dt.datetime.fromtimestamp(z["czas"]).strftime("%Y-%m-%d %H:%M"), "miejsce": R.miejsce(rank, zl or w, wp["mam"]) if rank else None, "wpis": wp,
             "kurs": {"x": ty["d"], **{q: ty[q] for q in "ohlc" if q in ty}, "indeksy": {n: R.wyrownaj(ty["d"], v) for n, v in z["indeksy"].items()},
                      "linia": [None] * (len(ty["c"]) - R.TYG) + ln["v"] if ln else None}}
        k["prompt"] = analiza.prompt(k, dzis())
        return k

    # ---------- zapis ----------
    def _zmien(self, t, f):
        with self.lock:
            sp = self._wpisy()
            w = sp.setdefault(dane.symbol(t), {})
            f(w)
            self.store.save_cache("spolki", sp)
        return self._wpis(dane.symbol(t))

    def zapisz(self, b):
        def f(w):
            if "mam" in b:
                w["mam"] = bool(b["mam"])
                w["nazwa"], w["mc"] = b.get("nazwa") or w.get("nazwa"), b.get("mc") or w.get("mc")
            if "szt" in b:
                x = b["szt"]
                w["szt"] = float(x) if isinstance(x, (int, float)) and 0 < x < 1e12 else None
            if "ocena" in b:
                w["ocena"] = int(b["ocena"]) if b["ocena"] in (1, 2, 3, 4, 5) else None
            if "notatka" in b:
                w["notatka"] = str(b["notatka"])[:5000]
        return self._zmien(b["t"], f)

    def dodaj_analize(self, b):
        a = analiza.odczytaj(b.get("tekst"), dzis())

        def f(w):   # ten sam model = nowsza odpowiedź zastępuje starą
            w["analizy"] = [x for x in w.get("analizy", []) if x["model"] != a["model"]] + [a]
        return self._zmien(b["t"], f)

    def usun_analize(self, b):
        def f(w):
            w["analizy"] = [x for x in w.get("analizy", []) if x["model"] != b.get("model")]
        return self._zmien(b["t"], f)

    def pobierz(self, r="USA"):
        """Skan w tle; False, gdy już trwa."""
        r = r if r in LISTY else "USA"
        with self.lock:
            if self.zad["trwa"]:
                return False
            self.zad = {"trwa": True, "rynek": r, "postep": 0.0, "log": "Pobieram listę…", "blad": ""}
        moje = [{"t": t, "n": w.get("nazwa") or t, "s": None, "mc": w.get("mc"), **({"usa": False} if "." in t and r == "USA" else {})} for t, w in self._wpisy().items() if w.get("mam") and rynek(t) == r]

        def ustaw(**k):
            with self.lock:
                self.zad.update(k)

        def praca():
            try:
                wig = self._wig() if r == "GPW" else None
                self.store.save_cache(LISTY[r], self.zrodlo.lista(moje, log=lambda m: ustaw(log=m), postep=lambda x: ustaw(postep=x), wig=wig))
                ustaw(trwa=False, postep=1.0, log="Lista gotowa")
            except Exception as e:
                ustaw(trwa=False, blad=str(e) or type(e).__name__)
        threading.Thread(target=praca, daemon=True).start()
        return True


def make_server(api, port=0, token=None, root=None):
    """Serwer na 127.0.0.1 (port 0 = wolny); każde zapytanie do /api/ wymaga tokenu z adresu strony."""
    token, root = token or secrets.token_urlsafe(16), Path(root or static_dir()).resolve()

    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _send(self, kod, b, typ="application/json; charset=utf-8"):
            if not isinstance(b, bytes):
                b = json.dumps(b, ensure_ascii=False).encode()
            self.send_response(kod)
            for k, v in (("Content-Type", typ), ("Content-Length", str(len(b))), ("Cache-Control", "no-store")):
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(b)

        def _api(self, metoda):
            if not secrets.compare_digest(self.headers.get("X-Token") or "", token):
                return self._send(403, {"error": "brak dostępu"})
            api.last_ping = time.time()
            u = urlparse(self.path)
            q = {k: v[0] for k, v in parse_qs(u.query).items()}
            n = int(self.headers.get("Content-Length") or 0)
            surowe = self.rfile.read(n) if n else b""
            f = {("GET", "stan"): lambda b: api.stan(q.get("rynek", "USA")), ("GET", "karta"): lambda b: api.karta(q.get("t", ""), q.get("odswiez") == "1"),
                 ("GET", "szukaj"): lambda b: api.zrodlo.szukaj(q.get("q", "")), ("POST", "pobierz"): lambda b: {"start": api.pobierz(b.get("rynek", "USA"))},
                 ("POST", "zapisz"): api.zapisz, ("POST", "analiza"): api.dodaj_analize, ("POST", "analiza/usun"): api.usun_analize}.get((metoda, u.path[5:]))
            if not f:
                return self._send(404, {"error": "nie ma takiej akcji"})
            try:
                self._send(200, f(json.loads(surowe or b"{}")))
            except Exception as e:
                self._send(400, {"error": str(e) or type(e).__name__})

        def do_GET(self):
            if self.path.startswith("/api/"):
                return self._api("GET")
            f = (root / (urlparse(self.path).path.lstrip("/") or "index.html")).resolve()
            if root not in f.parents or not f.is_file():
                return self._send(404, b"404", "text/plain")
            self._send(200, f.read_bytes(), TYPES.get(f.suffix, "application/octet-stream"))

        def do_POST(self):
            self._api("POST") if self.path.startswith("/api/") else self._send(404, b"404", "text/plain")

    srv = ThreadingHTTPServer(("127.0.0.1", port), H)
    srv.daemon_threads = True
    return srv, f"http://127.0.0.1:{srv.server_address[1]}/index.html#t={token}"


def run(store, window=True):
    """Okno programu (WebView2); bez niego przeglądarka i koniec po ok. 90 s od zamknięcia strony."""
    api = Api(store)
    srv, url = make_server(api)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    if window:
        try:
            import webview
            webview.create_window("Momentum", url, width=1280, height=880, min_size=(380, 560))
            webview.start()
            return
        except Exception:
            pass
    import webbrowser
    webbrowser.open(url)
    api.last_ping = time.time()
    while time.time() - api.last_ping < 90:
        time.sleep(2)
