<?php if ( ! defined( 'ABSPATH' ) ) { exit; } ?>
<div class="cc-seo-operator cc-seo-operator-credits">
  <h1>Catapult SEO Operator Payment & Credits</h1>

  <div class="ccseo-login-panel ccseo-credit-panel">
    <div class="ccseo-login-panel-head">
      <div>
        <h2>Payment & Credits</h2>
        <p class="description">Review your connected Catapult Cloud account and credit balance.</p>
      </div>
    </div>

    <div class="ccseo-status-loading-panel cjg-cloud-loading" role="status" aria-live="polite">
      <span class="ccseo-status-spinner" aria-hidden="true"></span>
      <span class="ccseo-status-loading-copy">
        <strong><?php echo esc_html__( 'Getting your status...', 'catapult-seo-operator' ); ?></strong>
        <span><?php echo esc_html__( 'Checking your Catapult Cloud account and balance.', 'catapult-seo-operator' ); ?></span>
      </span>
    </div>

    <div class="ccseo-credit-login-required cjg-cloud-disconnected" hidden>
      <h3>Sign in to view credits</h3>
      <p class="description">Connect a Google account before viewing payment or credit balance details.</p>
      <button type="button" id="cjg-cloud-connect" class="button button-primary ccseo-google-button">
        <span class="ccseo-google-mark" aria-hidden="true">G</span>
        <span>Login with Google</span>
      </button>
    </div>

    <div class="cjg-cloud-connected ccseo-credit-connected" hidden>
      <div class="cjg-cloud-account cjg-credit-actions">
        <button type="button" id="cjg-cloud-refresh" class="button button-primary">Refresh balance</button>
        <span id="cjg-cloud-account" class="cjg-cloud-account-summary"></span>
      </div>
      <div id="cjg-credit-packages" class="ccseo-credit-packages" aria-live="polite"></div>
    </div>
    <div id="cjg-cloud-status" class="cjg-status" aria-live="polite"></div>
  </div>
</div>
