(() => {
  'use strict';
  const canvas = document.querySelector('#game');
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
  const mapCanvas = document.querySelector('#minimap');
  const mapCtx = mapCanvas.getContext('2d');
  const W = 3840, H = 3000, ROAD_X = 100, ROAD_Y = 100, STEP_X = 420, STEP_Y = 390, ROAD = 96;
  const $ = (s) => document.querySelector(s);
  const ui = { intro: $('#intro'), pause: $('#pauseOverlay'), win: $('#winOverlay'), missionTitle: $('#missionTitle'), missionCopy: $('#missionCopy'), missionState: $('#missionState'), fill: $('#progressFill'), progress: $('#progressLabel'), speed: $('#speed'), speedFill: $('#speedFill'), credits: $('#credits'), toast: $('#toast'), map: $('#minimapCard'), sound: $('#soundBtn') };
  let vw = innerWidth, vh = innerHeight, dpr = 1, running = false, paused = false, won = false, mapShown = true;
  let camera = { x: 900, y: 880 }, toastTimer = 0, last = performance.now(), credits = 8650, audio = null, soundOn = false;
  const keys = new Set(), held = new Set();
  const player = { x: 940, y: 880, angle: 0, speed: 0, steer: 0, bump: 0, color: '#bdf185' };
  const fragments = [
    { x: 1360, y: 490, got: false }, { x: 2200, y: 1270, got: false },
    { x: 3040, y: 2050, got: false }, { x: 940, y: 2440, got: false }
  ];
  const safehouse = { x: 3460, y: 2650 };
  const rand = (seed) => { let n = seed >>> 0; return () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 4294967296; }; };
  const rng = rand(841129);
  const blocks = [];
  for (let row = 0; row < 7; row++) for (let col = 0; col < 8; col++) {
    const left = ROAD_X + col * STEP_X + 68, top = ROAD_Y + row * STEP_Y + 67;
    const bw = STEP_X - 137, bh = STEP_Y - 136;
    const park = rng() < .18 || ((row === 0 && col === 0) || (row === 5 && col === 6));
    const buildings = [];
    if (!park) {
      const count = 2 + Math.floor(rng() * 3);
      for (let n = 0; n < count; n++) {
        const cols = count > 2 ? 2 : 1, rows = Math.ceil(count / cols);
        const cellW = (bw - 24) / cols, cellH = (bh - 24) / rows;
        const cx = n % cols, cy = Math.floor(n / cols);
        const marginX = 8 + rng() * 12, marginY = 8 + rng() * 12;
        buildings.push({ x: left + 12 + cx * cellW + marginX, y: top + 12 + cy * cellH + marginY,
          w: cellW - marginX * 2, h: cellH - marginY * 2, hue: Math.floor(rng() * 22), height: 12 + Math.floor(rng() * 20), style: rng() });
      }
    }
    blocks.push({ left, top, bw, bh, park, seed: rng(), buildings });
  }
  const traffic = Array.from({ length: 17 }, (_, i) => {
    const horizontal = rng() > .43;
    const roadIndex = Math.floor(rng() * (horizontal ? 7 : 8));
    return { horizontal, road: horizontal ? ROAD_Y + roadIndex * STEP_Y : ROAD_X + roadIndex * STEP_X,
      pos: 180 + rng() * (horizontal ? W - 360 : H - 360), dir: rng() > .5 ? 1 : -1,
      speed: 82 + rng() * 78, color: ['#e0a880', '#7ebfc4', '#b48dcc', '#d2d7b0', '#8ca6c8'][i % 5], phase: rng() * 6.28 };
  });
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function resize() {
    vw = innerWidth; vh = innerHeight; dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  addEventListener('resize', resize); resize();
  function notify(message) { ui.toast.textContent = message; ui.toast.classList.add('show'); toastTimer = 2.6; }
  function toggleMap() { mapShown = !mapShown; ui.map.classList.toggle('map-hidden', !mapShown); $('#mapBtn').classList.toggle('active', !mapShown); }
  function audioStart() {
    if (!audio) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audio = new AC();
      const master = audio.createGain(); master.gain.value = soundOn ? .035 : 0; master.connect(audio.destination);
      const osc = audio.createOscillator(), filter = audio.createBiquadFilter();
      osc.type = 'triangle'; osc.frequency.value = 48; filter.type = 'lowpass'; filter.frequency.value = 110;
      osc.connect(filter); filter.connect(master); osc.start(); audio.master = master; audio.osc = osc;
    }
    if (audio.state === 'suspended') audio.resume();
  }
  function toggleSound() {
    soundOn = !soundOn; ui.sound.classList.toggle('active', soundOn); ui.sound.textContent = soundOn ? '♫' : '♪';
    audioStart(); if (audio) audio.master.gain.setTargetAtTime(soundOn ? .035 : 0, audio.currentTime, .14);
    if (soundOn) notify('NIGHT DRIVE RADIO · LOW FREQUENCY');
  }
  function startGame() {
    if (won) resetGame();
    running = true; paused = false; ui.intro.classList.add('hidden'); ui.pause.classList.add('hidden'); ui.win.classList.add('hidden');
    audioStart(); $('#pauseBtn').classList.remove('active'); last = performance.now();
  }
  function resetGame() {
    for (const f of fragments) f.got = false;
    Object.assign(player, { x: 940, y: 880, angle: 0, speed: 0, steer: 0 });
    camera.x = player.x; camera.y = player.y; credits = 8650; won = false;
    ui.credits.textContent = '8,650'; ui.missionTitle.textContent = 'Ghost in the grid';
    ui.missionCopy.innerHTML = 'Track down the signal fragments.<br>Someone really doesn\'t want them found.';
    ui.missionState.textContent = 'ACTIVE'; ui.win.classList.add('hidden'); updateProgress();
  }
  function togglePause(force) {
    if (!running || won) return;
    paused = typeof force === 'boolean' ? force : !paused;
    ui.pause.classList.toggle('hidden', !paused); $('#pauseBtn').classList.toggle('active', paused);
    if (!paused) last = performance.now();
  }
  $('#startBtn').addEventListener('click', startGame);
  $('#resumeBtn').addEventListener('click', () => togglePause(false));
  $('#againBtn').addEventListener('click', startGame);
  $('#pauseBtn').addEventListener('click', () => togglePause());
  $('#mapBtn').addEventListener('click', toggleMap); ui.sound.addEventListener('click', toggleSound);
  addEventListener('keydown', (e) => {
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault();
    keys.add(e.key.toLowerCase());
    if (e.repeat) return;
    if (e.key.toLowerCase() === 'm') toggleMap();
    if (e.key === 'Escape' || e.key.toLowerCase() === 'p') togglePause();
    if (e.key === 'Enter' && !running) startGame();
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  document.querySelectorAll('[data-control]').forEach((button) => {
    const control = button.dataset.control;
    const down = (e) => { e.preventDefault(); held.add(control); button.classList.add('active'); button.setPointerCapture?.(e.pointerId); };
    const up = (e) => { e.preventDefault(); held.delete(control); button.classList.remove('active'); };
    button.addEventListener('pointerdown', down); button.addEventListener('pointerup', up);
    button.addEventListener('pointercancel', up); button.addEventListener('lostpointercapture', up);
  });
  function updateProgress() {
    const got = fragments.filter(f => f.got).length;
    ui.fill.style.width = `${got / fragments.length * 100}%`; ui.progress.textContent = `0${got} / 04`;
    if (got < 4) {
      ui.missionTitle.textContent = got ? 'Stay on the signal' : 'Ghost in the grid';
      ui.missionCopy.innerHTML = got === 3 ? 'One last fragment. It is almost within reach.' : 'Track down the signal fragments.<br>Someone really doesn\'t want them found.';
    } else {
      ui.missionTitle.textContent = 'The final handoff'; ui.missionCopy.innerHTML = 'All fragments recovered.<br>Meet your contact at the safehouse.';
      ui.missionState.textContent = 'HANDOFF';
    }
  }
  function nearestRoad(v, base, step, count) { return clamp(Math.round((v - base) / step), 0, count - 1) * step + base; }
  function drawBlocks(view) {
    for (const block of blocks) {
      if (block.left + block.bw < view.l || block.left > view.r || block.top + block.bh < view.t || block.top > view.b) continue;
      if (block.park) {
        ctx.fillStyle = '#1c3530'; ctx.fillRect(block.left, block.top, block.bw, block.bh);
        ctx.strokeStyle = '#315044'; ctx.lineWidth = 2; ctx.strokeRect(block.left + 5, block.top + 5, block.bw - 10, block.bh - 10);
        ctx.strokeStyle = '#49604f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(block.left + 14, block.top + block.bh / 2); ctx.lineTo(block.left + block.bw - 14, block.top + block.bh / 2); ctx.moveTo(block.left + block.bw / 2, block.top + 14); ctx.lineTo(block.left + block.bw / 2, block.top + block.bh - 14); ctx.stroke();
        for (let i = 0; i < 13; i++) {
          const tx = block.left + 22 + ((i * 47 + block.seed * 30) % (block.bw - 44));
          const ty = block.top + 22 + ((i * 63 + block.seed * 50) % (block.bh - 44));
          ctx.fillStyle = '#28473b'; ctx.beginPath(); ctx.arc(tx, ty, 7 + (i % 3), 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = i % 4 === 0 ? '#b5c77a' : '#50755a'; ctx.beginPath(); ctx.arc(tx - 1, ty - 1, 3.2, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = 'rgba(190,235,194,.045)'; ctx.fillRect(block.left + 20, block.top + block.bh / 2 - 1, block.bw - 40, 2);
        continue;
      }
      ctx.fillStyle = '#172423'; ctx.fillRect(block.left, block.top, block.bw, block.bh);
      for (const b of block.buildings) {
        const shade = Math.floor(b.hue * .35);
        ctx.fillStyle = 'rgba(0,0,0,.32)'; ctx.fillRect(b.x + 7, b.y + 9, b.w, b.h);
        ctx.fillStyle = `hsl(${166 + shade}, 13%, ${15 + b.height * .18}%)`; ctx.fillRect(b.x, b.y, b.w, b.h);
        ctx.fillStyle = `hsl(${168 + shade}, 13%, ${20 + b.height * .18}%)`; ctx.fillRect(b.x + 4, b.y + 4, b.w - 8, b.h - 8);
        ctx.strokeStyle = 'rgba(169,203,177,.11)'; ctx.lineWidth = 1; ctx.strokeRect(b.x + 8, b.y + 8, b.w - 16, b.h - 16);
        if (b.style > .45) {
          ctx.fillStyle = 'rgba(188,226,180,.14)';
          for (let wx = b.x + 13; wx < b.x + b.w - 10; wx += 18) {
            ctx.fillRect(wx, b.y + 8, 4, 2); ctx.fillRect(wx, b.y + b.h - 10, 4, 2);
          }
        }
        ctx.fillStyle = b.style > .83 ? 'rgba(112,215,181,.25)' : 'rgba(223,185,118,.2)';
        if (b.style > .83) ctx.fillRect(b.x + b.w * .24, b.y + b.h * .25, b.w * .5, 2);
        else ctx.fillRect(b.x + b.w * .48, b.y + b.h * .46, 3, 3);
      }
    }
  }
  function drawRoads(view) {
    ctx.fillStyle = '#10201f'; ctx.fillRect(0, 0, W, H);
    // The old waterfront sits just beyond the last run of streets.
    const shore = 2805;
    if (view.b > shore) {
      const water = ctx.createLinearGradient(0, shore, 0, H); water.addColorStop(0, '#183b3b'); water.addColorStop(1, '#102c34');
      ctx.fillStyle = water; ctx.fillRect(0, shore, W, H - shore);
      ctx.fillStyle = '#28443c'; ctx.fillRect(0, shore - 21, W, 21);
      ctx.fillStyle = '#9bceae'; ctx.globalAlpha = .23; ctx.fillRect(0, shore - 2, W, 2); ctx.globalAlpha = 1;
      for (let i = 0; i < 24; i++) {
        const wx = ((i * 197 + 34) % W), wy = shore + 30 + ((i * 71) % 145);
        ctx.fillStyle = 'rgba(150,221,208,.12)'; ctx.fillRect(wx, wy, 48 + (i % 5) * 11, 1);
      }
    }
    drawBlocks(view);
    // Sidewalk edges and broad asphalt ribbons.
    ctx.fillStyle = '#263532';
    for (let i = 0; i < 8; i++) { const x = ROAD_X + i * STEP_X; if (x + 54 >= view.l && x - 54 <= view.r) ctx.fillRect(x - 54, 0, 108, Math.min(H, shore)); }
    for (let i = 0; i < 7; i++) { const y = ROAD_Y + i * STEP_Y; if (y + 54 >= view.t && y - 54 <= view.b) ctx.fillRect(0, y - 54, W, 108); }
    ctx.fillStyle = '#1c2928';
    for (let i = 0; i < 8; i++) { const x = ROAD_X + i * STEP_X; if (x + 48 >= view.l && x - 48 <= view.r) ctx.fillRect(x - 48, 0, 96, Math.min(H, shore)); }
    for (let i = 0; i < 7; i++) { const y = ROAD_Y + i * STEP_Y; if (y + 48 >= view.t && y - 48 <= view.b) ctx.fillRect(0, y - 48, W, 96); }
    // Broken lane paint is drawn in long strokes to keep the frame cheap.
    ctx.strokeStyle = 'rgba(186,194,163,.38)'; ctx.lineWidth = 1.4; ctx.setLineDash([17, 18]);
    for (let i = 0; i < 8; i++) {
      const x = ROAD_X + i * STEP_X;
      for (const off of [-20, 20]) { ctx.beginPath(); ctx.moveTo(x + off, Math.max(0, view.t)); ctx.lineTo(x + off, Math.min(shore, view.b)); ctx.stroke(); }
    }
    for (let i = 0; i < 7; i++) {
      const y = ROAD_Y + i * STEP_Y;
      for (const off of [-20, 20]) { ctx.beginPath(); ctx.moveTo(Math.max(0, view.l), y + off); ctx.lineTo(Math.min(W, view.r), y + off); ctx.stroke(); }
    }
    ctx.setLineDash([]);
    // Crosswalks, lamp pools and tiny intersection medians add scale without busy geometry.
    for (let row = 0; row < 7; row++) for (let col = 0; col < 8; col++) {
      const x = ROAD_X + col * STEP_X, y = ROAD_Y + row * STEP_Y;
      if (x < view.l - 100 || x > view.r + 100 || y < view.t - 100 || y > view.b + 100) continue;
      ctx.fillStyle = 'rgba(198,216,185,.24)';
      for (let n = -2; n <= 2; n++) { ctx.fillRect(x - 45, y + n * 7, 10, 2); ctx.fillRect(x + 35, y + n * 7, 10, 2); }
      const glow = ctx.createRadialGradient(x + 52, y - 52, 1, x + 52, y - 52, 62);
      glow.addColorStop(0, 'rgba(226,189,121,.10)'); glow.addColorStop(1, 'rgba(226,189,121,0)');
      ctx.fillStyle = glow; ctx.fillRect(x - 10, y - 114, 124, 124);
    }
    // Waterfront boulevard's soft light band.
    ctx.fillStyle = 'rgba(156,241,207,.07)'; ctx.fillRect(0, 2428, W, 2);
  }
  function drawSignal(f, time) {
    if (f.got) return;
    const pulse = .75 + Math.sin(time * 3.1 + f.x) * .12;
    const halo = ctx.createRadialGradient(f.x, f.y, 3, f.x, f.y, 35);
    halo.addColorStop(0, 'rgba(91,246,216,.34)'); halo.addColorStop(1, 'rgba(91,246,216,0)');
    ctx.fillStyle = halo; ctx.fillRect(f.x - 36, f.y - 36, 72, 72);
    ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(time * .65);
    ctx.strokeStyle = '#71f4d0'; ctx.lineWidth = 1.5; ctx.globalAlpha = pulse;
    ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(11, -6); ctx.lineTo(11, 7); ctx.lineTo(0, 14); ctx.lineTo(-11, 7); ctx.lineTo(-11, -6); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#baffd9'; ctx.shadowColor = '#5bf6d8'; ctx.shadowBlur = 14; ctx.fillRect(-3, -3, 6, 6); ctx.restore();
    ctx.fillStyle = 'rgba(192,255,224,.8)'; ctx.font = '8px DM Mono, monospace'; ctx.textAlign = 'center'; ctx.fillText('SIGNAL', f.x, f.y + 27);
  }
  function drawCar(car, isPlayer, time) {
    ctx.save(); ctx.translate(car.x, car.y); ctx.rotate(car.angle);
    // Ground shadow, warm exhaust glow, and a crisp custom silhouette.
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.beginPath(); ctx.ellipse(-1, 5, 23, 12, 0, 0, Math.PI * 2); ctx.fill();
    if (isPlayer) {
      const beam = ctx.createLinearGradient(13, 0, 210, 0); beam.addColorStop(0, 'rgba(195,246,193,.16)'); beam.addColorStop(1, 'rgba(195,246,193,0)');
      ctx.fillStyle = beam; ctx.beginPath(); ctx.moveTo(15, -6); ctx.lineTo(208, -60); ctx.lineTo(208, 60); ctx.lineTo(15, 6); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#090e0f';
    for (const x of [-13, 11]) for (const y of [-10, 7]) { ctx.beginPath(); ctx.roundRect(x, y, 9, 4, 1.5); ctx.fill(); }
    const body = ctx.createLinearGradient(0, -11, 0, 11); body.addColorStop(0, isPlayer ? '#d9ffac' : car.color); body.addColorStop(.52, isPlayer ? '#a7dc7b' : car.color); body.addColorStop(1, isPlayer ? '#78a65f' : car.color);
    ctx.fillStyle = body; ctx.beginPath(); ctx.moveTo(19, 0); ctx.lineTo(13, -8); ctx.quadraticCurveTo(8, -11, -9, -10); ctx.lineTo(-16, -7); ctx.lineTo(-18, -4); ctx.lineTo(-18, 4); ctx.lineTo(-15, 8); ctx.lineTo(12, 8); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(236,255,227,.56)'; ctx.lineWidth = .7; ctx.stroke();
    ctx.fillStyle = 'rgba(28,55,54,.96)'; ctx.beginPath(); ctx.moveTo(9, -6.5); ctx.lineTo(4, -7.5); ctx.lineTo(-8, -7); ctx.lineTo(-11, -4); ctx.lineTo(8, -4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(23,43,43,.96)'; ctx.beginPath(); ctx.moveTo(9, 6.5); ctx.lineTo(4, 7.5); ctx.lineTo(-8, 7); ctx.lineTo(-11, 4); ctx.lineTo(8, 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = isPlayer ? '#edffca' : '#ffe7b5'; ctx.shadowColor = isPlayer ? '#d4ffc0' : '#ffba7d'; ctx.shadowBlur = 7;
    ctx.fillRect(15, -6.5, 3, 3); ctx.fillRect(15, 3.5, 3, 3); ctx.shadowBlur = 0;
    ctx.fillStyle = '#fb6563'; ctx.fillRect(-17, -6, 2, 3); ctx.fillRect(-17, 3, 2, 3);
    if (isPlayer) { ctx.strokeStyle = 'rgba(34,61,42,.48)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-2, -7); ctx.lineTo(3, 0); ctx.lineTo(-2, 7); ctx.stroke(); }
    ctx.restore();
  }
  function drawRoute(target, time) {
    if (!target) return;
    ctx.save(); ctx.setLineDash([5, 10]); ctx.lineDashOffset = -time * 11;
    ctx.strokeStyle = 'rgba(105,239,209,.56)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(player.x, player.y); ctx.lineTo(target.x, target.y); ctx.stroke(); ctx.setLineDash([]);
    const pulse = 7 + Math.sin(time * 4) * 1.6;
    ctx.strokeStyle = 'rgba(113,244,208,.88)'; ctx.beginPath(); ctx.arc(target.x, target.y, pulse, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  function drawMinimap(target) {
    const w = mapCanvas.width, h = mapCanvas.height; mapCtx.clearRect(0, 0, w, h);
    mapCtx.fillStyle = '#132421'; mapCtx.fillRect(0, 0, w, h);
    for (const b of blocks) {
      mapCtx.fillStyle = b.park ? '#244335' : '#1a2c2a';
      mapCtx.fillRect(b.left / W * w, b.top / H * h, b.bw / W * w, b.bh / H * h);
    }
    mapCtx.fillStyle = '#34423d';
    for (let i = 0; i < 8; i++) mapCtx.fillRect((ROAD_X + i * STEP_X - 44) / W * w, 0, 88 / W * w, h * .94);
    for (let i = 0; i < 7; i++) mapCtx.fillRect(0, (ROAD_Y + i * STEP_Y - 44) / H * h, w, 88 / H * h);
    mapCtx.fillStyle = '#20434a'; mapCtx.fillRect(0, H * .94, w, h * .06);
    if (target) { mapCtx.fillStyle = '#63f1d2'; mapCtx.beginPath(); mapCtx.arc(target.x / W * w, target.y / H * h, 3.5, 0, Math.PI * 2); mapCtx.fill(); }
    mapCtx.save(); mapCtx.translate(player.x / W * w, player.y / H * h); mapCtx.rotate(player.angle);
    mapCtx.fillStyle = '#e0ffad'; mapCtx.shadowColor = '#e0ffad'; mapCtx.shadowBlur = 8; mapCtx.beginPath(); mapCtx.moveTo(6, 0); mapCtx.lineTo(-4, -3.2); mapCtx.lineTo(-4, 3.2); mapCtx.closePath(); mapCtx.fill(); mapCtx.restore();
  }
  function update(dt, time) {
    const left = keys.has('a') || keys.has('arrowleft') || held.has('left');
    const right = keys.has('d') || keys.has('arrowright') || held.has('right');
    const forward = keys.has('w') || keys.has('arrowup') || held.has('accelerate');
    const reverse = keys.has('s') || keys.has('arrowdown') || held.has('brake');
    const handbrake = keys.has(' ') || reverse;
    const steer = (right ? 1 : 0) - (left ? 1 : 0);
    const maxSpeed = 405;
    if (forward) player.speed += 450 * dt;
    if (reverse && player.speed > 0) player.speed -= 730 * dt;
    else if (reverse) player.speed -= 260 * dt;
    if (!forward && !reverse) player.speed *= Math.exp(-.68 * dt);
    if (handbrake && !reverse) player.speed *= Math.exp(-2.2 * dt);
    player.speed = clamp(player.speed, -130, maxSpeed);
    const speedFactor = clamp(Math.abs(player.speed) / maxSpeed, .16, 1);
    player.angle += steer * 2.45 * speedFactor * (player.speed < -2 ? -1 : 1) * dt;
    player.steer += (steer - player.steer) * Math.min(1, dt * 9);
    const oldX = player.x, oldY = player.y;
    player.x += Math.cos(player.angle) * player.speed * dt;
    player.y += Math.sin(player.angle) * player.speed * dt;
    const nearX = nearestRoad(player.x, ROAD_X, STEP_X, 8), nearY = nearestRoad(player.y, ROAD_Y, STEP_Y, 7);
    const onStreet = Math.abs(player.x - nearX) < 57 || Math.abs(player.y - nearY) < 57;
    if (!onStreet || player.x < 8 || player.x > W - 8 || player.y < 8 || player.y > H - 8) {
      player.x = oldX; player.y = oldY; player.speed *= -.18; player.bump = .18;
    }
    player.bump = Math.max(0, player.bump - dt);
    for (const car of traffic) {
      car.pos += car.dir * car.speed * dt;
      car.pos = ((car.pos + 100) % (car.horizontal ? W : H) + (car.horizontal ? W : H)) % (car.horizontal ? W : H) - 100;
    }
    for (const fragment of fragments) {
      if (!fragment.got && Math.hypot(player.x - fragment.x, player.y - fragment.y) < 44) {
        fragment.got = true; credits += 300; ui.credits.textContent = credits.toLocaleString('en-US');
        const count = fragments.filter(f => f.got).length; notify(`SIGNAL ${String(count).padStart(2, '0')} / 04 · FRAGMENT RECOVERED`); updateProgress();
      }
    }
    const allFound = fragments.every(f => f.got);
    if (allFound && Math.hypot(player.x - safehouse.x, player.y - safehouse.y) < 56) {
      won = true; running = false; credits += 1200; ui.credits.textContent = credits.toLocaleString('en-US');
      ui.win.classList.remove('hidden'); ui.missionState.textContent = 'COMPLETE';
    }
    camera.x += (player.x - camera.x) * Math.min(1, dt * 5.2);
    camera.y += (player.y - camera.y) * Math.min(1, dt * 5.2);
    const kmh = Math.round(Math.abs(player.speed) * .38);
    ui.speed.textContent = String(kmh).padStart(3, '0'); ui.speedFill.style.width = `${clamp(kmh / 154 * 100, 0, 100)}%`;
    if (audio && soundOn) audio.osc.frequency.setTargetAtTime(42 + kmh * .52, audio.currentTime, .1);
    const minute = Math.floor(time / 60) % 60;
    $('#district').textContent = `SOUTH BEACH · 01:${String((24 + minute) % 60).padStart(2, '0')} AM`;
  }
  function render(time) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#10201f'; ctx.fillRect(0, 0, vw, vh);
    const cx = clamp(camera.x, vw * .43, W - vw * .43), cy = clamp(camera.y, vh * .43, H - vh * .43);
    const view = { l: cx - vw / 2 - 20, r: cx + vw / 2 + 20, t: cy - vh / 2 - 20, b: cy + vh / 2 + 20 };
    ctx.save(); ctx.translate(vw / 2 - cx, vh / 2 - cy);
    drawRoads(view);
    const target = fragments.find(f => !f.got) || (fragments.every(f => f.got) ? safehouse : null);
    if (target) {
      const rx = nearestRoad(player.x, ROAD_X, STEP_X, 8), ry = nearestRoad(player.y, ROAD_Y, STEP_Y, 7);
      const tx = nearestRoad(target.x, ROAD_X, STEP_X, 8), ty = nearestRoad(target.y, ROAD_Y, STEP_Y, 7);
      ctx.save(); ctx.setLineDash([5, 10]); ctx.lineDashOffset = -time * 11; ctx.strokeStyle = 'rgba(105,239,209,.42)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(player.x, player.y); ctx.lineTo(rx, ry); ctx.lineTo(tx, ry); ctx.lineTo(tx, ty); ctx.lineTo(target.x, target.y); ctx.stroke(); ctx.setLineDash([]); ctx.restore();
    }
    for (const f of fragments) drawSignal(f, time);
    if (fragments.every(f => f.got)) {
      ctx.strokeStyle = 'rgba(212,255,177,.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(safehouse.x, safehouse.y, 15 + Math.sin(time * 4) * 2, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#e3ffb6'; ctx.font = '8px DM Mono, monospace'; ctx.textAlign = 'center'; ctx.fillText('SAFEHOUSE', safehouse.x, safehouse.y + 28);
    }
    for (const car of traffic) {
      const x = car.horizontal ? car.pos : car.road + (car.dir > 0 ? 23 : -23);
      const y = car.horizontal ? car.road + (car.dir > 0 ? -23 : 23) : car.pos;
      if (x < view.l - 30 || x > view.r + 30 || y < view.t - 30 || y > view.b + 30) continue;
      drawCar({ x, y, angle: car.horizontal ? (car.dir > 0 ? 0 : Math.PI) : (car.dir > 0 ? Math.PI / 2 : -Math.PI / 2), color: car.color }, false, time);
    }
    drawCar(player, true, time);
    ctx.restore();
    drawMinimap(target);
  }
  function frame(now) {
    const dt = Math.min(.035, Math.max(0, (now - last) / 1000)); last = now;
    if (running && !paused) update(dt, now / 1000);
    render(now / 1000);
    if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) ui.toast.classList.remove('show'); }
    requestAnimationFrame(frame);
  }
  drawMinimap(fragments[0]); requestAnimationFrame(frame);
})();
