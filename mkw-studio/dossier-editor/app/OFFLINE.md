# Offline-Paket für den Dossier-Editor

Der Editor lädt sein Offline-Paket erst unter «Offline verwenden → Offline
bereitstellen». Danach erscheint «Offline bereit» erst, wenn der aktive
Service Worker alle Dateien der App-Version im Cache findet. Das statische
Paket umfasst derzeit rund 32 MB; der Browser kann es bei Speichermangel
wieder löschen. In einem neuen Browser oder Profil muss der Editor einmal
online vorbereitet werden. Ein Download der .dossier-Datei bleibt das
verlässliche Backup.

Der Build erzeugt aus Editor, PDF-Funktion, Schriftdateien, PDF-Viewer und
benötigten ZIP-Modulen eine Liste mit SHA-256-Prüfsummen. Bei einem späteren
Update tauscht der Service Worker den App-Stand erst aus, nachdem alle
Dateien erfolgreich geladen wurden. Fehlgeschlagene Updates ersetzen ihn
nicht. Offene Editor-Tabs behalten ihre bisherige Version bis zum Schliessen.
Die Offline-Funktion greift nur im Editor-Unterpfad. Die ZIP-Module sind im
versionierten Editor-Skript enthalten. Nach Änderungen an den Quelldateien
müssen das Skript und die zugehörige Prüfliste neu gebaut werden.

Ohne Offline-Paket prüft ein separater Service Worker beim erneuten Aufruf
die Startseite auf Änderungen und wiederholt fehlgeschlagene Abrufe einmal
bei Netzfehlern oder HTTP 502, 503 und 504. Ab dem ersten Dossier speichert der Browser nach Möglichkeit nur
die unveränderte PDF-Programmkomponente (rund 28 MB) unter ihrem jeweiligen
Versionsschlüssel. Das vollständige Offline-Paket bleibt optional und ersetzt
diese einzelne Kopie. Es werden keine Dokumente oder Bilder darin abgelegt.
Beim allerersten Aufruf muss die Startseite zunächst selbst erreichbar sein.

Cache Storage enthält Programmdateien, keine Dossiers oder Uploads. Aktive
Entwürfe liegen getrennt in IndexedDB. Die App braucht weder Konto noch
Cloud-Speicher. Schweizer Wörterbuchdateien sind nur für den opt-in lokalen
Testbuild Teil des Pakets; der reguläre Build enthält sie nicht.

Build und Prüfung vom Verzeichnis `app` aus:

    node ../prototype/wasm/prepare-app.mjs
    TEST_OFFLINE_PDF=1 NODE_PATH=/pfad/zu/playwright BROWSER_PATH=/pfad/zu/chromium node editor-pdf.browser.cjs

Quellen: [Service Workers](https://w3c.github.io/ServiceWorker/),
[Storage Standard](https://storage.spec.whatwg.org/).
