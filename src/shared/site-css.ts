/**
 * Base stylesheet for published websites and the editor canvas.
 * Components use these classes plus per-instance `.u-<id>` rules generated from style props.
 * Theme values come from CSS variables emitted by `globalStylesCss`.
 */
export const SITE_CSS = String.raw`
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}*,*::before,*::after{animation-duration:.01ms!important;transition-duration:.01ms!important}}
body{margin:0;background:var(--lps-bg);color:var(--lps-text);font-family:var(--lps-font-body);font-size:17px;line-height:1.6;-webkit-font-smoothing:antialiased}
img,video,iframe{max-width:100%;display:block}
a{color:var(--lps-primary)}
h1,h2,h3,h4,h5,h6{font-family:var(--lps-font-heading);line-height:1.15;margin:0 0 .5em;letter-spacing:-.02em}
p{margin:0 0 1em}
.lps-page{min-height:100vh;display:flex;flex-direction:column}
.lps-sr{position:absolute!important;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.lps-skip{position:absolute;left:-9999px;top:8px;z-index:100;background:#fff;color:#000;padding:8px 12px;border-radius:6px}
.lps-skip:focus{left:8px}
:focus-visible{outline:2px solid var(--lps-primary);outline-offset:2px}

.lps-section{position:relative;padding:80px 24px}
.lps-inner{max-width:var(--lps-max);margin:0 auto;width:100%}
.lps-stack{display:flex;flex-direction:column;gap:16px}
.lps-container{display:flex;flex-direction:column;gap:16px}
.lps-row{flex-direction:row;flex-wrap:wrap}
.lps-columns{display:grid;grid-template-columns:repeat(var(--cols,var(--cols-d,2)),minmax(0,1fr));gap:32px}
.lps-columns>div{min-width:0;display:flex;flex-direction:column;gap:16px}
.lps-grid{display:grid;grid-template-columns:repeat(var(--cols,var(--cols-d,3)),minmax(0,1fr));gap:24px}
@media (max-width:1023px){.lps-stack-tablet{--cols:1!important}.lps-grid{--cols:2}}
@media (max-width:639px){.lps-stack-mobile,.lps-stack-tablet{--cols:1!important}.lps-grid{--cols:1}.lps-section{padding:56px 20px}}

.lps-heading{color:inherit}
.lps-h1{font-size:clamp(2.4rem,5vw,4rem)}.lps-h2{font-size:clamp(1.9rem,3.6vw,2.8rem)}.lps-h3{font-size:1.6rem}.lps-h4{font-size:1.3rem}.lps-h5{font-size:1.1rem}.lps-h6{font-size:1rem}
.lps-text{margin:0}
.lps-text p{margin:0 0 .8em}.lps-text>p:last-child{margin-bottom:0}
.lps-line p{margin:0;font:inherit}
.lps-muted{color:var(--lps-muted)}
.lps-rich>*:last-child{margin-bottom:0}
.lps-rich ul,.lps-rich ol{padding-left:1.4em}
.lps-rich blockquote{border-left:3px solid var(--lps-border);margin:0 0 1em;padding-left:1em;color:var(--lps-muted)}

.lps-figure{margin:0}
.lps-img{width:100%;height:auto;border-radius:var(--lps-radius);object-fit:cover}
.lps-figure figcaption{font-size:.875rem;color:var(--lps-muted);margin-top:8px}
.lps-ratio{position:relative;width:100%;overflow:hidden;border-radius:var(--lps-radius)}
.lps-ratio>img,.lps-ratio>iframe,.lps-ratio>video{position:absolute;inset:0;width:100%;height:100%;border:0;object-fit:cover}
.lps-gallery{display:grid;grid-template-columns:repeat(var(--cols,var(--cols-d,3)),minmax(0,1fr));gap:12px}
@media (max-width:639px){.lps-gallery{--cols:2}}
.lps-placeholder{display:flex;align-items:center;justify-content:center;background:var(--lps-surface);color:var(--lps-muted);border:1px dashed var(--lps-border);border-radius:var(--lps-radius);min-height:160px;font-size:14px;text-align:center;padding:16px}

.lps-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;font:inherit;font-weight:600;text-decoration:none;border-radius:999px;padding:12px 22px;border:1px solid transparent;cursor:pointer;transition:transform .15s ease,opacity .15s ease,background .15s ease;line-height:1.2}
.lps-btn:hover{transform:translateY(-1px)}
.lps-btn-primary{background:var(--lps-primary);color:var(--lps-primary-text)}
.lps-btn-secondary{background:var(--lps-text);color:var(--lps-bg)}
.lps-btn-outline{background:transparent;color:inherit;border-color:currentColor}
.lps-btn-ghost{background:transparent;color:inherit}
.lps-btn-sm{padding:8px 14px;font-size:.9rem}.lps-btn-lg{padding:16px 28px;font-size:1.1rem}
.lps-btn-full{display:flex;width:100%}
.lps-btns{display:flex;flex-wrap:wrap;gap:12px}
.lps-center{text-align:center;align-items:center;justify-content:center}
.lps-center .lps-btns{justify-content:center}

.lps-divider{border:0;border-top:1px solid var(--lps-border);margin:16px 0;width:100%}
.lps-list{margin:0;padding-left:1.3em}
.lps-list li{margin:.35em 0}
.lps-list-check{list-style:none;padding-left:0}
.lps-list-check li{position:relative;padding-left:1.7em}
.lps-list-check li::before{content:"";position:absolute;left:0;top:.45em;width:1em;height:.55em;border-left:2px solid var(--lps-primary);border-bottom:2px solid var(--lps-primary);transform:rotate(-45deg)}
.lps-list-none{list-style:none;padding-left:0}

.lps-header{position:relative;z-index:20;background:var(--lps-bg);border-bottom:1px solid var(--lps-border);padding:0 24px}
.lps-header.lps-sticky{position:sticky;top:0}
.lps-header-inner{max-width:var(--lps-max);margin:0 auto;display:flex;align-items:center;gap:24px;min-height:68px}
.lps-logo{display:flex;align-items:center;gap:10px;font-weight:700;font-size:1.15rem;color:inherit;text-decoration:none;margin-right:auto}
.lps-logo img{height:32px;width:auto}
.lps-nav{display:flex;align-items:center;gap:24px}
.lps-nav a{color:inherit;text-decoration:none;font-weight:500;opacity:.85}
.lps-nav a:hover{opacity:1}
.lps-menu-toggle{display:none}
.lps-menu-btn{display:none;cursor:pointer;padding:8px;margin-right:-8px}
.lps-menu-btn span{display:block;width:22px;height:2px;background:currentColor;margin:5px 0;border-radius:2px}
@media (max-width:767px){
  .lps-menu-btn{display:block}
  .lps-header .lps-nav-wrap{display:none;position:absolute;left:0;right:0;top:100%;background:var(--lps-bg);border-bottom:1px solid var(--lps-border);padding:16px 24px 24px}
  .lps-header .lps-nav{flex-direction:column;align-items:flex-start;gap:16px}
  .lps-menu-toggle:checked~.lps-nav-wrap{display:block}
}
.lps-nav-wrap{display:flex;align-items:center;gap:24px}
.lps-navbar{display:flex;flex-wrap:wrap;gap:24px;padding:12px 24px}

.lps-hero{padding:112px 24px}
.lps-hero-split{display:grid;grid-template-columns:1.05fr 1fr;gap:56px;align-items:center}
@media (max-width:900px){.lps-hero-split{grid-template-columns:1fr}}
.lps-hero-bg{color:#fff;background-size:cover;background-position:center}
.lps-eyebrow{display:inline-block;font-size:.8rem;font-weight:700;text-transform:uppercase;letter-spacing:.12em;color:var(--lps-primary);margin-bottom:16px}
.lps-hero-bg .lps-eyebrow{color:inherit;opacity:.85}
.lps-lead{font-size:1.2rem;color:var(--lps-muted);max-width:640px}
.lps-hero-bg .lps-lead{color:inherit;opacity:.9}
.lps-center .lps-lead{margin-left:auto;margin-right:auto}
.lps-section-head{max-width:720px;margin:0 auto 48px;text-align:center}

.lps-cards{display:grid;grid-template-columns:repeat(var(--cols,var(--cols-d,3)),minmax(0,1fr));gap:24px}
@media (max-width:1023px){.lps-cards{--cols:2}}
@media (max-width:639px){.lps-cards{--cols:1}}
.lps-card{background:var(--lps-surface);border:1px solid var(--lps-border);border-radius:var(--lps-radius);padding:28px}
.lps-card h3{font-size:1.2rem;margin-bottom:.4em}
.lps-card p{color:var(--lps-muted);margin:0}
.lps-icon{display:inline-flex;align-items:center;justify-content:center;color:var(--lps-primary)}
.lps-icon-badge{width:44px;height:44px;border-radius:12px;background:color-mix(in srgb,var(--lps-primary) 12%,transparent);margin-bottom:16px}

.lps-quote{font-size:1.05rem;margin:0 0 20px;color:var(--lps-text)}
.lps-person{display:flex;align-items:center;gap:12px}
.lps-avatar{width:44px;height:44px;border-radius:999px;object-fit:cover;background:var(--lps-border)}
.lps-person strong{display:block}
.lps-person span{color:var(--lps-muted);font-size:.9rem}

.lps-plan{display:flex;flex-direction:column;gap:16px}
.lps-plan-hl{border-color:var(--lps-primary);box-shadow:0 0 0 1px var(--lps-primary),0 18px 40px rgba(0,0,0,.08)}
.lps-price{font-size:2.6rem;font-weight:800;letter-spacing:-.03em;line-height:1}
.lps-price small{font-size:1rem;font-weight:500;color:var(--lps-muted)}
.lps-plan ul{margin:0;flex:1}

.lps-faq{max-width:800px;margin:0 auto}
.lps-faq details{border-bottom:1px solid var(--lps-border);padding:18px 0}
.lps-faq summary{cursor:pointer;font-weight:600;font-size:1.05rem;list-style:none;display:flex;justify-content:space-between;gap:16px}
.lps-faq summary::-webkit-details-marker{display:none}
.lps-faq summary::after{content:"+";font-size:1.4rem;line-height:1;color:var(--lps-muted)}
.lps-faq details[open] summary::after{content:"\2212"}
.lps-faq details p{margin:12px 0 0;color:var(--lps-muted)}

.lps-cta{border-radius:calc(var(--lps-radius) * 2);padding:64px 32px;background:var(--lps-primary);color:var(--lps-primary-text);text-align:center}
.lps-cta .lps-lead{color:inherit;opacity:.9;margin-left:auto;margin-right:auto}
.lps-cta .lps-btn-primary{background:var(--lps-primary-text);color:var(--lps-primary)}

.lps-stats{display:grid;grid-template-columns:repeat(var(--cols,var(--cols-d,4)),minmax(0,1fr));gap:24px;text-align:center}
@media (max-width:639px){.lps-stats{--cols:2}}
.lps-stat-value{font-size:2.6rem;font-weight:800;letter-spacing:-.03em;color:var(--lps-primary);line-height:1.1}
.lps-stat-label{color:var(--lps-muted)}

.lps-logos{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:40px}
.lps-logos img{height:36px;width:auto;object-fit:contain}
.lps-logos-gray img{filter:grayscale(1);opacity:.7}
.lps-logo-text{font-weight:700;font-size:1.2rem;color:var(--lps-muted)}

.lps-form{display:flex;flex-direction:column;gap:16px;max-width:560px;margin:0 auto;width:100%}
.lps-form-inline{flex-direction:row;flex-wrap:wrap}
.lps-form-inline .lps-field{flex:1 1 220px}
.lps-field{display:flex;flex-direction:column;gap:6px}
.lps-field label{font-weight:600;font-size:.92rem}
.lps-field input,.lps-field textarea,.lps-field select{font:inherit;padding:12px 14px;border:1px solid var(--lps-border);border-radius:10px;background:var(--lps-bg);color:var(--lps-text);width:100%}
.lps-field textarea{min-height:130px;resize:vertical}
.lps-check{flex-direction:row;align-items:center;gap:10px}
.lps-check input{width:auto}
.lps-hp{position:absolute!important;left:-10000px!important;width:1px;height:1px;overflow:hidden}
.lps-form-success{display:none;padding:16px;border-radius:10px;background:color-mix(in srgb,var(--lps-primary) 10%,transparent);border:1px solid var(--lps-primary);text-align:center}
.lps-form-wrap:target .lps-form-success{display:block}
.lps-form-wrap:target .lps-form{display:none}
.lps-req{color:#dc2626}

.lps-social{display:flex;flex-wrap:wrap;gap:10px}
.lps-social a{display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border:1px solid var(--lps-border);border-radius:999px;color:inherit;text-decoration:none;font-size:.92rem;font-weight:500}
.lps-social a:hover{border-color:currentColor}

.lps-footer{background:var(--lps-surface);border-top:1px solid var(--lps-border);padding:64px 24px 32px;margin-top:auto}
.lps-footer-grid{display:grid;grid-template-columns:2fr repeat(var(--cols,var(--cols-d,3)),1fr);gap:32px}
@media (max-width:767px){.lps-footer-grid{grid-template-columns:1fr 1fr}}
.lps-footer h4{font-size:.85rem;text-transform:uppercase;letter-spacing:.08em;color:var(--lps-muted);margin-bottom:14px}
.lps-footer ul{list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:8px}
.lps-footer a{color:inherit;text-decoration:none;opacity:.85}
.lps-footer-bottom{border-top:1px solid var(--lps-border);margin-top:40px;padding-top:24px;color:var(--lps-muted);font-size:.9rem;display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px}

.lps-html-frame{width:100%;border:0;display:block}
.lps-edit-frozen{position:relative;outline:1px dashed #38bdf8;outline-offset:-1px}
.lps-edit-frozen-tag{position:absolute;top:4px;right:4px;z-index:5;background:#0ea5e9;color:#fff;font:600 10px/1 system-ui,sans-serif;padding:4px 7px;border-radius:999px;pointer-events:none;letter-spacing:.02em}
.lps-group{min-width:0}
.lps-graphic{line-height:0}
.lps-graphic img{display:inline-block}
.lps-drawing{position:relative;width:100%;border-radius:var(--lps-radius)}
.lps-drawing svg{display:block;width:100%;height:auto;overflow:visible}
.lps-drawing-active{outline:2px dashed #8b5cf6;outline-offset:2px}
.lps-drawing-hint{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--lps-muted);font-size:14px;border:1px dashed var(--lps-border);border-radius:var(--lps-radius);pointer-events:none}
.lps-drawing:not(:has(path)){min-height:120px}
.lps-popup{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px;opacity:0;transition:opacity .2s}
.lps-popup.lps-open{opacity:1}
.lps-popup[hidden]{display:none}
.lps-popup-backdrop{position:absolute;inset:0;background:rgba(10,10,15,.55)}
.lps-popup-box{position:relative;width:100%;max-height:calc(100vh - 32px);overflow:auto;background:var(--lps-bg,#fff);color:var(--lps-text);border-radius:16px;box-shadow:0 24px 80px rgba(0,0,0,.3);transform:translateY(12px) scale(.98);transition:transform .2s}
.lps-open .lps-popup-box{transform:none}
.lps-popup-bottom-right,.lps-popup-bottom-left{align-items:flex-end;pointer-events:none}
.lps-popup-bottom-right{justify-content:flex-end}.lps-popup-bottom-left{justify-content:flex-start}
.lps-popup-bottom-right .lps-popup-backdrop,.lps-popup-bottom-left .lps-popup-backdrop,.lps-popup-top .lps-popup-backdrop,.lps-popup-bottom .lps-popup-backdrop{display:none}
.lps-popup-bottom-right .lps-popup-box,.lps-popup-bottom-left .lps-popup-box,.lps-popup-top .lps-popup-box,.lps-popup-bottom .lps-popup-box{pointer-events:auto}
.lps-popup-top,.lps-popup-bottom{padding:0;pointer-events:none}
.lps-popup-top{align-items:flex-start}.lps-popup-bottom{align-items:flex-end}
.lps-popup-top .lps-popup-box,.lps-popup-bottom .lps-popup-box{max-width:none!important;border-radius:0}
.lps-popup-close{position:absolute;top:8px;right:10px;z-index:2;width:32px;height:32px;border:0;border-radius:999px;background:transparent;color:inherit;font-size:24px;line-height:1;cursor:pointer;opacity:.6}
.lps-popup-close:hover{opacity:1;background:rgba(127,127,127,.15)}
.lps-popup-edit{padding:16px;background:repeating-linear-gradient(45deg,rgba(139,92,246,.06) 0 12px,transparent 12px 24px);border:1px dashed #8b5cf6;border-radius:12px}
.lps-popup-edit-bar{font:600 11px/1.4 system-ui,sans-serif;color:#7c3aed;margin:0 0 10px;text-transform:uppercase;letter-spacing:.04em}
.lps-popup-edit .lps-popup-box{transform:none;box-shadow:0 8px 30px rgba(0,0,0,.12)}
.lps-form-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;max-width:640px}
.lps-form-grid>*{grid-column:1/-1}
.lps-form-grid>.lps-half{grid-column:auto}
@media (max-width:560px){.lps-form-grid>.lps-half{grid-column:1/-1}}
.lps-form-grid>button{justify-self:start}
.lps-btn-center>button{justify-self:center;align-self:center}
.lps-btn-full>button{justify-self:stretch;width:100%}
.lps-radios{border:0;padding:0;margin:0;display:flex;flex-direction:column;gap:6px}
.lps-radios legend{font-weight:500;margin-bottom:4px;padding:0}
.lps-radios .lps-check{display:flex;align-items:center;gap:8px;font-weight:400}
.lps-help{display:block;color:var(--lps-muted);font-size:.85em;margin-top:4px}

.lps-embed{position:relative;width:100%}
.lps-embed>iframe{display:block;width:100%;border:0;border-radius:var(--lps-radius)}
.lps-embed.lps-ratio>iframe{position:absolute;inset:0;height:100%}
.lps-embed-cover{position:absolute;inset:0;cursor:pointer}
.lps-embed-empty{flex-direction:column;gap:6px;line-height:1.5}
.lps-embed-empty strong{display:block;color:var(--lps-text);margin-bottom:4px}
.lps-edit-hidden{opacity:.35;outline:1px dashed #a78bfa;outline-offset:-1px}
.lps-edit-collapsed{display:flex;align-items:center;gap:10px;margin:2px 0;padding:8px 14px;border:1px dashed #a78bfa;border-radius:8px;background:repeating-linear-gradient(135deg,#f5f3ff 0 8px,#ede9fe 8px 16px);color:#4c1d95;font:600 13px/1.2 system-ui,sans-serif}
.lps-edit-collapsed-hint{font-weight:400;color:#7c3aed;opacity:.8;flex:1}
.lps-edit-collapsed button{font:inherit;font-weight:600;border:1px solid #c4b5fd;background:#fff;color:#5b21b6;border-radius:6px;padding:4px 10px;cursor:pointer}
`
