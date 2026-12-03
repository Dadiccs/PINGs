// =====================================================
//  PINGs · DMT Var — sito specimen
//  apertura: "DMT" che ruota (solo CSS)
//  caratteri: effetto ola dove passa la pallina
//  testo libero + slider SIZE / ROTA / wght (stile Lineto) + sensori
//  in fondo: partita a 1 punto sulla matrice LED -> download del font
// =====================================================

// --- Da regolare ---
const N = 32;                 // matrice 32×32
const MEZZA = 3.4;            // metà altezza racchetta, in celle
const PUNTI_VITTORIA = 1;
const VEL_INIZIO = 24;        // velocità pallina, celle al secondo
const VEL_MAX = 36;
const COLPI_SICURI_BLU = 3;   // i primi N tiri il blu li prende sempre, così lo scambio dura un po'
const PALLA = 2;              // la pallina è PALLA×PALLA pallini (2×2 = 4)
// CPU blu: parte discreta e peggiora a ogni scambio, così si vince senza frustrazione
const CPU_VEL = 12;           // velocità iniziale della racchetta blu (celle/s)
const CPU_VEL_MIN = 5;        // velocità minima dopo molti scambi
const CPU_CALO = 0.7;         // velocità persa a ogni scambio
const CPU_ERRORE = 6;         // errore di mira iniziale, in celle
const CPU_ERRORE_PIU = 1.5;   // errore aggiunto a ogni scambio

const CARATTERI = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!?.,:;'\"-–()[]/&@#%*_";
const AMMESSI = new Set(Array.from(CARATTERI));

const LED_RAGGIO = 0.38;      // raggio dei pallini della matrice rispetto al passo

// --- Cap height misurato dal font (serve per posizionare il testo) ---
let capRatio = 0.71;
if (document.fonts) {
  document.fonts.load('1000px DMT', 'H').then(() => {
    const c = document.createElement('canvas').getContext('2d');
    c.font = '1000px DMT';
    const a = c.measureText('H').actualBoundingBoxAscent;
    if (a > 0) capRatio = a / 1000;
    ridimensionaCaratteri();
  }).catch(() => { });
}

// =====================================================
//  1 · PARTITA
// =====================================================
const sezPartita = document.getElementById('partita');
const quadrato = document.getElementById('quadrato-led');
const canvasPartita = document.getElementById('led-partita');
const paddleRosso = document.getElementById('paddle-rosso');
const paddleBlu = document.getElementById('paddle-blu');
const statoEl = document.getElementById('stato-partita');
const pallinaXEl = document.getElementById('pallina-x');
const pallinaYEl = document.getElementById('pallina-y');

const m = { bx: 16, by: 16, vx: 0, vy: 0, p1: 16, p2: 16, err: 0, s1: 0, s2: 0, pausa: 0, scambi: 0, colpiBlu: 0 };
// bravura attuale della CPU: peggiora con gli scambi e quando è in vantaggio
const cpuVel = () => Math.max(CPU_VEL_MIN, CPU_VEL - m.scambi * CPU_CALO - m.s2 * 2);
const cpuErr = () => CPU_ERRORE + m.scambi * CPU_ERRORE_PIU + m.s2 * 4;
let vinto = false;

function servi(dir) {
  const a = (Math.random() - 0.5) * 0.9;
  m.bx = N / 2; m.by = N / 2;
  m.vx = dir * VEL_INIZIO * Math.cos(a);
  m.vy = VEL_INIZIO * Math.sin(a);
  m.err = (Math.random() - 0.5) * cpuErr();
  m.colpiBlu = 0;
  m.pausa = performance.now() + 900;
}

// La racchetta rossa segue il mouse (o il dito) sull'altezza del quadrato
function muoviRosso(clientY) {
  const r = quadrato.getBoundingClientRect();
  m.p1 = Math.max(MEZZA, Math.min(N - MEZZA, (clientY - r.top) / r.height * N));
}
sezPartita.addEventListener('mousemove', (e) => muoviRosso(e.clientY));
sezPartita.addEventListener('touchmove', (e) => muoviRosso(e.touches[0].clientY), { passive: true });
// Da tastiera: frecce su/giù quando la partita è visibile
window.addEventListener('keydown', (e) => {
  if (vinto || !iniziata || !vede('partita') || document.activeElement !== document.body) return;
  if (e.key === 'ArrowUp') { m.p1 = Math.max(MEZZA, m.p1 - 2); e.preventDefault(); }
  if (e.key === 'ArrowDown') { m.p1 = Math.min(N - MEZZA, m.p1 + 2); e.preventDefault(); }
});

function aggiornaPunti() {
  document.querySelectorAll('.punti').forEach((box) => {
    const n = box.dataset.pl === '0' ? m.s1 : m.s2;
    box.querySelectorAll('.punto').forEach((p, i) => p.classList.toggle('pieno', i < n));
  });
}

// Feedback del punto: la matrice lampeggia nel colore di chi ha segnato,
// la sua racchetta e il nuovo pallino pulsano
let lampo = null;   // { colore, t0 }
const LAMPO_MS = 900;
function segnaPunto(chi) {
  lampo = { colore: chi === 1 ? '#ff1618' : '#2317ff', t0: performance.now() };
  const pad = chi === 1 ? paddleRosso : paddleBlu;
  pad.classList.remove('segna'); void pad.offsetWidth; pad.classList.add('segna');
  const n = chi === 1 ? m.s1 : m.s2;
  const nuovo = document.querySelectorAll(`.punti[data-pl="${chi - 1}"] .punto`)[n - 1];
  if (nuovo) { nuovo.classList.remove('nuovo'); void nuovo.offsetWidth; nuovo.classList.add('nuovo'); }
}

function punto(chi) {
  if (chi === 1) m.s1++; else m.s2++;
  aggiornaPunti();
  segnaPunto(chi);
  statoEl.textContent = chi === 1 ? 'punto rosso!' : 'punto blu';
  if (m.s1 >= PUNTI_VITTORIA) { m.pausa = Infinity; setTimeout(vittoria, LAMPO_MS); return; }
  if (m.s2 >= PUNTI_VITTORIA) {
    statoEl.textContent = 'BLUE WIN · riprova';
    m.s1 = 0; m.s2 = 0; m.scambi += 4;   // dopo una sconfitta la CPU resta più scarsa
    setTimeout(aggiornaPunti, 1500);
    servi(1); m.pausa += 1800;
    return;
  }
  setTimeout(() => { if (!vinto) statoEl.textContent = 'il primo punto vince'; }, 1400);
  servi(chi === 1 ? 1 : -1);
  m.pausa += 300;
}

