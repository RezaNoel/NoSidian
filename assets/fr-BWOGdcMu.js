const e=`@ vaults
# Coffres : là où vivent vos notes
Un coffre est un dossier de notes Markdown. Créez-en un ou ouvrez un dossier existant (un coffre Obsidian convient aussi) depuis le premier écran.
Changez de coffre avec son nom, en bas de la barre latérale gauche {Library}. Chaque coffre garde ses onglets, sa disposition et ses réglages.
Les notes sont de simples fichiers .md et restent à vous : ouvrez-les dans n’importe quel éditeur ou sauvegardez-les comme un dossier ordinaire.
! Essayez le coffre d’exemple pour tout découvrir sans toucher à vos notes.
@ layout
# Se repérer dans la fenêtre
La barre de titre a quatre boutons : Fichiers {FolderOpen}, Récents {Clock}, Recherche {Search} et Favoris {Star}. Un clic ouvre la section dans la barre latérale gauche, un autre la ferme.
Clic droit sur ces boutons pour en masquer un ou le déplacer.
La barre d’outils sur le côté réunit vos outils (tableau de bord, graphe, cartes, calendrier et plus). Faites-les glisser pour les ranger, clic droit pour choisir ceux qui s’affichent.
Un petit onglet {ChevronsUp} pend au-dessus de cette barre (visible au survol). Il la masque entièrement et la fait revenir.
{PanelLeft} et {PanelRight} ouvrent et ferment les barres latérales ; tirez leurs bords pour changer la largeur.
@ notes
# Créer et ranger des notes
En haut de Fichiers : nouvelle note {FilePlus}, nouveau dossier {FolderPlus}, tri {ArrowUpDown}, contenu des lignes {SlidersHorizontal}, montrer la note ouverte {Crosshair} et replier tous les dossiers {ChevronsDownUp}.
Ou appuyez sur [Ctrl+N] pour une note et [Ctrl+Shift+N] pour un dossier.
Glissez les notes sur un dossier pour les déplacer. Le clic droit permet de renommer, dupliquer, mettre en favori, changer l’icône et la couleur ou supprimer.
Déposez des fichiers de l’ordinateur sur un dossier pour les copier dans le coffre.
@ editor
# Écrire avec l’aperçu en direct
Avec l’aperçu en direct, la note ressemble à la page finie : titres à leur taille, gras, liens et listes à puces.
Cliquez sur une ligne pour la modifier : elle seule montre son Markdown (par exemple ## devant un titre). Passez à une autre et elle reprend son aspect fini.
Changez de vue dans la barre de titre : éditeur [Ctrl+Alt+1], partagée [Ctrl+Alt+2] (éditeur et lecture côte à côte) ou lecture [Ctrl+Alt+3].
La barre de mise en forme ajoute gras, titres, listes, tableaux, formules et encadrés. Tapez / en début de mot pour la liste rapide des blocs.
Pour voir partout le Markdown brut, désactivez l’aperçu en direct dans Réglages › {@stab-editor}.
@ write-keys
# Raccourcis d’écriture
Les plus courants sont ceux d’Obsidian : [Ctrl+B] gras, [Ctrl+I] italique, [Ctrl+K] lien, [Ctrl+L] case à cocher (encore une fois pour la cocher), [Ctrl+/] commentaire.
Les autres utilisent des touches libres, listées plus bas. Ils ne marchent que pendant l’écriture d’une note.
Après une liste, une case, un titre ou un encadré, le curseur se place juste derrière, prêt à écrire.
Changez-les dans Réglages › {@stab-hotkeys}, partie Écriture.
@ tables-callouts
# Tableaux, encadrés et surlignage en couleur
Ajoutez un tableau avec {Table} ou [Alt+T] et choisissez sa taille sur la grille. Tab passe à la cellule suivante, Entrée descend d’une ligne. Clic droit pour les lignes, les colonnes et l’alignement.
Les encadrés {MessageSquareQuote} affichent une icône et leur type, ou votre titre écrit après le type : > [!todo] Avant vendredi.
Surlignez avec {Highlighter} ou [Alt+H]. La petite flèche choisit la couleur, qui reste jusqu’au prochain choix. [Alt+Shift+H] passe à la couleur suivante.
@ navigate
# Revenir en arrière, changer d’onglet, largeur du texte
Les flèches au début de la note reculent et avancent comme dans un navigateur. Les boutons latéraux de la souris font de même.
Tournez la molette sur les onglets pour les parcourir. Laissez la souris sur l’un d’eux pour voir sa note.
La largeur de lecture garde le texte dans une colonne centrée ; désactivez-la dans le menu {Ellipsis} de la note ou réglez la colonne dans Réglages › {@stab-editor}.
@ links
# Relier les notes
Tapez [[ et choisissez une note. Tapez @ pour relier une personne.
Glissez une note de la liste dans le texte : elle est reliée par [[Nom]] sur la ligne visée. Glissez une image ou un PDF pour l’intégrer.
Cliquez sur un lien pour ouvrir la note, survolez-le pour un aperçu. Le panneau Liens {Link} à droite montre ce qui mène ici et où mène cette note.
Renommez une note et tous ses liens sont mis à jour.
@ heading-folds
# Replier par titres
Activez le repli par titres dans l’éditeur. Tapez # ou ### suivi d’une espace et d’un titre, puis du texte dessous.
La flèche à côté d’un titre cache tout jusqu’au prochain titre de même niveau ou supérieur. Appuyez encore pour rouvrir.
En lecture, les sous-titres repliés le restent quand vous rouvrez leur parent.
@ templates
# Modèles et réglages par dossier
Créez un modèle dans Réglages, puis choisissez le dossier de destination et la forme du nom.
Ajoutez une date ou une question. En l’insérant dans une note, répondez aux questions.
Donnez un modèle à un dossier pour que ses nouvelles notes aient la même structure.
@ pdf
# Surligner un PDF et le citer
Ouvrez un PDF du coffre et prenez le surligneur. Glissez sur le texte ou posez une note sur la page.
La liste des annotations ramène au passage. La citation envoie un extrait dans une note.
@ templater
# Dates dynamiques et scripts Templater
Mettez {{date+7}} dans un plan de semaine et insérez le modèle : la date de la semaine suivante apparaît. Une question permet de choisir une étiquette.
Pour un modèle Templater existant, essayez des expressions comme <% tp.file.title %> dans une note de test. Les scripts commencent par <%* et finissent par %>.
@ attachments
# Voir tous les fichiers et aligner les images
Activez Afficher tous les fichiers pour voir images, musique et CSS à côté des notes.
Placez le curseur sur une image et choisissez gauche, centre ou droite dans la barre. Vérifiez en mode lecture.
@ settings-map
# Où se trouve un réglage
Ouvrez les réglages avec {Settings} ou [Ctrl+,] et tapez un mot dans la recherche. Chaque option se trouve par ce qu’elle fait.
Chaque page à gauche traite un sujet. Sur une page longue, les boutons du haut mènent à ses parties.
« {@stab-bars} » contient les boutons, la barre du bas et les gestes. « {@stab-obsidian} » contient tout pour ceux qui viennent d’Obsidian.
@ use-obsidian
# Venir d’Obsidian
Ouvrez votre coffre Obsidian tel quel. NoSidian ne fait que lire le dossier .obsidian, vous pouvez donc garder les deux applications sur les mêmes notes.
À la première ouverture, choisissez ce qui vous suit : réglages, raccourcis, signets, types de propriétés, extraits CSS et couleurs du graphe. Ensuite, c’est dans Réglages › {@stab-obsidian}.
Activez vos plugins et votre thème. Si vous ne voulez rien de plus, choisissez « {@simple-mode} ».
@ use-student
# Pour l’école et l’université
Un dossier par matière, une note par cours. Enregistrez le cours dans la note et ajoutez des photos du tableau.
Écrivez l’essentiel sous la forme question :: réponse. Ce sont des cartes, et NoSidian vous dit chaque jour lesquelles revoir.
Notez les examens au calendrier, travaillez avec le minuteur {Timer} et citez vos PDF directement dans vos notes.
@ use-writer
# Pour celles et ceux qui écrivent
Une note par chapitre ou scène, reliée aux notes des personnages et des lieux.
Écrivez en plein écran [Ctrl+Shift+Z]. Le plan montre la structure et l’historique {History} ramène un ancien brouillon.
Donnez un statut à chaque chapitre et voyez tout le livre en tableau dans une base. Une fois fini, exportez en PDF ou en HTML.
@ use-research
# Pour la recherche
Gardez des pages avec l’extension du navigateur ou en signets {Bookmark}, et surlignez vos PDF ; chaque citation garde le lien vers sa page.
Une idée par note, reliées par des [[liens]]. Le graphe {Network} montre lesquelles vont ensemble.
Listez vos sources dans une base avec auteur, année et statut, et cherchez partout à la fois.
@ use-projects
# Pour le travail et les projets
Ouvrez un dossier comme projet {FolderKanban}. Les tâches de ses notes apparaissent sur un tableau, une frise et une liste.
Rédigez les comptes rendus à partir d’un modèle et reliez les présents avec @.
Enregistrez un espace de travail par type d’activité : les bons onglets et panneaux s’ouvrent ensemble.
@ use-languages
# Pour apprendre une langue
Regardez une vidéo YouTube dans Pratique des langues, gardez les phrases qui vous plaisent et travaillez-les à l’écoute, à l’oral et en dictée.
Chaque phrase gardée peut devenir une carte avec son extrait. Revoyez chaque jour celles qui sont dues.
Fixez un objectif quotidien et gardez la pratique sur le tableau de bord pour suivre vos progrès.
@ use-journal
# Pour un journal et le quotidien
Ouvrez la note du jour avec [Alt+D] ou depuis le calendrier et laissez un modèle poser les mêmes questions chaque soir.
Notez vos habitudes {ListChecks} et votre humeur {SmilePlus}, puis regardez les statistiques après quelques semaines.
Sur le téléphone, une note rapide ou vocale va dans la note du jour sans rien ouvrir d’autre.
@ use-reader
# Pour les amateurs de livres et de films
Ajoutez livres, films et séries à l’étagère {Film} avec couverture, personnes, note et avis.
Mettez la suite dans l’ordre et indiquez ce qu’il faut lire ou voir avant.
Chaque titre est aussi une note : reliez-le à la personne qui l’a conseillé et citez-le partout.
@ use-knowledge
# Pour un second cerveau
Choisissez un système dans Réglages › {@stab-organize} : dossiers PARA pour les projets et domaines, ou numéros Zettelkasten pour les idées isolées.
Attrapez les idées avec une note rapide et triez-les une fois par semaine. Fusionnez les doublons et divisez les notes trop longues.
Les notes avec une étiquette de révision reviennent au bon moment, et les bonnes idées ne se perdent pas.
@ use-team
# Pour une famille ou une équipe
Mettez un coffre dans un dépôt GitHub ou un dossier WebDAV partagé et invitez les autres. Chacun travaille dans son application.
Si deux personnes changent la même note, les deux versions restent jusqu’à ce que quelqu’un choisisse.
Listes, recettes, voyages et papiers de la maison ont leur place dans un coffre partagé.
@ use-site
# Pour un blog ou un portfolio
Choisissez les notes à montrer et un design, puis publiez sur GitHub Pages ou votre hébergement.
Les liens entre notes publiées marchent, les notes privées restent dehors.
Si le site n’est que pour quelques personnes, mettez-lui un mot de passe.
@ panes
# Onglets, volets et fenêtres
[Ctrl+clic] ouvre un lien dans un nouvel onglet. De [Ctrl+1] à [Ctrl+8] vous choisissez un onglet, [Ctrl+9] va au dernier.
Divisez la page avec [Ctrl+\\] ou glissez un onglet vers un bord. Chaque volet a ses onglets ; empilés, ils se placent côte à côte comme des feuilles.
Le clic droit ouvre un onglet dans sa propre fenêtre ou l’épingle.
@ editor-extras
# Plusieurs curseurs, orthographe et touches Vim
[Alt+clic] ajoute un curseur pour écrire à plusieurs endroits à la fois.
Choisissez les langues du correcteur dans les réglages de l’éditeur. Clic droit sur un mot signalé pour les suggestions ou pour l’ajouter à vos mots.
Si vous connaissez Vim, activez ses touches au même endroit.
@ composer
# Fusionner et diviser des notes
« {@composer-merge} », dans la palette de commandes, réunit deux notes. Les liens vers l’ancienne sont mis à jour et elle va à la corbeille.
Sélectionnez du texte et prenez « {@composer-extract} », ou faites-le avec une section entière. Un lien reste à sa place.
Dans les réglages, choisissez ce qui reste et un modèle pour le texte déplacé.
@ recorder
# Enregistrer du son dans une note
Choisissez « {@recorder-start} » dans le menu du clic droit ou la palette. En bas, vous pouvez mettre en pause, arrêter ou abandonner.
À l’arrêt, le fichier est gardé dans le coffre et un lecteur apparaît à la fin de la note.
@ quick-note
# Notes rapides, notes vocales et partage
[Ctrl+Alt+Q] ouvre une petite boîte partout dans l’application. Écrivez, choisissez où cela va, continuez.
Sur Android, maintenez l’icône de l’application ou ajoutez la tuile aux réglages rapides du téléphone.
Partagez texte, liens, images ou fichiers d’une autre application vers NoSidian et choisissez la note qui les reçoit.
@ export-notes
# Imprimer, PDF et autres exports
Clic droit sur une note : « {@export-print} », Markdown ou HTML. Le PDF ressemble au mode lecture.
La palette peut aussi enregistrer tout le coffre en une application HTML qui s’ouvre dans tout navigateur, sans NoSidian.
@ search
# Recherche, étiquettes et ouverture rapide
Ouvrez Recherche {Search} ou appuyez sur [Ctrl+Shift+F]. Utilisez tag:work, path:Projects, title:plan, "mots exacts" et -mot pour exclure.
Passez le panneau sur Étiquettes {Tags} pour parcourir chaque #étiquette et ses notes.
[Ctrl+O] va à une note par son nom et [Ctrl+P] ouvre la palette de toutes les actions.
@ daily
# Notes quotidiennes et calendrier
Le calendrier {Calendar} est dans la barre d’outils. Cliquez sur un jour pour ouvrir ou créer sa note ; les jours avec notes sont marqués.
{CalendarDays} ouvre la note du jour. Choisissez dossier, format du nom (calendrier persan aussi) et modèle dans Réglages › {@stab-daily}.
Activez les tâches du jour pour qu’elles s’ajoutent à l’ouverture de la note.
@ properties
# Propriétés
Elles se trouvent au-dessus du texte : étiquettes, dates, statut, liens et ce que vous ajoutez avec {Plus} Ajouter une propriété.
Elles sont enregistrées en YAML au début du fichier, lisibles par d’autres applications.
Le graphe peut relier les notes qui ont la même valeur, comme un même auteur.
@ boards
# Cartes mentales, tableaux, canevas et diapositives
Toute note se voit en carte mentale {Workflow} (d’après ses titres et listes) ou en tableau Kanban {Columns3} (d’après ses listes). Les changements sont écrits dans la note.
Créez un canevas {Shapes} pour des cartes et des flèches, ou une planche pour dessiner.
[Ctrl+Shift+S] présente une note en diapositives ; chaque --- en commence une nouvelle.
@ graph
# Le graphe des connaissances
[Ctrl+G] montre chaque note comme un point et chaque lien comme un trait.
Filtrez par dossier ou étiquette, colorez des groupes et activez les liens par propriétés.
Le mode lien réunit deux notes directement sur le graphe.
@ calendar-sync
# Google Agenda et notes datées
Connectez Google Agenda dans les réglages du calendrier et choisissez les événements et tâches à afficher.
Ouvrez un jour, choisissez un modèle et vérifiez le dossier. Les dates du modèle suivent ce jour.
@ bookmarks
# Garder une page pour la lire hors ligne
Collez un lien dans Signets et ajoutez des étiquettes. Si le texte a été gardé, il se lit hors ligne.
Ajoutez vos commentaires et faites du signet une note. L’original va aux archives.
@ calendar-templates
# Nommer les notes quotidiennes et parcourir par date
Choisissez le calendrier grégorien, persan ou les deux. L’aperçu montre le nom avant de créer des notes.
Choisissez un jour pour voir ses notes, y compris celles créées ce jour-là. Un modèle en crée une autre pour ce jour.
@ canvas-export
# Exporter un canevas en PNG ou SVG
Ouvrez le canevas et choisissez Exporter. PNG convient aux messages, SVG aux schémas à agrandir.
Ouvrez le fichier et vérifiez que cartes et flèches sont bien là.
@ search-more
# Recherches précises
Écrivez file:, path:, tag:, line:(deux mots), section:(deux mots), task-todo: ou [status:done] pour dire où chercher. Le bouton à côté du champ les liste tous.
Un - devant un mot l’exclut, OR entre deux mots trouve l’un ou l’autre, /…/ est une expression régulière.
Mettez une recherche dans un bloc de code query et ses résultats restent à jour dans la note.
@ bases
# Bases : vos notes en tableau
Lancez « {@base-new} ». Chaque ligne est une note, chaque colonne une propriété, et ce que vous tapez dans une cellule est enregistré dans la note.
Ajoutez filtres, tris et formules, et passez du tableau aux cartes, à la liste ou aux colonnes.
Placez une base dans une note avec « {@base-insert} ». Les bases d’Obsidian s’ouvrent ici aussi.
@ workspaces
# Espaces de travail : garder la disposition
Placez onglets et panneaux pour une activité et lancez « {@workspace-save-current} ».
Retrouvez-la avec « {@workspace-manage} ». Les espaces suivent le coffre sur vos autres ordinateurs.
@ side-panels
# Déplacer les panneaux et garder une note à côté
Glissez l’icône d’un panneau vers l’autre barre latérale ou ailleurs dans la rangée.
« {@panel-keep-note} », dans le menu d’un onglet, garde cette note à côté de tout ce que vous ouvrez.
Les commandes de plan, liens et graphe liés ouvrent un panneau qui suit toujours la même note.
@ trash
# Fichiers supprimés et masqués
Les fichiers supprimés attendent dans « {@trash-title} ». Regardez-les, remettez-les en place ou effacez-les pour de bon.
Dans Réglages › {@stab-files}, choisissez où vont les suppressions et quels dossiers ne figurent pas dans la recherche, les liens et le graphe.
@ web-viewer
# Des pages web à côté de vos notes
Ouvrez une page avec « {@web-open} » et gardez-la près de votre note. La vue lecture ne laisse que l’article.
« {@web-save-note} » garde le texte dans le coffre. Un réglage ouvre aussi ici les liens des notes.
! Le lecteur web fait partie de l’application de bureau.
@ flashcards
# Cartes mémoire et révision espacée
Écrivez des cartes dans toute note : question :: réponse, terme ::: définition (dans les deux sens), {{c1::texte caché}} pour un trou, ou une question, une ligne ?? et la réponse dessous.
Les paquets suivent vos dossiers : un dossier contient ses sous-dossiers, ouvrez-le avec {ChevronRight}. Les étiquettes font aussi des paquets.
Étudier {Play} montre ce qui est dû ; notez chaque carte et NoSidian prévoit la suite. Le menu ⋯ propose bachotage, inversé et quiz.
Trouver et marquer {Highlighter} transforme les mots ==surlignés== en cartes. L’onglet Réglages dit quels dossiers en donnent.
@ selection-cards
# Une carte à partir d’une sélection
Sélectionnez un mot ou une phrase et appuyez sur [Ctrl+Shift+L]. Vérifiez le recto, la traduction et l’exemple avant d’enregistrer.
Les réglages de l’éditeur donnent le service et la langue de traduction ; la traduction automatique peut être coupée.
@ scheduling
# Rythme de révision, FSRS et Obsidian SR
Choisissez un rythme dans Cartes mémoire. Avec FSRS, fixez la rétention visée et vérifiez les limites du jour.
Une étiquette de révision sert pour des notes entières. Lisez la note due et notez votre souvenir.
Avec Obsidian Spaced Repetition, vérifiez les étiquettes et l’historique repris et choisissez si le rythme est écrit dans les notes.
@ srs-port
# Importer Anki, CSV et l’historique
Dans Cartes mémoire, choisissez Importer puis un paquet Anki ou un fichier CSV. Vérifiez le paquet de destination avant de réviser.
Avec Obsidian SR, vérifiez les étiquettes et les trous. Pour garder l’ancien rythme, regardez l’historique et prenez l’algorithme compatible.
@ decks
# Choisir un paquet, réviser en avance, passer une carte
Filtrez par étiquette, rangez vos paquets et épinglez les plus utiles.
Pour réviser en avance, prenez une carte pas encore vue aujourd’hui. Pendant la révision, [S] la passe pour l’instant.
@ language
# Pratique des langues
Collez un lien YouTube et importez des sous-titres SRT ou VTT.
Sélectionnez une expression, gardez-la ou faites-en une carte.
+ ajoute une phrase à la file, puis lancez la pratique.
@ practice-setup
# Préparer la pratique des langues
Dans Fonctions, choisissez Pratique des langues pour activer le lecteur et les cartes. Sur le tableau de bord, créez un espace avec le modèle de langue.
Dans les réglages de la pratique, choisissez la langue entendue et celle de la traduction. Une vidéo peut avoir les siennes.
Donnez à chaque langue un dossier de vocabulaire et une étiquette. Regardez la liste des raccourcis avant d’attribuer une touche.
@ shadowing
# Écouter, répéter et caler les sous-titres
Cliquez sur l’heure d’une phrase pour l’entendre. Réglez la vitesse et les répétitions et prononcez-la pendant la pause.
Si toutes les lignes sont en avance ou en retard, changez le décalage. Une ligne peut être traduite, coupée ou jointe à la suivante.
Sans sous-titres, fixez vous-même le début et la fin et écrivez la phrase.
@ listening
# Notes de vocabulaire et cartes d’écoute
Dans Expressions, cherchez un mot ou son sens. Cliquez sur son heure pour réentendre l’extrait.
Ajoutez votre exemple, reliez une note de vocabulaire ou créez-en une. Avec les cartes activées, vous faites des cartes d’écoute.
Filtrez la file par langue ou date. Marquez une phrase comme comprise ou prévoyez un autre essai.
@ hub-language
# Un tableau de bord pour les langues
Créez un espace sur le tableau de bord et choisissez Pratique des langues. Le premier raccourci mène aux vidéos, la note du jour sert de carnet.
Notez un nouvel exemple et révisez les cartes dues. Dans un espace existant, ajoutez le raccourci depuis son éditeur.
@ language-more
# Trouver, écrire et compter ce que vous apprenez
Le champ du haut cherche dans vos vidéos, dans ce qui s’y dit et dans vos expressions. De là, vous pouvez aussi chercher sur YouTube.
Dans « {@lp-dictation} », vous entendez une phrase, l’écrivez et voyez les mots manqués. « {@lp-words} » donne les mots les plus fréquents d’une vidéo, à apprendre d’abord.
Fixez vos minutes par jour ; la barre montre les minutes et expressions d’aujourd’hui.
@ dashboard
# Tableau de bord et widgets
[Ctrl+Shift+H] ouvre le tableau de bord : tâches, calendrier, habitudes, humeur, cartes, synchronisation et plus d’un coup d’œil.
Le sélecteur {Plus} cherche, trie et ajoute des widgets ; glissez-les pour les ranger.
@ projects
# Projets
Ouvrez n’importe quel dossier comme projet {FolderKanban} : les tâches de ses notes forment un tableau, une frise et une liste.
Ajoutez dates, priorité et dépendances ; un graphe montre ce qui attend quoi.
@ people
# Personnes et contacts du téléphone
Gardez une note par personne avec photo, coordonnées, réseaux, traits et relations.
Sur Android, synchronisez avec les contacts {Contact} : tout arrive, photo comprise, et rien de ce que vous avez écrit n’est remplacé. Une barre montre chaque étape.
@ media
# Livres, films et signets
L’étagère {Film} suit livres, films et séries avec couverture, progression et note, gardés comme des notes.
Les signets {Bookmark} gardent des pages pour plus tard, avec aperçu et texte dans la note.
@ shelf-plan
# Ce qu’il faut revoir et ce qui vient après
Chaque livre, film ou série n’est qu’une fois sur l’étagère. Si vous ajoutez un titre déjà présent, NoSidian vous le montre au lieu d’en créer un second.
Ouvrez un titre et notez chaque lecture ou visionnage, avec date et commentaire. Marquez-le si vous voulez y revenir ; il apparaît sous « {@media-again} ».
Sous « {@media-next} », rangez les titres à votre goût. Si l’un doit passer avant un autre, il reste devant.
@ personal-site
# Construire un site personnel
Choisissez pages et notes, préparez la navigation et prenez un design.
Regardez l’aperçu ordinateur et téléphone et vérifiez les pages incluses avant de publier.
@ site-publish
# Publier sur GitHub Pages
Dans l’éditeur du site, vérifiez le dossier exclu et l’aperçu en largeur de téléphone.
Choisissez le dépôt GitHub et lisez les vérifications. Suivez l’état et ouvrez l’adresse quand elle est prête.
@ site-password
# Un mot de passe pour votre site
Dans l’éditeur du site, ouvrez Publier et activez « {@site-lock} ». Pages, images et fichiers sont chiffrés sur votre appareil avant l’envoi.
Donnez le mot de passe à vos lecteurs. Chaque navigateur le demande une fois. Les adresses et le nom du site restent visibles.
@ focus
# Concentration, ambiance et bien-être
Le mode zen [Ctrl+Shift+Z] ouvre une page calme avec un minuteur ; choisissez la durée.
L’ambiance {CloudSun} ajoute pluie, neige et musique douce. Méditation {Flower2}, Humeur {SmilePlus} et Habitudes {ListChecks} aident à prendre soin de vous.
Le compagnon {PawPrint} vous tient compagnie et réagit à vos gestes ; désactivez-le dans Réglages › {@stab-companion}.
@ habits
# Suivre une habitude
Ajoutez une habitude, choisissez ses jours et notez le résultat du jour.
Les statistiques comparent votre série aux semaines passées.
@ mood
# Noter votre humeur
Choisissez comment vous allez aujourd’hui et ajoutez un mot sur la journée.
Relisez les entrées passées pour comparer.
@ meditation
# Respiration guidée et méditation
Choisissez un exercice de respiration ou un minuteur silencieux et sa durée.
Commencez et suivez les indications, ou laissez le temps passer.
@ music
# Mélanger des sons, écouter hors ligne, minuterie
Ouvrez le mélangeur et choisissez un fond. Ajoutez pluie ou pages tournées, réglez chaque volume et gardez votre mélange.
Prenez un morceau hors ligne pour lire et réglez la minuterie de sommeil. Vos chansons voyagent avec le coffre synchronisé.
@ sync
# Synchroniser vos appareils
Dans Réglages › {@stab-sync}, connectez Google Drive, WebDAV (Nextcloud et autres) ou GitHub et choisissez le dossier du coffre.
Tout se fait seul après les changements. Une barre montre chaque fichier ; {X} arrête après le fichier en cours et le reste passe la fois suivante.
Une note modifiée sur deux appareils porte la marque {GitMerge} dans la liste. Cliquez pour garder une version, choisir changement par changement ou tout garder à la suite.
@ web
# La version web
Ouvrez rezanoel.ir/nosidian/app dans un navigateur pour travailler sur les coffres de Google Drive ou GitHub.
Installez-la depuis le menu du navigateur ; une copie reste pour lire hors ligne.
@ history
# Historique et mises à jour
Le panneau Historique {History} à droite garde les anciennes versions ; ouvrez-en une pour comparer ou la reprendre.
NoSidian cherche les mises à jour et propose de les installer (Réglages › {@stab-you}).
@ conflicts
# Résoudre les conflits de synchronisation
Ouvrez un conflit et comparez la version locale et la distante. Copiez ce qu’il faut dans la note réunie.
Relisez avant d’enregistrer, synchronisez encore et vérifiez que le conflit a disparu.
@ note-backup
# Sauvegarder un coffre et restaurer une note
L’export du coffre fait une sauvegarde. Dans l’historique d’une note, enregistrez son état ou comparez des versions.
Si une synchronisation a retiré des fichiers, restaurez-les depuis les réglages de synchronisation.
@ encryption
# Chiffrer ce qui est dans le cloud
Dans Réglages › {@stab-sync}, ouvrez « {@sync-seal} » et choisissez un mot de passe. Noms et contenus sont chiffrés avant de quitter votre appareil.
Saisissez le même mot de passe sur vos autres appareils. Mettez d’abord NoSidian à jour partout.
! Notez le mot de passe en lieu sûr. Personne ne peut le retrouver pour vous.
@ shared-vault
# Partager un coffre
Avec GitHub, ouvrez « {@sync-share} » et invitez par nom d’utilisateur. Les personnes acceptent puis choisissent le coffre dans leur application.
Avec WebDAV, partagez le dossier NoSidian de votre serveur. Google Drive ne sert qu’un seul compte.
@ appearance
# Thèmes, styles de note et disposition
Choisissez un thème et une couleur. Noël et Matrix ont leurs icônes et leurs détails.
Le style de note accorde polices, titres, listes et citations.
La densité resserre ou aère lignes et boutons. Les dispositions de concentration choisissent les parties visibles ; changez chacune à votre goût.
Pour l’aspect le plus léger, coupez le fond animé.
@ features
# Activer ou couper des fonctions
Choisissez un niveau ou Pratique des langues pour activer ensemble vidéos, cartes et tableau de bord.
Plus bas, chaque fonction a son interrupteur ; l’ensemble devient personnalisé. Cherchez, filtrez et groupez la liste.
@ access
# Langues et accessibilité
NoSidian parle 14 langues ; celles écrites de droite à gauche retournent toute la fenêtre.
Mode lecteur d’écran, mouvement réduit, annonces parlées et texte plus grand sont dans Réglages › {@stab-access}.
@ vault-settings
# Des réglages propres à chaque coffre
Activez les réglages par coffre. Choisissez le coffre à copier, puis apparence, écriture ou fonctions.
Les groupes choisis remplacent ceux du coffre actuel. Langue et accessibilité valent partout.
@ academia
# Dark Academia, photos et thèmes du système
Dans Apparence, choisissez Dark Academia de jour, de nuit ou selon le système, avec bibliothèque, bureau, astrolabe ou votre photo.
Réglez le grain du papier et les bougies, puis regardez une note et l’accueil. Noël suit aussi le système.
@ bars
# Vos boutons et vos gestes
Dans Réglages › {@stab-bars}, choisissez les boutons au-dessus d’une note et leur ordre. Retirez ce qui ne sert pas.
Sur le téléphone, choisissez la barre du bas et l’effet d’un balayage depuis le côté ou d’une page tirée vers le bas.
Glissez les icônes de la barre latérale pour les ranger ; les boutons des plugins s’y placent aussi.
@ simple-mode
# Seulement ce qu’a Obsidian
Activez « {@simple-mode} » dans Réglages › {@stab-obsidian}. Cartes, étagère, habitudes, concentration et compagnon s’effacent.
Rien n’est supprimé. Coupez-le et tout revient comme avant.
@ ob-plugins
# Plugins Obsidian
Dans Réglages › {@stab-community}, parcourez les plugins, installez-en un et activez-le. Ceux de votre coffre y sont aussi.
Ses commandes sont dans la palette, son bouton dans la barre d’outils et ses options sur la même page.
Les plugins qui ont besoin de programmes de l’ordinateur, comme Git, ne marchent pas. Un plugin lit et modifie vos notes : n’installez que ceux en qui vous avez confiance.
@ ob-themes
# Thèmes Obsidian
Lancez « {@ob-browse-themes} » et choisissez. Le thème habille toute l’application comme dans Obsidian ; ceux de NoSidian attendent que vous le coupiez.
Les thèmes du dossier .obsidian/themes y sont aussi. Si le thème a des options, elles sont en dessous.
@ ob-snippets
# Extraits CSS
Les extraits de .obsidian/snippets marchent tels quels : dossiers colorés, bannières, encadrés personnels et le reste. Activez chacun dans Réglages › {@stab-obsidian}.
Une note peut avoir son allure : donnez-lui la propriété cssclasses et utilisez cette classe dans un extrait.
@ ob-links
# Des liens qui ouvrent NoSidian
« {@copy-app-link} » donne une adresse qui ouvre la note depuis n’importe quelle application.
NoSidian peut aussi répondre aux liens obsidian://, et vos raccourcis continuent de marcher. Activez-le dans Réglages › {@stab-obsidian}.
@ ai
# Connecter un assistant IA
Dans Réglages › {@stab-ai}, des assistants comme Claude peuvent lire et modifier votre coffre par MCP, avec votre accord à chaque changement.
@ dev
# Terminal, plugins et raccourcis
Ouvrez le terminal avec [Ctrl+\`]. Écrivez vos plugins dans Réglages › {@stab-advanced} et mettez-les dans la barre d’outils.
Changez tout raccourci dans Réglages › {@stab-hotkeys}.
@ phone
# Sur votre téléphone
La barre du bas porte les boutons de votre choix et Plus mène au reste ; un appui long sur un élément ouvre son menu.
Le bouton Retour ferme d’abord menus et panneaux, puis revient en arrière.
Partagez une page ou un texte d’une autre application vers NoSidian pour le garder.
@ connections
# Accès MCP et nouveau jeton
Sur ordinateur, ouvrez la connexion MCP, choisissez lecture seule et copiez la configuration dans votre programme.
Testez en demandant le titre d’une note. Un nouveau jeton déconnecte tout le monde ; mettez à jour seulement ceux que vous utilisez.
@ import-apps
# Reprendre les notes d’une autre application
Lancez « {@import-apps} » et choisissez Notion, Evernote, OneNote, Google Keep, Apple Notes, Roam, Logseq, un tableau CSV ou de simples pages.
La page explique comment exporter depuis chacune. Choisissez le fichier ; tout va dans un nouveau dossier, avec images et liens si l’export les contient.
@ clipper
# Garder des pages depuis le navigateur
Dans Réglages › {@stab-files}, choisissez « {@clip-save} », décompressez le fichier et chargez-le dans la page des extensions du navigateur.
Son bouton garde une page, une sélection ou vos surlignages comme note.
@ cli
# Le coffre dans un terminal
Dans Réglages › {@stab-advanced}, activez « {@cli-title} » et ajoutez-la au terminal. Essayez ensuite nosidian-cli help.
Tant que l’application est ouverte, vos scripts lisent, cherchent, créent et modifient des notes. Les commandes sont celles d’Obsidian.
@ devices
# Sur chacun de vos appareils
NoSidian marche sous Windows, Linux et Android, et dans le navigateur. Les notes sont partout les mêmes.
Le terminal, la ligne de commande et le lecteur web demandent un ordinateur. Les téléphones ont les widgets, le partage et les notes rapides.
Sur iPhone ou iPad, ouvrez la version web et ajoutez-la à l’écran d’accueil.
`;export{e as default};
