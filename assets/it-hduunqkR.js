const e=`@ vaults
# Vault: dove vivono le tue note
Un vault è una cartella di note Markdown. Creane uno o apri una cartella esistente (va bene anche un vault di Obsidian) dalla prima schermata.
Cambia vault dal suo nome, in basso nella barra laterale sinistra {Library}. Ogni vault ha le sue schede, la sua disposizione e le sue impostazioni.
Le note sono semplici file .md e restano tue: aprile con qualsiasi editor o fanne una copia come per ogni cartella.
! Prova il vault di esempio per scoprire tutto senza toccare le tue note.
@ layout
# Orientarsi nella finestra
Nella barra del titolo ci sono quattro pulsanti: File {FolderOpen}, Recenti {Clock}, Cerca {Search} e Preferiti {Star}. Un clic apre la sezione nella barra laterale sinistra, un altro la chiude.
Fai clic destro su questi pulsanti per nasconderne uno o spostarlo.
La barra degli strumenti sul lato raccoglie i tuoi strumenti (pannello, grafo, schede, calendario e altro). Trascinali per ordinarli, clic destro per scegliere quali mostrare.
Sopra la barra c’è una linguetta {ChevronsUp} (appare passando il mouse). Nasconde del tutto la barra e la fa tornare.
{PanelLeft} e {PanelRight} aprono e chiudono le barre laterali; trascina i bordi per cambiare larghezza.
@ notes
# Creare e ordinare le note
In cima a File trovi: nuova nota {FilePlus}, nuova cartella {FolderPlus}, ordine {ArrowUpDown}, cosa mostra ogni riga {SlidersHorizontal}, mostra la nota aperta {Crosshair} e chiudi tutte le cartelle {ChevronsDownUp}.
Oppure premi [Ctrl+N] per una nota e [Ctrl+Shift+N] per una cartella.
Trascina le note sulle cartelle per spostarle. Con il clic destro rinomini, duplichi, metti tra i preferiti, cambi icona e colore o elimini.
Rilascia file dal computer su una cartella per copiarli nel vault.
@ editor
# Scrivere con l’anteprima dal vivo
Con l’anteprima dal vivo la nota appare come la pagina finita: titoli grandi, grassetto, link ed elenchi puntati.
Fai clic su una riga per modificarla: solo quella mostra il suo Markdown (per esempio ## prima di un titolo). Passa a un’altra e torna all’aspetto finito.
Cambia vista dalla barra del titolo: editor [Ctrl+Alt+1], divisa [Ctrl+Alt+2] (editor e lettura affiancati) o lettura [Ctrl+Alt+3].
La barra di formattazione aggiunge grassetto, titoli, elenchi, tabelle, formule e riquadri. Scrivi / all’inizio di una parola per l’elenco rapido dei blocchi.
Se preferisci il Markdown puro ovunque, spegni l’anteprima dal vivo in Impostazioni › {@stab-editor}.
@ write-keys
# Scorciatoie per scrivere
Le più comuni sono come in Obsidian: [Ctrl+B] grassetto, [Ctrl+I] corsivo, [Ctrl+K] link, [Ctrl+L] casella (di nuovo per spuntarla), [Ctrl+/] commento.
Le altre usano tasti liberi e sono elencate sotto. Funzionano solo mentre scrivi in una nota.
Dopo un elenco, una casella, un titolo o un riquadro il cursore è già al posto giusto per scrivere.
Cambiale in Impostazioni › {@stab-hotkeys}, nella parte Scrittura.
@ tables-callouts
# Tabelle, riquadri ed evidenziazione a colori
Aggiungi una tabella con {Table} o [Alt+T] e scegli la misura sulla griglia. Tab passa alla cella successiva, Invio alla riga sotto. Clic destro per righe, colonne e allineamento.
I riquadri {MessageSquareQuote} mostrano un’icona e il loro tipo, o un titolo tuo scritto dopo il tipo: > [!todo] Entro venerdì.
Evidenzia con {Highlighter} o [Alt+H]. La freccetta sceglie il colore, che resta finché non ne scegli un altro. [Alt+Shift+H] passa al colore seguente.
@ navigate
# Tornare indietro, cambiare scheda, larghezza del testo
Le frecce all’inizio della nota vanno avanti e indietro come in un browser. I tasti laterali del mouse fanno lo stesso.
Gira la rotella sulle schede per scorrerle. Ferma il mouse su una scheda per vedere la sua nota.
La larghezza leggibile tiene il testo in una colonna centrale; spegnila dal menu {Ellipsis} della nota o regola la colonna in Impostazioni › {@stab-editor}.
@ links
# Collegare le note
Scrivi [[ e scegli una nota. Scrivi @ per collegare una persona.
Trascina una nota dall’elenco nel testo: viene collegata come [[Nome]] in quella riga. Trascina un’immagine o un PDF per inserirlo.
Fai clic su un link per aprire la nota, passaci sopra per l’anteprima. Il pannello Link {Link} a destra mostra cosa porta qui e dove porta questa nota.
Rinomina una nota e tutti i suoi link si aggiornano.
@ heading-folds
# Chiudere le sezioni per titolo
Attiva la chiusura per titoli nell’editor. Scrivi # o ### con uno spazio e un titolo, poi il testo sotto.
La freccia accanto al titolo nasconde tutto fino al prossimo titolo di pari livello o superiore. Premila di nuovo per riaprire.
Nella lettura i sottotitoli chiusi restano chiusi quando riapri quello principale.
@ templates
# Modelli e regole per cartella
Crea un modello nelle Impostazioni e scegli la cartella di destinazione e lo schema del nome.
Aggiungi una data o una domanda. Quando lo inserisci in una nota, rispondi alle domande.
Assegna un modello a una cartella perché ogni nuova nota abbia la stessa struttura.
@ pdf
# Evidenziare un PDF e citarlo
Apri un PDF del vault e scegli l’evidenziatore. Trascina sul testo o lascia una nota sulla pagina.
L’elenco delle annotazioni riporta al passaggio. Con la citazione l’estratto va in una nota.
@ templater
# Date dinamiche e script Templater
Metti {{date+7}} in un piano settimanale e inserisci il modello: compare la data della settimana dopo. Una domanda fa scegliere un’etichetta.
Per un modello Templater esistente prova espressioni come <% tp.file.title %> in una nota di prova. Gli script iniziano con <%* e finiscono con %>.
@ attachments
# Vedere tutti i file e allineare le immagini
Attiva Mostra tutti i file per vedere immagini, musica e CSS accanto alle note.
Metti il cursore su un’immagine e scegli sinistra, centro o destra nella barra. Controlla in modalità lettura.
@ settings-map
# Dove si trova un’impostazione
Apri le impostazioni con {Settings} o [Ctrl+,] e scrivi una parola nella ricerca. Ogni opzione si trova per quello che fa.
Ogni pagina a sinistra tratta un argomento. Nelle pagine lunghe i pulsanti in alto portano alle varie parti.
«{@stab-bars}» contiene pulsanti, barra in basso e gesti. «{@stab-obsidian}» contiene tutto per chi arriva da Obsidian.
@ use-obsidian
# Arrivare da Obsidian
Apri il tuo vault di Obsidian così com’è. NoSidian legge soltanto la cartella .obsidian, quindi puoi usare entrambe le app sulle stesse note.
Alla prima apertura scegli cosa portare: impostazioni, scorciatoie, segnalibri, tipi di proprietà, snippet e colori del grafo. In seguito è in Impostazioni › {@stab-obsidian}.
Attiva i tuoi plugin e il tuo tema. Se non vuoi altro, scegli «{@simple-mode}».
@ use-student
# Per la scuola e l’università
Una cartella per materia e una nota per lezione. Registra la lezione nella nota e aggiungi le foto della lavagna.
Scrivi i punti da ricordare come domanda :: risposta. Diventano schede e NoSidian ti dice ogni giorno quali ripassare.
Metti gli esami nel calendario, studia con il timer {Timer} e cita i PDF direttamente nelle note.
@ use-writer
# Per chi scrive
Una nota per capitolo o scena, con link alle note di personaggi e luoghi.
Scrivi a tutto schermo [Ctrl+Shift+Z]. La struttura mostra l’ordine del testo e la cronologia {History} recupera una bozza precedente.
Dai a ogni capitolo una proprietà di stato e guarda tutto il libro come tabella in una base. Alla fine esporta in PDF o HTML.
@ use-research
# Per la ricerca
Salva pagine con l’estensione del browser o come segnalibri {Bookmark} ed evidenzia i PDF; ogni citazione tiene il link alla sua pagina.
Un’idea per nota, unite da [[link]]. Il grafo {Network} mostra quali stanno insieme.
Elenca le fonti in una base con autore, anno e stato e cerca in tutto insieme.
@ use-projects
# Per il lavoro e i progetti
Apri una cartella come progetto {FolderKanban}. Le attività delle sue note compaiono su una bacheca, una linea del tempo e un elenco.
Scrivi i verbali da un modello e collega i presenti con @.
Salva uno spazio di lavoro per ogni tipo di attività: si apriranno insieme le schede e i pannelli giusti.
@ use-languages
# Per imparare una lingua
Guarda un video di YouTube in Pratica linguistica, salva le frasi che ti piacciono e allenati ascoltando, parlando e con il dettato.
Ogni frase salvata può diventare una scheda con il suo spezzone. Ripassa ogni giorno quelle in scadenza.
Fissa un obiettivo quotidiano e tieni la pratica sul pannello per vedere i progressi.
@ use-journal
# Per il diario e la vita di ogni giorno
Apri la nota di oggi con [Alt+D] o dal calendario e lascia che un modello faccia le stesse domande ogni sera.
Segna abitudini {ListChecks} e umore {SmilePlus} e guarda le statistiche dopo qualche settimana.
Sul telefono una nota rapida o vocale entra nella nota di oggi senza aprire altro.
@ use-reader
# Per chi ama libri e film
Aggiungi libri, film e serie allo scaffale {Film} con copertina, persone, voto e parere.
Metti in ordine i prossimi e indica cosa va letto o visto prima.
Ogni titolo è anche una nota: collegalo a chi te l’ha consigliato e citalo ovunque.
@ use-knowledge
# Per un secondo cervello
Scegli un sistema in Impostazioni › {@stab-organize}: cartelle PARA per progetti e aree, o numeri Zettelkasten per singole idee.
Cattura i pensieri con una nota rapida e riordinali una volta a settimana. Unisci i doppioni e dividi le note troppo lunghe.
Le note con un’etichetta di ripasso tornano al momento giusto, così le buone idee non spariscono.
@ use-team
# Per una famiglia o un gruppo
Metti un vault in un repository GitHub o in una cartella WebDAV condivisa e invita gli altri. Ognuno lavora nella propria app.
Se due persone cambiano la stessa nota, restano entrambe le versioni finché qualcuno sceglie.
Liste, ricette, viaggi e documenti di casa stanno bene in un vault condiviso.
@ use-site
# Per un blog o un portfolio
Scegli le note da mostrare e un design, poi pubblica su GitHub Pages o sul tuo spazio.
I link tra note pubblicate funzionano e le note private restano fuori.
Se il sito è solo per alcune persone, metti una password.
@ panes
# Schede, riquadri divisi e finestre
[Ctrl+clic] apre un link in una nuova scheda. Da [Ctrl+1] a [Ctrl+8] scegli una scheda, [Ctrl+9] va all’ultima.
Dividi la pagina con [Ctrl+\\] o trascina una scheda verso un bordo. Ogni riquadro ha le sue schede; impilate, stanno affiancate come fogli.
Con il clic destro apri una scheda in una finestra propria o la fissi.
@ editor-extras
# Più cursori, ortografia e tasti Vim
[Alt+clic] aggiunge un cursore per scrivere in più punti insieme.
Scegli le lingue del correttore nelle impostazioni dell’editor. Clic destro su una parola segnata per i suggerimenti o per aggiungerla alle tue.
Chi conosce Vim può attivare lì anche i suoi tasti.
@ composer
# Unire e dividere note
Con «{@composer-merge}», nella palette dei comandi, due note diventano una. I link alla vecchia si aggiornano e lei va nel cestino.
Seleziona del testo e usa «{@composer-extract}», o fallo con una sezione intera. Al suo posto resta un link.
Nelle impostazioni scegli cosa resta e un modello per il testo spostato.
@ recorder
# Registrare audio in una nota
Scegli «{@recorder-start}» dal menu del tasto destro o dalla palette. In basso puoi mettere in pausa, fermare o scartare.
Alla fine il file è salvato nel vault e un lettore appare in fondo alla nota.
@ quick-note
# Note rapide, note vocali e condivisione
[Ctrl+Alt+Q] apre un piccolo riquadro ovunque nell’app. Scrivi, scegli dove va e riprendi.
Su Android tieni premuta l’icona dell’app oppure aggiungi il riquadro alle impostazioni rapide del telefono.
Condividi testo, link, immagini o file da un’altra app con NoSidian e scegli la nota che li riceve.
@ export-notes
# Stampa, PDF e altre esportazioni
Clic destro su una nota: «{@export-print}», Markdown o HTML. Il PDF è come la vista di lettura.
La palette può anche salvare tutto il vault come un’app HTML che si apre in ogni browser senza NoSidian.
@ search
# Ricerca, etichette e apertura rapida
Apri Cerca {Search} o premi [Ctrl+Shift+F]. Usa tag:work, path:Projects, title:plan, "parole esatte" e -parola per escludere.
Passa il pannello a Etichette {Tags} per sfogliare ogni #etichetta e le sue note.
[Ctrl+O] salta a una nota per nome e [Ctrl+P] apre la palette con tutte le azioni.
@ daily
# Note giornaliere e calendario
Il calendario {Calendar} è nella barra degli strumenti. Fai clic su un giorno per aprire o creare la sua nota; i giorni con note sono segnati.
{CalendarDays} apre la nota di oggi. Scegli cartella, formato del nome (anche calendario persiano) e modello in Impostazioni › {@stab-daily}.
Attiva le attività del giorno per aggiungerle quando si apre la nota.
@ properties
# Proprietà
Stanno sopra il testo: etichette, date, stato, link e quello che aggiungi con {Plus} Aggiungi proprietà.
Sono salvate come YAML all’inizio del file, così altre app possono leggerle.
Il grafo può unire note con lo stesso valore, come lo stesso autore.
@ boards
# Mappe mentali, bacheche, canvas e diapositive
Ogni nota si vede come mappa mentale {Workflow} (da titoli ed elenchi) o bacheca Kanban {Columns3} (dagli elenchi). I cambiamenti tornano nella nota.
Crea un canvas {Shapes} per schede e frecce, o una lavagna per disegnare a mano.
[Ctrl+Shift+S] presenta la nota come diapositive; ogni --- ne inizia una nuova.
@ graph
# Il grafo della conoscenza
[Ctrl+G] mostra ogni nota come un punto e ogni link come una linea.
Filtra per cartella o etichetta, colora i gruppi e attiva i link per proprietà.
Con la modalità link unisci due note direttamente sul grafo.
@ calendar-sync
# Google Calendar e note con data
Collega Google Calendar nelle impostazioni del calendario e scegli quali eventi e attività vedere.
Apri un giorno, scegli un modello e controlla la cartella. Le date del modello seguono quel giorno.
@ bookmarks
# Salvare una pagina da leggere offline
Incolla un link nei Segnalibri e aggiungi etichette. Se il testo è stato salvato, si legge offline.
Aggiungi i tuoi commenti e trasforma il segnalibro in nota. L’originale va in archivio.
@ calendar-templates
# Nomi delle note giornaliere e ricerca per data
Scegli calendario gregoriano, persiano o entrambi. L’anteprima mostra il nome prima di creare le note.
Scegli un giorno per vederne le note, anche quelle create in quella data. Con un modello ne crei un’altra per quel giorno.
@ canvas-export
# Esportare un canvas in PNG o SVG
Apri il canvas e scegli Esporta. PNG va bene per i messaggi, SVG per i diagrammi da ingrandire.
Apri il file e controlla che schede e frecce ci siano tutte.
@ search-more
# Ricerche precise
Scrivi file:, path:, tag:, line:(due parole), section:(due parole), task-todo: o [status:done] per dire dove cercare. Il pulsante accanto alla ricerca li elenca tutti.
Un - prima di una parola la esclude, OR tra due trova l’una o l’altra, /…/ è un’espressione regolare.
Metti una ricerca in un blocco di codice query e i risultati restano aggiornati nella nota.
@ bases
# Basi: le note in una tabella
Usa «{@base-new}». Ogni riga è una nota, ogni colonna una proprietà, e ciò che scrivi in una cella si salva in quella nota.
Aggiungi filtri, ordine e formule, e passa da tabella a schede, elenco o bacheca.
Inserisci una base in una nota con «{@base-insert}». Anche quelle fatte in Obsidian si aprono qui.
@ workspaces
# Spazi di lavoro: salvare la disposizione
Sistema schede e pannelli per un’attività e usa «{@workspace-save-current}».
Riprendila da «{@workspace-manage}». Gli spazi seguono il vault sugli altri computer.
@ side-panels
# Spostare i pannelli e tenere una nota a lato
Trascina l’icona di un pannello nell’altra barra laterale o in un altro punto della riga.
«{@panel-keep-note}», nel menu di una scheda, tiene quella nota accanto a ciò che apri.
I comandi per struttura, link e grafo collegati aprono un pannello che segue sempre la stessa nota.
@ trash
# File eliminati e nascosti
I file eliminati aspettano in «{@trash-title}». Guardali, rimettili a posto o cancellali per sempre.
In Impostazioni › {@stab-files} scegli dove vanno gli eliminati e quali cartelle restano fuori da ricerca, link e grafo.
@ web-viewer
# Pagine web accanto alle note
Apri una pagina con «{@web-open}» e tienila vicino alla nota. La vista di lettura lascia solo l’articolo.
«{@web-save-note}» salva il testo nel vault. Un’impostazione apre qui anche i link delle note.
! Il visualizzatore web fa parte dell’app desktop.
@ flashcards
# Schede e ripasso a intervalli
Scrivi schede in ogni nota: domanda :: risposta, termine ::: definizione (nei due sensi), {{c1::testo nascosto}} per i vuoti, o una domanda, una riga ?? e sotto la risposta.
I mazzi seguono le cartelle: una cartella contiene le sue; aprila con {ChevronRight}. Anche le etichette formano mazzi.
Studia {Play} mostra ciò che è in scadenza; valuta ogni scheda e NoSidian pianifica la prossima volta. Il menu ⋯ ha ripasso intenso, inverso e quiz.
Trova e segna {Highlighter} trasforma in schede le parole ==evidenziate==. Nella scheda Impostazioni scegli quali cartelle danno schede.
@ selection-cards
# Una scheda da una selezione
Seleziona una parola o una frase e premi [Ctrl+Shift+L]. Controlla fronte, traduzione ed esempio prima di salvare.
Nelle impostazioni dell’editor scegli servizio e lingua di traduzione, o spegni la traduzione automatica.
@ scheduling
# Piani di ripasso, FSRS e Obsidian SR
In Schede scegli un piano. Con FSRS indica quanto vuoi ricordare e controlla i limiti giornalieri.
Usa un’etichetta di ripasso per note intere. Leggi la nota in scadenza e valuta quanto ricordavi.
Con Obsidian Spaced Repetition controlla etichette e cronologia importate e scegli se salvare il piano nelle note.
@ srs-port
# Importare Anki, CSV e la cronologia
In Schede scegli Importa e un mazzo Anki o un file CSV. Controlla il mazzo di destinazione prima di studiare.
Con Obsidian SR controlla etichette e vuoti. Per tenere il vecchio piano guarda la cronologia e scegli l’algoritmo compatibile.
@ decks
# Scegliere un mazzo, anticipare o saltare
Filtra per etichetta, riordina i mazzi e fissa i più usati.
Per anticipare, scegli una scheda che oggi non hai ripassato. Durante il ripasso [S] la salta per ora.
@ language
# Pratica linguistica
Incolla un link YouTube e importa sottotitoli SRT o VTT.
Seleziona una frase e salvala o fanne una scheda.
Con + la metti in coda, poi inizia la pratica.
@ practice-setup
# Preparare la pratica linguistica
In Funzioni scegli Pratica linguistica per attivare lettore e schede. Nel pannello crea uno spazio con il modello per le lingue.
Nelle impostazioni della pratica scegli la lingua che senti e quella della traduzione. Per un singolo video puoi cambiarle.
Scegli per ogni lingua una cartella di vocaboli e un’etichetta. Guarda l’elenco delle scorciatoie prima di assegnare un tasto.
@ shadowing
# Ascoltare, ripetere e correggere i tempi
Fai clic sul tempo di una frase per sentirla. Regola velocità e ripetizioni e ripetila nella pausa.
Se tutte le righe sono in anticipo o in ritardo, usa lo scarto. Una riga si può tradurre, dividere o unire alla successiva.
Senza sottotitoli segna tu inizio e fine e scrivi la frase.
@ listening
# Note di vocaboli e schede d’ascolto
In Frasi cerca una parola o il suo significato. Fai clic sul tempo per risentire lo spezzone.
Aggiungi un esempio tuo, collega una nota di vocaboli o creane una. Con le schede attive fai schede d’ascolto.
Filtra la coda per lingua o data. Segna una frase come capita o programmala di nuovo.
@ hub-language
# Un pannello per le lingue
Crea uno spazio nel pannello e scegli Pratica linguistica. Il primo collegamento porta ai video, la nota del giorno fa da diario.
Annota un nuovo esempio e ripassa le schede in scadenza. In uno spazio già esistente aggiungi il collegamento dal suo editor.
@ language-more
# Trovare, scrivere e contare ciò che impari
Il campo in alto cerca nei tuoi video, in ciò che vi si dice e nelle tue frasi. Da lì puoi cercare anche su YouTube.
In «{@lp-dictation}» senti una frase, la scrivi e vedi le parole mancate. «{@lp-words}» elenca le più frequenti di un video, da imparare per prime.
Fissa i minuti di pratica al giorno; la barra mostra minuti e frasi di oggi.
@ dashboard
# Pannello e widget
[Ctrl+Shift+H] apre il pannello: attività di oggi, calendario, abitudini, umore, schede, sincronizzazione e altro in un colpo d’occhio.
Con il selettore {Plus} cerchi, ordini e aggiungi widget; trascinali per riordinarli.
@ projects
# Progetti
Apri qualsiasi cartella come progetto {FolderKanban}: le attività delle note diventano bacheca, linea del tempo ed elenco.
Dai date, priorità e dipendenze; un grafo mostra cosa aspetta cosa.
@ people
# Persone e contatti del telefono
Tieni una nota per persona con foto, contatti, social, tratti e legami.
Su Android sincronizza con i contatti {Contact}: arriva tutto, anche la foto, e nulla di tuo viene sostituito. Una barra mostra ogni passo.
@ media
# Libri, film e segnalibri
Lo scaffale {Film} segue libri, film e serie con copertina, progressi e voto, salvati come note.
I segnalibri {Bookmark} tengono pagine per dopo, con anteprima e testo nella nota.
@ shelf-plan
# Cosa rivedere e cosa viene dopo
Ogni libro, film o serie sta una sola volta sullo scaffale. Se ne aggiungi uno già presente, NoSidian te lo mostra invece di crearne un altro.
Apri un titolo e aggiungi ogni volta che l’hai letto o visto, con data e nota. Segnalo se vuoi tornarci: comparirà in «{@media-again}».
In «{@media-next}» metti i titoli nell’ordine che vuoi. Se uno deve venire prima di un altro, resta sempre davanti.
@ personal-site
# Creare un sito personale
Scegli pagine e note, prepara la navigazione e un design.
Guarda l’anteprima per computer e telefono e controlla le pagine incluse prima di pubblicare.
@ site-publish
# Pubblicare su GitHub Pages
Nell’editor del sito controlla la cartella esclusa e l’anteprima a misura di telefono.
Scegli il repository GitHub e leggi i controlli. Segui lo stato e apri l’indirizzo quando è pronto.
@ site-password
# Una password per il sito
Nell’editor del sito apri Pubblica e attiva «{@site-lock}». Pagine, immagini e file sono cifrati sul tuo dispositivo prima dell’invio.
Dai la password ai lettori. Ogni browser la chiede una volta. Gli indirizzi e il nome del sito restano visibili.
@ focus
# Concentrazione, atmosfera e benessere
La modalità zen [Ctrl+Shift+Z] apre una pagina tranquilla con un timer; scegli la durata.
L’atmosfera {CloudSun} aggiunge pioggia, neve e musica calma. Meditazione {Flower2}, Umore {SmilePlus} e Abitudini {ListChecks} aiutano a prenderti cura di te.
Il compagno {PawPrint} ti fa compagnia e reagisce a ciò che fai; spegnilo in Impostazioni › {@stab-companion}.
@ habits
# Seguire un’abitudine
Aggiungi un’abitudine, scegli i giorni e segna il risultato di oggi.
Nelle statistiche confronti la serie con le settimane passate.
@ mood
# Annotare l’umore
Scegli come ti senti oggi e aggiungi due parole sulla giornata.
Guarda le voci precedenti per confrontare.
@ meditation
# Respiro guidato e meditazione
Scegli un esercizio di respiro o un timer silenzioso e la durata.
Inizia e segui le indicazioni, o lascia scorrere il tempo.
@ music
# Mescolare suoni, ascolto offline, timer
Apri il mixer e scegli uno sfondo. Aggiungi pioggia o pagine sfogliate, regola ogni volume e salva il tuo mix.
Scegli un brano offline per leggere e imposta il timer. Le tue canzoni viaggiano con il vault sincronizzato.
@ sync
# Sincronizzare i dispositivi
In Impostazioni › {@stab-sync} collega Google Drive, WebDAV (Nextcloud e altri) o GitHub e scegli la cartella del vault.
Tutto parte da solo dopo le modifiche. Una barra mostra ogni file; {X} ferma dopo quello in corso e il resto continua la volta dopo.
Una nota cambiata su due dispositivi ha il segno {GitMerge} nell’elenco. Fai clic per tenere una versione, scegliere modifica per modifica o tenerle tutte in fila.
@ web
# La versione web
Apri rezanoel.ir/nosidian/app in un browser per lavorare sui vault di Google Drive o GitHub.
Installala dal menu del browser; tiene una copia per leggere offline.
@ history
# Cronologia e aggiornamenti
Il pannello Cronologia {History} a destra tiene le versioni precedenti; aprine una per confrontarla o riprenderla.
NoSidian cerca aggiornamenti e propone di installarli (Impostazioni › {@stab-you}).
@ conflicts
# Risolvere i conflitti
Apri un conflitto e confronta la versione locale e quella remota. Copia ciò che serve nella nota unita.
Rileggi prima di salvare, sincronizza ancora e controlla che il conflitto sia sparito.
@ note-backup
# Copia del vault e recupero di una nota
Con l’esportazione del vault fai una copia. Nella cronologia di una nota salvi lo stato attuale o confronti versioni.
Se una sincronizzazione ha tolto dei file, riprendili dalle impostazioni di sincronizzazione.
@ encryption
# Cifrare ciò che sta nel cloud
In Impostazioni › {@stab-sync} apri «{@sync-seal}» e scegli una password. Nomi e contenuti sono cifrati prima di lasciare il dispositivo.
Scrivi la stessa password sugli altri dispositivi. Prima aggiorna NoSidian su tutti.
! Annota la password in un posto sicuro. Nessuno può recuperarla per te.
@ shared-vault
# Condividere un vault
Con GitHub apri «{@sync-share}» e invita per nome utente. Le persone accettano e scelgono il vault nella loro app.
Con WebDAV condividi la cartella NoSidian del tuo server. Google Drive vale per un solo account.
@ appearance
# Temi, stili delle note e disposizione
Scegli un tema e un colore. Natale e Matrix hanno icone e dettagli propri.
Lo stile delle note accorda caratteri, titoli, elenchi e citazioni.
La densità stringe o allarga righe e pulsanti. Le disposizioni per la concentrazione scelgono le parti visibili; cambia ognuna come vuoi.
Per l’aspetto più leggero spegni lo sfondo animato.
@ features
# Attivare e spegnere le funzioni
Scegli un livello o Pratica linguistica per attivare insieme video, schede e pannello.
Sotto accendi o spegni ogni funzione; l’insieme diventa personalizzato. Cerca, filtra e raggruppa l’elenco.
@ access
# Lingue e accessibilità
NoSidian parla 14 lingue; quelle da destra a sinistra girano tutta la finestra.
Modalità lettore di schermo, meno movimento, avvisi parlati e testo più grande sono in Impostazioni › {@stab-access}.
@ vault-settings
# Impostazioni diverse per ogni vault
Attiva le impostazioni per vault. Scegli da quale copiare e poi aspetto, scrittura o funzioni.
I gruppi scelti sostituiscono quelli attuali. Lingua e accessibilità valgono ovunque.
@ academia
# Dark Academia, foto e temi di sistema
In Aspetto scegli Dark Academia di giorno, di notte o come il sistema, con biblioteca, studio, astrolabio o una tua foto.
Regola la grana della carta e le candele e guarda una nota e la schermata iniziale. Anche Natale segue il sistema.
@ bars
# I tuoi pulsanti e i tuoi gesti
In Impostazioni › {@stab-bars} scegli i pulsanti sopra la nota e il loro ordine. Togli quelli che non usi.
Per il telefono scegli la barra in basso e cosa succede scorrendo dal lato o tirando giù la pagina.
Trascina le icone della barra laterale per ordinarle; anche i pulsanti dei plugin stanno lì.
@ simple-mode
# Solo quello che ha Obsidian
Attiva «{@simple-mode}» in Impostazioni › {@stab-obsidian}. Schede, scaffale, abitudini, concentrazione e compagno si fanno da parte.
Non si cancella nulla. Spegnilo e tutto torna com’era.
@ ob-plugins
# Plugin di Obsidian
In Impostazioni › {@stab-community} sfoglia i plugin, installane uno e attivalo. Ci sono anche quelli già nel tuo vault.
I comandi sono nella palette, il pulsante nella barra degli strumenti e le opzioni nella stessa pagina.
Quelli che usano programmi del computer, come Git, non funzionano. I plugin leggono e cambiano le note: installa solo quelli di cui ti fidi.
@ ob-themes
# Temi di Obsidian
Usa «{@ob-browse-themes}» e scegline uno. Cambia tutta l’app come in Obsidian, perciò i temi di NoSidian riposano finché non lo spegni.
Ci sono anche quelli della cartella .obsidian/themes. Se il tema ha opzioni, sono sotto.
@ ob-snippets
# Snippet CSS
Gli snippet di .obsidian/snippets funzionano così come sono: cartelle colorate, banner, riquadri tuoi e il resto. Attivali in Impostazioni › {@stab-obsidian}.
Una nota può avere un aspetto suo: dalle la proprietà cssclasses e usa quella classe in uno snippet.
@ ob-links
# Link che aprono NoSidian
«{@copy-app-link}» dà un indirizzo che apre la nota da qualsiasi app.
NoSidian può rispondere anche ai link obsidian://, così le scorciatoie che hai restano valide. Attivalo in Impostazioni › {@stab-obsidian}.
@ ai
# Collegare un assistente IA
In Impostazioni › {@stab-ai} assistenti come Claude possono leggere e modificare il vault tramite MCP, con il tuo consenso a ogni modifica.
@ dev
# Terminale, plugin e scorciatoie
Apri il terminale con [Ctrl+\`]. Scrivi i tuoi plugin in Impostazioni › {@stab-advanced} e mettili nella barra degli strumenti.
Cambia ogni scorciatoia in Impostazioni › {@stab-hotkeys}.
@ phone
# Sul telefono
La barra in basso ha i pulsanti che scegli e Altro porta al resto; tieni premuto un elemento per il suo menu.
Il tasto Indietro chiude prima menu e pannelli, poi torna indietro.
Condividi una pagina o un testo da un’altra app con NoSidian per salvarlo.
@ connections
# Accesso MCP e nuovo token
Sul desktop apri la connessione MCP, scegli sola lettura e copia la configurazione nel tuo programma.
Prova chiedendo il titolo di una nota. Un nuovo token scollega tutti; aggiorna solo i programmi che usi ancora.
@ import-apps
# Portare note da un’altra app
Usa «{@import-apps}» e scegli Notion, Evernote, OneNote, Google Keep, Apple Notes, Roam, Logseq, una tabella CSV o semplici pagine.
La pagina spiega come esportare da ognuna. Scegli il file; tutto va in una nuova cartella, con immagini e link se l’esportazione li contiene.
@ clipper
# Salvare pagine dal browser
In Impostazioni › {@stab-files} scegli «{@clip-save}», decomprimi il file e caricalo nella pagina delle estensioni del browser.
Con il suo pulsante salvi una pagina, una selezione o le evidenziazioni come nota.
@ cli
# Il vault dal terminale
In Impostazioni › {@stab-advanced} attiva «{@cli-title}» e aggiungila al terminale. Poi prova nosidian-cli help.
Con l’app aperta i tuoi script leggono, cercano, creano e cambiano note. I comandi sono gli stessi di Obsidian.
@ devices
# Su ogni dispositivo
NoSidian funziona su Windows, Linux e Android e nel browser. Le note sono le stesse ovunque.
Terminale, riga di comando e visualizzatore web vogliono un computer. I telefoni hanno widget, condivisione e note rapide.
Su iPhone o iPad apri la versione web e aggiungila alla schermata Home.
`;export{e as default};
