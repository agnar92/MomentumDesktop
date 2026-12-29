# Momentum

Prosty program na Windows: 10 spółek z USA o najbardziej stromej linii regresji z 30 tygodni, karta każdej spółki i miejsce na analizę AI.

## Jak używać

1. **Pobierz listę** (prawy górny róg). Program bierze 120 najmocniejszych spółek z Finviz (od 10 mld USD, beta poniżej 2), pobiera kursy z Yahoo Finance i sam liczy linię oraz betę.
2. **Kliknij spółkę** albo wpisz ticker lub nazwę w polu u góry (np. `PANW`, `ALE.WA`). Karta otwiera się w nowej zakładce: słupki tygodniowe z linią i Ichimoku na tle QQQ i SPY (zmiana w procentach, 1 rok / 2 lata / 5 lat), dane o spółce i wyniki roczne.
3. **Analiza AI**: skopiuj prompt, wklej go do dowolnego modelu, a odpowiedź wklej z powrotem. Ocena dalszego wzrostu (1–5) pojawi się na karcie i na liście; możesz też ustawić własną.
4. **Mam tę spółkę**: zaznacz na karcie, a lista powie, czy trzymać, czy sprzedać.

## Zasady

Przegląd raz w miesiącu. Kup 10 pierwszych, trzymaj do wypadnięcia z pierwszej 30, sprzedaj też przy becie od 2 albo kapitalizacji poniżej 10 mld USD. Ichimoku i oceny AI nie zmieniają kolejności.
Miejsca liczymy wśród pobranych 120 spółek, dlatego poza pierwszą 30 program nie podaje dokładnego miejsca. To wynik reguł z testu historycznego, nie porada inwestycyjna.

Linia: metoda najmniejszych kwadratów na logarytmie 30 ostatnich zamkniętych tygodni, pokazana jako wzrost na tydzień. Te same wzory co strona Fundamenta (`agnar92/Momentum`).

## Pliki i uruchomienie

Dane zapisują się w folderze `data/` obok programu (`lista.json`, `spolki.json` z Twoimi ocenami i analizami, `karty/`). Pliki dawnego CEM10 w tym folderze zostają nietknięte.

Ze źródeł: `pip install -r requirements.txt` i `python momentum_main.py` (`--browser` = w przeglądarce). Testy: `python -m pytest -q && ruff check .`.