// --- Vittoria: compare il tasto per scaricare il font ---
const scaricaBtn = document.getElementById('scarica');
function vittoria() {
  vinto = true;
  statoEl.textContent = 'RED WIN · ora puoi scaricare il font';
  scaricaBtn.classList.add('visibile');
  scaricaBtn.focus({ preventScroll: true });
}

// --- Inizio partita: si parte con un clic (o Invio / spazio), così prima si legge l'introduzione ---
let iniziata = false;
function inizia() {
  if (iniziata || vinto) return;
  iniziata = true;
  sezPartita.classList.add('iniziata');
  statoEl.textContent = 'il primo punto vince';
  servi(Math.random() < 0.5 ? 1 : -1);
}
sezPartita.addEventListener('click', (e) => { if (e.target !== scaricaBtn) inizia(); });
window.addEventListener('keydown', (e) => {
  if (!iniziata && vede('partita') && (e.key === 'Enter' || e.key === ' ') && document.activeElement === document.body) { e.preventDefault(); inizia(); }
});

let tPrec = performance.now();
function aggiornaPartita(t) {
  const dt = Math.min(0.05, (t - tPrec) / 1000);
  tPrec = t;
  if (vinto || !iniziata || t < m.pausa) return;

  m.bx += m.vx * dt; m.by += m.vy * dt;
  const rb = PALLA / 2;   // raggio della pallina in celle
  if (m.by < rb) { m.by = rb; m.vy = Math.abs(m.vy); }
  if (m.by > N - rb) { m.by = N - rb; m.vy = -Math.abs(m.vy); }

  // CPU blu: reagisce solo nella sua metà campo, lenta e con un errore di mira
  const sicuro = m.colpiBlu < COLPI_SICURI_BLU;
  const target = (m.vx > 0 && (sicuro || m.bx > N * 0.45)) ? m.by + (sicuro ? 0 : m.err) : N / 2;
  const passo = (sicuro ? 60 : cpuVel()) * dt;
  m.p2 += Math.max(-passo, Math.min(passo, target - m.p2));
  m.p2 = Math.max(MEZZA, Math.min(N - MEZZA, m.p2));

  const rimbalzo = (p, dir) => {
    const sp = Math.min(VEL_MAX, Math.hypot(m.vx, m.vy) * 1.05);
    const a = (m.by - p) / MEZZA * 0.8;          // dove colpisce la racchetta = angolo di uscita
    m.vx = dir * sp * Math.cos(a);
    m.vy = sp * Math.sin(a);
    m.err = (Math.random() - 0.5) * cpuErr();
  };
  if (m.bx < rb && m.vx < 0) {
    if (Math.abs(m.by - m.p1) <= MEZZA + rb) { m.bx = rb; m.scambi++; rimbalzo(m.p1, 1); } else punto(2);
  } else if (m.bx > N - rb && m.vx > 0) {
    if (sicuro || Math.abs(m.by - m.p2) <= MEZZA + rb) { m.bx = N - rb; m.colpiBlu++; rimbalzo(m.p2, -1); } else punto(1);
  }
}

// Matrice 32×32: la pallina è un blocco PALLA×PALLA di pallini accesi
function disegnaPartita(t) {
  const S = canvasPartita.clientWidth;
  if (!S) return;
  const dpr = window.devicePixelRatio || 1, px = Math.round(S * dpr);
  if (canvasPartita.width !== px) { canvasPartita.width = px; canvasPartita.height = px; }
  const ctx = canvasPartita.getContext('2d');
  const passo = px / N, r = passo * LED_RAGGIO;
  // prima cella (in alto a sinistra) del blocco, arrotondata alla griglia
  const bx = Math.min(N - PALLA, Math.max(0, Math.round(m.bx - PALLA / 2)));
  const by = Math.min(N - PALLA, Math.max(0, Math.round(m.by - PALLA / 2)));
  const spento = new Path2D(), acceso = new Path2D();
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const on = x >= bx && x < bx + PALLA && y >= by && y < by + PALLA;   // prima del clic la pallina aspetta al centro
    const p = on ? acceso : spento;
    const cx = (x + 0.5) * passo, cy = (y + 0.5) * passo;
    p.moveTo(cx + r, cy); p.arc(cx, cy, r, 0, Math.PI * 2);
  }
  ctx.clearRect(0, 0, px, px);
  const inLampo = lampo && t - lampo.t0 < LAMPO_MS;
  if (inLampo && Math.floor((t - lampo.t0) / 150) % 2 === 0) {
    // tutta la matrice accesa nel colore di chi ha segnato
    ctx.fillStyle = lampo.colore; ctx.fill(spento); ctx.fill(acceso);
  } else {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)'; ctx.fill(spento);
    if (inLampo) ctx.fill(acceso); else { ctx.fillStyle = '#fff'; ctx.fill(acceso); }
  }

  paddleRosso.style.setProperty('--pos-y', (m.p1 / N * 100) + '%');
  paddleBlu.style.setProperty('--pos-y', (m.p2 / N * 100) + '%');
  pallinaXEl.textContent = bx;
  pallinaYEl.textContent = by;
}

// =====================================================
//  3 · CARATTERI + PALLINA AUTOMATICA (cambia solo il wght)
// =====================================================
const OLA_PASSI = 40;   // gradini dell'effetto ola (più alto = più fluido, più lavoro)
const contLettere = document.getElementById('lettere');
const sezCaratteri = document.getElementById('caratteri');
const q1 = document.getElementById('q1');
const q2 = document.getElementById('q2');
const palla = document.getElementById('q-palla');
const testi = Array.from(CARATTERI).map((c) => {
  const el = document.createElement('span');
  el.className = 'lettera';
  el.textContent = c;
  contLettere.appendChild(el);
  return { el, k: 0, w: 0, x: 0, y: 0 };
});

