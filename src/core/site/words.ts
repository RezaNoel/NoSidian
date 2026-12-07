// Words the published site itself shows (search box, panel names, dates).
// They follow the site's language, not the app's, so a Persian app can
// publish a German site.

export interface SiteWords {
  search: string; noResults: string; toc: string; backlinks: string; noBacklinks: string; graph: string; fullGraph: string;
  recent: string; tags: string; tagged: string; folder: string; notes: string; minRead: string; home: string;
  notFound: string; notFoundBody: string; theme: string; menu: string; copy: string; copied: string; explorer: string;
  close: string; updated: string; openNote: string;
}

/** Extra words of the "website" style (blog, contact form, sharing). */
export interface WebsiteWords {
  blog: string; latest: string; allPosts: string; readMore: string; newer: string; older: string; pageN: string;
  prev: string; next: string; related: string; share: string; copyLink: string; linkCopied: string;
  name: string; email: string; message: string; send: string; sending: string; sent: string; sendFailed: string;
  phone: string; address: string; backToTop: string; skip: string; noPosts: string; comments: string;
}

const WW: Record<string, WebsiteWords> = {
  en: { blog: "Blog", latest: "Latest posts", allPosts: "All posts", readMore: "Read more", newer: "Newer posts", older: "Older posts", pageN: "Page {n}", prev: "Previous", next: "Next", related: "Related posts", share: "Share", copyLink: "Copy link", linkCopied: "Link copied", name: "Name", email: "Email", message: "Message", send: "Send", sending: "Sending", sent: "Thanks, your message was sent.", sendFailed: "The message could not be sent. Please try again.", phone: "Phone", address: "Address", backToTop: "Back to top", skip: "Skip to content", noPosts: "No posts yet", comments: "Comments" },
  fa: { blog: "وبلاگ", latest: "تازه‌ترین نوشته‌ها", allPosts: "همه‌ی نوشته‌ها", readMore: "ادامه‌ی مطلب", newer: "نوشته‌های جدیدتر", older: "نوشته‌های قدیمی‌تر", pageN: "صفحه‌ی {n}", prev: "قبلی", next: "بعدی", related: "نوشته‌های مرتبط", share: "اشتراک‌گذاری", copyLink: "کپی پیوند", linkCopied: "پیوند کپی شد", name: "نام", email: "ایمیل", message: "پیام", send: "ارسال", sending: "در حال ارسال", sent: "ممنون، پیامت فرستاده شد.", sendFailed: "پیام فرستاده نشد. لطفا دوباره امتحان کن.", phone: "تلفن", address: "نشانی", backToTop: "بازگشت به بالا", skip: "رفتن به محتوا", noPosts: "هنوز نوشته‌ای نیست", comments: "دیدگاه‌ها" },
  ar: { blog: "المدونة", latest: "أحدث المقالات", allPosts: "كل المقالات", readMore: "اقرأ المزيد", newer: "مقالات أحدث", older: "مقالات أقدم", pageN: "الصفحة {n}", prev: "السابق", next: "التالي", related: "مقالات ذات صلة", share: "مشاركة", copyLink: "نسخ الرابط", linkCopied: "تم نسخ الرابط", name: "الاسم", email: "البريد الإلكتروني", message: "الرسالة", send: "إرسال", sending: "جار الإرسال", sent: "شكرا، تم إرسال رسالتك.", sendFailed: "تعذر إرسال الرسالة. حاول مرة أخرى.", phone: "الهاتف", address: "العنوان", backToTop: "العودة إلى الأعلى", skip: "انتقل إلى المحتوى", noPosts: "لا توجد مقالات بعد", comments: "التعليقات" },
  de: { blog: "Blog", latest: "Neueste Beiträge", allPosts: "Alle Beiträge", readMore: "Weiterlesen", newer: "Neuere Beiträge", older: "Ältere Beiträge", pageN: "Seite {n}", prev: "Zurück", next: "Weiter", related: "Ähnliche Beiträge", share: "Teilen", copyLink: "Link kopieren", linkCopied: "Link kopiert", name: "Name", email: "E-Mail", message: "Nachricht", send: "Senden", sending: "Wird gesendet", sent: "Danke, deine Nachricht wurde gesendet.", sendFailed: "Die Nachricht konnte nicht gesendet werden. Bitte versuche es erneut.", phone: "Telefon", address: "Adresse", backToTop: "Nach oben", skip: "Zum Inhalt springen", noPosts: "Noch keine Beiträge", comments: "Kommentare" },
  fr: { blog: "Blog", latest: "Derniers articles", allPosts: "Tous les articles", readMore: "Lire la suite", newer: "Articles plus récents", older: "Articles plus anciens", pageN: "Page {n}", prev: "Précédent", next: "Suivant", related: "Articles liés", share: "Partager", copyLink: "Copier le lien", linkCopied: "Lien copié", name: "Nom", email: "E-mail", message: "Message", send: "Envoyer", sending: "Envoi en cours", sent: "Merci, votre message a été envoyé.", sendFailed: "Le message n'a pas pu être envoyé. Veuillez réessayer.", phone: "Téléphone", address: "Adresse", backToTop: "Retour en haut", skip: "Aller au contenu", noPosts: "Pas encore d'articles", comments: "Commentaires" },
  es: { blog: "Blog", latest: "Últimas entradas", allPosts: "Todas las entradas", readMore: "Leer más", newer: "Entradas más recientes", older: "Entradas anteriores", pageN: "Página {n}", prev: "Anterior", next: "Siguiente", related: "Entradas relacionadas", share: "Compartir", copyLink: "Copiar enlace", linkCopied: "Enlace copiado", name: "Nombre", email: "Correo", message: "Mensaje", send: "Enviar", sending: "Enviando", sent: "Gracias, tu mensaje se envió.", sendFailed: "No se pudo enviar el mensaje. Inténtalo de nuevo.", phone: "Teléfono", address: "Dirección", backToTop: "Volver arriba", skip: "Ir al contenido", noPosts: "Aún no hay entradas", comments: "Comentarios" },
  it: { blog: "Blog", latest: "Ultimi articoli", allPosts: "Tutti gli articoli", readMore: "Continua a leggere", newer: "Articoli più recenti", older: "Articoli meno recenti", pageN: "Pagina {n}", prev: "Precedente", next: "Successivo", related: "Articoli correlati", share: "Condividi", copyLink: "Copia link", linkCopied: "Link copiato", name: "Nome", email: "Email", message: "Messaggio", send: "Invia", sending: "Invio in corso", sent: "Grazie, il tuo messaggio è stato inviato.", sendFailed: "Impossibile inviare il messaggio. Riprova.", phone: "Telefono", address: "Indirizzo", backToTop: "Torna su", skip: "Vai al contenuto", noPosts: "Ancora nessun articolo", comments: "Commenti" },
  "pt-BR": { blog: "Blog", latest: "Posts recentes", allPosts: "Todos os posts", readMore: "Ler mais", newer: "Posts mais novos", older: "Posts mais antigos", pageN: "Página {n}", prev: "Anterior", next: "Próximo", related: "Posts relacionados", share: "Compartilhar", copyLink: "Copiar link", linkCopied: "Link copiado", name: "Nome", email: "E-mail", message: "Mensagem", send: "Enviar", sending: "Enviando", sent: "Obrigado, sua mensagem foi enviada.", sendFailed: "Não foi possível enviar a mensagem. Tente de novo.", phone: "Telefone", address: "Endereço", backToTop: "Voltar ao topo", skip: "Ir para o conteúdo", noPosts: "Ainda não há posts", comments: "Comentários" },
  ru: { blog: "Блог", latest: "Новые записи", allPosts: "Все записи", readMore: "Читать дальше", newer: "Новее", older: "Старше", pageN: "Страница {n}", prev: "Назад", next: "Далее", related: "Похожие записи", share: "Поделиться", copyLink: "Копировать ссылку", linkCopied: "Ссылка скопирована", name: "Имя", email: "Эл. почта", message: "Сообщение", send: "Отправить", sending: "Отправка", sent: "Спасибо, сообщение отправлено.", sendFailed: "Не удалось отправить сообщение. Попробуйте ещё раз.", phone: "Телефон", address: "Адрес", backToTop: "Наверх", skip: "Перейти к содержимому", noPosts: "Записей пока нет", comments: "Комментарии" },
  tr: { blog: "Blog", latest: "Son yazılar", allPosts: "Tüm yazılar", readMore: "Devamını oku", newer: "Daha yeni yazılar", older: "Daha eski yazılar", pageN: "Sayfa {n}", prev: "Önceki", next: "Sonraki", related: "İlgili yazılar", share: "Paylaş", copyLink: "Bağlantıyı kopyala", linkCopied: "Bağlantı kopyalandı", name: "Ad", email: "E-posta", message: "Mesaj", send: "Gönder", sending: "Gönderiliyor", sent: "Teşekkürler, mesajın gönderildi.", sendFailed: "Mesaj gönderilemedi. Lütfen tekrar dene.", phone: "Telefon", address: "Adres", backToTop: "Başa dön", skip: "İçeriğe geç", noPosts: "Henüz yazı yok", comments: "Yorumlar" },
  zh: { blog: "博客", latest: "最新文章", allPosts: "全部文章", readMore: "阅读全文", newer: "较新的文章", older: "较早的文章", pageN: "第 {n} 页", prev: "上一篇", next: "下一篇", related: "相关文章", share: "分享", copyLink: "复制链接", linkCopied: "链接已复制", name: "姓名", email: "邮箱", message: "留言", send: "发送", sending: "正在发送", sent: "谢谢，你的留言已发送。", sendFailed: "留言发送失败，请重试。", phone: "电话", address: "地址", backToTop: "回到顶部", skip: "跳到内容", noPosts: "还没有文章", comments: "评论" },
  ja: { blog: "ブログ", latest: "最新の記事", allPosts: "すべての記事", readMore: "続きを読む", newer: "新しい記事", older: "古い記事", pageN: "{n} ページ", prev: "前へ", next: "次へ", related: "関連記事", share: "共有", copyLink: "リンクをコピー", linkCopied: "リンクをコピーしました", name: "お名前", email: "メール", message: "メッセージ", send: "送信", sending: "送信中", sent: "メッセージを送信しました。ありがとうございます。", sendFailed: "送信できませんでした。もう一度お試しください。", phone: "電話", address: "住所", backToTop: "ページの先頭へ", skip: "本文へ移動", noPosts: "まだ記事はありません", comments: "コメント" },
  ko: { blog: "블로그", latest: "최신 글", allPosts: "모든 글", readMore: "더 읽기", newer: "최신 글 보기", older: "이전 글 보기", pageN: "{n}페이지", prev: "이전", next: "다음", related: "관련 글", share: "공유", copyLink: "링크 복사", linkCopied: "링크를 복사했습니다", name: "이름", email: "이메일", message: "메시지", send: "보내기", sending: "보내는 중", sent: "감사합니다. 메시지를 보냈습니다.", sendFailed: "메시지를 보내지 못했습니다. 다시 시도해 주세요.", phone: "전화", address: "주소", backToTop: "맨 위로", skip: "본문으로 건너뛰기", noPosts: "아직 글이 없습니다", comments: "댓글" },
  hi: { blog: "ब्लॉग", latest: "नई पोस्ट", allPosts: "सभी पोस्ट", readMore: "और पढ़ें", newer: "नई पोस्ट", older: "पुरानी पोस्ट", pageN: "पेज {n}", prev: "पिछला", next: "अगला", related: "संबंधित पोस्ट", share: "शेयर करें", copyLink: "लिंक कॉपी करें", linkCopied: "लिंक कॉपी हो गया", name: "नाम", email: "ईमेल", message: "संदेश", send: "भेजें", sending: "भेजा जा रहा है", sent: "धन्यवाद, आपका संदेश भेज दिया गया।", sendFailed: "संदेश नहीं भेजा जा सका। फिर से कोशिश करें।", phone: "फ़ोन", address: "पता", backToTop: "ऊपर जाएं", skip: "सामग्री पर जाएं", noPosts: "अभी कोई पोस्ट नहीं", comments: "टिप्पणियां" },
};

