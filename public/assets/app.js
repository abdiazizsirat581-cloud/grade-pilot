const app = document.querySelector('#app');
const toast = document.querySelector('#toast');
const modal = document.querySelector('#modal');
let currentUser = null;
let selectedUsers = new Set();

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function notify(message, type = 'success') {
  toast.textContent = message;
  toast.className = `fixed bottom-5 right-5 z-50 max-w-sm rounded-xl px-4 py-3 text-sm font-semibold shadow-xl ${type === 'error' ? 'bg-red-600 text-white' : 'bg-navy text-white'}`;
  toast.classList.remove('hidden');
  setTimeout(() => toast.classList.add('hidden'), 3500);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    credentials: 'same-origin'
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'The request could not be completed');
  return data;
}

function openModal(html) {
  modal.innerHTML = `<div class="card w-full max-w-lg p-6">${html}</div>`;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}
function closeModal() {
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  modal.innerHTML = '';
}
modal.addEventListener('click', (event) => { if (event.target === modal) closeModal(); });

function authPage(mode = 'login') {
  app.innerHTML = `
    <main class="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-yellow-50">
      <div class="mx-auto grid min-h-screen max-w-6xl items-center gap-10 px-5 py-10 lg:grid-cols-2">
        <section class="hidden lg:block">
          <div class="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-navy text-2xl font-black text-gold shadow-lg">GP</div>
          <h1 class="text-5xl font-black leading-tight text-navy">Know your academic progress.</h1>
          <p class="mt-5 max-w-lg text-lg leading-8 text-slate-600">Calculate grades, organise semesters and review performance with a private academic estimate.</p>
        </section>
        <section class="card mx-auto w-full max-w-md p-7">
          <div class="mb-6 flex items-center gap-3">
            <div class="flex h-11 w-11 items-center justify-center rounded-xl bg-navy font-black text-gold">GP</div>
            <div><h2 class="text-xl font-black text-navy">GradePilot</h2><p class="text-xs text-slate-500">Student Academic Performance</p></div>
          </div>
          ${mode === 'register' ? registerForm() : loginForm()}
        </section>
      </div>
    </main>`;
  bindAuthForms();
}

function loginForm() {
  return `
    <h3 class="text-2xl font-bold">Welcome back</h3>
    <p class="mt-1 text-sm text-slate-500">Sign in to continue.</p>
    <form id="login-form" class="mt-6 space-y-4">
      <label class="label">Email address<input class="input" name="email" type="email" autocomplete="email" required /></label>
      <label class="label">Password<input class="input" name="password" type="password" autocomplete="current-password" required /></label>
      <button class="btn-primary w-full" type="submit">Sign in</button>
    </form>
    <p class="mt-5 text-center text-sm text-slate-600">New here? <button class="font-bold text-navy" data-auth="register">Create an account</button></p>`;
}

function registerForm() {
  return `
    <h3 class="text-2xl font-bold">Create account</h3>
    <p class="mt-1 text-sm text-slate-500">Your account will require administrator approval.</p>
    <form id="register-form" class="mt-5 grid gap-3">
      <label class="label">Full name<input class="input" name="fullName" required /></label>
      <label class="label">Email address<input class="input" name="email" type="email" required /></label>
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="label">Student number <span class="font-normal">(optional)</span><input class="input" name="studentNumber" /></label>
        <label class="label">Programme<input class="input" name="programme" /></label>
      </div>
      <label class="label">Password<input class="input" name="password" type="password" minlength="10" required /></label>
      <label class="label">Confirm password<input class="input" name="confirmPassword" type="password" minlength="10" required /></label>
      <button class="btn-primary w-full" type="submit">Submit registration</button>
    </form>
    <p class="mt-4 text-center text-sm text-slate-600">Already registered? <button class="font-bold text-navy" data-auth="login">Sign in</button></p>`;
}

function bindAuthForms() {
  document.querySelectorAll('[data-auth]').forEach((button) => button.addEventListener('click', () => authPage(button.dataset.auth)));
  const login = document.querySelector('#login-form');
  if (login) login.addEventListener('submit', async (event) => {
    event.preventEvent?.();
    event.preventDefault();
    const form = new FormData(login);
    try {
      const data = await api('/api/auth/login', { method: 'POST', body: JSON.stringify(Object.fromEntries(form)) });
      currentUser = data.user;
      await startApp();
    } catch (error) { notify(error.message, 'error'); }
  });
  const register = document.querySelector('#register-form');
  if (register) register.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(register);
    try {
      await api('/api/auth/register', { method: 'POST', body: JSON.stringify(Object.fromEntries(form)) });
      openModal(`
        <div class="text-center">
          <div class="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-100 text-2xl">✓</div>
          <h3 class="mt-4 text-xl font-bold text-navy">Registration submitted</h3>
          <p class="mt-2 text-sm text-slate-600">Your account is pending approval. An administrator will review it before you can sign in.</p>
          <button class="btn-primary mt-5 w-full" id="pending-ok">Return to login</button>
        </div>`);
      document.querySelector('#pending-ok').addEventListener('click', () => { closeModal(); authPage('login'); });
    } catch (error) { notify(error.message, 'error'); }
  });
}

const studentLinks = [
  ['dashboard', 'Dashboard', 'grid'], ['semesters', 'My Semesters', 'calendar'], ['units', 'My Units', 'book'],
  ['results', 'Academic Results', 'chart'], ['calculator', 'Grade Calculator', 'calculator'],
  ['profile', 'Profile', 'user'], ['settings', 'Settings', 'gear']
];
const adminLinks = [
  ['admin-dashboard', 'Dashboard', 'grid'], ['admin-users', 'User Management', 'users'],
  ['admin-pending', 'Pending Approvals', 'clock'], ['admin-grading', 'Grading Configuration', 'grades'],
  ['admin-degree', 'Degree Classification', 'award'], ['admin-audit', 'Audit Logs', 'log'],
  ['profile', 'Profile', 'user'], ['settings', 'Settings', 'gear']
];

function icon(name) {
  const icons = {
    grid: '▦', calendar: '▣', book: '◆', chart: '◫', calculator: '＋', user: '●',
    gear: '⚙', users: '♟', clock: '◷', grades: 'A', award: '★', log: '≡'
  };
  return icons[name] || '•';
}