const g = { W: 1, H: 1, fs: 10, pw: 14, ph: 10, br: 5 };
const b = { x: 0.5, y: 0.2, vx: 1, vy: 0.62 };
const q = [0.5, 0.5];

function ridimensionaCaratteri() {
  const W = sezCaratteri.clientWidth, H = sezCaratteri.clientHeight;
  if (!W || !H) return;
  // sul telefono metà colonne: il blocco diventa più lungo (vedi style.css)
  const C = matchMedia('(max-width: 600px)').matches ? 7 : 14, R = Math.ceil(testi.length / C);
  Object.assign(g, { W, H, pw: Math.max(24, W * 0.018), ph: H * 0.2, br: Math.min(W, H) * 0.014 });
  g.fs = Math.min((W - 2 * g.pw) / C * 0.86 / 0.95, H / R * 0.8 / (capRatio * 1.45)) * 0.8;
  const gx = (W - 2 * g.pw) / C * 0.95, gy = H / R * 0.9;
  sezCaratteri.style.setProperty('--cella', (W / 64) + 'px');

  // distanza tra il bordo alto della lettera e la sua baseline (misurata una volta)
  contLettere.style.fontSize = g.fs + 'px';
  const prova = document.createElement('span');
  prova.className = 'lettera';
  prova.style.fontSize = g.fs + 'px';
  prova.innerHTML = 'H<i style="display:inline-block;width:0;height:0;vertical-align:baseline"></i>';
  contLettere.appendChild(prova);
  const baseOff = prova.lastChild.getBoundingClientRect().top - prova.getBoundingClientRect().top;
  prova.remove();

  testi.forEach((t, i) => {
    const row = Math.floor(i / C), col = i % C, inRow = Math.min(C, testi.length - row * C);
    t.x = W / 2 + (col - (inRow - 1) / 2) * gx;
    t.y = H / 2 + (row - (R - 1) / 2) * gy + g.fs * capRatio / 2;   // baseline
    t.el.style.fontSize = g.fs + 'px';
    t.el.style.transform = `translate(${t.x.toFixed(1)}px, ${(t.y - baseOff).toFixed(1)}px) translateX(-50%)`;
  });
  for (const el of [q1, q2]) { el.style.width = g.pw + 'px'; el.style.height = g.ph + 'px'; }
  palla.style.width = palla.style.height = (g.br * 2) + 'px';
}
new ResizeObserver(ridimensionaCaratteri).observe(sezCaratteri);

// velocità della pallina in larghezze del riquadro al secondo: legata al tempo, non ai fotogrammi,
// così resta uguale anche su un computer lento
const VEL_PALLA_ALFABETO = 0.37;
let tPrecAlf = 0;
function aggiornaCaratteri(t) {
  const dt = Math.min(0.05, (t - (tPrecAlf || t)) / 1000); tPrecAlf = t;
  if (g.W < 2 || dt <= 0) return;
  const sp = VEL_PALLA_ALFABETO * g.W * dt;
  const f = (k) => 1 - Math.pow(1 - k, dt * 60);   // morbidezza indipendente dai fotogrammi
  let x = b.x * g.W, y = b.y * g.H;
  const n = Math.hypot(b.vx, b.vy);
  x += b.vx / n * sp; y += b.vy / n * sp;
  if (y < g.br) { y = g.br; b.vy = Math.abs(b.vy); }
  if (y > g.H - g.br) { y = g.H - g.br; b.vy = -Math.abs(b.vy); }
  const py = [q[0] * g.H, q[1] * g.H];
  if (x < g.pw + g.br && b.vx < 0) { x = g.pw + g.br; b.vx = 1; b.vy = Math.max(-1.2, Math.min(1.2, (y - py[0]) / (g.ph / 2))); }
  if (x > g.W - g.pw - g.br && b.vx > 0) { x = g.W - g.pw - g.br; b.vx = -1; b.vy = Math.max(-1.2, Math.min(1.2, (y - py[1]) / (g.ph / 2))); }
  if (Math.abs(b.vy) < 0.25) b.vy = b.vy < 0 ? -0.25 : 0.25;
  b.x = x / g.W; b.y = y / g.H;

  // racchette automatiche
  q[0] += (b.y - q[0]) * f(b.vx < 0 ? 0.08 : 0.015);
  q[1] += (b.y - q[1]) * f(b.vx > 0 ? 0.08 : 0.015);
  const cp = (v) => Math.min(g.H - g.ph / 2, Math.max(g.ph / 2, v * g.H)) - g.ph / 2;
  q1.style.transform = `translate(0px, ${cp(q[0]).toFixed(1)}px)`;
  q2.style.transform = `translate(${(g.W - g.pw).toFixed(1)}px, ${cp(q[1]).toFixed(1)}px)`;
  palla.style.transform = `translate(${(x - g.br).toFixed(1)}px, ${(y - g.br).toFixed(1)}px)`;

  // solo il peso cambia, con transizione morbida
  testi.forEach((t) => {
    const d = Math.hypot(x - t.x, y - (t.y - g.fs * capRatio / 2));
    // aureola: picco forte sotto la pallina + alone largo attorno
    const picco = Math.exp(-Math.pow(d / (g.fs * 0.9), 2));
    const alone = Math.max(0, 1 - d / (g.fs * 4.5));
    const target = Math.min(1, picco + alone * 0.6);
    t.k += (target - t.k) * f(0.18);
    // effetto "ola": avvicinandosi la pallina, la lettera ingrassa (wght 300→700),
    // si allunga (SIZE 0→100) e fa un giro completo (ROTA 0→360).
    // k a scatti di 1/40: aggiorna solo quando cambia davvero, così non rallenta
    const passo = Math.round(t.k * OLA_PASSI);
    if (passo !== t.w) {
      t.w = passo;
      const k = passo / OLA_PASSI;
      t.el.style.fontVariationSettings = `'wght' ${Math.round(300 + 400 * k)}, 'ROTA' ${Math.round(360 * k)}, 'SIZE' ${Math.round(100 * k)}`;
    }
  });
}

// =====================================================
//  4 · SCRIVI + SLIDER (stile Lineto)
// =====================================================
const tester = document.getElementById('tester');
const assi = document.querySelectorAll('.asse');

