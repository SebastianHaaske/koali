# Stimme erzeugen

Anleitung für die deutsche Sprachausgabe mit ElevenLabs. Alle Befehle laufen im Projektordner.

## 1. Konto und Schlüssel

1. Bei elevenlabs.io ein Konto mit dem Starter-Plan anlegen (30.000 Credits im Monat, 1 Credit je Zeichen).
2. Unter den Einstellungen einen API-Schlüssel erzeugen und kopieren.
3. In PowerShell setzen (ersetze den Platzhalter durch den Schlüssel):

   ```powershell
   [Environment]::SetEnvironmentVariable('ELEVENLABS_API_KEY', '<dein-schluessel>', 'User')
   ```

4. Terminal bzw. die App komplett schließen und neu öffnen, sonst kennt sie die Variable noch nicht.

Der Schlüssel steht nur in dieser Umgebungsvariable. Er kommt in keine Datei im Projekt und in keine Ausgabe der Skripte.

## 2. Stimmen ansehen

```
npm run voice:list
```

Zeigt die deutschen Stimmen (ID, Name, Eigenschaften). Kostet keine Credits. Drei Kandidaten notieren, die warm und freundlich klingen.

## 3. Proben anhören

```
npm run voice:sample -- <voiceId1> <voiceId2> <voiceId3>
```

Je Stimme entstehen drei Sätze (Begrüßung, Lob, Aufgabe) unter `art/voice-takes/proben/<voiceId>/`. Das kostet zusammen nur wenige hundert Zeichen. Die Dateien anhören und eine Stimme wählen.

## 4. Stimme eintragen

In `content/locales/de/stimme.json` die `voiceId` der gewählten Stimme eintragen und `status` auf `gewaehlt` setzen.

## 5. Sprachdateien erzeugen

Erst ansehen, was es kostet (kein Schlüssel nötig, es wird nichts abgerufen):

```
npm run voice:generate -- --trocken
```

Dann der echte Lauf:

```
npm run voice:generate
```

Je Text entstehen drei Fassungen unter `art/voice-takes/<schluessel>/take-1.mp3` bis `take-3.mp3`. Das Skript nennt vor dem Lauf die Zeichenzahl (jede Fassung kostet 1 Credit je Zeichen). Bei mehr als 25.000 Credits hält es an. Nur neue oder geänderte Texte werden erzeugt. Die Futternamen (`voice/futter.*`) werden bewusst übersprungen.

## 6. Fassung wählen und übernehmen

Standard ist Take 1. Eine andere Fassung wählst du in `content/locales/de/stimme-auswahl.json`, zum Beispiel:

```json
{ "voice/lob.1": 2 }
```

Dann übernehmen:

```
npm run voice:select
```

Das kopiert die gewählten Dateien nach `content/audio/de/voice/`. Zum Tauschen einer Fassung die Nummer ändern und den Befehl erneut ausführen.
