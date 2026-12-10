// ═══════════════════════════════════════════════════════════════════════════════
// SETUP VIEW
// ═══════════════════════════════════════════════════════════════════════════════
let setupSelectedExId = null;
const setupOpenFolders = new Set();
// Vrai quand on affiche tous les dossiers alors que le patient a le sien.
let setupShowAllFolders = false;

function initSetup() {
  if (exercises.length === 0) {
    document.getElementById('no-exercises-msg').style.display = 'block';
    document.getElementById('setup-form').style.display = 'none';
    return;
  }
  document.getElementById('no-exercises-msg').style.display = 'none';
  document.getElementById('setup-form').style.display = 'block';
  if (!setupSelectedExId || !exercises.find(ex => ex.id === setupSelectedExId)) {
    setupSelectedExId = exercises[0].id;
  }
  // Ouvre le dossier de l'exercice sélectionné par défaut
  const selEx = exercises.find(ex => ex.id === setupSelectedExId);
  if (selEx && selEx.folderId) setupOpenFolders.add(selEx.folderId);
  populateSetupPatientSelect();
  renderExercisePicker();
  renderPausedList();
}

function setupPatient() {
  return patients.find(p => p.id === document.getElementById('patient-select-setup').value) || null;
}

// Liste des exercices de l'écran de départ. Trois modes :
//  · recherche : les exercices de tous les dossiers dont le nom contient le texte tapé ;
//  · dossier du patient : seulement le dossier du patient choisi ;
//  · tous les dossiers : dossiers repliables, comme dans l'éditeur.
function renderExercisePicker() {
  const picker = document.getElementById('exercise-picker');
  const hint = document.getElementById('exercise-picker-hint');
  const label = document.getElementById('exercise-picker-label');
  const query = document.getElementById('exercise-search').value;
  const patient = setupPatient();
  const pFolder = patientFolder(patient);
  const scrollTop = picker.scrollTop;
  picker.innerHTML = ''; hint.innerHTML = '';
  label.textContent = 'Exercice';
  document.getElementById('exercise-search-clear').style.display = query ? '' : 'none';

  let visible;
  if (searchText(query).trim()) {
    const q = searchText(query).trim();
    visible = exercises.filter(ex => searchText(ex.name).includes(q));
    ensureSetupSelection(visible);
    if (visible.length) picker.appendChild(makePickerGrid(visible, patient, query, true));
    else picker.appendChild(makePickerEmpty('Aucun exercice ne correspond à « ' + query.trim() + ' ».'));
    hint.textContent = visible.length + (visible.length > 1 ? ' exercices trouvés' : ' exercice trouvé') + ' dans tous les dossiers';
  } else if (pFolder && !setupShowAllFolders) {
    visible = exercises.filter(ex => ex.folderId === pFolder.id);
    ensureSetupSelection(visible);
    label.textContent = 'Exercices de ' + patient.name;
    if (visible.length) picker.appendChild(makePickerGrid(visible, patient, '', false));
    else picker.appendChild(makePickerEmpty('Le dossier « ' + pFolder.name + ' » est vide.'));
    hint.append('📁 Dossier « ' + pFolder.name + ' »');
    const others = folders.length - 1;
    if (others > 0) {
      hint.append(' · ');
      hint.appendChild(makeHintLink('Voir tous les dossiers (' + others + (others > 1 ? ' autres)' : ' autre)'), () => {
        setupShowAllFolders = true; setupOpenFolders.add(pFolder.id);
      }));
    }
  } else {
    visible = exercises;
    ensureSetupSelection(visible);
    renderAllFolders(picker, patient);
    if (pFolder) hint.appendChild(makeHintLink('Revenir au dossier de ' + patient.name, () => { setupShowAllFolders = false; }));
  }
  document.getElementById('btn-start').disabled = !setupSelectedExId;
  syncFailedOnlyOption();
  // Garde la position de défilement, puis amène la carte choisie dans la zone visible.
  picker.scrollTop = scrollTop;
  const active = picker.querySelector('.picker-card.active');
  if (active) {
    const top = active.getBoundingClientRect().top - picker.getBoundingClientRect().top + picker.scrollTop;
    const bottom = top + active.offsetHeight;
    if (top < picker.scrollTop) picker.scrollTop = top - 4;
    else if (bottom > picker.scrollTop + picker.clientHeight) picker.scrollTop = bottom - picker.clientHeight + 4;
  }
}

// Garde la sélection parmi les exercices affichés ; sinon prend le premier.
function ensureSetupSelection(visible) {
  if (!visible.some(ex => ex.id === setupSelectedExId)) setupSelectedExId = visible.length ? visible[0].id : null;
}

function makeHintLink(text, action) {
  const a = document.createElement('button');
  a.type = 'button'; a.className = 'link-btn'; a.textContent = text;
  a.addEventListener('click', () => { action(); renderExercisePicker(); });
  return a;
}

