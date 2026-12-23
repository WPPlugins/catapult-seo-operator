(() => {
  'use strict';

  const config = window.CC_SEO_COMPETITORS || {};
  const restRoot = String(config.rest && config.rest.root || '').replace(/\/$/, '');
  let state = null;
  let pollTimer = null;

  const $ = (selector) => document.querySelector(selector);

  async function api(path, options = {}) {
    const response = await fetch(`${restRoot}/cc-seo-operator/v1${path}`, {
      method: options.method || 'GET',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-WP-Nonce': config.rest && config.rest.nonce || '',
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(String(data.message || data.error || `WordPress request failed (${response.status}).`));
    return data;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;',
    }[char]));
  }

  function formRows() {
    return Array.from(document.querySelectorAll('.ccseo-competitor-row')).map((row) => ({
      name: row.querySelector('[data-competitor-name]').value.trim(),
      url: row.querySelector('[data-competitor-url]').value.trim(),
    }));
  }

  function normalizedRows() {
    return formRows().filter((item) => item.name || item.url);
  }

  function renderRows(items) {
    const max = Number(state && state.max || 6);
    const list = $('#ccseo-competitor-list');
    const competitors = Array.isArray(items) ? items.slice(0, max) : [];
    list.innerHTML = competitors.length ? competitors.map((item, index) => `
      <div class="ccseo-competitor-row" data-index="${index}">
        <label><span>Site name</span><input type="text" maxlength="160" data-competitor-name value="${escapeHtml(item.name || '')}" placeholder="Competitor name"></label>
        <label><span>Website URL</span><input type="url" maxlength="500" data-competitor-url value="${escapeHtml(item.url || '')}" placeholder="https://competitor.com/"></label>
        <button type="button" class="button ccseo-remove-competitor" aria-label="Remove ${escapeHtml(item.name || 'competitor')}">Remove</button>
      </div>
    `).join('') : '<div class="ccseo-competitor-empty">No competitors selected yet. Add them yourself or use the one-time finder above.</div>';
    $('#ccseo-competitor-count').textContent = `${competitors.length} of ${max}`;
    $('#ccseo-add-competitor').disabled = competitors.length >= max;
  }

  function render() {
    if (!state) return;
    const connected = state.connected === true;
    $('#ccseo-competitors-loading').hidden = true;
    $('#ccseo-competitors-disconnected').hidden = connected;
    $('#ccseo-competitors-content').hidden = !connected;
    if (!connected) return;

    const discovery = state.discovery || {};
    const active = ['queued', 'running', 'preparing'].includes(discovery.status);
    const unavailable = discovery.used !== true && !active && discovery.eligible !== true;
    $('#ccseo-competitor-wizard').hidden = discovery.used === true;
    $('#ccseo-competitor-used').hidden = discovery.used !== true;
    $('#ccseo-find-competitors').disabled = active || unavailable;
    $('#ccseo-competitor-description').disabled = active || unavailable;
    $('#ccseo-competitor-discovery-status').textContent = active
      ? 'Catapult Cloud is researching competitors...'
      : (discovery.status === 'failed'
        ? `The finder could not finish. ${discovery.error || 'You can retry.'}`
        : (unavailable ? (discovery.error || 'The competitor finder is temporarily unavailable.') : ''));
    renderRows(state.competitors || []);
    schedulePoll(active);
  }

  function schedulePoll(active) {
    clearTimeout(pollTimer);
    if (!active) return;
    pollTimer = setTimeout(() => load().catch(showLoadError), 2500);
  }

  function showLoadError(error) {
    $('#ccseo-competitors-loading').hidden = false;
    $('#ccseo-competitors-loading').textContent = error.message;
  }

  async function load() {
    state = await api('/competitors');
    render();
  }

  async function discover() {
    const description = $('#ccseo-competitor-description').value.trim();
    const status = $('#ccseo-competitor-discovery-status');
    if (description.length < 20) {
      status.textContent = 'Please add a little more detail so the finder can identify direct competitors.';
      $('#ccseo-competitor-description').focus();
      return;
    }
    $('#ccseo-find-competitors').disabled = true;
    status.textContent = 'Starting the free competitor finder...';
    try {
      state = await api('/competitors/discover', { method: 'POST', body: { description } });
      render();
    } catch (error) {
      status.textContent = error.message;
      $('#ccseo-find-competitors').disabled = false;
    }
  }

  async function save() {
    const competitors = normalizedRows();
    const incomplete = competitors.find((item) => !item.name || !item.url);
    const status = $('#ccseo-competitor-save-status');
    if (incomplete) {
      status.textContent = 'Each competitor needs both a site name and website URL.';
      return;
    }
    $('#ccseo-save-competitors').disabled = true;
    status.textContent = 'Saving...';
    try {
      state = await api('/competitors/save', { method: 'POST', body: { competitors } });
      render();
      status.textContent = 'Saved.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      $('#ccseo-save-competitors').disabled = false;
    }
  }

  document.addEventListener('click', (event) => {
    const target = event.target;
    if (target.matches('#ccseo-find-competitors')) discover();
    if (target.matches('#ccseo-save-competitors')) save();
    if (target.matches('#ccseo-add-competitor')) {
      const rows = formRows();
      if (rows.length < Number(state && state.max || 6)) rows.push({ name: '', url: '' });
      renderRows(rows);
      const last = document.querySelector('.ccseo-competitor-row:last-child [data-competitor-name]');
      if (last) last.focus();
    }
    if (target.matches('.ccseo-remove-competitor')) {
      const rows = formRows();
      const index = Number(target.closest('.ccseo-competitor-row').dataset.index);
      rows.splice(index, 1);
      renderRows(rows);
    }
  });

  document.addEventListener('ccseo:cloud-connected', () => load().catch(showLoadError));
  document.addEventListener('DOMContentLoaded', () => load().catch(showLoadError));
})();
