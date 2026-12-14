(() => {
  const $ = (id) => document.getElementById(id);
  const fileInput = $('file'), drop = $('drop'), preview = $('preview'), dropText = $('dropText');
  const modelSel = $('model'), keyInput = $('apiKey'), keyField = $('keyField');
  const go = $('go'), clear = $('clear'), statusEl = $('status');
  const LOW_CONFIDENCE = 0.5;
  let maxMb = 8;
  let file = null;

  keyInput.value = localStorage.getItem('skinApiKey') || '';

  // "dark_spots or Hyperpigmentation" -> "Dark spots or hyperpigmentation"
  const pretty = (label) => {
    const s = label.replace(/_/g, ' ').toLowerCase();
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const headers = () => (keyInput.value ? { 'x-api-key': keyInput.value } : {});

  function setStatus(msg, isErr = false) {
    statusEl.textContent = msg;
    statusEl.classList.toggle('err', isErr);
  }

  function showResult(show) {
    $('result').hidden = !show;
    $('placeholder').hidden = show;
  }

  async function loadConfig() {
    try {
      const res = await fetch('/api/config');
      if (!res.ok) return;
      const cfg = await res.json();
      keyField.hidden = !cfg.api_key_required;
      if (cfg.max_upload_mb) { maxMb = cfg.max_upload_mb; $('maxMb').textContent = maxMb; }
    } catch { /* older server: keep the defaults */ }
  }

  async function loadModels() {
    try {
      const res = await fetch('/api/models', { headers: headers() });
      if (res.status === 401) {
        keyField.hidden = false;
        setStatus('This server needs an API key. Enter it above.', true);
        return;
      }
      const data = await res.json();
      modelSel.innerHTML = '';
      for (const m of data.loaded) {
        const acc = m.metrics && m.metrics.test_accuracy ? ` (${(m.metrics.test_accuracy * 100).toFixed(1)}% test accuracy)` : '';
        modelSel.add(new Option(m.name + acc, m.name, false, m.name === data.default));
      }
      if (data.loaded.length > 1) modelSel.add(new Option('Ensemble (average of all)', 'ensemble'));
      modelSel.disabled = data.loaded.length < 2;
      if (statusEl.classList.contains('err')) setStatus('');
    } catch {
      setStatus('Cannot reach the server. Check your connection and reload the page.', true);
    }
  }

  function setFile(f) {
    if (!f) return;
    if (!f.type.startsWith('image/')) return setStatus('That file is not an image.', true);
    if (f.size > maxMb * 1024 * 1024) return setStatus(`The image is larger than ${maxMb} MB.`, true);
    file = f;
    const reader = new FileReader();
    reader.onload = () => { preview.src = reader.result; preview.hidden = false; dropText.hidden = true; };
    reader.readAsDataURL(f);
    go.disabled = false;
    clear.hidden = false;
    showResult(false);
    setStatus(`Selected: ${f.name || 'pasted image'}`);
  }

  function reset() {
    file = null;
    fileInput.value = '';
    preview.hidden = true;
    preview.removeAttribute('src');
    dropText.hidden = false;
    go.disabled = true;
    clear.hidden = true;
    showResult(false);
    setStatus('');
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
  clear.addEventListener('click', reset);

  go.addEventListener('click', async () => {
    if (!file) return;
    go.disabled = true;
    go.classList.add('busy');
    go.textContent = 'Analysing…';
    setStatus('');
    const body = new FormData();
    body.append('image', file);
    const params = new URLSearchParams({ top: '5' });
    if (modelSel.value) params.set('model', modelSel.value);
    try {
      const res = await fetch(`/api/predict?${params}`, { method: 'POST', headers: headers(), body });
      const data = await res.json().catch(() => ({}));
      if (res.status === 429) throw new Error('Too many requests. Please wait a minute and try again.');
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      render(data);
    } catch (err) {
      setStatus(err.message, true);
    } finally {
      go.disabled = !file;
      go.classList.remove('busy');
      go.textContent = 'Analyse image';
    }
  });

  function render(data) {
    const p = data.prediction.probability;
    $('topLabel').textContent = pretty(data.prediction.label);
    $('topProb').textContent = `${(p * 100).toFixed(1)}% model confidence`;
    $('lowConf').hidden = p >= LOW_CONFIDENCE;
    const bars = $('bars');
    bars.innerHTML = '';
    data.top.forEach((t, i) => {
      const pct = (t.probability * 100).toFixed(1);
      const li = document.createElement('li');
      if (i === 0) li.className = 'first';
      li.innerHTML = '<span class="name"></span><span class="pct"></span><span class="track"><span class="fill"></span></span>';
      li.querySelector('.name').textContent = pretty(t.label);
      li.querySelector('.pct').textContent = `${pct}%`;
      li.querySelector('.fill').style.width = `${pct}%`;
      bars.appendChild(li);
    });
    $('meta').textContent = `Model: ${data.models.join(' + ')} · ${data.inference_ms} ms · photo not stored`;
    showResult(true);
  }

  loadConfig().then(loadModels);
})();
