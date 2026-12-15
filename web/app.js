/* Family Recipe Agent: browser app.
   Screens: picker, input, result, cookbook. One state object, one render path per state. */

// Whatever domain this copy runs on, so shared links point to the right site in every copy.
const SITE_URL = location.origin + '/';
const DAILY_LIMIT = 25;

const state = {
  member: null,
  recipeText: '',
  history: [],
  savedId: null,
  lastRequest: null,  // { kind: 'recipe' | 'followup', text } for Retry
  requestSeq: 0,      // ignores responses from requests the user has moved on from
  chipText: '',       // the text a chip last put in the box
};

const $ = id => document.getElementById(id);

/* ── Loading messages (Marathi, with English) ── */
const LOADING_MESSAGES = [
  'Swayampakghar ughadte ahe... (Opening the kitchen...)',
  'Aai la vicharato ahe... (Asking Aai...)',
  'Masale shodhto ahe... (Finding the spices...)',
  'Goda masala ahe ka? (Do we have goda masala?)',
  'Ghee garam hote ahe... (Heating the ghee...)',
  'Tadka tayyar hoto ahe... (Tadka is getting ready...)',
  'Chul petli ahe... (The stove is lit...)',
  'Recipe aathavato ahe... (Remembering the recipe...)',
];
let loadingInterval = null;
let loadingDelay = null;

function startLoading() {
  const msg = $('loading-msg');
  let i = Math.floor(Math.random() * LOADING_MESSAGES.length);
  msg.textContent = LOADING_MESSAGES[i];
  // Wait 300 ms before showing anything so fast answers do not flash a skeleton.
  loadingDelay = setTimeout(() => { $('loading').hidden = false; }, 300);
  loadingInterval = setInterval(() => {
    i = (i + 1) % LOADING_MESSAGES.length;
    msg.textContent = LOADING_MESSAGES[i];
  }, 2400);
  $('status').textContent = 'Getting the recipe from ' + state.member.name + "'s kitchen.";
}

function stopLoading() {
  clearTimeout(loadingDelay);
  clearInterval(loadingInterval);
  loadingDelay = loadingInterval = null;
  $('loading').hidden = true;
}

/* ── Daily limit (per device, resets at local midnight) ── */
function today() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function getUsage() {
  try {
    const u = JSON.parse(localStorage.getItem('recipeUsage') || '{}');
    return u.day === today() ? u.count || 0 : 0;
  } catch { return 0; }
}

function recordUse() {
  try { localStorage.setItem('recipeUsage', JSON.stringify({ day: today(), count: getUsage() + 1 })); } catch {}
  updateCreditsBadge();
}

function updateCreditsBadge() {
  const remaining = Math.max(0, DAILY_LIMIT - getUsage());
  const badge = $('credits-badge');
  badge.textContent = remaining + ' recipe' + (remaining === 1 ? '' : 's') + ' left today';
  badge.classList.toggle('low', remaining <= 5 && remaining > 2);
  badge.classList.toggle('critical', remaining <= 2);
}

