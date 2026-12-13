"use strict";

import beginner from "../levels/beginner.json" with {type: "json"};
import intermediate from "../levels/intermediate.json" with {type: "json"}
import advanced from "../levels/advanced.json" with {type: "json"}

/* =====================================================================
   LEVELS  — '#' parede, '.' caminho, 'S' início, 'G' chegada
   dir: 0=direita 1=baixo 2=esquerda 3=cima
   ===================================================================== */

//let level = document.getElementById("game").dataset.level;
let LEVEL_SETS = {
  beginner: beginner.levels,
  intermediate: intermediate.levels,
  advanced: advanced.levels,
};
let currentDifficulty = "beginner";
let LEVELS = LEVEL_SETS[currentDifficulty];

function setDifficulty(name) {
  if(running || !LEVEL_SETS[name] || name === currentDifficulty) return;

  currentDifficulty = name;
  LEVELS = LEVEL_SETS[name];

  completed.clear();
  program = [];
  selZone = {id: null, arm: null};
  hasKey = false;
  steps = 0;
  hideModal();

  loadLevel(0);
  renderDifficulty(0);
}

function renderDifficulty(){
  document.querySelectorAll("#difficulty button").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.level === currentDifficulty);
    btn.disabled = running;
  })
}

document.querySelectorAll("#difficulty button").forEach(btn => {
  btn.onclick = () => setDifficulty(btn.dataset.level);
})

/* palette unlock per level (index 0-based) */
function paletteFor(i){
  const p = ["move"];
  if (i >= 1) p.push("left");
  if (i >= 2) p.push("right");
  if (i >= 5) p.push("repeat");
  if (i >= 10) p.push("if");
  if (i >= 12) p.push("ifelse");
  return p;
}

const DIRS = [[1,0],[0,1],[-1,0],[0,-1]];        // right, down, left, up
const CONDS = { front:"frente", left:"esquerda", right:"direita" };
const LOGIC_CONDS = [
  {
    pathFront: "existir caminho à frente",
    noPathFront: "não existir caminho à frente",
    pathRight: "existir caminho à direita",
    noPathRight: "não existir caminho à direita",
    pathLeft: "existir caminho à esquerda",
    noPathLeft: "não existir caminho à esquerda"
  },
  {
    fireFront: "existir fogo à frente",
    noFireFront: "não existir fogo à frente",
    fireRight: "existir fogo à direita",
    noFireRight: "não existir fogo à direita",
    fireLeft: "existir fogo à esquerda",
    noFireLeft: "não existir fogo à esquerda"
  }
];
const LOGIC_BLOCKS = {
  ifelseand:   { op: "AND", neg: false },
  ifelsenotor: { op: "OR",  neg: true  },
};

/* =====================================================================
   STATE
   ===================================================================== */
let levelIndex = 0;
let program = [];          // tree of blocks
let nextId  = 1;
let selZone = { id:null, arm:null };   // null id = root
let running = false, abortFlag = false;
const completed = new Set();   // fases vencidas (para os pontinhos)

let grid, rows, cols, start, goal, panda, cellPx;
let goalLocked, key, hasKey = false;

/* =====================================================================
   HELPERS — block tree
   ===================================================================== */
function newBlock(type){
  const b = { id: nextId++, t:type };
  if (type === "repeat" || type === "repeatKey") b.body = [];
  if (type === "if"){ b.cond = "front"; b.body = []; }
  if (type === "ifelse"){ b.cond = "front"; b.body = []; b.elseBody = []; }
  if (LOGIC_BLOCKS[type]) { b.cond1 = "pathFront"; b.cond2 = "noFireFront"; b.body = []; b.elseBody = []; }
  return b;
}
function countBlocks(list){
  return list.reduce((a,b)=> a + 1 +
      (b.body ? countBlocks(b.body) : 0) +
      (b.elseBody ? countBlocks(b.elseBody) : 0), 0);
}
function findBlock(list, id){
  for (const b of list){
    if (b.id === id) return b;
    const r = (b.body && findBlock(b.body,id)) ||
              (b.elseBody && findBlock(b.elseBody,id));
    if (r) return r;
  }
  return null;
}
function removeBlock(list, id){
  for (let i=0;i<list.length;i++){
    if (list[i].id === id){ list.splice(i,1); return true; }
    if (list[i].body && removeBlock(list[i].body,id)) return true;
    if (list[i].elseBody && removeBlock(list[i].elseBody,id)) return true;
  }
  return false;
}
function targetList(){
  if (selZone.id === null) return program;
  const b = findBlock(program, selZone.id);
  if (!b){ selZone = {id:null,arm:null}; return program; }
  return selZone.arm === "else" ? b.elseBody : b.body;
}

