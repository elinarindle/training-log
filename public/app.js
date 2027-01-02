/* Training log: strength, mobility, skills and any activity, with stats you can build yourself.
   All data lives in one state object `S`, saved with cloud-sync.js. */
(function () {
'use strict';

/* ---------------- helpers ---------------- */
const KEY = 'training-log-v2';
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const ds = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => ds(new Date());
const pd = (s) => new Date(s + 'T00:00:00');
const addDays = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ds(d); };
const monday = (s) => { const d = pd(s); const k = (d.getDay() + 6) % 7; d.setDate(d.getDate() - k); return ds(d); };
const fmt = (s, o) => pd(s).toLocaleDateString(undefined, o || { month: 'short', day: 'numeric' });
const gid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clone = (o) => JSON.parse(JSON.stringify(o));
const num = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
const sum = (a) => a.reduce((x, y) => x + y, 0);
const uniq = (a) => [...new Set(a)];
const pct = (v, m) => (m ? Math.max(0, Math.min(100, Math.round(v / m * 100))) : 0) + '%';

/* ---------------- constants ---------------- */
const PATTERNS = ['Squat', 'Hinge', 'Push', 'Pull', 'Single leg', 'Core'];
const EXTRAS = ['Carry', 'Power', 'Accessory', 'Grip'];
const MOB_AREAS = ['Hips', 'Spine', 'Shoulders', 'Ankles and feet', 'Hamstrings', 'Balance'];
const GOALS = [['Cardio', 'Heart and lungs'], ['Strength', 'Muscle'], ['Power', 'Speed and snap'], ['Impact', 'Bone loading'], ['Balance', 'Steadiness'], ['Mobility', 'Range of motion'], ['Grip', 'Hands and forearms'], ['Calm', 'Stress relief'], ['Skill', 'Learning something new'], ['Posture', 'Standing tall']];
const KINDS = { number: 'Number', time: 'Time', distance: 'Distance', choice: 'Choice', rating: 'Rating', text: 'Text' };
const MEASURES = { w: 'Weight x reps', bw: 'Reps', t: 'Time (seconds)', as: 'Assisted (lb of help x reps)', d: 'Weight x distance (m)' };
const DEF_TARGET = { w: [3, 8, 12], bw: [3, 8, 12], t: [3, 20, 40], as: [3, 6, 10], d: [3, 20, 40] };
const EFFORT = ['Easy', 'Moderate', 'Hard'];
const MOOD = ['Drained', 'Okay', 'Good', 'Great'];
const CORE_KINDS = { gym: 'Gym', calisthenics: 'Calisthenics', mobility: 'Mobility', rest: 'Rest day' };
const CORE_COUNTS = {
  gym: [['Strength', 'Bone', 'Posture'], 'Heavy lifting is the main driver for muscle and bone.'],
  calisthenics: [['Strength', 'Skill', 'Grip'], 'Body-weight strength and control, done anywhere.'],
  mobility: [['Mobility', 'Balance'], 'One mobility and balance day toward your week.'],
  rest: [['Recovery'], 'Planned rest is part of training: muscles and bones adapt while you recover.']
};

const BUILTIN_TYPES = [
  { id: 'dance', name: 'Dance', sport: 'Dance', styleLabel: 'Style', styles: ['Two-step', 'Line dancing', 'Bachata', 'Salsa', 'Afro dance', 'Lyrical', 'Rave'],
    fields: [{ id: 'songs', label: 'Songs', kind: 'number' }, { id: 'partners', label: 'Partners', kind: 'number' }],
    settingLabel: 'Setting', settings: ['Social night', 'Class', 'At home'], counts: ['Cardio', 'Balance', 'Impact'],
    note: 'Dance adds bone-friendly impact and footwork for balance.' },
  { id: 'swim', name: 'Swim', sport: 'Swimming', styleLabel: 'Stroke', styles: ['Breaststroke', 'Freestyle', 'Mixed'],
    fields: [{ id: 'laps', label: 'Laps', kind: 'number' }, { id: 'water', label: 'Water', kind: 'choice', options: ['Cold', 'Cool', 'Warm'] }],
    settingLabel: 'Where', settings: ['Pool', 'Open water', 'Other'], counts: ['Cardio', 'Calm'],
    note: 'Swimming puts little load on bone, so pair it with lifting.' },
  { id: 'climb', name: 'Climbing', sport: 'Climbing', styleLabel: 'Type', styles: ['Bouldering', 'Top rope', 'Auto belay'],
    fields: [{ id: 'grade', label: 'Hardest', kind: 'text' }, { id: 'sends', label: 'Sends', kind: 'number' }],
    settingLabel: 'Focus', settings: ['Volume', 'Projecting', 'Technique'], counts: ['Grip', 'Strength', 'Skill'],
    note: 'Counts toward your grip and pull-up work.' },
  { id: 'hike', name: 'Walk or hike', sport: 'Hiking', styleLabel: 'Type', styles: ['Walk', 'Hike', 'Trail run'],
    fields: [{ id: 'miles', label: 'Miles', kind: 'distance', unit: 'mi' }, { id: 'climb', label: 'Climb', kind: 'number', unit: 'ft' }],
    settingLabel: 'Terrain', settings: ['City', 'Trail', 'Hills'], counts: ['Cardio', 'Impact'],
    note: 'Walking minutes count toward your weekly activity. Hills and downhills add impact for bone.' },
  { id: 'mindbody', name: 'Mind-body', sport: 'Mind-body', styleLabel: 'Practice', styles: ['Yoga', 'Tai chi', 'Pilates', 'Barre', 'Breathwork'],
    fields: [{ id: 'format', label: 'Class or video', kind: 'choice', options: ['Class', 'Video', 'Self-guided'] }, { id: 'focus', label: 'Focus', kind: 'choice', options: ['Balance', 'Flexibility', 'Strength', 'Calm'] }],
    settingLabel: 'Setting', settings: ['Studio', 'At home', 'Outdoors'], counts: ['Balance', 'Mobility', 'Calm'],
    note: 'Counts as a mobility and balance day.' }
];

const PLAN = { // starter full-body plan: [sets, low, high, template]
  'box-jump': [3, 5, 5, 'a'], 'back-squat': [3, 6, 8, 'a'], 'negative-pull-up': [3, 3, 3, 'a'], 'romanian-deadlift': [3, 8, 10, 'a'],
  'push-up': [3, 6, 12, 'a'], 'leg-press': [2, 10, 12, 'a'], 'hollow-body-hold': [3, 20, 30, 'a'],
  'dead-hang': [3, 15, 30, 'b'], 'trap-bar-deadlift': [3, 5, 6, 'b'], 'assisted-pull-up': [3, 6, 8, 'b'], 'barbell-hip-thrust': [3, 8, 10, 'b'],
  'assisted-dip': [3, 6, 10, 'b'], 'bulgarian-split-squat': [2, 8, 10, 'b'], 'farmer-s-carry': [3, 30, 40, 'b'], 'scapular-pulls': [2, 8, 10, 'b']
};
const LINKS = {
  'pull-up': ['assisted-pull-up', 'negative-pull-up', 'lat-pulldown', 'single-arm-lat-pulldown', 'dead-hang', 'scapular-pulls', 'inverted-row', 'chin-up', 'pull-up'],
  'push-up': ['push-up'], 'dip': ['assisted-dip', 'dip'], 'l-sit': ['hollow-body-hold', 'hanging-knee-raise', 'seated-leg-lift'],
  'handstand': ['pike-push-up'], 'grip': ['dead-hang', 'farmer-s-carry', 'plate-pinch-hold', 'towel-hang'],
  'pistol-squat': ['single-leg-box-squat', 'pistol-squat', 'skater-squat'], 'front-lever': ['hollow-body-hold'],
  'deep-squat': ['deep-squat-hold'], 'bridge': ['glute-bridge']
};
const ROUTINE = ['90-90-hip-switch', 'cat-cow', 'open-book-rotation', 'wall-slides', 'knee-to-wall-ankle-rock', 'single-leg-stand-eyes-closed'];

/* ---------------- seed ---------------- */
function seed() {
  const exercises = {};
  (window.SEED_EXERCISES || []).forEach((e) => {
    const p = PLAN[e.id]; const t = DEF_TARGET[e.measure] || [3, 8, 12];
    exercises[e.id] = { name: e.name, track: e.track, pattern: e.pattern, group: e.group, level: e.level, equip: e.equip, measure: e.measure,
      good: e.good, cue: e.cue, sets: p ? p[0] : t[0], lo: p ? p[1] : t[1], hi: p ? p[2] : t[2], archived: false };
  });
  const skills = {};
  (window.SEED_SKILLS || []).forEach((s, i) => {
    skills[s.id] = { order: i, name: s.name, sport: s.sport, cat: s.cat, time: s.time, steps: s.steps, step: 0, history: [], linked: LINKS[s.id] || [],
      active: ['pull-up', 'push-up'].includes(s.id), archived: false };
  });
  const types = {}; BUILTIN_TYPES.forEach((t) => { types[t.id] = Object.assign(clone(t), { builtIn: true, hidden: false }); });
  const sessions = {};
  return {
    v: 2,
    settings: { block: { name: 'Block 1', n: 1, start: monday(today()), weeks: 6 }, targets: { strength: 2, mobility: 5, activity: 150 },
      quick: ['gym', 'mobility', 'hike', 'dance', 'swim', 'calisthenics', 'rest'], quiet: false, mig: 4 },
    templates: {
      a: { name: 'Full body A', items: Object.keys(PLAN).filter((k) => PLAN[k][3] === 'a') },
      b: { name: 'Full body B', items: Object.keys(PLAN).filter((k) => PLAN[k][3] === 'b') }
    },
    exercises, skills, types, sessions, routine: ROUTINE.filter((id) => exercises[id]),
    steps: {},
    legacySteps: [],
    insights: {
      i1: { name: 'What makes me feel best', m: 'mood', f: 'activities', g: 'type', v: 'bars', r: 'all', pinned: true },
      i2: { name: 'How consistent am I?', m: 'sessions', f: 'all', g: 'time', v: 'calendar', r: '3m', pinned: true }
    },
    draft: null
  };
}
function normalize(s) {
  const base = seed();
  for (const k of Object.keys(base)) if (s[k] == null) s[k] = base[k];
  const mig = (s.settings && s.settings.mig) || 0;
  s.settings = Object.assign({}, base.settings, s.settings);
  s.settings.targets = Object.assign({}, base.settings.targets, s.settings.targets);
  if (mig < 2) { // steps are no longer tracked: walking minutes count as activity instead
    const h = s.types && s.types.hike;
    if (h) { h.fields = (h.fields || []).filter((f) => f.id !== 'steps'); if (h.name === 'Hike or walk') h.name = 'Walk or hike'; h.note = base.types.hike.note; }
    delete s.settings.targets.steps;
    if (!s.settings.quick.includes('hike')) s.settings.quick.splice(1, 0, 'hike');
    s.settings.mig = 2;
  }
  if (mig < 3) { // skills get a manual order
    Object.values(s.skills || {}).forEach((k, i) => { if (k.order == null) k.order = i; });
    s.settings.mig = 3;
  }
  if (mig < 4) { // planned rest days
    if (!s.settings.quick.includes('rest')) s.settings.quick.push('rest');
    s.settings.mig = 4;
  }
  return s;
}
const valid = (d) => (d && typeof d === 'object' && d.v === 2 && d.exercises && d.sessions ? d : null);

/* ---------------- state and sync ---------------- */
let S = null;
try { S = valid(window.CloudSync ? CloudSync.loadLocal(KEY) : JSON.parse((localStorage.getItem(KEY) || 'null'))); } catch (e) { S = null; }
let ready = !!S || !window.CloudSync;
S = normalize(S || seed());
let sync = null;
function save() {
  if (sync) sync.changed();
  else try { localStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), state: S, dirty: true })); } catch (e) { /* storage full or blocked */ }
}

/* ---------------- ui state (not saved) ---------------- */
const ui = { view: 'home', form: {}, libTab: 'strength', libPat: 'Squat', libArea: 'Hips', q: '', exId: null, skillId: null, skillEdit: false, skillReorder: false, editHist: null,
  typeId: null, builder: null, insId: null, ins: null, range: '4w', filter: 'all', armed: null, addPat: null, addSearch: '', sessionId: null, mobAdd: false, hFilter: 'all', prevView: 'home' };

function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2200); }
const busy = () => { const a = document.activeElement; return !!(a && $('#app').contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)); };
let pending = false;

