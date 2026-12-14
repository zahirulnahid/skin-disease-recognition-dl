(async () => {
  const { api, formatDate, renderBody, setStatus } = window.site;
  const status = document.getElementById('status');
  const slug = decodeURIComponent(location.pathname.split('/').filter(Boolean).pop() || '');

  setStatus(status, 'Loading…');
  try {
    const { post } = await api(`/api/posts/${encodeURIComponent(slug)}`);
    document.title = `${post.title} · Skin Condition Classifier`;
    document.getElementById('title').textContent = post.title;
    const editedLater = post.updated_at && new Date(post.updated_at) - new Date(post.published_at) > 24 * 3600 * 1000;
    const updated = editedLater ? ` · updated ${formatDate(post.updated_at)}` : '';
    document.getElementById('byline').textContent = `${formatDate(post.published_at)} · ${post.author}${updated}`;
    renderBody(document.getElementById('body'), post.body);
    document.getElementById('post').hidden = false;
    setStatus(status, '');
  } catch (err) {
    setStatus(status, err.status === 404 ? 'This post does not exist or is no longer published.' : err.message, 'err');
  }
})();
