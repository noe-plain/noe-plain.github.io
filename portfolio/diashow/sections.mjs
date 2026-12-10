import { MAX_IMAGES } from './model.mjs';
import { MAX_TEXT_SLIDES, validImageId } from './text-model.mjs';

export const ALL_SECTION = Object.freeze({ id: 'all', label: 'Alle' });
export const SECTIONS = Object.freeze([
  Object.freeze({ id: 'before', label: 'Vor dem Konzert' }),
  Object.freeze({ id: 'intermission', label: 'Pause' }),
  Object.freeze({ id: 'after', label: 'Nach dem Konzert' })
]);
const limits = { images: MAX_IMAGES, texts: MAX_TEXT_SLIDES };
const validKind = kind => Object.hasOwn(limits, kind);
const phaseIds = new Set(SECTIONS.map(({ id }) => id));
const isRecord = value => !!value && typeof value === 'object'
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const own = (record, key) => record && Object.hasOwn(record, key) ? record[key] : undefined;

function validAssignment([id, phase]) { return validImageId(id) && phaseIds.has(phase); }

export function validSections(value) {
  if (!isRecord(value) || Object.keys(value).some(key => !validKind(key))) return false;
  return Object.entries(limits).every(([kind, limit]) => {
    if (!Object.hasOwn(value, kind)) return true;
    const group = value[kind];
    if (!isRecord(group)) return false;
    const entries = Object.entries(group);
    return entries.length <= limit && entries.every(validAssignment);
  });
}

export function normalizeSections(value) {
  return Object.fromEntries(Object.entries(limits).map(([kind, limit]) => {
    const group = isRecord(value) ? own(value, kind) : undefined;
    const entries = isRecord(group) ? Object.entries(group).filter(validAssignment).slice(0, limit) : [];
    return [kind, Object.fromEntries(entries)];
  }));
}

export function setSection(sections, kind, id, phase) {
  const next = normalizeSections(sections);
  if (!validKind(kind) || !validImageId(id)) return next;
  if (!phase || phase === 'all') delete next[kind][id];
  else if (phaseIds.has(phase)) {
    if (!Object.hasOwn(next[kind], id) && Object.keys(next[kind]).length >= limits[kind]) return next;
    Object.defineProperty(next[kind], id, { value: phase, enumerable: true, configurable: true, writable: true });
  }
  return next;
}

export function sectionItems(items, sections, kind, phase = 'all') {
  if (!validKind(kind) || !phaseIds.has(phase)) return items;
  const assignments = own(sections, kind);
  return items.filter(item => own(assignments, item.id) === phase);
}

export function availableSections(sections, images, texts) {
  const phases = new Set();
  for (const [kind, items] of [['images', images], ['texts', texts]]) {
    const assignments = own(sections, kind);
    for (const { id } of items) phases.add(own(assignments, id));
  }
  return [ALL_SECTION, ...SECTIONS.filter(({ id }) => phases.has(id))];
}

export function pruneSections(sections, images, texts) {
  const next = normalizeSections(sections);
  for (const [kind, items] of [['images', images], ['texts', texts]]) {
    const active = new Set(items.map(({ id }) => id));
    for (const id of Object.keys(next[kind])) if (!active.has(id)) delete next[kind][id];
  }
  return next;
}

