/* ========== 孤岛绮谭 · 纯前端引擎 ========== */

// ─── 玩家状态（localStorage持久化）───
let STATE = {
  nickname: '',
  currentScene: 'scene_1_1',
  currentMoment: 0,
  affections: { '林知意':0,'沈月盈':0,'顾海棠':0,'赵无双':0,'苏晚晴':0,'白秋璃':0 },
  clues: [],
  risk: 0,
  marks: {},        // 信任/调查/选择标记
  choiceLog: []
};

// ─── DOM 引用 ───
const $titleScreen  = document.getElementById('title-screen');
const $gameScreen   = document.getElementById('game-screen');
const $sceneLabel   = document.getElementById('scene-label');
const $chapterLabel = document.getElementById('chapter-label');
const $avatarWrap   = document.getElementById('avatar-wrap');
const $avatarImg    = document.getElementById('avatar-img');
const $speakerName  = document.getElementById('speaker-name');
const $dialogText   = document.getElementById('dialog-text');
const $dialogHint   = document.getElementById('dialog-hint');
const $choicesOverlay = document.getElementById('choices-overlay');
const $choicesInner = document.getElementById('choices-inner');
const $dialogBox    = document.getElementById('dialog-box');
const $saveMenu     = document.getElementById('save-menu');
const $saveMenuTitle = document.getElementById('save-menu-title');
const $saveSlots    = document.getElementById('save-slots');
const $bgmBtn       = document.getElementById('bgm-btn');
const $autoBtn      = document.getElementById('auto-btn');
const $nicknameInput = document.getElementById('nickname-input');

// ─── 运行时状态 ───
let currentScene = null;
let currentMomentIdx = 0;
let isAutoMode = false; let autoTimer = null;
let bgmAudio = null; let bgmPlaying = true;
let isTyping = false; let typeTimer = null; let fullText = '';

// ─── 数据查找 ───
function findScene(sceneId) {
  for (const ch of Object.values(GAME_DATA)) {
    for (const s of ch.scenes) { if (s.id === sceneId) return s; }
  }
  return null;
}

// ─── 场景加载 ───
function loadScene(sceneId) {
  const scene = findScene(sceneId);
  if (!scene) { $dialogText.textContent = '场景加载失败：' + sceneId; return; }
  currentScene = scene;
  currentMomentIdx = 0;
  STATE.currentScene = sceneId;
  STATE.currentMoment = 0;
  saveState();
  $sceneLabel.textContent = scene.name || '';
  $chapterLabel.textContent = scene.chapter ? '第' + scene.chapter + '章' : '';
  $choicesOverlay.style.display = 'none';
  $choicesInner.innerHTML = '';
  hideAvatar();
  if (scene.bgm) playBGM(scene.bgm);
  showNextMoment();
}

// ─── 时刻推进 ───
function showNextMoment() {
  if (!currentScene?.moments) return;
  hideAvatar();
  if (currentMomentIdx >= currentScene.moments.length) {
    if (currentScene.next_scene) { loadScene(currentScene.next_scene); return; }
    $dialogHint.style.display = 'none';
    $speakerName.textContent = '';
    $dialogText.textContent = currentScene.is_ending ? '（结局）\n\n感谢游玩。' : '（本章结束）';
    hideAvatar(); return;
  }
  const moment = currentScene.moments[currentMomentIdx];
  currentMomentIdx++;
  STATE.currentMoment = currentMomentIdx;
  $choicesOverlay.style.display = 'none';
  $choicesInner.innerHTML = '';
  switch (moment.type) {
    case 'narration': showNarration(moment); break;
    case 'dialogue': showDialogue(moment); break;
    case 'choice': showChoice(moment); return;
    default: showNextMoment();
  }
}

function showNarration(m) { $speakerName.textContent = ''; hideAvatar(); typeText(m.text); }
function showDialogue(m) { $speakerName.textContent = m.speaker; showAvatar(m.speaker, m.expression); typeText(m.text); }

// ─── 选择处理 ───
function showChoice(moment) {
  clearTyping();
  $speakerName.textContent = '';
  $dialogText.textContent = moment.prompt || '请选择：';
  $dialogHint.style.display = 'none';
  hideAvatar();
  $choicesOverlay.style.display = 'flex';
  $choicesInner.innerHTML = '';
  moment.options.forEach((opt, i) => {
    const btn = document.createElement('button');
    btn.className = 'choice-btn';
    btn.innerHTML = '<span class="choice-key">' + String.fromCharCode(65+i) + '</span>' + opt.text;
    btn.onclick = () => applyChoice(opt);
    $choicesInner.appendChild(btn);
  });
}

function applyChoice(opt) {
  // 好感度
  for (const [char, delta] of Object.entries(opt.affections || {})) {
    STATE.affections[char] = Math.min(100, Math.max(0, (STATE.affections[char]||0) + delta));
  }
  // 线索
  for (const c of (opt.clues || [])) { if (!STATE.clues.includes(c)) STATE.clues.push(c); }
  // 风险
  STATE.risk = Math.min(100, Math.max(0, STATE.risk + (opt.risk || 0)));
  // 标记
  for (const m of (opt.marks || [])) { Object.assign(STATE.marks, m); }
  // 记录
  STATE.choiceLog.push({ scene: STATE.currentScene, choice: opt.text?.slice(0,40) });
  saveState();
  if (opt.next) loadScene(opt.next);
}

