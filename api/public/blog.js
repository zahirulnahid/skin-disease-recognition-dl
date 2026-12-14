(async () => {
  const { el, api, formatDate, setStatus } = window.site;
  const list = document.getElementById('posts');
  const status = document.getElementById('status');
  const page = Math.max(1, Number(new URLSearchParams(location.search).get('page')) || 1);

  setStatus(status, 'Loading…');
  try {
    const data = await api(`/api/posts?page=${page}`);
    setStatus(status, '');
    if (!data.posts.length) {
      list.append(el('li', { class: 'empty', text: 'No posts yet. Check back soon.' }));
      return;
    }
    for (const p of data.posts) {
      const href = `/blog/${encodeURIComponent(p.slug)}`;
      list.append(
        el('li', {},
          el('article', { class: 'card' },
            el('h2', {}, el('a', { href, text: p.title })),
            el('p', { class: 'byline', text: `${formatDate(p.published_at)} · ${p.author}` }),
            el('p', { text: p.excerpt }),
            el('a', { href, text: 'Read more →' })))
      );
    }
    const prev = document.getElementById('prev');
    const next = document.getElementById('next');
    if (page > 1) { prev.href = `/blog?page=${page - 1}`; prev.hidden = false; }
    if (page < data.pages) { next.href = `/blog?page=${page + 1}`; next.hidden = false; }
  } catch (err) {
    setStatus(status, err.status === 503 ? 'The blog is temporarily unavailable.' : err.message, 'err');
  }
})();
