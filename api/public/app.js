(() => {
  const $ = (id) => document.getElementById(id);
  const fileInput = $('file'), drop = $('drop'), preview = $('preview'), dropText = $('dropText');
  const modelSel = $('model'), keyInput = $('apiKey'), go = $('go'), statusEl = $('status');
  const MAX_MB = 8;
  let file = null;

  keyInput.value = localStorage.getItem('skinApiKey') || '';

  const pretty = (label) => label.replace(/_/g, ' ');
  const headers = () => (keyInput.value ? { 'x-api-key': keyInput.value } : {});

  function setStatus(msg, isErr = false) {
    statusEl.textContent = msg;
    statusEl.classList.toggle('err', isErr);
  }

  async function loadModels() {
    try {
      const res = await fetch('/api/models', { headers: headers() });
      if (res.status === 401) { setStatus('Enter the API key to continue.', true); return; }
      const data = await res.json();
      modelSel.innerHTML = '';
      for (const m of data.loaded) {
        const acc = m.metrics && m.metrics.test_accuracy ? ` (${(m.metrics.test_accuracy * 100).toFixed(1)}% test acc.)` : '';
        modelSel.add(new Option(m.name + acc, m.name, false, m.name === data.default));
      }
      if (data.loaded.length > 1) modelSel.add(new Option('Ensemble (average of all)', 'ensemble'));
      if (statusEl.classList.contains('err')) setStatus('');
    } catch {
      setStatus('Cannot reach the API server.', true);
    }
  }

  function setFile(f) {
    if (!f) return;
    if (!f.type.startsWith('image/')) return setStatus('That file is not an image.', true);
    if (f.size > MAX_MB * 1024 * 1024) return setStatus(`Image is larger than ${MAX_MB} MB.`, true);
    file = f;
    const reader = new FileReader();
    reader.onload = () => { preview.src = reader.result; preview.hidden = false; dropText.hidden = true; };
    reader.readAsDataURL(f);
    go.disabled = false;
    $('result').hidden = true;
    setStatus(f.name);
  }

  fileInput.addEventListener('change', () => setFile(fileInput.files[0]));
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => setFile(e.dataTransfer.files[0]));
  document.addEventListener('paste', (e) => {
    const item = [...e.clipboardData.items].find((i) => i.type.startsWith('image/'));
    if (item) setFile(item.getAsFile());
  });
  keyInput.addEventListener('change', () => { localStorage.setItem('skinApiKey', keyInput.value); loadModels(); });

  go.addEventListener('click', async () => {
    if (!file) return;
    go.disabled = true;
    setStatus('Analysing…');
    const body = new FormData();
    body.append('image', file);
    const params = new URLSearchParams({ top: '5' });
    if (modelSel.value) params.set('model', modelSel.value);
    try {
      const res = await fetch(`/api/predict?${params}`, { method: 'POST', headers: headers(), body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      render(data);
      setStatus('');
    } catch (err) {
      setStatus(err.message, true);
    } finally {
      go.disabled = false;
    }
  });

  function render(data) {
    $('topLabel').textContent = pretty(data.prediction.label);
    $('topProb').textContent = `${(data.prediction.probability * 100).toFixed(1)}% model confidence`;
    const bars = $('bars');
    bars.innerHTML = '';
    for (const t of data.top) {
      const pct = (t.probability * 100).toFixed(1);
      const li = document.createElement('li');
      li.innerHTML = '<span class="name"></span><span class="pct"></span><span class="track"><span class="fill"></span></span>';
      li.querySelector('.name').textContent = pretty(t.label);
      li.querySelector('.pct').textContent = `${pct}%`;
      li.querySelector('.fill').style.width = `${pct}%`;
      bars.appendChild(li);
    }
    $('meta').textContent = `Model: ${data.models.join(' + ')} · ${data.inference_ms} ms`;
    $('result').hidden = false;
  }

  loadModels();
})();