/* =====================================================================
   RENDER — palette
   ===================================================================== */
const $ = s => document.querySelector(s);

function blockLabel(type, condSel){
  switch(type){
    case "move":   return "avançar";
    case "left":   return 'vire à <span class="tag">esquerda ↺</span>';
    case "right":  return 'vire à <span class="tag">direita ↻</span>';
    case "repeat": return "repetir até <span style='font-size:1rem'>🚩</span>";
    case "repeatKey": return "repetir até <span style='font-size:1rem'>🔑</span>";
    case "if":     return "se existir caminho à " + condSel + " faça";
    case "ifelse": return "se existir caminho à " + condSel + " faça";
    case "ifelseand": return 'se <span class="tag">condição</span> E <span class="tag">condição</span>' + " faça";
    case "ifelsenotor": return 'se NÃO (<span class="tag">condição</span> OU <span class="tag">condição</span>)' + " faça";
  }
}
function renderPalette(){
  //const pal = paletteFor(levelIndex);
  const pal = LEVELS[levelIndex].blocks;
  const el = $("#palette");
  el.innerHTML = "";
  for (const t of pal){
    const d = document.createElement("div");
    d.className = "blk " + t;
    d.innerHTML = blockLabel(t, '<span class="tag">frente ▾</span>') +
      ((t==="ifelse" || LOGIC_BLOCKS[t]) ? '<div class="armlabel" style="margin:.15rem 0 0">…senão faça</div>' : "");
    d.title = "Toque para adicionar";
    d.onclick = () => addBlock(t);
    el.appendChild(d);
  }
}
function addBlock(type){
  if (running) return;
  const lim = LEVELS[levelIndex].limit;
  if (countBlocks(program) >= lim){
    const c = $("#counter");
    c.classList.remove("shake"); void c.offsetWidth; c.classList.add("shake");
    return;
  }
  const b = newBlock(type);
  targetList().push(b);
  if (b.body) selZone = { id:b.id, arm:"body" };   // auto-select inside containers
  renderProgram();
}

/* =====================================================================
   RENDER — program area
   ===================================================================== */
