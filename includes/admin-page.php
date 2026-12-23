<?php if ( ! defined( 'ABSPATH' ) ) { exit; } ?>
<?php
  $cc_seo_operator_yoast_active = ( defined( 'WPSEO_VERSION' ) || class_exists( 'WPSEO_Meta' ) || function_exists( 'YoastSEO' ) );
?>
<div class="cc-seo-operator">
  <h1>Catapult SEO Operator</h1>
  <?php require CC_SEO_OPERATOR_PATH . 'includes/ai-settings-block.php'; ?>

  <div class="ccseo-auto-card">
    <div>
      <div class="ccseo-auto-kicker"><?php echo esc_html__( 'Auto mode', 'catapult-seo-operator' ); ?></div>
      <h2><?php echo esc_html__( 'Not sure what the site needs?', 'catapult-seo-operator' ); ?></h2>
      <p><?php echo esc_html__( 'Scan your whole site, estimate credit cost, and prepare a safe one-click work plan.', 'catapult-seo-operator' ); ?></p>
    </div>
    <button type="button" id="cjg-auto-open" class="button button-primary button-hero"><?php echo esc_html__( 'Do it for me', 'catapult-seo-operator' ); ?></button>
  </div>

  <div class="cjg-feature-selector">
    <div class="ccseo-segmented cjg-feature-switch" role="group" aria-label="<?php echo esc_attr__( 'Feature', 'catapult-seo-operator' ); ?>">
      <button type="button" class="button cjg-feature-button is-active" data-feature="jsonld">
        <?php echo esc_html__( 'On-Page Markup', 'catapult-seo-operator' ); ?>
        <span><?php echo esc_html__( 'JSON-LD', 'catapult-seo-operator' ); ?></span>
      </button>
      <button type="button" class="button cjg-feature-button" data-feature="text-edits">
        <?php echo esc_html__( 'Page Edits', 'catapult-seo-operator' ); ?>
      </button>
      <button type="button" class="button cjg-feature-button" data-feature="internal-links">
        <?php echo esc_html__( 'Internal Links', 'catapult-seo-operator' ); ?>
      </button>
      <button type="button" class="button cjg-feature-button" data-feature="yoast" <?php disabled( ! $cc_seo_operator_yoast_active ); ?> title="<?php echo esc_attr( $cc_seo_operator_yoast_active ? __( 'Yoast metadata helpers', 'catapult-seo-operator' ) : __( 'Yoast SEO is not active.', 'catapult-seo-operator' ) ); ?>">
        <?php echo esc_html__( 'Metadata', 'catapult-seo-operator' ); ?>
        <span><?php echo esc_html__( 'Yoast', 'catapult-seo-operator' ); ?></span>
      </button>
    </div>
  </div>

  <div class="cjg-topbar">
    <div class="cjg-settings-panel cjg-feature-panel" data-feature-panel="jsonld" data-feature-section="prompts">
      <div class="cjg-panel-kicker"><?php echo esc_html__( 'Prompts / conditioning', 'catapult-seo-operator' ); ?></div>
      <div class="cjg-prompts">
        <details open>
          <summary><strong><?php echo esc_html__( 'System Prompt - Pages (non-blog)', 'catapult-seo-operator' ); ?></strong></summary>
          <textarea id="cjg-prompt-pages" rows="14"></textarea>
        </details>

        <details>
          <summary><strong><?php echo esc_html__( 'System Prompt - LocalBusiness (Pages, optional via Inc. LB)', 'catapult-seo-operator' ); ?></strong></summary>
          <textarea id="cjg-prompt-lb" rows="14"></textarea>
        </details>

        <details>
          <summary><strong><?php echo esc_html__( 'System Prompt - Posts (blog)', 'catapult-seo-operator' ); ?></strong></summary>
          <textarea id="cjg-prompt-posts" rows="16"></textarea>
        </details>
      </div>
    </div>

    <div class="cjg-settings-panel cjg-feature-panel" data-feature-panel="text-edits" data-feature-section="prompts" style="display:none;">
      <div class="cjg-panel-kicker"><?php echo esc_html__( 'Prompts / conditioning', 'catapult-seo-operator' ); ?></div>
      <div class="cjg-prompts">
        <details open>
          <summary><strong><?php echo esc_html__( 'Text Edit Guidance', 'catapult-seo-operator' ); ?></strong></summary>
          <textarea id="cjg-text-edit-guidance" rows="6"></textarea>
        </details>
      </div>
    </div>

    <div class="cjg-settings-panel cjg-feature-panel" data-feature-panel="internal-links" data-feature-section="prompts" style="display:none;">
      <div class="cjg-panel-kicker"><?php echo esc_html__( 'Prompts / conditioning', 'catapult-seo-operator' ); ?></div>
      <div class="cjg-prompts">
        <details open>
          <summary><strong><?php echo esc_html__( 'Internal Link Guidance', 'catapult-seo-operator' ); ?></strong></summary>
          <textarea id="cjg-internal-link-guidance" rows="5" placeholder="<?php echo esc_attr__( 'Optional guidance for anchor style, destination priorities, or links to avoid.', 'catapult-seo-operator' ); ?>"></textarea>
        </details>
      </div>
    </div>

    <?php if ( $cc_seo_operator_yoast_active ) : ?>
      <div class="cjg-settings-panel cjg-feature-panel" data-feature-panel="yoast" data-feature-section="prompts" style="display:none;">
        <div class="cjg-panel-kicker"><?php echo esc_html__( 'Prompts / conditioning', 'catapult-seo-operator' ); ?></div>
        <div class="cjg-prompts">
          <details open>
            <summary><strong><?php echo esc_html__( 'Yoast Prompt - Focus Keyphrases', 'catapult-seo-operator' ); ?></strong></summary>
            <textarea id="cjg-prompt-yoast-keyphrases" rows="12"></textarea>
          </details>

          <details>
            <summary><strong><?php echo esc_html__( 'Yoast Prompt - Meta Descriptions', 'catapult-seo-operator' ); ?></strong></summary>
            <textarea id="cjg-prompt-yoast-metadescs" rows="12"></textarea>
          </details>

          <details>
            <summary><strong><?php echo esc_html__( 'Yoast Prompt - Pick Best Meta Description', 'catapult-seo-operator' ); ?></strong></summary>
            <textarea id="cjg-prompt-yoast-pick-metadesc" rows="10"></textarea>
          </details>
        </div>
      </div>
    <?php endif; ?>

    <div class="cjg-settings-panel cjg-feature-settings" data-feature-panel="text-edits" data-feature-section="settings" style="display:none;">
      <div class="cjg-panel-kicker"><?php echo esc_html__( 'Feature settings', 'catapult-seo-operator' ); ?></div>
      <div class="cjg-approval-bar">
        <label class="cjg-approval-mode" for="cjg-for-approval">
          <input type="checkbox" id="cjg-for-approval" />
          <span><strong><?php echo esc_html__( 'For approval', 'catapult-seo-operator' ); ?></strong> <?php echo esc_html__( 'Stage accepted text edits for client sign-off instead of applying them live.', 'catapult-seo-operator' ); ?></span>
        </label>
        <div class="cjg-approval-actions">
          <button id="cjg-export-proposed-edits" class="button" disabled><?php echo esc_html__( 'Export Proposed Edits.html', 'catapult-seo-operator' ); ?></button>
          <label class="button" for="cjg-import-approved-changes"><?php echo esc_html__( 'Choose .changes file', 'catapult-seo-operator' ); ?></label>
          <input type="file" id="cjg-import-approved-changes" accept=".changes,application/json" />
          <span id="cjg-import-approved-name" class="cjg-approval-file"><?php echo esc_html__( 'No .changes file selected', 'catapult-seo-operator' ); ?></span>
          <button id="cjg-apply-approved-changes" class="button button-secondary" disabled><?php echo esc_html__( 'Load Approved Changes', 'catapult-seo-operator' ); ?></button>
          <button id="cjg-apply-cached-changes" class="button button-secondary" disabled><?php echo esc_html__( 'Apply Cached Changes', 'catapult-seo-operator' ); ?></button>
        </div>
        <div id="cjg-approval-status" class="cjg-status"></div>
      </div>
    </div>

    <div class="cjg-settings-panel cjg-feature-settings" data-feature-panel="internal-links" data-feature-section="settings" style="display:none;">
      <div class="cjg-panel-kicker"><?php echo esc_html__( 'Feature settings', 'catapult-seo-operator' ); ?></div>
      <div class="cjg-inline-field">
        <label for="cjg-internal-link-target"><strong><?php echo esc_html__( 'Target internal links per page', 'catapult-seo-operator' ); ?></strong></label>
        <input type="number" id="cjg-internal-link-target" min="1" step="1" value="3" />
        <p class="description"><?php echo esc_html__( 'Selected items already at or above this many body-copy internal links are skipped.', 'catapult-seo-operator' ); ?></p>
        <label class="cjg-inline-check" for="cjg-link-reject-path">
          <input type="checkbox" id="cjg-link-reject-path" checked />
          <span><strong><?php echo esc_html__( 'Link Reject Path', 'catapult-seo-operator' ); ?></strong> <?php echo esc_html__( 'Run a second pass that can reject weak internal-link suggestions before they reach review.', 'catapult-seo-operator' ); ?></span>
        </label>
      </div>
    </div>

    <?php if ( $cc_seo_operator_yoast_active ) : ?>
      <div class="cjg-settings-panel cjg-feature-settings" data-feature-panel="yoast" data-feature-section="settings" style="display:none;">
        <div class="cjg-panel-kicker"><?php echo esc_html__( 'Feature settings', 'catapult-seo-operator' ); ?></div>
        <div class="cjg-type-settings" data-content-type="page">
          <label class="cjg-inline-check">
            <input type="checkbox" class="cjg-yoast-published-only" data-type="page" checked />
            <span><?php echo esc_html__( 'Published only', 'catapult-seo-operator' ); ?></span>
          </label>
          <label class="cjg-inline-field cjg-compact-field">
            <span><strong><?php echo esc_html__( 'Keyphrases/page', 'catapult-seo-operator' ); ?></strong></span>
            <input type="number" class="cjg-yoast-keyphrase-count" data-type="page" min="4" max="20" step="4" value="4" />
          </label>
          <label class="cjg-inline-check">
            <input type="checkbox" class="cjg-yoast-auto-pick-desc" data-type="page" />
            <span><?php echo esc_html__( 'Auto pick best desc', 'catapult-seo-operator' ); ?></span>
          </label>
        </div>
        <div class="cjg-type-settings" data-content-type="post" style="display:none;">
          <label class="cjg-inline-check">
            <input type="checkbox" class="cjg-yoast-published-only" data-type="post" checked />
            <span><?php echo esc_html__( 'Published only', 'catapult-seo-operator' ); ?></span>
          </label>
          <label class="cjg-inline-field cjg-compact-field">
            <span><strong><?php echo esc_html__( 'Keyphrases/page', 'catapult-seo-operator' ); ?></strong></span>
            <input type="number" class="cjg-yoast-keyphrase-count" data-type="post" min="4" max="20" step="4" value="4" />
          </label>
          <label class="cjg-inline-check">
            <input type="checkbox" class="cjg-yoast-auto-pick-desc" data-type="post" />
            <span><?php echo esc_html__( 'Auto pick best desc', 'catapult-seo-operator' ); ?></span>
          </label>
        </div>
      </div>
    <?php endif; ?>
  </div>

  <div class="notice notice-warning cjg-unfiltered" style="display:none;">
    <p><?php echo esc_html__( 'Heads up: Your role cannot save <script> tags in post content. WordPress will strip them. Use an account with unfiltered_html or run on staging.', 'catapult-seo-operator' ); ?></p>
  </div>

  <div class="cjg-macro-area">
    <div class="cjg-controls cjg-feature-controls" data-feature-controls="jsonld" data-content-type="page">
      <button class="button button-secondary cjg-refresh" data-type="page"><?php echo esc_html__( 'Refresh', 'catapult-seo-operator' ); ?></button>
      <button class="button cjg-fix-all" data-type="page"><?php echo esc_html__( 'Fix all', 'catapult-seo-operator' ); ?></button>
      <button class="button button-primary cjg-get-all" data-type="page"><?php echo esc_html__( 'Get all (batch)', 'catapult-seo-operator' ); ?></button>
      <span class="cjg-batch-status" data-type="page" aria-live="polite"></span>
    </div>
    <div class="cjg-controls cjg-feature-controls" data-feature-controls="jsonld" data-content-type="post" style="display:none;">
      <button class="button button-secondary cjg-refresh" data-type="post"><?php echo esc_html__( 'Refresh', 'catapult-seo-operator' ); ?></button>
      <button class="button cjg-fix-all" data-type="post"><?php echo esc_html__( 'Fix all', 'catapult-seo-operator' ); ?></button>
      <button class="button button-primary cjg-get-all" data-type="post"><?php echo esc_html__( 'Get all (batch)', 'catapult-seo-operator' ); ?></button>
      <span class="cjg-batch-status" data-type="post" aria-live="polite"></span>
    </div>

    <div class="cjg-controls cjg-feature-controls" data-feature-controls="text-edits" data-content-type="page" style="display:none;">
      <button class="button button-secondary cjg-refresh" data-type="page"><?php echo esc_html__( 'Refresh', 'catapult-seo-operator' ); ?></button>
      <button class="button cjg-toggle-edit-all" data-type="page"><?php echo esc_html__( 'Toggle selection', 'catapult-seo-operator' ); ?></button>
      <button class="button button-primary cjg-edit-all" data-type="page"><?php echo esc_html__( 'Edit all', 'catapult-seo-operator' ); ?></button>
      <span class="cjg-batch-status" data-type="page" aria-live="polite"></span>
    </div>
    <div class="cjg-controls cjg-feature-controls" data-feature-controls="text-edits" data-content-type="post" style="display:none;">
      <button class="button button-secondary cjg-refresh" data-type="post"><?php echo esc_html__( 'Refresh', 'catapult-seo-operator' ); ?></button>
      <button class="button cjg-toggle-edit-all" data-type="post"><?php echo esc_html__( 'Toggle selection', 'catapult-seo-operator' ); ?></button>
      <button class="button button-primary cjg-edit-all" data-type="post"><?php echo esc_html__( 'Edit all', 'catapult-seo-operator' ); ?></button>
      <span class="cjg-batch-status" data-type="post" aria-live="polite"></span>
    </div>

    <div class="cjg-controls cjg-feature-controls" data-feature-controls="internal-links" data-content-type="page" style="display:none;">
      <button class="button button-secondary cjg-refresh" data-type="page"><?php echo esc_html__( 'Refresh', 'catapult-seo-operator' ); ?></button>
      <button class="button cjg-toggle-edit-all" data-type="page"><?php echo esc_html__( 'Toggle selection', 'catapult-seo-operator' ); ?></button>
      <button class="button button-primary cjg-generate-internal-links" data-type="page"><?php echo esc_html__( 'Generate Internal Links', 'catapult-seo-operator' ); ?></button>
      <span class="cjg-batch-status" data-type="page" aria-live="polite"></span>
    </div>
    <div class="cjg-controls cjg-feature-controls" data-feature-controls="internal-links" data-content-type="post" style="display:none;">
      <button class="button button-secondary cjg-refresh" data-type="post"><?php echo esc_html__( 'Refresh', 'catapult-seo-operator' ); ?></button>
      <button class="button cjg-toggle-edit-all" data-type="post"><?php echo esc_html__( 'Toggle selection', 'catapult-seo-operator' ); ?></button>
      <button class="button button-primary cjg-generate-internal-links" data-type="post"><?php echo esc_html__( 'Generate Internal Links', 'catapult-seo-operator' ); ?></button>
      <span class="cjg-batch-status" data-type="post" aria-live="polite"></span>
    </div>

    <?php if ( $cc_seo_operator_yoast_active ) : ?>
      <div class="cjg-controls cjg-feature-controls" data-feature-controls="yoast" data-content-type="page" style="display:none;">
        <button class="button button-secondary cjg-yoast-refresh" data-type="page"><?php echo esc_html__( 'Refresh', 'catapult-seo-operator' ); ?></button>
        <button class="button button-primary cjg-yoast-get-all" data-type="page"><?php echo esc_html__( 'Get all (batch)', 'catapult-seo-operator' ); ?></button>
        <button class="button button-primary cjg-yoast-commit-all" data-type="page"><?php echo esc_html__( 'Commit all', 'catapult-seo-operator' ); ?></button>
        <span class="cjg-yoast-batch-status" data-type="page" aria-live="polite"></span>
      </div>
      <div class="cjg-controls cjg-feature-controls" data-feature-controls="yoast" data-content-type="post" style="display:none;">
        <button class="button button-secondary cjg-yoast-refresh" data-type="post"><?php echo esc_html__( 'Refresh', 'catapult-seo-operator' ); ?></button>
        <button class="button button-primary cjg-yoast-get-all" data-type="post"><?php echo esc_html__( 'Get all (batch)', 'catapult-seo-operator' ); ?></button>
        <button class="button button-primary cjg-yoast-commit-all" data-type="post"><?php echo esc_html__( 'Commit all', 'catapult-seo-operator' ); ?></button>
        <span class="cjg-yoast-batch-status" data-type="post" aria-live="polite"></span>
      </div>
    <?php endif; ?>
  </div>

  <div class="cjg-tabs">
    <button type="button" class="nav-tab nav-tab-active" data-content-type="page"><?php echo esc_html__( 'Pages', 'catapult-seo-operator' ); ?></button>
    <button type="button" class="nav-tab" data-content-type="post"><?php echo esc_html__( 'Blog Posts', 'catapult-seo-operator' ); ?></button>
  </div>

  <div id="cjg-tab-pages" class="cjg-tab cjg-tab-active" data-type="page">
    <div class="cjg-table-wrap">
      <table class="widefat fixed striped cjg-table" id="cjg-table-pages">
        <thead>
          <tr>
            <th>Title</th>
            <th>Status</th>
            <th>Modified</th>
            <th class="cjg-col-localbusiness">Inc. LB</th>
            <th class="cjg-col-jsonld-ignore">Ignore</th>
            <th class="cjg-col-select">Select</th>
            <th class="cjg-col-jsonld-actions">Actions</th>
            <th>State</th>
          </tr>
        </thead>
        <tbody></tbody>
      </table>
    </div>
  </div>

  <div id="cjg-tab-posts" class="cjg-tab" data-type="post">
    <div class="cjg-table-wrap">
      <table class="widefat fixed striped cjg-table" id="cjg-table-posts">
        <thead>
          <tr>
            <th>Title</th>
            <th>Status</th>
            <th>Modified</th>
            <th class="cjg-col-jsonld-ignore">Ignore</th>
            <th class="cjg-col-select">Select</th>
            <th class="cjg-col-jsonld-actions">Actions</th>
            <th>State</th>
          </tr>
        </thead>
        <tbody></tbody>
      </table>
    </div>
  </div>

  <?php if ( $cc_seo_operator_yoast_active ) : ?>
    <div id="cjg-tab-yoast-pages" class="cjg-tab" data-type="page">
      <div class="cjg-table-wrap">
        <table class="widefat fixed striped cjg-yoast-table" id="cjg-yoast-table-pages">
          <thead>
            <tr>
              <th style="width:90px;">Regen</th>
              <th>Title</th>
              <th style="width:260px;">Focus keyphrase</th>
              <th style="width:260px;">SEO title</th>
              <th style="width:320px;">Meta description</th>
              <th style="width:120px;">Commit</th>
              <th style="width:160px;">State</th>
            </tr>
          </thead>
          <tbody></tbody>
        </table>
      </div>
    </div>

    <div id="cjg-tab-yoast-posts" class="cjg-tab" data-type="post">
      <div class="cjg-table-wrap">
        <table class="widefat fixed striped cjg-yoast-table" id="cjg-yoast-table-posts">
          <thead>
            <tr>
              <th style="width:90px;">Regen</th>
              <th>Title</th>
              <th style="width:260px;">Focus keyphrase</th>
              <th style="width:260px;">SEO title</th>
              <th style="width:320px;">Meta description</th>
              <th style="width:120px;">Commit</th>
              <th style="width:160px;">State</th>
            </tr>
          </thead>
          <tbody></tbody>
        </table>
      </div>
    </div>
  <?php endif; ?>
