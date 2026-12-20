// The Learn section: a guide to every part of NoSidian. Each topic has steps
// in English and Persian; other languages read the English text. In the text,
// {IconName} draws that icon and [Ctrl+N] draws a key.

export const TUTORIAL_VIDEO_ID = "tYeOZwpG_Bg";
export const TUTORIAL_URL = `https://www.youtube.com/watch?v=${TUTORIAL_VIDEO_ID}`;

export type GuideCat = "start" | "write" | "organize" | "learn" | "life" | "focus" | "sync" | "look" | "advanced";
export const GUIDE_CATS: GuideCat[] = ["start", "write", "organize", "learn", "life", "focus", "sync", "look", "advanced"];

export interface GuideTopic {
  id: string;
  cat: GuideCat;
  /** Lucide icon name for the topic. */
  icon: string;
  /** Where "Show me" goes: an app view, a settings tab or a command. */
  open?: { view?: string; settings?: string };
  /** Commands whose current shortcuts are listed under the steps (they follow Settings › Shortcuts). */
  keys?: string[];
  en: { title: string; steps: string[]; tip?: string };
  fa: { title: string; steps: string[]; tip?: string };
}

export const GUIDE: GuideTopic[] = [
  {
    id: "vaults", cat: "start", icon: "Library",
    en: { title: "Vaults: where your notes live", steps: [
      "A vault is a folder of Markdown notes. Create one or open an existing folder (an Obsidian vault works too) from the first screen.",
      "Switch vaults from the vault name at the bottom of the left sidebar {Library}. Each vault keeps its own tabs, layout and settings.",
      "Notes are plain .md files, so they stay yours: open them in any editor or back them up like any folder.",
    ], tip: "Try the sample vault to explore every feature without touching your own notes." },
    fa: { title: "گنجینه: جایی که یادداشت‌ها هستند", steps: [
      "گنجینه یک پوشه از یادداشت‌های مارک‌داون است. از صفحه اول یک گنجینه بسازید یا پوشه‌ای موجود را باز کنید (گنجینه آبسیدین هم کار می‌کند).",
      "برای جابه‌جایی بین گنجینه‌ها روی نام گنجینه پایین نوار کناری چپ {Library} بزنید. هر گنجینه تب‌ها، چیدمان و تنظیمات خودش را دارد.",
      "یادداشت‌ها فایل‌های ساده .md هستند و مال خودتان می‌مانند: با هر ویرایشگری باز می‌شوند و مثل هر پوشه‌ای پشتیبان می‌گیرند.",
    ], tip: "گنجینه نمونه را باز کنید تا همه قابلیت‌ها را بدون دست زدن به یادداشت‌های خودتان امتحان کنید." },
  },
  {
    id: "layout", cat: "start", icon: "PanelsTopLeft",
    en: { title: "Find your way around the window", steps: [
      "The title bar holds four section buttons: Files {FolderOpen}, Recent {Clock}, Search {Search} and Starred {Star}. Click one to open it in the left sidebar; click again to close it.",
      "Right-click the section buttons to hide any of them or move one earlier or later.",
      "The tool bar on the far side holds your tools (dashboard, graph, flashcards, calendar and more). Drag a tool to reorder it, right-click to choose which tools show.",
      "A small tab {ChevronsUp} hangs from the header above the tool bar (hover the tool bar to see it). Click it to hide the tool bar completely and give its room to the panels, and again to bring it back.",
      "{PanelLeft} and {PanelRight} open and close the sidebars; drag their edges to resize.",
    ] },
    fa: { title: "آشنایی با بخش‌های پنجره", steps: [
      "نوار عنوان چهار دکمه دارد: فایل‌ها {FolderOpen}، اخیر {Clock}، جستجو {Search} و ستاره‌دارها {Star}. با یک کلیک در نوار کناری چپ باز می‌شوند و با کلیک دوباره بسته می‌شوند.",
      "با راست‌کلیک روی این دکمه‌ها می‌توانید هر کدام را پنهان کنید یا جایشان را عقب و جلو ببرید.",
      "نوار ابزار کناری ابزارها را دارد (داشبورد، گراف، فلش‌کارت، تقویم و ...). ابزارها را با کشیدن جابه‌جا کنید و با راست‌کلیک انتخاب کنید کدام دیده شوند.",
      "زبانه کوچکی {ChevronsUp} زیر هدر، بالای نوار ابزار آویزان است (با بردن ماوس روی نوار ابزار دیده می‌شود). با کلیک، نوار ابزار کاملا پنهان می‌شود و جایش به پنل‌ها می‌رسد؛ با کلیک دوباره برمی‌گردد.",
      "{PanelLeft} و {PanelRight} نوارهای کناری را باز و بسته می‌کنند؛ لبه آنها را بکشید تا اندازه عوض شود.",
    ] },
  },
  {
    id: "notes", cat: "write", icon: "FilePlus",
    en: { title: "Create and organize notes", steps: [
      "Use the bar at the top of Files: new note {FilePlus}, new folder {FolderPlus}, sort {ArrowUpDown}, what each row shows {SlidersHorizontal}, show the open note {Crosshair} and fold all folders {ChevronsDownUp}.",
      "Or press [Ctrl+N] for a new note and [Ctrl+Shift+N] for a new folder.",
      "Drag notes onto folders to move them. Right-click any note or folder to rename, duplicate, star, change its icon and color, or delete it.",
      "Drop files from your computer onto a folder to copy them into the vault.",
    ] },
    fa: { title: "ساختن و مرتب کردن یادداشت‌ها", steps: [
      "از نوار بالای فایل‌ها استفاده کنید: یادداشت جدید {FilePlus}، پوشه جدید {FolderPlus}، مرتب‌سازی {ArrowUpDown}، اطلاعات هر ردیف {SlidersHorizontal}، نمایش یادداشت باز {Crosshair} و بستن همه پوشه‌ها {ChevronsDownUp}.",
      "یا برای یادداشت جدید [Ctrl+N] و برای پوشه جدید [Ctrl+Shift+N] را بزنید.",
      "یادداشت‌ها را روی پوشه‌ها بکشید تا جابه‌جا شوند. با راست‌کلیک روی هر یادداشت یا پوشه می‌توانید نام را عوض کنید، کپی بگیرید، ستاره بزنید، آیکون و رنگ بدهید یا حذف کنید.",
      "فایل‌های کامپیوتر را روی یک پوشه رها کنید تا داخل گنجینه کپی شوند.",
    ] },
  },
  {
    id: "editor", cat: "write", icon: "PenLine", open: { settings: "editor" },
    en: { title: "Write with live preview", steps: [
      "With live preview on, your note reads like the finished page: headings at their size, bold text bold, links as links, lists with bullets.",
      "Click a line to edit it: only that line shows its Markdown (for example ## before a heading). Move to another line and it turns back into the finished look.",
      "Switch views from the title bar: Editor [Ctrl+1], Split [Ctrl+2] (editor and reader side by side) or Reader [Ctrl+3].",
      "The format bar adds bold, headings, lists, tables, math and callouts. Type / at the start of a word for a quick list of blocks.",
      "Turn live preview off in Settings › Editor if you prefer raw Markdown everywhere.",
    ] },
    fa: { title: "نوشتن با پیش‌نمایش زنده", steps: [
      "وقتی پیش‌نمایش زنده روشن است، یادداشت مثل صفحه نهایی دیده می‌شود: سرفصل‌ها با اندازه خودشان، متن پررنگ پررنگ، لینک‌ها به شکل لینک و لیست‌ها با نشانه.",
      "روی یک خط بزنید تا ویرایشش کنید: فقط همان خط مارک‌داون خودش را نشان می‌دهد (مثلاً ## قبل از سرفصل). به خط دیگری بروید تا دوباره به شکل نهایی برگردد.",
      "از نوار عنوان نما را عوض کنید: ویرایشگر [Ctrl+1]، دوتایی [Ctrl+2] (ویرایشگر و نمای خواندن کنار هم) یا خواندن [Ctrl+3].",
      "نوار قالب‌بندی پررنگ، سرفصل، لیست، جدول، فرمول و کال‌اوت اضافه می‌کند. در ابتدای کلمه / بزنید تا فهرست سریع بلوک‌ها باز شود.",
      "اگر مارک‌داون خام را همه‌جا ترجیح می‌دهید، پیش‌نمایش زنده را در تنظیمات › ویرایشگر خاموش کنید.",
    ] },
  },
  {
    id: "write-keys", cat: "write", icon: "Keyboard", open: { settings: "hotkeys" },
    keys: ["fmt-bold", "fmt-italic", "fmt-strike", "fmt-highlight", "fmt-highlight-color", "fmt-code", "fmt-footnote", "fmt-img-left", "fmt-img-center", "fmt-img-right", "fmt-comment", "fmt-link", "fmt-wikilink",
      "fmt-h1", "fmt-h2", "fmt-h3", "fmt-list", "fmt-numbered", "fmt-task", "fmt-toggle-task", "fmt-quote", "fmt-callout", "fmt-codeblock", "fmt-math", "fmt-table", "fmt-divider"],
    en: { title: "Writing shortcuts", steps: [
      "The common ones match Obsidian: [Ctrl+B] bold, [Ctrl+I] italic, [Ctrl+K] link, [Ctrl+L] checkbox (press again to tick it), [Ctrl+/] comment.",
      "The rest use keys that clash with nothing else, listed below. They only work while you are writing in a note.",
      "After a list, checkbox, heading or callout is added, the cursor sits right after it, ready to type.",
      "Change any of them in Settings › Shortcuts, under Writing.",
    ] },
    fa: { title: "میان‌برهای نوشتن", steps: [
      "میان‌برهای رایج مثل آبسیدین هستند: [Ctrl+B] پررنگ، [Ctrl+I] کج، [Ctrl+K] لینک، [Ctrl+L] چک‌باکس (دوباره بزنید تا تیک بخورد)، [Ctrl+/] توضیح پنهان.",
      "بقیه کلیدهایی دارند که با چیز دیگری تداخل ندارند و پایین فهرست شده‌اند. فقط وقتی در یادداشت می‌نویسید کار می‌کنند.",
      "بعد از اضافه شدن لیست، چک‌باکس، سرفصل یا کال‌اوت، نشانگر درست بعد از آن می‌ایستد تا تایپ کنید.",
      "هر کدام را در تنظیمات › میان‌برها، بخش نوشتن عوض کنید.",
    ] },
  },
  {
    id: "tables-callouts", cat: "write", icon: "Table",
    en: { title: "Tables, callouts and coloured highlights", steps: [
      "Add a table with {Table} or [Alt+T]: pick its size on the grid. Type in the cells; Tab moves to the next cell, Enter goes down a row. Right-click a cell for rows, columns and alignment.",
      "Callouts {MessageSquareQuote} show an icon and their type, or a title of your own written after the type: > [!todo] Before Friday.",
      "Highlight with {Highlighter} or [Alt+H]. The small arrow beside it picks the colour; it stays until you pick another, so you can mark some parts blue and others pink. [Alt+Shift+H] moves to the next colour.",
    ] },
    fa: { title: "جدول، کال‌اوت و هایلایت رنگی", steps: [
      "با {Table} یا [Alt+T] جدول بسازید: اندازه را روی شبکه انتخاب کنید. داخل خانه‌ها تایپ کنید؛ Tab به خانه بعد و Enter به ردیف پایین می‌رود. با راست‌کلیک روی یک خانه ردیف، ستون و چینش را عوض کنید.",
      "کال‌اوت‌ها {MessageSquareQuote} آیکون و نوعشان را نشان می‌دهند، یا عنوانی که بعد از نوع بنویسید: > [!todo] تا جمعه.",
      "با {Highlighter} یا [Alt+H] هایلایت کنید. فلش کوچک کنارش رنگ را انتخاب می‌کند و تا رنگ دیگری انتخاب نکنید می‌ماند؛ پس می‌توانید بخشی را آبی و بخشی را صورتی کنید. [Alt+Shift+H] به رنگ بعدی می‌رود.",
    ] },
  },
  {
    id: "navigate", cat: "write", icon: "ArrowLeftRight",
    keys: ["nav-back", "nav-forward"],
    en: { title: "Go back, switch tabs, choose the text width", steps: [
      "The arrows at the start of the note header go back and forward through what you opened, like a web browser. The mouse's side buttons do the same.",
      "Scroll the mouse wheel over the tabs to move through them. Rest the mouse on a tab to preview its note.",
      "Readable line length keeps text in a centred column; turn it off from the note's {Ellipsis} menu for the full width, or set the column width in Settings › Editor.",
    ] },
    fa: { title: "برگشتن، جابه‌جایی بین تب‌ها، عرض متن", steps: [
      "فلش‌های ابتدای سربرگ یادداشت مثل مرورگر وب بین چیزهایی که باز کرده‌اید عقب و جلو می‌روند. دکمه‌های کناری ماوس هم همین کار را می‌کنند.",
      "چرخ ماوس را روی تب‌ها بچرخانید تا بینشان حرکت کنید. ماوس را روی یک تب نگه دارید تا پیش‌نمایش یادداشتش را ببینید.",
      "طول خط خوانا متن را در ستونی وسط صفحه نگه می‌دارد؛ برای تمام عرض از منوی {Ellipsis} یادداشت خاموشش کنید، یا عرض ستون را در تنظیمات › ویرایشگر تنظیم کنید.",
    ] },
  },
  {
    id: "links", cat: "write", icon: "Link",
    en: { title: "Link notes together", steps: [
      "Type [[ and pick a note to link it. Type @ to link a person from People.",
      "Drag a note from the file list into the open note: it is linked as [[Name]] on the line where you drop it. Drag an image or PDF to embed it.",
      "Click a link to open the note; hover it to preview. The Links panel {Link} on the right shows what links here and what this note links to.",
      "Rename a note and every link to it is updated.",
    ] },
    fa: { title: "لینک دادن یادداشت‌ها به هم", steps: [
      "[[ را تایپ کنید و یادداشتی را انتخاب کنید تا لینک شود. با @ یک نفر از بخش افراد را لینک کنید.",
      "یک یادداشت را از فهرست فایل‌ها داخل یادداشت باز بکشید: در همان خطی که رها می‌کنید به صورت [[نام]] لینک می‌شود. تصویر یا PDF را بکشید تا داخل یادداشت نمایش داده شود.",
      "روی لینک بزنید تا یادداشت باز شود؛ ماوس را رویش نگه دارید تا پیش‌نمایش ببینید. پنل لینک‌ها {Link} در سمت راست نشان می‌دهد چه یادداشت‌هایی به اینجا لینک داده‌اند و این یادداشت به کجاها لینک داده.",
      "با تغییر نام یک یادداشت، همه لینک‌هایش خودکار به‌روز می‌شوند.",
    ] },
  },
  {
    id: "search", cat: "organize", icon: "Search",
    en: { title: "Search, tags and quick open", steps: [
      "Open Search {Search} or press [Ctrl+Shift+F]. Use tag:work, path:Projects, title:plan, \"exact words\" and -word to leave words out.",
      "Switch the search panel to Tags {Tags} to browse every #tag and the notes that use it.",
      "Press [Ctrl+O] to jump to any note by name, and [Ctrl+P] for the command palette: every action in the app, searchable.",
    ] },
    fa: { title: "جستجو، تگ‌ها و باز کردن سریع", steps: [
      "جستجو {Search} را باز کنید یا [Ctrl+Shift+F] را بزنید. از tag:work، path:Projects، title:plan، \"عبارت دقیق\" و -کلمه برای حذف کلمه استفاده کنید.",
      "پنل جستجو را روی تگ‌ها {Tags} بگذارید تا همه #تگ‌ها و یادداشت‌هایشان را ببینید.",
      "با [Ctrl+O] به هر یادداشتی با نامش بروید و با [Ctrl+P] پالت فرمان را باز کنید: همه کارهای برنامه، قابل جستجو.",
    ] },
  },
  {
    id: "daily", cat: "organize", icon: "CalendarDays", open: { settings: "daily" },
    en: { title: "Daily notes and the calendar", steps: [
      "The calendar {Calendar} sits on the tool bar. Click a day to open or create its note; days with notes are marked.",
      "{CalendarDays} opens today's note. Choose its folder, name format (Persian calendar too) and template in Settings › Daily notes.",
      "Turn on daily tasks to add the day's tasks to the note when it opens.",
    ] },
    fa: { title: "یادداشت روزانه و تقویم", steps: [
      "تقویم {Calendar} روی نوار ابزار است. روی یک روز بزنید تا یادداشتش باز یا ساخته شود؛ روزهایی که یادداشت دارند علامت دارند.",
      "{CalendarDays} یادداشت امروز را باز می‌کند. پوشه، قالب نام (شمسی هم دارد) و الگوی آن را در تنظیمات › یادداشت روزانه انتخاب کنید.",
      "کارهای روزانه را روشن کنید تا کارهای آن روز هنگام باز شدن یادداشت به آن اضافه شوند.",
    ] },
  },
  {
    id: "properties", cat: "organize", icon: "Brackets",
    en: { title: "Properties", steps: [
      "Properties sit above the note text: tags, dates, status, links and anything else you add with {Plus} Add property.",
      "They are saved as YAML front matter at the top of the file, so other apps can read them.",
      "The graph can join notes that share a property value, such as the same author.",
    ] },
    fa: { title: "ویژگی‌ها", steps: [
      "ویژگی‌ها بالای متن یادداشت هستند: تگ، تاریخ، وضعیت، لینک و هر چیزی که با {Plus} افزودن ویژگی اضافه کنید.",
      "به صورت YAML در ابتدای فایل ذخیره می‌شوند تا برنامه‌های دیگر هم بتوانند بخوانند.",
      "گراف می‌تواند یادداشت‌هایی را که مقدار ویژگی مشترک دارند (مثلاً نویسنده یکسان) به هم وصل کند.",
    ] },
  },
  {
    id: "boards", cat: "organize", icon: "Workflow",
    en: { title: "Mind maps, boards, canvas and slides", steps: [
      "Any note can be seen as a Mind map {Workflow} (from its headings and lists) or a Kanban board {Columns3} (from its lists). Changes are written back into the note.",
      "Create a canvas {Shapes} for cards and arrows, or a drawing board for freehand sketches.",
      "Press [Ctrl+Shift+S] to present a note as slides; each --- starts a new slide.",
    ] },
    fa: { title: "نقشه ذهنی، کانبان، بوم و اسلاید", steps: [
      "هر یادداشت را می‌توان به شکل نقشه ذهنی {Workflow} (از سرفصل‌ها و لیست‌ها) یا تخته کانبان {Columns3} (از لیست‌ها) دید. تغییرات در خود یادداشت ذخیره می‌شوند.",
      "یک بوم {Shapes} برای کارت‌ها و فلش‌ها بسازید یا یک تخته طراحی برای کشیدن آزاد.",
      "با [Ctrl+Shift+S] یادداشت را به صورت اسلاید ارائه دهید؛ هر --- یک اسلاید تازه شروع می‌کند.",
    ] },
  },
  {
    id: "graph", cat: "organize", icon: "Network", open: { view: "graph" },
    en: { title: "The knowledge graph", steps: [
      "Press [Ctrl+G] to see every note as a dot and every link as a line.",
      "Filter by folder or tag, color groups, and switch on links through properties.",
      "Use Link mode to join two notes by hand right on the graph.",
    ] },
    fa: { title: "گراف دانش", steps: [
      "[Ctrl+G] را بزنید تا هر یادداشت به شکل یک نقطه و هر لینک به شکل یک خط دیده شود.",
      "بر اساس پوشه یا تگ فیلتر کنید، گروه‌ها را رنگ بدهید و لینک از طریق ویژگی‌ها را روشن کنید.",
      "با حالت لینک‌دهی، دو یادداشت را مستقیم روی گراف به هم وصل کنید.",
    ] },
  },
  {
    id: "flashcards", cat: "learn", icon: "Brain", open: { view: "flashcards" },
    en: { title: "Flashcards and spaced review", steps: [
      "Write cards in any note: question :: answer, term ::: definition (both ways), {{c1::hidden text}} for a cloze, or a question with a ?? line and the answer below.",
      "Decks follow your folders: a folder deck holds its subfolders, so open {ChevronRight} a folder to see the decks inside. Tags make decks too.",
      "Press Study {Play} to review what is due; rate each card and NoSidian plans the next review. The ⋯ menu has cram, reverse and quiz modes.",
      "Find and mark {Highlighter} turns words you mark with ==highlight== into cards. Choose which folders give cards in the Settings tab.",
    ] },
    fa: { title: "فلش‌کارت و مرور فاصله‌دار", steps: [
      "کارت‌ها را در هر یادداشتی بنویسید: سؤال :: جواب، اصطلاح ::: تعریف (دوطرفه)، {{c1::متن پنهان}} برای جای خالی، یا سؤال با یک خط ?? و جواب زیر آن.",
      "دک‌ها از پوشه‌ها ساخته می‌شوند: دک یک پوشه زیرپوشه‌هایش را هم دارد؛ پوشه را {ChevronRight} باز کنید تا دک‌های داخلش را ببینید. تگ‌ها هم دک می‌سازند.",
      "مطالعه {Play} را بزنید تا کارت‌های موعددار مرور شوند؛ به هر کارت امتیاز بدهید تا نوسیدین مرور بعدی را برنامه‌ریزی کند. منوی ⋯ حالت‌های مرور فشرده، معکوس و آزمون دارد.",
      "یافتن و علامت‌گذاری {Highlighter} کلماتی را که با ==هایلایت== مشخص کرده‌اید به کارت تبدیل می‌کند. در تب تنظیمات انتخاب کنید کدام پوشه‌ها کارت بدهند.",
    ] },
  },
  {
    id: "dashboard", cat: "life", icon: "LayoutDashboard", open: { view: "dashboard" },
    en: { title: "Dashboard and widgets", steps: [
      "Press [Ctrl+Shift+H] for the dashboard: today's tasks, calendar, habits, mood, flashcards, sync and more at a glance.",
      "Use the widget picker {Plus} to search, sort and add widgets; drag them to rearrange.",
    ] },
    fa: { title: "داشبورد و ویجت‌ها", steps: [
      "[Ctrl+Shift+H] را بزنید تا داشبورد باز شود: کارهای امروز، تقویم، عادت‌ها، حال روحی، فلش‌کارت، همگام‌سازی و ... در یک نگاه.",
      "با انتخاب‌گر ویجت {Plus} ویجت‌ها را جستجو، مرتب و اضافه کنید؛ با کشیدن جایشان را عوض کنید.",
    ] },
  },
  {
    id: "projects", cat: "life", icon: "FolderKanban", open: { view: "projects" },
    en: { title: "Projects", steps: [
      "Open any folder as a project {FolderKanban}: its notes' tasks become a board, a timeline and a list.",
      "Give tasks dates, priority and dependencies; the dependency graph shows what waits on what.",
    ] },
    fa: { title: "پروژه‌ها", steps: [
      "هر پوشه را به عنوان پروژه {FolderKanban} باز کنید: کارهای یادداشت‌هایش به تخته، خط زمانی و فهرست تبدیل می‌شوند.",
      "به کارها تاریخ، اولویت و وابستگی بدهید؛ گراف وابستگی نشان می‌دهد کدام کار منتظر کدام است.",
    ] },
  },
  {
    id: "people", cat: "life", icon: "Users", open: { view: "people" },
    en: { title: "People and phone contacts", steps: [
      "Keep a note for each person with photo, contact details, socials, traits and how people connect.",
      "On Android, sync People with your phone contacts {Contact}: every detail comes over, including the profile photo, and nothing you wrote is replaced. A progress bar shows each step.",
    ] },
    fa: { title: "افراد و مخاطبین گوشی", steps: [
      "برای هر نفر یک یادداشت با عکس، اطلاعات تماس، شبکه‌های اجتماعی، ویژگی‌ها و ارتباط‌ها داشته باشید.",
      "در اندروید، افراد را با مخاطبین گوشی همگام کنید {Contact}: همه اطلاعات از جمله عکس پروفایل منتقل می‌شود و چیزی که خودتان نوشته‌اید جایگزین نمی‌شود. یک نوار پیشرفت هر مرحله را نشان می‌دهد.",
    ] },
  },
  {
    id: "media", cat: "life", icon: "Film", open: { view: "media" },
    en: { title: "Books, films and bookmarks", steps: [
      "The media shelf {Film} tracks books and films or series, with covers, progress and ratings, kept as notes.",
      "Bookmarks {Bookmark} save web pages to read later, with a preview and the page text kept in the note.",
    ] },
    fa: { title: "کتاب‌ها، فیلم‌ها و بوکمارک‌ها", steps: [
      "قفسه رسانه {Film} کتاب‌ها و فیلم‌ها یا سریال‌ها را با کاور، پیشرفت و امتیاز به صورت یادداشت نگه می‌دارد.",
      "بوکمارک‌ها {Bookmark} صفحه‌های وب را برای خواندن بعدی ذخیره می‌کنند، با پیش‌نمایش و متن صفحه داخل یادداشت.",
    ] },
  },
  {
    id: "focus", cat: "focus", icon: "Timer", open: { view: "zen" },
    en: { title: "Focus, ambience and wellbeing", steps: [
      "Zen mode [Ctrl+Shift+Z] opens a quiet page with a focus timer; choose the session length.",
      "Ambience {CloudSun} adds rain, snow or other effects and calm music. Meditation {Flower2}, Mood {SmilePlus} and Habits {ListChecks} help you look after yourself.",
      "The companion pet {PawPrint} keeps you company and reacts to what you do; turn it off in Settings › Companion.",
    ] },
    fa: { title: "تمرکز، فضاسازی و سلامت", steps: [
      "حالت ذن [Ctrl+Shift+Z] یک صفحه آرام با تایمر تمرکز باز می‌کند؛ طول جلسه را انتخاب کنید.",
      "فضاسازی {CloudSun} باران، برف یا جلوه‌های دیگر و موسیقی آرام اضافه می‌کند. مدیتیشن {Flower2}، حال روحی {SmilePlus} و عادت‌ها {ListChecks} برای مراقبت از خودتان هستند.",
      "حیوان همراه {PawPrint} کنار شماست و به کارهایتان واکنش نشان می‌دهد؛ در تنظیمات › همراه خاموشش کنید.",
    ] },
  },
  {
    id: "sync", cat: "sync", icon: "Cloud", open: { settings: "sync" },
    en: { title: "Sync between devices", steps: [
      "In Settings › Sync, connect Google Drive, WebDAV (Nextcloud and others) or GitHub, and pick the vault folder.",
      "Sync runs by itself after changes. A progress bar shows each file; the {X} button stops it after the current file, and the rest goes next time.",
      "If a note changed on two devices, it gets a merge badge {GitMerge} in the file list. Click it to keep one version, choose change by change, or keep all versions one after another.",
    ] },
    fa: { title: "همگام‌سازی بین دستگاه‌ها", steps: [
      "در تنظیمات › همگام‌سازی، گوگل درایو، WebDAV (نکست‌کلود و ...) یا گیت‌هاب را وصل کنید و پوشه گنجینه را انتخاب کنید.",
      "همگام‌سازی بعد از تغییرات خودکار اجرا می‌شود. نوار پیشرفت هر فایل را نشان می‌دهد؛ دکمه {X} بعد از فایل فعلی متوقفش می‌کند و بقیه در دفعه بعد انجام می‌شود.",
      "اگر یک یادداشت در دو دستگاه تغییر کرده باشد، در فهرست فایل‌ها نشان ادغام {GitMerge} می‌گیرد. رویش بزنید تا یک نسخه را نگه دارید، تغییر به تغییر انتخاب کنید یا همه نسخه‌ها را پشت هم نگه دارید.",
    ] },
  },
  {
    id: "web", cat: "sync", icon: "Globe",
    en: { title: "The web version", steps: [
      "Open rezanoel.ir/nosidian/app in any browser to work on vaults synced through Google Drive or GitHub.",
      "Install it as an app from the browser menu; it keeps a copy so you can read offline.",
    ] },
    fa: { title: "نسخه وب", steps: [
      "در هر مرورگری rezanoel.ir/nosidian/app را باز کنید تا روی گنجینه‌هایی که با گوگل درایو یا گیت‌هاب همگام شده‌اند کار کنید.",
      "از منوی مرورگر آن را به عنوان برنامه نصب کنید؛ یک نسخه نگه می‌دارد تا آفلاین هم بخوانید.",
    ] },
  },
  {
    id: "history", cat: "sync", icon: "History",
    en: { title: "Version history and updates", steps: [
      "The history panel {History} on the right keeps earlier versions of each note; open one to compare or bring it back.",
      "NoSidian checks for updates and offers to download and install them (Settings › You › Check for updates).",
    ] },
    fa: { title: "تاریخچه نسخه‌ها و به‌روزرسانی", steps: [
      "پنل تاریخچه {History} در سمت راست نسخه‌های قبلی هر یادداشت را نگه می‌دارد؛ یکی را باز کنید تا مقایسه یا بازگردانی کنید.",
      "نوسیدین به‌روزرسانی‌ها را بررسی می‌کند و دانلود و نصبشان را پیشنهاد می‌دهد (تنظیمات › شما › بررسی به‌روزرسانی).",
    ] },
  },
  {
    id: "appearance", cat: "look", icon: "Palette", open: { settings: "appearance" },
    en: { title: "Themes, note styles and layout", steps: [
      "Pick a theme and accent color. The Christmas and Matrix themes bring their own icons and touches.",
      "Note style sets matched fonts for headings and text, with heading, list and quote styles that go together.",
      "Density makes rows and buttons tighter or roomier. Focus layouts choose which parts of the window show; change any part for your own mix.",
      "Turn off the animated background if you want the lightest look.",
    ] },
    fa: { title: "تم‌ها، سبک یادداشت و چیدمان", steps: [
      "یک تم و رنگ اصلی انتخاب کنید. تم‌های کریسمس و ماتریکس آیکون‌ها و جزئیات خودشان را دارند.",
      "سبک یادداشت فونت‌های هماهنگ برای سرفصل و متن را با سبک سرفصل، لیست و نقل‌قول هماهنگ تنظیم می‌کند.",
      "تراکم، ردیف‌ها و دکمه‌ها را فشرده‌تر یا جادارتر می‌کند. چیدمان تمرکز مشخص می‌کند کدام بخش‌های پنجره دیده شوند؛ هر بخش را برای چیدمان دلخواه عوض کنید.",
      "اگر سبک‌ترین حالت را می‌خواهید، پس‌زمینه متحرک را خاموش کنید.",
    ] },
  },
  {
    id: "features", cat: "look", icon: "Blocks", open: { settings: "features" },
    en: { title: "Turn features on and off", steps: [
      "Choose Beginner, Intermediate or Advanced for a ready set of features.",
      "Turn any feature on or off below; the set switches to Custom by itself. Search, filter, sort and group the list to find a feature fast.",
    ] },
    fa: { title: "روشن و خاموش کردن قابلیت‌ها", steps: [
      "مبتدی، متوسط یا پیشرفته را برای یک مجموعه آماده از قابلیت‌ها انتخاب کنید.",
      "هر قابلیتی را پایین‌تر روشن یا خاموش کنید؛ مجموعه خودکار روی سفارشی می‌رود. فهرست را جستجو، فیلتر، مرتب و گروه‌بندی کنید تا سریع پیدا کنید.",
    ] },
  },
  {
    id: "access", cat: "look", icon: "PersonStanding", open: { settings: "access" },
    en: { title: "Languages and accessibility", steps: [
      "NoSidian speaks 14 languages; right-to-left languages flip the whole window.",
      "Screen reader mode, reduced motion, spoken cues and larger text are in Settings › Accessibility.",
    ] },
    fa: { title: "زبان‌ها و دسترس‌پذیری", steps: [
      "نوسیدین ۱۴ زبان دارد؛ در زبان‌های راست‌به‌چپ کل پنجره برعکس می‌شود.",
      "حالت صفحه‌خوان، کاهش حرکت، اعلان‌های گفتاری و متن بزرگ‌تر در تنظیمات › دسترس‌پذیری هستند.",
    ] },
  },
  {
    id: "ai", cat: "advanced", icon: "Bot", open: { settings: "ai" },
    en: { title: "Connect an AI assistant", steps: [
      "Settings › AI connection lets assistants such as Claude read and edit your vault through MCP, with your approval for each change.",
    ] },
    fa: { title: "اتصال دستیار هوش مصنوعی", steps: [
      "در تنظیمات › اتصال هوش مصنوعی، دستیارهایی مثل Claude از طریق MCP گنجینه را می‌خوانند و ویرایش می‌کنند و هر تغییر با تأیید شماست.",
    ] },
  },
  {
    id: "dev", cat: "advanced", icon: "Terminal", open: { settings: "advanced" },
    en: { title: "Terminal, plugins and shortcuts", steps: [
      "Open the terminal with [Ctrl+`]. Write your own plugins in Settings › Advanced and put them on the tool bar.",
      "Change any keyboard shortcut in Settings › Shortcuts.",
    ] },
    fa: { title: "ترمینال، افزونه‌ها و میان‌برها", steps: [
      "ترمینال را با [Ctrl+`] باز کنید. افزونه‌های خودتان را در تنظیمات › پیشرفته بنویسید و روی نوار ابزار بگذارید.",
      "هر میان‌بر صفحه‌کلید را در تنظیمات › میان‌برها عوض کنید.",
    ] },
  },
  {
    id: "phone", cat: "advanced", icon: "Smartphone",
    en: { title: "On your phone", steps: [
      "The bottom bar holds Files, Search, the current note and More; long-press any item for its menu.",
      "The phone's back button closes menus and panels first, then goes back.",
      "Share a page or text to NoSidian from other apps to save it.",
    ] },
    fa: { title: "روی گوشی", steps: [
      "نوار پایین فایل‌ها، جستجو، یادداشت فعلی و بیشتر را دارد؛ روی هر مورد نگه دارید تا منویش باز شود.",
      "دکمه بازگشت گوشی اول منوها و پنل‌ها را می‌بندد و بعد به عقب برمی‌گردد.",
      "از برنامه‌های دیگر یک صفحه یا متن را با نوسیدین به اشتراک بگذارید تا ذخیره شود.",
    ] },
  },
];

/** The topic's text in the app language (Persian, or English for every other language). */
export const guideText = (topic: GuideTopic, lang: string) => (lang === "fa" ? topic.fa : topic.en);
