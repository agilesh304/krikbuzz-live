import fs from 'fs';
import{play,card,ov,TEAMS}from'./sim.mjs';
export{ov,TEAMS};
export const ALL=play(218141);
const upto=(o,b)=>{const i=ALL.findIndex(x=>x.innings==2&&x.legalBalls==o*6+b&&x.legal);return ALL.slice(0,i+1)};
export const I1=card(ALL,1);
export const at=(o,b)=>{const L=upto(o,b);return{balls:L,...card(L,2)}};
export const FIN=card(ALL,2);
export const bucket=r=>r<=5?0:r<=10?1:2,BK=['0–5','6–10','11+'];
export const pts=(pick,r)=>[10,3,0][Math.abs(pick-bucket(r))];
export const n=(s)=>` data-n="${s}"`;
/* ---------- seam geometry ---------- */
const cub=(p,t)=>{const u=1-t;return[0,1].map(i=>u*u*u*p[0][i]+3*u*u*t*p[1][i]+3*u*t*t*p[2][i]+t*t*t*p[3][i])};
export function stitchPath(segs,{step=11,w=7,k=5}={}){ // segs: [[p0,c1,c2,p1]...]; pairs of slanted stitches either side of the seam
 let pts=[];for(const s of segs)for(let i=0;i<=200;i++)pts.push(cub(s,i/200));
 let d='',acc=0,next=step/2;for(let i=1;i<pts.length;i++){const[a,b]=[pts[i-1],pts[i]];const L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!L)continue;
  while(acc+L>=next){const t=(next-acc)/L,x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t,tx=(b[0]-a[0])/L,ty=(b[1]-a[1])/L,nx=-ty,ny=tx;
   for(const s of[1,-1]){const x1=x+nx*s*1.6,y1=y+ny*s*1.6,x2=x+nx*s*w-tx*k,y2=y+ny*s*w-ty*k;d+=`M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`}
   next+=step}acc+=L}return d}
export const line=(x,y1,y2)=>[[x,y1],[x,y1+(y2-y1)/3],[x,y1+2*(y2-y1)/3],[x,y2]];
export const seamV=(h,color='var(--leather)',x=14)=>`<svg class="abs" width="28" height="${h}" viewBox="0 0 28 ${h}" fill="none"${n('Seam')}><path d="${stitchPath([line(x,0,h)])}" stroke="${color}" stroke-width="2" stroke-linecap="round"/></svg>`;
export const seamGap=(h)=>`<svg class="abs" width="28" height="${h}" viewBox="0 0 28 ${h}" fill="none"${n('Seam gap')}><path d="M14 0V${h}" stroke="#9AA2B8" stroke-width="2" stroke-dasharray="2 8" stroke-linecap="round"/></svg>`;
/* ---------- umpire: the system's voice ---------- */
const SK='#8C5A3B';
export function ump(sig,size=120,{coat='#FFFFFF',leg='#151A33',hat='#FFFFFF',frame='#FFFFFF'}={}){
 const arm=(p,hand)=>`<path d="${p}" stroke="${coat}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="${hand[0]}" cy="${hand[1]}" r="7.5" fill="${SK}"/>`;
 const dn=(s)=>s<0?arm('M50 72L42 104',[41,114]):arm('M90 72L98 104',[99,114]);
 const A={six:arm('M50 70L34 24',[31,13])+arm('M90 70L106 24',[109,13]),
  out:dn(-1)+arm('M90 71L110 56L108 30',[108,20])+`<path d="M108 18V5" stroke="${SK}" stroke-width="6" stroke-linecap="round"/>`,
  four:dn(-1)+arm('M90 72L124 66',[134,64])+`<path d="M104 48Q118 40 132 46M108 90Q120 96 132 88" stroke="${coat}" stroke-width="4" stroke-linecap="round" fill="none"/>`,
  wide:arm('M50 72L16 70',[6,70])+arm('M90 72L124 70',[134,70]),
  noball:dn(-1)+arm('M90 72L124 70',[134,70]),
  review:arm('M50 72L30 58L34 36',[35,27])+arm('M90 72L110 58L106 36',[105,27])+`<path d="M22 14H118" stroke="${frame}" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 9"/>`,
  dead:['M51 72L44 98L80 116','M89 72L96 98L60 116'].map((p,i)=>`<path d="${p}" stroke="#C3CAD9" stroke-width="19" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`+arm(p,i?[54,119]:[86,119])).join('')}[sig];
 const vb=sig=='review'?'0 6 140 154':'0 0 140 160';
 return`<svg width="${size*140/160}" height="${size}" viewBox="${vb}" fill="none"${n('Umpire / '+sig)}><path d="M56 118H84L88 158H74L70 130L66 158H52Z" fill="${leg}"/><path d="M50 62Q70 54 90 62L94 126H46Z" fill="${coat}"/><path d="M66 60L70 66L74 60L73 92L70 97L67 92Z" fill="#B5121B"/><circle cx="70" cy="44" r="13" fill="${SK}"/><path d="M48 38Q70 30 92 38Q92 42 88 42H52Q48 42 48 38Z" fill="${hat}"/><path d="M57 37Q58 22 70 22Q82 22 83 37Z" fill="${hat}"/><path d="M57 36Q70 31 83 36V33Q70 28 57 33Z" fill="#B5121B"/>${A}</svg>`}
