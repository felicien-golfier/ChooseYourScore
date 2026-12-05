// ═══════════════════════════════════════════════════════════════════════════════
// EXERCISE – STATE & RUNTIME
// ═══════════════════════════════════════════════════════════════════════════════
let currentExercise = null, currentPatient = '', currentPatientId = null, currentPairs = [];
let pairIndex = 0, responses = [], exerciseStartTime = 0, pairStartTime = 0, isWaiting = false;
let currentSessionId = null;
let previousPairWasCorrect = null;
let pauseTimer = null;
let currentPairQuestions = [];
let currentShuffleEnabled = false;
// Passage limité aux items échoués lors de la dernière session (voir lastFailedPairs).
let currentFailedOnly = false;
let currentExampleCount = 0;
// Items effectivement affichés, dans l'ordre : permet de revenir à l'item précédent
// en effaçant les réponses données depuis (responseStart = index dans `responses`).
let pairHistory = [];
// Incrémenté à chaque navigation (retour, quitter, arrêter) pour annuler les
// enchaînements différés après un feedback de réponse.
let _navGen = 0;

document.getElementById('btn-ready').addEventListener('click', () => {
  showView('exercise');
  document.getElementById('btn-prev-item').style.display = currentExercise && currentExercise.type === 'gonogo' ? 'none' : '';
  if (pendingResume) { resumePausedExercise(); return; }
  exerciseStartTime = Date.now();
  pairHistory = [];
  if (currentExercise && currentExercise.type === 'gonogo') {
    startGoNoGoSession();
  } else {
    pairIndex = 0; responses = []; previousPairWasCorrect = null; isWaiting = false;
    renderPair();
  }
});

let sequenceTimer = null;
let currentQuestionIndex = 0;
let _displayGen = 0;
const INTER_ITEM_PAUSE_MS = 200;

// ── Affichage des paires ───────────────────────────────────────────────────
function renderPair() {
  const pair = currentPairs[pairIndex];
  if (!(pair.items || []).length && !(pair.questions || []).length) {
    pairIndex++;
    if (pairIndex >= currentPairs.length) finishExercise(); else renderPair();
    return;
  }
  if (sequenceTimer) { clearTimeout(sequenceTimer); sequenceTimer = null; }
  isWaiting = false;
  currentPairQuestions = getPairQuestions(pair);
  if (!currentPairQuestions.length) {
    pairIndex++;
    if (pairIndex >= currentPairs.length) finishExercise(); else renderPair();
    return;
  }
  if (!pairHistory.length || pairHistory[pairHistory.length - 1].pairIndex !== pairIndex)
    pairHistory.push({ pairIndex, responseStart: responses.length });
  updatePrevItemBtn();
  document.getElementById('example-badge').style.display = pairIndex < currentExampleCount ? '' : 'none';
  const progress = pairProgress(pairIndex);
  document.getElementById('progress-fill').style.width  = progress.pct + '%';
  document.getElementById('progress-label').textContent = progress.label;
  document.getElementById('sequence-container').style.display = 'flex';
  document.getElementById('keyboard-hint').textContent = '';

  // Bref blanc entre chaque item pour que le changement soit perceptible
  // même quand l'item suivant est visuellement identique au précédent.
  document.getElementById('sequence-display').innerHTML = '';
  // Masquer immédiatement question/réponses (sinon le feedback coloré de la
  // question précédente reste visible pendant la pause avant l'item suivant).
  document.getElementById('sequence-question').style.display = 'none';
  document.getElementById('sequence-choices').style.display = 'none';
  document.getElementById('seq-show-again-btn').style.display = 'none';
  document.getElementById('seq-naming-zone').style.display = 'none';
  const gen = ++_displayGen;
  sequenceTimer = setTimeout(() => {
    sequenceTimer = null;
    if (gen === _displayGen) startSequenceDisplay(pair);
  }, INTER_ITEM_PAUSE_MS);
}

// Libellé « Exemple 1 / 2 » ou « 3 / 10 » (items notés seulement) et remplissage de la barre.
// Partagé par les paires, les essais Go/No-Go et la liste des exercices en pause.
function progressInfo(idx, total, exampleCount) {
  if (idx < exampleCount) return { pct: 0, label: 'Exemple ' + (idx + 1) + ' / ' + exampleCount };
  const realIdx   = idx - exampleCount;
  const realTotal = total - exampleCount;
  return { pct: realTotal > 0 ? realIdx / realTotal * 100 : 0, label: (realIdx + 1) + ' / ' + realTotal };
}

function pairProgress(idx) { return progressInfo(idx, currentPairs.length, currentExampleCount); }

function startSequenceDisplay(pair, afterDisplayFn) {
  const gen = ++_displayGen;
  const displayEl  = document.getElementById('sequence-display');
  const questionEl = document.getElementById('sequence-question');
  const choicesEl  = document.getElementById('sequence-choices');
  const timerBar   = document.getElementById('sequence-timer-bar');
  const timerFill  = document.getElementById('sequence-timer-fill');
  const dur = (pair.useExerciseDefault && currentExercise?.defaultDisplayDuration != null)
    ? currentExercise.defaultDisplayDuration
    : (pair.displayDuration != null ? pair.displayDuration : 1000);

  displayEl.innerHTML = '';
  const isSingle = (pair.items || []).length === 1;
  const isSpell  = pair.displayLayout === 'spell';
  const audioUrls = [];
  const itemNodes = [], itemAudios = [];
  const breakAfter = seqLayoutBreakAfter(pair.displayLayout);
  displayEl.classList.toggle('has-layout-break', !!breakAfter);
  (pair.items || []).forEach((item, idx) => {
    const itemObj = typeof item === 'string' ? {type:'text', text:item} : item;
    const el = document.createElement('div');
    el.className = isSingle ? 'sequence-text-display' : 'sequence-item-box';
    applyItemStyle(el, itemObj);
    if (itemObj.audioUrl) {
      if (itemObj.autoPlay !== false) audioUrls.push(itemObj.audioUrl);
      const wrapper = document.createElement('div');
      wrapper.className = 'seq-sound-wrapper' + (isSingle ? ' seq-sound-wrapper--single' : '');
      wrapper.appendChild(el);
      const sndBtn = document.createElement('button');
      sndBtn.className = 'seq-item-sound-btn';
      sndBtn.title = 'Rejouer le son';
      sndBtn.textContent = '🔊';
      sndBtn.addEventListener('click', e => {
        e.stopPropagation();
        if (sndBtn.classList.contains('playing') || !_audioEl.paused) {
          stopAudio();
          displayEl.querySelectorAll('.seq-item-sound-btn').forEach(b => { b.classList.remove('playing'); b.textContent = '🔊'; });
          return;
        }
        sndBtn.classList.add('playing'); sndBtn.textContent = '🔉';
        playAudioUrl(itemObj.audioUrl, () => { sndBtn.classList.remove('playing'); sndBtn.textContent = '🔊'; });
      });
      wrapper.appendChild(sndBtn);
      displayEl.appendChild(wrapper);
      itemNodes.push(wrapper);
    } else {
      displayEl.appendChild(el);
      itemNodes.push(el);
    }
    itemAudios.push(itemObj.audioUrl && itemObj.autoPlay !== false ? itemObj.audioUrl : null);
    if (breakAfter && idx === breakAfter - 1 && idx < pair.items.length - 1) appendSeqLayoutBreak(displayEl);
  });
  questionEl.style.display = 'none';
  choicesEl.style.display  = 'none';
  document.getElementById('seq-show-again-btn').style.display = 'none';
  document.getElementById('seq-write-zone').style.display = 'none';
  document.getElementById('seq-naming-zone').style.display = 'none';

  const _visMode = pair.visibilityMode || 'always_show';
  let _hideItems;
  if (_visMode === 'always_show') _hideItems = false;
  else if (_visMode === 'hide_if_prev_correct') _hideItems = previousPairWasCorrect === true;
  else if (_visMode === 'hide_if_prev_incorrect') _hideItems = previousPairWasCorrect === false;
  else _hideItems = true;

  const next = afterDisplayFn || (() => startSequenceQuestion(pair, 0));
  const firstQType = currentPairQuestions[0]?.type;
  if (pairSkipsDisplay(pair, currentExercise) || _hideItems || firstQType === 'click-item' || firstQType === 'naming') {
    timerBar.style.display = 'none';
    displayEl.style.display = _hideItems ? 'none' : 'flex';
    next();
    return;
  }

  timerBar.style.display = '';
  displayEl.style.display = 'flex';

  const runTimerBar = ms => {
    timerFill.style.transition = 'none';
    timerFill.style.width = ms > 0 ? '100%' : '0%';
    if (ms > 0) {
      timerFill.getBoundingClientRect();
      timerFill.style.transition = 'width ' + ms + 'ms linear';
      timerFill.style.width = '0%';
    }
  };

  // Épellation : les items apparaissent un par un, chacun pendant la durée d'affichage,
  // puis la question suit automatiquement, sans clic.
  if (isSpell) {
    itemNodes.forEach(n => { n.style.display = 'none'; });
    const showSpellItem = i => {
      if (gen !== _displayGen) return;
      if (i >= itemNodes.length) {
        itemNodes.forEach(n => { n.style.display = ''; });  // pour « Revoir »
        next();
        return;
      }
      const url = itemAudios[i];
      getAudiosDuration(url ? [url] : []).then(audioDurMs => {
        if (gen !== _displayGen) return;
        const itemDur = Math.max(dur, audioDurMs);
        itemNodes[i].style.display = '';
        runTimerBar(itemDur);
        if (url) playAudioSequence([url]);
        sequenceTimer = setTimeout(() => {
          itemNodes[i].style.display = 'none';
          if (i + 1 >= itemNodes.length) { sequenceTimer = null; showSpellItem(i + 1); return; }
          sequenceTimer = setTimeout(() => { sequenceTimer = null; showSpellItem(i + 1); }, INTER_ITEM_PAUSE_MS);
        }, itemDur || 50);
      });
    };
    showSpellItem(0);
    return;
  }

  getAudiosDuration(audioUrls).then(audioDurMs => {
    if (gen !== _displayGen) return;
    const effectiveDur = Math.max(dur, audioDurMs);

    runTimerBar(effectiveDur);

    if (audioUrls.length > 0) playAudioSequence(audioUrls);

    sequenceTimer = setTimeout(() => { sequenceTimer = null; next(); }, effectiveDur || 50);
  });
}