function shell(content) {
  const isAdmin = currentUser.role === 'ADMIN';
  const links = isAdmin ? adminLinks : studentLinks;
  app.innerHTML = `
    <div class="min-h-screen bg-slate-50">
      <aside id="sidebar" class="fixed inset-y-0 left-0 z-30 flex w-64 -translate-x-full flex-col bg-navy text-white transition-transform lg:translate-x-0">
        <div class="flex h-20 items-center gap-3 px-6">
          <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-gold font-black text-navy">GP</div>
          <div><div class="font-black">GradePilot</div><div class="text-xs text-blue-200">${isAdmin ? 'Administrator' : 'Student'}</div></div>
        </div>
        <nav class="flex-1 space-y-1 px-3 py-4">
          ${links.map(([route, label, iconName]) => `<a href="#${route}" class="nav-link flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold text-blue-100 hover:bg-white/10" data-route="${route}"><span class="flex h-7 w-7 items-center justify-center rounded-md bg-white/10">${icon(iconName)}</span>${label}</a>`).join('')}
        </nav>
        <button id="logout" class="m-3 rounded-lg px-3 py-3 text-left text-sm font-semibold text-red-200 hover:bg-white/10">↪ Logout</button>
      </aside>
      <div class="lg:pl-64">
        <header class="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur lg:px-8">
          <button id="menu" class="rounded-lg p-2 text-navy lg:hidden" aria-label="Open navigation">☰</button>
          <div class="hidden sm:block"><p class="text-xs font-semibold text-slate-400">Current account</p><p class="text-sm font-bold">${esc(currentUser.full_name)}</p></div>
          <div class="flex h-9 w-9 items-center justify-center rounded-full bg-navy text-sm font-bold text-white">${esc(currentUser.full_name.charAt(0).toUpper())}</div>
        </header>
        <main id="page" class="mx-auto max-w-7xl p-4 lg:p-8">${content}</main>
      </div>
    </div>`;
  document.querySelector('#menu').addEventListener('click', () => document.querySelector('#sidebar').classList.toggle('-translate-x-full'));
  document.querySelector('#logout').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => {});
    currentUser = null;
    selectedUsers.clear();
    authPage('login');
  });
  updateActiveLink();
}

function updateActiveLink() {
  const route = location.hash.slice(1) || (currentUser.role === 'ADMIN' ? 'admin-dashboard' : 'dashboard');
  document.querySelectorAll('.nav-link').forEach((link) => {
    const active = link.dataset.route === route;
    link.className = `nav-link flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold ${active ? 'bg-white text-navy' : 'text-blue-100 hover:bg-white/10'}`;
  });
  document.querySelector('#sidebar')?.classList.add('-translate-x-full');
}

function pageHeader(title, subtitle, action = '') {
  return `<div class="mb-6 flex flex-wrap items-end justify-between gap-3"><div><h1 class="text-2xl font-black text-navy">${esc(title)}</h1>${subtitle ? `<p class="mt-1 text-sm text-slate-500">${esc(subtitle)}</p>` : ''}</div>${action}</div>`;
}

async function studentDashboard() {
  shell('<div class="py-20 text-center text-slate-500">Loading dashboard…</div>');
  try {
    const data = await api('/api/student/dashboard');
    const cards = [
      ['Semesters', data.semesters, 'bg-blue-50 text-blue-700'],
      ['Units', data.units, 'bg-violet-50 text-violet-700'],
      ['A grades', data.grades.A, 'bg-emerald-50 text-emerald-700'],
      ['F grades', data.grades.F, 'bg-red-50 text-red-700']
    ];
    document.querySelector('#page').innerHTML = `
      ${pageHeader(`Welcome, ${data.welcomeName}`, 'Here is your academic performance overview.')}
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        ${cards.map(([title, value, style]) => `<div class="card p-5"><p class="text-sm font-semibold text-slate-500">${title}</p><p class="mt-2 text-3xl font-black ${style}">${value}</p></div>`).join('')}
      </div>
      <div class="mt-6 grid gap-6 lg:grid-cols-3">
        <section class="card p-5 lg:col-span-2"><h2 class="font-bold text-navy">Grade distribution</h2><canvas id="gradeChart" class="mt-5 max-h-72"></canvas></section>
        <section class="card p-5"><h2 class="font-bold text-navy">Recent academic activity</h2>
          ${data.recent.length ? `<div class="mt-4 space-y-3">${data.recent.map((row) => `<div class="flex items-center justify-between rounded-lg bg-slate-50 p-3"><div><p class="text-sm font-bold">${esc(row.unit_code)}</p><p class="text-xs text-slate-500">${esc(row.unit_name)}</p></div>${gradeBadge(row.grade)}</div>`).join('')}</div>` : '<div class="mt-5 rounded-lg border border-dashed p-5 text-center text-sm text-slate-500">No assessment activity yet.</div>'}
        </section>
      </div>
      <p class="mt-6 text-xs text-slate-400">Grades are estimates based on configured GradePilot rules, not official university results.</p>`;
    renderGradeChart(data.grades);
  } catch (error) {
    if (error.message === 'Not authenticated') authPage('login'); else notify(error.message, 'error');
  }
}

function renderGradeChart(grades) {
  if (!window.Chart) return;
  new Chart(document.querySelector('#gradeChart'), {
    type: 'bar',
    data: { labels: ['A','B','C','D','F'], datasets: [{ data: [grades.A,grades.B,grades.C,grades.D,grades.F], backgroundColor: ['#16a34a','#2563eb','#eab308','#f97316','#dc2626'], borderRadius: 8 }] },
    options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
  });
}

function gradeBadge(grade) {
  const styles = { A:'bg-emerald-100 text-emerald-700',B:'bg-blue-100 text-blue-700',C:'bg-yellow-100 text-yellow-700',D:'bg-orange-100 text-orange-700',F:'bg-red-100 text-red-700' };
  return `<span class="badge ${styles[grade] || 'bg-slate-100 text-slate-700'}">${esc(grade || '—')}</span>`;
}

