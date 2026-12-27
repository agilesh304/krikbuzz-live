// Deterministic T20 simulator: every number in the UI is derived from this ball list.
export const TEAMS={KON:{name:'Konkan Tides',code:'KON',players:['T. Barve','S. Kolhe','A. Munshi','R. Pinge','N. Dhumal','V. Lotlikar','K. Gawas','M. Chodankar','P. Rane','D. Sathe','J. Naroji'],bowl:[6,7,8,9,10,5]},
DEC:{name:'Deccan Falcons',code:'DEC',players:['H. Vemula','Y. Bhaskara','I. Qadri','L. Nandyal','O. Sripada','B. Medak','C. Yellapu','G. Talwar','U. Rachakonda','W. Kondapi','F. Zameer'],bowl:[6,7,8,9,10,5]}};
const rng=s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const Z=['fine leg','square leg','midwicket','long on','straight','long off','cover','point','third'];
export function play(seed){const r=rng(seed),balls=[];let seq=0,inn1=0;
 for(let inn=1;inn<=2;inn++){const bat=inn==1?'KON':'DEC',bow=inn==1?'DEC':'KON',P=TEAMS[bat].players,B=TEAMS[bow];
  let runs=0,w=0,s=0,ns=1,next=2,last=-1,cnt={},done=false;
  for(let o=0;o<20&&!done;o++){const opts=B.bowl.filter(i=>i!==last&&(cnt[i]||0)<4);
   // keep feasibility: prefer the bowlers with most overs left
   opts.sort((a,b)=>(cnt[a]||0)-(cnt[b]||0));const bi=opts[Math.floor(r()*Math.min(2,opts.length))];last=bi;cnt[bi]=(cnt[bi]||0)+1;
   let legal=0;while(legal<6&&!done){const x=r();const death=o>=15,pp=o<6;const tail=s>6?.6:1;
    let b={innings:inn,over:o,batter:P[s],non:P[ns],bowler:B.players[bi],runs:0,extra:null,extras:0,wicket:null,zone:Z[Math.floor(r()*9)],kmh:0};
    b.kmh=Math.round(bi%2?84+r()*12:128+r()*16);
    if(x<.04){b.extra='wide';b.extras=1}else if(x<.048){b.extra='noball';b.extras=1;b.runs=r()<.4?4:1}
    else{legal++;const wk=death?.075:.045;const y=r();if(y<wk){const k=['caught','bowled','lbw','caught','caught'][Math.floor(r()*5)];b.wicket={kind:k,by:k=='caught'?B.players[Math.floor(r()*11)]:null}}
     else{const z=r()/tail;b.runs=z<(death?.26:.36)?0:z<.70?1:z<.77?2:z<(death?.90:.92)?4:z<1?6:1; if(r()<.02&&b.runs<=1&&!b.runs){b.extra='legbye';b.extras=1}}}
    b.ball=b.extra=='wide'||b.extra=='noball'?legal+1:legal;b.legal=!(b.extra=='wide'||b.extra=='noball');b.legalInOver=legal;
    b.total=b.runs+b.extras;runs+=b.total;b.seq=++seq;
    if(b.wicket){w++;b.wicket.no=w}
    b.score=runs;b.wkts=w;b.legalBalls=o*6+legal;
    if((b.runs+(b.extra=='legbye'?1:0))%2==1)[s,ns]=[ns,s];
    if(b.wicket){if(w==10)done=true;else s=next++}
    if(inn==2&&runs>inn1)done=true;balls.push(b)}
   [s,ns]=[ns,s]}
  if(inn==1)inn1=runs}
 return balls}
export const ov=l=>Math.floor(l/6)+'.'+l%6;
export function card(balls,inn){const bs=balls.filter(b=>b.innings==inn),bt={},bw={},fow=[],ex={wide:0,noball:0,legbye:0},order=[],overs=[];
 const g=n=>{if(!bt[n]){bt[n]={name:n,r:0,b:0,f:0,s:0,out:null};order.push(n)}return bt[n]};
 for(const b of bs){const p=g(b.batter);g(b.non);const q=bw[b.bowler]||={name:b.bowler,l:0,r:0,w:0,dots:0};
  if(b.extra!='wide')p.b++;p.r+=b.runs;if(b.runs==4)p.f++;if(b.runs==6)p.s++;if(b.extra)ex[b.extra]+=b.extras;
  if(b.legal)q.l++;q.r+=b.total-(b.extra=='legbye'?b.extras:0);if(!b.total)q.dots++;
  if(b.wicket){q.w++;p.out={...b.wicket,bowler:b.bowler};fow.push({no:b.wkts,score:b.score,name:b.batter,over:ov(b.legalBalls)})}
  (overs[b.over]||=[]).push(b)}
 const L=bs[bs.length-1];return{bat:order.map(n=>bt[n]),bowl:Object.values(bw),fow,ex,extras:ex.wide+ex.noball+ex.legbye,overs,score:L.score,wkts:L.wkts,legal:L.legalBalls}}