function startSequenceQuestion(pair, qIdx, isRetry, isAfterReplay) {
  currentQuestionIndex = qIdx;
  const questions    = currentPairQuestions;
  const q            = questions[qIdx];
  const correctIndices = q.correctIndices && q.correctIndices.length ? q.correctIndices : [0];
  const correctAnswers = correctIndices.map(i => (q.choices || [])[i]).filter(v => v != null);

  const displayEl    = document.getElementById('sequence-display');
  const questionEl   = document.getElementById('sequence-question');
  const choicesEl    = document.getElementById('sequence-choices');
  const writeZone    = document.getElementById('seq-write-zone');
  const showAgainBtn = document.getElementById('seq-show-again-btn');

  const visMode = pair.visibilityMode || 'always_show';
  let hideItems;
  if (visMode === 'always_show') hideItems = false;
  else if (visMode === 'hide_if_prev_correct') hideItems = previousPairWasCorrect === true;
  else if (visMode === 'hide_if_prev_incorrect') hideItems = previousPairWasCorrect === false;
  else hideItems = true;
  const skipsDisplay = pairSkipsDisplay(pair, currentExercise);
  const shouldShowItems = (skipsDisplay && !hideItems) || (!skipsDisplay && isRetry && !isAfterReplay && q.showOnRetry !== false);
  displayEl.style.display = shouldShowItems ? 'flex' : 'none';

  // Bouton Masquer/Revoir — toggle simple dans tous les cas
  showAgainBtn.style.display = 'inline-block';
  showAgainBtn.textContent   = shouldShowItems ? '🙈 Masquer' : '👁  Revoir';
  showAgainBtn.onclick = () => {
    const visible = displayEl.style.display !== 'none';
    displayEl.style.display  = visible ? 'none' : 'flex';
    showAgainBtn.textContent = visible ? '👁  Revoir' : '🙈 Masquer';
  };

  questionEl.textContent = q.questionText || '';
  questionEl.style.display = q.questionText ? 'block' : 'none';

  // Réinitialisation des conteneurs + suppression du flash au survol
  writeZone.style.display   = 'none';
  document.getElementById('seq-naming-zone').style.display = 'none';
  displayEl.querySelectorAll('.naming-clickable').forEach(el => { el.classList.remove('naming-clickable'); el.onclick = null; });
  choicesEl.innerHTML       = '';
  choicesEl.style.display   = 'none';
  choicesEl.classList.add('no-hover-flash');
  const removeFlash = () => {
    choicesEl.classList.remove('no-hover-flash');
    choicesEl.removeEventListener('mousemove', removeFlash);
  };
  choicesEl.addEventListener('mousemove', removeFlash);

  // ── Direction ──────────────────────────────────────────────────────────────
  if (q.type === 'direction') {
    const arrowItem  = (pair.items || []).find(i => i.type === 'arrow') || (pair.items || [])[0];
    const dir        = arrowItem?.arrowDirection || 'left';
    const rule       = q.rule || 'same';
    const numOpts    = q.numOptions || 4;
    const activeDirs = getDirectionsForOpts(dir, numOpts);
    const correctDir = rule === 'inverse' ? OPPOSITE[dir] : dir;

    const keyLayout = document.createElement('div');
    keyLayout.className = 'dir-key-layout';
    const upRow  = document.createElement('div'); upRow.className  = 'dir-key-row';
    const midRow = document.createElement('div'); midRow.className = 'dir-key-row';

    ['up', 'left', 'down', 'right'].forEach(d => {
      const btn = document.createElement('button');
      btn.className        = 'dir-key-btn';
      btn.textContent      = ARROW_CHARS[d];
      btn.dataset.dir      = d;
      const visible        = activeDirs.includes(d);
      btn.style.visibility = visible ? '' : 'hidden';
      btn.disabled         = !visible;
      if (visible) btn.addEventListener('click', () =>
        handleDirectionResponse(d, correctDir, activeDirs, pair, questions, qIdx, isRetry));
      if (d === 'up') upRow.appendChild(btn); else midRow.appendChild(btn);
    });
    keyLayout.append(upRow, midRow);
    choicesEl.appendChild(keyLayout);
    choicesEl.style.display = 'flex';

    document.getElementById('keyboard-hint').textContent =
      activeDirs.map(d => ARROW_CHARS[d]).join('  ') + '  Flèches du clavier';

  // ── Saisie libre ───────────────────────────────────────────────────────────
  } else if (q.type === 'write') {
    const writeInput    = document.getElementById('seq-write-input');
    const writeFeedback = document.getElementById('seq-write-feedback');
    writeInput.value             = '';
    writeInput.disabled          = false;
    writeInput.readOnly          = false;
    writeInput.style.borderColor = 'var(--border)';
    writeFeedback.style.display  = 'none';
    writeFeedback.innerHTML      = '';
    document.getElementById('seq-write-validate').disabled = false;
    writeZone.style.display = 'flex';
    setTimeout(() => writeInput.focus(), 50);
    const validate = () => handleSequenceWrite(writeInput.value.trim(), correctAnswers, pair, questions, qIdx, isRetry);
    document.getElementById('seq-write-validate').onclick = validate;
    writeInput.onkeydown = e => { if (e.key === 'Enter') validate(); };

  // ── Cliquer sur l'item ─────────────────────────────────────────────────────
  } else if (q.type === 'click-item') {
    const correctItemIndices = (q.correctItemIndices && q.correctItemIndices.length) ? q.correctItemIndices : [0];
    const foundItemIndices   = new Set();
    displayEl.style.display  = 'flex';
    showAgainBtn.style.display = 'none';
    const allItemEls = Array.from(displayEl.querySelectorAll('.sequence-item-box, .sequence-text-display'));
    allItemEls.forEach((el, i) => {
      el.classList.remove('item-done', 'correct', 'incorrect', 'missed');
      el.dataset.itemIndex = String(i);
      el.classList.add('item-clickable');
      el.onclick = () => handleClickItemResponse(i, correctItemIndices, foundItemIndices, pair, questions, qIdx, isRetry);
    });

  // ── Dénomination : mot à trous, clic sur l'image ou le mot → mot complet ───
  // Réponse orale : même zone, mais sans image ni mot à trous (le mot reste caché
  // jusqu'à « Vérifier ma réponse »), et l'item reste masqué comme pour les autres questions.
  } else if (q.type === 'naming' || q.type === 'oral') {
    const isOral = q.type === 'oral';
    if (!isOral) {
      displayEl.style.display    = 'flex';
      showAgainBtn.style.display = 'none';
    }
    const fullWord = q.namingWord || correctAnswers[0] || '';
    const hint     = isOral ? '?' : (q.namingHint || makeNamingHint(fullWord));
    const wordEl   = document.getElementById('seq-naming-word');
    const askEl    = document.getElementById('seq-naming-ask');
    const judgeEl  = document.getElementById('seq-naming-judge');
    wordEl.textContent = hint;
    wordEl.classList.remove('revealed');
    askEl.style.display   = 'flex';
    judgeEl.style.display = 'none';
    document.querySelectorAll('#seq-naming-zone .seq-naming-btn').forEach(btn => { btn.disabled = false; });
    // Étape 2 : le mot complet apparaît, le thérapeute juge la réponse donnée
    const checkAnswer = () => {
      if (isWaiting || judgeEl.style.display !== 'none') return;
      wordEl.textContent = fullWord;
      wordEl.classList.add('revealed');
      askEl.style.display   = 'none';
      judgeEl.style.display = 'flex';
    };
    wordEl.onclick = checkAnswer;
    if (!isOral) Array.from(displayEl.querySelectorAll('.sequence-item-box, .sequence-text-display')).forEach(el => {
      el.classList.add('naming-clickable');
      el.onclick = checkAnswer;
    });
    document.getElementById('seq-naming-check').onclick     = checkAnswer;
    document.getElementById('seq-naming-unknown').onclick   = () => handleNamingResponse(false, false, fullWord, pair, questions, qIdx);
    document.getElementById('seq-naming-correct').onclick   = () => handleNamingResponse(true,  true,  fullWord, pair, questions, qIdx);
    document.getElementById('seq-naming-incorrect').onclick = () => handleNamingResponse(false, true,  fullWord, pair, questions, qIdx);
    document.getElementById('seq-naming-zone').style.display = 'flex';

  // ── Ordre de clic : cliquer sur les propositions dans l'ordre exact ────────
  } else if (q.type === 'order') {
    const orderChoices = q.choices || [];
    let order = orderChoices.map((c, i) => i);
    if (order.length > 1) {
      // Mélange, en évitant de présenter directement la bonne séquence
      do { order = shuffleArray(order); } while (order.every((v, i) => v === i));
    }
    const clicked = [];
    order.forEach(origIdx => {
      const choice = orderChoices[origIdx];
      const btn = document.createElement('button');
      btn.className = 'sequence-choice-btn';
      btn.dataset.value = choice;
      btn.dataset.orderIndex = String(origIdx);
      fillChoiceBtn(btn, q, origIdx);
      btn.addEventListener('click', () =>
        handleOrderResponse(origIdx, btn, clicked, orderChoices, pair, questions, qIdx, isRetry));
      choicesEl.appendChild(btn);
    });
    choicesEl.style.display = 'flex';

  // ── Choix multiples ────────────────────────────────────────────────────────
  } else {
    // Les réponses sont repérées par leur index : une réponse image/son peut ne pas avoir de texte.
    const numChoices   = (q.choices || []).length;
    const validCorrect = correctIndices.filter(i => i < numChoices);
    let order = [...Array(numChoices).keys()];
    if (q.shuffleAnswers !== false) order = shuffleArray(order);
    const foundIndices = new Set();
    order.forEach((origIdx, pos) => {
      const btn = document.createElement('button');
      btn.className     = 'sequence-choice-btn';
      btn.dataset.index = String(origIdx);
      fillChoiceBtn(btn, q, origIdx, pos);
      btn.addEventListener('click', () =>
        handleSequenceResponse(origIdx, validCorrect, foundIndices, pair, questions, qIdx, isRetry));
      choicesEl.appendChild(btn);
    });
    choicesEl.style.display = 'flex';
  }

  isWaiting    = false;
  pairStartTime = Date.now();
}

