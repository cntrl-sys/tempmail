const $ = (id) => document.getElementById(id);
let activeInbox = null;
let refreshTimer = null;
let toastTimer = null;
let busy = false;

function showToast(message, type = 'success') {
  const toast = $('toast'); toast.textContent = message; toast.className = `toast show${type === 'error' ? ' error' : ''}`;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.className = 'toast', 2800);
}
async function api(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Fehler ${response.status}`);
  return data;
}
function setStatus(text, active = false) { $('statusText').textContent = text; $('statusPill').classList.toggle('is-active', active); }
function formatDate(value) {
  if (!value) return '';
  const date = new Date(value); if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(date);
}
function relativeDate(value) {
  if (!value) return '';
  const diff = Date.now() - new Date(value).getTime();
  if (diff < 60_000) return 'Gerade eben';
  if (diff < 3_600_000) return `vor ${Math.floor(diff / 60_000)} Min.`;
  if (diff < 86_400_000) return `vor ${Math.floor(diff / 3_600_000)} Std.`;
  return formatDate(value);
}
function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}
function stopPolling() { if (refreshTimer) clearInterval(refreshTimer); refreshTimer = null; }
function startPolling() { stopPolling(); refreshTimer = setInterval(() => { if (activeInbox && !document.hidden) loadMessages(true); }, 8000); }
async function createInbox() {
  if (busy) return; busy = true;
  const button = $('createButton'); button.disabled = true; button.innerHTML = '<span class="spinner"></span> Wird erstellt …'; setStatus('Wird erstellt');
  try {
    const result = await api('/api/inboxes', { method: 'POST', body: '{}' });
    activeInbox = result; $('emptyState').classList.add('hidden'); $('inboxContent').classList.remove('hidden');
    $('emailAddress').textContent = result.address;
    $('expiryText').textContent = result.expires_at ? `Läuft ab: ${formatDate(result.expires_at)}` : 'Temporäre Adresse';
    setStatus('Aktiv', true); showToast('Dein Postfach ist bereit.');
    await loadMessages(); startPolling();
  } catch (error) { setStatus('Bereit'); showToast(error.message, 'error'); }
  finally { busy = false; button.disabled = false; button.innerHTML = '<span class="button-icon">＋</span> Neue E-Mail erstellen'; }
}
function renderMessages(messages) {
  $('messageCount').textContent = messages.length;
  if (!messages.length) {
    $('messageList').innerHTML = '<div class="no-messages"><div class="no-mail-icon">✉</div><strong>Warten auf E-Mails</strong><span>Hier erscheinen Nachrichten, sobald sie eintreffen.</span></div>'; return;
  }
  $('messageList').innerHTML = messages.map(message => {
    const sender = message.from?.name || message.from?.address || 'Unbekannter Absender';
    const initials = sender.trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase() || 'M';
    const preview = message.preview || message.subject || 'Nachricht öffnen';
    return `<div class="message-item" role="button" tabindex="0" data-message-id="${escapeHtml(message.id)}"><div class="sender-avatar">${escapeHtml(initials)}</div><div class="message-main"><div class="message-subject">${escapeHtml(message.subject || '(Ohne Betreff)')}</div><div class="message-preview">${escapeHtml(preview)}</div></div><div class="message-side">${message.otp ? `<span class="otp-mini">CODE ${escapeHtml(message.otp)}</span>` : ''}<span class="message-time">${escapeHtml(relativeDate(message.received_at))}</span></div></div>`;
  }).join('');
}
async function loadMessages(silent = false) {
  if (!activeInbox) return;
  if (!silent) $('refreshButton').classList.add('loading');
  try {
    const result = await api(`/api/inboxes/${activeInbox.id}/messages`);
    renderMessages(result.messages || []); $('lastUpdated').textContent = `Zuletzt aktualisiert: ${new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date())}`;
  } catch (error) { if (!silent) showToast(error.message, 'error'); }
  finally { $('refreshButton').classList.remove('loading'); }
}
async function openMessage(messageId) {
  if (!activeInbox) return;
  try {
    const result = await api(`/api/inboxes/${activeInbox.id}/messages/${encodeURIComponent(messageId)}`);
    const message = result.message;
    $('modalSubject').textContent = message.subject || '(Ohne Betreff)';
    $('modalMeta').textContent = `${message.from?.name || ''} ${message.from?.address ? `<${message.from.address}>` : ''} · ${formatDate(message.received_at)}`;
    const detected = $('detectedPanel');
    const items = [];
    if (message.otp) items.push(`<div class="detected-row"><span class="detected-label">Erkannter Code</span><span class="detected-value">${escapeHtml(message.otp)}</span><button class="small-copy" data-copy="${escapeHtml(message.otp)}">Kopieren</button></div>`);
    if (message.verify_link) items.push(`<div class="detected-row"><span class="detected-label">Bestätigungslink</span><a class="small-copy" href="${escapeHtml(message.verify_link)}" target="_blank" rel="noopener noreferrer">Öffnen ↗</a></div>`);
    detected.innerHTML = items.length ? `<div class="detected-title">AUTOMATISCH ERKANNT</div>${items.join('')}` : '';
    detected.classList.toggle('hidden', !items.length);
    const text = message.text || 'Für diese Nachricht ist kein Textinhalt verfügbar.';
    $('modalBody').textContent = text;
    $('modalActions').innerHTML = message.verify_link ? `<a href="${escapeHtml(message.verify_link)}" target="_blank" rel="noopener noreferrer">Bestätigungslink öffnen ↗</a>` : '';
    $('messageModal').classList.remove('hidden');
  } catch (error) { showToast(error.message, 'error'); }
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); showToast('In die Zwischenablage kopiert.'); }
  catch { showToast('Kopieren wurde vom Browser blockiert.', 'error'); }
}
async function deleteInbox() {
  if (!activeInbox || !confirm('Möchtest du dieses Postfach und alle zugehörigen E-Mails wirklich löschen?')) return;
  try {
    await api(`/api/inboxes/${activeInbox.id}`, { method: 'DELETE' });
    stopPolling(); activeInbox = null; $('inboxContent').classList.add('hidden'); $('emptyState').classList.remove('hidden'); setStatus('Bereit'); showToast('Postfach gelöscht.');
  } catch (error) { showToast(error.message, 'error'); }
}

$('createButton').addEventListener('click', createInbox);
$('copyButton').addEventListener('click', () => activeInbox && copyText(activeInbox.address));
$('refreshButton').addEventListener('click', () => loadMessages());
$('deleteButton').addEventListener('click', deleteInbox);
$('messageList').addEventListener('click', event => { const item = event.target.closest('[data-message-id]'); if (item) openMessage(item.dataset.messageId); });
$('messageList').addEventListener('keydown', event => { if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-message-id]')) { event.preventDefault(); openMessage(event.target.dataset.messageId); } });
$('modalClose').addEventListener('click', () => $('messageModal').classList.add('hidden'));
$('messageModal').addEventListener('click', event => { if (event.target === $('messageModal')) $('messageModal').classList.add('hidden'); const copy = event.target.closest('[data-copy]'); if (copy) copyText(copy.dataset.copy); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && activeInbox) loadMessages(true); });

(async function init() {
  try {
    const health = await api('/api/health');
    if (!health.configured) { $('createButton').disabled = true; $('createButton').title = 'Bitte zuerst MAIL7_API_KEY in .env eintragen.'; $('emptyState').querySelector('p').textContent = 'Fast startklar: Hinterlege deinen Mail7-API-Key in der .env-Datei und starte den Server neu.'; showToast('Mail7-API-Key fehlt noch.', 'error'); return; }
    const data = await api('/api/inboxes');
    // Vorhandene Inboxen bleiben auf dem Server gespeichert. Nutzer wählen bewusst eine neue Inbox,
    // damit ein lokaler Browser nicht versehentlich ein fremdes Postfach übernimmt.
    if ((data.inboxes || []).length) $('emptyState').querySelector('p').textContent = 'Erstelle eine neue Adresse. Bereits angelegte Postfächer bleiben in deinem Mail7-Konto gespeichert.';
  } catch (error) { showToast(error.message, 'error'); }
})();