/* ---------- icons (24 grid, 2px) ---------- */
const P={live:'<circle cx="12" cy="12" r="8.5"/><path d="M8 5.5Q12 12 8 18.5M16 5.5Q12 12 16 18.5" />',
card:'<path d="M4 4.5H20V19.5H4ZM4 9.5H20M10 9.5V19.5"/>',leaders:'<path d="M4 20V13H9V20M9.500 20V6H14.500V20M15 20V10H20V20M3 20H21"/>',
chat:'<path d="M4 5H20V16H11L6.500 20V16H4Z"/>',ask:'<circle cx="11" cy="11" r="7.500"/><path d="M16.500 16.500L21 21M9 9.200Q9.200 7.300 11 7.300Q13 7.300 13 9.200Q13 10.600 11 11.500M11 14.200V14.400"/>',
back:'<path d="M15 5L8 12L15 19"/>',send:'<path d="M5 12H19M13 6L19 12L13 18"/>',mic:'<path d="M9 6Q9 3 12 3Q15 3 15 6V11Q15 14 12 14Q9 14 9 11ZM5.500 11Q5.500 17.500 12 17.500Q18.500 17.500 18.500 11M12 17.500V21"/>',
bell:'<path d="M6 16V11Q6 5 12 5Q18 5 18 11V16L20 18H4ZM10 21H14M12 5V3"/>',lock:'<path d="M5.500 11H18.500V20H5.500ZM8 11V8Q8 4 12 4Q16 4 16 8V11"/>',check:'<path d="M5 12.500L10 17.500L19 7"/>',
x:'<path d="M6 6L18 18M18 6L6 18"/>',off:'<path d="M3 9Q12 2 21 9M6.500 12.500Q12 8.500 17.500 12.500M10 16Q12 14.700 14 16M12 19.500V19.600M4 21L20 3"/>',play:'<path d="M8 5L19 12L8 19Z"/>',pause:'<path d="M8 5V19M16 5V19"/>',user:'<circle cx="12" cy="8" r="4"/><path d="M4.500 20Q5 14 12 14Q19 14 19.500 20"/>',eye:'<path d="M2.500 12Q7 5.500 12 5.500Q17 5.500 21.500 12Q17 18.500 12 18.500Q7 18.500 2.500 12Z"/><circle cx="12" cy="12" r="3"/>',up:'<path d="M12 19V5M6 11L12 5L18 11"/>',down:'<path d="M12 5V19M6 13L12 19L18 13"/>'};
export const ic=(k,s=24,c='currentColor')=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${n('Icon / '+k)}>${P[k]}</svg>`;
/* ---------- atoms ---------- */
export const kind=b=>b.wicket?'w':b.extra=='wide'||b.extra=='noball'||b.extra=='legbye'?'x':b.runs==4?'four':b.runs==6?'six':b.runs==0?'dot':'run';
export const lab=b=>b.wicket?'W':b.extra=='wide'?'Wd':b.extra=='noball'?'Nb':b.extra=='legbye'?'Lb':b.runs;
export const chip=(k,l,c='')=>`<span class="chip ${k} ${c}"${n('Ball / '+({w:'Wicket',x:'Extra',four:'Four',six:'Six',dot:'Dot',run:'Run',next:'To come',miss:'Missed'}[k]))}>${k=='dot'?'<span class="pt"></span>':k=='next'||k=='miss'?'':`<span>${l}</span>`}</span>`;
export const bc=(b,c='')=>chip(kind(b),lab(b),c);
export const badge=(t,s=28)=>`<svg width="${s}" height="${s}" viewBox="0 0 28 28" fill="none"${n('Team / '+t)}><circle cx="14" cy="14" r="14" fill="${{KON:'#0B6E82',DEC:'#D4500C',MAL:'#2F5D3A',VID:'#5A3E85',KUT:'#A06A00',ARA:'#3B5BA5'}[t]}"/>${{KON:'<path d="M5 12Q8 8 11 12T17 12T23 12M5 18Q8 14 11 18T17 18T23 18" stroke="#fff" stroke-width="2.400" stroke-linecap="round"/>',DEC:'<path d="M5.500 10L14 15L22.500 10L14 21.500Z" fill="#fff"/>',MAL:'<path d="M9 21V10Q9 6 13 6H18M9 13H19" stroke="#fff" stroke-width="2.600" stroke-linecap="round"/>',VID:'<path d="M7 8L14 21L21 8" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',KUT:'<path d="M14 6V22M6 14H22" stroke="#fff" stroke-width="3" stroke-linecap="round"/>',ARA:'<path d="M7 20L14 7L21 20" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'}[t]}</svg>`;
export const status=(c='#fff',t='8:42')=>`<div class="status" style="color:${c}"${n('Status bar')}><span>${t}</span><svg width="44" height="14" viewBox="0 0 44 14" fill="none"><path d="M1 12V9M5 12V6.500M9 12V4M13 12V1.500" stroke="${c}" stroke-width="2.600" stroke-linecap="round"/><rect x="21" y="2" width="19" height="10" rx="3" stroke="${c}" stroke-width="1.500"/><rect x="23" y="4" width="12" height="6" rx="1.500" fill="${c}"/><path d="M42.500 5.500V8.500" stroke="${c}" stroke-width="2" stroke-linecap="round"/></svg></div>`;
export const tabs=(on,cls='')=>`<nav class="tabs ${cls}"${n('Tab bar')}>${[['live','Live'],['card','Scorecard'],['leaders','Leaders'],['chat','Chat'],['ask','Ask']].map(([k,l])=>`<a class="tab ${k==on?'on':''}"${n('Tab / '+l)}>${ic(k,24)}<span>${l}</span></a>`).join('')}</nav>`;
/* ---------- the ball hero ---------- */
export function ballSvg({w=390,h=352,cx=240,cy=46,r=300,fill='#B5121B',shade='#8E0C14',st='#FFFFFF',seam=null,gap=null}={}){
 const s=seam||[[[w+12,100],[270,84],[36,58],[36,236]],line(36,236,h)];
 return`<svg class="abs" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none"${n('Ball')}><circle cx="${cx}" cy="${cy}" r="${r}" fill="${shade}"/><path d="M${cx-r} ${cy}A${r} ${r} 0 0 0 ${cx+r*0.72} ${cy+r*0.694}A${r*1.16} ${r*1.16} 0 0 1 ${cx-r} ${cy}Z" fill="${shade}"/><circle cx="${cx+10}" cy="${cy-14}" r="${r-8}" fill="${fill}"/></svg>`}
export const css=()=>{const f=fs.readFileSync(new URL('./node_modules/@fontsource-variable/anek-latin/files/anek-latin-latin-standard-normal.woff2',import.meta.url)).toString('base64');return`
@font-face{font-family:"Anek Latin";src:url(data:font/woff2;base64,${f}) format("woff2");font-weight:100 800;font-stretch:75% 125%}
`+fs.readFileSync(new URL('./app.css',import.meta.url),'utf8')};
