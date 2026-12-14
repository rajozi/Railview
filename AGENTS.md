# Railview – Übergabe für Codex

Diese Datei richtet sich an Codex (und andere Coding-Agenten). Sie beschreibt Zweck, Aufbau, Datenquellen, Annahmen und offene Punkte. Für Bedienung und Einrichtung durch den Bewohner siehe `LIESMICH.md`.

Stand: 14.12.2026. Gebaut mit Claude Code, übergeben an den Besitzer des Repositorys (`rajozi`).

## Zweck

Ein iPad (Air 5. Gen., iPadOS 26) steht dauerhaft im Wohnzimmer in Trier-Süd am Fenster. Vor dem Fenster liegt die Moselstrecke (DB 3010) zwischen **Trier Süd** und dem **Abzweig Richtung Karthaus/Konz (Saar) bzw. Kreuz Konz/Igel (Luxemburg)**. Railview zeigt, welcher Zug gleich am Fenster vorbeifährt, und soll **aus mehreren Metern Entfernung lesbar** sein.

Blickrichtung aus dem Fenster: **Trier Süd links, Abzweig rechts**. Stadtauswärts (Richtung Süden) fährt ein Zug also von links nach rechts, stadteinwärts von rechts nach links.

## Grundsätze (bitte beibehalten)

- **Kein Build-Schritt.** Vanilla-JavaScript (ES-Module), eine HTML-Datei, eine CSS-Datei. Läuft direkt aus dem Repository über GitHub Pages.
- **Kein eigener Server.** Das iPad ruft die DB-API direkt auf (CORS ist bei OpenBoards erlaubt).
- **Keine Schlüssel im Code.** API-Schlüssel stehen nur im `localStorage` des iPads. Das Repository ist öffentlich.
- **Ehrlich statt scheinbar genau.** DB-Zeiten sind minutengenau, Verspätungen gerundet, Zwischenhalte haben keine Zeiten. Die Oberfläche zeigt Unsicherheit offen (10-s-Schritte, „≈“, „nur Fahrplan“, „Vorbei (geschätzt)“) statt falscher Präzision.
- **Fernlesbarkeit zuerst.** Linie, Ziel und Zeit groß; alles andere ist Zusatzinfo für die Nähe. Phase per Farbe: gelb = kommt, grün (pulsierend) = jetzt, grau = vorbei.
- **Kostenlos.** Nur kostenlose APIs. RIS::Boards ist kostenpflichtig und ausdrücklich nicht gewünscht.
- Oberfläche und Kommentare auf **Deutsch**.
- Interne Speicherschlüssel heißen noch `gleisblick.*` (alter Projektname). **Nicht umbenennen**, sonst verlieren bestehende Geräte Einstellungen, Kalibrierung und Fotos.

## Betrieb

- Live: <https://rajozi.github.io/Railview/> (GitHub Pages, Branch `main`, Ordner `/`). Jeder Push auf `main` ist nach ca. 1 Minute online.
- Auf dem iPad als Home-Bildschirm-App (Standalone-PWA). Speicher (localStorage, IndexedDB) hängt an der Adresse und ist getrennt von Safari.
- `sw.js` speichert die App-Dateien für Offline-Start. Strategie: Netz zuerst mit `cache: 'no-cache'`, sonst gespeicherte Kopie. **Wenn Dateien hinzukommen oder umbenannt werden, die Liste `FILES` in `sw.js` anpassen und `CACHE` hochzählen.**

### Lokal testen

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Dann `http://127.0.0.1:8765/?demo=1`. Test-Parameter (nur im Demo-Modus sinnvoll):

| Parameter | Wirkung |
|---|---|
| `demo=1` | Beispielfahrplan (15-Minuten-Zyklus), keine Schlüssel nötig |
| `at=SEKUNDEN` | springt in den Zyklus, z. B. `at=20` (RE 11 kommt), `at=85` (Jetzt), `at=480` (Zugbegegnung), `at=600` (vorbei) |
| `speed=N` | Zeit läuft N-fach |
| `screen=next\|near\|hubs` | Ruhebildschirm festhalten |

Headless-Screenshot (iPad-Querformat ≈ 1180×820):

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --hide-scrollbars \
  --window-size=1180,820 --screenshot=out.png "http://127.0.0.1:8765/?demo=1&at=85"
