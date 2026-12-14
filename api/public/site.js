// Shared header, footer and helpers for every page. Loaded before the page's own script.
(() => {
  const NAV = [
    ['/', 'Classifier'],
    ['/about', 'About'],
    ['/blog', 'Blog'],
    ['/contact', 'Contact'],
  ];
  const FOOTER = [
    ['/privacy', 'Privacy policy'],
    ['/terms', 'Terms of use'],
    ['/disclaimer', 'Medical disclaimer'],
    ['/admin/', 'Staff login'],
  ];

  const path = location.pathname.replace(/\.html$/, '').replace(/\/index$/, '/');
  const isActive = (href) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`));

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) if (c != null) node.append(c);
    return node;
  }

  const header = document.getElementById('site-header');
  if (header) {
    header.className = 'site-header';
    header.append(
      el('div', { class: 'inner' },
        el('a', { class: 'brand', href: '/' },
          el('img', { src: '/favicon.svg', alt: '' }),
          el('span', { class: 'brand-text' }, 'Skin ', el('span', { text: 'Classifier' }))),
        el('nav', { class: 'nav', 'aria-label': 'Main' },
          NAV.map(([href, label]) => el('a', { href, class: isActive(href) ? 'active' : '', text: label })))
      )
    );
  }
  const footer = document.getElementById('site-footer');
  if (footer) {
    footer.className = 'site-footer';
    footer.append(
      el('div', { class: 'inner' },
        el('span', { class: 'copy', text: `© ${new Date().getFullYear()} GRP-A3 · Research prototype, not a medical device` }),
        FOOTER.map(([href, label]) => el('a', { href, text: label })))
    );
  }

  // fetch JSON from our API; throws Error(message) on HTTP errors
  async function api(url, { method = 'GET', body, headers } = {}) {
    const res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // MySQL DATETIME comes back as UTC
  function formatDate(value, withTime = false) {
    if (!value) return '';
    const d = new Date(value);
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}) });
  }

  // Safe renderer for post bodies: blank line = paragraph, "## " heading, "### " sub-heading, "- " bullet list.
  // Uses textContent only, so text typed by authors can never inject HTML.
  // "a **b** c" -> ['a ', <strong>b</strong>, ' c'] (text only, never HTML)
  const inline = (line) => line.split(/\*\*(.+?)\*\*/).map((part, i) => (i % 2 ? el('strong', { text: part }) : part));

  function renderBody(container, text) {
    container.replaceChildren();
    let list = null;
    let para = [];
    const flush = () => {
      if (para.length) container.append(el('p', {}, inline(para.join(' '))));
      para = [];
    };
    for (const raw of String(text).split(/\r?\n/)) {
      const line = raw.trim();
      if (/^- /.test(line)) {
        flush();
        if (!list) container.append((list = el('ul')));
        list.append(el('li', {}, inline(line.slice(2))));
        continue;
      }
      list = null;
      if (!line) flush();
      else if (line.startsWith('### ')) { flush(); container.append(el('h3', { text: line.slice(4) })); }
      else if (line.startsWith('## ')) { flush(); container.append(el('h2', { text: line.slice(3) })); }
      else para.push(line);
    }
    flush();
  }

  function setStatus(node, msg, kind = '') {
    node.textContent = msg;
    node.className = `status ${kind}`;
  }

  window.site = { el, api, formatDate, renderBody, setStatus };
})();