function aggiornaTester(adatta = true) {
  const v = {};
  assi.forEach((box) => {
    const inp = box.querySelector('.asse-input');
    const min = +inp.min, max = +inp.max, val = +inp.value;
    v[box.dataset.asse] = val;
    box.style.setProperty('--f', (val - min) / (max - min));
    box.querySelector('.asse-valore').textContent = val;
    box.querySelector('.asse-reset').disabled = val === +inp.dataset.default;
  });
  tester.style.fontVariationSettings = `'wght' ${v.wght}, 'ROTA' ${v.ROTA}, 'SIZE' ${v.SIZE}`;
  if (adatta) adattaTester();
}

// Il testo usa il corpo più grande che entra nel riquadro (mai più di CORPO_MAX)
const CORPO_MIN = 14;
function adattaTester() {
  const H = tester.clientHeight;
  if (!H) return;
  const CORPO_MAX = H * 0.62;
  const sta = () => tester.scrollHeight <= tester.clientHeight + 1 && tester.scrollWidth <= tester.clientWidth + 1;
  let lo = CORPO_MIN, hi = CORPO_MAX;
  tester.style.fontSize = hi + 'px';
  if (sta()) return;
  for (let i = 0; i < 12; i++) {   // ricerca binaria sul corpo
    const mid = (lo + hi) / 2;
    tester.style.fontSize = mid + 'px';
    if (sta()) lo = mid; else hi = mid;
  }
  tester.style.fontSize = lo + 'px';
}
tester.addEventListener('input', adattaTester);
new ResizeObserver(adattaTester).observe(tester);
assi.forEach((box) => {
  const inp = box.querySelector('.asse-input');
  inp.addEventListener('input', aggiornaTester);
  box.querySelector('.asse-reset').addEventListener('click', () => { inp.value = inp.dataset.default; aggiornaTester(); });
});
// incolla solo testo semplice
tester.addEventListener('paste', (e) => {
  e.preventDefault();
  document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
});
if (document.fonts) document.fonts.ready.then(adattaTester);
aggiornaTester();

// =====================================================
//  SENSORI FACOLTATIVI (senza permesso tutto il resto funziona)
// =====================================================
const statoSensori = document.getElementById('sensori-stato');
let timerStato = null;
function dici(msg, ms = 3500) {
  statoSensori.textContent = msg;
  clearTimeout(timerStato);
  if (ms) timerStato = setTimeout(() => { statoSensori.textContent = ''; }, ms);
}
// durante i sensori il corpo del testo si riadatta al massimo 5 volte al secondo
let ultimoAdatta = 0;
function aggiornaDaSensore() {
  const ora = performance.now();
  const adatta = ora - ultimoAdatta > 200;
  if (adatta) ultimoAdatta = ora;
  aggiornaTester(adatta);
}

// --- Microfono -> Weight ---
const micBtn = document.getElementById('mic');
const sliderWght = document.querySelector('.asse[data-asse="wght"] .asse-input');
const MIC_SENSIBILITA = 7;   // più alto = basta meno voce per arrivare al peso massimo
let mic = null;

async function accendiMic() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { dici('microfono non disponibile'); micBtn.classList.add('negato'); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analyser);
    mic = { stream, ctx, analyser, dati: new Float32Array(analyser.fftSize), livello: 0 };
    micBtn.classList.add('attivo'); micBtn.classList.remove('negato');
    micBtn.setAttribute('aria-pressed', 'true');
    dici('parla o fai rumore: cambia il peso');
    ascoltaMic();
  } catch (err) {
    dici('microfono: permesso negato'); micBtn.classList.add('negato');
  }
}
function spegniMic() {
  if (!mic) return;
  cancelAnimationFrame(mic.raf);
  mic.stream.getTracks().forEach((t) => t.stop());
  mic.ctx.close();
  mic = null;
  micBtn.classList.remove('attivo');
  micBtn.setAttribute('aria-pressed', 'false');
  micBtn.style.setProperty('--livello', 0);
  aggiornaTester();
}
function ascoltaMic() {
  mic.raf = requestAnimationFrame(ascoltaMic);
  mic.analyser.getFloatTimeDomainData(mic.dati);
  let somma = 0;
  for (const v of mic.dati) somma += v * v;
  const obiettivo = Math.min(1, Math.sqrt(somma / mic.dati.length) * MIC_SENSIBILITA);
  mic.livello += (obiettivo - mic.livello) * (obiettivo > mic.livello ? 0.5 : 0.08);   // sale in fretta, scende piano
  sliderWght.value = Math.round(300 + 400 * mic.livello);
  micBtn.style.setProperty('--livello', mic.livello.toFixed(2));
  aggiornaDaSensore();
}
micBtn.addEventListener('click', () => (mic ? spegniMic() : accendiMic()));
sliderWght.addEventListener('pointerdown', spegniMic);   // muovendo a mano lo slider il microfono si spegne

// --- Camera + riconoscimento della mano -> Rotation ---
// Usa MediaPipe Hand Landmarker (caricato da internet solo quando si clicca l'icona).
// La rotazione punta verso la mano rispetto al centro del quadrato della camera:
// mano in alto a sinistra -> le lettere puntano in alto a sinistra, e così via.
const MEDIAPIPE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODELLO_MANO = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const ROTA_ZERO = 0;          // gradi da aggiungere se ROTA 0 non corrisponde a "punta in alto"
const ROTA_ZONA_MORTA = 0.06; // mano troppo vicina al centro: la rotazione resta ferma
const camBtn = document.getElementById('cam');
const anteprima = document.getElementById('anteprima-cam');
const videoCam = document.getElementById('video-cam');
const mirino = document.getElementById('mirino-cam');
const sliderRota = document.querySelector('.asse[data-asse="ROTA"] .asse-input');
let cam = null;               // { stream, raf, angolo }
let rilevatore = null;        // HandLandmarker, creato una volta sola

async function caricaRilevatore() {
  if (rilevatore) return rilevatore;
  const { FilesetResolver, HandLandmarker } = await import(MEDIAPIPE);
  const fileset = await FilesetResolver.forVisionTasks(`${MEDIAPIPE}/wasm`);
  rilevatore = await HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODELLO_MANO, delegate: 'GPU' },
    runningMode: 'VIDEO',
    numHands: 1,
  });
  return rilevatore;
}