</div>

<!-- JSON editor modal -->
<div id="cjg-auto-modal" class="cjg-modal" style="display:none;">
  <div class="cjg-modal-content ccseo-auto-modal-content" role="dialog" aria-modal="true" aria-labelledby="cjg-auto-title">
    <button type="button" class="cjg-modal-close cjg-auto-close" aria-label="<?php echo esc_attr__( 'Close', 'catapult-seo-operator' ); ?>">&times;</button>
    <h2 id="cjg-auto-title"><?php echo esc_html__( 'Auto mode site plan', 'catapult-seo-operator' ); ?></h2>
    <p id="cjg-auto-intro"><?php echo esc_html__( 'Scanning published pages and posts. Nothing will run until you click Go.', 'catapult-seo-operator' ); ?></p>
    <fieldset class="ccseo-auto-scopes">
      <legend><?php echo esc_html__( 'Choose what Auto mode should handle', 'catapult-seo-operator' ); ?></legend>
      <label>
        <input type="checkbox" id="cjg-auto-technical" checked />
        <span><strong><?php echo esc_html__( 'Technical', 'catapult-seo-operator' ); ?></strong> <?php echo esc_html__( 'Behind-the-scenes structured data and technical search enhancements.', 'catapult-seo-operator' ); ?></span>
      </label>
      <label>
        <input type="checkbox" id="cjg-auto-page" checked />
        <span><strong><?php echo esc_html__( 'Page', 'catapult-seo-operator' ); ?></strong> <?php echo esc_html__( 'Visible page improvements and search-result metadata.', 'catapult-seo-operator' ); ?></span>
      </label>
      <label>
        <input type="checkbox" id="cjg-auto-advanced" checked />
        <span><strong><?php echo esc_html__( 'Advanced', 'catapult-seo-operator' ); ?></strong> <?php echo esc_html__( 'Internal-link cataloging, generation, and quality review. Requires Catapult Cloud.', 'catapult-seo-operator' ); ?></span>
      </label>
    </fieldset>
    <fieldset class="ccseo-auto-reasoning">
      <legend><?php echo esc_html__( 'AI Quality', 'catapult-seo-operator' ); ?></legend>
      <div class="ccseo-segmented ccseo-auto-reasoning-switch" role="radiogroup" aria-label="<?php echo esc_attr__( 'Auto mode AI quality', 'catapult-seo-operator' ); ?>">
        <label><input type="radio" name="cjg-auto-reasoning" value="standard" checked /><span><?php echo esc_html__( 'Minimal', 'catapult-seo-operator' ); ?></span></label>
        <label><input type="radio" name="cjg-auto-reasoning" value="high" /><span><?php echo esc_html__( 'Standard', 'catapult-seo-operator' ); ?></span></label>
        <label><input type="radio" name="cjg-auto-reasoning" value="advanced" /><span><?php echo esc_html__( 'Max', 'catapult-seo-operator' ); ?></span></label>
      </div>
      <p class="description"><?php echo esc_html__( 'Choose the balance of quality, speed, and cost. Your estimate updates before anything runs.', 'catapult-seo-operator' ); ?></p>
    </fieldset>
    <div id="cjg-auto-plan"></div>
    <div id="cjg-auto-blockers" class="ccseo-auto-blockers" aria-live="polite" style="display:none;"></div>
    <div id="cjg-auto-progress" class="ccseo-auto-progress" style="display:none;">
      <div class="ccseo-auto-progress-track"><span></span></div>
      <div id="cjg-auto-progress-label" aria-live="polite"></div>
    </div>
    <div id="cjg-auto-status" class="cjg-status" aria-live="polite"></div>
    <div class="cjg-modal-actions">
      <button type="button" class="button cjg-auto-close"><?php echo esc_html__( 'Cancel', 'catapult-seo-operator' ); ?></button>
      <button type="button" id="cjg-auto-go" class="button button-primary" disabled><?php echo esc_html__( 'Go', 'catapult-seo-operator' ); ?></button>
    </div>
  </div>
