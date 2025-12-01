const openBtn = document.getElementById('openBtn');
const refreshBtn = document.getElementById('refreshBtn');
const groupsList = document.getElementById('groupsList');
const downloadBtn = document.getElementById('downloadBtn');
const status = document.getElementById('status');
const progress = document.getElementById('progress');

openBtn.addEventListener('click', async () => {
  status.innerText = 'Opening WhatsApp Web...';
  const r = await window.electronAPI.openWhatsApp();
  if (r.ok) status.innerText = 'WhatsApp opened. Scan QR if needed.';
  else status.innerText = 'Failed to open WhatsApp: ' + (r.message || '');
});

refreshBtn.addEventListener('click', async () => {
  status.innerText = 'Fetching groups...';
  const r = await window.electronAPI.getGroups();
  if (!r.ok) { status.innerText = 'Error: ' + (r.message || ''); return; }
  groupsList.innerHTML = '';
  r.groups.forEach(g => {
    const opt = document.createElement('option'); opt.value = g; opt.innerText = g; groupsList.appendChild(opt);
  });
  status.innerText = `Found ${r.groups.length} groups`;
});

downloadBtn.addEventListener('click', async () => {
  const selected = groupsList.value;
  if (!selected) { alert('Select a group first'); return; }

  const options = {
    images: document.getElementById('images').checked,
    videos: document.getElementById('videos').checked,
    gifs: document.getElementById('gifs').checked,
    audio: document.getElementById('audio').checked,
    documents: document.getElementById('documents').checked
  };

  status.innerText = 'Starting download...';
  const res = await window.electronAPI.downloadMedia({ groupName: selected, options });
  if (!res.ok) status.innerText = 'Error: ' + (res.message || '');
  else status.innerText = `Done: downloaded ${res.count} files to ${res.folder}`;
});

window.electronAPI.onProgress((d) => {
  progress.innerText = `Downloaded ${d.current} / ${d.total}`;
});