async function accendiCam() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { dici('camera non disponibile'); camBtn.classList.add('negato'); return; }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' } });
  } catch (err) {
    dici('camera: permesso negato'); camBtn.classList.add('negato'); return;
  }
  camBtn.classList.add('attivo'); camBtn.classList.remove('negato');
  camBtn.setAttribute('aria-pressed', 'true');
  anteprima.hidden = false;
  anteprima.parentElement.parentElement.classList.add('con-cam');
  adattaTester();
  videoCam.srcObject = stream;
  await videoCam.play().catch(() => { });
  cam = { stream, raf: 0, angolo: +sliderRota.value };
  dici('carico il riconoscimento della mano…', 0);
  try {
    await caricaRilevatore();
  } catch (err) {
    dici('riconoscimento della mano non disponibile (serve internet)');
    spegniCam();
    return;
  }
  if (!cam) return;   // spenta mentre caricava
  dici('muovi la mano attorno al centro');
  seguiMano();
}

function spegniCam() {
  if (!cam) return;
  cancelAnimationFrame(cam.raf);
  cam.stream.getTracks().forEach((t) => t.stop());
  videoCam.srcObject = null;
  cam = null;
  anteprima.hidden = true;
  anteprima.parentElement.parentElement.classList.remove('con-cam');
  camBtn.classList.remove('attivo');
  camBtn.setAttribute('aria-pressed', 'false');
  aggiornaTester();
}

function seguiMano() {
  if (!cam) return;
  cam.raf = requestAnimationFrame(seguiMano);
  if (videoCam.readyState < 2) return;
  const ris = rilevatore.detectForVideo(videoCam, performance.now());
  const mano = ris.landmarks && ris.landmarks[0];

  // il video è a specchio e ritagliato a quadrato (object-fit: cover)
  const vw = videoCam.videoWidth, vh = videoCam.videoHeight, lato = Math.min(vw, vh);
  const ox = (vw - lato) / 2 / vw, oy = (vh - lato) / 2 / vh;
  let punto = null;
  if (mano) {
    // centro del palmo: polso + base delle dita (funziona con mano aperta, chiusa o storta)
    const ids = [0, 5, 9, 13, 17];
    let x = 0, y = 0;
    for (const i of ids) { x += mano[i].x; y += mano[i].y; }
    x /= ids.length; y /= ids.length;
    // da coordinate del video a coordinate del quadrato, a specchio
    punto = { x: 1 - (x - ox) / (1 - 2 * ox), y: (y - oy) / (1 - 2 * oy) };
    const dx = punto.x - 0.5, dy = punto.y - 0.5;
    if (Math.hypot(dx, dy) > ROTA_ZONA_MORTA) {
      // ROTA gira in senso antiorario (0° = pillole orizzontali): le pillole puntano verso la mano
      // e girano nello stesso verso della mano (mano a destra 0°, in alto 90°, a sinistra 180°)
      const obiettivo = ((Math.atan2(-dy, dx) * 180 / Math.PI) + ROTA_ZERO + 360) % 360;
      const diff = ((obiettivo - cam.angolo + 540) % 360) - 180;   // gira dalla parte più corta
      cam.angolo = (cam.angolo + diff * 0.25 + 360) % 360;
      sliderRota.value = Math.round(cam.angolo);
      aggiornaDaSensore();
    }
  }
  disegnaMirino(punto);
}

function disegnaMirino(punto) {
  const dpr = window.devicePixelRatio || 1, S = Math.round(mirino.clientWidth * dpr);
  if (mirino.width !== S) { mirino.width = S; mirino.height = S; }
  const c = mirino.getContext('2d');
  c.clearRect(0, 0, S, S);
  c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = dpr;
  c.beginPath(); c.moveTo(S / 2, 0); c.lineTo(S / 2, S); c.moveTo(0, S / 2); c.lineTo(S, S / 2); c.stroke();
  if (!punto) return;
  const px = punto.x * S, py = punto.y * S;
  c.strokeStyle = '#fff'; c.lineWidth = 2 * dpr;
  c.beginPath(); c.moveTo(S / 2, S / 2); c.lineTo(px, py); c.stroke();
  c.fillStyle = '#ff1618';
  c.beginPath(); c.arc(px, py, 6 * dpr, 0, Math.PI * 2); c.fill();
}

camBtn.addEventListener('click', () => (cam ? spegniCam() : accendiCam()));
sliderRota.addEventListener('pointerdown', spegniCam);   // muovendo a mano lo slider la camera si spegne

// =====================================================
//  SEZIONI SPECIMEN: macchina da scrivere e nomi che cambiano
//  (solo animazioni, nessuna interazione)
// =====================================================
const fermo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// scritta che scorre: entra da destra quando il blocco compare dal basso
// ed esce a sinistra quando sparisce in alto. Scorrendo su torna indietro.
// Il testo (dalla cima delle maiuscole al fondo delle discendenti) occupa l'80% dell'altezza.
(() => {
  const sez = document.getElementById('scorre');
  const testo = document.getElementById('scorre-testo');
  if (!sez || !testo) return;
  const ALTEZZA = 0.8;
  const marker = document.createElement('span');               // si siede sulla baseline
  marker.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline;';
  testo.appendChild(marker);
  let ty = 0, inAttesa = false;

  function dimensiona() {
    const H = sez.clientHeight;
    const c = document.createElement('canvas').getContext('2d');
    c.font = '1000px DMT';
    const m = c.measureText(testo.textContent);
    const asc = m.actualBoundingBoxAscent / 1000, desc = m.actualBoundingBoxDescent / 1000;
    const fs = H * ALTEZZA / (asc + desc);
    testo.style.fontSize = fs + 'px';
    const baseOff = marker.offsetTop + marker.offsetHeight;   // baseline dentro al <p>
    ty = H * (1 - ALTEZZA) / 2 + asc * fs - baseOff;          // margine uguale sopra e sotto
    aggiorna();
  }
  function aggiorna() {
    inAttesa = false;
    const r = sez.getBoundingClientRect();
    const h = innerHeight;
    if (r.bottom < 0 || r.top > h) return;              // fuori schermo: niente calcoli
    // tratto di scroll in cui il blocco è visibile (se è già visibile in cima alla pagina, parte da 0)
    const top = r.top + scrollY;
    const inizio = Math.max(0, top - h), fine = top + r.height;
    const p = Math.min(1, Math.max(0, (scrollY - inizio) / (fine - inizio))); // 0 = entra, 1 = uscito
    const W = sez.clientWidth, T = testo.scrollWidth;
    const x = W - p * (W + T);                           // da destra (W) a tutto fuori a sinistra (-T)
    testo.style.transform = `translate(${x.toFixed(1)}px, ${ty.toFixed(1)}px)`;
  }
  addEventListener('scroll', () => { if (!inAttesa) { inAttesa = true; requestAnimationFrame(aggiorna); } }, { passive: true });
  new ResizeObserver(dimensiona).observe(sez);
  document.fonts.ready.then(dimensiona);
})();