/* ── Text helpers ── */
function sentenceCase(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
// Festival names stay capitalised wherever profile text is shown.
const properNouns = s => s.replace(/\b(diwali|ganpati|holi|gudi padwa)\b/gi, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());

function extractDishName(text) {
  const m = text.match(/^##\s+(.+)/m);
  return m ? m[1].replace(/[*_`]/g, '').trim() : 'Recipe';
}

// Recipe markdown to plain text for sharing and copying. Drops the "Does this sound right?" footer.
function toPlainText(md) {
  return md
    .split(/\n-{3,}\n/)[0]
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function renderMarkdown(el, md) {
  el.innerHTML = DOMPurify.sanitize(marked.parse(md));
}

/* ── Toast ── */
let toastTimer = null;
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => { t.hidden = true; }, 200);
  }, 2400);
}

/* ── Screens ── */
function showScreen(id, focusId) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $('screen-' + id).classList.add('active');
  window.scrollTo({ top: 0, behavior: 'instant' });
  if (focusId) $(focusId).focus({ preventScroll: true });
}

/* ── Kitchen colours and portraits ── */
// One colour per kitchen, in profile order: turmeric, terracotta, kokum, curry leaf, coconut husk.
const KITCHEN_COLORS = ['#C2410C', '#B7791F', '#8E3B5E', '#4D7C3A', '#8A5A2B'];

function kitchenColor(member) {
  const i = FAMILY_DATA.members.indexOf(member);
  return KITCHEN_COLORS[Math.max(0, i) % KITCHEN_COLORS.length];
}

// A portrait image when CONFIG.portraits names one, otherwise the first letter of the name.
function fillPortrait(el, member) {
  el.textContent = '';
  el.style.setProperty('--k', kitchenColor(member));
  const showInitial = () => { el.textContent = member.name.charAt(0); el.classList.add('mono'); };
  const src = window.CONFIG && CONFIG.portraits && CONFIG.portraits[member.skill_id];
  if (!src) return showInitial();
  el.classList.remove('mono');
  const img = document.createElement('img');
  img.src = src;
  img.alt = '';
  img.decoding = 'async';
  img.addEventListener('error', () => { img.remove(); showInitial(); });
  el.appendChild(img);
}

function firstSentence(text) {
  const m = (text || '').match(/^.*?[.!?](\s|$)/);
  return (m ? m[0] : text || '').trim();
}

/* ── Kitchen picker ── */
function renderKitchens() {
  const list = $('member-cards');
  list.textContent = '';
  FAMILY_DATA.members.forEach((member, i) => {
    const li = document.createElement('li');
    li.style.setProperty('--i', i);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'kitchen';
    btn.style.setProperty('--k', kitchenColor(member));

    const pic = document.createElement('span');
    pic.className = 'portrait kitchen-pic';
    pic.setAttribute('aria-hidden', 'true');
    fillPortrait(pic, member);

    const name = document.createElement('span');
    name.className = 'kitchen-name';
    name.textContent = member.name;

    const meta = document.createElement('span');
    meta.className = 'kitchen-meta';
    const dishes = properNouns((member.specialties || []).slice(0, 3).join(', '));
    meta.textContent = [member.location, dishes && 'Known for ' + dishes].filter(Boolean).join(' · ');

    const line = document.createElement('span');
    line.className = 'kitchen-line';
    line.textContent = properNouns(firstSentence(member.story));

    const arrow = document.createElement('span');
    arrow.className = 'kitchen-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '→';

    btn.append(pic, name, meta);
    if (line.textContent) btn.append(line);
    btn.append(arrow);
    btn.addEventListener('click', () => selectMember(member));
    li.appendChild(btn);
    list.appendChild(li);
  });
}

// One tap per cook: opens her kitchen with her signature dish already written in.
function renderStarters() {
  const wrap = $('starters');
  wrap.textContent = '';
  FAMILY_DATA.members.filter(m => m.signature_dish).forEach(member => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'starter';
    b.style.setProperty('--k', kitchenColor(member));
    const pic = document.createElement('span');
    pic.className = 'portrait xs';
    pic.setAttribute('aria-hidden', 'true');
    fillPortrait(pic, member);
    const label = document.createElement('span');
    label.textContent = member.name + "'s " + properNouns(member.signature_dish.toLowerCase());
    b.append(pic, label);
    b.addEventListener('click', () => {
      selectMember(member);
      useChip(member.signature_dish, false);
      track('starter_used', { member: member.skill_id });
    });
    wrap.appendChild(b);
  });
  wrap.parentElement.hidden = !wrap.children.length;
}

function renderRules(member) {
  const tips = (member.tips || []).map(properNouns);
  const box = $('member-rules');
  box.hidden = !tips.length;
  if (!tips.length) return;
  const first = member.name.toLowerCase() === 'mom' ? 'Mom' : member.name;
  $('rules-title').textContent = first + "'s kitchen rules";
  const fill = (ul, items) => {
    ul.textContent = '';
    items.forEach(t => { const li = document.createElement('li'); li.textContent = t; ul.appendChild(li); });
  };
  fill($('rules-list'), tips.slice(0, 2));
  const more = $('rules-more');
  const rest = tips.slice(2);
  more.hidden = !rest.length;
  more.open = false;
  more.querySelector('summary').textContent = rest.length === 1 ? 'One more rule' : rest.length + ' more rules';
  fill(more.querySelector('ul'), rest);
}

function selectMember(member) {
  state.member = member;
  state.history = [];
  state.chipText = '';
  $('screen-input').style.setProperty('--k', kitchenColor(member));
  fillPortrait($('member-portrait'), member);
  $('member-heading').textContent = member.name + "'s kitchen";
  $('member-place').textContent = member.location || '';
  $('member-place').hidden = !member.location;
  $('member-story').textContent = properNouns(member.story || member.style || '');
  renderRules(member);
  $('memory-input').value = '';
  $('people-count').value = '';
  $('occasion').value = '';
  $('memory-error').hidden = true;
  renderChips(member);
  showScreen('input', 'member-heading');
}

function renderChips(member) {
  const wrap = $('dish-chips');
  wrap.textContent = '';
  // Chips are dish names; long descriptive specialties ("simple dishes with rich ingredients") are skipped.
  const dishes = (member.specialties || []).filter(d => d.split(/\s+/).length <= 3);
  if (member.signature_dish && !dishes.some(d => d.toLowerCase() === member.signature_dish.toLowerCase())) {
    dishes.unshift(member.signature_dish);
  }
  dishes.forEach(dish => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.textContent = properNouns(sentenceCase(dish));
    chip.addEventListener('click', () => useChip(dish));
    wrap.appendChild(chip);
  });
  wrap.parentElement.hidden = dishes.length === 0;
}

function useChip(dish, focus = true) {
  const box = $('memory-input');
  const text = sentenceCase(dish) + ', the way ' + state.member.name + ' makes it. ';
  // Replace the box only if it is empty or still holds the last chip's text; never wipe what someone typed.
  if (!box.value.trim() || box.value === state.chipText) {
    box.value = text;
  } else {
    box.value = box.value.trimEnd() + '\n' + text;
  }
  state.chipText = box.value;
  $('memory-error').hidden = true;
  // A starter tap should not pop the phone keyboard open; the words are ready to send as they are.
  if (focus) {
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
  }
}

/* ── API ── */
// The server caps a conversation at about 16k characters. Keep the first exchange (the request and
// the recipe) and the newest turns; drop the oldest follow-up pairs in between.
function fitHistory(messages, budget = 14000) {
  const msgs = messages.slice();
  while (msgs.length > 3 && (msgs.length > 19 || JSON.stringify(msgs).length > budget)) msgs.splice(2, 2);
  return msgs;
}

async function callKitchen(allMessages) {
  const messages = fitHistory(allMessages);
  const res = await fetch('/api/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    // The server builds the kitchen's system prompt from this id.
    body: JSON.stringify({ kitchen: state.member.skill_id, max_tokens: 1024, messages }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data.error && data.error.message) || 'API error ' + res.status);
    err.status = res.status;
    throw err;
  }
  const block = (data.content || []).find(b => b.type === 'text');
  if (!block) throw new Error('Empty answer');
  return block.text;
}

function isQuotaError(err) {
  const msg = (err.message || '').toLowerCase();
  return err.status === 429 || err.status === 402 || /rate limit|usage limit|quota|credit|billing|spend/.test(msg);
}

/* ── Result states ── */
function resetResult() {
  $('recipe-content').hidden = true;
  $('recipe-content').textContent = '';
  $('result-error').hidden = true;
  $('result-actions').hidden = true;
  $('followup-section').hidden = true;
}

function showResultError(kind, err) {
  const box = $('result-error');
  const title = $('result-error-title');
  const sub = $('result-error-sub');
  box.querySelector('.quota-img')?.remove();
  const retry = $('retry-btn');
  const github = box.querySelector('.quota-link');
  github?.remove();

  if (kind === 'limit') {
    title.textContent = 'That is all ' + DAILY_LIMIT + ' recipes for today on this device.';
    sub.textContent = 'Come back tomorrow, or make one for your own family. The code is free.';
    retry.hidden = true;
  } else if (kind === 'quota') {
    title.textContent = 'This site has reached its spending limit for now.';
    sub.textContent = 'Please come back later, or make one for your own family. The code is free.';
    retry.hidden = true;
  } else {
    title.textContent = 'The kitchen did not answer.';
    sub.textContent = 'That was a network or server hiccup. Your description is saved, so you can send it again.';
    retry.hidden = false;
  }

  if (kind === 'limit' || kind === 'quota') {
    const img = document.createElement('img');
    img.src = 'bai.jpg';
    img.alt = 'Meme: Itne paise mein itna hi milega (this much money only gets you this much).';
    img.className = 'quota-img';
    img.width = 360; img.height = 336;
    box.prepend(img);
    const a = document.createElement('a');
    a.className = 'secondary-btn quota-link';
    a.href = '/make-your-own';
    a.textContent = 'Make one for your family';
    box.appendChild(a);
  }
  box.hidden = false;
  if (err) console.warn('Recipe request failed:', err);
  $('status').textContent = title.textContent;
}

function setResultHeader(member) {
  $('result-member-name').textContent = 'From ' + member.name + "'s kitchen";
  $('screen-result').style.setProperty('--k', kitchenColor(member));
  fillPortrait($('result-portrait'), member);
}

/* ── Get recipe ── */
async function getRecipe() {
  const memory = $('memory-input').value.trim();
  if (!memory) {
    $('memory-error').hidden = false;
    $('memory-input').focus();
    return;
  }

  const people = $('people-count').value.trim();
  const occasion = $('occasion').value.trim();
  let userMessage = memory;
  if (people) userMessage += `\n\nFor ${people} people.`;
  if (occasion) userMessage += `\nOccasion: ${occasion}.`;

  state.lastRequest = { kind: 'recipe', text: userMessage };
  state.recipeText = '';
  state.savedId = null;
  setResultHeader(state.member);
  resetResult();
  showScreen('result', 'result-member-name');

  if (getUsage() >= DAILY_LIMIT) {
    showResultError('limit');
    return;
  }

  const seq = ++state.requestSeq;
  state.history = [{ role: 'user', content: userMessage }];
  const btn = $('get-recipe-btn');
  btn.disabled = true;
  startLoading();

  try {
    const text = await callKitchen(state.history);
    if (seq !== state.requestSeq) return;
    state.recipeText = text;
    state.history.push({ role: 'assistant', content: text });
    recordUse();
    const el = $('recipe-content');
    renderMarkdown(el, text);
    el.hidden = false;
    updateSaveBtn();
    $('result-actions').hidden = false;
    $('followup-section').hidden = false;
    $('status').textContent = 'Recipe ready: ' + extractDishName(text) + '.';
    track('recipe_generated', { member: state.member.skill_id });
  } catch (err) {
    if (seq !== state.requestSeq) return;
    showResultError(isQuotaError(err) ? 'quota' : 'error', err);
  } finally {
    if (seq === state.requestSeq) stopLoading();
    btn.disabled = false;
  }
}

/* ── Follow-up chat ── */
async function sendFollowUp(retryText) {
  const input = $('followup-input');
  const text = (retryText || input.value).trim();
  if (!text || !state.member || !state.recipeText) return;
  if (getUsage() >= DAILY_LIMIT) { showResultError('limit'); return; }

  const btn = $('followup-btn');
  btn.disabled = true;
  input.value = '';
  state.lastRequest = { kind: 'followup', text };
  if (!retryText) state.history.push({ role: 'user', content: text });

  const content = $('recipe-content');
  const q = document.createElement('p');
  q.className = 'followup-question';
  q.textContent = text;
  const a = document.createElement('div');
  a.className = 'followup-response pending';
  a.textContent = 'Asking ' + state.member.name + '...';
  content.append(q, a);
  a.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const seq = ++state.requestSeq;

  try {
    const reply = await callKitchen(state.history);
    if (seq !== state.requestSeq) return;
    state.history.push({ role: 'assistant', content: reply });
    recordUse();
    a.classList.remove('pending');
    renderMarkdown(a, reply);
    // If the reply is a full rewritten recipe, it becomes the one people share and save.
    if (/^##\s+/m.test(reply) && /ingredients/i.test(reply)) {
      state.recipeText = reply;
      state.savedId = null;
      updateSaveBtn();
    }
    track('followup_sent', { member: state.member.skill_id });
  } catch (err) {
    if (seq !== state.requestSeq) return;
    state.history.pop();
    q.remove();
    a.remove();
    if (isQuotaError(err)) {
      $('recipe-content').hidden = true;
      $('result-actions').hidden = true;
      $('followup-section').hidden = true;
      showResultError('quota', err);
    } else {
      input.value = text;
      toast('That question did not go through. Press Ask to send it again.');
    }
  } finally {
    btn.disabled = false;
  }
}

function retryLast() {
  if (!state.lastRequest) return;
  if (state.lastRequest.kind === 'recipe') getRecipe();
}

/* ── Cookbook (saved on this device) ── */
function getCookbook() {
  try { return JSON.parse(localStorage.getItem('cookbook') || '[]'); } catch { return []; }
}
function setCookbook(entries) {
  try { localStorage.setItem('cookbook', JSON.stringify(entries)); } catch { toast('Could not save. Your browser storage may be full or private.'); }
}

function saveRecipe() {
  if (!state.recipeText || !state.member || state.savedId) return;
  const entry = {
    id: Date.now(),
    member: state.member.name,
    dish: extractDishName(state.recipeText),
    text: state.recipeText,
    savedAt: today(),
  };
  setCookbook([entry, ...getCookbook()]);
  state.savedId = entry.id;
  updateSaveBtn();
  updateCookbookNav();
  toast('Saved to My saved recipes on this device.');
  track('recipe_saved', { member: state.member.skill_id });
}

function updateSaveBtn() {
  const btn = $('save-cookbook-btn');
  btn.textContent = state.savedId ? 'Saved' : 'Save to my recipes';
  btn.disabled = !!state.savedId;
}

function updateCookbookNav() {
  const n = getCookbook().length;
  $('cookbook-count').textContent = n;
  $('cookbook-btn').hidden = n === 0;
}

function renderCookbook() {
  const list = $('cookbook-list');
  list.textContent = '';
  const entries = getCookbook();
  if (!entries.length) {
    const li = document.createElement('li');
    li.className = 'state-card';
    li.innerHTML = '<p class="state-title">No saved recipes yet.</p><p class="state-sub">Get a recipe, then press "Save to my recipes".</p>';
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'primary-btn compact';
    back.textContent = 'Pick a kitchen';
    back.addEventListener('click', () => showScreen('picker'));
    li.appendChild(back);
    list.appendChild(li);
    return;
  }
  entries.forEach(entry => {
    const li = document.createElement('li');
    li.className = 'cookbook-entry';
    const meta = document.createElement('p');
    meta.className = 'cookbook-meta';
    meta.textContent = entry.member + ' · ' + entry.savedAt;
    const dish = document.createElement('p');
    dish.className = 'cookbook-dish';
    dish.textContent = entry.dish;
    const actions = document.createElement('div');
    actions.className = 'button-row';
    const view = document.createElement('button');
    view.type = 'button'; view.className = 'secondary-btn'; view.textContent = 'Open';
    view.addEventListener('click', () => openSaved(entry.id));
    const del = document.createElement('button');
    del.type = 'button'; del.className = 'text-btn danger'; del.textContent = 'Delete';
    del.setAttribute('aria-label', 'Delete ' + entry.dish);
    del.addEventListener('click', () => deleteSaved(entry.id, del));
    actions.append(view, del);
    li.append(meta, dish, actions);
    list.appendChild(li);
  });
}

function deleteSaved(id, btn) {
  // Two-step delete without a browser dialog: first press arms, second press deletes.
  if (btn.dataset.armed !== '1') {
    btn.dataset.armed = '1';
    btn.textContent = 'Press again to delete';
    setTimeout(() => { if (btn.isConnected) { btn.dataset.armed = ''; btn.textContent = 'Delete'; } }, 3000);
    return;
  }
  setCookbook(getCookbook().filter(e => e.id !== id));
  if (state.savedId === id) { state.savedId = null; updateSaveBtn(); }
  updateCookbookNav();
  renderCookbook();
  toast('Recipe deleted.');
}

function openSaved(id) {
  const entry = getCookbook().find(e => e.id === id);
  if (!entry) return;
  state.member = FAMILY_DATA.members.find(m => m.name === entry.member) || { name: entry.member, specialties: [], style: '' };
  state.recipeText = entry.text;
  state.savedId = entry.id;
  state.history = [{ role: 'user', content: 'Saved recipe' }, { role: 'assistant', content: entry.text }];
  setResultHeader(state.member);
  resetResult();
  renderMarkdown($('recipe-content'), entry.text);
  $('recipe-content').hidden = false;
  $('result-actions').hidden = false;
  $('followup-section').hidden = !state.member.specialties.length;
  updateSaveBtn();
  showScreen('result', 'result-member-name');
}

/* ── Sharing ── */
function recipeShareText() {
  const dish = extractDishName(state.recipeText);
  return `${dish}, from ${state.member.name}'s kitchen\n\n${toPlainText(state.recipeText)}\n\nDescribe a dish from memory and get the recipe back: ${SITE_URL}`;
}

async function shareRecipe() {
  if (!state.recipeText) return;
  const text = recipeShareText();
  track('recipe_shared', { member: state.member.skill_id });
  if (navigator.share) {
    try { await navigator.share({ title: extractDishName(state.recipeText), text }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  // Desktop fallback: WhatsApp is where family recipes travel.
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
}

async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    toast(ok ? okMsg : 'Copy did not work in this browser. Select the text and copy it by hand.');
  }
}

async function shareApp() {
  const n = FAMILY_DATA.members.length;
  const cooks = n === 1 ? 'one home cook' : n + ' home cooks';
  const text = `Describe a dish from memory and get the recipe back, in the style of ${cooks} (${FAMILY_DATA.cuisines.join(', ')}).`;
  track('site_shared', {});
  if (navigator.share) {
    try { await navigator.share({ title: FAMILY_DATA.familyName, text, url: SITE_URL }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  copyText(SITE_URL, 'Link copied. Paste it anywhere to share.');
}

/* ── Theme ── */
function syncThemeButton() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const btn = $('theme-toggle');
  btn.textContent = dark ? 'Light mode' : 'Dark mode';
  btn.setAttribute('aria-pressed', String(dark));
}
function toggleTheme() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  if (dark) document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', 'dark');
  try { localStorage.setItem('theme', dark ? 'light' : 'dark'); } catch {}
  syncThemeButton();
}

/* ── Text size (for older eyes; saved on this device) ── */
function syncTextButton() {
  const large = document.documentElement.getAttribute('data-text') === 'large';
  const btn = $('text-toggle');
  btn.textContent = large ? 'Normal text' : 'Larger text';
  btn.setAttribute('aria-pressed', String(large));
}
function toggleTextSize() {
  const large = document.documentElement.getAttribute('data-text') === 'large';
  if (large) document.documentElement.removeAttribute('data-text');
  else document.documentElement.setAttribute('data-text', 'large');
  try { localStorage.setItem('textSize', large ? 'normal' : 'large'); } catch {}
  syncTextButton();
}

/* ── Analytics ── */
function initAnalytics() {
  if (!window.CONFIG || !CONFIG.gaId) return;
  // Only report on the domain the Analytics ID belongs to, so copies of this site never send visits to it.
  if (CONFIG.gaHost && location.hostname !== CONFIG.gaHost) return;
  const s = document.createElement('script');
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + CONFIG.gaId;
  s.async = true;
  document.head.appendChild(s);
  gtag('js', new Date());
  gtag('config', CONFIG.gaId);
}
function track(name, params) {
  try { if (window.gtag) gtag('event', name, params); } catch {}
  try { if (window.va) window.va('event', { name, data: params }); } catch {}
}

/* ── Init ── */
document.addEventListener('DOMContentLoaded', () => {
  $('family-name').textContent = FAMILY_DATA.familyName;
  renderKitchens();
  renderStarters();
  updateCreditsBadge();
  updateCookbookNav();
  syncThemeButton();
  syncTextButton();
  initAnalytics();

  $('theme-toggle').addEventListener('click', toggleTheme);
  $('text-toggle').addEventListener('click', toggleTextSize);
  $('share-app-btn').addEventListener('click', shareApp);
  $('cookbook-btn').addEventListener('click', () => { renderCookbook(); showScreen('cookbook', 'cookbook-title'); });
  $('back-to-picker').addEventListener('click', () => showScreen('picker'));
  $('back-to-picker-from-cookbook').addEventListener('click', () => showScreen('picker'));
  $('back-to-input').addEventListener('click', () => {
    state.requestSeq++;  // drop any answer still on its way
    stopLoading();
    $('get-recipe-btn').disabled = false;
    if (state.member && state.member.specialties.length) showScreen('input', 'memory-input');
    else showScreen('picker');
  });
  $('try-another-btn').addEventListener('click', () => showScreen('picker'));

  $('memory-form').addEventListener('submit', e => { e.preventDefault(); getRecipe(); });
  $('memory-input').addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); getRecipe(); }
  });
  $('memory-input').addEventListener('input', () => { $('memory-error').hidden = true; });
  $('followup-form').addEventListener('submit', e => { e.preventDefault(); sendFollowUp(); });
  $('retry-btn').addEventListener('click', retryLast);

  $('save-cookbook-btn').addEventListener('click', saveRecipe);
  $('share-recipe-btn').addEventListener('click', shareRecipe);
  $('copy-recipe-btn').addEventListener('click', () => copyText(recipeShareText(), 'Recipe copied. Paste it into WhatsApp or your notes.'));
  $('save-pdf-btn').addEventListener('click', () => window.print());

  // Keep the badge honest if the tab stays open past midnight.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) updateCreditsBadge(); });
});
