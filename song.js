// Hitster-Karte scannen, passendes YouTube-Video abspielen, Lösung erst auf Wunsch zeigen.
window.HitSong=(function(){
"use strict";
const root=document.getElementById("song");
const S={cat:null,open:false,view:"scan",state:"idle",card:null,shown:false}; // state: idle|load|tap|play|pause|error
let cards=null,scanner=null,player=null,playerReady=false,apiP=null,timer=0,busy=false,seq=0;
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

root.innerHTML=`<div role="dialog" aria-modal="true" aria-label="Hitster-Karte">
  <div class="songhead"><h2 id="songtitle"></h2><button class="chip" data-song="close" id="songclose"></button></div>
  <div class="songcat" id="songcat"></div>
  <div class="cam" id="cam"><video id="camvideo" playsinline muted></video></div>
  <div class="tv" id="tv"><div id="ytplayer"></div><div class="cover" id="cover"></div></div>
  <div class="answer" id="answer"></div>
  <p class="songmsg" id="songmsg" role="status"></p>
  <button class="btn" data-song="toggle" id="songtoggle"></button>
  <button class="btn primary" data-song="reveal" id="songreveal">Lösung zeigen</button>
  <button class="btn" data-song="scan" id="songnext"></button>
  <button class="btn" data-song="next" id="songspin">Nächste Runde: Kugel drehen</button></div>`;

function script(src){return new Promise((ok,no)=>{const s=document.createElement("script");s.src=src;s.onload=ok;s.onerror=()=>{s.remove();no(new Error(src));};document.head.append(s);});}
async function loadCards(){if(!cards){const r=await fetch("karten.json");if(!r.ok)throw new Error("karten");cards=await r.json();}return cards;}
let scannerP=null;
function loadScanner(){
  if(!scannerP)scannerP=script("vendor/qr-scanner.umd.min.js").catch(e=>{scannerP=null;throw e;});
  return scannerP;
}
function loadApi(){
  if(!apiP)apiP=new Promise((ok,no)=>{window.onYouTubeIframeAPIReady=ok;script("https://www.youtube.com/iframe_api").catch(no);}).catch(e=>{apiP=null;throw e;});
  return apiP;
}

// Kartencodes: www.hitstergame.com/de/00012 oder www.hitstergame.com/de/aaaa0019/00012
function parse(text){
  const m=/^(?:https?:\/\/)?(?:www\.)?hitstergame\.com\/(.+?)\/(\d+)\/?(?:[?#].*)?$/i.exec(text.trim());
  return m?{set:m[1].toLowerCase().replace(/\//g,"-"),no:String(+m[2])}:null;
}

function msg(t,err){const m=$("songmsg");m.textContent=t||"";m.hidden=!t;m.classList.toggle("err",!!err);}
function draw(){
  const scan=S.view==="scan",err=S.state==="error",live=S.state==="play"||S.state==="pause";
  root.classList.toggle("open",S.open);root.inert=!S.open;
  $("songtitle").textContent=scan?"Karte scannen":"Song";
  $("songclose").textContent=scan?"Abbrechen":"Zur Kugel";
  $("songcat").hidden=!S.cat;
  if(S.cat){$("songcat").style.background=S.cat.col;$("songcat").innerHTML=`<b>${S.cat.sym} ${esc(S.cat.n)}</b>${S.cat.q?`<span>${esc(S.cat.q)}</span>`:""}`;}
  $("cam").hidden=!scan;$("tv").hidden=scan;
  $("cover").hidden=S.shown;
  $("cover").className="cover"+(S.state==="tap"?" through":"");
  $("cover").innerHTML=S.state==="tap"?"<i>▶</i><b>Tippen zum Abspielen</b>":S.state==="load"?"Song wird geladen …":S.state==="play"?"<i>♪</i>Song läuft":S.state==="pause"?"<i>❚❚</i>Pause":"Song nicht verfügbar";
  $("answer").hidden=scan||!S.shown;
  if(S.card){const [v,t,title,artist,year]=S.card;
    $("answer").innerHTML=`<strong>${esc(year)}</strong><b>${esc(title)}</b><br>${esc(artist)}${err?`<br><a href="https://www.youtube.com/watch?v=${v}&amp;t=${t}" target="_blank" rel="noopener" style="color:var(--accent)">In YouTube öffnen</a>`:""}`;}
  $("songtoggle").hidden=scan||!live;$("songtoggle").textContent=S.state==="play"?"Pause":"Weiter abspielen";
  $("songreveal").hidden=scan||S.shown;
  // Mit Kategorie geht es über die Kugel weiter; eine andere Karte braucht es nur, wenn der Song nicht läuft.
  $("songnext").hidden=scan||(!!S.cat&&!err);$("songnext").textContent=S.cat?"Andere Karte scannen":"Nächste Karte scannen";
  $("songspin").hidden=scan||!S.cat;$("songspin").classList.toggle("primary",S.shown);
  renderSlot();
}
function renderSlot(){
  const el=$("songslot");if(!el)return;
  if(!S.card||S.view==="scan"){el.innerHTML="";return;}
  const live=S.state==="play"||S.state==="pause";
  el.innerHTML=`<div class="slot"><span>${S.state==="play"?"♪ Song läuft":S.state==="pause"?"Song pausiert":"Song"}</span>${live?`<button class="chip" data-song="toggle">${S.state==="play"?"Pause":"Weiter"}</button>`:""}<button class="chip" data-song="open">Öffnen</button></div>`;
}

function stopScan(){seq++;if(scanner)scanner.stop();}
async function scan(){
  const my=++seq;
  if(player&&playerReady)player.pauseVideo();
  clearTimeout(timer);
  Object.assign(S,{open:true,view:"scan",state:"idle",card:null,shown:false});
  msg("Halte den QR-Code der Hitster-Karte vor die Kamera.");draw();
  loadApi().catch(()=>{});
  try{
    await Promise.all([loadCards(),loadScanner()]);
    if(my!==seq)return;
    if(!scanner){
      scanner=new QrScanner($("camvideo"),r=>found(r.data),{preferredCamera:"environment",maxScansPerSecond:12,highlightScanRegion:true,returnDetailedScanResult:true});
      scanner.setInversionMode("both"); // Hitster druckt auch helle Codes auf dunklem Grund
    }
  }catch(e){if(my===seq)msg("Der Scanner konnte nicht geladen werden. Prüfe die Internetverbindung.",true);return;}
  try{await scanner.start();if(my!==seq&&S.view!=="scan")scanner.stop();}
  catch(e){if(my===seq)msg("Die Kamera ist nicht verfügbar. Erlaube den Kamerazugriff und versuche es noch einmal.",true);}
}
function found(text){
  if(!S.open||S.view!=="scan"||busy)return;
  const p=parse(text);
  if(!p){msg("Das ist kein Code einer Hitster-Karte.",true);return;}
  const c=cards[p.set]&&cards[p.set].c[p.no];
  if(!c){msg("Diese Karte ist in der Songliste nicht enthalten. Nimm bitte eine andere.",true);return;}
  stopScan();S.card=c;S.view="song";S.state="load";S.shown=false;msg("");draw();play(c);
}

function waitForTap(ms){clearTimeout(timer);timer=setTimeout(()=>{if(S.view==="song"&&S.state==="load"){S.state="tap";draw();}},ms||2500);}
function fail(t){clearTimeout(timer);S.state="error";msg(t,true);draw();}
async function play(c){
  busy=true;
  try{await loadApi();}catch(e){busy=false;if(S.card===c)fail("YouTube ist nicht erreichbar. Für die Songs brauchst du Internet.");return;}
  busy=false;
  if(S.card!==c)return;
  if(player){if(playerReady){player.loadVideoById({videoId:c[0],startSeconds:c[1]});waitForTap();}return;}
  player=new YT.Player("ytplayer",{width:"100%",height:"100%",videoId:c[0],
    playerVars:{playsinline:1,controls:0,disablekb:1,fs:0,rel:0,iv_load_policy:3,start:c[1],origin:location.origin},
    events:{
      onReady:()=>{playerReady=true;
        if(S.view!=="song"||!S.card)return;
        if(S.card!==c)player.loadVideoById({videoId:S.card[0],startSeconds:S.card[1]});else player.playVideo();
        waitForTap();},
      onStateChange:e=>{
        if(S.view!=="song"){if(e.data===1)player.pauseVideo();return;}
        if(e.data===1){clearTimeout(timer);S.state="play";msg("");draw();}
        else if(e.data===3&&S.state!=="play"&&S.state!=="pause"){S.state="load";draw();waitForTap(10000);} // puffert noch
        else if((e.data===2||e.data===0)&&S.state==="play"){S.state="pause";draw();}
      },
      onError:()=>{if(S.view==="song")fail("Dieses Video lässt sich hier nicht abspielen. Nimm eine andere Karte oder zeige die Lösung mit dem YouTube-Link.");}
    }});
}

document.addEventListener("click",e=>{
  const b=e.target.closest("[data-song]");if(!b)return;
  switch(b.dataset.song){
    case "scan":scan();break;
    case "open":S.open=true;draw();break;
    case "close":S.open=false;if(S.view==="scan"){stopScan();S.card=null;}draw();break;
    case "next":if(player&&playerReady)player.pauseVideo();clearTimeout(timer);Object.assign(S,{open:false,view:"scan",state:"idle",card:null,shown:false});msg("");draw();$("spinbtn").click();break;
    case "reveal":S.shown=true;draw();break;
    case "toggle":if(player&&playerReady)S.state==="play"?player.pauseVideo():player.playVideo();break;
  }
});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&S.open)$("songclose").click();});
// Lädt Scanner, Songliste und Player schon, während sich die Kugel dreht.
function prepare(){loadApi().catch(()=>{});loadCards().catch(()=>{});loadScanner().catch(()=>{});}
function scanFor(cat){S.cat=cat;scan();}
function clearCat(){S.cat=null;draw();}
return {renderSlot,parse,prepare,scanFor,clearCat};
})();
