# Entwurf: Lernspiel für Vorschulkinder

Stand 2026-11-28. Grundlage sind eine Übergabe des Auftraggebers und das Brainstorming vom selben Tag. Was der Auftraggeber entschieden hat, steht als Entscheidung da. Was der Entwurf selbst festlegt, ist als **Vorschlag** markiert und darf beim Lesen korrigiert werden.

## Worum es geht

Die Zielgruppe sind deutschsprachige Kinder von 4 bis 6 Jahren, die noch nicht lesen können. Sie bekommen eine Lern-App, die sich wie ein richtiges Spiel anfühlt und nicht wie ein Lernprogramm. Die App läuft als PWA auf iPad und iPhone, funktioniert offline und wächst mit dem Kind mit. Inhaltlich geht es um Tiere, Zahlen, Buchstaben, Malen und Musik.

Annahme zum Spielverhalten: Die Kinder spielen meist allein, 20–30 Minuten am Stück. Als Vorbilder dienen Apps wie Duplo Disney, Duplo World, eine Zirkus-App und Montessori Vorschule. Einhörner und Koalas kommen bei der Zielgruppe gut an. Aus diesen Apps lassen sich zwei Spielweisen ablesen, die beide vorkommen sollen: freies Ausprobieren ohne Richtig und Falsch (Duplo) und geführte Aufgaben, die mit dem Kind wachsen (Montessori).

Am wichtigsten ist dem Auftraggeber die Qualität von Optik, Animation und Ton. Technik ist Mittel zum Zweck.

## Ziele

- Ein Kind, das nicht lesen kann, spielt allein, ohne stecken zu bleiben. Alle Anweisungen sind gesprochen, und es gibt keinen Zustand, aus dem sie ohne Hilfe nicht herauskommt.
- Durchgängiger, warmer Bilderbuch-Look im Stil weicher 3D-Figuren, wie im Koala-Test (`docs/konzept/koala-test/vergleich.png`). Figuren atmen, blinzeln und reagieren auf jede Berührung.
- Jedes Minispiel bietet freies Spielen und Aufgaben in Stufen, die sich automatisch langsam steigern.
- Minispiele sind Module. Ein neues Spiel kommt ohne Änderung an bestehendem Code dazu.
- Inhalte (Tiere, Wörter, Bilder, Töne, Texte) liegen getrennt vom Code und lassen sich ohne Programmieren ergänzen.
- 60 fps auf dem iPad, offline lauffähig, schneller Start.

## Nicht-Ziele (vorerst)

- Kein App Store, keine native App.
- Kein Konto, kein Server, keine Synchronisation zwischen Geräten.
- Keine zweite Sprache in der ersten Ausbaustufe. Die Struktur ist dafür vorbereitet.
- Kein Zeitlimit für das Spielen.

## Anti-Ziele (das wäre ein Fehlschlag, auch wenn alles technisch läuft)

- Das Kind muss lesen oder Hilfe holen, um weiterzukommen.
- Fehler fühlen sich wie Strafe an: roter Bildschirm, Buzzer, Punkteabzug, Zeitdruck.
- Die App sieht aus wie ein Arbeitsblatt mit Knöpfen.
- Das Kind landet versehentlich in Einstellungen, verliert den Fortschritt oder fällt aus der App.
- Werbung, Tracking, In-App-Käufe oder Netzwerkaufrufe zur Laufzeit.

## Rahmenbedingungen

- Geräte: iPad Air 11" sowie iPhone 18 Pro und Pro Max, aktuelles iOS, Safari, Hoch- und Querformat, Touch. Alle drei sind aktuelle Geräte, eine zweite, kleinere Asset-Fassung für ältere Hardware ist nicht nötig.
- Als PWA auf dem Home-Bildschirm installiert. Nur dann bleibt der Fortschritt zuverlässig erhalten: Safari löscht Daten von Websites nach 7 Tagen ohne Nutzung, installierte Web-Apps sind davon ausgenommen.
- Ein Service Worker setzt HTTPS voraus. Die App muss also einmal von einer HTTPS-Adresse geladen werden.
- Audio darf auf iOS erst nach einer Berührung starten. Der Startbildschirm braucht deshalb ein erstes Antippen, das Audio freischaltet.
- Der Auftraggeber programmiert nicht. Code wird mit erklärenden Kommentaren geschrieben (Funktions-Header mit Was und Warum), Doku und Kommentare auf Deutsch.
- Das Projekt hat ein eigenes Git-Repo in diesem Ordner. Das übergeordnete Workspace-Repo ignoriert den Ordner.