export function createSectionsEditor(host, { onChange } = {}) {
  const doc = host.ownerDocument;
  const controls = new Map(), badges = new Map();
  let sections = normalizeSections();
  let signature;
  function element(tag, value, className) {
    const node = doc.createElement(tag);
    if (value) node.textContent = value;
    if (className) node.className = className;
    return node;
  }
  function updateCounts() {
    const counts = new Map(SECTIONS.map(({ id }) => [id, 0]));
    for (const { kind, id } of controls.values()) {
      const phase = own(sections[kind], id);
      if (counts.has(phase)) counts.set(phase, counts.get(phase) + 1);
    }
    for (const [id, badge] of badges) badge.textContent = String(counts.get(id));
  }
  function render(value, images, texts) {
    sections = normalizeSections(value);
    const groups = [
      ['images', 'Bilder', images.map(({ id, name, thumb }, i) => [id, `Bild ${i + 1}`, name, thumb])],
      ['texts', 'Textfolien', texts.map(({ id, title, body }, i) => {
        const sample = String(title?.trim() || body?.trim() || '').split(/\r?\n/, 1)[0].slice(0, 100);
        return [id, `Textfolie ${i + 1}`, sample];
      })]
    ];
    const nextSignature = JSON.stringify(groups);
    if (signature !== nextSignature) {
      signature = nextSignature;
      const focusKey = [...controls].find(([, { control }]) => control === doc.activeElement)?.[0];
      controls.clear(); badges.clear();
      const content = doc.createDocumentFragment();
      const summary = element('ul', null, 'diashow-phase-summary');
      summary.setAttribute('aria-label', 'Zuordnungen pro Abschnitt');
      for (const phase of SECTIONS) {
        const item = element('li', null, 'diashow-phase-summary-item');
        const count = element('strong', '0');
        badges.set(phase.id, count);
        item.append(element('span', phase.label), count);
        summary.append(item);
      }
      content.append(summary);
      const columns = element('div', null, 'diashow-section-groups');
      for (const [kind, label, rows] of groups) {
        const group = element('fieldset', null, 'diashow-section-group');
        const list = element('div', null, 'diashow-section-list');
        group.append(element('legend', label), list);
        if (!rows.some(([id]) => validImageId(id))) list.append(element('p', kind === 'texts' ? 'Noch keine Textfolien.' : 'Noch keine Bilder.', 'diashow-section-note'));
        for (const [id, title, subtitle, thumbnail] of rows) {
          if (!validImageId(id)) continue;
          const row = element('label', null, 'diashow-section-row');
          const caption = element('span', null, 'diashow-section-caption');
          const item = element('span', null, 'diashow-section-item');
          if (thumbnail) {
            const image = element('img', null, 'diashow-section-thumbnail');
            image.alt = '';
            image.width = 52;
            image.height = 36;
            image.loading = 'lazy';
            image.decoding = 'async';
            image.src = thumbnail;
            item.append(image);
          }
          item.append(caption);
          caption.append(element('strong', title));
          if (subtitle) {
            const name = element('span', subtitle);
            name.title = subtitle;
            caption.append(name);
          }
          const select = element('select');
          for (const section of [{ id: '', label: 'Nur unter «Alle»' }, ...SECTIONS]) {
            const option = element('option', section.id === 'before' ? 'Vor Konzert' : section.id === 'after' ? 'Nach Konzert' : section.label);
            option.value = section.id;
            select.append(option);
          }
          select.addEventListener('change', () => {
            sections = setSection(sections, kind, id, select.value);
            updateCounts();
            onChange?.(sections);
          });
          controls.set(JSON.stringify([kind, id]), { kind, id, control: select });
          row.append(item, select);
          list.append(row);
        }
        columns.append(group);
      }
      content.append(columns);
      host.replaceChildren(content);
      if (focusKey) controls.get(focusKey)?.control.focus({ preventScroll: true });
    }
    for (const { kind, id, control } of controls.values()) {
      control.value = own(sections[kind], id) ?? '';
    }
    updateCounts();
  }
  return { render };
}

export function createSectionSwitcher(host, { onChange } = {}) {
  let signature;
  const buttons = new Map();
  function render(options, active) {
    const nextSignature = options.map(({ id }) => id).join(',');
    host.hidden = options.length <= 1;
    if (nextSignature !== signature) {
      signature = nextSignature;
      const focusedId = [...buttons].find(([, button]) => button === host.ownerDocument.activeElement)?.[0];
      buttons.clear();
      const doc = host.ownerDocument;
      const content = doc.createDocumentFragment();
      for (const { id, label } of options) {
        const button = doc.createElement('button');
        button.type = 'button';
        button.className = 'diashow-section-switch';
        button.textContent = label;
        button.addEventListener('click', () => onChange?.(id));
        buttons.set(id, button);
        content.append(button);
      }
      host.replaceChildren(content);
      if (focusedId && !host.hidden) (buttons.get(focusedId) ?? buttons.get('all'))?.focus({ preventScroll: true });
    }
    for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(active === id));
  }
  host.classList.add('diashow-section-switcher');
  host.setAttribute('role', 'group');
  host.setAttribute('aria-label', 'Veranstaltungsphase');
  host.hidden = true;
  return { render };
}
