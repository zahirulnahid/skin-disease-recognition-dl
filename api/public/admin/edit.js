(async () => {
  const { api, formatDate, renderBody, setStatus } = window.site;
  const $ = (id) => document.getElementById(id);
  const form = $('form');
  const postId = Number(new URLSearchParams(location.search).get('id')) || null;

  let me;
  try {
    me = (await api('/api/auth/me')).user;
  } catch {
    location.href = '/admin/';
    return;
  }
  const canPublish = me.permissions.includes('posts.publish');
  const statusSelect = form.elements.status;
  $('publishNote').hidden = canPublish;

  let original = null;
  if (postId) {
    try {
      original = (await api(`/api/admin/posts/${postId}`)).post;
    } catch (err) {
      setStatus($('loadStatus'), err.message, 'err');
      return;
    }
    $('heading').textContent = 'Edit post';
    $('meta').textContent = `By ${original.author} · created ${formatDate(original.created_at, true)} · last saved ${formatDate(original.updated_at, true)}`;
    form.elements.title.value = original.title;
    form.elements.excerpt.value = original.excerpt;
    form.elements.body.value = original.body;
    statusSelect.value = original.status;
  }
  // Without publish permission the status can't be changed (the server checks this too).
  statusSelect.disabled = !canPublish;
  form.hidden = false;

  $('previewBtn').addEventListener('click', () => {
    $('pvTitle').textContent = form.elements.title.value || '(no title)';
    renderBody($('pvBody'), form.elements.body.value);
    $('preview').hidden = false;
    $('preview').scrollIntoView({ behavior: 'smooth' });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const status = $('status');
    const body = {
      title: form.elements.title.value,
      excerpt: form.elements.excerpt.value,
      body: form.elements.body.value,
      status: statusSelect.value,
    };
    setStatus(status, 'Saving…');
    try {
      const { post } = postId
        ? await api(`/api/admin/posts/${postId}`, { method: 'PUT', body })
        : await api('/api/admin/posts', { method: 'POST', body });
      if (!postId) {
        location.replace(`/admin/edit?id=${post.id}&saved=1`);
        return;
      }
      $('meta').textContent = `By ${post.author} · last saved ${formatDate(post.updated_at, true)}`;
      setStatus(status, post.status === 'published' ? 'Saved and published.' : 'Saved as draft.', 'ok');
    } catch (err) {
      setStatus(status, err.message, 'err');
    }
  });

  if (new URLSearchParams(location.search).get('saved')) setStatus($('status'), 'Post created.', 'ok');
})();
