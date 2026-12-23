(() => {
  'use strict';

  const config = window.CC_SEO_BLOG || {};
  const restRoot = String(config.rest && config.rest.root || '').replace(/\/$/, '');
  let state = null;
  let pollTimer = null;
  let saveTimer = null;
  let saveSequence = 0;
  let tooltipTarget = null;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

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
    if (!response.ok) {
      const rawMessage = String(data.message || data.error || '').trim();
      const genericNotFound = response.status === 404 && (!rawMessage || /^(not found\.?|no route was found.*)$/i.test(rawMessage));
      const message = genericNotFound
        ? `WordPress could not find the Blog Writer action for ${path} (HTTP 404). The plugin files may be out of sync; update the plugin and reload this page.`
        : rawMessage || `WordPress request failed (${response.status}) while running ${path}.`;
      throw new Error(message);
    }
    return data;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;',
    }[char]));
  }

  function stripOpenAiTrackingUrl(value) {
    try {
      const url = new URL(String(value || '').trim());
      if (!['http:', 'https:'].includes(url.protocol)) return '';
      const entries = Array.from(url.searchParams.entries());
      url.search = '';
      entries.forEach(([key, item]) => {
        if (key.toLowerCase() === 'utm_source' && String(item).toLowerCase() === 'openai') return;
        url.searchParams.append(key, item);
      });
      return url.toString();
    } catch (error) {
      return '';
    }
  }

  function renderAiText(value) {
    const text = String(value == null ? '' : value);
    const markdownLink = /\[([^\]\n]{1,300})\]\((https?:\/\/[^\s)]+)\)/gi;
    let output = '';
    let cursor = 0;
    let match;
    while ((match = markdownLink.exec(text))) {
      output += escapeHtml(text.slice(cursor, match.index));
      const url = stripOpenAiTrackingUrl(match[2]);
      output += url
        ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(match[1])}</a>`
        : escapeHtml(match[0]);
      cursor = match.index + match[0].length;
    }
    return output + escapeHtml(text.slice(cursor));
  }

  function notice(message, kind = 'info') {
    const wrap = $('#ccseo-blog-notices');
    if (!wrap) return;
    wrap.innerHTML = message ? `<div class="notice notice-${kind} inline"><p>${escapeHtml(message)}</p></div>` : '';
  }

  function tooltipElement() {
    let tooltip = $('#ccseo-blog-floating-tooltip');
    if (tooltip) return tooltip;
    tooltip = document.createElement('div');
    tooltip.id = 'ccseo-blog-floating-tooltip';
    tooltip.className = 'ccseo-floating-tooltip';
    tooltip.setAttribute('role', 'tooltip');
    tooltip.hidden = true;
    document.body.appendChild(tooltip);
    return tooltip;
  }

  function positionTooltip() {
    if (!tooltipTarget || !document.body.contains(tooltipTarget)) return;
    const tooltip = tooltipElement();
    const targetRect = tooltipTarget.getBoundingClientRect();
    const margin = 8;
    const viewportPadding = 12;
    const maxLeft = Math.max(viewportPadding, window.innerWidth - tooltip.offsetWidth - viewportPadding);
    const left = Math.min(maxLeft, Math.max(viewportPadding, targetRect.left + (targetRect.width / 2) - (tooltip.offsetWidth / 2)));
    let top = targetRect.bottom + margin;
    if (top + tooltip.offsetHeight > window.innerHeight - viewportPadding) top = targetRect.top - tooltip.offsetHeight - margin;
    tooltip.style.left = `${Math.round(left)}px`;
    tooltip.style.top = `${Math.max(viewportPadding, Math.round(top))}px`;
  }

  function showTooltip(target) {
    tooltipTarget = target;
    const tooltip = tooltipElement();
    tooltip.textContent = target.dataset.ccseoTooltip || target.getAttribute('aria-label') || '';
    tooltip.hidden = false;
    target.setAttribute('aria-describedby', tooltip.id);
    positionTooltip();
  }

  function hideTooltip(target = tooltipTarget) {
    if (target) target.removeAttribute('aria-describedby');
    const tooltip = $('#ccseo-blog-floating-tooltip');
    if (tooltip) tooltip.hidden = true;
    tooltipTarget = null;
  }

  function acceptState(result) {
    if (result && result.settings) {
      state = result;
      render();
      schedulePolling();
    }
    return result;
  }

  async function run(action, workingMessage = '') {
    if (workingMessage) notice(workingMessage, 'info');
    try {
      const result = await action();
      acceptState(result);
      notice('');
      return result;
    } catch (error) {
      notice(error.message, 'error');
      return null;
    }
  }

  async function loadState() {
    acceptState(await api('/blog/state'));
  }

  function renderStatusLoadError() {
    ['#ccseo-blog-credit-status', '#ccseo-blog-wizard-credit-status'].forEach((selector) => {
      const wrap = $(selector);
      if (!wrap) return;
      wrap.className = 'ccseo-blog-credit-status is-warning';
      wrap.innerHTML = '<div><strong>Could not get your Catapult Cloud status.</strong><span>Reload this page to try again.</span></div>';
    });
  }

  function modeLabel(mode) {
    return { off: 'Blog Writer', on_demand: 'On Demand', expert_auto: 'Expert Auto', full_auto: 'Full Auto' }[mode] || 'Blog Writer';
  }

  function render() {
    if (!state) return;
    renderModeBar();
    renderSettings();
    renderCreditEstimates();
    renderProjects();
    renderWorker();
    renderTopics();
    renderCatalogStatus();
    renderConnection();
  }

  function renderConnection() {
    $('#ccseo-blog-run-now').disabled = !state.connected;
    if (state.connected || $('#ccseo-blog-notices').textContent.trim()) return;
    const url = escapeHtml(config.settings_url || '#');
    $('#ccseo-blog-notices').innerHTML = `<div class="notice notice-warning inline"><p><strong>Connect Catapult Cloud to run Blog Writer.</strong> <a href="${url}">Open Login &amp; Settings</a></p></div>`;
  }

  function renderModeBar() {
    const mode = state.settings && state.settings.mode || 'off';
    const configured = mode !== 'off';
    const worker = state.worker || {};
    const bar = $('#ccseo-blog-mode-bar');
    $('#ccseo-blog-setup-prompt').hidden = configured;
    bar.hidden = !configured;
    bar.className = `ccseo-blog-mode-bar is-${escapeHtml(worker.kind || 'idle')}`;
    $('#ccseo-blog-mode-title').textContent = mode === 'off' ? 'Choose how Blog Writer should work' : `${modeLabel(mode)} is active`;
    $('#ccseo-blog-mode-status').textContent = mode === 'off'
      ? 'Select a mode once. Everything else saves automatically.'
      : [worker.label, worker.detail].filter(Boolean).join(' — ');
    $('#ccseo-blog-open-setup').textContent = 'Change setup';
  }

  function setValue(selector, value) {
    const control = $(selector);
    if (control && document.activeElement !== control) control.value = value;
  }

  function renderSettings() {
    if (!state) return;
    const settings = state.settings || {};
    $$('input[name="ccseo-blog-mode"]').forEach((input) => { input.checked = input.value === settings.mode; });
    setValue('#ccseo-blog-cadence', settings.cadence_days || 14);
    setValue('#ccseo-blog-horizon', settings.horizon_days || 30);
    setValue('#ccseo-blog-review-days', settings.review_days || 7);
    setValue('#ccseo-blog-publish-time', settings.publish_time || '09:00');
    setValue('#ccseo-blog-guidance', settings.content_guidance || '');
    setValue('#ccseo-blog-style-guide', settings.styling_guide || '');
    const weekdays = Array.isArray(settings.preferred_weekdays) ? settings.preferred_weekdays.map(Number) : [2, 4];
    $$('[data-blog-weekday]').forEach((input) => { input.checked = weekdays.includes(Number(input.value)); });
    const pipeline = settings.pipeline || {};
    $$('[data-blog-feature]').forEach((input) => { input.checked = pipeline[input.dataset.blogFeature] !== false; });
    setValue('#ccseo-blog-wizard-cadence', settings.cadence_days || 14);
    setValue('#ccseo-blog-wizard-horizon', settings.horizon_days || 30);
    setValue('#ccseo-blog-wizard-review-days', settings.review_days || 7);
    setValue('#ccseo-blog-wizard-publish-time', settings.publish_time || '09:00');
    setValue('#ccseo-blog-wizard-guidance', settings.content_guidance || '');
    setValue('#ccseo-blog-wizard-style-guide', settings.styling_guide || '');
    $$('[data-blog-wizard-feature]').forEach((input) => { input.checked = pipeline[input.dataset.blogWizardFeature] !== false; });
    $('#ccseo-blog-auto-suggest').checked = settings.auto_suggest_topics === true;
    $('#ccseo-blog-auto-pick').checked = settings.auto_pick_topics === true;
    const expertEnabled = pipeline.expert_questions !== false;
    $('#ccseo-blog-ask-questions').disabled = !expertEnabled;
    if (!expertEnabled) $('#ccseo-blog-ask-questions').checked = false;
  }

  function selectedMode() {
    const selected = $('input[name="ccseo-blog-mode"]:checked');
    return selected ? selected.value : (state && state.settings && state.settings.mode || 'on_demand');
  }

  function pipelineFromControls() {
    return $$('[data-blog-feature]').reduce((pipeline, input) => {
      pipeline[input.dataset.blogFeature] = input.checked;
      return pipeline;
    }, {});
  }

  function wizardPipelineFromControls() {
    return $$('[data-blog-wizard-feature]').reduce((pipeline, input) => {
      pipeline[input.dataset.blogWizardFeature] = input.checked;
      return pipeline;
    }, {});
  }

  function settingsPayload(mode = selectedMode()) {
    const setup = $('#ccseo-blog-setup');
    if (setup && !setup.hidden) return wizardSettingsPayload(mode);
    return {
      mode,
      cadence_days: Number($('#ccseo-blog-cadence').value),
      horizon_days: Number($('#ccseo-blog-horizon').value),
      review_days: Number($('#ccseo-blog-review-days').value),
      publish_time: $('#ccseo-blog-publish-time').value,
      preferred_weekdays: $$('[data-blog-weekday]:checked').map((input) => Number(input.value)),
      content_guidance: $('#ccseo-blog-guidance').value,
      styling_guide: $('#ccseo-blog-style-guide').value,
      auto_suggest_topics: $('#ccseo-blog-auto-suggest').checked,
      auto_pick_topics: $('#ccseo-blog-auto-pick').checked,
      pipeline: pipelineFromControls(),
    };
  }

  function wizardSettingsPayload(mode = selectedMode()) {
    const automatic = ['expert_auto', 'full_auto'].includes(mode);
    return {
      mode,
      cadence_days: Number($('#ccseo-blog-wizard-cadence').value),
      horizon_days: Number($('#ccseo-blog-wizard-horizon').value),
      review_days: Number($('#ccseo-blog-wizard-review-days').value),
      publish_time: $('#ccseo-blog-wizard-publish-time').value,
      preferred_weekdays: $$('[data-blog-weekday]:checked').map((input) => Number(input.value)),
      content_guidance: $('#ccseo-blog-wizard-guidance').value,
      styling_guide: $('#ccseo-blog-wizard-style-guide').value,
      auto_suggest_topics: automatic ? true : $('#ccseo-blog-auto-suggest').checked,
      auto_pick_topics: mode === 'full_auto' ? true : (mode === 'expert_auto' ? false : $('#ccseo-blog-auto-pick').checked),
      pipeline: wizardPipelineFromControls(),
    };
  }

  function queueSettingsSave(delay = 500) {
    if (!state) return;
    clearTimeout(saveTimer);
    const sequence = ++saveSequence;
    $('#ccseo-blog-save-state').textContent = 'Saving…';
    saveTimer = setTimeout(async () => {
      try {
        const result = await api('/blog/settings', { method: 'POST', body: settingsPayload() });
        if (sequence !== saveSequence) return;
        acceptState(result);
        $('#ccseo-blog-save-state').textContent = 'Saved';
      } catch (error) {
        if (sequence !== saveSequence) return;
        $('#ccseo-blog-save-state').textContent = 'Saved; worker needs attention';
        notice(error.message, 'error');
        await loadState().catch(() => {});
      }
    }, delay);
  }

  function renderCreditEstimates() {
    if (!state) {
      const message = 'Loading current credit estimates...';
      $('#ccseo-blog-credit-estimates').textContent = message;
      $('#ccseo-blog-wizard-credit-estimates').textContent = message;
      return;
    }
    const estimates = state.credit_estimates || {};
    const stages = estimates.stages || {};
    const savedMode = ['on_demand', 'expert_auto', 'full_auto'].includes(state.settings.mode) ? state.settings.mode : 'on_demand';
    if (!stages.blog_article || !stages.blog_images) {
      const message = state.connected ? 'Credit estimates are loading.' : 'Connect Catapult Cloud to see credit estimates.';
      $('#ccseo-blog-credit-estimates').textContent = message;
      $('#ccseo-blog-wizard-credit-estimates').textContent = message;
      renderCreditReadiness('#ccseo-blog-credit-status', null);
      renderCreditReadiness('#ccseo-blog-wizard-credit-status', null);
      $('#ccseo-blog-create').disabled = !state.connected;
      return;
    }
    const savedEstimate = creditEstimateData(pipelineFromControls(), savedMode, Number($('#ccseo-blog-cadence').value));
    const wizardEstimate = creditEstimateData(wizardPipelineFromControls(), selectedMode(), Number($('#ccseo-blog-wizard-cadence').value));
    $('#ccseo-blog-credit-estimates').innerHTML = creditEstimateHtml(savedEstimate);
    $('#ccseo-blog-wizard-credit-estimates').innerHTML = creditEstimateHtml(wizardEstimate);
    const readiness = renderCreditReadiness('#ccseo-blog-credit-status', savedEstimate);
    renderCreditReadiness('#ccseo-blog-wizard-credit-status', wizardEstimate);
    $('#ccseo-blog-create').disabled = !state.connected || readiness.insufficient;
  }

  function creditEstimateData(pipeline, mode, cadenceDays) {
    const estimates = state.credit_estimates || {};
    const stages = estimates.stages || {};
    const creditsFor = (stage) => Number(stages[stage] && stages[stage].estimated_credits || 0);
    const items = [{ label: 'Writing', credits: creditsFor('blog_article') }];
    if (pipeline.source_research) items.unshift({ label: 'Source research', credits: creditsFor('blog_source_research') });
    if (pipeline.competitor_research) items.push({ label: 'Competitor comparison', credits: creditsFor('blog_competitor_research') });
    if (pipeline.expert_questions && mode !== 'full_auto') items.push({ label: 'Expert questions', credits: creditsFor('blog_expert_questions') });
    if (pipeline.editorial_review) items.push({ label: 'Editorial review', credits: creditsFor('blog_editorial_review') });
    if (pipeline.anti_ai_pass) items.push({ label: 'Natural writing pass', credits: creditsFor('blog_anti_ai_pass') });
    if (mode !== 'on_demand') items.unshift({ label: 'Topic research share', credits: Number(estimates.topic_research_share_credits || 0) });
    if (pipeline.featured_images) {
      const perImage = Number(stages.blog_images.estimated_credits_per_image || stages.blog_images.estimated_credits || 0);
      items.push({ label: mode === 'on_demand' ? '3 image choices' : 'Featured image', credits: perImage * (mode === 'on_demand' ? 3 : 1) });
    }
    const perArticle = items.reduce((sum, item) => sum + item.credits, 0);
    const monthlyArticles = mode === 'on_demand' ? 0 : Math.max(1, Math.ceil(30 / Math.max(7, cadenceDays || 14)));
    const monthlyCredits = perArticle * monthlyArticles;
    const dollars = perArticle * Number(estimates.credit_usd_value || 0.001);
    return { items, perArticle, monthlyArticles, monthlyCredits, dollars };
  }

  function creditEstimateHtml(estimate) {
    const { items, perArticle, monthlyArticles, monthlyCredits, dollars } = estimate;
    const breakdown = items.map((item) => `${escapeHtml(item.label)} ${Math.ceil(item.credits).toLocaleString()}`).join(' · ');
    return `<div><strong>Estimated per blog: ${Math.ceil(perArticle).toLocaleString()} credits</strong><small>${breakdown}</small></div><span>about $${dollars.toFixed(2)} USD${monthlyArticles ? ` · ${Math.ceil(monthlyCredits).toLocaleString()} credits/month` : ''}</span>`;
  }

  function renderCreditReadiness(selector, estimate) {
    const wrap = $(selector);
    if (!wrap) return { insufficient: false };
    const status = state && state.credit_status || {};
    const hasBalance = Object.prototype.hasOwnProperty.call(status, 'balance_credits');
    const balance = hasBalance ? Number(status.balance_credits) : NaN;
    const required = estimate
      ? Math.ceil(estimate.monthlyArticles ? estimate.monthlyCredits : estimate.perArticle)
      : 0;
    const insufficient = state.connected && Number.isFinite(balance) && required > 0 && balance < required;
    wrap.className = `ccseo-blog-credit-status${!state.connected || insufficient ? ' is-warning' : ''}`;
    if (!state.connected) {
      wrap.innerHTML = `<div><strong>You are not logged in to Catapult Cloud.</strong><span>Log in to see your balance and run Blog Writer.</span></div><a class="button button-primary" href="${escapeHtml(config.settings_url || '#')}">Log in</a>`;
    } else {
      const balanceText = Number.isFinite(balance) ? `${Math.max(0, balance).toLocaleString()} credits available` : 'Current balance unavailable';
      const requirementText = insufficient
        ? `; this setup needs about ${required.toLocaleString()} credits${estimate && estimate.monthlyArticles ? ' for the next 30 days' : ' for one blog'}.`
        : '.';
      wrap.innerHTML = `<div><strong>${insufficient ? 'Not enough Catapult credits for this setup.' : 'Catapult Cloud balance'}</strong><span>${escapeHtml(balanceText + requirementText)}</span></div><a class="button ${insufficient ? 'button-primary' : 'button-secondary'}" href="${escapeHtml(config.credits_url || '#')}">Add credits</a>`;
    }
    return { insufficient };
  }

  function renderWorker() {
    const wrap = $('#ccseo-blog-worker');
    const worker = state.worker || {};
    const working = worker.kind === 'working';
    const link = worker.project_id ? `<a href="#ccseo-blog-project-${Number(worker.project_id)}">Open blog</a>` : '';
    const retry = worker.kind === 'error' ? '<button type="button" class="button button-small" id="ccseo-blog-worker-retry">Try again</button>' : '';
    wrap.className = `ccseo-blog-worker is-${escapeHtml(worker.kind || 'idle')}`;
    wrap.innerHTML = `${working ? '<span class="ccseo-blog-spinner" aria-hidden="true"></span>' : '<span class="ccseo-blog-worker-dot" aria-hidden="true"></span>'}<div><strong>${escapeHtml(worker.label || 'Ready')}</strong>${worker.detail ? `<span>${escapeHtml(worker.detail)}</span>` : ''}</div>${link}${retry}`;
  }

  function renderCatalogStatus() {
    const catalog = state.catalog || {};
    $('#ccseo-blog-catalog-status').textContent = `${catalog.enriched || 0} of ${catalog.total || 0} published pages and posts are ready for topic comparison.`;
  }

  function renderTopics() {
    const planning = state.planning || {};
    const mode = state.settings && state.settings.mode;
    const needed = Number(planning.approvals_needed || 0);
    $('#ccseo-blog-planning-line').textContent = mode === 'full_auto' && state.settings.auto_pick_topics
      ? 'Blog Writer is selecting topics automatically. Approve any topic to move it to the front of the queue.'
      : needed > 0
        ? `Approve ${needed} more topic${needed === 1 ? '' : 's'} for blogs in this period. Approve more to work ahead.`
        : 'You have enough approved or active blogs for this period. Approve more to work ahead.';

    const refresh = $('#ccseo-blog-refresh-topics');
    refresh.disabled = !state.connected || Boolean(state.topic_job && state.topic_job.job_id);
    refresh.textContent = refresh.disabled ? 'Suggesting topics…' : 'Suggest new topics';
    const wrap = $('#ccseo-blog-topics');
    const topics = Array.isArray(state.topics) ? [...state.topics] : [];
    topics.sort((left, right) => Number(Boolean(right.approved)) - Number(Boolean(left.approved)));
    if (!topics.length) {
      wrap.innerHTML = `<div class="ccseo-blog-empty">${refresh.disabled ? 'New topic suggestions will appear here as soon as research finishes.' : 'No topic suggestions are waiting.'}</div>`;
      return;
    }
    wrap.innerHTML = topics.map((topic) => {
      const approved = Boolean(topic.approved);
      const risk = topic.cannibalization_risk || 'medium';
      return `<article class="ccseo-blog-topic-card ${approved ? 'is-approved' : ''}">
        <div class="ccseo-blog-topic-heading"><div><h3>${escapeHtml(topic.title)}</h3>${approved ? '<span class="ccseo-blog-approved-label">Approved</span>' : ''}</div><button type="button" class="button ${approved ? '' : 'button-primary'} ccseo-blog-topic-approval" data-topic-key="${escapeHtml(topic.key)}" data-approved="${approved ? '1' : '0'}">${approved ? 'Remove approval' : 'Approve topic'}</button></div>
        <p>${renderAiText(topic.angle || topic.rationale || '')}</p>
        <div class="ccseo-blog-topic-meta"><span>${escapeHtml(risk)} cannibalization risk</span>${topic.search_intent ? `<span>${escapeHtml(topic.search_intent)}</span>` : ''}</div>
        ${topic.uncovered_reason ? `<p><strong>Coverage opportunity:</strong> ${renderAiText(topic.uncovered_reason)}</p>` : ''}
        ${topic.competitor_opportunity ? `<p><strong>Competitive angle:</strong> ${renderAiText(topic.competitor_opportunity)}</p>` : ''}
      </article>`;
    }).join('');
  }

  const statusLabels = {
    queued: 'Queued', generating_questions: 'Researching questions', waiting_expert: 'Waiting for your expertise',
    researching_sources: 'Researching sources', researching_competitors: 'Comparing competitors', researching: 'Researching',
    writing: 'Writing draft', editorial_review: 'Editorial review', natural_writing_edit: 'Natural writing pass',
    generating_images: 'Generating image', image_selection: 'Image selection needed', ready_review: 'Draft approval needed',
    scheduled: 'Scheduled', published: 'Published', revision_queued: 'Revision queued', revising: 'Revising', needs_attention: 'Needs attention',
  };

  function renderProjects() {
    const projects = Array.isArray(state.projects) ? state.projects : [];
    const active = projects.filter((project) => project.state !== 'published').sort((left, right) => Number(Boolean(right.needs_user_action)) - Number(Boolean(left.needs_user_action)));
    const published = projects.filter((project) => project.state === 'published');
    $('#ccseo-blog-projects').innerHTML = active.length ? active.map(projectCard).join('') : '<div class="ccseo-blog-empty">No blogs are currently being prepared or scheduled.</div>';
    $('#ccseo-blog-published').innerHTML = published.length ? published.map(publishedRow).join('') : '<div class="ccseo-blog-empty">No Blog Writer posts have been published yet.</div>';
  }

  function projectCard(project) {
    const progress = project.progress || { current: 1, total: 7 };
    const percent = Math.round((Number(progress.current) / Number(progress.total || 7)) * 100);
    const needs = Boolean(project.needs_user_action);
    return `<article class="ccseo-blog-project ${needs ? 'needs-attention' : ''}" id="ccseo-blog-project-${Number(project.id)}">
      <div class="ccseo-blog-project-main">
        <div class="ccseo-blog-project-heading"><h3>${escapeHtml(project.topic && project.topic.title || 'Untitled blog')}</h3><span class="ccseo-blog-status ${needs ? 'is-attention' : ''}">${escapeHtml(needs ? 'Needs attention' : statusLabels[project.state] || project.state)}</span></div>
        <div class="ccseo-blog-progress"><span style="width:${percent}%"></span></div>
        <p class="ccseo-blog-stage"><strong>${escapeHtml(statusLabels[project.state] || project.state)}</strong> · Stage ${Number(progress.current)} of ${Number(progress.total)}</p>
        ${needs && project.next_action ? `<p class="ccseo-blog-next-action">${escapeHtml(project.next_action.label)}</p>` : ''}
        ${project.error ? `<div class="ccseo-blog-project-error">${escapeHtml(project.error)}</div>` : ''}
        <div class="ccseo-blog-project-meta"><span>${escapeHtml(formatDate(project.post_date))}</span><span>${escapeHtml(modeLabel(project.mode))}</span><span>${Number(project.credits_used || 0).toLocaleString()} credits</span><span>Updated ${escapeHtml(relativeTime(project.updated_at))}</span></div>
      </div>
      <div class="ccseo-blog-actions">${projectActions(project)}</div>
    </article>`;
  }

  function publishedRow(project) {
    return `<article class="ccseo-blog-published-row"><div><h3>${escapeHtml(project.topic && project.topic.title || 'Untitled blog')}</h3><span>Published ${escapeHtml(formatDate(project.post_date))} · ${Number(project.credits_used || 0).toLocaleString()} credits</span></div><div class="ccseo-blog-actions">${project.view_url ? `<a class="button" target="_blank" rel="noopener noreferrer" href="${escapeHtml(project.view_url)}">View</a>` : ''}${project.edit_url ? `<a class="button" href="${escapeHtml(project.edit_url)}">Edit</a>` : ''}</div></article>`;
  }

  function projectActions(project) {
    const actions = [];
    if (project.state === 'needs_attention' && project.can_retry) actions.push(button('Retry this stage', 'ccseo-blog-retry', project.id, true));
    if (project.state === 'waiting_expert') actions.push(button('Answer questions', 'ccseo-blog-expert', project.id, true));
    if (project.state === 'image_selection') actions.push(button('Choose image', 'ccseo-blog-images-action', project.id, true));
    if (project.state === 'ready_review') {
      if (project.preview_url) actions.push(`<a class="button" target="_blank" rel="noopener noreferrer" href="${escapeHtml(project.preview_url)}">Preview draft</a>`);
      if (project.edit_url) actions.push(`<a class="button" href="${escapeHtml(project.edit_url)}">Edit draft</a>`);
      actions.push(button('Approve', 'ccseo-blog-approve', project.id, true));
      actions.push(button('Revise', 'ccseo-blog-revise', project.id));
      actions.push(button('Delete', 'ccseo-blog-delete', project.id));
    } else if (project.state === 'scheduled') {
      if (project.preview_url) actions.push(`<a class="button" target="_blank" rel="noopener noreferrer" href="${escapeHtml(project.preview_url)}">Preview</a>`);
      if (project.edit_url) actions.push(`<a class="button" href="${escapeHtml(project.edit_url)}">Edit</a>`);
      actions.push(button('Revise', 'ccseo-blog-revise', project.id));
      actions.push(button('Delete', 'ccseo-blog-delete', project.id));
    }
    return actions.join('');
  }

  function button(label, className, id, primary = false) {
    return `<button type="button" class="button ${primary ? 'button-primary ' : ''}${className}" data-project-id="${Number(id)}">${escapeHtml(label)}</button>`;
  }

  function formatDate(value) {
    if (!value) return 'Not scheduled';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }

  function relativeTime(value) {
    const timestamp = new Date(value).getTime();
    if (!timestamp) return 'recently';
    const seconds = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
    if (seconds < 60) return 'just now';
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    return `${Math.floor(seconds / 86400)}d ago`;
  }

  function openModal(title, html) {
    $('#ccseo-blog-modal-title').textContent = title;
    $('#ccseo-blog-modal-body').innerHTML = html;
    $('#ccseo-blog-modal').hidden = false;
  }

  function closeModal() {
    $('#ccseo-blog-modal').hidden = true;
    $('#ccseo-blog-modal-body').innerHTML = '';
  }

  function projectById(id) {
    return (state.projects || []).find((project) => Number(project.id) === Number(id));
  }

  function openExpert(project) {
    const questions = Array.isArray(project.expert_questions) ? project.expert_questions : [];
    openModal('Add your expertise', `<p>Answer anything that would make this article more specific or useful. You can skip questions that do not apply.</p><form id="ccseo-blog-expert-form" data-project-id="${Number(project.id)}">${questions.map((item, index) => `<label class="ccseo-blog-question"><strong>${escapeHtml(item.question)}</strong>${item.why_it_matters ? `<span class="description">${renderAiText(item.why_it_matters)}</span>` : ''}<textarea rows="3" name="answer-${index}"></textarea></label>`).join('')}<label class="ccseo-blog-question"><strong>Anything else?</strong><textarea rows="5" name="additional">${escapeHtml(project.additional_input || '')}</textarea></label><p><button type="submit" class="button button-primary">Continue writing</button></p></form>`);
  }

  function openRevision(project) {
    openModal('Revise draft', `<p>Describe what should change and what should stay.</p><form id="ccseo-blog-revision-form" data-project-id="${Number(project.id)}"><textarea class="ccseo-blog-revision-feedback" name="feedback" rows="7" required></textarea><p><button type="submit" class="button button-primary">Revise draft</button></p></form>`);
  }

  function openImages(project) {
    openModal('Choose a featured image', `<div class="ccseo-blog-images">${(project.images || []).map((image) => `<div class="ccseo-blog-image-choice"><img src="${escapeHtml(image.url)}" alt=""><button type="button" class="button button-primary ccseo-blog-select-image" data-project-id="${Number(project.id)}" data-attachment-id="${Number(image.id)}">Use this image</button></div>`).join('')}</div>`);
  }

  function hasActiveWork() {
    return Boolean(state && ((state.topic_job && state.topic_job.job_id) || (state.projects || []).some((project) => ['queued', 'generating_questions', 'researching_sources', 'researching_competitors', 'researching', 'writing', 'editorial_review', 'natural_writing_edit', 'generating_images', 'revision_queued', 'revising'].includes(project.state))));
  }

  function schedulePolling() {
    clearTimeout(pollTimer);
    const working = hasActiveWork();
    pollTimer = setTimeout(async () => {
      try {
        acceptState(await api(working ? '/blog/tick' : '/blog/state', { method: working ? 'POST' : 'GET', body: working ? {} : undefined }));
      } catch (error) {
        notice(error.message, 'error');
      }
      schedulePolling();
    }, working ? 5000 : 30000);
  }

  async function activateMode(mode) {
    if (['expert_auto', 'full_auto'].includes(mode)) $('#ccseo-blog-auto-suggest').checked = true;
    $('#ccseo-blog-auto-pick').checked = mode === 'full_auto';
    if (state && state.settings) state.settings.mode = mode;
    renderModeBar();
    const result = await run(() => api('/blog/settings', { method: 'POST', body: settingsPayload(mode) }), `${modeLabel(mode)} selected. Starting Blog Writer…`);
    if (result) notice(`${modeLabel(mode)} is active. ${result.worker && result.worker.label || 'Blog Writer is ready.'}`, 'success');
    else await loadState().catch(() => {});
  }

  async function saveWizardSetup() {
    const selected = $('input[name="ccseo-blog-mode"]:checked');
    if (!selected) {
      notice('Choose On Demand, Expert Auto, or Full Auto first.', 'error');
      return;
    }
    const mode = selected.value;
    const payload = wizardSettingsPayload(mode);
    $('#ccseo-blog-setup').hidden = true;
    const result = await run(() => api('/blog/settings', { method: 'POST', body: payload }), 'Saving Blog Writer setup and checking the pipeline...');
    if (result) notice(`${modeLabel(mode)} is enabled. ${result.worker && result.worker.label || 'Blog Writer is ready.'}`, 'success');
    else await loadState().catch(() => {});
  }

  async function migrateBrowserToken() {
    const token = localStorage.getItem('cjg_cloud_site_token') || '';
    if (!token) return;
    localStorage.removeItem('cjg_cloud_site_token');
    try { await api('/blog/cloud-token', { method: 'POST', body: { site_token: token } }); } catch (error) { /* State rendering exposes the connection or worker error. */ }
  }

  document.addEventListener('click', async (event) => {
    const target = event.target;
    if (target.matches('[data-ccseo-tooltip]')) { event.preventDefault(); event.stopPropagation(); return; }
    if (target.matches('#ccseo-blog-open-setup, #ccseo-blog-open-setup-primary')) { renderSettings(); renderCreditEstimates(); $('#ccseo-blog-setup').hidden = false; $('#ccseo-blog-close-setup').focus(); }
    if (target.matches('#ccseo-blog-close-setup') || target === $('#ccseo-blog-setup')) { $('#ccseo-blog-setup').hidden = true; const opener = state && state.settings && state.settings.mode !== 'off' ? $('#ccseo-blog-open-setup') : $('#ccseo-blog-open-setup-primary'); if (opener) opener.focus(); }
    if (target.matches('#ccseo-blog-save-setup')) await saveWizardSetup();
    if (target.matches('[data-ccseo-modal-close]') || target === $('#ccseo-blog-modal')) closeModal();
    if (target.matches('#ccseo-blog-refresh-topics')) await run(() => api('/blog/topics/refresh', { method: 'POST', body: {} }), 'Researching new topic opportunities…');
    if (target.matches('#ccseo-blog-run-now, #ccseo-blog-worker-retry')) await run(() => api('/blog/tick', { method: 'POST', body: {} }), 'Checking every active Blog Writer task…');
    if (target.matches('.ccseo-blog-topic-approval')) await run(() => api(`/blog/topics/${target.dataset.topicKey}/approval`, { method: 'POST', body: { approved: target.dataset.approved !== '1' } }), target.dataset.approved === '1' ? 'Removing topic approval…' : 'Approving topic and checking the publishing plan…');
    if (target.matches('#ccseo-blog-create')) {
      const title = $('#ccseo-blog-topic').value.trim();
      if (!title) { notice('Enter a blog topic first.', 'error'); return; }
      const result = await run(() => api('/blog/projects', { method: 'POST', body: { mode: 'on_demand', topic: { title }, additional_input: $('#ccseo-blog-additional').value, ask_questions: $('#ccseo-blog-ask-questions').checked } }), 'Starting blog research…');
      if (result) { $('#ccseo-blog-topic').value = ''; $('#ccseo-blog-additional').value = ''; }
    }
    if (target.matches('.ccseo-blog-retry')) await run(() => api(`/blog/projects/${Number(target.dataset.projectId)}/retry`, { method: 'POST', body: {} }), 'Retrying this stage…');
    if (target.matches('.ccseo-blog-expert')) openExpert(projectById(target.dataset.projectId));
    if (target.matches('.ccseo-blog-revise')) openRevision(projectById(target.dataset.projectId));
    if (target.matches('.ccseo-blog-images-action')) openImages(projectById(target.dataset.projectId));
    if (target.matches('.ccseo-blog-select-image')) {
      const projectId = Number(target.dataset.projectId);
      const attachmentId = Number(target.dataset.attachmentId);
      closeModal();
      await run(() => api(`/blog/projects/${projectId}/image`, { method: 'POST', body: { attachment_id: attachmentId } }), 'Applying featured image…');
    }
    if (target.matches('.ccseo-blog-approve')) await run(() => api(`/blog/projects/${Number(target.dataset.projectId)}/approve`, { method: 'POST', body: {} }), 'Approving this blog…');
    if (target.matches('.ccseo-blog-delete')) {
      if (!window.confirm('Move this Blog Writer project and its WordPress draft to Trash?')) return;
      await run(() => api(`/blog/projects/${Number(target.dataset.projectId)}`, { method: 'DELETE', body: {} }), 'Moving blog to Trash…');
    }
  });

  document.addEventListener('change', async (event) => {
    const target = event.target;
    if (target.matches('input[name="ccseo-blog-mode"]')) { await activateMode(target.value); return; }
    if (target.matches('[data-blog-wizard-feature], #ccseo-blog-wizard-cadence')) { renderCreditEstimates(); return; }
    if (target.matches('[data-blog-setting]')) {
      if (target.matches('[data-blog-feature="expert_questions"]')) {
        $('#ccseo-blog-ask-questions').disabled = !target.checked;
        if (!target.checked) $('#ccseo-blog-ask-questions').checked = false;
      }
      renderCreditEstimates();
      queueSettingsSave(150);
    }
  });

  document.addEventListener('input', (event) => {
    if (event.target.matches('textarea[data-blog-setting], input[type="number"][data-blog-setting], input[type="time"][data-blog-setting]')) queueSettingsSave(700);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!$('#ccseo-blog-setup').hidden) { $('#ccseo-blog-setup').hidden = true; $('#ccseo-blog-open-setup').focus(); return; }
    if (!$('#ccseo-blog-modal').hidden) closeModal();
  });

  document.addEventListener('mouseover', (event) => {
    const target = event.target.closest && event.target.closest('[data-ccseo-tooltip]');
    if (target) showTooltip(target);
  });

  document.addEventListener('mouseout', (event) => {
    if (tooltipTarget && !tooltipTarget.contains(event.relatedTarget)) hideTooltip();
  });

  document.addEventListener('focusin', (event) => {
    if (event.target.matches('[data-ccseo-tooltip]')) showTooltip(event.target);
  });

  document.addEventListener('focusout', (event) => {
    if (event.target === tooltipTarget) hideTooltip(event.target);
  });

  document.addEventListener('scroll', positionTooltip, true);
  window.addEventListener('resize', positionTooltip);

  document.addEventListener('submit', async (event) => {
    if (event.target.matches('#ccseo-blog-expert-form')) {
      event.preventDefault();
      const form = event.target;
      const project = projectById(form.dataset.projectId);
      const answers = (project.expert_questions || []).map((item, index) => ({ question: item.question, answer: form.elements[`answer-${index}`].value }));
      const additionalInput = form.elements.additional.value;
      closeModal();
      await run(() => api(`/blog/projects/${Number(project.id)}/expert`, { method: 'POST', body: { answers, additional_input: additionalInput } }), 'Continuing research and writing…');
    }
    if (event.target.matches('#ccseo-blog-revision-form')) {
      event.preventDefault();
      const form = event.target;
      const projectId = Number(form.dataset.projectId);
      const feedback = form.elements.feedback.value;
      closeModal();
      await run(() => api(`/blog/projects/${projectId}/revision`, { method: 'POST', body: { feedback } }), 'Starting requested revisions…');
    }
  });

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      await migrateBrowserToken();
      await loadState();
      const mode = state.settings && state.settings.mode;
      if (['expert_auto', 'full_auto'].includes(mode)) await run(() => api('/blog/tick', { method: 'POST', body: {} }), 'Resuming Blog Writer…');
    } catch (error) {
      renderStatusLoadError();
      notice(error.message, 'error');
    }
  });
})();
