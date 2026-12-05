// ═══════════════════════════════════════════════════════════════════════════════
// EDITOR
// ═══════════════════════════════════════════════════════════════════════════════
let editorSelectedId = null, editingPairId = null, editingPairIsNew = false;
let seqItems = [];
let simModalImage = null;
let simModalVideo = null;
let simModalAudio = null;
let editingItemIdx = -1;
let _pairModalOpenedAt = 0;
let _seqItemModalOpenedAt = 0;
let pendingOverrideCallback = null;
let simCharStyles = [];
let simCharSel = new Set();
let _simTextPrev = '';
let simItemLevel = { color: '#1a1a1a', fontSize: 32, fontFamily: 'Arial', textTransform: 'none', fontWeight: 'normal', fontStyle: 'normal' };
const collapsedFolders = new Set();
let _editorFoldersInitialized = false;
function getSelectedEx() { return exercises.find(e => e.id === editorSelectedId) || null; }


function initEditor() {
  if (editorSelectedId === null && exercises.length > 0) editorSelectedId = exercises[0].id;
  // Dossiers repliés par défaut à l'ouverture de l'éditeur (une seule fois par session),
  // pour garder la liste lisible ; l'utilisateur reste libre de les déplier ensuite.
  if (!_editorFoldersInitialized) {
    _editorFoldersInitialized = true;
    folders.forEach(f => collapsedFolders.add(f.id));
  }
  renderSidebar();
  renderExerciseEditor();
}

function renderSidebar() {
  const list = document.getElementById('exercise-list');
  list.innerHTML = '';
  if (exercises.length === 0 && folders.length === 0) {
    list.innerHTML = '<div style="padding:16px;color:var(--text-3);font-size:0.8rem;text-align:center">Aucun exercice</div>';
    return;
  }
  const knownFolderIds = new Set(folders.map(f => f.id));
  const byFolder = {};
  exercises.forEach(ex => {
    const k = (ex.folderId && knownFolderIds.has(ex.folderId)) ? ex.folderId : '__none__';
    (byFolder[k]||(byFolder[k]=[])).push(ex);
  });

  folders.forEach(folder => {
    const exList = byFolder[folder.id] || [];
    const isCollapsed = collapsedFolders.has(folder.id);

    // Folder header
    const header = document.createElement('div');
    header.className = 'folder-header';
    const toggle = document.createElement('span');
    toggle.className = 'folder-toggle' + (isCollapsed ? ' collapsed' : '');
    toggle.textContent = '▾';
    const nameSpan = document.createElement('span');
    nameSpan.className = 'folder-name';
    nameSpan.dataset.folderId = folder.id;
    nameSpan.textContent = folder.name;
    const countSpan = document.createElement('span');
    countSpan.className = 'pair-count';
    countSpan.textContent = exList.length;
    const delBtn = document.createElement('button');
    delBtn.className = 'folder-del-btn'; delBtn.title = 'Supprimer le dossier'; delBtn.textContent = '✕';
    delBtn.addEventListener('click', e => {
      e.stopPropagation();
      if (!confirm('Supprimer le dossier "' + folder.name + '" ? Les exercices seront conservés sans dossier.')) return;
      exercises.forEach(ex => { if (ex.folderId === folder.id) ex.folderId = null; });
      folders = folders.filter(f => f.id !== folder.id);
      saveFolders(); saveExercises(); renderSidebar(); renderFolderSelect();
    });
    const fi = folders.indexOf(folder);
    const { wrap: mvWrap, up: upBtn, dn: dnBtn } = makeReorderBtns(
      e => { e.stopPropagation(); moveFolder(folder.id, -1); },
      e => { e.stopPropagation(); moveFolder(folder.id,  1); }
    );
    setReorderDisabled(upBtn, fi === 0);
    setReorderDisabled(dnBtn, fi === folders.length - 1);
    header.append(toggle, nameSpan, countSpan, mvWrap, delBtn);
    header.addEventListener('click', e => {
      if (e.target === delBtn || e.target === nameSpan || mvWrap.contains(e.target)) return;
      if (collapsedFolders.has(folder.id)) collapsedFolders.delete(folder.id); else collapsedFolders.add(folder.id);
      renderSidebar();
    });
    // Rename on double-click
    nameSpan.addEventListener('dblclick', e => {
      e.stopPropagation();
      nameSpan.contentEditable = 'true'; nameSpan.focus();
      const range = document.createRange(); range.selectNodeContents(nameSpan);
      window.getSelection().removeAllRanges(); window.getSelection().addRange(range);
    });
    nameSpan.addEventListener('blur', () => {
      nameSpan.contentEditable = 'false';
      const newName = nameSpan.textContent.trim() || folder.name;
      folder.name = newName; nameSpan.textContent = newName;
      saveFolders(); renderFolderSelect();
    });
    nameSpan.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); nameSpan.blur(); }
      e.stopPropagation();
    });
    list.appendChild(header);

    // Exercises in folder
    if (!isCollapsed) exList.forEach(ex => list.appendChild(makeExerciseItem(ex, true)));
  });

  // Uncategorized
  const uncategorized = byFolder['__none__'] || [];
  if (folders.length > 0 && uncategorized.length > 0) {
    const label = document.createElement('div');
    label.className = 'no-folder-label'; label.textContent = 'Sans dossier';
    list.appendChild(label);
  }
  uncategorized.forEach(ex => list.appendChild(makeExerciseItem(ex, folders.length > 0)));
}

function makeExerciseItem(ex, indented) {
  const div = document.createElement('div');
  div.className = 'exercise-item' + (ex.id === editorSelectedId ? ' active' : '') + (indented ? ' in-folder' : '');
  const nameSpan = document.createElement('span');
  nameSpan.textContent = ex.name;
  nameSpan.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1';
  const peers = exercises.filter(e => (e.folderId || null) === (ex.folderId || null));
  const pi = peers.indexOf(ex);
  const { wrap, up, dn } = makeReorderBtns(
    e => { e.stopPropagation(); moveExercise(ex.id, -1); },
    e => { e.stopPropagation(); moveExercise(ex.id,  1); }
  );
  up.disabled = (pi === 0);
  dn.disabled = (pi === peers.length - 1);
  const countSpan = document.createElement('span');
  countSpan.className = 'pair-count';
  countSpan.textContent = ex.type === 'gonogo' ? (ex.trials||[]).length : (ex.pairs||[]).length;
  div.append(nameSpan, wrap, countSpan);
  div.addEventListener('click', () => { editorSelectedId = ex.id; renderSidebar(); renderExerciseEditor(); });
  return div;
}

function moveExercise(exId, dir) {
  const ex = exercises.find(e => e.id === exId);
  if (!ex) return;
  const peers = exercises.filter(e => (e.folderId || null) === (ex.folderId || null));
  const pi = peers.indexOf(ex), pj = pi + dir;
  if (pj < 0 || pj >= peers.length) return;
  const gi = exercises.indexOf(ex), gj = exercises.indexOf(peers[pj]);
  [exercises[gi], exercises[gj]] = [exercises[gj], exercises[gi]];
  saveExercises(); renderSidebar();
}

function moveFolder(folderId, dir) {
  const fi = folders.findIndex(f => f.id === folderId);
  const fj = fi + dir;
  if (fj < 0 || fj >= folders.length) return;
  [folders[fi], folders[fj]] = [folders[fj], folders[fi]];
  saveFolders(); renderSidebar();
}

function renderFolderSelect() {
  const select = document.getElementById('exercise-folder');
  if (!select) return;
  select.innerHTML = '<option value="">— Sans dossier —</option>';
  folders.forEach(f => {
    const opt = document.createElement('option');
    opt.value = f.id; opt.textContent = f.name;
    select.appendChild(opt);
  });
  const ex = getSelectedEx();
  if (ex) select.value = ex.folderId || '';
}

function renderExerciseEditor() {
  const ex = getSelectedEx();
  document.getElementById('editor-empty-state').style.display = ex ? 'none'  : 'block';
  document.getElementById('exercise-editor').style.display    = ex ? 'block' : 'none';
  if (!ex) return;

  document.getElementById('exercise-name').value        = ex.name;
  document.getElementById('exercise-instruction').value = ex.instruction || '';
  document.getElementById('exercise-type').value        = ex.type || 'sequence';

  const isGoNoGo = (ex.type === 'gonogo');
  document.getElementById('sequence-editor-section').style.display = isGoNoGo ? 'none' : '';
  document.getElementById('gonogo-editor').style.display            = isGoNoGo ? ''     : 'none';

  // Séquence-specific settings (hide in gonogo)
  document.getElementById('exercise-default-duration').value       = ex.defaultDisplayDuration != null ? (ex.defaultDisplayDuration / 1000) : '';
  document.getElementById('exercise-pause-between').checked        = !!ex.pauseBetweenPairs;
  document.getElementById('exercise-pause-duration').value         = ex.pauseDuration != null ? (ex.pauseDuration / 1000) : 5;
  document.getElementById('pause-duration-row').style.display      = ex.pauseBetweenPairs ? '' : 'none';

  if (isGoNoGo) {
    document.getElementById('gonogo-default-duration').value = ex.defaultTrialDuration != null ? (ex.defaultTrialDuration / 1000) : 1;
    document.getElementById('gonogo-iti').value              = ex.iti != null ? (ex.iti / 1000) : 0.5;
    document.getElementById('gonogo-show-feedback').checked  = ex.showFeedback !== false;
    document.getElementById('gonogo-example-count').value    = ex.exampleTrialCount || 0;
    document.getElementById('gonogo-trial-count').textContent = (ex.trials || []).length;
    renderGoNoGoTrialsList(ex);
  } else {
    document.getElementById('exercise-example-count').value = ex.exampleCount || 0;
    document.getElementById('pair-count-badge').textContent = (ex.pairs || []).length;
    renderFolderSelect();
    renderPairsList(ex);
  }
  renderFolderSelect();
}

function renderPairsList(ex) {
  const list = document.getElementById('pairs-list');
  list.innerHTML = '';
  const exampleCount = Math.min(ex.exampleCount || 0, (ex.pairs||[]).length);
  (ex.pairs||[]).forEach((pair, i) => {
    const isExample = i < exampleCount;
    const row = document.createElement('div');
    row.className = 'pair-row' + (isExample ? ' pair-row--example' : '');
    const numBadge = document.createElement('span');
    numBadge.className = 'pair-num-badge';
    numBadge.textContent = i + 1;
    const exampleTag = document.createElement('span');
    exampleTag.className = 'badge pair-example-tag';
    exampleTag.textContent = 'Exemple';
    exampleTag.style.display = isExample ? '' : 'none';
    const preview = document.createElement('div');
    preview.className = 'pair-preview';

    // All pairs are sequences — show item chips + question summary
    const items = pair.items || [];
    const isMobile = window.innerWidth <= 640;
    items.slice(0, 4).forEach(item => {
      const chip = document.createElement('div');
      chip.className = 'pair-item-preview';
      const chipW = isMobile ? 56 : 38;
      chip.style.cssText = `width:${chipW}px;height:38px;min-height:0;overflow:hidden;flex:none;display:flex;align-items:center;justify-content:center;white-space:nowrap`;
      const itemObj = typeof item === 'string' ? {type:'text',text:item} : item;
      applyItemStyle(chip, itemObj);
      if (itemObj.type === 'arrow') {
        // Cap arrow glyph so it always fits inside the 38px-tall box
        chip.style.fontSize = Math.min(parseFloat(chip.style.fontSize) || 72, 26) + 'px';
      } else if (isMobile) {
        chip.style.fontSize = Math.min(parseFloat(chip.style.fontSize) || 32, 13) + 'px';
      }
      preview.appendChild(chip);
    });
    if (items.length > 4) {
      const more = document.createElement('span');
      more.style.cssText = 'font-size:0.72rem;color:var(--text-3);flex:none';
      more.textContent = '+' + (items.length - 4);
      preview.appendChild(more);
    }
    const lbl = document.createElement('span');
    lbl.style.cssText = 'font-size:0.76rem;color:var(--text-3);margin-left:6px;font-family:var(--font-mono)';
    const questions = pair.questions || [];
    let durLabel;
    if (pair.skipDisplay) {
      durLabel = 'Direct';
    } else if (pair.useExerciseDefault) {
      const exDur = ex.defaultDisplayDuration;
      durLabel = exDur == null ? 'Défaut' : 'Défaut (' + formatExerciseDuration(exDur) + ')';
    } else {
      const dur = pair.displayDuration != null ? pair.displayDuration : 1000;
      durLabel = (dur / 1000) + ' s';
    }
    lbl.textContent = durLabel + ' · ' + questions.length + 'q';
    preview.appendChild(lbl);

    const audioUrls = items
      .filter(it => typeof it === 'object' && it.audioUrl)
      .map(it => it.audioUrl);
    if (audioUrls.length > 0) {
      const soundBtn = document.createElement('button');
      soundBtn.className = 'pair-sound-btn';
      soundBtn.title = 'Rejouer le son';
      soundBtn.textContent = '🔊';
      soundBtn.addEventListener('click', e => {
        e.stopPropagation();
        if (soundBtn.classList.contains('playing')) { stopAudio(); soundBtn.classList.remove('playing'); soundBtn.textContent = '🔊'; return; }
        soundBtn.classList.add('playing'); soundBtn.textContent = '🔉';
        const remaining = [...audioUrls];
        function playNext() {
          if (remaining.length === 0) { soundBtn.classList.remove('playing'); soundBtn.textContent = '🔊'; return; }
          playAudioUrl(remaining.shift(), playNext);
        }
        playNext();
      });
      preview.appendChild(soundBtn);
    }

    const actions = document.createElement('div');
    actions.className = 'pair-actions';
    const editBtn      = makePairBtn('✏','edit',  'Modifier',   () => openPairModal(pair.id));
    const duplicateBtn = makePairBtn('⧉','',     'Dupliquer',  () => duplicatePair(pair.id));
    const { wrap: mvWrap, up: upBtn, dn: downBtn } = makeReorderBtns(
      () => movePair(pair.id, -1),
      () => movePair(pair.id,  1)
    );
    upBtn.disabled   = (i === 0);
    downBtn.disabled = (i === ex.pairs.length - 1);
    const deleteBtn  = makePairBtn('✕','delete','Supprimer',  () => deletePair(pair.id));
    actions.append(editBtn, duplicateBtn, mvWrap, deleteBtn);
    row.append(numBadge, exampleTag, preview, actions);
    list.appendChild(row);
  });
}

