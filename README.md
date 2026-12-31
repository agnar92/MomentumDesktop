# Momentum

Prosty program na Windows: dwa rankingi spółek, USA (100 największych) i GPW (WIG20 + mWIG40 + sWIG80), z wyborem zakresu czasu od 30 tygodni do całej historii, karta każdej spółki i miejsce na analizę AI.

## Jak używać

1. Wybierz **Ranking USA** albo **Ranking GPW** i kliknij **Pobierz ranking**. Program raz pobiera kursy (Finviz i BiznesRadar: skład, Yahoo Finance: kursy) i liczy od razu wszystkie zakresy: cała historia, 10 lat, 5 lat, 2 lata, 1 rok, 30 tygodni. Zakres zmieniasz przyciskiem nad tabelą.
   - **Kanał:** prosta regresji ± 2 × odchylenie standardowe samej prostej z 30 % zakresu (10 lat: 36 miesięcy).
   - **Warunki w każdym zakresie te same:** prosta rośnie, kurs był w kanale ponad 80 % czasu i jest w nim dziś.
   - **Punkty** = ile prosta rośnie na rok × udział czasu w kanale.
   - **Linie GLB** na wykresie: zielona kreska na szczycie wszech czasów, którego kurs nie pobił przez co najmniej 3 miesiące, od szczytu do przebicia. Tylko podgląd.
   - **Równość wzrostu (R²)** na karcie (1 = idealnie po prostej) to zwykłe R²; kafelek pokazuje, z ilu lat jest liczone, bo dłuższa historia zwykle je podnosi. Tylko informacja.
2. **Kliknij spółkę** albo wpisz ticker lub nazwę w polu u góry (np. `PANW`, `ALE.WA`). Karta otwiera się w nowej zakładce. W każdym zakresie są te same kafelki i ten sam wykres, a tabela pod nim pokazuje punkty i miejsce we wszystkich zakresach. Niżej: siła wobec rynku z 5 lat, dane o spółce i wyniki roczne.
3. **Analiza AI**: skopiuj prompt, wklej go do dowolnego modelu, a odpowiedź wklej z powrotem. Ocena dalszego wzrostu (1–5) pojawi się na karcie i w rankingu; możesz też ustawić własną.
4. **Mój portfel**: dodaj dowolną spółkę albo ETF (nazwa lub ticker, liczba sztuk, opcjonalnie cena zakupu). Program pokazuje wartość w złotych, udziały, zysk, linie z 30 tygodni, 1 roku, 2 i 5 lat, prognozy analityków i ocenę.
   - **Własna** pozycja (dodana ręcznie) nie podlega zasadom rankingu. Ocena zależy od jej linii i porównania z SPY albo WIG.
   - Pozycja **z rankingu** (zaznaczona na karcie, gdy spółka jest w pierwszej 10 wybranego zakresu) dostaje „sprzedaj” po wypadnięciu z pierwszej 10 tego zakresu. Zasady zmienisz jednym wyborem w tabeli. Spółki kupione według dawnej listy z 30 tygodni czekają na wybór nowych zasad.
   - **Szansa, że kurs będzie wyżej** to częstość z lat 2008–2026 przy takim samym układzie linii, pokazana obok zwykłej częstości. Różni się od niej tylko o kilka punktów.
5. **Podsumowanie na karcie**: jak zachowywały się przez rok papiery o podobnych wahaniach (zły rok, środek, dobry rok, jak często spadek o 20 % po drodze), co mówią wszystkie okresy i analitycy oraz czy kurs i prognozy idą w tę samą stronę. W teście zgodność sygnałów nie zwiększała trafności. Prompt dla AI zawiera wszystkie te dane i pyta też o sentyment.
6. **Na telefon** (w „Mój portfel”): jeden plik HTML bez skryptów z portfelem i oboma rankingami; każda spółka otwiera się na cały ekran z pełną kartą. Pierwszy raz trwa kilka minut, bo program pobiera ok. 60 kart. Zapisuje się w `data/na-telefon/`; skopiuj go na pendrive i otwórz w aplikacji Pliki.
7. **Wskaźniki na karcie**: wzrost przychodów (5 lat i rok), wzrost zysku, ROE, ROIC, dług do kapitału, wolna gotówka, PEG (USA z Finviz, reszta ze sprawozdań w Yahoo). Tylko informacja.

## Zasady

Wybierz jeden zakres i trzymaj się go; w teście najlepiej działało 10 lat w USA i 30 tygodni na GPW. Kup 10 pierwszych po równo (gdy warunki spełnia mniej, reszta w gotówce), co 3 miesiące sprzedaj spółki, które wypadły z pierwszej 10, i kup nowe. Oceny AI nie zmieniają kolejności. To wynik reguł z testu historycznego, nie porada inwestycyjna.

Ten sam rachunek co strona Fundamenta (`agnar92/Momentum`, `momentum/na_lata.py`).

## Pliki i uruchomienie

Dane zapisują się w folderze `data/` obok programu (`lista.json`, `lista_gpw.json`, `wig.json`, `portfel.json`, `spolki.json` z Twoimi ocenami i analizami, `karty/`). Pliki dawnego CEM10 w tym folderze zostają nietknięte.

Ze źródeł: `pip install -r requirements.txt` i `python momentum_main.py` (`--browser` = w przeglądarce). Testy: `python -m pytest -q && ruff check .`.
