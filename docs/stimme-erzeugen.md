# Stimme erzeugen

Anleitung für die deutsche Sprachausgabe mit ElevenLabs. Alle Befehle laufen in einem Terminal im Projektordner (einmal vorher `npm install`).

## 1. Konto und Schlüssel

1. Bei elevenlabs.io ein Konto mit dem Starter-Plan anlegen (30.000 Credits im Monat, 1 Credit je Zeichen).
2. Unter den Einstellungen einen API-Schlüssel erzeugen und kopieren.
3. In PowerShell diese zwei Zeilen ausführen und den Schlüssel erst in der Abfrage einfügen:

   ```powershell
   $s = Read-Host 'ElevenLabs-Schlüssel einfügen' -AsSecureString
   [Environment]::SetEnvironmentVariable('ELEVENLABS_API_KEY', [Net.NetworkCredential]::new('', $s).Password, 'User')
   ```

   Warum so: Ein Schlüssel, der direkt im Befehl steht, landet in der PowerShell-Befehlshistorie. Die Abfrage mit `Read-Host` hält ihn aus der Zeile heraus.

   Alternative ohne Befehl: Windows-Suche „Umgebungsvariablen für dieses Konto bearbeiten“ öffnen, unter „Neu“ den Namen `ELEVENLABS_API_KEY` und den Schlüssel als Wert eintragen.

4. Terminal und App (jedes Programm, das die Befehle startet) komplett schließen und neu öffnen, sonst kennt es die Variable noch nicht.
5. Prüfen mit `npm run voice:list`. Erscheint eine Liste, stimmt der Schlüssel.

Der Schlüssel liegt nur in dieser Umgebungsvariable des Benutzerkontos, nie in einer Datei im Projekt und in keiner Ausgabe der Skripte. Entfernen: im selben Windows-Dialog die Variable löschen, und bei ElevenLabs den Schlüssel widerrufen.

## 2. Stimmen ansehen

```
npm run voice:list
```

Zeigt die deutschen Stimmen (ID, Name, Eigenschaften). Kostet keine Credits. Drei Kandidaten notieren, die warm und freundlich klingen.

## 3. Proben anhören

```
npm run voice:sample -- <voiceId1> <voiceId2> <voiceId3>
```

Die zwei Striche vor den IDs sind nötig. Der Befehl rechnet nur die Kosten. Für den echten Abruf `--los` anhängen:

```
npm run voice:sample -- --los <voiceId1> <voiceId2> <voiceId3>
```

Je Stimme entstehen drei Sätze (Begrüßung, Lob, Aufgabe) unter `art/voice-takes/proben/<voiceId>/`. Das kostet zusammen nur wenige hundert Zeichen. Die Dateien anhören und eine Stimme wählen.

## 4. Stimme eintragen

In `content/locales/de/stimme.json` die `voiceId` der gewählten Stimme eintragen und `status` auf `gewaehlt` setzen.

## 5. Sprachdateien erzeugen

Erst ansehen, was es kostet (es wird nichts abgerufen, kein Schlüssel nötig):

```
npm run voice:generate
```

Das ist absichtlich nur eine Rechnung. Zurzeit sind es 3510 Credits für alle Texte mit je drei Fassungen. Der echte Lauf braucht `--los`, mit den zwei Strichen davor (ohne sie verschluckt npm den Schalter und es bleibt bei der Rechnung):

```
npm run voice:generate -- --los
```

Je Text entstehen drei Fassungen unter `art/voice-takes/<schluessel>/take-1.mp3` bis `take-3.mp3`, zum Beispiel `art/voice-takes/voice/lob.1/take-2.mp3`. Das Skript nennt vor dem Lauf die Zeichenzahl (jede Fassung kostet 1 Credit je Zeichen). Bei mehr als 25.000 Credits hält es an. Nur neue oder geänderte Texte werden erzeugt. Die Futternamen (`voice/futter.*`) werden bewusst übersprungen.

## 6. Fassung wählen und übernehmen

Standard ist Take 1. Eine andere Fassung wählst du in `content/locales/de/stimme-auswahl.json`. Die Datei gibt es noch nicht, du legst sie bei Bedarf neu an, zum Beispiel:

```json
{ "voice/lob.1": 2 }
```

Dann übernehmen:

```
npm run voice:select
```

Das kopiert die gewählten Dateien nach `content/audio/de/voice/`. Passt ein Text nicht mehr zu seinen Fassungen (Text geändert oder `generate` abgebrochen), übernimmt das Skript nichts und nennt die betroffenen Schlüssel. Dann zuerst `generate` mit `--los` erneut laufen lassen. Zum Tauschen einer Fassung die Nummer ändern und `select` erneut ausführen.

Danach Bescheid geben: Der nächste Schritt (Sprachdateien in die App einbauen und prüfen) folgt als eigener Commit.

## Wenn etwas schiefgeht

- „ELEVENLABS_API_KEY ist nicht gesetzt“: Schritt 1 wiederholen und Terminal bzw. App neu starten.
- HTTP 401: Der Schlüssel ist falsch oder widerrufen. Neuen Schlüssel erzeugen und Schritt 1 wiederholen.
- „Modell … kennt ElevenLabs nicht“: Die Meldung nennt die vorhandenen Modelle. Eine davon als `modelId` in `stimme.json` eintragen.
- HTTP 429 oder Abbruch mitten im Lauf: einfach `npm run voice:generate -- --los` erneut starten. Fertige Texte werden nicht noch einmal berechnet.
- „Noch keine Stimme gewählt“: Schritt 4 fehlt.
