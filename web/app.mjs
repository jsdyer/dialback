import { catalog, fromHash, toHash, view, percent, delta, quiz, csv } from './model.mjs';

const $ = id => document.getElementById(id);
function element(tag, text, className) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (className) el.className = className;
  return el;
}
function pressed(el, state) {
  el.setAttribute('aria-pressed', String(state));
}
function short(name) {
  return name.replace(' years and over','+').replace(' years','').replace(' to ','–');
}

let context;
$('sound').onclick = async () => {
  try {
    if (!context) context = new AudioContext();
    await context.resume();
    const on = $('sound').getAttribute('aria-pressed') !== 'true';
    pressed($('sound'), on);
    $('sound').textContent = on ? 'Sound on' : 'Sound off';
    tick();
  } catch {
    $('notice').textContent = 'Sound is unavailable in this browser.';
  }
};
function tick() {
  if (!context || $('sound').getAttribute('aria-pressed') !== 'true') return;
  const now = context.currentTime;
  const osc = context.createOscillator(), gain = context.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(780, now);
  osc.frequency.exponentialRampToValueAtTime(190, now + .045);
  gain.gain.setValueAtTime(.16, now);
  gain.gain.exponentialRampToValueAtTime(.001, now + .06);
  osc.connect(gain).connect(context.destination);
  osc.start(now);
  osc.stop(now + .07);
}

