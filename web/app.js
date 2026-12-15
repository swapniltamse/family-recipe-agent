/* Family Recipe Agent: browser app.
   Screens: picker, input, result, cookbook. One state object, one render path per state. */

const SITE_URL = 'https://familyrecipe.swapniltamse.com/';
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

    const name = document.createElement('span');
    name.className = 'kitchen-name';
    name.textContent = member.name;

    const meta = document.createElement('span');
    meta.className = 'kitchen-meta';
    const dishes = properNouns((member.specialties || []).slice(0, 3).join(', '));
    meta.textContent = [member.location, dishes && 'Known for ' + dishes].filter(Boolean).join(' · ');

    const arrow = document.createElement('span');
    arrow.className = 'kitchen-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '→';

    btn.append(name, meta, arrow);
    btn.addEventListener('click', () => selectMember(member));
    li.appendChild(btn);
    list.appendChild(li);
  });
}

function selectMember(member) {
  state.member = member;
  state.history = [];
  state.chipText = '';
  $('member-heading').textContent = member.name + "'s kitchen";
  $('member-story').textContent = member.story || member.style || '';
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

function useChip(dish) {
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
  box.focus();
  box.setSelectionRange(box.value.length, box.value.length);
}

/* ── System prompt ── */
function buildSystemPrompt(member) {
  const list = (title, items) => items && items.length ? `\n\n${title}\n- ${items.join('\n- ')}` : '';
  return `You are a recipe assistant trained on ${member.name}'s kitchen.
Cuisine: ${FAMILY_DATA.cuisines.join(', ')}
Specialties: ${member.specialties.join(', ')}
Cooking style: ${member.style}${member.story ? `\n\nBackground: ${member.story}` : ''}${list('Her known tips:', member.tips)}${list('What she never does:', member.avoid)}${list('Her substitutions:', member.substitutions)}${list('What AI commonly gets wrong about her cooking (do NOT do these):', member.corrections)}

The user will describe a dish from memory. Reconstruct the full recipe from that description.
If the description is vague, state your assumptions in one short line at the top.
If the message is not about food or cooking, reply in one friendly line that you only help with recipes from this kitchen.

Be concise. Total response must be under 400 words. No preamble, no repetition.

Always use this exact format — no tables, no variations:

## [Dish Name]

**Serves:** X

## Ingredients
- ingredient — quantity
- ingredient — quantity

## Method
1. **Step:** instruction
2. **Step:** instruction

## Serve with
- accompaniment

## ${member.name}'s tip
*One specific tip from her style.*

---
Does this sound right? Tell me what to adjust.

For follow-up messages: help adjust the recipe — swap ingredients, change quantities, simplify steps. Keep responses concise and practical. Use the same format if rewriting the recipe.`;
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
    body: JSON.stringify({ max_tokens: 1024, system: buildSystemPrompt(state.member), messages }),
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
  return err.status === 429 || err.status === 402 || /rate limit|quota|credit|billing|spend/.test(msg);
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
    title.textContent = 'This free demo has reached its limit for today.';
    sub.textContent = 'Come back tomorrow, or make one for your own family. The code is free.';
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
    a.href = 'https://github.com/swapniltamse/family-recipe-agent#setup';
    a.target = '_blank'; a.rel = 'noopener';
    a.textContent = 'Read the setup guide';
    box.appendChild(a);
  }
  box.hidden = false;
  if (err) console.warn('Recipe request failed:', err);
  $('status').textContent = title.textContent;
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
  $('result-member-name').textContent = state.member.name + "'s kitchen";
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
  $('result-member-name').textContent = entry.member + "'s kitchen";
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
  const text = 'Describe a dish from memory and get the recipe back, in the style of five Maharashtrian and Karwarian home cooks.';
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

/* ── Analytics ── */
function initAnalytics() {
  if (!window.CONFIG || !CONFIG.gaId) return;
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
  updateCreditsBadge();
  updateCookbookNav();
  syncThemeButton();
  initAnalytics();

  $('theme-toggle').addEventListener('click', toggleTheme);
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