// ── Gestion des réponses ───────────────────────────────────────────────────
function handleSequenceResponse(chosenIdx, correctIndices, foundIndices, pair, questions, qIdx, isRetry) {
  if (isWaiting) return;
  const q = questions[qIdx];
  const choicesEl = document.getElementById('sequence-choices');
  const allBtns = Array.from(choicesEl.querySelectorAll('.sequence-choice-btn'));
  const btnIndex = b => parseInt(b.dataset.index, 10);
  const clickedBtn = allBtns.find(b => btnIndex(b) === chosenIdx);
  const isCorrect = correctIndices.includes(chosenIdx);
  const correctAnswers = correctIndices.map(i => choiceLabel(q, i));
  responses.push({ pairId: pair.id, type: 'sequence', questionIndex: qIdx, chosen: choiceLabel(q, chosenIdx), isCorrect, correctAnswer: correctAnswers[0] || '', correctAnswers, isRetry: !!isRetry, isExample: pairIndex < currentExampleCount, timeMs: Date.now() - pairStartTime });

  if (isCorrect) {
    foundIndices.add(chosenIdx);
    if (clickedBtn) { clickedBtn.classList.add('correct'); clickedBtn.disabled = true; }
    if (foundIndices.size < correctIndices.length) return;
    // All correct answers found → advance
    isWaiting = true;
    stopAudio();
    allBtns.forEach(b => { b.disabled = true; });
    afterFeedback(() => advance(pair, questions, qIdx, isRetry), 700);
  } else {
    // Wrong answer → disable all, show missed, handle retry
    isWaiting = true;
    stopAudio();
    allBtns.forEach(b => {
      b.disabled = true;
      const idx = btnIndex(b);
      if (idx === chosenIdx) b.classList.add('incorrect');
      // Only reveal correct answers on the final attempt (retry or no-retry-allowed), not the first wrong attempt when retry is available
      else if ((isRetry || q.allowRetry === false) && q.highlightCorrectOnRetry !== false && correctIndices.includes(idx) && !foundIndices.has(idx)) b.classList.add('missed');
    });
    afterFeedback(() => resolveQuestion(false, q, pair, questions, qIdx, isRetry), 1200);
  }
}

