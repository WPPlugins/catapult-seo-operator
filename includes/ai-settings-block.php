<?php
if ( ! defined( 'ABSPATH' ) ) { exit; }
$ccseo_initial_ai_mode = function_exists( 'cc_seo_operator_initial_ai_mode' ) ? cc_seo_operator_initial_ai_mode() : 'local';
$ccseo_initial_ai_cloud = 'cloud' === $ccseo_initial_ai_mode;
?>
<div class="ccseo-ai-settings<?php echo $ccseo_initial_ai_cloud ? ' is-cloud-mode' : ''; ?>" data-initial-mode="<?php echo esc_attr( $ccseo_initial_ai_mode ); ?>" aria-label="<?php echo esc_attr__( 'AI settings', 'catapult-seo-operator' ); ?>">
  <div class="ccseo-ai-setting-row">
    <div class="ccseo-ai-setting-label">
      <strong><?php echo esc_html__( 'Key Type', 'catapult-seo-operator' ); ?></strong>
      <span class="ccseo-help" tabindex="0" aria-label="<?php echo esc_attr__( 'Choose whether AI calls use your own securely stored OpenAI key or Catapult credits through the connected cloud account.', 'catapult-seo-operator' ); ?>">?</span>
    </div>
    <div class="cjg-cloud-switch ccseo-segmented" role="group" aria-label="<?php echo esc_attr__( 'AI source', 'catapult-seo-operator' ); ?>">
      <button type="button" class="button cjg-mode-button<?php echo $ccseo_initial_ai_cloud ? '' : ' is-active'; ?>" data-mode="local"><?php echo esc_html__( 'Client API Key', 'catapult-seo-operator' ); ?></button>
      <button type="button" class="button cjg-mode-button<?php echo $ccseo_initial_ai_cloud ? ' is-active' : ''; ?>" data-mode="cloud"><?php echo esc_html__( 'Catapult Cloud', 'catapult-seo-operator' ); ?></button>
    </div>
  </div>

  <div class="ccseo-api-key-row cjg-field">
    <label for="cjg-api-key"><strong><?php echo esc_html__( 'OpenAI API Key', 'catapult-seo-operator' ); ?></strong></label>
    <div class="ccseo-api-key-controls">
      <input type="password" id="cjg-api-key" placeholder="sk-..." autocomplete="off" />
      <button id="cjg-use-key" class="button button-primary"><?php echo esc_html__( 'Use key', 'catapult-seo-operator' ); ?></button>
      <button id="cjg-clear-key" class="button"><?php echo esc_html__( 'Clear key', 'catapult-seo-operator' ); ?></button>
    </div>
    <label class="cjg-inline-check" for="cjg-remember-key">
      <input type="checkbox" id="cjg-remember-key" />
      <span><?php echo esc_html__( 'Remember for future sessions', 'catapult-seo-operator' ); ?></span>
    </label>
    <span class="cjg-key-status" aria-live="polite"></span>
    <p class="description"><?php echo esc_html__( 'Client API keys are encrypted for your WordPress user and sent only to OpenAI through this site. They are not sent to Catapult Cloud.', 'catapult-seo-operator' ); ?></p>
  </div>

  <div class="ccseo-ai-setting-row">
    <div class="ccseo-ai-setting-label">
      <strong><?php echo esc_html__( 'Effort', 'catapult-seo-operator' ); ?></strong>
      <span class="ccseo-help" tabindex="0" aria-label="<?php echo esc_attr__( 'Higher effort can improve quality and reasoning on harder pages, but may cost more credits and take longer.', 'catapult-seo-operator' ); ?>">?</span>
    </div>
    <div class="ccseo-segmented ccseo-effort-switch" role="group" aria-label="<?php echo esc_attr__( 'AI effort', 'catapult-seo-operator' ); ?>">
      <button type="button" class="button cjg-effort-button" data-effort="minimal"><?php echo esc_html__( 'Minimal', 'catapult-seo-operator' ); ?></button>
      <button type="button" class="button cjg-effort-button is-active" data-effort="standard"><?php echo esc_html__( 'Standard', 'catapult-seo-operator' ); ?></button>
      <button type="button" class="button cjg-effort-button" data-effort="max"><?php echo esc_html__( 'Max', 'catapult-seo-operator' ); ?></button>
    </div>
  </div>
  <div id="cjg-cloud-status" class="cjg-status" aria-live="polite"></div>
</div>