export function websiteWords(lang: string): WebsiteWords {
  return WW[lang] ?? WW[lang.split("-")[0]] ?? WW.en;
}

const W: Record<string, SiteWords> = {
  en: {
    search: "Search", noResults: "No results", toc: "On this page", backlinks: "Linked from", noBacklinks: "No notes link here yet", graph: "Graph", fullGraph: "Show the whole graph",
    recent: "Recent notes", tags: "Tags", tagged: "Tagged {tag}", folder: "Folder", notes: "Notes: {n}", minRead: "{n} min read", home: "Home",
    notFound: "Page not found", notFoundBody: "This page does not exist or is not published.", theme: "Switch light and dark", menu: "Menu", copy: "Copy", copied: "Copied", explorer: "Explore",
    close: "Close", updated: "Updated", openNote: "Open note",
  },
  fa: {
    search: "جستجو", noResults: "نتیجه‌ای پیدا نشد", toc: "در این صفحه", backlinks: "پیوند از", noBacklinks: "هنوز یادداشتی به اینجا پیوند نداده", graph: "گراف", fullGraph: "نمایش کل گراف",
    recent: "یادداشت‌های اخیر", tags: "برچسب‌ها", tagged: "برچسب {tag}", folder: "پوشه", notes: "{n} یادداشت", minRead: "{n} دقیقه مطالعه", home: "خانه",
    notFound: "صفحه پیدا نشد", notFoundBody: "این صفحه وجود ندارد یا منتشر نشده است.", theme: "تغییر حالت روشن و تیره", menu: "منو", copy: "کپی", copied: "کپی شد", explorer: "مرور",
    close: "بستن", updated: "به‌روزرسانی", openNote: "باز کردن یادداشت",
  },
  ar: {
    search: "بحث", noResults: "لا توجد نتائج", toc: "في هذه الصفحة", backlinks: "مرتبط من", noBacklinks: "لا توجد ملاحظات ترتبط هنا بعد", graph: "المخطط", fullGraph: "عرض المخطط كاملا",
    recent: "ملاحظات حديثة", tags: "الوسوم", tagged: "الوسم {tag}", folder: "مجلد", notes: "{n} ملاحظات", minRead: "{n} دقائق قراءة", home: "الرئيسية",
    notFound: "الصفحة غير موجودة", notFoundBody: "هذه الصفحة غير موجودة أو غير منشورة.", theme: "التبديل بين الفاتح والداكن", menu: "القائمة", copy: "نسخ", copied: "تم النسخ", explorer: "استكشاف",
    close: "إغلاق", updated: "تم التحديث", openNote: "فتح الملاحظة",
  },
  de: {
    search: "Suchen", noResults: "Keine Ergebnisse", toc: "Auf dieser Seite", backlinks: "Verlinkt von", noBacklinks: "Noch keine Notiz verlinkt hierher", graph: "Graph", fullGraph: "Ganzen Graph zeigen",
    recent: "Neueste Notizen", tags: "Tags", tagged: "Getaggt mit {tag}", folder: "Ordner", notes: "{n} Notizen", minRead: "{n} Min. Lesezeit", home: "Startseite",
    notFound: "Seite nicht gefunden", notFoundBody: "Diese Seite existiert nicht oder ist nicht veröffentlicht.", theme: "Hell und dunkel wechseln", menu: "Menü", copy: "Kopieren", copied: "Kopiert", explorer: "Entdecken",
    close: "Schließen", updated: "Aktualisiert", openNote: "Notiz öffnen",
  },
  fr: {
    search: "Rechercher", noResults: "Aucun résultat", toc: "Sur cette page", backlinks: "Lié depuis", noBacklinks: "Aucune note ne pointe ici pour l'instant", graph: "Graphe", fullGraph: "Afficher tout le graphe",
    recent: "Notes récentes", tags: "Étiquettes", tagged: "Étiquette {tag}", folder: "Dossier", notes: "{n} notes", minRead: "{n} min de lecture", home: "Accueil",
    notFound: "Page introuvable", notFoundBody: "Cette page n'existe pas ou n'est pas publiée.", theme: "Basculer clair et sombre", menu: "Menu", copy: "Copier", copied: "Copié", explorer: "Explorer",
    close: "Fermer", updated: "Mis à jour", openNote: "Ouvrir la note",
  },
  es: {
    search: "Buscar", noResults: "Sin resultados", toc: "En esta página", backlinks: "Enlazado desde", noBacklinks: "Aún no hay notas que enlacen aquí", graph: "Grafo", fullGraph: "Ver el grafo completo",
    recent: "Notas recientes", tags: "Etiquetas", tagged: "Etiqueta {tag}", folder: "Carpeta", notes: "{n} notas", minRead: "{n} min de lectura", home: "Inicio",
    notFound: "Página no encontrada", notFoundBody: "Esta página no existe o no está publicada.", theme: "Cambiar claro y oscuro", menu: "Menú", copy: "Copiar", copied: "Copiado", explorer: "Explorar",
    close: "Cerrar", updated: "Actualizado", openNote: "Abrir nota",
  },
  it: {
    search: "Cerca", noResults: "Nessun risultato", toc: "In questa pagina", backlinks: "Collegato da", noBacklinks: "Nessuna nota collega qui per ora", graph: "Grafo", fullGraph: "Mostra tutto il grafo",
    recent: "Note recenti", tags: "Tag", tagged: "Tag {tag}", folder: "Cartella", notes: "{n} note", minRead: "{n} min di lettura", home: "Home",
    notFound: "Pagina non trovata", notFoundBody: "Questa pagina non esiste o non è pubblicata.", theme: "Passa tra chiaro e scuro", menu: "Menu", copy: "Copia", copied: "Copiato", explorer: "Esplora",
    close: "Chiudi", updated: "Aggiornato", openNote: "Apri nota",
  },
  "pt-BR": {
    search: "Buscar", noResults: "Nenhum resultado", toc: "Nesta página", backlinks: "Ligado de", noBacklinks: "Nenhuma nota liga aqui ainda", graph: "Grafo", fullGraph: "Mostrar o grafo inteiro",
    recent: "Notas recentes", tags: "Tags", tagged: "Tag {tag}", folder: "Pasta", notes: "{n} notas", minRead: "{n} min de leitura", home: "Início",
    notFound: "Página não encontrada", notFoundBody: "Esta página não existe ou não foi publicada.", theme: "Alternar claro e escuro", menu: "Menu", copy: "Copiar", copied: "Copiado", explorer: "Explorar",
    close: "Fechar", updated: "Atualizado", openNote: "Abrir nota",
  },
  tr: {
    search: "Ara", noResults: "Sonuç yok", toc: "Bu sayfada", backlinks: "Bağlantı veren", noBacklinks: "Henüz buraya bağlanan not yok", graph: "Grafik", fullGraph: "Tüm grafiği göster",
    recent: "Son notlar", tags: "Etiketler", tagged: "{tag} etiketi", folder: "Klasör", notes: "{n} not", minRead: "{n} dk okuma", home: "Ana sayfa",
    notFound: "Sayfa bulunamadı", notFoundBody: "Bu sayfa yok ya da yayımlanmadı.", theme: "Açık ve koyu arasında geç", menu: "Menü", copy: "Kopyala", copied: "Kopyalandı", explorer: "Keşfet",
    close: "Kapat", updated: "Güncellendi", openNote: "Notu aç",
  },
  ru: {
    search: "Поиск", noResults: "Ничего не найдено", toc: "На этой странице", backlinks: "Ссылаются", noBacklinks: "Пока ни одна заметка не ссылается сюда", graph: "Граф", fullGraph: "Показать весь граф",
    recent: "Недавние заметки", tags: "Теги", tagged: "Тег {tag}", folder: "Папка", notes: "Заметок: {n}", minRead: "{n} мин чтения", home: "Главная",
    notFound: "Страница не найдена", notFoundBody: "Этой страницы нет или она не опубликована.", theme: "Светлая или тёмная тема", menu: "Меню", copy: "Копировать", copied: "Скопировано", explorer: "Обзор",
    close: "Закрыть", updated: "Обновлено", openNote: "Открыть заметку",
  },
  ja: {
    search: "検索", noResults: "結果がありません", toc: "このページの内容", backlinks: "このノートへのリンク", noBacklinks: "まだリンクしているノートはありません", graph: "グラフ", fullGraph: "グラフ全体を表示",
    recent: "最近のノート", tags: "タグ", tagged: "タグ {tag}", folder: "フォルダー", notes: "{n} 件のノート", minRead: "{n} 分で読めます", home: "ホーム",
    notFound: "ページが見つかりません", notFoundBody: "このページは存在しないか、公開されていません。", theme: "ライトとダークを切り替え", menu: "メニュー", copy: "コピー", copied: "コピーしました", explorer: "一覧",
    close: "閉じる", updated: "更新", openNote: "ノートを開く",
  },
  zh: {
    search: "搜索", noResults: "没有结果", toc: "本页内容", backlinks: "反向链接", noBacklinks: "还没有笔记链接到这里", graph: "图谱", fullGraph: "显示完整图谱",
    recent: "最近的笔记", tags: "标签", tagged: "标签 {tag}", folder: "文件夹", notes: "{n} 篇笔记", minRead: "阅读约 {n} 分钟", home: "首页",
    notFound: "页面不存在", notFoundBody: "此页面不存在或未发布。", theme: "切换浅色和深色", menu: "菜单", copy: "复制", copied: "已复制", explorer: "浏览",
    close: "关闭", updated: "更新于", openNote: "打开笔记",
  },
  ko: {
    search: "검색", noResults: "결과 없음", toc: "이 페이지에서", backlinks: "이 노트를 링크한 곳", noBacklinks: "아직 여기를 링크한 노트가 없습니다", graph: "그래프", fullGraph: "전체 그래프 보기",
    recent: "최근 노트", tags: "태그", tagged: "태그 {tag}", folder: "폴더", notes: "노트 {n}개", minRead: "{n}분 읽기", home: "홈",
    notFound: "페이지를 찾을 수 없습니다", notFoundBody: "이 페이지는 없거나 게시되지 않았습니다.", theme: "밝은 테마와 어두운 테마 전환", menu: "메뉴", copy: "복사", copied: "복사됨", explorer: "둘러보기",
    close: "닫기", updated: "업데이트", openNote: "노트 열기",
  },
  hi: {
    search: "खोजें", noResults: "कोई परिणाम नहीं", toc: "इस पेज पर", backlinks: "यहाँ से लिंक", noBacklinks: "अभी कोई नोट यहाँ लिंक नहीं करता", graph: "ग्राफ़", fullGraph: "पूरा ग्राफ़ दिखाएँ",
    recent: "हाल के नोट", tags: "टैग", tagged: "टैग {tag}", folder: "फ़ोल्डर", notes: "{n} नोट", minRead: "{n} मिनट पढ़ाई", home: "होम",
    notFound: "पेज नहीं मिला", notFoundBody: "यह पेज मौजूद नहीं है या प्रकाशित नहीं है।", theme: "हल्का और गहरा बदलें", menu: "मेनू", copy: "कॉपी करें", copied: "कॉपी हो गया", explorer: "देखें",
    close: "बंद करें", updated: "अपडेट", openNote: "नोट खोलें",
  },
};

export const SITE_LANGUAGES = Object.keys(W);

export function siteWords(lang: string): SiteWords {
  return W[lang] ?? W[lang.split("-")[0]] ?? W.en;
}

export function isRtl(lang: string): boolean {
  return ["fa", "ar", "he", "ur", "ps", "ckb"].includes(lang.split("-")[0]);
}

export function fill(s: string, vars: Record<string, string | number>): string {
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}
