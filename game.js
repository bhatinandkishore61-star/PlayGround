(() => {
  const canvas = document.querySelector('#game'), ctx = canvas.getContext('2d');
  const mapCanvas = document.querySelector('#map'), mapCtx = mapCanvas.getContext('2d');
  const bigMap = document.querySelector('#bigMap'), bigMapCtx = bigMap.getContext('2d');
  const cars = [
    {name:'LAMBORGHINI AVENTADOR', model:'AVENTADOR SVJ', color:'#c9ef28', accent:'#efff8a', max:318},
    {name:'BUGATTI CHIRON', model:'CHIRON SUPER SPORT', color:'#2384d8', accent:'#86d5ff', max:345},
    {name:'FERRARI SF90', model:'SF90 STRADALE', color:'#e4383b', accent:'#ffada0', max:325},
    {name:'MCLAREN 765LT', model:'765LT SPIDER', color:'#ef792e', accent:'#ffd09b', max:330},
    {name:'PORSCHE 911 TURBO S', model:'911 TURBO S', color:'#d9e1df', accent:'#fff', max:305}
  ];
  const keys = new Set();
  let W=0,H=0,dpr=1, selected=0, started=false, gameOver=false, speed=84, score=0, coins=0, distance=42, steering=0, playerOffset=0, roadPhase=0, elapsed=0, spawnClock=1, nitro=100, boosting=false, crashUntil=0, toastUntil=0, toastText='', last=0, scoreBonus=0, cleanRun=0, soundOn=false, audioCtx=null;
  let obstacles=[], particles=[];
  let bestScore=Number(localStorage.getItem('midnightBest'))||12850;
  const $ = id => document.getElementById(id);
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const rand=(a,b)=>a+Math.random()*(b-a);
  const carColor=()=>cars[selected].color;

  function resize(){const r=canvas.getBoundingClientRect();dpr=Math.min(2,window.devicePixelRatio||1);W=r.width;H=r.height;canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);}
  window.addEventListener('resize',resize); resize();

  function drawJapan(c,w,h,large=false){
    c.clearRect(0,0,w,h);
    c.fillStyle=large?'#0b1722':'#0b1825';c.fillRect(0,0,w,h);
    // softly gridded map panel
    c.strokeStyle='#c7d5dd0a';c.lineWidth=1;
    for(let x=0;x<w;x+=large?36:22){c.beginPath();c.moveTo(x,0);c.lineTo(x,h);c.stroke()}
    for(let y=0;y<h;y+=large?36:22){c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke()}
    const points=[[.62,.05],[.70,.08],[.66,.14],[.76,.19],[.71,.25],[.81,.30],[.74,.37],[.78,.41],[.70,.48],[.73,.54],[.64,.59],[.66,.65],[.57,.70],[.56,.76],[.47,.79],[.43,.85],[.35,.87],[.31,.92],[.24,.91],[.19,.95],[.12,.92],[.10,.87],[.16,.84],[.21,.81],[.27,.81],[.32,.76],[.39,.75],[.44,.69],[.50,.65],[.51,.59],[.59,.54],[.58,.48],[.65,.43],[.61,.38],[.69,.34],[.65,.29],[.72,.24],[.66,.20],[.72,.15],[.62,.11]];
    const px=p=>[p[0]*w,p[1]*h];
    c.beginPath();points.forEach((p,i)=>{const [x,y]=px(p);i?c.lineTo(x,y):c.moveTo(x,y)});c.closePath();
    c.fillStyle='#193544';c.fill();c.lineWidth=large?2:1.1;c.strokeStyle='#638590';c.stroke();
    // Hokkaido
    c.beginPath();c.moveTo(.73*w,.08*h);c.lineTo(.80*w,.03*h);c.lineTo(.88*w,.05*h);c.lineTo(.91*w,.10*h);c.lineTo(.85*w,.15*h);c.lineTo(.77*w,.14*h);c.closePath();c.fillStyle='#193544';c.fill();c.stroke();
    // Okinawa
    c.fillStyle='#638590';[[.15,.96],[.20,.97],[.25,.98]].forEach(([x,y])=>{c.beginPath();c.ellipse(x*w,y*h,large?3:1.7,large?2:1.2,-.3,0,Math.PI*2);c.fill()});
    const tokyo=[.61*w,.49*h], osaka=[.40*w,.73*h], route=[tokyo,[.57*w,.57*h],[.51*w,.64*h],osaka];
    c.beginPath();route.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.lineWidth=large?3:1.8;c.strokeStyle='#d9ff36';c.shadowColor='#d9ff36';c.shadowBlur=large?11:5;c.stroke();c.shadowBlur=0;
    const progress=clamp((distance-42)/515,0,1), markerX=tokyo[0]+(osaka[0]-tokyo[0])*progress,markerY=tokyo[1]+(osaka[1]-tokyo[1])*progress;
    [[osaka,'#eff3f1'],[tokyo,'#d9ff36']].forEach(([p,color])=>{c.beginPath();c.arc(p[0],p[1],large?4:2.6,0,Math.PI*2);c.fillStyle=color;c.fill()});
    c.beginPath();c.arc(markerX,markerY,large?5:3.6,0,Math.PI*2);c.fillStyle='#fff';c.shadowColor='#d9ff36';c.shadowBlur=large?15:8;c.fill();c.shadowBlur=0;
    if(large){c.fillStyle='#9db1bc';c.font='700 8px DM Sans, sans-serif';c.fillText('HOKKAIDO',w*.82,h*.17);c.fillStyle='#ced8dd';c.font='700 9px DM Sans, sans-serif';c.fillText('TOKYO',tokyo[0]+10,tokyo[1]+3);c.fillText('OSAKA',osaka[0]-39,osaka[1]+15);c.fillStyle='#6f8794';c.font='7px DM Sans, sans-serif';c.fillText('HONSHU',w*.47,h*.59);}
  }

  function curveAt(p){const d=distance+roadPhase;return (Math.sin(d*.009+p*1.15)*.52+Math.sin(d*.021-p*.7)*.19+Math.sin(d*.004)*.25)}
  function roadPoint(p){const horizon=H*.34, y=horizon+(H-horizon)*p*p;const curve=curveAt(p);const center=W*.5+curve*p*p*W*.39;const half=(W*.035+W*.43*p)*(.89+0.11*Math.sin(p*Math.PI));return {y,center,half,p,curve}}

  function drawSky(t){
    const g=ctx.createLinearGradient(0,0,0,H*.55);g.addColorStop(0,'#08101f');g.addColorStop(.55,'#182a41');g.addColorStop(1,'#a34d5d');ctx.fillStyle=g;ctx.fillRect(0,0,W,H*.5);
    // stars
    for(let i=0;i<58;i++){let x=((i*137.7)%W),y=((i*53.9)%Math.max(80,H*.27));ctx.globalAlpha=.22+((i*7)%7)/16;ctx.fillStyle='#e6f1f5';ctx.fillRect(x,y,1,1)}ctx.globalAlpha=1;
    const mx=W*.78,my=H*.17;let moon=ctx.createRadialGradient(mx,my,2,mx,my,48);moon.addColorStop(0,'#ffe6ac55');moon.addColorStop(1,'#ffe6ac00');ctx.fillStyle=moon;ctx.fillRect(mx-50,my-50,100,100);ctx.fillStyle='#f1d9ad';ctx.beginPath();ctx.arc(mx,my,11,0,Math.PI*2);ctx.fill();ctx.fillStyle='#111d30';ctx.beginPath();ctx.arc(mx+5,my-3,10,0,Math.PI*2);ctx.fill();
    // distant mountains, including Fuji
    ctx.fillStyle='#172237';ctx.beginPath();ctx.moveTo(0,H*.39);ctx.lineTo(W*.31,H*.34);ctx.lineTo(W*.38,H*.25);ctx.lineTo(W*.45,H*.36);ctx.lineTo(W*.54,H*.31);ctx.lineTo(W*.62,H*.38);ctx.lineTo(W*.71,H*.29);ctx.lineTo(W*.83,H*.39);ctx.lineTo(W,H*.32);ctx.lineTo(W,H*.48);ctx.lineTo(0,H*.48);ctx.fill();
    ctx.fillStyle='#222b3e';ctx.beginPath();ctx.moveTo(W*.28,H*.36);ctx.lineTo(W*.38,H*.20);ctx.lineTo(W*.48,H*.36);ctx.closePath();ctx.fill();ctx.fillStyle='#c4b8ae';ctx.beginPath();ctx.moveTo(W*.355,H*.24);ctx.lineTo(W*.38,H*.20);ctx.lineTo(W*.411,H*.25);ctx.lineTo(W*.396,H*.245);ctx.lineTo(W*.38,H*.26);ctx.lineTo(W*.37,H*.244);ctx.closePath();ctx.fill();
    // distant Tokyo lights skyline
    const base=H*.405;ctx.fillStyle='#111a2c';for(let i=0;i<49;i++){let x=(i*73.7)%W,bw=5+(i*13%18),bh=10+(i*19%45);ctx.fillRect(x,base-bh,bw,bh);if(i%5===0){ctx.fillStyle='#ffb86b66';ctx.fillRect(x+bw*.5,base-bh-5,2,5);ctx.fillStyle='#111a2c'}for(let wy=base-bh+4;wy<base-3;wy+=7)for(let wx=x+3;wx<x+bw-2;wx+=6)if((wx+wy+i)%3<1) {ctx.fillStyle='#ffd66d55';ctx.fillRect(wx,wy,2,2);ctx.fillStyle='#111a2c'}}
    // low horizon glow
    const glow=ctx.createLinearGradient(0,H*.32,0,H*.53);glow.addColorStop(0,'#f1746830');glow.addColorStop(1,'#f1746800');ctx.fillStyle=glow;ctx.fillRect(0,H*.31,W,H*.22);
  }
  function drawRoad(t){
    // surrounding sea and terrain
    const land=ctx.createLinearGradient(0,H*.35,0,H);land.addColorStop(0,'#15202c');land.addColorStop(.3,'#101a22');land.addColorStop(1,'#081117');ctx.fillStyle=land;ctx.fillRect(0,H*.39,W,H*.61);
    // distant bay-water bands
    ctx.fillStyle='#203140';ctx.fillRect(0,H*.408,W,H*.025);ctx.strokeStyle='#88a4b622';ctx.lineWidth=1;for(let j=0;j<8;j++){let yy=H*(.415+j*.018);ctx.beginPath();ctx.moveTo(0,yy);ctx.lineTo(W,yy+Math.sin(j)*2);ctx.stroke()}
    // roadside ground chevrons
    const seg=74;for(let i=0;i<seg;i++){let p=i/seg,q=(i+1)/seg,a=roadPoint(p),b=roadPoint(q);let stripe=(Math.floor((roadPhase*2)+(p*seg))%2)===0;ctx.fillStyle=stripe?'#18251f':'#17221e';ctx.beginPath();ctx.moveTo(0,a.y);ctx.lineTo(W,a.y);ctx.lineTo(W,b.y);ctx.lineTo(0,b.y);ctx.closePath();ctx.fill();
      const aL=a.center-a.half,bL=b.center-b.half,aR=a.center+a.half,bR=b.center+b.half;
      // shoulder glow strips
      ctx.fillStyle=stripe?'#e6c96b':'#716747';ctx.beginPath();ctx.moveTo(aL-a.half*.045,a.y);ctx.lineTo(aL,a.y);ctx.lineTo(bL,b.y);ctx.lineTo(bL-b.half*.045,b.y);ctx.fill();ctx.beginPath();ctx.moveTo(aR,a.y);ctx.lineTo(aR+a.half*.045,a.y);ctx.lineTo(bR+b.half*.045,b.y);ctx.lineTo(bR,b.y);ctx.fill();
      ctx.fillStyle=stripe?'#323c45':'#2d3740';ctx.beginPath();ctx.moveTo(aL,a.y);ctx.lineTo(aR,a.y);ctx.lineTo(bR,b.y);ctx.lineTo(bL,b.y);ctx.fill();
      // reflective edge markings
      ctx.strokeStyle='#d5d0b2';ctx.globalAlpha=.5;ctx.lineWidth=Math.max(1,p*2);ctx.beginPath();ctx.moveTo(aL+1,a.y);ctx.lineTo(bL+1,b.y);ctx.moveTo(aR-1,a.y);ctx.lineTo(bR-1,b.y);ctx.stroke();ctx.globalAlpha=1;
      // dashed lane markers
      if(Math.floor((p*seg+roadPhase*1.5)/3)%2===0){ctx.strokeStyle='#e2e5d9';ctx.globalAlpha=.53;ctx.lineWidth=Math.max(1,p*2.2);for(let lane=1;lane<=2;lane++){let lx1=aL+(aR-aL)*lane/3,lx2=bL+(bR-bL)*lane/3;ctx.beginPath();ctx.moveTo(lx1,a.y);ctx.lineTo(lx2,b.y);ctx.stroke()}ctx.globalAlpha=1}
    }
    // roadside guardrails and light poles in perspective
    for(let i=0;i<15;i++){let p=((i/15+roadPhase*.047)%1);if(p<.035)continue;let r=roadPoint(p),scale=.14+p*1.08;for(const side of [-1,1]){let x=r.center+side*(r.half*1.11+8*scale),y=r.y;ctx.fillStyle='#263743';ctx.fillRect(x-2*scale,y-25*scale,4*scale,25*scale);ctx.fillStyle='#d8d7bc';ctx.fillRect(x-2*scale,y-25*scale,4*scale,2*scale);ctx.fillStyle='#e4ce83';ctx.globalAlpha=.28;ctx.beginPath();ctx.ellipse(x,y-21*scale,11*scale,5*scale,0,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;ctx.strokeStyle='#70828b88';ctx.lineWidth=scale;ctx.beginPath();ctx.moveTo(x,y-20*scale);ctx.lineTo(x-side*13*scale,y-29*scale);ctx.stroke();ctx.fillStyle='#fff0c4';ctx.fillRect(x-side*15*scale,y-30*scale,4*scale,2*scale)}}
    // roadside signs
    for(let i=0;i<5;i++){let p=((i*.24+.22+roadPhase*.019)%1);let r=roadPoint(p),scale=.2+p*.8,side=i%2?1:-1,x=r.center+side*r.half*1.2;ctx.fillStyle='#53616a';ctx.fillRect(x-1.2*scale,r.y-49*scale,2.4*scale,49*scale);ctx.fillStyle=i%2?'#164b46':'#16415b';ctx.fillRect(x-19*scale,r.y-50*scale,39*scale,16*scale);ctx.strokeStyle='#a9dbb8';ctx.lineWidth=scale;ctx.strokeRect(x-19*scale,r.y-50*scale,39*scale,16*scale);ctx.fillStyle='#f5f1dc';ctx.font=`${Math.max(4,6*scale)}px sans-serif`;ctx.fillText(i%2?'出口 5':'湾岸線',x-15*scale,r.y-40*scale)}
  }

  function drawCar(x,y,w,h,color,accent,angle=0,player=false){
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(w/70,h/122);
    // underglow and tire shadow
    ctx.fillStyle='#0009';ctx.beginPath();ctx.ellipse(0,7,39,64,0,0,Math.PI*2);ctx.fill();ctx.fillStyle=player?color+'77':'#70cfff55';ctx.shadowColor=player?color:'#8be1ff';ctx.shadowBlur=player?17:8;ctx.beginPath();ctx.ellipse(0,0,29,51,0,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
    // wheels
    ctx.fillStyle='#080b0e';[[-29,-28],[29,-28],[-29,28],[29,28]].forEach(([wx,wy])=>{ctx.beginPath();ctx.roundRect(wx-5,wy-12,10,24,3);ctx.fill();ctx.fillStyle='#53616a';ctx.fillRect(wx-3,wy-8,2,16);ctx.fillStyle='#080b0e'});
    // body
    ctx.beginPath();ctx.moveTo(0,-61);ctx.lineTo(17,-54);ctx.lineTo(23,-39);ctx.lineTo(25,-19);ctx.lineTo(33,-6);ctx.lineTo(34,34);ctx.lineTo(24,51);ctx.lineTo(0,57);ctx.lineTo(-24,51);ctx.lineTo(-34,34);ctx.lineTo(-33,-6);ctx.lineTo(-25,-19);ctx.lineTo(-23,-39);ctx.lineTo(-17,-54);ctx.closePath();let body=ctx.createLinearGradient(-28,0,28,0);body.addColorStop(0,'#24303a');body.addColorStop(.22,color);body.addColorStop(.5,accent);body.addColorStop(.74,color);body.addColorStop(1,'#19232c');ctx.fillStyle=body;ctx.fill();ctx.strokeStyle='#ffffff66';ctx.lineWidth=1;ctx.stroke();
    // front hood and details
    ctx.fillStyle='#071018';ctx.beginPath();ctx.moveTo(-16,-44);ctx.lineTo(0,-53);ctx.lineTo(16,-44);ctx.lineTo(20,-22);ctx.lineTo(-20,-22);ctx.closePath();ctx.fill();ctx.strokeStyle='#ffffff30';ctx.stroke();
    ctx.fillStyle='#101d27';ctx.beginPath();ctx.moveTo(-19,-17);ctx.lineTo(19,-17);ctx.lineTo(24,12);ctx.lineTo(18,24);ctx.lineTo(-18,24);ctx.lineTo(-24,12);ctx.closePath();ctx.fill();ctx.fillStyle='#7fbbd088';ctx.beginPath();ctx.moveTo(-18,-16);ctx.lineTo(18,-16);ctx.lineTo(14,2);ctx.lineTo(-14,2);ctx.closePath();ctx.fill();
    ctx.fillStyle='#b8c8ca';ctx.globalAlpha=.36;ctx.beginPath();ctx.moveTo(-13,-14);ctx.lineTo(-5,-14);ctx.lineTo(-12,0);ctx.lineTo(-16,0);ctx.closePath();ctx.fill();ctx.globalAlpha=1;
    // rear louvres / center stripe
    ctx.strokeStyle='#101820';ctx.lineWidth=2;for(let ly=28;ly<=39;ly+=4){ctx.beginPath();ctx.moveTo(-18,ly);ctx.lineTo(18,ly);ctx.stroke()}ctx.fillStyle='#10151a';ctx.fillRect(-4,25,8,16);
    // rear brake lamps, windshield reflection
    ctx.shadowColor='#ff3534';ctx.shadowBlur=10;ctx.fillStyle='#ff433e';ctx.fillRect(-25,39,12,3);ctx.fillRect(13,39,12,3);ctx.shadowBlur=0;
    ctx.shadowColor='#fff5c8';ctx.shadowBlur=9;ctx.fillStyle='#fff5d5';ctx.fillRect(-18,-56,8,3);ctx.fillRect(10,-56,8,3);ctx.shadowBlur=0;
    if(player){ctx.fillStyle='#080d10';ctx.fillRect(-28,-6,56,3);ctx.fillStyle=accent;ctx.fillRect(-1,-50,2,27);ctx.fillStyle='#fff';ctx.font='bold 5px sans-serif';ctx.textAlign='center';ctx.fillText('GT',0,19)}
    ctx.restore();
  }
  function drawTraffic(){obstacles.forEach(o=>{const p=clamp(o.z,0,1),r=roadPoint(p),x=r.center+o.lane*r.half*.62,y=r.y;const s=.16+p*.88;drawCar(x,y-4*s,24*s,43*s,o.color,'#ddd',Math.sin(o.wobble)*.06,false)})}
  function drawPlayer(){const r=roadPoint(.84),x=r.center+playerOffset*r.half*.74;const steerVis=steering*.045+curveAt(.84)*.035;drawCar(x,H*.82,Math.min(84,W*.13),Math.min(145,H*.31),carColor(),cars[selected].accent,steerVis,true);if(boosting){for(let i=0;i<3;i++){ctx.globalAlpha=.4-i*.1;ctx.fillStyle=i%2?'#96dfff':'#d9ff36';ctx.beginPath();ctx.moveTo(x-12+i*12,H*.91);ctx.lineTo(x-16+i*12,H*.99+Math.random()*8);ctx.lineTo(x-7+i*12,H*.91);ctx.fill()}ctx.globalAlpha=1}}
  function drawParticles(dt){particles.forEach(p=>{p.x+=p.vx*dt;p.y+=p.vy*dt;p.life-=dt;ctx.globalAlpha=clamp(p.life/p.max,0,1);ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(p.x,p.y,p.size,0,Math.PI*2);ctx.fill()});ctx.globalAlpha=1;particles=particles.filter(p=>p.life>0)}
  function frame(t){requestAnimationFrame(frame);const dt=Math.min(.04,(t-last)/1000||0);last=t;elapsed+=dt;
    ctx.clearRect(0,0,W,H);drawSky(t);drawRoad(t);
    if(started&&!gameOver){const accel=keys.has('ArrowUp')||keys.has('w')||keys.has('W');const braking=keys.has('ArrowDown')||keys.has('s')||keys.has('S');boosting=(keys.has(' ')||keys.has('Shift'))&&nitro>0;if(boosting){nitro=Math.max(0,nitro-25*dt);speed+=66*dt}else nitro=Math.min(100,nitro+5*dt);const target=accel?cars[selected].max:(braking?80:Math.min(190,cars[selected].max*.59));speed+=(target-speed)*(braking?1.7:.42)*dt;speed=clamp(speed,0,cars[selected].max);steering=(keys.has('ArrowRight')||keys.has('d')||keys.has('D')?1:0)-(keys.has('ArrowLeft')||keys.has('a')||keys.has('A')?1:0);playerOffset+=steering*dt*(.95+speed/260);playerOffset*=Math.pow(.985,dt*60);roadPhase+=dt*(speed/90);distance+=dt*speed/3600;score+=dt*(speed*.44)+(boosting?dt*20:0);spawnClock-=dt; if(spawnClock<0){spawnClock=rand(.72,1.36);obstacles.push({z:.04,lane:rand(-.77,.77),color:['#47a6d9','#e6e1d2','#ba454b','#383e48'][Math.floor(Math.random()*4)],wobble:rand(0,9)})}obstacles.forEach(o=>{o.z+=dt*(.15+speed/330);o.wobble+=dt*2});
      const inLane=obstacles.find(o=>o.z>.79&&o.z<.89&&Math.abs(o.lane-playerOffset*.94)<.25);if(inLane&&t>crashUntil){crashUntil=t+1700;speed=48;score=Math.max(0,score-180);nitro=Math.max(10,nitro-24);$('centerMessage').classList.add('show');setTimeout(()=>$('centerMessage').classList.remove('show'),650);inLane.z=1.2;cleanRun=0;playTone(95,.18)}
      // fair drifting edge bonus
      if(Math.abs(playerOffset)>.8){speed=Math.max(70,speed-65*dt);if(Math.random()<.2){particles.push({x:W*.5+(playerOffset>0?1:-1)*W*.3,y:H*.88,vx:rand(-20,20),vy:rand(-25,-5),life:.5,max:.5,size:rand(1,3),color:'#d5d2bb'})}}else if(Math.abs(steering)>.9&&speed>150&&Math.abs(playerOffset)>.38){score+=dt*13}
      obstacles=obstacles.filter(o=>o.z<1.16);scoreBonus+=dt; if(scoreBonus>1){scoreBonus=0;cleanRun++;if(cleanRun%14===0){coins++;score+=250;showToast('TOKYO TOKEN','+250');playTone(660,.08)}}
    }else{steering=Math.sin(t*.00055)*.22;roadPhase+=dt*.23;}
    drawTraffic();drawPlayer();drawParticles(dt);
    if(started){$('speed').textContent=String(Math.round(speed)).padStart(3,'0');$('speedFill').style.width=`${speed/cars[selected].max*100}%`;$('score').textContent=String(Math.floor(score)).padStart(6,'0');if(score>bestScore){bestScore=Math.floor(score);localStorage.setItem('midnightBest',bestScore);$('best').textContent=bestScore.toLocaleString('en-US')}$('coins').textContent=coins;$('distance').textContent=distance.toFixed(1);$('routePct').textContent=String(Math.min(100,Math.floor((distance-42)/515*100))).padStart(2,'0');$('progressBar').style.width=`${Math.min(100,(distance-42)/515*100)}%`;const gear=speed<90?'1':speed<150?'2':speed<220?'3':'4';$('gear').textContent=`D / ${gear}`;$('boostLabel').textContent=boosting?'NITRO!':`BOOST ${Math.floor(nitro)}%`;if(distance>=557){distance=42;score+=5000;coins+=5;showToast('OSAKA COMPLETE','+5,000');}}
    drawJapan(mapCtx,mapCanvas.width,mapCanvas.height,false);if($('mapExpanded').classList.contains('open'))drawJapan(bigMapCtx,bigMap.width,bigMap.height,true);
  }
  requestAnimationFrame(frame);
  function showToast(label,amount){toastText=`${label} <span>${amount}</span>`;$('toast').innerHTML=toastText;$('toast').classList.add('show');clearTimeout(toastUntil);toastUntil=setTimeout(()=>$('toast').classList.remove('show'),1150)}
  function start(){if(started)return;started=true;$('startOverlay').classList.add('hidden');playTone(440,.12)}
  $('startButton').addEventListener('click',start);
  document.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' '].includes(e.key))e.preventDefault();keys.add(e.key);if(e.key==='Enter')start();if(e.key.toLowerCase()==='m')toggleMap();});document.addEventListener('keyup',e=>keys.delete(e.key));window.addEventListener('blur',()=>keys.clear());
  document.querySelectorAll('.car-option').forEach(b=>b.addEventListener('click',()=>{selected=Number(b.dataset.car);document.querySelectorAll('.car-option').forEach(x=>x.classList.toggle('selected',x===b));$('carNumber').textContent=String(selected+1).padStart(2,'0');$('startCarName').textContent=cars[selected].name;if(!started)speed=84;}));
  function bindTouch(id,key){const el=$(id);const down=e=>{e.preventDefault();keys.add(key);el.setPointerCapture?.(e.pointerId)};const up=e=>{e.preventDefault();keys.delete(key)};el.addEventListener('pointerdown',down);el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);el.addEventListener('lostpointercapture',up)}
  bindTouch('leftTouch','ArrowLeft');bindTouch('rightTouch','ArrowRight');bindTouch('nitroTouch',' ');
  function toggleMap(){$('mapExpanded').classList.toggle('open');drawJapan(bigMapCtx,bigMap.width,bigMap.height,true)}$('mapToggle').addEventListener('click',toggleMap);$('closeMap').addEventListener('click',toggleMap);
  $('soundToggle').addEventListener('click',()=>{$('soundToggle').classList.toggle('muted');soundOn=!soundOn;if(soundOn){audioCtx=audioCtx||new(window.AudioContext||window.webkitAudioContext)();playTone(520,.08)}});
  function playTone(freq,dur){if(!soundOn||!audioCtx)return;const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type='sine';o.frequency.value=freq;g.gain.setValueAtTime(.045,audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+dur);o.connect(g);g.connect(audioCtx.destination);o.start();o.stop(audioCtx.currentTime+dur)}
  $('best').textContent=bestScore.toLocaleString('en-US');
  drawJapan(mapCtx,mapCanvas.width,mapCanvas.height,false);
})();