function makePickerEmpty(text) {
  const div = document.createElement('div');
  div.className = 'picker-empty';
  div.textContent = text;
  return div;
}

function renderAllFolders(picker, patient) {
  const knownFolderIds = new Set(folders.map(f => f.id));
  const byFolder = {};
  exercises.forEach(ex => {
    const k = (ex.folderId && knownFolderIds.has(ex.folderId)) ? ex.folderId : '__none__';
    (byFolder[k]||(byFolder[k]=[])).push(ex);
  });

  folders.forEach(folder => {
    const exList = byFolder[folder.id] || [];
    const isOpen = setupOpenFolders.has(folder.id);
    const header = document.createElement('div');
    header.className = 'folder-header';
    const toggle = document.createElement('span');
    toggle.className = 'folder-toggle' + (isOpen ? '' : ' collapsed');
    toggle.textContent = '▾';
    const nameSpan = document.createElement('span');
    nameSpan.className = 'folder-name';
    nameSpan.textContent = folder.name;
    const countSpan = document.createElement('span');
    countSpan.className = 'pair-count';
    countSpan.textContent = exList.length;
    header.append(toggle, nameSpan, countSpan);
    header.addEventListener('click', () => {
      if (setupOpenFolders.has(folder.id)) setupOpenFolders.delete(folder.id);
      else setupOpenFolders.add(folder.id);
      renderExercisePicker();
    });
    picker.appendChild(header);
    if (isOpen && exList.length) picker.appendChild(makePickerGrid(exList, patient, '', false));
  });

  const uncategorized = byFolder['__none__'] || [];
  if (folders.length > 0 && uncategorized.length > 0) {
    const label = document.createElement('div');
    label.className = 'no-folder-label';
    label.textContent = 'Sans dossier';
    picker.appendChild(label);
  }
  if (uncategorized.length) picker.appendChild(makePickerGrid(uncategorized, patient, '', false));
}

function makePickerGrid(exList, patient, query, showFolder) {
  const grid = document.createElement('div');
  grid.className = 'picker-grid';
  exList.forEach(ex => grid.appendChild(makePickerCard(ex, patient, query, showFolder)));
  return grid;
}

// Carte d'un exercice : nom complet, type, taille, dernière séance du patient choisi.
function makePickerCard(ex, patient, query, showFolder) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'picker-card' + (ex.id === setupSelectedExId ? ' active' : '');
  card.dataset.exId = ex.id;
  const title = document.createElement('span');
  title.className = 'picker-card-title';
  appendHighlighted(title, ex.name, query);
  const meta = document.createElement('span');
  meta.className = 'picker-card-meta';
  const isGo = ex.type === 'gonogo';
  const typePill = document.createElement('span');
  typePill.className = 'picker-pill ' + (isGo ? 'picker-pill-gonogo' : 'picker-pill-sequence');
  typePill.textContent = isGo ? 'Go/No-Go' : 'Séquence';
  const countPill = document.createElement('span');
  countPill.className = 'picker-pill picker-pill-count';
  countPill.textContent = isGo ? (ex.trials||[]).length + ' essais' : (ex.pairs||[]).length + ' paires';
  meta.append(typePill, countPill);
  if (showFolder) {
    const folder = folders.find(f => f.id === ex.folderId);
    const tag = document.createElement('span');
    tag.className = 'picker-pill picker-pill-folder';
    tag.textContent = '📁 ' + (folder ? folder.name : 'Sans dossier');
    meta.appendChild(tag);
  }
  card.append(title, meta);
  if (patient) {
    const last = sessions
      .filter(s => s.exerciseId === ex.id && s.patientId === patient.id)
      .reduce((a, s) => (!a || new Date(s.date) > new Date(a.date)) ? s : a, null);
    const when = document.createElement('span');
    when.className = 'picker-card-last' + (last ? '' : ' never');
    when.textContent = last ? 'Dernière séance : ' + relativeDayFr(last.date) : 'Jamais fait';
    card.appendChild(when);
  }
  card.addEventListener('click', () => { setupSelectedExId = ex.id; renderExercisePicker(); });
  return card;
}

function populateSetupPatientSelect() {
  const select = document.getElementById('patient-select-setup');
  const current = select.value;
  select.innerHTML = '<option value="">— Sélectionner un patient —</option>';
  [...patients].sort((a,b) => a.name.localeCompare(b.name)).forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.id; opt.textContent = p.name;
    if (p.id === current) opt.selected = true;
    select.appendChild(opt);
  });
  const newOpt = document.createElement('option');
  newOpt.value = '__new__'; newOpt.textContent = '+ Nouveau patient…';
  if (current === '__new__') newOpt.selected = true;
  select.appendChild(newOpt);
  if (!current && patients.length === 1) select.value = patients[0].id;
  syncNewPatientRow();
}