```

Hinweis: `--virtual-time-budget` liefert leere Bilder, nicht verwenden.

## Dateien

| Datei | Inhalt |
|---|---|
| `index.html` | Gerüst, Schriften, lädt `js/main.js` |
| `css/app.css` | gesamtes Styling (dunkles Thema, Variablen in `:root`) |
| `js/main.js` | Start, Abruf-Takt (60 s live, 10 s Demo), Screen-Auswahl, Sekundentakt, „Zug am Fenster“ (Kalibrierung, Zugauswahl, unbekannte Züge), Status je Bahnhof |
| `js/api.js` | DB OpenBoards (Warteschlange, Cache, Timeout, Fallback auf ältere Daten, Diagnose), Luxemburg (mobiliteit.lu) |
| `js/trains.js` | Streckenmodell: welche Fahrten am Fenster vorbeikommen, Vorbeifahrzeit, Verlauf, Position auf dem Streckenband, Auswahl für den Viewer |
| `js/ui.js` | Rendering aller Screens (Tagged-Template `html` mit Escaping, `raw()` für vertrauenswürdiges HTML), Countdown/Phasen, Tafeln |
| `js/settings-ui.js` | Einstellungen als Vollbild-Overlay: Zugang, Anzeige, Kalibrierung, unbekannte Züge, Sicherung, Diagnose, Zugmodelle & Fotos |
| `js/store.js` | localStorage (Einstellungen, unbekannte Züge), IndexedDB (Zugmodelle mit Fotos), Sicherung Export/Import |
| `js/config.js` | Bahnhöfe (EVA), Streckenschlüssel (Süd/West/Lux), Streckenband-Geometrie, Standardwerte, Startbibliothek der Zugmodelle |
| `js/demo.js` | Demo-Fahrplan |
| `sw.js` | Service Worker (Offline-Speicher) |
| `manifest.webmanifest` | PWA-Manifest |
| `bilder/` | Screenshots für Dokumentation (nicht von der App benutzt) |

### Rendering-Modell

`main.js` baut pro Sekunde ein View-Model (`buildVm`). `layoutKey(vm)` bestimmt, ob das DOM komplett neu gerendert wird (anderer Screen, andere Züge, Phasenwechsel kommt/jetzt/vorbei, neue Daten). Sonst werden nur Bindings aktualisiert: Elemente mit `data-b="name"` bekommen Text, `data-bl` Position (`{l, tp}`) – siehe `computeBinds`/`applyBinds` in `ui.js`. Neue sekündlich wechselnde Werte daher als Binding anlegen, nicht als Re-Render.

## Datenquelle: DB OpenBoards

- `POST https://apis.deutschebahn.com/db-api-marketplace/apis/open-boards/v1/departures` bzw. `/arrivals`
- Header: `DB-Client-Id`, `DB-Api-Key`, `Content-Type: application/json`
- Body: `{ stopPlaceOrStation: { evaNumbers: ['8000134'] }, timeWindow: { timeStart: '2026-12-06T14:00:00+01:00' }, maxViaStops: 10, maxEntriesPerTransportType: 50, languages: ['deu'] }`
- Ein Abruf deckt laut Doku **30 Minuten** ab. Standard: 25 Einträge pro Produktklasse.
- Kostenloser Plan: 10 Anfragen/s. Railview fragt nacheinander mit 250 ms Abstand; nach HTTP 429 Pause von 2 Minuten. Timeout 15 s.
- Zeitfenster: feste 30-min-Raster um jetzt (`WINDOWS = [-30, 0, 30]` Minuten). Trier-Hbf-Abfahrten zusätzlich +60/+90/+120 (Tafel „nächste 2 Stunden“). Karthaus nur Abfahrten. Cache: laufendes Fenster 55 s, andere 5 min. Scheitert ein Fenster, wird die letzte Antwort weiterverwendet.
- Bahnhöfe (EVA): Trier Süd `8005905`, Trier Hbf `8000134`, Karthaus `8000402`.
- Felder, die genutzt werden: `journeyId` (Schlüssel einer Fahrt), `timeSchedule`, `time`, `timeType` (`SCHEDULE` = keine Echtzeit), `platformSchedule.name`, `platform.name`, `transport.category`, `transport.line.name`, `transport.journeyNumber`, `transport.via[].evaNumber`, `transport.direction.stopPlaces[]`, `journeyInfo.origin/destination`. Namen über `stopPlaces`/`stations[].localizedNames`.
- **Wichtige Einschränkungen**
  - Zwischenhalte (`via`) haben **keine Zeiten** und **keine verlässliche Reihenfolge** (sortiert nach Anzeige-Priorität, gekürzt). Deshalb arbeitet das Streckenmodell mit Mengen, nicht mit Reihenfolgen, und der Verlauf zeigt nur Trier Hbf/Süd/Karthaus mit Zeit.
  - OpenBoards listet nur Züge, die am abgefragten Bahnhof **halten**. Durchfahrende Züge ohne jeden Halt in Trier (Güterzüge, Leerfahrten) sind unsichtbar → werden über „Zug am Fenster“ als „unbekannter Zug“ notiert.
  - Wie OpenBoards Ausfälle markiert, ist **nicht verifiziert**. `isCancelled()` prüft mehrere mögliche Felder.
