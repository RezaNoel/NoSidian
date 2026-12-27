var u=/highlight-(?:(?:text|source)-)?([a-z0-9]+)/;function s(t){t.addRule("highlightedCodeBlock",{filter:function(e){var r=e.firstChild;return e.nodeName==="DIV"&&u.test(e.className)&&r&&r.nodeName==="PRE"},replacement:function(e,r,n){var i=r.className||"",l=(i.match(u)||[null,""])[1];return`

`+n.fence+l+`
`+r.firstChild.textContent+`
`+n.fence+`

`}})}function h(t){t.addRule("strikethrough",{filter:["del","s","strike"],replacement:function(e){return"~~"+e+"~~"}})}var c={};function p(t){if(!t)return"   ";let e=t.trim().replace(/\s+/g," ").replace(/\|/g,"\\|").replace(/\\/g,"\\\\").replace(/\n+/g," ").replace(/\r+/g," ");return!e||e.match(/^\s*$/)?"   ":(e.length<3&&(e+=" ".repeat(3-e.length)),e)}function d(t,e,r){r===null&&e&&e.parentNode&&(r=Array.prototype.indexOf.call(e.parentNode.childNodes,e)),r===null&&(r=0);var n=" ";r===0&&(n="| ");let i=p(t),l=1;e&&e.getAttribute&&(l=parseInt(e.getAttribute("colspan")||"1",10),(isNaN(l)||l<1)&&(l=1));let o=n+i+" |";for(let a=1;a<l;a++)o+="   |";return o}function g(t){if(!t||!t.parentNode)return!1;var e=t.parentNode;if(e.nodeName==="THEAD")return!0;if(e.firstChild===t&&(e.nodeName==="TABLE"||e.nodeName==="TBODY")){var r=Array.prototype.filter.call(t.childNodes,function(n){return n.nodeType===1});return r.length===0?!1:Array.prototype.every.call(r,function(n){return n.nodeName==="TH"})}return!1}function m(t){if(!t||!t.rows)return 0;let e=0;for(let r=0;r<t.rows.length;r++){const n=t.rows[r];if(!n||!n.childNodes)continue;let i=0;for(let l=0;l<n.childNodes.length;l++){const o=n.childNodes[l];if(o.nodeType===1&&(o.nodeName==="TD"||o.nodeName==="TH")){const a=parseInt(o.getAttribute("colspan")||"1",10);i+=isNaN(a)?1:Math.max(1,a)}}i>e&&(e=i)}return e}function N(t){if(!t||!t.rows||t.rows.length===0)return!0;let e=0,r=0;for(let n=0;n<t.rows.length;n++){const i=t.rows[n];if(!(!i||!i.childNodes))for(let l=0;l<i.childNodes.length;l++){const o=i.childNodes[l];o.nodeType===1&&(o.nodeName==="TD"||o.nodeName==="TH")&&(r++,o.textContent&&o.textContent.trim()&&e++)}}return r===0||r===1&&e===0}c.tableCell={filter:["th","td"],replacement:function(t,e){return d(t,e,null)}};c.tableRow={filter:"tr",replacement:function(t,e){if(!t||!t.trim())return"";var r="";if(g(e)){const i=e.closest("table");if(i){const l=m(i);if(l>0)for(var n=0;n<l;n++)r+=(n===0?"| ":" ")+"--- |"}}return`
`+t+(r?`
`+r:"")}};c.table={filter:"table",replacement:function(t,e){if(N(e)||(t=t.replace(/\n+/g,`
`).trim(),!t))return"";const r=t.split(`
`).filter(l=>l.trim());if(r.length===0)return"";const n=r.length>=2&&/\|\s*-+/.test(r[1]);let i=r.join(`
`);if(!n&&r.length>=1){const o=(r[0].match(/\|/g)||[]).length-1;if(o>0){let a="|";for(let f=0;f<o;f++)a+=" --- |";i=[r[0],a,...r.slice(1)].join(`
`)}}return`

`+i+`

`}};c.tableSection={filter:["thead","tbody","tfoot"],replacement:function(t){return t}};c.tableCaption={filter:["caption"],replacement:function(){return""}};c.tableColgroup={filter:["colgroup","col"],replacement:function(){return""}};function C(t){for(var e in c)t.addRule(e,c[e])}function T(t){t.addRule("taskListItems",{filter:function(e){return e.type==="checkbox"&&e.parentNode.nodeName==="LI"},replacement:function(e,r){return(r.checked?"[x]":"[ ]")+" "}})}function b(t){t.use([s,h,C,T])}export{b as default,b as gfm,s as highlightedCodeBlock,h as strikethrough,C as tables,T as taskListItems};
