import { sourceId, roster, pack, unpack, rank, windowStart } from './draw.mjs';
import { endpoint, fetchSeed, roundAt } from './beacon.mjs';
import { setupCleaner } from './cleaner.mjs';
import { count, receiptStats } from './metrics.mjs';
const describe = id => /^\d+$/.test(id) ? 'Facebook post ' + id : id;

let replaySource;
function inputId(input) {
  if (past.checked && input === replaySource?.display) return replaySource.id;
  return sourceId(input);
}

// Optional Facebook group metadata stays in the fragment, outside the scored draw.
function receiptToken(draw, input) {
  const token = pack(draw);
  if (past.checked && input === replaySource?.display) return token;
  if (!/^\d+$/.test(draw[1])) return token;
  const group = new URL(input).pathname.split('/')[2];
  return token + '.' + group;
}

function splitReceipt(token) {
  const dot = token.indexOf('.');
  return dot < 0 ? [token, null] : [token.slice(0,dot), token.slice(dot+1)];
}

function sourceAddress(id, group) {
  if (/^\d+$/.test(id) && !group) return '';
  return group ? 'https://www.facebook.com/groups/' + group + '/posts/' + id + '/' : id;
}

const el = id => document.getElementById(id);
const form = el('form');
const ticket = document.querySelector('.ticket');
let revision = 0;
let retryTimer;
const formatTime = start => new Date(start).toLocaleString(undefined, {
  month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'
});
el('help').onclick = () => el('guide').showModal();

const past = el('past');
const drawTime = el('drawTime');
const firstWindow = 1692803400000;
function localMinute(ms) {
  return new Date(ms - new Date(ms).getTimezoneOffset()*60000).toISOString().slice(0,16);
}
drawTime.min = localMinute(firstWindow);
// A prefilled receipt retains its exact instant even during a repeated DST hour.
let receiptStart;
drawTime.oninput = () => { receiptStart = undefined; };
function selectedWindow() {
  const now = Date.now();
  if (!past.checked) return windowStart(now);
  const ms = receiptStart ?? new Date(drawTime.value).getTime();
  if (!Number.isFinite(ms) || localMinute(ms) !== drawTime.value)
    throw Error('Enter a valid date and time in your local time zone.');
  if (ms > now) throw Error('Choose a time that has already passed.');
  if (ms < firstWindow) throw Error('Choose a time on or after ' + formatTime(firstWindow) + '.');
  return windowStart(ms);
}

function reviewTime() {
  el('timeFields').hidden = !past.checked;
  el('action').textContent = past.checked ? 'Check result' : 'Pick a name at random';
  const hint = el('timeHint');
  hint.className = '';
  if (!past.checked) return;
  drawTime.max = localMinute(Date.now());
  if (!drawTime.value && !drawTime.validity.badInput) {
    hint.textContent = 'Use your local time. The time rounds down to the nearest five minutes.';
    return;
  }
  try {
    hint.textContent = 'Using the five-minute window starting ' + formatTime(selectedWindow());
  } catch (error) {
    hint.className = 'warning';
    hint.textContent = error.message;
  }
}

function reset() {
  revision++;
  clearTimeout(retryTimer);
  el('loading').hidden = true;
  el('result').hidden = true;
  el('empty').hidden = false;
  el('state').textContent = 'PENDING';
  el('error').textContent = '';
  el('copy').textContent = 'Copy result link';
  el('manual').hidden = true;
}

const linkLimit = 2000;
function checkLength(token) {
  // Include the hosting path and query string, just like the copied URL.
  const size = token ? location.href.split('#')[0].length + 1 + token.length : 0;
  const over = size > linkLimit;
  const near = size >= linkLimit * 0.9;
  const format = n => n.toLocaleString('en-US');
  el('characters').textContent = (size ? format(size) + ' / ' : 'Max. ') + format(linkLimit) + ' characters';
  el('length').classList.toggle('warning', near);
  el('lengthHint').textContent = over
    ? 'The result link is too long. Try a shorter post link or use last initials.'
    : near ? 'Some apps may cut off a link this long. Last initials can help shorten it.' : '';
  form.querySelector('button[type=submit]').disabled = over;
  return !over;
}

function review() {
  reset();
  reviewTime();
  if (location.hash) history.replaceState(null, '', location.pathname);
  const input = el('url').value;
  const hint = el('post');
  let id;
  hint.className = '';
  try {
    if (input) id = inputId(input);
    hint.textContent = id ? 'Using ' + describe(id) : 'Use the address of the original post, even if it’s in a private group.';
  } catch (error) {
    hint.className = 'warning';
    hint.textContent = error.message;
  }
  const note = el('note');
  try {
    const {names, repeats} = roster(el('names').value);
    checkLength(id && receiptToken([2,id,names,windowStart(Date.now())],input));
    el('count').textContent = names.length + (names.length === 1 ? ' person' : ' people');
    note.className = repeats.length ? 'warning' : '';
    note.textContent = repeats.length
      ? 'Each repeated name counts once (' + repeats.join(', ') + '). Add initials or nicknames if two people share a name.'
      : 'You’ll need at least two names. Each name counts once.';
  } catch (error) {
    note.className = 'warning';
    note.textContent = error.message;
    el('count').textContent = 'Check list';
    checkLength();
  }
}
form.oninput = review;
setupCleaner(el('names'), review);