// ─── 存档/读档(localStorage) ───
function saveState() {
  try { localStorage.setItem('gudao_state', JSON.stringify(STATE)); } catch(e){}
}
function loadState() {
  try {
    const raw = localStorage.getItem('gudao_state');
    if (raw) STATE = JSON.parse(raw);
  } catch(e){}
}

// ─── 存档槽位(5个) ───
function getSaves() {
  try { return JSON.parse(localStorage.getItem('gudao_saves') || '[]'); } catch(e) { return []; }
}
function setSaves(arr) { localStorage.setItem('gudao_saves', JSON.stringify(arr)); }

let saveMode = 'save';
function openSaveMenu() { saveMode='save'; $saveMenuTitle.textContent='存档'; renderSlots(); $saveMenu.classList.add('active'); }
function openLoadMenu() { saveMode='load'; $saveMenuTitle.textContent='读档'; renderSlots(); $saveMenu.classList.add('active'); }
function closeSaveMenu() { $saveMenu.classList.remove('active'); }

function renderSlots() {
  const saves = getSaves();
  $saveSlots.innerHTML = '';
  for (let s=0; s<5; s++) {
    const sv = saves.find(x => x.slot===s);
    const div = document.createElement('div'); div.className='save-slot';
    div.innerHTML = '<span class="slot-num">槽 '+(s+1)+'</span>' +
      '<span class="slot-info">' + (sv ? sv.sceneName + ' · ' + (sv.date||'') : '—— 空 ——') + '</span>' +
      '<button onclick="handleSlot('+s+')">' + (saveMode==='save'?'保存':'读取') + '</button>';
    $saveSlots.appendChild(div);
  }
}

function handleSlot(slot) {
  const saves = getSaves();
  if (saveMode === 'save') {
    const now = new Date();
    saves[slot] = { slot, state: JSON.parse(JSON.stringify(STATE)), sceneName: currentScene?.name||'', date: now.toLocaleString('zh-CN') };
    setSaves(saves);
    renderSlots();
    alert('已保存到槽位 '+(slot+1));
  } else {
    const sv = saves.find(x => x.slot===slot);
    if (!sv) { alert('该槽位无存档'); return; }
    STATE = JSON.parse(JSON.stringify(sv.state));
    saveState();
    closeSaveMenu();
    loadScene(STATE.currentScene);
  }
}

// ─── 标题画面 ───
function showTitle() { $titleScreen.classList.add('active'); $gameScreen.classList.remove('active'); $nicknameInput.focus(); }
$nicknameInput.addEventListener('keydown', e => { if (e.key==='Enter') startGame(); });

function startGame() {
  const nick = $nicknameInput.value.trim();
  if (!nick) { $nicknameInput.focus(); return; }
  loadState();
  if (!STATE.nickname || STATE.nickname !== nick) {
    STATE = { nickname: nick, currentScene:'scene_1_1', currentMoment:0,
      affections:{'林知意':0,'沈月盈':0,'顾海棠':0,'赵无双':0,'苏晚晴':0,'白秋璃':0},
      clues:[], risk:0, marks:{}, choiceLog:[] };
    saveState();
  }
  $titleScreen.classList.remove('active');
  $gameScreen.classList.add('active');
  loadScene(STATE.currentScene);
}

// ─── BGM ───
function playBGM(filename) {
  if (!filename) return;
  if (bgmAudio) { if (bgmAudio.src.includes(encodeURI(filename)) && !bgmAudio.paused) return; bgmAudio.pause(); bgmAudio=null; }
  bgmAudio = new Audio('bgm/'+encodeURI(filename));
  bgmAudio.loop=true; bgmAudio.volume=0.35;
  if (bgmPlaying) bgmAudio.play().catch(e=>console.log('BGM:',e));
}
function toggleBGM() { bgmPlaying=!bgmPlaying; $bgmBtn.classList.toggle('muted',!bgmPlaying); if(bgmAudio){ if(bgmPlaying)bgmAudio.play().catch(()=>{}); else bgmAudio.pause(); } }

