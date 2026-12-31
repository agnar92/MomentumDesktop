# Momentum

Prosty program na Windows: listy 30 spółek z USA i z GPW (WIG20 + mWIG40 + sWIG80) o najbardziej stromej linii regresji z 30 tygodni, karta każdej spółki i miejsce na analizę AI.

## Jak używać

1. Wybierz rynek (**USA** albo **GPW**) i kliknij **Pobierz listę**. USA: program bierze 120 najmocniejszych spółek z Finviz (od 10 mld USD, beta poniżej 2), pobiera kursy z Yahoo Finance i sam liczy linię oraz betę do S&P 500. GPW: spółki z WIG20, mWIG40 i sWIG80, a rynkiem do porównania jest cały WIG, tak jak SPY dla USA (składy i notowania WIG z BiznesRadar, kursy spółek z Yahoo), bez progu wielkości, beta do WIG; spółki z małym obrotem (poniżej 0,5 mln zł tygodniowo) są oznaczone.
2. **Kliknij spółkę** albo wpisz ticker lub nazwę w polu u góry (np. `PANW`, `ALE.WA`). Karta otwiera się w nowej zakładce: kurs z linią regresji wybranego zakresu i kanałem (prosta ± 2 × odchylenie standardowe samej prostej z 30 % zakresu, w każdym zakresie tak samo) na tle QQQ i SPY, a dla GPW na tle WIG, siła wobec rynku (kurs ÷ SPY albo WIG), nerwowość (wahania wokół linii wobec zwykłych ruchów tej samej spółki: spokojna, zwykła, nerwowa; tylko informacja) (zmiana w procentach, 30 tygodni / 1 rok / 2 lata / 5 lat / 10 lat / cała historia), dane o spółce i wyniki roczne.
3. **Analiza AI**: skopiuj prompt, wklej go do dowolnego modelu, a odpowiedź wklej z powrotem. Ocena dalszego wzrostu (1–5) pojawi się na karcie i na liście; możesz też ustawić własną.
   Trzecia lista, **Na lata (USA)**: 100 największych spółek z USA, prosta regresji z 10 lat i kanał: prosta ± 2 × odchylenie standardowe samej prostej z 36 miesięcy. Na liście są spółki, które były w swoim kanale ponad 80 % czasu i są w nim dziś; punkty = ile prosta rośnie na rok × udział czasu w kanale. Pierwsza 10 do kupienia po równo, przegląd co 3 miesiące, sprzedaż po wypadnięciu z pierwszej 10. Te same zasady i ten sam rachunek są na stronie Fundamenta (Momentum → Na lata).
4. **Mój portfel**: dodaj dowolną spółkę albo ETF (nazwa lub ticker, liczba sztuk, opcjonalnie cena zakupu). Program pokazuje wartość w złotych, udziały, zysk, linie z 30 tygodni, 1 roku, 2 i 5 lat, prognozy analityków i ocenę.
   - **Własna** pozycja (dodana ręcznie) nie podlega zasadom listy. Ocena zależy od jej linii i porównania z SPY albo WIG.
   - Pozycja **według listy** (zaznaczona na karcie, gdy spółka jest w pierwszej 30) dostaje „sprzedaj” po wypadnięciu poza 30 i „zmniejsz”, gdy za bardzo urośnie. Zmienisz to jednym wyborem w tabeli.
   - **Szansa, że kurs będzie wyżej** to częstość z lat 2008–2026 przy takim samym układzie linii, pokazana obok zwykłej częstości. Różni się od niej tylko o kilka punktów.
5. **Podsumowanie na karcie**: jak zachowywały się przez rok papiery o podobnych wahaniach (zły rok, środek, dobry rok, jak często spadek o 20 % po drodze), co mówią wszystkie okresy i analitycy oraz czy kurs i prognozy idą w tę samą stronę. W teście zgodność sygnałów nie zwiększała trafności. Prompt dla AI zawiera wszystkie te dane i pyta też o sentyment.
6. **Na telefon** (w „Mój portfel”): jeden plik HTML bez skryptów z portfelem i obiema listami; każda spółka otwiera się na cały ekran z pełną kartą. Pierwszy raz trwa kilka minut, bo program pobiera ok. 60 kart. Zapisuje się w `data/na-telefon/`; skopiuj go na pendrive i otwórz w aplikacji Pliki.
7. **Wskaźniki na karcie**: wzrost przychodów (5 lat i rok), wzrost zysku, ROE, ROIC, dług do kapitału, wolna gotówka, PEG (USA z Finviz, reszta ze sprawozdań w Yahoo). Tylko informacja.

## Zasady

Przegląd raz w miesiącu. Kup 10 pierwszych, trzymaj do wypadnięcia z pierwszej 30, sprzedaj też przy becie od 2 albo (USA) kapitalizacji poniżej 10 mld USD. Oceny AI nie zmieniają kolejności.

**Zmniejsz pozycję**, gdy jedna spółka jest warta ponad 20 % wszystkich: sprzedaj tylko nadwyżkę. Przy mniej niż 10 spółkach limit to dwa razy tyle, ile wypada po równo (np. 40 % przy 5). W teście zasada nie zmieniała wyraźnie zysku ani spadku, ale zmniejszyła największy udział jednej spółki z 39 do 20 %.

W USA miejsca liczymy wśród pobranych 120 spółek, dlatego poza pierwszą 30 program nie podaje dokładnego miejsca. To wynik reguł z testu historycznego, nie porada inwestycyjna.

Linia: metoda najmniejszych kwadratów na logarytmie 30 ostatnich zamkniętych tygodni, pokazana jako wzrost na tydzień. Te same wzory co strona Fundamenta (`agnar92/Momentum`).

## Pliki i uruchomienie

Dane zapisują się w folderze `data/` obok programu (`lista.json`, `lista_gpw.json`, `lista_lata.json`, `wig.json`, `portfel.json`, `spolki.json` z Twoimi ocenami i analizami, `karty/`). Pliki dawnego CEM10 w tym folderze zostają nietknięte.

Ze źródeł: `pip install -r requirements.txt` i `python momentum_main.py` (`--browser` = w przeglądarce). Testy: `python -m pytest -q && ruff check .`.