/* ---------------- data helpers ---------------- */
const exList = () => Object.entries(S.exercises).map(([id, e]) => Object.assign({ id }, e));
const typeList = () => Object.entries(S.types).map(([id, t]) => Object.assign({ id }, t)).filter((t) => !t.hidden);
const byOrder = (a, b) => (a.order == null ? 999 : a.order) - (b.order == null ? 999 : b.order) || a.name.localeCompare(b.name);
const skillList = () => Object.entries(S.skills).map(([id, s]) => Object.assign({ id }, s)).filter((s) => !s.archived).sort(byOrder);
function practiceLabel(h) {
  const ss = h.sessionId && S.sessions[h.sessionId];
  if (ss) return (h.auto ? 'Counted from ' : 'During ') + sessionTitle(ss) + (h.auto ? ' (linked exercises)' : '');
  if (h.source === 'practice') return 'Practiced on its own';
  if (h.source === 'gym') return h.auto ? 'Counted from a gym session' : 'During a gym session';
  return h.source ? 'During a ' + h.source + ' session' : 'Practice';
}
const kindName = (k) => CORE_KINDS[k] || (S.types[k] && S.types[k].name) || 'Session';
const isActivity = (k) => !!S.types[k];
const sessList = () => Object.entries(S.sessions).map(([id, s]) => Object.assign({ id }, s));
const dated = () => sessList().filter((s) => s.date).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.ts || 0) - (b.ts || 0)));
function sessOrder(a, b) { // dateless legacy first, in block and week order
  if (!a.date && !b.date) return (a.week || 0) - (b.week || 0) || String(a.template).localeCompare(String(b.template));
  if (!a.date) return -1; if (!b.date) return 1;
  return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.ts || 0) - (b.ts || 0);
}
function countsFor(s) {
  if (CORE_COUNTS[s.kind]) {
    const c = CORE_COUNTS[s.kind][0].slice();
    if (s.kind === 'gym' && (s.entries || []).some((e) => S.exercises[e.ex] && S.exercises[e.ex].pattern === 'Power')) c.push('Impact');
    return c;
  }
  return (S.types[s.kind] && S.types[s.kind].counts) || [];
}
function exLogs(exId, skipDraft) {
  const out = [];
  sessList().sort(sessOrder).forEach((s) => (s.entries || []).forEach((e) => { if (e.ex === exId && e.sets && e.sets.length) out.push({ s, e }); }));
  return out;
}
function fmtSets(ex, sets) {
  if (!sets || !sets.length) return 'Done';
  const r = sets.map((x) => x.r).filter((x) => x != null);
  const w = sets.map((x) => x.w).filter((x) => x != null);
  const rs = r.join(', ');
  const top = w.length ? Math.max(...w) : null;
  switch (ex && ex.measure) {
    case 'w': return (top == null ? 'BW' : top + ' lb') + ' x ' + rs;
    case 'as': return (top == null ? 0 : top) + ' lb help x ' + rs;
    case 'd': return (top == null ? '' : top + ' lb x ') + rs + ' m';
    case 't': return rs + ' s';
    default: return rs + ' reps';
  }
}
function readyFlag(ex, sets) {
  if (!ex || !sets || !sets.length) return '';
  const r = sets.map((x) => x.r).filter((x) => x != null);
  if (!r.length || Math.min(...r) < ex.hi) return '';
  return { w: 'Ready: add weight', d: 'Ready: add weight', as: 'Ready: less help', t: 'Ready: hold longer', bw: 'Ready: harder version' }[ex.measure] || '';
}
function target(ex) { return ex.sets + ' x ' + (ex.lo === ex.hi ? ex.lo : ex.lo + '–' + ex.hi) + (ex.measure === 't' ? ' s' : ex.measure === 'd' ? ' m' : ''); }
const inTemplate = (id) => Object.values(S.templates).some((t) => t.items.includes(id));
function weekSessions(wk) { const end = addDays(wk, 7); return dated().filter((s) => s.date >= wk && s.date < end); }
function weekSummary(wk) {
  const ss = weekSessions(wk); const end = addDays(wk, 7);
  const strength = ss.filter((s) => s.kind === 'gym').length;
  const mobDays = uniq(ss.filter((s) => s.kind === 'mobility' || countsFor(s).includes('Mobility')).map((s) => s.date)).length;
  const balDays = uniq(ss.filter((s) => countsFor(s).includes('Balance')).map((s) => s.date)).length;
  const practices = sum(skillList().map((k) => (k.history || []).filter((h) => h.date >= wk && h.date < end).length));
  const actMin = sum(ss.filter((s) => isActivity(s.kind)).map((s) => s.minutes || 0));
  const acts = uniq(ss.filter((s) => isActivity(s.kind)).map((s) => kindName(s.kind)));
  const pats = uniq(ss.filter((s) => s.kind === 'gym').flatMap((s) => (s.entries || []).map((e) => S.exercises[e.ex] && S.exercises[e.ex].pattern)));
  const walkMin = sum(ss.filter((s) => s.kind === 'hike').map((s) => s.minutes || 0));
  return { ss, strength, mobDays, balDays, practices, actMin, acts, pats, walkMin };
}
const showedUp = (wk) => weekSessions(wk).length > 0;
function weeksInRange(r) {
  const first = dated()[0]; const st = rangeStart(r) || (first ? first.date : today());
  const out = []; for (let w = monday(st); w <= monday(today()); w = addDays(w, 7)) out.push(w);
  return out;
}
/* Milestones are worked out from what you logged, so they update when you edit or delete things. */
function milestones() {
  const out = []; const seenK = new Set(), seenSt = new Set(), seenEx = new Set(), best = {};
  sessList().sort(sessOrder).forEach((s) => {
    const push = (text, kind) => { if (s.date) out.push({ date: s.date, text, kind, a: `data-a="openSession" data-id="${esc(s.id)}"`, key: s.id + '|' + text }); };
    const firstOfKind = !seenK.has(s.kind);
    if (s.kind !== 'rest' && firstOfKind) push('First ' + (s.kind === 'gym' ? 'strength' : kindName(s.kind).toLowerCase()) + ' session' + (s.style ? ': ' + s.style : ''), 'first');
    else if (s.style && !seenSt.has(s.kind + '|' + s.style)) push('New style: ' + s.style + ' (' + kindName(s.kind) + ')', 'first');
    seenK.add(s.kind); if (s.style) seenSt.add(s.kind + '|' + s.style);
    (s.entries || []).forEach((e) => {
      const ex = S.exercises[e.ex]; if (!ex) return;
      const ws = (e.sets || []).map((x) => x.w).filter((x) => x != null);
      if (!seenEx.has(e.ex)) { if (!firstOfKind) push('First time: ' + ex.name, 'first'); seenEx.add(e.ex); }
      if (ws.length && ['w', 'd', 'as'].includes(ex.measure)) {
        const v = ex.measure === 'as' ? Math.min(...ws) : Math.max(...ws);
        if (best[e.ex] != null && (ex.measure === 'as' ? v < best[e.ex] : v > best[e.ex])) push((ex.measure === 'as' ? 'Less help: ' : 'New best: ') + ex.name + ' ' + v + ' lb', 'best');
        if (best[e.ex] == null || (ex.measure === 'as' ? v < best[e.ex] : v > best[e.ex])) best[e.ex] = v;
      }
    });
  });
  Object.entries(S.skills).forEach(([id, k]) => (k.history || []).forEach((h) => {
    if (!h.passed || !h.date) return;
    const st = k.steps[h.step];
    out.push({ date: h.date, text: h.step + 1 >= k.steps.length ? 'Completed ' + k.name : k.name + ': passed step ' + (h.step + 1) + (st ? ' (' + st.n + ')' : ''), kind: 'skill', a: `data-a="openSkill" data-id="${esc(id)}"`, key: id + '|' + h.date + '|' + h.step });
  }));
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
function highlights(r) {
  const ss = sessList().filter((s) => s.date && inRange(s, r)); const st = rangeStart(r) || '0000';
  const out = [];
  const wks = weeksInRange(r); const up = wks.filter(showedUp).length;
  if (wks.length) out.push([up === wks.length ? 'You showed up every week' : 'You showed up ' + up + ' of ' + wks.length + ' weeks', 'Any logged movement or planned rest counts.']);
  const ms = milestones().filter((m) => m.date >= st);
  const news = ms.filter((m) => m.kind === 'first').map((m) => m.text.replace(/^(First time: |New style: |First )/, '').replace(/ session(: .*)?$/, (x, y) => (y ? y.slice(2) : '')));
  if (news.length) out.push(['You tried ' + news.length + ' new ' + (news.length === 1 ? 'thing' : 'things'), uniq(news).slice(0, 4).join(', ') + (news.length > 4 ? ' and more' : '') + '.']);
  const by = {}; ss.filter((s) => s.mood != null).forEach((s) => { const k = sessionTitle(s) === kindName(s.kind) ? kindName(s.kind) : kindName(s.kind); by[k] = by[k] || [0, 0]; by[k][0]++; if (s.mood === 3) by[k][1]++; });
  const topMood = Object.entries(by).filter(([, v]) => v[0] >= 2).sort((a, b) => b[1][1] / b[1][0] - a[1][1] / a[1][0])[0];
  out.push(topMood ? ['You feel best after ' + topMood[0].toLowerCase(), 'Great ' + topMood[1][1] + ' of ' + topMood[1][0] + ' times.'] : ['What lifts you up?', 'Rate how you feel after sessions and this will tell you.']);
  const passed = ms.filter((m) => m.kind === 'skill').length, bests = ms.filter((m) => m.kind === 'best').length;
  if (passed || bests) out.push(['Progress you made', [passed ? passed + ' skill ' + (passed === 1 ? 'step' : 'steps') + ' passed' : '', bests ? bests + ' new ' + (bests === 1 ? 'best' : 'bests') + ' in the gym' : ''].filter(Boolean).join(' and ') + '.']);
  const ways = uniq(ss.filter((s) => s.kind !== 'rest').map((s) => s.style || kindName(s.kind)));
  if (ways.length > 1) out.push(['You moved in ' + ways.length + ' different ways', ways.slice(0, 5).join(', ') + (ways.length > 5 ? ' and more' : '') + '.']);
  const rest = ss.filter((s) => s.kind === 'rest').length;
  if (rest) out.push(['You took ' + rest + ' planned rest ' + (rest === 1 ? 'day' : 'days'), 'Recovery is where the adaptation happens.']);
  return out;
}
function milestoneList(items) {
  return `<div class="list">${items.map((m) => `<button type="button" class="item" ${m.a}><span><b>${esc(m.text)}</b><small>${esc(fmt(m.date, { weekday: 'short', month: 'short', day: 'numeric' }))}</small></span><span class="tag${m.kind === 'skill' || m.kind === 'best' ? ' acc' : ''}">${m.kind === 'skill' ? 'Skill' : m.kind === 'best' ? 'Best' : 'New'}</span></button>`).join('')}</div>`;
}
function skillsFor(kind, style, entries) {
  const list = skillList();
  if (kind === 'gym') { const ids = (entries || []).map((e) => e.ex); return list.filter((k) => (k.linked || []).some((x) => ids.includes(x))); }
  if (kind === 'calisthenics') return list.filter((k) => k.sport === 'Calisthenics');
  if (kind === 'mobility') return list.filter((k) => ['Mobility', 'Yoga'].includes(k.sport));
  const t = S.types[kind]; if (!t) return [];
  const keys = [t.name, t.sport, style].filter(Boolean).map((x) => x.toLowerCase());
  return list.filter((k) => keys.includes(String(k.sport || '').toLowerCase()));
}
function sports() { return uniq(['Calisthenics', 'Mobility', 'Yoga'].concat(typeList().map((t) => t.sport || t.name)).concat(skillList().map((k) => k.sport)).filter(Boolean)); }

/* ---------------- drafts ---------------- */
function newDraft(kind) { return { kind: kind || 'gym', date: today(), minutes: '', entries: [], mob: {}, style: null, newStyle: '', setting: null, newSetting: '', fields: {}, effort: null, mood: null, note: '', skillLogs: {}, template: null }; }
function draft() { if (!S.draft) S.draft = newDraft('gym'); return S.draft; }
const draftHasContent = (d) => !!(d && ((d.entries || []).length || Object.keys(d.mob || {}).length || d.style || d.minutes || d.note || Object.keys(d.fields || {}).length));
function draftFromSession(id) {
  const s = clone(S.sessions[id]);
  return Object.assign(newDraft(s.kind), {
    kind: s.kind, date: s.date || '', minutes: s.minutes == null ? '' : s.minutes, effort: s.effort == null ? null : s.effort, mood: s.mood == null ? null : s.mood, note: s.note || '',
    entries: (s.entries || []).map((e) => ({ ex: e.ex, note: e.note || '', sets: (e.sets || []).map((x) => ({ w: x.w == null ? null : x.w, r: x.r == null ? null : x.r })) })),
    mob: s.mob || {}, style: s.style || null, setting: s.setting || null, fields: s.fields || {}, template: s.template || null,
    editing: id, block: s.block || null, week: s.week || null
  });
}
function endEdit() { S.draft = S.parked || null; delete S.parked; }
function startLog(kind, template) {
  if (S.draft && S.draft.editing) endEdit();
  let d = S.draft || newDraft(kind || 'gym');
  if (kind && d.kind !== kind) d = Object.assign(newDraft(kind), { date: d.date, entries: d.entries, note: d.note, minutes: d.minutes });
  if (template && S.templates[template] && !d.entries.length) {
    d.template = template;
    d.entries = S.templates[template].items.filter((id) => S.exercises[id]).map((id) => ({ ex: id, sets: blankSets(id) }));
  }
  S.draft = d; save(); go('log');
}
function blankSets(id) { const e = S.exercises[id]; return Array.from({ length: (e && e.sets) || 3 }, () => ({ w: null, r: null })); }

/* ---------------- navigation and render ---------------- */
function go(view, extra) { Object.assign(ui, extra || {}); ui.view = view; ui.armed = null; ui.form = {}; pending = false; if (document.activeElement) document.activeElement.blur(); render(); window.scrollTo(0, 0); }
function render(force) {
  if (!force && busy()) { pending = true; return; }
  pending = false;
  const V = { home: vHome, log: vLog, library: vLibrary, exercise: vExercise, skill: vSkill, builder: vBuilder, stats: vStats, insight: vInsight, settings: vSettings, session: vSession, history: vHistory };
  $('#app').innerHTML = (V[ui.view] || vHome)();
  document.querySelectorAll('.tabs button').forEach((b) => {
    const v = b.dataset.v; const on = v === ui.view || (v === 'library' && ['exercise', 'skill', 'builder'].includes(ui.view)) || (v === 'stats' && ui.view === 'insight') || (v === 'home' && ['log', 'settings', 'session', 'history'].includes(ui.view));
    b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  for (const [id, v] of Object.entries(ui.form)) { const el = document.getElementById(id); if (el && el.type !== 'file') { if (el.type === 'checkbox') el.checked = v; else el.value = v; } }
}

/* ---------------- small builders ---------------- */
const chip = (label, on, attrs, dash) => `<button type="button" class="chip${on ? ' on' : ''}${dash && !on ? ' dash' : ''}" ${attrs || ''}>${esc(label)}</button>`;
const hbars = (rows, opts) => {
  const o = opts || {}; const max = Math.max(1, ...rows.map((r) => r[1]));
  return rows.map((r, i) => `<div class="hbar"><span>${esc(r[0])}</span><div class="t"><i class="${(o.accentFirst && i === 0) || (o.accentKey && r[0] === o.accentKey) ? 'acc' : ''}" style="width:${pct(r[1], max)}"></i></div><span>${esc(o.fmt ? o.fmt(r[1]) : r[1])}</span></div>`).join('');
};
function lineChart(series, h) {
  const H = h || 120, W = 300; const all = series.flatMap((s) => s.pts.map((p) => p[1])).filter((v) => v != null);
  if (!all.length) return '<p class="muted">Not enough data yet.</p>';
  const lo = Math.min(...all), hi = Math.max(...all), rg = hi - lo || 1;
  const lines = series.map((s) => {
    const n = s.pts.length; if (n < 1) return '';
    const pts = s.pts.map((p, i) => `${(n === 1 ? W / 2 : i / (n - 1) * W).toFixed(1)},${(H - 10 - (p[1] - lo) / rg * (H - 24)).toFixed(1)}`).join(' ');
    return `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="3" stroke-linejoin="round"${s.dash ? ' stroke-dasharray="6 4"' : ''}/>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" style="height:${H + 10}px" role="img" aria-label="Line chart"><line x1="0" y1="${H - 4}" x2="${W}" y2="${H - 4}" stroke="#dcdcdc"/>${lines}</svg>`;
}
const backBtn = (label, a) => `<button type="button" class="btn ghost" data-a="${a || 'nav'}" data-v="${a ? '' : 'home'}">${esc(label || 'Back')}</button>`;

/* ================= HOME ================= */
function vHome() {
  const t = today(); const wk = monday(t); const b = S.settings.block; const tg = S.settings.targets;
  const wkn = Math.max(1, Math.floor((pd(t) - pd(b.start)) / 864e5 / 7) + 1);
  const sum0 = weekSummary(wk);
  const hr = new Date().getHours();
  const greet = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const quick = (S.settings.quick || []).filter((k) => CORE_KINDS[k] || (S.types[k] && !S.types[k].hidden));
  const next = upNext(sum0);
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(wk, (i - 7) * 7)).map((w, i) => ({ l: fmt(w, { month: 'numeric', day: 'numeric' }), hit: showedUp(w), cur: i === 7 }));
  const quiet = !!S.settings.quiet; const ms = milestones().slice(0, 3);
  const word = (v, t, hi, mid, lo) => (v >= t ? hi : v > 0 ? mid : lo);
  const hits = weeks.filter((w) => w.hit).length;
  const pins = Object.entries(S.insights).filter(([, x]) => x.pinned);
  const recent = dated().reverse().slice(0, 5);
  return `
  <div class="stack" style="gap:4px"><span class="muted">${esc(fmt(t, { weekday: 'long', month: 'short', day: 'numeric' }))} · ${esc(b.name)}, week ${Math.min(wkn, b.weeks)} of ${b.weeks}</span>
    <div class="between"><h1>${greet}</h1><span class="row" style="gap:0"><button type="button" class="btn ghost" data-a="quiet" aria-pressed="${quiet}">${quiet ? 'Show numbers' : 'Quiet'}</button><button type="button" class="btn ghost" data-a="nav" data-v="settings">Settings</button></span></div></div>

  <section class="dark">
    <div class="between" style="align-items:center"><h2 style="font-size:18px">Log a session</h2><button type="button" class="iconbtn acc" data-a="log" aria-label="Log a session">+</button></div>
    <div class="row">${quick.map((k) => chip(kindName(k), false, `data-a="log" data-k="${esc(k)}"`)).join('')}</div>
    <span class="muted">Shortcuts can be changed in Settings.</span>
  </section>

  <section class="card" style="gap:6px">
    <span class="tag acc" style="align-self:flex-start">Up next</span>
    <h3>${esc(next.title)}</h3><p class="muted" style="color:#3a3a3a">${esc(next.text)}</p>
    ${next.a ? `<button type="button" class="btn sm line" style="align-self:flex-start" ${next.a}>${esc(next.btn)}</button>` : ''}
  </section>

  <section class="stack">
    <div class="between"><h2>This week</h2><span class="muted">${sum0.strength >= tg.strength ? 'Minimum week: done' : quiet ? 'Minimum week: under way' : 'Minimum week: ' + sum0.strength + ' of ' + tg.strength + ' strength'}</span></div>
    <div class="g2">
      ${tile({ name: 'Strength', val: sum0.strength + '/' + tg.strength, unit: 'sessions', frac: sum0.strength / tg.strength, sub: sum0.pats.length + ' of 6 patterns hit', attrs: 'data-a="history" data-k="gym"', word: word(sum0.strength, tg.strength, 'Done for the week', 'Under way', 'Not yet'), qsub: sum0.pats.length === 6 ? 'All six patterns covered' : 'Tap to see your sessions' })}
      ${tile({ name: 'Mobility', val: sum0.mobDays + '/' + tg.mobility, unit: 'days', frac: sum0.mobDays / tg.mobility, sub: 'Balance ' + sum0.balDays + (sum0.balDays === 1 ? ' day' : ' days'), attrs: 'data-a="history" data-k="mobility"', word: word(sum0.mobDays, tg.mobility, 'Moving often', 'Some days', 'Not yet'), qsub: 'Hips, spine, shoulders, balance' })}
      ${tile({ name: 'Skills', val: sum0.practices, unit: 'practices', frac: Math.min(1, sum0.practices / 5), sub: skillList().filter((k) => k.active).length + ' skills in focus', attrs: 'data-a="skillsLib"', word: sum0.practices ? 'Practicing' : 'Not yet', qsub: skillList().filter((k) => k.active).slice(0, 2).map((k) => k.name).join(', ') || 'Pick skills in the Library' })}
      ${tile({ name: 'Activity', val: sum0.actMin + '/' + tg.activity, unit: 'min', frac: sum0.actMin / tg.activity, sub: [sum0.walkMin ? 'Walking ' + sum0.walkMin + ' min' : ''].concat(sum0.acts.filter((x) => x !== kindName('hike'))).filter(Boolean).join(' · ') || 'Walks, dance and swims all count', attrs: 'data-a="history" data-k="activities"', word: word(sum0.actMin, tg.activity, 'Plenty', 'Some', 'Not yet'), qsub: sum0.acts.join(', ') || 'Walks, dance and swims all count' })}
    </div>
    ${quiet ? '' : '<p class="muted">Activity counts every minute of walking, dancing, swimming and more. Experts suggest 150 to 300 minutes of moderate activity a week.</p>'}
  </section>

  <section class="stack" style="gap:0">
    <div class="between" style="margin-bottom:4px"><h2>Milestones</h2><button type="button" class="btn ghost" data-a="history" data-k="milestones">See all</button></div>
    ${ms.length ? milestoneList(ms) : '<p class="muted">First times, new styles, skill steps and new bests show up here.</p>'}
  </section>

  <section class="stack" style="gap:8px">
    <div class="between"><h2>Weeks you showed up</h2>${quiet ? '' : `<span class="muted">${hits} of 8</span>`}</div>
    <div class="weeks">${weeks.map((w) => `<div><div style="background:${w.hit ? (w.cur ? 'var(--acc)' : 'var(--ink)') : '#fff'}${w.cur && !w.hit ? ';border-style:dashed' : ''}"></div>${esc(w.l)}</div>`).join('')}</div>
    <p class="muted">Any logged movement or planned rest counts. Easy weeks are part of it too.</p>
  </section>

  <section class="stack">
    <div class="between"><h2>Pinned insights</h2><button type="button" class="btn ghost" data-a="nav" data-v="stats">All stats</button></div>
    ${pins.length ? `<div class="stack">${pins.map(([id, x]) => insightCard(id, x, true)).join('')}</div>` : '<p class="muted">Pin any insight from Stats to see it here.</p>'}
  </section>

  <section class="stack" style="gap:0">
    <div class="between" style="margin-bottom:4px"><h2>Recent</h2><button type="button" class="btn ghost" data-a="history" data-k="all">See all</button></div>
    ${recent.length ? `<div class="list">${recent.map((s) => `<button type="button" class="item" data-a="openSession" data-id="${esc(s.id)}"><span><b>${esc(sessionTitle(s))}</b><small>${esc(fmt(s.date, { weekday: 'short', month: 'short', day: 'numeric' }))} · ${esc(sessionSub(s))}</small></span><span class="tag${countsFor(s)[0] ? ' acc' : ''}">${esc(countsFor(s)[0] || kindName(s.kind))}</span></button>`).join('')}</div>` : '<p class="muted">Nothing logged yet. Tap + to log your first session.</p>'}
  </section>`;
}
function tile(o) {
  if (S.settings.quiet) return `<button type="button" class="soft tilebtn" ${o.attrs || ''} style="gap:6px"><span style="font-size:13px;font-weight:700">${esc(o.name)}</span><span class="num" style="font-size:24px">${esc(o.word)}</span><span class="muted" style="font-size:12px">${esc(o.qsub)}</span></button>`;
  return `<button type="button" class="soft tilebtn" ${o.attrs || ''} style="gap:6px"><span style="font-size:13px;font-weight:700">${esc(o.name)}</span><span class="num">${esc(o.val)} <span style="font:600 12px Inter,sans-serif;color:var(--sub)">${esc(o.unit)}</span></span><div class="barwrap"><i style="width:${pct(Math.min(1, o.frac || 0), 1)}"></i></div><span class="muted" style="font-size:12px">${esc(o.sub)}</span></button>`;
}
function upNext(w) {
  const tg = S.settings.targets; const t = today();
  if (w.strength < tg.strength) {
    const missing = PATTERNS.filter((p) => !w.pats.includes(p));
    const last = dated().filter((s) => s.kind === 'gym').pop();
    const tpl = last && last.template === 'a' ? 'b' : 'a';
    const name = S.templates[tpl] ? S.templates[tpl].name : 'A strength session';
    return { title: name + ' is due', text: missing.length && missing.length < 6 ? 'Not trained yet this week: ' + missing.join(', ').toLowerCase() + '.' : 'Cover all six patterns: squat, hinge, push, pull, single leg and core.', btn: 'Start ' + name, a: `data-a="log" data-k="gym" data-t="${tpl}"` };
  }
  if (!dated().some((s) => s.date === t && (s.kind === 'mobility' || countsFor(s).includes('Mobility')))) return { title: 'Mobility routine today', text: 'Ten minutes for hips, spine, shoulders, ankles and balance.', btn: 'Start mobility', a: 'data-a="log" data-k="mobility"' };
  const stale = skillList().filter((k) => k.active && k.step < k.steps.length).map((k) => ({ k, last: (k.history || []).map((h) => h.date).sort().pop() || '0' })).sort((a, b) => (a.last < b.last ? -1 : 1))[0];
  if (stale && stale.last < addDays(t, -3)) return { title: 'Practice ' + stale.k.name, text: 'Step ' + (stale.k.step + 1) + ': ' + stale.k.steps[stale.k.step].n + ', goal ' + stale.k.steps[stale.k.step].goal + '.', btn: 'Open skill', a: `data-a="openSkill" data-id="${esc(stale.k.id)}"` };
  return { title: "You're on track this week", text: 'Minimum week done. Anything else is a bonus: dance, swim or explore something new.', btn: '', a: '' };
}
function sessionTitle(s) {
  if (s.kind === 'gym') return S.templates[s.template] ? S.templates[s.template].name : 'Strength session';
  if (s.kind === 'mobility') return 'Mobility routine';
  if (s.kind === 'calisthenics') return 'Calisthenics';
  if (s.kind === 'rest') return 'Rest day';
  return s.style || kindName(s.kind);
}
function sessionSub(s) {
  const bits = [];
  if (isActivity(s.kind) && s.style) bits.push(kindName(s.kind));
  if (s.kind === 'gym') bits.push((s.entries || []).length + ' exercises');
  if (s.kind === 'mobility') bits.push(Object.keys(s.mob || {}).length + ' moves');
  if (s.minutes) bits.push(s.minutes + ' min');
  if (s.mood != null) bits.push('felt ' + MOOD[s.mood].toLowerCase());
  return bits.join(' · ') || kindName(s.kind);
}

/* ================= LOG ================= */
function vLog() {
  const d = draft(); const k = d.kind;
  const kinds = ['gym', 'calisthenics', 'mobility', 'rest'].concat(typeList().map((t) => t.id));
  const skills = skillsFor(k, d.style, d.entries);
  const counts = k === 'gym' ? countsFor({ kind: 'gym', entries: d.entries }) : CORE_COUNTS[k] ? CORE_COUNTS[k][0] : (S.types[k] ? S.types[k].counts : []);
  const note = CORE_COUNTS[k] ? CORE_COUNTS[k][1] : (S.types[k] && S.types[k].note) || '';
  let body = '';
  if (k === 'gym') body = logGym(d);
  else if (k === 'mobility') body = logMobility(d);
  else if (k === 'calisthenics') body = `<p class="muted">Body-weight skill work at home or at the park. Log each skill below.</p>`;
  else if (k === 'rest') body = `<section class="soft"><b>Planned rest counts as showing up.</b><span class="muted" style="color:#3a3a3a">Note how you feel or how you recovered: sleep, an easy walk, stretching, a sauna.</span></section>`;
  else body = logActivity(d, S.types[k]);
  const ed = !!d.editing;
  return `
  <div class="between" style="align-items:flex-end"><div class="stack" style="gap:4px"><label class="f" style="max-width:200px">Date${ed && d.block && !d.date ? ' (optional, was ' + esc(d.block) + ' week ' + esc(d.week) + ')' : ''}<input id="d-date" type="date" value="${esc(d.date)}" data-d="date"></label><h1>${ed ? 'Edit session' : 'Session'}</h1></div>
    <button type="button" class="btn" data-a="saveSession">${ed ? 'Save changes' : 'Save'}</button></div>
  <section class="stack" style="gap:8px"><span class="label">What are you logging?</span>
    <div class="row">${kinds.map((x) => chip(kindName(x), x === k, `data-a="kind" data-k="${esc(x)}"`)).join('')}${chip('+ New type', false, 'data-a="newType"', true)}</div></section>
  ${body}
  <section class="stack${k === 'rest' ? ' hide' : ''}">
    <div class="between"><span class="label">${k === 'gym' ? 'Skills this session trains' : 'Skills to practice'}</span><button type="button" class="btn ghost sm" data-a="newSkill">+ Add skill</button></div>
    ${ed ? '<p class="muted">Skill practice from this session stays as it was logged. Change it on the skill\'s own page.</p>' : skills.length ? skills.map((s) => skillLogRow(s, d)).join('') : `<div class="soft" style="border:1px dashed #8a8a8a;background:#fff"><span class="muted">No skills tagged to this yet. Add one to build a pathway for it.</span></div>`}
  </section>
  <section class="g2"><label class="f">Minutes<input id="d-min" type="number" inputmode="numeric" value="${esc(d.minutes)}" data-d="minutes" placeholder="Optional"></label>
    <label class="f">Note<input id="d-note" type="text" value="${esc(d.note)}" data-d="note" placeholder="Optional"></label></section>
  <section class="stack" style="gap:8px"><span class="label${k === 'rest' ? ' hide' : ''}">How hard was it?</span>
    <div class="g3${k === 'rest' ? ' hide' : ''}">${EFFORT.map((x, i) => `<button type="button" class="btn line${d.effort === i ? '' : ''}" style="${d.effort === i ? 'background:var(--ink);color:#fff' : ''}" data-a="effort" data-i="${i}">${x}</button>`).join('')}</div>
    <span class="label">${k === 'rest' ? 'How do you feel?' : 'How do you feel after?'}</span>
    <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px">${MOOD.map((x, i) => `<button type="button" class="btn line" style="padding:0 4px;font-size:13px;${d.mood === i ? 'background:var(--acc)' : ''}" data-a="mood" data-i="${i}">${x}</button>`).join('')}</div></section>
  <section class="soft"><span class="label">Counts toward</span><div class="row">${counts.map((c) => `<span class="tag acc">${esc(c)}</span>`).join('') || '<span class="muted">Choose in the activity type</span>'}</div>${note ? `<span class="muted" style="color:#3a3a3a">${esc(note)}</span>` : ''}</section>
  <button type="button" class="btn wide" data-a="saveSession">${ed ? 'Save changes' : 'Save session'}</button>
  <button type="button" class="btn ghost" data-a="discardDraft">${ed ? 'Cancel editing' : ui.armed === 'discard' ? 'Tap again to discard this session' : 'Discard'}</button>`;
}
function logGym(d) {
  const hit = uniq(d.entries.filter((e) => e.sets.some((x) => x.r != null || x.w != null)).map((e) => S.exercises[e.ex] && S.exercises[e.ex].pattern));
  const extras = d.entries.filter((e) => S.exercises[e.ex] && !PATTERNS.includes(S.exercises[e.ex].pattern)).length;
  const tpls = Object.entries(S.templates);
  return `
  <section class="stack" style="gap:8px"><div class="between"><span class="label">Six patterns</span><span style="font-size:13px;font-weight:700">${PATTERNS.filter((p) => hit.includes(p)).length} of 6${extras ? ' · Extras ' + extras : ''}</span></div>
    <div class="six">${PATTERNS.map((p) => `<div class="${hit.includes(p) ? 'on' : ''}">${esc(p)}</div>`).join('')}</div></section>
  ${!d.entries.length && tpls.length ? `<section class="row">${tpls.map(([id, t]) => `<button type="button" class="btn line" data-a="useTpl" data-id="${esc(id)}">Start ${esc(t.name)}</button>`).join('')}</section>` : ''}
  ${d.entries.map((e, i) => entryCard(e, i)).join('')}
  ${addExercise(d)}`;
}
function entryCard(e, i) {
  const ex = S.exercises[e.ex]; if (!ex) return '';
  const logs = exLogs(e.ex); const last = logs[logs.length - 1];
  const flag = last ? readyFlag(ex, last.e.sets) : '';
  const hasW = ['w', 'as', 'd'].includes(ex.measure);
  const rl = ex.measure === 't' ? 'Sec' : ex.measure === 'd' ? 'Meters' : 'Reps';
  const swaps = exList().filter((x) => !x.archived && x.group === ex.group && x.pattern === ex.pattern && x.id !== e.ex).slice(0, 5);
  return `<section class="card">
    <div class="between" style="align-items:flex-start"><div class="stack" style="gap:2px"><span class="label">${esc(ex.pattern)} · ${esc(ex.group)} · ${esc(target(ex))}</span><h2 style="font:800 28px/1.05 'Barlow Condensed',sans-serif">${esc(ex.name)}</h2></div>
      ${flag ? `<span class="tag acc">${esc(flag)}</span>` : ''}</div>
    <span class="muted">${last ? 'Last: ' + esc(fmtSets(ex, last.e.sets)) : 'New to you'}${ex.cue ? ' · ' + esc(ex.cue) : ''}</span>
    <div class="sets" style="--cols:${hasW ? 2 : 1}"><span class="label">Set</span>${hasW ? `<span class="label">${ex.measure === 'as' ? 'lb help' : 'lb'}</span>` : ''}<span class="label">${rl}</span>
      ${e.sets.map((s, j) => `<span class="n">${j + 1}</span>${hasW ? `<input class="fill" id="s-${i}-${j}-w" type="number" inputmode="decimal" step="any" value="${esc(s.w == null ? '' : s.w)}" placeholder="${esc(last ? (last.e.sets.map((x) => x.w).filter((x) => x != null).pop() || '') : '')}" data-set="${i}:${j}:w" aria-label="Weight, set ${j + 1}">` : ''}<input class="fill" id="s-${i}-${j}-r" type="number" inputmode="numeric" value="${esc(s.r == null ? '' : s.r)}" placeholder="${esc(ex.hi)}" data-set="${i}:${j}:r" aria-label="${rl}, set ${j + 1}">`).join('')}</div>
    <div class="row"><button type="button" class="btn dash sm" data-a="addSet" data-i="${i}">Add set</button>${e.sets.length > 1 ? `<button type="button" class="btn ghost sm" data-a="dropSet" data-i="${i}">Remove last set</button>` : ''}<button type="button" class="btn ghost sm danger" data-a="removeEntry" data-i="${i}">Remove exercise</button></div>
    ${swaps.length ? `<div class="stack" style="gap:6px;border-top:1px solid #ececec;padding-top:10px"><span class="label">Swap for another ${esc(ex.group.toLowerCase())}</span><div class="row">${swaps.map((x) => chip(x.name, false, `data-a="swap" data-i="${i}" data-id="${esc(x.id)}"`)).join('')}</div></div>` : ''}
  </section>`;
}
function addExercise(d) {
  const pats = PATTERNS.concat(['Extras']);
  const p = ui.addPat;
  let list = '';
  if (p || ui.addSearch) {
    const q = ui.addSearch.toLowerCase();
    const inPat = (x) => (p === 'Extras' ? EXTRAS.includes(x.pattern) : x.pattern === p);
    const items = exList().filter((x) => !x.archived && x.track !== 'Mobility' && (q ? (x.name + ' ' + x.equip + ' ' + x.good).toLowerCase().includes(q) : inPat(x)));
    const groups = uniq(items.map((x) => x.group));
    list = groups.map((g) => `<span class="label" style="padding-top:10px">${esc(g)}</span>` + items.filter((x) => x.group === g).sort((a, b) => Number(inTemplate(b.id)) - Number(inTemplate(a.id))).map((x) => {
      const l = exLogs(x.id).pop();
      return `<div class="item"><span><b>${esc(x.name)}</b><small>${l ? 'Last: ' + esc(fmtSets(x, l.e.sets)) : esc(x.level + ' · ' + x.equip)}</small></span><button type="button" class="iconbtn" data-a="addEntry" data-id="${esc(x.id)}" aria-label="Add ${esc(x.name)}">+</button></div>`;
    }).join('')).join('') || '<p class="muted">No matches.</p>';
  }
  return `<section class="stack" style="gap:8px"><span class="label">Add an exercise</span>
    <div class="row">${pats.map((x) => chip(x, x === p, `data-a="addPat" data-p="${esc(x)}"`)).join('')}</div>
    <input id="add-search" type="search" placeholder="Or search the library" value="${esc(ui.addSearch)}" data-ui="addSearch">
    <div class="list">${list}</div>
    <button type="button" class="btn dash" data-a="newExercise">+ New exercise</button></section>`;
}
function logMobility(d) {
  const moves = S.routine.filter((id) => S.exercises[id]);
  const done = moves.filter((id) => d.mob[id]).length;
  const others = exList().filter((x) => x.track === 'Mobility' && !x.archived && !S.routine.includes(x.id));
  return `<section class="card" style="gap:4px"><div class="between" style="padding-bottom:6px"><h3>Your routine</h3><span style="font-size:13px;font-weight:700">${done} of ${moves.length} done</span></div>
    ${moves.map((id) => { const x = S.exercises[id]; return `<button type="button" class="check" data-a="mobToggle" data-id="${esc(id)}" aria-pressed="${!!d.mob[id]}"><span class="box${d.mob[id] ? ' on' : ''}">${d.mob[id] ? '✓' : ''}</span><span>${esc(x.name)}<small style="display:block;font-size:12px;font-weight:500;color:var(--sub)">${esc(x.pattern)}</small></span><span class="muted">${esc(x.cue ? '' : '')}</span></button>`; }).join('')}
    <button type="button" class="btn dash" style="margin-top:8px" data-a="mobAdd">${ui.mobAdd ? 'Close' : '+ Add a move'}</button>
    ${ui.mobAdd ? `<div class="list">${others.map((x) => `<div class="item"><span><b>${esc(x.name)}</b><small>${esc(x.pattern)} · ${esc(x.cue)}</small></span><button type="button" class="iconbtn" data-a="routineAdd" data-id="${esc(x.id)}" aria-label="Add ${esc(x.name)} to routine">+</button></div>`).join('')}</div>` : ''}
  </section>`;
}
function logActivity(d, t) {
  if (!t) return '';
  const styles = uniq((t.styles || []).concat(d.style && d.style !== '__new' ? [d.style] : []));
  const fields = (t.fields || []).map((f) => fieldInput(f, d.fields[f.id])).join('');
  return `<section class="card" style="gap:14px">
    <div class="stack" style="gap:8px"><span class="label">${esc(t.styleLabel || 'Style')}</span>
      <div class="row">${styles.map((s) => chip(s, d.style === s, `data-a="style" data-v="${esc(s)}"`)).join('')}${chip('+ New style', d.style === '__new', 'data-a="style" data-v="__new"', true)}</div>
      ${d.style === '__new' ? `<label class="f">Name your new style<input id="d-newstyle" value="${esc(d.newStyle)}" data-d="newStyle" placeholder="It will be saved to your list"></label>` : ''}</div>
    ${fields ? `<div class="g2">${fields}</div>` : ''}
    ${(t.settings || []).length || t.settingLabel ? `<div class="stack" style="gap:8px"><span class="label">${esc(t.settingLabel || 'Setting')}</span><div class="row">${uniq((t.settings || []).concat(d.setting && d.setting !== '__new' ? [d.setting] : [])).map((s) => chip(s, d.setting === s, `data-a="setting" data-v="${esc(s)}"`)).join('')}${chip('+ New', d.setting === '__new', 'data-a="setting" data-v="__new"', true)}</div>
      ${d.setting === '__new' ? `<label class="f">Name it<input id="d-newsetting" value="${esc(d.newSetting)}" data-d="newSetting"></label>` : ''}</div>` : ''}
  </section>`;
}
function fieldInput(f, v) {
  const id = 'fld-' + f.id; const lab = esc(f.label) + (f.unit ? ' (' + esc(f.unit) + ')' : '');
  if (f.kind === 'choice') return `<div class="stack" style="gap:6px;grid-column:1/-1"><span class="label">${lab}</span><div class="row">${(f.options || []).map((o) => chip(o, v === o, `data-a="fieldChoice" data-f="${esc(f.id)}" data-v="${esc(o)}"`)).join('')}</div></div>`;
  if (f.kind === 'rating') return `<div class="stack" style="gap:6px;grid-column:1/-1"><span class="label">${lab}</span><div style="display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="btn line" style="${Number(v) === n ? 'background:var(--ink);color:#fff' : ''}" data-a="fieldChoice" data-f="${esc(f.id)}" data-v="${n}">${n}</button>`).join('')}</div></div>`;
  const type = f.kind === 'text' ? 'text' : f.kind === 'time' ? 'text' : 'number';
  const ph = f.kind === 'time' ? 'mm:ss' : '';
  return `<label class="f">${lab}<input class="fill" id="${id}" type="${type}" ${type === 'number' ? 'inputmode="decimal" step="any"' : ''} value="${esc(v == null ? '' : v)}" placeholder="${ph}" data-field="${esc(f.id)}"></label>`;
}
function skillLogRow(s, d) {
  const cur = s.steps[s.step]; const lg = d.skillLogs[s.id] || {};
  return `<div class="soft" style="gap:8px"><div class="between"><button type="button" class="btn ghost" style="padding:0;color:var(--ink);font-size:16px" data-a="openSkill" data-id="${esc(s.id)}">${esc(s.name)}</button><span class="tag" style="background:#fff;border:1px solid #cfcfcf">${esc(s.sport)}</span></div>
    ${cur ? `<span class="muted" style="color:#3a3a3a">Step ${s.step + 1} of ${s.steps.length}: <b>${esc(cur.n)}</b> · goal ${esc(cur.goal)}</span>
    <div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px"><input id="sk-${esc(s.id)}" placeholder="What you did, e.g. 3 x 25 m" value="${esc(lg.text || '')}" data-skill="${esc(s.id)}">
      <button type="button" class="btn ${lg.passed ? 'acc' : 'line'} sm" data-a="skillPass" data-id="${esc(s.id)}" aria-pressed="${!!lg.passed}">${lg.passed ? 'Passed' : 'Passed?'}</button></div>` : '<span class="muted">Skill complete. Add a step to keep going.</span>'}
  </div>`;
}

/* ================= HISTORY ================= */
function vHistory() {
  const f = ui.hFilter;
  const filters = [['all', 'Everything'], ['gym', 'Strength'], ['mobility', 'Mobility'], ['skills', 'Skills'], ['activities', 'Activity'], ['calisthenics', 'Calisthenics'], ['milestones', 'Milestones'], ['rest', 'Rest days']].concat(typeList().map((t) => [t.id, t.name]));
  const match = (s) => f === 'all' || (f === 'gym' && s.kind === 'gym') || (f === 'mobility' && (s.kind === 'mobility' || countsFor(s).includes('Mobility'))) ||
    (f === 'activities' && isActivity(s.kind)) || s.kind === f;
  if (f === 'milestones') {
    const ms = milestones(); const months = uniq(ms.map((m) => m.date.slice(0, 7)));
    return `${backBtn('Back')}<div class="stack" style="gap:4px"><h1>History</h1><span class="muted">${ms.length} milestones</span></div>
    <div class="row">${filters.map(([k, l]) => chip(l, f === k, `data-a="hFilter" data-k="${esc(k)}"`)).join('')}</div>
    <div class="stack" style="gap:0">${months.map((m) => `<div class="grouphead"><h3>${esc(pd(m + '-01').toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))}</h3></div>` + milestoneList(ms.filter((x) => x.date.startsWith(m)))).join('') || '<p class="muted" style="padding-top:12px">Your milestones will collect here.</p>'}</div>`;
  }
  let rows = [];
  if (f !== 'skills') rows = sessList().filter(match).map((s) => ({ date: s.date, block: s.block, week: s.week, ts: s.ts || 0, html: `<button type="button" class="item" data-a="openSession" data-id="${esc(s.id)}"><span><b>${esc(sessionTitle(s))}</b><small>${s.date ? esc(fmt(s.date, { weekday: 'short', month: 'short', day: 'numeric' })) + ' · ' : ''}${esc(sessionSub(s))}</small></span><span class="tag${countsFor(s)[0] ? ' acc' : ''}">${esc(countsFor(s)[0] || kindName(s.kind))}</span></button>`, min: Number(s.minutes) || 0 }));
  if (f === 'skills' || f === 'all') {
    skillList().forEach((k) => (k.history || []).forEach((h, i) => {
      if (f === 'all' && h.source !== 'practice') return; // practice inside a session already shows with that session
      rows.push({ date: h.date, ts: i, min: 0, html: `<button type="button" class="item" data-a="openSkill" data-id="${esc(k.id)}"><span><b>${esc(k.name)} · Step ${h.step + 1}</b><small>${esc(fmt(h.date, { weekday: 'short', month: 'short', day: 'numeric' }))} · ${esc(practiceLabel(h))}${h.text ? ': ' + esc(h.text) : ''}</small></span><span class="tag${h.passed ? ' acc' : ''}">${h.passed ? 'Passed' : 'Skill'}</span></button>` });
    }));
  }
  const datedRows = rows.filter((r) => r.date).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.ts - a.ts));
  const legacy = rows.filter((r) => !r.date).sort((a, b) => (b.week || 0) - (a.week || 0));
  const months = uniq(datedRows.map((r) => r.date.slice(0, 7)));
  const mins = sum(rows.map((r) => r.min));
  return `${backBtn('Back')}
  <div class="stack" style="gap:4px"><h1>History</h1><span class="muted">${rows.length} ${f === 'skills' ? 'skill practices' : 'entries'}${mins ? ' · ' + (mins >= 120 ? Math.round(mins / 6) / 10 + ' hours' : mins + ' minutes') + ' logged' : ''}</span></div>
  <div class="row">${filters.map(([k, l]) => chip(l, f === k, `data-a="hFilter" data-k="${esc(k)}"`)).join('')}</div>
  <div class="stack" style="gap:0">
    ${months.map((m) => `<div class="grouphead"><h3>${esc(pd(m + '-01').toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))}</h3><span class="muted">${datedRows.filter((r) => r.date.startsWith(m)).length}</span></div>` + datedRows.filter((r) => r.date.startsWith(m)).map((r) => r.html).join('')).join('')}
    ${legacy.length ? `<div class="grouphead"><h3>${esc(legacy[0].block || 'Imported')}</h3><span class="muted">Imported, no dates</span></div>` + legacy.map((r) => r.html.replace('<small>', '<small>Week ' + esc(r.week) + ' · ')).join('') : ''}
    ${rows.length ? '' : '<p class="muted" style="padding-top:12px">Nothing logged here yet.</p>'}
  </div>`;
}

/* ================= SESSION DETAIL ================= */
function vSession() {
  const s = S.sessions[ui.sessionId]; if (!s) return '<p class="muted">Session not found.</p>' + backBtn();
  const t = S.types[s.kind];
  return `<div class="between" style="align-items:center">${backBtn('Back', 'backSession')}<button type="button" class="btn line sm" data-a="editSession" data-id="${esc(ui.sessionId)}">Edit</button></div>
  <div class="stack" style="gap:4px"><span class="muted">${s.date ? esc(fmt(s.date, { weekday: 'long', month: 'long', day: 'numeric' })) : esc((s.block || '') + ', week ' + s.week)}</span><h1>${esc(sessionTitle(s))}</h1></div>
  ${(s.entries || []).length ? `<section class="list">${s.entries.map((e) => `<div class="item"><span><b>${esc(S.exercises[e.ex] ? S.exercises[e.ex].name : e.ex)}</b><small>${esc(fmtSets(S.exercises[e.ex], e.sets))}${e.note ? ' · ' + esc(e.note) : ''}</small></span></div>`).join('')}</section>` : ''}
  ${s.kind === 'mobility' ? `<p class="muted">${Object.keys(s.mob || {}).map((id) => S.exercises[id] ? S.exercises[id].name : id).map(esc).join(', ')}</p>` : ''}
  ${t ? `<section class="soft">${s.setting ? `<span><b>${esc(t.settingLabel || 'Setting')}:</b> ${esc(s.setting)}</span>` : ''}${(t.fields || []).filter((f) => s.fields && s.fields[f.id] != null && s.fields[f.id] !== '').map((f) => `<span><b>${esc(f.label)}:</b> ${esc(s.fields[f.id])}${f.unit ? ' ' + esc(f.unit) : ''}</span>`).join('')}</section>` : ''}
  ${sessionPractice(ui.sessionId, s)}
  <section class="soft">${s.minutes ? `<span><b>Minutes:</b> ${esc(s.minutes)}</span>` : ''}${s.effort != null ? `<span><b>Effort:</b> ${EFFORT[s.effort]}</span>` : ''}${s.mood != null ? `<span><b>Felt after:</b> ${MOOD[s.mood]}</span>` : ''}${s.note ? `<span>${esc(s.note)}</span>` : ''}
    <div class="row">${countsFor(s).map((c) => `<span class="tag acc">${esc(c)}</span>`).join('')}</div></section>
  <button type="button" class="btn ghost danger" data-a="deleteSession" data-id="${esc(ui.sessionId)}">${ui.armed === 'del' + ui.sessionId ? 'Tap again to delete this session' : 'Delete session'}</button>`;
}

function sessionPractice(id, s) {
  const rows = [];
  Object.entries(S.skills).forEach(([kid, k]) => (k.history || []).forEach((h) => { if (h.sessionId === id) rows.push({ kid, k, h }); }));
  if (!rows.length) (s.skillLogs || []).forEach((l) => { const k = S.skills[l.skill]; if (k) rows.push({ kid: l.skill, k, h: l }); });
  if (!rows.length) return '';
  return `<section class="stack" style="gap:0"><span class="label">Skill practice in this session</span><div class="list">${rows.map((r) => `<button type="button" class="item" data-a="openSkill" data-id="${esc(r.kid)}"><span><b>${esc(r.k.name)} · Step ${(r.h.step || 0) + 1}${r.h.passed ? ' · passed' : ''}</b><small>${r.h.auto ? 'Counted from linked exercises' : 'Logged in this session'}${r.h.text ? ': ' + esc(r.h.text) : ''}</small></span><span class="tag">${esc(r.k.sport)}</span></button>`).join('')}</div></section>`;
}

/* ================= LIBRARY ================= */
function vLibrary() {
  const tabs = [['strength', 'Strength'], ['mobility', 'Mobility'], ['skills', 'Skills'], ['activities', 'Activities']];
  let body = '';
  const q = ui.q.toLowerCase();
  if (ui.libTab === 'strength') {
    const pats = PATTERNS.concat(['Extras']);
    const items = exList().filter((x) => x.track !== 'Mobility' && (q ? (x.name + ' ' + x.equip + ' ' + x.good + ' ' + x.group).toLowerCase().includes(q) : (ui.libPat === 'Extras' ? EXTRAS.includes(x.pattern) : x.pattern === ui.libPat)));
    body = `<div class="row">${pats.map((p) => chip(p, !q && ui.libPat === p, `data-a="libPat" data-p="${esc(p)}"`)).join('')}</div>${groupList(items, true)}`;
  } else if (ui.libTab === 'mobility') {
    const items = exList().filter((x) => x.track === 'Mobility' && (q ? (x.name + ' ' + x.good).toLowerCase().includes(q) : x.pattern === ui.libArea));
    body = `<div class="row">${MOB_AREAS.map((p) => chip(p, !q && ui.libArea === p, `data-a="libArea" data-p="${esc(p)}"`)).join('')}</div>${groupList(items, false)}`;
  } else if (ui.libTab === 'skills') {
    const list = skillList().filter((k) => !q || (k.name + ' ' + k.sport).toLowerCase().includes(q));
    const sp = uniq(list.map((k) => k.sport));
    const ro = ui.skillReorder && !q;
    const info = (k) => `<span><b>${esc(k.name)}</b><small>${k.step >= k.steps.length ? 'Complete' : 'Step ' + (k.step + 1) + ' of ' + k.steps.length + ': ' + esc(k.steps[k.step].n)}</small><span class="barwrap acc" style="display:block;margin-top:6px;max-width:220px"><i style="width:${pct(k.step, k.steps.length)}"></i></span></span>`;
    const arch = Object.entries(S.skills).filter(([, k]) => k.archived);
    body = `<div class="between" style="padding-top:10px"><span class="muted">${ro ? 'Move skills up or down within each sport.' : 'Tap a skill to practice, edit or delete it.'}</span><button type="button" class="btn ${ro ? '' : 'line '}sm" data-a="skillReorder">${ro ? 'Done' : 'Reorder'}</button></div>` +
      sp.map((s) => { const g = list.filter((k) => k.sport === s); return `<div class="grouphead"><h3>${esc(s)}</h3><span class="muted">${g.length} skills</span></div>` + g.map((k, i) => ro
        ? `<div class="item">${info(k)}<span class="row"><button type="button" class="btn line sm" data-a="skillMove" data-id="${esc(k.id)}" data-dir="-1" ${i === 0 ? 'disabled style="opacity:.35"' : ''} aria-label="Move ${esc(k.name)} up">Up</button><button type="button" class="btn line sm" data-a="skillMove" data-id="${esc(k.id)}" data-dir="1" ${i === g.length - 1 ? 'disabled style="opacity:.35"' : ''} aria-label="Move ${esc(k.name)} down">Down</button></span></div>`
        : `<button type="button" class="item" data-a="openSkill" data-id="${esc(k.id)}">${info(k)}${k.active ? '<span class="tag ink">In focus</span>' : ''}</button>`).join(''); }).join('') +
      (ro ? '' : `<button type="button" class="btn dash" style="margin-top:12px" data-a="newSkill">+ New skill</button>`) +
      (arch.length && !ro ? `<details style="margin-top:14px"><summary>Archived skills (${arch.length})</summary><div class="list">${arch.map(([id, k]) => `<div class="item"><span><b>${esc(k.name)}</b><small>${esc(k.sport)} · ${(k.history || []).length} practices kept</small></span><span class="row"><button type="button" class="btn line sm" data-a="restoreSkill" data-id="${esc(id)}">Restore</button></span></div>`).join('')}</div></details>` : '');
  } else {
    body = `<div class="list">${typeList().map((t) => `<button type="button" class="item" data-a="editType" data-id="${esc(t.id)}"><span><b>${esc(t.name)}</b><small>${esc((t.styles || []).slice(0, 4).join(', '))}${(t.styles || []).length > 4 ? '…' : ''} · ${esc((t.fields || []).map((f) => f.label).join(', '))}</small></span><span class="row">${(t.counts || []).slice(0, 2).map((c) => `<span class="tag acc">${esc(c)}</span>`).join('')}</span></button>`).join('')}</div>
      <button type="button" class="btn dash" style="margin-top:12px" data-a="newType">+ New activity type</button>`;
  }
  return `<div class="between" style="align-items:flex-end"><h1>Library</h1>${ui.libTab === 'strength' || ui.libTab === 'mobility' ? '<button type="button" class="btn" data-a="newExercise">New exercise</button>' : ''}</div>
  <label class="f">Search<input id="lib-q" type="search" value="${esc(ui.q)}" placeholder="Exercise, equipment, goal or sport" data-ui="q"></label>
  <div class="seg">${tabs.map(([k, l]) => `<button type="button" class="${ui.libTab === k ? 'on' : ''}" data-a="libTab" data-k="${k}">${l}</button>`).join('')}</div>
  <div class="stack" style="gap:0">${body}</div>`;
}
function groupList(items, strength) {
  const groups = uniq(items.map((x) => x.group));
  if (!groups.length) return '<p class="muted" style="padding-top:12px">No matches.</p>';
  return groups.map((g) => `<div class="grouphead"><h3>${esc(g)}</h3><span class="muted">${strength ? 'Swap any of these' : ''}</span></div>` + items.filter((x) => x.group === g).map((x) => {
    const tag = strength ? (inTemplate(x.id) ? '<span class="tag ink">In plan</span>' : /posture/i.test(x.good) ? '<span class="tag acc">Posture</span>' : '') : (S.routine.includes(x.id) ? '<span class="tag ink">In routine</span>' : '');
    return `<button type="button" class="item" data-a="openExercise" data-id="${esc(x.id)}" style="${x.archived ? 'opacity:.55' : ''}"><span><b>${esc(x.name)}${x.archived ? ' (archived)' : ''}</b><small>${esc(x.level)} · ${esc(x.equip)}</small></span>${tag}</button>`;
  }).join('')).join('');
}

/* ================= EXERCISE EDITOR ================= */
function vExercise() {
  const isNew = !ui.exId || !S.exercises[ui.exId];
  const e = isNew ? { name: '', track: ui.libTab === 'mobility' ? 'Mobility' : 'Strength', pattern: ui.libTab === 'mobility' ? ui.libArea : (ui.libPat === 'Extras' ? 'Accessory' : ui.libPat), group: '', level: 'Beginner', equip: '', measure: ui.libTab === 'mobility' ? 't' : 'w', good: '', cue: '', sets: 3, lo: 8, hi: 12 } : S.exercises[ui.exId];
  const allPats = PATTERNS.concat(EXTRAS, MOB_AREAS);
  const groups = uniq(exList().filter((x) => x.pattern === e.pattern).map((x) => x.group));
  const logs = isNew ? [] : exLogs(ui.exId).slice(-8).reverse();
  const tpls = Object.entries(S.templates);
  return `${backBtn('Back to library', 'backLib')}
  <h1>${isNew ? 'New exercise' : esc(e.name)}</h1>
  <section class="stack">
    <label class="f">Name<input id="ex-name" value="${esc(e.name)}" data-f></label>
    <div class="g2"><label class="f">Pattern or area<select id="ex-pattern" data-f>${allPats.map((p) => `<option${p === e.pattern ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select></label>
      <label class="f">Swap group<input id="ex-group" list="ex-groups" value="${esc(e.group)}" placeholder="Exercises that replace each other" data-f><datalist id="ex-groups">${groups.map((g) => `<option value="${esc(g)}">`).join('')}</datalist></label></div>
    <div class="g2"><label class="f">Level<select id="ex-level" data-f>${['Beginner', 'Intermediate', 'Advanced'].map((l) => `<option${l === e.level ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="f">Equipment<input id="ex-equip" value="${esc(e.equip)}" data-f></label></div>
    <label class="f">How you measure it<select id="ex-measure" data-f>${Object.entries(MEASURES).map(([k, v]) => `<option value="${k}"${k === e.measure ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
    <div class="g3"><label class="f">Sets<input id="ex-sets" type="number" inputmode="numeric" value="${esc(e.sets)}" data-f></label><label class="f">Target low<input id="ex-lo" type="number" inputmode="numeric" value="${esc(e.lo)}" data-f></label><label class="f">Target high<input id="ex-hi" type="number" inputmode="numeric" value="${esc(e.hi)}" data-f></label></div>
    <label class="f">Also good for<input id="ex-good" value="${esc(e.good)}" placeholder="e.g. Posture, grip" data-f></label>
    <label class="f">Form cue<input id="ex-cue" value="${esc(e.cue)}" data-f></label>
    ${tpls.length && e.track !== 'Mobility' ? `<div class="stack" style="gap:6px"><span class="label">In your templates</span><div class="row">${tpls.map(([id, t]) => chip(t.name, !isNew && t.items.includes(ui.exId), `data-a="tplToggle" data-id="${esc(id)}"${isNew ? ' disabled' : ''}`)).join('')}</div></div>` : ''}
    <button type="button" class="btn wide" data-a="saveExercise">Save exercise</button>
    ${!isNew ? `<button type="button" class="btn ghost" data-a="archiveExercise">${e.archived ? 'Bring back from archive' : 'Archive (hide from lists)'}</button>` : ''}
  </section>
  ${logs.length ? `<section class="stack" style="gap:0"><h2>History</h2><div class="list">${logs.map((l) => `<div class="item"><span><b>${esc(fmtSets(e, l.e.sets))}</b><small>${l.s.date ? esc(fmt(l.s.date)) : esc(l.s.block + ', week ' + l.s.week)}${l.e.note ? ' · ' + esc(l.e.note) : ''}</small></span></div>`).join('')}</div></section>` : ''}`;
}

/* ================= SKILL ================= */
function vSkill() {
  const isNew = ui.skillId === '__new';
  const k = isNew ? curSkill() : S.skills[ui.skillId];
  if (!k) return '<p class="muted">Skill not found.</p>';
  const cur = k.steps[k.step];
  const hist = (k.history || []).map((h, i) => Object.assign({ i }, h)).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.i - a.i));
  const showAll = ui.histAll; const shown = showAll ? hist : hist.slice(0, 8);
  const edit = ui.skillEdit || isNew;
  return `${backBtn('Back', 'backSkill')}
  <div class="stack" style="gap:6px"><div class="row"><span class="tag ink">${esc(k.sport || 'No sport')}</span>${k.steps.length ? `<span class="muted">Step ${Math.min(k.step + 1, k.steps.length)} of ${k.steps.length}${k.time ? ' · usually ' + esc(k.time) : ''}</span>` : ''}</div>
    <h1>${isNew ? 'New skill' : esc(k.name)}</h1>${k.steps.length ? `<div class="barwrap acc"><i style="width:${pct(k.step, k.steps.length)}"></i></div>` : ''}</div>
  ${!isNew && cur ? `<section class="card"><div class="stack" style="gap:2px"><span class="label">Now working on</span><h2 style="font:800 28px/1.05 'Barlow Condensed',sans-serif">${esc(cur.n)}</h2><span>Goal to move on: <b>${esc(cur.goal)}</b></span>${cur.cue ? `<span class="muted">${esc(cur.cue)}</span>` : ''}</div>
    <label class="f">What you did<input id="skp-text" placeholder="e.g. 3, 3, 2 at 4 s down" data-f></label>
    <div class="g2"><button type="button" class="btn" data-a="skillPractice">Save practice</button><button type="button" class="btn line" data-a="skillNext">Passed, next step</button></div>
    ${k.step > 0 ? '<button type="button" class="btn ghost sm" style="align-self:flex-start" data-a="skillBack">Go back a step</button>' : ''}</section>` : ''}
  ${!isNew && !cur && k.steps.length ? '<section class="soft"><b>Skill complete.</b><span class="muted">Add a new step below to keep progressing.</span><button type="button" class="btn ghost sm" style="align-self:flex-start" data-a="skillBack">Go back a step</button></section>' : ''}
  ${!isNew ? `<section class="stack" style="gap:0"><div class="between"><span class="label">Practice history${hist.length ? ' · ' + hist.length : ''}</span>${hist.length > 8 ? `<button type="button" class="btn ghost sm" data-a="histAll">${showAll ? 'Show less' : 'Show all'}</button>` : ''}</div>
    ${hist.length ? `<div class="list">${shown.map((h) => ui.editHist === h.i ? `<div class="soft" style="margin:8px 0;gap:8px"><div class="g2"><label class="f">Date<input id="eh-date" type="date" value="${esc(h.date)}" data-f></label><label class="f">Step<input id="eh-step" type="number" inputmode="numeric" min="1" max="${Math.max(1, k.steps.length)}" value="${esc(h.step + 1)}" data-f></label></div>
        <label class="f">What you did<input id="eh-text" value="${esc(h.text || '')}" data-f></label>
        <div class="row"><button type="button" class="btn sm" data-a="histSave" data-i="${h.i}">Save</button><button type="button" class="btn line sm" data-a="histCancel">Cancel</button><button type="button" class="btn ghost sm danger" data-a="histDel" data-i="${h.i}">${ui.armed === 'hist' + h.i ? 'Tap again to delete' : 'Delete entry'}</button></div>
        ${h.passed ? '<span class="muted">This entry moved you up a step. Deleting it keeps your current step; use Go back a step if you need to.</span>' : ''}</div>`
      : `<div class="item"><span><b>${esc(fmt(h.date, { weekday: 'short', month: 'short', day: 'numeric' }))} · Step ${h.step + 1}${h.passed ? ' · passed' : ''}</b><small>${esc(practiceLabel(h))}${h.text ? ': ' + esc(h.text) : ''}</small></span><span class="row">${h.sessionId && S.sessions[h.sessionId] ? `<button type="button" class="btn ghost sm" data-a="openSession" data-id="${esc(h.sessionId)}">Session</button>` : ''}<button type="button" class="btn ghost sm" data-a="histEdit" data-i="${h.i}">Edit</button></span></div>`).join('')}</div>`
      : '<p class="muted" style="padding-top:6px">No practice yet. Save practice above, log it during a session, or log a linked gym exercise.</p>'}</section>` : ''}
  <section class="stack">
    <div class="between"><span class="label">Your pathway${edit ? ' · editing' : ''}</span>${!isNew ? `<button type="button" class="btn ghost sm" data-a="skillEdit">${edit ? 'Done' : 'Edit'}</button>` : ''}</div>
    ${k.steps.map((s, i) => edit ? `<div class="soft" style="gap:6px"><div class="between"><b>Step ${i + 1}</b><span class="row"><button type="button" class="btn ghost sm" data-a="stepUp" data-i="${i}" aria-label="Move step up">Up</button><button type="button" class="btn ghost sm" data-a="stepDown" data-i="${i}" aria-label="Move step down">Down</button><button type="button" class="btn ghost sm danger" data-a="stepDel" data-i="${i}">Delete</button></span></div>
      <input id="st-${i}-n" value="${esc(s.n)}" placeholder="Exercise or drill" data-step="${i}:n"><div class="g2"><input id="st-${i}-g" value="${esc(s.goal)}" placeholder="Goal to move on" data-step="${i}:goal"><input id="st-${i}-c" value="${esc(s.cue || '')}" placeholder="Cue (optional)" data-step="${i}:cue"></div></div>`
      : `<div class="steprow ${i < k.step ? 'done' : i === k.step ? 'cur' : ''}"><span class="n">${i + 1}</span><span><b>${esc(s.n)}</b><small>${esc(s.goal)}</small></span><span>${i < k.step ? '✓' : ''}</span></div>`).join('')}
    ${edit ? '<button type="button" class="btn dash" data-a="stepAdd">+ Add a step</button>' : ''}
  </section>
  <section class="stack">
    <span class="label">Skill settings</span>
    <label class="f">Name<input id="sk-name" value="${esc(k.name)}" data-f></label>
    <label class="f">Sport tag<input id="sk-sport" list="sk-sports" value="${esc(k.sport)}" data-f><datalist id="sk-sports">${sports().map((s) => `<option value="${esc(s)}">`).join('')}</datalist></label>
    <div class="stack" style="gap:6px"><span class="label">Linked gym exercises (logging them counts as practice)</span><div class="row">${(k.linked || []).filter((id) => S.exercises[id]).map((id) => chip(S.exercises[id].name + '  ×', false, `data-a="unlink" data-id="${esc(id)}"`)).join('') || '<span class="muted">None</span>'}</div>
      <select id="sk-link" data-a-change="link"><option value="">Link an exercise…</option>${exList().filter((x) => !x.archived && !(k.linked || []).includes(x.id)).map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select></div>
    <button type="button" class="btn line" data-a="skillActive">${k.active ? 'In focus on home (tap to remove)' : 'Put in focus on home'}</button>
    <button type="button" class="btn wide" data-a="saveSkill">${isNew ? 'Create skill' : 'Save settings'}</button>
    ${!isNew ? `<div class="g2"><button type="button" class="btn line" data-a="archiveSkill">${ui.armed === 'arch' ? 'Tap again to archive' : 'Archive (keeps history)'}</button><button type="button" class="btn line danger" style="border-color:#b3261e" data-a="deleteSkill">${ui.armed === 'delskill' ? 'Tap again: delete forever' : 'Delete skill'}</button></div>
    <p class="muted">Archiving hides the skill but keeps its practice history, and you can restore it from the Library. Deleting removes the skill and its history for good.</p>` : ''}
  </section>`;
}

/* ================= ACTIVITY TYPE BUILDER ================= */
function builderFrom(t) {
  return t ? clone({ id: t.id, name: t.name, sport: t.sport || t.name, styleLabel: t.styleLabel || 'Style', styles: t.styles || [], fields: t.fields || [], settingLabel: t.settingLabel || 'Setting', settings: t.settings || [], counts: t.counts || [], note: t.note || '', builtIn: !!t.builtIn })
    : { id: null, name: '', sport: '', styleLabel: 'Style', styles: [], fields: [], settingLabel: 'Setting', settings: [], counts: [], note: '', builtIn: false };
}
function vBuilder() {
  const b = ui.builder || (ui.builder = builderFrom(null));
  const nm = b.name || 'Your activity';
  const hint = { number: '0', time: 'mm:ss', distance: '0.0', choice: null, rating: '1 2 3 4 5', text: 'Type here' };
  return `${backBtn('Cancel', 'cancelBuilder')}
  <h1>${b.id ? 'Edit ' + esc(b.name) : 'New activity type'}</h1>
  <section class="stack"><span class="label">1 · Name it</span><input id="b-name" value="${esc(b.name)}" placeholder="e.g. Muay Thai" data-b="name" style="font-weight:700;font-size:20px;border:1.5px solid var(--ink)">
    <label class="f">Sport tag (skills with this tag show up in these sessions)<input id="b-sport" value="${esc(b.sport)}" placeholder="Defaults to the name" data-b="sport"></label></section>
  <section class="stack"><span class="label">2 · Styles you might do (optional)</span>
    <label class="f">What to call them<input id="b-stylelabel" value="${esc(b.styleLabel)}" data-b="styleLabel"></label>
    <div class="row">${b.styles.map((s, i) => chip(s + '  ×', false, `data-a="bStyleDel" data-i="${i}"`)).join('')}</div>
    <div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px"><input id="b-newstyle" placeholder="Add a style" data-f><button type="button" class="btn line" data-a="bStyleAdd">Add</button></div></section>
  <section class="stack"><div class="stack" style="gap:2px"><span class="label">3 · What do you want to log?</span><span class="muted">Date, minutes, effort, mood and a note are always included. Add up to five of your own.</span></div>
    ${b.fields.map((f, i) => `<div class="card" style="gap:10px;padding:12px"><div style="display:grid;grid-template-columns:minmax(0,1fr) 44px;gap:8px"><input id="bf-${i}" value="${esc(f.label)}" data-bf="${i}:label" style="font-weight:700;background:var(--soft)"><button type="button" class="iconbtn" style="border-radius:10px;border-color:#dadada" data-a="bFieldDel" data-i="${i}" aria-label="Remove field">×</button></div>
      <div class="row">${Object.entries(KINDS).map(([k, l]) => chip(l, f.kind === k, `data-a="bFieldKind" data-i="${i}" data-k="${k}"`)).join('')}</div>
      ${f.kind === 'number' || f.kind === 'distance' ? `<input id="bfu-${i}" value="${esc(f.unit || '')}" placeholder="Unit (optional), e.g. rounds, mi" data-bf="${i}:unit">` : ''}
      ${f.kind === 'choice' ? `<input id="bfo-${i}" value="${esc((f.options || []).join(', '))}" placeholder="Options, separated by commas" data-bf="${i}:options">` : ''}</div>`).join('')}
    ${b.fields.length < 5 ? '<button type="button" class="btn dash" data-a="bFieldAdd">+ Add a field</button>' : ''}</section>
  <section class="stack"><span class="label">4 · A setting choice (optional)</span>
    <label class="f">What to call it<input id="b-setlabel" value="${esc(b.settingLabel)}" placeholder="e.g. Where, With whom" data-b="settingLabel"></label>
    <div class="row">${b.settings.map((s, i) => chip(s + '  ×', false, `data-a="bSetDel" data-i="${i}"`)).join('')}</div>
    <div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px"><input id="b-newset" placeholder="Add an option" data-f><button type="button" class="btn line" data-a="bSetAdd">Add</button></div></section>
  <section class="stack"><div class="stack" style="gap:2px"><span class="label">5 · What does it count toward?</span><span class="muted">This feeds your weekly tracks and stats.</span></div>
    <div class="g2">${GOALS.map(([g, w]) => `<button type="button" class="btn line" style="border-radius:12px;min-height:52px;justify-content:flex-start;text-align:left;flex-direction:column;align-items:flex-start;gap:0;${b.counts.includes(g) ? 'background:var(--acc)' : ''}" data-a="bGoal" data-g="${esc(g)}">${esc(g)}<span style="font-size:11px;font-weight:500">${esc(w)}</span></button>`).join('')}</div>
    <label class="f">Why it's good for you (optional)<input id="b-note" value="${esc(b.note)}" placeholder="e.g. Great cardio and power" data-b="note"></label></section>
  <section class="stack"><span class="label">Preview</span>
    <div class="soft" style="gap:12px"><span class="num" style="font-size:26px">${esc(nm)}</span>
      ${b.styles.length ? `<div class="row">${b.styles.map((s) => `<span class="tag" style="background:#fff;border:1px solid #cfcfcf">${esc(s)}</span>`).join('')}<span class="tag" style="background:#fff;border:1px dashed #8a8a8a">+ New style</span></div>` : ''}
      <div class="g2"><label class="f">Minutes<input disabled></label>${b.fields.map((f) => f.kind === 'choice' ? `<div class="stack" style="gap:4px"><span class="label">${esc(f.label)}</span><div class="row">${(f.options || []).map((o) => `<span class="tag" style="background:#fff">${esc(o)}</span>`).join('')}</div></div>` : `<label class="f">${esc(f.label)}${f.unit ? ' (' + esc(f.unit) + ')' : ''}<input disabled placeholder="${esc(hint[f.kind] || '')}"></label>`).join('')}</div>
      <span class="muted" style="color:#3a3a3a">Then effort, mood, a note and your skills tagged ${esc(b.sport || nm)}.</span>
      <div class="row">${b.counts.map((c) => `<span class="tag acc">${esc(c)}</span>`).join('')}</div></div></section>
  <button type="button" class="btn wide" data-a="saveType">${b.id ? 'Save changes' : 'Create'}</button>
  ${b.id ? `<button type="button" class="btn ghost danger" data-a="hideType">${ui.armed === 'hide' ? 'Tap again to ' + (b.builtIn ? 'hide' : 'delete') + ' this type' : (b.builtIn ? 'Hide this type' : 'Delete this type')}</button>` : ''}`;
}

/* ================= STATS ================= */
const RANGES = [['4w', '4 wks'], ['block', 'Block'], ['3m', '3 mo'], ['year', 'Year'], ['all', 'All']];
function rangeStart(r) { const t = today(); return r === '4w' ? addDays(t, -27) : r === 'block' ? S.settings.block.start : r === '3m' ? addDays(t, -89) : r === 'year' ? addDays(t, -364) : null; }
function inRange(s, r) { const st = rangeStart(r); if (!st) return true; return !!s.date && s.date >= st; }
function vStats() {
  const f = ui.filter;
  const filters = [['all', 'Everything'], ['gym', 'Strength'], ['mobility', 'Mobility'], ['skills', 'Skills'], ['activities', 'Activities']].concat(typeList().map((t) => [t.id, t.name]));
  const pass = (s) => f === 'all' || f === 'skills' || (f === 'activities' ? isActivity(s.kind) : s.kind === f);
  const ss = sessList().filter((s) => inRange(s, ui.range) && pass(s));
  const minutes = sum(ss.map((s) => Number(s.minutes) || 0));
  const wks = weeksInRange(ui.range); const upWeeks = wks.filter(showedUp).length;
  const cards = [];
  const show = (tags) => f === 'all' || tags.includes(f) || (tags.includes('activities') && isActivity(f));
  if (show(['all'])) cards.push(calendarCard(ss));
  if (show(['gym'])) cards.push(liftCard(), patternCard(), ratioCard());
  if (show(['activities'])) cards.push(moodCard(ss), minutesCard());
  if (isActivity(f)) cards.push(typeCard(f, ss));
  if (show(['skills'])) cards.push(skillsCard());
  if (f === 'all') cards.push(smallCards(ss));
  if (f === 'all') { const ms = milestones().filter((m) => m.date >= (rangeStart(ui.range) || '0000')).slice(0, 8); cards.push(`<section class="stack" style="gap:0"><div class="between" style="margin-bottom:4px"><h2>Milestones</h2><button type="button" class="btn ghost" data-a="history" data-k="milestones">See all</button></div>${ms.length ? milestoneList(ms) : '<p class="muted">None in this time range yet.</p>'}</section>`); }
  const story = f === 'all' ? highlights(ui.range) : [];
  const mine = Object.entries(S.insights);
  return `<div class="between" style="align-items:flex-end"><h1>Stats</h1><button type="button" class="btn" data-a="newInsight">+ Build insight</button></div>
  <button type="button" class="btn line" style="align-self:flex-start" data-a="history" data-k="all">See every session logged</button>
  <div class="seg">${RANGES.map(([k, l]) => `<button type="button" class="${ui.range === k ? 'on' : ''}" data-a="range" data-k="${k}">${l}</button>`).join('')}</div>
  <div class="row">${filters.map(([k, l]) => chip(l, f === k, `data-a="filter" data-k="${esc(k)}"`)).join('')}</div>
  ${story.length ? `<section class="stack" style="gap:8px">${story.map((x, i) => `<div class="${i === 0 ? 'dark' : 'soft'}" style="gap:4px"><span style="font:800 ${i === 0 ? 30 : 24}px/1.05 'Barlow Condensed','Arial Narrow',sans-serif">${esc(x[0])}</span><span class="muted"${i === 0 ? '' : ' style="color:#3a3a3a"'}>${esc(x[1])}</span></div>`).join('')}</section>` : ''}
  <section class="g3" style="padding:8px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)">
    <div><span class="num" style="font-size:26px">${ss.length}</span><div style="font-size:12px;font-weight:600;color:var(--sub)">Sessions</div></div>
    <div><span class="num" style="font-size:26px">${minutes >= 60 ? Math.round(minutes / 6) / 10 + 'h' : minutes + 'm'}</span><div style="font-size:12px;font-weight:600;color:var(--sub)">Logged time</div></div>
    <div><span class="num" style="font-size:26px">${wks.length ? upWeeks + '/' + wks.length : '–'}</span><div style="font-size:12px;font-weight:600;color:var(--sub)">Weeks you showed up</div></div>
  </section>
  ${cards.filter(Boolean).join('')}
  <section class="stack"><div class="between"><h2>Your insights</h2><span class="muted">Made by you</span></div>
    ${mine.map(([id, x]) => insightCard(id, x, false)).join('') || '<p class="muted">None yet.</p>'}
    <button type="button" class="btn dash" data-a="newInsight">+ Build a new insight</button></section>`;
}
function calendarCard(ss) {
  const t = today(); const start = addDays(monday(t), -35);
  const rank = { g: 4, a: 3, m: 2, r: 1 };
  const by = {}; ss.filter((s) => s.date).forEach((s) => { const c = s.kind === 'gym' ? 'g' : isActivity(s.kind) ? 'a' : s.kind === 'rest' ? 'r' : 'm'; if (!by[s.date] || rank[c] > rank[by[s.date]]) by[s.date] = c; });
  const col = { g: 'var(--ink)', a: 'var(--acc)', m: '#9a9a9a', r: '#dcdcdc' };
  const cells = Array.from({ length: 42 }, (_, i) => { const d = addDays(start, i); const c = by[d]; return `<div title="${esc(fmt(d))}" style="${c ? 'background:' + col[c] + ';border-color:' + col[c] : ''}${d > t ? ';opacity:.35' : ''}"></div>`; }).join('');
  return `<section class="stack"><h2>Every session, last 6 weeks</h2><div class="cal">${cells}</div>
    <div class="legend"><span><i class="sw" style="background:var(--ink)"></i>Strength</span><span><i class="sw" style="background:var(--acc)"></i>Activity</span><span><i class="sw" style="background:#9a9a9a"></i>Mobility or skill</span><span><i class="sw" style="background:#dcdcdc"></i>Planned rest</span><span><i class="sw"></i>Nothing logged</span></div></section>`;
}
function liftCard() {
  const counts = {}; sessList().forEach((s) => (s.entries || []).forEach((e) => { const ex = S.exercises[e.ex]; if (ex && ['w', 'd'].includes(ex.measure) && e.sets.some((x) => x.w != null)) counts[e.ex] = (counts[e.ex] || 0) + 1; }));
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0]);
  if (!top.length) return '';
  const colors = ['var(--acc)', 'var(--ink)', '#9a9a9a'];
  const series = top.map((id, i) => ({ color: colors[i], dash: i === 2, pts: exLogs(id).map((l) => [0, Math.max(...l.e.sets.map((x) => x.w).filter((x) => x != null))]).filter((p) => isFinite(p[1])) }));
  return `<section class="card"><div class="between"><h2>Main lifts since you started</h2></div>${lineChart(series)}
    <div class="legend">${top.map((id, i) => { const p = series[i].pts; return `<span><i style="width:14px;height:3px;background:${colors[i]};display:inline-block"></i>${esc(S.exercises[id].name)} ${p.length ? p[0][1] + ' → ' + p[p.length - 1][1] : ''}</span>`; }).join('')}</div></section>`;
}
function patternSets(days) {
  const st = addDays(today(), -days + 1); const c = {}; PATTERNS.forEach((p) => { c[p] = 0; });
  dated().filter((s) => s.date >= st && s.kind === 'gym').forEach((s) => s.entries.forEach((e) => { const ex = S.exercises[e.ex]; if (ex && c[ex.pattern] != null) c[ex.pattern] += e.sets.filter((x) => x.r != null).length; }));
  return c;
}
function patternCard() {
  const c = patternSets(28); const rows = PATTERNS.map((p) => [p, c[p]]);
  const minP = rows.slice().sort((a, b) => a[1] - b[1])[0];
  const zeros = rows.filter((r) => !r[1]).map((r) => r[0]);
  const title = !sum(rows.map((r) => r[1])) ? 'Pattern balance' : zeros.length > 1 ? 'Not trained lately: ' + zeros.join(', ').toLowerCase() : minP[0] + ' could use some love';
  return `<section class="stack"><div class="between"><h2>${esc(title)}</h2><span class="muted">Sets, last 4 weeks</span></div>${hbars(rows, { accentKey: sum(rows.map((r) => r[1])) ? minP[0] : null })}</section>`;
}
function ratioCard() {
  const c = patternSets(28); const r = c.Push ? Math.round(c.Pull / c.Push * 10) / 10 : null;
  const impact = dated().filter((s) => s.date >= addDays(today(), -27) && countsFor(s).includes('Impact')).length / 4;
  return `<section class="g2"><div class="card" style="gap:4px;padding:12px"><span class="label">Pull to push</span><span class="num">${r == null ? '–' : r + ' : 1'}</span><span class="muted">${r == null ? 'Log some pushing and pulling.' : r >= 1 ? 'More pulling than pushing. Good for posture.' : 'Add rows or face pulls for posture.'}</span></div>
    <div class="card" style="gap:4px;padding:12px"><span class="label">Impact days</span><span class="num">${Math.round(impact * 10) / 10} / wk</span><span class="muted">Jumps, dance and hikes for bone.</span></div></section>`;
}
function moodCard(ss) {
  const by = {}; ss.filter((s) => s.mood != null).forEach((s) => { const k = kindName(s.kind); by[k] = by[k] || [0, 0]; by[k][0]++; if (s.mood === 3) by[k][1]++; });
  const rows = Object.entries(by).map(([k, v]) => [k, Math.round(v[1] / v[0] * 100)]).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return '<section class="dark"><h2>What makes you feel best</h2><span class="muted">Rate how you feel after sessions to see this.</span></section>';
  return `<section class="dark"><div class="between"><h2>What makes you feel best</h2><span class="muted">Mood after</span></div>${hbars(rows, { accentFirst: true, fmt: (v) => v + '%' })}<span class="muted">Share of sessions you rated Great.</span></section>`;
}
function minutesCard() {
  const wk = monday(today()); const weeks = Array.from({ length: 8 }, (_, i) => addDays(wk, (i - 7) * 7));
  const data = weeks.map((w) => { const ss = weekSessions(w); return [sum(ss.filter((s) => s.kind === 'gym').map((s) => Number(s.minutes) || 45)), sum(ss.filter((s) => ['mobility', 'calisthenics'].includes(s.kind)).map((s) => Number(s.minutes) || 10)), sum(ss.filter((s) => isActivity(s.kind)).map((s) => Number(s.minutes) || 0))]; });
  const max = Math.max(1, ...data.map((d) => sum(d)));
  return `<section class="stack"><div class="between"><h2>Where your minutes go</h2><span class="muted">By week</span></div>
    <div class="stackbars">${data.map((d) => `<div title="${sum(d)} min"><i style="height:${d[2] / max * 130}px;background:#cfcfcf"></i><i style="height:${d[1] / max * 130}px;background:#5e5e5e"></i><i style="height:${d[0] / max * 130}px;background:var(--ink)"></i></div>`).join('')}</div>
    <div class="legend"><span><i class="sw" style="background:var(--ink)"></i>Strength</span><span><i class="sw" style="background:#5e5e5e"></i>Mobility and skills</span><span><i class="sw" style="background:#cfcfcf"></i>Activities</span></div>
    <span class="muted">Strength sessions without minutes count as 45, mobility as 10.</span></section>`;
}
function typeCard(id, ss) {
  const t = S.types[id]; const mine = ss.filter((s) => s.kind === id);
  const styles = {}; mine.forEach((s) => { if (s.style) styles[s.style] = (styles[s.style] || 0) + 1; });
  const rows = Object.entries(styles).sort((a, b) => b[1] - a[1]);
  const nums = (t.fields || []).filter((f) => ['number', 'distance'].includes(f.kind)).map((f) => [f.label, sum(mine.map((s) => Number(s.fields && s.fields[f.id]) || 0))]);
  return `<section class="card"><h2>${esc(t.name)}</h2>
    <div class="g3"><div><span class="num">${mine.length}</span><div class="muted">Sessions</div></div><div><span class="num">${Math.round(sum(mine.map((s) => Number(s.minutes) || 0)) / 6) / 10}h</span><div class="muted">Time</div></div>${nums[0] ? `<div><span class="num">${nums[0][1]}</span><div class="muted">${esc(nums[0][0])}</div></div>` : ''}</div>
    ${rows.length ? `<span class="label">${esc(t.styleLabel || 'Style')}</span>${hbars(rows, { accentFirst: true })}` : '<p class="muted">Pick a style when you log to see a breakdown.</p>'}</section>`;
}
function skillsCard() {
  const st = rangeStart(ui.range) || '0000';
  const rows = skillList().map((k) => [k.name, (k.history || []).filter((h) => h.passed && h.date >= st).length]).filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1]);
  const practices = sum(skillList().map((k) => (k.history || []).filter((h) => h.date >= st).length));
  return `<section class="stack"><div class="between"><h2>Skills</h2><span class="muted">${practices} practices</span></div>
    ${rows.length ? hbars(rows, { accentFirst: true, fmt: (v) => '+' + v }) : '<p class="muted">Steps you pass show up here.</p>'}
    ${skillList().filter((k) => k.active).map((k) => `<div class="hbar"><span>${esc(k.name)}</span><div class="t"><i class="acc" style="width:${pct(k.step, k.steps.length)}"></i></div><span>${Math.min(k.step + 1, k.steps.length)}/${k.steps.length}</span></div>`).join('')}</section>`;
}
function smallCards(ss) {
  const walks = ss.filter((s) => s.kind === 'hike');
  const wmin = sum(walks.map((s) => Number(s.minutes) || 0));
  const weeks = Math.max(1, uniq(ss.filter((s) => s.date).map((s) => monday(s.date))).length);
  return `<section class="g2"><div class="card" style="gap:4px;padding:12px"><span class="label">Walking</span><span class="num">${wmin ? Math.round(wmin / weeks) + ' min' : '–'}</span><span class="muted">${wmin ? 'Per week on average, across ' + walks.length + ' walks.' : 'Log walks as Walk or hike.'}</span></div>
    <div class="card" style="gap:4px;padding:12px"><span class="label">Most logged</span><span class="num" style="font-size:26px">${esc(topKind(ss) || '–')}</span><span class="muted">In this time range.</span></div></section>`;
}
function topKind(ss) { const c = {}; ss.forEach((s) => { const k = kindName(s.kind); c[k] = (c[k] || 0) + 1; }); return (Object.entries(c).sort((a, b) => b[1] - a[1])[0] || [])[0]; }

/* ---------------- insight engine ---------------- */
function measureOptions() {
  const base = [['sessions', 'Sessions'], ['minutes', 'Minutes'], ['mood', 'Mood after'], ['effort', 'Effort'], ['weight', 'Weight lifted'], ['reps', 'Reps or time'], ['skillsteps', 'Skill steps']];
  typeList().forEach((t) => (t.fields || []).filter((f) => ['number', 'distance', 'rating'].includes(f.kind)).forEach((f) => base.push(['field:' + t.id + ':' + f.id, t.name + ': ' + f.label])));
  return base;
}
function forOptions(m) {
  if (m === 'weight' || m === 'reps') {
    const used = uniq(sessList().flatMap((s) => (s.entries || []).map((e) => e.ex))).filter((id) => S.exercises[id]);
    return [['gym', 'All lifts']].concat(PATTERNS.map((p) => ['pat:' + p, p])).concat(used.map((id) => ['ex:' + id, S.exercises[id].name]));
  }
  if (m === 'skillsteps') return [['all', 'All skills']].concat(skillList().map((k) => ['skill:' + k.id, k.name]));
  if (m.startsWith('field:')) return [['all', 'Everything']];
  return [['all', 'Everything'], ['activities', 'All activities'], ['gym', 'Strength'], ['calisthenics', 'Calisthenics'], ['mobility', 'Mobility']].concat(typeList().map((t) => ['type:' + t.id, t.name]));
}
const SPLITS = [['time', 'Over time'], ['type', 'Activity type'], ['style', 'Style'], ['setting', 'Setting'], ['pattern', 'Pattern'], ['exercise', 'Exercise'], ['dow', 'Day of week']];
const VIEWS = [['line', 'Line'], ['bars', 'Bars'], ['number', 'Big number'], ['calendar', 'Calendar']];
const INS_RANGES = [['4w', '4 weeks'], ['block', 'Block'], ['3m', '3 months'], ['year', 'Year'], ['all', 'All time']];
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
function insightRecords(x) {
  const recs = [];
  const base = (s) => ({ date: s.date, wk: s.date ? monday(s.date) : '0-' + (s.block || '') + '-' + pad(s.week || 0), wl: s.date ? fmt(monday(s.date)) : (s.block || '').replace('Block ', 'B') + ' W' + s.week, type: kindName(s.kind), style: s.style || 'No style', setting: s.setting || 'No setting', dow: s.date ? DOW[(pd(s.date).getDay() + 6) % 7] : null });
  if (x.m === 'skillsteps') {
    skillList().forEach((k) => { if (x.f.startsWith('skill:') && x.f !== 'skill:' + k.id) return; (k.history || []).forEach((h) => { if (h.passed && inRange({ date: h.date }, x.r)) recs.push({ date: h.date, wk: monday(h.date), wl: fmt(monday(h.date)), dow: DOW[(pd(h.date).getDay() + 6) % 7], type: k.sport, style: k.name, exercise: k.name, value: 1 }); }); });
    return recs;
  }
  sessList().filter((s) => inRange(s, x.r)).forEach((s) => {
    const f = x.f;
    if (x.m === 'weight' || x.m === 'reps') {
      (s.entries || []).forEach((e) => {
        const ex = S.exercises[e.ex]; if (!ex || !e.sets.length) return;
        if (f.startsWith('ex:') && f !== 'ex:' + e.ex) return; if (f.startsWith('pat:') && f !== 'pat:' + ex.pattern) return;
        const vals = e.sets.map((z) => (x.m === 'weight' ? z.w : z.r)).filter((z) => z != null); if (!vals.length) return;
        recs.push(Object.assign(base(s), { pattern: ex.pattern, exercise: ex.name, value: Math.max(...vals) }));
      });
      return;
    }
    if (f === 'activities' && !isActivity(s.kind)) return;
    if (['gym', 'calisthenics', 'mobility'].includes(f) && s.kind !== f) return;
    if (f.startsWith('type:') && s.kind !== f.slice(5)) return;
    let v = null;
    if (x.m === 'sessions') v = 1;
    else if (x.m === 'minutes') v = Number(s.minutes) || 0;
    else if (x.m === 'mood') v = s.mood == null ? null : (s.mood === 3 ? 100 : 0);
    else if (x.m === 'effort') v = s.effort == null ? null : s.effort + 1;
    else if (x.m.startsWith('field:')) { const [, tid, fid] = x.m.split(':'); if (s.kind !== tid) return; v = num(s.fields && s.fields[fid]); }
    if (v == null) return;
    const pats = uniq((s.entries || []).map((e) => S.exercises[e.ex] && S.exercises[e.ex].pattern).filter(Boolean));
    recs.push(Object.assign(base(s), { pattern: pats[0] || 'None', exercise: (s.entries || []).length ? (S.exercises[s.entries[0].ex] || {}).name : kindName(s.kind), value: v }));
  });
  return recs;
}
function aggKind(m) { return ['mood', 'effort'].includes(m) ? 'avg' : ['weight', 'reps'].includes(m) ? 'max' : 'sum'; }
function agg(vals, k) { if (!vals.length) return 0; return k === 'avg' ? Math.round(sum(vals) / vals.length * 10) / 10 : k === 'max' ? Math.max(...vals) : sum(vals); }
function fmtVal(m, v) { return m === 'mood' ? Math.round(v) + '%' : m === 'minutes' ? (v >= 120 ? Math.round(v / 6) / 10 + 'h' : v + ' min') : m === 'weight' ? v + ' lb' : String(v); }
function computeInsight(x) {
  const recs = insightRecords(x); const k = aggKind(x.m);
  const total = agg(recs.map((r) => r.value), k);
  const by = (key) => { const g = {}; recs.forEach((r) => { const kk = r[key]; if (kk == null) return; (g[kk] = g[kk] || []).push(r.value); }); return g; };
  const time = (() => { const g = {}; const lab = {}; recs.forEach((r) => { (g[r.wk] = g[r.wk] || []).push(r.value); lab[r.wk] = r.wl; }); return Object.keys(g).sort().map((w) => [lab[w], agg(g[w], k)]); })();
  const keyMap = { type: 'type', style: 'style', setting: 'setting', pattern: 'pattern', exercise: 'exercise', dow: 'dow' };
  let groups = x.g === 'time' ? time : Object.entries(by(keyMap[x.g] || 'type')).map(([n, v]) => [n, agg(v, k)]);
  if (x.g === 'dow') groups.sort((a, b) => DOW.indexOf(a[0]) - DOW.indexOf(b[0])); else if (x.g !== 'time') groups.sort((a, b) => b[1] - a[1]);
  const days = uniq(recs.map((r) => r.date).filter(Boolean));
  return { recs, total, groups, time, days };
}
function insightVisual(x, c, dark) {
  if (!c.recs.length) return `<span class="muted">No data for this yet. It fills in as you log.</span>`;
  if (x.v === 'number') return `<span class="num big" style="color:var(--acc)">${esc(fmtVal(x.m, c.total))}</span>`;
  if (x.v === 'calendar') {
    const t = today(); const start = addDays(monday(t), -35);
    return `<div class="cal">${Array.from({ length: 42 }, (_, i) => { const d = addDays(start, i); const on = c.days.includes(d); return `<div style="${on ? 'background:var(--acc);border-color:var(--acc)' : dark ? 'border-color:#3a3a3a' : ''}${d > t ? ';opacity:.35' : ''}"></div>`; }).join('')}</div>`;
  }
  if (x.v === 'line') { const pts = c.time.map((g, i) => [i, g[1]]); return lineChart([{ color: 'var(--acc)', pts }], 100) + (c.time.length ? `<span class="muted">${esc(c.time[0][0])} to ${esc(c.time[c.time.length - 1][0])}</span>` : ''); }
  return hbars(c.groups.slice(0, 8), { accentFirst: true, fmt: (v) => fmtVal(x.m, v) });
}
function insightCard(id, x, compact) {
  const c = computeInsight(x);
  return `<section class="${compact ? 'card' : 'soft'}" style="gap:8px"><div class="between"><h3>${esc(x.name)}</h3>${compact ? '' : `<span class="row"><button type="button" class="btn ghost sm" data-a="pinInsight" data-id="${esc(id)}">${x.pinned ? 'Unpin' : 'Pin'}</button><button type="button" class="btn ghost sm" data-a="editInsight" data-id="${esc(id)}">Edit</button></span>`}</div>${insightVisual(x, c, false)}</section>`;
}
function vInsight() {
  const x = ui.ins || (ui.ins = { name: '', m: 'mood', f: 'activities', g: 'type', v: 'bars', r: 'year', pinned: true });
  const ideas = [
    ['Is my squat going up?', { m: 'weight', f: 'ex:back-squat', g: 'time', v: 'line', r: 'all' }],
    ['What makes me feel best?', { m: 'mood', f: 'activities', g: 'type', v: 'bars', r: 'year' }],
    ['Which dance styles do I do most?', { m: 'sessions', f: 'type:dance', g: 'style', v: 'bars', r: 'year' }],
    ['How consistent am I?', { m: 'sessions', f: 'all', g: 'time', v: 'calendar', r: '3m' }],
    ['Which days do I train?', { m: 'sessions', f: 'all', g: 'dow', v: 'bars', r: '3m' }],
    ['How many minutes of activity?', { m: 'minutes', f: 'activities', g: 'time', v: 'line', r: '3m' }],
    ['How much do I walk?', { m: 'minutes', f: 'type:hike', g: 'time', v: 'bars', r: '3m' }]
  ];
  const mo = measureOptions(); const fo = forOptions(x.m);
  if (!fo.some((o) => o[0] === x.f)) x.f = fo[0][0];
  const label = (arr, k) => (arr.find((o) => o[0] === k) || [k, k])[1];
  const auto = label(mo, x.m) + (['all', 'gym'].includes(x.f) && x.m !== 'sessions' ? '' : ' · ' + label(fo, x.f)) + (x.g === 'time' ? ' over time' : ' by ' + label(SPLITS, x.g).toLowerCase());
  const c = computeInsight(x);
  const opts = (key, arr) => `<div class="row">${arr.map(([k, l]) => chip(l, x[key] === k, `data-a="insSet" data-k="${key}" data-v="${esc(k)}"`)).join('')}</div>`;
  return `${backBtn('Cancel', 'cancelInsight')}
  <h1>${ui.insId ? 'Edit insight' : 'Build an insight'}</h1>
  <section class="dark"><span class="label">Preview</span><h2 style="font-size:18px">${esc(x.name || auto)}</h2>${insightVisual(x, c, true)}</section>
  ${ui.insId ? '' : `<section class="stack" style="gap:8px"><span class="label">Start from an idea</span><div class="g2">${ideas.map(([n, s], i) => `<button type="button" class="btn line" style="border-radius:12px;min-height:56px;text-align:left;justify-content:flex-start;font-size:13px" data-a="insIdea" data-i="${i}">${esc(n)}</button>`).join('')}</div></section>`}
  <section class="stack" style="gap:8px"><span class="label">1 · What do you want to measure?</span>${opts('m', mo)}</section>
  <section class="stack" style="gap:8px"><span class="label">2 · For what?</span>${opts('f', fo)}</section>
  <section class="stack" style="gap:8px"><span class="label">3 · Split it by</span>${opts('g', SPLITS)}</section>
  <section class="stack" style="gap:8px"><span class="label">4 · Show it as</span>${opts('v', VIEWS)}</section>
  <section class="stack" style="gap:8px"><span class="label">5 · Time range</span>${opts('r', INS_RANGES)}</section>
  <section class="stack"><span class="label">6 · Name and place it</span><input id="ins-name" value="${esc(x.name)}" placeholder="${esc(auto)}" data-insname style="font-weight:700;border:1.5px solid var(--ink)">
    <button type="button" class="btn line" style="justify-content:space-between;border-radius:12px;${x.pinned ? 'background:var(--ink);color:#fff' : ''}" data-a="insPin">Pin to home screen<span>${x.pinned ? 'On' : 'Off'}</span></button></section>
  <button type="button" class="btn wide" data-a="saveInsight" data-auto="${esc(auto)}">Save insight</button>
  ${ui.insId ? `<button type="button" class="btn ghost danger" data-a="deleteInsight">${ui.armed === 'delins' ? 'Tap again to delete' : 'Delete insight'}</button>` : ''}`;
  // ideas handled by index
}

/* ================= SETTINGS ================= */
function vSettings() {
  const b = S.settings.block, tg = S.settings.targets;
  const kinds = ['gym', 'calisthenics', 'mobility', 'rest'].concat(typeList().map((t) => t.id));
  return `${backBtn('Back')}
  <h1>Settings</h1>
  <section class="stack"><h2>Training block</h2>
    <div class="g2"><label class="f">Name<input id="set-bname" value="${esc(b.name)}" data-f></label><label class="f">Number<input id="set-bn" type="number" inputmode="numeric" value="${esc(b.n)}" data-f></label></div>
    <div class="g2"><label class="f">Week 1 starts<input id="set-bstart" type="date" value="${esc(b.start)}" data-f></label><label class="f">Weeks<input id="set-bweeks" type="number" inputmode="numeric" value="${esc(b.weeks)}" data-f></label></div></section>
  <section class="stack"><h2>Minimum week</h2>
    <div class="g3"><label class="f">Strength sessions<input id="set-str" type="number" inputmode="numeric" value="${esc(tg.strength)}" data-f></label><label class="f">Mobility days<input id="set-mob" type="number" inputmode="numeric" value="${esc(tg.mobility)}" data-f></label><label class="f">Activity minutes a week<input id="set-act" type="number" inputmode="numeric" value="${esc(tg.activity)}" data-f></label></div>
    <button type="button" class="btn" data-a="saveSettings">Save block and targets</button></section>
  <section class="stack"><h2>Quiet mode</h2><p class="muted">Hides numbers on the home screen and shows plain words instead, for weeks when you just want to move. Stats still has everything.</p>
    <button type="button" class="btn line" style="justify-content:space-between;border-radius:12px;${S.settings.quiet ? 'background:var(--ink);color:#fff' : ''}" data-a="quiet">Quiet mode<span>${S.settings.quiet ? 'On' : 'Off'}</span></button></section>
  <section class="stack"><h2>Home shortcuts</h2><p class="muted">Tap to add or remove. They show in the order you pick them.</p>
    <div class="row">${kinds.map((k) => chip(kindName(k), S.settings.quick.includes(k), `data-a="quickToggle" data-k="${esc(k)}"`)).join('')}</div></section>
  <section class="stack"><h2>Workout templates</h2>
    ${Object.entries(S.templates).map(([id, t]) => `<div class="soft"><div class="between"><input id="tpl-${esc(id)}" value="${esc(t.name)}" data-tplname="${esc(id)}" style="font-weight:700;max-width:220px"><button type="button" class="btn ghost sm danger" data-a="tplDelete" data-id="${esc(id)}">${ui.armed === 'tpl' + id ? 'Tap again' : 'Delete'}</button></div>
      <div class="row">${t.items.filter((x) => S.exercises[x]).map((x) => chip(S.exercises[x].name + '  ×', false, `data-a="tplRemove" data-id="${esc(id)}" data-ex="${esc(x)}"`)).join('')}</div>
      <select data-a-change="tplAdd" data-id="${esc(id)}"><option value="">Add an exercise…</option>${exList().filter((x) => !x.archived && x.track !== 'Mobility' && !t.items.includes(x.id)).map((x) => `<option value="${esc(x.id)}">${esc(x.pattern)} · ${esc(x.name)}</option>`).join('')}</select></div>`).join('')}
    <button type="button" class="btn dash" data-a="tplNew">+ New template</button></section>
  <section class="stack"><h2>Backup</h2><p class="muted">Sync is not a backup: a mistaken delete syncs too. Export a copy now and then.</p>
    <div class="row"><button type="button" class="btn line" data-a="export">Export JSON</button><label class="btn line">Import JSON<input id="imp" type="file" accept="application/json" class="hide" data-a-change="import"></label></div></section>`;
}

/* ================= events ================= */
document.addEventListener('click', (ev) => {
  const t = ev.target.closest('[data-a]'); if (!t || t.tagName === 'SELECT' || (t.tagName === 'INPUT' && t.type !== 'button')) return;
  const a = t.dataset.a; const d = t.dataset;
  if (!['deleteSession', 'discardDraft', 'archiveSkill', 'deleteSkill', 'histDel', 'hideType', 'deleteInsight', 'tplDelete'].includes(a)) ui.armed = null;
  const act = ACTIONS[a]; if (act) act(t, d);
});
const mut = (fn) => { if (!ready) { toast('Loading your data first, one moment'); return; } fn(); save(); render(); };
const ACTIONS = {
  nav: (t, d) => go(d.v || 'home'),
  log: (t, d) => startLog(d.k || null, d.t),
  kind: (t, d) => { const dr = draft(); const keep = { date: dr.date, entries: dr.entries, note: dr.note, minutes: dr.minutes, effort: dr.effort, mood: dr.mood, editing: dr.editing, block: dr.block, week: dr.week, template: dr.template }; Object.assign(dr, newDraft(d.k), keep); save(); render(); },
  useTpl: (t, d) => { const dr = draft(); dr.template = d.id; dr.entries = S.templates[d.id].items.filter((id) => S.exercises[id]).map((id) => ({ ex: id, sets: blankSets(id) })); save(); render(); },
  addPat: (t, d) => { ui.addPat = ui.addPat === d.p ? null : d.p; ui.addSearch = ''; render(); },
  addEntry: (t, d) => { draft().entries.push({ ex: d.id, sets: blankSets(d.id) }); save(); render(); toast(S.exercises[d.id].name + ' added'); },
  addSet: (t, d) => { const e = draft().entries[+d.i]; const l = e.sets[e.sets.length - 1]; e.sets.push({ w: l ? l.w : null, r: null }); save(); render(); },
  dropSet: (t, d) => { draft().entries[+d.i].sets.pop(); save(); render(); },
  removeEntry: (t, d) => { draft().entries.splice(+d.i, 1); save(); render(); },
  swap: (t, d) => { const e = draft().entries[+d.i]; e.ex = d.id; e.sets = blankSets(d.id); save(); render(); },
  mobToggle: (t, d) => { const m = draft().mob; if (m[d.id]) delete m[d.id]; else m[d.id] = true; save(); render(); },
  mobAdd: () => { ui.mobAdd = !ui.mobAdd; render(); },
  routineAdd: (t, d) => mut(() => { S.routine.push(d.id); }),
  style: (t, d) => { const dr = draft(); dr.style = dr.style === d.v ? null : d.v; save(); render(); if (d.v === '__new') { const el = $('#d-newstyle'); if (el) el.focus(); } },
  setting: (t, d) => { const dr = draft(); dr.setting = dr.setting === d.v ? null : d.v; save(); render(); },
  fieldChoice: (t, d) => { const f = draft().fields; f[d.f] = f[d.f] === d.v ? null : d.v; save(); render(); },
  effort: (t, d) => { const dr = draft(); dr.effort = dr.effort === +d.i ? null : +d.i; save(); render(); },
  mood: (t, d) => { const dr = draft(); dr.mood = dr.mood === +d.i ? null : +d.i; save(); render(); },
  skillPass: (t, d) => { const l = draft().skillLogs; l[d.id] = l[d.id] || {}; l[d.id].passed = !l[d.id].passed; save(); render(); },
  discardDraft: () => {
    if (S.draft && S.draft.editing) { const id = S.draft.editing; endEdit(); save(); go('session', { sessionId: id }); return; }
    if (ui.armed !== 'discard') { ui.armed = 'discard'; render(); return; } S.draft = null; save(); go('home');
  },
  editSession: (t, d) => {
    if (!ready) { toast('Loading your data first, one moment'); return; }
    if (S.draft && !S.draft.editing && draftHasContent(S.draft)) S.parked = S.draft;
    S.draft = draftFromSession(d.id); save(); go('log');
  },
  saveSession: () => { if (!ready) { toast('Loading your data first, one moment'); return; } saveSession(); },
  newType: () => go('builder', { builder: builderFrom(null) }),
  editType: (t, d) => go('builder', { builder: builderFrom(Object.assign({ id: d.id }, S.types[d.id])) }),
  newSkill: () => go('skill', { skillId: '__new', skillEdit: true, prev: ['log', 'library'].includes(ui.view) ? ui.view : 'library', newSkill: { name: '', sport: 'Calisthenics', steps: [], linked: [], step: 0, history: [], active: true } }),
  openSkill: (t, d) => go('skill', { skillId: d.id, skillEdit: false, editHist: null, histAll: false, prev: ['log', 'home', 'library', 'history', 'session'].includes(ui.view) ? ui.view : 'library' }),
  skillReorder: () => { ui.skillReorder = !ui.skillReorder; render(); },
  skillMove: (t, d) => mut(() => {
    const k = S.skills[d.id]; const g = skillList().filter((x) => x.sport === k.sport);
    const i = g.findIndex((x) => x.id === d.id); const j = i + Number(d.dir); if (j < 0 || j >= g.length) return;
    skillList().forEach((x, n) => { S.skills[x.id].order = n; }); // make the numbers tidy first
    const a = S.skills[g[i].id], b = S.skills[g[j].id]; const o = a.order; a.order = b.order; b.order = o;
  }),
  restoreSkill: (t, d) => mut(() => { S.skills[d.id].archived = false; toast(S.skills[d.id].name + ' restored'); }),
  deleteSkill: () => { if (ui.armed !== 'delskill') { ui.armed = 'delskill'; render(); return; } const n = S.skills[ui.skillId].name; mut(() => { delete S.skills[ui.skillId]; }); go('library', { libTab: 'skills' }); toast(n + ' deleted'); },
  skillBack: () => mut(() => { const k = S.skills[ui.skillId]; k.step = Math.max(0, k.step - 1); toast('Back to step ' + (k.step + 1)); }),
  histAll: () => { ui.histAll = !ui.histAll; render(); },
  histEdit: (t, d) => { ui.editHist = +d.i; ['eh-date', 'eh-step', 'eh-text'].forEach((x) => delete ui.form[x]); render(); },
  histCancel: () => { ui.editHist = null; render(); },
  histSave: (t, d) => mut(() => {
    const k = S.skills[ui.skillId]; const h = k.history[+d.i]; const v = (id) => (($('#' + id) || {}).value || '').trim();
    h.date = v('eh-date') || h.date; h.text = v('eh-text'); const st = num(v('eh-step')); if (st) h.step = Math.max(0, Math.min(Math.max(0, k.steps.length - 1), st - 1));
    ui.editHist = null; ['eh-date', 'eh-step', 'eh-text'].forEach((x) => delete ui.form[x]); toast('Entry updated');
  }),
  histDel: (t, d) => { if (ui.armed !== 'hist' + d.i) { ui.armed = 'hist' + d.i; render(); return; } mut(() => { S.skills[ui.skillId].history.splice(+d.i, 1); ui.editHist = null; ui.armed = null; toast('Entry deleted'); }); },
  newExercise: () => go('exercise', { exId: null }),
  openExercise: (t, d) => go('exercise', { exId: d.id }),
  openSession: (t, d) => go('session', { sessionId: d.id, prevView: ['history', 'home'].includes(ui.view) ? ui.view : 'home' }),
  deleteSession: (t, d) => {
    if (ui.armed !== 'del' + d.id) { ui.armed = 'del' + d.id; render(); return; }
    mut(() => { delete S.sessions[d.id]; Object.values(S.skills).forEach((k) => { k.history = (k.history || []).filter((h) => h.sessionId !== d.id || h.passed); }); });
    go(ui.prevView || 'home'); toast('Session deleted');
  },
  history: (t, d) => go('history', { hFilter: d.k || 'all' }),
  quiet: () => mut(() => { S.settings.quiet = !S.settings.quiet; toast(S.settings.quiet ? 'Quiet mode on' : 'Numbers are back'); }),
  hFilter: (t, d) => { ui.hFilter = d.k; render(); },
  skillsLib: () => go('library', { libTab: 'skills', q: '' }),
  backSession: () => go(ui.prevView || 'home'),
  libTab: (t, d) => { ui.libTab = d.k; render(); },
  libPat: (t, d) => { ui.libPat = d.p; ui.q = ''; render(); },
  libArea: (t, d) => { ui.libArea = d.p; ui.q = ''; render(); },
  backLib: () => go('library'),
  backSkill: () => go(ui.prev === 'session' && ui.sessionId ? 'session' : ui.prev === 'history' ? 'history' : (ui.prev || 'library')),
  tplToggle: (t, d) => mut(() => { const tp = S.templates[d.id]; const i = tp.items.indexOf(ui.exId); if (i >= 0) tp.items.splice(i, 1); else tp.items.push(ui.exId); }),
  saveExercise: () => mut(() => saveExercise()),
  archiveExercise: () => mut(() => { S.exercises[ui.exId].archived = !S.exercises[ui.exId].archived; }),
  skillPractice: () => mut(() => { const k = S.skills[ui.skillId]; const txt = ($('#skp-text') || {}).value || ''; k.history.push({ date: today(), step: k.step, text: txt.trim(), passed: false, source: 'practice' }); delete ui.form['skp-text']; toast('Practice saved'); }),
  skillNext: () => mut(() => { const k = S.skills[ui.skillId]; const txt = ($('#skp-text') || {}).value || ''; k.history.push({ date: today(), step: k.step, text: txt.trim(), passed: true, source: 'practice' }); k.step = Math.min(k.steps.length, k.step + 1); delete ui.form['skp-text']; toast(k.step >= k.steps.length ? 'Skill complete!' : 'On to step ' + (k.step + 1)); }),
  skillEdit: () => { ui.skillEdit = !ui.skillEdit; render(); },
  stepAdd: () => { const k = curSkill(); k.steps.push({ n: '', goal: '', cue: '' }); if (ui.skillId !== '__new') save(); render(); },
  stepDel: (t, d) => { const k = curSkill(); k.steps.splice(+d.i, 1); if (k.step > k.steps.length) k.step = k.steps.length; if (ui.skillId !== '__new') save(); render(); },
  stepUp: (t, d) => { const k = curSkill(); const i = +d.i; if (i > 0) { [k.steps[i - 1], k.steps[i]] = [k.steps[i], k.steps[i - 1]]; if (ui.skillId !== '__new') save(); render(); } },
  stepDown: (t, d) => { const k = curSkill(); const i = +d.i; if (i < k.steps.length - 1) { [k.steps[i + 1], k.steps[i]] = [k.steps[i], k.steps[i + 1]]; if (ui.skillId !== '__new') save(); render(); } },
  unlink: (t, d) => { const k = curSkill(); k.linked = (k.linked || []).filter((x) => x !== d.id); if (ui.skillId !== '__new') save(); render(); },
  skillActive: () => { const k = curSkill(); k.active = !k.active; if (ui.skillId !== '__new') save(); render(); },
  saveSkill: () => mut(() => saveSkill()),
  archiveSkill: () => { if (ui.armed !== 'arch') { ui.armed = 'arch'; render(); return; } const n = S.skills[ui.skillId].name; mut(() => { S.skills[ui.skillId].archived = true; }); go('library', { libTab: 'skills' }); toast(n + ' archived'); },
  cancelBuilder: () => go(S.draft ? 'log' : 'library'),
  bStyleAdd: () => { const v = (($('#b-newstyle') || {}).value || '').trim(); if (v && !ui.builder.styles.includes(v)) ui.builder.styles.push(v); delete ui.form['b-newstyle']; render(); },
  bStyleDel: (t, d) => { ui.builder.styles.splice(+d.i, 1); render(); },
  bSetAdd: () => { const v = (($('#b-newset') || {}).value || '').trim(); if (v && !ui.builder.settings.includes(v)) ui.builder.settings.push(v); delete ui.form['b-newset']; render(); },
  bSetDel: (t, d) => { ui.builder.settings.splice(+d.i, 1); render(); },
  bFieldAdd: () => { if (ui.builder.fields.length < 5) ui.builder.fields.push({ id: 'f' + gid(), label: 'New field', kind: 'number' }); render(); },
  bFieldDel: (t, d) => { ui.builder.fields.splice(+d.i, 1); render(); },
  bFieldKind: (t, d) => { const f = ui.builder.fields[+d.i]; f.kind = d.k; if (d.k === 'choice' && !f.options) f.options = []; render(); },
  bGoal: (t, d) => { const c = ui.builder.counts; const i = c.indexOf(d.g); if (i >= 0) c.splice(i, 1); else c.push(d.g); render(); },
  saveType: () => mut(() => saveType()),
  hideType: () => { if (ui.armed !== 'hide') { ui.armed = 'hide'; render(); return; } mut(() => { const b = ui.builder; if (b.builtIn) S.types[b.id].hidden = true; else delete S.types[b.id]; S.settings.quick = S.settings.quick.filter((k) => k !== b.id); }); go('library'); },
  range: (t, d) => { ui.range = d.k; render(); },
  filter: (t, d) => { ui.filter = d.k; render(); },
  newInsight: () => go('insight', { insId: null, ins: null }),
  editInsight: (t, d) => go('insight', { insId: d.id, ins: clone(S.insights[d.id]) }),
  pinInsight: (t, d) => mut(() => { S.insights[d.id].pinned = !S.insights[d.id].pinned; }),
  insSet: (t, d) => { ui.ins[d.k] = d.v; render(); },
  insIdea: (t, d) => { const ideas = [{ m: 'weight', f: 'ex:back-squat', g: 'time', v: 'line', r: 'all' }, { m: 'mood', f: 'activities', g: 'type', v: 'bars', r: 'year' }, { m: 'sessions', f: 'type:dance', g: 'style', v: 'bars', r: 'year' }, { m: 'sessions', f: 'all', g: 'time', v: 'calendar', r: '3m' }, { m: 'sessions', f: 'all', g: 'dow', v: 'bars', r: '3m' }, { m: 'minutes', f: 'activities', g: 'time', v: 'line', r: '3m' }, { m: 'minutes', f: 'type:hike', g: 'time', v: 'bars', r: '3m' }];
    const names = ['Is my squat going up?', 'What makes me feel best?', 'Which dance styles do I do most?', 'How consistent am I?', 'Which days do I train?', 'How many minutes of activity?', 'How much do I walk?'];
    Object.assign(ui.ins, ideas[+d.i], { name: names[+d.i] }); delete ui.form['ins-name']; render(); },
  insPin: () => { ui.ins.pinned = !ui.ins.pinned; render(); },
  saveInsight: (t, d) => mut(() => { const x = ui.ins; if (!x.name) x.name = d.auto; S.insights[ui.insId || 'i' + gid()] = clone(x); toast('Insight saved'); ui.view = 'stats'; ui.ins = null; ui.insId = null; }),
  cancelInsight: () => go('stats'),
  deleteInsight: () => { if (ui.armed !== 'delins') { ui.armed = 'delins'; render(); return; } mut(() => { delete S.insights[ui.insId]; ui.view = 'stats'; }); },
  saveSettings: () => mut(() => { const v = (id) => ($('#' + id) || {}).value; const b = S.settings.block, tg = S.settings.targets;
    b.name = (v('set-bname') || b.name).trim(); b.n = num(v('set-bn')) || b.n; b.start = v('set-bstart') || b.start; b.weeks = num(v('set-bweeks')) || b.weeks;
    tg.strength = num(v('set-str')) || tg.strength; tg.mobility = num(v('set-mob')) || tg.mobility; tg.activity = num(v('set-act')) || tg.activity; ui.form = {}; toast('Saved'); }),
  quickToggle: (t, d) => mut(() => { const q = S.settings.quick; const i = q.indexOf(d.k); if (i >= 0) q.splice(i, 1); else q.push(d.k); }),
  tplRemove: (t, d) => mut(() => { const tp = S.templates[d.id]; tp.items = tp.items.filter((x) => x !== d.ex); }),
  tplNew: () => mut(() => { S.templates['t' + gid()] = { name: 'New template', items: [] }; }),
  tplDelete: (t, d) => { if (ui.armed !== 'tpl' + d.id) { ui.armed = 'tpl' + d.id; render(); return; } mut(() => { delete S.templates[d.id]; }); },
  export: () => { const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' }); const u = URL.createObjectURL(blob); const x = document.createElement('a'); x.href = u; x.download = 'training-log-' + today() + '.json'; document.body.appendChild(x); x.click(); x.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000); }
};
function curSkill() {
  if (ui.skillId === '__new') { const n = ui.newSkill = ui.newSkill || {}; n.name = n.name || ''; n.sport = n.sport || 'Calisthenics'; n.steps = n.steps || []; n.linked = n.linked || []; n.history = n.history || []; n.step = 0; if (n.active == null) n.active = true; return n; }
  return S.skills[ui.skillId];
}

/* inputs: keep values without re-rendering */
document.addEventListener('input', (ev) => {
  const el = ev.target; const d = el.dataset;
  if (el.id && el.type !== 'file') ui.form[el.id] = el.type === 'checkbox' ? el.checked : el.value;
  if ('set' in d) { const [i, j, k] = d.set.split(':'); const s = draft().entries[+i].sets[+j]; s[k] = num(el.value); save(); }
  else if ('d' in d && d.d) { draft()[d.d] = el.value; save(); }
  else if ('field' in d) { draft().fields[d.field] = el.value; save(); }
  else if ('skill' in d) { const l = draft().skillLogs; l[d.skill] = l[d.skill] || {}; l[d.skill].text = el.value; save(); }
  else if ('ui' in d) { ui[d.ui] = el.value; delete ui.form[el.id]; clearTimeout(ui.qt); ui.qt = setTimeout(() => { const pos = el.selectionStart; render(true); const again = document.getElementById(el.id); if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) { /* not text */ } } }, 250); }
  else if ('b' in d) { ui.builder[d.b] = el.value; }
  else if ('bf' in d) { const [i, k] = d.bf.split(':'); ui.builder.fields[+i][k] = k === 'options' ? el.value.split(',').map((x) => x.trim()).filter(Boolean) : el.value; }
  else if ('step' in d) { const [i, k] = d.step.split(':'); curSkill().steps[+i][k] = el.value; if (ui.skillId !== '__new') save(); }
  else if ('insname' in d) { ui.ins.name = el.value; }
  else if ('tplname' in d) { S.templates[d.tplname].name = el.value; save(); }
});
document.addEventListener('change', (ev) => {
  const el = ev.target; const a = el.dataset.aChange; if (!a) return;
  if (a === 'link' && el.value) { const k = curSkill(); k.linked = uniq((k.linked || []).concat(el.value)); if (ui.skillId !== '__new') save(); render(); }
  if (a === 'tplAdd' && el.value) mut(() => { S.templates[el.dataset.id].items.push(el.value); });
  if (a === 'import' && el.files && el.files[0]) { const r = new FileReader(); r.onload = () => { try { const d = valid(JSON.parse(r.result)); if (!d) throw new Error('bad'); S = normalize(d); save(); render(); toast('Imported'); } catch (e) { toast('That file is not a training log export'); } }; r.readAsText(el.files[0]); }
});
document.addEventListener('focusout', () => setTimeout(() => { if (pending && !busy()) render(); }, 0));