function condSelect(b){
  const s = document.createElement("select");
  s.className = "cond";
  for (const k in CONDS){
    const o = document.createElement("option");
    o.value = k; o.textContent = CONDS[k];
    if (b.cond === k) o.selected = true;
    s.appendChild(o);
  }
  s.onchange = e => { b.cond = e.target.value; };
  s.onclick  = e => e.stopPropagation();
  if (running) s.disabled = true;
  return s;
}
function logicConditionSelect(b, field){
  const s = document.createElement("select");
  s.className = "cond";

  for (const grupo of LOGIC_CONDS){
    const og = document.createElement("optgroup");
    og.label = grupo === LOGIC_CONDS[0] ? "Caminho" : "Fogo";
    for (const [key, label] of Object.entries(grupo)){
      const o = document.createElement("option");
      o.value = key;
      o.textContent = label;
      o.selected = b[field] === key;
      og.appendChild(o);
    }
    s.appendChild(og);
  }

  s.onchange = e => { b[field] = e.target.value; };
  s.onclick = e => e.stopPropagation();
  if (running) s.disabled = true;
  return s;
}
function selectZone(ownerId, arm){
  if (running) return;
  selZone = { id:ownerId, arm };
  renderProgram();
}
function addBar(ownerId, arm, empty){
  const isSel = selZone.id === ownerId && selZone.arm === arm;
  const bar = document.createElement("div");
  bar.className = "addbar" + (isSel ? " sel" : "");
  bar.textContent = isSel ? "✛ novos blocos entram aqui"
                  : empty ? "✛ inserir aqui" : "✛";
  bar.title = "Inserir blocos aqui";
  bar.onclick = e => { e.stopPropagation(); selectZone(ownerId, arm); };
  return bar;
}
function zoneEl(ownerId, arm, list){
  const z = document.createElement("div");
  z.className = "zone";
  if (selZone.id === ownerId && selZone.arm === arm) z.classList.add("sel");
  z.onclick = e => { e.stopPropagation(); selectZone(ownerId, arm); };
  for (const child of list) z.appendChild(blockEl(child, ownerId, arm));
  z.appendChild(addBar(ownerId, arm, list.length === 0));
  return z;
}
function blockEl(b, ownerId, arm){
  const d = document.createElement("div");
  d.className = "blk pblk " + b.t;
  d.dataset.bid = b.id;
  // clicar num bloco simples seleciona a área onde ele está;
  // clicar num bloco-recipiente seleciona o seu interior ("faça")
  d.onclick = e => {
    e.stopPropagation();
    if (b.body) selectZone(b.id, "body");
    else selectZone(ownerId, arm);
  };

  const head = document.createElement("div");
  head.className = "hd";
  if (b.t === "if" || b.t === "ifelse"){
    head.append("se existir caminho à ");
    head.appendChild(condSelect(b));
    head.append(" faça");
  } else if(LOGIC_BLOCKS[b.t]){
    const cfg = LOGIC_BLOCKS[b.t];
    head.append(cfg.neg ? "se NÃO (" : "se ");
    head.appendChild(logicConditionSelect(b, "cond1"));
    head.append(` ${cfg.op === "AND" ? "E" : "OU"} `);
    head.appendChild(logicConditionSelect(b, "cond2"));
    head.append(cfg.neg ? ") faça" : " faça");
  }else {
    head.innerHTML = blockLabel(b.t);
  }
  if (b.body) head.title = "Toque para inserir blocos dentro do faça";
  d.appendChild(head);

  const rm = document.createElement("button");
  rm.className = "rm";
  rm.textContent = "×";
  rm.title = "Remover bloco";

rm.addEventListener("pointerdown", e => {
  const rect = rm.getBoundingClientRect();

  console.log({
    clique: { x: e.clientX, y: e.clientY },
    botao: {
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom
    },
    elemento: document.elementFromPoint(e.clientX, e.clientY)
  });
});

  rm.addEventListener("click", e => {
    e.preventDefault();
    e.stopPropagation();

    if (running) return;

    removeBlock(program, b.id);

    if (selZone.id !== null && !findBlock(program, selZone.id)) {
      selZone = {id:null, arm:null};
    }

    renderProgram();
  });

  d.appendChild(rm);

  if (b.body){
    const arm = document.createElement("div");
    arm.className = "arm";
    arm.appendChild(zoneEl(b.id, "body", b.body));
    d.appendChild(arm);
  }
  if (b.elseBody){
    const lbl = document.createElement("div");
    lbl.className = "armlabel"; lbl.textContent = "senão faça";
    lbl.title = "Toque para inserir blocos dentro do senão";
    lbl.onclick = e => { e.stopPropagation(); selectZone(b.id, "else"); };
    d.appendChild(lbl);
    const arm2 = document.createElement("div");
    arm2.className = "arm";
    arm2.appendChild(zoneEl(b.id, "else", b.elseBody));
    d.appendChild(arm2);
  }
  return d;
}
function renderProgram(){
  const root = $("#progRoot");
  root.innerHTML = "";
  root.classList.toggle("sel", selZone.id === null);
  root.onclick = () => {
    if (running) return;
    selZone = { id:null, arm:null };
    renderProgram();
  };
  if (program.length === 0){
    const h = document.createElement("div");
    h.className = "hintTxt";
    h.textContent = "Seu algoritmo está vazio. Toque nos blocos ao lado para montá-lo!";
    root.appendChild(h);
  } else {
    for (const b of program) root.appendChild(blockEl(b, null, null));
  }
  root.appendChild(addBar(null, null, program.length === 0));
  const n = countBlocks(program), lim = LEVELS[levelIndex].limit;
  const c = $("#counter");
  c.textContent = `Blocos: ${n} / ${lim}`;
  c.classList.toggle("full", n >= lim);
}