</div>

<!-- JSON editor modal -->
<div id="cjg-modal" class="cjg-modal" style="display:none;">
  <div class="cjg-modal-content">
    <button class="cjg-modal-close" aria-label="Close">&times;</button>
    <h2>View / Edit JSON-LD</h2>
    <textarea id="cjg-modal-json" rows="20" spellcheck="false"></textarea>
    <div class="cjg-modal-actions">
      <button id="cjg-modal-validate" class="button">Validate &amp; clean</button>
      <button id="cjg-modal-save" class="button button-primary">Save</button>
    </div>
    <div id="cjg-modal-status" class="cjg-status"></div>
  </div>
</div>

<!-- Text edit review modal -->
<div id="cjg-text-edit-modal" class="cjg-modal" style="display:none;">
  <div class="cjg-modal-content cjg-text-modal-content">
    <div class="cjg-text-modal-head">
      <div>
        <h2 id="cjg-text-modal-title">Review Text Edit</h2>
        <div id="cjg-text-modal-meta" class="cjg-text-modal-meta"></div>
      </div>
      <div class="cjg-text-modal-view-toggle">
        <button type="button" class="button button-small cjg-text-view-toggle is-active" data-view="rendered">Rendered preview</button>
        <button type="button" class="button button-small cjg-text-view-toggle" data-view="raw">Raw code</button>
      </div>
    </div>

    <div class="cjg-text-modal-summary">
      <strong>Summary:</strong>
      <span id="cjg-text-modal-summary"></span>
    </div>

    <div class="cjg-text-preview-grid">
      <div class="cjg-text-preview-panel">
        <h3>Current</h3>
        <div id="cjg-text-preview-original" class="cjg-text-preview"></div>
        <pre id="cjg-text-code-original" class="cjg-text-code" style="display:none;"></pre>
      </div>
      <div class="cjg-text-preview-panel">
        <h3>Suggested</h3>
        <div id="cjg-text-preview-updated" class="cjg-text-preview"></div>
        <pre id="cjg-text-code-updated" class="cjg-text-code" style="display:none;"></pre>
      </div>
    </div>

    <div id="cjg-text-diff-list" class="cjg-text-diff-list"></div>

    <div class="cjg-text-modal-footer">
      <label for="cjg-text-revise-guidance"><strong>Optional revise guidance</strong></label>
      <textarea id="cjg-text-revise-guidance" rows="3" placeholder="Add per-page guidance before rerunning this suggestion"></textarea>
      <div class="cjg-text-modal-actions">
        <button id="cjg-text-reject" class="button">Reject</button>
        <button id="cjg-text-revise" class="button">Reject &amp; revise</button>
        <button id="cjg-text-accept" class="button button-primary">Accept</button>
      </div>
      <div id="cjg-text-modal-status" class="cjg-status"></div>
    </div>
  </div>
</div>