## Betrachtete Ansätze

**A: Phaser mit TypeScript und Vite (gewählt).** 2D-Spiel-Engine für den Browser mit Szenen, Touch-Eingabe, Tweens, Partikeln und Web Audio. Kurze Ladezeit, gut als PWA umsetzbar. Nachteil: Die Oberfläche wird im Canvas gezeichnet, das Layout für Hoch- und Querformat muss selbst geschrieben werden, und Textfelder gibt es nur über HTML.

**B: PixiJS mit eigenem Spielgerüst.** Schlanker und schneller Renderer, aber Szenen, Eingabe, Audio und Partikel müssten selbst gebaut werden. Mehr Code ohne sichtbaren Gewinn für das Kind.

**C: Godot mit Web-Export.** Starker Editor, aber nicht per Text bedienbar. Große Downloads und eine Vorgeschichte von Audio- und Startproblemen unter Safari auf iOS. Passt nicht zu offline, schnell und flüssig auf dem iPad.

Rive und Spine scheiden aus, weil beide einen grafischen Editor brauchen und Spine Lizenzkosten hat. Eine in Rive animierte Figur lässt sich später einbinden.

Der Auftraggeber hat A gewählt.

## Entscheidungen des Auftraggebers

- **Stack:** Phaser, TypeScript, Vite, PWA.
- **Kinderbereich im Canvas, Elternbereich als HTML** über dem Spiel.
- **Erstes Minispiel als Qualitätsmaßstab:** Tierwelt.
- **Begleitfigur:** die Koala-Dame „Koali“ im Look des Koala-Tests (graues, weiches Fell, cremefarbener Bauch, große flauschige Ohren, mintgrünes Halstuch, warme braune Augen).
- **Einhörner** als Belohnung: das Kind sammelt Sterne und schaltet damit Einhörner, Farben und Accessoires in einer kleinen Sammelwelt frei.
- **Spielaufbau:** Jedes Minispiel hat einen freien Bereich und Aufgaben in Stufen.
- **Elternsperre** vor Profilen, Einstellungen und Zurücksetzen.
- **Grafiken:** mit Canva erzeugt und freigestellt. Der Koala-Test hat gezeigt, dass die Figur über mehrere Posen gleich bleibt, wenn das erste Bild als Referenz mitgegeben wird.
- **Sprachausgabe:** ElevenLabs, vorab erzeugt und als Audiodateien in der App. Empfohlen ist Starter (30.000 Credits, erster Monat 1 $, danach 6 $, jederzeit kündbar; Preisstand 2026-11-28).
- **Musik und Geräusche:** aus lizenzfreien Bibliotheken, deren Lizenz Nutzung ohne Namensnennung und offline erlaubt. Für das Musik-Minispiel echte Instrumenten-Samples.

## Spielerlebnis

### Start und Hub

Beim Öffnen sitzt der Koala auf einer Wiese, gähnt und winkt. Das erste Antippen schaltet Audio frei, der Koala begrüßt das Kind mit Namen. Der Hub ist eine kleine Landschaft mit einem großen, bildhaften Ort pro Minispiel, zum Beispiel einem Bauernhof-Tor für die Tierwelt. Jeder Ort bewegt sich leicht, damit klar ist, dass man ihn antippen kann. Wer einen Ort antippt, hört seinen Namen, beim zweiten Antippen geht es hinein (**Vorschlag**, damit versehentliches Tippen nicht gleich die Szene wechselt). Ein Einhorn-Stall im Hub führt zur Sammelwelt.

```
+------------------------------------------------------+
|  (Sonne)                         [Einhorn-Stall]      |
|        [Bauernhof-Tor]    [Zahlen-Baum]              |
|                                                      |
|  [Mal-Staffelei]   KOALA winkt    [Musik-Pavillon]   |
|              [Buchstaben-Höhle]                      |
|  ~~~~~~~~~~~~~~~~ Wiese ~~~~~~~~~~~~~~~~~~~~~~~~~~~~  |
+------------------------------------------------------+
```

Noch nicht gebaute Minispiele erscheinen erst, wenn es sie gibt. Es gibt keine ausgegrauten Platzhalter.

### Rückmeldung und Hilfe