/* ---------------- saving things ---------------- */
function saveSession() {
  const before = new Set(milestones().map((m) => m.key));
  const celebrate = () => { const fresh = milestones().filter((m) => !before.has(m.key)); if (fresh.length) setTimeout(() => toast('Milestone: ' + fresh[0].text + (fresh.length > 1 ? ' (+' + (fresh.length - 1) + ' more)' : '')), 2300); };
  const d = draft(); const t = S.types[d.kind];
  const ed = d.editing && S.sessions[d.editing] ? S.sessions[d.editing] : null;
  const s = { kind: d.kind, date: d.date || (ed ? null : today()), minutes: num(d.minutes), effort: d.effort, mood: d.mood, note: (d.note || '').trim(), ts: ed ? ed.ts : Date.now(), template: d.template || null };
  if (ed && ed.block) { s.block = ed.block; s.week = ed.week; }
  if (!s.date && !s.block) s.date = today();
  if (d.kind === 'gym') {
    s.entries = d.entries.map((e) => Object.assign({ ex: e.ex, sets: e.sets.filter((x) => x.r != null || x.w != null) }, e.note ? { note: e.note } : {})).filter((e) => e.sets.length || e.note);
    if (!s.entries.length) { toast('Log at least one set first'); return; }
  }
  if (d.kind === 'mobility') { s.mob = Object.assign({}, d.mob); if (!Object.keys(s.mob).length && !s.minutes) { toast('Tick at least one move'); return; } }
  if (t) {
    let style = d.style;
    if (style === '__new') { style = (d.newStyle || '').trim() || null; if (style && !t.styles.includes(style)) t.styles.push(style); }
    let setting = d.setting;
    if (setting === '__new') { setting = (d.newSetting || '').trim() || null; if (setting) { t.settings = t.settings || []; if (!t.settings.includes(setting)) t.settings.push(setting); } }
    s.style = style; s.setting = setting; s.fields = {};
    (t.fields || []).forEach((f) => { const v = d.fields[f.id]; if (v != null && v !== '') s.fields[f.id] = ['number', 'distance', 'rating'].includes(f.kind) ? num(v) : v; });
  }
  if (ed) { // editing: keep the skill practice that was logged with it, and don't count it twice
    s.skillLogs = ed.skillLogs || [];
    S.sessions[d.editing] = s; endEdit(); save();
    toast('Changes saved'); celebrate();
    go('session', { sessionId: d.editing });
    return;
  }
  // skills: explicit logs, plus linked exercises in a gym session
  const src = kindName(d.kind).toLowerCase();
  const sid = gid();
  s.skillLogs = [];
  Object.entries(d.skillLogs).forEach(([id, l]) => {
    const k = S.skills[id]; if (!k || (!l.text && !l.passed)) return;
    k.history.push({ date: s.date, step: k.step, text: (l.text || '').trim(), passed: !!l.passed, source: src, sessionId: sid });
    s.skillLogs.push({ skill: id, step: k.step, text: l.text || '', passed: !!l.passed });
    if (l.passed) k.step = Math.min(k.steps.length, k.step + 1);
  });
  if (d.kind === 'gym') skillList().forEach((k) => {
    if (d.skillLogs[k.id]) return;
    const hits = s.entries.filter((e) => (k.linked || []).includes(e.ex));
    if (hits.length) k.history.push({ date: s.date, step: k.step, text: hits.map((e) => S.exercises[e.ex].name + ' ' + fmtSets(S.exercises[e.ex], e.sets)).join('; '), passed: false, source: 'gym', auto: true, sessionId: sid });
  });
  S.sessions[sid] = s; S.draft = null; save();
  toast(sessionTitle(s) + ' saved'); celebrate();
  go('home');
}
function saveExercise() {
  const v = (id) => (($('#' + id) || {}).value || '').trim();
  const name = v('ex-name'); if (!name) { toast('Give it a name'); return; }
  const pattern = v('ex-pattern'); const track = MOB_AREAS.includes(pattern) ? 'Mobility' : EXTRAS.includes(pattern) ? 'Extra' : 'Strength';
  const lo = num(v('ex-lo')) || 1; const hi = Math.max(lo, num(v('ex-hi')) || lo);
  const id = ui.exId && S.exercises[ui.exId] ? ui.exId : name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + gid().slice(-4);
  const old = S.exercises[id] || {};
  S.exercises[id] = Object.assign({}, old, { name, pattern, track, group: v('ex-group') || 'My exercises', level: v('ex-level'), equip: v('ex-equip'), measure: v('ex-measure'), sets: Math.max(1, Math.min(10, num(v('ex-sets')) || 3)), lo, hi, good: v('ex-good'), cue: v('ex-cue'), archived: !!old.archived });
  ui.exId = id; ui.form = {}; toast('Exercise saved');
  if (S.draft && S.draft.kind === 'gym' && !old.name && track !== 'Mobility') { S.draft.entries.push({ ex: id, sets: blankSets(id) }); ui.view = 'log'; }
}
function saveSkill() {
  const k = curSkill(); const v = (id) => (($('#' + id) || {}).value || '').trim();
  const name = v('sk-name'); if (!name) { toast('Give the skill a name'); return; }
  k.name = name; k.sport = v('sk-sport') || 'Other';
  k.steps = (k.steps || []).filter((s) => (s.n || '').trim());
  if (ui.skillId === '__new') {
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + gid().slice(-4);
    S.skills[id] = { order: Math.max(-1, ...Object.values(S.skills).map((x) => (x.order == null ? -1 : x.order))) + 1, name: k.name, sport: k.sport, cat: k.sport, time: '', steps: k.steps, step: 0, history: [], linked: k.linked || [], active: k.active !== false, archived: false };
    ui.skillId = id; ui.newSkill = null; ui.skillEdit = false;
  }
  ui.form = {}; toast('Skill saved');
}
function saveType() {
  const b = ui.builder; const name = (b.name || '').trim(); if (!name) { toast('Give it a name'); return; }
  const id = b.id || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + gid().slice(-4);
  const old = S.types[id] || {};
  S.types[id] = Object.assign({}, old, { name, sport: (b.sport || '').trim() || name, styleLabel: b.styleLabel || 'Style', styles: b.styles, fields: b.fields.filter((f) => (f.label || '').trim()).map((f) => Object.assign({}, f, { label: f.label.trim() })), settingLabel: b.settingLabel || 'Setting', settings: b.settings, counts: b.counts, note: (b.note || '').trim(), builtIn: !!old.builtIn, hidden: false });
  if (!b.id && !S.settings.quick.includes(id)) S.settings.quick.push(id);
  toast(name + ' saved');
  if (S.draft && !b.id) { S.draft.kind = id; S.draft.style = null; S.draft.fields = {}; ui.view = 'log'; } else { ui.view = 'library'; ui.libTab = 'activities'; }
  ui.builder = null;
}

/* ---------------- start ---------------- */
render();
if (window.CloudSync) {
  const pill = CloudSync.indicator($('#sync'));
  sync = CloudSync.create({
    storageKey: KEY,
    getState: () => S,
    setState: (next) => { const d = valid(next); if (!d) return; S = normalize(d); ready = true; render(); },
    onStatus: (st, api) => { pill(st, api); if (st.status !== 'loading') ready = true; },
    validate: valid,
    hasContent: (s) => !!(s && s.sessions && Object.keys(s.sessions).length),  // only real logs are uploaded on first sign-in
    isBusy: busy
  });
  setTimeout(() => { ready = true; }, 15000);
} else {
  $('#sync').textContent = 'Saving on this device';
}
})();
