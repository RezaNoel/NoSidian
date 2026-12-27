const e=`@ vaults
# Tresore: hier liegen Ihre Notizen
Ein Tresor ist ein Ordner mit Markdown-Notizen. Legen Sie auf dem ersten Bildschirm einen an oder öffnen Sie einen vorhandenen Ordner (auch einen Obsidian-Tresor).
Den Tresor wechseln Sie über seinen Namen unten in der linken Seitenleiste {Library}. Jeder Tresor hat eigene Tabs, ein eigenes Layout und eigene Einstellungen.
Notizen sind einfache .md-Dateien und gehören Ihnen: Sie lassen sich in jedem Editor öffnen und wie jeder Ordner sichern.
! Im Beispieltresor können Sie alles ausprobieren, ohne Ihre eigenen Notizen anzufassen.
@ layout
# Sich im Fenster zurechtfinden
In der Titelleiste sind vier Knöpfe: Dateien {FolderOpen}, Zuletzt {Clock}, Suche {Search} und Favoriten {Star}. Ein Klick öffnet den Bereich in der linken Seitenleiste, ein zweiter schließt ihn.
Mit der rechten Maustaste blenden Sie einen dieser Knöpfe aus oder verschieben ihn.
Die Werkzeugleiste am Rand enthält Ihre Werkzeuge (Startseite, Graph, Karteikarten, Kalender und mehr). Ziehen Sie sie in die gewünschte Reihenfolge; per Rechtsklick wählen Sie, welche sichtbar sind.
Über der Werkzeugleiste hängt ein kleiner Reiter {ChevronsUp} (sichtbar, wenn die Maus darüber ist). Er blendet die Leiste ganz aus und wieder ein.
{PanelLeft} und {PanelRight} öffnen und schließen die Seitenleisten; an ihren Rändern ändern Sie die Breite.
@ notes
# Notizen anlegen und ordnen
In der Leiste über den Dateien finden Sie: neue Notiz {FilePlus}, neuer Ordner {FolderPlus}, Sortierung {ArrowUpDown}, Angaben je Zeile {SlidersHorizontal}, offene Notiz zeigen {Crosshair} und alle Ordner zuklappen {ChevronsDownUp}.
Oder drücken Sie [Ctrl+N] für eine neue Notiz und [Ctrl+Shift+N] für einen neuen Ordner.
Ziehen Sie Notizen auf Ordner, um sie zu verschieben. Per Rechtsklick können Sie umbenennen, kopieren, markieren, Symbol und Farbe ändern oder löschen.
Dateien vom Computer kopieren Sie in den Tresor, indem Sie sie auf einen Ordner ziehen.
@ editor
# Schreiben mit Live-Vorschau
Mit der Live-Vorschau sieht Ihre Notiz aus wie die fertige Seite: große Überschriften, fetter Text, Links und Listen mit Punkten.
Klicken Sie in eine Zeile, um sie zu bearbeiten: Nur diese Zeile zeigt ihr Markdown (zum Beispiel ## vor einer Überschrift). In der nächsten Zeile sieht sie wieder fertig aus.
Die Ansicht wechseln Sie in der Titelleiste: Editor [Ctrl+Alt+1], geteilt [Ctrl+Alt+2] (Editor und Leseansicht nebeneinander) oder Lesen [Ctrl+Alt+3].
Die Formatleiste fügt Fettschrift, Überschriften, Listen, Tabellen, Formeln und Callouts ein. Tippen Sie / am Wortanfang für eine schnelle Auswahl von Blöcken.
Wenn Sie lieber überall reines Markdown sehen, schalten Sie die Live-Vorschau unter Einstellungen › {@stab-editor} aus.
@ write-keys
# Tastenkürzel zum Schreiben
Die gängigen sind wie in Obsidian: [Ctrl+B] fett, [Ctrl+I] kursiv, [Ctrl+K] Link, [Ctrl+L] Kästchen (noch einmal zum Abhaken), [Ctrl+/] Kommentar.
Alle weiteren stehen unten in der Liste. Sie gelten nur, während Sie in einer Notiz schreiben.
Nach einer neuen Liste, einem Kästchen, einer Überschrift oder einem Callout steht der Cursor gleich an der richtigen Stelle.
Ändern können Sie sie unter Einstellungen › {@stab-hotkeys} im Abschnitt Schreiben.
@ tables-callouts
# Tabellen, Callouts und farbige Markierungen
Eine Tabelle fügen Sie mit {Table} oder [Alt+T] ein; die Größe wählen Sie im Raster. Tab springt zur nächsten Zelle, Enter eine Zeile tiefer. Per Rechtsklick ändern Sie Zeilen, Spalten und Ausrichtung.
Callouts {MessageSquareQuote} zeigen ein Symbol und ihren Typ oder einen eigenen Titel nach dem Typ: > [!todo] Bis Freitag.
Markieren Sie mit {Highlighter} oder [Alt+H]. Der kleine Pfeil daneben wählt die Farbe, sie bleibt bis zur nächsten Wahl. [Alt+Shift+H] wechselt zur nächsten Farbe.
@ navigate
# Zurückgehen, Tabs wechseln, Textbreite wählen
Die Pfeile am Anfang der Notiz gehen wie im Browser vor und zurück. Die seitlichen Maustasten tun dasselbe.
Drehen Sie das Mausrad über den Tabs, um sie durchzublättern. Bleiben Sie mit der Maus auf einem Tab, sehen Sie eine Vorschau.
Die lesbare Zeilenlänge hält den Text in einer mittigen Spalte. Im Menü {Ellipsis} der Notiz schalten Sie sie aus, die Breite stellen Sie unter Einstellungen › {@stab-editor} ein.
@ links
# Notizen verlinken
Tippen Sie [[ und wählen Sie eine Notiz. Mit @ verlinken Sie eine Person.
Ziehen Sie eine Notiz aus der Dateiliste in den Text: An dieser Stelle entsteht [[Name]]. Bilder und PDFs werden so eingebettet.
Ein Klick öffnet den Link, mit der Maus darüber sehen Sie eine Vorschau. Das Panel Links {Link} rechts zeigt, was hierher verweist und wohin diese Notiz verweist.
Wenn Sie eine Notiz umbenennen, werden alle Links zu ihr angepasst.
@ heading-folds
# Überschriften einklappen
Schalten Sie das Einklappen nach Überschriften im Editor ein. Schreiben Sie # oder ### mit Leerzeichen und Titel und darunter Text.
Der Pfeil neben einer Überschrift verbirgt alles bis zur nächsten Überschrift gleicher oder höherer Ebene. Ein zweiter Klick öffnet den Abschnitt wieder.
In der Leseansicht bleiben zugeklappte Unterabschnitte zu, wenn Sie den oberen wieder öffnen.
@ templates
# Vorlagen und Vorgaben für Ordner
Legen Sie in den Einstellungen eine Vorlage an und bestimmen Sie Zielordner und Muster für den Dateinamen.
Fügen Sie ein Datum oder eine Frage hinzu. Beim Einsetzen in eine Notiz beantworten Sie die Fragen.
Geben Sie einem Ordner eine Vorlage, damit jede neue Notiz dort gleich aufgebaut ist.
@ pdf
# In PDFs markieren und daraus zitieren
Öffnen Sie ein PDF im Tresor und wählen Sie den Marker. Ziehen Sie über den Text oder setzen Sie eine Anmerkung auf die Seite.
Über die Liste der Anmerkungen finden Sie die Stelle wieder. Mit Zitieren kommt ein Auszug in eine Notiz.
@ templater
# Dynamische Daten und Templater-Skripte
Schreiben Sie {{date+7}} in einen Wochenplan und setzen Sie die Vorlage ein: Sie zeigt das Datum der nächsten Woche. Mit einer Frage wählen Sie ein Schlagwort.
Vorhandene Templater-Vorlagen testen Sie mit Ausdrücken wie <% tp.file.title %> in einer Probenotiz. Skripte beginnen mit <%* und enden mit %>.
@ attachments
# Alle Dateien zeigen und Bilder ausrichten
Schalten Sie unter Dateien „Alle Dateien zeigen“ ein, dann erscheinen Bilder, Musik und CSS neben den Notizen.
Setzen Sie den Cursor auf ein Bild und wählen Sie in der Formatleiste links, Mitte oder rechts. Prüfen Sie das Ergebnis in der Leseansicht.
@ settings-map
# Wo eine Einstellung zu finden ist
Öffnen Sie die Einstellungen mit {Settings} oder [Ctrl+,] und tippen Sie ein Wort ins Suchfeld. Jede Option ist nach ihrer Wirkung auffindbar.
Jede Seite links behandelt ein Thema. Auf langen Seiten springen die Knöpfe oben zu den einzelnen Teilen.
„{@stab-bars}“ enthält Knöpfe, die untere Leiste und Wischgesten. „{@stab-obsidian}“ enthält alles für Umsteiger von Obsidian.
@ use-obsidian
# Umzug von Obsidian
Öffnen Sie Ihren Obsidian-Tresor, so wie er ist. NoSidian liest den Ordner .obsidian nur, Sie können also beide Programme mit denselben Notizen nutzen.
Beim ersten Öffnen wählen Sie, was mitkommt: Einstellungen, Tastenkürzel, Lesezeichen, Eigenschaftstypen, Snippets und Graphfarben. Später finden Sie das unter Einstellungen › {@stab-obsidian}.
Schalten Sie Ihre Plugins und Ihr Theme ein. Wenn Sie nichts darüber hinaus möchten, wählen Sie „{@simple-mode}“.
@ use-student
# Für Schule und Studium
Ein Ordner je Fach, eine Notiz je Stunde. Nehmen Sie die Vorlesung in der Notiz auf und fügen Sie Fotos der Tafel ein.
Schreiben Sie Merksätze als Frage :: Antwort. Daraus werden Karteikarten, und NoSidian sagt Ihnen jeden Tag, welche dran sind.
Tragen Sie Prüfungen in den Kalender ein, lernen Sie mit dem Fokus-Timer {Timer} und zitieren Sie PDFs direkt in Ihre Notizen.
@ use-writer
# Für Schreibende
Eine Notiz je Kapitel oder Szene; Figuren und Orte bekommen eigene Notizen, auf die Sie verlinken.
Schreiben Sie im Vollbildfokus [Ctrl+Shift+Z]. Die Gliederung zeigt den Aufbau, der Verlauf {History} holt eine frühere Fassung zurück.
Geben Sie jedem Kapitel eine Eigenschaft Status und sehen Sie das ganze Buch in einer Base als Tabelle oder Board. Fertige Texte exportieren Sie als PDF oder HTML.
@ use-research
# Für Forschung und Recherche
Speichern Sie Webseiten mit dem Clipper oder als Lesezeichen {Bookmark} und markieren Sie PDFs; jedes Zitat behält den Link zu seiner Seite.
Ein Gedanke je Notiz, verbunden mit [[Links]]. Der Graph {Network} zeigt, was zusammengehört.
Führen Sie Ihre Quellen in einer Base mit Autor, Jahr und Status und durchsuchen Sie alles auf einmal.
@ use-projects
# Für Arbeit und Projekte
Öffnen Sie einen Ordner als Projekt {FolderKanban}. Aufgaben aus seinen Notizen erscheinen auf Board, Zeitleiste und Liste.
Protokolle entstehen aus einer Vorlage, die Anwesenden verlinken Sie mit @.
Speichern Sie für jede Art von Arbeit einen Arbeitsbereich, damit die passenden Tabs und Panels zusammen aufgehen.
@ use-languages
# Zum Sprachenlernen
Sehen Sie im Sprachtraining ein YouTube-Video, speichern Sie gute Sätze und üben Sie sie durch Hören, Sprechen und Diktat.
Jeder gespeicherte Satz kann eine Karteikarte mit seinem Videoausschnitt werden. Wiederholen Sie täglich, was fällig ist.
Setzen Sie ein Tagesziel und behalten Sie das Sprachtraining auf der Startseite im Blick.
@ use-journal
# Für Tagebuch und Alltag
Öffnen Sie die heutige Notiz mit [Alt+D] oder im Kalender und lassen Sie eine Vorlage jeden Abend dieselben Fragen stellen.
Halten Sie Gewohnheiten {ListChecks} und Stimmung {SmilePlus} fest und sehen Sie nach einigen Wochen in die Statistik.
Am Handy landet eine Schnellnotiz oder Sprachnotiz direkt in der heutigen Notiz.
@ use-reader
# Für Leseratten und Filmfans
Legen Sie Bücher, Filme und Serien mit Cover, Beteiligten, Bewertung und Ihrer Meinung ins Regal {Film}.
Planen Sie die Reihenfolge und legen Sie fest, was vorher gelesen oder gesehen sein muss.
Jeder Titel ist auch eine Notiz: Verlinken Sie die Person, die ihn empfohlen hat, und zitieren Sie ihn überall.
@ use-knowledge
# Für ein zweites Gehirn
Wählen Sie unter Einstellungen › {@stab-organize} ein System: PARA-Ordner für Projekte und Bereiche oder Zettelkasten-Nummern für einzelne Gedanken.
Fangen Sie Ideen mit einer Schnellnotiz ein und ordnen Sie sie einmal pro Woche. Führen Sie Doppeltes zusammen und teilen Sie zu lange Notizen.
Notizen mit einem Wiederholungs-Tag kommen nach Plan zurück, so gehen gute Ideen nicht unter.
@ use-team
# Für Familie oder Team
Legen Sie einen Tresor in ein GitHub-Repository oder einen geteilten WebDAV-Ordner und laden Sie die anderen ein. Alle arbeiten in ihrer eigenen App.
Ändern zwei Personen dieselbe Notiz, bleiben beide Fassungen erhalten, bis jemand auswählt.
Listen, Rezepte, Reisepläne und Unterlagen fürs Haus sind in einem gemeinsamen Tresor gut aufgehoben.
@ use-site
# Für Blog oder Portfolio
Wählen Sie die Notizen, die Sie zeigen möchten, und ein Design, und veröffentlichen Sie auf GitHub Pages oder Ihrem eigenen Webspace.
Links zwischen veröffentlichten Notizen funktionieren weiter, private Notizen bleiben draußen.
Soll die Seite nur für bestimmte Leute sein, setzen Sie ein Passwort.
@ panes
# Tabs, geteilte Bereiche und Fenster
[Ctrl+Klick] öffnet einen Link in einem neuen Tab. [Ctrl+1] bis [Ctrl+8] wählen einen Tab, [Ctrl+9] den letzten.
Teilen Sie die Seite mit [Ctrl+\\] oder ziehen Sie einen Tab an den Rand. Jeder Bereich hat eigene Tabs; gestapelte Tabs liegen nebeneinander wie Blätter.
Per Rechtsklick öffnen Sie einen Tab in einem eigenen Fenster oder heften ihn an.
@ editor-extras
# Mehrere Cursor, Rechtschreibung und Vim-Tasten
[Alt+Klick] setzt einen weiteren Cursor, so schreiben Sie an mehreren Stellen zugleich.
Die Sprachen der Rechtschreibprüfung wählen Sie in den Editor-Einstellungen. Ein Rechtsklick auf ein markiertes Wort zeigt Vorschläge oder fügt es Ihren Wörtern hinzu.
Wer Vim kennt, schaltet dort auch die Vim-Tasten ein.
@ composer
# Notizen zusammenführen und teilen
Mit „{@composer-merge}“ aus der Befehlspalette werden zwei Notizen eine. Links zur alten Notiz werden angepasst, sie selbst kommt in den Papierkorb.
Markieren Sie Text und wählen Sie „{@composer-extract}“, oder verschieben Sie einen ganzen Abschnitt. An seiner Stelle bleibt ein Link.
In den Einstellungen bestimmen Sie, was zurückbleibt, und eine Vorlage für den verschobenen Text.
@ recorder
# Ton in einer Notiz aufnehmen
Wählen Sie „{@recorder-start}“ im Rechtsklickmenü oder in der Befehlspalette. Unten können Sie anhalten, beenden oder verwerfen.
Danach liegt die Datei im Tresor und erscheint als Player am Ende der Notiz.
@ quick-note
# Schnellnotiz, Sprachnotiz und Teilen
[Ctrl+Alt+Q] öffnet überall in der App ein kleines Feld. Schreiben, Ziel wählen, weiterarbeiten.
Unter Android halten Sie das App-Symbol für Schnell- und Sprachnotiz gedrückt oder legen die Kachel in die Schnelleinstellungen.
Teilen Sie Text, Links, Bilder oder Dateien aus anderen Apps mit NoSidian und wählen Sie die Zielnotiz.
@ export-notes
# Drucken, PDF und andere Exporte
Rechtsklick auf eine Notiz: „{@export-print}“, Markdown oder HTML. Das PDF sieht aus wie die Leseansicht.
Über die Befehlspalette speichern Sie auch den ganzen Tresor als eine HTML-App, die ohne NoSidian in jedem Browser läuft.
@ search
# Suche, Tags und Schnellöffner
Öffnen Sie die Suche {Search} oder drücken Sie [Ctrl+Shift+F]. Nutzen Sie tag:work, path:Projects, title:plan, "genaue Wörter" und -wort zum Ausschließen.
Unter Tags {Tags} sehen Sie jedes #Tag und die Notizen dazu.
[Ctrl+O] springt per Name zu jeder Notiz, [Ctrl+P] öffnet die Befehlspalette mit allen Aktionen der App.
@ daily
# Tägliche Notizen und Kalender
Der Kalender {Calendar} liegt in der Werkzeugleiste. Ein Klick auf einen Tag öffnet oder erstellt seine Notiz; Tage mit Notizen sind markiert.
{CalendarDays} öffnet die heutige Notiz. Ordner, Namensformat (auch persischer Kalender) und Vorlage wählen Sie unter Einstellungen › {@stab-daily}.
Mit täglichen Aufgaben kommen die Aufgaben des Tages beim Öffnen in die Notiz.
@ properties
# Eigenschaften
Eigenschaften stehen über dem Text: Tags, Daten, Status, Links und alles, was Sie mit {Plus} Eigenschaft hinzufügen.
Sie werden als YAML am Anfang der Datei gespeichert, so können andere Programme sie lesen.
Der Graph kann Notizen mit gleichem Wert verbinden, etwa mit demselben Autor.
@ boards
# Mindmaps, Boards, Canvas und Folien
Jede Notiz lässt sich als Mindmap {Workflow} (aus Überschriften und Listen) oder als Kanban-Board {Columns3} (aus Listen) ansehen. Änderungen landen in der Notiz.
Erstellen Sie ein Canvas {Shapes} für Karten und Pfeile oder eine Zeichenfläche für Skizzen.
[Ctrl+Shift+S] zeigt eine Notiz als Folien; jedes --- beginnt eine neue.
@ graph
# Der Wissensgraph
[Ctrl+G] zeigt jede Notiz als Punkt und jeden Link als Linie.
Filtern Sie nach Ordner oder Tag, färben Sie Gruppen und schalten Sie Verbindungen über Eigenschaften ein.
Im Verbindungsmodus verknüpfen Sie zwei Notizen direkt im Graphen.
@ calendar-sync
# Google Kalender und datierte Notizen
Verbinden Sie Google Kalender in den Kalendereinstellungen und wählen Sie, welche Termine und Aufgaben erscheinen.
Öffnen Sie einen Tag, wählen Sie eine Vorlage und prüfen Sie den Zielordner. Daten in der Vorlage richten sich nach diesem Tag.
@ bookmarks
# Eine Seite offline lesen
Fügen Sie einen Link in die Lesezeichen ein und vergeben Sie Tags. Der gespeicherte Text ist, wenn vorhanden, auch offline lesbar.
Schreiben Sie Kommentare und machen Sie aus dem Lesezeichen eine Notiz. Das Original wandert ins Archiv.
@ calendar-templates
# Namen täglicher Notizen und Blättern nach Datum
Wählen Sie den gregorianischen, den persischen oder beide Kalender. Die Vorschau zeigt den Dateinamen, bevor Notizen entstehen.
Klicken Sie auf einen Tag, um seine Notizen zu sehen, auch die an diesem Tag erstellten. Mit einer Vorlage legen Sie eine weitere für diesen Tag an.
@ canvas-export
# Canvas als PNG oder SVG exportieren
Öffnen Sie das Canvas und wählen Sie Exportieren. PNG passt für Nachrichten, SVG für Diagramme, die Sie noch vergrößern.
Öffnen Sie die Datei und prüfen Sie, ob alle Karten und Pfeile zu sehen sind.
@ search-more
# Genaue Suchen
Schreiben Sie file:, path:, tag:, line:(zwei Wörter), section:(zwei Wörter), task-todo: oder [status:done], um den Ort festzulegen. Der Knopf neben dem Suchfeld zeigt alle.
Ein - vor dem Wort schließt es aus, OR zwischen zwei Wörtern findet eines davon, /…/ ist ein regulärer Ausdruck.
In einem Codeblock query bleibt das Suchergebnis in Ihrer Notiz immer aktuell.
@ bases
# Bases: Ihre Notizen als Tabelle
Wählen Sie „{@base-new}“. Jede Zeile ist eine Notiz, jede Spalte eine Eigenschaft, und was Sie in eine Zelle schreiben, steht danach in der Notiz.
Fügen Sie Filter, Sortierung und Formeln hinzu und wechseln Sie zwischen Tabelle, Karten, Liste und Board.
Mit „{@base-insert}“ kommt eine Base in eine Notiz. Bases aus Obsidian öffnen sich hier ebenso.
@ workspaces
# Arbeitsbereiche: das Fensterlayout merken
Ordnen Sie Tabs, Bereiche und Panels für eine Aufgabe an und wählen Sie „{@workspace-save-current}“.
Zurück holen Sie es über „{@workspace-manage}“. Arbeitsbereiche gelangen mit dem Tresor auf Ihre anderen Computer.
@ side-panels
# Panels verschieben und eine Notiz an der Seite behalten
Ziehen Sie das Symbol eines Panels in die andere Seitenleiste oder an eine andere Stelle.
„{@panel-keep-note}“ im Menü eines Tabs hält diese Notiz neben allem, was Sie öffnen.
Die Befehle für verknüpfte Gliederung, Links und Graph öffnen ein Panel, das immer derselben Notiz folgt.
@ trash
# Gelöschte und ausgeblendete Dateien
Gelöschtes wartet in „{@trash-title}“. Sehen Sie es an, legen Sie es zurück oder löschen Sie es endgültig.
Unter Einstellungen › {@stab-files} bestimmen Sie, wohin Gelöschtes kommt und welche Ordner in Suche, Links und Graph fehlen sollen.
@ web-viewer
# Webseiten neben den Notizen
Öffnen Sie eine Seite mit „{@web-open}“ und behalten Sie sie neben Ihrer Notiz. Die Leseansicht zeigt nur den Artikel.
„{@web-save-note}“ legt den Text im Tresor ab. Eine Einstellung öffnet auch Links aus Notizen hier.
! Der Webbetrachter gehört zur Desktop-App.
@ flashcards
# Karteikarten und Wiederholung mit Abstand
Schreiben Sie Karten in jede Notiz: Frage :: Antwort, Begriff ::: Definition (beide Richtungen), {{c1::verdeckter Text}} für Lücken oder eine Frage, eine Zeile ?? und darunter die Antwort.
Stapel folgen Ihren Ordnern: Ein Ordner enthält seine Unterordner, öffnen Sie ihn mit {ChevronRight}. Auch Tags bilden Stapel.
Lernen {Play} zeigt, was fällig ist; bewerten Sie jede Karte, und NoSidian plant die nächste Wiederholung. Im Menü ⋯ gibt es Pauken, umgekehrt und Quiz.
Suchen und markieren {Highlighter} macht aus ==markierten== Wörtern Karten. Welche Ordner Karten liefern, wählen Sie im Tab Einstellungen.
@ selection-cards
# Karteikarte aus einer Auswahl
Markieren Sie ein Wort oder einen Satz und drücken Sie [Ctrl+Shift+L]. Prüfen Sie Vorderseite, Übersetzung und Beispiel vor dem Speichern.
In den Editor-Einstellungen wählen Sie Übersetzungsdienst und Zielsprache oder schalten die automatische Übersetzung aus.
@ scheduling
# Wiederholungspläne, FSRS und Obsidian SR
Wählen Sie bei den Karteikarten einen Zeitplan. Bei FSRS legen Sie die gewünschte Erinnerungsquote fest und prüfen die Tagesgrenzen.
Für ganze Notizen gibt es ein Wiederholungs-Tag. Lesen Sie die fällige Notiz und bewerten Sie, wie gut Sie sich erinnern.
Bei Obsidian Spaced Repetition prüfen Sie übernommene Tags und Verlauf und wählen, ob der Plan in den Notizen gespeichert wird.
@ srs-port
# Anki, CSV und Lernverlauf importieren
Wählen Sie bei den Karteikarten Importieren und ein Anki-Paket oder eine CSV-Datei. Prüfen Sie den Zielstapel, bevor Sie lernen.
Bei Obsidian SR prüfen Sie Tags und Lückenmuster. Um den alten Plan zu behalten, sehen Sie den Verlauf an und wählen den passenden Algorithmus.
@ decks
# Stapel wählen, früher lernen, Karte überspringen
Filtern Sie nach Tag, ordnen Sie Ihre Stapel und heften Sie die wichtigsten an.
Vor dem Termin üben Sie Karten, die heute noch nicht dran waren. Mit [S] überspringen Sie eine Karte vorerst.
@ language
# Sprachtraining
Fügen Sie einen YouTube-Link ein und laden Sie Untertitel als SRT oder VTT.
Markieren Sie einen Ausdruck und speichern Sie ihn oder machen Sie eine Karte daraus.
Mit + kommt ein Satz in die Warteschlange, dann starten Sie die Übung.
@ practice-setup
# Sprachtraining einrichten
Wählen Sie unter Funktionen Sprachtraining, um Player und Karteikarten einzuschalten. Auf der Startseite legen Sie mit der Sprachvorlage einen Bereich an.
In den Einstellungen des Trainings wählen Sie die gehörte Sprache und die der Übersetzung. Für einzelne Videos lässt sich das ändern.
Bestimmen Sie je Sprache einen Vokabelordner und ein Karten-Tag. Sehen Sie in die Kürzelliste, bevor Sie eine Taste vergeben.
@ shadowing
# Hören, nachsprechen und Untertitel anpassen
Ein Satz spielt ab, wenn Sie auf seine Zeit klicken. Stellen Sie Tempo und Wiederholungen ein und üben Sie die Aussprache in der Pause danach.
Kommen alle Zeilen zu früh oder zu spät, ändern Sie den Versatz. Einzelne Zeilen können Sie übersetzen, teilen oder mit der nächsten verbinden.
Ohne Untertitel legen Sie Anfang und Ende selbst fest und schreiben den Satz dazu.
@ listening
# Vokabelnotizen und Hörkarten
Suchen Sie unter Ausdrücke ein Wort oder seine Bedeutung. Ein Klick auf die Zeit spielt die Stelle ab.
Ergänzen Sie ein eigenes Beispiel, verknüpfen Sie eine Vokabelnotiz oder legen Sie eine an. Mit Karteikarten entstehen Hörkarten.
Filtern Sie die Warteschlange nach Sprache oder Termin. Markieren Sie einen Satz als verstanden oder planen Sie ihn neu ein.
@ hub-language
# Startseite für das Sprachenlernen
Legen Sie auf der Startseite einen Bereich an und wählen Sie Sprachtraining. Die erste Verknüpfung führt zu den Videos, die Tagesnotiz dient als Lerntagebuch.
Notieren Sie ein neues Beispiel und wiederholen Sie fällige Karten. In einen vorhandenen Bereich fügen Sie die Verknüpfung über die Bearbeitung ein.
@ language-more
# Finden, schreiben und zählen, was Sie lernen
Das Feld oben durchsucht Ihre Videos, das darin Gesagte und Ihre Ausdrücke. Auch YouTube können Sie von dort durchsuchen.
Bei „{@lp-dictation}“ hören Sie einen Satz, schreiben ihn und sehen, was fehlte. „{@lp-words}“ zeigt die häufigsten Wörter eines Videos, damit Sie diese zuerst lernen.
Legen Sie fest, wie viele Minuten Sie täglich üben möchten; die Leiste zeigt Minuten und Ausdrücke von heute.
@ dashboard
# Startseite und Widgets
[Ctrl+Shift+H] öffnet die Startseite: Aufgaben, Kalender, Gewohnheiten, Stimmung, Karteikarten, Sync und mehr auf einen Blick.
In der Widget-Auswahl {Plus} suchen, sortieren und ergänzen Sie Widgets; ziehen ordnet sie neu.
@ projects
# Projekte
Öffnen Sie einen beliebigen Ordner als Projekt {FolderKanban}: Die Aufgaben seiner Notizen werden Board, Zeitleiste und Liste.
Geben Sie Aufgaben Datum, Priorität und Abhängigkeiten; ein Graph zeigt, was worauf wartet.
@ people
# Personen und Telefonkontakte
Führen Sie für jede Person eine Notiz mit Foto, Kontaktdaten, Profilen, Eigenschaften und Beziehungen.
Unter Android gleichen Sie Personen mit den Kontakten {Contact} ab: Alles kommt mit, auch das Foto, und nichts von Ihnen wird ersetzt. Ein Balken zeigt den Fortschritt.
@ media
# Bücher, Filme und Lesezeichen
Das Regal {Film} verwaltet Bücher, Filme und Serien mit Cover, Fortschritt und Bewertung als Notizen.
Lesezeichen {Bookmark} heben Webseiten für später auf, mit Vorschau und dem Text in der Notiz.
@ shelf-plan
# Noch einmal sehen und was als Nächstes kommt
Jedes Buch, jeder Film und jede Serie steht nur einmal im Regal. Fügen Sie etwas Vorhandenes hinzu, zeigt NoSidian es Ihnen, statt es doppelt anzulegen.
Öffnen Sie einen Titel und tragen Sie jedes Lesen oder Ansehen mit Datum und Notiz ein. Markieren Sie, was Sie wiederholen möchten; es erscheint unter „{@media-again}“.
Unter „{@media-next}“ ordnen Sie Titel, wie Sie möchten. Muss einer vor einem anderen kommen, bleibt er davor.
@ personal-site
# Eine eigene Website bauen
Wählen Sie Seiten und Notizen, richten Sie die Navigation ein und suchen Sie ein Design aus.
Prüfen Sie die Vorschau für Computer und Handy und die enthaltenen Seiten, bevor Sie veröffentlichen.
@ site-publish
# Auf GitHub Pages veröffentlichen
Prüfen Sie im Website-Editor den ausgeschlossenen Ordner und die Vorschau in Handybreite.
Wählen Sie das GitHub-Repository und lesen Sie die Prüfungen. Verfolgen Sie den Status und öffnen Sie die Adresse, sobald sie bereit ist.
@ site-password
# Ein Passwort für die Website
Öffnen Sie im Website-Editor Veröffentlichen und schalten Sie „{@site-lock}“ ein. Seiten, Bilder und Dateien werden auf Ihrem Gerät verschlüsselt, bevor sie hochgehen.
Geben Sie Ihren Lesern das Passwort. Jeder Browser fragt einmal danach. Seitenadressen und der Name der Website bleiben sichtbar.
@ focus
# Fokus, Atmosphäre und Wohlbefinden
Der Zen-Modus [Ctrl+Shift+Z] öffnet eine ruhige Seite mit Fokus-Timer; die Länge wählen Sie.
Atmosphäre {CloudSun} bringt Regen, Schnee und ruhige Musik. Meditation {Flower2}, Stimmung {SmilePlus} und Gewohnheiten {ListChecks} helfen Ihnen, auf sich zu achten.
Der Begleiter {PawPrint} leistet Gesellschaft und reagiert auf Ihr Tun; ausschalten können Sie ihn unter Einstellungen › {@stab-companion}.
@ habits
# Eine Gewohnheit verfolgen
Fügen Sie eine Gewohnheit hinzu, wählen Sie die Tage und tragen Sie das heutige Ergebnis ein.
In der Statistik vergleichen Sie Ihre Serie mit früheren Wochen.
@ mood
# Die Stimmung festhalten
Wählen Sie, wie es Ihnen heute geht, und schreiben Sie einen Satz zum Tag.
Sehen Sie frühere Einträge an und vergleichen Sie die Tage.
@ meditation
# Atemübungen und Meditation
Wählen Sie eine Atemübung oder einen stillen Timer und die Dauer.
Starten Sie und folgen Sie den Atemhinweisen, oder lassen Sie den Timer einfach laufen.
@ music
# Klänge mischen, offline hören, Schlaf-Timer
Öffnen Sie den Mischer und wählen Sie einen Hintergrund. Ergänzen Sie Regen oder Blättern, stellen Sie die Lautstärken ein und speichern Sie Ihren Mix.
Wählen Sie ein Offline-Stück zum Lesen und stellen Sie den Schlaf-Timer. Eigene Lieder reisen mit einem synchronisierten Tresor mit.
@ sync
# Geräte synchronisieren
Verbinden Sie unter Einstellungen › {@stab-sync} Google Drive, WebDAV (Nextcloud und andere) oder GitHub und wählen Sie den Tresorordner.
Nach Änderungen läuft alles von selbst. Ein Balken zeigt jede Datei; {X} hält nach der aktuellen an, der Rest folgt beim nächsten Mal.
Wurde eine Notiz auf zwei Geräten geändert, trägt sie in der Dateiliste das Zeichen {GitMerge}. Klicken Sie darauf, um eine Fassung zu behalten, einzeln auszuwählen oder alle nacheinander zu behalten.
@ web
# Die Webversion
Öffnen Sie rezanoel.ir/nosidian/app in einem Browser und arbeiten Sie an Tresoren aus Google Drive oder GitHub.
Installieren Sie sie über das Browsermenü als App; eine Kopie bleibt zum Offline-Lesen.
@ history
# Versionsverlauf und Updates
Das Panel Verlauf {History} rechts bewahrt frühere Fassungen; öffnen Sie eine, um zu vergleichen oder sie zurückzuholen.
NoSidian sucht nach Updates und bietet an, sie zu laden und zu installieren (Einstellungen › {@stab-you}).
@ conflicts
# Sync-Konflikte lösen
Öffnen Sie einen Konflikt und vergleichen Sie die lokale mit der entfernten Fassung. Übernehmen Sie, was Sie brauchen.
Lesen Sie das Ergebnis vor dem Speichern, synchronisieren Sie erneut und prüfen Sie, ob der Konflikt weg ist.
@ note-backup
# Tresor sichern und Notiz wiederherstellen
Mit dem Export des Tresors erstellen Sie eine Sicherung. Im Verlauf einer Notiz speichern Sie einen Stand oder vergleichen Fassungen.
Hat ein Sync Dateien entfernt, holen Sie sie in den Sync-Einstellungen mit der Wiederherstellung des letzten Laufs zurück.
@ encryption
# Verschlüsseln, was in der Cloud liegt
Öffnen Sie unter Einstellungen › {@stab-sync} „{@sync-seal}“ und wählen Sie ein Passwort. Namen und Inhalte werden verschlüsselt, bevor sie Ihr Gerät verlassen.
Geben Sie dasselbe Passwort auf Ihren anderen Geräten ein. Aktualisieren Sie NoSidian vorher auf allen.
! Schreiben Sie das Passwort sicher auf. Niemand kann es wiederherstellen.
@ shared-vault
# Einen Tresor mit anderen teilen
Mit GitHub-Sync öffnen Sie „{@sync-share}“ und laden Leute über ihren GitHub-Namen ein. Sie nehmen an und wählen den Tresor in ihrer App.
Mit WebDAV teilen Sie den Ordner NoSidian auf Ihrem Server. Google Drive funktioniert nur für ein Konto.
@ appearance
# Themes, Notizstile und Layout
Wählen Sie ein Theme und eine Akzentfarbe. Weihnachten und Matrix bringen eigene Symbole und Details mit.
Der Notizstil stimmt Schriften, Überschriften, Listen und Zitate aufeinander ab.
Die Dichte macht Zeilen und Knöpfe enger oder luftiger. Fokus-Layouts bestimmen, welche Fensterteile sichtbar sind; jeder Teil lässt sich einzeln ändern.
Für das leichteste Aussehen schalten Sie den bewegten Hintergrund aus.
@ features
# Funktionen ein- und ausschalten
Wählen Sie eine Stufe oder Sprachtraining, um Videos, Karteikarten und Startseite zusammen einzuschalten.
Darunter schalten Sie jede Funktion einzeln; die Auswahl wird dann zu Eigene. Suchen, filtern und gruppieren Sie die Liste.
@ access
# Sprachen und Barrierefreiheit
NoSidian spricht 14 Sprachen; bei Sprachen von rechts nach links spiegelt sich das ganze Fenster.
Vorlesemodus, weniger Bewegung, gesprochene Hinweise und größerer Text sind unter Einstellungen › {@stab-access}.
@ vault-settings
# Eigene Einstellungen je Tresor
Schalten Sie Einstellungen je Tresor ein. Wählen Sie einen Tresor zum Kopieren und dann Aussehen, Schreiben oder Funktionen.
Die gewählten Gruppen ersetzen die des aktuellen Tresors. Sprache und Barrierefreiheit gelten überall.
@ academia
# Dark Academia, Fotos und Systemthemes
Wählen Sie im Aussehen Dark Academia mit Tag, Nacht oder Systemeinstellung und als Bild Bibliothek, Studierzimmer, Astrolabium oder ein eigenes Foto.
Stellen Sie Papierstruktur und Kerzenlicht ein und prüfen Sie eine Notiz und den Startbildschirm. Auch Weihnachten folgt dem System.
@ bars
# Eigene Knöpfe und Gesten
Unter Einstellungen › {@stab-bars} wählen Sie die Knöpfe über einer Notiz und ihre Reihenfolge. Entfernen Sie, was Sie nie brauchen.
Fürs Handy bestimmen Sie die untere Leiste und was beim Wischen vom Rand oder beim Herunterziehen der Seite geschieht.
Ziehen Sie die Symbole der seitlichen Werkzeugleiste in Ihre Reihenfolge; auch Plugin-Knöpfe lassen sich dort einordnen.
@ simple-mode
# Nur, was Obsidian hat
Schalten Sie „{@simple-mode}“ unter Einstellungen › {@stab-obsidian} ein. Karteikarten, Regal, Gewohnheiten, Fokus und Begleiter treten zurück.
Gelöscht wird nichts. Schalten Sie es aus, und alles ist wie zuvor.
@ ob-plugins
# Obsidian-Plugins
Unter Einstellungen › {@stab-community} stöbern Sie, installieren ein Plugin und schalten es ein. Auch die in Ihrem Tresor sind aufgeführt.
Seine Befehle stehen in der Befehlspalette, sein Knopf in der Werkzeugleiste, seine Optionen auf derselben Seite.
Plugins, die Programme auf dem Computer brauchen, etwa Git, laufen nicht. Plugins lesen und ändern Ihre Notizen, installieren Sie also nur vertrauenswürdige.
@ ob-themes
# Obsidian-Themes
Wählen Sie „{@ob-browse-themes}“ und eines davon. Es gestaltet die ganze App wie in Obsidian, deshalb ruhen die Themes von NoSidian, bis Sie es ausschalten.
Themes aus .obsidian/themes stehen ebenfalls in der Liste. Hat ein Theme Optionen, erscheinen sie darunter.
@ ob-snippets
# CSS-Snippets
Snippets aus .obsidian/snippets funktionieren unverändert: farbige Ordner, Banner, eigene Callouts und mehr. Schalten Sie jedes unter Einstellungen › {@stab-obsidian} ein.
Eine Notiz kann eigen aussehen: Geben Sie ihr die Eigenschaft cssclasses und nutzen Sie die Klasse in einem Snippet.
@ ob-links
# Links, die NoSidian öffnen
„{@copy-app-link}“ liefert eine Adresse, die eine Notiz aus jedem anderen Programm öffnet.
NoSidian kann auch auf obsidian://-Links reagieren, damit vorhandene Kurzbefehle weiter funktionieren. Schalten Sie das unter Einstellungen › {@stab-obsidian} ein.
@ ai
# Einen KI-Assistenten verbinden
Unter Einstellungen › {@stab-ai} erlauben Sie Assistenten wie Claude, Ihren Tresor über MCP zu lesen und zu ändern; jede Änderung bestätigen Sie.
@ dev
# Terminal, Plugins und Tastenkürzel
Das Terminal öffnet sich mit [Ctrl+\`]. Eigene Plugins schreiben Sie unter Einstellungen › {@stab-advanced} und legen sie in die Werkzeugleiste.
Jedes Tastenkürzel ändern Sie unter Einstellungen › {@stab-hotkeys}.
@ phone
# Auf dem Handy
Die untere Leiste enthält die Knöpfe Ihrer Wahl, Mehr führt zum Rest; langes Drücken öffnet überall das Menü eines Eintrags.
Die Zurück-Taste schließt erst Menüs und Panels und geht dann zurück.
Teilen Sie eine Seite oder einen Text aus anderen Apps mit NoSidian, um sie zu speichern.
@ connections
# MCP-Zugang und neues Token
Öffnen Sie in den Desktop-Einstellungen die MCP-Verbindung, wählen Sie Nur lesen und kopieren Sie die Konfiguration in Ihr Programm.
Testen Sie mit der Frage nach einem Notiztitel. Ein neues Token trennt alle Programme; aktualisieren Sie nur die, die Sie noch nutzen.
@ import-apps
# Notizen aus einer anderen App holen
Wählen Sie „{@import-apps}“ und dann Notion, Evernote, OneNote, Google Keep, Apple Notes, Roam, Logseq, eine CSV-Tabelle oder einfache Seiten.
Die Seite erklärt den Export aus der jeweiligen App. Wählen Sie die Datei; alles kommt in einen neuen Ordner, samt Bildern und Links, wenn der Export sie enthält.
@ clipper
# Seiten aus dem Browser speichern
Wählen Sie unter Einstellungen › {@stab-files} „{@clip-save}“, entpacken Sie die Datei und laden Sie sie auf der Erweiterungsseite Ihres Browsers.
Mit dem Knopf speichern Sie eine Seite, eine Auswahl oder Ihre Markierungen als Notiz.
@ cli
# Den Tresor im Terminal nutzen
Schalten Sie unter Einstellungen › {@stab-advanced} „{@cli-title}“ ein und fügen Sie das Programm dem Terminal hinzu. Probieren Sie dann nosidian-cli help.
Solange die App offen ist, lesen, suchen, erstellen und ändern Skripte Ihre Notizen. Die Befehle sind dieselben wie in Obsidian.
@ devices
# Auf jedem Ihrer Geräte
NoSidian läuft unter Windows, Linux und Android sowie im Browser. Die Notizen sind überall gleich.
Terminal, Befehlszeile und Webbetrachter brauchen einen Computer. Handys haben dafür Widgets, Teilen und Schnellnotizen.
Auf iPhone und iPad öffnen Sie die Webversion und legen sie auf den Home-Bildschirm.
`;export{e as default};