// Contenu d'un bouton de réponse : image, texte (ou symboles [sq:…]) et bouton « écouter ».
// pos (position affichée) sert de repère A, B, C… pour une réponse uniquement sonore.
function fillChoiceBtn(btn, q, i, pos) {
  const text  = (q.choices || [])[i] || '';
  const media = getChoiceMedia(q, i);
  if (media) btn.classList.add('has-media');
  if (media && media.imageUrl) {
    const img = document.createElement('img');
    img.className = 'choice-img';
    img.src = media.imageUrl;
    img.alt = text;
    img.draggable = false;
    btn.appendChild(img);
  }
  if (media && media.audioUrl) {
    // Écouter ne répond pas : le clic est arrêté avant d'atteindre le bouton de réponse.
    const sound = document.createElement('span');
    sound.className = 'choice-sound';
    sound.setAttribute('role', 'button');
    sound.title = 'Écouter';
    sound.textContent = '🔊';
    sound.addEventListener('click', e => {
      e.stopPropagation();
      if (btn.disabled) return;
      document.querySelectorAll('#sequence-choices .choice-sound.playing').forEach(el => el.classList.remove('playing'));
      sound.classList.add('playing');
      playAudioUrl(media.audioUrl, () => sound.classList.remove('playing'));
    });
    btn.appendChild(sound);
  }
  if (hasSqCodes(text)) btn.appendChild(renderSqChoice(text));
  else if (text || !media) {
    const label = document.createElement('span');
    label.className = 'choice-text';
    label.textContent = text;
    btn.appendChild(label);
  } else if (!media.imageUrl && pos != null) {
    const letter = document.createElement('span');
    letter.className = 'choice-text choice-letter';
    letter.textContent = String.fromCharCode(65 + pos);
    btn.appendChild(letter);
  }
}

// Ordre de clic : la bonne séquence est l'ordre des réponses saisies dans l'éditeur.
// Une seule réponse enregistrée par question (juste si toute la séquence est respectée).
function handleOrderResponse(origIdx, btn, clicked, orderChoices, pair, questions, qIdx, isRetry) {
  if (isWaiting) return;
  const q = questions[qIdx];
  const choicesEl = document.getElementById('sequence-choices');
  const allBtns = Array.from(choicesEl.querySelectorAll('.sequence-choice-btn'));
  const expected = clicked.length;
  const record = (isCorrect) => {
    const fullAnswer = orderChoices.join(' → ');
    responses.push({ pairId: pair.id, type: 'sequence', questionIndex: qIdx, chosen: clicked.map(i => orderChoices[i]).join(' → '), isCorrect, correctAnswer: fullAnswer, correctAnswers: [fullAnswer], isRetry: !!isRetry, isExample: pairIndex < currentExampleCount, timeMs: Date.now() - pairStartTime });
  };
  clicked.push(origIdx);
  if (origIdx === expected) {
    btn.classList.add('correct');
    btn.disabled = true;
    btn.dataset.rank = String(clicked.length);
    if (clicked.length < orderChoices.length) return;
    isWaiting = true;
    record(true);
    // Séquence complète : le mot reconstitué s'affiche (ex. AR + MOI + RE → ARMOIRE)
    const wordEl = document.createElement('div');
    wordEl.className = 'order-result-word';
    wordEl.textContent = orderChoices.join('');
    choicesEl.appendChild(wordEl);
    afterFeedback(() => advance(pair, questions, qIdx, isRetry), 2000);
  } else {
    isWaiting = true;
    btn.classList.add('incorrect');
    allBtns.forEach(b => {
      b.disabled = true;
      if ((isRetry || q.allowRetry === false) && q.highlightCorrectOnRetry !== false && !b.classList.contains('correct') && b !== btn) b.classList.add('missed');
    });
    record(false);
    afterFeedback(() => resolveQuestion(false, q, pair, questions, qIdx, isRetry), 1200);
  }
}

function handleClickItemResponse(chosenIdx, correctItemIndices, foundItemIndices, pair, questions, qIdx, isRetry) {
  if (isWaiting) return;
  if (foundItemIndices.has(chosenIdx)) return;  // item déjà trouvé : ne pas recompter
  const q = questions[qIdx];
  const displayEl  = document.getElementById('sequence-display');
  const allItemEls = Array.from(displayEl.querySelectorAll('.sequence-item-box, .sequence-text-display'));
  const clickedEl  = allItemEls.find(el => el.dataset.itemIndex === String(chosenIdx));
  const isCorrect  = correctItemIndices.includes(chosenIdx);
  responses.push({ pairId: pair.id, type: 'sequence', questionIndex: qIdx, chosen: String(chosenIdx), isCorrect, correctAnswer: String(correctItemIndices[0] ?? 0), correctAnswers: correctItemIndices.map(String), isRetry: !!isRetry, isExample: pairIndex < currentExampleCount, timeMs: Date.now() - pairStartTime });

  if (isCorrect) {
    foundItemIndices.add(chosenIdx);
    if (clickedEl) { clickedEl.classList.add('correct'); clickedEl.classList.add('item-done'); }
    if (foundItemIndices.size < correctItemIndices.length) return;
    isWaiting = true;
    allItemEls.forEach(el => el.classList.add('item-done'));
    afterFeedback(() => advance(pair, questions, qIdx, isRetry), 700);
  } else {
    isWaiting = true;
    allItemEls.forEach(el => {
      el.classList.add('item-done');
      const idx = parseInt(el.dataset.itemIndex);
      if (idx === chosenIdx) el.classList.add('incorrect');
      else if ((isRetry || q.allowRetry === false) && q.highlightCorrectOnRetry !== false && correctItemIndices.includes(idx) && !foundItemIndices.has(idx)) el.classList.add('missed');
    });
    afterFeedback(() => resolveQuestion(false, q, pair, questions, qIdx, isRetry), 1200);
  }
}

// attempted = le patient a proposé un mot (« Vérifier ma réponse ») ; false = « Je ne sais pas ».
// Pas de 2ᵉ essai : le mot complet a déjà été montré.
function handleNamingResponse(isCorrect, attempted, fullWord, pair, questions, qIdx) {
  if (isWaiting) return;
  isWaiting = true;
  responses.push({ pairId: pair.id, type: 'naming', questionIndex: qIdx, chosen: isCorrect ? fullWord : '', isCorrect, attempted, correctAnswer: fullWord, correctAnswers: [fullWord], isRetry: false, isExample: pairIndex < currentExampleCount, timeMs: Date.now() - pairStartTime });
  document.querySelectorAll('#seq-naming-zone .seq-naming-btn').forEach(btn => { btn.disabled = true; });
  const wordEl = document.getElementById('seq-naming-word');
  wordEl.textContent = fullWord;
  wordEl.classList.add('revealed');
  // « Je ne sais pas » : on laisse le temps de lire le mot complet
  afterFeedback(() => advance(pair, questions, qIdx, false), attempted ? 700 : 2000);
}

// Annule tout ce qui est en attente dans l'exercice (affichage, pause, feedback,
// Go/No-Go, audio) : partagé par quitter, arrêter et revenir à l'item précédent.
function cancelPendingExercise() {
  if (sequenceTimer) { clearTimeout(sequenceTimer); sequenceTimer = null; }
  if (pauseTimer) { clearTimeout(pauseTimer); pauseTimer = null; }
  document.getElementById('seq-pause-screen').style.display = 'none';
  document.getElementById('example-transition-screen').style.display = 'none';
  _exampleTransitionResumeFn = null;
  _displayGen++;
  _navGen++;
  _gngCancelTimers();
  stopAudio();
}

// Enchaînement différé après le feedback d'une réponse, annulé si l'on a navigué entre-temps.
function afterFeedback(fn, ms) {
  const gen = _navGen;
  setTimeout(() => { if (gen === _navGen) fn(); }, ms);
}

