export function sourceId(raw) {
  const error = new Error('Paste a full web link starting with https:// or http://.');
  let url;
  try { url = new URL(raw.trim()); } catch { throw error; }
  if (!/^https?:\/\//i.test(raw.trim()) || url.username || url.password) throw error;
  if (!url.port && /^(?:(?:www|m|mbasic|web)\.)?facebook\.com$/.test(url.hostname)) {
    if (/^\/share\//i.test(url.pathname)) throw Error('Open the Facebook share link first, then copy the address from your browser.');
    const listing = url.pathname.match(/^\/marketplace\/item\/([1-9]\d{0,24})\/?$/i);
    if (listing) return 'https://www.facebook.com/marketplace/item/' + listing[1];
    if (/^\/groups\/[^/]+\/(?:posts|permalink)\//i.test(url.pathname) || url.searchParams.has('multi_permalinks'))
      return groupPostId(url);
  }
  // Keep query values that may identify the item, such as ?id=42.
  url.protocol = 'https:';
  url.hash = '';
  url.pathname = url.pathname.replace(/\/+$/, '');
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_.*|fbclid|gclid|msclkid)$/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  if (url.href.length > 2048) throw Error('Use a shorter direct link.');
  return url.href;
}

function groupPostId(url) {
  const error = new Error('Open the Facebook post by clicking its date or time, then copy the address from your browser.');
  const match = url.pathname.match(/^\/groups\/[\w.-]+(?:\/(?:posts|permalink)\/(\d+))?\/?$/i);
  if (!match) throw error;
  const ids = [...new Set([match[1], ...url.searchParams.getAll('multi_permalinks')].filter(Boolean))];
  if (ids.length !== 1 || !/^[1-9]\d{0,24}$/.test(ids[0])) throw error;
  return ids[0];
}

export const key = name => name.replace(/[\p{P}\s\u02bc]/gu, '').toLowerCase().normalize('NFC');
const compare = (a,b) => a < b ? -1 : a > b ? 1 : 0;

export function roster(raw) {
  const unique = new Map(), repeats = [];
  for (const line of raw.split(/\r\n?|\n/)) {
    const name = line.normalize('NFKC').replace(/\p{Default_Ignorable_Code_Point}/gu,'')
      .replace(/(?![.'\u2018\u2019\p{Pd}])[\p{P}\p{S}\u20e3]/gu,'')
      .replace(/\s+/gu,' ').trim().normalize('NFC');
    if (!name) continue;
    if (name.length > 80 || !/^[\p{L}\p{M}\p{Nd} .'\u2018\u2019\u02bc\p{Pd}]+$/u.test(name)
        || !/\p{L}/u.test(name)) throw Error('Use one name per line with at least one letter and up to 80 characters.');
    const id = key(name);
    if (unique.has(id)) repeats.push(name);
    else unique.set(id, name);
  }
  if (unique.size > 100) throw Error('Use up to 100 different names.');
  return { names: [...unique.values()].sort((a,b)=>compare(key(a),key(b))), repeats };
}

const windowMs = 300000;
export const windowStart = now => Math.floor(now / windowMs) * windowMs;
const utf8 = new TextEncoder();
export const pack = draw => btoa(String.fromCharCode(...utf8.encode(JSON.stringify(draw))))
  .replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
export function unpack(token) {
  if (token.length > 16000) throw Error();
  const bytes = Uint8Array.from(atob(token.replaceAll('-','+').replaceAll('_','/')), c=>c.charCodeAt(0));
  const [version,id,names,start] = JSON.parse(new TextDecoder().decode(bytes));
  if (version === 2 && (!Number.isSafeInteger(start) || start < 1692803400000 ||
      start > 4102444800000 || windowStart(start) !== start)) throw Error();
  if (![1,2].includes(version) || typeof id !== 'string' || (!/^[1-9]\d{0,24}$/.test(id) && sourceId(id) !== id)
      || !Array.isArray(names) || names.length < 2 || names.some(n=>typeof n !== 'string' || /[\r\n]/.test(n))) throw Error();
  const draw = [version,id,roster(names.join('\n')).names];
  if (version === 2) draw.push(start);
  if (pack(draw) !== token) throw Error();
  return draw;
}

async function digest(fields) {
  const bytes = await crypto.subtle.digest('SHA-256', utf8.encode(JSON.stringify(fields)));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2,'0')).join('');
}

// Version 1 receipts retain their original independent scores.
export async function rank([version, id, names, start], seed) {
  if (version === 2 && !/^[a-f0-9]{64}$/.test(seed)) throw Error('Missing randomness');
  const drawHash = version === 2 ? await digest([2,id,names.map(key).sort(),start,seed]) : null;
  const scores = await Promise.all(names.map(async name => {
    const hash = await digest(version === 1 ? [1,id,key(name)] : [drawHash,key(name)]);
    return { name, hash };
  }));
  return scores.sort((a,b) => compare(a.hash,b.hash));
}
