# Dokumentmodell

Die Arbeitsdaten sind versioniert und von Vorschau, Dateiablage und Oberfläche getrennt. Kurzdossier und vollständiges Dossier sind veränderbare Blockfolgen, keine festen Seitenschablonen. Eine Mediathek referenziert Dateien per SHA-256, die Bytes gehören nicht in die JSON-Daten. Formatierte Textläufe behalten nur Text, Fett, Kursiv und sichere Links; harte und weiche Umbrüche sind explizit. PDF-Satz und lokales Speichern folgen als getrennte Module. Die Regeln für die Schweizer Trennung werden bereits als Daten gespeichert, aber im Modell nicht angewendet. Diese Schicht ist noch kein Editor.

    node --test dossier-model.test.mjs
