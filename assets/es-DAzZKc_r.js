const a=`@ vaults
# Bóvedas: donde viven tus notas
Una bóveda es una carpeta de notas en Markdown. Crea una o abre una carpeta que ya tengas (también una de Obsidian) desde la primera pantalla.
Cambia de bóveda con su nombre, abajo en la barra lateral izquierda {Library}. Cada bóveda guarda sus pestañas, su disposición y sus ajustes.
Las notas son archivos .md normales y siguen siendo tuyas: ábrelas con cualquier editor o haz copias como con cualquier carpeta.
! Prueba la bóveda de ejemplo para explorar todo sin tocar tus notas.
@ layout
# Orientarse en la ventana
La barra de título tiene cuatro botones: Archivos {FolderOpen}, Recientes {Clock}, Buscar {Search} y Destacados {Star}. Un clic abre la sección en la barra lateral izquierda y otro la cierra.
Haz clic derecho en esos botones para ocultar alguno o cambiarlo de sitio.
La barra de herramientas del borde reúne tus herramientas (panel, grafo, tarjetas, calendario y más). Arrástralas para ordenarlas y haz clic derecho para elegir cuáles se ven.
Encima de esa barra cuelga una pestañita {ChevronsUp} (aparece al pasar el ratón). Con ella ocultas la barra por completo y la recuperas.
{PanelLeft} y {PanelRight} abren y cierran las barras laterales; arrastra sus bordes para cambiar el ancho.
@ notes
# Crear y ordenar notas
En la barra de Archivos tienes: nota nueva {FilePlus}, carpeta nueva {FolderPlus}, orden {ArrowUpDown}, qué muestra cada fila {SlidersHorizontal}, mostrar la nota abierta {Crosshair} y plegar todas las carpetas {ChevronsDownUp}.
También puedes pulsar [Ctrl+N] para una nota nueva y [Ctrl+Shift+N] para una carpeta.
Arrastra notas a las carpetas para moverlas. Con el clic derecho cambias el nombre, duplicas, destacas, eliges icono y color o eliminas.
Suelta archivos del ordenador sobre una carpeta para copiarlos a la bóveda.
@ editor
# Escribir con vista previa en vivo
Con la vista previa en vivo, la nota se ve como la página terminada: títulos a su tamaño, negrita, enlaces y listas con viñetas.
Haz clic en una línea para editarla: solo esa línea muestra su Markdown (por ejemplo ## antes de un título). Al pasar a otra, vuelve a verse terminada.
Cambia de vista en la barra de título: editor [Ctrl+Alt+1], dividida [Ctrl+Alt+2] (editor y lector juntos) o lector [Ctrl+Alt+3].
La barra de formato añade negrita, títulos, listas, tablas, fórmulas y avisos. Escribe / al empezar una palabra para ver la lista rápida de bloques.
Si prefieres Markdown puro en todas partes, desactiva la vista previa en vivo en Ajustes › {@stab-editor}.
@ write-keys
# Atajos para escribir
Los habituales son como en Obsidian: [Ctrl+B] negrita, [Ctrl+I] cursiva, [Ctrl+K] enlace, [Ctrl+L] casilla (otra vez para marcarla), [Ctrl+/] comentario.
Los demás usan teclas libres y están en la lista de abajo. Solo funcionan mientras escribes en una nota.
Después de añadir una lista, casilla, título o aviso, el cursor queda justo detrás, listo para escribir.
Cámbialos en Ajustes › {@stab-hotkeys}, en la parte de escritura.
@ tables-callouts
# Tablas, avisos y resaltado de colores
Añade una tabla con {Table} o [Alt+T] y elige el tamaño en la cuadrícula. Tab pasa a la celda siguiente y Enter baja una fila. Haz clic derecho en una celda para filas, columnas y alineación.
Los avisos {MessageSquareQuote} muestran un icono y su tipo, o un título tuyo escrito después del tipo: > [!todo] Antes del viernes.
Resalta con {Highlighter} o [Alt+H]. La flechita elige el color, que se queda hasta que elijas otro. [Alt+Shift+H] pasa al color siguiente.
@ navigate
# Volver atrás, cambiar de pestaña, ancho del texto
Las flechas al inicio de la nota van atrás y adelante por lo que has abierto, como en un navegador. Los botones laterales del ratón hacen lo mismo.
Gira la rueda sobre las pestañas para recorrerlas. Deja el ratón sobre una para ver su nota.
El ancho de lectura mantiene el texto en una columna centrada; desactívalo en el menú {Ellipsis} de la nota o ajusta la columna en Ajustes › {@stab-editor}.
@ links
# Enlazar notas
Escribe [[ y elige una nota. Escribe @ para enlazar a una persona.
Arrastra una nota de la lista al texto: se enlaza como [[Nombre]] en esa línea. Arrastra una imagen o un PDF para insertarlo.
Haz clic en un enlace para abrir la nota o deja el ratón encima para verla. El panel Enlaces {Link} de la derecha muestra qué apunta aquí y a qué apunta esta nota.
Si cambias el nombre de una nota, todos sus enlaces se actualizan.
@ heading-folds
# Plegar por títulos
Activa el plegado por títulos en el editor. Escribe # o ### con un espacio y un título, y debajo el texto.
La flecha junto a un título oculta todo hasta el siguiente título del mismo nivel o superior. Púlsala otra vez para abrir la sección.
En el lector, los subtítulos cerrados siguen cerrados al abrir el principal.
@ templates
# Plantillas y carpetas
Crea una plantilla en Ajustes y elige la carpeta de destino y el patrón del nombre.
Añade una fecha o una pregunta. Al insertarla en una nota, responde a lo que pide.
Asigna una plantilla a una carpeta para que sus notas nuevas tengan la misma estructura.
@ pdf
# Resaltar un PDF y citarlo
Abre un PDF de la bóveda y elige el resaltador. Arrastra sobre el texto o deja una nota en la página.
Abre la lista de anotaciones para volver a un pasaje. Con la cita, el fragmento pasa a una nota.
@ templater
# Fechas dinámicas y scripts de Templater
Pon {{date+7}} en un plan semanal e inserta la plantilla: verás la fecha de la próxima semana. Usa una pregunta para elegir una etiqueta.
Si tienes plantillas de Templater, prueba expresiones como <% tp.file.title %> en una nota de prueba. Los scripts empiezan con <%* y terminan con %>.
@ attachments
# Ver todos los archivos y alinear imágenes
Activa Mostrar todos los archivos para ver imágenes, música y CSS junto a las notas.
Pon el cursor en una imagen y elige izquierda, centro o derecha en la barra de formato. Compruébalo en el lector.
@ settings-map
# Dónde está cada ajuste
Abre los ajustes con {Settings} o [Ctrl+,] y escribe una palabra en el buscador. Cada opción se encuentra por lo que hace.
Cada página de la izquierda trata un tema. En las largas, los botones de arriba llevan a sus partes.
«{@stab-bars}» reúne los botones, la barra inferior y los gestos. «{@stab-obsidian}» reúne todo para quien viene de Obsidian.
@ use-obsidian
# Venir de Obsidian
Abre tu bóveda de Obsidian tal como está. NoSidian solo lee la carpeta .obsidian, así que puedes usar los dos programas con las mismas notas.
Al abrirla por primera vez, elige qué traer: ajustes, atajos, marcadores, tipos de propiedad, fragmentos CSS y colores del grafo. Después está en Ajustes › {@stab-obsidian}.
Activa tus plugins y tu tema. Si no quieres nada más de lo que conoces, usa «{@simple-mode}».
@ use-student
# Para clase y universidad
Una carpeta por asignatura y una nota por clase. Graba la lección en la nota y añade fotos de la pizarra.
Escribe lo importante como pregunta :: respuesta. Se convierten en tarjetas y NoSidian te dice cada día cuáles repasar.
Pon los exámenes en el calendario, estudia con el temporizador {Timer} y cita tus PDF directamente en las notas.
@ use-writer
# Para escribir libros y textos
Una nota por capítulo o escena, con enlaces a las notas de personajes y lugares.
Escribe a pantalla completa [Ctrl+Shift+Z]. El esquema muestra la estructura y el historial {History} recupera un borrador anterior.
Dale a cada capítulo una propiedad de estado y mira todo el libro como tabla o tablero en una base. Al terminar, exporta a PDF o HTML.
@ use-research
# Para investigar
Guarda páginas con la extensión del navegador o como marcadores {Bookmark} y resalta los PDF; cada cita conserva el enlace a su página.
Una idea por nota, unidas con [[enlaces]]. El grafo {Network} muestra cuáles van juntas.
Lista tus fuentes en una base con autor, año y estado, y busca en todo a la vez.
@ use-projects
# Para el trabajo y los proyectos
Abre una carpeta como proyecto {FolderKanban}. Las tareas de sus notas aparecen en un tablero, una línea de tiempo y una lista.
Toma actas con una plantilla y enlaza a los asistentes con @.
Guarda un espacio de trabajo para cada tipo de tarea y se abrirán juntas las pestañas y paneles que necesitas.
@ use-languages
# Para aprender un idioma
Mira un vídeo de YouTube en Práctica de idiomas, guarda las frases que te gusten y practícalas escuchando, hablando y con dictado.
Cada frase guardada puede ser una tarjeta con su fragmento de vídeo. Repasa cada día las que tocan.
Pon un objetivo diario y deja la práctica en el panel para ver cómo vas.
@ use-journal
# Para el diario y el día a día
Abre la nota de hoy con [Alt+D] o desde el calendario y deja que una plantilla te haga las mismas preguntas cada noche.
Registra hábitos {ListChecks} y ánimo {SmilePlus}, y mira las estadísticas al cabo de unas semanas.
En el teléfono, una nota rápida o de voz entra en la nota de hoy sin abrir nada más.
@ use-reader
# Para lectores y cinéfilos
Añade libros, películas y series al estante {Film} con portada, personas, puntuación y tu opinión.
Ordena lo que viene después y marca lo que hay que leer o ver antes.
Cada título es también una nota: enlázalo con quien te lo recomendó y cítalo donde quieras.
@ use-knowledge
# Para un segundo cerebro
Elige un sistema en Ajustes › {@stab-organize}: carpetas PARA para proyectos y áreas, o números Zettelkasten para ideas sueltas.
Atrapa ideas con una nota rápida y ordénalas una vez por semana. Une las que dicen lo mismo y divide las que crecieron demasiado.
Las notas con etiqueta de repaso vuelven cuando toca, y las buenas ideas no se pierden.
@ use-team
# Para la familia o un equipo
Pon una bóveda en un repositorio de GitHub o una carpeta WebDAV compartida e invita a los demás. Cada uno trabaja en su aplicación.
Si dos personas cambian la misma nota, se conservan las dos versiones hasta que alguien elija.
Listas, recetas, viajes y papeles de casa encajan bien en una bóveda compartida.
@ use-site
# Para un blog o un portafolio
Elige las notas que quieres mostrar y un diseño, y publica en GitHub Pages o en tu servidor.
Los enlaces entre notas publicadas funcionan y las notas privadas se quedan fuera.
Si el sitio es solo para algunas personas, ponle una contraseña.
@ panes
# Pestañas, paneles divididos y ventanas
[Ctrl+clic] abre un enlace en una pestaña nueva. De [Ctrl+1] a [Ctrl+8] eliges una pestaña y [Ctrl+9] va a la última.
Divide la página con [Ctrl+\\] o arrastra una pestaña a un borde. Cada panel tiene sus pestañas, y apiladas quedan una al lado de otra como hojas.
Con el clic derecho abres una pestaña en su propia ventana o la fijas.
@ editor-extras
# Varios cursores, ortografía y teclas de Vim
[Alt+clic] añade otro cursor para escribir en varios sitios a la vez.
Elige los idiomas del corrector en los ajustes del editor. Haz clic derecho en una palabra marcada para ver sugerencias o añadirla a las tuyas.
Quien conoce Vim puede activar allí sus teclas.
@ composer
# Unir y dividir notas
Con «{@composer-merge}» en la paleta de comandos, dos notas pasan a ser una. Los enlaces a la antigua se actualizan y ella va a la papelera.
Selecciona texto y usa «{@composer-extract}», o hazlo con un apartado entero. En su lugar queda un enlace.
En los ajustes eliges qué queda y una plantilla para el texto que se mueve.
@ recorder
# Grabar audio en una nota
Elige «{@recorder-start}» en el menú contextual o en la paleta de comandos. Abajo tienes pausa, parar y descartar.
Al parar, el archivo se guarda en la bóveda y aparece un reproductor al final de la nota.
@ quick-note
# Notas rápidas, de voz y compartir
[Ctrl+Alt+Q] abre un cuadro pequeño en cualquier parte. Escribe, elige el destino y sigue con lo tuyo.
En Android, mantén pulsado el icono de la aplicación o añade el botón a los ajustes rápidos del teléfono.
Comparte texto, enlaces, imágenes o archivos desde otra aplicación con NoSidian y elige la nota que los recibe.
@ export-notes
# Imprimir, PDF y otras exportaciones
Clic derecho en una nota: «{@export-print}», Markdown o HTML. El PDF se ve como el lector.
La paleta de comandos también guarda toda la bóveda como una aplicación HTML que se abre en cualquier navegador sin NoSidian.
@ search
# Buscar, etiquetas y apertura rápida
Abre Buscar {Search} o pulsa [Ctrl+Shift+F]. Usa tag:work, path:Projects, title:plan, "palabras exactas" y -palabra para excluir.
Pasa el panel a Etiquetas {Tags} para ver cada #etiqueta y sus notas.
[Ctrl+O] salta a cualquier nota por su nombre y [Ctrl+P] abre la paleta con todas las acciones.
@ daily
# Notas diarias y calendario
El calendario {Calendar} está en la barra de herramientas. Haz clic en un día para abrir o crear su nota; los días con notas llevan marca.
{CalendarDays} abre la nota de hoy. Elige carpeta, formato del nombre (también calendario persa) y plantilla en Ajustes › {@stab-daily}.
Activa las tareas diarias para que las del día se añadan al abrir la nota.
@ properties
# Propiedades
Están encima del texto: etiquetas, fechas, estado, enlaces y lo que añadas con {Plus} Añadir propiedad.
Se guardan como YAML al principio del archivo, así otros programas las leen.
El grafo puede unir notas con el mismo valor, como un mismo autor.
@ boards
# Mapas mentales, tableros, lienzos y diapositivas
Cualquier nota puede verse como mapa mental {Workflow} (con sus títulos y listas) o tablero Kanban {Columns3} (con sus listas). Los cambios se escriben en la nota.
Crea un lienzo {Shapes} para tarjetas y flechas, o una pizarra para dibujar a mano.
[Ctrl+Shift+S] presenta la nota como diapositivas; cada --- empieza una nueva.
@ graph
# El grafo de conocimiento
[Ctrl+G] muestra cada nota como un punto y cada enlace como una línea.
Filtra por carpeta o etiqueta, colorea grupos y activa los enlaces por propiedades.
Con el modo de enlace unes dos notas directamente en el grafo.
@ calendar-sync
# Google Calendar y notas con fecha
Conecta Google Calendar en los ajustes del calendario y elige qué eventos y tareas se ven.
Abre un día, elige una plantilla y revisa la carpeta. Las fechas de la plantilla siguen el día elegido.
@ bookmarks
# Guardar una página para leer sin conexión
Pega un enlace en Marcadores y ponle etiquetas. Si se guardó el texto, puedes leerlo sin conexión.
Añade comentarios y convierte el marcador en nota. El original pasa al archivo.
@ calendar-templates
# Nombres de notas diarias y recorrido por fechas
Elige calendario gregoriano, persa o ambos. La vista previa muestra el nombre antes de crear notas.
Elige un día para ver sus notas, también las creadas en esa fecha. Con una plantilla creas otra para ese día.
@ canvas-export
# Exportar un lienzo como PNG o SVG
Abre el lienzo y elige Exportar. PNG va bien para mensajes y SVG para diagramas que quieras ampliar.
Abre el archivo y comprueba que se ven las tarjetas y las flechas.
@ search-more
# Búsquedas precisas
Escribe file:, path:, tag:, line:(dos palabras), section:(dos palabras), task-todo: o [status:done] para decir dónde buscar. El botón junto al buscador los muestra todos.
Un - delante de una palabra la excluye, OR entre dos busca cualquiera, y /…/ es una expresión regular.
Pon una búsqueda en un bloque de código query y sus resultados estarán siempre al día en la nota.
@ bases
# Bases: tus notas en una tabla
Usa «{@base-new}». Cada fila es una nota y cada columna una propiedad; lo que escribes en una celda se guarda en esa nota.
Añade filtros, orden y fórmulas, y cambia entre tabla, tarjetas, lista y tablero.
Pon una base dentro de una nota con «{@base-insert}». Las bases de Obsidian también se abren aquí.
@ workspaces
# Espacios de trabajo: guarda la disposición
Coloca pestañas y paneles para un tipo de trabajo y usa «{@workspace-save-current}».
Recupérala en «{@workspace-manage}». Los espacios viajan con la bóveda a tus otros ordenadores.
@ side-panels
# Mover paneles y dejar una nota al lado
Arrastra el icono de un panel a la otra barra lateral o a otro lugar de la fila.
«{@panel-keep-note}», en el menú de una pestaña, deja esa nota junto a todo lo que abras.
Los comandos de esquema, enlaces y grafo vinculados abren un panel que sigue siempre a una misma nota.
@ trash
# Archivos eliminados y ocultos
Lo eliminado espera en «{@trash-title}». Míralo y devuélvelo a su sitio o bórralo para siempre.
En Ajustes › {@stab-files} eliges adónde va lo eliminado y qué carpetas no salen en búsquedas, enlaces ni grafo.
@ web-viewer
# Páginas web junto a tus notas
Abre una página con «{@web-open}» y déjala al lado de tu nota. La vista de lectura deja solo el artículo.
«{@web-save-note}» guarda el texto en la bóveda. Un ajuste abre aquí también los enlaces de las notas.
! El visor web es de la aplicación de escritorio.
@ flashcards
# Tarjetas y repaso espaciado
Escribe tarjetas en cualquier nota: pregunta :: respuesta, término ::: definición (en ambos sentidos), {{c1::texto oculto}} para huecos, o una pregunta, una línea ?? y la respuesta debajo.
Los mazos siguen tus carpetas: una carpeta incluye las suyas; ábrela con {ChevronRight}. Las etiquetas también forman mazos.
Estudiar {Play} repasa lo pendiente; puntúa cada tarjeta y NoSidian planea la siguiente vez. El menú ⋯ tiene repaso intensivo, inverso y examen.
Buscar y marcar {Highlighter} convierte en tarjetas las palabras ==resaltadas==. Elige en la pestaña de ajustes qué carpetas dan tarjetas.
@ selection-cards
# Una tarjeta a partir de una selección
Selecciona una palabra o frase y pulsa [Ctrl+Shift+L]. Revisa el anverso, la traducción y el ejemplo antes de guardar.
En los ajustes del editor eliges el servicio y el idioma de traducción, o desactivas la traducción automática.
@ scheduling
# Planes de repaso, FSRS y Obsidian SR
Elige un plan en Tarjetas. Con FSRS, fija la retención que buscas y revisa los límites diarios.
Usa una etiqueta de repaso para notas enteras. Lee la nota que toca y puntúa cuánto recordabas.
Con Obsidian Spaced Repetition, revisa las etiquetas y el historial importados y elige si el plan se guarda en las notas.
@ srs-port
# Importar Anki, CSV e historial de repaso
En Tarjetas elige Importar y un mazo de Anki o un archivo CSV. Revisa el mazo de destino antes de estudiar.
Con Obsidian SR, revisa etiquetas y patrones de huecos. Para conservar el plan anterior, mira el historial y elige el algoritmo compatible.
@ decks
# Elegir mazo, adelantar o saltar una tarjeta
Filtra por etiqueta, ordena tus mazos y fija los que más usas.
Para adelantar, elige una tarjeta que no hayas repasado hoy. Durante el repaso, [S] la salta por ahora.
@ language
# Práctica de idiomas
Pega un enlace de YouTube y carga subtítulos SRT o VTT.
Selecciona una frase y guárdala o crea una tarjeta.
Con + la añades a la cola; después empieza la práctica.
@ practice-setup
# Preparar la práctica de idiomas
En Funciones elige Práctica de idiomas para activar el reproductor y las tarjetas. En el panel crea un espacio con la plantilla de idiomas.
En los ajustes de la práctica elige el idioma que oyes y el de la traducción. Puedes cambiarlos en un vídeo concreto.
Elige una carpeta de vocabulario y una etiqueta de tarjetas por idioma. Mira la lista de atajos antes de asignar una tecla.
@ shadowing
# Escuchar, repetir y ajustar los subtítulos
Pulsa el tiempo de una frase para oírla. Ajusta la velocidad y las repeticiones y practica la pronunciación en la pausa.
Si todas las líneas van adelantadas o atrasadas, usa el desfase. En una línea puedes cambiar la traducción, dividirla o unirla con la siguiente.
Sin subtítulos, marca tú el principio y el final y escribe la frase.
@ listening
# Notas de vocabulario y tarjetas de escucha
En Frases, busca una palabra o su significado. Pulsa su tiempo para volver a oír el fragmento.
Edita la frase para añadir un ejemplo, enlazar una nota de vocabulario o crear una. Con las tarjetas activas haces tarjetas de escucha.
Filtra la cola por idioma o fecha. Marca una frase como entendida o prográmala otra vez.
@ hub-language
# Un panel para aprender idiomas
Crea un espacio en el panel y elige Práctica de idiomas. El primer acceso lleva a los vídeos y la nota diaria sirve de diario de práctica.
Apunta un ejemplo nuevo y repasa las tarjetas pendientes. En un espacio que ya tengas, añade el acceso desde su editor.
@ language-more
# Buscar, escribir y contar lo que aprendes
El cuadro de arriba busca en tus vídeos, en lo que se dice en ellos y en tus frases. Desde ahí también puedes buscar en YouTube.
En «{@lp-dictation}» oyes una frase, la escribes y ves qué palabras faltaron. «{@lp-words}» muestra las más repetidas de un vídeo para que las aprendas primero.
Fija cuántos minutos quieres practicar al día; la barra muestra los minutos y frases de hoy.
@ dashboard
# Panel y widgets
[Ctrl+Shift+H] abre el panel: tareas de hoy, calendario, hábitos, ánimo, tarjetas, sincronización y más de un vistazo.
Con el selector {Plus} buscas, ordenas y añades widgets; arrástralos para recolocarlos.
@ projects
# Proyectos
Abre cualquier carpeta como proyecto {FolderKanban}: las tareas de sus notas forman un tablero, una línea de tiempo y una lista.
Pon fechas, prioridad y dependencias; un grafo muestra qué espera a qué.
@ people
# Personas y contactos del teléfono
Ten una nota por persona con foto, contacto, redes, rasgos y relaciones.
En Android, sincroniza Personas con los contactos {Contact}: llega todo, también la foto, y no se cambia nada de lo que escribiste. Una barra muestra cada paso.
@ media
# Libros, películas y marcadores
El estante {Film} lleva tus libros, películas y series con portada, progreso y puntuación, guardados como notas.
Los marcadores {Bookmark} guardan páginas para después, con vista previa y su texto en la nota.
@ shelf-plan
# Qué volver a ver y qué viene después
Cada libro, película o serie está una sola vez en el estante. Si añades uno que ya tienes, NoSidian te lo enseña en vez de duplicarlo.
Abre un título y anota cada vez que lo leíste o viste, con fecha y comentario. Márcalo si quieres repetir y aparecerá en «{@media-again}».
En «{@media-next}» ordena los títulos a tu gusto. Si uno debe ir antes que otro, siempre queda delante.
@ personal-site
# Crear un sitio personal
Elige páginas y notas, prepara la navegación y escoge un diseño.
Mira la vista previa de ordenador y teléfono y revisa las páginas incluidas antes de publicar.
@ site-publish
# Publicar en GitHub Pages
En el editor del sitio revisa la carpeta excluida y la vista en ancho de teléfono.
Elige el repositorio de GitHub y lee las comprobaciones. Sigue el estado y abre la dirección cuando esté lista.
@ site-password
# Una contraseña para tu sitio
En el editor del sitio abre Publicar y activa «{@site-lock}». Las páginas, imágenes y archivos se cifran en tu dispositivo antes de subir.
Envía la contraseña a tus lectores. Cada navegador la pide una vez. Las direcciones y el nombre del sitio siguen a la vista.
@ focus
# Concentración, ambiente y bienestar
El modo zen [Ctrl+Shift+Z] abre una página tranquila con temporizador; elige la duración.
El ambiente {CloudSun} añade lluvia, nieve y música calmada. Meditación {Flower2}, Ánimo {SmilePlus} y Hábitos {ListChecks} te ayudan a cuidarte.
La mascota {PawPrint} te acompaña y reacciona a lo que haces; apágala en Ajustes › {@stab-companion}.
@ habits
# Seguir un hábito
Añade un hábito, elige los días y anota el resultado de hoy.
En las estadísticas comparas tu racha con semanas anteriores.
@ mood
# Registrar tu ánimo
Elige cómo te sientes hoy y añade una nota breve sobre el día.
Mira entradas anteriores para comparar.
@ meditation
# Respiración guiada y meditación
Elige un ejercicio de respiración o un temporizador en silencio y su duración.
Empieza y sigue las indicaciones, o deja que el tiempo corra.
@ music
# Mezclar sonidos, oír sin conexión y temporizador
Abre el mezclador y elige un fondo. Añade lluvia o el paso de páginas, ajusta cada volumen y guarda tu mezcla.
Elige una pista sin conexión para leer y pon el temporizador de sueño. Tus canciones viajan con la bóveda sincronizada.
@ sync
# Sincronizar tus dispositivos
En Ajustes › {@stab-sync} conecta Google Drive, WebDAV (Nextcloud y otros) o GitHub y elige la carpeta de la bóveda.
Funciona sola después de los cambios. Una barra muestra cada archivo; {X} la detiene al terminar el actual y el resto sigue la próxima vez.
Si una nota cambió en dos dispositivos, lleva la marca {GitMerge} en la lista. Haz clic para quedarte con una versión, elegir cambio por cambio o guardarlas todas seguidas.
@ web
# La versión web
Abre rezanoel.ir/nosidian/app en cualquier navegador para trabajar con bóvedas de Google Drive o GitHub.
Instálala como aplicación desde el menú del navegador; guarda una copia para leer sin conexión.
@ history
# Historial de versiones y actualizaciones
El panel Historial {History} de la derecha guarda versiones anteriores; abre una para comparar o recuperarla.
NoSidian busca actualizaciones y te ofrece descargarlas e instalarlas (Ajustes › {@stab-you}).
@ conflicts
# Resolver conflictos de sincronización
Abre un conflicto y compara la versión local y la remota. Copia lo que necesites a la nota unida.
Lee el resultado antes de guardar, sincroniza de nuevo y comprueba que desapareció.
@ note-backup
# Copia de la bóveda y recuperar una nota
Exporta la bóveda para tener una copia. En el historial de una nota guardas el estado actual o comparas versiones.
Si una sincronización quitó archivos, recupéralos en los ajustes de sincronización con la opción de la última vez.
@ encryption
# Cifrar lo que está en la nube
En Ajustes › {@stab-sync} abre «{@sync-seal}» y elige una contraseña. Los nombres y el contenido se cifran antes de salir de tu dispositivo.
Escribe la misma contraseña en tus otros dispositivos. Antes, actualiza NoSidian en todos.
! Apunta la contraseña en un lugar seguro. Nadie puede recuperarla.
@ shared-vault
# Compartir una bóveda
Con GitHub, abre «{@sync-share}» e invita por nombre de usuario. Las personas aceptan y eligen la bóveda en su aplicación.
Con WebDAV, comparte la carpeta NoSidian de tu servidor. Google Drive funciona solo para una cuenta.
@ appearance
# Temas, estilos de nota y disposición
Elige un tema y un color. Navidad y Matrix traen sus propios iconos y detalles.
El estilo de nota combina letra, títulos, listas y citas.
La densidad junta o separa filas y botones. Las disposiciones de concentración deciden qué partes se ven; cambia cualquiera a tu gusto.
Si quieres el aspecto más ligero, desactiva el fondo animado.
@ features
# Activar y desactivar funciones
Elige un nivel o Práctica de idiomas para activar juntos vídeos, tarjetas y panel.
Debajo activas cada función por separado; el conjunto pasa a personalizado. Busca, filtra y agrupa la lista.
@ access
# Idiomas y accesibilidad
NoSidian habla 14 idiomas; los que se escriben de derecha a izquierda giran toda la ventana.
El modo de lector de pantalla, menos movimiento, avisos hablados y texto más grande están en Ajustes › {@stab-access}.
@ vault-settings
# Ajustes distintos en cada bóveda
Activa los ajustes por bóveda. Elige de cuál copiar y selecciona aspecto, escritura o funciones.
Los grupos elegidos sustituyen a los actuales. El idioma y la accesibilidad valen para todas.
@ academia
# Dark Academia, fotos y temas del sistema
En Aspecto elige Dark Academia de día, de noche o según el sistema, con biblioteca, estudio, astrolabio o una foto tuya.
Ajusta la textura del papel y la luz de las velas y míralo en una nota y en el inicio. Navidad también sigue al sistema.
@ bars
# Tus botones y gestos
En Ajustes › {@stab-bars} elige los botones sobre la nota y su orden. Quita los que no usas.
En el teléfono, elige qué lleva la barra inferior y qué pasa al deslizar desde el lado o tirar de la página hacia abajo.
Arrastra los iconos de la barra lateral para ordenarlos; los botones de los plugins también se colocan ahí.
@ simple-mode
# Solo lo que tiene Obsidian
Activa «{@simple-mode}» en Ajustes › {@stab-obsidian}. Las tarjetas, el estante, los hábitos, la concentración y la mascota se apartan.
No se borra nada. Desactívalo y todo vuelve como estaba.
@ ob-plugins
# Plugins de Obsidian
En Ajustes › {@stab-community} explora los plugins, instala uno y actívalo. También aparecen los que ya tiene tu bóveda.
Sus comandos están en la paleta, su botón en la barra de herramientas y sus opciones en la misma página.
Los que necesitan programas del ordenador, como Git, no funcionan. Los plugins leen y cambian tus notas, así que instala solo los de confianza.
@ ob-themes
# Temas de Obsidian
Usa «{@ob-browse-themes}» y elige uno. Cambia toda la aplicación como en Obsidian, por eso los temas de NoSidian descansan hasta que lo desactives.
También salen los de la carpeta .obsidian/themes. Si el tema tiene opciones, están debajo.
@ ob-snippets
# Fragmentos CSS
Los fragmentos de .obsidian/snippets funcionan tal cual: carpetas de colores, banners, avisos propios y lo demás. Activa cada uno en Ajustes › {@stab-obsidian}.
Una nota puede tener su propio aspecto: dale la propiedad cssclasses y usa esa clase en un fragmento.
@ ob-links
# Enlaces que abren NoSidian
«{@copy-app-link}» da una dirección que abre la nota desde cualquier programa.
NoSidian también puede responder a enlaces obsidian://, y así tus accesos siguen funcionando. Actívalo en Ajustes › {@stab-obsidian}.
@ ai
# Conectar un asistente de IA
En Ajustes › {@stab-ai} dejas que asistentes como Claude lean y editen tu bóveda por MCP, con tu permiso en cada cambio.
@ dev
# Terminal, plugins y atajos
Abre la terminal con [Ctrl+\`]. Escribe tus plugins en Ajustes › {@stab-advanced} y ponlos en la barra de herramientas.
Cambia cualquier atajo en Ajustes › {@stab-hotkeys}.
@ phone
# En el teléfono
La barra inferior tiene los botones que elijas y Más lleva al resto; mantén pulsado un elemento para ver su menú.
El botón Atrás cierra primero menús y paneles y luego retrocede.
Comparte una página o un texto desde otra aplicación con NoSidian para guardarlo.
@ connections
# Acceso MCP y cambio de clave
En el escritorio abre la conexión MCP, elige solo lectura y copia la configuración en tu programa.
Pruébala pidiendo el título de una nota. Una clave nueva desconecta a todos; actualiza solo los programas que aún usas.
@ import-apps
# Traer notas de otra aplicación
Usa «{@import-apps}» y elige Notion, Evernote, OneNote, Google Keep, Apple Notes, Roam, Logseq, una tabla CSV o páginas sueltas.
La página explica cómo exportar desde cada una. Elige el archivo; todo va a una carpeta nueva, con imágenes y enlaces si la exportación los trae.
@ clipper
# Guardar páginas desde el navegador
En Ajustes › {@stab-files} elige «{@clip-save}», descomprime el archivo y cárgalo en la página de extensiones del navegador.
Con su botón guardas una página, una selección o lo resaltado como nota.
@ cli
# Usar la bóveda desde la terminal
En Ajustes › {@stab-advanced} activa «{@cli-title}» y añádela a la terminal. Luego prueba nosidian-cli help.
Con la aplicación abierta, tus scripts leen, buscan, crean y cambian notas. Los comandos son los mismos que en Obsidian.
@ devices
# En cada dispositivo
NoSidian funciona en Windows, Linux y Android, y en el navegador. Las notas son las mismas.
La terminal, la línea de comandos y el visor web necesitan un ordenador. Los teléfonos tienen widgets, compartir y notas rápidas.
En un iPhone o iPad, abre la versión web y añádela a la pantalla de inicio.
`;export{a as default};
