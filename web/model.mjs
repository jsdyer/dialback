// Each observation belongs to one table. A national age breakdown never
// inherits a province, even when the previous view was a provincial chart.
export function catalog(data) {
  const tables = {};
  for (const [mode, source] of Object.entries(data.tables)) {
    const records = source.rows.map(([year, group, format, value, vector, coordinate, line]) =>
      ({ mode, year, group, format, value, vector, coordinate, line }));
    const byKey = new Map(records.map(r => [[r.group, r.year, r.format].join(':'), r]));
    const years = [...new Set(records.map(r => r.year))].sort((a, b) => a-b);
    tables[mode] = { ...source, years, records,
      get: ({ group, year, format }) => byKey.get([group, year, format].join(':')) };
  }
  const presets = data.presets.map(([label, mode, group, year, format]) =>
    ({ label, mode, group, year, format }));
  return { ...data, tables, presets };
}

export function fromHash(db, hash) {
  const query = new URLSearchParams(hash.replace(/^#/, ''));
  const mode = query.has('audience') ? 'audience' : 'place';
  const table = db.tables[mode];
  const group = query.get(mode), year = Number(query.get('year')), format = query.get('format');
  if (!(Object.hasOwn(table.groups, group) && table.years.includes(year) &&
      Object.hasOwn(db.formats, format))) return db.presets[0];
  return { mode, group, year, format };
}

export function toHash({ mode, group, year, format }) {
  return '#' + new URLSearchParams({ [mode]:group, year, format });
}

function ranked(keys, resolve) {
  return keys.map(key => ({ key, value:resolve(key)?.value ?? null }))
    .sort((a,b) => (b.value ?? -1) - (a.value ?? -1))
    .map((r, i, list) => ({ ...r, rank:r.value === null ? null :
      1 + list.findIndex(x => x.value === r.value) }));
}

export function view(db, selection) {
  const { mode } = selection;
  const table = db.tables[mode];
  const formats = ranked(Object.keys(db.formats), format => table.get({ ...selection, format }));
  const groupKeys = Object.keys(table.groups).filter(group => mode === 'audience' || group !== 'ca');
  const groups = ranked(groupKeys, group => table.get({ ...selection, group }));
  const trend = table.years.map(year =>
    ({ year, value:table.get({ ...selection, year })?.value ?? null }));
  return { table, current:table.get(selection), formats, groups, trend };
}

export const percent = x => x == null ? '—' : x.toFixed(1) + '%';

export function delta(trend) {
  const observed = trend.filter(x => x.value !== null);
  if (observed.length < 2) return '';
  const change = observed.at(-1).value - observed[0].value;
  const period = observed[0].year + '–' + observed.at(-1).year;
  return (change > 0 ? '+' : '') + change.toFixed(1) + ' percentage points · ' + period;
}

function shuffled(items, random) {
  const list = items.slice();
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i+1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function quiz(db, random = Math.random) {
  // One round per province. A missing category or tied leader can't be an answer.
  const table = db.tables.place;
  const provinces = shuffled(Object.keys(table.groups).filter(key => key !== 'ca'), random);
  return provinces.flatMap(group => {
    for (const year of shuffled(table.years, random)) {
      const rows = table.records.filter(r => r.group === group && r.year === year)
        .sort((a,b) => b.value - a.value);
      if (rows.length >= 3 && rows[0].value > rows[1].value) {
        return [{ winner:rows[0], choices:shuffled(rows.slice(0,3), random) }];
      }
    }
    return [];
  }).slice(0, db.rounds);
}

export function csv(table) {
  const quote = value => '"' + String(value).replaceAll('"','""') + '"';
  const rows = [['Table','Year','Geography','Audience','Station format','Listening time (%)',
    'Vector','Coordinate','CSV line','Source']];
  for (const r of table.records) {
    const national = r.mode === 'audience';
    rows.push([table.number, r.year, national ? 'Canada' : table.groups[r.group],
      national ? table.groups[r.group] : 'Aged 12 and older', table.labels[r.format],
      r.value.toFixed(1), r.vector, r.coordinate, r.line, table.zip]);
  }
  return rows.map(row => row.map(quote).join(',')).join('\r\n') + '\r\n';
}