/* =====================================================================
   RENDER — board
   ===================================================================== */
function loadLevel(i){
  levelIndex = i;
  goalLocked = key = null;
  const L = LEVELS[i];
  grid = L.grid; rows = grid.length; cols = grid[0].length;
  for (let y=0;y<rows;y++) for (let x=0;x<cols;x++){
    if (grid[y][x] === "S") start = {x,y};
    if (grid[y][x] === "G") goal  = {x,y};
    if (grid[y][x] === "L") goalLocked = {x,y};
    if (grid[y][x] === "K") key = {x,y};
  }
  program = []; selZone = {id:null,arm:null};
  $("#tip").innerHTML = L.tip;
  $("#lvlTitle").textContent = `Fase ${i+1} de ${LEVELS.length}`;
  renderDots(); renderPalette(); renderBoard(); renderProgram();
  $("#btnPrev").disabled = (i === 0);
  $("#btnNext").disabled = (i === LEVELS.length-1);
  resetPanda();
}
function renderDots(){
  const el = $("#dots"); el.innerHTML = "";
  for (let i=0;i<LEVELS.length;i++){
    const d = document.createElement("div");
    d.className = "dot" + (completed.has(i) ? " done":"") + (i === levelIndex ? " cur":"");
    d.textContent = i+1;
    d.title = "Ir para a fase " + (i+1);
    d.onclick = () => { if (!running) loadLevel(i); };
    el.appendChild(d);
  }
}
function isPath(x,y){
  return y>=0 && y<rows && x>=0 && x<cols && grid[y][x] !== "#";
}
function renderBoard(){
  const board = $("#board");
  const avail = Math.min(380, window.innerWidth - 70);
  cellPx = Math.max(26, Math.min(54, Math.floor(avail/cols), Math.floor(380/rows)));
  board.style.setProperty("--cell", cellPx+"px");
  document.documentElement.style.setProperty("--cell", cellPx+"px");
  board.style.gridTemplateColumns = `repeat(${cols}, ${cellPx}px)`;
  board.innerHTML = "";
  for (let y=0;y<rows;y++) for (let x=0;x<cols;x++){
    const c = document.createElement("div");
    c.className = "cell " + (grid[y][x]==="#" ? "wall" : "path");
    if (grid[y][x]==="G"){ c.classList.add("goal"); c.textContent = "🚩"; }
    if (grid[y][x]==="L"){ c.classList.add("key"); c.textContent = "🔒"; }
    if (grid[y][x]==="K"){ c.classList.add("key"); c.textContent = "🔑";}
    if (grid[y][x]==="F"){ c.classList.add("fire"); c.textContent = "🔥";}
    board.appendChild(c);
  }
  updateGoal();
  const p = document.createElement("div");
  p.id = "panda";
  p.innerHTML = "🐼<div id='pArrow'></div>";
  board.appendChild(p);
}
function setPandaView(){
  const p = $("#panda");
  p.style.transitionDuration = (running ? 0.28*speedF() : 0) + "s";
  p.style.left = panda.x*cellPx + "px";
  p.style.top  = panda.y*cellPx + "px";
  $("#pArrow").style.transform =
    `rotate(${panda.d*90}deg) translate(${cellPx*0.30}px,-6px)`;
}
function resetPanda(){
  panda = { x:start.x, y:start.y, d:LEVELS[levelIndex].dir };
  clearHighlights();
  setPandaView();
  hasKey = false;
  updateGoal();
}
function updateGoal(){
  if (!goalLocked) return;          // fase sem chave
  goal = hasKey ? goalLocked : { x:-1, y:-1 };
  const cells = $("#board").children;
  cells[goalLocked.y*cols + goalLocked.x].textContent = hasKey ? "🚩" : "🔒";
  cells[key.y*cols + key.x].textContent = hasKey ? "" : "🔑";
}

