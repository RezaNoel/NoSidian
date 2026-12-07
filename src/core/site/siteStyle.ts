// Stylesheet of the published site (static/site.css), after the theme variables.
export default String.raw`
/* NoSidian published site. Colors, fonts and sizes come from the theme
   variables written above this file; everything else lives here. */
*,*::before,*::after{box-sizing:border-box}
html{font-size:var(--font-size);-webkit-text-size-adjust:100%;scroll-padding-top:4.5rem}
body{margin:0;background:var(--light);color:var(--darkgray);font-family:var(--font-body);line-height:1.65;overflow-x:hidden;overflow-wrap:break-word}
a{color:var(--secondary);text-decoration:none}
a:hover{color:var(--tertiary)}
svg{width:1.1em;height:1.1em;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}
button{font:inherit;color:inherit}
:focus-visible{outline:2px solid var(--secondary);outline-offset:2px;border-radius:4px}
h1,h2,h3,h4,h5,h6{font-family:var(--font-heading);color:var(--dark);line-height:1.25;margin:1.8em 0 .6em}
.muted{color:var(--gray)}

/* layout */
.page{display:grid;grid-template-columns:minmax(0,1fr);gap:2.5rem;max-width:calc(var(--width) + 40rem);margin:0 auto;padding:2rem 1.5rem 3rem}
body.has-left .page{grid-template-columns:15.5rem minmax(0,1fr)}
body.has-right .page{grid-template-columns:minmax(0,1fr) 17rem}
body.has-left.has-right .page{grid-template-columns:15.5rem minmax(0,1fr) 17rem}
.center{min-width:0;width:100%;max-width:var(--width);justify-self:center}
.sidebar{position:sticky;top:1.5rem;align-self:start;max-height:calc(100vh - 3rem);overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column;gap:1.4rem;min-width:0;scrollbar-width:thin}
body.has-header .sidebar{top:5rem;max-height:calc(100vh - 6rem)}
.sidebar h3,.center>section h3{font-size:.95rem;margin:0 0 .5rem}
.sidebar ul,.center>section ul{list-style:none;margin:0;padding:0}
.sidebar li{margin:.15rem 0}
.mobile-bar{display:none}
.tools-row{display:flex;gap:.4rem;align-items:center}
.tools-row .search-button{flex:1;min-width:0}

/* header */
.site-header{position:sticky;top:0;z-index:20;background:color-mix(in srgb,var(--light) 88%,transparent);backdrop-filter:blur(10px);border-block-end:1px solid var(--lightgray)}
.header-inner{display:flex;align-items:center;gap:1.5rem;max-width:calc(var(--width) + 40rem);margin:0 auto;padding:.7rem 1.5rem;min-width:0}
.header-tools{display:flex;gap:.5rem;margin-inline-start:auto;align-items:center}
.site-header .site-title{font-size:1.15rem}
.site-header .search-button{width:auto}
.site-nav ul{display:flex;flex-wrap:wrap;gap:.3rem 1.1rem;list-style:none;margin:0;padding:0}
.site-nav a{color:var(--darkgray)}
.site-nav a:hover{color:var(--secondary)}
.sidebar .site-nav ul{flex-direction:column}

.site-title{font-family:var(--font-heading);font-weight:700;font-size:1.45rem;color:var(--dark);line-height:1.2}
.search-button{display:flex;align-items:center;gap:.5rem;width:100%;padding:.45rem .7rem;border:1px solid var(--lightgray);border-radius:var(--radius);background:var(--light);color:var(--gray);cursor:pointer;text-align:start}
.search-button:hover{border-color:var(--gray)}
.theme-button{display:inline-flex;align-items:center;justify-content:center;width:2.2rem;height:2.2rem;border:0;background:none;border-radius:var(--radius);cursor:pointer;color:var(--darkgray)}
.theme-button:hover{background:var(--highlight)}
:root[data-theme="dark"] .theme-button .moon,:root:not([data-theme="dark"]) .theme-button .sun{display:none}

/* explorer */
.explorer ul ul{padding-inline-start:.9rem;border-inline-start:1px solid var(--lightgray);margin-inline-start:.35rem}
.explorer a{color:var(--darkgray);display:block;padding:.1rem 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.explorer a:hover,.explorer a.active{color:var(--secondary)}
.explorer .folder-row{display:flex;align-items:center;gap:.2rem;min-width:0}
.explorer .folder-row>button{display:inline-flex;padding:.1rem;border:0;background:none;cursor:pointer;color:var(--gray);border-radius:4px}
.explorer .folder-row>a,.explorer .folder-row>span{color:var(--dark);font-weight:600;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.explorer .folder-row svg{transition:transform .15s}
.explorer .folder.closed>.folder-row svg{transform:rotate(-90deg)}
[dir="rtl"] .explorer .folder.closed>.folder-row svg{transform:rotate(90deg)}
.explorer .folder.closed>ul{display:none}

/* article */
.article-title{font-size:2.1rem;margin:.3rem 0 .4rem}
.breadcrumbs{display:flex;flex-wrap:wrap;gap:.35rem;font-size:.9rem;color:var(--gray)}
.breadcrumbs a{color:var(--gray)}
.breadcrumbs a:hover{color:var(--secondary)}
.meta{color:var(--gray);font-size:.92rem;margin:.2rem 0}
.taglist{display:flex;flex-wrap:wrap;gap:.4rem;list-style:none;padding:0;margin:.4rem 0}
.tag{display:inline-block;padding:.05rem .5rem;border-radius:999px;background:var(--highlight);color:var(--secondary);font-size:.88em}
.content{margin-top:1.4rem}
.content>:first-child{margin-top:0}
.content p,.content li{color:var(--darkgray)}
.content a.internal{background:var(--highlight);padding:0 .2rem;border-radius:4px}
.content a.external::after{content:"↗";font-size:.75em;margin-inline-start:.15em}
.content .broken{color:var(--gray);text-decoration:underline dotted}
.content img,.content video{max-width:100%;height:auto;border-radius:var(--radius)}
.content audio{width:100%}
.content iframe.pdf{width:100%;height:80vh;border:1px solid var(--lightgray);border-radius:var(--radius)}
.content hr{border:0;border-top:1px solid var(--lightgray);margin:2rem 0}
.content blockquote{margin:1rem 0;padding:.2rem 1rem;border-inline-start:3px solid var(--lightgray);color:var(--darkgray)}
.content mark{background:var(--textHighlight);color:inherit;border-radius:3px;padding:0 .1em}
.content table{display:block;max-width:100%;overflow-x:auto;border-collapse:collapse;margin:1rem 0}
.content th,.content td{border:1px solid var(--lightgray);padding:.4rem .7rem;text-align:start}
.content th{background:var(--highlight)}
.content ul.contains-task-list,.content li:has(>.task-box){list-style:none}
.content .task-box{margin-inline-end:.4rem}
.content code{font-family:var(--font-code);font-size:.9em;background:var(--highlight);padding:.1em .3em;border-radius:4px}
.content .code-block{position:relative;margin:1rem 0;border:1px solid var(--lightgray);border-radius:var(--radius);background:color-mix(in srgb,var(--lightgray) 30%,var(--light))}
.content .code-head{display:flex;justify-content:space-between;align-items:center;padding:.3rem .7rem;font-size:.8rem;color:var(--gray);border-bottom:1px solid var(--lightgray)}
.content .code-copy{border:0;background:none;cursor:pointer;color:var(--gray);font-size:.8rem}
.content .code-copy:hover{color:var(--secondary)}
.content pre{margin:0;padding:.8rem 1rem;white-space:pre-wrap;word-break:break-word}
.content pre code{background:none;padding:0;font-size:.88em}
.content .math-block{overflow-x:auto;overflow-y:hidden;margin:1rem 0}
.content .transclude{border:1px solid var(--lightgray);background:color-mix(in srgb,var(--highlight) 50%,transparent);border-radius:var(--radius);padding:.6rem 1rem}
.content .transclude-title{display:inline-block;font-weight:600;margin-bottom:.3rem}
.content .mermaid-block{display:flex;justify-content:center;margin:1rem 0}
.content .mermaid-block svg{width:auto;height:auto;max-width:100%;stroke:initial;fill:initial}

/* callouts */
.callout{--c:var(--secondary);margin:1rem 0;padding:.7rem 1rem;border-radius:var(--radius);border:1px solid color-mix(in srgb,var(--c) 35%,transparent);background:color-mix(in srgb,var(--c) 9%,transparent)}
.callout-title{font-weight:600;color:var(--c);list-style:none;cursor:default}
details.callout>summary{cursor:pointer}
details.callout>summary::-webkit-details-marker{display:none}
details.callout>summary::after{content:"▾";margin-inline-start:.4rem;font-size:.8em}
details.callout:not([open])>summary::after{content:"▸"}
.callout-body>:first-child{margin-top:.4rem}
.callout-body>:last-child{margin-bottom:0}
.callout-info,.callout-todo{--c:#3b82f6}
.callout-tip,.callout-success{--c:#16a34a}
.callout-question,.callout-warning{--c:#d97706}
.callout-failure,.callout-danger,.callout-bug{--c:#dc2626}
.callout-example{--c:#7c3aed}
.callout-quote{--c:var(--gray)}
.callout-abstract,.callout-important{--c:#0891b2}

/* code colors */
.hljs-comment,.hljs-quote{color:var(--gray);font-style:italic}
.hljs-keyword,.hljs-selector-tag,.hljs-literal,.hljs-built_in{color:#c2410c}
.hljs-string,.hljs-attr,.hljs-template-tag{color:#15803d}
.hljs-number,.hljs-symbol,.hljs-bullet{color:#7c3aed}
.hljs-title,.hljs-section,.hljs-name,.hljs-function{color:#2563eb}
.hljs-type,.hljs-class,.hljs-variable{color:#b45309}
:root[data-theme="dark"] .hljs-keyword,:root[data-theme="dark"] .hljs-selector-tag,:root[data-theme="dark"] .hljs-literal,:root[data-theme="dark"] .hljs-built_in{color:#fb923c}
:root[data-theme="dark"] .hljs-string,:root[data-theme="dark"] .hljs-attr{color:#86efac}
:root[data-theme="dark"] .hljs-number,:root[data-theme="dark"] .hljs-symbol{color:#c4b5fd}
:root[data-theme="dark"] .hljs-title,:root[data-theme="dark"] .hljs-section,:root[data-theme="dark"] .hljs-name,:root[data-theme="dark"] .hljs-function{color:#93c5fd}
:root[data-theme="dark"] .hljs-type,:root[data-theme="dark"] .hljs-class{color:#fcd34d}

/* lists of pages */
.page-list{list-style:none;padding:0;margin:1rem 0}
.page-list li{padding:.7rem 0;border-bottom:1px solid var(--lightgray)}
.page-list li>a{font-weight:600;font-size:1.05rem}
.content .page-list a.internal,.content .folder-list a{background:none;padding:0}
.content .folder-list a{padding:.35rem .8rem}
.page-list time{display:block;font-size:.85rem;color:var(--gray)}
.page-list p{margin:.2rem 0 0;font-size:.95rem}
.folder-list{display:flex;flex-wrap:wrap;gap:.5rem;list-style:none;padding:0}
.folder-list a{display:block;padding:.35rem .8rem;border:1px solid var(--lightgray);border-radius:var(--radius)}
.tag-index{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:.6rem}
.recent li{margin:.45rem 0}
.recent time{display:block;font-size:.8rem;color:var(--gray)}
.tag-cloud p{display:flex;flex-wrap:wrap;gap:.35rem;margin:0}
.toc li a{color:var(--gray);display:block;padding:.1rem 0;font-size:.92rem}
.toc li a:hover,.toc li a.active{color:var(--secondary)}
.toc .d1{padding-inline-start:.8rem}.toc .d2{padding-inline-start:1.6rem}.toc .d3{padding-inline-start:2.4rem}
.center>section{margin-top:2.5rem;padding-top:1.2rem;border-top:1px solid var(--lightgray)}
.center>section li{margin:.3rem 0}

/* graph */
.graph-box{position:relative;height:15rem;border:1px solid var(--lightgray);border-radius:var(--radius);overflow:hidden}
.graph-box canvas{width:100%;height:100%;display:block;cursor:grab}
.graph-expand{position:absolute;top:.4rem;inset-inline-end:.4rem;border:0;background:var(--light);border-radius:6px;padding:.25rem;cursor:pointer;color:var(--gray)}
.graph-expand:hover{color:var(--secondary)}
.graph-full{position:fixed;inset:0;z-index:60;background:color-mix(in srgb,var(--light) 70%,transparent);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:4vh 4vw}
.graph-full .graph-box{width:100%;height:100%;background:var(--light)}

/* search */
.search-overlay{position:fixed;inset:0;z-index:70;background:color-mix(in srgb,var(--dark) 35%,transparent);display:flex;justify-content:center;align-items:flex-start;padding:10vh 1rem 1rem}
.search-panel{width:100%;max-width:40rem;background:var(--light);border:1px solid var(--lightgray);border-radius:calc(var(--radius) + 4px);box-shadow:0 20px 60px rgba(0,0,0,.25);overflow:hidden;display:flex;flex-direction:column;max-height:75vh}
.search-panel input{width:100%;border:0;border-bottom:1px solid var(--lightgray);background:none;color:var(--dark);font:inherit;font-size:1.1rem;padding:.9rem 1.1rem;outline:none}
.search-results{overflow-y:auto;padding:.4rem}
.search-results a{display:block;padding:.55rem .8rem;border-radius:var(--radius);color:var(--darkgray)}
.search-results a.sel,.search-results a:hover{background:var(--highlight)}
.search-results b{display:block;color:var(--dark)}
.search-results small{display:block;color:var(--gray);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.search-results mark{background:var(--textHighlight);color:inherit}
.search-results p{padding:.8rem;margin:0;color:var(--gray)}

/* popovers */
.popover{position:absolute;z-index:50;width:min(26rem,90vw);max-height:20rem;overflow:hidden;background:var(--light);border:1px solid var(--lightgray);border-radius:var(--radius);box-shadow:0 12px 40px rgba(0,0,0,.18);padding:1rem 1.2rem;font-size:.9rem;pointer-events:none}
.popover h1{font-size:1.3rem;margin:0 0 .5rem}

/* footer */
.site-footer{max-width:calc(var(--width) + 40rem);margin:0 auto;padding:1.5rem;border-top:1px solid var(--lightgray);color:var(--gray);font-size:.9rem;display:flex;flex-wrap:wrap;gap:.5rem 1.5rem;align-items:center}
.site-footer p{margin:0}
.site-footer ul{display:flex;flex-wrap:wrap;gap:.4rem 1rem;list-style:none;margin:0;padding:0}
.site-footer .made-with{margin-inline-start:auto;font-size:.8rem}

/* blog and minimal: one centered column */
body.layout-blog .page,body.layout-minimal .page{max-width:calc(var(--width) + 3rem)}

@media (max-width:1200px){
  body.has-left.has-right .page{grid-template-columns:14rem minmax(0,1fr)}
  body.has-right:not(.has-left) .page{grid-template-columns:minmax(0,1fr)}
  body.has-right .sidebar.right{grid-column:1/-1;position:static;max-height:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr));gap:1.5rem}
  body.has-left.has-right .sidebar.right{grid-column:2}
}
@media (max-width:800px){
  html{font-size:calc(var(--font-size) - 1px)}
  .page,body.has-left .page,body.has-left.has-right .page{grid-template-columns:minmax(0,1fr);padding:1rem 1rem 2rem;gap:1.5rem}
  body.has-left.has-right .sidebar.right{grid-column:1}
  .mobile-bar{display:flex;align-items:center;gap:.6rem;position:sticky;top:0;z-index:30;padding:.6rem 1rem;background:color-mix(in srgb,var(--light) 92%,transparent);backdrop-filter:blur(8px);border-block-end:1px solid var(--lightgray)}
  .mobile-bar .site-title{font-size:1.1rem;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .mobile-bar .search-button{width:auto;padding:.45rem}
  .mobile-bar .search-button span{display:none}
  .menu-button{display:inline-flex;border:1px solid var(--lightgray);background:var(--light);border-radius:var(--radius);padding:.45rem;cursor:pointer}
  body.has-header .mobile-bar{position:static;border:0;background:none;padding:0;justify-content:flex-end}
  .sidebar.left{position:fixed;inset-block:0;inset-inline-start:0;z-index:45;width:min(20rem,85vw);max-height:none;background:var(--light);padding:1.2rem;border-inline-end:1px solid var(--lightgray);transform:translateX(-105%);transition:transform .2s}
  [dir="rtl"] .sidebar.left{transform:translateX(105%)}
  body.menu-open .sidebar.left{transform:none}
  .article-title{font-size:1.7rem}
  .header-inner{gap:.8rem;flex-wrap:wrap;padding:.6rem 1rem}
  .site-header .search-button span{display:none}
  .site-footer .made-with{margin-inline-start:0}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}
@media print{.sidebar,.site-header,.site-footer,.menu-button{display:none!important}.page{display:block}}
`;