function start(db) {
  let state = fromHash(db, location.hash);
  const remembered = { place:'ca', audience:'teens' };
  const label = format => db.formats[format][0];
  const years = db.tables.place.years;
  const min = years[0], max = years.at(-1);
  const knob = $('knob');
  const year = $('year');
  year.min = min;
  year.max = max;
  knob.setAttribute('aria-valuemin', min);
  knob.setAttribute('aria-valuemax', max);
  $('labels').replaceChildren(...years.map(y => element('span', String(y).slice(-2))));
  $('capture').textContent = 'Snapshot checked ' + db.captured + '. ';
  $('loading').hidden = true;
  $('explorer').hidden = false;
  $('play').disabled = false;

  function update(changes) {
    const next = { ...state, ...changes };
    if (toHash(next) === toHash(state)) return;
    state = next;
    tick();
    history.replaceState(null, '', toHash(state));
    render();
  }
  function tune(value) {
    update({ year:Math.min(max, Math.max(min, Math.round(value))) });
  }
  function lists(id, items, key, describe) {
    const target = $(id);
    const focus = target.contains(document.activeElement) ? document.activeElement.dataset.key : '';
    const scale = items[0]?.value || 1;
    const buttons = items.map(({ key:choice, rank, value }) => {
      const button = element('button', null, 'row');
      const name = describe(choice);
      const bar = element('span', null, 'bar');
      const fill = element('i');
      fill.style.width = (value ?? 0) * 100 / scale + '%';
      bar.append(fill);
      button.dataset.key = choice;
      pressed(button, choice === state[key]);
      button.setAttribute('aria-label', name + (rank ? ', rank ' + rank + ', ' + percent(value) : ', no published value'));
      button.append(element('small', rank ?? '–'), element('span', name), bar, element('b', percent(value)));
      button.onclick = () => update({ [key]:choice });
      return button;
    });
    target.replaceChildren(...buttons);
    buttons.find(b => b.dataset.key === focus)?.focus({ preventScroll:true });
  }

  function render() {
    const { mode, group, year:y, format } = state;
    const { table, current, formats, groups, trend } = view(db,state);
    const national = mode === 'audience';
    const name = short(table.groups[group]);
    const audience = national ? name + ' · Canada' : name;
    remembered[mode] = group;
    $('notice').textContent = '';
    for (const key of ['place','audience']) pressed($(key), mode === key);
    const select = $('group');
    if (select.dataset.mode !== mode) {
      select.dataset.mode = mode;
      select.setAttribute('aria-label', national ? 'Canadian age group' : 'Canada or province');
      select.replaceChildren(...Object.entries(table.groups).map(([k,v]) => new Option(short(v), k)));
    }
    select.value = group;
    $('coverage').textContent = national ? 'Canada only' : 'Ages 12+';
    $('export').title = 'Download all ' + table.records.length + ' rows in this table';
    $('location').textContent = audience + ' · ' + y;
    $('value').textContent = percent(current?.value);
    $('station').textContent = label(format);
    $('unit').textContent = current ? 'of radio listening time' : 'No published value';
    year.value = y;
    knob.setAttribute('aria-valuenow', y);
    knob.style.setProperty('--angle', ((y-min)/(max-min)*260-130) + 'deg');
    $('prev').disabled = y === min;
    $('next').disabled = y === max;
    $('year-label').textContent = y;
    for (const [i,preset] of db.presets.entries()) {
      pressed($('presets').querySelectorAll('button')[i], toHash(preset) === toHash(state));
    }
    $('rank-year').textContent = y;
    $('rank-heading').textContent = audience;
    lists('rank', formats, 'format', label);
    $('definition').textContent = label(format) + ' · ' + db.formats[format][1] +
      (y === 1999 ? ' Dance has no entry for 1999.' : '');
    $('history-heading').textContent = label(format) + ' · ' + audience;
    $('change').textContent = delta(trend);
    const peak = Math.max(1,...trend.map(t => t.value ?? 0));
    const focus = $('trend').contains(document.activeElement);
    $('trend').replaceChildren(...trend.map(t => {
      const button = element('button');
      const bar = element('i');
      bar.style.height = ((t.value ?? 0)/peak*68) + '%';
      const text = percent(t.value);
      button.append(element('b',text), bar, element('span',String(t.year).slice(2)));
      button.setAttribute('aria-label', t.year + ', ' + (t.value == null ? 'no published value' : text));
      pressed(button, t.year === y);
      button.onclick = () => tune(t.year);
      return button;
    }));
    if (focus) $('trend').querySelector('[aria-pressed=true]').focus({preventScroll:true});
    $('compare-type').textContent = national ? 'Listening time by age · Canada only' : 'Listening time across provinces · Ages 12+';
    $('compare-heading').textContent = label(format) + ' in ' + y;
    $('compare-note').textContent = national ?
      'Choose a national audience. The 18+ groups include all the adult age bands.' :
      'Choose a province. Canada overall · ' + percent(table.get({ ...state,group:'ca' })?.value) + '.';
    lists('comparison', groups, 'group', key => short(table.groups[key]));
    const number = table.number;
    const code = number.replace(/(..)(..)(....)/, '$1-$2-$3-01');
    $('fact').textContent = [table.labels[format],audience,y,percent(current?.value)].join(' · ');
    $('source').textContent = current ?
      number + '.csv, line ' + current.line + ' (including header) · Vector ' + current.vector +
      ' · Coordinate ' + current.coordinate + ' · Share of radio listening time' :
      'The table contains no row for this format, audience and year. No zero is inferred.';
    $('selection-link').href = toHash(state);
    $('table-link').textContent = 'Table ' + code;
    $('table-link').href = 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=' + number + '01';
    $('zip-link').href = table.zip;
  }

  $('group').onchange = event => update({ group:event.target.value });
  for (const mode of Object.keys(db.tables)) {
    $(mode).onclick = () => update({ mode,group:remembered[mode] });
  }
  for (const preset of db.presets) {
    const button = element('button',preset.label);
    button.onclick = () => update(preset);
    $('presets').append(button);
  }
  year.oninput = () => tune(+year.value);
  $('prev').onclick = () => tune(state.year-1);
  $('next').onclick = () => tune(state.year+1);
  knob.onkeydown = event => {
    const choices = { ArrowLeft:state.year-1, ArrowDown:state.year-1, ArrowRight:state.year+1,
      ArrowUp:state.year+1, Home:min, End:max, PageUp:state.year+2, PageDown:state.year-2 };
    if (Object.hasOwn(choices,event.key)) {
      event.preventDefault();
      tune(choices[event.key]);
    }
  };
  function point(event) {
    const rect = knob.getBoundingClientRect();
    const dx = event.clientX - rect.left - rect.width/2;
    const dy = event.clientY - rect.top - rect.height/2;
    if (Math.hypot(dx,dy) < 7) return;
    const angle = Math.atan2(dx,-dy)*180/Math.PI;
    if (Math.abs(angle) > 165) return;
    tune(min + (angle+130)/260*(max-min));
  }
  knob.onpointerdown = event => {
    knob.setPointerCapture(event.pointerId);
    point(event);
  };
  knob.onpointermove = event => {
    if (knob.hasPointerCapture(event.pointerId)) point(event);
  };
  knob.onwheel = event => {
    if (document.activeElement !== knob) return;
    event.preventDefault();
    tune(state.year - Math.sign(event.deltaY));
  };

  $('show-source').onclick = () => $('evidence').focus();
  $('selection-link').onclick = () => $('explorer').scrollIntoView();
  $('share').onclick = async () => {
    const url = new URL(toHash(state), location.href).href;
    try {
      await navigator.clipboard.writeText(url);
      $('notice').textContent = 'Link copied.';
    } catch { $('notice').textContent = url; }
  };
  $('export').onclick = () => {
    const table = db.tables[state.mode];
    const a = element('a');
    a.href = URL.createObjectURL(new Blob([csv(table)], { type:'text/csv;charset=utf-8' }));
    a.download = 'dial-back-' + table.number + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  function method() {
    $('method').open = true;
    $('method').scrollIntoView();
  }
  window.addEventListener('hashchange', () => {
    if (location.hash === '#method') return method();
    if (location.hash === '#main') history.replaceState(null, '', toHash(state));
    else { state = fromHash(db,location.hash); render(); $('explorer').scrollIntoView(); }
  });

  function play() {
    const rounds = quiz(db);
    let score = 0;
    function ask(i) {
      const { winner, choices } = rounds[i];
      $('round').textContent = 'Round ' + (i+1) + ' / ' + rounds.length + ' · ' + score + ' correct';
      $('question').textContent = db.tables.place.groups[winner.group] + ', ' + winner.year;
      $('prompt').textContent = 'Which format took the biggest share of radio listening time among people aged 12 and up?';
      $('answer').textContent = '';
      $('inspect').hidden = $('advance').hidden = $('proof').hidden = true;
      const buttons = choices.map(choice => {
        const button = element('button',label(choice.format));
        button.onclick = () => {
          const correct = choice === winner;
          if (correct) score++;
          buttons.forEach((b,j) => {
            b.disabled = true;
            b.textContent += ' · ' + percent(choices[j].value);
            if (choices[j] === winner) b.className = 'winner';
            else if (b === button) b.className = 'incorrect';
          });
          const last = i === rounds.length-1;
          $('answer').textContent = (correct ? 'Correct! ' : 'The leader was ') +
            label(winner.format) + ' with ' + percent(winner.value) + '. ' +
            (last ? 'Final score ' : 'Score ') + score + '/' + (i+1) + '.';
          const source = element('a', 'Statistics Canada 22-10-0099-01 (ZIP)');
          source.href = db.tables.place.zip;
          const rows = choices.map(x => label(x.format) + ' · line ' + x.line + ' · ' + x.vector);
          $('proof').replaceChildren(source,
            element('p', '22100099.csv including header'), ...rows.map(row => element('p', row)));
          $('inspect').hidden = $('advance').hidden = $('proof').hidden = false;
          $('inspect').textContent = last ? 'See chart' : 'End & see chart';
          $('inspect').onclick = () => {
            $('quiz').close();
            update(winner);
            $('group').focus();
          };
          $('advance').textContent = last ? 'Play again' : 'Next round';
          $('advance').onclick = last ? play : () => ask(i+1);
          $('advance').focus();
        };
        return button;
      });
      $('choices').replaceChildren(...buttons);
      $('question').focus();
    }
    $('quiz').showModal();
    ask(0);
  }
  $('play').onclick = play;
  $('close').onclick = () => $('quiz').close();
  render();
  if (location.hash === '#method') method();
}

fetch(new URL('./radio.json',import.meta.url)).then(response => {
  if (!response.ok) throw new Error('Radio archive unavailable');
  return response.json();
}).then(data => start(catalog(data))).catch(error => {
  console.error(error);
  $('explorer').hidden = true;
  $('loading').hidden = false;
  $('loading').textContent = 'The archive could not load. Reload the page or open the original tables below.';
});