async function show(draw, token, scroll, metric, attempt = 0) {
  const current = ++revision;
  const [version,id,names,start] = draw;
  if (!crypto.subtle) throw Error('Open this page over HTTPS or localhost to calculate scores.');
  history.replaceState(null, '', '#' + token);
  form.hidden = true;
  el('empty').hidden = true;
  const proof = el('proof');
  el('replay').hidden = version !== 2;
  ticket.classList.toggle('legacy', version === 1);
  proof.textContent = 'Legacy draw · No public randomness';
  el('when').textContent = 'Earlier version · This draw used only the link and names.';
  let seed;
  if (version === 2) {
    const round = roundAt(start);
    el('loading').hidden = false;
    el('state').textContent = 'VERIFYING';
    el('wait').textContent = 'Checking the public draw for ' + formatTime(start) + '…';
    try {
      seed = await fetchSeed(round, attempt);
    } catch {
      if (current !== revision) return;
      el('wait').textContent = 'Your browser couldn’t verify the public number for ' + formatTime(start) + '. Trying again with the same draw…';
      retryTimer = setTimeout(() => show(draw, token, false, metric, attempt + 1), Math.min(30000, 2500 * (attempt + 1)));
      return;
    }
    if (current !== revision) return;
    const link = document.createElement('a');
    link.href = endpoint(round);
    link.target = '_blank';
    link.rel = 'noreferrer';
    link.textContent = 'Verified drand round ' + round + ' ↗';
    proof.replaceChildren(link);
    el('when').textContent = 'Five-minute window starting ' + formatTime(start);
  }
  const scores = await rank(draw, seed);
  if (current !== revision) return;
  el('loading').hidden = true;
  el('winner').textContent = scores[0].name;
  const alternates = el('alternates');
  alternates.open = false;
  el('entries').open = el('technical').open = el('math').open = false;
  el('roster').replaceChildren(...names.map(name => {
    const item = document.createElement('li');
    item.textContent = name;
    return item;
  }));
  el('places').replaceChildren(...scores.slice(1, 4).map(({name}, index) => {
    const item = document.createElement('li');
    const place = document.createElement('b');
    place.textContent = ['2nd','3rd','4th'][index];
    item.append(place, name);
    return item;
  }));
  el('meta').textContent = names.length + ' people';
  const group = splitReceipt(token)[1];
  const source = sourceAddress(id, group);
  el('source').textContent = source || describe(id);
  el('replay').onclick = () => {
    replaySource = !group && /^\d+$/.test(id) ? {id, display:source || describe(id)} : null;
    el('url').value = source || describe(id);
    el('names').value = names.join('\n');
    past.checked = true;
    receiptStart = start;
    drawTime.value = localMinute(start);
    form.hidden = false;
    review();
    drawTime.focus();
  };
  el('scores').replaceChildren(...scores.map(({name,hash}) => {
    const item = document.createElement('li');
    const code = document.createElement('code');
    code.textContent = hash;
    item.append(name,code);
    return item;
  }));
  el('state').textContent = 'COMPLETE';
  el('empty').hidden = true;
  el('result').hidden = false;
  count(metric, id).catch(() => {});
  receiptStats(scores, metric === '/receipt').catch(() => {});
  if (scroll) el('winner').focus({preventScroll:true});
  if (scroll && matchMedia('(max-width:740px)').matches) ticket.scrollIntoView({block:'start'});
}

form.onsubmit = async event => {
  event.preventDefault();
  reset();
  try {
    const id = inputId(el('url').value);
    const {names} = roster(el('names').value);
    if (names.length < 2) throw Error('Add at least two different names, one per line.');
    const draw = [2,id,names,selectedWindow()];
    const token = receiptToken(draw,el('url').value);
    if (!checkLength(token)) return;
    await show(draw, token, true, past.checked ? 'draw-replayed' : 'draw-completed');
  } catch (error) {
    el('error').textContent = error.message;
  }
};

el('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    el('copy').textContent = 'Link copied';
    count('link-copied');
  } catch {
    el('copy').textContent = 'Copy the selected link below';
    el('manual').hidden = false;
    el('manual').value = location.href;
    el('manual').select();
  }
};

async function openLink() {
  reset();
  form.hidden = false;
  if (!location.hash) {
    count('/picker');
    return review();
  }
  let draw;
  const token = location.hash.slice(1);
  try {
    const [data,group] = splitReceipt(token);
    draw = unpack(data);
    if (group !== null) {
      if (!/^\d+$/.test(draw[1]) || !/^[\w.-]+$/.test(group) || group === '.' || group === '..' || token.length > linkLimit) throw Error();
    }
  }
  catch {
    el('error').textContent = 'This result link doesn’t work. Ask the person who shared it to copy the full link again.';
    return;
  }
  try {
    await show(draw, token, false, '/receipt');
    form.hidden = true;
  } catch (error) {
    el('error').textContent = error.message;
  }
}
window.onhashchange = openLink;
openLink();
