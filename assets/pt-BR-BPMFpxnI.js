const a=`@ vaults
# Cofres: onde suas notas ficam
Um cofre é uma pasta de notas em Markdown. Crie um ou abra uma pasta que já existe (um cofre do Obsidian também serve) na primeira tela.
Troque de cofre pelo nome dele, embaixo na barra lateral esquerda {Library}. Cada cofre guarda suas abas, seu layout e seus ajustes.
As notas são arquivos .md comuns e continuam suas: abra em qualquer editor ou faça cópias como em qualquer pasta.
! Experimente o cofre de exemplo para conhecer tudo sem mexer nas suas notas.
@ layout
# Conhecer a janela
A barra de título tem quatro botões: Arquivos {FolderOpen}, Recentes {Clock}, Busca {Search} e Favoritos {Star}. Um clique abre a seção na barra lateral esquerda e outro fecha.
Clique com o botão direito neles para esconder algum ou mudar a ordem.
A barra de ferramentas na lateral reúne suas ferramentas (painel, grafo, cartões, calendário e mais). Arraste para ordenar e use o botão direito para escolher quais aparecem.
Uma abinha {ChevronsUp} fica acima dessa barra (aparece ao passar o mouse). Ela esconde a barra por completo e a traz de volta.
{PanelLeft} e {PanelRight} abrem e fecham as barras laterais; arraste as bordas para mudar a largura.
@ notes
# Criar e organizar notas
No topo de Arquivos há: nova nota {FilePlus}, nova pasta {FolderPlus}, ordem {ArrowUpDown}, o que cada linha mostra {SlidersHorizontal}, mostrar a nota aberta {Crosshair} e recolher todas as pastas {ChevronsDownUp}.
Ou pressione [Ctrl+N] para uma nota e [Ctrl+Shift+N] para uma pasta.
Arraste notas para as pastas. Com o botão direito você renomeia, duplica, favorita, muda ícone e cor ou exclui.
Solte arquivos do computador sobre uma pasta para copiá-los para o cofre.
@ editor
# Escrever com prévia ao vivo
Com a prévia ao vivo, a nota parece a página pronta: títulos no tamanho certo, negrito, links e listas com marcadores.
Clique em uma linha para editar: só ela mostra o Markdown (por exemplo ## antes de um título). Ao passar para outra, volta ao aspecto pronto.
Mude de visão na barra de título: editor [Ctrl+Alt+1], dividida [Ctrl+Alt+2] (editor e leitura lado a lado) ou leitura [Ctrl+Alt+3].
A barra de formatação insere negrito, títulos, listas, tabelas, fórmulas e destaques. Digite / no começo de uma palavra para a lista rápida de blocos.
Se prefere Markdown puro em tudo, desligue a prévia ao vivo em Configurações › {@stab-editor}.
@ write-keys
# Atalhos de escrita
Os mais comuns são os do Obsidian: [Ctrl+B] negrito, [Ctrl+I] itálico, [Ctrl+K] link, [Ctrl+L] caixa de tarefa (de novo para marcar), [Ctrl+/] comentário.
Os outros usam teclas livres e estão na lista abaixo. Só funcionam enquanto você escreve em uma nota.
Depois de inserir lista, caixa, título ou destaque, o cursor já fica no lugar certo para digitar.
Mude qualquer um em Configurações › {@stab-hotkeys}, na parte Escrita.
@ tables-callouts
# Tabelas, destaques e marca-texto colorido
Insira uma tabela com {Table} ou [Alt+T] e escolha o tamanho na grade. Tab vai para a próxima célula e Enter desce uma linha. Botão direito para linhas, colunas e alinhamento.
Os destaques {MessageSquareQuote} mostram um ícone e o tipo, ou um título seu escrito depois do tipo: > [!todo] Até sexta.
Marque com {Highlighter} ou [Alt+H]. A setinha escolhe a cor, que fica até você escolher outra. [Alt+Shift+H] passa para a próxima cor.
@ navigate
# Voltar, trocar de aba, largura do texto
As setas no começo da nota vão e voltam como em um navegador. Os botões laterais do mouse fazem o mesmo.
Gire a roda sobre as abas para percorrê-las. Pare o mouse em uma aba para ver a nota dela.
A largura de leitura mantém o texto em uma coluna central; desligue no menu {Ellipsis} da nota ou ajuste a coluna em Configurações › {@stab-editor}.
@ links
# Ligar notas
Digite [[ e escolha uma nota. Digite @ para ligar uma pessoa.
Arraste uma nota da lista para o texto: ela vira [[Nome]] naquela linha. Arraste uma imagem ou PDF para incorporar.
Clique em um link para abrir a nota ou pare o mouse para ver a prévia. O painel Links {Link} à direita mostra o que aponta para cá e para onde esta nota aponta.
Renomeie uma nota e todos os links para ela são atualizados.
@ heading-folds
# Recolher por títulos
Ligue o recolhimento por títulos no editor. Digite # ou ### com um espaço e um título e o texto embaixo.
A seta ao lado de um título esconde tudo até o próximo do mesmo nível ou acima. Aperte de novo para abrir.
Na leitura, os subtítulos fechados continuam fechados quando você reabre o principal.
@ templates
# Modelos e padrões por pasta
Crie um modelo em Configurações e escolha a pasta de destino e o padrão do nome.
Inclua uma data ou uma pergunta. Ao inserir em uma nota, responda.
Dê um modelo a uma pasta para que as notas novas tenham a mesma estrutura.
@ pdf
# Marcar um PDF e citar
Abra um PDF do cofre e escolha o marca-texto. Arraste sobre o texto ou deixe uma nota na página.
A lista de anotações leva de volta ao trecho. A citação manda o trecho para uma nota.
@ templater
# Datas dinâmicas e scripts do Templater
Coloque {{date+7}} em um plano da semana e insira o modelo: aparece a data da semana seguinte. Uma pergunta serve para escolher uma etiqueta.
Em um modelo do Templater, teste expressões como <% tp.file.title %> em uma nota de teste. Scripts começam com <%* e terminam com %>.
@ attachments
# Ver todos os arquivos e alinhar imagens
Ligue Mostrar todos os arquivos para ver imagens, músicas e CSS junto das notas.
Ponha o cursor em uma imagem e escolha esquerda, centro ou direita na barra. Confira na leitura.
@ settings-map
# Onde fica cada ajuste
Abra as configurações com {Settings} ou [Ctrl+,] e digite uma palavra na busca. Cada opção é encontrada pelo que faz.
Cada página à esquerda trata de um assunto. Nas longas, os botões do topo levam às partes.
“{@stab-bars}” tem os botões, a barra de baixo e os gestos. “{@stab-obsidian}” tem tudo para quem vem do Obsidian.
@ use-obsidian
# Vindo do Obsidian
Abra seu cofre do Obsidian como ele está. O NoSidian só lê a pasta .obsidian, então dá para usar os dois apps nas mesmas notas.
Na primeira vez, escolha o que trazer: ajustes, atalhos, favoritos, tipos de propriedade, snippets e cores do grafo. Depois fica em Configurações › {@stab-obsidian}.
Ligue seus plugins e seu tema. Se não quer nada além do que conhece, use “{@simple-mode}”.
@ use-student
# Para a escola e a faculdade
Uma pasta por matéria e uma nota por aula. Grave a aula na nota e inclua fotos do quadro.
Escreva os pontos importantes como pergunta :: resposta. Viram cartões, e o NoSidian diz a cada dia quais revisar.
Coloque as provas no calendário, estude com o temporizador {Timer} e cite os PDFs direto nas notas.
@ use-writer
# Para quem escreve
Uma nota por capítulo ou cena, com links para as notas de personagens e lugares.
Escreva em tela cheia [Ctrl+Shift+Z]. A estrutura mostra a ordem do texto e o histórico {History} traz um rascunho antigo.
Dê a cada capítulo uma propriedade de status e veja o livro todo em tabela em uma base. No fim, exporte em PDF ou HTML.
@ use-research
# Para pesquisa
Guarde páginas com a extensão do navegador ou como favoritos {Bookmark} e marque os PDFs; cada citação mantém o link da página.
Uma ideia por nota, unidas por [[links]]. O grafo {Network} mostra quais andam juntas.
Liste suas fontes em uma base com autor, ano e status, e busque em tudo de uma vez.
@ use-projects
# Para trabalho e projetos
Abra uma pasta como projeto {FolderKanban}. As tarefas das notas aparecem em quadro, linha do tempo e lista.
Faça atas com um modelo e ligue quem participou com @.
Salve um espaço de trabalho para cada tipo de atividade e as abas e painéis certos abrem juntos.
@ use-languages
# Para aprender um idioma
Veja um vídeo do YouTube em Prática de idiomas, guarde as frases de que gosta e treine ouvindo, falando e com ditado.
Cada frase guardada pode virar um cartão com o próprio trecho. Revise todo dia os que vencem.
Defina uma meta diária e deixe a prática no painel para ver seu progresso.
@ use-journal
# Para diário e dia a dia
Abra a nota de hoje com [Alt+D] ou pelo calendário e deixe um modelo fazer as mesmas perguntas toda noite.
Registre hábitos {ListChecks} e humor {SmilePlus} e olhe as estatísticas depois de algumas semanas.
No celular, uma nota rápida ou de voz entra na nota de hoje sem abrir mais nada.
@ use-reader
# Para quem ama livros e filmes
Inclua livros, filmes e séries na estante {Film} com capa, pessoas, nota e opinião.
Ordene os próximos e marque o que precisa ser lido ou visto antes.
Cada título também é uma nota: ligue a quem indicou e cite onde quiser.
@ use-knowledge
# Para um segundo cérebro
Escolha um sistema em Configurações › {@stab-organize}: pastas PARA para projetos e áreas, ou números Zettelkasten para ideias soltas.
Capture ideias com uma nota rápida e organize uma vez por semana. Junte as repetidas e divida as que cresceram demais.
Notas com etiqueta de revisão voltam na hora certa, e boas ideias não se perdem.
@ use-team
# Para a família ou uma equipe
Ponha um cofre em um repositório do GitHub ou em uma pasta WebDAV compartilhada e convide os outros. Cada um usa o próprio app.
Se duas pessoas mudam a mesma nota, as duas versões ficam até alguém escolher.
Listas, receitas, viagens e papéis da casa cabem bem em um cofre compartilhado.
@ use-site
# Para um blog ou portfólio
Escolha as notas que quer mostrar e um design, e publique no GitHub Pages ou no seu servidor.
Links entre notas publicadas funcionam e as notas privadas ficam de fora.
Se o site é só para algumas pessoas, coloque uma senha.
@ panes
# Abas, painéis divididos e janelas
[Ctrl+clique] abre um link em nova aba. De [Ctrl+1] a [Ctrl+8] você escolhe uma aba e [Ctrl+9] vai para a última.
Divida a página com [Ctrl+\\] ou arraste uma aba para a borda. Cada painel tem suas abas; empilhadas, ficam lado a lado como folhas.
Com o botão direito você abre a aba em uma janela própria ou a fixa.
@ editor-extras
# Vários cursores, ortografia e teclas do Vim
[Alt+clique] adiciona um cursor para escrever em vários lugares ao mesmo tempo.
Escolha os idiomas do corretor nos ajustes do editor. Botão direito em uma palavra marcada mostra sugestões ou a inclui nas suas.
Quem conhece o Vim pode ligar as teclas dele ali mesmo.
@ composer
# Juntar e dividir notas
Com “{@composer-merge}”, na paleta de comandos, duas notas viram uma. Os links para a antiga são atualizados e ela vai para a lixeira.
Selecione um texto e use “{@composer-extract}”, ou faça isso com uma seção inteira. No lugar fica um link.
Nos ajustes você escolhe o que fica e um modelo para o texto movido.
@ recorder
# Gravar áudio em uma nota
Escolha “{@recorder-start}” no menu do botão direito ou na paleta. Embaixo há pausar, parar e descartar.
Ao parar, o arquivo fica no cofre e um player aparece no fim da nota.
@ quick-note
# Notas rápidas, notas de voz e compartilhar
[Ctrl+Alt+Q] abre uma caixinha em qualquer parte do app. Escreva, escolha o destino e continue.
No Android, segure o ícone do app ou adicione o bloco às configurações rápidas do celular.
Compartilhe texto, links, imagens ou arquivos de outro app com o NoSidian e escolha a nota que recebe.
@ export-notes
# Imprimir, PDF e outras exportações
Botão direito em uma nota: “{@export-print}”, Markdown ou HTML. O PDF fica como a leitura.
A paleta também salva o cofre inteiro como um app HTML que abre em qualquer navegador sem o NoSidian.
@ search
# Busca, etiquetas e abertura rápida
Abra Busca {Search} ou pressione [Ctrl+Shift+F]. Use tag:work, path:Projects, title:plan, "palavras exatas" e -palavra para excluir.
Mude o painel para Etiquetas {Tags} para ver cada #etiqueta e suas notas.
[Ctrl+O] vai a uma nota pelo nome e [Ctrl+P] abre a paleta com todas as ações.
@ daily
# Notas diárias e calendário
O calendário {Calendar} fica na barra de ferramentas. Clique em um dia para abrir ou criar a nota; dias com notas têm uma marca.
{CalendarDays} abre a nota de hoje. Escolha pasta, formato do nome (também calendário persa) e modelo em Configurações › {@stab-daily}.
Ligue as tarefas diárias para que entrem na nota quando ela abre.
@ properties
# Propriedades
Ficam acima do texto: etiquetas, datas, status, links e o que você adicionar com {Plus} Adicionar propriedade.
São salvas em YAML no começo do arquivo, para que outros apps leiam.
O grafo pode unir notas com o mesmo valor, como o mesmo autor.
@ boards
# Mapas mentais, quadros, canvas e slides
Qualquer nota pode ser vista como mapa mental {Workflow} (dos títulos e listas) ou quadro Kanban {Columns3} (das listas). As mudanças voltam para a nota.
Crie um canvas {Shapes} para cartões e setas, ou uma prancheta para desenhar.
[Ctrl+Shift+S] apresenta a nota em slides; cada --- começa um novo.
@ graph
# O grafo de conhecimento
[Ctrl+G] mostra cada nota como um ponto e cada link como uma linha.
Filtre por pasta ou etiqueta, dê cor a grupos e ligue os links por propriedades.
No modo de ligação você une duas notas direto no grafo.
@ calendar-sync
# Google Agenda e notas com data
Conecte o Google Agenda nos ajustes do calendário e escolha quais eventos e tarefas aparecem.
Abra um dia, escolha um modelo e confira a pasta. As datas do modelo seguem esse dia.
@ bookmarks
# Guardar uma página para ler offline
Cole um link em Favoritos e ponha etiquetas. Se o texto foi salvo, dá para ler offline.
Inclua comentários e transforme o favorito em nota. O original vai para o arquivo.
@ calendar-templates
# Nomes das notas diárias e navegação por data
Escolha calendário gregoriano, persa ou os dois. A prévia mostra o nome antes de criar notas.
Escolha um dia para ver as notas dele, inclusive as criadas nessa data. Um modelo cria outra para esse dia.
@ canvas-export
# Exportar um canvas em PNG ou SVG
Abra o canvas e escolha Exportar. PNG serve para mensagens e SVG para diagramas que vai ampliar.
Abra o arquivo e confira se os cartões e as setas estão visíveis.
@ search-more
# Buscas precisas
Escreva file:, path:, tag:, line:(duas palavras), section:(duas palavras), task-todo: ou [status:done] para dizer onde buscar. O botão ao lado da busca lista todos.
Um - antes da palavra a exclui, OR entre duas encontra uma ou outra, e /…/ é uma expressão regular.
Ponha uma busca em um bloco de código query e os resultados ficam sempre atuais na nota.
@ bases
# Bases: suas notas em tabela
Use “{@base-new}”. Cada linha é uma nota, cada coluna uma propriedade, e o que você digita na célula é salvo na nota.
Adicione filtros, ordem e fórmulas e alterne entre tabela, cartões, lista e quadro.
Coloque uma base em uma nota com “{@base-insert}”. As bases do Obsidian também abrem aqui.
@ workspaces
# Espaços de trabalho: guardar o layout
Arrume abas e painéis para um tipo de tarefa e use “{@workspace-save-current}”.
Traga de volta em “{@workspace-manage}”. Os espaços seguem o cofre para seus outros computadores.
@ side-panels
# Mover painéis e manter uma nota ao lado
Arraste o ícone de um painel para a outra barra lateral ou para outro lugar da fileira.
“{@panel-keep-note}”, no menu da aba, mantém essa nota ao lado do que você abrir.
Os comandos de estrutura, links e grafo vinculados abrem um painel que segue sempre a mesma nota.
@ trash
# Arquivos excluídos e escondidos
Os excluídos esperam em “{@trash-title}”. Veja, devolva ao lugar ou apague de vez.
Em Configurações › {@stab-files} escolha para onde vão e quais pastas ficam fora da busca, dos links e do grafo.
@ web-viewer
# Páginas da web ao lado das notas
Abra uma página com “{@web-open}” e deixe perto da nota. A leitura mostra só o artigo.
“{@web-save-note}” guarda o texto no cofre. Um ajuste abre aqui também os links das notas.
! O visualizador web faz parte do app de desktop.
@ flashcards
# Cartões e revisão espaçada
Escreva cartões em qualquer nota: pergunta :: resposta, termo ::: definição (nos dois sentidos), {{c1::texto oculto}} para lacunas, ou uma pergunta, uma linha ?? e a resposta embaixo.
Os baralhos seguem suas pastas: uma pasta inclui as de dentro; abra com {ChevronRight}. Etiquetas também formam baralhos.
Estudar {Play} mostra o que vence; avalie cada cartão e o NoSidian planeja a próxima vez. O menu ⋯ tem intensivo, invertido e quiz.
Achar e marcar {Highlighter} transforma em cartões as palavras ==marcadas==. Na aba de ajustes escolha quais pastas dão cartões.
@ selection-cards
# Um cartão a partir de uma seleção
Selecione uma palavra ou frase e pressione [Ctrl+Shift+L]. Confira frente, tradução e exemplo antes de salvar.
Nos ajustes do editor escolha o serviço e o idioma da tradução, ou desligue a tradução automática.
@ scheduling
# Planos de revisão, FSRS e Obsidian SR
Em Cartões escolha um plano. Com FSRS, defina quanto quer lembrar e confira os limites do dia.
Use uma etiqueta de revisão para notas inteiras. Leia a nota que vence e avalie quanto lembrava.
Com o Obsidian Spaced Repetition, confira etiquetas e histórico importados e escolha se o plano fica nas notas.
@ srs-port
# Importar Anki, CSV e histórico
Em Cartões escolha Importar e um baralho do Anki ou um CSV. Confira o baralho de destino antes de estudar.
Com o Obsidian SR, confira etiquetas e lacunas. Para manter o plano antigo, veja o histórico e escolha o algoritmo compatível.
@ decks
# Escolher baralho, adiantar ou pular
Filtre por etiqueta, ordene seus baralhos e fixe os mais usados.
Para adiantar, escolha um cartão que não revisou hoje. Na revisão, [S] pula por enquanto.
@ language
# Prática de idiomas
Cole um link do YouTube e importe legendas SRT ou VTT.
Selecione uma frase e salve ou faça um cartão.
Com + ela entra na fila; depois comece a prática.
@ practice-setup
# Preparar a prática de idiomas
Em Recursos escolha Prática de idiomas para ligar o player e os cartões. No painel crie um espaço com o modelo de idiomas.
Nos ajustes da prática escolha o idioma que ouve e o da tradução. Um vídeo pode ter os seus.
Escolha uma pasta de vocabulário e uma etiqueta por idioma. Veja a lista de atalhos antes de definir uma tecla.
@ shadowing
# Ouvir, repetir e acertar as legendas
Clique no tempo de uma frase para ouvir. Ajuste velocidade e repetições e fale na pausa.
Se todas as linhas estão adiantadas ou atrasadas, use o deslocamento. Uma linha pode ser traduzida, dividida ou unida à próxima.
Sem legendas, marque você o começo e o fim e escreva a frase.
@ listening
# Notas de vocabulário e cartões de escuta
Em Frases, busque uma palavra ou o significado. Clique no tempo para ouvir o trecho.
Inclua um exemplo seu, ligue uma nota de vocabulário ou crie uma. Com os cartões ligados você faz cartões de escuta.
Filtre a fila por idioma ou data. Marque uma frase como entendida ou agende de novo.
@ hub-language
# Um painel para idiomas
Crie um espaço no painel e escolha Prática de idiomas. O primeiro atalho leva aos vídeos e a nota diária serve de diário de prática.
Anote um exemplo novo e revise os cartões do dia. Em um espaço que já existe, adicione o atalho pelo editor dele.
@ language-more
# Achar, escrever e contar o que você aprende
O campo de cima busca nos vídeos, no que se diz neles e nas suas frases. Dali também dá para buscar no YouTube.
Em “{@lp-dictation}” você ouve uma frase, escreve e vê o que faltou. “{@lp-words}” lista as palavras mais ditas de um vídeo, para aprender primeiro.
Defina quantos minutos quer praticar por dia; a barra mostra minutos e frases de hoje.
@ dashboard
# Painel e widgets
[Ctrl+Shift+H] abre o painel: tarefas de hoje, calendário, hábitos, humor, cartões, sincronização e mais em um olhar.
No seletor {Plus} você busca, ordena e adiciona widgets; arraste para reorganizar.
@ projects
# Projetos
Abra qualquer pasta como projeto {FolderKanban}: as tarefas das notas viram quadro, linha do tempo e lista.
Dê datas, prioridade e dependências; um grafo mostra o que espera o quê.
@ people
# Pessoas e contatos do celular
Tenha uma nota por pessoa com foto, contatos, redes, traços e relações.
No Android, sincronize com os contatos {Contact}: vem tudo, até a foto, e nada que você escreveu é trocado. Uma barra mostra cada passo.
@ media
# Livros, filmes e favoritos
A estante {Film} acompanha livros, filmes e séries com capa, progresso e nota, guardados como notas.
Os favoritos {Bookmark} guardam páginas para depois, com prévia e o texto na nota.
@ shelf-plan
# O que rever e o que vem depois
Cada livro, filme ou série fica uma só vez na estante. Se você incluir um que já existe, o NoSidian mostra o que há em vez de criar outro.
Abra um título e registre cada vez que leu ou viu, com data e comentário. Marque se quer voltar a ele; aparece em “{@media-again}”.
Em “{@media-next}” ponha os títulos na ordem que quiser. Se um precisa vir antes de outro, fica sempre na frente.
@ personal-site
# Criar um site pessoal
Escolha páginas e notas, monte a navegação e um design.
Veja a prévia no computador e no celular e confira as páginas incluídas antes de publicar.
@ site-publish
# Publicar no GitHub Pages
No editor do site, confira a pasta excluída e a prévia na largura do celular.
Escolha o repositório do GitHub e leia as verificações. Acompanhe o estado e abra o endereço quando estiver pronto.
@ site-password
# Uma senha para o site
No editor do site abra Publicar e ligue “{@site-lock}”. Páginas, imagens e arquivos são criptografados no seu aparelho antes de subir.
Mande a senha aos leitores. Cada navegador pede uma vez. Os endereços e o nome do site continuam visíveis.
@ focus
# Foco, ambiente e bem-estar
O modo zen [Ctrl+Shift+Z] abre uma página tranquila com temporizador; escolha a duração.
O ambiente {CloudSun} traz chuva, neve e música calma. Meditação {Flower2}, Humor {SmilePlus} e Hábitos {ListChecks} ajudam você a se cuidar.
O companheiro {PawPrint} faz companhia e reage ao que você faz; desligue em Configurações › {@stab-companion}.
@ habits
# Acompanhar um hábito
Adicione um hábito, escolha os dias e registre o resultado de hoje.
Nas estatísticas você compara a sequência com semanas anteriores.
@ mood
# Registrar o humor
Escolha como se sente hoje e escreva algo curto sobre o dia.
Veja registros antigos para comparar.
@ meditation
# Respiração guiada e meditação
Escolha um exercício de respiração ou um temporizador silencioso e a duração.
Comece e siga as indicações, ou deixe o tempo correr.
@ music
# Misturar sons, ouvir offline e temporizador
Abra o mixer e escolha um fundo. Some chuva ou páginas virando, ajuste cada volume e salve sua mistura.
Escolha uma faixa offline para ler e ligue o temporizador de sono. Suas músicas viajam com o cofre sincronizado.
@ sync
# Sincronizar aparelhos
Em Configurações › {@stab-sync} conecte Google Drive, WebDAV (Nextcloud e outros) ou GitHub e escolha a pasta do cofre.
Tudo roda sozinho depois das mudanças. Uma barra mostra cada arquivo; {X} para depois do atual e o resto segue na próxima vez.
Uma nota mudada em dois aparelhos ganha a marca {GitMerge} na lista. Clique para manter uma versão, escolher mudança por mudança ou manter todas em sequência.
@ web
# A versão web
Abra rezanoel.ir/nosidian/app em um navegador para trabalhar em cofres do Google Drive ou GitHub.
Instale pelo menu do navegador; ela guarda uma cópia para ler offline.
@ history
# Histórico e atualizações
O painel Histórico {History} à direita guarda versões antigas; abra uma para comparar ou recuperar.
O NoSidian procura atualizações e oferece instalar (Configurações › {@stab-you}).
@ conflicts
# Resolver conflitos
Abra um conflito e compare a versão local e a remota. Copie o que precisa para a nota unida.
Leia antes de salvar, sincronize de novo e veja se o conflito sumiu.
@ note-backup
# Cópia do cofre e recuperar uma nota
Exporte o cofre para ter uma cópia. No histórico de uma nota você salva o estado atual ou compara versões.
Se uma sincronização tirou arquivos, recupere nos ajustes de sincronização.
@ encryption
# Criptografar o que está na nuvem
Em Configurações › {@stab-sync} abra “{@sync-seal}” e escolha uma senha. Nomes e conteúdos são criptografados antes de sair do aparelho.
Digite a mesma senha nos outros aparelhos. Antes, atualize o NoSidian em todos.
! Anote a senha em lugar seguro. Ninguém pode recuperá-la para você.
@ shared-vault
# Compartilhar um cofre
Com o GitHub, abra “{@sync-share}” e convide pelo nome de usuário. A pessoa aceita e escolhe o cofre no próprio app.
Com WebDAV, compartilhe a pasta NoSidian do seu servidor. O Google Drive serve só para uma conta.
@ appearance
# Temas, estilos de nota e layout
Escolha um tema e uma cor. Natal e Matrix têm ícones e detalhes próprios.
O estilo de nota combina fontes, títulos, listas e citações.
A densidade aperta ou solta linhas e botões. Os layouts de foco escolhem as partes visíveis; mude cada uma como quiser.
Para o visual mais leve, desligue o fundo animado.
@ features
# Ligar e desligar recursos
Escolha um nível ou Prática de idiomas para ligar juntos vídeos, cartões e painel.
Abaixo, ligue ou desligue cada recurso; o conjunto vira personalizado. Busque, filtre e agrupe a lista.
@ access
# Idiomas e acessibilidade
O NoSidian fala 14 idiomas; os que vão da direita para a esquerda viram a janela inteira.
Modo de leitor de tela, menos movimento, avisos falados e texto maior estão em Configurações › {@stab-access}.
@ vault-settings
# Ajustes diferentes por cofre
Ligue os ajustes por cofre. Escolha de qual copiar e marque aparência, escrita ou recursos.
Os grupos escolhidos substituem os atuais. Idioma e acessibilidade valem para todos.
@ academia
# Dark Academia, fotos e temas do sistema
Em Aparência escolha Dark Academia de dia, de noite ou conforme o sistema, com biblioteca, escritório, astrolábio ou uma foto sua.
Ajuste a textura do papel e a luz das velas e veja em uma nota e na tela inicial. Natal também segue o sistema.
@ bars
# Seus botões e gestos
Em Configurações › {@stab-bars} escolha os botões acima da nota e a ordem. Tire o que não usa.
No celular, escolha a barra de baixo e o que acontece ao deslizar da lateral ou puxar a página para baixo.
Arraste os ícones da barra lateral para ordenar; os botões dos plugins também ficam ali.
@ simple-mode
# Só o que o Obsidian tem
Ligue “{@simple-mode}” em Configurações › {@stab-obsidian}. Cartões, estante, hábitos, foco e companheiro saem de cena.
Nada é apagado. Desligue e tudo volta como estava.
@ ob-plugins
# Plugins do Obsidian
Em Configurações › {@stab-community} explore os plugins, instale um e ligue. Os que já estão no seu cofre também aparecem.
Os comandos ficam na paleta, o botão na barra de ferramentas e as opções na mesma página.
Os que precisam de programas do computador, como o Git, não funcionam. Plugins leem e mudam suas notas, então instale só os de confiança.
@ ob-themes
# Temas do Obsidian
Use “{@ob-browse-themes}” e escolha um. Ele muda o app inteiro como no Obsidian, por isso os temas do NoSidian descansam até você desligar.
Os da pasta .obsidian/themes também aparecem. Se o tema tem opções, ficam embaixo.
@ ob-snippets
# Snippets de CSS
Os snippets de .obsidian/snippets funcionam como estão: pastas coloridas, banners, destaques seus e o resto. Ligue cada um em Configurações › {@stab-obsidian}.
Uma nota pode ter visual próprio: dê a ela a propriedade cssclasses e use essa classe em um snippet.
@ ob-links
# Links que abrem o NoSidian
“{@copy-app-link}” dá um endereço que abre a nota a partir de qualquer app.
O NoSidian também pode responder a links obsidian://, e os atalhos que você já fez continuam valendo. Ligue em Configurações › {@stab-obsidian}.
@ ai
# Conectar um assistente de IA
Em Configurações › {@stab-ai}, assistentes como o Claude podem ler e editar seu cofre por MCP, com sua aprovação a cada mudança.
@ dev
# Terminal, plugins e atalhos
Abra o terminal com [Ctrl+\`]. Escreva seus plugins em Configurações › {@stab-advanced} e ponha na barra de ferramentas.
Mude qualquer atalho em Configurações › {@stab-hotkeys}.
@ phone
# No celular
A barra de baixo tem os botões que você escolher e Mais leva ao resto; segure um item para ver o menu dele.
O botão Voltar fecha primeiro menus e painéis e depois volta.
Compartilhe uma página ou texto de outro app com o NoSidian para guardar.
@ connections
# Acesso MCP e novo token
No desktop abra a conexão MCP, escolha somente leitura e copie a configuração para o seu programa.
Teste pedindo o título de uma nota. Um token novo desconecta todos; atualize só os que ainda usa.
@ import-apps
# Trazer notas de outro app
Use “{@import-apps}” e escolha Notion, Evernote, OneNote, Google Keep, Apple Notes, Roam, Logseq, uma tabela CSV ou páginas simples.
A página explica como exportar de cada um. Escolha o arquivo; tudo vai para uma pasta nova, com imagens e links se a exportação os tiver.
@ clipper
# Salvar páginas do navegador
Em Configurações › {@stab-files} escolha “{@clip-save}”, descompacte o arquivo e carregue na página de extensões do navegador.
Com o botão dela você salva uma página, uma seleção ou suas marcações como nota.
@ cli
# O cofre pelo terminal
Em Configurações › {@stab-advanced} ligue “{@cli-title}” e adicione ao terminal. Depois tente nosidian-cli help.
Com o app aberto, seus scripts leem, buscam, criam e mudam notas. Os comandos são os mesmos do Obsidian.
@ devices
# Em cada aparelho
O NoSidian roda no Windows, Linux e Android, e no navegador. As notas são as mesmas em todos.
Terminal, linha de comando e visualizador web precisam de um computador. Celulares têm widgets, compartilhar e notas rápidas.
No iPhone ou iPad, abra a versão web e adicione à tela de início.
`;export{a as default};
