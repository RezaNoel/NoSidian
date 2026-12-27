const e=`## نسخهٔ ۱.۵.۰

از نسخهٔ ۱.۴.۶ تا ۱.۵.۰، امکان ساخت پایگاه، ذخیرهٔ چیدمان و ضبط صدا در یادداشت اضافه شده است. در نوار کناری، باز کردن سریع، گراف، بوم، یادداشت روزانه، درج قالب و پالت فرمان پشت سر هم قرار گرفته‌اند.

پیش از شروع: حالا \`Ctrl+1\` تا \`Ctrl+9\` بین تب‌ها جابه‌جا می‌شوند و حالت‌های نمایش به \`Ctrl+Alt+1\` تا \`Ctrl+Alt+3\` رفته‌اند. لینک‌ها هم در همان تب باز می‌شوند و \`Ctrl+کلیک\` تب تازه می‌سازد.

### پنج ابزار اصلی ابسیدین

- **پایگاه‌ها (Bases):** فایل‌های \`.base\` را باز کنید، بسازید و ویرایش کنید. نمای جدول، کارت، فهرست و تخته با فیلتر، مرتب‌سازی، گروه‌بندی، فرمول، جمع‌بندی و خروجی CSV دارند و می‌توانید پایگاه را داخل یادداشت بگذارید.
- **فضاهای کاری (Workspaces):** چیدمان تب‌ها و پنل‌ها را با یک نام ذخیره کنید و از فهرست تب‌ها، منوی گنجینه یا پالت فرمان برگردانید.
- **ادغام و تقسیم یادداشت (Note composer):** دو یادداشت را یکی کنید یا یک بخش را به یادداشت دیگر ببرید. لینک‌ها به‌روز می‌شوند.
- **ضبط صدا (Audio recorder):** از منوی سه‌نقطهٔ یادداشت، منوی راست‌کلیک یا پالت فرمان صدا را ضبط کنید. فایل به انتهای همان یادداشت اضافه می‌شود.
- **نمایشگر وب (Web viewer):** در برنامهٔ کامپیوتر، از تب جدید یک صفحهٔ وب باز کنید، نمای خواندن را ببینید و متن را به شکل یادداشت ذخیره کنید.

### پلاگین، تم و آمدن از ابسیدین

- **پلاگین‌های ابسیدین:** از فهرست پلاگین‌ها نصب کنید و فرمان‌ها، دکمه‌ها و تنظیماتشان را همین‌جا داشته باشید. پلاگین‌هایی مثل Git که به Node یا Electron نیاز دارند اجرا نمی‌شوند و در نسخهٔ وب نمی‌شود پلاگین نصب کرد.
- **تم‌ها و اسنیپت‌های ابسیدین:** تم ابسیدین کل برنامه را تغییر می‌دهد. تا وقتی روشن است، تم‌های نوسیدین کنار می‌روند.
- **تنظیمات ابسیدین:** میان‌برها، نشانک‌ها، نوع ویژگی‌ها، پوشهٔ قالب‌ها، اسنیپت‌ها و رنگ‌های گراف از پوشهٔ \`.obsidian\` خوانده می‌شوند. خود آن پوشه تغییر نمی‌کند.
- **فقط چیزهایی که ابسیدین دارد:** با یک کلید در تنظیمات، بقیهٔ امکانات کنار می‌روند. داده‌ها می‌مانند و با خاموش کردنش همه چیز برمی‌گردد.
- **آوردن یادداشت** از Notion، Evernote، OneNote، Apple Notes، Google Keep، Roam، Logseq، CSV، HTML و Word. فایل‌های \`.one\` خوانده نمی‌شوند.
- **اتصال به بیرون:** لینک‌های \`obsidian://\` و \`nosidian://\`، باز کردن فایل \`.md\` با نوسیدین، برنامهٔ خط فرمان \`nosidian-cli\` و افزونهٔ مرورگر برای ذخیرهٔ صفحه، متن انتخاب‌شده و هایلایت‌ها.

### لینک و امبد

- **پیشنهاد هنگام لینک دادن:** بعد از \`[[\` نام فایل‌ها، نام‌های دیگر یادداشت، تیترها و بلوک‌ها پیشنهاد می‌شوند. با \`[[##\` و \`[[^^\` در کل گنجینه بگردید.
- **نام‌های دیگر (aliases)** در لینک، جستجو و باز کردن سریع کار می‌کنند.
- **لینک و امبد به تیتر یا بلوک** در ویرایشگر و نمای خواندن کار می‌کند و با راست‌کلیک می‌توانید لینک هر تیتر یا بلوک را کپی کنید.
- **شکل لینک:** کوتاه، نسبی یا کامل، و لینک مارک‌داون به جای Wikilink.
- **امبد زنده در ویرایشگر:** یادداشت، صدا، ویدیو، PDF با شمارهٔ صفحه، بوم، نتیجهٔ جستجو، صفحهٔ وب، یوتیوب و توییت، حتی امبد داخل امبد.
- معکوس کردن رنگ عکس با \`#invert\` و لینک داخلی در نمودارهای Mermaid.

### ویرایشگر

- چند نشانگر هم‌زمان، انتخاب ستونی و حالت Vim.
- متنی که از وب کپی می‌کنید با قالب و لینک‌هایش به شکل مارک‌داون می‌چسبد.
- فرمول، نمودار Mermaid و HTML در همان ویرایشگر دیده می‌شوند.
- نام یادداشت را با ویرایش عنوان بالای آن عوض کنید، با \`Ctrl+E\` بین ویرایش و خواندن بروید و با یک فرمان متن خام را ببینید.
- جستجو و جایگزینی در همهٔ نماهای متنی یادداشت.
- جمع و باز کردن عنوان‌ها، فهرست‌ها و کال‌اوت‌ها، با فرمان برای بستن یا باز کردن همه.
- کال‌اوت سفارشی با CSS، عوض کردن نوع آن با راست‌کلیک، و علامت‌های دلخواه تسک مثل \`[/]\` و \`[-]\`.
- منوی کامل راست‌کلیک، همهٔ فرمان‌های برنامه در منوی \`/\`، تیتر ۴ تا ۶ و رنگ هایلایت با ایموجی.
- غلط‌یاب با انتخاب زبان و واژه‌های خودتان، اندازهٔ متن با Ctrl و چرخ ماوس، و فونت جدا برای کد.
- تورفتگی با Tab، خط‌های راهنما، جهت پیش‌فرض راست‌به‌چپ و شمارش درست واژه‌های چینی و ژاپنی.
- جابه‌جایی سطر و ستون جدول با کشیدن و تکثیر آن‌ها.
- درج قالب، تاریخ یا ساعت در یادداشت باز. ویژگی‌های قالب با ویژگی‌های یادداشت ترکیب می‌شوند.

### ویژگی‌ها و برچسب‌ها

- پنل همهٔ ویژگی‌های گنجینه با تعداد هر کدام، و درخت برچسب‌های تودرتو.
- تغییر نام یک ویژگی یا برچسب در همهٔ یادداشت‌ها.
- ویژگی تاریخ همراه ساعت، رفتن از تاریخ به یادداشت روزانهٔ آن، و \`cssclasses\` برای ظاهر هر یادداشت.
- افزودن ویژگی با \`Ctrl+;\` و تبدیل \`tag\` و \`alias\` قدیمی به شکل جمع.

### جستجو، نشانک‌ها و پنل‌ها

- جستجو با \`OR\`، پرانتز، عبارت باقاعده، ویژگی‌ها مثل \`[status:done]\`، و \`line:\`، \`block:\`، \`section:\`، \`content:\` و \`task:\`، و حساسیت به حروف بزرگ و کوچک.
- نمایش همهٔ نتیجه‌های هر یادداشت با متن اطرافش، مرتب‌سازی‌های بیشتر، کپی نتیجه‌ها، جستجوهای اخیر و جستجو در یک پوشه.
- نشانک برای تیتر، بلوک، پوشه، جستجو و گراف، با گروه‌بندی و چیدن دلخواه.
- فرمان‌های اخیر و سنجاق‌شده در پالت، و باز کردن یک یادداشت تصادفی.
- در پنل سرفصل‌ها بخش‌ها را با کشیدن جابه‌جا کنید، در آن بگردید و سرفصل‌ها را جمع کنید.
- همهٔ لینک‌های هر یادداشت با فیلتر و مرتب‌سازی، بک‌لینک‌ها پایین خود یادداشت، نام‌های بدون لینک و پنل پاورقی‌ها.

### تب‌ها و پنجره‌ها

- چند یادداشت کنار هم با تقسیم صفحه، تب در پنجرهٔ جدا و تب‌های پشته‌ای.
- باز کردن دوبارهٔ تب بسته‌شده با \`Ctrl+Shift+T\` و جابه‌جایی تب‌ها با کشیدن.
- گراف، سرفصل‌ها و لینک‌هایی که همیشه دنبال یک یادداشت‌اند، و یادداشت در نوار کناری.
- جابه‌جایی پنل‌ها بین دو نوار، چند میان‌بر برای یک فرمان، و فرمان‌های تغییر نام، انتقال، تکثیر، حذف و کپی مسیر برای یادداشت باز.

### فایل‌ها

- انتخاب چند فایل با هم برای انتقال یا حذف.
- صفحهٔ «فایل‌های حذف‌شده» برای دیدن و برگرداندن، و انتخاب سطل سیستم، سطل گنجینه یا حذف دائمی.
- پیوست‌ها کنار یادداشت یا در زیرپوشهٔ آن، و یادداشت تازه در پوشهٔ یادداشت باز.
- کنار گذاشتن پوشه‌ها از جستجو و پیشنهادها، دنبال کردن فایل باز در درخت، و باز کردن یادداشت با برنامهٔ دیگر.
- فاصله و سقف نسخه‌های تاریخچه، پاک کردن تاریخچه، و تاریخچه برای بوم‌ها.

### گراف، بوم و PDF

- **گراف:** گروه رنگی با عبارت جستجو، گراف محلی با عمق دلخواه، پیوست‌ها و یادداشت‌های ساخته‌نشده، فلش جهت و حرکت با صفحه‌کلید.
- **کارت‌های بوم:** صفحهٔ وب زنده، نوشتن یادداشت داخل کارت، صدا، ویدیو و PDF، نمایش فقط یک تیتر یا بلوک، و تبدیل کارت متنی به یادداشت.
- **چیدمان بوم:** هم‌تراز کردن و پخش یکنواخت کارت‌ها، عکس پس‌زمینهٔ گروه، قفل بوم، بزرگ‌نمایی روی انتخاب و رفتن به گروه.
- **PDF:** اندازهٔ کاغذ، حاشیه، حالت افقی، مقیاس و عنوان در خروجی، جستجوی دقیق‌تر، دو صفحه کنار هم و لینک به متن انتخاب‌شده.

### گوشی، همگام‌سازی و سایت

- **اشتراک‌گذاری با نوسیدین:** متن، لینک، عکس یا فایل را از برنامه‌های دیگر به یادداشت دلخواه بفرستید.
- **یادداشت سریع و صوتی** از آیکون برنامه یا کاشی تنظیمات سریع اندروید. در کامپیوتر \`Ctrl+Alt+Q\` را بزنید.
- **حرکت‌های انگشت:** نوارها را با کشیدن از کنار صفحه باز کنید و برای پایین کشیدن صفحه یک فرمان بگذارید. دکمه‌های ویرایشگر و نوار پایین گوشی هم قابل چیدن‌اند.
- **رمزنگاری سرتاسری:** نام و محتوای فایل‌ها پیش از رفتن به فضای ابری رمز می‌شوند. اول همهٔ دستگاه‌ها را به ۱.۵ به‌روز کنید و رمز را جای امنی نگه دارید، چون قابل بازیابی نیست.
- **گنجینهٔ مشترک** با دعوت افراد از گیت‌هاب، و رمز برای سایت منتشرشده.

### تازه‌های خود نوسیدین

- **کتابخانه و تماشاخانه:** هر عنوان فقط یک بار ثبت می‌شود. تعداد دفعات خواندن یا دیدن، «می‌خواهم دوباره ببینم»، نوبت بعدی و پیش‌نیاز هر عنوان را ثبت کنید.
- **تمرین زبان** حالا در ۱۴ زبان است. در ویدیوها و جمله‌هایشان بگردید، دیکته بنویسید، واژه‌های پرتکرار را ببینید و هدف روزانه بگذارید.
- **آموزش:** ۹۶ موضوع در ۱۴ زبان، از جمله آمدن از ابسیدین و روش استفاده برای درس، نوشتن، پژوهش، کار و خانواده.
- **تنظیمات:** دو بخش تازهٔ «ابسیدین» و «نوارها و حرکت‌های انگشت»، با پرش سریع در صفحه‌های بلند.

### باگ‌های رفع‌شده

- ویرایش یک ویژگی دیگر توضیح‌ها و مقدارهای تودرتو و چندخطی YAML را پاک نمی‌کند.
- تغییر نام یا جابه‌جایی یادداشت دیگر لینک‌ها را نمی‌شکند. لینک‌ها در متن، ویژگی‌ها و بوم‌ها به‌روز می‌شوند.
- اگر برنامهٔ دیگری فایل را عوض کند، تغییرش از بین نمی‌رود. دو تغییر ترکیب می‌شوند یا نسخهٔ دیگر جدا ذخیره می‌شود.
- لینک به تیتر، چه در همان یادداشت و چه تیترهای علامت‌دار مثل \`What's new?\`، به جای درست می‌رود.
- امبد یک تیتر یا بلوک دیگر کل یادداشت را نشان نمی‌دهد.
- لینک‌های مارک‌داون به یادداشت‌ها باز می‌شوند و همراه لینک‌های داخل ویژگی‌ها در بک‌لینک‌ها می‌آیند.
- متن \`%%توضیح%%\` و شناسهٔ بلوک‌ها دیگر در نمای خواندن، چاپ و خروجی دیده نمی‌شود.
- پیشنهاد لینک برای دو یادداشت هم‌نام، مسیر درست را می‌نویسد.
- ساعت ویژگی‌های تاریخ با ویرایش پاک نمی‌شود.
- یوتیوب و توییت با نحو عکس دیگر به شکل عکس شکسته دیده نمی‌شوند.
- در نمای دوتکه، بخش خواندن هنگام پیمایش به اول صفحه نمی‌پرد.
- تاریخچهٔ یادداشت بعد از تغییر نام می‌ماند.
- عنوان‌های تکراری قفسه یکی می‌شوند یا برنامه درباره‌شان می‌پرسد.
- نام پوشه‌های بلند و مشابه در فهرست‌ها و منوها از هم قابل تشخیص است، و پنل‌های کناری مرتب‌تر شده‌اند.

## Version 1.5.0

Since 1.4.6, you can create bases, save workspaces and record audio inside notes. The ribbon groups the quick switcher, graph, new canvas, daily note, template picker and command palette together.

Before you start: \`Ctrl+1\` to \`Ctrl+9\` now switch tabs, and the view modes moved to \`Ctrl+Alt+1\` to \`Ctrl+Alt+3\`. Links open in the same tab, and \`Ctrl+click\` opens a new one.

### Five core Obsidian tools

- **Bases:** open, create and edit \`.base\` files. Table, card, list and board views have filters, sorting, grouping, formulas, summaries and CSV export, and a base can sit inside a note.
- **Workspaces:** save the layout of tabs and panels under a name and bring it back from the tab list, the vault menu or the command palette.
- **Note composer:** merge two notes, or move a section to another note. Links are updated.
- **Audio recorder:** record from a note’s three-dot menu, its context menu or the command palette. The sound is added at the end of that note.
- **Web viewer:** in the desktop app, open a web page from a new tab, switch to reader view and save the text as a note.

### Plugins, themes and moving from Obsidian

- **Obsidian plugins:** install from the plugin list and use their commands, buttons and settings here. Plugins that need Node or Electron, such as Git, do not run, and plugins cannot be installed in the web version.
- **Obsidian themes and snippets:** an Obsidian theme styles the whole app. NoSidian's own themes step aside while one is on.
- **Obsidian settings:** hotkeys, bookmarks, property types, the template folder, snippets and graph colors are read from \`.obsidian\`. That folder is never changed.
- **Only what Obsidian has:** one switch in Settings puts the other features aside. Your data stays, and turning it off brings everything back.
- **Import notes** from Notion, Evernote, OneNote, Apple Notes, Google Keep, Roam, Logseq, CSV, HTML and Word. \`.one\` files cannot be read.
- **Outside connections:** \`obsidian://\` and \`nosidian://\` links, opening \`.md\` files with NoSidian, the \`nosidian-cli\` command line program, and a browser extension that saves pages, selections and highlights.

### Links and embeds

- **Link suggestions:** after \`[[\` you get files, aliases, headings and blocks. Use \`[[##\` and \`[[^^\` to search the whole vault.
- **Aliases** work in links, search and the quick switcher.
- **Links and embeds to a heading or block** work in the editor and the reading view. Right-click a heading or block to copy its link.
- **Link format:** shortest, relative or full path, and Markdown links instead of Wikilinks.
- **Live embeds in the editor:** notes, audio, video, PDF with a page number, canvases, search results, web pages, YouTube and posts, including embeds inside embeds.
- Invert a picture with \`#invert\`, and use internal links in Mermaid diagrams.

### Editor

- Multiple cursors, column selection and Vim mode.
- Text copied from the web is pasted as Markdown with its formatting and links.
- Math, Mermaid diagrams and HTML are drawn in the editor.
- Rename a note by editing its title, switch between editing and reading with \`Ctrl+E\`, and show the raw text with a command.
- Find and replace in every text view of a note.
- Fold headings, lists and callouts, with commands to fold or unfold all.
- Custom callouts with CSS, changing a callout's type by right-click, and custom task marks such as \`[/]\` and \`[-]\`.
- A full right-click menu, every app command in the \`/\` menu, headings 4 to 6, and highlight colors by emoji.
- A spell checker with a choice of languages and your own words, text size with Ctrl and the mouse wheel, and a separate code font.
- Tab indentation, indent guides, a right-to-left default and correct word counts for Chinese and Japanese.
- Drag table rows and columns to move them, and duplicate them.
- Insert a template, the date or the time into the open note. Template properties are merged with the note's own.

### Properties and tags

- A panel of every property in the vault with its count, and a tree of nested tags.
- Rename a property or tag in all notes.
- Date and time properties, a link from a date to its daily note, and \`cssclasses\` for the look of a note.
- Add a property with \`Ctrl+;\`, and convert old \`tag\` and \`alias\` to the plural form.

### Search, bookmarks and panels

- Search with \`OR\`, parentheses, regular expressions, properties such as \`[status:done]\`, \`line:\`, \`block:\`, \`section:\`, \`content:\` and \`task:\`, and match case.
- See every match in a note with its context, more sort orders, copied results, recent searches and search in one folder.
- Bookmark headings, blocks, folders, searches and the graph, in groups you arrange.
- Recent and pinned commands in the palette, and a random note.
- In Outline, drag headings to move sections, search and fold.
- Every link of a note with filter and sort, backlinks under the note itself, unlinked mentions and a footnotes panel.

### Tabs and windows

- Several notes side by side in split panes, a tab in its own window, and stacked tabs.
- Reopen a closed tab with \`Ctrl+Shift+T\`, and drag tabs to reorder them.
- A graph, outline or links view that stays with one note, and notes in the sidebar.
- Move panels between the two sidebars, give a command several hotkeys, and rename, move, duplicate, delete or copy the path of the open note by command.

### Files

- Select several files to move or delete together.
- A Deleted files page to view and restore, and a choice of system trash, vault trash or permanent deletion.
- Attachments beside the note or in its subfolder, and new notes in the folder of the open note.
- Exclude folders from search and suggestions, follow the open file in the tree, and open a note in another app.
- Set how often and how many history versions are kept, clear history, and get history for canvases.

### Graph, canvas and PDF

- **Graph:** color groups by search, a local graph with its own depth, attachments and notes not created yet, arrows, and keyboard movement.
- **Canvas cards:** live web pages, writing a note inside its card, audio, video and PDF, showing one heading or block, and turning a text card into a note.
- **Canvas layout:** align and distribute cards, group background pictures, a lock, zoom to the selection and jump to a group.
- **PDF:** paper size, margins, landscape, scale and title for export, more precise search, two pages side by side, and links to selected text.

### Phone, sync and site

- **Share to NoSidian:** send text, links, pictures or files from other apps to a note you choose.
- **Quick and voice notes** from the app icon or an Android Quick Settings tile. On a computer, press \`Ctrl+Alt+Q\`.
- **Gestures:** swipe from the edge to open the sidebars, and set a command for pulling down. The editor buttons and the phone's bottom bar can be arranged too.
- **End-to-end encryption:** file names and contents are sealed before they reach the cloud. Update every device to 1.5 first, and keep the password safe because it cannot be recovered.
- **Shared vaults** by inviting people on GitHub, and a password for your published site.

### New in NoSidian itself

- **Books and films:** each title is on the shelf once. Log every time you read or watched it, mark it to see again, order what comes next and set what must come first.
- **Language practice** is now in 14 languages. Search videos and the sentences in them, take dictation, see frequent words and set a daily goal.
- **Learn:** 96 topics in 14 languages, including moving from Obsidian and using the app for study, writing, research, work and family.
- **Settings:** two new pages, Obsidian and Toolbars and gestures, with jump links on long pages.

### Fixed

- Editing one property no longer removes comments or nested and multi-line YAML values.
- Renaming or moving a note no longer breaks links to it. Links in text, properties and canvases are updated.
- Changes made by another app are no longer lost. Both edits are joined, or the other version is saved separately.
- Links to a heading reach it, both in the same note and for headings with punctuation such as \`What's new?\`.
- Embedding one heading or block no longer shows the whole note.
- Markdown links to notes open them, and count as backlinks together with links in properties.
- \`%%comments%%\` and block ids no longer show in the reading view, print or exports.
- Link suggestions write the right path when two notes share a name.
- Editing a date property no longer drops its time.
- YouTube and posts written with picture syntax no longer show as a broken picture.
- In split view, the reading side no longer jumps to the top while scrolling.
- A note keeps its history after it is renamed.
- Duplicate shelf titles are joined, or the app asks about them.
- Long, similar folder names can be told apart in lists and menus, and the side panels are tidier.
`;export{e as default};
