# ChillDuck Setup 0.2.0

Jedan program za dodavanje ChillDuck ikone na kompatibilan VIDAA TV. Sideeova jezgra, Python, MQTT biblioteka i grafičko sučelje uključeni su u preuzimanje. Ne treba zasebno instalirati Sidee ni Python.

1. Preuzmi inačicu za **Windows 10/11 x64**, **Mac Apple Silicon** ili **Mac Intel** (macOS 15+).
2. Pokreni ChillDuck Setup. Na Macu otvori DMG, povuci aplikaciju u Applications i pokreni je.
3. Odaberi svoj TV na istoj mreži, odaberi **Prikaži PIN**, unesi PIN s televizora i pritisni **Instaliraj ChillDuck**.
4. Nakon potvrde pokreni ChillDuck na TV-u i poveži svoj TorBox. Setup i računalo poslije nisu potrebni za pokretanje ChillDuck ikone.

Ako TV nije otkriven, u programu unesi njegovu lokalnu IP adresu. Početna dozvola za kućnu mrežu ili prvo otvaranje programa mogu se pojaviti ovisno o sustavu. Ova probna izdanja nemaju Windows Authenticode potpis ni Apple Developer ID/notarizaciju. Sustav zato može tražiti dodatnu potvrdu. Ne isključuj trajno zaštitu sustava. Appleove upute: https://support.apple.com/en-us/102445.

## Što program radi

- Dodaje isključivo ID `lumatvdebug` s adresom `https://ivegoie.github.io/luma-tv/`.
- PIN i vezu obrađuje lokalno. Ne traži nikakvu prijavu u samom Setupu.
- Postojeći Sidee profil ne uvozi i ne mijenja. Vlastita veza i privatni popisi aplikacija su u korisničkoj mapi `LUMA Setup` (staro ime ostaje da već upareni TV ostane uparen).
- Prije dodavanja provjerava postojeći popis, čuva lokalnu kopiju i nakon dodavanja provjerava da su prethodni app ID-jevi ostali prisutni. Ne sadrži naredbe za uklanjanje aplikacija.
- Ne ponavlja nejasno završenu instalaciju automatski. Tipka **Provjeri instalaciju** radi samo provjeru.
- Pokretanje ChillDucka na TV-u je zasebna radnja korisnika nakon instalacije.

Podrška ovisi o modelu i firmwareu. Sideeovo dodavanje ikone prethodno je potvrđeno na Hisense 50A6K / V0000.09.09A.P0930; ovaj novi omot treba potvrditi na stvarnom TV-u. Potvrda ikone nije potvrda podrške svih video/audioformata. Za Samsung, LG i Android TV upute su na https://ivegoie.github.io/luma-tv/setup/.

## Razvoj

`python -m pip install -r requirements-build.txt`, zatim `python -m unittest discover -s tests` i `python tools/build.py` na ciljnom sustavu. `python main.py --self-test` provjerava ovisnosti i ugrađene datoteke bez TV-a. `--demo` prikazuje sučelje s lažnim uređajem i PIN-om 1234, bez mreže ili korisničke sesije.

Sidee: https://github.com/Empi9245/Sidee, MIT, revizija u `licenses/SIDEE-SOURCE.json`. Licence Sideea i Paho MQTT-a priložene su i dostupne kroz tipku Licence. ChillDuck Setup je neovisni projekt i nije službeni VIDAA/Hisense proizvod.