- Jedes Antippen hat eine sichtbare Antwort (Federn, Glitzern, Geräusch), auch an Stellen ohne Funktion.
- Eine Aufgabe wird beim Start angesagt. Antippen des Koalas wiederholt sie.
- Nach etwa 6 Sekunden ohne Eingabe gibt es einen sanften Hinweis: Der Koala zeigt in die richtige Richtung, das Ziel wackelt leicht (**Vorschlag**).
- Falsche Antwort: Das Objekt wackelt freundlich, der Koala ermutigt („Fast! Probier's nochmal“). Nach dem zweiten Fehlversuch leuchtet die richtige Antwort auf. Es gibt keinen Buzzer, keine Farbe Rot und keinen Punkteabzug.
- Richtige Antwort: Sterne fliegen, kurzes Lob in wechselnden Formulierungen, manchmal eine Aufnahme einer Bezugsperson.

### Runden und Belohnung

Eine Aufgabenrunde dauert etwa 3–5 Minuten, zum Beispiel 6–8 Aufgaben (**Vorschlag**). Am Ende gibt es ein kleines Fest mit Konfetti und Sternen, die in das Sternenglas des Kindes fliegen. Danach bietet der Koala „nochmal“ oder „zurück zur Wiese“ an, beides als Bild. Sterne schalten in der Sammelwelt nach und nach Einhörner und Zubehör frei. Sterne gibt es für jede abgeschlossene Runde, unabhängig von Fehlern.

### Einhorn-Welt

Ein Stall mit anfangs einem Einhorn, nach und nach bis zu fünf. Das Kind kann sie verkleiden (Mähnenschmuck, Sattel, Krönchen und Ähnliches), Fellfarben wählen, streicheln und füttern. Die Einhörner reagieren darauf mit denselben Animationsmitteln wie die Tiere. Jede abgeschlossene Runde bringt Sterne, etwa alle zwei bis drei Runden wird etwas Neues frei. Bei 20–30 Minuten Spielzeit am Tag reicht der Grundbestand grob ein halbes Jahr. Neue Einhörner und Zubehör kommen danach über den Content-Ordner dazu, ohne Programmieren.

Technik: Zubehör sind einzelne freigestellte Bilder, die auf festen Ankerpunkten je Einhorn sitzen (Kopf, Mähne, Rücken). Die Ankerpunkte stehen in der JSON-Beschreibung des Einhorns. Fellfarben entstehen als eigene Grundbilder je Farbe, nicht durch Umfärben im Code, damit Licht und Fell stimmen (**Vorschlag**). Preise in Sternen stehen in der Konfiguration.

### Elternbereich

Erreichbar über ein kleines Symbol in der Ecke, das zwei Finger 3 Sekunden lang gedrückt halten verlangt (**Vorschlag**, eine Rechenaufgabe hält ein 6-jähriges Kind womöglich nicht lange auf). Inhalt: Profile anlegen und wechseln, Name des Kindes (wird in Ansagen genutzt), Lautstärken für Musik, Effekte und Stimme, Stufe pro Minispiel ansehen und von Hand setzen, Fortschritt sichern und wiederherstellen (als Datei), Familienfotos importieren (spätere Ausbaustufe). Der Bereich ist als HTML gebaut und darf Text enthalten.

## Minispiel Tierwelt

Schauplatz ist ein Bauernhof mit Wiese, Stall und Teich. Der Koala ist zu Besuch.

**Freies Spielen:** 8 Tiere leben in der Szene: Kuh, Schwein, Schaf, Pferd, Huhn, Ente, Hund, Katze (**Vorschlag**, weitere Tiere kommen über den Content-Ordner dazu). Antippen lässt das Tier reagieren, seinen Laut machen und seinen Namen sagen. Jedes Tier hat mindestens zwei Reaktionen, damit wiederholtes Tippen lebendig bleibt.

**Aufgaben in Stufen** (**Vorschlag** für die genaue Abfolge):

| Stufe | Alter grob | Aufgabe |
| :--- | :--- | :--- |
| 1 | 4 | „Wo ist die Kuh?“ Aus 2, später 3 Tieren das genannte antippen. |
| 2 | 4–5 | Geräusch hören, passendes Tier aus 3–4 finden. |
| 3 | 5 | Zuordnen: Tierkind zur Mutter ziehen, Tier zu seinem Futter. |
| 4 | 5–6 | Schatten-Rätsel: Tier auf seinen Schatten ziehen, später ähnliche Schatten. |
| 5 | 6 | Sortieren: Tiere nach Merkmal in zwei Gruppen ziehen (kann fliegen, kann schwimmen, hat vier Beine). |

**Steigerung:** Je Minispiel und Profil gibt es eine Stufe. Sind mindestens 8 der letzten 10 Aufgaben ohne Fehlversuch gelöst, verteilt über mindestens zwei Spieltage, steigt die Stufe. Liegen die letzten 10 unter 50 %, sinkt sie stillschweigend wieder. Innerhalb einer Runde werden gelegentlich Aufgaben der Vorstufe eingestreut, damit es Erfolgserlebnisse gibt (**Vorschlag** für alle drei Regeln, die Zahlen stehen in der Konfiguration).

## Figuren und Animation

Canva liefert ganze Figuren, keine Einzelteile. Lebendigkeit entsteht deshalb aus einem Satz von Posen- und Gesichtsbildern je Figur, die per Code animiert werden:

- **Atmen:** leichtes, langsames Strecken und Stauchen im Ruhezustand.
- **Blinzeln:** in zufälligen Abständen kurz auf ein Bild „Augen zu“ wechseln.
- **Reagieren:** Hüpfen, Wackeln und Drehen per Tween, dazu ein Wechsel auf eine Pose wie „freut sich“.
- **Posenwechsel:** weicher Übergang durch Überblenden mit kurzem Stauchen.

Mindestbedarf je Tier: stehen, Augen zu, freut sich, Laut machen (Maul offen). Für den Koala zusätzlich: winken, zeigen links und rechts, jubeln, nachdenken, gähnen, sprechen.

**Deckungsgleichheit** (**Vorschlag**): Ein Bildgenerator liefert „stehen“ und „Augen zu“ nicht pixelgleich. Ein Wechsel des ganzen Bildes ließe die Figur springen. Deshalb wird aus dem Bild „Augen zu“ nur die Augenpartie ausgeschnitten und als Überlagerung auf die Grundpose gelegt. Position und Größe stehen je Figur in der JSON-Beschreibung und werden einmal von Hand eingepasst. Passt der Ausschnitt nicht sauber, zeichnet der Code Lider in Fellfarbe als Ersatz. Für das Sprechen gilt dasselbe Prinzip mit der Mundpartie. Wirkt das unnatürlich, spricht der Koala stattdessen mit leichtem Kopfnicken und Wippen. Ganze Posen wechseln nur mit Überblendung und Stauchen, wo ein kleiner Sprung nicht auffällt.

Partikel (Sterne, Konfetti, Glitzer) und Tween-Kurven mit Federung kommen aus Phaser.

## Inhalte und Asset-Pipeline

Alles, was kein Code ist, liegt unter `content/`. Struktur (**Vorschlag**):

```
content/
  config/            Spielregeln, Schwellen für die Steigerung, Rundenlängen
  locales/de/        Texte aller Ansagen (Quelle für die Sprachausgabe)
  audio/de/voice/    erzeugte Sprachdateien, Name = Text-Schlüssel
  audio/sfx/         Effekte
  audio/music/       Musik
  audio/animals/     Tierlaute
  images/characters/koala/   Posen als PNG mit Transparenz
  images/animals/<tier>/     Posen je Tier
  images/scenes/<szene>/     Hintergründe und Szenen-Elemente
  animals.json       Tierliste: Name, Laute, Posen, Merkmale, Futter, Kind
  credits.json       Herkunft und Lizenz jeder Datei, die nicht selbst erzeugt ist
```

Dateinamen: Kleinbuchstaben, Bindestriche, keine Umlaute im Dateinamen, Muster `<figur>_<pose>.png`, etwa `kuh_freut-sich.png`. Ein Build-Schritt prüft, dass jede in JSON genannte Datei existiert, wandelt die PNG-Master in WebP um und packt Figuren in Texture-Atlanten.

Bildformate (**Vorschlag**): Figuren als PNG-Master mit mindestens 1024 px Höhe. Hintergründe für das iPad Air 11" im Querformat (2360×1640 Pixel) mit Überhang zu allen Seiten, damit Hochformat und iPhone durch Ausschnitt statt Verzerrung entstehen. Wichtiges liegt in einer sicheren Mitte.

Erzeugung: Die Bilder erzeugt der Bauende selbst über die Canva-Anbindung, der Auftraggeber muss keine Prompts abarbeiten. Er nimmt den Look an den ersten Tierwelt-Grafiken ab, die Code-Arbeit läuft bis dahin mit Platzhaltern weiter. Reicht das Canva-Kontingent nicht, gilt diese Reihenfolge: Koala und Tierwelt vollständig, dann die Hub-Orte, dann die übrigen Spiele, zusätzliche Reaktionsposen zuletzt. Grundlage ist ein Style Guide (`docs/style-guide.md`) mit Palette, Formensprache, Lichtstimmung und festen Prompt-Bausteinen. Der Koala-Test-Prompt ist die Grundlage. Jede Figur wird zuerst in der Grundpose erzeugt, alle weiteren Posen mit diesem Bild als Referenz. Dann wird in Canva freigestellt. Eine Asset-Liste (`docs/asset-liste.md`) führt jedes benötigte Bild mit fertigem Prompt, Zieldateinamen und Status.

Bis echte Bilder da sind, laufen saubere Vektor-Platzhalter in denselben Dateinamen und Größen, damit das Spiel von Anfang an lauffähig ist.

## Sprachausgabe

Alle Ansagen stehen als Schlüssel und Text in `content/locales/de/`. Ein Skript schickt neue oder geänderte Texte an ElevenLabs, erzeugt je Satz 2–3 Fassungen und legt sie zur Auswahl ab. Die gewählte Fassung landet unter ihrem Schlüssel in `content/audio/de/voice/`. Das Skript läuft nur beim Bauen auf dem Rechner des Auftraggebers, der API-Schlüssel steht in einer Umgebungsvariablen und nie im Repo.

Variationen: Lob und Ermutigung haben je 6–10 Formulierungen, die abwechselnd gespielt werden, damit sich nichts abnutzt.

**Persönliche Audios gehören nie in den Build** (**Vorschlag**, damit die App öffentlich liegen darf). Das betrifft Sätze mit dem Namen des Kindes und eigene Aufnahmen des Auftraggebers. Das Sprachskript erzeugt die Namenssätze für ein Profil auf dem Rechner des Auftraggebers und packt sie in ein „Profilpaket“, eine ZIP-Datei. Eigene Aufnahmen kommen in dasselbe Paket. Im Elternbereich wird das Paket importiert und in IndexedDB beim Profil gespeichert. Fehlt eine persönliche Datei, spielt die App die namenlose Fassung desselben Satzes, die es für jeden Namenssatz im Build gibt. Die Build-Prüfung „jeder Schlüssel hat eine Sprachdatei“ bezieht sich deshalb nur auf diese namenlosen Fassungen. Ein neues Profil braucht keinen Neubau.

## Modul-Schnittstelle

Jedes Minispiel liegt in einem eigenen Ordner unter `src/games/<name>/` und meldet sich über eine Beschreibung an. Der Hub kennt keine einzelnen Spiele, er liest die Registry. Skizze:

```ts
// Beschreibung, mit der sich ein Minispiel beim Hub anmeldet.
interface MiniGameDefinition {
  id: string;                         // "tierwelt"
  hubIcon: AssetKey;                  // Bild für den Ort im Hub
  hubPosition: { x: number; y: number }; // relative Lage in der Hub-Landschaft
  levels: LevelDefinition[];          // Stufen mit Aufgabengenerator
  freePlayScene: SceneFactory;        // freier Bereich
  taskScene: SceneFactory;            // Aufgabenrunde für eine Stufe
  assets: AssetManifest;              // was vor dem Start geladen werden muss
}
```

Spiele werden beim Bauen über ein Verzeichnis-Import gefunden (Vite `import.meta.glob`), sodass ein neuer Ordner reicht. Jedes Spiel lädt seine Assets erst beim Betreten, der Start bleibt dadurch schnell. Gemeinsame Bausteine (Koala, Belohnungsfest, Hinweis-System, Rückmeldung, Sprachausgabe, Fortschritt) liegen in `src/core/` und werden von allen Spielen genutzt.

## Fortschritt und Profile

Gespeichert in IndexedDB im Browser: Profile (Name, Avatar-Tier), je Profil und Minispiel die Stufe und die letzten Ergebnisse, die Sterne und die freigeschalteten Belohnungen. Mehrere Profile sind von Anfang an im Datenmodell, die Oberfläche zum Wechseln steckt im Elternbereich. Sichern und Wiederherstellen per Datei schützt vor Verlust beim Gerätewechsel.

## Hosting

Die App ist nach dem Bauen ein Ordner mit statischen Dateien. Zwei Wege, die README beschreibt beide:

- **Statischer Hoster** wie GitHub Pages oder Cloudflare Pages: HTTPS ohne eigenen Aufwand, die App ist aber öffentlich erreichbar.
- **NAS im Heimnetz** per Web Station: bleibt privat, braucht für HTTPS aber ein gültiges Zertifikat und damit einen Namen, unter dem das iPad die NAS erreicht.

**Vorschlag:** Persönliche Inhalte (Familienfotos, Aufnahmen) werden nie mitgebaut, sondern im Elternbereich auf dem Gerät importiert und nur dort gespeichert. Dann darf die App selbst ohne Bedenken öffentlich liegen. Die endgültige Entscheidung über den Hosting-Weg liegt beim Auftraggeber und blockiert den Bau nicht.

**Testadresse ab Meilenstein 1:** GitHub Pages über das GitHub-Konto des Auftraggebers (vom Auftraggeber freigegeben). Jeder Meilenstein wird dort veröffentlicht, damit Installation, Offline-Betrieb und Ton früh auf dem echten iPad geprüft werden können. Persönliche Inhalte landen nie dort.

## Tests und Qualität

- Logik (Registry, Steigerung, Aufgabengeneratoren, Speicher) mit Unit-Tests.
- Browser-Tests mit WebKit in iPad-Größen, jeweils Hoch- und Querformat: Start, Audio-Freischaltung, Hub, eine Tierwelt-Runde, Elternsperre. Dazu Screenshots zum Sichtvergleich.
- Prüfung des Build: jede referenzierte Datei existiert, jeder Text-Schlüssel hat eine Sprachdatei, jede fremde Datei steht in `credits.json`.
- Performance auf dem echten iPad prüft der Auftraggeber anhand einer kurzen Checkliste, weil hier kein Gerät angeschlossen ist. Ziel: 60 fps im Hub und in der Tierwelt, Start unter 3 Sekunden nach dem ersten Laden.

## Meilensteine

1. **Gerüst:** Projekt, PWA mit Offline-Betrieb, Audio-Freischaltung, Layout für alle Formate, Registry, Hub mit Koala, Platzhaltergrafiken.
2. **Tierwelt in Top-Qualität:** Style Guide, Asset-Liste, echte Grafiken, Sprachausgabe, Geräusche, freies Spielen und alle Stufen, Belohnungsfest. Dieser Stand ist der Maßstab für alles Weitere.
3. **Fortschritt:** Profile, Steigerung, Sterne, Einhorn-Sammelwelt, Elternbereich, Sichern und Wiederherstellen.
4. **Weitere Minispiele:** Zahlen, Buchstaben, Malen, Musik. Reihenfolge (**Vorschlag**): Zahlen und Buchstaben zuerst, weil sie am meisten Lernwert haben und auf denselben Bausteinen aufsetzen wie die Tierwelt. Jedes bekommt vorher einen eigenen kurzen Entwurf.
5. **README:** neues Minispiel anlegen, neue Inhalte ergänzen, Grafiken und Sprache erzeugen, App installieren, Hosting.

## Was der Auftraggeber beisteuert

- ElevenLabs-Account (Starter) und den API-Schlüssel als Umgebungsvariable, wenn Meilenstein 2 die Sprachausgabe braucht. Vorher wird geprüft, ob Starter die API enthält, und gemeinsam eine deutsche Stimme ausgesucht.
- Prüfung, wie viele Bilder der eigene Canva-Tarif erzeugen kann. Für alle fünf Spiele wird mit rund 100–150 Bildern gerechnet.
- Abnahme des Looks anhand der ersten Tierwelt-Grafiken.
- Tests auf dem echten iPad und iPhone.
- Später, nicht blockierend: persönliche Sprachaufnahmen, Familienfotos, Hosting-Entscheidung.

## Was beim Bauen offen bleibt

- Wie Bilder in voller Auflösung aus Canva ins Projekt kommen (im Test lagen lokal nur Vorschauen mit 150×200 Pixeln). Wahrscheinlich über ein Design mit PNG-Export, das ist zu Beginn von Meilenstein 2 zu prüfen.
- Ob und wie der Stummschalter am iPhone die Web-Audio-Ausgabe beeinflusst und ob sich das abfangen lässt.
- Aktuelle Phaser-Version und PWA-Plugin für Vite.
- Konkrete Quellen für Geräusche, Musik und Instrumenten-Samples, jeweils mit geprüfter Lizenz.