// ─── 头像 ───
const EXPR_FILES = {
  '平静':'平静','思考':'思考','微笑':'微笑','坚定':'坚定','疲惫':'疲惫','放空':'放空','认真':'认真','决然':'决然',
  '浅笑':'浅笑','冷淡':'被冒犯冷淡','无措':'被人关心无措','授课':'授课中','冷静':'冷静思考','独疲':'独处时疲惫',
  '安静':'安静','惊叹':'惊叹','羞涩':'羞涩','勇敢':'勇敢坚定','害怕':'害怕:悲伤',
  '不屑':'不屑','真心':'真心的笑','戏装':'戏装扮相','别扭':'别扭害羞','护崽':'温柔对待孩子','狠厉':'被威胁的狠戾',
  '妩媚':'微笑','吐烟':'吐烟放空','独处':'独处放空','盯人':'盯人试探','失态':'短暂失态','脆弱':'触动后脆弱',
  '观察':'观察','果断':'下令果断','不舍':'不舍决然','隐忍':'隐忍关切','触动':'触动后柔和','理想':'谈论理想坚定',
  '戏谑':'玩味戏谑笑','阴冷':'阴冷','空白':'安静空白','失控':'短暂失控','凑近':'突然凑近','轻描':'轻描淡写',
  '警觉':'警觉戒备','愤怒':'压抑愤怒','温柔':'温柔浅笑',
};
const CHAR_DEFAULT = { '林知意':'冷静','沈月盈':'微笑','顾海棠':'不屑','赵无双':'妩媚','苏晚晴':'观察','白秋璃':'戏谑','苏清音':'平静' };

function showAvatar(character, expression) {
  let fn = null;
  if (expression) fn = EXPR_FILES[expression] || expression;
  else if (CHAR_DEFAULT[character]) fn = EXPR_FILES[CHAR_DEFAULT[character]];
  if (fn) {
    const p = 'portraits/'+character+'/'+fn+'.png';
    $avatarImg.src = p;
    $avatarImg.onerror = () => { $avatarImg.src='portraits/'+character+'/full.png'; $avatarImg.onerror=()=>hideAvatar(); };
    $avatarImg.onload = () => { $avatarWrap.style.display='block'; };
    return;
  }
  $avatarImg.src = 'portraits/'+character+'/full.png';
  $avatarImg.onerror = () => hideAvatar();
  $avatarImg.onload = () => { $avatarWrap.style.display='block'; };
}
function hideAvatar() { $avatarWrap.style.display='none'; $avatarImg.src=''; }

// ─── 打字特效 ───
function typeText(text) { clearTyping(); fullText=text; $dialogText.textContent=''; $dialogHint.style.display='none'; isTyping=true; let idx=0; const sp=33;
  function tick(){ if(idx<fullText.length){ $dialogText.textContent+=fullText[idx]; idx++; $dialogText.scrollTop=$dialogText.scrollHeight; typeTimer=setTimeout(tick,sp); } else { isTyping=false; typeTimer=null; $dialogHint.style.display='block'; if(isAutoMode) autoTimer=setTimeout(advance,2200); } }
  tick(); }
function clearTyping() { if(typeTimer){clearTimeout(typeTimer);typeTimer=null;} isTyping=false; clearTimeout(autoTimer); }
function skipTyping() { if(isTyping){clearTyping();$dialogText.textContent=fullText;$dialogHint.style.display='block';if(isAutoMode)autoTimer=setTimeout(advance,2200);} }
function advance() { clearTyping(); if(currentMomentIdx>=(currentScene?.moments?.length||0)){ if(currentScene?.next_scene){loadScene(currentScene.next_scene);return;} } showNextMoment(); }

// ─── 点击/键盘 ───
$dialogBox.addEventListener('click', e => { if(e.target.closest('.top-buttons'))return; if($choicesOverlay.style.display==='flex')return; if(isTyping)skipTyping(); else {clearTimeout(autoTimer);advance();} });
document.getElementById('stage')?.addEventListener('click', e => { if(e.target.closest('.top-buttons'))return; if($choicesOverlay.style.display==='flex')return; if(isTyping)skipTyping(); else {clearTimeout(autoTimer);advance();} });
function toggleAuto() { isAutoMode=!isAutoMode; $autoBtn.classList.toggle('auto-on',isAutoMode); $autoBtn.textContent=isAutoMode?'⏭':'⏭'; if(!isAutoMode)clearTimeout(autoTimer); else if(!isTyping&&$choicesOverlay.style.display!=='flex'){autoTimer=setTimeout(advance,2200);} }

document.addEventListener('keydown', e => {
  if($saveMenu.classList.contains('active')){ if(e.key==='Escape')closeSaveMenu(); return; }
  if($titleScreen.classList.contains('active'))return;
  switch(e.key){
    case ' ':case 'Enter': e.preventDefault(); if($choicesOverlay.style.display==='flex')return; if(isTyping)skipTyping(); else {clearTimeout(autoTimer);advance();} break;
    case '1':case '2':case '3':case '4':case '5':case '6':case '7':case '8':case '9': if($choicesOverlay.style.display==='flex'){ e.preventDefault(); const idx=parseInt(e.key)-1; const btns=$choicesInner.querySelectorAll('.choice-btn'); if(btns[idx])btns[idx].click(); } break;
    case 'a': e.preventDefault(); toggleAuto(); break;
    case 's': if(!e.ctrlKey&&!e.metaKey){e.preventDefault();openSaveMenu();} break;
    case 'l': if(!e.ctrlKey&&!e.metaKey){e.preventDefault();openLoadMenu();} break;
    case 'm': toggleBGM(); break;
  }
});

// ─── 启动 ───
showTitle();
