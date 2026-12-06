# Railview – Prototyp

Zeigt auf dem iPad die Züge, die vor dem Wohnzimmerfenster (Moselstrecke zwischen Trier Süd und Karthaus) vorbeifahren. Läuft komplett im Browser, ohne eigenen Server und ohne Protokoll.

## Was die App zeigt

- **Zug-Viewer**: sobald ein Zug ±3 Minuten vom Fenster entfernt ist. Mehrere Züge wechseln sich ab, 30 s vor der Vorbeifahrt bleibt die Anzeige beim nächsten Zug. Fahren zwei Züge innerhalb von ±30 s vorbei, gibt es die geteilte Ansicht „Zugbegegnung“.
- **Ruhebildschirme** (wechseln alle 20 s): nächste Züge am Fenster · Tafeln Trier Süd und Karthaus · Tafeln Trier Hbf und Luxembourg Gare Centrale.
- Blickrichtung wie aus dem Fenster: Trier Süd links, Abzweig/Karthaus rechts.

## Einrichtung

1. **DB-Zugang holen** (kostenlos, einmalig)
   - Auf <https://developers.deutschebahn.com> registrieren.
   - Eine Anwendung anlegen, dort die API **„OpenBoards“** abonnieren (kostenloser Plan; nicht die kostenpflichtigen RIS::Boards).
   - In Railview: Zahnrad → *Zugang* → **Client-ID** und **API-Key** eintragen.
2. **Luxemburg-Tafel** (optional): Schlüssel per E-Mail bei opendata-api@atp.etat.lu anfragen und unter *Zugang* eintragen. Ohne Schlüssel bleibt die Tafel leer.
3. **Aufs iPad**: In Safari diese Adresse in die Adresszeile eingeben (iPad im selben WLAN wie der Mac, Mac wach):
   - `http://Fabians-MacBook-Air.local:8080`
   - falls das nicht lädt: `http://192.168.2.62:8080` (die IP kann sich ändern, daher lieber die erste Adresse)

   Dann Teilen → *Zum Home-Bildschirm* → ab dann nur noch über das Symbol starten.
   - Schlüssel, Einstellungen und Fotos **in der Home-Bildschirm-App** eintragen – sie hat einen eigenen Speicher, getrennt von Safari.
   - Der Speicher hängt an der Adresse. Ändert sich die Adresse (z. B. später echtes Hosting), müssen Schlüssel und Fotos neu eingetragen werden.
4. **Dauerbetrieb**
   - Einstellungen → Anzeige & Helligkeit → Automatische Sperre → **Nie**.
   - iPad am Strom lassen.
   - Optional: Bedienungshilfen → *Geführter Zugriff*, damit die App vorne bleibt.

## Pflege (macht der Bewohner)

- **Zugmodelle & Fotos**: Zahnrad → *Zugmodelle & Fotos*. Pro Modell Linien eintragen (z. B. „RE 11“), Foto wählen, technische Daten ergänzen. Die zwei vorhandenen Modelle sind Startwerte und sollten geprüft werden.
- **Kalibrieren**: Wenn ein Zug genau vor dem Fenster ist, auf **„Zug am Fenster“** tippen. Die App merkt sich die letzten Beobachtungen je Richtung und nimmt den Mittelwert (Median). Nach ein paar Zügen pro Richtung stimmt die Zeit gut.
- **Unbekannte Züge**: Kommt ein Zug, den die App nicht kennt (z. B. Güterzug), ebenfalls „Zug am Fenster“ tippen. Er wird mit Uhrzeit notiert.

## Zum Ausprobieren ohne Schlüssel

- `?demo=1` – Beispielfahrplan, wiederholt sich alle 15 Minuten
- `?demo=1&speed=20` – 20-fach schneller
- `?demo=1&screen=next` (oder `near`, `hubs`) – einen Ruhebildschirm festhalten

## Grenzen des Prototyps

- Güterzüge fehlen (keine offenen Daten) – kommt später.
- Position, Geschwindigkeit und Vorbeifahrzeit sind aus dem Fahrplan geschätzt, nicht gemessen.
- Durchfahrende Züge (ohne Halt in Trier Süd) werden über Trier Hbf erkannt.
- Kein Protokoll, daher noch keine Statistik.