// =====================================================
//  LOOP: si calcolano solo le sezioni visibili
// =====================================================
const visibile = new Map();
const io = new IntersectionObserver((voci) => voci.forEach((v) => visibile.set(v.target.id, v.isIntersecting)));
['partita', 'caratteri'].forEach((id) => io.observe(document.getElementById(id)));
const vede = (id) => visibile.get(id) !== false;

function loop(t) {
  requestAnimationFrame(loop);
  aggiornaPartita(t);
  if (vede('partita')) disegnaPartita(t);
  if (vede('caratteri')) aggiornaCaratteri(t); else tPrecAlf = 0;
}
requestAnimationFrame(loop);

// ===== NAVIGAZIONE: evidenzia il tasto della sezione più visibile =====
(() => {
  const tasti = [...document.querySelectorAll('.nav-tasto')];
  const sezioni = tasti.map((t) => document.getElementById(t.dataset.sezione));
  let inAttesa = false, scelto = -1;
  tasti.forEach((t, i) => t.addEventListener('click', () => { scelto = i; aggiornaNav(); }));
  ['wheel', 'touchmove', 'keydown'].forEach((e) => addEventListener(e, () => { scelto = -1; }, { passive: true }));
  function aggiornaNav() {
    inAttesa = false;
    const h = innerHeight;
    let meglio = -1, max = h * 0.25; // almeno un quarto di schermo visibile
    sezioni.forEach((sez, i) => {
      const r = sez.getBoundingClientRect();
      const visibile = Math.min(r.bottom, h) - Math.max(r.top, 0);
      if (visibile > max) { max = visibile; meglio = i; }
    });
    // dopo un clic resta acceso il tasto cliccato, finché l'utente non scorre da solo
    if (scelto >= 0) meglio = scelto;
    tasti.forEach((t, i) => t.classList.toggle('attivo', i === meglio));
  }
  addEventListener('scroll', () => { if (!inAttesa) { inAttesa = true; requestAnimationFrame(aggiornaNav); } }, { passive: true });
  addEventListener('resize', aggiornaNav);
  aggiornaNav();
})();

// =====================================================
//  utilità: sapere se un elemento è sullo schermo (per non calcolare animazioni nascoste)
// =====================================================
const sulloSchermo = new WeakMap();
const ioAnimazioni = new IntersectionObserver((voci) => voci.forEach((v) => sulloSchermo.set(v.target, v.isIntersecting)));
function osserva(el) { if (el) { sulloSchermo.set(el, true); ioAnimazioni.observe(el); } }
const visibileEl = (el) => sulloSchermo.get(el) !== false;

// =====================================================
//  1 · APERTURA: pallina che rimbalza nel pannello DMT
//  ROTA = direzione della pallina su tutto il giro: in alto a destra ~38°,
//  in basso a sinistra 180° in più (~218°), e così via (ROTA gira in senso antiorario)
// =====================================================
(() => {
  const sez = document.getElementById('apertura');
  const dmt = sez.querySelector('.apertura-dmt');
  const ball = document.getElementById('pallina-dmt');
  const etichetta = document.getElementById('rota-dmt');
  const VELOCITA = 0.32;        // larghezze del pannello al secondo
  const MORBIDEZZA = 10;        // più alto = la rotazione segue più in fretta
  let x = -1, y = -1, rota = 45, tPrec = 0;
  const a0 = (25 + Math.random() * 40) * Math.PI / 180;           // angolo di partenza, mai troppo piatto
  let dx = Math.cos(a0) * (Math.random() < 0.5 ? -1 : 1);
  let dy = -Math.sin(a0) * (Math.random() < 0.5 ? -1 : 1);
  osserva(sez);

  function scrivi() {
    const r = ((rota % 360) + 360) % 360;
    dmt.style.fontVariationSettings = `'wght' 500, 'ROTA' ${r.toFixed(1)}, 'SIZE' 72`;
    etichetta.textContent = Math.round(r);
  }

  function frame(t) {
    requestAnimationFrame(frame);
    const W = sez.clientWidth, H = sez.clientHeight, d = ball.offsetWidth;
    if (x < 0) { x = W * 0.3; y = H * 0.35; }
    if (!visibileEl(sez)) { tPrec = 0; return; }
    const dt = tPrec ? Math.min(0.05, (t - tPrec) / 1000) : 0;
    tPrec = t;
    const v = W * VELOCITA;
    x += dx * v * dt; y += dy * v * dt;
    if (x < 0) { x = 0; dx = Math.abs(dx); }
    if (x > W - d) { x = W - d; dx = -Math.abs(dx); }
    if (y < 0) { y = 0; dy = Math.abs(dy); }
    if (y > H - d) { y = H - d; dy = -Math.abs(dy); }
    ball.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;

    // direzione sullo schermo (y verso l'alto) -> ROTA 0–360, girando dalla parte più corta
    const obiettivo = Math.atan2(-dy, dx) * 180 / Math.PI;
    const diff = ((((obiettivo - rota) % 360) + 540) % 360) - 180;
    rota += diff * (1 - Math.exp(-dt * MORBIDEZZA));
    scrivi();
  }
  if (fermo) {                 // movimento ridotto: pallina ferma al centro, pillole a 45°
    requestAnimationFrame(() => {
      ball.style.transform = `translate(${sez.clientWidth / 2}px, ${sez.clientHeight * 0.2}px)`;
      rota = 45; scrivi();
    });
    return;
  }
  requestAnimationFrame(frame);
})();