- Die alte DB-Timetables-API ist für neue Abos geschlossen (Abschaltung ca. Mitte 2027); sie wird nicht mehr verwendet.

## Datenquelle: Luxemburg (mobiliteit.lu / ATP)

- HAFAS-ReST `https://cdt.hafas.de/opendata/apiserver`, Schlüssel als `accessId`, CORS erlaubt. Dokumentiert sind **nur** `departureBoard` und `location.nearbystops`; `location.name` und `journeyDetail` antworten mit 404. Zeiten der Zwischenhalte gäbe es evtl. über `departureBoard` mit `passlist=1` (ungetestet).
- Haltestelle wird über die Koordinaten der Gare Centrale gesucht, Ersatzwert `200405060` (nicht amtlich bestätigt).
- An der Gare Centrale halten viele Busse: Einmal pro Stunde wird alles geholt und aus `Product.cls` die Bitmaske der Zugklassen gelernt, sonst nur mit `products=<Maske>` abgefragt. Abruf alle 2 Minuten.
- Fensterzeit: passende deutsche Prognose (`matchLuxPass`, Zugnummer oder Zeitnähe), sonst Abfahrt + 42 min mit „≈“. Richtung Wittlich nur mit Prognose (mögliche Fahrt über die Weststrecke).
- **`errorText` nie anzeigen oder speichern**: Die API wiederholt darin den Schlüssel im Klartext.
- Lizenz der Daten: CC BY 4.0, Administration des transports publics.

## Streckenmodell (`trains.js`, `config.js`)

Logisch, nicht maßstäblich: `Trier Hbf ── Trier Süd ── FENSTER ── Abzweig ─┬─ Saar: Karthaus · Konz · Saarburg · Perl · Saarbrücken …` und `└─ Lux: Kreuz Konz · Igel · Wasserbillig · Luxembourg`.

Eine Fahrt kommt am Fenster vorbei, wenn

1. sie in **Trier Süd** hält und ihr Lauf auf der jeweiligen Seite einen Ort südlich des Fensters (`SOUTH_KEYS`) berührt, oder
2. sie in **Trier Hbf** hält (ohne Halt in Trier Süd), der relevante Abschnitt (Abfahrt Richtung Süden bzw. Ankunft aus dem Süden) einen Süd-Ort enthält und **keinen Ort der Weststrecke/Eifel** (`WEST_KEYS`: Pfalzel, Hafenstraße, Ehrang Ort, …).

Ast hinter dem Abzweig (`branchOf`): Lux, wenn der Lauf `LUX_KEYS` berührt, sonst Saar. **Annahme, live noch nicht geprüft.**

### Vorbeifahrzeit

Vier Fälle (`kind`):

| kind | Bezug | Startwert |
|---|---|---|
| `southStop` | Abfahrt Trier Süd **+** Versatz | 50 s |
| `northStop` | Ankunft Trier Süd **−** Versatz | 50 s |
| `southThrough` | Abfahrt Trier Hbf **+** Versatz | 150 s |
| `northThrough` | Ankunft Trier Hbf **−** Versatz | 150 s |

Versatz je Linie (`settings.lineOffsets['southStop|RE 11']`), sonst je Fall (`settings.offsets`).

### Kalibrierung („Zug am Fenster“)

