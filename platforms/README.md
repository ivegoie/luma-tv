# LUMA TV paketi

`android-tv/` je zaseban Android TV / Google TV projekt (Android 8.0+). Otvara HTTPS LUMU u TV WebViewu, ima vlastiti launcher, banner, trajnu prijavu i prosljeđuje Back / media tipke postojećem frontend playeru. Ne izlaže JavaScript/native bridge i ne zaobilazi TLS pogreške. Probni debug APK izrađuje se s `./gradlew assembleDebug` (JDK 17, Android SDK 35) i objavljen je na `https://ivegoie.github.io/luma-tv/luma.apk`. U Google TV emulatoru (Android 14) provjereni su pokretanje, D-pad, Back, LUMINA tipkovnica i probni video; fizički televizor još nije. Potpisan je razvojnim ključem ovog računala: APK izgrađen drugdje neće se instalirati preko njega bez deinstalacije. Sistemska tipkovnica je isključena jer preuzima D-pad; koristi se LUMINA. Za lokalnu izradu koriste se JDK 17, Gradle 8.13, Android SDK 35 i Android Gradle Plugin 8.13.2.

`webos/` je LG-ov hosted-web-app projekt za `ares-package`, s vlastitim ID-jem `io.github.ivegoie.luma`, ikonama i HTTPS preusmjeravanjem na objavljenu LUMU. Treba izraditi IPK i potvrditi ponašanje na LG televizoru. Developer Mode nije trajna trgovinska instalacija: istek razvojne sesije može ukloniti aplikaciju.

Mobilni web vodič nalazi se u `/setup/`. On prikazuje postupke i preuzimanja kad su dostupna. Ne govori da je TV instaliran nakon pritiska na web gumb i ne pohranjuje PIN, TV ključ ni korisnički račun.

Za Tizen, Vega, Roku i tvOS nisu objavljeni instalacijski paketi. VIDAA koristi zaseban postojeći Sidee pomoćnik. Svi paketi otvaraju aplikaciju s internetskog HTTPS hostinga, bez lokalnog laptopa pri gledanju; kompatibilnost videoizvora ostaje odvojeno pitanje.
