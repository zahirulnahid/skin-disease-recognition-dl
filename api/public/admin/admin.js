// Staff dashboard. The UI hides what a role can't do; the server enforces it regardless.
(async () => {
  const { el, api, formatDate, setStatus } = window.site;
  const $ = (id) => document.getElementById(id);
  let me = null;
  const can = (p) => me.permissions.includes(p);

  function show(id) {
    for (const s of ['login', 'dash', 'unavailable']) $(s).hidden = s !== id;
  }

  $('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const status = $('loginStatus');
    setStatus(status, 'Signing in…');
    try {
      await api('/api/auth/login', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) });
      me = (await api('/api/auth/me')).user;
      e.target.reset();
      setStatus(status, '');
      startDashboard();
    } catch (err) {
      setStatus(status, err.message, 'err');
    }
  });

  $('logout').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    location.reload();
  });

  // ---------------------------------------------------------------- dashboard
  const TABS = [
    { id: 'posts', label: 'Posts', allowed: () => can('posts.create') || can('posts.edit_own') || can('posts.edit_any'), load: loadPosts },
    { id: 'messages', label: 'Messages', allowed: () => can('messages.read'), load: loadMessages },
    { id: 'users', label: 'Users', allowed: () => can('users.manage'), load: loadUsers },
    { id: 'roles', label: 'Roles & permissions', allowed: () => can('users.manage'), load: loadRoles },
    { id: 'account', label: 'My account', allowed: () => true, load: () => {} },
  ];

  function startDashboard() {
    show('dash');
    $('who').textContent = `Signed in as ${me.name} (${me.email}) · role: ${me.role}`;
    $('newPost').hidden = !can('posts.create');
    const tabs = $('tabs');
    tabs.replaceChildren();
    const visible = TABS.filter((t) => t.allowed());
    for (const t of visible) {
      tabs.append(el('button', { type: 'button', 'data-tab': t.id, text: t.label, onclick: () => openTab(t) }));
    }
    const wanted = visible.find((t) => t.id === location.hash.slice(1)) || visible[0];
    openTab(wanted);
    loadStats();
  }

  function openTab(tab) {
    for (const t of TABS) $(`tab-${t.id}`).hidden = t.id !== tab.id;
    for (const b of $('tabs').children) b.classList.toggle('active', b.dataset.tab === tab.id);
    history.replaceState(null, '', `#${tab.id}`);
    tab.load();
  }

  async function loadStats() {
    const s = await api('/api/admin/stats');
    const tiles = [
      ['Published posts', s.published],
      ['Drafts', s.drafts],
      ...(s.messages !== undefined ? [['Messages', s.messages], ['Unread', s.unread]] : []),
      ...(s.users !== undefined ? [['Active users', s.users]] : []),
    ];
    $('stats').replaceChildren(...tiles.map(([label, n]) => el('div', { class: 'stat' }, el('b', { text: String(n) }), el('span', { text: label }))));
  }

  const row = (...cells) => el('tr', {}, cells.map((c) => (c instanceof Node ? c : el('td', { text: c ?? '' }))));
  const head = (...labels) => el('tr', {}, labels.map((l) => el('th', { text: l })));
  const td = (...children) => el('td', {}, children);
  const pill = (text, cls = text) => el('span', { class: `pill ${cls}`, text });
  const smallBtn = (text, onclick, cls = 'btn-ghost') => el('button', { type: 'button', class: `btn-sm ${cls}`, text, onclick });

  async function guarded(fn) {
    try {
      await fn();
    } catch (err) {
      alert(err.message);
    }
  }

  // ---------------------------------------------------------------- posts
  async function loadPosts() {
    const { posts } = await api('/api/admin/posts');
    const table = $('postsTable');
    table.replaceChildren(head('Title', 'Status', 'Author', 'Updated', ''));
    if (!posts.length) table.append(row(el('td', { colspan: 5, class: 'empty', text: 'No posts yet.' })));
    for (const p of posts) {
      const own = p.author_id === me.id;
      const canEdit = can('posts.edit_any') || (own && can('posts.edit_own'));
      const canDelete = can('posts.delete_any') || (own && can('posts.delete_own'));
      table.append(
        row(
          p.title,
          td(pill(p.status)),
          p.author,
          formatDate(p.updated_at, true),
          td(
            el('div', { class: 'actions' },
              canEdit ? el('a', { class: 'btn btn-sm btn-ghost', href: `/admin/edit?id=${p.id}`, text: 'Edit' }) : null,
              p.status === 'published' ? el('a', { class: 'btn btn-sm btn-ghost', href: `/blog/${encodeURIComponent(p.slug)}`, target: '_blank', text: 'View' }) : null,
              canDelete
                ? smallBtn('Delete', () => guarded(async () => {
                    if (!confirm(`Delete "${p.title}"? This cannot be undone.`)) return;
                    await api(`/api/admin/posts/${p.id}`, { method: 'DELETE' });
                    loadPosts();
                    loadStats();
                  }), 'btn-danger')
                : null)
          )
        )
      );
    }
  }

  // ---------------------------------------------------------------- messages
  async function loadMessages() {
    const { messages } = await api('/api/admin/messages');
    const table = $('messagesTable');
    table.replaceChildren(head('From', 'Message', 'Received', ''));
    if (!messages.length) table.append(row(el('td', { colspan: 4, class: 'empty', text: 'No messages.' })));
    for (const m of messages) {
      table.append(
        row(
          td(el('strong', { text: m.name }), el('br'), el('a', { href: `mailto:${m.email}`, text: m.email })),
          td(
            m.is_read ? null : pill('unread'),
            el('strong', { text: ` ${m.subject || '(no subject)'}` }),
            el('p', { class: 'msg-body', text: m.message })
          ),
          formatDate(m.created_at, true),
          td(
            el('div', { class: 'actions' },
              el('a', { class: 'btn btn-sm btn-ghost', href: `mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.subject || 'your message'}`)}`, text: 'Reply' }),
              smallBtn(m.is_read ? 'Mark unread' : 'Mark read', () => guarded(async () => {
                await api(`/api/admin/messages/${m.id}`, { method: 'PATCH', body: { is_read: !m.is_read } });
                loadMessages();
                loadStats();
              })),
              can('messages.delete')
                ? smallBtn('Delete', () => guarded(async () => {
                    if (!confirm(`Delete the message from ${m.name}?`)) return;
                    await api(`/api/admin/messages/${m.id}`, { method: 'DELETE' });
                    loadMessages();
                    loadStats();
                  }), 'btn-danger')
                : null)
          )
        )
      );
    }
  }

  // ---------------------------------------------------------------- users
  let roleNames = [];
  async function loadUsers() {
    const [{ users }, { roles }] = await Promise.all([api('/api/admin/users'), api('/api/admin/roles')]);
    roleNames = roles.map((r) => r.name);
    $('newUserRole').replaceChildren(...roleNames.map((r) => el('option', { value: r, text: r, selected: r === 'author' })));

    const table = $('usersTable');
    table.replaceChildren(head('Name', 'Role', 'Status', 'Last login', ''));
    for (const u of users) {
      const self = u.id === me.id;
      const roleSelect = el('select', { 'aria-label': `Role of ${u.name}`, disabled: self },
        roleNames.map((r) => el('option', { value: r, text: r, selected: r === u.role })));
      roleSelect.addEventListener('change', () => guarded(async () => {
        await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { role: roleSelect.value } }).catch((e) => { roleSelect.value = u.role; throw e; });
        loadUsers();
      }));
      table.append(
        row(
          td(el('strong', { text: u.name }), self ? ' (you)' : '', el('br'), el('span', { class: 'who', text: u.email })),
          td(roleSelect),
          td(pill(u.is_active ? 'active' : 'inactive', u.is_active ? 'active' : '')),
          u.last_login_at ? formatDate(u.last_login_at, true) : 'never',
          td(
            el('div', { class: 'actions' },
              smallBtn('Reset password', () => guarded(async () => {
                const pw = prompt(`New password for ${u.name} (8+ characters):`);
                if (!pw) return;
                await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { password: pw } });
                alert('Password changed. The user has been signed out everywhere.');
              })),
              self ? null : smallBtn(u.is_active ? 'Deactivate' : 'Activate', () => guarded(async () => {
                await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { is_active: !u.is_active } });
                loadUsers();
                loadStats();
              }), u.is_active ? 'btn-danger' : 'btn-ghost'))
          )
        )
      );
    }
  }

  $('addUser').addEventListener('submit', async (e) => {
    e.preventDefault();
    const status = $('addUserStatus');
    try {
      await api('/api/admin/users', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) });
      e.target.reset();
      setStatus(status, 'User created. Share the temporary password with them securely.', 'ok');
      loadUsers();
      loadStats();
    } catch (err) {
      setStatus(status, err.message, 'err');
    }
  });

  // ---------------------------------------------------------------- roles matrix
  async function loadRoles() {
    const { roles, permissions } = await api('/api/admin/roles');
    const table = $('rolesTable');
    table.replaceChildren(el('tr', {}, el('th', { text: 'Permission' }), roles.map((r) => el('th', { text: r.name, title: r.description }))));
    for (const p of permissions) {
      table.append(
        el('tr', {},
          el('td', {}, el('code', { text: p.code }), el('br'), el('span', { class: 'who', text: p.description })),
          roles.map((r) => r.permissions.includes(p.code)
            ? el('td', { class: 'yes', text: '✓', 'aria-label': 'allowed' })
            : el('td', { class: 'no', text: '–', 'aria-label': 'not allowed' })))
      );
    }
  }

  // ---------------------------------------------------------------- account
  $('pwForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const status = $('pwStatus');
    try {
      await api('/api/auth/password', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) });
      e.target.reset();
      setStatus(status, 'Password changed. Other sessions were signed out.', 'ok');
    } catch (err) {
      setStatus(status, err.message, 'err');
    }
  });

  // ---------------------------------------------------------------- startup
  // Runs last, so everything above (TABS etc.) is defined before the dashboard is drawn.
  let session = null;
  try {
    session = (await api('/api/auth/me')).user;
  } catch (err) {
    show(err.status === 503 ? 'unavailable' : 'login');
  }
  if (session) {
    me = session;
    startDashboard();
  }
})();