- Kandidaten: Züge mit erwarteter Vorbeifahrt ±3 min, noch nicht bestätigt. Keiner → „unbekannter Zug“ (Zeitstempel in `gleisblick.unknown.v1`). Genau einer und ≤ 90 s Abweichung → direkt. Sonst Auswahl-Dialog.
- Der bestätigte Zeitpunkt ersetzt die Schätzung für **diese Fahrt** (`app.taps`, im Speicher, 1 h).
- Beobachteter Versatz wird gespeichert (`settings.calibObs`, letzte 9 je Fall und je Linie). Lernstufen: 1–2 Beobachtungen 30 % Richtung Median, 3–5 60 %, ab 6 voller Median. Im Demo-Modus wird nichts gespeichert.

### Viewer-Auswahl (`pickViewer`)

Züge im Fenster ±3 min (einstellbar) wechseln sich alle 8 s ab; 30 s vor der Vorbeifahrt bleibt die Anzeige fest auf dem nächsten Zug. Zwei Züge innerhalb ±30 s → geteilte Ansicht „Zugbegegnung“ (höchstens zwei Züge).

## Speicher

| Schlüssel | Ort | Inhalt |
|---|---|---|
| `gleisblick.settings.v1` | localStorage | Einstellungen inkl. API-Schlüssel, Versätze, `calibObs`, `lineOffsets` |
| `gleisblick.unknown.v1` | localStorage | Zeitstempel unbekannter Züge (max. 2000) |
| `gleisblick.seeded` | localStorage | Version der eingespielten Startbibliothek (`SEED_VERSION`) |
| IndexedDB `gleisblick` / Store `models` | IndexedDB | Zugmodelle; Foto als `{buf: ArrayBuffer, type}` (Safari-PWA hat Probleme mit Blobs in IndexedDB) |

Sicherung (Einstellungen → Sicherung) schreibt alles als JSON, Fotos base64, Schlüssel nur auf Wunsch.

Startbibliothek der Zugmodelle: `SEED_MODELS` in `config.js`. Änderungen dort mit `SEED_VERSION + 1` ausrollen; vorhandene Geräte übernehmen dann die Texte und behalten ihre Fotos.

## Offene Punkte / Ideen (priorisiert)

1. **Automatische Tests** für `computePasses`, `pickViewer`, `buildRoute` und Kalibrierung (z. B. mit `node --test` und aufgezeichneten OpenBoards-Antworten; die Diagnose in den Einstellungen kann Rohdaten als Datei teilen).
2. **Luxemburg live prüfen**: Feldnamen stammen aus dem HAFAS-Schema und wurden nur mit simulierten Antworten getestet. Diagnose-Datei („Rohdaten“) enthält Beispiele echter Einträge. Danach ggf. `LUX_TRAIN`, `parseLuxDeparture` und `matchLuxPass` anpassen.
3. **„DB 11“ statt „RE 11“**: Bei CFL-Zügen kommt als Zugart offenbar „DB“. Die Startbibliothek fängt das ab; sauber wäre eine Korrektur der Anzeige anhand einer echten API-Antwort.
4. **Live prüfen:** Ausfall-Kennzeichnung, Ast-Zuordnung Saar/Lux, ob Ankunfts-`via` die vorherigen Halte enthält, lange Gleisnamen („13 Nord“).
5. **Güterzüge**: keine offenen Daten. Die notierten „unbekannten Züge“ sind die Grundlage für eine spätere Statistik.
6. **Protokoll & Statistik** (später, z. B. Firebase: Firestore + Cloud Functions). Dann könnten Schlüssel auf den Server und mehrere Geräte dieselben Daten nutzen.
7. Position auf dem Streckenband ist nur grob aus Zeitversätzen geschätzt (keine Kilometer-Interpolation).
8. Nachtmodus / gedimmte Anzeige, Apple-Home-Anbindung, Verspätungswarner.
9. Drei gleichzeitige Züge werden nicht gezeigt (selten).

## Arbeitsweise

- Vor dem Push mit `?demo=1` und den `at`-Werten oben prüfen, Konsole fehlerfrei.
- Änderungen klein halten und mit aussagekräftiger deutscher Commit-Nachricht auf `main` pushen; GitHub Pages veröffentlicht automatisch.
- Auf dem iPad: App einmal schließen und neu öffnen, damit die neue Fassung geladen wird.
