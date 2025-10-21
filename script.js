/* Versione con accessibilità popup:
   - click anche SUL popup per chiudere
   - chiusura automatica dopo 4s
   - ESC per chiudere
   (resto del codice invariato) */
(() => {
  const $ = (s)=>document.querySelector(s);
  const reelsEl=$("#reels"), balanceEl=$("#balance"), betSel=$("#bet"), spinBtn=$("#spin");
  const autoBtn=$("#autoplay"), autoNumSel=$("#autonum"), turboBtn=$("#turbo"), buyBtn=$("#buy");
  const fsBadge=$("#fsBadge"), fsLeftEl=$("#fsLeft"), fsMultEl=$("#fsMult");
  const overlay=$("#overlay"), winBanner=$("#winBanner"), winAmount=$("#winAmount"), closeWin=$("#closeWin");
  const jackpotEl=$("#jackpot"), jackpotBar=$("#jackpotBar"), volBtn=$("#volBtn");
  const winPopup=document.querySelector(".win-popup"); // <- riferimento al contenitore popup

  const BETS=[0.20,2,5,10,20,50,100];
  const SPIN_TIME=900, SPIN_TIME_TURBO=520, SPIN_STAGGER=160;
  const JACKPOT_SEED=1000; let jackpot=JACKPOT_SEED;
  const JACKPOT_BASE=0.0025, JACKPOT_BET_FACTOR=0.0035, JACKPOT_MAX=0.012;

  let balance=1000, bet=BETS[0], isSpinning=false, turbo=false, autoplayLeft=0;
  let inFreeSpins=false, fsLeft=0, fsMultiplier=2, fsWinTotal=0;
  let audioUnlocked=false; let muted=JSON.parse(localStorage.getItem("slot_muted")||"false");

  const SYMBOLS={ wild:{id:"wild",img:"images/wild.png",type:"wild"},
    scatter:{id:"scatter",img:"images/scatter.png",type:"scatter"},
    moneta:{id:"moneta",img:"images/moneta.png",pay:{3:0.5,4:1,5:5}},
    uncino:{id:"uncino",img:"images/uncino.png",pay:{3:0.5,4:1,5:6}},
    bussola:{id:"bussola",img:"images/bussola.png",pay:{3:1,4:2,5:8}},
    bottiglia:{id:"bottiglia",img:"images/bottiglia.png",pay:{3:2,4:5,5:15}},
    teschio:{id:"teschio",img:"images/teschio.png",pay:{3:2.5,4:6,5:18}},
    mappa:{id:"mappa",img:"images/mappa.png",pay:{3:3,4:7,5:20}},
    pappagallo:{id:"pappagallo",img:"images/pappagallo.png",pay:{3:5,4:15,5:40}},
    forziere:{id:"forziere",img:"images/forziere.png",pay:{3:8,4:20,5:80}},
    pirata:{id:"pirata",img:"images/pirata.png",pay:{3:15,4:40,5:150}} };
  const WEIGHTED_POOL=[...repeat("moneta",8),...repeat("uncino",8),...repeat("bussola",7),...repeat("bottiglia",5),
    ...repeat("teschio",4),...repeat("mappa",4),...repeat("pappagallo",3),...repeat("forziere",2),...repeat("pirata",1),
    ...repeat("wild",2),...repeat("scatter",2)];
  function repeat(id,n){return Array.from({length:n},()=>id)}
  const LINES=[
    [[0,0],[0,1],[0,2],[0,3],[0,4]],
    [[1,0],[1,1],[1,2],[1,3],[1,4]],
    [[2,0],[2,1],[2,2],[2,3],[2,4]],
    [[0,0],[1,1],[2,2],[1,3],[0,4]],
    [[2,0],[1,1],[0,2],[1,3],[2,4]],
    [[0,0],[1,1],[0,2],[1,3],[0,4]],
    [[2,0],[1,1],[2,2],[1,3],[2,4]],
    [[1,0],[0,1],[1,2],[2,3],[1,4]],
    [[1,0],[2,1],[1,2],[0,3],[1,4]],
    [[0,0],[0,1],[1,2],[2,3],[2,4]],
    [[2,0],[2,1],[1,2],[0,3],[0,4]],
    [[0,0],[1,1],[1,2],[1,3],[2,4]],
    [[2,0],[1,1],[1,2],[1,3],[0,4]],
    [[1,0],[2,1],[2,2],[2,3],[1,4]],
    [[1,0],[0,1],[0,2],[0,3],[1,4]],
  ];

  // Audio
  const SND={ bg:new Audio("sounds/background.mp3"), bgFS:new Audio("sounds/backgroundfreespins.mp3"),
    introFS:new Audio("sounds/introfreespins.mp3"), spin:new Audio("sounds/spin.mp3"),
    scatter:new Audio("sounds/scatter.mp3"), multUp:new Audio("sounds/multiplicatoreup.mp3"),
    winSmall:new Audio("sounds/vincitabassa.mp3"), winMedium:new Audio("sounds/vincitamedia.mp3"),
    winBig:new Audio("sounds/vincitagrande.mp3") };
  Object.values(SND).forEach(a=>{a.preload="auto";a.volume=0.9}); SND.bg.loop=SND.bgFS.loop=true;
  function applyMute(){ for(const a of Object.values(SND)) a.muted=muted;
    if(muted){SND.bg.pause();SND.bgFS.pause();SND.introFS.pause();} else { if(inFreeSpins) safePlay(SND.bgFS); else safePlay(SND.bg); }
    volBtn.textContent=muted?"🔇":"🔊"; localStorage.setItem("slot_muted",JSON.stringify(muted)); }
  function toggleMute(){ muted=!muted; applyMute(); }
  function unlockAudio(){ if(audioUnlocked) return; audioUnlocked=true;
    for(const a of Object.values(SND)){ try{a.muted=true;a.play().then(()=>{a.pause();a.currentTime=0;a.muted=muted;}).catch(()=>{});}catch{} }
    if(!muted) safePlay(SND.bg); }
  function safePlay(a){ a.currentTime=0; a.play().catch(()=>{}); }
  function swapToFSMusic(){ if(muted) return; safePlay(SND.introFS); SND.introFS.onended=()=>safePlay(SND.bgFS); SND.bg.pause(); }
  function backToBaseMusic(){ if(muted) return; SND.bgFS.pause(); SND.introFS.pause(); safePlay(SND.bg); }

  const fmt=(n)=>"€ "+n.toLocaleString("it-IT",{minimumFractionDigits:2,maximumFractionDigits:2});
  function rnd(arr){return arr[Math.floor(Math.random()*arr.length)]}
  const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
  const nextFrame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));

  function createColumn(syms){const col=document.createElement("div");col.className="col";
    const strip=document.createElement("div");strip.className="strip";col.appendChild(strip);
    for(const id of syms){const cell=document.createElement("div");cell.className="symbol";
      const img=document.createElement("img");img.decoding="async";img.loading="lazy";img.src=SYMBOLS[id].img;img.alt=id;
      cell.appendChild(img);strip.appendChild(cell);} return col;}

  function init(){
    BETS.forEach(v=>{const o=document.createElement("option");o.value=v;o.textContent=fmt(v);betSel.appendChild(o)}); betSel.value=BETS[0];
    for(let c=0;c<5;c++){const start=[rnd(WEIGHTED_POOL),rnd(WEIGHTED_POOL),rnd(WEIGHTED_POOL)];reelsEl.appendChild(createColumn(start));}
    renderHUD(); applyMute();
  }

  function generateGrid(forceScatterAtLeast=0){
    const g=Array.from({length:3},()=>Array(5).fill(null)); let sc=0;
    for(let c=0;c<5;c++){for(let r=0;r<3;r++){let id=rnd(WEIGHTED_POOL);g[r][c]=id;if(id==="scatter") sc++;}}
    if(forceScatterAtLeast>=3 && sc<3){const pos=[];for(let c=0;c<5;c++)for(let r=0;r<3;r++)pos.push([r,c]);shuffle(pos);for(let i=0;i<3;i++){const [r,c]=pos[i];g[r][c]="scatter";}}
    return g;
  }
  function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}

  function renderHUD(){balanceEl.textContent=fmt(balance);jackpotEl.textContent=fmt(jackpot);
    const ratio=Math.min(2,jackpot/JACKPOT_SEED);jackpotBar.style.width=(ratio*50)+"%";
    if(inFreeSpins){fsBadge.style.display="";fsLeftEl.textContent=fsLeft;fsMultEl.textContent=fsMultiplier}else fsBadge.style.display="none"}
  function clearWins(){reelsEl.querySelectorAll(".symbol").forEach(el=>el.classList.remove("win"));}

  async function spinTo(grid){
    isSpinning=true; clearWins(); setButtons(false); unlockAudio(); if(!muted) safePlay(SND.spin);
    const cols=[...reelsEl.children];
    for(let c=0;c<5;c++){
      const col=cols[c], strip=document.createElement("div"); strip.className="strip";
      const extras=[rnd(WEIGHTED_POOL),rnd(WEIGHTED_POOL),rnd(WEIGHTED_POOL)];
      const final=[grid[0][c],grid[1][c],grid[2][c]]; const seq=[...extras,...final];
      for(const id of seq){const cell=document.createElement("div");cell.className="symbol";
        const img=document.createElement("img");img.loading="lazy";img.decoding="async";img.src=SYMBOLS[id].img;img.alt=id;
        cell.appendChild(img);strip.appendChild(cell);}
      col.innerHTML=""; col.appendChild(strip); col.classList.add("spinning");
      const t=(turbo?SPIN_TIME_TURBO:SPIN_TIME)+c*SPIN_STAGGER; col.style.setProperty("--t",t+"ms");
      const cellH=col.clientHeight/3; const offset=(seq.length-3)*cellH; await nextFrame(); strip.style.transform=`translateY(-${offset}px)`;
    }
    const totalWait=(turbo?SPIN_TIME_TURBO:SPIN_TIME)+4*SPIN_STAGGER+60; await wait(totalWait);
    reelsEl.querySelectorAll(".col").forEach(c=>c.classList.remove("spinning")); isSpinning=false;
  }

  function evaluate(grid){
    const lineWins=[]; let sc=0;
    for(let r=0;r<3;r++)for(let c=0;c<5;c++) if(grid[r][c]==="scatter") sc++;
    for(let li=0;li<LINES.length;li++){
      const line=LINES[li]; let base=null;
      for(let i=0;i<5;i++){const [r,c]=line[i];const id=grid[r][c]; if(id!=="wild"&&id!=="scatter"){base=id;break}}
      if(!base) continue; let count=0;
      for(let i=0;i<5;i++){const [r,c]=line[i];const id=grid[r][c]; if(id==="scatter") break; if(id===base||id==="wild"){count++} else break}
      if(count>=3){const pay=SYMBOLS[base].pay; const mult=(count===5?pay[5]:count===4?pay[4]:pay[3]); const amount=mult*bet*(inFreeSpins?fsMultiplier:1);
        lineWins.push({line:li,count,base,amount,cells:line.slice(0,count)})}
    }
    return {lineWins,scatterCount:sc};
  }

  function highlight(grid,results){
    const cols=[...reelsEl.children];
    results.forEach(w=>{for(const [r,c] of w.cells){const all=cols[c].querySelectorAll(".symbol"); const cell=all[r+(all.length-3)]; if(cell) cell.classList.add("win");}});
  }

  // --- Accessibilità popup ---
  let popupAutoCloseTimer=null; // timer per chiusura automatica

  function showWinPopup(totalWin){
    if(totalWin<=0) return Promise.resolve();
    overlay.classList.add("show"); overlay.setAttribute("aria-hidden","false");
    const mult=totalWin/bet;
    if(mult>=10){winBanner.src="images/bigwin.png"; if(!muted) safePlay(SND.winBig);}
    else if(mult>=5){winBanner.src="images/mediumwin.png"; if(!muted) safePlay(SND.winMedium);}
    else {winBanner.src="images/lowwin.png"; if(!muted) safePlay(SND.winSmall);}
    winAmount.textContent=fmt(0);

    // Avvio/riavvio timer di chiusura automatica (4s)
    if (popupAutoCloseTimer) clearTimeout(popupAutoCloseTimer);
    popupAutoCloseTimer = setTimeout(()=>{ hidePopup(); }, 4000);

    const duration=Math.min(3000,600+Math.log2(totalWin+1)*800);
    const start=performance.now();
    return new Promise(resolve=>{
      function step(t){
        const k=Math.min(1,(t-start)/duration);
        const val=Math.floor(totalWin*(1-Math.pow(1-k,3))*100)/100;
        winAmount.textContent=fmt(val);
        if(k<1){requestAnimationFrame(step);} else {resolve();}
      }
      requestAnimationFrame(step);
    });
  }
  function hidePopup(){
    overlay.classList.remove("show"); overlay.setAttribute("aria-hidden","true");
    if (popupAutoCloseTimer){ clearTimeout(popupAutoCloseTimer); popupAutoCloseTimer=null; }
  }
  // Chiudi cliccando fuori...
  overlay.addEventListener("click",(e)=>{ if (e.target===overlay) hidePopup(); });
  // ...oppure cliccando SUL popup
  winPopup.addEventListener("click", hidePopup);
  // ...oppure col tasto OK
  closeWin.addEventListener("click", hidePopup);
  // ...oppure con ESC
  document.addEventListener("keydown",(e)=>{ if(e.key==="Escape") hidePopup(); });
  // Spin chiude eventuale popup aperto
  spinBtn.addEventListener("click", hidePopup);

  function setButtons(enable){
    spinBtn.disabled=!enable; buyBtn.disabled=!enable; autoBtn.disabled=!enable && autoplayLeft===0; betSel.disabled=!enable || inFreeSpins;
  }

  async function doSpin({forceScatter=false}={}){
    if(isSpinning) return; unlockAudio();
    if(!inFreeSpins){ if(balance<bet){autoplayLeft=0; renderAutoState(); return;} balance-=bet; jackpot+=bet*0.01; }
    renderHUD();

    const grid=generateGrid(forceScatter?3:0); await spinTo(grid);
    const {lineWins,scatterCount}=evaluate(grid); const winTotal=lineWins.reduce((s,w)=>s+w.amount,0);
    highlight(grid,lineWins);

    if(scatterCount>=3 && !inFreeSpins){ inFreeSpins=true; fsLeft=10; fsMultiplier=2; fsWinTotal=0; swapToFSMusic(); }

    if(winTotal>0){ balance+=winTotal; if(inFreeSpins){ fsWinTotal+=winTotal; fsMultiplier*=2; if(!muted) safePlay(SND.multUp); } }

    if(!inFreeSpins && jackpot>0){
      const p=Math.min(JACKPOT_MAX, JACKPOT_BASE+(bet/100)*JACKPOT_BET_FACTOR);
      if(Math.random()<p){ balance+=jackpot; await showWinPopup(jackpot); jackpot=JACKPOT_SEED; }
    }
    renderHUD();

    let pauseForPopup=false;
    if(winTotal>0){ const mult=winTotal/bet; pauseForPopup=inFreeSpins && (mult>=5); await showWinPopup(winTotal); }

    if(inFreeSpins){ fsLeft--; if(fsLeft<=0){ await showWinPopup(fsWinTotal); inFreeSpins=false; backToBaseMusic(); } }
    renderHUD();

    if(autoplayLeft>0 && !pauseForPopup){ autoplayLeft--; renderAutoState(); setTimeout(()=>doSpin({}), turbo?280:600); }
    else setButtons(true);
  }

  function renderAutoState(){ if(autoplayLeft>0){autoBtn.classList.add("on");autoBtn.textContent=`Autoplay (${autoplayLeft})`;} else {autoBtn.classList.remove("on");autoBtn.textContent="Autoplay";} }

  spinBtn.addEventListener("click", ()=>{ if(!isSpinning){ setButtons(false); doSpin({}); } });
  buyBtn.addEventListener("click", ()=>{ if(isSpinning) return; unlockAudio(); const cost=bet*100; if(balance<cost) return; balance-=cost; setButtons(false); doSpin({forceScatter:true}); });
  autoBtn.addEventListener("click", ()=>{ unlockAudio(); if(autoplayLeft>0){autoplayLeft=0; renderAutoState(); return;} autoplayLeft=parseInt(autoNumSel.value,10)||10; if(!isSpinning){ setButtons(false); doSpin({}); } renderAutoState(); });
  turboBtn.addEventListener("click", ()=>{ turbo=!turbo; turboBtn.classList.toggle("on",turbo); turboBtn.textContent=turbo?"Turbo (On)":"Turbo"; });
  betSel.addEventListener("change", ()=>{ bet=parseFloat(betSel.value); renderHUD(); });
  document.addEventListener("click", unlockAudio, {once:true});
  volBtn.addEventListener("click", ()=>{ unlockAudio(); toggleMute(); });

  init();
})();
