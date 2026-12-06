// Words the published site itself shows (search box, panel names, dates).
// They follow the site's language, not the app's, so a Persian app can
// publish a German site.

export interface SiteWords {
  search: string; noResults: string; toc: string; backlinks: string; noBacklinks: string; graph: string; fullGraph: string;
  recent: string; tags: string; tagged: string; folder: string; notes: string; minRead: string; home: string;
  notFound: string; notFoundBody: string; theme: string; menu: string; copy: string; copied: string; explorer: string;
  close: string; updated: string; openNote: string;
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
