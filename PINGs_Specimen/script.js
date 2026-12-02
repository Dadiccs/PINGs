// =====================================================
//  PINGs · DMT Var — sito specimen
//  1) partita a 3 punti sulla matrice LED (sblocca il sito)
//  2) RED WIN sul LED wall
//  3) caratteri: dove passa la pallina aumenta il peso
//  4) testo libero + slider SIZE / ROTA / wght (stile Lineto)
// =====================================================

// --- Da regolare ---
const N = 32;                 // matrice 32×32
const MEZZA = 3.4;            // metà altezza racchetta, in celle
const PUNTI_VITTORIA = 3;
const VEL_INIZIO = 20;        // velocità pallina, celle al secondo
const VEL_MAX = 32;
const PALLA = 2;              // la pallina è PALLA×PALLA pallini (2×2 = 4)
// CPU blu: parte discreta e peggiora a ogni scambio, così si vince senza frustrazione
const CPU_VEL = 12;           // velocità iniziale della racchetta blu (celle/s)
const CPU_VEL_MIN = 5;        // velocità minima dopo molti scambi
const CPU_CALO = 0.7;         // velocità persa a ogni scambio
const CPU_ERRORE = 6;         // errore di mira iniziale, in celle
const CPU_ERRORE_PIU = 1.5;   // errore aggiunto a ogni scambio

const CARATTERI = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!?.,:;'\"-–()[]/&@#%*_";
const AMMESSI = new Set(Array.from(CARATTERI));

// LED wall (stessi valori di Griglia_Aplha/script.js)
const WIN_TESTO = [['RED', '#ff1618'], [' WIN  ', '#000000']];
const SALTA_TESTO = [['DMT VAR Lineto  ', '#000000']];   // LED wall se la partita è stata saltata
const SCROLL_MS = 1800;                                 // durata dello scorrimento verso il LED wall
let testoLed = WIN_TESTO;
const LED_RIGHE = 40, LED_VELOCITA = 20, LED_SOGLIA = 0.45, LED_RAGGIO = 0.38;
const TICKER_ALTEZZA = 0.65, TICKER_SPAZIATURA = -0.06;
const TICKER_CAMBIO_MS = 3000, TICKER_TRANSIZIONE_MS = 1500;

const rnd = ([a, b]) => Math.round(a + Math.random() * (b - a));
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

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

const m = { bx: 16, by: 16, vx: 0, vy: 0, p1: 16, p2: 16, err: 0, s1: 0, s2: 0, pausa: 0, scambi: 0 };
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
  if (vinto || document.activeElement !== document.body) return;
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
    mostraSalta();
    m.s1 = 0; m.s2 = 0; m.scambi += 4;   // dopo una sconfitta la CPU resta più scarsa
    setTimeout(aggiornaPunti, 1500);
    servi(1); m.pausa += 1800;
    return;
  }
  setTimeout(() => { if (!vinto) statoEl.textContent = 'primo a 3 punti'; }, 1400);
  servi(chi === 1 ? 1 : -1);
  m.pausa += 300;
}

// --- Salta la partita ---
const saltaBtn = document.getElementById('salta');
function mostraSalta() { saltaBtn.classList.add('visibile'); }
saltaBtn.addEventListener('click', () => { testoLed = SALTA_TESTO; vittoria(true); });

function vittoria(saltata = false) {
  vinto = true;
  statoEl.textContent = saltata ? 'partita saltata' : 'RED WIN';
  document.body.classList.add('sbloccato');
  ridimensionaCaratteri();
  ledWin.riparti();
  setTimeout(() => scorriA(document.getElementById('win'), SCROLL_MS), 500);
}

// Scorrimento con ease-in: parte piano e accelera
function scorriA(el, durata) {
  const da = window.scrollY;
  const a = el.getBoundingClientRect().top + window.scrollY - 11;
  const t0 = performance.now();
  const easeIn = (k) => k * k * k;
  function passo(t) {
    const k = Math.min(1, (t - t0) / durata);
    window.scrollTo(0, da + (a - da) * easeIn(k));
    if (k < 1) requestAnimationFrame(passo);
  }
  requestAnimationFrame(passo);
}