function resolveQuestion(isCorrect, q, pair, questions, qIdx, isRetry) {
  if (!isCorrect && !isRetry && q.allowRetry !== false) {
    if (q.showOnRetry !== false && q.replayWithTimer === true && !pairSkipsDisplay(pair, currentExercise)) {
      startSequenceDisplay(pair, () => startSequenceQuestion(pair, qIdx, true, true));
    } else {
      startSequenceQuestion(pair, qIdx, true);
    }
  } else {
    advance(pair, questions, qIdx, isRetry);
  }
}

function advance(pair, questions, qIdx, isRetry) {
  if (qIdx + 1 < questions.length) {
    startSequenceQuestion(pair, qIdx + 1, false);
  } else {
    previousPairWasCorrect = responses.length > 0 ? responses[responses.length - 1].isCorrect : null;
    pairIndex++;
    if (pairIndex >= currentPairs.length) {
      finishExercise();
    } else if (currentExampleCount > 0 && pairIndex === currentExampleCount) {
      showExampleTransitionScreen(renderPair);
    } else if (currentExercise.pauseBetweenPairs) {
      showPauseScreen();
    } else {
      renderPair();
    }
  }
}

let _exampleTransitionResumeFn = null;

// Écran manuel affiché une fois les paires/essais d'exemple terminés, pour marquer
// clairement la fin de l'entraînement avant de démarrer la partie notée.
function showExampleTransitionScreen(resumeFn) {
  if (sequenceTimer) { clearTimeout(sequenceTimer); sequenceTimer = null; }
  stopAudio();
  _exampleTransitionResumeFn = resumeFn;
  updatePrevItemBtn();
  document.getElementById('sequence-container').style.display = 'none';
  document.getElementById('example-badge').style.display = 'none';
  document.getElementById('keyboard-hint').textContent = '';
  document.getElementById('example-transition-screen').style.display = 'flex';
}

document.getElementById('btn-start-real-exercise').addEventListener('click', () => {
  document.getElementById('example-transition-screen').style.display = 'none';
  const resumeFn = _exampleTransitionResumeFn;
  _exampleTransitionResumeFn = null;
  if (resumeFn) resumeFn();
});

function showPauseScreen() {
  if (sequenceTimer) { clearTimeout(sequenceTimer); sequenceTimer = null; }
  stopAudio();
  const pauseDur = currentExercise.pauseDuration != null ? currentExercise.pauseDuration : 5000;
  document.getElementById('sequence-container').style.display = 'none';
  document.getElementById('keyboard-hint').textContent = '';
  document.getElementById('seq-pause-label').textContent = pairProgress(pairIndex).label;
  const bar = document.getElementById('seq-pause-countdown-bar');
  bar.style.transition = 'none';
  bar.style.width = '100%';
  bar.getBoundingClientRect();
  bar.style.transition = 'width ' + pauseDur + 'ms linear';
  bar.style.width = '0%';
  document.getElementById('seq-pause-continue').onclick = resumeFromPause;
  document.getElementById('seq-pause-screen').style.display = 'flex';
  updatePrevItemBtn();
  pauseTimer = setTimeout(resumeFromPause, pauseDur);
}

function resumeFromPause() {
  if (pauseTimer) { clearTimeout(pauseTimer); pauseTimer = null; }
  document.getElementById('seq-pause-screen').style.display = 'none';
  renderPair();
}

// ── Retour à l'item précédent ──────────────────────────────────────────────
// Depuis un item : revient à l'item affiché avant. Depuis l'écran de pause ou
// de fin des exemples : revient à l'item qui vient d'être répondu.
function updatePrevItemBtn() {
  document.getElementById('btn-prev-item').disabled = !pairHistory.some(h => h.pairIndex < pairIndex);
}

function goToPreviousItem() {
  while (pairHistory.length && pairHistory[pairHistory.length - 1].pairIndex >= pairIndex) pairHistory.pop();
  const target = pairHistory.pop();
  if (!target) return;
  cancelPendingExercise();
  responses.length = target.responseStart;
  previousPairWasCorrect = responses.length > 0 ? responses[responses.length - 1].isCorrect : null;
  pairIndex = target.pairIndex;
  renderPair();
}

document.getElementById('btn-prev-item').addEventListener('click', goToPreviousItem);

// ── Clavier virtuel (tablette) ────────────────────────────────────────────────
// Le clavier recouvre une bonne partie de l'écran et le navigateur fait défiler
// la page pour garder le champ visible : l'item sort alors de l'écran. Tant que
// le clavier est ouvert pendant une saisie libre, la carte de l'exercice est
// calée sur la zone encore visible et compactée (cf. body.keyboard-open, session.css).
let _kbBaseHeight = 0;
function _visibleHeight() { return window.visualViewport ? window.visualViewport.height : window.innerHeight; }
function syncKeyboardMode() {
  const input = document.getElementById('seq-write-input');
  const typing = document.activeElement === input && input.offsetParent !== null;
  const h = _visibleHeight();
  // Hauteur de référence (clavier fermé), mise à jour hors saisie : suit les rotations.
  if (!typing || h > _kbBaseHeight) _kbBaseHeight = h;
  const open = typing && h < _kbBaseHeight - 120;
  document.body.classList.toggle('keyboard-open', open);
  if (open) {
    const root = document.documentElement.style;
    root.setProperty('--kb-top', (window.visualViewport ? window.visualViewport.offsetTop : 0) + 'px');
    root.setProperty('--kb-height', h + 'px');
  }
}
_kbBaseHeight = _visibleHeight();
document.addEventListener('focusin',  syncKeyboardMode);
document.addEventListener('focusout', () => setTimeout(syncKeyboardMode, 0));
window.addEventListener('resize', syncKeyboardMode);
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', syncKeyboardMode);
  window.visualViewport.addEventListener('scroll', syncKeyboardMode);
}

function handleSequenceWrite(typed, correctAnswers, pair, questions, qIdx, isRetry) {
  if (isWaiting) return;
  isWaiting = true;
  const q = questions[qIdx];
  const isCorrect = correctAnswers.some(a => a.trim().toLowerCase() === typed.toLowerCase());
  const correctAnswer = correctAnswers[0] || '';
  responses.push({ pairId: pair.id, type: 'sequence', questionIndex: qIdx, chosen: typed, isCorrect, correctAnswer, correctAnswers, isRetry: !!isRetry, isExample: pairIndex < currentExampleCount, timeMs: Date.now() - pairStartTime });
  const writeInput    = document.getElementById('seq-write-input');
  const writeFeedback = document.getElementById('seq-write-feedback');
  // readOnly plutôt que disabled : le champ garde le focus, le clavier de la
  // tablette reste ouvert pendant le retour au lieu de se fermer puis rouvrir.
  writeInput.readOnly = true;
  document.getElementById('seq-write-validate').disabled = true;
  writeInput.style.borderColor = isCorrect ? 'var(--success)' : 'var(--danger)';
  if (!isCorrect) {
    writeFeedback.style.display = 'block';
    writeFeedback.innerHTML = 'Réponse correcte : <strong>' + escapeHtml(correctAnswers.join(' / ')) + '</strong>';
  }
  const delay = isCorrect ? 700 : 1800;
  afterFeedback(() => {
    writeInput.readOnly = false;
    document.getElementById('seq-write-validate').disabled = false;
    resolveQuestion(isCorrect, q, pair, questions, qIdx, isRetry);
  }, delay);
}

function getDirectionsForOpts(dir, numOpts) {
  const opp = OPPOSITE[dir];
  if (numOpts <= 2) return [dir, opp];
  const all = ['left','right','up','down'];
  const perp = all.filter(d => d !== dir && d !== opp);
  if (numOpts === 3) return [dir, opp, perp[0]];
  return ['left', 'right', 'up', 'down'];
}