async function semestersPage() {
  shell('<div class="py-20 text-center text-slate-500">Loading semesters…</div>');
  try {
    const data = await api('/api/semesters');
    document.querySelector('#page').innerHTML = `
      ${pageHeader('My Semesters', 'Create and manage your academic semesters.', '<button id="add-semester" class="btn-primary">+ Add Semester</button>')}
      ${data.semesters.length ? `<div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">${data.semesters.map((semester) => `
        <article class="card p-5">
          <div class="flex justify-between"><span class="badge bg-blue-50 text-navy">${esc(semester.academic_year)}</span><span class="text-sm text-slate-500">${semester.unit_count} units</span></div>
          <h2 class="mt-4 text-lg font-black text-navy">${esc(semester.semester_name)}</h2>
          <p class="mt-2 min-h-10 text-sm text-slate-500">${esc(semester.description || 'No description')}</p>
          <div class="mt-5 flex gap-2">
            <a class="btn-secondary flex-1" href="#units">View units</a>
            <button class="btn-secondary edit-semester" data-id="${esc(semester.id)}">Edit</button>
            <button class="btn-secondary text-red-600 delete-semester" data-id="${esc(semester.id)}">Delete</button>
          </div>
        </article>`).join('')}</div>` : `<div class="card py-16 text-center"><div class="text-4xl">▣</div><h2 class="mt-3 font-bold text-navy">You haven't created any semesters yet.</h2><p class="mt-1 text-sm text-slate-500">Add your first semester to start registering units.</p><button id="add-semester-empty" class="btn-primary mt-5">+ Add Semester</button></div>`}`;
    const add = () => openSemesterModal();
    document.querySelector('#add-semester')?.addEventListener('click', add);
    document.querySelector('#add-semester-empty')?.addEventListener('click', add);
    document.querySelectorAll('.edit-semester').forEach((button) => button.addEventListener('click', () => openSemesterModal(data.semesters.find((s) => s.id === button.dataset.id))));
    document.querySelectorAll('.delete-semester').forEach((button) => button.addEventListener('click', () => confirmDelete('semester', button.dataset.id)));
  } catch (error) { notify(error.message, 'error'); }
}

function openSemesterModal(existing = null) {
  openModal(`
    <h2 class="text-xl font-black text-navy">${existing ? 'Edit semester' : 'Add semester'}</h2>
    <form id="semester-form" class="mt-5 space-y-4">
      <label class="label">Academic year<input class="input" name="academicYear" placeholder="2026/2027" value="${esc(existing?.academic_year || '')}" required /></label>
      <label class="label">Semester name<input class="input" name="semesterName" placeholder="Semester 1" value="${esc(existing?.semester_name || '')}" required /></label>
      <label class="label">Description <span class="font-normal">(optional)</span><textarea class="input" name="description">${esc(existing?.description || '')}</textarea></label>
      <div class="flex gap-3"><button type="button" class="btn-secondary flex-1" id="cancel-modal">Cancel</button><button class="btn-primary flex-1" type="submit">${existing ? 'Save changes' : 'Add semester'}</button></div>
    </form>`);
  document.querySelector('#cancel-modal').addEventListener('click', closeModal);
  document.querySelector('#semester-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await api(existing ? `/api/semesters/${existing.id}` : '/api/semesters', { method: existing ? 'PUT' : 'POST', body: JSON.stringify(body) });
      closeModal(); notify(existing ? 'Semester updated' : 'Semester added'); semestersPage();
    } catch (error) { notify(error.message, 'error'); }
  });
}

async function unitsPage() {
  shell('<div class="py-20 text-center text-slate-500">Loading units…</div>');
  try {
    const semesterData = await api('/api/semesters');
    if (!semesterData.semesters.length) {
      document.querySelector('#page').innerHTML = `${pageHeader('My Units', 'Units are organised by semester.', '<a href="#semesters" class="btn-primary">Create a semester</a>')}<div class="card py-16 text-center"><h2 class="font-bold text-navy">No semesters available</h2><p class="mt-2 text-sm text-slate-500">Create a semester before adding units.</p></div>`;
      return;
    }
    let selectedSemester = semesterData.semesters[0].id;
    document.querySelector('#page').innerHTML = `
      ${pageHeader('My Units', 'Manage units and assessment marks.', '<button id="add-unit" class="btn-primary">+ Add Unit</button>')}
      <label class="label mb-4 max-w-xs">Semester<select id="semester-select" class="input">${semesterData.semesters.map((s) => `<option value="${esc(s.id)}">${esc(s.academic_year)} — ${esc(s.semester_name)}</option>`).join('')}</select></label>
      <div id="unit-list"></div>`;
    document.querySelector('#semester-select').addEventListener('change', (event) => { selectedSemester = event.target.value; loadUnits(selectedSemester); });
    document.querySelector('#add-unit').addEventListener('click', () => openUnitModal(selectedSemester));
    loadUnits(selectedSemester);
  } catch (error) { notify(error.message, 'error'); }
}

async function loadUnits(semesterId) {
  try {
    const data = await api(`/api/semesters/${semesterId}/units`);
    const list = document.querySelector('#unit-list');
    list.innerHTML = data.units.length ? `
      <div class="overflow-x-auto card">
        <table class="min-w-full text-sm"><thead class="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th class="px-5 py-3">Unit</th><th class="px-5 py-3">Credits</th><th class="px-5 py-3">Overall</th><th class="px-5 py-3">Grade</th><th class="px-5 py-3 text-right">Actions</th></tr></thead>
        <tbody>${data.units.map((u) => `<tr class="border-t"><td class="px-5 py-4"><p class="font-bold text-navy">${esc(u.unit_code)}</p><p class="text-slate-500">${esc(u.unit_name)}</p></td><td class="px-5 py-4">${esc(u.credit_hours)}</td><td class="px-5 py-4 font-bold">${u.overall_mark != null ? Number(u.overall_mark).toFixed(2) : '—'}</td><td class="px-5 py-4">${gradeBadge(u.grade)}</td><td class="px-5 py-4 text-right"><button class="btn-secondary assessment-unit" data-id="${esc(u.id)}">Assessment</button> <button class="btn-secondary edit-unit" data-id="${esc(u.id)}" data-code="${esc(u.unit_code)}" data-name="${esc(u.unit_name)}" data-credits="${esc(u.credit_hours)}">Edit</button> <button class="btn-secondary text-red-600 delete-unit" data-id="${esc(u.id)}">Delete</button></td></tr>`).join('')}</tbody></table>
      </div>` : '<div class="card py-16 text-center"><h2 class="font-bold text-navy">No units registered</h2><p class="mt-2 text-sm text-slate-500">Add the first unit for this semester.</p></div>';
    document.querySelectorAll('.assessment-unit').forEach((button) => button.addEventListener('click', () => openAssessmentModal(button.dataset.id)));
    document.querySelectorAll('.edit-unit').forEach((button) => button.addEventListener('click', () => openUnitModal(semesterId, { id:button.dataset.id, unit_code:button.dataset.code, unit_name:button.dataset.name, credit_hours:button.dataset.credits })));
    document.querySelectorAll('.delete-unit').forEach((button) => button.addEventListener('click', () => confirmDelete('unit', button.dataset.id)));
  } catch (error) { notify(error.message, 'error'); }
}

function openUnitModal(semesterId, existing = null) {
  openModal(`
    <h2 class="text-xl font-black text-navy">${existing ? 'Edit unit' : 'Add unit'}</h2>
    <form id="unit-form" class="mt-5 space-y-4">
      <label class="label">Unit code<input class="input" name="unitCode" value="${esc(existing?.unit_code || '')}" placeholder="BIT 402" required /></label>
      <label class="label">Unit name<input class="input" name="unitName" value="${esc(existing?.unit_name || '')}" placeholder="Database Management Systems" required /></label>
      <label class="label">Credit hours<input class="input" name="creditHours" type="number" min="0" max="20" step="0.5" value="${esc(existing?.credit_hours ?? 0)}" /></label>
      <div class="flex gap-3"><button type="button" class="btn-secondary flex-1" id="cancel-modal">Cancel</button><button class="btn-primary flex-1" type="submit">Save unit</button></div>
    </form>`);
  document.querySelector('#cancel-modal').addEventListener('click', closeModal);
  document.querySelector('#unit-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    try {
      await api(existing ? `/api/units/${existing.id}` : `/api/semesters/${semesterId}/units`, { method: existing ? 'PUT' : 'POST', body: JSON.stringify(body) });
      closeModal(); notify(existing ? 'Unit updated' : 'Unit added'); loadUnits(semesterId);
    } catch (error) { notify(error.message, 'error'); }
  });
}

async function openAssessmentModal(unitId) {
  let assessment = null;
  try { assessment = (await api(`/api/units/${unitId}/assessment`)).assessment; } catch (error) { notify(error.message, 'error'); return; }
  const mode = assessment?.cat_mode || 'MODE_A';
  openModal(`
    <h2 class="text-xl font-black text-navy">Assessment marks</h2>
    <form id="assessment-form" class="mt-5 space-y-4">
      <label class="label">CAT marking method<select class="input" name="catMode" id="cat-mode"><option value="MODE_A" ${mode === 'MODE_A' ? 'selected' : ''}>Two CATs out of 15</option><option value="MODE_B" ${mode === 'MODE_B' ? 'selected' : ''}>Two CATs out of 30</option></select></label>
      <div class="grid grid-cols-2 gap-3">
        <label class="label">CAT 1 <span id="cat1-max">${mode === 'MODE_A' ? '/ 15' : '/ 30'}</span><input class="input mark-input" name="cat1" type="number" min="0" step="0.01" value="${assessment?.cat1_mark ?? ''}" required /></label>
        <label class="label">CAT 2 <span id="cat2-max">${mode === 'MODE_A' ? '/ 15' : '/ 30'}</span><input class="input mark-input" name="cat2" type="number" min="0" step="0.01" value="${assessment?.cat2_mark ?? ''}" required /></label>
      </div>
      <label class="label">Final examination / 70<input class="input mark-input" name="examination" type="number" min="0" max="70" step="0.01" value="${assessment?.examination_mark ?? ''}" required /></label>
      <div class="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center"><div><p class="text-xs text-slate-500">CAT / 30</p><p id="calc-cat" class="font-black">—</p></div><div><p class="text-xs text-slate-500">Overall / 100</p><p id="calc-overall" class="font-black">—</p></div><div><p class="text-xs text-slate-500">Grade</p><p id="calc-grade" class="mt-1">—</p></div></div>
      <div class="flex gap-3"><button type="button" class="btn-secondary flex-1" id="reset-assessment">Reset</button><button class="btn-primary flex-1" type="submit">Save assessment</button></div>
    </form>`);
  document.querySelector('#cat-mode').addEventListener('change', (event) => {
    const max = event.target.value === 'MODE_A' ? 15 : 30;
    document.querySelector('#cat1-max').textContent = `/ ${max}`;
    document.querySelector('#cat2-max').textContent = `/ ${max}`;
    document.querySelectorAll('.mark-input').forEach((input) => { if (input.name !== 'examination') input.max = max; });
    calculateLive();
  });
  document.querySelectorAll('.mark-input').forEach((input) => input.addEventListener('input', calculateLive));
  document.querySelector('#reset-assessment').addEventListener('click', () => { document.querySelector('#assessment-form').reset(); calculateLive(); });
  document.querySelector('#assessment-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    body.cat1 = Number(body.cat1); body.cat2 = Number(body.cat2); body.examination = Number(body.examination);
    try {
      await api(`/api/units/${unitId}/assessment`, { method:'PUT', body:JSON.stringify(body) });
      closeModal(); notify('Assessment saved'); loadUnits(document.querySelector('#semester-select')?.value);
    } catch (error) { notify(error.message, 'error'); }
  });
  calculateLive();
  function calculateLive() {
    const mode = document.querySelector('#cat-mode').value;
    const cat1 = Number(document.querySelector('[name="cat1"]').value);
    const cat2 = Number(document.querySelector('[name="cat2"]').value);
    const exam = Number(document.querySelector('[name="examination"]').value);
    if (![cat1,cat2,exam].every(Number.isFinite) || cat1 < 0 || cat2 < 0 || exam < 0 || exam > 70) return;
    const max = mode === 'MODE_A' ? 15 : 30;
    if (cat1 > max || cat2 > max) return;
    const cat = mode === 'MODE_A' ? cat1 + cat2 : (cat1 + cat2) / 2;
    const overall = cat + exam;
    const grade = overall >= 70 ? 'A' : overall >= 60 ? 'B' : overall >= 50 ? 'C' : overall >= 40 ? 'D' : 'F';
    document.querySelector('#calc-cat').textContent = cat.toFixed(2);
    document.querySelector('#calc-overall').textContent = overall.toFixed(2);
    document.querySelector('#calc-grade').innerHTML = gradeBadge(grade);
  }
}

function confirmDelete(type, id) {
  openModal(`
    <h2 class="text-xl font-black text-navy">Delete ${esc(type)}?</h2>
    <p class="mt-2 text-sm text-slate-600">This action cannot be undone.</p>
    <div class="mt-5 flex gap-3"><button class="btn-secondary flex-1" id="cancel-modal">Cancel</button><button class="btn-danger flex-1" id="confirm-delete">Delete</button></div>`);
  document.querySelector('#cancel-modal').addEventListener('click', closeModal);
  document.querySelector('#confirm-delete').addEventListener('click', async () => {
    try {
      await api(type === 'semester' ? `/api/semesters/${id}` : `/api/units/${id}`, { method:'DELETE', body:'{}' });
      closeModal(); notify(`${type.charAt(0).toUpperCase()+type.slice(1)} deleted`);
      if (type === 'semester') semestersPage(); else unitsPage();
    } catch (error) { notify(error.message, 'error'); }
  });
}

async function calculatorPage() {
  shell(`
    ${pageHeader('Grade Calculator', 'Estimate an overall mark using GradePilot rules.')}
    <div class="grid gap-6 lg:grid-cols-2">
      <section class="card p-6">
        <form id="standalone-calculator" class="space-y-4">
          <label class="label">CAT marking method<select class="input" id="calc-mode"><option value="MODE_A">Two CATs out of 15</option><option value="MODE_B">Two CATs out of 30</option></select></label>
          <div class="grid grid-cols-2 gap-3"><label class="label">CAT 1<input class="input calc-mark" id="calc-cat1" type="number" min="0" step="0.01" /></label><label class="label">CAT 2<input class="input calc-mark" id="calc-cat2" type="number" min="0" step="0.01" /></label></div>
          <label class="label">Final examination / 70<input class="input calc-mark" id="calc-exam" type="number" min="0" max="70" step="0.01" /></label>
          <button class="btn-primary w-full" type="submit">Calculate grade</button>
        </form>
      </section>
      <section class="card flex min-h-64 items-center justify-center p-6 text-center" id="calculator-result"><p class="text-slate-500">Enter marks to calculate an estimate.</p></section>
    </div>
    <p class="mt-5 text-xs text-slate-400">This calculator uses configurable GradePilot grade boundaries and does not produce official university results.</p>`);
  const form = document.querySelector('#standalone-calculator');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const mode = document.querySelector('#calc-mode').value;
    const c1 = Number(document.querySelector('#calc-cat1').value), c2 = Number(document.querySelector('#calc-cat2').value), exam = Number(document.querySelector('#calc-exam').value);
    const max = mode === 'MODE_A' ? 15 : 30;
    if ([c1,c2,exam].some((n) => !Number.isFinite(n) || n < 0) || c1 > max || c2 > max || exam > 70) { notify('Enter valid marks', 'error'); return; }
    const cat = mode === 'MODE_A' ? c1 + c2 : (c1 + c2) / 2;
    const overall = cat + exam;
    const grade = overall >= 70 ? 'A' : overall >= 60 ? 'B' : overall >= 50 ? 'C' : overall >= 40 ? 'D' : 'F';
    document.querySelector('#calculator-result').innerHTML = `<div><p class="text-sm text-slate-500">Estimated result</p><p class="mt-2 text-4xl font-black text-navy">${overall.toFixed(2)} / 100</p><div class="mt-3">${gradeBadge(grade)}</div><p class="mt-3 text-sm text-slate-500">Combined CAT: ${cat.toFixed(2)} / 30</p></div>`;
  });
  document.querySelector('#calc-mode').addEventListener('change', (event) => {
    const max = event.target.value === 'MODE_A' ? 15 : 30;
    document.querySelector('#calc-cat1').max = max; document.querySelector('#calc-cat2').max = max;
  });
}

async function resultsPage() {
  shell('<div class="py-20 text-center text-slate-500">Loading academic statements…</div>');
  try {
    const semesterData = await api('/api/semesters');
    if (!semesterData.semesters.length) {
      document.querySelector('#page').innerHTML = `${pageHeader('Academic Results', 'Semester statements and estimates.', '<a href="#semesters" class="btn-primary">Create a semester</a>')}<div class="card py-16 text-center"><h2 class="font-bold text-navy">No academic statement available</h2><p class="mt-2 text-sm text-slate-500">Create a semester and add assessment marks first.</p></div>`;
      return;
    }
    document.querySelector('#page').innerHTML = `
      ${pageHeader('Academic Results', 'Review and print a semester academic statement.', '<button id="print-statement" class="btn-primary">Print / PDF</button>')}
      <label class="label mb-4 max-w-xs">Semester<select id="result-semester" class="input">${semesterData.semesters.map((s) => `<option value="${esc(s.id)}">${esc(s.academic_year)} — ${esc(s.semester_name)}</option>`).join('')}</select></label>
      <div id="statement"></div>`;
    async function loadStatement() {
      const id = document.querySelector('#result-semester').value;
      const data = await api(`/api/semesters/${id}/results`);
      document.querySelector('#statement').innerHTML = `
        <article id="printable" class="card overflow-hidden">
          <div class="bg-navy p-6 text-white"><div class="flex justify-between"><div><h2 class="text-2xl font-black">GRADE PILOT</h2><p class="text-sm text-blue-200">STUDENT ACADEMIC PERFORMANCE STATEMENT</p></div><div class="text-right text-xs"><p>${esc(data.semester.academic_year)}</p><p>${esc(data.semester.semester_name)}</p></div></div></div>
          <div class="grid gap-3 border-b p-6 text-sm sm:grid-cols-3"><div><p class="text-slate-400">Student name</p><p class="font-bold">${esc(data.student.fullName)}</p></div><div><p class="text-slate-400">Registration number</p><p class="font-bold">${esc(data.student.studentNumber || '—')}</p></div><div><p class="text-slate-400">Programme</p><p class="font-bold">${esc(data.student.programme || '—')}</p></div></div>
          <div class="overflow-x-auto p-6"><table class="min-w-full text-sm"><thead class="bg-slate-50"><tr><th class="px-4 py-3 text-left">Unit Code</th><th class="px-4 py-3 text-left">Unit Name</th><th class="px-4 py-3 text-right">Overall Marks</th><th class="px-4 py-3 text-right">Grade</th></tr></thead><tbody>${data.units.map((u) => `<tr class="border-t"><td class="px-4 py-3 font-bold">${esc(u.unit_code)}</td><td class="px-4 py-3">${esc(u.unit_name)}</td><td class="px-4 py-3 text-right">${u.overall_mark != null ? Number(u.overall_mark).toFixed(2) : 'Pending'}</td><td class="px-4 py-3 text-right">${gradeBadge(u.grade)}</td></tr>`).join('')}</tbody></table></div>
          <div class="grid gap-3 border-t p-6 sm:grid-cols-6">${[['Units',data.summary.total],['Completed',data.summary.completed],['Pending',data.summary.pending],['A',data.summary.grades.A],['B',data.summary.grades.B],['C',data.summary.grades.C],['D',data.summary.grades.D],['F',data.summary.grades.F]].map(([l,v]) => `<div class="rounded-lg bg-slate-50 p-3 text-center"><p class="text-xs text-slate-500">${l}</p><p class="mt-1 text-xl font-black text-navy">${v}</p></div>`).join('')}</div>
          <div class="border-t p-6"><p class="text-sm text-slate-600"><strong>Degree classification:</strong> ${esc(data.degreeClassification)}</p><p class="mt-4 rounded-lg bg-amber-50 p-3 text-center text-xs font-bold text-amber-800">PRIVATE ACADEMIC ESTIMATE — NOT AN OFFICIAL UNIVERSITY TRANSCRIPT.</p></div>
        </article>`;
    }
    document.querySelector('#result-semester').addEventListener('change', loadStatement);
    document.querySelector('#print-statement').addEventListener('click', () => window.print());
    await loadStatement();
  } catch (error) { notify(error.message, 'error'); }
}

async function profilePage() {
  shell(pageHeader('Profile', 'Review your account information.'));
  const page = document.querySelector('#page');
  page.innerHTML += `
    <div class="card max-w-2xl p-6">
      <div class="flex items-center gap-4 border-b pb-5">
        <div class="flex h-16 w-16 items-center justify-center rounded-full bg-navy text-2xl font-black text-gold">${esc(currentUser.full_name.charAt(0).toUpperCase())}</div>
        <div><h2 class="text-xl font-black text-navy">${esc(currentUser.full_name)}</h2><p class="text-sm text-slate-500">${esc(currentUser.email)}</p></div>
      </div>
      <dl class="mt-5 grid gap-4 sm:grid-cols-2">
        <div><dt class="text-xs font-bold uppercase text-slate-400">Role</dt><dd class="mt-1 font-semibold">${esc(currentUser.role)}</dd></div>
        <div><dt class="text-xs font-bold uppercase text-slate-400">Status</dt><dd class="mt-1 font-semibold">${esc(currentUser.status)}</dd></div>
        <div><dt class="text-xs font-bold uppercase text-slate-400">Registration number</dt><dd class="mt-1 font-semibold">${esc(currentUser.student_number || 'Not provided')}</dd></div>
        <div><dt class="text-xs font-bold uppercase text-slate-400">Programme</dt><dd class="mt-1 font-semibold">${esc(currentUser.programme || 'Not provided')}</dd></div>
      </dl>
    </div>`;
}

function settingsPage() {
  shell(`
    ${pageHeader('Settings', 'Manage account security.')}
    <section class="card max-w-xl p-6">
      <h2 class="font-black text-navy">Change password</h2>
      <form id="password-form" class="mt-5 space-y-4">
        <label class="label">Current password<input class="input" name="currentPassword" type="password" required /></label>
        <label class="label">New password<input class="input" name="newPassword" type="password" minlength="10" required /></label>
        <label class="label">Confirm new password<input class="input" id="confirm-new" type="password" minlength="10" required /></label>
        <button class="btn-primary" type="submit">Update password</button>
      </form>
    </section>`);
  document.querySelector('#password-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const confirm = document.querySelector('#confirm-new').value;
    if (form.get('newPassword') !== confirm) { notify('Passwords do not match', 'error'); return; }
    try {
      await api('/api/auth/change-password', { method:'POST', body:JSON.stringify({ currentPassword:form.get('currentPassword'), newPassword:form.get('newPassword') }) });
      event.currentTarget.reset(); notify('Password changed');
    } catch (error) { notify(error.message, 'error'); }
  });
}

async function adminDashboard() {
  shell('<div class="py-20 text-center text-slate-500">Loading administration…</div>');
  try {
    const data = await api('/api/admin/dashboard');
    const cards = [
      ['Total users',data.total,'bg-slate-100 text-navy'], ['Approved',data.approved,'bg-emerald-50 text-emerald-700'],
      ['Pending',data.pending,'bg-amber-50 text-amber-700'], ['Disabled',data.disabled,'bg-red-50 text-red-700'],
      ['Rejected',data.rejected,'bg-slate-100 text-slate-700'], ['Semesters',data.semesters,'bg-blue-50 text-blue-700'],
      ['Units',data.units,'bg-violet-50 text-violet-700']
    ];
    document.querySelector('#page').innerHTML = `
      ${pageHeader('Administrator Dashboard', 'Platform overview and account activity.', '<a class="btn-primary" href="#admin-users">Manage users</a>')}
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">${cards.map(([label,value,style]) => `<div class="card p-5"><p class="text-sm font-semibold text-slate-500">${label}</p><p class="mt-2 rounded-lg px-3 py-2 text-3xl font-black ${style}">${value ?? 0}</p></div>`).join('')}</div>
      <div class="mt-6 card p-6"><h2 class="font-black text-navy">Administrative activity</h2><p class="mt-2 text-sm text-slate-500">Approval, rejection, account and grading actions are recorded in the audit log.</p><a class="btn-secondary mt-4" href="#admin-audit">Review audit logs</a></div>`;
  } catch (error) { notify(error.message, 'error'); }
}

async function adminUsersPage(pendingOnly = false) {
  shell('<div class="py-20 text-center text-slate-500">Loading users…</div>');
  await loadAdminUsers(pendingOnly ? 'PENDING' : '', 1);
}

async function loadAdminUsers(status = '', page = 1, search = '') {
  try {
    const data = await api(`/api/admin/users?status=${encodeURIComponent(status)}&search=${encodeURIComponent(search)}&page=${page}&limit=20`);
    document.querySelector('#page').innerHTML = `
      ${pageHeader(status === 'PENDING' ? 'Pending Approvals' : 'User Management', 'Search, filter and manage platform accounts.', '<button class="btn-gold" id="approve-all">Approve All Pending</button>')}
      <div class="mb-4 flex flex-wrap gap-3">
        <input id="user-search" class="input mt-0 max-w-xs" placeholder="Search name, email or student number" value="${esc(search)}" />
        <select id="status-filter" class="input mt-0 w-44"><option value="">All statuses</option>${['PENDING','APPROVED','DISABLED','REJECTED'].map((s) => `<option ${status === s ? 'selected' : ''} value="${s}">${s}</option>`).join('')}</select>
        <span id="selected-count" class="self-center text-sm text-slate-500">0 selected</span>
      </div>
      <div class="overflow-x-auto card">
        <table class="min-w-full text-sm"><thead class="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th class="px-4 py-3"><input id="select-all" type="checkbox" /></th><th class="px-4 py-3">User</th><th class="px-4 py-3">Registration</th><th class="px-4 py-3">Programme</th><th class="px-4 py-3">Status</th><th class="px-4 py-3 text-right">Actions</th></tr></thead>
        <tbody>${data.users.map((u) => `<tr class="border-t"><td class="px-4 py-3">${u.role === 'ADMIN' ? '' : `<input class="user-check" type="checkbox" value="${esc(u.id)}" ${selectedUsers.has(u.id) ? 'checked' : ''} />`}</td><td class="px-4 py-3"><p class="font-bold">${esc(u.full_name)}</p><p class="text-xs text-slate-500">${esc(u.email)}</p></td><td class="px-4 py-3">${esc(u.student_number || '—')}</td><td class="px-4 py-3">${esc(u.programme || '—')}</td><td class="px-4 py-3">${statusBadge(u.status)}</td><td class="px-4 py-3 text-right">${u.role === 'ADMIN' ? '<span class="badge bg-navy text-white">ADMIN</span>' : adminActions(u)}</td></tr>`).join('')}</tbody></table>
      </div>
      <div class="mt-4 flex flex-wrap items-center justify-between gap-3"><p class="text-sm text-slate-500">${data.total} users</p><div class="flex gap-2">
        ${data.page > 1 ? '<button id="prev-page" class="btn-secondary">Previous</button>' : ''}
        ${data.page * data.limit < data.total ? '<button id="next-page" class="btn-secondary">Next</button>' : ''}
      </div></div>
      <div class="mt-4 flex flex-wrap gap-2"><button class="btn-secondary bulk-action" data-action="approve">Approve selected</button><button class="btn-secondary bulk-action" data-action="reject">Reject selected</button><button class="btn-secondary bulk-action" data-action="disable">Disable selected</button><button class="btn-secondary bulk-action" data-action="enable">Enable selected</button><button class="btn-danger bulk-action" data-action="delete">Delete selected</button></div>`;
    document.querySelector('#selected-count').textContent = `${selectedUsers.size} selected`;
    document.querySelector('#select-all').addEventListener('change', (event) => {
      document.querySelectorAll('.user-check').forEach((check) => { check.checked = event.target.checked; event.target.checked ? selectedUsers.add(check.value) : selectedUsers.delete(check.value); });
      document.querySelector('#selected-count').textContent = `${selectedUsers.size} selected`;
    });
    document.querySelectorAll('.user-check').forEach((check) => check.addEventListener('change', () => {
      check.checked ? selectedUsers.add(check.value) : selectedUsers.delete(check.value);
      document.querySelector('#selected-count').textContent = `${selectedUsers.size} selected`;
    }));
    document.querySelector('#status-filter').addEventListener('change', (event) => loadAdminUsers(event.target.value, 1, document.querySelector('#user-search').value));
    document.querySelector('#user-search').addEventListener('keydown', (event) => { if (event.key === 'Enter') loadAdminUsers(document.querySelector('#status-filter').value, 1, event.currentTarget.value); });
    document.querySelector('#approve-all').addEventListener('click', () => confirmAdminBulk('approve-all'));
    document.querySelector('#prev-page')?.addEventListener('click', () => loadAdminUsers(status, page - 1, search));
    document.querySelector('#next-page')?.addEventListener('click', () => loadAdminUsers(status, page + 1, search));
    document.querySelectorAll('.bulk-action').forEach((button) => button.addEventListener('click', () => confirmAdminBulk(button.dataset.action)));
    document.querySelectorAll('[data-user-action]').forEach((button) => button.addEventListener('click', () => {
      const action = button.dataset.userAction;
      const id = button.dataset.id;
      if (action === 'delete') confirmUserDelete(id); else runUserAction(id, action);
    }));
  } catch (error) { notify(error.message, 'error'); }
}

function statusBadge(status) {
  const style = { PENDING:'bg-amber-100 text-amber-700',APPROVED:'bg-emerald-100 text-emerald-700',DISABLED:'bg-red-100 text-red-700',REJECTED:'bg-slate-200 text-slate-700' };
  return `<span class="badge ${style[status] || 'bg-slate-100'}">${esc(status)}</span>`;
}
function adminActions(u) {
  const actions = [];
  if (u.status === 'PENDING') actions.push(['approve','Approve']);
  if (u.status === 'PENDING') actions.push(['reject','Reject']);
  if (u.status === 'APPROVED') actions.push(['disable','Disable']);
  if (u.status === 'DISABLED') actions.push(['enable','Enable']);
  actions.push(['delete','Delete']);
  return actions.map(([action,label]) => `<button class="btn-secondary mb-1 ml-1 ${action === 'delete' ? 'text-red-600' : ''}" data-user-action="${action}" data-id="${esc(u.id)}">${label}</button>`).join('');
}
async function runUserAction(id, action) {
  try {
    await api(`/api/admin/users/${id}/${action}`, { method:'POST', body:'{}' });
    notify(`User ${action} action completed`);
    loadAdminUsers(document.querySelector('#status-filter')?.value || '', 1, document.querySelector('#user-search')?.value || '');
  } catch (error) { notify(error.message, 'error'); }
}
function confirmUserDelete(id) {
  openModal(`<h2 class="text-xl font-black text-navy">Delete account?</h2><p class="mt-2 text-sm text-slate-600">This permanently deletes the user and associated records.</p><div class="mt-5 flex gap-3"><button id="cancel-modal" class="btn-secondary flex-1">Cancel</button><button id="confirm-delete" class="btn-danger flex-1">Delete account</button></div>`);
  document.querySelector('#cancel-modal').addEventListener('click', closeModal);
  document.querySelector('#confirm-delete').addEventListener('click', async () => {
    try { await api(`/api/admin/users/${id}`, { method:'DELETE', body:'{}' }); closeModal(); notify('User deleted'); loadAdminUsers(document.querySelector('#status-filter')?.value || '', 1); } catch (error) { notify(error.message, 'error'); }
  });
}
function confirmAdminBulk(action) {
  if (!['approve-all'].includes(action) && selectedUsers.size === 0) { notify('Select at least one user', 'error'); return; }
  const destructive = action === 'delete';
  openModal(`<h2 class="text-xl font-black text-navy">${destructive ? 'Delete selected accounts?' : 'Confirm bulk action?'}</h2><p class="mt-2 text-sm text-slate-600">${action === 'approve-all' ? 'Only pending student accounts will be approved.' : `${destructive ? 'Selected accounts and academic records will be permanently deleted.' : 'This action applies only to eligible selected accounts.'}`}</p><div class="mt-5 flex gap-3"><button id="cancel-modal" class="btn-secondary flex-1">Cancel</button><button id="confirm-bulk" class="${destructive ? 'btn-danger' : 'btn-primary'} flex-1">Confirm</button></div>`);
  document.querySelector('#cancel-modal').addEventListener('click', closeModal);
  document.querySelector('#confirm-bulk').addEventListener('click', async () => {
    try {
      const data = await api('/api/admin/users/bulk-action', { method:'POST', body:JSON.stringify({ action, ids:[...selectedUsers] }) });
      closeModal(); selectedUsers.clear(); notify(`${data.affected} account(s) affected`);
      loadAdminUsers(document.querySelector('#status-filter')?.value || '', 1);
    } catch (error) { notify(error.message, 'error'); }
  });
}

async function gradingPage() {
  shell('<div class="py-20 text-center text-slate-500">Loading grading configuration…</div>');
  try {
    const data = await api('/api/admin/grading-rules');
    document.querySelector('#page').innerHTML = `
      ${pageHeader('Grading Configuration', 'Configure GradePilot estimate boundaries.')}
      <section class="card max-w-3xl p-6"><form id="grading-form" class="space-y-3">
        ${data.rules.map((rule) => `<div class="grid items-center gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-[80px_1fr_1fr]"><strong class="text-navy">Grade ${esc(rule.grade)}</strong><label class="label">Minimum<input class="input grade-min" data-grade="${esc(rule.grade)}" type="number" min="0" max="100" step="0.001" value="${esc(rule.minimum)}" /></label><label class="label">Maximum<input class="input grade-max" type="number" min="0" max="100" step="0.001" value="${esc(rule.maximum)}" /></label></div>`).join('')}
        <button class="btn-primary" type="submit">Save grading rules</button>
      </form></section>`;
    document.querySelector('#grading-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const grades = [...document.querySelectorAll('.grade-min')].map((input) => {
        const row = input.closest('div');
        return { grade:input.dataset.grade, minimum:Number(input.value), maximum:Number(row.querySelector('.grade-max').value) };
      });
      try { await api('/api/admin/grading-rules', { method:'PUT', body:JSON.stringify({ rules:grades }) }); notify('Grading rules updated'); } catch (error) { notify(error.message, 'error'); }
    });
  } catch (error) { notify(error.message, 'error'); }
}

async function degreePage() {
  shell('<div class="py-20 text-center text-slate-500">Loading degree settings…</div>');
  try {
    const data = await api('/api/admin/degree-rules');
    const rules = data.rules.map((r) => ({
      classificationName:r.classification_name, minimum:r.minimum_score, maximum:r.maximum_score,
      weightingMethod:r.weighting_method, applicableProgramme:r.applicable_programme || ''
    }));
    document.querySelector('#page').innerHTML = `
      ${pageHeader('Degree Classification Settings', 'Rules are optional and must be configured by the administrator.')}
      <section class="card max-w-4xl p-6"><form id="degree-form" class="space-y-3">
        <div id="degree-rows">${rules.map((r) => degreeRow(r)).join('')}</div>
        <div class="flex flex-wrap gap-3"><button type="button" id="add-degree-rule" class="btn-secondary">+ Add rule</button><button class="btn-primary" type="submit">Save classification rules</button></div>
      </form></section>`;
    document.querySelector('#add-degree-rule').addEventListener('click', () => document.querySelector('#degree-rows').insertAdjacentHTML('beforeend', degreeRow()));
    document.querySelector('#degree-form').addEventListener('submit', async (event) => {
      event.preventEvent?.();
      event.preventDefault();
      const rules = [...document.querySelectorAll('.degree-row')].map((row) => ({
        classificationName:row.querySelector('[name="classificationName"]').value,
        minimum:Number(row.querySelector('[name="minimum"]').value),
        maximum:Number(row.querySelector('[name="maximum"]').value),
        weightingMethod:row.querySelector('[name="weightingMethod"]').value,
        applicableProgramme:row.querySelector('[name="applicableProgramme"]').value
      })).filter((r) => r.classificationName);
      try { await api('/api/admin/degree-rules', { method:'PUT', body:JSON.stringify({ rules }) }); notify('Degree classification rules updated'); } catch (error) { notify(error.message, 'error'); }
    });
  } catch (error) { notify(error.message, 'error'); }
}

function degreeRow(rule = {}) {
  return `<div class="degree-row grid gap-3 rounded-lg border border-slate-200 p-3 lg:grid-cols-5">
    <label class="label">Name<input class="input" name="classificationName" value="${esc(rule.classificationName || '')}" /></label>
    <label class="label">Minimum %<input class="input" name="minimum" type="number" min="0" max="100" step="0.01" value="${esc(rule.minimum ?? '')}" /></label>
    <label class="label">Maximum %<input class="input" name="maximum" type="number" min="0" max="100" step="0.01" value="${esc(rule.maximum ?? '')}" /></label>
    <label class="label">Weighting<select class="input" name="weightingMethod"><option value="AVERAGE" ${rule.weightingMethod === 'AVERAGE' ? 'selected' : ''}>Simple average</option><option value="CREDIT_WEIGHTED" ${rule.weightingMethod === 'CREDIT_WEIGHTED' ? 'selected' : ''}>Credit weighted</option></select></label>
    <label class="label">Programme <span class="font-normal">(optional)</span><input class="input" name="applicableProgramme" value="${esc(rule.applicableProgramme || '')}" /></label>
  </div>`;
}

async function auditPage() {
  shell('<div class="py-20 text-center text-slate-500">Loading audit logs…</div>');
  try {
    const data = await api('/api/admin/audit-logs');
    document.querySelector('#page').innerHTML = `
      ${pageHeader('Audit Logs', 'Important platform administrative activity.')}
      <div class="overflow-x-auto card"><table class="min-w-full text-sm"><thead class="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th class="px-5 py-3">Time</th><th class="px-5 py-3">Administrator</th><th class="px-5 py-3">Action</th><th class="px-5 py-3">Details</th></tr></thead><tbody>${data.logs.map((log) => `<tr class="border-t"><td class="px-5 py-4 text-slate-500">${esc(new Date(log.created_at).toLocaleString())}</td><td class="px-5 py-4 font-bold">${esc(log.admin_name || 'Administrator')}</td><td class="px-5 py-4"><span class="badge bg-blue-50 text-navy">${esc(log.action)}</span></td><td class="px-5 py-4 text-slate-600">${esc(log.details || '—')}</td></tr>`).join('')}</tbody></table></div>`;
  } catch (error) { notify(error.message, 'error'); }
}

async function startApp() {
  if (!currentUser) {
    try { currentUser = (await api('/api/auth/me')).user; } catch { authPage('login'); return; }
  }
  route();
}

function route() {
  const route = location.hash.slice(1) || (currentUser.role === 'ADMIN' ? 'admin-dashboard' : 'dashboard');
  if (location.hash !== `#${route}`) history.replaceState(null, '', `#${route}`);
  if (route === 'dashboard') studentDashboard();
  else if (route === 'semesters') semestersPage();
  else if (route === 'units') unitsPage();
  else if (route === 'calculator') calculatorPage();
  else if (route === 'results') resultsPage();
  else if (route === 'profile') profilePage();
  else if (route === 'settings') settingsPage();
  else if (route === 'admin-dashboard') adminDashboard();
  else if (route === 'admin-users') adminUsersPage(false);
  else if (route === 'admin-pending') adminUsersPage(true);
  else if (route === 'admin-grading') gradingPage();
  else if (route === 'admin-degree') degreePage();
  else if (route === 'admin-audit') auditPage();
  else if (currentUser.role === 'ADMIN') adminDashboard(); else studentDashboard();
}

window.addEventListener('hashchange', () => { if (currentUser) route(); });

startApp();
