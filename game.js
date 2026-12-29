(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const overlay = document.getElementById('overlay');
  const startButton = document.getElementById('startButton');
  const overlayTitle = document.getElementById('overlayTitle');
  const overlayCopy = document.getElementById('overlayCopy');
  const briefing = document.getElementById('briefing');
  const scoreNode = document.getElementById('score');
  const waveNode = document.getElementById('waveLabel');
  const livesNode = document.getElementById('lives');
  const meterFill = document.getElementById('meterFill');
  const meterLabel = document.getElementById('meterLabel');
  const toast = document.getElementById('toast');
  const bestNode = document.querySelector('#bestScore b');
  const soundToggle = document.getElementById('soundToggle');
  const keys = new Set();
  const touch = { left:false, right:false, thrust:false, fire:false, phase:false };
  const TAU = Math.PI * 2;
  let W = 1000, H = 680, dpr = 1, last = 0, state = 'title';
  let ship, rocks = [], bullets = [], particles = [], score = 0, lives = 3, wave = 1;
  let phaseLeft = 0, phaseCooldown = 0, fireTimer = 0, respawn = 0;
  let beamClock = 0, beamAngle = 0, toastClock = 0;
  let best = Number(localStorage.getItem('relayBest') || 0);
  let soundOn = false, audio = null;
  bestNode.textContent = pad(best);

  function pad(n){ return String(Math.max(0, Math.floor(n))).padStart(6,'0'); }
  function resize(){
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = 1000; H = W * r.height / r.width;
    canvas.width = Math.round(W*dpr); canvas.height = Math.round(H*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
  }
  window.addEventListener('resize', resize); resize();

  function sound(freq=440, duration=.07, type='sine', volume=.025){
    if(!soundOn) return;
    try{
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      if(audio.state === 'suspended') audio.resume();
      const o=audio.createOscillator(), g=audio.createGain();
      o.type=type; o.frequency.setValueAtTime(freq,audio.currentTime);
      g.gain.setValueAtTime(volume,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);
      o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+duration);
    }catch(_){ }
  }
  soundToggle.addEventListener('click',()=>{
    soundOn=!soundOn; soundToggle.innerHTML=soundOn?'♫ <span>SOUND ON</span>':'♫ <span>SOUND</span>';
    soundToggle.setAttribute('aria-label',soundOn?'Mute sound':'Enable sound'); if(soundOn)sound(660,.08);
  });

  function newShip(){ return {x:W/2,y:H/2,vx:0,vy:0,a:-Math.PI/2,r:15,invuln:2.1}; }
  function reset(){
    rocks=[];bullets=[];particles=[];score=0;lives=3;wave=1;phaseLeft=0;phaseCooldown=0;fireTimer=0;respawn=0;beamClock=0;beamAngle=-.35;
    ship=newShip(); scoreNode.textContent=pad(score); waveNode.textContent='WAVE 01'; updateLives(); spawnWave();
  }
  function updateLives(){ livesNode.textContent = lives ? Array(lives).fill('◆').join(' ') : '—'; }
  function start(){ reset();state='playing';overlay.classList.add('hidden');canvas.focus();last=performance.now(); }
  startButton.addEventListener('click',start);
  canvas.addEventListener('pointerdown',()=>{ if(state!=='playing') start(); });
  function showEnd(won){
    state=won?'won':'over';overlay.classList.remove('hidden');briefing.style.display='none';
    overlayTitle.innerHTML=won?'BEACON<br><span>RESTORED</span>':'SIGNAL<br><span>LOST</span>';
    overlayCopy.innerHTML=won?'Sector clear. The relay is back online.<br>Your run score: '+pad(score):'The belt wins this round.<br>Your run score: '+pad(score);
    startButton.querySelector('span').textContent='RUN AGAIN';
    document.querySelector('.start-hint').innerHTML='PRESS <kbd>ENTER</kbd> TO REDEPLOY';
  }
  function showTitle(){
    state='title';briefing.style.display='flex';overlayTitle.innerHTML='RELAY<br><span>RUN</span>';
    overlayCopy.innerHTML='The relay is dark. The debris field isn\'t.<br>Clear the sector. Bring the signal home.';
    startButton.querySelector('span').textContent='LAUNCH RUN';document.querySelector('.start-hint').innerHTML='PRESS <kbd>ENTER</kbd> OR TAP TO LAUNCH';overlay.classList.remove('hidden');
  }
  window.addEventListener('keydown',e=>{
    const k=e.key.toLowerCase(); if([' ','arrowup','arrowdown','arrowleft','arrowright'].includes(k))e.preventDefault();
    keys.add(k);
    if(k==='enter'&&state!=='playing')start();
    if(k===' '&&state==='playing'&&phaseCooldown<=0)activatePhase();
  });
  window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur',()=>keys.clear());
  document.querySelectorAll('[data-control]').forEach(btn=>{
    const control=btn.dataset.control;
    const on=e=>{e.preventDefault();touch[control]=true;btn.classList.add('pressed');if(control==='phase'&&state==='playing'&&phaseCooldown<=0)activatePhase();};
    const off=e=>{e.preventDefault();touch[control]=false;btn.classList.remove('pressed');};
    btn.addEventListener('pointerdown',on);['pointerup','pointercancel','pointerleave'].forEach(ev=>btn.addEventListener(ev,off));
  });
  function down(...list){return list.some(k=>keys.has(k));}
  function activatePhase(){phaseLeft=1.05;phaseCooldown=5;ship.invuln=Math.max(ship.invuln,.2);sound(190,.22,'sawtooth',.045);burst(ship.x,ship.y,'#51f6f2',18,2.4);}
  function notify(text){toast.textContent=text;toast.classList.add('show');toastClock=1.5;}

  function spawnWave(){
    const count=Math.min(3+wave,8);
    for(let i=0;i<count;i++){
      let x,y;do{x=Math.random()*W;y=Math.random()*H;}while(ship&&Math.hypot(x-ship.x,y-ship.y)<Math.min(W,H)*.25);
      rocks.push(makeRock(x,y,Math.random()*TAU,3));
    }
    if(wave===1)notify('SECTOR 07 // DEBRIS INBOUND');
  }
  function makeRock(x,y,a,size){
    const r=[0,12,23,39][size],verts=9+Math.floor(Math.random()*4),shape=[];
    for(let i=0;i<verts;i++){const angle=i/verts*TAU;shape.push(.72+Math.random()*.46);}
    const speed=(size===3?34:size===2?52:78)+Math.random()*28+wave*3;
    return{x,y,a,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,r,size,shape,spin:(Math.random()-.5)*.8};
  }
  function wrap(o){if(o.x< -o.r)o.x=W+o.r;if(o.x>W+o.r)o.x=-o.r;if(o.y< -o.r)o.y=H+o.r;if(o.y>H+o.r)o.y=-o.r;}
  function burst(x,y,color,n=8,power=2){for(let i=0;i<n;i++){const a=Math.random()*TAU,s=(.3+Math.random())*power*80;particles.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,life:.35+Math.random()*.55,max:.9,color,r:1+Math.random()*2});}}
  function hitRock(index){
    const rock=rocks[index]; if(!rock)return;
    rocks.splice(index,1);burst(rock.x,rock.y,rock.size===3?'#ff4d9d':'#51f6f2',rock.size===3?13:8,rock.size===3?2.3:1.6);
    score += rock.size===3?20:rock.size===2?50:100;scoreNode.textContent=pad(score);
    if(score>best){best=score;bestNode.textContent=pad(best);localStorage.setItem('relayBest',String(best));}
    sound(rock.size===1?260:120,.08,'triangle',.022);
    if(rock.size>1){for(let i=0;i<2;i++)rocks.push(makeRock(rock.x,rock.y,Math.random()*TAU,rock.size-1));}
  }
  function fire(){
    if(fireTimer>0)return;
    bullets.push({x:ship.x+Math.cos(ship.a)*18,y:ship.y+Math.sin(ship.a)*18,vx:ship.vx+Math.cos(ship.a)*430,vy:ship.vy+Math.sin(ship.a)*430,life:1.1});
    fireTimer=.16;sound(720,.045,'square',.012);
  }
  function beamStatus(){const t=beamClock%10.5;return t>6.1&&t<7.5?'warning':t>=7.5&&t<9.2?'active':'idle';}

  function update(dt){
    if(state!=='playing')return;
    phaseLeft=Math.max(0,phaseLeft-dt);phaseCooldown=Math.max(0,phaseCooldown-dt);fireTimer-=dt;respawn=Math.max(0,respawn-dt);beamClock+=dt;beamAngle+=dt*(.24+wave*.018);
    if(ship.invuln>0)ship.invuln-=dt;
    const left=down('a','arrowleft')||touch.left,right=down('d','arrowright')||touch.right,thrust=down('w','arrowup')||touch.thrust,shoot=down('x','z','control')||touch.fire;
    if(left)ship.a-=3.9*dt;if(right)ship.a+=3.9*dt;
    if(thrust){ship.vx+=Math.cos(ship.a)*260*dt;ship.vy+=Math.sin(ship.a)*260*dt; if(Math.random()<.58)particles.push({x:ship.x-Math.cos(ship.a)*13,y:ship.y-Math.sin(ship.a)*13,vx:ship.vx*-0.12-Math.cos(ship.a)*50+(Math.random()-.5)*22,vy:ship.vy*-0.12-Math.sin(ship.a)*50+(Math.random()-.5)*22,life:.18,max:.18,color:'#ff9d59',r:2+Math.random()*2});}
    ship.vx*=Math.pow(.985,dt*60);ship.vy*=Math.pow(.985,dt*60);const sp=Math.hypot(ship.vx,ship.vy);if(sp>300){ship.vx*=300/sp;ship.vy*=300/sp;}
    ship.x+=ship.vx*dt;ship.y+=ship.vy*dt;wrap(ship);
    if(shoot)fire();
    const bState=beamStatus();
    if(bState==='warning'&&Math.floor(beamClock*3)%3===0&&Math.random()<dt*2)notify('RELAY BEAM // ALIGNMENT');
    if(bState==='active'&&phaseLeft<=0&&respawn<=0&&ship.invuln<=0){
      const dx=ship.x-W/2,dy=ship.y-H/2,dist=Math.hypot(dx,dy),line=Math.abs(dx*Math.sin(beamAngle)-dy*Math.cos(beamAngle));
      if(dist<Math.min(W,H)*.43&&line<10)damageShip();
    }
    for(let i=rocks.length-1;i>=0;i--){const r=rocks[i];r.x+=r.vx*dt;r.y+=r.vy*dt;r.a+=r.spin*dt;wrap(r);
      for(let j=bullets.length-1;j>=0;j--){const b=bullets[j];if(Math.hypot(b.x-r.x,b.y-r.y)<r.r+3){bullets.splice(j,1);hitRock(i);break;}}
      if(rocks[i]&&phaseLeft<=0&&respawn<=0&&ship.invuln<=0&&Math.hypot(ship.x-r.x,ship.y-r.y)<r.r+ship.r*.72)damageShip();
    }
    bullets.forEach(b=>{b.x+=b.vx*dt;b.y+=b.vy*dt;b.life-=dt;wrap(b);});bullets=bullets.filter(b=>b.life>0);
    particles.forEach(p=>{p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=.985;p.vy*=.985;p.life-=dt;});particles=particles.filter(p=>p.life>0);
    if(rocks.length===0){wave++;if(wave>5){showEnd(true);return;}waveNode.textContent='WAVE '+String(wave).padStart(2,'0');notify(wave===2?'RELAY LATTICE ONLINE':'WAVE '+String(wave).padStart(2,'0')+' // INBOUND');spawnWave();}
    meterFill.style.width=(phaseCooldown<=0?'100%':Math.max(0,(1-phaseCooldown/5)*100)+'%');meterLabel.textContent=phaseLeft>0?'PHASE ACTIVE':phaseCooldown<=0?'PHASE READY':'RECHARGING';
  }
  function damageShip(){
    lives--;updateLives();burst(ship.x,ship.y,'#ff4d9d',18,2.7);sound(90,.32,'sawtooth',.05);
    if(lives<=0){showEnd(false);return;}
    ship=newShip();ship.invuln=2;respawn=1.2;notify('HULL HIT // '+lives+' LEFT');
  }

  function drawBackground(t){
    ctx.fillStyle='#050914';ctx.fillRect(0,0,W,H);
    const grad=ctx.createRadialGradient(W*.5,H*.49,20,W*.5,H*.49,Math.max(W,H)*.72);grad.addColorStop(0,'#0b1830');grad.addColorStop(.58,'#07101f');grad.addColorStop(1,'#040813');ctx.fillStyle=grad;ctx.fillRect(0,0,W,H);
    for(let i=0;i<95;i++){const x=((i*197.3+37)%W),y=((i*89.7+13)%H),twinkle=.28+((Math.sin(t*.001+i*7)+1)*.25);ctx.fillStyle=`rgba(157,211,255,${twinkle})`;ctx.fillRect(x,y,i%11===0?1.7:1,i%11===0?1.7:1);}
    ctx.strokeStyle='#19344a22';ctx.lineWidth=1;const step=100;for(let x=0;x<W;x+=step){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}for(let y=0;y<H;y+=step){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}
  }
  function drawBeam(){
    const status=beamStatus();if(status==='idle')return;
    const cx=W/2,cy=H/2,len=Math.max(W,H)*.75,x1=cx-Math.cos(beamAngle)*len,y1=cy-Math.sin(beamAngle)*len,x2=cx+Math.cos(beamAngle)*len,y2=cy+Math.sin(beamAngle)*len;
    ctx.save();ctx.lineCap='round';ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);
    if(status==='warning'){ctx.setLineDash([10,14]);ctx.lineWidth=2;ctx.strokeStyle='#ff4d9d77';ctx.shadowColor='#ff4d9d';ctx.shadowBlur=12;}else{ctx.setLineDash([]);ctx.lineWidth=4;ctx.strokeStyle='#ff4d9d';ctx.shadowColor='#ff287f';ctx.shadowBlur=25;}
    ctx.stroke();ctx.restore();ctx.beginPath();ctx.arc(cx,cy,6,0,TAU);ctx.fillStyle=status==='active'?'#ff4d9d':'#f18cb3';ctx.shadowColor=ctx.fillStyle;ctx.shadowBlur=14;ctx.fill();ctx.shadowBlur=0;
  }
  function drawRock(r){
    ctx.save();ctx.translate(r.x,r.y);ctx.rotate(r.a);ctx.beginPath();
    for(let i=0;i<r.shape.length;i++){const a=i/r.shape.length*TAU,rad=r.r*r.shape[i],x=Math.cos(a)*rad,y=Math.sin(a)*rad;i?ctx.lineTo(x,y):ctx.moveTo(x,y);}ctx.closePath();
    ctx.lineWidth=r.size===3?2:1.5;ctx.strokeStyle=r.size===3?'#ff68aa':'#56eee8';ctx.shadowColor=ctx.strokeStyle;ctx.shadowBlur=r.size===3?15:10;ctx.stroke();ctx.shadowBlur=0;
    ctx.fillStyle=r.size===3?'#4b1f3a55':'#10383e55';ctx.fill();ctx.restore();
  }
  function drawShip(t){
    if(phaseLeft>0&&Math.floor(t/65)%2===0)return;
    if(respawn>0&&Math.floor(t/100)%2===0)return;
    ctx.save();ctx.translate(ship.x,ship.y);ctx.rotate(ship.a);ctx.beginPath();ctx.moveTo(18,0);ctx.lineTo(-12,-11);ctx.lineTo(-7,0);ctx.lineTo(-12,11);ctx.closePath();
    ctx.strokeStyle=phaseLeft>0?'#c5ffff':(ship.invuln>0?'#ffffff': '#51f6f2');ctx.lineWidth=2;ctx.shadowColor=ctx.strokeStyle;ctx.shadowBlur=phaseLeft>0?24:13;ctx.stroke();ctx.fillStyle=phaseLeft>0?'#51f6f233':'#51f6f211';ctx.fill();
    ctx.beginPath();ctx.arc(0,0,3,0,TAU);ctx.fillStyle='#dcffff';ctx.fill();ctx.restore();
    if(phaseLeft>0){ctx.beginPath();ctx.arc(ship.x,ship.y,24+Math.sin(t*.02)*2,0,TAU);ctx.strokeStyle='#51f6f288';ctx.lineWidth=1.5;ctx.shadowColor='#51f6f2';ctx.shadowBlur=16;ctx.stroke();ctx.shadowBlur=0;}
  }
  function draw(t){
    drawBackground(t);drawBeam();
    rocks.forEach(drawRock);
    bullets.forEach(b=>{ctx.beginPath();ctx.arc(b.x,b.y,2.3,0,TAU);ctx.fillStyle='#e2ffff';ctx.shadowColor='#51f6f2';ctx.shadowBlur=13;ctx.fill();ctx.shadowBlur=0;});
    particles.forEach(p=>{ctx.globalAlpha=Math.max(0,p.life/p.max);ctx.fillStyle=p.color;ctx.shadowColor=p.color;ctx.shadowBlur=9;ctx.fillRect(p.x,p.y,p.r,p.r);});ctx.globalAlpha=1;ctx.shadowBlur=0;
    if(ship&&state==='playing')drawShip(t);
    if(beamStatus()==='active'){ctx.fillStyle='#ff4d9d';ctx.font='9px "DM Mono", monospace';ctx.textAlign='center';ctx.fillText('RELAY LATTICE LIVE',W/2,H-47);}
  }
  function loop(now){const dt=Math.min(.033,(now-last)/1000||0);last=now;update(dt);draw(now);if(toastClock>0){toastClock-=dt;if(toastClock<=0)toast.classList.remove('show');}requestAnimationFrame(loop);}
  showTitle();requestAnimationFrame(loop);
})();
