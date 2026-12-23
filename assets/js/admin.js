/**
 * Prune JSON-LD to avoid Search Console "missing field" errors/warnings,
 * but NEVER drop nodes your verifier requires.
 *
 * Defaults:
 *  - protectedTypes: ['Article','BlogPosting']  // never removed
 *  - neverDropTopLevel: true                    // if single-node would be dropped, keep original
 *
 * Other toggles:
 *  - removeProductWithoutQualifiers: true       // drop Product lacking all of: offers | review | aggregateRating
 *  - removeEventWithCommonWarnings: true        // drop Event missing organizer/performer/eventStatus/image/location.address
 */
function fixJsonLdForSearchConsole(input, {
	protectedTypes = ['Article', 'BlogPosting'],
	neverDropTopLevel = true,
	removeProductWithoutQualifiers = true,
	removeEventWithCommonWarnings = true,
} = {}) {
	const clone = JSON.parse(JSON.stringify(input));

	const asArray = (v) => (Array.isArray(v) ? v : v != null ? [v] : []);
	const getTypes = (node) => {
		const t = node && node['@type'];
		if (!t) return [];
		return Array.isArray(t) ? t.map(String) : [String(t)];
	};
	const get = (obj, path) => {
		if (!obj) return undefined;
		const parts = path.split('.');
		let cur = obj;
		for (const p of parts) {
			if (cur == null) return undefined;
			cur = cur[p];
		}
		return cur;
	};
	const hasAll = (obj, fields) => fields.every((f) => get(obj, f) != null);
	const hasAny = (obj, fields) => fields.some((f) => get(obj, f) != null);
	const isProtected = (node) => {
		const types = getTypes(node);
		return types.some((t) => protectedTypes.includes(t));
	};

	const validators = {
		Offer: (n) => hasAll(n, ['price', 'priceCurrency']),
		AggregateRating: (n) => get(n, 'ratingValue') != null && hasAny(n, ['reviewCount', 'ratingCount']),
		Review: (n) => get(n, 'author') != null && get(n, 'reviewRating.ratingValue') != null,
		ListItem: (n) => hasAll(n, ['position', 'name', 'item']),
		VideoObject: (n) => get(n, 'thumbnailUrl') != null,
		Event_required: (n) => hasAll(n, ['startDate', 'location']),
		Event_softWarningsPresent(n) {
			const missingOrganizer = get(n, 'organizer') == null;
			const missingPerformer = get(n, 'performer') == null && get(n, 'performers') == null;
			const missingEventStatus = get(n, 'eventStatus') == null;
			const missingImage = get(n, 'image') == null;
			const loc = get(n, 'location');
			const missingAddress = !loc || (typeof loc === 'object' && get(loc, 'address') == null);
			return (missingOrganizer || missingPerformer || missingEventStatus || missingImage || missingAddress);
		},
	};

	function pruneNode(node, parentType = null) {
		if (node == null || typeof node !== 'object') return node;

		// Recurse first
		for (const key of Object.keys(node)) {
			const val = node[key];
			if (Array.isArray(val)) {
				const cleaned = [];
				for (const item of val) {
					const pruned = pruneNode(item, getTypes(node)[0] || parentType);
					if (pruned != null) cleaned.push(pruned);
				}
				if (cleaned.length) node[key] = cleaned;
				else delete node[key];
			} else if (val && typeof val === 'object') {
				const pruned = pruneNode(val, getTypes(node)[0] || parentType);
				if (pruned == null) delete node[key];
				else node[key] = pruned;
			}
		}

		const types = getTypes(node);
		const protectedHere = isProtected(node);

		// BreadcrumbList: prune bad items; if none remain and node isn't protected, drop
		if (types.includes('BreadcrumbList')) {
			const items = asArray(node.itemListElement).filter(Boolean);
			const kept = items.filter((li) => li && typeof li === 'object' && validators.ListItem(li));
			if (kept.length) node.itemListElement = kept;
			else if (!protectedHere) return null;
			else delete node.itemListElement; // keep protected node but remove empty child
		}

		// FAQPage: drop Questions without acceptedAnswer; if none remain and not protected, drop
		if (types.includes('FAQPage')) {
			const q = asArray(node.mainEntity).filter((x) => x && typeof x === 'object');
			const kept = q.filter((question) => get(question, 'acceptedAnswer') != null);
			if (kept.length) node.mainEntity = kept;
			else if (!protectedHere) return null;
			else delete node.mainEntity;
		}

		// Product: prune children; optionally remove product if no qualifiers—unless protected
		if (types.includes('Product')) {
			if (node.offers != null) {
				const offersArr = asArray(node.offers).filter(Boolean);
				const keptOffers = offersArr.filter((offer) => {
					const ts = getTypes(offer);
					if (ts.includes('Offer')) return validators.Offer(offer);
					if (ts.includes('AggregateOffer')) {
						const hasLowPrice = get(offer, 'lowPrice') != null && get(offer, 'priceCurrency') != null;
						const subOffers = asArray(offer.offers || offer.offer).filter(Boolean);
						const validSubs = subOffers.filter((so) => getTypes(so).includes('Offer') && validators.Offer(so));
						if (validSubs.length) offer.offers = validSubs;
						return hasLowPrice || validSubs.length > 0;
					}
					return validators.Offer(offer);
				});
				if (keptOffers.length) node.offers = keptOffers.length === 1 ? keptOffers[0] : keptOffers;
				else delete node.offers;
			}

			if (node.aggregateRating && !validators.AggregateRating(node.aggregateRating)) {
				delete node.aggregateRating;
			}

			if (node.review != null) {
				const reviews = asArray(node.review).filter(Boolean);
				const kept = reviews.filter((r) => validators.Review(r));
				if (kept.length) node.review = kept.length === 1 ? kept[0] : kept;
				else delete node.review;
			}

			if (removeProductWithoutQualifiers && !protectedHere) {
				const hasAnyQualifying = node.offers != null || node.review != null || node.aggregateRating != null;
				if (!hasAnyQualifying) return null;
			}
		}

		// Standalone child validators (drop only if not protected)
		if (types.includes('VideoObject') && !validators.VideoObject(node) && !protectedHere) return null;
		if (types.includes('Event') && !validators.Event_required(node) && !protectedHere) return null;
		if (types.includes('Review') && !validators.Review(node) && !protectedHere) return null;
		if (types.includes('AggregateRating') && !validators.AggregateRating(node) && !protectedHere) return null;
		if (types.includes('Offer') && !validators.Offer(node) && !protectedHere) return null;

		// Event soft-warning silencer (optional) — never drop if protected
		if (types.includes('Event') && removeEventWithCommonWarnings && !protectedHere) {
			if (validators.Event_softWarningsPresent(node)) return null;
		}

		// Do NOT enforce Article/BlogPosting minimums here—those types are protected by default.
		return node;
	}

	// Entry: @graph vs single node
	if (Array.isArray(clone['@graph'])) {
		const kept = [];
		for (const n of clone['@graph']) {
			const pruned = pruneNode(n);
			// If prune returned null BUT node is protected, keep original node
			if (pruned == null && isProtected(n)) kept.push(n);
			else if (pruned != null) kept.push(pruned);
		}
		clone['@graph'] = kept;
		return clone;
	} else {
		const pruned = pruneNode(clone);
		if (pruned == null && neverDropTopLevel) {
			// keep original single-node payload intact to satisfy verifier
			return input;
		}
		return pruned == null ? { '@context': clone['@context'] || 'https://schema.org', '@graph': [] } : pruned;
	}
}



