"""Momentum — listy 10 spółek z USA i GPW o najbardziej stromej linii z 30 tygodni, karta spółki i analiza AI.
Uruchomienie: python momentum_main.py  (--browser: w przeglądarce, --selftest: sprawdza paczkę). Dane: folder data/ obok programu."""
import sys


def main(base=None, window=True):
    from desktop.app import run
    from desktop.store import Store
    run(Store(base), window=window)


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        import lxml  # noqa: F401
        import yfinance  # noqa: F401

        from desktop import app
        assert all((app.static_dir() / f).is_file() for f in ("index.html", "app.js", "wykres.js", "style.css")), "brak strony w paczce"
        assert app.dane._start()["dni"], "brak danych WIG w paczce"
        if sys.platform == "win32":
            import webview  # noqa: F401

            from desktop import poczta
            assert poczta.odkryj(poczta.ukryj("próba ź 1")) == "próba ź 1", "szyfrowanie hasła nie działa"
        print("selftest ok")
    else:
        main(window="--browser" not in sys.argv)
