import { key, roster } from './draw.mjs';

export const defaults = 'Reply, Like, Share, Edited, Interested';
const marker = /^(?:[·•|\s]|&(?:#x20|#32|nbsp);)+$/iu;
const time = /^(?:(?:\d+\s*(?:s|m|h|d|w|mo|y|mins?|hours?|days?)(?: ago)?)|just now|(?:today|yesterday|(?:\p{L}+,\s*)?\p{L}+\s+\d{1,2},\s+\d{4})(?: at \d{1,2}:\d{2}(?:\s*[ap]m)?)?|\d{1,2}:\d{2}(?:\s*[ap]m)?)$/iu;
// Turn punctuation and spaces into word boundaries while preserving Unicode letters.
const phrase = text => text.normalize('NFKC').replace(/\p{Default_Ignorable_Code_Point}/gu,'').toLowerCase()
  .replace(/[^\p{L}\p{M}\p{Nd}]+/gu,' ').trim();

export function filterLines(text, terms, contains, skipTimes) {
  const filters = terms.split(/[,\n]/).map(phrase).filter(Boolean);
  return text.split(/\r\n?|\n/).map(line=>line.trim()).filter(Boolean).map(raw=>{
    const value = raw.replace(/\p{Default_Ignorable_Code_Point}/gu,'').replace(/\\$/,'').trim();
    const words = phrase(value);
    let reason = '';
    if (skipTimes && marker.test(value)) reason = 'Separator';
    else if (skipTimes && time.test(value)) reason = 'Date or time';
    else {
      const match = filters.find(term=>contains ? (' '+words+' ').includes(' '+term+' ') : words===term);
      if (match) reason = 'Matched “' + match + '”';
    }
    return {raw, reason};
  });
}

// Track each line separately so restoring a filtered line never restores every match.
export function classify(rows) {
  const kept = [], removed = [], seen = new Map();
  for (const row of rows) {
    let reason = row.reason, name;
    if (!reason) {
      try { name = roster(row.raw).names[0]; } catch { /* keep the original visible for correction */ }
      if (!name) reason = 'Needs a valid name';
      else if (seen.has(key(name))) reason = 'Duplicate of ' + seen.get(key(name));
    }
    if (reason) removed.push({row,reason});
    else {
      seen.set(key(name),name);
      kept.push({row,name});
    }
  }
  return {kept, removed};
}

// Group the preview only. Each source line keeps its own restore/edit action.
export function groupRemoved(removed) {
  const groups = new Map();
  for (const entry of removed) {
    const raw = entry.row.raw;
    const term = marker.test(raw) ? 'separator' : phrase(raw) || raw;
    const id = marker.test(raw) ? 'marker' : 'term:' + (key(term) || term);
    if (!groups.has(id)) groups.set(id,{term,entries:[]});
    groups.get(id).entries.push(entry);
  }
  return [...groups.values()];
}

export function setupCleaner(field, review) {
  const el = id => document.getElementById(id);
  const dialog = el('cleaner');
  let rows = [], previousText;
  el('clean').onclick = () => {
    previousText = null;
    el('rawList').value = field.value;
    el('terms').value = defaults;
    el('skipTimes').checked = true;
    el('contains').checked = true;
    el('filters').disabled = false;
    updateResults();
    dialog.showModal();
    dialog.scrollTop = 0;
    el('rawList').focus();
  };
  el('cancelClean').onclick = () => dialog.close();
  dialog.onclose = () => {
    rows = [];
    previousText = null;
    el('rawList').value = '';
    el('kept').replaceChildren();
    el('removed').replaceChildren();
  };
  el('filters').oninput = updateResults;
  function updateResults() {
    const text = el('rawList').value;
    const next = filterLines(text,el('terms').value,el('contains').checked,el('skipTimes').checked);
    rows = previousText === text ? next.map((entry,i)=>rows[i].manual ? rows[i] : entry) : next;
    previousText = text;
    render();
  }
  function item({row,name,reason}, original = false) {
    const li = document.createElement(original ? 'div' : 'li');
    li.className = 'cleanEntry';
    const label = document.createElement('span');
    label.textContent = name || row.raw;
    if (reason) {
      const why = document.createElement('small');
      why.textContent = reason;
      label.append(why);
    }
    const button = document.createElement('button');
    const edit = reason && !row.reason;
    button.textContent = name ? 'Remove' : edit ? 'Edit' : 'Add back';
    button.setAttribute('aria-label',button.textContent+' '+(name || row.raw));
    button.onclick = () => {
      if (edit) {
        el('filters').disabled = true;
        const others = [...el('checkList').querySelectorAll('button')].filter(other=>other!==button);
        others.forEach(other=>other.disabled = true);
        const input = document.createElement('input');
        input.value = row.raw;
        input.setAttribute('aria-label','Correct name or add an initial');
        label.replaceChildren(input);
        button.textContent = 'Save';
        button.setAttribute('aria-label','Save corrected name');
        const cancel = document.createElement('button');
        cancel.textContent = 'Undo';
        const finish = () => {
          el('filters').disabled = false;
          others.forEach(other=>other.disabled = false);
          render();
        };
        cancel.onclick = finish;
        li.append(cancel);
        input.onkeydown = event => {
          if (event.key === 'Enter') button.click();
          if (event.key === 'Escape') { event.preventDefault(); finish(); }
        };
        button.onclick = () => {
          if (!input.value.trim()) return input.focus();
          row.raw = input.value.trim();
          row.manual = true;
          finish();
        };
        input.focus();
        return;
      }
      if (name) {
        for (const duplicate of classify(rows).removed) {
          if (duplicate.reason === 'Duplicate of ' + name) {
            duplicate.row.reason = 'Removed with ' + name;
            duplicate.row.manual = true;
          }
        }
      }
      row.manual = true;
      row.reason = name ? 'Removed by you' : '';
      render();
    };
    li.append(label,button);
    return li;
  }
  function groupItem({term, entries}) {
    const li = document.createElement('li');
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = term;
    const count = document.createElement('b');
    count.textContent = '×' + entries.length;
    summary.append(count);
    details.append(summary);
    summary.onclick = event => {
      if (el('filters').disabled) return event.preventDefault();
      if (details.childElementCount === 1) details.append(...entries.map(entry=>item(entry,true)));
    };
    li.append(details);
    return li;
  }
  function render() {
    const {kept,removed} = classify(rows);
    const groups = groupRemoved(removed);
    el('keptTitle').textContent = 'Keeping (' + kept.length + ')';
    el('removedTitle').textContent = 'Filtered out (' + groups.length + ')';
    el('kept').replaceChildren(...kept.map(entry=>item(entry)));
    el('removed').replaceChildren(...groups.map(groupItem));
    const notice = el('cleanNotice');
    const valid = kept.length > 0 && kept.length <= 100;
    notice.classList.toggle('warning',rows.length > 0 && !valid);
    notice.textContent = !rows.length ? 'Paste a list to get started.'
      : !kept.length ? 'The filters removed every name. Try removing a filter or adding someone back.'
      : kept.length > 100 ? 'Reduce the list to 100 names or fewer.'
      : 'Check both lists for anyone who might be missing.';
    el('applyClean').disabled = !valid;
  }
  el('applyClean').onclick = () => {
    field.value = classify(rows).kept.map(entry=>entry.name).join('\n');
    dialog.close();
    review();
  };
}