function handleDirectionResponse(pressed, correctDir, activeDirs, pair, questions, qIdx, isRetry) {
  if (isWaiting) return;
  if (!activeDirs.includes(pressed)) return;
  const q = questions[qIdx];
  const isCorrect = pressed === correctDir;
  responses.push({ pairId: pair.id, type: 'direction', questionIndex: qIdx, pressed, isCorrect, correctAnswer: correctDir, isRetry: !!isRetry, isExample: pairIndex < currentExampleCount, timeMs: Date.now() - pairStartTime });
  isWaiting = true;
  const choicesEl = document.getElementById('sequence-choices');
  Array.from(choicesEl.querySelectorAll('[data-dir]')).forEach(btn => {
    btn.disabled = true;
    if (btn.dataset.dir === pressed) { btn.style.borderColor = isCorrect ? 'var(--success)' : 'var(--danger)'; btn.style.background = isCorrect ? 'var(--success-bg)' : 'var(--danger-bg)'; }
    else if (!isCorrect && btn.dataset.dir === correctDir && q.highlightCorrectOnRetry !== false && (isRetry || q.allowRetry === false)) { btn.style.borderColor = 'var(--success)'; btn.style.background = 'var(--success-bg)'; btn.style.opacity = '0.6'; }
  });
  afterFeedback(() => resolveQuestion(isCorrect, q, pair, questions, qIdx, isRetry), 700);
}

document.addEventListener('keydown', e => {
  if (document.getElementById('view-exercise').style.display === 'flex') {
    if (!currentPairs[pairIndex]) return;
    const q = currentPairQuestions[currentQuestionIndex];
    if (q && q.type === 'direction') {
      const map = { ArrowLeft:'left', ArrowRight:'right', ArrowUp:'up', ArrowDown:'down' };
      const dir = map[e.key];
      if (dir) {
        e.preventDefault();
        const btn = document.querySelector('#sequence-choices [data-dir="'+dir+'"]:not(:disabled)');
        if (btn && !isWaiting) btn.click();
      }
    } else if (q && (q.type || 'choice') === 'choice') {
      const choiceBtns = Array.from(document.querySelectorAll('#sequence-choices .sequence-choice-btn:not(:disabled)'));
      if (!isWaiting && choiceBtns.length > 0) {
        if (e.key === 'ArrowLeft') { e.preventDefault(); choiceBtns[0].click(); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); choiceBtns[choiceBtns.length - 1].click(); }
      }
    }
  }
});

// ── Fin de session ─────────────────────────────────────────────────────────
function finishExercise(isPartial) {
  if (isPartial && responses.length === 0 && pairIndex === 0) {
    if (sequenceTimer) { clearTimeout(sequenceTimer); sequenceTimer = null; }
    stopAudio();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    showView('setup');
    return;
  }

  const totalTimeMs = Date.now() - exerciseStartTime;
  let score = 0, totalReactionMs = 0, reactionCount = 0;
  let errorsLeft = 0, errorsRight = 0, hasDirectionQuestions = false;
  const namingStats = { unknown: 0, attempted: 0, correct: 0 };
  let hasNamingQuestions = false;

  const totalQuestionsInExercise = currentPairs.reduce((sum, p, idx) =>
    idx < currentExampleCount ? sum : sum + getPairQuestions(p).length, 0);

  // Une question = une unité de score, même si elle attend plusieurs réponses (une
  // réponse enregistrée par clic) : juste seulement si toutes ses réponses (hors 2ᵉ essai) le sont.
  const scored = new Map();
  responses.forEach(r => {
    if (r.isRetry || r.isExample) return;
    const key = r.pairId ? r.pairId + '|' + r.questionIndex : 'noid' + scored.size;  // anciennes paires sans id : jamais fusionnées
    const q = scored.get(key) || { questionIndex: r.questionIndex, isCorrect: true };
    if (!r.isCorrect) q.isCorrect = false;
    scored.set(key, q);
  });
  if (isPartial && scored.size === 0) {  // arrêt avant toute réponse notée : rien à enregistrer
    if (sequenceTimer) { clearTimeout(sequenceTimer); sequenceTimer = null; }
    stopAudio();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    showView('setup');
    return;
  }
  const effectiveTotalQuestions = Math.max(isPartial ? scored.size : totalQuestionsInExercise, 1);

  // Score par position de question, pour les exercices à plusieurs questions par paire
  // (ex. rappel du mot + question d'interférence) : permet de distinguer d'où viennent les erreurs.
  const questionIndexStats = {};
  scored.forEach(q => {
    if (q.isCorrect) score++;
    const stats = questionIndexStats[q.questionIndex] || (questionIndexStats[q.questionIndex] = { score: 0, total: 0 });
    stats.total++;
    if (q.isCorrect) stats.score++;
  });

  responses.forEach(r => {
    if (r.isRetry || r.isExample) return;
    totalReactionMs += r.timeMs; reactionCount++;
    if (r.type === 'direction') {
      hasDirectionQuestions = true;
      if (!r.isCorrect) {
        if (r.correctAnswer === 'left') errorsLeft++;
        else if (r.correctAnswer === 'right') errorsRight++;
      }
    }
    if (r.type === 'naming') {
      hasNamingQuestions = true;
      if (!r.attempted) namingStats.unknown++;
      else { namingStats.attempted++; if (r.isCorrect) namingStats.correct++; }
    }
  });

  const avgReactionMs = reactionCount > 0 ? Math.round(totalReactionMs / reactionCount) : null;

  const newSession = {
    id: newId('sess'), exerciseId: currentExercise.id, exerciseName: currentExercise.name,
    patientName: currentPatient, patientId: currentPatientId, date: new Date().toISOString(),
    totalTimeMs, totalPairs: effectiveTotalQuestions, score, responses, notes: '',
    ...(isPartial ? { partial: true, pairsAttempted: pairIndex, totalPairsInExercise: totalQuestionsInExercise } : {}),
    ...(currentFailedOnly ? { failedOnly: true } : {}),
    ...(hasDirectionQuestions ? { errorsLeft, errorsRight } : {}),
    ...(hasNamingQuestions ? { namingStats } : {}),
    ...(Object.keys(questionIndexStats).length > 1 ? { questionIndexStats } : {}),
  };
  sessions.push(newSession);
  currentSessionId = newSession.id;
  try { saveSessions(); } catch(e) {}
  discardResumedPause();
  document.getElementById('session-notes').value = '';

  const partialNote = document.getElementById('results-partial-note');
  const notes = [
    currentFailedOnly ? 'Items échoués seulement — ' + currentPairs.length + ' item' + (currentPairs.length > 1 ? 's' : '') : '',
    isPartial ? 'Résultats partiels — ' + pairIndex + ' paire' + (pairIndex > 1 ? 's' : '') + ' sur ' + currentPairs.length : '',
  ].filter(Boolean);
  partialNote.style.display = notes.length ? '' : 'none';
  partialNote.textContent = notes.join(' · ');
  syncRetryFailedBtn();

  document.getElementById('progress-fill').style.width = isPartial
    ? (pairIndex / currentPairs.length * 100) + '%'
    : '100%';
  document.getElementById('results-meta').textContent  = 'Patient : ' + currentPatient + '  ·  ' + currentExercise.name;
  document.getElementById('res-score').textContent = score + ' / ' + effectiveTotalQuestions + ' (' + Math.round(score/effectiveTotalQuestions*100) + '%)';
  document.getElementById('res-time').textContent  = formatDuration(totalTimeMs);
  document.getElementById('card-avg-reaction').style.display = avgReactionMs !== null ? 'block' : 'none';
  if (avgReactionMs !== null) document.getElementById('res-avg-reaction').textContent = (avgReactionMs / 1000).toFixed(2) + ' s';
  document.getElementById('card-errors-left').style.display = hasDirectionQuestions ? 'block' : 'none';
  document.getElementById('card-errors-right').style.display = hasDirectionQuestions ? 'block' : 'none';
  if (hasDirectionQuestions) {
    document.getElementById('res-errors-left').textContent = errorsLeft;
    document.getElementById('res-errors-right').textContent = errorsRight;
  }
  document.getElementById('gonogo-result-panel').style.display = 'none';
  document.getElementById('naming-result-panel').style.display = hasNamingQuestions ? 'block' : 'none';
  if (hasNamingQuestions) {
    document.getElementById('naming-res-unknown').textContent = namingStats.unknown;
    document.getElementById('naming-res-checked').textContent = namingStats.attempted;
    document.getElementById('naming-res-correct').textContent = formatNamingCorrect(namingStats);
  }
  renderQuestionBreakdown(questionIndexStats);
  renderFailedItems(newSession);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  showView('session-result');
  if (typeof celebrateResult === 'function') celebrateResult(score, effectiveTotalQuestions);
  if (typeof showRewardResult === 'function') showRewardResult(newSession);
}

