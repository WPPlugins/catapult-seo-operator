=== Catapult SEO Operator ===
Contributors: catapultcreative
Tags: seo, schema, internal links, metadata, artificial intelligence
Requires at least: 6.0
Tested up to: 7.2
Stable tag: 0.3.15
Requires PHP: 8.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

AI-assisted SEO and blog publishing tools for schema, metadata, page edits, internal links, research, and scheduled posts.

== Description ==

Catapult SEO Operator provides an operator-style review workflow in WordPress. Choose either operating mode:

- Client API Key: OpenAI calls through the WordPress site using the user's own key.
- Server Prompting: structured Catapult Cloud jobs that spend account credits.

- Generate, batch-generate, review, and clean up JSON-LD, including optional LocalBusiness markup.
- Review AI-assisted page edits before applying them or export them for client approval.
- Generate and review cloud-only internal links using server-ranked candidates.
- Generate Yoast focus keyphrases and meta descriptions when Yoast SEO is active.
- Work across Pages and Posts or from the compact current-page editor panel.
- Use Auto mode to scan the site, estimate Cloud credits, and run selected Technical, Page, and Advanced work.
- Use Blog Writer in On Demand, Expert Auto, or Full Auto mode to research uncovered topics, avoid likely keyphrase cannibalization, inspect competing articles, create sourced drafts, run configurable fact/editorial and natural-writing passes, generate featured images, and schedule posts. Its collapsible quality configuration includes help for every stage, an editable writing-style guide, and a live credits/USD estimate.
- Maintain up to six competitor sites in Login & Settings, or use the free one-time Catapult Cloud finder to create an editable starting list for focused Blog Writer competitor research.

Cloud mode connects the WordPress site to a Google-backed Catapult account. WordPress stores an encrypted Catapult site token for authenticated Cloud requests and Blog Writer background work. User OpenAI API keys are not sent to Catapult Cloud. Payment & Credits requires a connected Google account before balance controls are shown.

Before the plugin can connect to an external service or perform SEO work, a site administrator must accept the versioned in-plugin Terms and Conditions. The site stores the accepting user, UTC time, and terms version; a new version requires acceptance again.

Internal Links automatically builds and refreshes a compact catalog of published content. WordPress stores summaries and source hashes in private post metadata. Catapult Cloud receives the catalog for the authenticated request, selects a bounded candidate set, and does not persist the catalog.

Blog Writer augments and reuses that client-held catalog with bounded topic, entity, audience, intent, and keyphrase data. WordPress owns the project queue, review state, future post schedule, drafts, media, Yoast-compatible metadata, and BlogPosting JSON-LD. Catapult Cloud owns server prompts, web research, model calls, image generation, and credit settlement; it never calls back into the WordPress site.

== Security ==

- The admin screen and site-wide REST collections require manage_options; editor routes require edit_post for each item.
- Cornerstone saves honor protected-meta policies, server-approved text fields, and role-appropriate HTML restrictions.
- Saving content and private summary metadata requires edit_post; saving JSON-LD script tags also requires unfiltered_html.
- Production Catapult Cloud requests require HTTPS and use fixed feature instructions, authentication, bounded payloads, and server-side output validation.
- Schema saves accept only valid JSON-LD and escape HTML delimiters. Text edits reject added executable code and preserve existing embeds unchanged.
- Plugin REST operations and editor integrations remain unavailable until a site administrator accepts the current Terms and Conditions.

== External Services and Privacy ==

This plugin does not contact Catapult Cloud, OpenAI, Google, or Stripe until a site administrator accepts the in-plugin Terms and Conditions and a user chooses a feature that requires the applicable service.

= Catapult Cloud =

Catapult Cloud at https://api.launchcatapult.com provides account connection, server-managed AI jobs, public-web research, generated images, usage metering, credit balances, and Stripe Checkout creation. Depending on the feature requested, the plugin may send the connected account and site identifiers, site URL and name, selected or published page/post content and metadata, expert input, revision feedback, feature settings, and bounded catalog data. This data is used to authenticate the request, research and generate the requested output, validate it, meter usage, and maintain the account ledger.

Catapult Privacy Policy: https://launchcatapult.com/privacy-policy/

= OpenAI =

