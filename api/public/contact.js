(() => {
  const { api, setStatus } = window.site;
  const form = document.getElementById('form');
  const status = document.getElementById('status');
  const button = form.querySelector('button');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    if (!data.name.trim() || !data.email.trim() || data.message.trim().length < 10) {
      setStatus(status, 'Please fill in your name, email and a message of at least 10 characters.', 'err');
      return;
    }
    button.disabled = true;
    setStatus(status, 'Sending…');
    try {
      await api('/api/contact', { method: 'POST', body: data });
      form.reset();
      setStatus(status, 'Thank you! Your message has been sent.', 'ok');
    } catch (err) {
      setStatus(status, err.message, 'err');
    } finally {
      button.disabled = false;
    }
  });
})();