// =====================================================
//  4 · RIGHE BLU: una riga alla volta cambia assi, sempre a caso e con salti grandi
// =====================================================
(() => {
  const righe = [...document.querySelectorAll('.spec-righe .riga')];
  if (!righe.length || fermo) return;
  const OGNI_MS = 1300;          // la transizione dura 1.1 s (style.css), poi tocca subito a un'altra
  const stato = righe.map(() => ({ w: 500, r: 0, s: 0 }));
  let ultima = -1;
  const caso = (min, max) => min + Math.random() * (max - min);
  // valore lontano da quello attuale: dalla metà opposta dell'intervallo
  const lontano = (v, min, max) => { const m = (min + max) / 2; return v < m ? caso(m + (max - m) * 0.3, max) : caso(min, m - (m - min) * 0.3); };
  setInterval(() => {
    if (!visibileEl(righe[0].parentElement)) return;
    let i;
    do { i = Math.floor(Math.random() * righe.length); } while (i === ultima && righe.length > 1);
    ultima = i;
    const v = stato[i];
    v.w = lontano(v.w, 300, 700);
    v.s = lontano(v.s, 0, 100);
    v.r = (v.r + caso(90, 270)) % 360;   // almeno un quarto di giro
    righe[i].style.fontVariationSettings = `'wght' ${Math.round(v.w)}, 'ROTA' ${Math.round(v.r)}, 'SIZE' ${Math.round(v.s)}`;
  }, OGNI_MS);
  osserva(righe[0].parentElement);
})();

// =====================================================
//  5 · QUADRATI @ # CON LE GRIGLIE (come i quadrati grandi di Griglia_Alpha)
//  Il glifo si appoggia SEMPRE sulla baseline e arriva alla Cap Height.
//  Ogni 2 s cambia carattere (solo caratteri speciali), gli assi girano su tutto il loro intervallo.
// =====================================================
(() => {
  const quadrati = [...document.querySelectorAll('.griglia-glifo')];
  if (!quadrati.length) return;

  // caratteri speciali del font (stesse liste di Griglia_Alpha): prima la categoria a caso, poi il carattere
  const CATEGORIE_SPECIALI = {
    punteggiatura: "!\"#%&'()*,-./:;?@[\\]_{}¡§«¶·»¿‐–—―‘’‚“”„†‡•…‰′″‹›",
    simboli: "ΔΩμπ$+<=>^`|~¢£¤¥¦¨©¬®¯°±²³´¸¹¼½¾×÷˘˙˚˛˜˝⁄€℗™⅐⅑⅒⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞⅟↉←↑→↓↔↕↖↗↘↙↰↱↲↴∂∅∆∏∑−√∞∫≈≠≤≥█░▒▓▯◊◌♠♣♥♦",
  };
  const MS_PER_CARATTERE = 2000;
  // durate di un'andata e ritorno completa (secondi): più basse = più veloce
  const CICLO_WGHT = 2.4, CICLO_SIZE = 3, GIRO_ROTA = 4;

  const q = quadrati.map((sez) => ({
    sez,
    wrapper: sez.querySelector('.technical-wrapper'),
    p: sez.querySelector('.text-grande'),
    wght: sez.querySelector('.wght-num'),
    larg: sez.querySelector('.bbox-width-val'),
    pl: Number(sez.dataset.pl),
  }));

  function carattereRandom(prima) {
    const cats = Object.values(CATEGORIE_SPECIALI);
    let c;
    do { const cat = Array.from(cats[Math.floor(Math.random() * cats.length)]); c = cat[Math.floor(Math.random() * cat.length)]; } while (c === prima);
    return c;
  }
  // cambia solo il testo, senza toccare il marcatore della baseline
  function setTesto(p, s) {
    const n = p.firstChild;
    if (n && n.nodeType === 3) { if (n.nodeValue !== s) n.nodeValue = s; }
    else p.insertBefore(document.createTextNode(s), p.firstChild);
  }

  // filetti verticali e larghezza della bounding box
  function aggiornaFilettiTecnici(g) {
    const wr = g.wrapper.getBoundingClientRect();
    const tr = g.p.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(g.p).paddingLeft) || 0;   // il padding non fa parte del glifo
    g.wrapper.style.setProperty('--box-left', `${tr.left + pad - wr.left}px`);
    g.wrapper.style.setProperty('--box-right', `${tr.right - pad - wr.left}px`);
    g.larg.textContent = Math.floor((tr.width - 2 * pad) * 6.501);
  }

  // dimensiona e posiziona il glifo in base alle linee reali (Cap Height e Baseline)
  function adattaGlifo(g) {
    const linee = g.wrapper.querySelectorAll('.filetto-orizzontale');
    const lineaCap = linee[1], lineaBase = linee[3];
    const wr = g.wrapper.getBoundingClientRect();
    const capY = lineaCap.getBoundingClientRect().top - wr.top;
    const baseY = lineaBase.getBoundingClientRect().top - wr.top;
    // 1) l'altezza delle maiuscole riempie lo spazio Cap -> Baseline
    g.p.style.fontSize = ((baseY - capY) / capRatio) + 'px';
    g.p.style.transform = 'translateX(-50%)';
    // 2) marcatore invisibile seduto sulla baseline reale del testo
    let marker = g.p.querySelector('.baseline-marker');
    if (!marker) {
      marker = document.createElement('span');
      marker.className = 'baseline-marker';
      marker.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline;';
      g.p.appendChild(marker);
    }
    // 3) sposta il <p> in modo che la baseline coincida con la linea
    g.p.style.top = '0px';
    const offset = marker.getBoundingClientRect().top - g.p.getBoundingClientRect().top;
    g.p.style.top = (baseY - offset) + 'px';
    aggiornaFilettiTecnici(g);
  }
  const adattaTutti = () => q.forEach(adattaGlifo);
  new ResizeObserver(adattaTutti).observe(quadrati[0]);
  document.fonts.ready.then(adattaTutti);

  // ogni 2 s un nuovo carattere speciale in entrambi i quadrati
  setInterval(() => {
    if (!visibileEl(quadrati[0].parentElement)) return;
    q.forEach((g) => setTesto(g.p, carattereRandom(g.p.firstChild && g.p.firstChild.nodeValue)));
    adattaTutti();
  }, MS_PER_CARATTERE);

  // assi: Weight 300↔700 e Size 0↔100 avanti e indietro, Rotation giro completo 0→360.
  // Il blu gira al contrario del rosso (come Player 2 nell'alpha).
  const onda = (t, ciclo, fase) => (1 - Math.cos((t / ciclo + fase) * Math.PI * 2)) / 2;
  function frame(t) {
    requestAnimationFrame(frame);
    if (!visibileEl(quadrati[0].parentElement)) return;
    const s = t / 1000;
    q.forEach((g) => {
      const fase = g.pl * 0.35;
      const w = 300 + 400 * onda(s, CICLO_WGHT, fase);
      const z = 100 * onda(s, CICLO_SIZE, fase + 0.2);
      let r = (s / GIRO_ROTA * 360) % 360;
      if (g.pl === 1) r = (360 - r) % 360;
      g.p.style.fontVariationSettings = `'wght' ${w.toFixed(1)}, 'ROTA' ${r.toFixed(1)}, 'SIZE' ${z.toFixed(1)}`;
      g.wght.textContent = Math.round(w);
      aggiornaFilettiTecnici(g);
    });
  }
  osserva(quadrati[0].parentElement);
  if (fermo) {
    q.forEach((g) => { g.p.style.fontVariationSettings = "'wght' 700, 'ROTA' 45, 'SIZE' 100"; g.wght.textContent = 700; });
  } else requestAnimationFrame(frame);
})();