// --- Inizio partita: si parte con un clic (o Invio / spazio), così prima si legge l'introduzione ---
let iniziata = false;
function inizia() {
  if (iniziata || vinto) return;
  iniziata = true;
  sezPartita.classList.add('iniziata');
  statoEl.textContent = 'primo a 3 punti';
  servi(Math.random() < 0.5 ? 1 : -1);
}
sezPartita.addEventListener('click', (e) => { if (e.target !== saltaBtn) inizia(); });
window.addEventListener('keydown', (e) => {
  if (!iniziata && (e.key === 'Enter' || e.key === ' ') && document.activeElement === document.body) { e.preventDefault(); inizia(); }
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
  const target = (m.vx > 0 && m.bx > N * 0.45) ? m.by + m.err : N / 2;
  const passo = cpuVel() * dt;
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
    if (Math.abs(m.by - m.p2) <= MEZZA + rb) { m.bx = N - rb; rimbalzo(m.p2, -1); } else punto(1);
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
//  2 · LED WALL "RED WIN"
// =====================================================
let fv = { wght: 450, rota: 0, size: 0 }, fvDa = { ...fv }, fvA = { ...fv }, tCambio = performance.now();
function nuoviValori() {
  fvDa = { ...fv };
  fvA = { wght: rnd([300, 700]), rota: rnd([0, 360]), size: rnd([0, 100]) };
  tCambio = performance.now();
}
nuoviValori();
setInterval(nuoviValori, TICKER_CAMBIO_MS);

function creaLedWall(canvas, getParti) {
  const src = document.getElementById('led-sorgente');
  const sc = src.getContext('2d', { willReadFrequently: true });
  let off = null, prec = performance.now();

  function frame(t) {
    const dt = Math.min(0.1, (t - prec) / 1000);
    prec = t;
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H) { off = null; return; }

    const dpr = window.devicePixelRatio || 1, cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const passo = ch / LED_RIGHE, cols = Math.ceil(cw / passo);
    if (src.width !== cols || src.height !== LED_RIGHE) { src.width = cols; src.height = LED_RIGHE; }
    if (off === null) off = cols;   // parte da destra

    const k = ease(Math.min(1, Math.max(0, (t - tCambio) / TICKER_TRANSIZIONE_MS)));
    for (const a of ['wght', 'rota', 'size']) fv[a] = fvDa[a] + (fvA[a] - fvDa[a]) * k;
    src.style.fontVariationSettings = `'wght' ${fv.wght.toFixed(1)}, 'ROTA' ${fv.rota.toFixed(1)}, 'SIZE' ${fv.size.toFixed(1)}`;

    const alt = LED_RIGHE * TICKER_ALTEZZA, fs = alt / capRatio;
    sc.clearRect(0, 0, cols, LED_RIGHE);
    sc.font = `${fs}px DMT`;
    sc.textBaseline = 'alphabetic';
    if ('letterSpacing' in sc) sc.letterSpacing = (TICKER_SPAZIATURA * fs) + 'px';

    const pezzi = getParti().map(([txt, col]) => ({ txt, col, w: sc.measureText(txt).width }));
    const unit = pezzi.reduce((a, p) => a + p.w, 0);
    if (unit > 1) {
      off -= LED_VELOCITA * dt;
      if (off <= -unit) off %= unit;
      const base = (LED_RIGHE + alt) / 2;
      for (let x = off; x < cols; x += unit) {
        let cx = x;
        for (const p of pezzi) { sc.fillStyle = p.col; sc.fillText(p.txt, Math.round(cx), base); cx += p.w; }
      }
    }

    // da pixel a pallini: rosso dove il testo è rosso, nero altrove
    const px = sc.getImageData(0, 0, cols, LED_RIGHE).data, r = passo * LED_RAGGIO;
    const nero = new Path2D(), rosso = new Path2D(), spento = new Path2D();
    for (let y = 0; y < LED_RIGHE; y++) for (let x = 0; x < cols; x++) {
      const i = (y * cols + x) * 4, on = px[i + 3] / 255 > LED_SOGLIA;
      const p = !on ? spento : (px[i] > 120 && px[i + 1] < 90 ? rosso : nero);
      const cx = (x + 0.5) * passo, cy = (y + 0.5) * passo;
      p.moveTo(cx + r, cy); p.arc(cx, cy, r, 0, Math.PI * 2);
    }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.12)'; ctx.fill(spento);
    ctx.fillStyle = '#000'; ctx.fill(nero);
    ctx.fillStyle = '#ff1618'; ctx.fill(rosso);
  }
  return { frame, riparti() { off = null; } };
}
const ledWin = creaLedWall(document.getElementById('led-win'), () => testoLed);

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
  const C = 14, R = Math.ceil(testi.length / C);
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

function aggiornaCaratteri() {
  if (!vinto || g.W < 2) return;
  const sp = 5.5 * g.W / 900;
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
  q[0] += (b.y - q[0]) * (b.vx < 0 ? 0.08 : 0.015);
  q[1] += (b.y - q[1]) * (b.vx > 0 ? 0.08 : 0.015);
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
    t.k += (target - t.k) * 0.18;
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
      // 0° = mano in alto, cresce in senso orario (destra 90°, basso 180°, sinistra 270°)
      const obiettivo = ((Math.atan2(dx, -dy) * 180 / Math.PI) + ROTA_ZERO + 360) % 360;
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
//  LOOP: si calcolano solo le sezioni visibili
// =====================================================
const visibile = new Map();
const io = new IntersectionObserver((voci) => voci.forEach((v) => visibile.set(v.target.id, v.isIntersecting)));
['partita', 'win', 'caratteri'].forEach((id) => io.observe(document.getElementById(id)));
const vede = (id) => visibile.get(id) !== false;

function loop(t) {
  requestAnimationFrame(loop);
  aggiornaPartita(t);
  if (vede('partita')) disegnaPartita(t);
  if (vinto && vede('win')) ledWin.frame(t);
  if (vinto && vede('caratteri')) aggiornaCaratteri();
}
requestAnimationFrame(loop);
