<?php if ( ! defined( 'ABSPATH' ) ) { exit; } ?>
<div class="cc-seo-operator cc-seo-operator-settings">
  <h1>Catapult SEO Operator Login & Settings</h1>
  <?php require CC_SEO_OPERATOR_PATH . 'includes/ai-settings-block.php'; ?>

  <div class="ccseo-login-grid">
    <div class="ccseo-login-panel ccseo-google-panel">
      <div class="ccseo-login-panel-head">
        <div>
          <h2>Catapult Cloud</h2>
          <p class="description">Use Catapult credits for server-side SEO jobs.</p>
        </div>
        <span class="ccseo-login-pill">Google account</span>
      </div>

      <div class="ccseo-status-loading-panel cjg-cloud-loading" role="status" aria-live="polite">
        <span class="ccseo-status-spinner" aria-hidden="true"></span>
        <span class="ccseo-status-loading-copy">
          <strong><?php echo esc_html__( 'Getting your status...', 'catapult-seo-operator' ); ?></strong>
          <span><?php echo esc_html__( 'Checking your Catapult Cloud connection.', 'catapult-seo-operator' ); ?></span>
        </span>
      </div>

      <div class="ccseo-google-signin cjg-cloud-disconnected" hidden>
        <button type="button" id="cjg-cloud-connect" class="button button-primary ccseo-google-button">
          <span class="ccseo-google-mark" aria-hidden="true">G</span>
          <span>Login with Google</span>
        </button>
      </div>

      <div class="ccseo-cloud-connected cjg-cloud-connected" hidden>
        <div class="ccseo-connected-label">Connected</div>
        <div id="cjg-cloud-account" class="cjg-cloud-account-summary"></div>
        <button type="button" id="cjg-cloud-disconnect" class="button">Log out</button>
      </div>

      <p class="description ccseo-production-api">Cloud API: <code>https://api.launchcatapult.com</code></p>
    </div>

    <div class="ccseo-login-panel ccseo-competitors-panel" id="ccseo-competitors">
      <div class="ccseo-login-panel-head">
        <div>
          <h2><?php echo esc_html__( 'Competitors', 'catapult-seo-operator' ); ?></h2>
          <p class="description"><?php echo esc_html__( 'Give Blog Writer the right benchmark for its competitor research.', 'catapult-seo-operator' ); ?></p>
        </div>
        <span class="ccseo-login-pill"><?php echo esc_html__( 'Up to 6 sites', 'catapult-seo-operator' ); ?></span>
      </div>

      <div class="ccseo-status-loading-panel ccseo-competitors-loading" id="ccseo-competitors-loading" role="status" aria-live="polite">
        <span class="ccseo-status-spinner" aria-hidden="true"></span>
        <span class="ccseo-status-loading-copy">
          <strong><?php echo esc_html__( 'Getting your status...', 'catapult-seo-operator' ); ?></strong>
          <span><?php echo esc_html__( 'Loading your competitor settings.', 'catapult-seo-operator' ); ?></span>
        </span>
      </div>

      <div class="ccseo-competitors-disconnected" id="ccseo-competitors-disconnected" hidden>
        <p><?php echo esc_html__( 'Log in to Catapult Cloud to use the free competitor finder and manage the sites used by Blog Writer.', 'catapult-seo-operator' ); ?></p>
      </div>

      <div class="ccseo-competitors-content" id="ccseo-competitors-content" hidden>
        <section class="ccseo-competitor-wizard" id="ccseo-competitor-wizard">
          <div>
            <h3><?php echo esc_html__( 'Find the competitors that matter', 'catapult-seo-operator' ); ?></h3>
            <p><?php echo esc_html__( 'Choosing real competitors gives Blog Writer a deliberate benchmark. During competitor research it can study what those sites cover, find useful gaps, and plan a clearer, more helpful article without copying their language.', 'catapult-seo-operator' ); ?></p>
            <p class="description"><?php echo esc_html__( 'The Catapult Cloud finder is free and can be completed once for this website. If it fails, you can retry.', 'catapult-seo-operator' ); ?></p>
          </div>
          <label for="ccseo-competitor-description">
            <strong><?php echo esc_html__( 'Describe your business and who you compete with', 'catapult-seo-operator' ); ?></strong>
            <textarea id="ccseo-competitor-description" rows="4" maxlength="2000" placeholder="<?php echo esc_attr__( 'Example: We are a commercial roofing contractor serving central Pennsylvania. We compete with established regional roofers that handle warehouses, schools, and industrial facilities.', 'catapult-seo-operator' ); ?>"></textarea>
          </label>
          <div class="ccseo-competitor-wizard-actions">
            <button type="button" class="button button-primary" id="ccseo-find-competitors"><?php echo esc_html__( 'Find my competitors', 'catapult-seo-operator' ); ?></button>
            <span id="ccseo-competitor-discovery-status" aria-live="polite"></span>
          </div>
        </section>

        <div class="ccseo-competitor-used" id="ccseo-competitor-used" hidden>
          <strong><?php echo esc_html__( 'Competitor finder complete.', 'catapult-seo-operator' ); ?></strong>
          <span><?php echo esc_html__( 'You can continue editing this list whenever your market changes.', 'catapult-seo-operator' ); ?></span>
        </div>

        <section class="ccseo-competitor-list-section">
          <div class="ccseo-competitor-list-head">
            <div>
              <h3><?php echo esc_html__( 'Selected competitors', 'catapult-seo-operator' ); ?></h3>
              <p class="description"><?php echo esc_html__( 'These sites are used only during the competitor-research stage of new Blog Writer projects.', 'catapult-seo-operator' ); ?></p>
            </div>
            <span id="ccseo-competitor-count">0 of 6</span>
          </div>
          <div id="ccseo-competitor-list" class="ccseo-competitor-list"></div>
          <div class="ccseo-competitor-list-actions">
            <button type="button" class="button" id="ccseo-add-competitor"><?php echo esc_html__( 'Add competitor', 'catapult-seo-operator' ); ?></button>
            <button type="button" class="button button-primary" id="ccseo-save-competitors"><?php echo esc_html__( 'Save competitors', 'catapult-seo-operator' ); ?></button>
            <span id="ccseo-competitor-save-status" aria-live="polite"></span>
          </div>
        </section>
      </div>
    </div>

  </div>
</div>