/* =====================================================================
   EXECUTION
   ===================================================================== */
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const SPEEDS = [6, 3, 1, 0.6, 0.35];     // 🐢 … 🐇 (multiplicador dos atrasos)
const speedF = () => SPEEDS[+document.querySelector("#speed").value];
async function del(ms){                  // espera sensível à velocidade e ao Parar
  const end = Date.now() + ms*speedF();
  for(;;){
    if (abortFlag) throw STOP;
    const r = end - Date.now();
    if (r <= 0) return;
    await sleep(Math.min(80, r));
  }
}
const WIN="WIN", WALL="WALL", TIRED="TIRED", STOP="STOP", BURNT="BURNT";
let steps = 0;

function clearHighlights(){
  document.querySelectorAll(".pblk.exec").forEach(e=>e.classList.remove("exec"));
}
async function flash(id, ms){
  clearHighlights();
  const el = document.querySelector(`[data-bid="${id}"]`);
  if (el) el.classList.add("exec");
  await del(ms);
}
function ahead(d){
  return { x: panda.x + DIRS[d][0], y: panda.y + DIRS[d][1] };
}
function evaluateLogicCondition(key){
  const m = key.match(/^(no)?(path|fire)(front|right|left)$/i);
  const [, neg, kind, side] = m;
  const dir = (panda.d + { front: 0, right: 1, left: 3 }[side.toLowerCase()]) % 4;
  const n = ahead(dir);
  const v = kind.toLowerCase() === "path"
    ? isPath(n.x, n.y)
    : grid[n.y]?.[n.x] === "F";
  return neg ? !v : v;
}
function evalLogic(b){
  const cfg = LOGIC_BLOCKS[b.t];
  const c1 = evaluateLogicCondition(b.cond1);
  const c2 = evaluateLogicCondition(b.cond2);
  const r = cfg.op === "AND" ? (c1 && c2) : (c1 || c2);
  return cfg.neg ? !r : r;
}
function condOpen(cond){
  let d = panda.d;
  if (cond === "left")  d = (d+3)%4;
  if (cond === "right") d = (d+1)%4;
  const n = ahead(d);
  return isPath(n.x, n.y);
}
function tick(){
  if (abortFlag) throw STOP;
  if (++steps > 300) throw TIRED;
}
async function runSeq(list){
  for (const b of list){
    if (abortFlag) throw STOP;
    await runBlock(b);
  }
}
async function runBlock(b){
  switch (b.t){
    case "move": {
      tick();
      await flash(b.id, 120);
      const n = ahead(panda.d);
      if (!isPath(n.x, n.y)){
        const p = $("#panda");
        p.classList.add("bump");
        await del(320);
        throw WALL;
      }
      panda.x = n.x; panda.y = n.y;
      setPandaView();
      if(grid[panda.y][panda.x] === "F") {
        throw BURNT;
      }
      await del(330);
      // if (key && panda.x === key.x && panda.y === key.y){
      //   hasKey = true;
      //   updateGoal();
      // }
      if (panda.x === goal.x && panda.y === goal.y) throw WIN;
      break;
    }
    case "left": case "right": {
      tick();
      await flash(b.id, 120);
      panda.d = b.t === "left" ? (panda.d+3)%4 : (panda.d+1)%4;
      setPandaView();
      await del(300);
      break;
    }

    case "repeatKey": {
      let guard = 0;
      while (!(panda.x === key.x && panda.y === key.y)){
        if (abortFlag) throw STOP;
        if (++guard > 120) throw TIRED;
        await flash(b.id, 140);
        const before = steps;
        await runSeq(b.body);
        if (steps === before) throw TIRED;   // corpo vazio / sem ação
      }
      hasKey = true;
      updateGoal();
      break;
    }

    case "repeat": {
      let guard = 0;
      while (!(panda.x === goal.x && panda.y === goal.y)){
        if (abortFlag) throw STOP;
        if (++guard > 120) throw TIRED;
        await flash(b.id, 140);
        const before = steps;
        await runSeq(b.body);
        if (steps === before) throw TIRED;   // corpo vazio / sem ação
      }
      break;
    }
    case "if": {
      tick();
      await flash(b.id, 220);
      if (condOpen(b.cond)) await runSeq(b.body);
      break;
    }
    case "ifelse": {
      tick();
      await flash(b.id, 220);
      if (condOpen(b.cond)) await runSeq(b.body);
      else await runSeq(b.elseBody);
      break;
    }
    case "ifelseand":
    case "ifelsenotor": {
      tick();
      await flash(b.id, 220);
      if (evalLogic(b)) await runSeq(b.body);
      else await runSeq(b.elseBody);
      break;
    }
  }
}