(function($){
	const API = {
		root: CC_SEO_OPERATOR.rest.root.replace(/\/$/, ""),
		nonce: CC_SEO_OPERATOR.rest.nonce
	};

	const ADMIN_PAGE = (CC_SEO_OPERATOR.admin && CC_SEO_OPERATOR.admin.page) ? String(CC_SEO_OPERATOR.admin.page) : 'catapult-seo-operator';
	const MARKERS = CC_SEO_OPERATOR.markers;
	const HAS_UNFILTERED = !!CC_SEO_OPERATOR.flags.unfiltered_html;

	// Yoast UI config (localized from PHP)
	const YOAST_CFG = (CC_SEO_OPERATOR.yoast || {});
	const YOAST_ACTIVE = !!YOAST_CFG.active;
	const YOAST_TITLE_MAX = parseInt(YOAST_CFG.title_max, 10) || 55;
	const YOAST_METADESC_MAX = parseInt(YOAST_CFG.metadesc_max, 10) || 155;
	const YOAST_KEYPHRASE_COUNT_DEFAULT = 4;
	const YOAST_KEYPHRASE_COUNT_MIN = 4;
	const YOAST_KEYPHRASE_COUNT_MAX = 20;
	const YOAST_KEYPHRASE_COUNT_STEP = 4;
	const SITE_NAME = (CC_SEO_OPERATOR.site && CC_SEO_OPERATOR.site.name) ? String(CC_SEO_OPERATOR.site.name) : '';
	const SITE_HOME_URL = (CC_SEO_OPERATOR.site && CC_SEO_OPERATOR.site.home_url) ? String(CC_SEO_OPERATOR.site.home_url) : `${window.location.origin}/`;
	const SITE_ADMIN_URL = (CC_SEO_OPERATOR.site && CC_SEO_OPERATOR.site.admin_url) ? String(CC_SEO_OPERATOR.site.admin_url) : `${window.location.origin}/wp-admin/`;
	const SCHEMA_ASSET_URL = (CC_SEO_OPERATOR.assets && CC_SEO_OPERATOR.assets.schema) ? String(CC_SEO_OPERATOR.assets.schema) : '';
	const JSONLD_KEYWORDS = new Set(['@context', '@graph', '@id', '@index', '@language', '@list', '@reverse', '@set', '@type', '@value']);

	// UI and runtime state.
	let OPENAI_KEY = null;
	const STORED_AI_MODE = localStorage.getItem('cjg_cloud_ai_mode');
	const INITIAL_AI_MODE = CC_SEO_OPERATOR.ui && CC_SEO_OPERATOR.ui.ai_mode === 'cloud' ? 'cloud' : 'local';
	let AI_MODE = ['local', 'cloud'].includes(STORED_AI_MODE) ? STORED_AI_MODE : INITIAL_AI_MODE;
	let AI_EFFORT = normalizeAiEffort(localStorage.getItem('cjg_cloud_ai_effort'));
	let ACTIVE_FEATURE = normalizeFeature(localStorage.getItem('cjg_operator_feature'));
	let ACTIVE_CONTENT_TYPE = normalizeContentType(localStorage.getItem('cjg_operator_content_type'));
	let schemaRuntimePromise = null;
	let textEditViewMode = 'rendered';
	let currentTextEditItem = null;
	let textEditQueue = [];
	let jsonLdBatchRunning = { page: false, post: false };
	let textEditBatchRunning = { page: false, post: false };
	let internalLinkBatchRunning = { page: false, post: false };
	let yoastCommitBatchRunning = { page: false, post: false };
	let internalLinkCatalogPromise = null;
	let internalLinkCatalog = null;
	let approvalCache = [];

	const CLOUD_STORAGE = {
		siteToken: 'cjg_cloud_site_token',
		account: 'cjg_cloud_account',
		site: 'cjg_cloud_site',
		openaiKey: 'cjg_cloud_openai_key',
		rememberKey: 'cjg_cloud_remember_key'
	};
	const CLOUD_DEFAULT_API_BASE = (CC_SEO_OPERATOR.cloud && CC_SEO_OPERATOR.cloud.api_base)
		? String(CC_SEO_OPERATOR.cloud.api_base)
		: 'https://api.launchcatapult.com';
	const OPENAI_SESSION_HANDLE_STORAGE = 'cjg_openai_session_handle';
	let CLOUD_CONNECTED = false;
	let CLOUD_STATUS_RESOLVED = false;
	let CLOUD_ACCOUNT = null;
	let CLOUD_SITE = null;
	let CONNECT_POPUP = null;
	let CONNECT_STATE = '';
	const CLOUD_FEATURE_BY_SCHEMA_NAME = {
		page_text_edits: 'text_edit'
	};

	const APPROVAL_REVIEW_REQUIRED_MESSAGE = 'Please make sure to review all changes and either accept or reject them.';

	const TEXT_EDIT_DEFAULT_GUIDANCE = 'revising for SEO optimization based on the focus keyphrase and closely related search terms supported by the existing page content. Avoid keyword stuffing or awkward repetition; use keyphrases naturally and only where they improve clarity and relevance. Preserve the page\'s voice, meaning, and structure. Do not invent or add facts, offers, claims, locations, credentials, pricing, or other information not already present. If the page is thin, expand it only when you can do so naturally without overhauling the content, and only using information already on the page. Aim for at least 200 words when feasible, but do not add filler just to reach a word count.';
	const TEXT_EDIT_SEGMENT_SELECTOR = 'h1,h2,h3,h4,h5,h6,p,li,blockquote,figcaption,summary,td,th,dt,dd,button,a';
	const TEXT_EDIT_BLOCK_SELECTOR = 'h1,h2,h3,h4,h5,h6,p,li,blockquote,figcaption,summary,td,th,dt,dd';
	const TEXT_EDIT_EXCLUDED_SELECTOR = 'script,style,noscript,template,code,pre,svg,iframe';
	const TEXT_EDIT_PROTECTED_TOKEN_RE = /(\[[^\]]+\]|\{\{[\s\S]*?\}\}|<%[\s\S]*?%>)/g;
	const INTERNAL_LINK_DEFAULT_TARGET = 3;
	const INTERNAL_LINK_ALLOWED_RAW_TAGS = new Set(['p', 'li', 'blockquote', 'figcaption', 'summary', 'td', 'dd']);
	const INTERNAL_LINK_GENERIC_ANCHORS = new Set(['click here', 'learn more', 'read more', 'here', 'this page', 'this article', 'this post']);
	const INTERNAL_LINK_CATALOG_STAGGER_MS = 250;
	const INTERNAL_LINK_SUMMARY_MAX_ATTEMPTS = 5;
	const INTERNAL_LINK_RATE_LIMIT_BASE_PAUSE_MS = 15000;
	const INTERNAL_LINK_RATE_LIMIT_MAX_PAUSE_MS = 120000;
	const TEXT_EDIT_SCHEMA = {
		type: 'object',
		additionalProperties: false,
		properties: {
			summary: { type: 'string' },
			edits: {
				type: 'array',
				items: {
					type: 'object',
					additionalProperties: false,
					properties: {
						segment_id: { type: 'string' },
						reason: { type: 'string' },
						original_fragment: { type: 'string' },
						proposed_fragment: { type: 'string' }
					},
					required: ['segment_id', 'reason', 'original_fragment', 'proposed_fragment']
				}
			}
		},
		required: ['summary', 'edits']
	};

	function toArray(value){
		return Array.isArray(value) ? value : value != null ? [value] : [];
	}

	function normalizeSchemaTerm(value){
		if (typeof value !== 'string') return '';
		const trimmed = value.trim();
		if (!trimmed) return '';
		if (trimmed.startsWith('schema:')) return trimmed.slice(7);
		if (trimmed.startsWith('https://schema.org/')) return trimmed.slice('https://schema.org/'.length);
		if (trimmed.startsWith('http://schema.org/')) return trimmed.slice('http://schema.org/'.length);
		return trimmed;
	}

	function formatPath(parts){
		if (!Array.isArray(parts) || !parts.length) return '(root)';
		return parts.reduce((out, part) => {
			if (typeof part === 'number') return `${out}[${part}]`;
			return out ? `${out}.${part}` : String(part);
		}, '');
	}

	function stableStringifyForCompare(value){
		if (Array.isArray(value)) {
			return `[${value.map((item) => stableStringifyForCompare(item)).join(',')}]`;
		}
		if (value && typeof value === 'object') {
			const keys = Object.keys(value).sort();
			return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringifyForCompare(value[key])}`).join(',')}}`;
		}
		return JSON.stringify(value);
	}

	function hasMeaningfulJsonLd(value){
		if (!value) return false;
		if (Array.isArray(value)) return value.some((item) => hasMeaningfulJsonLd(item));
		if (typeof value !== 'object') return false;
		if (Array.isArray(value['@graph'])) return value['@graph'].some((item) => hasMeaningfulJsonLd(item));
		return Object.keys(value).some((key) => !key.startsWith('@'));
	}

	function buildSchemaRuntime(spec){
		const classParents = (spec && spec.class_parents && typeof spec.class_parents === 'object') ? spec.class_parents : {};
		const explicitDataTypes = new Set(Array.isArray(spec && spec.data_types) ? spec.data_types : []);
		const properties = (spec && spec.properties && typeof spec.properties === 'object') ? spec.properties : {};
		const enumerationMembers = (spec && spec.enumeration_members && typeof spec.enumeration_members === 'object') ? spec.enumeration_members : {};
		const knownTypes = new Set(Object.keys(classParents));
		const knownProperties = new Set(Object.keys(properties));
		const ancestorCache = new Map();
		const allowedPropertyCache = new Map();

		function getAncestors(type){
			if (!type || !knownTypes.has(type)) return new Set();
			if (ancestorCache.has(type)) return ancestorCache.get(type);

			const out = new Set();
			(Array.isArray(classParents[type]) ? classParents[type] : []).forEach((parent) => {
				if (!knownTypes.has(parent)) return;
				out.add(parent);
				getAncestors(parent).forEach((ancestor) => out.add(ancestor));
			});

			ancestorCache.set(type, out);
			return out;
		}

		function isKnownType(type){
			return !!type && knownTypes.has(type);
		}

		function isDataType(type){
			if (!isKnownType(type)) return false;
			if (explicitDataTypes.has(type)) return true;
			for (const ancestor of getAncestors(type)) {
				if (explicitDataTypes.has(ancestor)) return true;
			}
			return false;
		}

		function isEnumerationType(type){
			if (!isKnownType(type)) return false;
			return type === 'Enumeration' || getAncestors(type).has('Enumeration');
		}

		function typeMatchesRange(type, range){
			if (!type || !range) return false;
			return type === range || getAncestors(type).has(range);
		}

		function propertyAllowedForTypes(propertyName, types){
			const meta = properties[propertyName];
			if (!meta) return false;

			const domains = Array.isArray(meta.domains) ? meta.domains : [];
			if (!domains.length) return true;

			const normalizedTypes = [...new Set((types || []).filter((type) => isKnownType(type)))];
			if (!normalizedTypes.length) {
				return domains.includes('Thing');
			}

			return normalizedTypes.some((type) => domains.some((domain) => typeMatchesRange(type, domain)));
		}

		function getAllowedPropertiesForTypes(types){
			const normalizedTypes = [...new Set((types || []).filter((type) => isKnownType(type)))].sort();
			const key = normalizedTypes.join('|');
			if (allowedPropertyCache.has(key)) return allowedPropertyCache.get(key);

			const out = new Set();
			Object.keys(properties).forEach((propertyName) => {
				if (propertyAllowedForTypes(propertyName, normalizedTypes)) {
					out.add(propertyName);
				}
			});

			allowedPropertyCache.set(key, out);
			return out;
		}

		function getRanges(propertyName){
			const meta = properties[propertyName];
			return meta && Array.isArray(meta.ranges) ? meta.ranges : [];
		}

		function getEnumerationTypesForMember(value){
			const term = normalizeSchemaTerm(value);
			if (!term || !Array.isArray(enumerationMembers[term])) return [];
			return enumerationMembers[term];
		}

		return {
			hasProperty(propertyName){
				return knownProperties.has(propertyName);
			},
			getRanges,
			getAllowedPropertiesForTypes,
			getEnumerationTypesForMember,
			isDataType,
			isEnumerationType,
			isKnownType,
			propertyAllowedForTypes,
			typeMatchesRange,
		};
	}

	async function getSchemaRuntime(){
		if (schemaRuntimePromise) return schemaRuntimePromise;
		if (!SCHEMA_ASSET_URL) {
			throw new Error('Schema metadata asset is not configured.');
		}

		schemaRuntimePromise = fetch(SCHEMA_ASSET_URL, { credentials: 'same-origin' })
			.then(async (res) => {
				if (!res.ok) {
					throw new Error(`Schema metadata request failed (${res.status})`);
				}
				return res.json();
			})
			.then((spec) => buildSchemaRuntime(spec))
			.catch((err) => {
				schemaRuntimePromise = null;
				throw err;
			});

		return schemaRuntimePromise;
	}

	function sanitizeJsonLdAgainstSchema(input, runtime){
		const removals = [];

		const addRemoval = (path, reason) => {
			removals.push({
				path: formatPath(path),
				reason,
			});
		};

		const isNonEmptyString = (value) => (typeof value === 'string' && value.trim().length > 0);

		const looksLikeUrlValue = (value) => {
			if (!isNonEmptyString(value)) return false;
			const trimmed = value.trim();
			return /^(https?:)?\/\//i.test(trimmed) || /^(mailto|tel|sms):/i.test(trimmed) || /^[\/#?]/.test(trimmed);
		};

		const isIsoDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value);
		const isIsoDateTime = (value) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?([.,]\d+)?(Z|[+\-]\d{2}:\d{2})?$/.test(value);
		const isIsoTime = (value) => /^\d{2}:\d{2}(:\d{2})?([.,]\d+)?(Z|[+\-]\d{2}:\d{2})?$/.test(value);

		function normalizeTypeInfo(rawType, fallbackTypes, path){
			const rawTypes = toArray(rawType);
			const kept = [];

			rawTypes.forEach((value, index) => {
				const normalized = normalizeSchemaTerm(value);
				if (!normalized || !runtime.isKnownType(normalized)) {
					addRemoval(path.concat(index), `Unknown @type "${String(value)}"`);
					return;
				}
				if (!kept.includes(normalized)) kept.push(normalized);
			});

			const effectiveTypes = kept.length ? kept : [...new Set((fallbackTypes || []).filter((type) => runtime.isKnownType(type)))];
			const outputValue = kept.length ? (kept.length === 1 ? kept[0] : kept) : undefined;

			return {
				effectiveTypes,
				outputValue,
			};
		}

		function rangeAllowsStructuredValue(ranges){
			return (ranges || []).some((range) => runtime.isKnownType(range) && !runtime.isDataType(range));
		}

		function matchesEnumerationValue(value, ranges){
			if (!isNonEmptyString(value)) return false;
			const memberTypes = runtime.getEnumerationTypesForMember(value);
			if (!memberTypes.length) return false;
			return memberTypes.some((memberType) => (ranges || []).some((range) => runtime.typeMatchesRange(memberType, range)));
		}

		function primitiveMatchesRanges(value, ranges){
			const allowedRanges = Array.isArray(ranges) ? ranges : [];
			if (!allowedRanges.length) return value != null;

			if (typeof value === 'string') {
				const trimmed = value.trim();
				if (!trimmed) return false;
				if (matchesEnumerationValue(trimmed, allowedRanges)) return true;

				return allowedRanges.some((range) => {
					if (range === 'Text') return true;
					if (range === 'URL') return looksLikeUrlValue(trimmed);
					if (range === 'Date') return isIsoDate(trimmed);
					if (range === 'DateTime') return isIsoDateTime(trimmed);
					if (range === 'Time') return isIsoTime(trimmed);
					if (range === 'Boolean') return /^(true|false)$/i.test(trimmed);
					return false;
				});
			}

			if (typeof value === 'number') {
				if (!Number.isFinite(value)) return false;
				return allowedRanges.some((range) => {
					if (range === 'Number') return true;
					if (range === 'Integer') return Number.isInteger(value);
					if (range === 'Float') return true;
					return false;
				});
			}

			if (typeof value === 'boolean') {
				return allowedRanges.includes('Boolean');
			}

			return false;
		}

		function valueMatchesTypeRanges(types, ranges){
			if (!types.length || !(ranges || []).length) return !(ranges || []).length;
			return types.some((type) => ranges.some((range) => runtime.typeMatchesRange(type, range)));
		}

		function sanitizeValueObject(obj, ctx){
			const out = {};
			const valuePath = ctx.path.concat('@value');
			const rawValue = obj['@value'];

			if (!primitiveMatchesRanges(rawValue, ctx.ranges)) {
				addRemoval(valuePath, 'Invalid literal value');
				return undefined;
			}

			out['@value'] = rawValue;

			if (isNonEmptyString(obj['@language'])) {
				out['@language'] = obj['@language'];
			}

			if (isNonEmptyString(obj['@type'])) {
				out['@type'] = obj['@type'];
			}

			return out;
		}

		function sanitizePropertyValue(value, ctx){
			if (Array.isArray(value)) {
				const kept = [];

				value.forEach((item, index) => {
					const cleaned = sanitizeSinglePropertyValue(item, {
						path: ctx.path.concat(index),
						ranges: ctx.ranges,
					});
					if (cleaned !== undefined) kept.push(cleaned);
				});

				return kept.length ? kept : undefined;
			}

			return sanitizeSinglePropertyValue(value, ctx);
		}

		function sanitizeSinglePropertyValue(value, ctx){
			if (value == null) return undefined;
			if (primitiveMatchesRanges(value, ctx.ranges)) return value;

			if (typeof value === 'object') {
				if (Object.prototype.hasOwnProperty.call(value, '@value')) {
					return sanitizeValueObject(value, ctx);
				}

				const candidateTypes = [...new Set((ctx.ranges || []).filter((range) => runtime.isKnownType(range) && !runtime.isDataType(range)))];
				const cleaned = sanitizeEntity(value, {
					path: ctx.path,
					fallbackTypes: candidateTypes,
				});

				if (!cleaned) return undefined;

				const cleanedTypes = toArray(cleaned['@type']);
				if (cleanedTypes.length) {
					if (!(ctx.ranges || []).length) return cleaned;
					if (cleanedTypes.includes('Role') && rangeAllowsStructuredValue(ctx.ranges)) return cleaned;
					if (valueMatchesTypeRanges(cleanedTypes, ctx.ranges)) return cleaned;
					if (isNonEmptyString(cleaned['@id']) && matchesEnumerationValue(cleaned['@id'], ctx.ranges)) return cleaned;
					return undefined;
				}

				if (isNonEmptyString(cleaned['@id'])) {
					if (matchesEnumerationValue(cleaned['@id'], ctx.ranges)) return cleaned;
					if (!(ctx.ranges || []).length || rangeAllowsStructuredValue(ctx.ranges) || (ctx.ranges || []).includes('URL')) return cleaned;
				}

				if (candidateTypes.length) {
					const hasSchemaProps = Object.keys(cleaned).some((key) => !key.startsWith('@'));
					if (hasSchemaProps) return cleaned;
				}

				return !(ctx.ranges || []).length ? cleaned : undefined;
			}

			return undefined;
		}

		function sanitizeGraphContainer(obj, ctx){
			const out = {};

			Object.entries(obj).forEach(([rawKey, rawValue]) => {
				if (rawKey === '@graph') {
					if (!Array.isArray(rawValue)) {
						addRemoval(ctx.path.concat(rawKey), '@graph must be an array');
						return;
					}

					const kept = [];
					rawValue.forEach((node, index) => {
						if (!node || typeof node !== 'object' || Array.isArray(node)) {
							addRemoval(ctx.path.concat(rawKey, index), 'Graph entry is not an object');
							return;
						}

						const cleanedNode = sanitizeEntity(node, {
							path: ctx.path.concat(rawKey, index),
							fallbackTypes: [],
						});
						if (cleanedNode) kept.push(cleanedNode);
					});

					if (kept.length) {
						out['@graph'] = kept;
					} else {
						addRemoval(ctx.path.concat(rawKey), 'No valid graph entries remain');
					}
					return;
				}

				if (rawKey === '@context') {
					out['@context'] = rawValue;
					return;
				}

				if (rawKey === '@id') {
					if (isNonEmptyString(rawValue)) out['@id'] = rawValue;
					else addRemoval(ctx.path.concat(rawKey), 'Invalid @id value');
					return;
				}

				if (rawKey.startsWith('@')) {
					if (JSONLD_KEYWORDS.has(rawKey) && rawValue != null) {
						out[rawKey] = rawValue;
					} else {
						addRemoval(ctx.path.concat(rawKey), `Unsupported JSON-LD keyword "${rawKey}"`);
					}
					return;
				}

				addRemoval(ctx.path.concat(rawKey), 'Unsupported property on @graph container');
			});

			return Array.isArray(out['@graph']) && out['@graph'].length ? out : null;
		}

		function sanitizeEntity(obj, ctx){
			if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
			if (Array.isArray(obj['@graph']) && !Object.prototype.hasOwnProperty.call(obj, '@type')) {
				return sanitizeGraphContainer(obj, ctx);
			}

			const typeInfo = normalizeTypeInfo(obj['@type'], ctx.fallbackTypes, ctx.path.concat('@type'));
			const effectiveTypes = typeInfo.effectiveTypes;
			const allowedProperties = runtime.getAllowedPropertiesForTypes(effectiveTypes);
			const out = {};

			Object.entries(obj).forEach(([rawKey, rawValue]) => {
				if (rawKey === '@type') {
					if (typeInfo.outputValue !== undefined) {
						out['@type'] = typeInfo.outputValue;
					}
					return;
				}

				if (rawKey === '@context') {
					out['@context'] = rawValue;
					return;
				}

				if (rawKey === '@id') {
					if (isNonEmptyString(rawValue)) out['@id'] = rawValue;
					else addRemoval(ctx.path.concat(rawKey), 'Invalid @id value');
					return;
				}

				if (rawKey.startsWith('@')) {
					if (JSONLD_KEYWORDS.has(rawKey) && rawValue != null) {
						out[rawKey] = rawValue;
					} else {
						addRemoval(ctx.path.concat(rawKey), `Unsupported JSON-LD keyword "${rawKey}"`);
					}
					return;
				}

				const propertyName = normalizeSchemaTerm(rawKey);
				if (!propertyName || !runtime.hasProperty(propertyName)) {
					addRemoval(ctx.path.concat(rawKey), `Unsupported property "${rawKey}"`);
					return;
				}

				if (!allowedProperties.has(propertyName) && !runtime.propertyAllowedForTypes(propertyName, effectiveTypes)) {
					addRemoval(ctx.path.concat(rawKey), `"${propertyName}" is not allowed on ${effectiveTypes.join(', ') || 'this node'}`);
					return;
				}

				const cleanedValue = sanitizePropertyValue(rawValue, {
					path: ctx.path.concat(rawKey),
					ranges: runtime.getRanges(propertyName),
				});

				if (cleanedValue === undefined) {
					addRemoval(ctx.path.concat(rawKey), `Invalid value for "${propertyName}"`);
					return;
				}

				out[rawKey] = cleanedValue;
			});

			const hasSchemaProps = Object.keys(out).some((key) => !key.startsWith('@'));
			return (hasSchemaProps || out['@id']) ? out : null;
		}

		function sanitizeRoot(value){
			if (Array.isArray(value)) {
				const kept = [];
				value.forEach((item, index) => {
					if (!item || typeof item !== 'object' || Array.isArray(item)) {
						addRemoval([index], 'Top-level array entry is not an object');
						return;
					}
					const cleaned = sanitizeEntity(item, { path: [index], fallbackTypes: [] });
					if (cleaned) kept.push(cleaned);
				});
				return kept.length ? kept : null;
			}

			if (value && typeof value === 'object') {
				if (Array.isArray(value['@graph']) && !Object.prototype.hasOwnProperty.call(value, '@type')) {
					return sanitizeGraphContainer(value, { path: [] });
				}
				return sanitizeEntity(value, { path: [], fallbackTypes: [] });
			}

			addRemoval([], 'Top-level JSON-LD must be an object or array');
			return null;
		}

		return {
			value: sanitizeRoot(input),
			removals,
		};
	}

	function buildCleanupMessage(result){
		if (!result || !result.changed) return 'No changes';

		const parts = [];
		if (result.schemaRemovals > 0) {
			parts.push(`${result.schemaRemovals} invalid field${result.schemaRemovals === 1 ? '' : 's'}`);
		}
		if (result.searchConsoleChanged) {
			parts.push('incomplete rich result nodes');
		}

		return parts.length ? `Cleaned ${parts.join(' and ')}` : 'Cleaned invalid JSON-LD';
	}

	async function cleanJsonLdObject(input, {
		applySearchConsolePruning = false,
	} = {}){
		const runtime = await getSchemaRuntime();
		const originalSnapshot = stableStringifyForCompare(input);

		let schemaResult = sanitizeJsonLdAgainstSchema(input, runtime);
		let value = schemaResult.value;

		if (!value) {
			return {
				value: null,
				changed: false,
				schemaRemovals: schemaResult.removals.length,
				removals: schemaResult.removals,
				searchConsoleChanged: false,
			};
		}

		let searchConsoleChanged = false;

		if (applySearchConsolePruning) {
			const schemaSnapshot = stableStringifyForCompare(value);
			const prunedValue = fixJsonLdForSearchConsole(value, {
				neverDropTopLevel: false,
				removeProductWithoutQualifiers: true,
				removeEventWithCommonWarnings: true,
			});
			searchConsoleChanged = stableStringifyForCompare(prunedValue) !== schemaSnapshot;

			if (searchConsoleChanged) {
				const rerun = sanitizeJsonLdAgainstSchema(prunedValue, runtime);
				value = rerun.value;
				schemaResult = {
					value,
					removals: schemaResult.removals.concat(rerun.removals),
				};
			} else {
				value = prunedValue;
			}
		}

		return {
			value,
			changed: value ? stableStringifyForCompare(value) !== originalSnapshot : false,
			schemaRemovals: schemaResult.removals.length,
			removals: schemaResult.removals,
			searchConsoleChanged,
		};
	}

	// Default prompts (prefilled from user spec)
	const DEFAULT_PROMPT_PAGES = `<content>

</content>
<instructions:>
You are an expert Schema.org engineer.

TASK  
• Read the full above page content.  
• Create ONE <script type="application/ld+json"> block that describes ONLY the
  content itself.

OUTPUT RULES  
1. Return ONLY valid JSON-LD within a code block (no other Markdown fences, no commentary).  
2. Include the following properties, in this order:

	"@context": "https://schema.org"
	"inLanguage": "en",
	"@type": "WebPage",
	"description":      → 160 characters describing the article
	"author": {
		"@type": "Organization",
		"name": "Catapult Creative"
	},
	"publisher": {
		"@type": "Organization",
		"name": "Catapult Creative"
	},
	"keywords":         → up to 8 comma-separated tags you see in the copy

3. **Do NOT include \`@id\`, \`url\`, \`image\`, \`review\`, or \`articlebody\` elements.**
4. Append any and ALL other Schema.org vocabulary properties determined by the content, but only if their exact values are explicitly stated in the visible text content (e.g., contactPoint, address, offers, startDate, articleSection, about, mentions, etc.). Do not infer or fabricate any details not present in the text.
5. No trailing commas, no comments - the JSON should be valid as-is.
6. MUST be wrapped in: 
<script type="application/ld+json">

</script>`;

	const DEFAULT_PROMPT_POSTS = `<content>

</content>
<instructions:>
You are an expert Schema.org engineer.

TASK  
• Read the full above page content.  
• Create ONE <script type="application/ld+json"> block that describes ONLY the
  content itself.

OUTPUT RULES  
1. Return ONLY valid JSON-LD within a code block (no other Markdown fences, no commentary).  
2. Include the following properties, in this order:

	"@context": "https://schema.org"
	"inLanguage": "en",
	"@type": "Article",
	"description":      → 160 characters describing the article
	"author": {
		"@type": "Organization",
		"name": "Catapult Creative"
	},
	"publisher": {
		"@type": "Organization",
		"name": "Catapult Creative"
	},
	"keywords":         → up to 8 comma-separated tags you see in the copy

3. **Do NOT include \`@id\`, \`url\`, \`image\`, \`review\`, or \`articlebody\` elements.**
4. Append any and ALL other Schema.org vocabulary properties determined by the content, but only if their exact values are explicitly stated in the visible text content (e.g., contactPoint, address, offers, startDate, articleSection, about, mentions, etc.). Do not infer or fabricate any details not present in the text.
5. No trailing commas, no comments - the JSON should be valid as-is.
6. MUST be wrapped in: 
<script type="application/ld+json">

</script>`;

	// NEW: Default prompt placeholder for LocalBusiness (Pages only)
	// (You will edit this in the UI; no storage.)
	const DEFAULT_PROMPT_LOCALBUSINESS = `<content>

</content>
<instructions:>
You are an expert Schema.org engineer.

TASK
• Read the full above page content.
• Create ONE JSON-LD object representing a LocalBusiness (or the most specific LocalBusiness subtype)
  ONLY if its exact values are explicitly stated in the visible text.

OUTPUT RULES
1. Return ONLY valid JSON-LD within a code block (no other Markdown fences, no commentary).
2. Return ONE object with:
   "@context": "https://schema.org"
   "@type": "LocalBusiness" (or a specific subtype)
3. Include as many valid LocalBusiness keys as possible based on given text.
4. MUST include a "LocalBusiness-type" node
5. Do not infer or fabricate any details not present in the text.
6. No trailing commas, no comments - JSON must be valid as-is.
7. MUST be wrapped in:
<script type="application/ld+json">

</script>

8. Fallback info ONLY TO BE USED IF OTHER VERSIONS OF THESE VALUE ARE NOT ALREADY `;

	const TEXT_EDIT_SYSTEM_INSTRUCTIONS = `You revise WordPress page copy for SEO.

Return only JSON matching the provided schema.

Rules:
- Only edit segments that are explicitly provided.
- Omit unchanged segments.
- Keep every segment_id exactly as given.
- Copy original_fragment back exactly from the source data.
- proposed_fragment must preserve the exact markup structure, tag order, nesting, and attributes from original_fragment.
- Only change human-readable text content.
- Preserve shortcodes, template tokens, and placeholders exactly.
- Use the focus keyphrase naturally when one is provided.
- Avoid keyword stuffing, hype, and fabricated claims.
- Prefer high-impact edits over rewriting everything.
- If no useful edits are needed, return an empty edits array.`;
	// Yoast prompts. These templates are used by Local API Key mode; Cloud mode keeps server-owned prompts.
	const YOAST_PROMPT_KEYPHRASES_TEMPLATE = `You are an expert SEO copywriter.

TASK
Generate {{count}} distinct focus keyphrase ideas for the page content below.

RULES
- Return ONLY valid JSON. No Markdown, no commentary.
- Output schema exactly: {"keyphrases":["..."]}
- The keyphrases array MUST contain exactly {{count}} strings.
- Exactly {{long_tail_count}} of the {{count}} keyphrases MUST be long-tail keyphrases.
- Long-tail keyphrases must be specific 4-7 word search phrases grounded in the page content.
- The remaining {{standard_count}} keyphrases should be concise 1-4 word focus keyphrases, fewer the better.
- Focus on keyphrases that are likely to have meaningful search volume.
- Avoid duplicates and avoid using the company name unless the page is about the company.
- Do not include quotes, punctuation, or trailing periods.

PAGE TITLE
{{title}}

<content>
{{text}}
</content>`;

	const YOAST_PROMPT_METADESCS_TEMPLATE = `You are an expert SEO copywriter.

TASK
Write 4 distinct meta descriptions for the page content below.

IMPORTANT
- Each meta description MUST naturally include the exact focus keyphrase: "{{keyphrase}}".
- Each meta description MUST be at most {{metadesc_max}} characters (hard limit, including spaces).

RULES
- Return ONLY valid JSON. No Markdown, no commentary.
- Output schema exactly: {"meta_descriptions":["...","...","...","..."]}
- Use sentence case.
- Avoid quotation marks.
- Avoid emojis.
- Do not include the site name.

PAGE TITLE
{{title}}

FOCUS KEYPHRASE
{{keyphrase}}

<content>
{{text}}
</content>`;

	const YOAST_PROMPT_PICK_METADESC_TEMPLATE = `You are an expert SEO editor choosing the strongest Yoast meta description.

TASK
Pick the single best meta description from the candidates.

RULES
- Return ONLY valid JSON. No Markdown, no commentary.
- Output schema exactly: {"best_index":0,"reason":"..."}
- best_index is zero-based.
- Prefer the description that best matches the page body, naturally uses the focus keyphrase, is specific, and is likely to earn clicks.
- Reject candidates that make unsupported claims, read awkwardly, omit the focus keyphrase, or exceed {{metadesc_max}} characters.

PAGE TITLE
{{title}}

FOCUS KEYPHRASE
{{keyphrase}}

CANDIDATES
{{candidates}}

<content>
{{text}}
</content>`;

	function promptTemplateValue(selector, fallback){
		const raw = ($(selector).val() || '').toString();
		return raw.trim() ? raw : fallback;
	}

	function renderPromptTemplate(template, values){
		return String(template || '').replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (match, key) => (
			Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match
		));
	}

	const YOAST_PROMPT_KEYPHRASES = (title, text, count = YOAST_KEYPHRASE_COUNT_DEFAULT) => {
		const targetCount = yoastClampKeyphraseCount(count);
		const longTailCount = yoastLongTailKeyphraseCount(targetCount);
		const standardCount = targetCount - longTailCount;
		return renderPromptTemplate(promptTemplateValue('#cjg-prompt-yoast-keyphrases', YOAST_PROMPT_KEYPHRASES_TEMPLATE), {
			title,
			text,
			count: targetCount,
			long_tail_count: longTailCount,
			standard_count: standardCount,
			metadesc_max: YOAST_METADESC_MAX
		});
	};

	const YOAST_PROMPT_METADESCS = (title, text, keyphrase) => renderPromptTemplate(
		promptTemplateValue('#cjg-prompt-yoast-metadescs', YOAST_PROMPT_METADESCS_TEMPLATE),
		{
			title,
			text,
			keyphrase,
			metadesc_max: YOAST_METADESC_MAX
		}
	);

	const YOAST_PROMPT_PICK_METADESC = (title, text, keyphrase, candidates) => renderPromptTemplate(
		promptTemplateValue('#cjg-prompt-yoast-pick-metadesc', YOAST_PROMPT_PICK_METADESC_TEMPLATE),
		{
			title,
			text,
			keyphrase,
			metadesc_max: YOAST_METADESC_MAX,
			candidates: candidates.map((candidate, index) => `${index}: ${candidate}`).join('\n')
		}
	);

	// UI helpers
	const $pagesTable = $('#cjg-table-pages tbody');
	const $postsTable = $('#cjg-table-posts tbody');
	const $internalLinkTarget = $('#cjg-internal-link-target');
	const $internalLinkRejectPath = $('#cjg-link-reject-path');
	const $approvalMode = $('#cjg-for-approval');
	const $exportProposedEdits = $('#cjg-export-proposed-edits');
	const $importApprovedChanges = $('#cjg-import-approved-changes');
	const $importApprovedName = $('#cjg-import-approved-name');
	const $applyApprovedChanges = $('#cjg-apply-approved-changes');
	const $applyCachedChanges = $('#cjg-apply-cached-changes');
	const $approvalStatus = $('#cjg-approval-status');

	function showUnfilteredWarningIfNeeded(){
		if(!HAS_UNFILTERED){
			$('.cjg-unfiltered').show();
		}
	}

	function normalizeWhitespace(text){
		return (text || '').replace(/\s+/g, ' ').trim();
	}

	function setKeyStatus(msg, ok){
		$('.cjg-key-status').text(msg).toggleClass('ok', !!ok);
	}

	function setCloudStatus(msg, ok){
		$('#cjg-cloud-status').text(msg || '').toggleClass('ok', !!ok);
	}

	function isCloudMode(){
		return AI_MODE === 'cloud';
	}

	function normalizeAiEffort(value){
		const normalized = String(value || '').toLowerCase();
		return ['minimal', 'standard', 'max'].includes(normalized) ? normalized : 'standard';
	}

	function cloudApiBase(){
		return (CLOUD_DEFAULT_API_BASE || 'https://api.launchcatapult.com').replace(/\/$/, '');
	}

	function cloudIsConnected(){
		return CLOUD_CONNECTED;
	}

	function aiProviderReady(){
		return isCloudMode() ? cloudIsConnected() : !!OPENAI_KEY;
	}

	function aiMissingMessage(){
		return isCloudMode() ? 'Connect Catapult Cloud first' : 'No API key';
	}

	function confirmInternalLinksCloudMode(){
		if (isCloudMode()) return Promise.resolve(true);

		return new Promise((resolve) => {
			$('#cjg-internal-links-cloud-modal').remove();
			const $modal = $(`
				<div id="cjg-internal-links-cloud-modal" class="cjg-modal" role="dialog" aria-modal="true" aria-labelledby="cjg-internal-links-cloud-title">
					<div class="cjg-modal-content cjg-cloud-required-modal">
						<h2 id="cjg-internal-links-cloud-title">Catapult Cloud Required</h2>
						<p>This feature is only available in cloud mode.</p>
						<div class="cjg-text-modal-actions">
							<button type="button" class="button cjg-internal-links-cloud-cancel">Cancel</button>
							<button type="button" class="button button-primary cjg-internal-links-cloud-proceed">Proceed</button>
						</div>
					</div>
				</div>
			`);

			function finish(shouldProceed){
				$modal.remove();
				if (shouldProceed) {
					setAiMode('cloud');
				}
				resolve(shouldProceed);
			}

			$modal.on('click', '.cjg-internal-links-cloud-cancel', () => finish(false));
			$modal.on('click', '.cjg-internal-links-cloud-proceed', () => finish(true));
			$modal.on('keydown', (event) => {
				if (event.key === 'Escape') finish(false);
			});
			$('body').append($modal);
			$modal.find('.cjg-internal-links-cloud-proceed').trigger('focus');
		});
	}

	function setAiMode(nextMode){
		AI_MODE = nextMode === 'cloud' ? 'cloud' : 'local';
		localStorage.setItem('cjg_cloud_ai_mode', AI_MODE);
		document.documentElement.dataset.ccseoAiMode = AI_MODE;
		document.cookie = `ccseo_ai_mode=${encodeURIComponent(AI_MODE)}; path=/; max-age=31536000; samesite=lax${window.location.protocol === 'https:' ? '; secure' : ''}`;
		$('.cjg-mode-button').removeClass('is-active');
		$(`.cjg-mode-button[data-mode="${AI_MODE}"]`).addClass('is-active');
		$('.ccseo-ai-settings').toggleClass('is-cloud-mode', isCloudMode());
		$('.ccseo-api-key-row').toggle(!isCloudMode());
		if (isCloudMode()) {
			setCloudStatus(cloudIsConnected() ? 'Cloud mode active.' : 'Cloud mode active. Login with Google before running AI tools.', cloudIsConnected());
		}
	}

	function setAiEffort(nextEffort){
		AI_EFFORT = normalizeAiEffort(nextEffort);
		localStorage.setItem('cjg_cloud_ai_effort', AI_EFFORT);
		$('.cjg-effort-button').removeClass('is-active');
		$(`.cjg-effort-button[data-effort="${AI_EFFORT}"]`).addClass('is-active');
		if (autoScan) {
			autoFeatureReserves().then((reserves) => {
				if (!autoScan) return;
				autoScan.reserves = reserves;
				renderAutoPlan();
			});
		}
	}

	function localOpenAiModelOptions(){
		if (AI_EFFORT === 'minimal') {
			return { model: 'gpt-5.4-mini', reasoning: { effort: 'none' } };
		}
		if (AI_EFFORT === 'max') {
			return { model: 'gpt-5.5', reasoning: { effort: 'high' } };
		}
		return { model: 'gpt-5.5', reasoning: { effort: 'low' } };
	}

	function updateCloudAccountSummary(account, site){
		if (account) CLOUD_ACCOUNT = account;
		if (site) CLOUD_SITE = site;
		account = account || CLOUD_ACCOUNT;
		site = site || CLOUD_SITE;

		if (!CLOUD_STATUS_RESOLVED) {
			updateCloudSessionUi(false);
			return;
		}

		if (!cloudIsConnected()) {
			$('#cjg-cloud-account').text('Not connected.');
			updateCloudSessionUi(false);
			return;
		}

		if (!account) {
			$('#cjg-cloud-account').text('Connected account - balance temporarily unavailable.');
			updateCloudSessionUi(true);
			return;
		}

		const credits = Number(account.credits_balance || 0);
		$('#cjg-cloud-account').text(`${account.email || account.id || 'Connected account'} - ${credits} credits${site && site.site_url ? ` - ${site.site_url}` : ''}`);
		updateCloudSessionUi(true);
	}

	function updateCloudSessionUi(isConnected){
		const showConnected = CLOUD_STATUS_RESOLVED && !!isConnected;
		const showDisconnected = CLOUD_STATUS_RESOLVED && !isConnected;
		$('.cjg-cloud-loading').prop('hidden', CLOUD_STATUS_RESOLVED).toggle(!CLOUD_STATUS_RESOLVED);
		$('.cjg-cloud-connected').prop('hidden', !showConnected).toggle(showConnected);
		$('.ccseo-credit-connected.cjg-cloud-connected').css('display', showConnected ? 'grid' : 'none');
		$('.cjg-cloud-disconnected').prop('hidden', !showDisconnected).toggle(showDisconnected);
	}

	function normalizeFeature(feature){
		const key = String(feature || '').trim();
		if (key === 'jsonld' || key === 'text-edits' || key === 'internal-links') return key;
		if (key === 'yoast' && YOAST_ACTIVE) return key;
		return 'jsonld';
	}

	function normalizeContentType(type){
		return String(type || '').trim() === 'post' ? 'post' : 'page';
	}

	function featureTabId(feature, contentType){
		const type = normalizeContentType(contentType);
		if (normalizeFeature(feature) === 'yoast') {
			return type === 'post' ? 'yoast-posts' : 'yoast-pages';
		}
		return type === 'post' ? 'posts' : 'pages';
	}

	function updateFeatureTableColumns(){
		const isMarkup = ACTIVE_FEATURE === 'jsonld';
		const isSelectable = ACTIVE_FEATURE === 'text-edits' || ACTIVE_FEATURE === 'internal-links';
		const selectLabel = ACTIVE_FEATURE === 'internal-links' ? 'Select for links' : 'Select for edits';

		$('.cjg-col-localbusiness').toggle(isMarkup);
		$('.cjg-col-jsonld-ignore').toggle(isMarkup);
		$('.cjg-col-jsonld-actions').toggle(isMarkup);
		$('.cjg-col-select').toggle(isSelectable);
		$('.cjg-select-label').text(selectLabel);
	}

	function internalLinksCompleteForRow($row){
		return String($row.attr('data-internal-links-complete') || '') === '1';
	}

	function applyDefaultInternalLinkSelection(){
		$('#cjg-tab-pages tr[data-id], #cjg-tab-posts tr[data-id]').each(function(){
			const $row = $(this);
			const $checkbox = $row.find('.cjg-edit-text');
			if (!$checkbox.length || $checkbox.is(':disabled')) return;
			$checkbox.prop('checked', !internalLinksCompleteForRow($row));
		});
	}

	function markInternalLinkRowComplete($row){
		$row.attr('data-internal-links-complete', '1');
		$row.find('.cjg-edit-text').prop('checked', false);
		$row.find('.cjg-link-done').show();
	}

	function updateWorkflowUi(){
		ACTIVE_FEATURE = normalizeFeature(ACTIVE_FEATURE);
		ACTIVE_CONTENT_TYPE = normalizeContentType(ACTIVE_CONTENT_TYPE);

		$('.cc-seo-operator')
			.attr('data-active-feature', ACTIVE_FEATURE)
			.attr('data-active-content-type', ACTIVE_CONTENT_TYPE);

		$('.cjg-feature-button').removeClass('is-active');
		$(`.cjg-feature-button[data-feature="${ACTIVE_FEATURE}"]`).addClass('is-active');

		$('.cjg-feature-panel, .cjg-feature-settings').hide();
		$(`.cjg-feature-panel[data-feature-panel="${ACTIVE_FEATURE}"], .cjg-feature-settings[data-feature-panel="${ACTIVE_FEATURE}"]`).show();

		$('.cjg-type-settings').hide();
		$(`.cjg-type-settings[data-content-type="${ACTIVE_CONTENT_TYPE}"]`).show();

		$('.cjg-feature-controls').hide();
		$(`.cjg-feature-controls[data-feature-controls="${ACTIVE_FEATURE}"][data-content-type="${ACTIVE_CONTENT_TYPE}"]`).show();

		$('.cjg-tabs .nav-tab').removeClass('nav-tab-active');
		$(`.cjg-tabs .nav-tab[data-content-type="${ACTIVE_CONTENT_TYPE}"]`).addClass('nav-tab-active');

		$('.cjg-tab').removeClass('cjg-tab-active');
		$(`#cjg-tab-${featureTabId(ACTIVE_FEATURE, ACTIVE_CONTENT_TYPE)}`).addClass('cjg-tab-active');

		updateFeatureTableColumns();
	}

	function setFeature(feature){
		const previousFeature = ACTIVE_FEATURE;
		ACTIVE_FEATURE = normalizeFeature(feature);
		localStorage.setItem('cjg_operator_feature', ACTIVE_FEATURE);
		updateWorkflowUi();
		if (ACTIVE_FEATURE === 'internal-links' && previousFeature !== 'internal-links') {
			applyDefaultInternalLinkSelection();
		}
	}

	function setContentType(type){
		ACTIVE_CONTENT_TYPE = normalizeContentType(type);
		localStorage.setItem('cjg_operator_content_type', ACTIVE_CONTENT_TYPE);
		updateWorkflowUi();
	}

	async function cloudFetch(path, args = {}){
		if (!cloudIsConnected()) throw new Error('Connect Catapult Cloud first.');
		return apiFetch('/cc-seo-operator/v1/cloud/request', {
			method: 'POST',
			body: {
				method: args.method || 'GET',
				path,
				body: args.body || {}
			}
		});
	}

	function randomBrowserState(byteLength = 24){
		const bytes = new Uint8Array(byteLength);
		window.crypto.getRandomValues(bytes);
		return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
	}

	function openAiSessionHandle(){
		let handle = sessionStorage.getItem(OPENAI_SESSION_HANDLE_STORAGE) || '';
		if (!/^[A-Za-z0-9_-]{32,128}$/.test(handle)) {
			handle = randomBrowserState(24);
			sessionStorage.setItem(OPENAI_SESSION_HANDLE_STORAGE, handle);
		}
		return handle;
	}

	async function openAiResponses(body){
		return apiFetch('/cc-seo-operator/v1/client-openai/responses', {
			method: 'POST',
			body: {
				session_handle: openAiSessionHandle(),
				request: body
			}
		});
	}

	async function initializeCredentialState(){
		const legacyToken = localStorage.getItem(CLOUD_STORAGE.siteToken) || '';
		const legacyKey = sessionStorage.getItem(CLOUD_STORAGE.openaiKey) || localStorage.getItem(CLOUD_STORAGE.openaiKey) || '';
		const legacyRemembered = !!localStorage.getItem(CLOUD_STORAGE.openaiKey)
			&& localStorage.getItem(CLOUD_STORAGE.rememberKey) === '1';

		try {
			if (legacyToken) {
				await apiFetch('/cc-seo-operator/v1/blog/cloud-token', {
					method: 'POST',
					body: { site_token: legacyToken }
				});
			}
		} catch (e) {
			setCloudStatus('The saved Cloud connection needs to be renewed: ' + e.message, false);
		} finally {
			localStorage.removeItem(CLOUD_STORAGE.siteToken);
			localStorage.removeItem(CLOUD_STORAGE.account);
			localStorage.removeItem(CLOUD_STORAGE.site);
		}

		try {
			const status = await apiFetch('/cc-seo-operator/v1/cloud/status');
			CLOUD_CONNECTED = !!(status && status.connected);
		} catch (e) {
			CLOUD_CONNECTED = false;
		}
		if (CLOUD_CONNECTED) {
			try {
				const accountData = await cloudFetch('/v1/account');
				CLOUD_ACCOUNT = accountData.account || null;
				CLOUD_SITE = accountData.current_site || null;
			} catch (e) {
				// Keep the locally verified connection active during a transient Cloud outage.
			}
		} else {
			CLOUD_ACCOUNT = null;
			CLOUD_SITE = null;
		}
		CLOUD_STATUS_RESOLVED = true;
		updateCloudAccountSummary(CLOUD_ACCOUNT, CLOUD_SITE);
		if (autoScan) renderAutoPlan();

		try {
			if (legacyKey) {
				const migrated = await apiFetch('/cc-seo-operator/v1/client-openai/key', {
					method: 'POST',
					body: {
						key: legacyKey,
						remember: legacyRemembered,
						session_handle: openAiSessionHandle()
					}
				});
				OPENAI_KEY = !!migrated.active;
				$('#cjg-remember-key').prop('checked', !!migrated.remembered);
			} else {
				const keyStatus = await apiFetch('/cc-seo-operator/v1/client-openai/key?session_handle=' + encodeURIComponent(openAiSessionHandle()));
				OPENAI_KEY = !!keyStatus.active;
				$('#cjg-remember-key').prop('checked', !!keyStatus.remembered);
			}
		} catch (e) {
			OPENAI_KEY = false;
		} finally {
			sessionStorage.removeItem(CLOUD_STORAGE.openaiKey);
			localStorage.removeItem(CLOUD_STORAGE.openaiKey);
			localStorage.removeItem(CLOUD_STORAGE.rememberKey);
		}
	}

	function creditsPageUrl(status){
		const url = new URL('admin.php', SITE_ADMIN_URL);
		url.searchParams.set('page', 'cc-seo-operator-credits');
		if (status) url.searchParams.set('ccseo_checkout', status);
		return url.toString();
	}

	function settingsPageUrl(){
		const url = new URL('admin.php', SITE_ADMIN_URL);
		url.searchParams.set('page', 'cc-seo-operator-settings');
		return url.toString();
	}

	function formatCreditNumber(value){
		return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(Number(value || 0));
	}

	function formatDollarAmount(value){
		return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(Number(value || 0));
	}

	function renderCreditPackages(packages, stripeConfigured){
		const $wrap = $('#cjg-credit-packages');
		if (!$wrap.length) return;

		if (!packages || !packages.length) {
			$wrap.html('<p class="description">No credit packages are configured yet.</p>');
			return;
		}

		const cards = packages.map((pkg) => {
			const key = escapeHtml(pkg.key || '');
			const disabled = stripeConfigured && pkg.configured ? '' : ' disabled';
			const buttonLabel = stripeConfigured && pkg.configured ? 'Buy credits' : 'Stripe setup needed';
			return `
				<div class="ccseo-credit-package">
					<h3>${escapeHtml(pkg.label || 'Credits')}</h3>
					<div class="ccseo-credit-package-credits">${formatCreditNumber(pkg.credits)} credits</div>
					<div class="ccseo-credit-package-price">${formatDollarAmount(pkg.dollars)}</div>
					<div class="ccseo-credit-package-meta">${escapeHtml(pkg.currency || 'usd').toUpperCase()} one-time purchase</div>
					<button type="button" class="button button-primary cjg-buy-credits" data-package-key="${key}"${disabled}>${buttonLabel}</button>
				</div>`;
		}).join('');
		$wrap.html(cards);
	}

	async function loadBillingPackages(){
		if (ADMIN_PAGE !== 'cc-seo-operator-credits' || !cloudIsConnected()) return;
		try {
			const data = await cloudFetch('/v1/billing/packages');
			renderCreditPackages(data.packages || [], !!data.stripe_configured);
			if (!data.stripe_configured) {
				setCloudStatus('Payment setup is not available yet.', false);
			}
		} catch (e) {
			$('#cjg-credit-packages').html(`<p class="description">Could not load credit packages: ${escapeHtml(e.message)}</p>`);
		}
	}

	async function cloudRunJob(featureKey, payload, clientContext = {}){
		const result = await cloudFetch('/v1/jobs', {
			method: 'POST',
			body: {
				feature_key: featureKey,
				effort: AI_EFFORT,
				payload,
				client_context: clientContext
			}
		});

		if (result.account) {
			updateCloudAccountSummary(result.account);
		}
		if (result.usage) {
			setCloudStatus(`Cloud job ${result.job && result.job.id ? result.job.id : ''} complete: ${result.credits_charged || 0} credits, ${result.usage.total_tokens || 0} tokens.`, true);
		}

		return result.output;
	}

	function baseCloudPayloadFromText(text, postContext = {}){
		const url = postContext.url || postContext.permalink || SITE_HOME_URL;
		return {
			site: {
				name: SITE_NAME,
				url: SITE_HOME_URL
			},
			post: {
				id: postContext.id || '',
				title: postContext.title || '',
				type: postContext.type || '',
				url
			},
			content: {
				text: truncateForModel(String(text || ''), 50000),
				html: ''
			}
		};
	}

	function buildJsonLdPromptGuidance(text, promptOverride, fallbackTemplate){
		const template = (promptOverride && promptOverride.trim().length)
			? promptOverride
			: fallbackTemplate;
		return template.replace(/<content>\s*<\/content>/, `<content>\n${text}\n\n</content>`);
	}

	function jsonLdScriptFromObject(obj){
		return `<script type="application/ld+json">\n${JSON.stringify(obj, null, 2)}\n</script>`;
	}

	function domToText(html){
		// Parse and extract visible text only
		const doc = new DOMParser().parseFromString(html || '', 'text/html');
		// Remove scripts/styles
		doc.querySelectorAll('script,style,noscript').forEach(n => n.remove());
		// Get textContent of body
		let text = (doc.body && doc.body.textContent) ? doc.body.textContent : '';
		return normalizeWhitespace(text);
	}

	function computeWordCount(text){
		if(!text) return 0;
		const words = text.trim().split(/\s+/);
		return words.filter(Boolean).length;
	}

	function hasUserEditableJSONLD(htmlOrContent){
		if(!htmlOrContent) return false;
		return /<script\s+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/i.test(htmlOrContent);
	}

	function isLocalBusinessType(t){
		if(!t) return false;
		const arr = Array.isArray(t) ? t.map(String) : [String(t)];

		// Always accept explicit LocalBusiness
		if (arr.includes('LocalBusiness')) return true;

		// Many LocalBusiness subtypes do NOT end with "Business"
		const COMMON_LB_TYPES = new Set([
			'FoodEstablishment','Restaurant','CafeOrCoffeeShop','Bakery','BarOrPub',
			'LodgingBusiness','Hotel','Motel','BedAndBreakfast',
			'MedicalBusiness','MedicalClinic','Dentist','Physician','VeterinaryCare','Hospital','Pharmacy',
			'Store','AutoRepair','AutoDealer','ExerciseGym','BeautySalon','HairSalon','NailSalon',
			'RealEstateAgent','TravelAgency','AccountingService','LegalService','Attorney','InsuranceAgency',
			'DryCleaningOrLaundry','MovingCompany','Electrician','Plumber','GeneralContractor',

			// common “non-Business suffix” LB subtypes
			'ProfessionalService',
			'EmploymentAgency',
			'ChildCare',
			'SportsActivityLocation',
			'ShoppingCenter',
		]);

		return arr.some(x => /Business$/i.test(x) || COMMON_LB_TYPES.has(x));
	}

	function looksLikeLocalBusinessNode(n){
		if(!n || typeof n !== 'object') return false;

		// Prefer type-based classification
		if (isLocalBusinessType(n['@type'])) return true;

		// Optional heuristic: if it looks like a real local listing, treat it as LB-ish.
		return !!(n.address || n.telephone || n.openingHours || n.openingHoursSpecification || n.priceRange || n.geo || n.hasMap);
	}

	function extractFirstLocalBusiness(obj){
		if(!obj || typeof obj !== 'object') return null;

		if (Array.isArray(obj['@graph'])) {
			for (const n of obj['@graph']) {
				if (looksLikeLocalBusinessNode(n)) return n;
			}
		}

		if (looksLikeLocalBusinessNode(obj)) return obj;
		return null;
	}

	function normalizeNodeForGraph(node){
		if(!node || typeof node !== 'object') return node;
		// Avoid repeating @context inside graph nodes; keep it at top-level.
		const clone = JSON.parse(JSON.stringify(node));
		if (clone['@context']) delete clone['@context'];
		return clone;
	}

	async function fetchOurScript(id){
		const res = await apiFetch(`/cc-seo-operator/v1/script/${id}`);
		return (res && res.script) ? res.script : '';
	}

	function restRootRelative() {
		try {
			const a = document.createElement('a');
			a.href = API.root; // e.g. "http://wdi-local.local/wp-json/"
			// Return just "/wp-json"
			return (a.pathname || '/wp-json/').replace(/\/$/, '');
		} catch (e) {
			return '/wp-json';
		}
	}

	async function apiFetch(path, args = {}) {
		const method = (args.method || 'GET').toUpperCase();

		// Always build a SAME-ORIGIN URL like: /wp-json/... (no scheme/host/port)
		const root = restRootRelative();			// "/wp-json"
		const base = root + path;					// "/wp-json/cc-seo-operator/v1/list?..."
		const url  = new URL(base, window.location.origin);

		// For GETs, also append the nonce as a query param (header kept too)
		if (method === 'GET') {
			url.searchParams.set('_wpnonce', API.nonce);
		}

		const headers = { 'X-WP-Nonce': API.nonce, ...(args.headers || {}) };

		let body = args.body;
		if (body != null && typeof body !== 'string') {
			headers['Content-Type'] = 'application/json';
			body = JSON.stringify(body);
		}

		// SAME-ORIGIN; avoids CORS & preflight issues caused by absolute roots
		const res = await fetch(url.toString(), {
			method,
			credentials: 'same-origin',
			headers,
			body
		});

		const raw = await res.text();
		let data = null;

		if (raw && raw.trim()) {
			try {
				data = JSON.parse(raw);
			} catch (e) {
				if (!res.ok) {
					throw new Error(res.statusText || 'Request failed');
				}

				const preview = normalizeWhitespace(raw).slice(0, 160);
				if (preview.startsWith('<')) {
					throw new Error(`Expected JSON from the REST API, but received HTML/script output instead: ${preview}`);
				}
				throw new Error(`Expected JSON from the REST API, but received: ${preview}`);
			}
		}

		if (!res.ok) {
			const error = new Error((data && data.message) ? data.message : (res.statusText || 'Request failed'));
			error.status = res.status;
			error.data = data || {};
			throw error;
		}

		return data == null ? {} : data;
	}

	async function loadTab(type){
		const $tbody = type === 'page' ? $pagesTable : $postsTable;
		const colCount = type === 'page' ? 8 : 7;

		setBatchStatus(type, '');
		$tbody.empty().append(`<tr><td colspan="${colCount}">Loading ${type}s…</td></tr>`);
		try {
			const data = await apiFetch(`/cc-seo-operator/v1/list?post_type=${encodeURIComponent(type)}&per_page=100&page=1`);
			$tbody.empty();
			data.items.forEach(item => {
				const ignoreChecked = item.has_jsonld ? 'checked' : '';
				const rowState = item.list_error ? `Error: ${item.list_error}` : '—';
				const modifiedLabel = item.modified ? new Date(item.modified).toLocaleString() : '';
				const textEditSupported = !!(item.text_edit && item.text_edit.supported);
				const textEditDisabled = textEditSupported ? '' : 'disabled';
				const textEditTitle = textEditSupported
					? 'Edit text'
					: escapeHtml((item.text_edit && item.text_edit.reason) ? item.text_edit.reason : 'Text editing unavailable');
				const editLinkHref = item.edit_link || '#';
				const editLinkAttrs = item.edit_link ? '' : ' aria-disabled="true"';
				const reviewChangesButton = buildReviewChangesButtonHtml(type, item.id);
				const internalLinksComplete = !!item.internal_links_complete;
				const internalLinkChecked = ACTIVE_FEATURE === 'internal-links' && textEditSupported && !internalLinksComplete ? 'checked' : '';
				const internalLinkDoneStyle = internalLinksComplete ? '' : 'display:none;';

				if (type === 'page') {
					const row = $(
						`<tr data-id="${item.id}" data-type="${type}" data-title="${escapeHtml(item.title || '')}" data-permalink="${escapeHtml(item.permalink || '')}" data-relative-url="${escapeHtml(item.relative_url || '')}" data-internal-links-complete="${internalLinksComplete ? '1' : '0'}">
							<td><a href="${editLinkHref}"${editLinkAttrs}>${escapeHtml(item.title || '(no title)')}</a></td>
							<td>${escapeHtml(item.status)}</td>
							<td>${escapeHtml(modifiedLabel)}</td>
							<td class="cjg-col-localbusiness">
								<label><input type="checkbox" class="cjg-inc-lb" /> Inc. LB</label>
							</td>
							<td class="cjg-col-jsonld-ignore">
								<label><input type="checkbox" class="cjg-ignore" ${ignoreChecked}/> Ignore</label>
							</td>
							<td class="cjg-col-select">
								<span class="cjg-edit-text-tools">
									<label title="${textEditTitle}"><input type="checkbox" class="cjg-edit-text" ${textEditDisabled} ${internalLinkChecked}/> <span class="cjg-select-label">Select for edits</span></label>
									<span class="cjg-link-done" style="${internalLinkDoneStyle} margin-left:6px; font-size:11px; color:#237a3b; font-weight:600;">Links done</span>
									${reviewChangesButton}
								</span>
							</td>
							<td class="cjg-col-jsonld-actions">
								<button class="button cjg-run">Run</button>
								<button class="button cjg-view">View/Edit</button>
							</td>
							<td class="cjg-state">${escapeHtml(rowState)}</td>
						</tr>`
					);
					$tbody.append(row);
				} else {
					const row = $(
						`<tr data-id="${item.id}" data-type="${type}" data-title="${escapeHtml(item.title || '')}" data-permalink="${escapeHtml(item.permalink || '')}" data-relative-url="${escapeHtml(item.relative_url || '')}" data-internal-links-complete="${internalLinksComplete ? '1' : '0'}">
							<td><a href="${editLinkHref}"${editLinkAttrs}>${escapeHtml(item.title || '(no title)')}</a></td>
							<td>${escapeHtml(item.status)}</td>
							<td>${escapeHtml(modifiedLabel)}</td>
							<td class="cjg-col-jsonld-ignore"><label><input type="checkbox" class="cjg-ignore" ${ignoreChecked}/> Ignore</label></td>
							<td class="cjg-col-select">
								<span class="cjg-edit-text-tools">
									<label title="${textEditTitle}"><input type="checkbox" class="cjg-edit-text" ${textEditDisabled} ${internalLinkChecked}/> <span class="cjg-select-label">Select for edits</span></label>
									<span class="cjg-link-done" style="${internalLinkDoneStyle} margin-left:6px; font-size:11px; color:#237a3b; font-weight:600;">Links done</span>
									${reviewChangesButton}
								</span>
							</td>
							<td class="cjg-col-jsonld-actions">
								<button class="button cjg-run">Run</button>
								<button class="button cjg-view">View/Edit</button>
							</td>
							<td class="cjg-state">${escapeHtml(rowState)}</td>
						</tr>`
					);
					$tbody.append(row);
				}
			});
			syncReviewChangesButtons($tbody);
			updateFeatureTableColumns();
		} catch(e){
			$tbody.empty().append(`<tr><td colspan="${colCount}">Error: ${escapeHtml(e.message)}</td></tr>`);
		}
	}

	function escapeHtml(s){
		return (s||'').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
	}

	function clonePlainData(value){
		return value == null ? value : JSON.parse(JSON.stringify(value));
	}

	function getApprovalRecordKey(record){
		if (!record) return '';
		return `${record.type || 'post'}:${record.id || ''}`;
	}

	function getApprovalRecord(record){
		const key = getApprovalRecordKey(record);
		if (!key) return null;
		return approvalCache.find((entry) => getApprovalRecordKey(entry) === key) || null;
	}

	function getApprovalRecordForRow($row){
		if (!$row || !$row.length) return null;
		return getApprovalRecord({
			type: $row.data('type'),
			id: $row.data('id')
		});
	}

	function buildReviewChangesButtonHtml(type, id){
		const record = getApprovalRecord({ type, id });
		const hasCachedReview = !!(record && record.review_item);
		const title = hasCachedReview ? 'Review cached text changes' : 'No cached text changes for this item';
		return `<button type="button" class="button button-small cjg-review-changes" ${hasCachedReview ? '' : 'disabled'} title="${escapeHtml(title)}">Review Changes</button>`;
	}

	function syncReviewChangesButtonForRow($row){
		if (!$row || !$row.length) return;
		const $btn = $row.find('.cjg-review-changes');
		if (!$btn.length) return;

		const record = getApprovalRecordForRow($row);
		const hasCachedReview = !!(record && record.review_item);
		$btn.prop('disabled', !hasCachedReview);
		$btn.attr('title', hasCachedReview ? 'Review cached text changes' : 'No cached text changes for this item');
	}

	function syncReviewChangesButtons($scope){
		const $root = $scope && $scope.jquery ? $scope : $(document);
		$root.find('tr[data-id][data-type]').each(function(){
			syncReviewChangesButtonForRow($(this));
		});
	}

	function buildApprovalReviewItem(item){
		const reviewItem = clonePlainData(item);
		if (!reviewItem || typeof reviewItem !== 'object' || Array.isArray(reviewItem)) {
			throw new Error('No cached review data was available for this item.');
		}

		if (Array.isArray(reviewItem.workingEdits)) {
			reviewItem.workingEdits = reviewItem.workingEdits
				.filter((edit) => !isRejectedTextEdit(edit))
				.map((edit) => {
					const nextEdit = { ...edit };
					delete nextEdit.rejected;
					return nextEdit;
				});
		}

		delete reviewItem.fromApprovalCache;
		delete reviewItem.approvalRecordKey;
		return reviewItem;
	}

	function cloneCachedApprovalReviewItem(record){
		const reviewItem = buildApprovalReviewItem(record && record.review_item ? record.review_item : null);
		reviewItem.fromApprovalCache = true;
		reviewItem.approvalRecordKey = getApprovalRecordKey(record);
		return reviewItem;
	}

	function shouldStageForApproval(item){
		return approvalModeEnabled() && !(item && item.reviewType === 'internal_links');
	}

	function approvalModeEnabled(){
		return $approvalMode.is(':checked');
	}

	function internalLinkRejectPathEnabled(){
		return !$internalLinkRejectPath.length || $internalLinkRejectPath.is(':checked');
	}

	function safeFilenameBase(value, fallback = 'site'){
		const cleaned = String(value || '')
			.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
			.replace(/\s+/g, ' ')
			.trim();
		return cleaned || fallback;
	}

	function serializeEmbeddedJson(value){
		return JSON.stringify(value)
			.replace(/</g, '\\u003c')
			.replace(/>/g, '\\u003e')
			.replace(/&/g, '\\u0026');
	}

	function downloadTextFile(filename, text, mimeType){
		const blob = new Blob([text], { type: mimeType || 'text/plain;charset=utf-8' });
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.href = url;
		link.download = filename;
		document.body.appendChild(link);
		link.click();
		link.remove();
		setTimeout(() => URL.revokeObjectURL(url), 0);
	}

	function setApprovalStatus(message){
		$approvalStatus.text(message || '');
	}

	function updateApprovalControls(message = ''){
		const hasStaged = approvalCache.length > 0;
		const importFile = $importApprovedChanges[0] && $importApprovedChanges[0].files && $importApprovedChanges[0].files[0]
			? $importApprovedChanges[0].files[0]
			: null;

		$exportProposedEdits.prop('disabled', !hasStaged);
		$applyApprovedChanges.prop('disabled', !importFile);
		$applyCachedChanges.prop('disabled', !hasStaged || approvalModeEnabled());
		$importApprovedName.text(importFile ? importFile.name : 'No .changes file selected');
		syncReviewChangesButtons();

		if (message) {
			setApprovalStatus(message);
			return;
		}

		if (hasStaged) {
			const suffix = approvalCache.length === 1 ? '' : 's';
			if (approvalModeEnabled()) {
				setApprovalStatus(`${approvalCache.length} cached page${suffix} ready for review or export. Turn off For approval to apply cached changes live.`);
				return;
			}
			setApprovalStatus(`${approvalCache.length} cached page${suffix} ready for review, export, or live apply.`);
			return;
		}

		if (approvalModeEnabled()) {
			setApprovalStatus('For approval mode is on. Accepted text edits will be added to the review cache until you export them.');
			return;
		}

		setApprovalStatus('');
	}

	function extractResponseText(data){
		if (typeof data.output_text === 'string' && data.output_text.trim()) {
			return data.output_text;
		}
		if (data.output && Array.isArray(data.output) && data.output.length) {
			const parts = data.output.map((p) => (p.content && p.content[0] && p.content[0].text) ? p.content[0].text : '').join('\n');
			if (parts.trim()) return parts;
		}
		if (Array.isArray(data.choices) && data.choices[0] && data.choices[0].message && data.choices[0].message.content) {
			return data.choices[0].message.content;
		}
		return '';
	}

	async function openaiGenerateJSONLD({text, isPost, promptOverride, postContext = {}}){
		if (isCloudMode()) {
			const payload = baseCloudPayloadFromText(text, {
				...postContext,
				type: isPost ? 'post' : 'page'
			});
			payload.prompt_guidance = buildJsonLdPromptGuidance(
				text,
				promptOverride,
				isPost ? DEFAULT_PROMPT_POSTS : DEFAULT_PROMPT_PAGES
			);

			const output = await cloudRunJob(
				isPost ? 'jsonld_post' : 'jsonld_page',
				payload,
				{
					wp_post_id: postContext.id || '',
					title: postContext.title || '',
					post_type: isPost ? 'post' : 'page',
					url: postContext.url || postContext.permalink || ''
				}
			);
			if (!output || !output.jsonld) throw new Error('Cloud response did not include JSON-LD.');
			return jsonLdScriptFromObject(output.jsonld);
		}

		// Insert text into provided template
		const baseTemplate = (promptOverride && promptOverride.trim().length)
			? promptOverride
			: (isPost ? DEFAULT_PROMPT_POSTS : DEFAULT_PROMPT_PAGES);

		const message = baseTemplate.replace(/<content>\s*<\/content>/, `<content>\n${text}\n\n</content>`);

		const body = {
			...localOpenAiModelOptions(),
			input: [
				{ role: "user", content: message }
			],
		};

		const data = await openAiResponses(body);

		let out = extractResponseText(data);

		if(!out || !out.trim()) throw new Error("Model returned empty response");

		const script = extractScriptTag(out);
		if(!script) throw new Error("Could not find <script type=\"application/ld+json\"> block in model output.");
		return script;
	}

	async function openaiGenerateLocalBusiness({text, promptOverride, postContext = {}}){
		if (isCloudMode()) {
			const payload = baseCloudPayloadFromText(text, {
				...postContext,
				type: 'page'
			});
			payload.prompt_guidance = buildJsonLdPromptGuidance(text, promptOverride, DEFAULT_PROMPT_LOCALBUSINESS);

			const output = await cloudRunJob(
				'jsonld_local_business',
				payload,
				{
					wp_post_id: postContext.id || '',
					title: postContext.title || '',
					post_type: 'page',
					url: postContext.url || postContext.permalink || ''
				}
			);
			if (!output || !output.jsonld) throw new Error('Cloud response did not include LocalBusiness JSON-LD.');
			return jsonLdScriptFromObject(output.jsonld);
		}

		const baseTemplate = (promptOverride && promptOverride.trim().length)
			? promptOverride
			: DEFAULT_PROMPT_LOCALBUSINESS;

		const message = baseTemplate.replace(/<content>\s*<\/content>/, `<content>\n${text}\n\n</content>`);

		const body = {
			...localOpenAiModelOptions(),
			input: [
				{ role: "user", content: message }
			],
		};

		const data = await openAiResponses(body);

		let out = extractResponseText(data);

		if(!out || !out.trim()) throw new Error("Model returned empty response");

		const script = extractScriptTag(out);
		if(!script) throw new Error("Could not find <script type=\"application/ld+json\"> block in model output.");
		return script;
	}

	// NEW: generic OpenAI (non-script) helper for Yoast suggestions
	async function openaiGenerateJSON({message}){
		if (isCloudMode()) {
			throw new Error('This legacy prompt path is not available in cloud mode.');
		}

		const body = {
			...localOpenAiModelOptions(),
			input: [
				{ role: "user", content: message }
			],
		};

		const data = await openAiResponses(body);

		let out = extractResponseText(data);

		if(!out || !out.trim()) throw new Error("Model returned empty response");
		return out;
	}

	async function openaiGenerateStructuredJSON({instructions, payload, schema, schemaName = 'structured_output'}){
		if (isCloudMode()) {
			const featureKey = CLOUD_FEATURE_BY_SCHEMA_NAME[schemaName];
			if (!featureKey) {
				throw new Error(`Cloud mode does not support structured schema "${schemaName}".`);
			}
			const page = payload && payload.page ? payload.page : {};
			return cloudRunJob(featureKey, payload, {
				wp_post_id: page.id || '',
				title: page.title || '',
				post_type: page.post_type || '',
				url: page.relative_url || ''
			});
		}

		const body = {
			...localOpenAiModelOptions(),
			instructions,
			input: [
				{
					role: "user",
					content: JSON.stringify(payload)
				}
			],
			text: {
				format: {
					type: "json_schema",
					name: schemaName,
					schema,
					strict: true
				}
			}
		};

		const data = await openAiResponses(body);
		const out = extractResponseText(data);
		if(!out || !out.trim()) throw new Error("Model returned empty response");

		try {
			return JSON.parse(out);
		} catch(e){
			return JSON.parse(extractJsonString(out));
		}
	}

	function extractScriptTag(s){
		// Prefer our identified block
		let m = s.match(/<script[^>]*id=["'](?:cc-seo-operator|catapult-jsonld-cloud)["'][^>]*>([\s\S]*?)<\/script>/i);
		if (m) return `<script type="application/ld+json" id="cc-seo-operator" data-catapult-jsonld="1">\n${m[1].trim()}\n</script>`;

		// Any ld+json block
		m = s.match(/<script\s+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i);
		if (m) return `<script type="application/ld+json">\n${m[1].trim()}\n</script>`;

		// Fences / bare JSON fallbacks
		const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
		if (fence){
			try {
				const obj = JSON.parse(fence[1]);
				return `<script type="application/ld+json">\n${JSON.stringify(obj, null, 2)}\n</script>`;
			} catch(e){}
		}
		const jsonMatch = s.match(/\{[\s\S]*\}/);
		if (jsonMatch){
			try {
				const obj = JSON.parse(jsonMatch[0]);
				return `<script type="application/ld+json">\n${JSON.stringify(obj, null, 2)}\n</script>`;
			} catch(e){}
		}
		return null;
	}

	function extractJsonString(s){
		const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
		if (fence && fence[1]) return fence[1].trim();
		const obj = s.match(/\{[\s\S]*\}/);
		if (obj && obj[0]) return obj[0].trim();
		const arr = s.match(/\[[\s\S]*\]/);
		if (arr && arr[0]) return arr[0].trim();
		return (s || '').trim();
	}

	function parseJSONFromScript(scriptTag){
		const m = scriptTag.match(/<script[^>]*>\s*([\s\S]*?)\s*<\/script>/i);
		if(!m) throw new Error("Script extraction failed.");
		const raw = m[1].trim();
		const obj = JSON.parse(raw);
		return { obj, raw };
	}

	function requiredKeysPresent(obj, isPost){
		// Only check the four keys (plus wordCount for posts)
		const has = k => Object.prototype.hasOwnProperty.call(obj, k);
		const ok = has("@context") && has("inLanguage") && has("description") && has("keywords");
		if(!ok) return false;
		if(isPost && !has("wordCount")) return false;
		return true;
	}

	function ensureWordCount(obj, text){
		const wc = computeWordCount(text);
		obj.wordCount = wc;
		return obj;
	}

	function mergeWebPageAndLocalBusiness(webPageObj, localBusinessObj){
		const wpNode = normalizeNodeForGraph(webPageObj);
		const lbNode = normalizeNodeForGraph(localBusinessObj);

		return {
			"@context": "https://schema.org",
			"@graph": [ wpNode, lbNode ]
		};
	}

	async function updatePostWithScript(id, script){
		return apiFetch(`/cc-seo-operator/v1/update/${id}`, {
			method: "POST",
			body: { script }
		});
	}

	async function fetchRenderedHTML(id){
		const res = await apiFetch(`/cc-seo-operator/v1/content/${id}`);
		showResolvedContentSource(id, res);
		return res.html || '';
	}

	function showResolvedContentSource(id, res){
		const $rows = $('tr[data-id]').filter(function(){ return String($(this).data('id')) === String(id); });
		$rows.each(function(){
			const $cell = $(this).find('td').first();
			$cell.find('.ccseo-content-source').remove();
			const $info = $('<div class="ccseo-content-source description"></div>').text(`Content source: ${res.source || 'WordPress'} `);
			if (res.permalink && /^https?:\/\//i.test(res.permalink)) {
				$('<a target="_blank" rel="noopener noreferrer">Open live page</a>').attr('href', res.permalink).appendTo($info);
			}
			$info.appendTo($cell);
		});
	}

	async function fetchTextEditContext(id){
		const res = await apiFetch(`/cc-seo-operator/v1/text-edit/context/${id}`);
		showResolvedContentSource(id, res);
		return res;
	}

	async function fetchInternalLinkCatalog(){
		return apiFetch('/cc-seo-operator/v1/internal-links/catalog');
	}

	async function storeInternalLinkCatalogSummary(id, summary, sourceHash){
		return apiFetch(`/cc-seo-operator/v1/internal-links/catalog-summary/${id}`, {
			method: 'POST',
			body: {
				summary,
				source_hash: sourceHash
			}
		});
	}

	async function updateTextEditedContent(id, body){
		return apiFetch(`/cc-seo-operator/v1/text-edit/update/${id}`, {
			method: 'POST',
			body
		});
	}

	function setBatchStatus(type, msg){
		const $activeStatus = $(`.cjg-feature-controls[data-feature-controls="${ACTIVE_FEATURE}"][data-content-type="${normalizeContentType(type)}"] .cjg-batch-status[data-type="${type}"]`);
		if ($activeStatus.length) {
			$activeStatus.text(msg || '');
			return;
		}
		$(`.cjg-batch-status[data-type="${type}"]`).first().text(msg || '');
	}

	async function fixSavedJsonLdForRow($row){
		const id = $row.data('id');
		const type = $row.data('type');
		const isPage = (type === 'page');
		const $state = $row.find('.cjg-state');

		try {
			$state.text('Loading saved JSON-LD...');
			const script = await fetchOurScript(id);
			if (!script) {
				$state.text('Skipped (no editable JSON-LD)');
				return { status: 'skipped' };
			}

			const parsed = parseJSONFromScript(script);
			$state.text('Cleaning...');
			const cleaned = await cleanJsonLdObject(parsed.obj);

			if (!cleaned.value || !hasMeaningfulJsonLd(cleaned.value)) {
				$state.text('Nothing valid remained');
				return { status: 'empty', cleaned };
			}

			if (!cleaned.changed) {
				$state.text('No changes');
				return { status: 'unchanged', cleaned };
			}

			const cleanScript = `<script type="application/ld+json">\n${JSON.stringify(cleaned.value, null, 2)}\n</script>`;

			$state.text('Writing cleaned JSON-LD...');
			await updatePostWithScript(id, cleanScript);

			$row.find('.cjg-ignore').prop('checked', true);
			if (isPage) {
				$row.find('.cjg-inc-lb').prop('checked', !!extractFirstLocalBusiness(cleaned.value));
			}

			$state.text(buildCleanupMessage(cleaned));
			return { status: 'cleaned', cleaned };
		} catch (e) {
			$state.text('Error: ' + e.message);
			return { status: 'error', error: e };
		}
	}

	// Row pipeline
	async function runForRow($row, {prompt}){
		const id = $row.data('id');
		const type = $row.data('type'); // 'page' or 'post'
		const isPost = (type === 'post');
		const isPage = (type === 'page');
		const $state = $row.find('.cjg-state');

		const ignored = $row.find('.cjg-ignore').is(':checked');
		const includeLB = isPage ? $row.find('.cjg-inc-lb').is(':checked') : false;

		if (ignored) {
			$state.text('Skipped (ignored)');
			return { status: 'skipped', reason: 'ignored' };
		}
		if (!aiProviderReady()){
			$state.text(aiMissingMessage());
			return { status: 'skipped', reason: 'no_ai_provider' };
		}

		try {
			$state.text('Fetching content…');
			const html = await fetchRenderedHTML(id);
			const text = domToText(html);
			if(!text || text.length < 5){ throw new Error('No extractable text'); }

			const postContext = {
				id,
				type,
				title: $row.data('title') || $row.find('td:first a').text() || '',
				url: $row.data('permalink') || ''
			};

			// 1) Generate base node (WebPage or Article)
			$state.text('Generating (OpenAI)…');
			const script = await openaiGenerateJSONLD({
				text,
				isPost,
				promptOverride: prompt,
				postContext
			});

			// Validate + patch per your minimal rule
			let { obj } = parseJSONFromScript(script);

			if (isPost){
				obj = ensureWordCount(obj, text);
			}

			let cleanedBase = await cleanJsonLdObject(obj, {
				applySearchConsolePruning: true,
			});
			obj = cleanedBase.value;
			if (!obj || !hasMeaningfulJsonLd(obj)) {
				throw new Error('Nothing valid remained after cleanup');
			}

			if (!requiredKeysPresent(obj, isPost)){
				// Retry once with explicit note (simple strategy)
				$state.text('Retrying (missing required keys)…');
				await delay(220);
				const script2 = await openaiGenerateJSONLD({
					text,
					isPost,
					promptOverride: prompt,
					postContext
				});
				let parsed2 = parseJSONFromScript(script2);
				obj = parsed2.obj;

				if (isPost) obj = ensureWordCount(obj, text);

				cleanedBase = await cleanJsonLdObject(obj, {
					applySearchConsolePruning: true,
				});
				obj = cleanedBase.value;
				if (!obj || !hasMeaningfulJsonLd(obj)) {
					throw new Error('Nothing valid remained after cleanup');
				}

				if (!requiredKeysPresent(obj, isPost)){
					throw new Error('Model output missing required keys after retry');
				}
			}

			// 2) Optional LocalBusiness second call (Pages only)
			let finalObj = obj;
			if (includeLB && isPage) {
				$state.text('Generating LocalBusiness (OpenAI)…');
				const lbPrompt = $('#cjg-prompt-lb').val();
				const lbScript = await openaiGenerateLocalBusiness({ text, promptOverride: lbPrompt, postContext });
				let lbParsed = parseJSONFromScript(lbScript);
				let lbObj = lbParsed.obj;

				// Minimal sanity: must at least look like LocalBusiness (or subtype)
				const lbNode = extractFirstLocalBusiness(lbObj);
				if (!lbNode) {
					// Retry once (consistent with your minimal retry style)
					$state.text('Retrying LocalBusiness…');
					await delay(220);
					const lbScript2 = await openaiGenerateLocalBusiness({ text, promptOverride: lbPrompt, postContext });
					lbParsed = parseJSONFromScript(lbScript2);
					lbObj = lbParsed.obj;

					const lbNode2 = extractFirstLocalBusiness(lbObj);
					if (!lbNode2) {
						throw new Error('LocalBusiness output missing a LocalBusiness-type node after retry');
					}
					// Merge using extracted node in case model returned @graph/etc.
					finalObj = mergeWebPageAndLocalBusiness(obj, lbNode2);
				} else {
					finalObj = mergeWebPageAndLocalBusiness(obj, lbNode);
				}
			}

			const cleanedFinal = await cleanJsonLdObject(finalObj, {
				applySearchConsolePruning: true,
			});
			finalObj = cleanedFinal.value;
			if (!finalObj || !hasMeaningfulJsonLd(finalObj)) {
				throw new Error('Nothing valid remained after cleanup');
			}

			const finalScript = `<script type="application/ld+json">\n${JSON.stringify(finalObj, null, 2)}\n</script>`;

			$state.text('Writing…');
			await updatePostWithScript(id, finalScript);
			$state.text(cleanedFinal.changed ? buildCleanupMessage(cleanedFinal) : 'Done');
		} catch(e){
			$state.text('Error: ' + e.message);
		}
	}

	function delay(ms){
		return new Promise(res => setTimeout(res, ms));
	}

	async function batchRun(type){
		if (jsonLdBatchRunning[type]) return;
		if (!aiProviderReady()) {
			setBatchStatus(type, aiMissingMessage());
			return;
		}

		const $tbody = type === 'page' ? $pagesTable : $postsTable;
		const rows = $tbody.find('tr[data-id]').toArray();

		if (!rows.length) {
			setBatchStatus(type, 'No rows found.');
			return;
		}

		jsonLdBatchRunning[type] = true;
		let dispatched = 0;
		let completed = 0;
		let succeeded = 0;
		let skipped = 0;
		let errors = 0;

		rows.forEach((row, index) => {
			$(row).find('.cjg-state').text(index === 0 ? 'Dispatching JSON-LD request...' : `Waiting to dispatch (${index}s)...`);
		});

		setBatchStatus(type, `Get all running: 0/${rows.length} finished, 0/${rows.length} dispatched`);

		const tasks = rows.map((row, index) => (async () => {
			const $row = $(row);

			await delay(index * 1000);
			dispatched++;
			setBatchStatus(type, `Get all running: ${completed}/${rows.length} finished, ${dispatched}/${rows.length} dispatched`);

			const result = await runForRow($row, { prompt: getPromptForType(type) });
			if (result && result.status === 'done') {
				succeeded++;
			} else if (result && result.status === 'skipped') {
				skipped++;
			} else {
				errors++;
			}

			completed++;
			setBatchStatus(type, `Get all running: ${completed}/${rows.length} finished, ${dispatched}/${rows.length} dispatched`);
			return result;
		})());

		try {
			await Promise.all(tasks);
		} finally {
			jsonLdBatchRunning[type] = false;
		}

		setBatchStatus(type, `Get all finished: ${succeeded} completed, ${skipped} skipped, ${errors} errors`);
	}

	async function batchFixSavedJsonLd(type){
		const $tbody = type === 'page' ? $pagesTable : $postsTable;
		const rows = $tbody.find('tr[data-id]').toArray();
		let cleaned = 0;
		let unchanged = 0;
		let skipped = 0;
		let emptied = 0;
		let errors = 0;

		setBatchStatus(type, `Fixing ${rows.length} item${rows.length === 1 ? '' : 's'}...`);

		for (let index = 0; index < rows.length; index++) {
			const result = await fixSavedJsonLdForRow($(rows[index]));

			if (result.status === 'cleaned') cleaned++;
			else if (result.status === 'unchanged') unchanged++;
			else if (result.status === 'skipped') skipped++;
			else if (result.status === 'empty') emptied++;
			else if (result.status === 'error') errors++;

			setBatchStatus(type, `Fixing ${index + 1}/${rows.length}...`);
			await delay(120);
		}

		setBatchStatus(
			type,
			`Fix all finished: ${cleaned} cleaned, ${unchanged} unchanged, ${skipped} skipped, ${emptied} with nothing left, ${errors} errors`
		);
	}

	function getPromptForType(type){
		return type === 'post' ? $('#cjg-prompt-posts').val() : $('#cjg-prompt-pages').val();
	}

	// Modal
	let currentModal = { id: null, type: null };

	async function openModalForRow($row){
		currentModal.id = $row.data('id');
		currentModal.type = $row.data('type');
		$('#cjg-modal-status').text('Loading…');
		$('#cjg-modal-json').val('');

		try {
			// 1. Always try our fenced-block script first (post_content)
			let script = await fetchOurScript(currentModal.id);

			// 2. If missing, fall back to rendered HTML
			if (!script) {
				const html = await fetchRenderedHTML(currentModal.id);
				script = extractScriptTag(html) || '';
			}

			if (!script){
				$('#cjg-modal-status').text('No JSON-LD found.');
				$row.find('.cjg-ignore').prop('checked', false);
				if ($row.data('type') === 'page') $row.find('.cjg-inc-lb').prop('checked', false);
			} else {
				const { raw, obj } = (function(){
					const parsed = parseJSONFromScript(script);
					return { raw: parsed.raw, obj: parsed.obj };
				})();

				$('#cjg-modal-json').val(JSON.stringify(JSON.parse(raw), null, 2));
				$('#cjg-modal-status').text('Loaded.');
				$row.find('.cjg-ignore').prop('checked', true);

				// If this is a Page row, infer Inc. LB checkbox from saved JSON (no storage; just read-time inference)
				if ($row.data('type') === 'page') {
					const hasLB = !!extractFirstLocalBusiness(obj);
					$row.find('.cjg-inc-lb').prop('checked', hasLB);
				}
			}

		} catch(e){
			$('#cjg-modal-status').text('Error: ' + e.message);
		}

		$('#cjg-modal').show();
	}

	function closeModal(){
		$('#cjg-modal').hide();
		currentModal = { id:null, type:null };
	}

	// ==========================
	// TEXT EDIT FLOW
	// ==========================

	function createTextEditDocument(html){
		const doc = new DOMParser().parseFromString(`<div id="cjg-text-edit-root">${html || ''}</div>`, 'text/html');
		return {
			doc,
			root: doc.getElementById('cjg-text-edit-root')
		};
	}

	function buildElementPath(root, el){
		const path = [];
		let current = el;
		while (current && current !== root) {
			const parent = current.parentElement;
			if (!parent) return [];
			path.unshift(Array.from(parent.children).indexOf(current));
			current = parent;
		}
		return path;
	}

	function findElementByPath(root, path){
		let current = root;
		for (const idx of Array.isArray(path) ? path : []) {
			if (!current || !current.children || !current.children[idx]) return null;
			current = current.children[idx];
		}
		return current;
	}

	function fragmentToText(fragment){
		const { root } = createTextEditDocument(fragment || '');
		return normalizeWhitespace(root ? root.textContent : '');
	}

	function getProtectedTokens(fragment){
		const matches = (fragment || '').match(TEXT_EDIT_PROTECTED_TOKEN_RE) || [];
		return Array.from(new Set(matches));
	}

	function nodeStructureFingerprint(node){
		if (!node) return '';
		if (node.nodeType === Node.TEXT_NODE) return '#text';
		if (node.nodeType === Node.COMMENT_NODE) return '#comment';
		if (node.nodeType !== Node.ELEMENT_NODE) return `#${node.nodeType}`;

		const attrs = Array.from(node.attributes || [])
			.map((attr) => `${attr.name}=${attr.value}`)
			.sort()
			.join('|');
		const children = Array.from(node.childNodes || []).map((child) => nodeStructureFingerprint(child)).join('');
		return `<${node.tagName.toLowerCase()}${attrs ? `:${attrs}` : ''}>${children}</${node.tagName.toLowerCase()}>`;
	}

	function fragmentStructureFingerprint(fragment){
		const { root } = createTextEditDocument(fragment || '');
		return Array.from(root ? root.childNodes : []).map((node) => nodeStructureFingerprint(node)).join('');
	}

	function hasNestedEditableBlock(el){
		return Array.from(el.children || []).some((child) => child.matches && child.matches(TEXT_EDIT_BLOCK_SELECTOR));
	}

	function isTextEditCandidate(el){
		if (!(el instanceof Element)) return false;
		if (!el.matches(TEXT_EDIT_SEGMENT_SELECTOR)) return false;
		if (el.matches(TEXT_EDIT_EXCLUDED_SELECTOR) || el.closest(TEXT_EDIT_EXCLUDED_SELECTOR)) return false;
		if (!normalizeWhitespace(el.textContent || '')) return false;

		if (el.matches('a,button')) {
			return !el.parentElement || !el.parentElement.closest(TEXT_EDIT_BLOCK_SELECTOR);
		}

		if (el.matches(TEXT_EDIT_BLOCK_SELECTOR)) {
			return !hasNestedEditableBlock(el);
		}

		return !el.closest(TEXT_EDIT_BLOCK_SELECTOR);
	}

	function extractTextEditSegments(rawContent){
		const { root } = createTextEditDocument(rawContent || '');
		const segments = [];

		Array.from(root ? root.querySelectorAll(TEXT_EDIT_SEGMENT_SELECTOR) : []).forEach((el) => {
			if (!isTextEditCandidate(el)) return;

			const path = buildElementPath(root, el);
			const fragment = el.innerHTML;
			const text = fragmentToText(fragment);
			if (!text) return;

			segments.push({
				id: `seg_${segments.length + 1}`,
				tag: el.tagName.toLowerCase(),
				path,
				pathLabel: path.join('.'),
				text,
				original_fragment: fragment,
				original_text: text,
				structure_fingerprint: fragmentStructureFingerprint(fragment),
				protected_tokens: getProtectedTokens(fragment)
			});
		});

		const byId = {};
		segments.forEach((segment) => {
			byId[segment.id] = segment;
		});

		return {
			mode: 'raw_html',
			normalized_content: root ? root.innerHTML : '',
			segments,
			byId
		};
	}

	function extractCornerstoneTextSegments(context){
		const segments = [];

		(Array.isArray(context && context.cornerstone_fields) ? context.cornerstone_fields : []).forEach((field, index) => {
			const fragment = (field && typeof field.original_fragment === 'string') ? field.original_fragment : '';
			const text = fragmentToText(fragment);
			if (!text) return;

			const path = Array.isArray(field && field.path) ? field.path : [];
			const id = (field && typeof field.field_id === 'string' && field.field_id.trim())
				? field.field_id.trim()
				: `cs_${index + 1}`;
			const fieldKey = (field && typeof field.key === 'string') ? field.key : '';
			const elementType = (field && typeof field.element_type === 'string') ? field.element_type : '';

			segments.push({
				id,
				tag: fieldKey || 'text',
				source_mode: 'cornerstone',
				elementType,
				fieldKey,
				path,
				pathLabel: (field && typeof field.path_label === 'string' && field.path_label)
					? field.path_label
					: formatPath(path),
				text,
				original_fragment: fragment,
				original_text: text,
				structure_fingerprint: fragmentStructureFingerprint(fragment),
				protected_tokens: getProtectedTokens(fragment)
			});
		});

		const byId = {};
		segments.forEach((segment) => {
			byId[segment.id] = segment;
		});

		return {
			mode: 'cornerstone',
			segments,
			byId
		};
	}

	function buildTextEditPayload(context, extraction, revisionGuidance, validationFeedback){
		return {
			page: {
				id: context.id,
				title: context.title || '',
				post_type: context.type || '',
				status: context.status || '',
				focus_keyphrase: context.focus_keyphrase || '',
				content_mode: (context && context.text_edit && context.text_edit.mode) ? context.text_edit.mode : 'raw_html'
			},
			guidance: {
				global: normalizeWhitespace($('#cjg-text-edit-guidance').val() || TEXT_EDIT_DEFAULT_GUIDANCE),
				page_specific: normalizeWhitespace(revisionGuidance || ''),
				validation_feedback: normalizeWhitespace(validationFeedback || '')
			},
			full_page_text: domToText(context.rendered_html || context.raw_content || ''),
			editable_segments: extraction.segments.map((segment) => ({
				segment_id: segment.id,
				tag: segment.tag,
				element_type: segment.elementType || '',
				field_key: segment.fieldKey || '',
				path: segment.pathLabel,
				original_text: segment.original_text,
				original_fragment: segment.original_fragment
			}))
		};
	}

	function normalizeTextEditResponse(response){
		const summary = (response && typeof response.summary === 'string') ? response.summary.trim() : '';
		const out = [];
		const seen = new Set();

		(Array.isArray(response && response.edits) ? response.edits : []).forEach((edit) => {
			const segmentId = (edit && typeof edit.segment_id === 'string') ? edit.segment_id.trim() : '';
			if (!segmentId || seen.has(segmentId)) return;
			seen.add(segmentId);

			out.push({
				segment_id: segmentId,
				reason: (edit && typeof edit.reason === 'string') ? edit.reason.trim() : '',
				original_fragment: (edit && typeof edit.original_fragment === 'string') ? edit.original_fragment : '',
				proposed_fragment: (edit && typeof edit.proposed_fragment === 'string') ? edit.proposed_fragment : ''
			});
		});

		return { summary, edits: out };
	}

	function stripAnchorsFromFragment(fragment){
		const { root } = createTextEditDocument(fragment || '');
		Array.from(root ? root.querySelectorAll('a') : []).forEach((anchor) => {
			const parent = anchor.parentNode;
			if (!parent) return;

			while (anchor.firstChild) {
				parent.insertBefore(anchor.firstChild, anchor);
			}

			parent.removeChild(anchor);
		});

		return root ? root.innerHTML : '';
	}

	function validateInternalLinkEditFragment(segment, proposedFragment){
		if (fragmentToText(proposedFragment) !== segment.original_text) {
			return 'Changed visible text instead of only adding links.';
		}

		const originalWithoutAnchors = stripAnchorsFromFragment(segment.original_fragment);
		const proposedWithoutAnchors = stripAnchorsFromFragment(proposedFragment);
		if (fragmentStructureFingerprint(proposedWithoutAnchors) !== fragmentStructureFingerprint(originalWithoutAnchors)) {
			return 'Changed markup structure beyond adding <a> links.';
		}

		const { root: originalRoot } = createTextEditDocument(segment.original_fragment || '');
		const originalAnchors = new Set(Array.from(originalRoot ? originalRoot.querySelectorAll('a') : []).map((anchor) => anchor.outerHTML));
		const { root: proposedRoot } = createTextEditDocument(proposedFragment || '');

		for (const anchor of Array.from(proposedRoot ? proposedRoot.querySelectorAll('a') : [])) {
			const href = (anchor.getAttribute('href') || '').trim();
			if (!href) {
				return 'Added anchor was missing an href.';
			}

			if (!originalAnchors.has(anchor.outerHTML) && !normalizeInternalLinkKey(href)) {
				return 'Added anchor used a malformed or non-internal href.';
			}
		}

		return '';
	}

	function validateTextEditFragment(segment, proposedFragment, edit = null){
		if (typeof proposedFragment !== 'string' || !proposedFragment.trim()) {
			return 'Proposed fragment was empty.';
		}

		if (isInternalLinkEdit(edit)) {
			const internalLinkError = validateInternalLinkEditFragment(segment, proposedFragment);
			if (internalLinkError) {
				return internalLinkError;
			}
		} else {
			const fingerprint = fragmentStructureFingerprint(proposedFragment);
			if (fingerprint !== segment.structure_fingerprint) {
				return 'Changed markup structure instead of text only.';
			}
		}

		for (const token of segment.protected_tokens) {
			if (!proposedFragment.includes(token)) {
				return `Removed protected token ${token}.`;
			}
		}

		if (!fragmentToText(proposedFragment)) {
			return 'Removed all visible text from a segment.';
		}

		return '';
	}

	function validateTextEditResponse(payload, extraction, response){
		const normalized = normalizeTextEditResponse(response);
		const validEdits = [];

		if (!normalized.edits.length) {
			return {
				ok: true,
				value: {
					summary: normalized.summary || 'No text changes suggested.',
					edits: [],
					payload,
					noSuggestions: true
				}
			};
		}

		for (const edit of normalized.edits) {
			const segment = extraction.byId[edit.segment_id];
			if (!segment) {
				return { ok: false, error: `Unknown segment_id ${edit.segment_id}.` };
			}
			if (edit.original_fragment !== segment.original_fragment) {
				return { ok: false, error: `original_fragment mismatch for ${edit.segment_id}.` };
			}

			const fragmentError = validateTextEditFragment(segment, edit.proposed_fragment, edit);
			if (fragmentError) {
				return { ok: false, error: `${edit.segment_id}: ${fragmentError}` };
			}

			if (edit.proposed_fragment !== segment.original_fragment) {
				validEdits.push(edit);
			}
		}

		return {
			ok: true,
			value: {
				summary: validEdits.length ? (normalized.summary || 'Suggested text edits ready for review.') : 'No text changes suggested.',
				edits: validEdits,
				payload,
				noSuggestions: !validEdits.length
			}
		};
	}

	async function requestValidatedTextEdits(context, extraction, revisionGuidance, $row){
		let validationFeedback = '';

		for (let attempt = 1; attempt <= 3; attempt++) {
			$row.find('.cjg-state').text(attempt === 1 ? 'Generating text edits...' : `Retrying text edits (${attempt}/3)...`);

			const payload = buildTextEditPayload(context, extraction, revisionGuidance, validationFeedback);
			const response = await openaiGenerateStructuredJSON({
				instructions: TEXT_EDIT_SYSTEM_INSTRUCTIONS,
				payload,
				schema: TEXT_EDIT_SCHEMA,
				schemaName: 'page_text_edits'
			});

			const validated = validateTextEditResponse(payload, extraction, response);
			if (validated.ok) return validated.value;

			validationFeedback = validated.error;
			await delay(250);
		}

		throw new Error(validationFeedback || 'Unable to validate text edits.');
	}

	function applyTextEditsToRawContent(rawContent, segmentsById, edits){
		const { root } = createTextEditDocument(rawContent || '');

		(edits || []).forEach((edit) => {
			const segment = segmentsById[edit.segment_id];
			if (!segment) throw new Error(`Missing source segment ${edit.segment_id}.`);

			const el = findElementByPath(root, segment.path);
			if (!el) throw new Error(`Could not find segment ${edit.segment_id} in source content.`);

			if (el.innerHTML !== segment.original_fragment) {
				throw new Error(`Segment ${edit.segment_id} no longer matches the source HTML.`);
			}

			const fragmentError = validateTextEditFragment(segment, edit.proposed_fragment, edit);
			if (fragmentError) {
				throw new Error(`${edit.segment_id}: ${fragmentError}`);
			}

			el.innerHTML = edit.proposed_fragment;
		});

		return root ? root.innerHTML : '';
	}

	function buildCornerstoneFieldSnapshot(item, edits){
		const editMap = new Map();
		(edits || []).forEach((edit) => {
			if (edit && typeof edit.segment_id === 'string') {
				editMap.set(edit.segment_id, edit);
			}
		});

		const targetIds = [];
		(item.segmentOrder || []).forEach((segmentId) => {
			if (editMap.has(segmentId)) {
				targetIds.push(segmentId);
			}
		});

		return targetIds.map((segmentId) => {
			const segment = item.segmentsById[segmentId];
			const edit = editMap.get(segmentId);
			const fragment = edit ? edit.proposed_fragment : segment.original_fragment;
			return {
				...segment,
				current_fragment: fragment,
				current_text: fragmentToText(fragment)
			};
		});
	}

	function describeTextEditSegment(segment){
		if (!segment) return 'Segment';
		if (segment.source_mode === 'cornerstone') {
			const parts = [];
			if (segment.elementType) parts.push(segment.elementType);
			if (segment.fieldKey) parts.push(segment.fieldKey);
			parts.push(segment.pathLabel || segment.id || 'field');
			return parts.join(' • ');
		}
		return getTextEditSegmentLabel(segment);
	}

	function buildCornerstonePreviewHtml(fields){
		if (!Array.isArray(fields) || !fields.length) {
			return '<p>No changed Cornerstone text fields.</p>';
		}

		return fields.map((field) => `
			<div class="cjg-text-preview-field">
				<div class="cjg-text-preview-field-label">${escapeHtml(describeTextEditSegment(field))}</div>
				<div class="cjg-text-preview-field-body">${field.current_fragment}</div>
			</div>
		`).join('');
	}

	function buildCornerstoneCode(fields){
		return JSON.stringify((fields || []).map((field) => ({
			field_id: field.id,
			element_type: field.elementType || '',
			key: field.fieldKey || '',
			path: Array.isArray(field.path) ? field.path : [],
			content: field.current_fragment
		})), null, 2);
	}

	function buildCornerstoneUpdates(item, edits){
		const updates = [];

		(edits || []).forEach((edit) => {
			const segment = item.segmentsById[edit.segment_id];
			if (!segment) {
				throw new Error(`Missing source segment ${edit.segment_id}.`);
			}

			const fragmentError = validateTextEditFragment(segment, edit.proposed_fragment, edit);
			if (fragmentError) {
				throw new Error(`${edit.segment_id}: ${fragmentError}`);
			}

			if (edit.proposed_fragment === segment.original_fragment) return;

			updates.push({
				field_id: segment.id,
				path: Array.isArray(segment.path) ? segment.path : [],
				original_fragment: segment.original_fragment,
				proposed_fragment: edit.proposed_fragment
			});
		});

		return updates;
	}

	function buildTextEditSaveBody(item, edits){
		const acceptedEdits = Array.isArray(edits) ? edits : getAcceptedTextEdits(item);
		const markInternalLinksComplete = !!(item && item.reviewType === 'internal_links');

		if (item.mode === 'cornerstone') {
			return {
				source_hash: item.sourceHash,
				cornerstone_updates: buildCornerstoneUpdates(item, acceptedEdits),
				mark_internal_links_complete: markInternalLinksComplete
			};
		}

		return {
			content: applyTextEditsToRawContent(
				item.rawContent,
				item.segmentsById,
				acceptedEdits
			),
			source_hash: item.sourceHash,
			mark_internal_links_complete: markInternalLinksComplete
		};
	}

	function buildTextEditModalState(item){
		const acceptedEdits = getAcceptedTextEdits(item);

		if (item.mode === 'cornerstone') {
			const originalFields = buildCornerstoneFieldSnapshot(item, acceptedEdits.reduce((out, edit) => {
				const segment = item.segmentsById[edit.segment_id];
				if (!segment) return out;
				out.push({
					segment_id: edit.segment_id,
					proposed_fragment: segment.original_fragment
				});
				return out;
			}, []));
			const updatedFields = buildCornerstoneFieldSnapshot(item, acceptedEdits);
			const code = buildCornerstoneCode(updatedFields);

			return {
				updatedContent: code,
				saveBody: buildTextEditSaveBody(item, acceptedEdits),
				originalPreviewHtml: buildCornerstonePreviewHtml(originalFields),
				updatedPreviewHtml: buildCornerstonePreviewHtml(updatedFields),
				originalCode: buildCornerstoneCode(originalFields),
				updatedCode: code,
				readyMessage: 'Ready to review. Cornerstone preview shows extracted builder text fields.'
			};
		}

		const saveBody = buildTextEditSaveBody(item, acceptedEdits);
		const updatedContent = saveBody.content || '';

		return {
			updatedContent,
			saveBody,
			originalPreviewHtml: item.renderedHtml || item.rawContent || '',
			updatedPreviewHtml: updatedContent || item.rawContent || '',
			originalCode: item.rawContent || '',
			updatedCode: updatedContent || '',
			readyMessage: 'Ready to review.'
		};
	}

	function getTextEditRow(type, id){
		return $(`tr[data-type="${type}"][data-id="${id}"]`);
	}

	function getTextEditSegmentLabel(segment){
		if (!segment) return 'Segment';
		return `${segment.tag.toUpperCase()} • ${segment.pathLabel || '0'}`;
	}

	function tokenizeForDiff(text){
		return (text || '').match(/\S+\s*|\s+/g) || [];
	}

	function buildDiffMatrix(a, b){
		const matrix = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
		for (let i = a.length - 1; i >= 0; i--) {
			for (let j = b.length - 1; j >= 0; j--) {
				if (a[i] === b[j]) {
					matrix[i][j] = matrix[i + 1][j + 1] + 1;
				} else {
					matrix[i][j] = Math.max(matrix[i + 1][j], matrix[i][j + 1]);
				}
			}
		}
		return matrix;
	}

	function coalesceDiffOps(ops){
		const out = [];
		(ops || []).forEach((op) => {
			if (!op || !op.text) return;
			const last = out[out.length - 1];
			if (last && last.type === op.type) {
				last.text += op.text;
				return;
			}
			out.push({ ...op });
		});
		return out;
	}

	function countNonWhitespaceWords(text){
		return ((text || '').match(/\S+/g) || []).length;
	}

	function isMergeableEquality(text){
		const trimmed = (text || '').trim();
		if (!trimmed) return true;
		if (/[\r\n]/.test(text || '')) return false;
		if (/[.?!:;]/.test(trimmed)) return false;
		if (trimmed.length > 24) return false;
		return countNonWhitespaceWords(trimmed) <= 2;
	}

	function buildDiffOps(oldText, newText){
		const a = tokenizeForDiff(oldText);
		const b = tokenizeForDiff(newText);
		const matrix = buildDiffMatrix(a, b);
		let i = 0;
		let j = 0;
		const ops = [];

		while (i < a.length && j < b.length) {
			if (a[i] === b[j]) {
				ops.push({ type: 'equal', text: a[i] });
				i++;
				j++;
				continue;
			}

			if (matrix[i + 1][j] >= matrix[i][j + 1]) {
				ops.push({ type: 'del', text: a[i] });
				i++;
			} else {
				ops.push({ type: 'ins', text: b[j] });
				j++;
			}
		}

		while (i < a.length) {
			ops.push({ type: 'del', text: a[i] });
			i++;
		}

		while (j < b.length) {
			ops.push({ type: 'ins', text: b[j] });
			j++;
		}

		return coalesceDiffOps(ops);
	}

	function collapseShortEqualities(ops){
		const out = [];
		let chunk = [];
		let chunkHasChange = false;

		function flushChunk(){
			if (!chunk.length) return;
			if (!chunkHasChange) {
				out.push(...chunk.map((op) => ({ ...op })));
			} else {
				let oldText = '';
				let newText = '';
				chunk.forEach((op) => {
					if (op.type === 'equal' || op.type === 'del') oldText += op.text;
					if (op.type === 'equal' || op.type === 'ins') newText += op.text;
				});
				if (oldText) out.push({ type: 'del', text: oldText });
				if (newText) out.push({ type: 'ins', text: newText });
			}
			chunk = [];
			chunkHasChange = false;
		}

		function hasFutureChangeBeforeBoundary(startIndex){
			for (let idx = startIndex; idx < ops.length; idx++) {
				const op = ops[idx];
				if (!op) continue;
				if (op.type !== 'equal') return true;
				if (!isMergeableEquality(op.text)) return false;
			}
			return false;
		}

		ops.forEach((op, index) => {
			if (!op) return;
			if (op.type !== 'equal') {
				chunk.push(op);
				chunkHasChange = true;
				return;
			}

			if (isMergeableEquality(op.text) && chunkHasChange && hasFutureChangeBeforeBoundary(index + 1)) {
				chunk.push(op);
				return;
			}

			flushChunk();
			out.push({ ...op });
		});

		flushChunk();
		return coalesceDiffOps(out);
	}

	function renderWordDiffHtml(oldText, newText){
		const ops = collapseShortEqualities(buildDiffOps(oldText, newText));
		let html = '';

		ops.forEach((op) => {
			if (!op || !op.text) return;
			if (op.type === 'equal') {
				html += escapeHtml(op.text);
				return;
			}
			if (op.type === 'del') {
				html += `<span class="cjg-diff-del">${escapeHtml(op.text)}</span>`;
				return;
			}
			if (op.type === 'ins') {
				html += `<span class="cjg-diff-ins">${escapeHtml(op.text)}</span>`;
			}
		});

		return html;
	}

	function buildApprovalDiffs(item){
		return getAcceptedTextEdits(item).map((edit) => {
			const segment = item.segmentsById[edit.segment_id];
			if (!segment) return null;
			return {
				segment_id: edit.segment_id,
				label: describeTextEditSegment(segment),
				reason: edit.reason || 'Suggested change',
				diff_html: renderTextEditCardDiffHtml(segment, edit)
			};
		}).filter(Boolean);
	}

	async function directlyApplySingleTextEdit(item, edit){
		if (!item || !edit) {
			throw new Error('No edit was selected.');
		}

		const saveBody = buildTextEditSaveBody(item, [edit]);
		const hasChanges = item.mode === 'cornerstone'
			? !!(saveBody && Array.isArray(saveBody.cornerstone_updates) && saveBody.cornerstone_updates.length)
			: !!(saveBody && typeof saveBody.content === 'string' && saveBody.content !== (item.rawContent || ''));

		if (!hasChanges) {
			throw new Error('This edit has no pending changes to apply.');
		}

		return updateTextEditedContent(item.id, saveBody);
	}

	function buildApprovalRecord(item){
		if (!item || !item.saveBody) {
			throw new Error('No valid text edit payload was prepared.');
		}

		return {
			id: item.id,
			type: item.type,
			title: item.title || '(no title)',
			mode: item.mode || 'raw_html',
			summary: item.summary || 'Suggested text edits ready for review.',
			save_body: clonePlainData(item.saveBody),
			review_item: buildApprovalReviewItem(item),
			diff_blocks: buildApprovalDiffs(item)
		};
	}

	function upsertApprovalRecord(record){
		const key = getApprovalRecordKey(record);
		if (!key) {
			throw new Error('Could not identify the staged approval record.');
		}

		const existingIndex = approvalCache.findIndex((entry) => getApprovalRecordKey(entry) === key);
		if (existingIndex === -1) {
			approvalCache.push(record);
			return { replaced: false };
		}

		approvalCache[existingIndex] = record;
		return { replaced: true };
	}

	function removeApprovalRecordByKey(key){
		if (!key) return false;
		const originalLength = approvalCache.length;
		approvalCache = approvalCache.filter((entry) => getApprovalRecordKey(entry) !== key);
		return approvalCache.length !== originalLength;
	}

	function buildApprovalExportHtml(){
		if (!approvalCache.length) {
			throw new Error('No cached approval edits are ready to export.');
		}

		const siteLabel = SITE_NAME || 'Your Website';
		const embeddedData = {
			site_name: SITE_NAME || '',
			pages: approvalCache.map((record) => ({
				id: record.id,
				type: record.type,
				title: record.title || '(no title)',
				mode: record.mode || 'raw_html',
				save_body: clonePlainData(record.save_body),
				review_item: clonePlainData(record.review_item)
			}))
		};

		const pageCards = approvalCache.map((record, index) => `
			<details class="page-card" data-page-index="${index}" data-status="pending" open>
				<summary>
					<span class="page-title">${escapeHtml(record.title || '(no title)')}</span>
					<span class="page-meta">${escapeHtml(`${record.type} #${record.id} • ${record.mode === 'cornerstone' ? 'Cornerstone' : 'HTML'}`)}</span>
					<span class="page-status">Pending review</span>
				</summary>
				<div class="page-body">
					<p class="page-summary">${escapeHtml(record.summary || 'Suggested text edits ready for review.')}</p>
					${(Array.isArray(record.diff_blocks) ? record.diff_blocks : []).map((diff) => `
						<div class="edit-card" data-edit-id="${escapeHtml(diff.segment_id || '')}" data-edit-status="approved">
							<div class="edit-card-head">
								<div class="edit-label">${escapeHtml(diff.label || 'Edit')}</div>
								<div class="edit-reason">${escapeHtml(diff.reason || 'Suggested change')}</div>
							</div>
							<div class="edit-diff">${diff.diff_html || ''}</div>
							<div class="edit-actions">
								<button type="button" class="edit-toggle-button" data-edit-action="reject">Reject This Edit</button>
							</div>
						</div>
					`).join('')}
					<div class="page-actions">
						<button type="button" class="decision-button approve-button" data-action="approve" data-page-index="${index}">Approve</button>
						<button type="button" class="decision-button reject-button" data-action="reject" data-page-index="${index}">Reject</button>
					</div>
				</div>
			</details>
		`).join('');

		return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(siteLabel)} Proposed Edits</title>
<style>
body {
	font-family: Georgia, "Times New Roman", serif;
	margin: 0;
	padding: 32px 18px 56px;
	background: #f5f1e8;
	color: #1f2328;
}
.wrap {
	max-width: 1100px;
	margin: 0 auto;
}
h1 {
	margin: 0 0 12px;
	font-size: 34px;
}
.intro {
	background: #fffdf8;
	border: 1px solid #d8d1c3;
	border-radius: 10px;
	padding: 18px 20px;
	margin-bottom: 18px;
	box-shadow: 0 12px 28px rgba(76, 61, 43, 0.08);
}
.intro p {
	margin: 0 0 10px;
	line-height: 1.6;
}
.intro p:last-child {
	margin-bottom: 0;
}
.toolbar,
.footer-actions {
	display: flex;
	gap: 12px;
	flex-wrap: wrap;
	align-items: center;
	margin-bottom: 18px;
}
.footer-actions {
	margin-top: 24px;
}
.status-line {
	font-size: 15px;
	color: #5a4f41;
}
button {
	font: inherit;
	cursor: pointer;
	border-radius: 8px;
	border: 1px solid #6a5c4a;
	background: #fff;
	color: #1f2328;
	padding: 12px 16px;
}
button:hover {
	background: #faf6ee;
}
.approve-all-button,
.finalize-button {
	font-weight: 700;
}
.finalize-button {
	background: #1d4ed8;
	border-color: #1d4ed8;
	color: #fff;
}
.finalize-button:hover {
	background: #1e40af;
}
.page-list {
	display: grid;
	gap: 14px;
}
.page-card {
	border: 3px solid #c8c2b8;
	border-radius: 12px;
	background: #fff;
	overflow: hidden;
	box-shadow: 0 12px 28px rgba(76, 61, 43, 0.08);
}
.page-card[data-status="approved"] {
	border-color: #0f8a3a;
}
.page-card[data-status="rejected"] {
	border-color: #c02b2b;
}
.page-card > summary {
	list-style: none;
	display: grid;
	gap: 4px;
	padding: 18px 20px;
	cursor: pointer;
	background: #f9f6ef;
}
.page-card > summary::-webkit-details-marker {
	display: none;
}
.page-title {
	font-size: 22px;
	font-weight: 700;
}
.page-meta {
	font-size: 13px;
	color: #6a5c4a;
}
.page-status {
	font-size: 14px;
	font-weight: 700;
}
.page-card[data-status="approved"] .page-status {
	color: #0f8a3a;
}
.page-card[data-status="rejected"] .page-status {
	color: #c02b2b;
}
.page-card[data-status="pending"] .page-status {
	color: #8a6d1d;
}
.page-body {
	padding: 0 20px 20px;
}
.page-summary {
	margin: 0 0 16px;
	line-height: 1.6;
}
.edit-card {
	border: 1px solid #ddd6c9;
	border-radius: 10px;
	padding: 14px;
	background: #fffdf9;
	margin-bottom: 12px;
}
.edit-card[data-edit-status="rejected"] {
	opacity: 0.62;
}
.edit-card[data-edit-status="rejected"] .edit-diff {
	text-decoration: line-through;
}
.edit-card-head {
	margin-bottom: 10px;
}
.edit-label {
	font-weight: 700;
}
.edit-reason {
	font-size: 13px;
	color: #6a5c4a;
	margin-top: 4px;
}
.edit-diff {
	line-height: 1.7;
	padding: 12px;
	border-radius: 8px;
	background: #fff;
	border: 1px solid #e6dfd3;
}
.edit-actions {
	display: flex;
	gap: 10px;
	flex-wrap: wrap;
	margin-top: 10px;
}
.edit-toggle-button {
	font-size: 14px;
	padding: 8px 12px;
}
.cjg-diff-del {
	background: #f8d7da;
	color: #8a1f2d;
	text-decoration: line-through;
}
.cjg-diff-ins {
	background: #d1e7dd;
	color: #0f5132;
}
.page-actions {
	display: flex;
	gap: 12px;
	flex-wrap: wrap;
	padding-top: 8px;
}
.decision-button {
	font-size: 18px;
	font-weight: 700;
	padding: 14px 20px;
}
.approve-button {
	background: #15803d;
	border-color: #15803d;
	color: #fff;
}
.approve-button:hover {
	background: #166534;
}
.reject-button {
	background: #dc2626;
	border-color: #dc2626;
	color: #fff;
}
.reject-button:hover {
	background: #b91c1c;
}
@media (max-width: 720px) {
	body {
		padding: 18px 12px 42px;
	}
	h1 {
		font-size: 28px;
	}
	.page-title {
		font-size: 19px;
	}
}
</style>
</head>
<body>
<div class="wrap">
	<h1>${escapeHtml(siteLabel)} Proposed Edits</h1>
	<div class="intro">
		<p>This document shows proposed wording changes for your website. Please review each page and choose Approve or Reject.</p>
		<p>Approving a page means those wording changes can be applied later. Rejecting a page means those wording changes will not be used.</p>
		<p>After every page has been reviewed, click Finalize and Export to create the approval file to send back.</p>
	</div>
	<div class="toolbar">
		<button type="button" class="approve-all-button" id="approve-all">Approve All</button>
		<div class="status-line" id="review-status"></div>
	</div>
	<div class="page-list">
		${pageCards}
	</div>
	<div class="footer-actions">
		<button type="button" class="finalize-button" id="finalize-export">Finalize and Export</button>
	</div>
</div>
<script id="cjg-proposed-data" type="application/json">${serializeEmbeddedJson(embeddedData)}</script>
<script>
(function(){
	const REVIEW_REQUIRED_MESSAGE = ${JSON.stringify(APPROVAL_REVIEW_REQUIRED_MESSAGE)};
	const payload = JSON.parse(document.getElementById('cjg-proposed-data').textContent || '{"site_name":"","pages":[]}');
	const pageCards = Array.from(document.querySelectorAll('.page-card'));
	const pageStates = payload.pages.map(() => 'pending');
	const rejectedEditIdsByPage = payload.pages.map(() => new Set());

	function safeFilenameBase(value, fallback){
		const cleaned = String(value || '')
			.replace(/[<>:"/\\\\|?*\\u0000-\\u001f]/g, ' ')
			.replace(/\\s+/g, ' ')
			.trim();
		return cleaned || fallback;
	}

	function clonePlainData(value){
		return value == null ? value : JSON.parse(JSON.stringify(value));
	}

	function downloadTextFile(filename, text, mimeType){
		const blob = new Blob([text], { type: mimeType || 'text/plain;charset=utf-8' });
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.href = url;
		link.download = filename;
		document.body.appendChild(link);
		link.click();
		link.remove();
		setTimeout(() => URL.revokeObjectURL(url), 0);
	}

	function updateReviewStatus(){
		const approved = pageStates.filter((state) => state === 'approved').length;
		const rejected = pageStates.filter((state) => state === 'rejected').length;
		const pending = pageStates.length - approved - rejected;
		document.getElementById('review-status').textContent = 'Pending: ' + pending + ' • Approved: ' + approved + ' • Rejected: ' + rejected;
	}

	function setPageStatus(index, status){
		pageStates[index] = status;
		const card = pageCards[index];
		if (!card) return;
		card.dataset.status = status;
		card.open = false;
		const statusLabel = card.querySelector('.page-status');
		if (statusLabel) {
			statusLabel.textContent = status === 'approved' ? 'Approved' : 'Rejected';
		}
		updateReviewStatus();
	}

	function createTextEditDocument(html){
		const doc = new DOMParser().parseFromString('<div id="cjg-text-edit-root">' + (html || '') + '</div>', 'text/html');
		return {
			doc: doc,
			root: doc.getElementById('cjg-text-edit-root')
		};
	}

	function findElementByPath(root, path){
		let current = root;
		(Array.isArray(path) ? path : []).forEach(function(idx){
			if (!current || !current.children || !current.children[idx]) {
				current = null;
				return;
			}
			current = current.children[idx];
		});
		return current;
	}

	function getApprovedPageEdits(page, index){
		const reviewItem = page && page.review_item ? page.review_item : null;
		const rejected = rejectedEditIdsByPage[index] || new Set();
		return (Array.isArray(reviewItem && reviewItem.workingEdits) ? reviewItem.workingEdits : []).filter(function(edit){
			return edit && !rejected.has(edit.segment_id);
		});
	}

	function applyEditsToRawContent(rawContent, segmentsById, edits){
		const parsed = createTextEditDocument(rawContent || '');
		(edits || []).forEach(function(edit){
			const segment = segmentsById && segmentsById[edit.segment_id];
			if (!segment) {
				throw new Error('Missing source segment ' + edit.segment_id + '.');
			}
			const el = findElementByPath(parsed.root, segment.path);
			if (!el) {
				throw new Error('Could not find segment ' + edit.segment_id + ' in source content.');
			}
			if (el.innerHTML !== segment.original_fragment) {
				throw new Error('Segment ' + edit.segment_id + ' no longer matches the source HTML.');
			}
			el.innerHTML = edit.proposed_fragment;
		});
		return parsed.root ? parsed.root.innerHTML : '';
	}

	function buildCornerstoneUpdates(reviewItem, edits){
		const updates = [];
		(edits || []).forEach(function(edit){
			const segment = reviewItem.segmentsById && reviewItem.segmentsById[edit.segment_id];
			if (!segment) {
				throw new Error('Missing source segment ' + edit.segment_id + '.');
			}
			if (edit.proposed_fragment === segment.original_fragment) return;
			updates.push({
				field_id: segment.id,
				path: Array.isArray(segment.path) ? segment.path : [],
				original_fragment: segment.original_fragment,
				proposed_fragment: edit.proposed_fragment
			});
		});
		return updates;
	}

	function buildReviewedSaveBody(page, index){
		const reviewItem = page && page.review_item ? page.review_item : null;
		if (!reviewItem || !Array.isArray(reviewItem.workingEdits)) {
			return page.save_body;
		}

		const edits = getApprovedPageEdits(page, index);
		if (!edits.length) {
			return null;
		}

		if ((page.mode || reviewItem.mode) === 'cornerstone') {
			return {
				source_hash: reviewItem.sourceHash || (page.save_body && page.save_body.source_hash) || '',
				cornerstone_updates: buildCornerstoneUpdates(reviewItem, edits)
			};
		}

		return {
			source_hash: reviewItem.sourceHash || (page.save_body && page.save_body.source_hash) || '',
			content: applyEditsToRawContent(reviewItem.rawContent || '', reviewItem.segmentsById || {}, edits)
		};
	}

	document.addEventListener('click', function(event){
		const editButton = event.target.closest('[data-edit-action]');
		if (editButton) {
			const card = editButton.closest('.edit-card');
			const pageCard = editButton.closest('.page-card');
			const index = Number(pageCard && pageCard.getAttribute('data-page-index'));
			const editId = card ? card.getAttribute('data-edit-id') : '';
			if (!card || !Number.isFinite(index) || !editId) return;

			const rejected = rejectedEditIdsByPage[index];
			if (rejected.has(editId)) {
				rejected.delete(editId);
				card.dataset.editStatus = 'approved';
				editButton.textContent = 'Reject This Edit';
			} else {
				rejected.add(editId);
				card.dataset.editStatus = 'rejected';
				editButton.textContent = 'Restore This Edit';
			}
			return;
		}

		const button = event.target.closest('[data-action]');
		if (!button) return;
		const index = Number(button.getAttribute('data-page-index'));
		if (!Number.isFinite(index)) return;
		setPageStatus(index, button.getAttribute('data-action') === 'approve' ? 'approved' : 'rejected');
	});

	document.getElementById('approve-all').addEventListener('click', function(){
		pageStates.forEach((_, index) => setPageStatus(index, 'approved'));
	});

	document.getElementById('finalize-export').addEventListener('click', function(){
		if (pageStates.some((state) => state === 'pending')) {
			window.alert(REVIEW_REQUIRED_MESSAGE);
			return;
		}

		let approvedChanges;
		try {
			approvedChanges = payload.pages.map(function(page, index){
				if (pageStates[index] !== 'approved') return null;
				const saveBody = buildReviewedSaveBody(page, index);
				if (!saveBody) return null;
				const reviewItem = page.review_item ? clonePlainData(page.review_item) : null;
				if (reviewItem && Array.isArray(reviewItem.workingEdits)) {
					reviewItem.workingEdits = getApprovedPageEdits(page, index).map(function(edit){
						return clonePlainData(edit);
					});
				}
				return {
					id: page.id,
					type: page.type,
					title: page.title,
					mode: page.mode,
					save_body: saveBody,
					review_item: reviewItem
				};
			}).filter(Boolean);
		} catch (e) {
			window.alert('Could not export approved changes: ' + e.message);
			return;
		}

		const exportPayload = {
			site_name: payload.site_name || '',
			changes: approvedChanges
		};

		downloadTextFile(safeFilenameBase(payload.site_name || 'site', 'site') + '.changes', JSON.stringify(exportPayload, null, 2), 'application/json;charset=utf-8');
	});

	updateReviewStatus();
})();
</script>
</body>
</html>`;
	}

	function parseApprovedChangesFile(text){
		let parsed;
		try {
			parsed = JSON.parse(text);
		} catch (e) {
			throw new Error('Approved changes file is not valid JSON.');
		}

		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
			throw new Error('Approved changes file must contain a JSON object.');
		}

		if (!Array.isArray(parsed.changes)) {
			throw new Error('Approved changes file is missing a changes array.');
		}

		return {
			site_name: typeof parsed.site_name === 'string' ? parsed.site_name : '',
			changes: parsed.changes.map((change, index) => {
				if (!change || typeof change !== 'object' || Array.isArray(change)) {
					throw new Error(`Change ${index + 1} is invalid.`);
				}

				const id = parseInt(change.id, 10);
				const type = typeof change.type === 'string' ? change.type : '';
				const saveBody = clonePlainData(change.save_body);
				const reviewItem = change.review_item && typeof change.review_item === 'object' && !Array.isArray(change.review_item)
					? clonePlainData(change.review_item)
					: null;

				if (!Number.isFinite(id) || id <= 0) {
					throw new Error(`Change ${index + 1} is missing a valid id.`);
				}

				if (!['page', 'post'].includes(type)) {
					throw new Error(`Change ${index + 1} is missing a valid type.`);
				}

				if (!saveBody || typeof saveBody !== 'object' || Array.isArray(saveBody)) {
					throw new Error(`Change ${index + 1} is missing save_body.`);
				}

				if (typeof saveBody.source_hash !== 'string' || !saveBody.source_hash.trim()) {
					throw new Error(`Change ${index + 1} is missing source_hash.`);
				}

				return {
					id,
					type,
					title: typeof change.title === 'string' ? change.title : '',
					mode: typeof change.mode === 'string' ? change.mode : '',
					save_body: saveBody,
					review_item: reviewItem
				};
			})
		};
	}

	function buildImportedApprovalRecord(change){
		if (change && change.review_item && typeof change.review_item === 'object' && !Array.isArray(change.review_item)) {
			const reviewItem = buildApprovalReviewItem(change.review_item);
			reviewItem.id = change.id;
			reviewItem.type = change.type;
			reviewItem.title = change.title || reviewItem.title || '(no title)';
			reviewItem.mode = change.mode || reviewItem.mode || 'raw_html';
			reviewItem.summary = reviewItem.summary || 'Approved changes imported from file.';
			reviewItem.saveBody = clonePlainData(change.save_body);
			return buildApprovalRecord(reviewItem);
		}

		return {
			id: change.id,
			type: change.type,
			title: change.title || '(no title)',
			mode: change.mode || 'raw_html',
			summary: 'Approved changes imported from file. Review details are unavailable for this item.',
			save_body: clonePlainData(change.save_body),
			review_item: null,
			diff_blocks: []
		};
	}

	function loadApprovedChangesIntoCache(data){
		const results = {
			total: Array.isArray(data && data.changes) ? data.changes.length : 0,
			loaded: 0,
			replaced: 0,
			reviewable: 0,
			errors: 0
		};

		for (const change of (data && Array.isArray(data.changes) ? data.changes : [])) {
			const $row = getTextEditRow(change.type, change.id);

			try {
				const record = buildImportedApprovalRecord(change);
				const upsertResult = upsertApprovalRecord(record);
				results.loaded++;
				if (upsertResult.replaced) {
					results.replaced++;
				}
				if (record.review_item) {
					results.reviewable++;
				}

				if ($row.length) {
					$row.find('.cjg-state').text(record.review_item ? 'Loaded approved changes into cache' : 'Loaded approved changes into cache (review unavailable)');
					syncReviewChangesButtonForRow($row);
				}
			} catch (e) {
				results.errors++;
				if ($row.length) {
					$row.find('.cjg-state').text('Load failed: ' + e.message);
				}
			}
		}

		updateApprovalControls();
		return results;
	}

	async function applyApprovedChanges(data){
		const results = {
			total: Array.isArray(data && data.changes) ? data.changes.length : 0,
			applied: 0,
			errors: 0
		};

		for (const change of (data && Array.isArray(data.changes) ? data.changes : [])) {
			const $row = getTextEditRow(change.type, change.id);
			if ($row.length) {
				$row.find('.cjg-state').text('Applying approved changes...');
			}

			try {
				await updateTextEditedContent(change.id, change.save_body);
				results.applied++;
				removeApprovalRecordByKey(getApprovalRecordKey(change));

				if ($row.length) {
					$row.find('.cjg-ignore').prop('checked', false);
					$row.find('.cjg-edit-text').prop('checked', false);
					$row.find('.cjg-state').text('Approved changes applied');
					syncReviewChangesButtonForRow($row);
				}
			} catch (e) {
				results.errors++;
				if ($row.length) {
					$row.find('.cjg-state').text('Apply failed: ' + e.message);
				}
			}

			await delay(120);
		}

		updateApprovalControls();
		return results;
	}

	function isCapitalizationOnlyTextEdit(edit){
		if (!edit || typeof edit.original_fragment !== 'string' || typeof edit.proposed_fragment !== 'string') {
			return false;
		}
		return edit.original_fragment !== edit.proposed_fragment
			&& edit.original_fragment.toLowerCase() === edit.proposed_fragment.toLowerCase();
	}

	function isInternalLinkEdit(edit){
		return !!(edit && edit.edit_kind === 'internal_link');
	}

	function renderInternalLinkCardMetaHtml(edit){
		if (!isInternalLinkEdit(edit)) return '';

		const anchorText = normalizeWhitespace(edit && edit.anchor_text ? edit.anchor_text : '');
		const targetPath = normalizeWhitespace(edit && edit.target_path ? edit.target_path : '');
		if (!anchorText && !targetPath) return '';

		const rows = [];
		if (anchorText) {
			rows.push(`
				<div class="cjg-link-edit-quick-row">
					<span class="cjg-link-edit-quick-label">Anchored text</span>
					<span class="cjg-link-edit-quick-value">${escapeHtml(anchorText)}</span>
				</div>
			`);
		}
		if (targetPath) {
			rows.push(`
				<div class="cjg-link-edit-quick-row">
					<span class="cjg-link-edit-quick-label">Target URL</span>
					<span class="cjg-link-edit-quick-value">${escapeHtml(targetPath)}</span>
				</div>
			`);
		}

		return `<div class="cjg-link-edit-quick-meta">${rows.join('')}</div>`;
	}

	function renderInternalLinkEditHtml(segment, edit){
		const markupHtml = `<div class="cjg-link-edit-markup">${renderWordDiffHtml(segment.original_fragment, edit.proposed_fragment)}</div>`;
		return markupHtml;
	}

	function renderTextEditCardDiffHtml(segment, edit){
		if (isInternalLinkEdit(edit)) {
			return renderInternalLinkEditHtml(segment, edit);
		}

		return renderWordDiffHtml(
			fragmentToText(segment.original_fragment),
			fragmentToText(edit.proposed_fragment)
		);
	}

	function getVisibleTextEdits(item){
		return getAcceptedTextEdits(item).filter((edit) => !isCapitalizationOnlyTextEdit(edit));
	}

	function isRejectedTextEdit(edit){
		return !!(edit && edit.rejected);
	}

	function getAcceptedTextEdits(item){
		return Array.isArray(item && item.workingEdits)
			? item.workingEdits.filter((edit) => !isRejectedTextEdit(edit))
			: [];
	}

	function getRejectedVisibleTextEdits(item){
		return Array.isArray(item && item.workingEdits)
			? item.workingEdits.filter((edit) => isRejectedTextEdit(edit) && !isCapitalizationOnlyTextEdit(edit))
			: [];
	}

	function renderTextEditCards(item){
		const visibleEdits = getVisibleTextEdits(item);
		const rejectedEdits = getRejectedVisibleTextEdits(item);
		const showDirectApply = shouldStageForApproval(item) || !!item.fromApprovalCache;
		$('#cjg-text-diff-list').empty();

		visibleEdits.forEach((edit) => {
			const segment = item.segmentsById[edit.segment_id];
			if (!segment) return;
			$('#cjg-text-diff-list').append(`
				<div class="cjg-text-diff-card" data-edit-id="${edit.segment_id}">
					<div class="cjg-text-diff-card-head">
						<div class="cjg-text-diff-heading">
							<span class="cjg-text-diff-label">${escapeHtml(describeTextEditSegment(segment))}</span>
							${renderInternalLinkCardMetaHtml(edit)}
							<span class="cjg-text-diff-reason">${escapeHtml(edit.reason || 'Suggested change')}</span>
						</div>
						<div class="cjg-text-edit-card-actions">
							${showDirectApply ? '<button type="button" class="button button-small cjg-text-edit-direct-apply">Directly Apply</button>' : ''}
							<button type="button" class="cjg-text-edit-remove" aria-label="Reject this edit">Reject</button>
						</div>
					</div>
					<div class="cjg-text-diff-html">${renderTextEditCardDiffHtml(segment, edit)}</div>
					<div class="cjg-text-diff-edit">
						<textarea class="cjg-text-proposed-fragment">${escapeHtml(edit.proposed_fragment)}</textarea>
					</div>
				</div>
			`);
		});

		if (rejectedEdits.length) {
			$('#cjg-text-diff-list').append(`
				<div class="cjg-text-diff-minimized">
					<div class="cjg-text-diff-minimized-title">Minimized Rejected Suggestions</div>
					<div class="cjg-text-diff-minimized-list"></div>
				</div>
			`);

			const $list = $('#cjg-text-diff-list .cjg-text-diff-minimized-list').last();
			rejectedEdits.forEach((edit) => {
				const segment = item.segmentsById[edit.segment_id];
				if (!segment) return;
				const metaBits = [edit.reason || 'Rejected suggestion'];
				if (isInternalLinkEdit(edit)) {
					if (edit.anchor_text) metaBits.push(`Anchor: ${edit.anchor_text}`);
					if (edit.target_title) {
						metaBits.push(`Page: ${edit.target_title}`);
					} else if (edit.target_path) {
						metaBits.push(`Target: ${edit.target_path}`);
					}
				}
				$list.append(`
					<button type="button" class="cjg-text-edit-restore" data-edit-id="${escapeHtml(edit.segment_id)}">
						<span class="cjg-text-edit-restore-label">${escapeHtml(describeTextEditSegment(segment))}</span>
						<span class="cjg-text-edit-restore-meta">${escapeHtml(metaBits.join(' | '))}</span>
					</button>
				`);
			});
		}
	}

	function updateTextEditPreviewVisibility(){
		const rendered = textEditViewMode === 'rendered';
		$('#cjg-text-preview-original, #cjg-text-preview-updated').toggle(rendered);
		$('#cjg-text-code-original, #cjg-text-code-updated').toggle(!rendered);
		$('.cjg-text-view-toggle').removeClass('is-active');
		$(`.cjg-text-view-toggle[data-view="${textEditViewMode}"]`).addClass('is-active');
	}

	function refreshTextEditModalState(){
		if (!currentTextEditItem) return;

		try {
			const modalState = buildTextEditModalState(currentTextEditItem);
			currentTextEditItem.updatedContent = modalState.updatedContent;
			currentTextEditItem.saveBody = modalState.saveBody;
			currentTextEditItem.originalPreviewHtml = modalState.originalPreviewHtml;
			currentTextEditItem.updatedPreviewHtml = modalState.updatedPreviewHtml;
			currentTextEditItem.originalCode = modalState.originalCode;
			currentTextEditItem.updatedCode = modalState.updatedCode;
			const hasPendingSave = currentTextEditItem.mode === 'cornerstone'
				? !!(modalState.saveBody && Array.isArray(modalState.saveBody.cornerstone_updates) && modalState.saveBody.cornerstone_updates.length)
				: modalState.updatedContent !== (currentTextEditItem.rawContent || '');
			const rejectedCount = Array.isArray(currentTextEditItem.workingEdits)
				? currentTextEditItem.workingEdits.filter((edit) => isRejectedTextEdit(edit)).length
				: 0;
			if (hasPendingSave) {
				const rejectedNotice = rejectedCount ? ` ${rejectedCount} minimized suggestion${rejectedCount === 1 ? ' stays' : 's stay'} rejected unless restored.` : '';
				$('#cjg-text-modal-status').text(`${modalState.readyMessage}${rejectedNotice}`);
				$('#cjg-text-accept').prop('disabled', false);
			} else {
				$('#cjg-text-modal-status').text(
					rejectedCount
						? `No remaining edits to accept. ${rejectedCount} minimized suggestion${rejectedCount === 1 ? ' is' : 's are'} currently rejected.`
						: 'No remaining edits to accept.'
				);
				$('#cjg-text-accept').prop('disabled', true);
			}
		} catch (e) {
			currentTextEditItem.updatedContent = '';
			currentTextEditItem.saveBody = null;
			$('#cjg-text-modal-status').text(`Fix before accept: ${e.message}`);
			$('#cjg-text-accept').prop('disabled', true);
		}

		$('#cjg-text-preview-original').html(currentTextEditItem.originalPreviewHtml || '');
		$('#cjg-text-preview-updated').html(currentTextEditItem.updatedPreviewHtml || '');
		$('#cjg-text-code-original').text(currentTextEditItem.originalCode || '');
		$('#cjg-text-code-updated').text(currentTextEditItem.updatedCode || '');
		updateTextEditPreviewVisibility();
	}

	function renderTextEditModal(item){
		const modeLabel = item.mode === 'cornerstone' ? 'Cornerstone' : 'HTML';
		$('#cjg-text-modal-title').text(item.title || '(no title)');
		$('#cjg-text-modal-meta').text(`${item.type} #${item.id} • ${textEditQueue.length} queued behind this item`);
		$('#cjg-text-modal-summary').text(item.summary || 'Suggested text edits ready for review.');
		$('#cjg-text-modal-meta').text(`${item.type} #${item.id} • ${modeLabel} • ${textEditQueue.length} queued behind this item`);
		$('#cjg-text-revise-guidance').val('');
		$('#cjg-text-modal-status').text('');
		$('#cjg-text-accept, #cjg-text-reject, #cjg-text-revise').prop('disabled', false);
		renderTextEditCards(item);

		refreshTextEditModalState();
		$('#cjg-text-edit-modal').show();
	}

	function closeTextEditModal(){
		$('#cjg-text-edit-modal').hide();
	}

	function advanceTextEditQueue(){
		if (textEditQueue.length) {
			currentTextEditItem = textEditQueue.shift();
			renderTextEditModal(currentTextEditItem);
			return;
		}

		currentTextEditItem = null;
		closeTextEditModal();
	}

	function enqueueTextEditItem(item){
		textEditQueue.push(item);
		if (!currentTextEditItem) {
			advanceTextEditQueue();
		}
	}

	async function queueTextEditSuggestionForRow($row, revisionGuidance = ''){
		const id = $row.data('id');
		const type = $row.data('type');
		const $state = $row.find('.cjg-state');

		if (!aiProviderReady()) {
			throw new Error(aiMissingMessage());
		}

		$state.text('Loading text edit context...');
		const context = await fetchTextEditContext(id);
		if (!context || !context.text_edit || !context.text_edit.supported) {
			throw new Error((context && context.text_edit && context.text_edit.reason) ? context.text_edit.reason : 'Text editing is not supported for this content.');
		}
		const extraction = context.text_edit.mode === 'cornerstone'
			? extractCornerstoneTextSegments(context)
			: extractTextEditSegments(context.raw_content || '');
		if (!extraction.segments.length) {
			return { status: 'unchanged' };
		}

		const suggestion = await requestValidatedTextEdits(context, extraction, revisionGuidance, $row);
		if (!suggestion.edits.length) {
			return { status: 'unchanged' };
		}

		return {
			status: 'queued',
			item: {
				id: context.id,
				type,
				title: context.title || '',
				mode: context.text_edit.mode || extraction.mode || 'raw_html',
				sourceHash: context.source_hash || '',
				rawContent: extraction.normalized_content || context.raw_content || '',
				renderedHtml: context.rendered_html || extraction.normalized_content || '',
				cornerstoneStorage: context.cornerstone_storage || '',
				summary: suggestion.summary,
				segmentsById: extraction.byId,
				segmentOrder: extraction.segments.map((segment) => segment.id),
				workingEdits: suggestion.edits.map((edit) => ({ ...edit }))
			}
		};
	}

	async function batchTextEdit(type){
		if (textEditBatchRunning[type]) return;
		if (!aiProviderReady()) {
			setBatchStatus(type, aiMissingMessage());
			return;
		}

		const $tbody = type === 'page' ? $pagesTable : $postsTable;
		const rows = $tbody.find('tr[data-id]').toArray().filter((row) => {
			const $row = $(row);
			const $checkbox = $row.find('.cjg-edit-text');
			return $checkbox.length && !$checkbox.is(':disabled') && $checkbox.is(':checked');
		});

		if (!rows.length) {
			setBatchStatus(type, 'No rows selected for text editing.');
			return;
		}

		textEditBatchRunning[type] = true;
		let queued = 0;
		let unchanged = 0;
		let errors = 0;
		let dispatched = 0;
		let completed = 0;

		rows.forEach((row, index) => {
			$(row).find('.cjg-state').text(index === 0 ? 'Dispatching text edit request...' : `Waiting to dispatch (${index}s)...`);
		});

		const tasks = rows.map((row, index) => (async () => {
			const $row = $(row);

			await delay(index * 1000);
			dispatched++;
			setBatchStatus(type, `Edit all running: ${completed}/${rows.length} finished, ${dispatched}/${rows.length} dispatched`);

			try {
				const result = await queueTextEditSuggestionForRow($row);
				if (result.status === 'queued') {
					queued++;
					enqueueTextEditItem(result.item);
					$row.find('.cjg-state').text('Queued for review');
				} else {
					unchanged++;
					$row.find('.cjg-state').text('No text changes suggested');
				}
			} catch (e) {
				errors++;
				$row.find('.cjg-state').text('Error: ' + e.message);
			} finally {
				completed++;
				setBatchStatus(type, `Edit all running: ${completed}/${rows.length} finished, ${dispatched}/${rows.length} dispatched`);
			}
		})());

		await Promise.all(tasks);

		textEditBatchRunning[type] = false;
		setBatchStatus(type, `Edit all finished: ${queued} queued, ${unchanged} unchanged, ${errors} errors`);
	}

	// ==========================
	// INTERNAL LINK FLOW
	// ==========================

	const internalLinkVerificationCache = new Map();

	function isInternalLinkRateLimitError(error){
		const message = normalizeWhitespace(error && error.message ? error.message : String(error || '')).toLowerCase();
		if (!message) return false;

		return message.includes('rate limit')
			|| message.includes('rate_limit')
			|| message.includes('too many requests')
			|| message.includes('usage limit')
			|| message.includes('requests per min')
			|| message.includes('tokens per min')
			|| message.includes('"type":"rate_limit_error"')
			|| message.includes('"code":"rate_limit_exceeded"')
			|| message.includes(' 429')
			|| message.startsWith('429');
	}

	function getInternalLinkRateLimitPauseMs(error, attempt){
		const message = String(error && error.message ? error.message : '');
		const retrySecondsMatch = message.match(/try again in\s+([0-9]+(?:\.[0-9]+)?)s/i);
		const retryMsMatch = message.match(/try again in\s+([0-9]+)\s*ms/i);

		if (retryMsMatch) {
			return Math.min(INTERNAL_LINK_RATE_LIMIT_MAX_PAUSE_MS, Math.max(2000, parseInt(retryMsMatch[1], 10) + 1000));
		}

		if (retrySecondsMatch) {
			return Math.min(INTERNAL_LINK_RATE_LIMIT_MAX_PAUSE_MS, Math.max(2000, Math.ceil(parseFloat(retrySecondsMatch[1]) * 1000) + 1000));
		}

		return Math.min(
			INTERNAL_LINK_RATE_LIMIT_MAX_PAUSE_MS,
			INTERNAL_LINK_RATE_LIMIT_BASE_PAUSE_MS * Math.pow(2, Math.max(0, attempt - 1))
		);
	}

	function updateInternalLinkCatalogProgress(statusType, state, detail = ''){
		const completed = Math.min(state && Number.isFinite(state.completed) ? state.completed : 0, state && Number.isFinite(state.total) ? state.total : 0);
		const total = state && Number.isFinite(state.total) ? state.total : 0;
		const active = Math.max(
			(state && Number.isFinite(state.started) ? state.started : 0) - completed,
			0
		);
		const suffix = detail || `${active} active`;
		const message = `Preparing site context: ${completed}/${total} complete, ${suffix}`;
		setBatchStatus(statusType, message);
	}

	async function waitForInternalLinkCatalogPause(statusType, state){
		while (state && state.pauseUntil && Date.now() < state.pauseUntil) {
			const remainingMs = Math.max(state.pauseUntil - Date.now(), 0);
			updateInternalLinkCatalogProgress(statusType, state, `paused ${Math.ceil(remainingMs / 1000)}s for rate limit`);
			await delay(Math.min(1000, remainingMs || 1000));
		}
	}

	function noteInternalLinkCatalogRateLimit(statusType, state, error, attempt){
		const pauseMs = getInternalLinkRateLimitPauseMs(error, attempt);
		state.pauseUntil = Math.max(state && state.pauseUntil ? state.pauseUntil : 0, Date.now() + pauseMs);
		state.rateLimitHits = (state && Number.isFinite(state.rateLimitHits) ? state.rateLimitHits : 0) + 1;
		updateInternalLinkCatalogProgress(statusType, state, `rate limited, pausing ${Math.ceil((state.pauseUntil - Date.now()) / 1000)}s`);
	}

	function getSiteHomeBaseUrl(){
		try {
			return new URL(SITE_HOME_URL || '/', window.location.origin);
		} catch (e) {
			return new URL('/', window.location.origin);
		}
	}

	function truncateForModel(text, maxChars = 6000){
		const normalized = normalizeWhitespace(text || '');
		if (normalized.length <= maxChars) return normalized;
		return `${normalized.slice(0, maxChars).trim()}...`;
	}

	function tokenizeStructuredIdentifier(value){
		return String(value || '')
			.replace(/([a-z0-9])([A-Z])/g, '$1_$2')
			.toLowerCase()
			.split(/[^a-z0-9]+/)
			.filter(Boolean);
	}

	function getInternalLinkTargetCount(){
		const parsed = parseInt(($internalLinkTarget.val() || '').toString().trim(), 10);
		if (!Number.isFinite(parsed) || parsed < 1) {
			throw new Error('Target internal links must be a whole number of 1 or more.');
		}
		return parsed;
	}

	function normalizeInternalLinkKey(value){
		const input = String(value || '').trim();
		if (!input || input.startsWith('#') || /^(mailto|tel|sms|javascript):/i.test(input)) {
			return '';
		}

		let url;
		try {
			url = new URL(input, getSiteHomeBaseUrl());
		} catch (e) {
			return '';
		}

		const siteBase = getSiteHomeBaseUrl();
		if (url.origin !== siteBase.origin) {
			return '';
		}

		let out = `${url.pathname || '/'}`;
		if (url.search) out += url.search;
		out = out.replace(/\/{2,}/g, '/');
		if (out.length > 1 && out.endsWith('/')) {
			out = out.slice(0, -1);
		}
		return out || '/';
	}

	function reindexInternalLinkSegments(base, predicate){
		const segments = (base && Array.isArray(base.segments) ? base.segments : []).filter(predicate);
		const byId = {};
		segments.forEach((segment) => {
			byId[segment.id] = segment;
		});

		return {
			mode: base && base.mode ? base.mode : 'raw_html',
			normalized_content: base && typeof base.normalized_content === 'string' ? base.normalized_content : '',
			segments,
			byId
		};
	}

	function isInternalLinkCornerstoneSegment(segment){
		const keyTokens = tokenizeStructuredIdentifier(segment && (segment.fieldKey || segment.tag) ? (segment.fieldKey || segment.tag) : '');
		const typeTokens = tokenizeStructuredIdentifier(segment && segment.elementType ? segment.elementType : '');
		const keyJoined = keyTokens.join('_');
		const typeJoined = typeTokens.join('_');

		if (!keyJoined && !typeJoined) return false;

		const deniedKeys = [
			'title',
			'label',
			'headline',
			'heading',
			'subheadline',
			'subtitle',
			'tab_title',
			'tab_label',
			'accordion_title',
			'toggle_title',
			'button_text',
			'button_text_alt'
		];
		if (deniedKeys.some((token) => keyJoined.includes(token))) {
			return false;
		}

		if ((typeJoined.includes('headline') || typeJoined.includes('heading')) && keyJoined === 'html') {
			return false;
		}

		const allowedKeys = [
			'content',
			'text',
			'text_content',
			'html',
			'description',
			'summary',
			'message',
			'lead',
			'subtext',
			'quote',
			'citation',
			'accordion_content',
			'toggle_content'
		];

		return allowedKeys.some((token) => keyJoined.includes(token));
	}

	function buildInternalLinkExtraction(context){
		if (context && context.text_edit && context.text_edit.mode === 'cornerstone') {
			return reindexInternalLinkSegments(
				extractCornerstoneTextSegments(context),
				(segment) => isInternalLinkCornerstoneSegment(segment)
			);
		}

		return reindexInternalLinkSegments(
			extractTextEditSegments(context && context.raw_content ? context.raw_content : ''),
			(segment) => INTERNAL_LINK_ALLOWED_RAW_TAGS.has(segment.tag)
		);
	}

	function extractLinkableTextRuns(fragment){
		const { doc, root } = createTextEditDocument(fragment || '');
		const runs = [];
		const seen = new Set();
		const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
			acceptNode(node){
				if (!node || !node.parentElement) return NodeFilter.FILTER_REJECT;
				if (node.parentElement.closest('a,script,style,noscript,code,pre')) {
					return NodeFilter.FILTER_REJECT;
				}
				return normalizeWhitespace(node.nodeValue || '') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
			}
		});

		let current = walker.nextNode();
		while (current) {
			const text = normalizeWhitespace(current.nodeValue || '');
			if (text && !seen.has(text)) {
				seen.add(text);
				runs.push(text);
			}
			current = walker.nextNode();
		}

		return runs.slice(0, 12);
	}

	function collectInternalLinkStats(context, extraction){
		const currentPagePath = normalizeInternalLinkKey((context && (context.relative_url || context.permalink)) || '');
		const linkedPaths = new Set();
		let total = 0;

		(extraction && Array.isArray(extraction.segments) ? extraction.segments : []).forEach((segment) => {
			const { root } = createTextEditDocument(segment.original_fragment || '');
			Array.from(root ? root.querySelectorAll('a[href]') : []).forEach((anchor) => {
				const key = normalizeInternalLinkKey(anchor.getAttribute('href') || '');
				if (!key || key === currentPagePath) return;
				total++;
				linkedPaths.add(key);
			});
		});

		return {
			total,
			linkedPaths
		};
	}

	function collectRenderedInternalLinkPaths(context){
		const currentPagePath = normalizeInternalLinkKey((context && (context.relative_url || context.permalink)) || '');
		const linkedPaths = new Set();
		const html = context && typeof context.rendered_html === 'string' ? context.rendered_html : '';
		const { root } = createTextEditDocument(html);

		Array.from(root ? root.querySelectorAll('a[href]') : []).forEach((anchor) => {
			const key = normalizeInternalLinkKey(anchor.getAttribute('href') || '');
			if (!key || key === currentPagePath) return;
			linkedPaths.add(key);
		});

		return linkedPaths;
	}

	function filterRenderedDuplicateInternalLinkSuggestions(context, normalizedSuggestions){
		const renderedLinkedPaths = collectRenderedInternalLinkPaths(context);
		const suggestions = normalizedSuggestions && Array.isArray(normalizedSuggestions.suggestions)
			? normalizedSuggestions.suggestions
			: [];
		const kept = [];
		const rejected = [];

		suggestions.forEach((suggestion) => {
			const targetPath = normalizeInternalLinkKey(suggestion && suggestion.target_path ? suggestion.target_path : '');
			if (targetPath && renderedLinkedPaths.has(targetPath)) {
				rejected.push({
					...suggestion,
					reason: `Target URL ${targetPath} already appears in the rendered page HTML.`
				});
				return;
			}

			kept.push(suggestion);
		});

		return {
			summary: normalizedSuggestions && normalizedSuggestions.summary ? normalizedSuggestions.summary : 'Internal link opportunities identified.',
			suggestions: kept,
			rejected
		};
	}

	function buildInternalLinkCatalogPayload(catalog){
		return (catalog && Array.isArray(catalog.items) ? catalog.items : []).map((target) => ({
			id: target.id,
			post_type: target.type || '',
			title: target.title || '',
			target_path: target.normalized_path || target.relative_url || '',
			summary: target.summary || '',
			source_hash: target.source_hash || ''
		}));
	}

	function buildInternalLinkSuggestionPayload(context, extraction, catalog, currentStats, targetCount, validationFeedback, revisionGuidance = ''){
		return {
			page: {
				id: context.id,
				title: context.title || '',
				post_type: context.type || '',
				status: context.status || '',
				relative_url: context.relative_url || '',
				current_internal_link_count: currentStats.total || 0,
				target_internal_link_count: targetCount,
				links_needed: Math.max(0, targetCount - (currentStats.total || 0))
			},
			guidance: {
				global: normalizeWhitespace($('#cjg-internal-link-guidance').val() || ''),
				page_specific: normalizeWhitespace(revisionGuidance || ''),
				validation_feedback: normalizeWhitespace(validationFeedback || '')
			},
			full_page_text: truncateForModel(domToText(context.rendered_html || context.raw_content || ''), 7000),
			existing_internal_link_paths: Array.from(currentStats.linkedPaths || []),
			editable_segments: (extraction && Array.isArray(extraction.segments) ? extraction.segments : []).map((segment) => ({
				segment_id: segment.id,
				tag: segment.tag,
				element_type: segment.elementType || '',
				field_key: segment.fieldKey || '',
				path: segment.pathLabel || '',
				original_text: segment.original_text,
				text_runs: extractLinkableTextRuns(segment.original_fragment)
			})),
			catalog: buildInternalLinkCatalogPayload(catalog)
		};
	}

	function normalizeInternalLinkSuggestionResponse(response, extraction, catalog){
		const targetMap = new Map((catalog && Array.isArray(catalog.items) ? catalog.items : []).map((target) => [target.normalized_path, target]));
		const seenSegments = new Set();
		const seenTargets = new Set();
		const out = [];

		(Array.isArray(response && response.suggestions) ? response.suggestions : []).forEach((entry) => {
			const segmentId = (entry && typeof entry.segment_id === 'string') ? entry.segment_id.trim() : '';
			const anchorText = normalizeWhitespace((entry && entry.anchor_text) ? entry.anchor_text : '');
			const targetPath = normalizeInternalLinkKey((entry && entry.target_path) ? entry.target_path : '');
			const reason = normalizeWhitespace((entry && entry.reason) ? entry.reason : '');
			const segment = extraction && extraction.byId ? extraction.byId[segmentId] : null;

			if (!segment || !anchorText || !targetPath) return;
			if (!targetMap.has(targetPath)) return;
			if (seenSegments.has(segmentId) || seenTargets.has(targetPath)) return;
			if (INTERNAL_LINK_GENERIC_ANCHORS.has(anchorText.toLowerCase())) return;
			if (!normalizeWhitespace(segment.original_text || '').toLowerCase().includes(anchorText.toLowerCase())) return;

			seenSegments.add(segmentId);
			seenTargets.add(targetPath);
			out.push({
				segment_id: segmentId,
				anchor_text: anchorText,
				target_path: targetPath,
				reason: reason || 'Natural internal link opportunity'
			});
		});

		return {
			summary: normalizeWhitespace((response && response.summary) ? response.summary : '') || 'Internal link opportunities identified.',
			suggestions: out
		};
	}

	async function summarizeInternalLinkTarget(item, statusType, catalogState){
		const context = await fetchTextEditContext(item.id);
		const pageText = truncateForModel(domToText((context && (context.rendered_html || context.raw_content)) || ''), 7000);
		if (!pageText) {
			return item.title || item.relative_url || '';
		}

		for (let attempt = 1; attempt <= INTERNAL_LINK_SUMMARY_MAX_ATTEMPTS; attempt++) {
			await waitForInternalLinkCatalogPause(statusType, catalogState);

			try {
				const response = await cloudRunJob(
					'internal_link_summary',
					{
						page: {
							id: item.id,
							title: item.title || '',
							post_type: item.type || '',
							relative_url: item.relative_url || ''
						},
						full_page_text: pageText
					},
					{
						wp_post_id: item.id,
						title: item.title || '',
						post_type: item.type || '',
						url: item.relative_url || ''
					}
				);

				return normalizeWhitespace(response && response.summary ? response.summary : '') || item.title || item.relative_url || '';
			} catch (e) {
				if (!isInternalLinkRateLimitError(e) || attempt === INTERNAL_LINK_SUMMARY_MAX_ATTEMPTS) {
					throw e;
				}

				noteInternalLinkCatalogRateLimit(statusType, catalogState, e, attempt);
			}
		}

		return item.title || item.relative_url || '';
	}

	function normalizeInternalLinkCatalogResponse(response){
		const rawItems = Array.isArray(response && response.items) ? response.items : [];
		const items = rawItems
			.map((item) => {
				const normalizedPath = normalizeInternalLinkKey(item && (item.relative_url || item.permalink) ? (item.relative_url || item.permalink) : '');
				return normalizedPath ? {
					id: item.id,
					type: item.type || '',
					title: item.title || '',
					relative_url: item.relative_url || '',
					permalink: item.permalink || '',
					normalized_path: normalizedPath,
					source_hash: item.source_hash || '',
					summary: item.summary_current ? (item.summary || '') : '',
					summary_exists: !!item.summary_exists,
					summary_current: !!item.summary_current
				} : null;
			})
			.filter(Boolean);
		return {
			items,
			byPath: new Map(items.map((item) => [item.normalized_path, item]))
		};
	}

	async function refreshInternalLinkCatalogItem(item){
		const response = await fetchInternalLinkCatalog();
		const latest = (Array.isArray(response && response.items) ? response.items : [])
			.find((entry) => String(entry && entry.id) === String(item.id));
		if (!latest || !latest.source_hash) {
			throw new Error(`Catalog entry ${item.id} is no longer available.`);
		}
		item.title = latest.title || item.title || '';
		item.type = latest.type || item.type || '';
		item.relative_url = latest.relative_url || item.relative_url || '';
		item.permalink = latest.permalink || item.permalink || '';
		item.normalized_path = normalizeInternalLinkKey(item.relative_url || item.permalink || '');
		item.source_hash = latest.source_hash;
		return item;
	}

	async function summarizeAndStoreInternalLinkTarget(item, statusType, catalogState){
		for (let attempt = 1; attempt <= 2; attempt++) {
			const summary = await summarizeInternalLinkTarget(item, statusType, catalogState);
			try {
				const stored = await storeInternalLinkCatalogSummary(item.id, summary, item.source_hash);
				item.summary = normalizeWhitespace(stored && stored.summary ? stored.summary : summary);
				item.source_hash = stored && stored.source_hash ? stored.source_hash : item.source_hash;
				item.summary_exists = true;
				item.summary_current = true;
				return item;
			} catch (error) {
				if (error.status !== 409 || attempt === 2) throw error;
				await refreshInternalLinkCatalogItem(item);
			}
		}
		return item;
	}

	async function ensureInternalLinkCatalog(statusType, options = {}){
		const forceReload = !!(options && options.forceReload);
		if (!forceReload && internalLinkCatalog && !internalLinkCatalog.incomplete && Array.isArray(internalLinkCatalog.items) && internalLinkCatalog.items.length) {
			return internalLinkCatalog;
		}
		if (internalLinkCatalogPromise) {
			return internalLinkCatalogPromise;
		}

		const work = (async () => {
			setBatchStatus(statusType, 'Preparing published pages for internal linking...');
			const response = await fetchInternalLinkCatalog();
			const catalog = normalizeInternalLinkCatalogResponse(response);
			const items = catalog.items;
			const staleItems = items.filter((item) => !item.summary_current || !item.summary);
			const catalogState = {
				total: staleItems.length,
				started: 0,
				completed: 0,
				pauseUntil: 0,
				rateLimitHits: 0,
				errors: []
			};

			if (!items.length) {
				internalLinkCatalog = { ...catalog, incomplete: false };
				setBatchStatus(statusType, 'No published pages or posts are available for internal linking.');
				return internalLinkCatalog;
			}

			if (!staleItems.length) {
				internalLinkCatalog = { ...catalog, incomplete: false };
				setBatchStatus(statusType, `Site context ready: ${items.length} pages and posts checked.`);
				return internalLinkCatalog;
			}

			updateInternalLinkCatalogProgress(statusType, catalogState, 'starting missing and stale entries...');

			const tasks = staleItems.map((item, index) => (async () => {
				await delay(index * INTERNAL_LINK_CATALOG_STAGGER_MS);
				catalogState.started++;
				updateInternalLinkCatalogProgress(statusType, catalogState);

				try {
					await summarizeAndStoreInternalLinkTarget(item, statusType, catalogState);
				} catch (error) {
					item.summary = '';
					item.summary_current = false;
					item.catalog_error = error.message;
					catalogState.errors.push({ id: item.id, title: item.title || '', message: error.message });
				} finally {
					catalogState.completed++;
					updateInternalLinkCatalogProgress(statusType, catalogState);
				}
			})());

			await Promise.all(tasks);

			const ready = items.filter((item) => item.summary_current && item.summary).length;
			const failed = catalogState.errors.length;
			internalLinkCatalog = {
				items,
				byPath: new Map(items.map((item) => [item.normalized_path, item])),
				counts: {
					total: items.length,
					ready,
					missing: failed,
					stale: 0
				},
				incomplete: failed > 0,
				errors: catalogState.errors
			};

			if (failed) {
				const message = `Site context partially ready: ${ready}/${items.length} pages and posts checked; ${failed} failed and will retry next time.`;
				setBatchStatus(statusType, message);
			} else {
				const message = `Site context ready: ${items.length} pages and posts checked; ${staleItems.length} prepared${catalogState.rateLimitHits ? ` after ${catalogState.rateLimitHits} rate-limit pause${catalogState.rateLimitHits === 1 ? '' : 's'}` : ''}.`;
				setBatchStatus(statusType, message);
			}
			return internalLinkCatalog;
		})();

		internalLinkCatalogPromise = work;
		try {
			return await work;
		} catch (error) {
			internalLinkCatalog = null;
			throw error;
		} finally {
			if (internalLinkCatalogPromise === work) {
				internalLinkCatalogPromise = null;
			}
		}
	}

	async function verifyInternalLinkTarget(target){
		const key = target && target.normalized_path ? target.normalized_path : '';
		if (!key) return false;
		if (internalLinkVerificationCache.has(key)) {
			return internalLinkVerificationCache.get(key);
		}

		const promise = (async () => {
			try {
				const url = new URL(target.relative_url || target.permalink || '/', getSiteHomeBaseUrl());
				let response = null;

				try {
					response = await fetch(url.toString(), {
						method: 'HEAD',
						credentials: 'same-origin',
						redirect: 'follow'
					});
				} catch (e) {
					response = null;
				}

				if (!response || !response.ok) {
					response = await fetch(url.toString(), {
						method: 'GET',
						credentials: 'same-origin',
						redirect: 'follow'
					});
				}

				return !!(response && response.ok);
			} catch (e) {
				return false;
			}
		})();

		internalLinkVerificationCache.set(key, promise);
		return promise;
	}

	function buildWhitespaceNormalizedIndex(text){
		const raw = String(text || '');
		let normalized = '';
		const rawIndexByNormalizedIndex = [];
		let pendingWhitespaceIndex = null;
		let started = false;

		for (let index = 0; index < raw.length; index++) {
			const ch = raw[index];
			if (/\s/.test(ch)) {
				if (started && pendingWhitespaceIndex === null) {
					pendingWhitespaceIndex = index;
				}
				continue;
			}

			if (started && pendingWhitespaceIndex !== null) {
				normalized += ' ';
				rawIndexByNormalizedIndex.push(pendingWhitespaceIndex);
			}

			normalized += ch;
			rawIndexByNormalizedIndex.push(index);
			started = true;
			pendingWhitespaceIndex = null;
		}

		return { normalized, rawIndexByNormalizedIndex };
	}

	function isInternalLinkBoundaryChar(ch){
		return !ch || !/[A-Za-z0-9]/.test(ch);
	}

	function findInternalLinkMatchInNode(nodeValue, anchorText){
		const normalizedAnchor = normalizeWhitespace(anchorText || '');
		if (!normalizedAnchor) return null;

		const map = buildWhitespaceNormalizedIndex(nodeValue || '');
		if (!map.normalized) return null;

		const searchModes = [
			{ haystack: map.normalized, needle: normalizedAnchor },
			{ haystack: map.normalized.toLowerCase(), needle: normalizedAnchor.toLowerCase() }
		];

		for (const mode of searchModes) {
			let start = mode.haystack.indexOf(mode.needle);
			while (start !== -1) {
				const end = start + mode.needle.length;
				const before = start > 0 ? mode.haystack[start - 1] : '';
				const after = end < mode.haystack.length ? mode.haystack[end] : '';
				if (isInternalLinkBoundaryChar(before) && isInternalLinkBoundaryChar(after)) {
					return {
						start: map.rawIndexByNormalizedIndex[start],
						end: map.rawIndexByNormalizedIndex[end - 1] + 1
					};
				}
				start = mode.haystack.indexOf(mode.needle, start + 1);
			}
		}

		return null;
	}

	function findInternalLinkMatch(root, anchorText){
		if (!root) return null;
		const doc = root.ownerDocument;
		const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
			acceptNode(node){
				if (!node || !node.parentElement) return NodeFilter.FILTER_REJECT;
				if (node.parentElement.closest('a,script,style,noscript,code,pre')) {
					return NodeFilter.FILTER_REJECT;
				}
				return normalizeWhitespace(node.nodeValue || '') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
			}
		});

		let current = walker.nextNode();
		while (current) {
			const match = findInternalLinkMatchInNode(current.nodeValue || '', anchorText);
			if (match) {
				return { node: current, ...match };
			}
			current = walker.nextNode();
		}

		return null;
	}

	function applyInternalLinkToFragment(fragment, anchorText, href){
		const { doc, root } = createTextEditDocument(fragment || '');
		const match = findInternalLinkMatch(root, anchorText);
		if (!match || !match.node || match.start == null || match.end == null) {
			return { ok: false, error: 'Anchor text was not found in an eligible text run.' };
		}

		const textNode = match.node;
		const originalText = textNode.nodeValue || '';
		const matchedText = originalText.slice(match.start, match.end);
		const before = originalText.slice(0, match.start);
		const after = originalText.slice(match.end);
		const parent = textNode.parentNode;
		if (!parent) {
			return { ok: false, error: 'Anchor text could not be wrapped safely.' };
		}

		if (before) {
			parent.insertBefore(doc.createTextNode(before), textNode);
		}

		const anchor = doc.createElement('a');
		anchor.setAttribute('href', href);
		anchor.textContent = matchedText;
		parent.insertBefore(anchor, textNode);

		if (after) {
			parent.insertBefore(doc.createTextNode(after), textNode);
		}

		parent.removeChild(textNode);

		return {
			ok: true,
			fragment: root ? root.innerHTML : ''
		};
	}

	function validateAppliedInternalLinkFragment(segment, proposedFragment){
		if (typeof proposedFragment !== 'string' || !proposedFragment.trim()) {
			return 'Updated fragment was empty.';
		}

		if (fragmentToText(proposedFragment) !== segment.original_text) {
			return 'Changed visible text instead of only wrapping an existing phrase.';
		}

		for (const token of (segment.protected_tokens || [])) {
			if (!proposedFragment.includes(token)) {
				return `Removed protected token ${token}.`;
			}
		}

		return '';
	}

	async function materializeInternalLinkSuggestions(extraction, normalizedResponse, catalog, $row){
		const targetMap = new Map((catalog && Array.isArray(catalog.items) ? catalog.items : []).map((target) => [target.normalized_path, target]));
		const updatedFragments = new Map();
		const applied = [];
		const discarded = [];

		for (const suggestion of (normalizedResponse && Array.isArray(normalizedResponse.suggestions) ? normalizedResponse.suggestions : [])) {
			const segment = extraction && extraction.byId ? extraction.byId[suggestion.segment_id] : null;
			const target = targetMap.get(suggestion.target_path);
			if (!segment || !target) {
				discarded.push({ reason: 'Suggestion referenced a missing segment or target.' });
				continue;
			}

			$row.find('.cjg-state').text(`Verifying ${target.relative_url || target.title || suggestion.target_path}...`);
			if (!(await verifyInternalLinkTarget(target))) {
				discarded.push({ reason: `Rejected ${target.relative_url || suggestion.target_path} because it did not resolve cleanly.` });
				continue;
			}

			const currentFragment = updatedFragments.has(segment.id)
				? updatedFragments.get(segment.id)
				: segment.original_fragment;
			const appliedLink = applyInternalLinkToFragment(currentFragment, suggestion.anchor_text, target.relative_url || target.permalink || suggestion.target_path);
			if (!appliedLink.ok) {
				discarded.push({ reason: appliedLink.error || `Could not apply anchor text "${suggestion.anchor_text}".` });
				continue;
			}

			const validationError = validateAppliedInternalLinkFragment(segment, appliedLink.fragment);
			if (validationError) {
				discarded.push({ reason: validationError });
				continue;
			}

			updatedFragments.set(segment.id, appliedLink.fragment);
			applied.push({
				...suggestion,
				href: target.relative_url || target.permalink || suggestion.target_path,
				target_title: target.title || ''
			});
		}

		return {
			updatedFragments,
			applied,
			discarded
		};
	}

	function buildInternalLinkReviewPayload(context, extraction, normalizedSuggestions, catalog, currentStats){
		return {
			page: {
				id: context.id,
				title: context.title || '',
				post_type: context.type || '',
				relative_url: context.relative_url || ''
			},
			full_page_text: truncateForModel(domToText(context.rendered_html || context.raw_content || ''), 7000),
			existing_internal_link_paths: Array.from(currentStats && currentStats.linkedPaths ? currentStats.linkedPaths : []),
			editable_segments: (extraction && Array.isArray(extraction.segments) ? extraction.segments : []).map((segment) => ({
				segment_id: segment.id,
				original_text: segment.original_text,
				text_runs: extractLinkableTextRuns(segment.original_fragment)
			})),
			catalog: buildInternalLinkCatalogPayload(catalog),
			proposed_suggestions: (normalizedSuggestions && Array.isArray(normalizedSuggestions.suggestions) ? normalizedSuggestions.suggestions : []).map((suggestion) => ({
				segment_id: suggestion.segment_id,
				anchor_text: suggestion.anchor_text || '',
				target_path: suggestion.target_path || '',
				reason: suggestion.reason || ''
			}))
		};
	}

	function normalizeInternalLinkReviewResponse(response, normalizedSuggestions){
		const suggestions = normalizedSuggestions && Array.isArray(normalizedSuggestions.suggestions)
			? normalizedSuggestions.suggestions
			: [];
		const decisionMap = new Map();
		const rejected = [];

		(Array.isArray(response && response.decisions) ? response.decisions : []).forEach((entry) => {
			const segmentId = (entry && typeof entry.segment_id === 'string') ? entry.segment_id.trim() : '';
			const targetPath = normalizeInternalLinkKey((entry && entry.target_path) ? entry.target_path : '');
			const decision = normalizeWhitespace((entry && entry.decision) ? entry.decision : '').toLowerCase();
			const reason = normalizeWhitespace((entry && entry.reason) ? entry.reason : '');
			if (!segmentId || !targetPath) return;
			decisionMap.set(`${segmentId}::${targetPath}`, {
				decision,
				reason: reason || 'Rejected by internal-link review.'
			});
		});

		const kept = suggestions.filter((suggestion) => {
			const key = `${suggestion.segment_id}::${normalizeInternalLinkKey(suggestion.target_path || '')}`;
			const decision = decisionMap.get(key);
			if (!decision || decision.decision !== 'reject') {
				return true;
			}
			rejected.push({
				...suggestion,
				reason: decision.reason
			});
			return false;
		});

		return {
			summary: normalizeWhitespace((response && response.summary) ? response.summary : '') || normalizedSuggestions.summary || 'Internal link review complete.',
			suggestions: kept,
			rejected
		};
	}

	async function maybeReviewInternalLinkSuggestions(context, extraction, normalizedSuggestions, catalog, currentStats, $row){
		if (!internalLinkRejectPathEnabled()) {
			return {
				summary: normalizedSuggestions.summary,
				suggestions: normalizedSuggestions.suggestions,
				rejected: []
			};
		}

		$row.find('.cjg-state').text('Running internal link reject path...');
		return normalizeInternalLinkReviewResponse(
			await cloudRunJob(
				'internal_link_review',
				buildInternalLinkReviewPayload(context, extraction, normalizedSuggestions, catalog, currentStats),
				{
					wp_post_id: context.id || '',
					title: context.title || '',
					post_type: context.type || '',
					url: context.relative_url || ''
				}
			),
			normalizedSuggestions
		);
	}

	async function requestUsableInternalLinkSuggestions(context, extraction, catalog, currentStats, targetCount, $row, revisionGuidance = ''){
		$row.find('.cjg-state').text('Generating internal link suggestions...');

		const response = await cloudRunJob(
			'internal_links',
			buildInternalLinkSuggestionPayload(context, extraction, catalog, currentStats, targetCount, '', revisionGuidance),
			{
				wp_post_id: context.id || '',
				title: context.title || '',
				post_type: context.type || '',
				url: context.relative_url || ''
			}
		);

		const normalized = normalizeInternalLinkSuggestionResponse(response, extraction, catalog);
		if (!normalized.suggestions.length) {
			return {
				summary: normalized.summary,
				updatedFragments: new Map(),
				applied: [],
				discarded: []
			};
		}

		const renderedFiltered = filterRenderedDuplicateInternalLinkSuggestions(context, normalized);
		if (!renderedFiltered.suggestions.length) {
			return {
				summary: renderedFiltered.summary,
				updatedFragments: new Map(),
				applied: [],
				discarded: renderedFiltered.rejected
			};
		}

		const reviewed = await maybeReviewInternalLinkSuggestions(context, extraction, renderedFiltered, catalog, currentStats, $row);
		if (!reviewed.suggestions.length) {
			return {
				summary: reviewed.summary || renderedFiltered.summary,
				updatedFragments: new Map(),
				applied: [],
				discarded: renderedFiltered.rejected.concat(reviewed.rejected)
			};
		}

		const prepared = await materializeInternalLinkSuggestions(
			extraction,
			{
				summary: reviewed.summary || renderedFiltered.summary,
				suggestions: reviewed.suggestions
			},
			catalog,
			$row
		);

		return {
			summary: reviewed.summary || renderedFiltered.summary,
			updatedFragments: prepared.updatedFragments,
			applied: prepared.applied,
			discarded: renderedFiltered.rejected.concat(reviewed.rejected).concat(prepared.discarded)
		};
	}

	function applyFragmentUpdatesToRawContent(rawContent, segmentsById, updatedFragments){
		const { root } = createTextEditDocument(rawContent || '');

		Array.from(updatedFragments.entries()).forEach(([segmentId, fragment]) => {
			const segment = segmentsById[segmentId];
			if (!segment) {
				throw new Error(`Missing source segment ${segmentId}.`);
			}

			const el = findElementByPath(root, segment.path);
			if (!el) {
				throw new Error(`Could not find segment ${segmentId} in source content.`);
			}

			if (el.innerHTML !== segment.original_fragment) {
				throw new Error(`Segment ${segmentId} no longer matches the source HTML.`);
			}

			el.innerHTML = fragment;
		});

		return root ? root.innerHTML : '';
	}

	function buildCornerstoneFragmentUpdates(extraction, updatedFragments){
		const updates = [];

		(extraction && Array.isArray(extraction.segments) ? extraction.segments : []).forEach((segment) => {
			if (!updatedFragments.has(segment.id)) return;
			const proposedFragment = updatedFragments.get(segment.id);
			if (proposedFragment === segment.original_fragment) return;

			updates.push({
				field_id: segment.id,
				path: Array.isArray(segment.path) ? segment.path : [],
				original_fragment: segment.original_fragment,
				proposed_fragment: proposedFragment
			});
		});

		return updates;
	}

	function buildInternalLinkSaveBody(context, extraction, updatedFragments){
		if (context && context.text_edit && context.text_edit.mode === 'cornerstone') {
			return {
				source_hash: context.source_hash || '',
				cornerstone_updates: buildCornerstoneFragmentUpdates(extraction, updatedFragments)
			};
		}

		return {
			source_hash: context.source_hash || '',
			content: applyFragmentUpdatesToRawContent(
				(extraction && typeof extraction.normalized_content === 'string' && extraction.normalized_content)
					? extraction.normalized_content
					: ((context && context.raw_content) || ''),
				extraction.byId || {},
				updatedFragments
			)
		};
	}

	function buildInternalLinkQueueItem(context, extraction, usable, targetCount, type){
		const workingEdits = usable.applied.map((suggestion) => {
			const segment = extraction && extraction.byId ? extraction.byId[suggestion.segment_id] : null;
			if (!segment || !usable.updatedFragments.has(segment.id)) return null;

			return {
				segment_id: segment.id,
				reason: suggestion.reason || 'Suggested internal link',
				original_fragment: segment.original_fragment,
				proposed_fragment: usable.updatedFragments.get(segment.id),
				edit_kind: 'internal_link',
				anchor_text: suggestion.anchor_text || '',
				target_path: suggestion.target_path || '',
				target_title: suggestion.target_title || ''
			};
		}).filter(Boolean);

		return {
			id: context.id,
			type,
			title: context.title || '',
			mode: context.text_edit.mode || extraction.mode || 'raw_html',
			reviewType: 'internal_links',
			targetCount,
			sourceHash: context.source_hash || '',
			rawContent: extraction.normalized_content || context.raw_content || '',
			renderedHtml: context.rendered_html || extraction.normalized_content || '',
			cornerstoneStorage: context.cornerstone_storage || '',
			summary: usable.summary || `Suggested ${workingEdits.length} internal link${workingEdits.length === 1 ? '' : 's'} ready for review.`,
			segmentsById: extraction.byId,
			segmentOrder: extraction.segments.map((segment) => segment.id),
			workingEdits
		};
	}

	async function generateInternalLinksForRow($row, catalog, targetCount, revisionGuidance = ''){
		const id = $row.data('id');
		const type = $row.data('type');
		const $state = $row.find('.cjg-state');

		if (!isCloudMode()) {
			throw new Error('This feature is only available in cloud mode.');
		}

		if (!aiProviderReady()) {
			throw new Error(aiMissingMessage());
		}

		$state.text('Loading internal link context...');
		const context = await fetchTextEditContext(id);
		if (!context || !context.text_edit || !context.text_edit.supported) {
			throw new Error((context && context.text_edit && context.text_edit.reason) ? context.text_edit.reason : 'Text editing is not supported for this content.');
		}

		const extraction = buildInternalLinkExtraction(context);
		if (!extraction.segments.length) {
			$state.text('Skipped: no safe body-copy segments found');
			return { status: 'skipped' };
		}

		const currentStats = collectInternalLinkStats(context, extraction);
		if (currentStats.total >= targetCount) {
			$state.text(`Skipped: already has ${currentStats.total}/${targetCount} body-copy internal links`);
			return { status: 'skipped' };
		}

		if (!catalog || !Array.isArray(catalog.items) || catalog.items.length < 2) {
			$state.text('Skipped: the site has no other target pages');
			return { status: 'skipped' };
		}

		const usable = await requestUsableInternalLinkSuggestions(context, extraction, catalog, currentStats, targetCount, $row, revisionGuidance);
		if (!usable || !usable.applied.length || !usable.updatedFragments.size) {
			$state.text('No valid internal links suggested');
			return { status: 'skipped' };
		}

		const queuedItem = buildInternalLinkQueueItem(context, extraction, usable, targetCount, type);
		if (!queuedItem.workingEdits.length) {
			$state.text('No internal link changes were available to review');
			return { status: 'skipped' };
		}

		return {
			status: 'queued',
			item: queuedItem
		};
	}

	async function batchGenerateInternalLinks(type){
		if (internalLinkBatchRunning[type]) return;
		if (!isCloudMode()) {
			setBatchStatus(type, 'This feature is only available in cloud mode.');
			return;
		}
		if (!aiProviderReady()) {
			setBatchStatus(type, aiMissingMessage());
			return;
		}

		let targetCount;
		try {
			targetCount = getInternalLinkTargetCount();
		} catch (e) {
			setBatchStatus(type, e.message);
			return;
		}

		const $tbody = type === 'page' ? $pagesTable : $postsTable;
		const rows = $tbody.find('tr[data-id]').toArray().filter((row) => {
			const $checkbox = $(row).find('.cjg-edit-text');
			return $checkbox.length && !$checkbox.is(':disabled') && $checkbox.is(':checked');
		});

		if (!rows.length) {
			setBatchStatus(type, 'No rows selected for internal link generation.');
			return;
		}

		rows.forEach((row) => {
			$(row).find('.cjg-state').text('Preparing site context...');
		});

		internalLinkBatchRunning[type] = true;
		let queued = 0;
		let skipped = 0;
		let errors = 0;
		let dispatched = 0;
		let completed = 0;

		try {
			const catalog = await ensureInternalLinkCatalog(type, { forceReload: true });

			const tasks = rows.map((row, index) => (async () => {
				const $row = $(row);

				await delay(index * 1000);
				dispatched++;
				setBatchStatus(type, `Generate Internal Links running: ${completed}/${rows.length} finished, ${dispatched}/${rows.length} dispatched`);

				try {
					const result = await generateInternalLinksForRow($row, catalog, targetCount);
					if (result && result.status === 'queued' && result.item) {
						queued++;
						enqueueTextEditItem(result.item);
						$row.find('.cjg-state').text('Queued internal link suggestions for review');
					} else {
						skipped++;
					}
				} catch (e) {
					errors++;
					$row.find('.cjg-state').text('Error: ' + e.message);
				} finally {
					completed++;
					setBatchStatus(type, `Generate Internal Links running: ${completed}/${rows.length} finished, ${dispatched}/${rows.length} dispatched`);
				}
			})());

			await Promise.all(tasks);
			setBatchStatus(type, `Generate Internal Links finished: ${queued} queued, ${skipped} skipped, ${errors} errors`);
		} catch (e) {
			rows.forEach((row) => {
				$(row).find('.cjg-state').text('Error: ' + e.message);
			});
			setBatchStatus(type, `Generate Internal Links failed: ${e.message}`);
		} finally {
			internalLinkBatchRunning[type] = false;
		}
	}

	// ==========================
	// YOAST BULK UI
	// ==========================

	const YOAST_TEXT_CACHE = new Map(); // id -> extracted visible text

	function yoastSetBatchStatus(type, msg){
		$(`.cjg-yoast-batch-status[data-type="${type}"]`).text(msg || '');
	}

	function yoastGetTableBody(type){
		return (type === 'page')
			? $('#cjg-yoast-table-pages tbody')
			: $('#cjg-yoast-table-posts tbody');
	}

	function yoastGetRows(type){
		return yoastGetTableBody(type).find('tr.cjg-yoast-row').toArray();
	}

	function yoastSetCommitControlsEnabled(type, enabled){
		const $tbody = yoastGetTableBody(type);
		$tbody.find('.cjg-yoast-commit').prop('disabled', !enabled);
		$(`.cjg-yoast-commit-all[data-type="${type}"]`).prop('disabled', !enabled);
	}

	function yoastSetRowState($row, msg){
		$row.find('.cjg-yoast-state').text(msg || '—');
	}

	// Back-compat alias (your handlers may call this name)
	function yoastSetState($row, msg){
		yoastSetRowState($row, msg);
	}

	function yoastSetFieldCount($field, $countEl, max){
		const val = ($field.val() || '').toString();
		const len = val.length;

		if (typeof max === 'number') {
			$countEl.text(`${len}/${max}`);
			if (len > max) {
				$countEl.css({ color: '#d63638', fontWeight: '600' });
				$field.css({ borderColor: '#d63638' });
			} else {
				$countEl.css({ color: '', fontWeight: '' });
				$field.css({ borderColor: '' });
			}
		} else {
			$countEl.text(String(len));
		}
	}

	function yoastStringLength(value){
		return Array.from((value || '').toString()).length;
	}

	function yoastUpdateResolvedTitleCount($row){
		const resolved = ($row.find('.cjg-yoast-title-preview').text() || '').toString();
		const len = yoastStringLength(resolved);
		const $field = $row.find('.cjg-yoast-title');
		const $count = $row.find('.cjg-yoast-title-count');
		$count.text(`${len}/${YOAST_TITLE_MAX}`);
		$count.css({ color: len > YOAST_TITLE_MAX ? '#d63638' : '', fontWeight: len > YOAST_TITLE_MAX ? '600' : '' });
		$field.css({ borderColor: len > YOAST_TITLE_MAX ? '#d63638' : '' });
	}

	async function yoastRefreshResolvedTitle($row){
		const id = $row.data('id');
		const title = ($row.find('.cjg-yoast-title').val() || '').toString();
		if (!id) return;
		try {
			const preview = await apiFetch(`/cc-seo-operator/v1/yoast/preview/${id}`, {
				method: 'POST',
				body: { title }
			});
			$row.find('.cjg-yoast-title-preview').text((preview && preview.resolved_title) || '');
			yoastUpdateResolvedTitleCount($row);
		} catch (e) {
			$row.find('.cjg-yoast-title-preview').text('Preview unavailable');
			yoastUpdateResolvedTitleCount($row);
		}
	}

	function yoastScheduleResolvedTitle($row){
		const prior = $row.data('yoast-preview-timer');
		if (prior) window.clearTimeout(prior);
		$row.data('yoast-preview-timer', window.setTimeout(() => yoastRefreshResolvedTitle($row), 250));
	}

	function yoastUpdateRowCounts($row){
		const $focus = $row.find('.cjg-yoast-focus');
		const $title = $row.find('.cjg-yoast-title');
		const $desc  = $row.find('.cjg-yoast-metadesc');

		yoastSetFieldCount($focus, $row.find('.cjg-yoast-focus-count'), null);
		yoastUpdateResolvedTitleCount($row);
		yoastSetFieldCount($desc,  $row.find('.cjg-yoast-metadesc-count'), YOAST_METADESC_MAX);
	}

	// Back-compat alias (THIS FIXES your error)
	function yoastRefreshCountsForRow($row){
		yoastUpdateRowCounts($row);
	}

	async function yoastGetTextForId(id){
		if (YOAST_TEXT_CACHE.has(id)) return YOAST_TEXT_CACHE.get(id);
		const html = await fetchRenderedHTML(id);
		const text = domToText(html);
		YOAST_TEXT_CACHE.set(id, text);
		return text;
	}

	function yoastRenderKeyphraseSuggestions($row, suggestions){
		const $wrap = $row.find('.cjg-yoast-kp-suggestions');
		$wrap.empty();

		if (!suggestions || !suggestions.length) {
			$wrap.hide();
			return;
		}

		suggestions.forEach((kp) => {
			const safe = escapeHtml(kp);
			$wrap.append(`<button type="button" class="button button-small cjg-yoast-kp-sugg" style="margin:2px;">${safe}</button>`);
		});

		$wrap.css({ display: 'block' }).show();
	}

	function yoastRenderMetadescSuggestions($row, suggestions){
		const $wrap = $row.find('.cjg-yoast-md-suggestions');
		$wrap.empty();

		if (!suggestions || !suggestions.length) {
			$wrap.hide();
			return;
		}

		suggestions.forEach((md) => {
			const safe = escapeHtml(md);
			$wrap.append(`<button type="button" class="button button-small cjg-yoast-md-sugg" style="margin:2px; max-width:100%; white-space:normal; text-align:left;">${safe}</button>`);
		});

		$wrap.css({ display: 'block' }).show();
	}

	function normalizeSuggestionStrings(arr){
		const out = [];
		(Array.isArray(arr) ? arr : []).forEach((s) => {
			if (typeof s !== 'string') return;
			const v = s.trim();
			if (!v) return;
			if (!out.includes(v)) out.push(v);
		});
		return out;
	}

	function yoastClampKeyphraseCount(value){
		const parsed = parseInt(value, 10);
		if (!Number.isFinite(parsed)) return YOAST_KEYPHRASE_COUNT_DEFAULT;

		const clamped = Math.min(YOAST_KEYPHRASE_COUNT_MAX, Math.max(YOAST_KEYPHRASE_COUNT_MIN, parsed));
		const snapped = Math.round(clamped / YOAST_KEYPHRASE_COUNT_STEP) * YOAST_KEYPHRASE_COUNT_STEP;
		return Math.min(YOAST_KEYPHRASE_COUNT_MAX, Math.max(YOAST_KEYPHRASE_COUNT_MIN, snapped));
	}

	function yoastGetKeyphraseCount(type){
		const $field = $(`.cjg-yoast-keyphrase-count[data-type="${type}"]`);
		const count = yoastClampKeyphraseCount($field.val());
		$field.val(count);
		return count;
	}

	function yoastLongTailKeyphraseCount(total){
		return Math.max(1, Math.floor(yoastClampKeyphraseCount(total) / 4));
	}

	function yoastKeyphraseWordCount(keyphrase){
		return String(keyphrase || '').trim().split(/\s+/).filter(Boolean).length;
	}

	function yoastCountLongTailKeyphrases(keyphrases){
		return normalizeSuggestionStrings(keyphrases).filter((keyphrase) => yoastKeyphraseWordCount(keyphrase) >= 4).length;
	}

	function yoastBuildKeyphraseSuggestionList(keyphrases, targetCount, longTailCount){
		const normalized = normalizeSuggestionStrings(keyphrases);
		const longTails = normalized.filter((keyphrase) => yoastKeyphraseWordCount(keyphrase) >= 4);
		const standards = normalized.filter((keyphrase) => yoastKeyphraseWordCount(keyphrase) < 4);
		const out = [];
		const add = (keyphrase) => {
			if (out.length >= targetCount || out.includes(keyphrase)) return;
			out.push(keyphrase);
		};

		longTails.slice(0, longTailCount).forEach(add);
		standards.forEach(add);
		normalized.forEach(add);

		return out.slice(0, targetCount);
	}

	function yoastKeyphraseListMeetsTarget(keyphrases, targetCount, longTailCount){
		const usable = yoastBuildKeyphraseSuggestionList(keyphrases, targetCount, longTailCount);
		return (
			usable.length === targetCount &&
			yoastCountLongTailKeyphrases(usable) === longTailCount
		);
	}

	function yoastParseKeyphraseResponse(raw){
		let obj;
		try {
			obj = JSON.parse(extractJsonString(raw));
		} catch(e){
			const m = raw.match(/\{[\s\S]*\}/);
			if (!m) throw new Error('Could not parse keyphrase JSON');
			obj = JSON.parse(m[0]);
		}

		return normalizeSuggestionStrings(obj.keyphrases || []);
	}

	async function openaiSuggestKeyphrases({title, text, count}){
		const targetCount = yoastClampKeyphraseCount(count);
		const longTailCount = yoastLongTailKeyphraseCount(targetCount);
		if (isCloudMode()) {
			const output = await cloudRunJob('yoast_keyphrases', {
				site: { name: SITE_NAME, url: SITE_HOME_URL },
				post: { title, type: 'unknown', url: '' },
				content: { text: truncateForModel(text, 12000), html: '' },
				count: targetCount
			}, {
				title,
				post_type: 'yoast'
			});
			const list = normalizeSuggestionStrings(output && output.keyphrases ? output.keyphrases : []);
			return yoastBuildKeyphraseSuggestionList(list, targetCount, longTailCount);
		}

		const msg = YOAST_PROMPT_KEYPHRASES(title, text, targetCount);
		const raw = await openaiGenerateJSON({ message: msg });
		let list = yoastParseKeyphraseResponse(raw);
		let usableList = yoastBuildKeyphraseSuggestionList(list, targetCount, longTailCount);

		if (!yoastKeyphraseListMeetsTarget(usableList, targetCount, longTailCount)) {
			try {
				const msg2 = msg + `\n\nSTRICT COUNT REMINDER: Return exactly ${targetCount} keyphrases. Exactly ${longTailCount} must be long-tail keyphrases of 4-7 words.`;
				const raw2 = await openaiGenerateJSON({ message: msg2 });
				const list2 = yoastParseKeyphraseResponse(raw2);

				list = normalizeSuggestionStrings(list.concat(list2));
				usableList = yoastBuildKeyphraseSuggestionList(list, targetCount, longTailCount);
			} catch(e) {
				// Keep the first usable model response.
			}
		}

		if (!yoastKeyphraseListMeetsTarget(usableList, targetCount, longTailCount)) {
			throw new Error(`Model did not return ${targetCount} keyphrases with exactly ${longTailCount} long-tail options`);
		}

		return usableList;
	}

	async function openaiSuggestMetadescs({title, text, keyphrase}){
		if (isCloudMode()) {
			const output = await cloudRunJob('yoast_metadesc', {
				site: { name: SITE_NAME, url: SITE_HOME_URL },
				post: { title, type: 'unknown', url: '' },
				content: { text: truncateForModel(text, 12000), html: '' },
				focus_keyphrase: keyphrase,
				count: 4
			}, {
				title,
				post_type: 'yoast'
			});
			return normalizeSuggestionStrings(output && output.meta_descriptions ? output.meta_descriptions : [])
				.filter(s => s.length <= YOAST_METADESC_MAX)
				.slice(0, 4);
		}

		const msg = YOAST_PROMPT_METADESCS(title, text, keyphrase);
		const raw = await openaiGenerateJSON({ message: msg });

		let obj;
		try {
			obj = JSON.parse(extractJsonString(raw));
		} catch(e){
			const m = raw.match(/\{[\s\S]*\}/);
			if (!m) throw new Error('Could not parse meta description JSON');
			obj = JSON.parse(m[0]);
		}

		const list = normalizeSuggestionStrings(obj.meta_descriptions || []);
		const filtered = list.filter(s => s.length <= YOAST_METADESC_MAX);

		if (filtered.length < 4) {
			// Retry once, stricter reminder
			try {
				const msg2 = msg + `\n\nSTRICT LENGTH REMINDER: Every meta description MUST be <= ${YOAST_METADESC_MAX} characters.`;
				const raw2 = await openaiGenerateJSON({ message: msg2 });

				let obj2;
				try {
					obj2 = JSON.parse(extractJsonString(raw2));
				} catch {
					const m2 = raw2.match(/\{[\s\S]*\}/);
					if (!m2) throw new Error('Could not parse meta description JSON');
					obj2 = JSON.parse(m2[0]);
				}

				const list2 = normalizeSuggestionStrings(obj2.meta_descriptions || []);
				const filtered2 = list2.filter(s => s.length <= YOAST_METADESC_MAX);
				return filtered2.slice(0, 4);
			} catch(e) {
				// fall back
			}
		}

		return filtered.slice(0, 4);
	}

	async function openaiPickBestMetadesc({title, text, keyphrase, candidates}){
		const usableCandidates = normalizeSuggestionStrings(candidates).filter((candidate) => candidate.length <= YOAST_METADESC_MAX);
		if (!usableCandidates.length) return '';
		if (usableCandidates.length === 1) return usableCandidates[0];

		if (isCloudMode()) {
			const output = await cloudRunJob('yoast_pick_metadesc', {
				site: { name: SITE_NAME, url: SITE_HOME_URL },
				post: { title, type: 'unknown', url: '' },
				content: { text: truncateForModel(text, 12000), html: '' },
				focus_keyphrase: keyphrase,
				candidates: usableCandidates
			}, {
				title,
				post_type: 'yoast'
			});
			const index = parseInt(output && output.best_index, 10);
			return Number.isFinite(index) && index >= 0 && index < usableCandidates.length ? usableCandidates[index] : usableCandidates[0];
		}

		const msg = YOAST_PROMPT_PICK_METADESC(title, text, keyphrase, usableCandidates);
		const raw = await openaiGenerateJSON({ message: msg });
		let obj;

		try {
			obj = JSON.parse(extractJsonString(raw));
		} catch(e) {
			const m = raw.match(/\{[\s\S]*\}/);
			if (!m) throw new Error('Could not parse best meta description JSON');
			obj = JSON.parse(m[0]);
		}

		const index = parseInt(obj.best_index, 10);
		if (!Number.isFinite(index) || index < 0 || index >= usableCandidates.length) {
			return usableCandidates[0];
		}

		return usableCandidates[index];
	}

	async function yoastGenerateKeyphrasesForRow($row){
		const id = $row.data('id');
		const postTitle = ($row.find('.cjg-yoast-row-top a').first().text() || '').trim();

		if (!aiProviderReady()){
			yoastSetRowState($row, aiMissingMessage());
			return [];
		}

		try {
			yoastSetRowState($row, 'Fetching content…');
			const text = await yoastGetTextForId(id);
			if (!text || text.length < 5) throw new Error('No extractable text');

			yoastSetRowState($row, 'Generating keyphrases…');
			const type = $row.data('type');
			const count = yoastGetKeyphraseCount(type);
			const suggestions = await openaiSuggestKeyphrases({ title: postTitle, text, count });

			yoastRenderKeyphraseSuggestions($row, suggestions);
			yoastSetRowState($row, suggestions.length ? 'Keyphrases ready' : 'No keyphrases returned');
			return suggestions;
		} catch(e){
			yoastSetRowState($row, 'Error: ' + e.message);
			return [];
		}
	}

	async function yoastGenerateMetadescsForRow($row, keyphrase, options = {}){
		const id = $row.data('id');
		const postTitle = ($row.find('.cjg-yoast-row-top a').first().text() || '').trim();

		if (!aiProviderReady()){
			yoastSetRowState($row, aiMissingMessage());
			return [];
		}

		try {
			yoastSetRowState($row, 'Fetching content…');
			const text = await yoastGetTextForId(id);
			if (!text || text.length < 5) throw new Error('No extractable text');

			yoastSetRowState($row, 'Generating meta descriptions…');
			const suggestions = await openaiSuggestMetadescs({ title: postTitle, text, keyphrase });

			yoastRenderMetadescSuggestions($row, suggestions);
			if (options.autoPickBest && suggestions.length) {
				yoastSetRowState($row, 'Picking best meta description...');
				const best = await openaiPickBestMetadesc({ title: postTitle, text, keyphrase, candidates: suggestions });
				if (best) {
					$row.find('.cjg-yoast-metadesc').val(best);
					$row.find('.cjg-yoast-md-suggestions').hide();
					yoastUpdateRowCounts($row);
					yoastSetRowState($row, 'Best meta description selected');
					return suggestions;
				}
			}
			yoastSetRowState($row, suggestions.length ? 'Meta descriptions ready' : 'No meta descriptions returned');
			return suggestions;
		} catch(e){
			yoastSetRowState($row, 'Error: ' + e.message);
			return [];
		}
	}

	function yoastDefaultTitleForItem(item){
		const postTitle = (item && item.title) ? String(item.title) : '';
		const suffix = SITE_NAME ? ` - ${SITE_NAME}` : '';
		return `${postTitle}${suffix}`.trim();
	}

	async function loadYoastTab(type){
		if (!YOAST_ACTIVE) return;

		const $tbody = yoastGetTableBody(type);
		const $table = $tbody.closest('table');
		const colCount = $table.find('thead th').length || 7;

		const publishedOnly = $(`.cjg-yoast-published-only[data-type="${type}"]`).is(':checked');

		yoastSetBatchStatus(type, '');
		$tbody.empty().append(`<tr><td colspan="${colCount}">Loading ${type}s…</td></tr>`);

		try {
			const data = await apiFetch(
				`/cc-seo-operator/v1/yoast/list?post_type=${encodeURIComponent(type)}&per_page=100&page=1&published_only=${publishedOnly ? 1 : 0}`
			);

			$tbody.empty();

			(data.items || []).forEach(item => {
				const focus = (item.yoast && item.yoast.focus_keyphrase) ? item.yoast.focus_keyphrase : '';
				const savedTitle = (item.yoast && item.yoast.seo_title) ? item.yoast.seo_title : '';
				const resolvedTitle = (item.yoast && item.yoast.resolved_title) ? item.yoast.resolved_title : '';
				const metaDesc = (item.yoast && item.yoast.meta_desc) ? item.yoast.meta_desc : '';

				const defaultTitle = yoastDefaultTitleForItem(item);
				const titleVal = (savedTitle && savedTitle.trim().length) ? savedTitle : defaultTitle;

				const titleText = item.title || '(no title)';
				const statusText = item.status || '';
				const modifiedText = item.modified ? new Date(item.modified).toLocaleString() : '';

				// SINGLE ROW PER ITEM: title/status/modified across the top
				const row = $(`
					<tr class="cjg-yoast-row" data-id="${item.id}" data-type="${type}">
						<td colspan="${colCount}">
							<div class="cjg-yoast-row-top" style="display:flex; justify-content:space-between; align-items:baseline; gap:12px; flex-wrap:wrap;">
								<div style="min-width:240px;">
									<a href="${item.edit_link}" target="_blank" rel="noopener noreferrer" style="font-weight:600;">
										${escapeHtml(titleText)}
									</a>
								</div>
								<div style="font-size:11px; opacity:.8;">
									${escapeHtml(statusText)}${statusText && modifiedText ? ' • ' : ''}${escapeHtml(modifiedText)}
								</div>
							</div>

							<div class="cjg-yoast-row-fields" style="margin-top:10px; display:flex; gap:12px; flex-wrap:wrap; align-items:flex-start;">
								<!-- Regen -->
								<div style="min-width:86px;">
									<div style="font-size:11px; font-weight:600; margin-bottom:4px;">&nbsp;</div>
									<button type="button" class="button cjg-yoast-regenerate">Regen</button>
								</div>

								<!-- Focus keyphrase -->
								<div style="flex:2; min-width:320px;">
									<div style="font-size:11px; font-weight:600; margin-bottom:4px;">Focus keyphrase</div>
									<div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
										<input type="text" class="cjg-yoast-focus" value="${escapeHtml(focus)}" style="min-width:260px; flex:1;" />
										<button type="button" class="button cjg-yoast-gen-meta">Meta</button>
									</div>
									<div style="margin-top:4px; font-size:11px; opacity:.8;">
										<span>Chars: <span class="cjg-yoast-focus-count">0</span></span>
									</div>
									<div class="cjg-yoast-kp-suggestions" style="margin-top:6px; display:none;"></div>
								</div>

								<!-- SEO title -->
								<div style="flex:2; min-width:320px;">
									<div style="font-size:11px; font-weight:600; margin-bottom:4px;">SEO title</div>
									<input type="text" class="cjg-yoast-title" value="${escapeHtml(titleVal)}" style="width:100%;" />
									<div style="margin-top:4px; font-size:11px;"><strong>Preview:</strong> <span class="cjg-yoast-title-preview">${escapeHtml(resolvedTitle || defaultTitle)}</span></div>
									<div style="margin-top:4px; font-size:11px; opacity:.8;">
										<span>Chars: <span class="cjg-yoast-title-count">0</span></span> (max ${YOAST_TITLE_MAX})
									</div>
								</div>

								<!-- Meta description -->
								<div style="flex:3; min-width:340px;">
									<div style="font-size:11px; font-weight:600; margin-bottom:4px;">Meta description</div>
									<textarea class="cjg-yoast-metadesc" rows="3" style="width:100%;">${escapeHtml(metaDesc)}</textarea>
									<div style="margin-top:4px; font-size:11px; opacity:.8;">
										<span>Chars: <span class="cjg-yoast-metadesc-count">0</span></span> (max ${YOAST_METADESC_MAX})
									</div>
									<div class="cjg-yoast-md-suggestions" style="margin-top:6px; display:none;"></div>
								</div>

								<!-- Commit -->
								<div style="min-width:110px;">
									<div style="font-size:11px; font-weight:600; margin-bottom:4px;">&nbsp;</div>
									<button type="button" class="button button-primary cjg-yoast-commit">Commit</button>
								</div>

								<!-- State -->
								<div style="min-width:140px;">
									<div style="font-size:11px; font-weight:600; margin-bottom:4px;">&nbsp;</div>
									<span class="cjg-yoast-state">—</span>
								</div>
							</div>
						</td>
					</tr>
				`);

				$tbody.append(row);
				yoastRefreshCountsForRow(row);
			});

			if (!(data.items || []).length) {
				$tbody.append(`<tr><td colspan="${colCount}">No items found.</td></tr>`);
			}

		} catch (e) {
			$tbody.empty().append(`<tr><td colspan="${colCount}">Error: ${escapeHtml(e.message)}</td></tr>`);
		}
	}

	async function yoastCommitRow($row){
		const id = $row.data('id');
		const focus = ($row.find('.cjg-yoast-focus').val() || '').trim();
		const title = ($row.find('.cjg-yoast-title').val() || '').trim();
		const desc  = ($row.find('.cjg-yoast-metadesc').val() || '').trim();

		if (!id) throw new Error('Missing row id');

		const resolvedTitle = ($row.find('.cjg-yoast-title-preview').text() || '').toString();
		if (yoastStringLength(resolvedTitle) > YOAST_TITLE_MAX || desc.length > YOAST_METADESC_MAX) {
			yoastSetRowState($row, 'Warning: one or more fields are over the recommended length');
		}

		yoastSetRowState($row, 'Committing...');
		const res = await apiFetch(`/cc-seo-operator/v1/yoast/update/${id}`, {
			method: 'POST',
			body: {
				focus_keyphrase: focus,
				title,
				meta_desc: desc,
			}
		});

		if (res && res.yoast) {
			$row.find('.cjg-yoast-focus').val((res.yoast.focus_keyphrase || '').toString());
			$row.find('.cjg-yoast-title').val((res.yoast.seo_title || '').toString() || title);
			$row.find('.cjg-yoast-metadesc').val((res.yoast.meta_desc || '').toString());
		}
		await yoastRefreshResolvedTitle($row);

		if (!res || !res.ok) {
			throw new Error('Save response was not confirmed');
		}

		yoastUpdateRowCounts($row);
		yoastSetRowState($row, 'Committed');
		return res;
	}

	// ==========================
	// Auto mode
	// ==========================

	let autoScan = null;
	let autoPlan = null;
	let autoRunning = false;
	let autoCreditUsdValue = 0.001;
	let autoReasoningLevel = ['standard', 'high', 'advanced'].includes(localStorage.getItem('cjg_auto_reasoning_level'))
		? localStorage.getItem('cjg_auto_reasoning_level')
		: 'standard';

	const AUTO_REASONING_EFFORT = { standard: 'minimal', high: 'standard', advanced: 'max' };
	const AUTO_REASONING_LABEL = { standard: 'Minimal', high: 'Standard', advanced: 'Max' };

	function setAutoReasoningLevel(level){
		autoReasoningLevel = Object.prototype.hasOwnProperty.call(AUTO_REASONING_EFFORT, level) ? level : 'standard';
		localStorage.setItem('cjg_auto_reasoning_level', autoReasoningLevel);
		$(`input[name="cjg-auto-reasoning"][value="${autoReasoningLevel}"]`).prop('checked', true);
		setAiEffort(AUTO_REASONING_EFFORT[autoReasoningLevel]);
	}

	const AUTO_FALLBACK_ESTIMATES = {
		minimal: { jsonld_page: 4, jsonld_post: 5, yoast_keyphrases: 3, yoast_metadesc: 4, yoast_pick_metadesc: 3, text_edit: 16, internal_link_summary: 6, internal_links: 16, internal_link_review: 12 },
		standard: { jsonld_page: 38, jsonld_post: 42, yoast_keyphrases: 19, yoast_metadesc: 21, yoast_pick_metadesc: 18, text_edit: 105, internal_link_summary: 39, internal_links: 131, internal_link_review: 91 },
		max: { jsonld_page: 74, jsonld_post: 80, yoast_keyphrases: 45, yoast_metadesc: 59, yoast_pick_metadesc: 29, text_edit: 200, internal_link_summary: 52, internal_links: 213, internal_link_review: 131 }
	};

	async function autoFetchAllItems(path){
		const items = [];
		let page = 1;
		let totalPages = 1;
		do {
			const separator = path.includes('?') ? '&' : '?';
			const data = await apiFetch(`${path}${separator}per_page=100&page=${page}`);
			items.push(...(Array.isArray(data.items) ? data.items : []));
			totalPages = Math.max(1, parseInt(data.total_pages, 10) || 1);
			page++;
		} while (page <= totalPages);
		return items;
	}

	async function autoFeatureReserves(){
		const fallback = AUTO_FALLBACK_ESTIMATES[AI_EFFORT] || AUTO_FALLBACK_ESTIMATES.standard;
		try {
			const response = await fetch(`${cloudApiBase()}/v1/features`, { headers: { Accept: 'application/json' } });
			if (!response.ok) throw new Error('Pricing unavailable');
			const data = await response.json();
			const creditValue = Number(data.pricing && data.pricing.credit_usd_value);
			// Current credits are one tenth of a cent. Ignore stale pre-migration APIs
			// that report the retired one-cent value and would inflate the UI by 10x.
			if (Number.isFinite(creditValue) && creditValue > 0 && creditValue <= 0.001) autoCreditUsdValue = creditValue;
			return (data.features || []).reduce((out, feature) => {
				const estimates = feature.estimated_credits || {};
				out[feature.key] = Math.max(0, parseInt(estimates[AI_EFFORT], 10) || fallback[feature.key] || 0);
				return out;
			}, { ...fallback });
		} catch (e) {
			return { ...fallback };
		}
	}

	async function collectAutoScan(){
		const contentRequests = ['page', 'post'].map((type) => autoFetchAllItems(`/cc-seo-operator/v1/list?post_type=${type}`).then((items) => items.map((item) => ({ ...item, type }))));
		const yoastRequests = YOAST_ACTIVE
			? ['page', 'post'].map((type) => autoFetchAllItems(`/cc-seo-operator/v1/yoast/list?post_type=${type}&published_only=1`).then((items) => items.map((item) => ({ ...item, type }))))
			: [Promise.resolve([]), Promise.resolve([])];
		const [pages, posts, yoastPages, yoastPosts, reserves] = await Promise.all([
			...contentRequests,
			...yoastRequests,
			autoFeatureReserves()
		]);
		const published = pages.concat(posts).filter((item) => item.status === 'publish' && !item.list_error);
		let catalog = { items: [], counts: { missing: 0, stale: 0, ready: 0, total: 0 } };
		try { catalog = await fetchInternalLinkCatalog(); } catch (e) {}

		let balance = null;
		if (cloudIsConnected()) {
			try {
				const accountData = await cloudFetch('/v1/account');
				if (accountData && accountData.account) {
					balance = Number(accountData.account.credits_balance);
					updateCloudAccountSummary(accountData.account, accountData.current_site);
				}
			} catch (e) {}
		}

		return { published, yoastItems: yoastPages.concat(yoastPosts), catalog, reserves, balance };
	}

	function deriveAutoPlan(scan){
		const technical = $('#cjg-auto-technical').is(':checked');
		const page = $('#cjg-auto-page').is(':checked');
		const advanced = $('#cjg-auto-advanced').is(':checked');
		const ownKey = !!OPENAI_KEY;
		const contentProvider = ownKey ? 'Client API Key' : 'Catapult Cloud';
		const jsonldItems = technical ? scan.published.filter((item) => !item.has_jsonld) : [];
		const textItems = page ? scan.published.filter((item) => item.text_edit && item.text_edit.supported && !item.auto_text_edit_complete) : [];
		const metadataItems = page ? scan.yoastItems.filter((item) => {
			const yoast = item.yoast || {};
			return !String(yoast.focus_keyphrase || '').trim() || !String(yoast.meta_desc || '').trim();
		}) : [];
		const linkItems = advanced ? scan.published.filter((item) => item.text_edit && item.text_edit.supported && !item.internal_links_complete) : [];
		const summaryCount = advanced && linkItems.length
			? Math.max(0, Number(scan.catalog.counts && scan.catalog.counts.missing || 0) + Number(scan.catalog.counts && scan.catalog.counts.stale || 0))
			: 0;
		const reviewEnabled = internalLinkRejectPathEnabled();
		const fallback = AUTO_FALLBACK_ESTIMATES[AI_EFFORT] || AUTO_FALLBACK_ESTIMATES.standard;
		const reserve = (feature) => Math.max(0, Number(scan.reserves[feature] || fallback[feature] || 0));
		let cloudCredits = 0;
		const rows = [];
		const addRow = (label, count, provider, credits) => {
			cloudCredits += credits;
			rows.push({ label, count, provider, credits });
		};

		if (technical) {
			const jsonCredits = ownKey ? 0 : jsonldItems.reduce((sum, item) => sum + reserve(item.type === 'post' ? 'jsonld_post' : 'jsonld_page'), 0);
			addRow('Structured data', jsonldItems.length, contentProvider, jsonCredits);
		}
		if (page) {
			addRow('Page improvements', textItems.length, contentProvider, ownKey ? 0 : textItems.length * reserve('text_edit'));
			let metadataCredits = 0;
			if (!ownKey) {
				metadataItems.forEach((item) => {
					const yoast = item.yoast || {};
					if (!String(yoast.focus_keyphrase || '').trim()) metadataCredits += reserve('yoast_keyphrases');
					if (!String(yoast.meta_desc || '').trim()) metadataCredits += reserve('yoast_metadesc') + reserve('yoast_pick_metadesc');
				});
			}
			addRow('Search metadata gaps', metadataItems.length, contentProvider, metadataCredits);
		}
		if (advanced) {
			addRow('Internal-link catalog summaries', summaryCount, 'Catapult Cloud', summaryCount * reserve('internal_link_summary'));
			addRow('Internal-link generation', linkItems.length, 'Catapult Cloud', linkItems.length * reserve('internal_links'));
			if (reviewEnabled) addRow('Internal-link quality review', linkItems.length, 'Catapult Cloud', linkItems.length * reserve('internal_link_review'));
		}

		const operationCount = jsonldItems.length + textItems.length + metadataItems.length + summaryCount + linkItems.length;
		return {
			technical, page, advanced, ownKey, contentProvider, jsonldItems, textItems, metadataItems, linkItems,
			summaryCount, reviewEnabled, rows, cloudCredits, operationCount,
			requiresCloud: cloudCredits > 0 || advanced && (summaryCount > 0 || linkItems.length > 0),
			balance: scan.balance
		};
	}

	function renderAutoPlan(){
		if (!autoScan) return;
		autoPlan = deriveAutoPlan(autoScan);
		const noScope = !autoPlan.technical && !autoPlan.page && !autoPlan.advanced;
		const noWork = autoPlan.operationCount === 0;
		const noCloud = autoPlan.requiresCloud && (!CLOUD_STATUS_RESOLVED || !cloudIsConnected());
		const rememberedBalance = CLOUD_ACCOUNT && Object.prototype.hasOwnProperty.call(CLOUD_ACCOUNT, 'credits_balance')
			? Number(CLOUD_ACCOUNT.credits_balance)
			: NaN;
		const accountBalance = Number.isFinite(autoPlan.balance)
			? autoPlan.balance
			: (Number.isFinite(rememberedBalance) ? rememberedBalance : null);
		const insufficient = autoPlan.requiresCloud && Number.isFinite(accountBalance) && accountBalance < autoPlan.cloudCredits;
		const rows = autoPlan.rows.map((row) => `
			<tr>
				<td>${escapeHtml(row.label)}</td>
				<td>${formatCreditNumber(row.count)}</td>
				<td>${escapeHtml(row.provider)}</td>
				<td>${row.credits ? `~${formatCreditNumber(row.credits)}` : '0'}</td>
			</tr>`).join('');
		const keyNote = (autoPlan.technical || autoPlan.page) && autoPlan.ownKey
			? '<p class="ccseo-auto-plan-note">Technical and Page tasks selected above use your Client API Key, so they use 0 Catapult credits. Your OpenAI account is billed separately.</p>'
			: '';
		let creditStatus = '';
		let creditStatusClass = '';
		if (!CLOUD_STATUS_RESOLVED) {
			creditStatus = `
				<div class="ccseo-status-loading">
					<span class="ccseo-status-spinner" aria-hidden="true"></span>
					<span class="ccseo-status-loading-copy">
						<strong>Getting your status...</strong>
						<span>Checking your Catapult Cloud account and balance.</span>
					</span>
				</div>
			`;
		} else if (!cloudIsConnected()) {
			creditStatusClass = ' is-warning';
			creditStatus = `
				<div>
					<strong>You are not logged in to Catapult Cloud.</strong>
					<span>Log in to check your balance and run work that uses Catapult credits.</span>
				</div>
				<a class="button button-primary" href="${escapeHtml(settingsPageUrl())}">Log in</a>
			`;
		} else {
			const balanceText = Number.isFinite(accountBalance)
				? `${formatCreditNumber(accountBalance)} credits available`
				: 'Current balance unavailable';
			creditStatusClass = insufficient ? ' is-warning' : '';
			creditStatus = `
				<div>
					<strong>${insufficient ? 'Not enough Catapult credits for this plan.' : 'Catapult Cloud balance'}</strong>
					<span>${escapeHtml(balanceText)}${insufficient ? `; this plan needs about ${formatCreditNumber(autoPlan.cloudCredits)} credits.` : '.'}</span>
				</div>
				<a class="button ${insufficient ? 'button-primary' : 'button-secondary'}" href="${escapeHtml(creditsPageUrl())}">Add credits</a>
			`;
		}
		let blocker = '';
		if (noScope) {
			blocker = '<strong>Choose what to run.</strong> Select Technical, Page, Advanced, or any combination above.';
		} else if (noWork) {
			blocker = '<strong>There is nothing left to run.</strong> The selected scope is already complete. Choose another scope or close this window.';
		}
		$('#cjg-auto-plan').html(`
			<div class="ccseo-auto-summary">
				<div><strong>${formatCreditNumber(autoPlan.operationCount)} site operations planned</strong><br><span class="ccseo-auto-plan-note">Published content only; existing completed work is skipped.</span></div>
				<div class="ccseo-auto-credit-total">~${formatCreditNumber(autoPlan.cloudCredits)} credits<br><span class="ccseo-auto-plan-note">~${formatDollarAmount(autoPlan.cloudCredits * autoCreditUsdValue)}</span></div>
			</div>
			<div id="cjg-auto-credit-status" class="ccseo-auto-credit-status${creditStatusClass}" aria-live="polite">
				${creditStatus}
			</div>
			<table class="widefat striped ccseo-auto-plan-table">
				<thead><tr><th>Work</th><th>Items</th><th>Provider</th><th>Est. credits</th></tr></thead>
				<tbody>${rows || '<tr><td colspan="4">No scope selected.</td></tr>'}</tbody>
			</table>
			${keyNote}
			<p class="ccseo-auto-plan-note">Estimate reflects the selected ${escapeHtml(AUTO_REASONING_LABEL[autoReasoningLevel] || 'Standard')} AI Quality setting and planned work. Actual credits can vary with page length; skipped work is not charged. Auto mode applies accepted model changes directly; keep this browser tab open until it finishes.</p>
		`);
		$('#cjg-auto-blockers').html(blocker).toggle(!!blocker);
		$('#cjg-auto-go').prop('disabled', noScope || noWork || noCloud || insufficient || autoRunning);
		$('#cjg-auto-status').text(noWork && !noScope ? 'The selected scope is already complete.' : '');
	}

	function autoEphemeralRow(item){
		return $(`<tr data-id="${item.id}" data-type="${escapeHtml(item.type || '')}" data-title="${escapeHtml(item.title || '')}" data-permalink="${escapeHtml(item.permalink || '')}" data-relative-url="${escapeHtml(item.relative_url || '')}">
			<td><a>${escapeHtml(item.title || '(no title)')}</a></td>
			<td><input type="checkbox" class="cjg-ignore"><input type="checkbox" class="cjg-inc-lb"><input type="checkbox" class="cjg-edit-text" checked></td>
			<td class="cjg-state"></td>
		</tr>`);
	}

	function updateAutoVisibleRow(item, message, completedKind){
		const $row = getTextEditRow(item.type, item.id);
		if (!$row.length) return;
		$row.find('.cjg-state').text(message || 'Auto mode complete');
		if (completedKind === 'internal_links') markInternalLinkRowComplete($row);
		if (completedKind === 'text_edit') $row.attr('data-auto-text-edit-complete', '1');
	}

	function setAutoProgress(done, total, label){
		const percent = total ? Math.min(100, Math.round((done / total) * 100)) : 100;
		$('#cjg-auto-progress').show().find('.ccseo-auto-progress-track span').css('width', `${percent}%`);
		$('#cjg-auto-progress-label').text(`${label || 'Working'} (${done}/${total})`);
	}

	async function autoApplyMetadata(item){
		const yoast = item.yoast || {};
		let focus = String(yoast.focus_keyphrase || '').trim();
		let description = String(yoast.meta_desc || '').trim();
		const text = await yoastGetTextForId(item.id);
		if (!focus) {
			const keyphrases = await openaiSuggestKeyphrases({ title: item.title || '', text, count: YOAST_KEYPHRASE_COUNT_DEFAULT });
			focus = keyphrases[0] || '';
		}
		if (!description && focus) {
			const candidates = await openaiSuggestMetadescs({ title: item.title || '', text, keyphrase: focus });
			description = await openaiPickBestMetadesc({ title: item.title || '', text, keyphrase: focus, candidates });
		}
		return apiFetch(`/cc-seo-operator/v1/yoast/update/${item.id}`, {
			method: 'POST',
			body: { focus_keyphrase: focus, title: String(yoast.seo_title || ''), meta_desc: description }
		});
	}

	async function runAutoMode(plan){
		const originalMode = AI_MODE;
		const errors = [];
		let completed = 0;
		const total = Math.max(1, plan.jsonldItems.length + plan.textItems.length + plan.metadataItems.length + (plan.advanced ? 1 : 0) + plan.linkItems.length);
		const runItem = async (label, item, callback) => {
			setAutoProgress(completed, total, `${label}: ${item.title || item.id}`);
			try { await callback(); } catch (e) { errors.push(`${item.title || item.id}: ${e.message}`); }
			completed++;
			setAutoProgress(completed, total, label);
		};

		try {
			if (plan.technical || plan.page) {
				setAiMode(plan.ownKey ? 'local' : 'cloud');
			}
			if (plan.technical) {
				for (const item of plan.jsonldItems) {
					await runItem('On-page markup', item, async () => {
						const result = await runForRow(autoEphemeralRow(item), { prompt: getPromptForType(item.type) });
						if (!result || result.status !== 'done') throw new Error(result && result.reason ? result.reason : 'Markup was not applied.');
						updateAutoVisibleRow(item, 'Auto mode: JSON-LD updated');
					});
				}
			}
			if (plan.page) {
				for (const item of plan.textItems) {
					await runItem('Page improvements', item, async () => {
						const result = await queueTextEditSuggestionForRow(autoEphemeralRow(item));
						if (!result || result.status !== 'queued' || !result.item) {
							await apiFetch(`/cc-seo-operator/v1/auto/complete/${item.id}`, { method: 'POST', body: { feature: 'text_edit' } });
							updateAutoVisibleRow(item, 'Auto mode: no page changes needed');
							return;
						}
						const saveBody = buildTextEditSaveBody(result.item);
						saveBody.mark_auto_text_edit_complete = true;
						await updateTextEditedContent(item.id, saveBody);
						updateAutoVisibleRow(item, 'Auto mode: page improved', 'text_edit');
					});
				}
				for (const item of plan.metadataItems) {
					await runItem('Yoast metadata', item, async () => autoApplyMetadata(item));
				}
			}

			if (plan.advanced) {
				setAiMode('cloud');
				setAutoProgress(completed, total, 'Preparing the internal-link catalog');
				let catalog = [];
				try { catalog = await ensureInternalLinkCatalog('page', { forceReload: true }); }
				catch (e) { errors.push(`Internal-link catalog: ${e.message}`); }
				completed++;
				for (const item of plan.linkItems) {
					await runItem('Internal links', item, async () => {
						if (!catalog.length) throw new Error('The internal-link catalog is unavailable.');
						const $row = autoEphemeralRow(item);
						const result = await generateInternalLinksForRow($row, catalog, getInternalLinkTargetCount());
						if (!result || result.status !== 'queued' || !result.item) {
							updateAutoVisibleRow(item, 'Auto mode: internal links skipped');
							return;
						}
						const saveBody = buildTextEditSaveBody(result.item);
						const response = await updateTextEditedContent(item.id, saveBody);
						updateAutoVisibleRow(item, 'Auto mode: internal links updated', response && response.internal_links_complete ? 'internal_links' : '');
					});
				}
			}
		} finally {
			setAiMode(originalMode);
		}
		return { errors, completed };
	}

	// ==========================
	// Wire up UI (existing)
	// ==========================

	$(document).on('click', '#cjg-auto-open', async function(){
		if (autoRunning) return;
		autoScan = null;
		setAutoReasoningLevel(autoReasoningLevel);
		$('#cjg-auto-modal').show();
		$('#cjg-auto-plan').html('<p>Scanning the site...</p>');
		$('#cjg-auto-blockers').hide().empty();
		$('#cjg-auto-status').text('');
		$('#cjg-auto-blockers').html('<strong>Preparing your plan.</strong> Go will become available when the site scan finishes.').show();
		$('#cjg-auto-progress').hide().find('.ccseo-auto-progress-track span').css('width', '0');
		$('#cjg-auto-go').prop('disabled', true).text('Go');
		try {
			autoScan = await collectAutoScan();
			renderAutoPlan();
		} catch (e) {
			$('#cjg-auto-plan').html('');
			$('#cjg-auto-status').text('Could not scan the site: ' + e.message);
			$('#cjg-auto-blockers').html(`<strong>The site scan did not finish, so Auto mode cannot run.</strong> Close this window and try again. If it continues, <a href="${escapeHtml(settingsPageUrl())}">review Login &amp; Settings</a>.`).show();
		}
	});

	$(document).on('change', '#cjg-auto-technical, #cjg-auto-page, #cjg-auto-advanced', function(){
		if (!autoRunning) renderAutoPlan();
	});

	$(document).on('change', 'input[name="cjg-auto-reasoning"]', function(){
		if (autoRunning) return;
		setAutoReasoningLevel(String($(this).val() || 'standard'));
	});

	$(document).on('click', '.cjg-auto-close', function(){
		if (autoRunning) return;
		$('#cjg-auto-modal').hide();
	});

	$(document).on('click', '#cjg-auto-go', async function(){
		if (autoRunning || !autoPlan) return;
		autoRunning = true;
		$('#cjg-auto-go').prop('disabled', true).text('Running...');
		$('#cjg-auto-blockers').hide().empty();
		$('.cjg-auto-close').prop('disabled', true);
		$('#cjg-auto-technical, #cjg-auto-page, #cjg-auto-advanced, input[name="cjg-auto-reasoning"]').prop('disabled', true);
		$('#cjg-auto-status').text('Auto mode is running. Keep this tab open.');
		try {
			const result = await runAutoMode(autoPlan);
			setAutoProgress(1, 1, 'Auto mode finished');
			if (result.errors.length) {
				const preview = result.errors.slice(0, 5).join(' | ');
				$('#cjg-auto-status').text(`Finished with ${result.errors.length} error${result.errors.length === 1 ? '' : 's'}: ${preview}`);
			} else {
				$('#cjg-auto-status').text('Auto mode finished successfully.');
			}
			await Promise.all([loadTab('page'), loadTab('post')]);
			if (YOAST_ACTIVE) await Promise.all([loadYoastTab('page'), loadYoastTab('post')]);
		} catch (e) {
			$('#cjg-auto-status').text('Auto mode stopped: ' + e.message);
		} finally {
			autoRunning = false;
			$('.cjg-auto-close').prop('disabled', false);
			$('#cjg-auto-technical, #cjg-auto-page, #cjg-auto-advanced, input[name="cjg-auto-reasoning"]').prop('disabled', false);
			$('#cjg-auto-go').text('Go').prop('disabled', true);
		}
	});

	window.addEventListener('message', async (event) => {
		if (!event.data || event.data.type !== 'catapult-cloud-connected') return;
		let expectedOrigin = '';
		try { expectedOrigin = new URL(cloudApiBase()).origin; } catch (e) {}
		if (!CONNECT_POPUP || event.source !== CONNECT_POPUP || !expectedOrigin || event.origin !== expectedOrigin) return;
		const payload = event.data.payload || {};
		if (!CONNECT_STATE || payload.connection_state !== CONNECT_STATE || !payload.site_token || !payload.account) return;
		CONNECT_POPUP = null;
		CONNECT_STATE = '';
		let tokenStored = false;
		try {
			await apiFetch('/cc-seo-operator/v1/blog/cloud-token', {
				method: 'POST',
				body: { site_token: payload.site_token }
			});
			tokenStored = true;
		} catch (e) {
			const status = await apiFetch('/cc-seo-operator/v1/cloud/status').catch(() => null);
			tokenStored = !!(status && status.connected);
			if (!tokenStored) {
				setCloudStatus('Connected, but the background scheduler could not save the site connection: ' + e.message, false);
				return;
			}
		}
		CLOUD_CONNECTED = true;
		CLOUD_STATUS_RESOLVED = true;
		CLOUD_ACCOUNT = payload.account;
		CLOUD_SITE = payload.site || null;
		updateCloudAccountSummary(payload.account, payload.site);
		setCloudStatus('Connected with Google.', true);
		setAiMode('cloud');
		document.dispatchEvent(new CustomEvent('ccseo:cloud-connected'));
		loadBillingPackages();
	});

	$(document).on('click', '.cjg-mode-button', function(){
		setAiMode($(this).data('mode') === 'cloud' ? 'cloud' : 'local');
	});

	$(document).on('click', '.cjg-effort-button', function(){
		setAiEffort($(this).data('effort'));
	});

	$(document).on('click', '.cjg-feature-button', function(){
		if ($(this).is(':disabled')) return;
		setFeature($(this).data('feature'));
	});

	$(document).on('click', '#cjg-cloud-connect', function(){
		CONNECT_STATE = randomBrowserState(24);
		const params = new URLSearchParams({
			site_url: SITE_HOME_URL || window.location.origin,
			site_name: SITE_NAME || window.location.hostname,
			return_origin: window.location.origin,
			connection_state: CONNECT_STATE
		});
		CONNECT_POPUP = window.open(`${cloudApiBase()}/connect?${params.toString()}`, 'catapultCloudConnect', 'width=520,height=680');
		if (!CONNECT_POPUP) CONNECT_STATE = '';
	});

	$(document).on('click', '#cjg-cloud-refresh', async function(){
		try {
			const data = await cloudFetch('/v1/account');
			updateCloudAccountSummary(data.account, data.current_site);
			await loadBillingPackages();
			setCloudStatus('Balance refreshed.', true);
		} catch (e) {
			setCloudStatus('Refresh failed: ' + e.message, false);
		}
	});

	$(document).on('click', '.cjg-buy-credits', async function(){
		const $btn = $(this);
		const packageKey = String($btn.data('package-key') || '');
		if (!packageKey) return;

		$btn.prop('disabled', true);
		setCloudStatus('Opening secure checkout...', true);
		try {
			const data = await cloudFetch('/v1/billing/checkout-session', {
				method: 'POST',
				body: {
					package_key: packageKey,
					success_url: creditsPageUrl('success'),
					cancel_url: creditsPageUrl('cancel')
				}
			});
			if (!data.checkout_url) throw new Error('Checkout URL was not returned.');
			window.location.href = data.checkout_url;
		} catch (e) {
			$btn.prop('disabled', false);
			setCloudStatus('Checkout failed: ' + e.message, false);
		}
	});

	$(document).on('click', '#cjg-cloud-disconnect', async function(){
		try {
			await apiFetch('/cc-seo-operator/v1/blog/cloud-token', {
				method: 'POST',
				body: { site_token: '' }
			});
		} catch (e) {
			setCloudStatus('Could not clear the background scheduler connection: ' + e.message, false);
			return;
		}
		CLOUD_CONNECTED = false;
		CLOUD_STATUS_RESOLVED = true;
		CLOUD_ACCOUNT = null;
		CLOUD_SITE = null;
		updateCloudAccountSummary(null, null);
		setCloudStatus('Logged out of Catapult Cloud.');
	});

	$(document).on('click', '#cjg-use-key', async function(){
		const key = $('#cjg-api-key').val().trim();
		if(!key){ setKeyStatus('Key required', false); return; }
		const remember = $('#cjg-remember-key').is(':checked');
		try {
			const result = await apiFetch('/cc-seo-operator/v1/client-openai/key', {
				method: 'POST',
				body: { key, remember, session_handle: openAiSessionHandle() }
			});
			OPENAI_KEY = !!result.active;
			$('#cjg-api-key').val('');
			setKeyStatus(remember ? 'Key active for future sessions' : 'Key active for this session', true);
		} catch (e) {
			OPENAI_KEY = false;
			setKeyStatus('Could not save key: ' + e.message, false);
		}
	});

	$(document).on('click', '#cjg-clear-key', async function(){
		try {
			await apiFetch('/cc-seo-operator/v1/client-openai/key', {
				method: 'DELETE',
				body: { session_handle: openAiSessionHandle() }
			});
			OPENAI_KEY = false;
			$('#cjg-api-key').val('');
			$('#cjg-remember-key').prop('checked', false);
			setKeyStatus('Key cleared', false);
		} catch (e) {
			setKeyStatus('Could not clear key: ' + e.message, false);
		}
	});

	$(document).on('click', '.cjg-refresh', function(){
		const type = $(this).data('type');
		loadTab(type);
	});

	$(document).on('click', '.cjg-get-all', async function(){
		const $btn = $(this);
		const type = $btn.data('type');
		const originalText = $btn.text();

		if (jsonLdBatchRunning[type]) return;

		$btn.prop('disabled', true).text('Running...');
		try {
			await batchRun(type);
		} finally {
			$btn.prop('disabled', false).text(originalText);
		}
	});

	$(document).on('click', '.cjg-fix-all', async function(){
		const $btn = $(this);
		const type = $btn.data('type');
		const originalText = $btn.text();

		$btn.prop('disabled', true).text('Fixing...');
		try {
			await batchFixSavedJsonLd(type);
		} finally {
			$btn.prop('disabled', false).text(originalText);
		}
	});

	$(document).on('click', '.cjg-toggle-edit-all', function(){
		const type = $(this).data('type');
		const $tbody = type === 'page' ? $pagesTable : $postsTable;
		const $checkboxes = $tbody.find('.cjg-edit-text').filter(function(){
			return !$(this).is(':disabled');
		});

		if (!$checkboxes.length) return;
		const nextValue = !$checkboxes.first().is(':checked');
		$checkboxes.prop('checked', nextValue);
	});

	$(document).on('click', '.cjg-edit-all', async function(){
		const $btn = $(this);
		const type = $btn.data('type');
		const originalText = $btn.text();

		$btn.prop('disabled', true).text('Queueing...');
		try {
			await batchTextEdit(type);
		} finally {
			$btn.prop('disabled', false).text(originalText);
		}
	});

	$(document).on('click', '.cjg-generate-internal-links', async function(){
		const $btn = $(this);
		const type = $btn.data('type');
		const originalText = $btn.text();
		const proceed = await confirmInternalLinksCloudMode();
		if (!proceed) return;

		$btn.prop('disabled', true).text('Running...');
		try {
			await batchGenerateInternalLinks(type);
		} finally {
			$btn.prop('disabled', false).text(originalText);
		}
	});

	$(document).on('change', '#cjg-for-approval', function(){
		updateApprovalControls();
	});

	$(document).on('click', '#cjg-export-proposed-edits', function(){
		try {
			const html = buildApprovalExportHtml();
			downloadTextFile(`${safeFilenameBase(SITE_NAME || 'site', 'site')} Proposed Edits.html`, html, 'text/html;charset=utf-8');
			updateApprovalControls('Exported Proposed Edits.html');
		} catch (e) {
			updateApprovalControls('Export failed: ' + e.message);
		}
	});

	$(document).on('change', '#cjg-import-approved-changes', function(){
		updateApprovalControls();
	});

	$(document).on('click', '#cjg-apply-approved-changes', async function(){
		const input = $importApprovedChanges[0];
		const file = input && input.files && input.files[0] ? input.files[0] : null;
		let statusMessage = '';
		const $btn = $(this);
		const originalText = $btn.text();

		if (!file) {
			updateApprovalControls('Choose a .changes file first.');
			return;
		}

		$btn.prop('disabled', true).text('Applying...');
		try {
			const parsed = parseApprovedChangesFile(await file.text());
			if (parsed.site_name && SITE_NAME && parsed.site_name !== SITE_NAME) {
				const proceed = window.confirm(`This changes file was exported for "${parsed.site_name}". Apply it to "${SITE_NAME}" anyway?`);
				if (!proceed) {
					statusMessage = 'Approved changes import cancelled.';
					return;
				}
			}

			const results = loadApprovedChangesIntoCache(parsed);
			statusMessage = `Approved changes loaded into cache: ${results.loaded}/${results.total} loaded, ${results.reviewable} reviewable, ${results.errors} errors.`;
		} catch (e) {
			statusMessage = 'Load failed: ' + e.message;
		} finally {
			if (input) {
				input.value = '';
			}
			$btn.prop('disabled', false).text(originalText);
			updateApprovalControls(statusMessage);
		}
	});

	$(document).on('click', '#cjg-apply-cached-changes', async function(){
		let statusMessage = '';
		const $btn = $(this);
		const originalText = $btn.text();

		if (!approvalCache.length) {
			updateApprovalControls('No cached changes to apply.');
			return;
		}

		if (approvalModeEnabled()) {
			updateApprovalControls('Turn off For approval mode before applying cached changes live.');
			return;
		}

		$btn.prop('disabled', true).text('Applying...');
		try {
			const results = await applyApprovedChanges({ changes: approvalCache.map((record) => ({
				id: record.id,
				type: record.type,
				save_body: clonePlainData(record.save_body)
			})) });
			statusMessage = `Cached changes applied: ${results.applied}/${results.total} succeeded, ${results.errors} errors.`;
		} catch (e) {
			statusMessage = 'Apply failed: ' + e.message;
		} finally {
			$btn.prop('disabled', false).text(originalText);
			updateApprovalControls(statusMessage);
		}
	});

	$(document).on('click', '.cjg-run', function(){
		const $row = $(this).closest('tr');
		runForRow($row, { prompt: getPromptForType($row.data('type')) });
	});

	$(document).on('click', '.cjg-view', function(){
		const $row = $(this).closest('tr');
		openModalForRow($row);
	});

	$(document).on('click', '.cjg-review-changes', function(){
		const $row = $(this).closest('tr');

		try {
			const record = getApprovalRecordForRow($row);
			if (!record || !record.review_item) {
				syncReviewChangesButtonForRow($row);
				$row.find('.cjg-state').text('No cached text changes to review');
				return;
			}

			currentTextEditItem = cloneCachedApprovalReviewItem(record);
			renderTextEditModal(currentTextEditItem);
			$row.find('.cjg-state').text('Reopened cached text changes');
		} catch (e) {
			$row.find('.cjg-state').text('Review failed: ' + e.message);
		}
	});

	$(document).on('click', '.cjg-modal-close', function(){
		closeModal();
	});

	$(document).on('click', '.cjg-text-view-toggle', function(){
		textEditViewMode = $(this).data('view') === 'raw' ? 'raw' : 'rendered';
		updateTextEditPreviewVisibility();
	});

	$(document).on('input', '.cjg-text-proposed-fragment', function(){
		if (!currentTextEditItem) return;
		const segmentId = $(this).closest('.cjg-text-diff-card').data('edit-id');
		const edit = currentTextEditItem.workingEdits.find((entry) => entry.segment_id === segmentId);
		if (!edit) return;

		edit.proposed_fragment = $(this).val();
		const segment = currentTextEditItem.segmentsById[segmentId];
		$(this).closest('.cjg-text-diff-card').find('.cjg-text-diff-html').html(
			renderTextEditCardDiffHtml(segment, edit)
		);
		refreshTextEditModalState();
	});

	$(document).on('click', '.cjg-text-edit-remove', function(){
		if (!currentTextEditItem) return;
		const segmentId = $(this).closest('.cjg-text-diff-card').data('edit-id');
		const edit = currentTextEditItem.workingEdits.find((entry) => entry.segment_id === segmentId);
		if (!edit) return;
		edit.rejected = true;
		renderTextEditCards(currentTextEditItem);
		refreshTextEditModalState();
	});

	$(document).on('click', '.cjg-text-edit-direct-apply', async function(){
		if (!currentTextEditItem) return;

		const $button = $(this);
		const originalText = $button.text();
		const item = currentTextEditItem;
		const segmentId = $button.closest('.cjg-text-diff-card').data('edit-id');
		const edit = item.workingEdits.find((entry) => entry.segment_id === segmentId);
		const $row = getTextEditRow(item.type, item.id);
		const approvalKey = item.approvalRecordKey || getApprovalRecordKey(item);

		if (!edit) return;

		$button.prop('disabled', true).text('Applying...');
		$('#cjg-text-accept, #cjg-text-reject, #cjg-text-revise, .cjg-text-edit-direct-apply').prop('disabled', true);
		$row.find('.cjg-state').text('Directly applying edit...');

		try {
			const res = await directlyApplySingleTextEdit(item, edit);
			item.workingEdits = item.workingEdits.filter((entry) => entry.segment_id !== segmentId);
			item.segmentOrder = (item.segmentOrder || []).filter((entry) => entry !== segmentId);
			if (res && typeof res.content === 'string') {
				item.rawContent = res.content;
			}
			if (res && typeof res.rendered_html === 'string') {
				item.renderedHtml = res.rendered_html;
			}
			item.sourceHash = (res && res.source_hash) ? res.source_hash : item.sourceHash;
			$row.find('.cjg-ignore').prop('checked', false);
			if (item.reviewType === 'internal_links' && res && res.internal_links_complete) {
				markInternalLinkRowComplete($row);
			}
			$row.find('.cjg-state').text(item.reviewType === 'internal_links' ? 'Internal link directly applied' : 'Edit directly applied');

			if (getAcceptedTextEdits(item).length) {
				const remainingState = buildTextEditModalState(item);
				item.updatedContent = remainingState.updatedContent;
				item.saveBody = remainingState.saveBody;
				item.originalPreviewHtml = remainingState.originalPreviewHtml;
				item.updatedPreviewHtml = remainingState.updatedPreviewHtml;
				item.originalCode = remainingState.originalCode;
				item.updatedCode = remainingState.updatedCode;
			} else {
				item.saveBody = null;
			}

			if (item.fromApprovalCache) {
				removeApprovalRecordByKey(approvalKey);
				if (getAcceptedTextEdits(item).length) {
					upsertApprovalRecord(buildApprovalRecord(item));
				}
				updateApprovalControls('Directly applied one cached edit.');
			}

			if (!getAcceptedTextEdits(item).length) {
				$row.find('.cjg-edit-text').prop('checked', false);
				advanceTextEditQueue();
				return;
			}

			renderTextEditCards(item);
			refreshTextEditModalState();
			syncReviewChangesButtonForRow($row);
		} catch (e) {
			$row.find('.cjg-state').text('Direct apply failed: ' + e.message);
			$('#cjg-text-modal-status').text('Direct apply failed: ' + e.message);
		} finally {
			$button.prop('disabled', false).text(originalText);
			if (currentTextEditItem === item) {
				$('#cjg-text-reject, #cjg-text-revise').prop('disabled', false);
				$('.cjg-text-edit-direct-apply').prop('disabled', false);
				refreshTextEditModalState();
			}
		}
	});

	$(document).on('click', '.cjg-text-edit-restore', function(){
		if (!currentTextEditItem) return;
		const segmentId = $(this).data('edit-id');
		const edit = currentTextEditItem.workingEdits.find((entry) => entry.segment_id === segmentId);
		if (!edit) return;
		edit.rejected = false;
		renderTextEditCards(currentTextEditItem);
		refreshTextEditModalState();
	});

	$(document).on('click', '#cjg-text-reject', function(){
		if (!currentTextEditItem) return;
		const item = currentTextEditItem;
		const $row = getTextEditRow(item.type, item.id);
		const removedStagedRecord = item.fromApprovalCache
			? removeApprovalRecordByKey(item.approvalRecordKey || getApprovalRecordKey(item))
			: false;
		const rejectedLabel = item.reviewType === 'internal_links' ? 'Internal link suggestions rejected' : 'Text edit rejected';
		const removedLabel = item.reviewType === 'internal_links' ? 'Cached internal link suggestions removed' : 'Cached text edit removed';
		$row.find('.cjg-edit-text').prop('checked', false);
		$row.find('.cjg-state').text(removedStagedRecord ? removedLabel : rejectedLabel);
		if (removedStagedRecord) {
			updateApprovalControls('Removed staged approval proposal.');
		} else {
			syncReviewChangesButtonForRow($row);
		}
		advanceTextEditQueue();
	});

	$(document).on('click', '#cjg-text-revise', async function(){
		if (!currentTextEditItem) return;

		const item = currentTextEditItem;
		const guidance = ($('#cjg-text-revise-guidance').val() || '').trim();
		const $row = getTextEditRow(item.type, item.id);
		$row.find('.cjg-state').text('Revising text edit...');

		advanceTextEditQueue();

		try {
			let result;
			if (item.reviewType === 'internal_links') {
				const proceed = await confirmInternalLinksCloudMode();
				if (!proceed) {
					$row.find('.cjg-state').text('Internal link revision cancelled.');
					return;
				}
				if (!aiProviderReady()) {
					throw new Error(aiMissingMessage());
				}
				let targetCount = item.targetCount || INTERNAL_LINK_DEFAULT_TARGET;
				try {
					targetCount = getInternalLinkTargetCount();
				} catch (e) {
					// Fall back to the target count used when this item was created.
				}
				const catalog = await ensureInternalLinkCatalog(item.type);
				result = await generateInternalLinksForRow($row, catalog, targetCount, guidance);
			} else {
				result = await queueTextEditSuggestionForRow($row, guidance);
			}
			if (result.status === 'queued') {
				enqueueTextEditItem(result.item);
				$row.find('.cjg-state').text('Queued for review');
			} else {
				$row.find('.cjg-edit-text').prop('checked', false);
				$row.find('.cjg-state').text(item.reviewType === 'internal_links' ? 'No internal link changes suggested' : 'No text changes suggested');
			}
		} catch (e) {
			$row.find('.cjg-state').text('Error: ' + e.message);
		}
	});

	$(document).on('click', '#cjg-text-accept', function(){
		if (!currentTextEditItem) return;

		refreshTextEditModalState();
		const item = currentTextEditItem;
		const $row = getTextEditRow(item.type, item.id);
		const approvalKey = item.approvalRecordKey || getApprovalRecordKey(item);
		const saveBody = item.saveBody;
		if (!saveBody) {
			$row.find('.cjg-state').text('Save failed: no valid text edit payload was prepared.');
			return;
		}

		if (shouldStageForApproval(item)) {
			try {
				const stagedRecord = buildApprovalRecord(item);
				const result = upsertApprovalRecord(stagedRecord);
				$row.find('.cjg-edit-text').prop('checked', false);
				$row.find('.cjg-state').text(result.replaced ? 'Updated staged approval proposal' : 'Staged for approval export');
				advanceTextEditQueue();
				updateApprovalControls(result.replaced ? 'Updated staged approval proposal.' : 'Accepted edit staged for approval export.');
			} catch (e) {
				$row.find('.cjg-state').text('Stage failed: ' + e.message);
			}
			return;
		}

		$row.find('.cjg-state').text('Saving accepted edit...');
		advanceTextEditQueue();

		(async () => {
			try {
				const res = await updateTextEditedContent(item.id, saveBody);
				const removedStagedRecord = removeApprovalRecordByKey(approvalKey);
				$row.find('.cjg-ignore').prop('checked', false);
				$row.find('.cjg-edit-text').prop('checked', false);
				if (item.reviewType === 'internal_links' && res && res.internal_links_complete) {
					markInternalLinkRowComplete($row);
				}
				$row.find('.cjg-state').text(item.reviewType === 'internal_links' ? 'Internal links updated' : 'Text updated');

				if (res && typeof res.content === 'string') {
					item.rawContent = res.content;
				}
				if (res && typeof res.rendered_html === 'string') {
					item.renderedHtml = res.rendered_html;
				}
				item.sourceHash = (res && res.source_hash) ? res.source_hash : item.sourceHash;
				if (removedStagedRecord) {
					updateApprovalControls('Live save applied and removed the staged approval copy.');
				} else {
					syncReviewChangesButtonForRow($row);
				}
			} catch (e) {
				$row.find('.cjg-state').text('Save failed: ' + e.message);
			}
		})();
	});

	$(document).on('click', '#cjg-modal-validate', async function(){
		try{
			const text = $('#cjg-modal-json').val();
			const obj = JSON.parse(text);
			const cleaned = await cleanJsonLdObject(obj);
			if (!cleaned.value || !hasMeaningfulJsonLd(cleaned.value)) {
				$('#cjg-modal-status').text('Nothing valid remained after cleanup.');
				return;
			}
			if (cleaned.changed) {
				$('#cjg-modal-json').val(JSON.stringify(cleaned.value, null, 2));
				$('#cjg-modal-status').text(buildCleanupMessage(cleaned));
				return;
			}
			$('#cjg-modal-status').text('Valid JSON. No cleanup needed.');
		} catch(e){
			$('#cjg-modal-status').text('Invalid JSON: ' + e.message);
		}
	});

	$(document).on('click', '#cjg-modal-save', async function(){
		try{
			if(!currentModal.id) return;
			const txt = $('#cjg-modal-json').val();
			const obj = JSON.parse(txt); // throws if invalid
			const cleaned = await cleanJsonLdObject(obj);
			if (!cleaned.value || !hasMeaningfulJsonLd(cleaned.value)) {
				throw new Error('Nothing valid remained after cleanup');
			}
			$('#cjg-modal-json').val(JSON.stringify(cleaned.value, null, 2));
			const script = `<script type="application/ld+json">\n${JSON.stringify(cleaned.value, null, 2)}\n</script>`;
			await updatePostWithScript(currentModal.id, script);
			$('#cjg-modal-status').text(cleaned.changed ? `${buildCleanupMessage(cleaned)} and saved.` : 'Saved.');

			// Reflect in table row immediately
			const $row = $(`tr[data-id="${currentModal.id}"]`);
			$row.find('.cjg-ignore').prop('checked', true);

			// Reload OUR script from content so changes are visible right away
			const s2 = await fetchOurScript(currentModal.id);
			if (s2) {
				const parsed = parseJSONFromScript(s2);
				$('#cjg-modal-json').val(JSON.stringify(parsed.obj, null, 2));
				$('#cjg-modal-status').text(cleaned.changed ? `${buildCleanupMessage(cleaned)} and reloaded.` : 'Saved & reloaded.');

				// Keep Inc. LB in sync (pages only)
				if ($row.data('type') === 'page') {
					const hasLB = !!extractFirstLocalBusiness(parsed.obj);
					$row.find('.cjg-inc-lb').prop('checked', hasLB);
				}
			}
		} catch(e){
			$('#cjg-modal-status').text('Save failed: ' + e.message);
		}
	});

	// Content type selector
	$(document).on('click', '.cjg-tabs .nav-tab', function(){
		setContentType($(this).data('content-type'));
	});

	// ==========================
	// Wire up UI (Yoast)
	// ==========================

	$(document).on('click', '.cjg-yoast-refresh', function(){
		const type = $(this).data('type');
		loadYoastTab(type);
	});

	$(document).on('change', '.cjg-yoast-published-only', function(){
		const type = $(this).data('type');
		loadYoastTab(type);
	});

	$(document).on('change', '.cjg-yoast-keyphrase-count', function(){
		$(this).val(yoastClampKeyphraseCount($(this).val()));
	});

	$(document).on('click', '.cjg-yoast-get-all', async function(){
		const type = $(this).data('type');

		const $tbody = (type === 'page')
			? $('#cjg-yoast-table-pages tbody')
			: $('#cjg-yoast-table-posts tbody');

		const rows = $tbody.find('tr.cjg-yoast-row').toArray();

		if (!aiProviderReady()) {
			if (rows[0]) yoastSetRowState($(rows[0]), aiMissingMessage());
			return;
		}

		for (const r of rows) {
			const $row = $(r);
			await yoastGenerateKeyphrasesForRow($row);
			await delay(1000);
		}
	});

	$(document).on('click', '.cjg-yoast-commit-all', async function(){
		const $btn = $(this);
		const type = $btn.data('type');
		const originalText = $btn.text();

		if (yoastCommitBatchRunning[type]) return;

		const rows = yoastGetRows(type);
		if (!rows.length) {
			yoastSetBatchStatus(type, 'No rows to commit.');
			return;
		}

		yoastCommitBatchRunning[type] = true;
		yoastSetCommitControlsEnabled(type, false);
		$btn.prop('disabled', true).text('Committing...');
		let committed = 0;
		let errors = 0;

		try {
			yoastSetBatchStatus(type, `Commit all running: 0/${rows.length} complete`);

			for (const r of rows) {
				const $row = $(r);
				try {
					await yoastCommitRow($row);
					committed++;
				} catch(e) {
					errors++;
					yoastSetRowState($row, 'Error: ' + e.message);
				}

				yoastSetBatchStatus(type, `Commit all running: ${committed + errors}/${rows.length} complete`);
				await delay(250);
			}

			yoastSetBatchStatus(type, `Commit all finished: ${committed} committed, ${errors} errors`);
			if (rows[0]) {
				yoastSetRowState($(rows[0]), `Commit all finished: ${committed} committed, ${errors} errors`);
			}
		} finally {
			yoastCommitBatchRunning[type] = false;
			yoastSetCommitControlsEnabled(type, true);
			$btn.text(originalText);
		}
	});

	$(document).on('click', '.cjg-yoast-regenerate', async function(){
		const $row = $(this).closest('tr');
		$row.find('.cjg-yoast-kp-suggestions').show();
		await yoastGenerateKeyphrasesForRow($row);
	});

	$(document).on('click', '.cjg-yoast-kp-sugg', function(){
		const $btn = $(this);
		const kp = $btn.text().trim();
		const $row = $btn.closest('tr');
		const type = $row.data('type');
		const autoPickDesc = $(`.cjg-yoast-auto-pick-desc[data-type="${type}"]`).is(':checked');

		$row.find('.cjg-yoast-focus').val(kp);
		$row.find('.cjg-yoast-kp-suggestions').hide();
		yoastUpdateRowCounts($row);
		yoastSetRowState($row, 'Keyphrase selected');

		if (autoPickDesc && kp) {
			(async () => {
				try {
					await yoastGenerateMetadescsForRow($row, kp, { autoPickBest: true });
				} catch(e) {
					yoastSetRowState($row, 'Error: ' + e.message);
				}
			})();
		}
	});

	$(document).on('click', '.cjg-yoast-gen-meta', async function(){
		const $row = $(this).closest('tr');
		const kp = ($row.find('.cjg-yoast-focus').val() || '').trim();

		if (!kp) {
			yoastSetRowState($row, 'Enter/select a keyphrase first');
			return;
		}

		$row.find('.cjg-yoast-kp-suggestions').hide();
		await yoastGenerateMetadescsForRow($row, kp);
	});

	$(document).on('click', '.cjg-yoast-md-sugg', function(){
		const $btn = $(this);
		const md = $btn.text().trim();
		const $row = $btn.closest('tr');

		$row.find('.cjg-yoast-metadesc').val(md);
		$row.find('.cjg-yoast-md-suggestions').hide();
		yoastUpdateRowCounts($row);
		yoastSetRowState($row, 'Meta description selected');
	});

	$(document).on('input', '.cjg-yoast-focus, .cjg-yoast-title, .cjg-yoast-metadesc', function(){
		const $row = $(this).closest('tr');
		yoastUpdateRowCounts($row);
		if ($(this).hasClass('cjg-yoast-title')) yoastScheduleResolvedTitle($row);
	});

	$(document).on('click', '.cjg-yoast-commit', async function(){
		const $btn = $(this);
		const $row = $btn.closest('tr');

		$btn.prop('disabled', true);
		try {
			await yoastCommitRow($row);
		} catch(e){
			yoastSetRowState($row, 'Error: ' + e.message);
		} finally {
			$btn.prop('disabled', false);
		}
	});

	// Initialize
	$(async function(){
		showUnfilteredWarningIfNeeded();
		await initializeCredentialState();
		if (OPENAI_KEY) {
			setKeyStatus($('#cjg-remember-key').is(':checked') ? 'Key active for future sessions' : 'Key active for this session', true);
		}
		updateCloudAccountSummary(CLOUD_ACCOUNT, CLOUD_SITE);
		setAiMode(AI_MODE);
		setAiEffort(AI_EFFORT);

		if (ADMIN_PAGE === 'cc-seo-operator-credits') {
			const checkoutStatus = new URLSearchParams(window.location.search).get('ccseo_checkout');
			if (!cloudIsConnected()) {
				setCloudStatus('Login with Google to view payment and credits.', false);
			} else if (checkoutStatus === 'success') {
				setCloudStatus('Payment complete. Refreshing balance...', true);
				cloudFetch('/v1/account')
					.then(async (data) => {
						updateCloudAccountSummary(data.account, data.current_site);
						await apiFetch('/cc-seo-operator/v1/blog/credit-status/refresh', { method: 'POST' });
						return loadBillingPackages();
					})
					.then(() => setCloudStatus('Balance refreshed after checkout.', true))
					.catch((e) => setCloudStatus('Payment succeeded, but balance refresh failed: ' + e.message, false));
			} else if (checkoutStatus === 'cancel') {
				setCloudStatus('Checkout canceled. No credits were purchased.', false);
				loadBillingPackages();
			} else {
				loadBillingPackages();
			}
		}

		if (ADMIN_PAGE !== 'catapult-seo-operator') {
			return;
		}

		$('#cjg-prompt-pages').val(DEFAULT_PROMPT_PAGES);
		$('#cjg-prompt-posts').val(DEFAULT_PROMPT_POSTS);
		$('#cjg-prompt-lb').val(DEFAULT_PROMPT_LOCALBUSINESS);
		$('#cjg-text-edit-guidance').val(TEXT_EDIT_DEFAULT_GUIDANCE);
		$('#cjg-prompt-yoast-keyphrases').val(YOAST_PROMPT_KEYPHRASES_TEMPLATE);
		$('#cjg-prompt-yoast-metadescs').val(YOAST_PROMPT_METADESCS_TEMPLATE);
		$('#cjg-prompt-yoast-pick-metadesc').val(YOAST_PROMPT_PICK_METADESC_TEMPLATE);
		if (!$internalLinkTarget.val()) {
			$internalLinkTarget.val(INTERNAL_LINK_DEFAULT_TARGET);
		}
		updateWorkflowUi();
		updateApprovalControls();
		loadTab('page');
		loadTab('post');

		// Yoast tabs (only if Yoast is active)
		if (YOAST_ACTIVE) {
			loadYoastTab('page');
			loadYoastTab('post');
		}
	});

})(jQuery);