function makePairBtn(icon, cls, title, handler) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'pair-action-btn'+(cls?' '+cls:''); btn.title = title; btn.textContent = icon;
  btn.addEventListener('click', handler); return btn;
}

document.getElementById('btn-new-folder').addEventListener('click', () => {
  const folder = { id: newId('fold'), name: 'Nouveau dossier' };
  folders.push(folder); saveFolders(); renderSidebar(); renderFolderSelect();
  setTimeout(() => {
    const nameEl = document.querySelector('.folder-name[data-folder-id="' + folder.id + '"]');
    if (!nameEl) return;
    nameEl.contentEditable = 'true'; nameEl.focus();
    const range = document.createRange(); range.selectNodeContents(nameEl);
    window.getSelection().removeAllRanges(); window.getSelection().addRange(range);
  }, 50);
});

document.getElementById('exercise-folder').addEventListener('change', () => {
  const ex = getSelectedEx(); if (!ex) return;
  ex.folderId = document.getElementById('exercise-folder').value || null;
  saveExercises(); renderSidebar();
});

document.getElementById('exercise-type').addEventListener('change', () => {
  const ex = getSelectedEx(); if (!ex) return;
  const newType = document.getElementById('exercise-type').value;
  if (newType === ex.type) return;
  if (newType === 'gonogo' && !ex.trials) ex.trials = [];
  if (newType !== 'gonogo' && !ex.pairs) ex.pairs = [];
  ex.type = newType;
  saveExercises();
  renderExerciseEditor();
});

document.getElementById('btn-new-exercise').addEventListener('click', () => {
  const ex = { id: newId('ex'), name: 'Nouvel exercice', instruction: '', pairs: [], folderId: null, defaultDisplayDuration: 3000 };
  exercises.push(ex); saveExercises();
  editorSelectedId = ex.id; renderSidebar(); renderExerciseEditor();
  setTimeout(() => { const i = document.getElementById('exercise-name'); i.focus(); i.select(); }, 50);
});

document.getElementById('exercise-name').addEventListener('input', () => {
  const ex = getSelectedEx(); if (!ex) return;
  ex.name = document.getElementById('exercise-name').value;
  saveExercises(); renderSidebar();
});

document.getElementById('exercise-instruction').addEventListener('input', () => {
  const ex = getSelectedEx(); if (!ex) return;
  ex.instruction = document.getElementById('exercise-instruction').value;
  saveExercises();
});

document.getElementById('exercise-default-duration').addEventListener('input', () => {
  const ex = getSelectedEx(); if (!ex) return;
  const val = parseFloat(document.getElementById('exercise-default-duration').value);
  ex.defaultDisplayDuration = (!isNaN(val) && val >= 0) ? Math.round(val * 1000) : null;
  saveExercises();
  renderPairsList(ex);
});

document.getElementById('exercise-pause-between').addEventListener('change', function() {
  const ex = getSelectedEx(); if (!ex) return;
  ex.pauseBetweenPairs = this.checked;
  document.getElementById('pause-duration-row').style.display = this.checked ? '' : 'none';
  saveExercises();
});

document.getElementById('exercise-pause-duration').addEventListener('input', () => {
  const ex = getSelectedEx(); if (!ex) return;
  const val = parseFloat(document.getElementById('exercise-pause-duration').value);
  ex.pauseDuration = (!isNaN(val) && val >= 1) ? Math.round(val * 1000) : 5000;
  saveExercises();
});

document.getElementById('exercise-example-count').addEventListener('input', () => {
  const ex = getSelectedEx(); if (!ex) return;
  const val = parseInt(document.getElementById('exercise-example-count').value, 10);
  ex.exampleCount = (!isNaN(val) && val >= 0) ? val : 0;
  saveExercises();
  renderPairsList(ex);
});

document.getElementById('btn-duplicate-exercise').addEventListener('click', () => {
  const ex = getSelectedEx(); if (!ex) return;
  const copy = JSON.parse(JSON.stringify(ex));
  copy.id = newId('ex');
  copy.name = copy.name + ' (copie)';
  (copy.pairs  || []).forEach(p => { p.id = newId('pair'); });
  (copy.trials || []).forEach(t => { t.id = newId('trial'); });
  exercises.push(copy);
  editorSelectedId = copy.id;
  try { saveExercises(); } catch(e) { exercises.pop(); editorSelectedId = ex.id; return; }
  renderSidebar(); renderExerciseEditor();
});

document.getElementById('btn-delete-exercise').addEventListener('click', () => {
  const ex = getSelectedEx(); if (!ex) return;
  if (!confirm('Supprimer l\'exercice "' + ex.name + '" et toutes ses paires ?')) return;
  exercises = exercises.filter(e => e.id !== editorSelectedId);
  // Les pauses de cet exercice ne pourraient plus être reprises : on les retire aussi.
  if (pausedExercises.some(p => p.exerciseId === ex.id)) {
    pausedExercises = pausedExercises.filter(p => p.exerciseId !== ex.id);
    savePausedExercises();
  }
  editorSelectedId = exercises.length > 0 ? exercises[0].id : null;
  saveExercises(); renderSidebar(); renderExerciseEditor();
});

document.getElementById('btn-add-pair').addEventListener('click', () => {
  const ex = getSelectedEx(); if (!ex) return;
  const pair = { id: newId('pair'), type: 'sequence',
    items: [{type:'text',text:'',color:'#1a1a1a',fontSize:32,fontFamily:'Arial',textTransform:'none',imageUrl:null,videoUrl:null,audioUrl:null}],
    displayDuration: null, useExerciseDefault: true, visibilityMode: 'always_show', displayLayout: 'row',
    questions: [{questionText:'',type:'choice',choices:['',''],correctIndices:[0],showOnRetry:true,allowRetry:true,itemOverrides:[]}] };
  if (!ex.pairs) ex.pairs = [];
  ex.pairs.push(pair); saveExercises(); renderExerciseEditor(); openPairModal(pair.id, true);
});

function duplicatePair(pairId) {
  const ex = getSelectedEx(); if (!ex) return;
  const index = ex.pairs.findIndex(p => p.id === pairId); if (index === -1) return;
  const copy = JSON.parse(JSON.stringify(ex.pairs[index]));
  copy.id = newId('pair');
  ex.pairs.splice(index + 1, 0, copy);
  try { saveExercises(); } catch(e) { ex.pairs.splice(index + 1, 1); return; }
  renderExerciseEditor();
}

function deletePair(pairId) {
  const ex = getSelectedEx(); if (!ex) return;
  if (!confirm('Supprimer cette paire ?')) return;
  ex.pairs = ex.pairs.filter(p => p.id !== pairId); saveExercises(); renderExerciseEditor();
}

function movePair(pairId, dir) {
  const ex = getSelectedEx(); if (!ex) return;
  const i = ex.pairs.findIndex(p => p.id === pairId), j = i+dir;
  if (j<0 || j>=ex.pairs.length) return;
  [ex.pairs[i], ex.pairs[j]] = [ex.pairs[j], ex.pairs[i]]; saveExercises(); renderExerciseEditor();
}

// ═══════════════════════════════════════════════════════════════════════════════
// EDITOR – PAIR MODAL
// ═══════════════════════════════════════════════════════════════════════════════
// isNew : paire tout juste créée par « + Ajouter », retirée si on annule sans rien y mettre.
function openPairModal(pairId, isNew) {
  const ex = getSelectedEx(); if (!ex) return;
  const pair = ex.pairs.find(p => p.id === pairId); if (!pair) return;
  editingPairId = pairId;
  editingPairIsNew = !!isNew;
  const pairIndex = ex.pairs.findIndex(p => p.id === pairId);
  document.querySelector('#pair-modal h3').textContent = 'Paire ' + (pairIndex + 1);
  fillSequenceModal(pair);
  document.getElementById('pair-modal').style.display = 'flex';
  _pairModalOpenedAt = Date.now();
}

function pickOption(id, val) {
  for (const o of document.getElementById(id).options) { if (o.value===val) { o.selected=true; return; } }
}

// Durée par défaut de l'exercice en texte (0 = les items restent affichés).
function formatExerciseDuration(ms) {
  return ms === 0 ? 'reste affiché' : (ms / 1000) + ' s';
}

// Une paire neuve sans aucun contenu (ni item, ni question remplie) n'a pas lieu d'être gardée.
function isPairEmpty(pair) {
  const itemsEmpty = !pair.items || pair.items.every(i => !i || (typeof i === 'string' ? !i :
    (!i.text && !i.imageUrl && !i.videoUrl && !i.audioUrl && (i.type || 'text') === 'text')));
  const questionsEmpty = (pair.questions || []).every(q => !q.questionText && !q.namingWord &&
    !(q.choices || []).some(c => c) && !(q.choiceMedia || []).some(hasChoiceMedia));
  return itemsEmpty && questionsEmpty;
}

// Enregistrer, Échap et clic sur le fond passent tous par ici : fermer la fenêtre enregistre.
function savePairModal() {
  const ex = getSelectedEx(); if (!ex) { closeModal(); return; }
  const pair = ex.pairs.find(p => p.id === editingPairId); if (!pair) { closeModal(); return; }
  const seqData = readSequenceModal();
  pair.type                = 'sequence';
  pair.items               = seqData.items;
  pair.skipDisplay         = seqData.skipDisplay;
  pair.visibilityMode      = seqData.visibilityMode;
  pair.useExerciseDefault  = seqData.useExerciseDefault;
  pair.displayDuration     = seqData.displayDuration;
  pair.displayLayout       = seqData.displayLayout;
  pair.questions           = seqData.questions;
  delete pair.questionText; delete pair.choices;
  delete pair.left; delete pair.right; delete pair.correct;
  delete pair.direction; delete pair.bgColor; delete pair.rule; delete pair.numOptions;
  if (editingPairIsNew && isPairEmpty(pair)) ex.pairs = ex.pairs.filter(p => p.id !== editingPairId);
  saveExercises(); renderExerciseEditor(); closeModal();
}

document.getElementById('btn-modal-save').addEventListener('click', savePairModal);

// Seul le bouton Annuler abandonne les modifications.
function cancelPairModal() {
  const ex = getSelectedEx();
  if (ex && editingPairIsNew) {
    const pair = ex.pairs.find(p => p.id === editingPairId);
    if (pair && isPairEmpty(pair)) { ex.pairs = ex.pairs.filter(p => p.id !== editingPairId); saveExercises(); renderExerciseEditor(); }
  }
  closeModal();
}

document.getElementById('btn-modal-cancel').addEventListener('click', cancelPairModal);

function closeModal() { document.getElementById('pair-modal').style.display='none'; editingPairId=null; editingPairIsNew=false; }

