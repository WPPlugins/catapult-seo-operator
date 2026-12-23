=== Catapult SEO Operator ===
Contributors: catapultcreative
Tags: seo, blog, content marketing, internal links, artificial intelligence
Requires at least: 6.0
Tested up to: 7.2
Stable tag: 0.3.16
Requires PHP: 8.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Catapult handles your SEO for you and directly keeps track of your competitors to create blog posts built to compete in search.

== Description ==

Catapult handles your SEO for you and directly keeps track of your competitors to create blog posts built to compete in search.

Choose the competitors you want to outperform. Catapult researches their content alongside your own site, finds topics worth covering, and turns them into posts with sources, images, internal links, and search metadata.

= What Catapult does for you =

- Handles on-page SEO, including page improvements, internal links, meta descriptions, and structured data that helps search engines understand your site.
- Keeps tabs on competitor content to find gaps and strengthen your next blog post.
- Researches, writes, and schedules posts in your brand's voice, with your expertise included when you want it.
- Keeps new topics distinct from content you've already published.
- Works with Yoast SEO when installed.

Write a single post, review drafts before they go live, or let Full Auto keep your publishing schedule moving. You choose how much to hand over.

Blog Writer, competitor research, and other Cloud features require a Catapult Cloud account and prepaid credits. Cost estimates appear before work begins. You can also use your own OpenAI API key for supported on-page SEO features.

== External Services and Privacy ==

External services are used only after a site administrator accepts the in-plugin Terms and Conditions and a user enables or starts the relevant feature. Automatic modes continue the work the user has enabled.

= Catapult Cloud =

Catapult Cloud (https://api.launchcatapult.com) runs Cloud SEO and blog features, web research, image generation, and billing. When those features run, it receives account and site identifiers, your site URL and name, relevant content and metadata, competitor URLs, writing preferences, expert input, and revision requests. It uses this data to deliver the requested work and manage credits. WordPress stores an encrypted connection token. Your own OpenAI API key is never sent to Catapult Cloud.

Catapult Privacy Policy: https://launchcatapult.com/privacy-policy/

= OpenAI =

When you use your own API key, WordPress sends it with the requested content and instructions to https://api.openai.com/v1/responses. WordPress encrypts the key for your user; session keys expire after 12 hours, and remembered keys remain until cleared. Catapult Cloud also uses OpenAI to process content and instructions for enabled Cloud features.

OpenAI Terms: https://openai.com/policies/terms-of-use/
OpenAI Privacy Policy: https://openai.com/policies/privacy-policy/

= Google Identity Services =

Google provides Catapult Cloud sign-in. When you choose to sign in, it supplies your email address and display name to connect your account.

Google Terms: https://policies.google.com/terms
Google Privacy Policy: https://policies.google.com/privacy

= Stripe =

Stripe handles optional credit purchases through its hosted Checkout. You enter payment details directly with Stripe; the plugin does not store them. Stripe returns payment and checkout identifiers to Catapult Cloud to credit your account.

Stripe Legal: https://stripe.com/legal
Stripe Privacy Policy: https://stripe.com/privacy

== Important Use Terms ==

Catapult can update content, images, links, structured data, and SEO settings. Full Auto can schedule posts without another approval. Keep a restorable backup and review your automation settings. AI output needs judgment, and search rankings or traffic are not guaranteed. The full acknowledgment appears on the plugin's Terms page and does not limit your GPL rights.

Catapult SEO Operator is an independent product and is not affiliated with or endorsed by Yoast.

== Source and Licenses ==

The package includes readable PHP, JavaScript, and CSS; no asset compilation is required. Plugin code is GPLv2 or later (LICENSE.txt). The compact Schema.org vocabulary is derived from https://github.com/schemaorg/schemaorg under Apache 2.0; its source, transformation notice, and license are included in assets/schema/.

== Installation ==

1. Install and activate Catapult SEO Operator from Plugins > Add New.
2. Open Catapult SEO Operator and accept the site Terms and Conditions.
3. Connect Catapult Cloud in Login & Settings, or add your own OpenAI API key for supported SEO features.
4. Add your competitors and choose your SEO tasks or blog publishing schedule.

== Frequently Asked Questions ==

= Can I approve posts before they publish? =

Yes. Review posts yourself, contribute your expertise in Expert Auto, or choose Full Auto to publish on a schedule without approving each post.

= How does competitor tracking work? =

Choose up to six competitor sites, or use the free one-time finder to get started. Blog Writer researches their content as it prepares your posts, helping identify missing topics and ways to make your coverage more useful.

= What does it cost? =

Catapult Cloud features use prepaid credits, with estimates shown in the plugin. If you use your own OpenAI key for supported SEO features, OpenAI bills that usage separately.

== Changelog ==

= 0.3.16 =

- Rewrote the directory description around automatic SEO, competitor research, and blog publishing.