async function execute(){
  if (running) return;
  if (program.length === 0){
    showModal("🤔","Algoritmo vazio","Adicione blocos antes de executar!","Ok", hideModal);
    return;
  }
  running = true; abortFlag = false; steps = 0;
  setRunningUI(true);
  resetPanda();
  await sleep(350);
  let result = "end";
  try {
    await runSeq(program);
  } catch(e){
    if (e===WIN || e===WALL || e===TIRED || e===STOP || e===BURNT) result = e;
    else { running=false; setRunningUI(false); throw e; }
  }
  clearHighlights();
  running = false; setRunningUI(false);
  $("#panda").classList.remove("bump");

  if (result === WIN){
    completed.add(levelIndex);
    renderDots();
    if (levelIndex === LEVELS.length-1){
      showModal("🏆","Parabéns, você zerou o jogo!",
        `Você completou as ${LEVELS.length} fases e aprendeu a usar sequências, repetições e condições — a base de todo algoritmo!`,
        "Jogar de novo", ()=>{ hideModal(); completed.clear(); loadLevel(0); });
    } else {
      showModal("🎉","Parabéns!",
        `Você completou a fase ${levelIndex+1} usando ${countBlocks(program)} bloco(s)!`,
        "Próxima fase »", ()=>{ hideModal(); loadLevel(levelIndex+1); });
    }
  } else if (result === WALL){
    showModal("💥","Ai! Bateu na parede…",
      "O panda não conseguiu chegar à bandeira. Revise seu algoritmo e tente outra vez.",
      "Reiniciar fase", ()=>{ hideModal(); resetPanda(); });
  } else if (result === TIRED){
    showModal("😵","O panda cansou!",
      "O algoritmo executou passos demais sem chegar à bandeira. Verifique o que está dentro do repetir.",
      "Reiniciar fase", ()=>{ hideModal(); resetPanda(); });
  } else if (result === BURNT) {
    showModal("🥺","O panda se queimou!",
      "O panda passou por um foco de incêndio. Tente desviar das chamas para que o panda chege em segurança.",
      "Reiniciar fase", ()=>{ hideModal(); resetPanda(); });
  } else if (result === STOP){
    resetPanda();
  } else { // ended without reaching goal
    showModal("😕","Quase lá…",
      "O algoritmo terminou, mas o panda não chegou à bandeira. Faltam alguns passos!",
      "Reiniciar fase", ()=>{ hideModal(); resetPanda(); });
  }
}

  function setRunningUI(on){
  $("#btnRun").disabled = on;
  $("#btnClear").disabled = on;
  $("#btnStop").style.display = on ? "inline-block":"none";
  renderDifficulty();
  renderProgram();
}

/* =====================================================================
   MODAL + buttons
   ===================================================================== */
function showModal(emo,title,msg,btn,cb){
  $("#mEmo").textContent = emo;
  $("#mTitle").textContent = title;
  $("#mMsg").textContent = msg;
  const b = $("#mBtn");
  b.textContent = btn; b.onclick = cb;
  $("#overlay").classList.add("show");
}
function hideModal(){ $("#overlay").classList.remove("show"); }

$("#btnPrev").onclick = ()=>{ if (!running && levelIndex > 0) loadLevel(levelIndex-1); };
$("#btnNext").onclick = ()=>{ if (!running && levelIndex < LEVELS.length-1) loadLevel(levelIndex+1); };
$("#btnRun").onclick = execute;
$("#btnStop").onclick = ()=>{ abortFlag = true; };
$("#btnClear").onclick = ()=>{
  if (running) return;
  program = []; selZone = {id:null,arm:null};
  renderProgram(); resetPanda();
};

window.addEventListener("resize", ()=>{ renderBoard(); setPandaView(); });

renderDifficulty();
loadLevel(0);