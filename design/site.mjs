import fs from'fs';fs.mkdirSync('site',{recursive:true});import{css}from'./lib.mjs';import{S as A}from'./screens1.mjs';import{S as B}from'./screens2.mjs';import{S as C}from'./screens3.mjs';import{S as D}from'./boards.mjs';
const S={...A,...B,...C,...D};
const L=[ // id, name, group, note
['matches','Matches','Watch','The live match is the ball itself. Tap it and it becomes the scoreboard.'],
['live','Live','Watch','Pick a box to call the next over. Time left is counted in balls.'],
['called','Call made','Watch','Your call for this over is tracked under the score. The next one is locked in below.'],
['six','Six','Watch','The ball changes colour for two seconds. The call buttons stay reachable.'],
['wicket','Wicket','Watch','Ink for a wicket. The next ball ends it early.'],
['result','Call scored','Watch','Right box, 10 points. One box out, 3.'],
['scrolled','Reading back','Watch','New balls wait behind a button, so the page never jumps.'],
['innings','Innings break','Watch','Three AI highlights, each linked to its evidence.'],
['finished','Result','Watch','The end of the demo match, before it loops.'],
['offline','Lost connection','Connection','The seam breaks where balls are missing. Tap Try now.'],
['catchup','Catching up','Connection','Missed balls are sewn in, oldest first.'],
['cardoff','Offline scorecard','Connection','The last scorecard, saved on the phone.'],
['card','Scorecard','Match','Every figure comes from the same ball-by-ball record.'],
['leaders','Leaders','Match','Your place, and how each call went.'],
['chat','Fan chat','Chat and Ask','The dots show how many messages you have left.'],
['blocked','Message blocked','Chat and Ask','Only you see this. You can edit and resend.'],
['slow','Over the limit','Chat and Ask','What you typed stays put while you wait.'],
['ask','Ask the match','Chat and Ask','A stitched number came straight from the record.'],
['refuse','No answer in the data','Chat and Ask','It says so, then offers questions it can answer.'],
['voice','Ask by voice','Chat and Ask','Tap the tick to stop and ask.'],
['guest','Guest makes a call','Account','Anyone can watch. Logging in appears only when it’s needed.'],
['signup','Sign up','Account',''],['login','Log in, wrong details','Account','One message for both fields, so it never reveals which was wrong.'],
['push','Wicket alerts','Alerts and admin','Asked in the app before the phone asks.'],['lock','Lock screen','Alerts and admin','Tap the alert to open the wicket.'],
['admin','Ball simulator','Alerts and admin','Admins only. Bowl a wicket to test the live feed.'],
['loading','Loading','System states','Dashed balls, waiting for the record.'],['error','Match won’t load','System states',''],['empty','No matches yet','System states',''],['night','Live, night','System states','The same screen for watching in bed.'],
['desk','Live, desktop','Desktop','The seam leaves the ball and becomes the feed.'],['deskw','Wicket, desktop','Desktop',''],['deskc','Scorecard, desktop','Desktop',''],
['why','Why it looks like this','Notes','Each part of the brief, and what it changed.'],['found','Foundations','Notes',''],['notes','Build notes','Notes','Data, motion and accessibility.']];
const groups=[...new Set(L.map(x=>x[2]))];
const html=`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Krikbuzz Live UI</title>
<meta name="claude:search" content="A clickable UI design for Krikbuzz Live, a live cricket match centre. Tap through 33 phone and desktop screens covering the live score, over predictions, fan chat, Ask the match, offline and admin, plus design notes. A big red cricket ball holds the score and its seam becomes the ball-by-ball timeline. Also called an app mockup or prototype.">
<meta name="viewport" content="width=device-width,initial-scale=1"><style>${css()}
/* viewer */
html{color-scheme:light}body{background:#DDE3EC;color:#151A33;overflow-x:clip}
.top{position:sticky;top:0;z-index:5;background:#151A33;color:#fff;display:flex;align-items:center;gap:8px;padding:8px 10px}
.top select{flex:1;min-width:0;height:44px;border-radius:10px;border:2px solid #69719A;background:#151A33;color:#fff;font:600 16px "Anek Latin",sans-serif;padding:0 10px}
.top button{height:44px;padding:0 14px;border-radius:10px;background:#fff;color:#151A33;font-weight:700;flex:none;cursor:pointer}
.stage{display:flex;justify-content:center;overflow-x:auto}.scr{display:none;flex:none}.scr.on{display:block}
.cap{max-width:560px;margin:0 auto;padding:14px 18px 32px;font-size:16px;line-height:23px}
[data-go]{cursor:pointer}:focus-visible{outline:3px solid #FFC31F;outline-offset:2px;box-shadow:0 0 0 2px #151A33}
.hint [data-go]{outline:3px solid #FFC31F;outline-offset:-1px}
@media(min-width:760px){.stage{padding:28px 20px 0}.scr .phone{border-radius:28px}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
</style></head><body>
<div class="top"><button id="prev" aria-label="Previous screen">Back</button><select id="pick" aria-label="Choose a screen">${groups.map(g=>`<optgroup label="${g}">${L.filter(x=>x[2]==g).map(x=>`<option value="${x[0]}">${x[1]}</option>`).join('')}</optgroup>`).join('')}</select><button id="next" aria-label="Next screen">Next</button></div>
<div class="stage" id="stage">${L.map(x=>`<div class="scr" id="s-${x[0]}">${S[x[0]].replace('<main','<div').replace('</main>','</div>')}</div>`).join('\n')}</div><p class="cap" id="cap" aria-live="polite"></p>
<script>{
const L=${JSON.stringify(L.map(x=>[x[0],x[1],x[3]]))};
const all={'Tab / Live':'live','Tab / Scorecard':'card','Tab / Leaders':'leaders','Tab / Chat':'chat','Tab / Ask':'ask','Back to matches':'matches','Live match card':'live','Runs option / Default':'called','Account':'signup','Retry now':'catchup','Catch up note':'called','New balls button':'result','Button / Log in':'login','Button / Sign up':'signup','Go to log in':'login','Go to sign up':'signup','Close':'matches','Ask by voice':'voice','Stop and ask':'ask','Suggested question':'ask','Edit message':'chat','Send':'blocked','Button / See leaders':'leaders','Evidence link':'card','Button / Try again':'loading','Button / Saved scorecard':'cardoff','Remind me':'push','Button / Remind me':'push','Button / Turn on wicket alerts':'lock','Button / Not now':'live','Push notification':'wicket','Button / Bowl a wicket':'wicket','Back to match':'live'};
const one={signup:{'Button / Sign up':'live'},login:{'Button / Log in':'live'},voice:{Close:'ask'},slow:{Send:null},cardoff:{'Tab / Live':'offline'},offline:{'Tab / Scorecard':'cardoff'},desk:{'Nav / Scorecard':'deskc','Runs option / Default':null,'Ask by voice':null,Send:null},deskc:{'Nav / Live':'desk','Runs option / Default':null,'Ask by voice':null,Send:null},deskw:{'Nav / Scorecard':'deskc','Runs option / Default':null,'Ask by voice':null,Send:null},guest:{'Tab / Live':null},push:{'Tab / Live':null}};
const $=i=>document.getElementById(i);
for(const [id] of L)for(const e of $('s-'+id).querySelectorAll('[data-n]')){
 const n=e.dataset.n,o=one[id]||{};const t=n in o?o[n]:all[n];
 if(!t||t===id||(/guest|push/.test(id)&&!e.closest('.bs')))continue;
 e.dataset.go=t;e.tabIndex=0;e.setAttribute('role','button');if(!e.textContent.trim())e.setAttribute('aria-label',n.replace(/^.* \\/ /,''));}
let cur='';
const fit=()=>{const s=$('s-'+cur),f=s.firstElementChild,w=document.documentElement.clientWidth,phone=f.classList.contains('phone');
 const W=phone?390:f.classList.contains('desk')?1440:1600,room=w>=760?w-40:w;
 f.style.zoom=phone?(w<760?w/390:1):Math.max(w<760?.56:.3,Math.min(1,room/W));$('stage').style.justifyContent=phone||W*f.style.zoom<=room+1?'center':'flex-start';};
const show=(id,push)=>{if(!L.some(x=>x[0]===id))id='matches';if(cur)$('s-'+cur).classList.remove('on');cur=id;$('s-'+id).classList.add('on');$('pick').value=id;
 const x=L.find(x=>x[0]===id);$('cap').textContent=x[2]||x[1];fit();scrollTo(0,0);$('stage').scrollLeft=0;if(push)history.replaceState(null,'','#'+id);
 clearTimeout(show.t);if(id==='loading'&&push==='tap')show.t=setTimeout(()=>show('live',1),1400);};
const step=d=>{const i=L.findIndex(x=>x[0]===cur);show(L[(i+d+L.length)%L.length][0],1)};
$('pick').onchange=e=>show(e.target.value,1);$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
const go=e=>{const t=e.target.closest('[data-go]');if(t){show(t.dataset.go,'tap');return true}};
$('stage').onclick=e=>{if(!go(e)){const s=$('s-'+cur);s.classList.add('hint');setTimeout(()=>s.classList.remove('hint'),600)}};
$('stage').onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&go(e))e.preventDefault()};
addEventListener('hashchange',()=>show(location.hash.slice(1)));addEventListener('resize',fit);show(location.hash.slice(1)||'matches');
}</script></body></html>`;
fs.writeFileSync('site/index.html',html);console.log(html.length,L.length);