function syncNewPatientRow() {
  document.getElementById('new-patient-row').style.display =
    document.getElementById('patient-select-setup').value === '__new__' ? 'block' : 'none';
  if (typeof renderSetupReward === 'function') renderSetupReward();
  syncFailedOnlyOption();
}

// Option « items échoués » : proposée seulement si la dernière session du patient
// sur cet exercice contient des items échoués.
function syncFailedOnlyOption() {
  const ex = exercises.find(e => e.id === setupSelectedExId);
  const failed = lastFailedPairs(ex, document.getElementById('patient-select-setup').value);
  const checkbox = document.getElementById('failed-only');
  document.getElementById('failed-only-group').style.display = failed ? '' : 'none';
  if (!failed) { checkbox.checked = false; return; }
  const scored = ex.pairs.length - Math.min(ex.exampleCount || 0, ex.pairs.length);
  document.getElementById('failed-only-label').textContent =
    'Ne refaire que les items échoués la dernière fois (' + failed.pairs.length + ' sur ' + scored +
    ', le ' + new Date(failed.session.date).toLocaleDateString('fr-FR') + ')';
}

document.getElementById('patient-select-setup').addEventListener('change', () => {
  setupShowAllFolders = false;
  syncNewPatientRow();
  renderExercisePicker();
});

document.getElementById('exercise-search').addEventListener('input', () => {
  // Recherche effacée sur un exercice hors du dossier du patient : on garde ce choix
  // en affichant tous les dossiers plutôt que de changer d'exercice.
  if (!searchText(document.getElementById('exercise-search').value).trim()) {
    const pFolder = patientFolder(setupPatient());
    const sel = exercises.find(ex => ex.id === setupSelectedExId);
    if (pFolder && sel && sel.folderId !== pFolder.id) {
      setupShowAllFolders = true;
      if (sel.folderId) setupOpenFolders.add(sel.folderId);
    }
  }
  renderExercisePicker();
});

document.getElementById('exercise-search-clear').addEventListener('click', () => {
  const input = document.getElementById('exercise-search');
  input.value = '';
  input.dispatchEvent(new Event('input'));
  input.focus();
});

document.getElementById('btn-start').addEventListener('click', () => {
  currentExercise = exercises.find(ex => ex.id === setupSelectedExId);
  if (!currentExercise) return;
  pendingResume = null;
  resumedPauseId = null;

  const patientSelectEl = document.getElementById('patient-select-setup');
  const patientVal = patientSelectEl.value;
  if (patientVal === '__new__') {
    const nameInput = document.getElementById('new-patient-name');
    const name = nameInput.value.trim();
    if (!name) { nameInput.style.borderColor = 'var(--danger)'; nameInput.focus(); return; }
    nameInput.style.borderColor = '';
    const newPatient = { id: newId('pat'), name, birthDate: '', notes: '', createdAt: new Date().toISOString() };
    patients.push(newPatient); savePatients();
    currentPatientId = newPatient.id; currentPatient = newPatient.name;
    nameInput.value = '';
    populateSetupPatientSelect();
    patientSelectEl.value = newPatient.id;
    syncNewPatientRow();
  } else if (patientVal) {
    const patient = patients.find(p => p.id === patientVal);
    if (!patient) { patientSelectEl.style.borderColor = 'var(--danger)'; return; }
    currentPatientId = patient.id; currentPatient = patient.name;
  } else {
    patientSelectEl.style.borderColor = 'var(--danger)'; patientSelectEl.focus(); return;
  }
  patientSelectEl.style.borderColor = '';

  if (currentExercise.type === 'gonogo') {
    if (!currentExercise.trials || currentExercise.trials.length === 0) {
      alert("Cet exercice Go/No-Go n'a pas d'essais. Ajoutez des essais dans l'Éditeur.");
      return;
    }
    currentPairs = [];
    currentExampleCount = 0;
    currentFailedOnly = false;
  } else {
    if (!currentExercise.pairs || currentExercise.pairs.length === 0) {
      alert("Cet exercice n'a pas de paires. Ajoutez des paires dans l'Éditeur.");
      return;
    }
    currentShuffleEnabled = document.getElementById('shuffle-pairs').checked;
    prepareRunPairs(document.getElementById('failed-only').checked);
  }

  showInstruction(null);
});

// Écran de consigne, avant un départ ou une reprise (resumeLabel = item où reprendre).
function showInstruction(resumeLabel) {
  document.getElementById('instruction-text').textContent =
    currentExercise.instruction || '(Aucune consigne définie)';
  const note = document.getElementById('instruction-resume-note');
  note.style.display = resumeLabel ? '' : 'none';
  note.textContent = resumeLabel ? 'Reprise de l\'exercice à l\'item ' + resumeLabel : '';
  showView('instruction');
}