In Client API Key mode, WordPress sends the supplied API key, requested content, and instructions to https://api.openai.com/v1/responses when the user starts an AI feature. WordPress encrypts the key for the current user. Without the remember option, an encrypted session key expires after 12 hours; with that option, the encrypted key is stored in user metadata until cleared. The key is not sent to Catapult Cloud. In Catapult Cloud mode, Catapult Cloud may send the requested content and instructions to OpenAI as its AI processing provider. OpenAI's separate terms and privacy policy apply.

OpenAI Terms: https://openai.com/policies/terms-of-use/
OpenAI Privacy Policy: https://openai.com/policies/privacy-policy/

= Google Identity Services =

Google Identity Services provides optional sign-in for Catapult Cloud. Google supplies identity information such as the user's email address and display name after the user chooses to sign in. Google's separate terms and privacy policy apply.

Google Terms: https://policies.google.com/terms
Google Privacy Policy: https://policies.google.com/privacy

= Stripe =

Stripe hosts Checkout for optional prepaid Catapult Cloud credit purchases. Payment details are entered into Stripe's hosted interface and are not stored by the WordPress plugin. Stripe returns payment and checkout identifiers to Catapult Cloud so a successful purchase can be reconciled and credited. Stripe's separate terms and privacy policy apply.

Stripe Legal: https://stripe.com/legal
Stripe Privacy Policy: https://stripe.com/privacy

== Important Use Terms ==

Catapult SEO Operator can change WordPress page and post content, featured media, JSON-LD schema, internal links, taxonomy terms, private plugin metadata, and compatible SEO metadata fields. Bulk and automatic modes can affect multiple items; Full Auto can schedule posts that WordPress later publishes without another manual approval. Site owners are responsible for creating and verifying a restorable backup before use, testing on staging when appropriate, reviewing proposed output, and restoring or correcting unwanted changes.

AI output can be inaccurate or unsuitable. Search rankings, traffic, structured-data eligibility, legal compliance, accessibility, and other results are not guaranteed. To the maximum extent permitted by law, the plugin and related services are provided as-is, and Catapult Creative is not responsible for lost data, unwanted site changes, downtime, lost revenue, ranking changes, third-party failures, or indirect or consequential losses. Nothing excludes liability that cannot legally be excluded.

Catapult SEO Operator is independent software and is not affiliated with, endorsed by, sponsored by, or associated with Yoast BV or Yoast SEO. Its compatibility features only read or update supported WordPress metadata fields when Yoast SEO is installed.

The full current acknowledgment is displayed on the plugin's Terms admin page. The plugin code is licensed under GPLv2 or later; the operational acknowledgment does not reduce rights granted by the GPL.

== Source and Licenses ==

The package includes readable PHP, JavaScript, and CSS; no asset compilation is required. Plugin code is GPLv2 or later (LICENSE.txt). The compact Schema.org vocabulary is derived from https://github.com/schemaorg/schemaorg under Apache 2.0; its source, transformation notice, and license are included in assets/schema/.

== Installation ==

1. Upload the plugin ZIP through Plugins > Add New > Upload Plugin, or install it from the WordPress.org Plugin Directory when available.
2. Activate Catapult SEO Operator.
3. Open Catapult SEO Operator in the WordPress admin.
4. Review and accept the Terms and Conditions for the site.
5. Choose Client API Key mode or connect a Catapult Cloud account from Login & Settings.
6. Create and verify a restorable backup before approving any changes.

== Frequently Asked Questions ==

= Does the plugin change my website? =

Yes, but only after an authorized user initiates or approves work. Depending on the selected workflow, it can change content, JSON-LD, internal links, private plugin metadata, and compatible SEO metadata. Back up the site first and review changes carefully.

= Is this plugin affiliated with Yoast? =

No. Catapult Creative and Catapult SEO Operator are not affiliated with or endorsed by Yoast BV or Yoast SEO. The plugin provides independent compatibility with supported WordPress metadata fields.

= Where is my OpenAI API key stored? =

WordPress encrypts the key for your user using the site's salts. Session-only keys expire after 12 hours. Remembered keys remain encrypted in user metadata until you choose Clear key. Requests pass through this WordPress site to OpenAI; your key is not sent to Catapult Cloud.

= Is Catapult Cloud required? =

No. Users may supply their own OpenAI API key for supported client-side features. Catapult Cloud is required for connected-account credits and cloud-only features.

== Changelog ==

= 0.3.15 =

- Enforced server-owned Cornerstone text-field allowlists and metadata permissions on save.
- Blocked malformed, forged, duplicate, and mixed invalid update batches before any write.
- Applied WordPress HTML restrictions to authors without unfiltered_html.
