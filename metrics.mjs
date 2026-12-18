// All outgoing paths are fixed labels or hashes. Never send the page URL or form values.
const site = document.querySelector('meta[name="goatcounter-site"]')?.content.trim() || '';
const configured = /^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/.test(site);
const host = 'https://' + site + '.goatcounter.com';
const live = configured && location.origin === 'https://arnoldjung.github.io';
const pageViewsOnly = navigator.globalPrivacyControl || navigator.doNotTrack === '1';
const events = new Set(['draw-completed', 'draw-replayed', 'link-copied']);

async function hash(input) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), n=>n.toString(16).padStart(2,'0')).join('');
}

function send(path, event = false) {
  const endpoint = new URL(host + '/count');
  endpoint.searchParams.set('p', path);
  if (event) endpoint.searchParams.set('e', '1');
  if (!pageViewsOnly) endpoint.searchParams.set('rnd', String(Date.now()));
  // GoatCounter returns 202 for excluded IPs. A 200 can still be filtered as a bot.
  fetch(endpoint, {
    mode:'cors', credentials:'omit', referrerPolicy:'no-referrer', cache:'no-store', keepalive:true
  }).then(response => {
    if (response.status === 202) console.debug('GoatCounter excluded the request.');
    else if (!response.ok) console.debug('GoatCounter returned HTTP', response.status);
  }).catch(() => {
    console.debug('GoatCounter request failed.');
  });
}

export async function count(label, source) {
  if (!live) return;
  if (pageViewsOnly) {
    if (label === '/picker' || label === '/receipt') send(label);
    return;
  }
  if (events.has(label)) return send(label,true);
  if (label === '/picker') return send(label);
  if (label === '/receipt' && source) {
    send('/receipt');
    send('source-' + await hash('no-reroll:source:v1:' + source),true);
  }
}

async function visitors(path, start = '') {
  try {
    const endpoint = new URL(host + '/counter/' + encodeURIComponent(path) + '.json');
    if (start) endpoint.searchParams.set('start',start);
    const response = await fetch(endpoint, {
      credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)
    });
    // GoatCounter returns a zero count with HTTP 404 for paths with no visits yet.
    if (!response.ok && response.status !== 404) return null;
    const {count} = await response.json();
    if (response.status === 404) return String(count) === '0' ? '0' : null;
    return typeof count === 'string' || typeof count === 'number' ? String(count) : null;
  } catch {
    return null;
  }
}

// Score hashes already bind the source, roster and window. Ignore display-only URL changes.
let visibleReceipt = 0;
export async function receiptStats(scores, opened) {
  const revision = ++visibleReceipt;
  const output = document.getElementById('receiptVisitors');
  output.hidden = true;
  if (!live || pageViewsOnly) return;
  const path = 'result-' + await hash('no-reroll:receipt:v1:' + scores.map(s=>s.hash).join(''));
  if (opened) send(path,true);
  const total = await visitors(path);
  if (revision !== visibleReceipt || !total || total === '0') return;
  output.textContent = total + (total === '1' ? ' visitor has' : ' visitors have') + ' opened this receipt';
  output.hidden = false;
}

const dialog = document.getElementById('statsDialog');
const status = document.getElementById('statsText');
const paths = ['TOTAL','draw-completed','/receipt','draw-replayed'];
let request = 0;
document.getElementById('siteStats').onclick = async () => {
  dialog.showModal();
  if (!configured) {
    status.textContent = 'Visitor counts are unavailable right now.';
    return;
  }
  const current = ++request;
  status.textContent = 'Loading visitor counts…';
  const cells = dialog.querySelectorAll('td');
  cells.forEach(cell=>cell.textContent = '—');
  const start = new Date(Date.now() - 29 * 86400000).toISOString().slice(0,10);
  const counts = await Promise.all(paths.flatMap(path=>[visitors(path,start),visitors(path)]));
  if (current !== request) return;
  cells.forEach((cell,i)=>cell.textContent = counts[i] ?? '—');
  status.textContent = counts.every(value=>value === null)
    ? 'Visitor counts are unavailable right now.'
    : 'Counts can take up to four hours to update. A dash means the count is unavailable.';
};
