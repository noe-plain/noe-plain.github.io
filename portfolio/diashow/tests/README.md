# Diashow prüfen

Im Repository-Stamm:

```sh
node --test portfolio/diashow/*.test.mjs
cd portfolio/diashow/tests
npm ci
npx playwright install --only-shell chromium
npm test
npx playwright install firefox
DIASHOW_BROWSER=firefox npm test
```

Die Node-Tests prüfen Logik, Projektdateien und den echten Satz Standardbilder,
ohne npm-Pakete zu installieren. Der Browsertest prüft die tatsächlichen
HTML-Einstiegspunkte mit kleinen, lokalen Testbildern. Er startet pro Browser
einen Prozess und legt für jeden Ablauf einen frischen Browserkontext an.
Keine Anfragen an externe Websites, keine festen Wartezeiten.

Die Wake-Lock-Schnittstelle ist im Browserlauf simuliert. Ruhezustand auf einem
echten Gerät und Vollbild auf einem separaten Saalscreen bleiben ein Praxistest.