// ═══════════════════════════════════════════════════════════════════════════════
// EDITOR – ITEM MODAL
// ═══════════════════════════════════════════════════════════════════════════════
function setSimSect(type) {
  ['text','image','video','audio','arrow'].forEach(t => {
    const el = document.getElementById('sim-sect-'+t);
    if (el) el.style.display = t === type ? 'block' : 'none';
  });
  document.querySelectorAll('#sim-type-tabs .item-type-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.type === type));
}

function refreshSimPreview() {
  applyItemStyle(document.getElementById('sim-preview-box'), readItemModal());
}

function updateSimImageThumb() {
  const row = document.getElementById('sim-img-thumb-row');
  const thumb = document.getElementById('sim-img-thumb');
  if (simModalImage) { thumb.src = simModalImage; row.style.display = 'flex'; }
  else { thumb.src = ''; row.style.display = 'none'; }
}

function updateSimVideoThumb() {
  const row = document.getElementById('sim-vid-thumb-row');
  const thumb = document.getElementById('sim-vid-thumb');
  if (simModalVideo) { thumb.src = simModalVideo; row.style.display = 'flex'; }
  else { thumb.src = ''; row.style.display = 'none'; }
}

function updateSimAudioUI() {
  const row = document.getElementById('sim-audio-loaded');
  row.style.display = simModalAudio ? 'flex' : 'none';
  if (simModalAudio) document.getElementById('sim-audio-name').textContent = '🎵 Audio chargé';
}

// ── Per-character formatting helpers ─────────────────────────────────────────
function syncSimCharStyles(newLen) {
  while (simCharStyles.length < newLen) simCharStyles.push(null);
  simCharStyles = simCharStyles.slice(0, newLen);
}

function buildSimCharGrid() {
  const textEl = document.getElementById('sim-text');
  const text = textEl ? textEl.value : '';
  syncSimCharStyles(text.length);

  const section = document.getElementById('sim-char-grid-section');
  const grid = document.getElementById('sim-char-grid');
  if (!section || !grid) return;

  section.style.display = text.length > 0 ? '' : 'none';
  grid.innerHTML = '';
  Array.from(text).forEach((char, i) => {
    const cs = simCharStyles[i];
    const isSel = simCharSel.has(i);
    const isStyled = cs && Object.keys(cs).length > 0;
    const cell = document.createElement('div');
    cell.className = 'char-cell' + (isSel ? ' char-selected' : '') + (isStyled ? ' char-styled' : '');
    cell.style.color      = (cs && cs.color)      ? cs.color           : simItemLevel.color;
    cell.style.fontSize   = (cs && cs.fontSize)   ? cs.fontSize + 'px' : simItemLevel.fontSize + 'px';
    cell.style.fontFamily = _resolveFont((cs && cs.fontFamily) ? cs.fontFamily : simItemLevel.fontFamily);
    cell.style.fontWeight = (cs && cs.fontWeight) ? cs.fontWeight       : simItemLevel.fontWeight;
    cell.style.fontStyle  = (cs && cs.fontStyle)  ? cs.fontStyle        : simItemLevel.fontStyle;
    cell.textContent = char === ' ' ? '\xa0' : char;
    const toggle = () => { if (simCharSel.has(i)) simCharSel.delete(i); else simCharSel.add(i); buildSimCharGrid(); };
    cell.addEventListener('mousedown', e => { e.preventDefault(); toggle(); });
    cell.addEventListener('touchstart', e => { e.preventDefault(); toggle(); }, { passive: false });
    grid.appendChild(cell);
  });
  updateControlsFromSelection();
}

function updateControlsFromSelection() {
  const first = simCharSel.size > 0 ? Math.min(...simCharSel) : -1;
  const cs = first >= 0 ? (simCharStyles[first] || {}) : {};
  document.getElementById('sim-color').value = cs.color || simItemLevel.color;
  pickOption('sim-size',      String(cs.fontSize      || simItemLevel.fontSize));
  pickOption('sim-font',      _resolveFont(cs.fontFamily || simItemLevel.fontFamily));
  pickOption('sim-transform', cs.textTransform         || simItemLevel.textTransform);
  const fw = cs.fontWeight || simItemLevel.fontWeight;
  const fi = cs.fontStyle  || simItemLevel.fontStyle;
  const boldBtn   = document.getElementById('sim-bold');
  const italicBtn = document.getElementById('sim-italic');
  if (boldBtn)   boldBtn.classList.toggle('btn-char-toggle-active', fw === 'bold');
  if (italicBtn) italicBtn.classList.toggle('btn-char-toggle-active', fi === 'italic');
}

function applyCharStyle(prop, value) {
  const text = document.getElementById('sim-text').value;
  const allSelected = simCharSel.size === text.length;
  if (allSelected) {
    simItemLevel[prop] = value;
    simCharStyles = simCharStyles.map(cs => {
      if (!cs) return null;
      const copy = {...cs};
      delete copy[prop];
      return Object.keys(copy).length > 0 ? copy : null;
    });
  } else {
    simCharSel.forEach(i => {
      if (value === simItemLevel[prop]) {
        if (simCharStyles[i]) {
          delete simCharStyles[i][prop];
          if (Object.keys(simCharStyles[i]).length === 0) simCharStyles[i] = null;
        }
      } else {
        if (!simCharStyles[i]) simCharStyles[i] = {};
        simCharStyles[i][prop] = value;
      }
    });
  }
  buildSimCharGrid();
  refreshSimPreview();
}

function fillItemModal(item) {
  // Migrate legacy 'color' type items to 'text' with bgColor
  if (item && item.type === 'color') item = { type: 'text', text: item.text || '', color: item.color || '#1a1a1a', fontSize: item.fontSize || 32, fontFamily: item.fontFamily || 'Arial', textTransform: item.textTransform || 'none', bgColor: item.bgColor || '#3b82f6', imageUrl: null, videoUrl: null, audioUrl: null };
  const type = (item && item.type) || 'text';
  setSimSect(type);
  simModalImage = null; simModalVideo = null; simModalAudio = null;
  const defaultBg = type === 'arrow' ? '#3b82f6' : '#ffffff';
  document.getElementById('sim-bg-color').value = item.bgColor || defaultBg;
  if (type === 'image') {
    simModalImage = item.imageUrl || null; updateSimImageThumb();
    document.getElementById('sim-img-text').value = item.text || '';
    document.getElementById('sim-img-textcolor').value = item.color || '#ffffff';
  } else if (type === 'video') {
    simModalVideo = item.videoUrl || null; updateSimVideoThumb();
    document.getElementById('sim-vid-text').value = item.text || '';
    document.getElementById('sim-vid-textcolor').value = item.color || '#ffffff';
  } else if (type === 'audio') {
    simModalAudio = item.audioUrl || null; updateSimAudioUI();
    document.getElementById('sim-audio-label').value = item.text || '';
    document.getElementById('sim-audio-autoplay').checked = item.autoPlay !== false;
  } else if (type === 'arrow') {
    document.getElementById('sim-arrow-dir').value = item.arrowDirection || 'left';
  } else {
    const _text = item.text || '';
    document.getElementById('sim-text').value = _text;
    simItemLevel = {
      color:         item.color         || '#1a1a1a',
      fontSize:      item.fontSize      || 32,
      fontFamily:    _resolveFont(item.fontFamily    || 'Arial'),
      textTransform: item.textTransform || 'none',
      fontWeight:    item.fontWeight    || 'normal',
      fontStyle:     item.fontStyle     || 'normal'
    };
    document.getElementById('sim-color').value = simItemLevel.color;
    pickOption('sim-size',      String(simItemLevel.fontSize));
    pickOption('sim-font',      _resolveFont(simItemLevel.fontFamily));
    pickOption('sim-transform', simItemLevel.textTransform);
    simCharStyles = (item && item.charStyles) ? item.charStyles.map(cs => cs ? {...cs} : null) : [];
    simCharSel = new Set(Array.from({length: _text.length}, (_, i) => i));
    _simTextPrev = _text;
    buildSimCharGrid();
  }
  refreshSimPreview();
}

function readItemModal() {
  const type = document.querySelector('#sim-type-tabs .item-type-btn.active')?.dataset.type || 'text';
  const bgColor = document.getElementById('sim-bg-color').value;
  if (type === 'image') return { type, imageUrl: simModalImage||null,
    text: document.getElementById('sim-img-text').value||'',
    color: document.getElementById('sim-img-textcolor').value,
    bgColor, videoUrl: null, audioUrl: null };
  if (type === 'video') return { type, videoUrl: simModalVideo||null,
    text: document.getElementById('sim-vid-text').value||'',
    color: document.getElementById('sim-vid-textcolor').value,
    bgColor, imageUrl: null, audioUrl: null };
  if (type === 'audio') return { type, audioUrl: simModalAudio||null,
    text: document.getElementById('sim-audio-label').value||'',
    autoPlay: document.getElementById('sim-audio-autoplay').checked,
    bgColor, imageUrl: null, videoUrl: null };
  if (type === 'arrow') return { type,
    arrowDirection: document.getElementById('sim-arrow-dir').value,
    bgColor };
  const _cleanCharStyles = simCharStyles.map(cs => (cs && Object.keys(cs).length > 0) ? {...cs} : null);
  const _hasCharStyles = _cleanCharStyles.some(s => s !== null);
  return { type: 'text',
    text:          document.getElementById('sim-text').value,
    color:         simItemLevel.color,
    fontSize:      simItemLevel.fontSize,
    fontFamily:    simItemLevel.fontFamily,
    textTransform: simItemLevel.textTransform,
    fontWeight:    simItemLevel.fontWeight,
    fontStyle:     simItemLevel.fontStyle,
    bgColor, imageUrl: null, videoUrl: null, audioUrl: null,
    charStyles: _hasCharStyles ? _cleanCharStyles : undefined };
}

function openSeqItemModal(idx) {
  editingItemIdx = idx;
  fillItemModal(seqItems[idx] || {type:'text',text:''});
  document.getElementById('seq-item-modal').style.display = 'flex';
  _seqItemModalOpenedAt = Date.now();
}

function closeSeqItemModal() {
  document.getElementById('seq-item-modal').style.display = 'none';
  editingItemIdx = -1;
  pendingOverrideCallback = null;
}

document.querySelectorAll('#sim-type-tabs .item-type-btn').forEach(btn => {
  btn.addEventListener('click', () => { setSimSect(btn.dataset.type); refreshSimPreview(); });
});

['sim-text','sim-bg-color',
 'sim-img-text','sim-img-textcolor','sim-vid-text','sim-vid-textcolor','sim-arrow-dir',
 'sim-audio-label'].forEach(id => {
  const el = document.getElementById(id);
  if (el) { el.addEventListener('input', refreshSimPreview); el.addEventListener('change', refreshSimPreview); }
});

document.getElementById('sim-text').addEventListener('input', e => {
  const newText = e.target.value;
  const oldLen = _simTextPrev.length;
  const newLen = newText.length;
  const diff = newLen - oldLen;
  if (diff === 1) {
    const pos = e.target.selectionStart - 1;
    simCharStyles.splice(pos, 0, null);
    const newSel = new Set();
    simCharSel.forEach(i => newSel.add(i >= pos ? i + 1 : i));
    newSel.add(pos);
    simCharSel = newSel;
  } else if (diff === -1) {
    const pos = e.target.selectionStart;
    simCharStyles.splice(pos, 1);
    const newSel = new Set();
    simCharSel.forEach(i => { if (i !== pos) newSel.add(i > pos ? i - 1 : i); });
    simCharSel = newSel;
  } else {
    syncSimCharStyles(newLen);
    simCharSel = new Set(Array.from({length: newLen}, (_, i) => i));
  }
  _simTextPrev = newText;
  buildSimCharGrid();
  refreshSimPreview();
});
document.getElementById('sim-text').addEventListener('change', e => {
  syncSimCharStyles(e.target.value.length);
  simCharSel = new Set(Array.from({length: e.target.value.length}, (_, i) => i));
  _simTextPrev = e.target.value;
  buildSimCharGrid();
});

document.getElementById('sim-color').addEventListener('input',  e => applyCharStyle('color', e.target.value));
document.getElementById('sim-color').addEventListener('change', e => applyCharStyle('color', e.target.value));
document.getElementById('sim-size').addEventListener('change',  e => applyCharStyle('fontSize', parseInt(e.target.value) || simItemLevel.fontSize));
document.getElementById('sim-font').addEventListener('change',  e => applyCharStyle('fontFamily', e.target.value || simItemLevel.fontFamily));
document.getElementById('sim-transform').addEventListener('change', e => applyCharStyle('textTransform', e.target.value || 'none'));

document.getElementById('sim-bold').addEventListener('click', () => {
  const first = simCharSel.size > 0 ? Math.min(...simCharSel) : -1;
  const fw = first >= 0 ? ((simCharStyles[first] || {}).fontWeight || simItemLevel.fontWeight) : simItemLevel.fontWeight;
  applyCharStyle('fontWeight', fw === 'bold' ? 'normal' : 'bold');
});
document.getElementById('sim-italic').addEventListener('click', () => {
  const first = simCharSel.size > 0 ? Math.min(...simCharSel) : -1;
  const fi = first >= 0 ? ((simCharStyles[first] || {}).fontStyle || simItemLevel.fontStyle) : simItemLevel.fontStyle;
  applyCharStyle('fontStyle', fi === 'italic' ? 'normal' : 'italic');
});

document.getElementById('sim-char-select-all').addEventListener('click', () => {
  const text = document.getElementById('sim-text').value;
  for (let i = 0; i < text.length; i++) simCharSel.add(i);
  buildSimCharGrid();
});
document.getElementById('sim-char-deselect').addEventListener('click', () => {
  simCharSel.clear();
  buildSimCharGrid();
});

document.getElementById('sim-img-btn').addEventListener('click', () => document.getElementById('sim-img-input').click());
document.getElementById('sim-img-input').addEventListener('change', e => {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = evt => { simModalImage = evt.target.result; updateSimImageThumb(); refreshSimPreview(); };
  reader.readAsDataURL(file); e.target.value = '';
});
document.getElementById('sim-img-remove').addEventListener('click', () => { simModalImage = null; updateSimImageThumb(); refreshSimPreview(); });

document.getElementById('sim-vid-btn').addEventListener('click', () => document.getElementById('sim-vid-input').click());
document.getElementById('sim-vid-input').addEventListener('change', e => {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = evt => { simModalVideo = evt.target.result; updateSimVideoThumb(); refreshSimPreview(); };
  reader.readAsDataURL(file); e.target.value = '';
});
document.getElementById('sim-vid-remove').addEventListener('click', () => { simModalVideo = null; updateSimVideoThumb(); refreshSimPreview(); });

document.getElementById('sim-audio-btn').addEventListener('click', () => document.getElementById('sim-audio-input').click());
document.getElementById('sim-audio-input').addEventListener('change', e => {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = evt => { simModalAudio = evt.target.result; updateSimAudioUI(); refreshSimPreview(); };
  reader.readAsDataURL(file); e.target.value = '';
});
document.getElementById('sim-audio-remove').addEventListener('click', () => { simModalAudio = null; updateSimAudioUI(); refreshSimPreview(); });
document.getElementById('sim-audio-play').addEventListener('click', () => {
  if (simModalAudio) playAudioUrl(simModalAudio);
});

// Enregistrer, Échap et clic sur le fond passent tous par ici : fermer la fenêtre enregistre.
function saveSeqItemModal() {
  const item = readItemModal();
  if (pendingOverrideCallback) {
    pendingOverrideCallback(item);
    pendingOverrideCallback = null;
    closeSeqItemModal();
    refreshSequencePreview();
  } else {
    if (editingItemIdx < 0) { closeSeqItemModal(); return; }
    seqItems[editingItemIdx] = item;
    closeSeqItemModal();
    refreshSequenceItemInputs();
  }
}
document.getElementById('sim-save').addEventListener('click', saveSeqItemModal);
document.getElementById('sim-cancel').addEventListener('click', closeSeqItemModal);
document.getElementById('seq-item-modal').addEventListener('click', e => {
  if (e.target === document.getElementById('seq-item-modal') && Date.now() - _seqItemModalOpenedAt > 350) saveSeqItemModal();
});

// ═══════════════════════════════════════════════════════════════════════════════
// EDITOR – SEQUENCE BUILDER (items)
// ═══════════════════════════════════════════════════════════════════════════════
function refreshSequenceItemInputs() {
  const numItems = Math.max(1, parseInt(document.getElementById('seq-num-items').value, 10) || 1);
  // Resize seqItems array: pad with blank text items, or trim from end
  while (seqItems.length < numItems) seqItems.push({type:'text',text:'',color:'#1a1a1a',fontSize:32,fontFamily:'Arial',textTransform:'none',imageUrl:null,videoUrl:null,audioUrl:null});
  seqItems = seqItems.slice(0, numItems);
  const row = document.getElementById('seq-items-row');
  row.innerHTML = '';
  seqItems.forEach((item, i) => {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:2px';
    const card = document.createElement('div');
    card.className = 'seq-item-card';
    const preview = document.createElement('div');
    preview.className = 'seq-item-preview';
    applyItemStyle(preview, item);
    const editBtn = document.createElement('button');
    editBtn.type = 'button'; editBtn.className = 'seq-item-edit-btn'; editBtn.title = 'Éditer'; editBtn.textContent = '✏';
    editBtn.addEventListener('click', () => openSeqItemModal(i));
    const { wrap: mvWrap, up, dn } = makeReorderBtns(
      () => moveSeqItem(i, -1),
      () => moveSeqItem(i,  1)
    );
    up.disabled = (i === 0);
    dn.disabled = (i === seqItems.length - 1);
    card.append(preview, editBtn);
    wrap.append(mvWrap, card);
    row.appendChild(wrap);
  });
  refreshSequencePreview();
}

function moveSeqItem(i, dir) {
  const j = i + dir;
  if (j < 0 || j >= seqItems.length) return;
  [seqItems[i], seqItems[j]] = [seqItems[j], seqItems[i]];
  refreshSequenceItemInputs();
}

function getSequenceItemValues() { return seqItems; }

// ── Sq-code helpers (codes visuels de zones) ─────────────────────────────────
const SQ_CODES = ['[sq:m]', '[sq:um]', '[sq:ml]', '[sq:uml]'];

function isSqCode(str) { return SQ_CODES.includes(str); }

function sqCodeSvg(code, zoneSize) {
  const z = zoneSize || 22;
  const pad = Math.max(1.5, z * 0.08);
  const zones = ({
    '[sq:m]':   [false, true,  false],
    '[sq:um]':  [true,  true,  false],
    '[sq:ml]':  [false, true,  true ],
    '[sq:uml]': [true,  true,  true ],
  })[code] || [false, true, false];
  let rects = '', start = -1;
  for (let i = 0; i <= 3; i++) {
    const on = i < 3 && zones[i];
    if (on && start === -1) { start = i; }
    else if (!on && start !== -1) {
      const y1 = start * z + pad;
      const y2 = i * z - pad;
      rects += '<rect x="' + pad + '" y="' + y1 + '" width="' + (z - pad * 2) + '" height="' + (y2 - y1) + '" fill="white" stroke="#1e293b" stroke-width="2" rx="2"/>';
      start = -1;
    }
  }
  return '<svg class="sq-zone-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + z + ' ' + (z * 3) + '" width="' + z + '" height="' + (z * 3) + '">' + rects + '</svg>';
}

function parseSqCodes(str) {
  const out = [], regex = /\[sq:[a-z]+\]/g;
  let m;
  while ((m = regex.exec(str)) !== null) { if (isSqCode(m[0])) out.push(m[0]); }
  return out;
}

function hasSqCodes(str) { return parseSqCodes(str).length > 0; }
function getFocusedOrLastChoice(block) {
  const inputs = Array.from(block.querySelectorAll('.seq-q-choice'));
  return inputs.find(i => i === document.activeElement) || inputs[inputs.length - 1] || null;
}

function renderSqChoice(str) {
  const wrapper = document.createElement('div');
  wrapper.className = 'sq-profile';
  wrapper.innerHTML = parseSqCodes(str).map(c => sqCodeSvg(c)).join('');
  return wrapper;
}

// ═══════════════════════════════════════════════════════════════════════════════
// EDITOR – SEQUENCE BUILDER (questions)
// ═══════════════════════════════════════════════════════════════════════════════
function moveQuestionBlock(block, dir) {
  const container = document.getElementById('seq-questions-container');
  const blocks = Array.from(container.querySelectorAll('.seq-q-block'));
  const i = blocks.indexOf(block), j = i + dir;
  if (j < 0 || j >= blocks.length) return;
  if (dir === -1) container.insertBefore(block, blocks[j]);
  else container.insertBefore(blocks[j], block);
  updateSeqQuestionTitles();
  refreshSequencePreview();
}

// Emplacement image ou son d'une réponse : bouton d'ajout, aperçu (vignette / ▶) et ✕.
// kind = 'image' | 'audio' ; media = objet { imageUrl, audioUrl } modifié sur place.
function makeChoiceMediaSlot(kind, media, onChange) {
  const key = kind === 'image' ? 'imageUrl' : 'audioUrl';
  const slot = document.createElement('div');
  slot.className = 'choice-media-slot choice-media-' + kind;
  const pick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = kind === 'image' ? 'image/*' : 'audio/*';
    input.addEventListener('change', () => {
      const file = input.files[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = evt => { media[key] = evt.target.result; render(); onChange(); };
      reader.readAsDataURL(file);
    });
    input.click();
  };
  const render = () => {
    slot.innerHTML = '';
    const url = media[key];
    slot.classList.toggle('filled', !!url);
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'pair-action-btn choice-media-add';
    if (kind === 'image') {
      addBtn.title = url ? 'Changer l\'image' : 'Ajouter une image';
      if (url) { const img = document.createElement('img'); img.src = url; img.alt = ''; addBtn.appendChild(img); }
      else addBtn.textContent = '🖼';
    } else {
      addBtn.title = url ? 'Changer le son' : 'Ajouter un son';
      addBtn.textContent = url ? '🎵' : '🔊';
    }
    addBtn.addEventListener('click', pick);
    slot.appendChild(addBtn);
    if (!url) return;
    if (kind === 'audio') {
      const play = document.createElement('button');
      play.type = 'button'; play.className = 'pair-action-btn choice-media-play';
      play.title = 'Écouter'; play.textContent = '▶';
      play.addEventListener('click', () => playAudioUrl(url));
      slot.appendChild(play);
    }
    const rm = document.createElement('button');
    rm.type = 'button'; rm.className = 'pair-action-btn choice-media-remove';
    rm.title = kind === 'image' ? 'Retirer l\'image' : 'Retirer le son'; rm.textContent = '✕';
    rm.addEventListener('click', () => { media[key] = null; render(); onChange(); });
    slot.appendChild(rm);
  };
  render();
  return slot;
}

function getChoiceMediaFromBlock(block) {
  return Array.from(block.querySelectorAll('.seq-q-choice-wrap'))
    .map(w => hasChoiceMedia(w._media) ? { imageUrl: w._media.imageUrl || null, audioUrl: w._media.audioUrl || null } : null);
}

function buildChoicesRow(container, choices, correctIndices, choiceMedia) {
  container.innerHTML = '';
  const corrects = new Set(correctIndices && correctIndices.length ? correctIndices : [0]);
  choices.forEach((val, i) => {
    const isCorrect = corrects.has(i);
    const wrapper = document.createElement('div');
    wrapper.className = 'seq-q-choice-wrap';
    const m = (choiceMedia || [])[i];
    wrapper._media = { imageUrl: (m && m.imageUrl) || null, audioUrl: (m && m.audioUrl) || null };
    const { wrap: mvWrap, up, dn } = makeReorderBtns(
      () => moveChoice(container, wrapper, -1),
      () => moveChoice(container, wrapper,  1)
    );
    up.disabled = (i === 0);
    dn.disabled = (i === choices.length - 1);
    // Correct toggle button
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'seq-correct-toggle';
    toggle.dataset.correct = isCorrect ? '1' : '0';
    toggle.title = isCorrect ? 'Réponse correcte (cliquer pour désactiver)' : 'Marquer comme correcte';
    toggle.style.cssText = applyToggleStyle(isCorrect);
    toggle.textContent = '✓';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'seq-q-choice';
    input.style.cssText = 'min-width:60px;max-width:160px;flex:1;padding:7px 9px;border:1.5px solid ' + (isCorrect ? 'var(--success-border)' : 'var(--border)') + ';border-radius:var(--radius-sm);font-size:0.9rem;font-family:var(--font);font-weight:600;outline:none;background:' + (isCorrect ? 'var(--success-bg)' : 'var(--surface)') + ';color:var(--text-1)';
    input.value = val;
    input.addEventListener('input', refreshSequencePreview);
    input.addEventListener('focus', () => { input.style.borderColor = toggle.dataset.correct === '1' ? 'var(--success)' : 'var(--accent)'; });
    input.addEventListener('blur',  () => { input.style.borderColor = toggle.dataset.correct === '1' ? 'var(--success-border)' : 'var(--border)'; });
    toggle.addEventListener('click', () => {
      const nowCorrect = toggle.dataset.correct !== '1';
      toggle.dataset.correct = nowCorrect ? '1' : '0';
      toggle.style.cssText = applyToggleStyle(nowCorrect);
      toggle.title = nowCorrect ? 'Réponse correcte (cliquer pour désactiver)' : 'Marquer comme correcte';
      input.style.borderColor = nowCorrect ? 'var(--success-border)' : 'var(--border)';
      input.style.background  = nowCorrect ? 'var(--success-bg)' : 'var(--surface)';
      refreshSequencePreview();
    });
    const mediaWrap = document.createElement('div');
    mediaWrap.className = 'seq-choice-media';
    mediaWrap.append(
      makeChoiceMediaSlot('image', wrapper._media, refreshSequencePreview),
      makeChoiceMediaSlot('audio', wrapper._media, refreshSequencePreview));
    wrapper.append(mvWrap, toggle, input, mediaWrap);
    container.appendChild(wrapper);
  });
}

function moveChoice(container, wrapper, dir) {
  const wrappers = Array.from(container.querySelectorAll('.seq-q-choice-wrap'));
  const i = wrappers.indexOf(wrapper), j = i + dir;
  if (j < 0 || j >= wrappers.length) return;
  if (dir === -1) container.insertBefore(wrapper, wrappers[j]);
  else container.insertBefore(wrappers[j], wrapper);
  syncReorderBtns(Array.from(container.querySelectorAll('.seq-q-choice-wrap')));
  refreshSequencePreview();
}

function applyToggleStyle(isCorrect) {
  return 'width:22px;height:22px;border-radius:50%;border:2px solid ' + (isCorrect ? 'var(--success)' : 'var(--border)') + ';background:' + (isCorrect ? 'var(--success)' : 'var(--surface)') + ';color:' + (isCorrect ? 'white' : 'var(--text-3)') + ';font-size:0.75rem;cursor:pointer;padding:0;display:flex;align-items:center;justify-content:center;flex-shrink:0;transition:all .15s';
}

function getCorrectIndicesFromBlock(block) {
  return Array.from(block.querySelectorAll('.seq-q-choice-wrap .seq-correct-toggle'))
    .map((t, i) => t.dataset.correct === '1' ? i : -1)
    .filter(i => i >= 0);
}

function getSeqItemLabels() {
  return seqItems.map(item => {
    if (!item) return '';
    if (item.type === 'arrow') return ARROW_CHARS[item.arrowDirection||'left'] || '←';
    if (item.type === 'image') return '🖼';
    if (item.type === 'video') return '🎬';
    if (item.type === 'audio') return '🔊';
    if (item.type === 'color') return item.text || '■';
    return item.text || '';
  });
}

function buildSequenceQuestionBlock(q) {
  const block = document.createElement('div');
  block.className = 'seq-q-block';
  block.style.cssText = 'border:1.5px solid var(--border);border-radius:var(--radius);padding:12px 14px;margin-bottom:10px;background:var(--surface-2)';

  // Header: title + type toggle + delete
  const header = document.createElement('div');
  header.className = 'seq-q-header';
  const title = document.createElement('span');
  title.className = 'seq-q-title';
  title.style.cssText = 'font-size:0.75rem;font-weight:700;color:var(--text-3);text-transform:uppercase;letter-spacing:.05em;flex:1';
  // Question type selector
  const typeSelect = document.createElement('select');
  typeSelect.className = 'seq-q-type';
  typeSelect.style.cssText = 'padding:3px 8px;border:1.5px solid var(--border);border-radius:var(--radius-sm);font-size:0.8rem;font-family:var(--font);outline:none;color:var(--text-1);background:var(--surface);cursor:pointer';
  [['choice','Choix multiples'],['write','Saisie libre'],['direction','Direction (flèche)'],['click-item','Cliquer sur l\'item'],['order','Ordre de clic (séquence)'],['naming','Dénomination (mot à trous)'],['oral','Réponse orale (à vérifier)']].forEach(([v,l]) => {
    const opt = document.createElement('option'); opt.value = v; opt.textContent = l;
    if ((q.type || 'choice') === v) opt.selected = true;
    typeSelect.appendChild(opt);
  });
  const delBtn = document.createElement('button');
  delBtn.type = 'button'; delBtn.className = 'seq-q-del';
  delBtn.textContent = '✕ Supprimer';
  delBtn.style.cssText = 'padding:2px 8px;border:1px solid var(--danger-border);border-radius:5px;background:var(--surface);color:var(--danger);font-size:0.75rem;cursor:pointer;font-family:var(--font)';
  delBtn.addEventListener('click', () => {
    if (document.getElementById('seq-questions-container').querySelectorAll('.seq-q-block').length > 1) {
      block.remove(); updateSeqQuestionTitles(); refreshSequencePreview();
    }
  });
  // "Allow retry" checkbox
  const allowRetryLabel = document.createElement('label');
  allowRetryLabel.style.cssText = 'display:flex;align-items:center;gap:4px;font-size:0.75rem;color:var(--text-2);cursor:pointer;white-space:nowrap';
  const allowRetryChk = document.createElement('input');
  allowRetryChk.type = 'checkbox'; allowRetryChk.className = 'seq-q-allow-retry';
  allowRetryChk.checked = q.allowRetry !== false;
  allowRetryChk.style.cssText = 'accent-color:var(--accent)';
  allowRetryLabel.append(allowRetryChk, document.createTextNode('2ᵉ essai'));
  // "Show items on retry" checkbox
  const retryLabel = document.createElement('label');
  retryLabel.style.cssText = 'display:flex;align-items:center;gap:4px;font-size:0.75rem;color:var(--text-2);cursor:pointer;white-space:nowrap';
  const retryChk = document.createElement('input');
  retryChk.type = 'checkbox'; retryChk.className = 'seq-q-show-on-retry';
  retryChk.checked = q.showOnRetry !== false;
  retryChk.style.cssText = 'accent-color:var(--accent)';
  retryLabel.append(retryChk, document.createTextNode('Réafficher au 2ᵉ essai'));
  // "Highlight correct answer in green on retry" checkbox
  const highlightLabel = document.createElement('label');
  highlightLabel.style.cssText = 'display:flex;align-items:center;gap:4px;font-size:0.75rem;color:var(--text-2);cursor:pointer;white-space:nowrap';
  const highlightChk = document.createElement('input');
  highlightChk.type = 'checkbox'; highlightChk.className = 'seq-q-highlight-correct';
  highlightChk.checked = q.highlightCorrectOnRetry !== false;
  highlightChk.style.cssText = 'accent-color:var(--accent)';
  highlightLabel.append(highlightChk, document.createTextNode('Colorier correcte en vert'));
  // "Replay with timer on retry" checkbox
  const replayTimerLabel = document.createElement('label');
  replayTimerLabel.style.cssText = 'display:flex;align-items:center;gap:4px;font-size:0.75rem;color:var(--text-2);cursor:pointer;white-space:nowrap';
  const replayTimerChk = document.createElement('input');
  replayTimerChk.type = 'checkbox'; replayTimerChk.className = 'seq-q-replay-with-timer';
  replayTimerChk.checked = q.replayWithTimer === true;
  replayTimerChk.style.cssText = 'accent-color:var(--accent)';
  replayTimerLabel.append(replayTimerChk, document.createTextNode('Rejouer avec le temps'));
  // Hide retry options when allowRetry is off
  // Pas de 2ᵉ essai en dénomination : le mot complet est déjà montré
  const syncRetryVis = () => {
    const retryAllowed = typeSelect.value !== 'naming' && typeSelect.value !== 'oral';
    allowRetryLabel.style.display  = retryAllowed ? '' : 'none';
    retryLabel.style.display       = (retryAllowed && allowRetryChk.checked) ? '' : 'none';
    highlightLabel.style.display   = (retryAllowed && allowRetryChk.checked) ? '' : 'none';
    replayTimerLabel.style.display = (retryAllowed && allowRetryChk.checked && retryChk.checked) ? '' : 'none';
  };
  retryChk.addEventListener('change', syncRetryVis);
  allowRetryChk.addEventListener('change', syncRetryVis); syncRetryVis();
  // "Shuffle answers" checkbox (choice type only)
  const shuffleAnswersLabel = document.createElement('label');
  shuffleAnswersLabel.style.cssText = 'display:flex;align-items:center;gap:4px;font-size:0.75rem;color:var(--text-2);cursor:pointer;white-space:nowrap';
  const shuffleAnswersChk = document.createElement('input');
  shuffleAnswersChk.type = 'checkbox'; shuffleAnswersChk.className = 'seq-q-shuffle-answers';
  shuffleAnswersChk.checked = q.shuffleAnswers !== false;
  shuffleAnswersChk.style.cssText = 'accent-color:var(--accent)';
  shuffleAnswersLabel.append(shuffleAnswersChk, document.createTextNode('Mélanger les réponses'));
  const { wrap: qMvWrap, up: upQBtn, dn: downQBtn } = makeReorderBtns(
    () => moveQuestionBlock(block, -1),
    () => moveQuestionBlock(block,  1)
  );
  qMvWrap.style.display = 'flex';
  header.append(title, qMvWrap, typeSelect, allowRetryLabel, retryLabel, replayTimerLabel, highlightLabel, shuffleAnswersLabel, delBtn);
  block.appendChild(header);

  // Question text
  const qInput = document.createElement('input');
  qInput.type = 'text'; qInput.className = 'seq-q-text';
  qInput.placeholder = 'Texte de la question…';
  qInput.value = q.questionText || '';
  qInput.style.cssText = 'width:100%;padding:7px 10px;border:1.5px solid var(--border);border-radius:var(--radius-sm);font-size:0.9rem;outline:none;font-family:var(--font);color:var(--text-1);background:var(--surface);margin-bottom:8px;transition:border-color .15s';
  qInput.addEventListener('input', refreshSequencePreview);
  block.appendChild(qInput);

  // ── Choice section ─────────────────────────────────────────────────────────
  // ── Choice section ─────��──────────────────────────────────────────────────
  const choiceSection = document.createElement('div');
  choiceSection.className = 'seq-q-choice-section';

  const choicesHeader = document.createElement('div');
  choicesHeader.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-bottom:6px';
  const choicesLabel = document.createElement('span');
  choicesLabel.style.cssText = 'font-size:0.78rem;color:var(--text-2);font-weight:500';
  choicesLabel.innerHTML = 'Réponses <span style="color:var(--success);font-size:0.72rem">(● = correcte)</span>';
  const numInput = document.createElement('input');
  numInput.type = 'number'; numInput.className = 'seq-q-num-choices';
  numInput.min = 1; numInput.step = 1;
  numInput.value = (q.choices || []).length || 2;
  numInput.style.cssText = 'width:52px;padding:4px 6px;border:1.5px solid var(--border);border-radius:var(--radius-sm);font-size:0.85rem;outline:none;font-family:var(--font);color:var(--text-1);background:var(--surface);text-align:center';
  const choicesRow = document.createElement('div');
  choicesRow.className = 'seq-q-choices-row seq-q-choices-wrap';
  const initialChoices  = (q.choices && q.choices.length >= 1) ? q.choices : ['', ''];
  const initialCorrects = q.correctIndices && q.correctIndices.length ? q.correctIndices : [0];
  buildChoicesRow(choicesRow, initialChoices, initialCorrects, q.choiceMedia);
  numInput.addEventListener('input', () => {
    const n = Math.max(1, parseInt(numInput.value) || 1);
    const existing = Array.from(choicesRow.querySelectorAll('.seq-q-choice')).map(i => i.value);
    const existingCorrects = getCorrectIndicesFromBlock(block);
    const existingMedia = getChoiceMediaFromBlock(block);
    while (existing.length < n) existing.push('');
    // Réduire le nombre de réponses ne doit pas laisser la question sans bonne réponse.
    const keptCorrects = existingCorrects.filter(i => i < n);
    buildChoicesRow(choicesRow, existing.slice(0, n), keptCorrects.length ? keptCorrects : [0], existingMedia);
    refreshSequencePreview();
  });
  const { wrap: numGroup } = makeCounterBtns(numInput,
    () => { numInput.value = Math.max(1, (parseInt(numInput.value) || 1) - 1); numInput.dispatchEvent(new Event('input')); },
    () => { numInput.value = (parseInt(numInput.value) || 1) + 1; numInput.dispatchEvent(new Event('input')); }
  );
  choicesHeader.append(choicesLabel, numGroup);

  // Sq-code picker
  const picker = document.createElement('div');
  picker.className = 'sq-picker';
  const pickerLabel = document.createElement('span');
  pickerLabel.className = 'sq-picker-label';
  pickerLabel.textContent = 'Insérer :';
  picker.appendChild(pickerLabel);
  SQ_CODES.forEach(code => {
    const sqBtn = document.createElement('button');
    sqBtn.type = 'button'; sqBtn.title = code;
    sqBtn.style.cssText = 'padding:3px 6px;border:1.5px solid var(--border);border-radius:var(--radius-sm);background:var(--surface);cursor:pointer;display:inline-flex;align-items:center;justify-content:center';
    sqBtn.innerHTML = sqCodeSvg(code, 14);
    sqBtn.addEventListener('mousedown', e => e.preventDefault());
    sqBtn.addEventListener('mouseenter', () => { sqBtn.style.borderColor = 'var(--accent)'; sqBtn.style.background = 'var(--accent-bg)'; });
    sqBtn.addEventListener('mouseleave', () => { sqBtn.style.borderColor = 'var(--border)'; sqBtn.style.background = 'var(--surface)'; });
    sqBtn.addEventListener('click', () => {
      const target = getFocusedOrLastChoice(block);
      if (target) { target.value += code; target.dispatchEvent(new Event('input')); }
    });
    picker.appendChild(sqBtn);
  });
  const bsBtn = document.createElement('button');
  bsBtn.type = 'button'; bsBtn.textContent = '⌫'; bsBtn.title = 'Supprimer le dernier symbole';
  bsBtn.style.cssText = 'padding:3px 8px;border:1.5px solid var(--danger-border);border-radius:var(--radius-sm);background:var(--surface);color:var(--danger);cursor:pointer;font-size:0.85rem';
  bsBtn.addEventListener('mousedown', e => e.preventDefault());
  bsBtn.addEventListener('click', () => {
    const target = getFocusedOrLastChoice(block);
    if (target) { target.value = target.value.replace(/\[sq:[a-z]+\]$/, ''); target.dispatchEvent(new Event('input')); }
  });
  picker.appendChild(bsBtn);
  choiceSection.append(choicesHeader, choicesRow, picker);

  // ── Write section ──────────────────────────────────────────────────────────
  const writeSection = document.createElement('div');
  writeSection.className = 'seq-q-write-section';
  const writeLabel = document.createElement('div');
  writeLabel.style.cssText = 'font-size:0.78rem;color:var(--text-2);font-weight:500;margin-bottom:6px';
  writeLabel.textContent = 'Réponse(s) correcte(s) — séparées par | si plusieurs';
  const writeInput = document.createElement('input');
  writeInput.type = 'text'; writeInput.className = 'seq-q-write-answer';
  writeInput.placeholder = 'ex : cheval  ou  cheval|horse';
  writeInput.value = (q.writeAnswers || []).join('|') || (q.choices && q.choices[0] ? q.choices[0] : '');
  writeInput.style.cssText = 'width:100%;padding:7px 10px;border:1.5px solid var(--success-border);border-radius:var(--radius-sm);font-size:0.9rem;outline:none;font-family:var(--font);color:var(--text-1);background:var(--success-bg);transition:border-color .15s';
  writeInput.addEventListener('input', refreshSequencePreview);
  writeSection.append(writeLabel, writeInput);

  // ── Direction section ──────────────────────────────────────────────────────
  const dirSection = document.createElement('div');
  dirSection.className = 'seq-q-direction-section';
  const dirRuleRow = document.createElement('div');
  dirRuleRow.className = 'field-row';
  dirRuleRow.innerHTML = '<label>Règle</label>';
  const ruleSelect = document.createElement('select');
  ruleSelect.className = 'seq-q-direction-rule';
  ruleSelect.style.cssText = 'width:100%;padding:7px 10px;border:1.5px solid var(--border);border-radius:var(--radius-sm);font-size:0.9rem;outline:none;font-family:var(--font);color:var(--text-1);background:var(--surface)';
  [['same','↔ Même sens'],['inverse','↔ Sens inverse']].forEach(([v,l]) => {
    const opt = document.createElement('option'); opt.value = v; opt.textContent = l;
    if ((q.rule || 'same') === v) opt.selected = true;
    ruleSelect.appendChild(opt);
  });
  dirRuleRow.appendChild(ruleSelect);
  const dirOptsRow = document.createElement('div');
  dirOptsRow.className = 'field-row';
  dirOptsRow.innerHTML = '<label>Nbre d\'options</label>';
  const optsSelect = document.createElement('select');
  optsSelect.className = 'seq-q-direction-opts';
  optsSelect.style.cssText = 'width:100%;padding:7px 10px;border:1.5px solid var(--border);border-radius:var(--radius-sm);font-size:0.9rem;outline:none;font-family:var(--font);color:var(--text-1);background:var(--surface)';
  [2,3,4].forEach(n => {
    const opt = document.createElement('option'); opt.value = String(n); opt.textContent = String(n);
    if ((q.numOptions || 4) === n) opt.selected = true;
    optsSelect.appendChild(opt);
  });
  dirOptsRow.appendChild(optsSelect);
  dirSection.append(dirRuleRow, dirOptsRow);

  // ── Click-item section ─────────────────────────────────────────────────────
  const clickItemSection = document.createElement('div');
  clickItemSection.className = 'seq-q-click-item-section';

  const buildClickItemToggles = (savedCorrectIndices) => {
    clickItemSection.innerHTML = '';
    const labels = getSeqItemLabels();
    const correctSet = new Set(savedCorrectIndices && savedCorrectIndices.length ? savedCorrectIndices : [0]);
    const labelEl = document.createElement('div');
    labelEl.style.cssText = 'font-size:0.78rem;color:var(--text-2);font-weight:500;margin-bottom:6px';
    labelEl.innerHTML = 'Item(s) correct(s) <span style="color:var(--success);font-size:0.72rem">(● = correct)</span>';
    clickItemSection.appendChild(labelEl);
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px';
    labels.forEach((label, i) => {
      const wrapper = document.createElement('div');
      wrapper.style.cssText = 'display:flex;align-items:center;gap:6px';
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'seq-correct-toggle seq-item-toggle';
      toggle.dataset.itemIndex = String(i);
      const isCorrect = correctSet.has(i);
      toggle.dataset.correct = isCorrect ? '1' : '0';
      toggle.style.cssText = applyToggleStyle(isCorrect);
      toggle.textContent = '✓';
      toggle.addEventListener('click', () => {
        const nowCorrect = toggle.dataset.correct !== '1';
        toggle.dataset.correct = nowCorrect ? '1' : '0';
        toggle.style.cssText = applyToggleStyle(nowCorrect);
        refreshSequencePreview();
      });
      const labelSpan = document.createElement('span');
      labelSpan.style.cssText = 'font-size:0.85rem;color:var(--text-1);font-weight:600;max-width:100px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
      labelSpan.textContent = 'Item ' + (i + 1) + (label ? ' – ' + label.slice(0, 15) : '');
      labelSpan.title = label || ('Item ' + (i + 1));
      wrapper.append(toggle, labelSpan);
      row.appendChild(wrapper);
    });
    clickItemSection.appendChild(row);
  };
  buildClickItemToggles(q.correctItemIndices);

  // ── Naming section (mot à trous) ────────────────────────────────────────────
  const namingSection = document.createElement('div');
  namingSection.className = 'seq-q-naming-section';
  const fieldCss = 'width:100%;padding:7px 10px;border:1.5px solid var(--border);border-radius:var(--radius-sm);font-size:0.9rem;outline:none;font-family:var(--font);color:var(--text-1);background:var(--surface)';
  const namingWordRow = document.createElement('div');
  namingWordRow.className = 'field-row';
  namingWordRow.innerHTML = '<label>Mot complet</label>';
  const namingWordInput = document.createElement('input');
  namingWordInput.type = 'text'; namingWordInput.className = 'seq-q-naming-word';
  namingWordInput.placeholder = 'ex : BICYCLETTE';
  namingWordInput.value = q.namingWord || '';
  namingWordInput.style.cssText = fieldCss + ';border-color:var(--success-border);background:var(--success-bg)';
  namingWordRow.appendChild(namingWordInput);
  const namingHintRow = document.createElement('div');
  namingHintRow.className = 'field-row';
  namingHintRow.innerHTML = '<label>Mot à trous (indice)</label>';
  const namingHintWrap = document.createElement('div');
  namingHintWrap.style.cssText = 'display:flex;gap:6px;width:100%';
  const namingHintInput = document.createElement('input');
  namingHintInput.type = 'text'; namingHintInput.className = 'seq-q-naming-hint';
  namingHintInput.placeholder = 'ex : B_CY___T_E';
  namingHintInput.value = q.namingHint || '';
  namingHintInput.style.cssText = fieldCss + ';letter-spacing:.15em';
  const namingGenBtn = document.createElement('button');
  namingGenBtn.type = 'button'; namingGenBtn.className = 'seq-q-naming-gen';
  namingGenBtn.textContent = '🎲 Générer';
  namingGenBtn.title = 'Générer un mot à trous aléatoire à partir du mot complet';
  namingGenBtn.style.cssText = 'padding:4px 10px;border:1.5px solid var(--border);border-radius:var(--radius-sm);background:var(--surface);color:var(--text-1);font-size:0.8rem;cursor:pointer;font-family:var(--font);white-space:nowrap';
  namingGenBtn.addEventListener('click', () => {
    namingHintInput.value = makeNamingHint(namingWordInput.value.trim());
    refreshSequencePreview();
  });
  namingWordInput.addEventListener('input', refreshSequencePreview);
  namingWordInput.addEventListener('change', () => {
    if (!namingHintInput.value.trim()) namingGenBtn.click();
  });
  namingHintInput.addEventListener('input', refreshSequencePreview);
  namingHintWrap.append(namingHintInput, namingGenBtn);
  namingHintRow.appendChild(namingHintWrap);
  const namingHelp = document.createElement('div');
  namingHelp.style.cssText = 'font-size:0.75rem;color:var(--text-3);margin-top:4px';
  namingHelp.textContent = 'En séance, le mot à trous s\'affiche sous l\'image. Le patient choisit « Je ne sais pas » ou « Vérifier ma réponse » (ou clique sur l\'image / le mot) : le mot complet apparaît et vous notez « Correct » ou « Incorrect ».';
  namingSection.append(namingWordRow, namingHintRow, namingHelp);

  // ── Oral section (réponse dite à voix haute, vérifiée sur le mot écrit) ────
  const oralSection = document.createElement('div');
  oralSection.className = 'seq-q-oral-section';
  const oralRow = document.createElement('div');
  oralRow.className = 'field-row';
  oralRow.innerHTML = '<label>Réponse attendue</label>';
  const oralInput = document.createElement('input');
  oralInput.type = 'text'; oralInput.className = 'seq-q-oral-answer';
  oralInput.placeholder = 'ex : CHEVAL';
  oralInput.value = q.type === 'oral' ? (q.namingWord || '') : '';
  oralInput.style.cssText = fieldCss + ';border-color:var(--success-border);background:var(--success-bg)';
  oralInput.addEventListener('input', refreshSequencePreview);
  oralRow.appendChild(oralInput);
  const oralHelp = document.createElement('div');
  oralHelp.style.cssText = 'font-size:0.75rem;color:var(--text-3);margin-top:4px';
  oralHelp.textContent = 'En séance, le patient dit sa réponse à voix haute puis clique sur « Vérifier ma réponse » : la réponse écrite s\'affiche et vous notez « Correct » ou « Incorrect ».';
  oralSection.append(oralRow, oralHelp);

  // Show/hide sections based on type
  const applyType = (type) => {
    choiceSection.style.display    = (type === 'choice' || type === 'order') ? 'block' : 'none';
    choiceSection.classList.toggle('order-mode', type === 'order');
    choicesLabel.innerHTML = type === 'order'
      ? 'Réponses <span style="color:var(--success);font-size:0.72rem">(saisir dans le BON ORDRE de clic ; elles seront mélangées pour le patient)</span>'
      : 'Réponses <span style="color:var(--success);font-size:0.72rem">(● = correcte)</span>';
    writeSection.style.display     = type === 'write'      ? 'block' : 'none';
    dirSection.style.display       = type === 'direction'  ? 'block' : 'none';
    clickItemSection.style.display = type === 'click-item' ? 'block' : 'none';
    namingSection.style.display    = type === 'naming'     ? 'block' : 'none';
    oralSection.style.display      = type === 'oral'       ? 'block' : 'none';
    syncRetryVis();
    shuffleAnswersLabel.style.display = type === 'choice'  ? ''      : 'none';
    if (type === 'click-item') {
      const saved = Array.from(block.querySelectorAll('.seq-item-toggle'))
        .filter(t => t.dataset.correct === '1').map(t => parseInt(t.dataset.itemIndex));
      buildClickItemToggles(saved.length ? saved : (q.correctItemIndices || []));
    }
  };
  applyType(q.type || 'choice');
  typeSelect.addEventListener('change', () => { applyType(typeSelect.value); refreshSequencePreview(); });

  block.append(choiceSection, writeSection, dirSection, clickItemSection, namingSection, oralSection);

  return block;
}

function updateSeqQuestionTitles() {
  const blocks = Array.from(document.getElementById('seq-questions-container').querySelectorAll('.seq-q-block'));
  blocks.forEach((block, i) => {
    block.querySelector('.seq-q-title').textContent = 'Question ' + (i + 1);
    block.querySelector('.seq-q-del').style.display = blocks.length > 1 ? '' : 'none';
  });
  syncReorderBtns(blocks);
}

function fillSequenceModal(pair) {
  const rawItems = pair.items || [];
  seqItems = rawItems.map(i => typeof i === 'string' ? {type:'text',text:i,color:'#1a1a1a',fontSize:32,fontFamily:'Arial',textTransform:'none',imageUrl:null,videoUrl:null,audioUrl:null} : {...i});
  if (seqItems.length === 0) seqItems = [{type:'text',text:'',color:'#1a1a1a',fontSize:32,fontFamily:'Arial',textTransform:'none',imageUrl:null,videoUrl:null,audioUrl:null}];
  document.getElementById('seq-num-items').value = seqItems.length;
  const dur = pair.skipDisplay === true ? 0 : (pair.displayDuration != null ? pair.displayDuration : 1000);
  document.getElementById('seq-duration').value = (dur / 1000);
  const ex = getSelectedEx();
  const hasExDefault = ex && ex.defaultDisplayDuration != null;
  const useExDefault = hasExDefault && (pair.useExerciseDefault === true || pair.useExerciseDefault === undefined);
  document.getElementById('seq-exercise-default-row').style.display = '';
  document.getElementById('seq-exercise-default-value').textContent = hasExDefault ? formatExerciseDuration(ex.defaultDisplayDuration) : '—';
  document.getElementById('seq-use-exercise-duration').checked = useExDefault;
  document.getElementById('seq-duration-row').style.display = useExDefault ? 'none' : '';
  const visMode = pair.visibilityMode || (pair.hideItems !== false ? 'always_hide' : 'always_show');
  document.getElementById('seq-visibility-mode').value = visMode;
  document.getElementById('seq-display-layout').value = pair.displayLayout || 'row';
  refreshSequenceItemInputs();
  const questions = getPairQuestions(pair);
  const container = document.getElementById('seq-questions-container');
  container.innerHTML = '';
  questions.forEach(q => container.appendChild(buildSequenceQuestionBlock(q)));
  updateSeqQuestionTitles();
  refreshSequencePreview();
}

function readSequenceModal() {
  const questions = Array.from(document.getElementById('seq-questions-container').querySelectorAll('.seq-q-block')).map(block => {
    const type = block.querySelector('.seq-q-type').value;
    const showOnRetry             = block.querySelector('.seq-q-show-on-retry')?.checked      ?? true;
    const allowRetry              = block.querySelector('.seq-q-allow-retry')?.checked        ?? true;
    const highlightCorrectOnRetry = block.querySelector('.seq-q-highlight-correct')?.checked  ?? true;
    const shuffleAnswers          = block.querySelector('.seq-q-shuffle-answers')?.checked    ?? true;
    const replayWithTimer         = block.querySelector('.seq-q-replay-with-timer')?.checked  ?? false;
    const base = { questionText: block.querySelector('.seq-q-text').value.trim(), type, showOnRetry, allowRetry, highlightCorrectOnRetry, shuffleAnswers, replayWithTimer };
    if (type === 'direction') {
      base.rule       = block.querySelector('.seq-q-direction-rule')?.value || 'same';
      base.numOptions = parseInt(block.querySelector('.seq-q-direction-opts')?.value || '4', 10);
    } else if (type === 'write') {
      const raw = (block.querySelector('.seq-q-write-answer')?.value || '').trim();
      base.writeAnswers = raw ? raw.split('|').map(s => s.trim()).filter(Boolean) : [];
      base.choices = base.writeAnswers;
      base.correctIndices = base.writeAnswers.map((_, i) => i);
    } else if (type === 'click-item') {
      base.correctItemIndices = Array.from(block.querySelectorAll('.seq-item-toggle'))
        .filter(t => t.dataset.correct === '1').map(t => parseInt(t.dataset.itemIndex));
      if (!base.correctItemIndices.length) base.correctItemIndices = [0];
    } else if (type === 'naming') {
      base.namingWord = (block.querySelector('.seq-q-naming-word')?.value || '').trim();
      base.namingHint = (block.querySelector('.seq-q-naming-hint')?.value || '').trim() || makeNamingHint(base.namingWord);
      base.choices = [base.namingWord];
      base.correctIndices = [0];
    } else if (type === 'order') {
      base.choices = Array.from(block.querySelectorAll('.seq-q-choice')).map(i => i.value.trim());
      base.correctIndices = base.choices.map((_, i) => i);
    } else if (type === 'oral') {
      base.namingWord = (block.querySelector('.seq-q-oral-answer')?.value || '').trim();
      base.choices = [base.namingWord];
      base.correctIndices = [0];
    } else {
      base.choices = Array.from(block.querySelectorAll('.seq-q-choice')).map(i => i.value.trim());
      base.correctIndices = getCorrectIndicesFromBlock(block);
      const choiceMedia = getChoiceMediaFromBlock(block);
      if (choiceMedia.some(hasChoiceMedia)) base.choiceMedia = choiceMedia;
    }
    return base;
  });
  const useExerciseDefault = document.getElementById('seq-use-exercise-duration').checked;
  const rawDur = useExerciseDefault ? null : Math.round((parseFloat(document.getElementById('seq-duration').value) || 0) * 1000);
  const skipDisplay = !useExerciseDefault && rawDur === 0;
  const visibilityMode = document.getElementById('seq-visibility-mode').value || 'always_show';
  const displayLayout = document.getElementById('seq-display-layout').value || 'row';
  return {
    items:            getSequenceItemValues(),
    skipDisplay,
    visibilityMode,
    useExerciseDefault,
    displayDuration:  skipDisplay ? 0 : rawDur,
    displayLayout,
    questions,
  };
}

function refreshSequencePreview() {
  const items = getSequenceItemValues();
  const previewItems = document.getElementById('seq-preview-items');
  previewItems.innerHTML = '';
  const breakAfter = seqLayoutBreakAfter(document.getElementById('seq-display-layout').value);
  items.forEach((item, idx) => {
    const box = document.createElement('div');
    box.className = 'sequence-item-box';
    box.style.cssText = 'width:52px;height:52px;min-width:52px;min-height:52px;border:2px solid var(--border);border-radius:var(--radius-sm);display:flex;align-items:center;justify-content:center;overflow:hidden;font-size:1.2rem;background:white;flex:none';
    if (item && typeof item === 'object') {
      applyItemStyle(box, item);
      const boxFs = parseFloat(box.style.fontSize) || 32;
      const isArrow = item.type === 'arrow';
      if (boxFs > (isArrow ? 56 : 40)) box.style.fontSize = (isArrow ? 56 : 40) + 'px';
    } else {
      box.textContent = item || '?';
    }
    previewItems.appendChild(box);
    if (breakAfter && idx === breakAfter - 1 && idx < items.length - 1) appendSeqLayoutBreak(previewItems);
  });
  const previewQs = document.getElementById('seq-preview-questions');
  previewQs.innerHTML = '';
  document.getElementById('seq-questions-container').querySelectorAll('.seq-q-block').forEach((block, i) => {
    const qText  = block.querySelector('.seq-q-text').value.trim();
    const qType  = block.querySelector('.seq-q-type').value;
    const row = document.createElement('div');
    row.style.cssText = 'font-size:0.82rem;color:var(--text-2);padding:4px 0;border-top:1px solid var(--border)';
    let choicesHtml;
    if (qType === 'write') {
      const ans = (block.querySelector('.seq-q-write-answer')?.value || '').trim();
      choicesHtml = '<span style="padding:1px 8px;border-radius:4px;background:var(--success-bg);border:1px solid var(--success-border);font-style:italic">✏ ' + escapeHtml(ans || '?') + '</span>';
    } else if (qType === 'direction') {
      const rule = block.querySelector('.seq-q-direction-rule')?.value || 'same';
      const opts = block.querySelector('.seq-q-direction-opts')?.value || '4';
      choicesHtml = '<span style="padding:1px 8px;border-radius:4px;background:var(--accent-bg);border:1px solid var(--accent-border)">↕ ' + (rule === 'inverse' ? 'sens inverse' : 'même sens') + ' · ' + opts + ' options</span>';
    } else if (qType === 'naming') {
      const word = (block.querySelector('.seq-q-naming-word')?.value || '').trim();
      const hint = (block.querySelector('.seq-q-naming-hint')?.value || '').trim();
      choicesHtml = '<span style="padding:1px 8px;border-radius:4px;background:var(--success-bg);border:1px solid var(--success-border);letter-spacing:.1em">🖼 ' + escapeHtml(hint || '?') + ' → ' + escapeHtml(word || '?') + '</span>';
    } else if (qType === 'oral') {
      const word = (block.querySelector('.seq-q-oral-answer')?.value || '').trim();
      choicesHtml = '<span style="padding:1px 8px;border-radius:4px;background:var(--success-bg);border:1px solid var(--success-border)">🗣 ' + escapeHtml(word || '?') + '</span>';
    } else if (qType === 'order') {
      const choices = Array.from(block.querySelectorAll('.seq-q-choice')).map(inp => inp.value.trim());
      choicesHtml = choices.map((c, ci) => '<span style="padding:1px 6px;border-radius:4px;background:var(--success-bg);border:1px solid var(--success-border)">' + (ci + 1) + '. ' + escapeHtml(c || '?') + '</span>').join(' → ');
    } else if (qType === 'click-item') {
      const corrects = new Set(Array.from(block.querySelectorAll('.seq-item-toggle'))
        .filter(t => t.dataset.correct === '1').map(t => parseInt(t.dataset.itemIndex)));
      const labels = getSeqItemLabels();
      choicesHtml = labels.map((l, i) => {
        const isCorr = corrects.has(i);
        return '<span style="padding:1px 6px;border-radius:4px;background:' + (isCorr ? 'var(--success-bg)' : 'var(--surface-2)') + ';border:1px solid ' + (isCorr ? 'var(--success-border)' : 'var(--border)') + '">🖱 ' + escapeHtml(l || ('item ' + (i + 1))) + '</span>';
      }).join(' ');
    } else {
      const choices = Array.from(block.querySelectorAll('.seq-q-choice')).map(inp => inp.value.trim());
      const corrects = new Set(getCorrectIndicesFromBlock(block));
      const media = getChoiceMediaFromBlock(block);
      choicesHtml = choices.map((c, ci) => {
        const isCorr = corrects.has(ci);
        const m = media[ci];
        const mediaHtml = (m && m.imageUrl ? '<img src="' + escapeHtml(m.imageUrl) + '" alt="" style="height:16px;max-width:24px;object-fit:contain;margin-right:3px;border-radius:2px">' : '') +
          (m && m.audioUrl ? '🔊' : '');
        const inner = mediaHtml + (hasSqCodes(c)
          ? '<span style="display:inline-flex;gap:2px;align-items:center">' + parseSqCodes(c).map(code => sqCodeSvg(code, 8)).join('') + '</span>'
          : (c || m ? escapeHtml(c) : '?'));
        return '<span style="padding:1px 6px;border-radius:4px;display:inline-flex;align-items:center;background:' + (isCorr ? 'var(--success-bg)' : 'var(--surface-2)') + ';border:1px solid ' + (isCorr ? 'var(--success-border)' : 'var(--border)') + '">' + inner + '</span>';
      }).join(' ');
    }
    row.innerHTML = '<span style="font-weight:700;color:var(--text-1)">Q' + (i+1) + ':</span> ' +
      (qText ? '<em>' + escapeHtml(qText) + '</em>' : '<span style="color:var(--border)">—</span>') +
      ' → ' + choicesHtml;
    previewQs.appendChild(row);
  });
}

document.getElementById('seq-num-items').addEventListener('input',  () => { refreshSequenceItemInputs(); });
document.getElementById('seq-num-items').addEventListener('change', () => { refreshSequenceItemInputs(); });

// Boutons ↑/↓ pour le nombre d'items (accessibilité mobile)
(function() {
  const inp = document.getElementById('seq-num-items');
  const parent = inp.parentNode, next = inp.nextSibling;
  const { wrap } = makeCounterBtns(inp,
    () => { inp.value = Math.max(1, (parseInt(inp.value) || 1) - 1); refreshSequenceItemInputs(); },
    () => { inp.value = (parseInt(inp.value) || 1) + 1; refreshSequenceItemInputs(); }
  );
  if (next) parent.insertBefore(wrap, next); else parent.appendChild(wrap);
})();
document.getElementById('seq-display-layout').addEventListener('change', () => { refreshSequencePreview(); });
document.getElementById('seq-use-exercise-duration').addEventListener('change', function() {
  document.getElementById('seq-duration-row').style.display = this.checked ? 'none' : '';
});
document.getElementById('seq-add-question-btn').addEventListener('click', () => {
  document.getElementById('seq-questions-container').appendChild(buildSequenceQuestionBlock({questionText:'', type:'choice', choices:['',''], correctIndices:[0], showOnRetry:true, allowRetry:true, shuffleAnswers:true, highlightCorrectOnRetry:true}));
  updateSeqQuestionTitles(); refreshSequencePreview();
});

document.getElementById('pair-modal').addEventListener('click', e => {
  if (e.target === document.getElementById('pair-modal') && Date.now() - _pairModalOpenedAt > 350) savePairModal();
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (document.getElementById('seq-item-modal').style.display === 'flex') saveSeqItemModal();
  else if (document.getElementById('pair-modal').style.display === 'flex') savePairModal();
});

// ═══════════════════════════════════════════════════════════════════════════════
// EDITOR – GO / NO-GO
// ═══════════════════════════════════════════════════════════════════════════════

document.getElementById('gonogo-default-duration').addEventListener('input', () => {
  const ex = getSelectedEx(); if (!ex) return;
  const val = parseFloat(document.getElementById('gonogo-default-duration').value);
  ex.defaultTrialDuration = (!isNaN(val) && val > 0) ? Math.round(val * 1000) : 1000;
  saveExercises();
});

document.getElementById('gonogo-iti').addEventListener('input', () => {
  const ex = getSelectedEx(); if (!ex) return;
  const val = parseFloat(document.getElementById('gonogo-iti').value);
  ex.iti = (!isNaN(val) && val >= 0) ? Math.round(val * 1000) : 500;
  saveExercises();
});

document.getElementById('gonogo-show-feedback').addEventListener('change', function() {
  const ex = getSelectedEx(); if (!ex) return;
  ex.showFeedback = this.checked;
  saveExercises();
});

document.getElementById('gonogo-example-count').addEventListener('input', () => {
  const ex = getSelectedEx(); if (!ex) return;
  const val = parseInt(document.getElementById('gonogo-example-count').value, 10);
  ex.exampleTrialCount = (!isNaN(val) && val >= 0) ? val : 0;
  saveExercises();
  renderGoNoGoTrialsList(ex);
});

document.getElementById('btn-add-go-trial').addEventListener('click', () => {
  addGoNoGoTrial(true);
});

document.getElementById('btn-add-nogo-trial').addEventListener('click', () => {
  addGoNoGoTrial(false);
});

function addGoNoGoTrial(isGo) {
  const ex = getSelectedEx(); if (!ex) return;
  if (!ex.trials) ex.trials = [];
  const trial = {
    id: newId('trial'),
    item: { type: 'text', text: isGo ? 'A' : 'B', color: '#1a1a1a', fontSize: 64, fontFamily: 'Arial', textTransform: 'none', fontWeight: 'bold', fontStyle: 'normal' },
    isGo,
    duration: null,
  };
  ex.trials.push(trial);
  saveExercises();
  renderExerciseEditor();
  // Open item modal immediately for the new trial
  openGoNoGoTrialItemModal(ex, trial.id);
}

function deleteGoNoGoTrial(trialId) {
  const ex = getSelectedEx(); if (!ex) return;
  if (!confirm('Supprimer cet essai ?')) return;
  ex.trials = (ex.trials || []).filter(t => t.id !== trialId);
  saveExercises(); renderExerciseEditor();
}

function moveGoNoGoTrial(trialId, dir) {
  const ex = getSelectedEx(); if (!ex) return;
  const arr = ex.trials || [];
  const i = arr.findIndex(t => t.id === trialId), j = i + dir;
  if (j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
  saveExercises(); renderExerciseEditor();
}

function openGoNoGoTrialItemModal(ex, trialId) {
  const trial = (ex.trials || []).find(t => t.id === trialId); if (!trial) return;
  fillItemModal(trial.item || { type: 'text', text: '' });
  pendingOverrideCallback = (newItem) => {
    trial.item = newItem;
    saveExercises(); renderExerciseEditor();
  };
  document.getElementById('seq-item-modal').style.display = 'flex';
  _seqItemModalOpenedAt = Date.now();
}

function renderGoNoGoTrialsList(ex) {
  const list = document.getElementById('gonogo-trials-list');
  list.innerHTML = '';
  const trials = ex.trials || [];
  const exampleCount = Math.min(ex.exampleTrialCount || 0, trials.length);
  trials.forEach((trial, i) => {
    const isExample = i < exampleCount;
    const row = document.createElement('div');
    row.className = 'pair-row' + (isExample ? ' pair-row--example' : '');

    const numBadge = document.createElement('span');
    numBadge.className = 'pair-num-badge';
    numBadge.textContent = i + 1;

    const exampleTag = document.createElement('span');
    exampleTag.className = 'badge pair-example-tag';
    exampleTag.textContent = 'Exemple';
    exampleTag.style.display = isExample ? '' : 'none';

    const preview = document.createElement('div');
    preview.className = 'pair-preview';

    // Item chip
    const chip = document.createElement('div');
    chip.className = 'pair-item-preview';
    chip.style.cssText = 'width:56px;height:38px;min-height:0;overflow:hidden;flex:none;display:flex;align-items:center;justify-content:center;white-space:nowrap';
    const itemObj = trial.item || { type: 'text', text: '?' };
    applyItemStyle(chip, itemObj);
    if (itemObj.type !== 'arrow') chip.style.fontSize = Math.min(parseFloat(chip.style.fontSize) || 32, 24) + 'px';
    preview.appendChild(chip);

    // Go/No-Go badge
    const badge = document.createElement('span');
    badge.className = 'gonogo-trial-badge ' + (trial.isGo ? 'gonogo-badge-go' : 'gonogo-badge-nogo');
    badge.textContent = trial.isGo ? 'GO' : 'NO-GO';
    preview.appendChild(badge);

    // Duration
    const dur = trial.duration != null ? trial.duration : (ex.defaultTrialDuration != null ? ex.defaultTrialDuration : 1000);
    const lbl = document.createElement('span');
    lbl.style.cssText = 'font-size:0.76rem;color:var(--text-3);margin-left:6px;font-family:var(--font-mono)';
    lbl.textContent = trial.duration != null ? (trial.duration / 1000) + ' s' : 'Défaut (' + (dur / 1000) + ' s)';
    preview.appendChild(lbl);

    const actions = document.createElement('div');
    actions.className = 'pair-actions';

    const editBtn = makePairBtn('✏', 'edit', 'Modifier l\'item', () => openGoNoGoTrialItemModal(ex, trial.id));

    // Toggle Go/No-Go
    const toggleBtn = makePairBtn(trial.isGo ? 'GO→NG' : 'NG→GO', '', 'Basculer Go/No-Go', () => {
      trial.isGo = !trial.isGo;
      saveExercises(); renderExerciseEditor();
    });
    toggleBtn.style.fontSize = '0.65rem';

    const { wrap: mvWrap, up: upBtn, dn: downBtn } = makeReorderBtns(
      () => moveGoNoGoTrial(trial.id, -1),
      () => moveGoNoGoTrial(trial.id,  1)
    );
    upBtn.disabled   = (i === 0);
    downBtn.disabled = (i === trials.length - 1);

    const deleteBtn = makePairBtn('✕', 'delete', 'Supprimer', () => deleteGoNoGoTrial(trial.id));

    actions.append(editBtn, toggleBtn, mvWrap, deleteBtn);
    row.append(numBadge, exampleTag, preview, actions);
    list.appendChild(row);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// EXPORT / IMPORT
// ═══════════════════════════════════════════════════════════════════════════════
function exportExercisesJson(exList, folderList) {
  const payload = { exercises: exList, folders: folderList || [] };
  const date = new Date().toISOString().slice(0, 10);
  const name = exList.length === 1
    ? (exList[0].name || 'exercice').replace(/\s+/g, '-') + '-'
    : 'exercices-';
  downloadBlob(JSON.stringify(payload, null, 2), 'cys-' + name + date + '.json');
}

document.getElementById('btn-export').addEventListener('click', () => {
  exportExercisesJson(exercises, folders);
});

document.getElementById('btn-export-exercise').addEventListener('click', () => {
  const ex = getSelectedEx(); if (!ex) return;
  exportExercisesJson([ex], []);
});

document.getElementById('btn-import').addEventListener('click', () => document.getElementById('import-input').click());

// Fusionne un payload {exercises, folders} dans les données locales (import fichier
// et import bibliothèque passent tous deux par ici).
function importExercisePayload(parsed) {
  if (!parsed || !Array.isArray(parsed.exercises)) throw new Error('Format invalide');
  // Entrées invalides ignorées ; id manquants (fichier écrit à la main) générés pour éviter doublons et sélection cassée.
  const exList = parsed.exercises.filter(ex => ex && typeof ex === 'object');
  exList.forEach(ex => {
    if (!ex.id) ex.id = newId('ex');
    (ex.pairs  || []).forEach(p => { if (!p.id) p.id = newId('pair'); });
    (ex.trials || []).forEach(t => { if (!t.id) t.id = newId('trial'); });
  });
  const folderList = (Array.isArray(parsed.folders) ? parsed.folders : []).filter(f => f && f.id);
  if (!confirm('Importer '+exList.length+' exercice(s)'+
    (folderList.length ? ' et '+folderList.length+' dossier(s)' : '')+
    ' et les ajouter aux existants ?')) return;
  const existingEx = new Set(exercises.map(ex => ex.id));
  let addedEx = 0;
  exList.forEach(ex => { if (!existingEx.has(ex.id)) { exercises.push(ex); addedEx++; } });
  const existingFolders = new Set(folders.map(f => f.id));
  let addedFolders = 0;
  folderList.forEach(f => { if (!existingFolders.has(f.id)) { folders.push(f); addedFolders++; } });
  saveExercises(); saveFolders();
  if (!getSelectedEx() && exercises.length > 0) editorSelectedId = exercises[0].id;
  renderSidebar(); renderExerciseEditor();
  alert(addedEx+' exercice(s) importé(s)'+(addedFolders ? ' et '+addedFolders+' dossier(s).' : '.'));
}

document.getElementById('import-input').addEventListener('change', e => {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onerror = () => { e.target.value = ''; alert('Impossible de lire le fichier.'); };
  reader.onload = evt => {
    e.target.value = '';
    try {
      importExercisePayload(JSON.parse(evt.target.result));
    } catch(err) { alert('Fichier invalide : '+err.message); }
  };
  reader.readAsText(file);
});

// ═══════════════════════════════════════════════════════════════════════════════
// BIBLIOTHÈQUE EN LIGNE — fichiers JSON partagés dans library/ du dépôt
// ═══════════════════════════════════════════════════════════════════════════════
function closeLibraryModal() { document.getElementById('library-modal').style.display = 'none'; }

const libraryOpenFolders = new Set();

function makeLibraryEntryBtn(ex, folders, indented) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'library-entry' + (indented ? ' in-folder' : '');
  btn.textContent = ex.name || '(sans nom)';
  btn.addEventListener('click', () => {
    closeLibraryModal();
    importExercisePayload({ exercises: [ex], folders });
  });
  return btn;
}

function renderLibraryResults(list, results) {
  list.innerHTML = '';
  results.forEach(item => {
    if (!item) return;
    const { entry, parsed } = item;
    const exList = Array.isArray(parsed.exercises) ? parsed.exercises : [];
    const folders = Array.isArray(parsed.folders) ? parsed.folders : [];

    const header = document.createElement('div');
    header.className = 'library-pack-header';
    const title = document.createElement('span');
    title.textContent = entry.name;
    const importAll = document.createElement('button');
    importAll.type = 'button';
    importAll.className = 'library-import-all';
    importAll.textContent = 'Importer tout';
    importAll.addEventListener('click', () => { closeLibraryModal(); importExercisePayload(parsed); });
    header.append(title, importAll);
    list.appendChild(header);

    const knownFolderIds = new Set(folders.map(f => f.id));
    const byFolder = {};
    exList.forEach(ex => {
      const k = (ex.folderId && knownFolderIds.has(ex.folderId)) ? ex.folderId : '__none__';
      (byFolder[k] || (byFolder[k] = [])).push(ex);
    });

    folders.forEach(folder => {
      const folderExList = byFolder[folder.id] || [];
      const folderKey = entry.file + '|' + folder.id;
      const isOpen = libraryOpenFolders.has(folderKey);
      const folderHeader = document.createElement('div');
      folderHeader.className = 'folder-header';
      const toggle = document.createElement('span');
      toggle.className = 'folder-toggle' + (isOpen ? '' : ' collapsed');
      toggle.textContent = '▾';
      const nameSpan = document.createElement('span');
      nameSpan.className = 'folder-name';
      nameSpan.textContent = folder.name;
      const countSpan = document.createElement('span');
      countSpan.className = 'pair-count';
      countSpan.textContent = folderExList.length;
      const importFolderBtn = document.createElement('button');
      importFolderBtn.type = 'button';
      importFolderBtn.className = 'library-import-all library-import-folder';
      importFolderBtn.textContent = 'Importer';
      importFolderBtn.addEventListener('click', e => {
        e.stopPropagation();
        closeLibraryModal();
        importExercisePayload({ exercises: folderExList, folders: [folder] });
      });
      folderHeader.append(toggle, nameSpan, countSpan, importFolderBtn);
      folderHeader.addEventListener('click', () => {
        if (libraryOpenFolders.has(folderKey)) libraryOpenFolders.delete(folderKey);
        else libraryOpenFolders.add(folderKey);
        renderLibraryResults(list, results);
      });
      list.appendChild(folderHeader);
      if (isOpen) folderExList.forEach(ex => list.appendChild(makeLibraryEntryBtn(ex, folders, true)));
    });

    const uncategorized = byFolder['__none__'] || [];
    if (folders.length > 0 && uncategorized.length > 0) {
      const label = document.createElement('div');
      label.className = 'no-folder-label';
      label.textContent = 'Sans dossier';
      list.appendChild(label);
    }
    uncategorized.forEach(ex => list.appendChild(makeLibraryEntryBtn(ex, folders, folders.length > 0)));
  });
}

document.getElementById('btn-library').addEventListener('click', async () => {
  const modal = document.getElementById('library-modal');
  const list = document.getElementById('library-list');
  list.innerHTML = '<div class="library-status">Chargement…</div>';
  modal.style.display = 'flex';
  try {
    const res = await fetch('library/index.json', {cache: 'no-store'});
    if (!res.ok) throw new Error('HTTP '+res.status);
    const manifest = await res.json();
    if (!Array.isArray(manifest.files) || !manifest.files.length) {
      list.innerHTML = '<div class="library-status">Aucun exercice disponible.</div>';
      return;
    }
    const fetches = manifest.files.map(entry =>
      fetch('library/'+entry.file, {cache: 'no-store'})
        .then(r => { if (!r.ok) throw new Error('HTTP '+r.status); return r.json(); })
        .then(parsed => ({ entry, parsed }))
        .catch(() => null)
    );
    const results = await Promise.all(fetches);
    libraryOpenFolders.clear();
    results.forEach(item => {
      if (!item) return;
      (item.parsed.folders || []).forEach(folder => libraryOpenFolders.add(item.entry.file + '|' + folder.id));
    });
    renderLibraryResults(list, results);
  } catch(err) {
    closeLibraryModal();
    alert('Bibliothèque inaccessible — connexion requise pour parcourir la bibliothèque.');
  }
});

document.getElementById('library-close').addEventListener('click', closeLibraryModal);
document.getElementById('library-modal').addEventListener('click', e => {
  if (e.target === document.getElementById('library-modal')) closeLibraryModal();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && document.getElementById('library-modal').style.display === 'flex') closeLibraryModal();
});
