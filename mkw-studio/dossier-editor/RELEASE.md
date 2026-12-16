# Veröffentlichung des Dossier-Editors

Der Editor ist ein statisches Tool. Die bestehende branch-basierte
GitHub-Pages-Veröffentlichung bleibt unverändert. Die Startseite verweist
auf `mkw-studio/dossier-editor/app/`. Es gibt keinen Dossier-Server und
keinen Dossier-Upload. Die Seite selbst ist öffentlich erreichbar.

1. Im Testzweig Software, Schnellcheck und Browserprüfungen verifizieren.
2. `bash prototype/wasm/prepare-release.sh` erstellt die Runtime, die
   Schweizer Reformdaten mit MIT-Notice, die Logo-Vektoren und die
   Offline-Liste. Die npm-Abhängigkeiten stammen aus dem Lockfile. Für
   den Build werden frei verfügbare DejaVu-Schriften benötigt; die
   Hausschriften werden nicht kopiert, sondern aus der bestehenden
   Studio-Quelle geladen.
3. `node app/dossier-release.browser.cjs` testet den tatsächlichen
   Einstieg über die Tool-Übersicht. Der Test braucht Playwright und
   Poppler. Danach erzeugte Dateien und Prüfsummen exakt übernehmen.
4. Die Staging-Aktion baut nur auf dem Dossier-Testzweig, nimmt Main in den
   Kandidaten auf und schreibt höchstens auf den Testzweig zurück.
   Erst nach den Freigabetests dürfen Quellcode und passende Runtime
   zusammen auf Main. Kein separater Upload ins Live-Verzeichnis.
5. Nach GitHub Pages: `DOSSIER_LIVE_ORIGIN=https://noe-plain.github.io node
   app/dossier-release.browser.cjs` mit einem rein synthetischen
   Dokument ausführen. Anschliessend kenntlich machen, welche Plattformen
   geprüft sind und welche echten Büro-Dossiers noch abgenommen werden.

Logo-Quellen sind ausschliesslich ein Pfadexport der zur Nutzung
gelieferten Positiv-/Negativvarianten, ohne AI-Originale oder
Referenzdossiers. `release.sha256` erfasst die erzeugten PDF-Komponenten.
Eine geänderte App braucht vor Main den entsprechenden neu geprüften
Runtime-Build; Quellstand und Runtime sind kein austauschbares Paar.

## Erster Veröffentlichungskandidat

Der statische Paketstand `317242c20b42` ist im GitHub-Staging mit
Produktionskonfiguration erstellt und mit einem synthetischen Dossier geprüft.
Im Paket liegen die MIT-Notice der Trennmuster, die geprüften Runtime-Hashes und
die zugehörige Offline-Liste. Die verknüpften Hausschriften verwenden die bereits
vorhandene Studio-Schriftquelle. Der Paketlauf allein veröffentlicht nicht.

Die Gegenprüfung der Tool-Übersicht erwartet die vier konkreten Tool-Karten
und den Dossier-Pfad. Der Tastaturtest der Studio-Hilfe prüft den Fokus
am gewählten Link ausdrücklich, bevor Enter ausgelöst wird.
