// Extra stylesheet of the "website" style, added after the shared site CSS.
// Mobile first: one column below 720px, wider grids above. No rule may make
// the page wider than the screen.
export default String.raw`
/* ---------- website style ---------- */
.w-site{--pad:clamp(1rem,4vw,2rem);--sec-y:clamp(3rem,8vw,5.5rem);--btn-radius:var(--radius);line-height:1.7}
.w-site.btn-pill{--btn-radius:999px}
.w-site.btn-square{--btn-radius:2px}
.w-site main{display:block;min-height:60vh}
.w-site h1,.w-site h2,.w-site h3{margin:0 0 .6em;overflow-wrap:anywhere}
.w-site h1{font-size:clamp(2rem,5.5vw,3.3rem);letter-spacing:-.01em}
.w-site h2{font-size:clamp(1.5rem,3.6vw,2.2rem)}
.w-site h3{font-size:1.15rem}
.wrap{width:100%;max-width:var(--site-width);margin:0 auto;padding-inline:var(--pad)}
.wrap.narrow{max-width:calc(var(--width) + 2 * var(--pad))}
.skip{position:absolute;inset-inline-start:-999px;top:.5rem;z-index:90;background:var(--dark);color:var(--light);padding:.5rem .9rem;border-radius:var(--radius)}
.skip:focus{inset-inline-start:.5rem}
.icon{width:1.15em;height:1.15em}
[dir="rtl"] .flip-rtl,[dir="ltr"] .flip{transform:scaleX(-1)}

/* buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:.45rem;min-height:2.75rem;padding:.6rem 1.25rem;border-radius:var(--btn-radius);border:1px solid transparent;font-weight:600;line-height:1.2;cursor:pointer;text-align:center;transition:background-color .15s,border-color .15s,color .15s;max-width:100%}
.btn-primary{background:var(--secondary);color:var(--light)}
.btn-primary:hover{background:var(--tertiary);color:var(--light)}
.btn-ghost{border-color:var(--lightgray);color:var(--dark);background:transparent}
.btn-ghost:hover{border-color:var(--secondary);color:var(--secondary)}
.btns{display:flex;flex-wrap:wrap;gap:.75rem;margin-top:1.6rem}
.btns.center,.align-center .btns{justify-content:center}
.icon-button{display:inline-grid;place-items:center;width:2.6rem;height:2.6rem;border-radius:var(--btn-radius);border:1px solid transparent;background:none;color:var(--darkgray);cursor:pointer}
.icon-button:hover{border-color:var(--lightgray);color:var(--dark)}

/* header */
.w-header{position:relative;z-index:40;background:color-mix(in srgb,var(--light) 92%,transparent);border-bottom:1px solid var(--lightgray);backdrop-filter:saturate(1.2) blur(10px);-webkit-backdrop-filter:saturate(1.2) blur(10px)}
.w-header.sticky{position:sticky;top:0}
.over-hero .w-header.clear{background:transparent;border-color:transparent;backdrop-filter:none;-webkit-backdrop-filter:none}
.over-hero .w-header.clear.scrolled{background:color-mix(in srgb,var(--light) 92%,transparent);border-color:var(--lightgray)}
.header-row{display:flex;align-items:center;gap:1rem;min-height:4rem}
.brand{display:inline-flex;align-items:center;gap:.6rem;color:var(--dark);font-family:var(--font-heading);font-weight:700;font-size:1.15rem;min-width:0;margin-inline-end:auto}
.brand span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.brand img{height:2.2rem;width:auto;max-width:10rem;object-fit:contain}
.w-nav{display:flex;align-items:center;gap:1rem}
.nav-list{display:flex;flex-wrap:wrap;gap:.2rem;list-style:none;margin:0;padding:0}
.nav-list a{display:block;padding:.45rem .75rem;border-radius:var(--btn-radius);color:var(--darkgray);font-weight:500}
.nav-list a:hover{color:var(--dark);background:var(--highlight)}
.nav-list a[aria-current="page"]{color:var(--secondary)}
.w-tools{display:flex;align-items:center;gap:.2rem}
.nav-toggle{display:none}
@media (max-width:900px){
  .nav-toggle{display:inline-grid}
  .w-nav{display:none;position:absolute;inset-inline:0;top:100%;flex-direction:column;align-items:stretch;gap:.5rem;padding:.75rem var(--pad) 1.25rem;background:var(--light);border-bottom:1px solid var(--lightgray);box-shadow:0 18px 30px rgba(0,0,0,.08);max-height:calc(100vh - 4rem);overflow-y:auto}
  .w-nav.open{display:flex}
  .nav-list{flex-direction:column}
  .nav-list a{padding:.75rem .5rem;font-size:1.05rem}
  .nav-cta{width:100%}
  .brand{margin-inline-end:auto}
  .w-nav{order:3}
}

/* sections */
.sec{padding-block:var(--sec-y);position:relative}
.sec+.sec.bg-none{padding-top:0}
.sec.bg-soft{background:color-mix(in srgb,var(--secondary) 6%,var(--light))}
.sec.bg-accent{background:var(--secondary);color:var(--light)}
.sec.bg-accent h1,.sec.bg-accent h2,.sec.bg-accent h3,.sec.bg-accent .eyebrow,.sec.bg-accent .content p,.sec.bg-accent .content li,.sec.bg-accent a:not(.btn){color:var(--light)}
.sec.bg-accent .btn-primary{background:var(--light);color:var(--secondary)}
.sec.bg-accent .btn-ghost{border-color:color-mix(in srgb,var(--light) 60%,transparent);color:var(--light)}
.sec.bg-image{background:linear-gradient(color-mix(in srgb,#000 55%,transparent),color-mix(in srgb,#000 55%,transparent)),var(--bg-image) center/cover no-repeat;color:#fff}
.sec.bg-image h1,.sec.bg-image h2,.sec.bg-image h3,.sec.bg-image .eyebrow,.sec.bg-image .content p,.sec.bg-image a:not(.btn){color:#fff}
.sec.bg-image .btn-ghost{border-color:rgba(255,255,255,.6);color:#fff}
.align-center .sec-head,.align-center .hero-text,.align-center>.wrap>.content,.align-center .cta-box{text-align:center;margin-inline:auto}
.sec-head{max-width:46rem;margin-bottom:2rem}
.align-center .sec-head{margin-inline:auto}
.eyebrow{font-size:.9rem;font-weight:600;color:var(--secondary);margin:0 0 .5rem}
.sec .content{margin-top:0}
.sec .content>:last-child{margin-bottom:0}
.page-head{padding-block:clamp(2.5rem,6vw,4rem) 0}
.page-head h1{margin:0}
.page-head .chips{margin-top:1rem}

/* hero */
.sec-hero{padding-block:clamp(4rem,11vw,8rem)}
.over-hero .sec-hero:first-child{margin-top:-4rem;padding-top:clamp(7rem,14vw,11rem)}
.hero-text{max-width:44rem}
.align-center .hero-text{margin-inline:auto}
.hero-text .content{font-size:1.15rem}
.hero-text .content p{color:inherit;opacity:.9}
.hero-media img{display:block;width:100%;height:auto;border-radius:calc(var(--radius) * 2)}
.hero-media.wide{margin-top:3rem}

/* split rows */
.split{display:grid;gap:clamp(2rem,5vw,4rem);align-items:center}
@media (min-width:860px){.split{grid-template-columns:1fr 1fr}.split.reverse>:first-child{order:2}}
.about-media img{display:block;width:100%;height:auto;border-radius:calc(var(--radius) * 2);aspect-ratio:4/5;object-fit:cover;max-height:34rem}

/* grids and cards */
.grid{display:grid;gap:1.25rem;grid-template-columns:minmax(0,1fr)}
@media (min-width:640px){.grid.cols-2,.grid.cols-3,.grid.cols-4{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (min-width:960px){.grid.cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}.grid.cols-4{grid-template-columns:repeat(4,minmax(0,1fr))}}
.card{display:flex;flex-direction:column;background:var(--light);border:1px solid var(--lightgray);border-radius:calc(var(--radius) * 1.5);overflow:hidden;min-width:0;color:inherit}
.bg-soft .card{background:var(--light)}
.bg-accent .card,.bg-image .card{background:color-mix(in srgb,var(--light) 96%,transparent);color:var(--darkgray)}
.bg-accent .card h3,.bg-image .card h3{color:var(--dark)}
.card-body{padding:1.25rem 1.35rem 1.4rem;display:flex;flex-direction:column;gap:.5rem;flex:1}
.card-body h3{margin:0}
.card-body h3 a{color:var(--dark)}
.card-body h3 a:hover{color:var(--secondary)}
.card-body p{margin:0}
.card-media{display:block;aspect-ratio:16/10;overflow:hidden;background:var(--highlight)}
.card-media img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .3s}
.card:hover .card-media img{transform:scale(1.03)}
.link-card:hover{border-color:var(--secondary)}
.feature{padding:1.5rem;gap:.4rem}
.feature h3{margin:.4rem 0 0}
.feature .content p{color:var(--darkgray)}
.feature-icon{display:inline-grid;place-items:center;width:2.8rem;height:2.8rem;border-radius:var(--radius);background:var(--highlight);color:var(--secondary)}
.feature-icon .icon{width:1.4rem;height:1.4rem}
.feature-img{width:100%;height:auto;border-radius:var(--radius);margin-bottom:.4rem}
.v-plain .feature{border:0;background:none;padding:0}
.chips{display:flex;flex-wrap:wrap;gap:.4rem;margin:0}
.chip{display:inline-flex;align-items:center;gap:.3rem;padding:.2rem .65rem;border-radius:999px;background:var(--highlight);color:var(--darkgray);font-size:.85rem}
a.chip:hover{color:var(--secondary)}
.chips.big .chip{font-size:1rem;padding:.4rem .9rem}

/* posts */
.post-card .meta{margin:0;font-size:.85rem}
.post-list{display:flex;flex-direction:column;gap:1rem}
.post-card.row{flex-direction:column}
@media (min-width:720px){.post-card.row{flex-direction:row}.post-card.row .card-media{flex:0 0 32%;aspect-ratio:auto;min-height:10rem}}
.pager{display:flex;justify-content:space-between;align-items:center;gap:1rem;margin-top:2.5rem;flex-wrap:wrap}

/* stats */
.stats{margin:0}
.stat{padding:1.25rem;border-radius:calc(var(--radius) * 1.5);background:var(--highlight);text-align:center}
.stat dd{margin:0;font-family:var(--font-heading);font-size:clamp(2rem,5vw,2.8rem);font-weight:700;color:var(--secondary);line-height:1.1}
.stat dt{order:2;color:var(--darkgray)}
.stat{display:flex;flex-direction:column-reverse;gap:.3rem}
.bg-accent .stat{background:color-mix(in srgb,var(--light) 14%,transparent)}
.bg-accent .stat dd,.bg-accent .stat dt{color:var(--light)}

/* testimonials */
.quote{padding:1.5rem;margin:0;gap:1rem;justify-content:space-between}
.quote blockquote{margin:0;font-size:1.05rem;color:var(--dark)}
.quote figcaption{display:flex;align-items:center;gap:.75rem}
.quote figcaption img{width:2.8rem;height:2.8rem;border-radius:50%;object-fit:cover}
.quote figcaption span{display:flex;flex-direction:column;min-width:0}
.quote small{color:var(--gray)}

/* timeline */
.timeline{list-style:none;margin:0;padding:0;border-inline-start:2px solid var(--lightgray);display:flex;flex-direction:column;gap:1.75rem;max-width:48rem}
.timeline li{position:relative;padding-inline-start:1.5rem;display:grid;gap:.25rem}
.timeline li::before{content:"";position:absolute;inset-inline-start:-.45rem;top:.45rem;width:.8rem;height:.8rem;border-radius:50%;background:var(--secondary)}
.timeline .when{font-size:.88rem;font-weight:600;color:var(--secondary)}
.timeline h3{margin:0}
.align-center .timeline{margin-inline:auto}

/* skills */
.skills{list-style:none;margin:0;padding:0}
.skills li{display:grid;gap:.35rem}
.skill-name{font-weight:600;color:var(--dark)}
.bar{display:block;height:.5rem;border-radius:999px;background:var(--lightgray);overflow:hidden}
.bar>span{display:block;height:100%;background:var(--secondary);border-radius:inherit}

/* faq */
.faq{display:flex;flex-direction:column;gap:.6rem}
.faq details{border:1px solid var(--lightgray);border-radius:var(--radius);padding:0 1.1rem;background:var(--light)}
.faq summary{cursor:pointer;padding:1rem 0;font-weight:600;color:var(--dark);list-style:none;display:flex;justify-content:space-between;gap:1rem}
.faq summary::-webkit-details-marker{display:none}
.faq summary::after{content:"+";font-size:1.3rem;line-height:1;color:var(--secondary)}
.faq details[open] summary::after{content:"−"}
.faq details>.content{padding-bottom:1rem}

/* call to action */
.cta-box{max-width:44rem}
.sec-cta.bg-none .cta-box,.sec-cta.bg-soft .cta-box{padding:clamp(2rem,5vw,3.5rem);border-radius:calc(var(--radius) * 2);background:var(--highlight);max-width:none}

/* contact */
.contact-grid{display:grid;gap:2.5rem}
@media (min-width:860px){.contact-grid{grid-template-columns:1fr 1fr;align-items:start}.contact-grid.single{grid-template-columns:1fr}}
.contact-list{list-style:none;margin:1.5rem 0;padding:0;display:flex;flex-direction:column;gap:.75rem}
.contact-list li{display:flex;align-items:center;gap:.7rem;min-width:0}
.contact-list a,.contact-list span{overflow-wrap:anywhere}
.contact-list .icon{color:var(--secondary)}
.contact-form{padding:1.5rem;gap:1rem}
.contact-form label{display:flex;flex-direction:column;gap:.35rem;font-weight:500;color:var(--dark)}
.contact-form input,.contact-form textarea{font:inherit;width:100%;padding:.7rem .85rem;border:1px solid var(--lightgray);border-radius:var(--radius);background:var(--light);color:var(--dark)}
.contact-form input:focus,.contact-form textarea:focus{outline:2px solid var(--secondary);outline-offset:0;border-color:transparent}
.contact-form textarea{resize:vertical;min-height:8rem}
.contact-form .hp{position:absolute;inset-inline-start:-9999px;width:1px;height:1px;opacity:0}
.contact-form .btn{align-self:flex-start}
.form-status{margin:0;min-height:1.4em;color:var(--secondary)}
.form-status.error{color:#c0392b}

/* social */
.social{display:flex;flex-wrap:wrap;gap:.5rem;list-style:none;margin:1rem 0 0;padding:0}
.social a{display:inline-flex;align-items:center;gap:.4rem;padding:.4rem .75rem;border:1px solid var(--lightgray);border-radius:999px;color:var(--darkgray);font-size:.9rem}
.social a:hover{border-color:var(--secondary);color:var(--secondary)}

/* gallery */
.gallery figure{margin:0}
.gallery img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:var(--radius);display:block}
.gallery figcaption{font-size:.9rem;color:var(--gray);margin-top:.4rem}

/* own code */
.code-root{min-width:0;max-width:100%;overflow-x:auto}

/* posts and pages */
.post{padding-block:clamp(2rem,6vw,3.5rem) var(--sec-y)}
.post .back{display:inline-flex;align-items:center;gap:.4rem;margin-bottom:1.5rem;color:var(--gray)}
.post .back:hover{color:var(--secondary)}
.post-head{margin-bottom:2rem}
.post-head .meta{margin:0 0 .6rem}
.post-head h1{margin-bottom:.8rem}
.post-cover{margin:0 0 2rem}
.post-cover img{width:100%;height:auto;border-radius:calc(var(--radius) * 1.5);display:block}
.post .content{font-size:1.05rem}
.post>.wrap>.chips{margin-top:2rem}
.share{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;margin-top:2.5rem;padding-top:1.5rem;border-top:1px solid var(--lightgray)}
.share>span{font-weight:600;color:var(--dark);margin-inline-end:.3rem}
.share a,.share button{padding:.35rem .8rem;border:1px solid var(--lightgray);border-radius:999px;background:none;color:var(--darkgray);font-size:.88rem;cursor:pointer}
.share a:hover,.share button:hover{border-color:var(--secondary);color:var(--secondary)}
.prev-next{display:grid;gap:1rem;margin-top:2.5rem}
@media (min-width:640px){.prev-next{grid-template-columns:1fr 1fr}}
.prev-next a{padding:1rem 1.2rem;gap:.2rem}
.prev-next a.next{text-align:end}
.prev-next small{color:var(--gray)}
.prev-next span{color:var(--dark);font-weight:600}
.related,.comments{margin-top:3rem}
.related .grid.cols-3{grid-template-columns:minmax(0,1fr)}
@media (min-width:720px){.related .grid.cols-3{grid-template-columns:repeat(2,minmax(0,1fr))}}
.simple-list{list-style:none;margin:0;padding:0}
.simple-list li{display:flex;justify-content:space-between;gap:1rem;padding:.7rem 0;border-bottom:1px solid var(--lightgray)}

/* footer */
.w-footer{border-top:1px solid var(--lightgray);padding-top:3rem;margin-top:0;background:color-mix(in srgb,var(--lightgray) 25%,var(--light))}
.footer-grid{display:grid;gap:2rem}
@media (min-width:760px){.footer-grid{grid-template-columns:2fr 1fr 1fr}}
.footer-about p{color:var(--darkgray);max-width:28rem;margin:.75rem 0 0}
.footer-links{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.5rem}
.footer-links a{color:var(--darkgray)}
.footer-links a:hover{color:var(--secondary)}
.footer-bottom{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.5rem 2rem;padding-block:1.5rem;margin-top:2.5rem;border-top:1px solid var(--lightgray);color:var(--gray);font-size:.9rem}
.footer-bottom p{margin:0}
.to-top{position:fixed;inset-inline-end:1rem;bottom:1rem;z-index:30;display:grid;place-items:center;width:2.75rem;height:2.75rem;border-radius:50%;background:var(--secondary);color:var(--light);box-shadow:0 6px 18px rgba(0,0,0,.18);opacity:0;pointer-events:none;transition:opacity .2s}
.to-top.show{opacity:1;pointer-events:auto}
.to-top:hover{color:var(--light);background:var(--tertiary)}

/* reveal on scroll */
.animate .reveal{opacity:0;transform:translateY(14px);transition:opacity .5s ease,transform .5s ease}
.animate .reveal.in{opacity:1;transform:none}
@media (prefers-reduced-motion:reduce){.animate .reveal{opacity:1;transform:none;transition:none}}
@media print{.w-header,.w-footer,.to-top,.share{display:none}}
`;