function renderFailedItems(session) {
  const panel = document.getElementById('failed-items-panel');
  const body  = document.getElementById('failed-items-body');
  const { ul, count } = buildFailedItemsList(session, currentExercise);
  body.innerHTML = '';
  panel.style.display = count ? 'block' : 'none';
  if (!count) return;
  document.getElementById('failed-items-title').textContent = 'Items échoués (' + count + ')';
  body.appendChild(ul);
}

function renderQuestionBreakdown(questionIndexStats) {
  const panel = document.getElementById('question-breakdown-panel');
  const grid  = document.getElementById('question-breakdown-grid');
  const indices = Object.keys(questionIndexStats).map(Number).sort((a, b) => a - b);
  if (indices.length <= 1) { panel.style.display = 'none'; return; }

  grid.innerHTML = '';
  indices.forEach(idx => {
    const { score: s, total: t } = questionIndexStats[idx];
    const pct = t > 0 ? Math.round(s / t * 100) : 0;
    const card = document.createElement('div');
    card.className = 'result-card';
    card.innerHTML = '<div class="label">Question ' + (idx + 1) + '</div>' +
      '<div class="value good">' + s + ' / ' + t + ' (' + pct + '%)</div>';
    grid.appendChild(card);
  });
  panel.style.display = 'block';
}

// Prépare les paires d'un nouveau passage : tout l'exercice, ou seulement les items
// échoués à la dernière session du patient (si aucun, tout l'exercice).
function prepareRunPairs(failedOnly) {
  const failed = failedOnly ? lastFailedPairs(currentExercise, currentPatientId) : null;
  currentFailedOnly = !!failed;
  buildCurrentPairs(currentExercise, currentShuffleEnabled, failed && failed.pairs);
}

// Bouton « Refaire les items échoués » de l'écran de résultats.
function syncRetryFailedBtn() {
  const failed = lastFailedPairs(currentExercise, currentPatientId);
  const btn = document.getElementById('btn-retry-failed');
  btn.style.display = failed ? '' : 'none';
  if (failed) btn.textContent = 'Refaire les items échoués (' + failed.pairs.length + ')';
}

function restartExercise(failedOnly) {
  pendingResume = null;
  if (currentExercise && currentExercise.type !== 'gonogo') prepareRunPairs(failedOnly);
  showInstruction(null);
}

document.getElementById('btn-restart').addEventListener('click', () => restartExercise(false));
document.getElementById('btn-retry-failed').addEventListener('click', () => restartExercise(true));
document.getElementById('btn-see-progress').addEventListener('click', () => showView('results'));

document.getElementById('session-notes').addEventListener('input', () => {
  const session = sessions.find(s => s.id === currentSessionId); if (!session) return;
  session.notes = document.getElementById('session-notes').value;
  saveSessions();
});

// ── Plein écran ────────────────────────────────────────────────────────────
function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => {});
  } else {
    document.exitFullscreen().catch(() => {});
  }
}

document.getElementById('btn-quit-exercise').addEventListener('click', () => {
  cancelPendingExercise();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  showView('setup');
});

document.getElementById('btn-stop-exercise').addEventListener('click', () => {
  cancelPendingExercise();
  if (currentExercise && currentExercise.type === 'gonogo') {
    finishGoNoGo(true);
  } else {
    finishExercise(true);
  }
});

document.getElementById('btn-fullscreen').addEventListener('click', toggleFullscreen);
document.getElementById('btn-fullscreen-setup').addEventListener('click', toggleFullscreen);

// ═══════════════════════════════════════════════════════════════════════════════
// GO / NO-GO SESSION
// ═══════════════════════════════════════════════════════════════════════════════
let _gng = { trials: [], index: 0, responses: [], timer: null, itiTimer: null, trialStart: 0, gen: 0, exampleCount: 0 };

function _gngCancelTimers() {
  if (_gng.timer)    { clearTimeout(_gng.timer);    _gng.timer    = null; }
  if (_gng.itiTimer) { clearTimeout(_gng.itiTimer); _gng.itiTimer = null; }
  _gng.gen++;
  const display = document.getElementById('sequence-display');
  display.onclick = null;
  display.classList.remove('gng-clickable', 'gng-feedback-correct', 'gng-feedback-incorrect');
}

// index/responses : reprise d'un exercice mis en pause (sinon départ du premier essai).
function startGoNoGoSession(index = 0, responses = []) {
  _gng.trials       = currentExercise.trials || [];
  _gng.index        = index;
  _gng.responses    = responses;
  _gng.gen          = 0;
  _gng.exampleCount = Math.min(currentExercise.exampleTrialCount || 0, _gng.trials.length);
  document.getElementById('sequence-container').style.display = 'flex';
  document.getElementById('keyboard-hint').textContent = 'Cliquez sur l\'item si c\'est un signal GO';
  document.getElementById('sequence-question').style.display  = 'none';
  document.getElementById('sequence-choices').style.display   = 'none';
  document.getElementById('seq-show-again-btn').style.display = 'none';
  document.getElementById('seq-write-zone').style.display     = 'none';
  document.getElementById('seq-naming-zone').style.display    = 'none';
  if (index > 0 && index === _gng.exampleCount) showExampleTransitionScreen(_gngRenderIti);
  else _gngRenderIti();
}

function _gngRenderIti() {
  const trial = _gng.trials[_gng.index];
  if (!trial) { finishGoNoGo(false); return; }

  const iti = currentExercise.iti != null ? currentExercise.iti : 500;
  const display  = document.getElementById('sequence-display');
  const timerBar = document.getElementById('sequence-timer-bar');

  _gngCancelTimers();
  // L'écran de fin des exemples masque le conteneur : le rétablir au retour des essais.
  document.getElementById('sequence-container').style.display = 'flex';
  timerBar.style.display  = 'none';
  display.style.display   = 'flex';
  display.innerHTML       = '';
  display.onclick         = null;
  display.classList.remove('gng-clickable');

  const fix = document.createElement('div');
  fix.className   = 'sequence-text-display';
  fix.textContent = '+';
  fix.style.cssText = 'color:var(--border);font-size:56px;font-weight:300;user-select:none';
  display.appendChild(fix);

  document.getElementById('example-badge').style.display = _gng.index < _gng.exampleCount ? '' : 'none';
  const progress = progressInfo(_gng.index, _gng.trials.length, _gng.exampleCount);
  document.getElementById('progress-fill').style.width  = progress.pct + '%';
  document.getElementById('progress-label').textContent = progress.label;

  const gen = ++_gng.gen;
  _gng.itiTimer = setTimeout(() => {
    if (gen !== _gng.gen) return;
    _gng.itiTimer = null;
    _gngRenderTrial();
  }, iti > 0 ? iti : 50);
}

