# Railview – Prototyp

Zeigt auf dem iPad die Züge, die vor dem Wohnzimmerfenster (Moselstrecke zwischen Trier Süd und Karthaus) vorbeifahren. Läuft komplett im Browser, ohne eigenen Server und ohne Protokoll. Gehostet über GitHub Pages aus diesem Repository: jede Änderung auf `main` ist nach etwa einer Minute online.

## Was die App zeigt

- **Zug-Viewer**: sobald ein Zug ±3 Minuten vom Fenster entfernt ist. Mehrere Züge wechseln sich ab, 30 s vor der Vorbeifahrt bleibt die Anzeige beim nächsten Zug. Fahren zwei Züge innerhalb von ±30 s vorbei, gibt es die geteilte Ansicht „Zugbegegnung“.
- **Ruhebildschirme** (wechseln alle 20 s): nächste Züge am Fenster · Tafeln Trier Süd und Karthaus · Tafeln Trier Hbf und Luxembourg Gare Centrale.
- Blickrichtung wie aus dem Fenster: Trier Süd links, Abzweig/Karthaus rechts.

## Einrichtung

1. **DB-Zugang holen** (kostenlos, einmalig)
   - Auf <https://developers.deutschebahn.com> registrieren.
   - Eine Anwendung anlegen, dort die API **„OpenBoards“** abonnieren (kostenloser Plan; nicht die kostenpflichtigen RIS::Boards).
   - In Railview: Zahnrad → *Zugang* → **Client-ID** und **API-Key** eintragen.
2. **Luxemburg-Tafel** (optional): Schlüssel per E-Mail bei opendata-api@atp.etat.lu anfragen und unter Zahnrad → *Zugang* → „mobiliteit.lu-Schlüssel“ eintragen. Ohne Schlüssel bleibt die Tafel leer. Den Schlüssel nie ins Repository schreiben. Daten: Administration des transports publics, CC BY 4.0.
3. **Aufs iPad**: In Safari diese Adresse öffnen:
   - `https://rajozi.github.io/Railview/`

   Dann Teilen → *Zum Home-Bildschirm* → ab dann nur noch über das Symbol starten.
   - Schlüssel, Einstellungen und Fotos **in der Home-Bildschirm-App** eintragen – sie hat einen eigenen Speicher, getrennt von Safari.
   - Der Speicher hängt an der Adresse. Ändert sich die Adresse (z. B. später echtes Hosting), müssen Schlüssel und Fotos neu eingetragen werden.
4. **Dauerbetrieb**
   - Einstellungen → Anzeige & Helligkeit → Automatische Sperre → **Nie**.
   - iPad am Strom lassen.
   - Optional: Bedienungshilfen → *Geführter Zugriff*, damit die App vorne bleibt.

## Pflege (macht der Bewohner)

- **Zugmodelle & Fotos**: Zahnrad → *Zugmodelle & Fotos*. Vier Fahrzeuge sind vorbelegt (KISS, Coradia Continental, FLIRT 3 XL, FLIRT 3). Fährt eine Linie vorbei, die noch kein Modell hat, erscheint dort ein Knopf „+ Linie“.
- **Zug am Fenster**: Genau dann tippen, wenn ein Zug mittig vor dem Fenster ist.
  - Die Anzeige springt sofort auf „Jetzt“, danach „Bestätigt vorbei vor …“.
  - Kommen mehrere Züge in Frage, fragt Railview: „Welcher Zug fährt gerade vorbei?“
  - Railview lernt daraus je Linie und Richtung. Erst nach mehreren Beobachtungen wird der Wert voll übernommen.
  - Ist gar kein Zug erwartet (z. B. Güterzug), wird er als „unbekannter Zug“ mit Uhrzeit notiert.
- **Sicherung**: Zahnrad → *Sicherung* → „Sichern“ legt alles inkl. Fotos als Datei ab (z. B. iCloud Drive). „Wiederherstellen“ holt es zurück – auch auf einem neuen Gerät.
- **Diagnose**: Zahnrad → *Diagnose DB-Abruf* zeigt, ob die Bahn-Daten ankommen. Bei Problemen „Rohdaten an Entwickler schicken“.
- **Neue Version laden**: App schließen (in der App-Übersicht nach oben wischen) und neu öffnen.

## Anzeige lesen

- **Gelb, „in 1:30“**: Zug kommt. **Grün, „Jetzt“**: Zug ist am Fenster. **Grau, „vor 2:00“**: Zug ist vorbei.
- „nur Fahrplan“: Die Bahn liefert für diesen Zug keine Echtzeit – ob er pünktlich ist, ist unbekannt.
- Oben rechts zeigt der Status, wie aktuell die Daten sind; bei veralteten Daten von Trier Süd steht „Prognose unsicher“.

## Zum Ausprobieren ohne Schlüssel

- `?demo=1` – Beispielfahrplan, wiederholt sich alle 15 Minuten
- `?demo=1&speed=20` – 20-fach schneller
- `?demo=1&screen=next` (oder `near`, `hubs`) – einen Ruhebildschirm festhalten

## Grenzen des Prototyps

- Güterzüge fehlen (keine offenen Daten) – sie lassen sich nur als „unbekannter Zug“ notieren.
- Vorbeifahrzeit und Position sind aus Fahrplan und Echtzeit geschätzt, nicht gemessen.
- Zwischenhalte liefert die Bahn ohne Zeiten; der Verlauf zeigt Zeiten nur für Trier Hbf, Trier Süd und Karthaus.
- Luxemburg-Tafel bleibt leer, bis ein mobiliteit.lu-Schlüssel eingetragen ist.
- Kein Protokoll, daher noch keine Statistik.

## Weiterentwickeln

Technische Übergabe für Codex und andere Entwickler: siehe [`AGENTS.md`](AGENTS.md).