// =====================================================
//  6 · VELOCITÀ: contachilometri (come Griglia_Alpha) + testo che si allunga.
//  La velocità sale e scende da sola; SIZE del testo = velocità.
// =====================================================
(() => {
  const riga = document.getElementById('velocita');
  const cont = document.getElementById('quadrante');
  const lancetta = document.getElementById('lancetta');
  const numero = document.getElementById('kmh');
  const testo = document.getElementById('testo-veloce');
  if (!riga) return;
  const KMH_MAX = 140;           // fondo scala
  const ARCO = 230;              // gradi dell'arco: da -135° (0 km/h) a +95° (140 km/h)
  const PAROLE = ['Fast', 'Faster', 'Fastest'];
  const MS_LETTERA = 90;         // una lettera aggiunta o tolta ogni 90 ms
  let ultimaLettera = 0;

  // quadrante: pallini ogni 5 km/h e numeri ogni 10 (0 in basso a sinistra)
  const R_DOT = 44, R_NUM = 35;  // raggi in % del contenitore
  const pos = (v, r) => {
    const a = (-135 + (v / KMH_MAX) * ARCO) * Math.PI / 180;
    return [50 + r * Math.sin(a), 50 - r * Math.cos(a)];
  };
  for (let v = 0; v <= KMH_MAX; v += 5) {
    const [x, y] = pos(v, R_DOT);
    const d = document.createElement('div');
    d.className = 'q-dot';
    d.style.left = x + '%'; d.style.top = y + '%';
    cont.appendChild(d);
  }
  for (let v = 0; v <= KMH_MAX; v += 10) {
    const [x, y] = pos(v, R_NUM);
    const n = document.createElement('div');
    n.className = 'q-num';
    n.textContent = v;
    n.style.left = x + '%'; n.style.top = y + '%';
    cont.appendChild(n);
  }

  let kmh = 0, obiettivo = 90, prossimoCambio = 0, tPrec = 0;
  function mostra() {
    numero.textContent = Math.round(kmh);
    lancetta.style.transform = `rotate(${-135 + (kmh / KMH_MAX) * ARCO}deg)`;
    const k = kmh / KMH_MAX;
    testo.style.fontVariationSettings = `'wght' 500, 'ROTA' 0, 'SIZE' ${(k * 100).toFixed(1)}`;
    // la parola va verso Fast / Faster / Fastest togliendo e aggiungendo solo le lettere di differenza
    const obiettivoParola = PAROLE[Math.min(2, Math.floor(k * 3))];
    const ora = testo.textContent, adesso = performance.now();
    if (ora !== obiettivoParola && adesso - ultimaLettera > MS_LETTERA) {
      ultimaLettera = adesso;
      testo.textContent = obiettivoParola.startsWith(ora) ? obiettivoParola.slice(0, ora.length + 1) : ora.slice(0, -1);
    }
  }
  function frame(t) {
    requestAnimationFrame(frame);
    if (!visibileEl(riga)) { tPrec = 0; return; }
    const dt = tPrec ? Math.min(0.1, (t - tPrec) / 1000) : 0;
    tPrec = t;
    // ogni 1.2–2.2 s una nuova velocità a caso su tutto l'intervallo
    if (t > prossimoCambio) {
      let nuovo;
      do { nuovo = Math.random() * KMH_MAX; } while (Math.abs(nuovo - obiettivo) < 30);   // sempre un cambio visibile
      obiettivo = nuovo;
      prossimoCambio = t + 1200 + Math.random() * 1000;
    }
    kmh += (obiettivo - kmh) * (1 - Math.exp(-dt * 1.8));
    mostra();
  }
  osserva(riga);
  if (fermo) { kmh = 70; mostra(); } else requestAnimationFrame(frame);
})();

// =====================================================
//  COMPARSA DEI BLOCCHI mentre scorri (come fonts.studiofeixen.ch/ease):
//  appena la cima di un blocco entra nello schermo, sale e appare;
//  se torna sotto lo schermo (scorrendo su) si nasconde di nuovo, così si rianima.
// =====================================================
(() => {
  const blocchi = [...document.querySelectorAll('.pagina > :not(.nav)')];
  blocchi.forEach((b) => b.classList.add('compare'));
  function controlla() {
    const fondo = innerHeight;
    blocchi.forEach((b) => {
      const top = b.getBoundingClientRect().top;
      b.classList.toggle('in-vista', top <= fondo);
    });
  }
  let inAttesa = false;
  addEventListener('scroll', () => { if (!inAttesa) { inAttesa = true; requestAnimationFrame(() => { inAttesa = false; controlla(); }); } }, { passive: true });
  addEventListener('resize', controlla);
  requestAnimationFrame(controlla);
})();