function _gngRenderTrial() {
  const trial = _gng.trials[_gng.index];
  if (!trial) { finishGoNoGo(false); return; }

  const dur = trial.duration != null ? trial.duration
    : (currentExercise.defaultTrialDuration != null ? currentExercise.defaultTrialDuration : 1000);

  const display   = document.getElementById('sequence-display');
  const timerBar  = document.getElementById('sequence-timer-bar');
  const timerFill = document.getElementById('sequence-timer-fill');

  display.innerHTML = '';
  display.style.display = 'flex';
  const el = document.createElement('div');
  el.className = 'sequence-text-display';
  applyItemStyle(el, trial.item || { type: 'text', text: '?' });
  display.appendChild(el);

  timerBar.style.display    = '';
  timerFill.style.transition = 'none';
  timerFill.style.width      = '100%';
  timerFill.getBoundingClientRect();
  timerFill.style.transition = 'width ' + dur + 'ms linear';
  timerFill.style.width      = '0%';

  _gng.trialStart = Date.now();
  const gen = ++_gng.gen;

  display.classList.add('gng-clickable');
  display.onclick = () => {
    if (gen !== _gng.gen) return;
    _gng.timer && clearTimeout(_gng.timer);
    _gng.timer = null;
    _gng.gen++;
    display.onclick = null;
    display.classList.remove('gng-clickable');

    const rt       = Date.now() - _gng.trialStart;
    const isCorrect = trial.isGo;
    _gng.responses.push({ trialId: trial.id, type: 'gonogo', isGo: trial.isGo, reacted: true, isCorrect, isExample: _gng.index < _gng.exampleCount, reactionTimeMs: rt });
    _gngShowFeedback(isCorrect, _gngAdvance);
  };

  _gng.timer = setTimeout(() => {
    if (gen !== _gng.gen) return;
    _gng.gen++;
    display.onclick = null;
    display.classList.remove('gng-clickable');
    _gng.timer = null;

    const isCorrect = !trial.isGo;
    _gng.responses.push({ trialId: trial.id, type: 'gonogo', isGo: trial.isGo, reacted: false, isCorrect, isExample: _gng.index < _gng.exampleCount, reactionTimeMs: null });
    if (currentExercise.showFeedback !== false && !isCorrect) {
      _gngShowFeedback(false, _gngAdvance);
    } else {
      _gngAdvance();
    }
  }, dur);
}

function _gngAdvance() {
  _gng.index++;
  if (_gng.exampleCount > 0 && _gng.index === _gng.exampleCount) {
    showExampleTransitionScreen(_gngRenderIti);
  } else {
    _gngRenderIti();
  }
}

function _gngShowFeedback(isCorrect, onDone) {
  if (currentExercise.showFeedback === false) { onDone(); return; }
  const display = document.getElementById('sequence-display');
  display.classList.add(isCorrect ? 'gng-feedback-correct' : 'gng-feedback-incorrect');
  const gen = _gng.gen;
  _gng.timer = setTimeout(() => {
    _gng.timer = null;
    if (gen !== _gng.gen) return;
    display.classList.remove('gng-feedback-correct', 'gng-feedback-incorrect');
    onDone();
  }, 350);
}

function finishGoNoGo(isPartial) {
  _gngCancelTimers();

  const allResp = _gng.responses;
  const resp    = allResp.filter(r => !r.isExample);
  if (isPartial && resp.length === 0) {  // arrêt avant toute réponse notée : rien à enregistrer
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    showView('setup');
    return;
  }
  const trials  = _gng.trials;
  const total   = isPartial ? resp.length : (trials.length - _gng.exampleCount);

  const hits               = resp.filter(r =>  r.isGo &&  r.reacted).length;
  const misses             = resp.filter(r =>  r.isGo && !r.reacted).length;
  const falseAlarms        = resp.filter(r => !r.isGo &&  r.reacted).length;
  const correctRejections  = resp.filter(r => !r.isGo && !r.reacted).length;
  const rts                = resp.filter(r =>  r.isGo &&  r.reacted).map(r => r.reactionTimeMs);
  const avgRt              = rts.length > 0 ? Math.round(rts.reduce((a, b) => a + b, 0) / rts.length) : null;
  const totalCorrect       = hits + correctRejections;
  const totalTimeMs        = Date.now() - exerciseStartTime;

  const newSession = {
    id: newId('sess'), exerciseId: currentExercise.id, exerciseName: currentExercise.name,
    patientName: currentPatient, patientId: currentPatientId,
    date: new Date().toISOString(), totalTimeMs,
    totalPairs: total || 1, score: totalCorrect,
    sessionType: 'gonogo',
    gonogoMetrics: { hits, misses, falseAlarms, correctRejections, avgRt },
    responses: allResp, notes: '',
    ...(isPartial ? { partial: true } : {}),
  };
  sessions.push(newSession);
  currentSessionId = newSession.id;
  try { saveSessions(); } catch(e) {}
  discardResumedPause();

  document.getElementById('session-notes').value = '';
  syncRetryFailedBtn();
  document.getElementById('results-partial-note').style.display = isPartial ? '' : 'none';
  if (isPartial) document.getElementById('results-partial-note').textContent =
    'Résultats partiels — ' + _gng.index + ' essai' + (_gng.index > 1 ? 's' : '') + ' sur ' + trials.length;

  document.getElementById('progress-fill').style.width = isPartial
    ? (_gng.index / Math.max(trials.length, 1) * 100) + '%' : '100%';
  document.getElementById('results-meta').textContent = 'Patient : ' + currentPatient + '  ·  ' + currentExercise.name;

  const pct = total > 0 ? Math.round(totalCorrect / total * 100) : 0;
  document.getElementById('res-score').textContent = totalCorrect + ' / ' + total + ' (' + pct + '%)';
  document.getElementById('res-time').textContent  = formatDuration(totalTimeMs);

  document.getElementById('card-avg-reaction').style.display  = avgRt !== null ? 'block' : 'none';
  if (avgRt !== null) document.getElementById('res-avg-reaction').textContent = (avgRt / 1000).toFixed(2) + ' s';
  document.getElementById('card-errors-left').style.display  = 'none';
  document.getElementById('card-errors-right').style.display = 'none';

  document.getElementById('gonogo-result-panel').style.display     = 'block';
  document.getElementById('naming-result-panel').style.display     = 'none';
  document.getElementById('gng-hits').textContent                  = hits;
  document.getElementById('gng-misses').textContent                = misses;
  document.getElementById('gng-false-alarms').textContent          = falseAlarms;
  document.getElementById('gng-correct-rejections').textContent    = correctRejections;
  document.getElementById('question-breakdown-panel').style.display = 'none';
  renderFailedItems(newSession);

  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  showView('session-result');
  if (typeof celebrateResult === 'function') celebrateResult(totalCorrect, total || 1);
  if (typeof showRewardResult === 'function') showRewardResult(newSession);
}

document.addEventListener('fullscreenchange', () => {
  const isFullscreen = !!document.fullscreenElement;
  document.getElementById('btn-fullscreen').textContent        = isFullscreen ? 'Quitter le plein écran' : 'Plein écran';
  document.getElementById('btn-fullscreen').title              = isFullscreen ? 'Quitter le plein écran' : 'Plein écran';
  document.getElementById('btn-fullscreen-setup').textContent  = isFullscreen ? 'Quitter le plein écran' : 'Plein écran';
  document.getElementById('btn-fullscreen-setup').title        = isFullscreen ? 'Quitter le plein écran' : 'Plein écran';
  document.body.classList.toggle('is-fullscreen', isFullscreen);
});
