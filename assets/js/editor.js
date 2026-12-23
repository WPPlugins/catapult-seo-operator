(function(wp, config){
	'use strict';
	if (!wp || !config || !config.post_id) return;

	const h = wp.element.createElement;
	const { useEffect, useMemo, useState } = wp.element;
	const { Button, CheckboxControl, Notice, Spinner, TextControl, TextareaControl } = wp.components;
	const TITLE_MAX = parseInt(config.yoast && config.yoast.title_max, 10) || 55;
	const DESC_MAX = parseInt(config.yoast && config.yoast.metadesc_max, 10) || 155;
	const MARKER_START = '<!-- cc-seo-operator:start -->';
	const MARKER_END = '<!-- cc-seo-operator:end -->';
	const STORAGE = {
		mode: 'cjg_cloud_ai_mode', effort: 'cjg_cloud_ai_effort',
		openaiSession: 'cjg_openai_session_handle'
	};

	if (wp.apiFetch && wp.apiFetch.use && wp.apiFetch.createNonceMiddleware) {
		wp.apiFetch.use(wp.apiFetch.createNonceMiddleware(config.rest.nonce));
	}

	function api(path, method, data){
		return wp.apiFetch({ path, method: method || 'GET', data: data || undefined });
	}

	function lengthOf(value){ return Array.from(String(value || '')).length; }
	function normalizeSpace(value){ return String(value || '').replace(/\s+/g, ' ').trim(); }
	function stripContent(value){
		const doc = new DOMParser().parseFromString(String(value || ''), 'text/html');
		doc.querySelectorAll('script,style,noscript').forEach((node) => node.remove());
		return normalizeSpace(doc.body ? doc.body.textContent : '');
	}
	function extractResponseText(data){
		if (data && typeof data.output_text === 'string') return data.output_text;
		if (data && Array.isArray(data.output)) return data.output.map((part) => part.content && part.content[0] ? part.content[0].text || '' : '').join('\n');
		return data && data.choices && data.choices[0] ? data.choices[0].message.content || '' : '';
	}
	function extractJson(value){
		let text = String(value || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
		const script = text.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i);
		if (script) text = script[1].trim();
		return JSON.parse(text);
	}
	function jsonScript(obj){
		return '<script type="application/ld+json" id="cc-seo-operator" data-catapult-jsonld="1">\n' + JSON.stringify(obj, null, 2) + '\n</script>';
	}
	function scriptJson(script){
		if (!script) return '';
		try { return JSON.stringify(extractJson(script), null, 2); } catch (e) { return ''; }
	}
	function nodesFromJson(obj){
		if (obj && Array.isArray(obj['@graph'])) return obj['@graph'];
		const node = Object.assign({}, obj || {});
		delete node['@context'];
		return Object.keys(node).length ? [node] : [];
	}
	function mergeJsonLd(base, localBusiness){
		if (!localBusiness) return base;
		return { '@context': 'https://schema.org', '@graph': nodesFromJson(base).concat(nodesFromJson(localBusiness)) };
	}
	function applyScriptToContent(content, script){
		const fenced = MARKER_START + '\n' + script + '\n' + MARKER_END;
		const markerPattern = /<!--\s*(?:cc-seo-operator|catapult-jsonld-cloud):start\s*-->[\s\S]*?<!--\s*(?:cc-seo-operator|catapult-jsonld-cloud):end\s*-->/i;
		if (markerPattern.test(content)) return String(content).replace(markerPattern, fenced);
		return String(content || '').replace(/\s+$/, '') + '\n\n' + fenced + '\n';
	}

	function currentTitle(fallback){
		try {
			const editor = wp.data.select('core/editor');
			const title = editor && editor.getEditedPostAttribute ? editor.getEditedPostAttribute('title') : '';
			if (title) return normalizeSpace(title);
		} catch (e) {}
		const classic = document.getElementById('title');
		return classic && classic.value ? classic.value : fallback || '';
	}
	function isBlockEditor(){ return document.body.classList.contains('block-editor-page'); }
	function currentContent(context){
		if (context.external_editor) return context.rendered_html || context.raw_content || '';
		if (isBlockEditor()) {
			const editor = wp.data.select('core/editor');
			if (editor && editor.getEditedPostContent) return editor.getEditedPostContent();
		}
		if (window.tinyMCE && window.tinyMCE.get('content')) return window.tinyMCE.get('content').getContent();
		const field = document.getElementById('content');
		return field ? field.value : context.raw_content || '';
	}
	function setClassicContent(content){
		const field = document.getElementById('content');
		if (field) {
			field.value = content;
			field.dispatchEvent(new Event('input', { bubbles: true }));
			field.dispatchEvent(new Event('change', { bubbles: true }));
		}
		if (window.tinyMCE && window.tinyMCE.get('content')) {
			window.tinyMCE.get('content').setContent(content);
			window.tinyMCE.get('content').fire('change');
		}
	}

	function aiMode(){ return localStorage.getItem(STORAGE.mode) === 'cloud' ? 'cloud' : 'local'; }
	function aiEffort(){
		const value = localStorage.getItem(STORAGE.effort);
		return ['minimal', 'standard', 'max'].includes(value) ? value : 'standard';
	}
	function localModel(){
		if (aiEffort() === 'minimal') return { model: 'gpt-5.4-mini', reasoning: { effort: 'minimal' } };
		if (aiEffort() === 'max') return { model: 'gpt-5.5', reasoning: { effort: 'high' } };
		return { model: 'gpt-5.5', reasoning: { effort: 'low' } };
	}
	function openAiSessionHandle(){
		let handle = sessionStorage.getItem(STORAGE.openaiSession) || '';
		if (!/^[A-Za-z0-9_-]{32,128}$/.test(handle)) {
			const bytes = new Uint8Array(24);
			window.crypto.getRandomValues(bytes);
			handle = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
			sessionStorage.setItem(STORAGE.openaiSession, handle);
		}
		return handle;
	}
	async function localGenerate(prompt){
		const data = await api('/cc-seo-operator/v1/client-openai/responses', 'POST', {
			session_handle: openAiSessionHandle(),
			request: Object.assign(localModel(), { input: [{ role: 'user', content: prompt }] })
		});
		const text = extractResponseText(data);
		if (!text.trim()) throw new Error('The model returned an empty response.');
		return text;
	}
	async function cloudJob(feature, payload, context){
		const result = await api('/cc-seo-operator/v1/cloud/request', 'POST', {
			method: 'POST',
			path: '/v1/jobs',
			body: { feature_key: feature, effort: aiEffort(), payload, client_context: context || {} }
		});
		return result.output || {};
	}
	function basePayload(context, title, text){
		return {
			site: { name: config.site.name, url: config.site.url },
			post: { id: config.post_id, title, type: context.post_type, url: context.permalink || '' },
			content: { text: String(text || '').slice(0, 50000), html: '' }
		};
	}
	async function generateJsonLd(context, title, text, includeLocalBusiness){
		let base;
		if (aiMode() === 'cloud') {
			const payload = basePayload(context, title, text);
			payload.prompt_guidance = 'Generate conservative, page-specific Schema.org JSON-LD grounded only in the supplied content.';
			const output = await cloudJob(context.post_type === 'post' ? 'jsonld_post' : 'jsonld_page', payload, { wp_post_id: config.post_id, title, post_type: context.post_type, url: context.permalink || '' });
			base = output.jsonld;
			if (!base) throw new Error('Cloud response did not include JSON-LD.');
		} else {
			const prompt = 'Return only one valid application/ld+json script. Generate conservative Schema.org JSON-LD for this ' + context.post_type + '. Include @context, @type, inLanguage, description, and keywords. Do not invent facts.\n\nTITLE\n' + title + '\n\nCONTENT\n' + text;
			base = extractJson(await localGenerate(prompt));
		}
		if (includeLocalBusiness && context.post_type === 'page') {
			let local;
			if (aiMode() === 'cloud') {
				const payload = basePayload(context, title, text);
				payload.prompt_guidance = 'Generate a conservative LocalBusiness node only when supported by the supplied content. Do not invent contact or address details.';
				const output = await cloudJob('jsonld_local_business', payload, { wp_post_id: config.post_id, title, post_type: 'page', url: context.permalink || '' });
				local = output.jsonld;
			} else {
				local = extractJson(await localGenerate('Return only valid LocalBusiness JSON-LD grounded in this content. Do not invent missing facts.\n\n' + text));
			}
			base = mergeJsonLd(base, local);
		}
		return base;
	}
	async function generateMetadata(context, title, text){
		if (aiMode() === 'cloud') {
			const payload = basePayload(context, title, text);
			payload.count = 4;
			const keyphrases = await cloudJob('yoast_keyphrases', payload, { wp_post_id: config.post_id, title, post_type: context.post_type });
			const focus = keyphrases.keyphrases && keyphrases.keyphrases[0] ? String(keyphrases.keyphrases[0]) : '';
			const descPayload = basePayload(context, title, text);
			descPayload.focus_keyphrase = focus;
			descPayload.count = 4;
			const descriptions = await cloudJob('yoast_metadesc', descPayload, { wp_post_id: config.post_id, title, post_type: context.post_type });
			return { focus, description: descriptions.meta_descriptions && descriptions.meta_descriptions[0] ? String(descriptions.meta_descriptions[0]) : '' };
		}
		const prompt = 'Return only JSON with this shape: {"focus_keyphrase":"...","meta_description":"..."}. Choose one specific focus keyphrase and write a compelling meta description of at most ' + DESC_MAX + ' characters that naturally includes it. Do not make unsupported claims.\n\nTITLE\n' + title + '\n\nCONTENT\n' + text.slice(0, 12000);
		const result = extractJson(await localGenerate(prompt));
		return { focus: String(result.focus_keyphrase || ''), description: String(result.meta_description || '').slice(0, DESC_MAX) };
	}

	function syncYoastFields(focus, title, description){
		try {
			const actions = wp.data.dispatch('yoast-seo/editor');
			if (actions) {
				if (typeof actions.setFocusKeyword === 'function') actions.setFocusKeyword(focus);
				if (typeof actions.updateData === 'function') actions.updateData({ title, description });
				else {
					if (typeof actions.setSeoTitle === 'function') actions.setSeoTitle(title);
					if (typeof actions.setDescription === 'function') actions.setDescription(description);
				}
				if (typeof actions.runAnalysis === 'function') actions.runAnalysis();
			}
		} catch (e) {}
		[
			['hidden_wpseo_focuskw', focus], ['yoast_wpseo_focuskw', focus],
			['hidden_wpseo_title', title], ['yoast_wpseo_title', title],
			['hidden_wpseo_metadesc', description], ['yoast_wpseo_metadesc', description]
		].forEach(([id, value]) => {
			const field = document.getElementById(id);
			if (!field) return;
			field.value = value;
			field.dispatchEvent(new Event('input', { bubbles: true }));
			field.dispatchEvent(new Event('change', { bubbles: true }));
		});
		if (window.YoastSEO && window.YoastSEO.app && typeof window.YoastSEO.app.refresh === 'function') window.YoastSEO.app.refresh();
	}

	function App(){
		const [context, setContext] = useState(null);
		const [busy, setBusy] = useState(false);
		const [status, setStatus] = useState('');
		const [error, setError] = useState('');
		const [json, setJson] = useState('');
		const [includeLocal, setIncludeLocal] = useState(false);
		const [focus, setFocus] = useState('');
		const [seoTitle, setSeoTitle] = useState('');
		const [resolvedTitle, setResolvedTitle] = useState('');
		const [description, setDescription] = useState('');
		const [liveTitle, setLiveTitle] = useState('');

		useEffect(() => {
			api('/cc-seo-operator/v1/editor/context/' + config.post_id).then((data) => {
				setContext(data); setJson(scriptJson(data.jsonld_script));
				setFocus(data.yoast.focus_keyphrase || ''); setSeoTitle(data.yoast.seo_title || '');
				setResolvedTitle(data.yoast.resolved_title || ''); setDescription(data.yoast.meta_desc || '');
			}).catch((e) => setError(e.message));
		}, []);

		useEffect(() => {
			setLiveTitle(currentTitle(context ? context.title : ''));
			if (isBlockEditor() && wp.data && wp.data.subscribe) {
				let previous = currentTitle(context ? context.title : '');
				return wp.data.subscribe(() => {
					const next = currentTitle(context ? context.title : '');
					if (next !== previous) { previous = next; setLiveTitle(next); }
				});
			}
			const field = document.getElementById('title');
			if (!field) return undefined;
			const update = () => setLiveTitle(field.value || '');
			field.addEventListener('input', update);
			return () => field.removeEventListener('input', update);
		}, [context]);

		useEffect(() => {
			if (!context || !context.yoast_active) return undefined;
			const timer = window.setTimeout(() => {
				api('/cc-seo-operator/v1/yoast/preview/' + config.post_id, 'POST', { title: seoTitle, post_title: liveTitle || context.title })
					.then((data) => setResolvedTitle(data.resolved_title || '')).catch(() => setResolvedTitle('Preview unavailable'));
			}, 250);
			return () => window.clearTimeout(timer);
		}, [seoTitle, liveTitle, context]);

		const titleOver = lengthOf(resolvedTitle) > TITLE_MAX;
		const descOver = lengthOf(description) > DESC_MAX;
		const provider = aiMode() === 'cloud' ? 'Catapult Cloud' : 'Client API Key';

		async function runJson(){
			setBusy(true); setError(''); setStatus('Generating JSON-LD with ' + provider + '...');
			try {
				const content = currentContent(context);
				const text = stripContent(content);
				if (text.length < 5) throw new Error('No usable page content was found.');
				const result = await generateJsonLd(context, currentTitle(context.title), text, includeLocal);
				setJson(JSON.stringify(result, null, 2)); setStatus('JSON-LD ready for review.');
			} catch (e) { setError(e.message); setStatus(''); }
			setBusy(false);
		}

		async function applyJson(){
			setBusy(true); setError('');
			try {
				const obj = JSON.parse(json);
				const script = jsonScript(obj);
				if (context.external_editor) {
					await api('/cc-seo-operator/v1/update/' + config.post_id, 'POST', { script });
					setStatus('JSON-LD saved. The externally managed body was not redrawn.');
				} else {
					const updated = applyScriptToContent(currentContent(context), script);
					if (isBlockEditor()) {
						const blocks = wp.blocks && wp.blocks.parse ? wp.blocks.parse(updated) : null;
						const blockActions = wp.data.dispatch('core/block-editor');
						if (blocks && blockActions && typeof blockActions.resetBlocks === 'function') blockActions.resetBlocks(blocks);
						else wp.data.dispatch('core/editor').editPost({ content: updated });
					}
					else setClassicContent(updated);
					setStatus('JSON-LD applied to the editor. Update or publish the page to save it.');
				}
			} catch (e) { setError(e.message || 'JSON-LD must be valid JSON.'); }
			setBusy(false);
		}

		async function runMetadata(){
			setBusy(true); setError(''); setStatus('Generating metadata with ' + provider + '...');
			try {
				const result = await generateMetadata(context, currentTitle(context.title), stripContent(currentContent(context)));
				setFocus(result.focus); setDescription(result.description); setStatus('Metadata suggestions ready for review.');
			} catch (e) { setError(e.message); setStatus(''); }
			setBusy(false);
		}

		async function saveMetadata(){
			setBusy(true); setError('');
			try {
				const result = await api('/cc-seo-operator/v1/yoast/update/' + config.post_id, 'POST', { focus_keyphrase: focus, title: seoTitle, meta_desc: description });
				if (!result || !result.ok) throw new Error('Yoast did not confirm the update.');
				syncYoastFields(focus, seoTitle, description);
				setStatus('Yoast metadata saved and synchronized with the shown Yoast fields.');
			} catch (e) { setError(e.message); }
			setBusy(false);
		}

		if (!context) return error ? h(Notice, { status: 'error', isDismissible: false }, error) : h(Spinner);
		return h('div', { className: 'ccseo-editor-panel' },
			h('div', { className: 'ccseo-editor-provider' }, 'AI mode: ', h('strong', null, provider)),
			error && h(Notice, { status: 'error', isDismissible: true, onRemove: () => setError('') }, error),
			status && h(Notice, { status: 'info', isDismissible: true, onRemove: () => setStatus('') }, status),
			h('section', { className: 'ccseo-editor-section' },
				h('h3', null, 'On-page JSON-LD'),
				context.external_editor && h('p', { className: 'description' }, 'This body is managed externally. JSON-LD will be saved without redrawing the body here.'),
				context.post_type === 'page' && h(CheckboxControl, { label: 'Include LocalBusiness when supported', checked: includeLocal, onChange: setIncludeLocal }),
				h('div', { className: 'ccseo-editor-actions' },
					h(Button, { variant: 'secondary', disabled: busy, onClick: runJson }, json ? 'Regenerate' : 'Generate'),
					h(Button, { variant: 'primary', disabled: busy || !json || !config.flags.unfiltered_html, onClick: applyJson }, 'Apply JSON-LD')
				),
				!config.flags.unfiltered_html && h('p', { className: 'ccseo-editor-error' }, 'Your role cannot save script tags.'),
				h(TextareaControl, { label: 'JSON-LD', rows: 9, value: json, onChange: setJson, spellCheck: false })
			),
			context.yoast_active && h('section', { className: 'ccseo-editor-section' },
				h('h3', null, 'Yoast metadata'),
				h(Button, { variant: 'secondary', disabled: busy, onClick: runMetadata }, 'Generate metadata'),
				h(TextControl, { label: 'Focus keyphrase', value: focus, onChange: setFocus }),
				h(TextControl, { label: 'SEO title template', value: seoTitle, onChange: setSeoTitle }),
				h('div', { className: 'ccseo-title-preview' }, h('strong', null, 'Preview: '), resolvedTitle || '—'),
				h('div', { className: titleOver ? 'ccseo-count is-over' : 'ccseo-count' }, lengthOf(resolvedTitle) + '/' + TITLE_MAX + ' characters'),
				h(TextareaControl, { label: 'Meta description', rows: 3, value: description, onChange: setDescription }),
				h('div', { className: descOver ? 'ccseo-count is-over' : 'ccseo-count' }, lengthOf(description) + '/' + DESC_MAX + ' characters'),
				h(Button, { variant: 'primary', disabled: busy, onClick: saveMetadata }, 'Save metadata')
			),
			busy && h('div', { className: 'ccseo-editor-busy' }, h(Spinner), ' Working...')
		);
	}

	const classicRoot = document.getElementById('ccseo-classic-editor-root');
	if (classicRoot) wp.element.render(h(App), classicRoot);

	if (isBlockEditor() && wp.plugins && wp.editPost && wp.editPost.PluginDocumentSettingPanel) {
		wp.plugins.registerPlugin('cc-seo-operator-editor', {
			render: function(){
				return h(wp.editPost.PluginDocumentSettingPanel, { name: 'cc-seo-operator', title: 'Catapult SEO', className: 'ccseo-document-panel' }, h(App));
			}
		});
	}
})(window.wp, window.CC_SEO_EDITOR);
