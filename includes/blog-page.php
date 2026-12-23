<?php
if ( ! defined( 'ABSPATH' ) ) { exit; }
$ccseo_blog_pipeline_features = [
  'source_research' => [
    'label'       => __( 'Authoritative source research', 'catapult-seo-operator' ),
    'description' => __( 'Researches reliable primary and authoritative sources before the draft is written.', 'catapult-seo-operator' ),
  ],
  'competitor_research' => [
    'label'       => __( 'Competitor comparison', 'catapult-seo-operator' ),
    'description' => __( 'Compares competing coverage to find gaps and concrete ways to make your article more useful.', 'catapult-seo-operator' ),
  ],
  'expert_questions' => [
    'label'       => __( 'Expert questions', 'catapult-seo-operator' ),
    'description' => __( 'In applicable modes, pauses to ask only the questions that require your firsthand experience.', 'catapult-seo-operator' ),
  ],
  'editorial_review' => [
    'label'       => __( 'Fact and editorial review', 'catapult-seo-operator' ),
    'description' => __( 'Checks facts, citations, structure, search intent, and brand fit before the article is finished.', 'catapult-seo-operator' ),
  ],
  'anti_ai_pass' => [
    'label'       => __( 'Natural writing pass', 'catapult-seo-operator' ),
    'description' => __( 'Removes canned or robotic phrasing while preserving the article\'s facts, citations, and meaning.', 'catapult-seo-operator' ),
  ],
  'featured_images' => [
    'label'       => __( 'Generated featured images', 'catapult-seo-operator' ),
    'description' => __( 'Creates featured-image options for On Demand posts and one automatic choice in auto modes.', 'catapult-seo-operator' ),
  ],
  'seo_finishing' => [
    'label'       => __( 'Yoast and JSON-LD finishing', 'catapult-seo-operator' ),
    'description' => __( 'Adds compatible Yoast metadata and BlogPosting structured data when WordPress applies the post.', 'catapult-seo-operator' ),
  ],
];
?>
<div class="wrap cc-seo-operator ccseo-blog-operator">
  <h1><?php echo esc_html__( 'Catapult Blog Writer', 'catapult-seo-operator' ); ?></h1>

  <section class="ccseo-auto-card" id="ccseo-blog-setup-prompt">
    <div>
      <div class="ccseo-auto-kicker"><?php echo esc_html__( 'Auto mode', 'catapult-seo-operator' ); ?></div>
      <h2><?php echo esc_html__( 'Want a consistent blog without the busywork?', 'catapult-seo-operator' ); ?></h2>
      <p><?php echo esc_html__( 'Choose how much Blog Writer should handle. Sensible defaults make setup a one-click decision.', 'catapult-seo-operator' ); ?></p>
    </div>
    <button type="button" class="button button-primary button-hero" id="ccseo-blog-open-setup-primary"><?php echo esc_html__( 'Set this up for me', 'catapult-seo-operator' ); ?></button>
  </section>

  <section class="ccseo-blog-mode-bar" id="ccseo-blog-mode-bar" aria-live="polite" hidden>
    <span class="ccseo-blog-mode-dot" aria-hidden="true"></span>
    <div class="ccseo-blog-mode-copy">
      <strong id="ccseo-blog-mode-title"><?php echo esc_html__( 'Choose how Blog Writer should work', 'catapult-seo-operator' ); ?></strong>
      <span id="ccseo-blog-mode-status"><?php echo esc_html__( 'Select an automation mode to get started.', 'catapult-seo-operator' ); ?></span>
    </div>
    <button type="button" class="button" id="ccseo-blog-open-setup"><?php echo esc_html__( 'Change setup', 'catapult-seo-operator' ); ?></button>
  </section>

  <div id="ccseo-blog-notices" aria-live="assertive"></div>
  <div id="ccseo-blog-credit-status" class="ccseo-blog-credit-status" aria-live="polite">
    <div class="ccseo-status-loading" role="status">
      <span class="ccseo-status-spinner" aria-hidden="true"></span>
      <span class="ccseo-status-loading-copy"><strong><?php echo esc_html__( 'Getting your status...', 'catapult-seo-operator' ); ?></strong><span><?php echo esc_html__( 'Checking your Catapult Cloud account and balance.', 'catapult-seo-operator' ); ?></span></span>
    </div>
  </div>

  <details class="ccseo-blog-settings-disclosure" id="ccseo-blog-settings">
    <summary>
      <span><?php echo esc_html__( 'Blog settings', 'catapult-seo-operator' ); ?></span>
      <span class="ccseo-blog-save-state" id="ccseo-blog-save-state" aria-live="polite"><?php echo esc_html__( 'Saved automatically', 'catapult-seo-operator' ); ?></span>
    </summary>
    <div class="ccseo-blog-settings-body">
      <div class="ccseo-blog-settings-grid">
        <label>
          <span><?php echo esc_html__( 'Days between posts', 'catapult-seo-operator' ); ?></span>
          <input type="number" id="ccseo-blog-cadence" min="7" max="60" value="14" data-blog-setting>
        </label>
        <label>
          <span><?php echo esc_html__( 'Work ahead', 'catapult-seo-operator' ); ?></span>
          <select id="ccseo-blog-horizon" data-blog-setting>
            <option value="14"><?php echo esc_html__( '2 weeks', 'catapult-seo-operator' ); ?></option>
            <option value="30" selected><?php echo esc_html__( '1 month', 'catapult-seo-operator' ); ?></option>
            <option value="45"><?php echo esc_html__( '6 weeks', 'catapult-seo-operator' ); ?></option>
            <option value="60"><?php echo esc_html__( '2 months', 'catapult-seo-operator' ); ?></option>
          </select>
        </label>
        <label>
          <span><?php echo esc_html__( 'Days to review', 'catapult-seo-operator' ); ?></span>
          <input type="number" id="ccseo-blog-review-days" min="1" max="30" value="7" data-blog-setting>
        </label>
        <label>
          <span><?php echo esc_html__( 'Publication time', 'catapult-seo-operator' ); ?></span>
          <input type="time" id="ccseo-blog-publish-time" value="09:00" data-blog-setting>
        </label>
      </div>

      <fieldset class="ccseo-blog-weekdays">
        <legend><?php echo esc_html__( 'Preferred publishing days', 'catapult-seo-operator' ); ?></legend>
        <?php
        $ccseo_days = [ 1 => 'Mon', 2 => 'Tue', 3 => 'Wed', 4 => 'Thu', 5 => 'Fri', 6 => 'Sat', 7 => 'Sun' ];
        foreach ( $ccseo_days as $ccseo_day => $ccseo_label ) :
        ?>
          <label><input type="checkbox" value="<?php echo esc_attr( $ccseo_day ); ?>" data-blog-weekday data-blog-setting <?php checked( in_array( $ccseo_day, [ 2, 4 ], true ) ); ?>> <span><?php echo esc_html( $ccseo_label ); ?></span></label>
        <?php endforeach; ?>
      </fieldset>

      <label class="ccseo-blog-guidance">
        <span><?php echo esc_html__( 'Content boundaries or preferences', 'catapult-seo-operator' ); ?></span>
        <textarea id="ccseo-blog-guidance" rows="3" data-blog-setting placeholder="<?php echo esc_attr__( 'Topics to prioritize or avoid, audience, tone, geography, or claims that require special care.', 'catapult-seo-operator' ); ?>"></textarea>
      </label>

      <details class="ccseo-blog-pipeline-config">
        <summary><strong><?php echo esc_html__( 'Advanced quality pipeline', 'catapult-seo-operator' ); ?></strong></summary>
        <div class="ccseo-blog-pipeline-body">
          <p class="description"><?php echo esc_html__( 'Each new blog keeps the pipeline settings it started with.', 'catapult-seo-operator' ); ?></p>
          <div class="ccseo-blog-pipeline-grid">
            <?php foreach ( $ccseo_blog_pipeline_features as $ccseo_feature_key => $ccseo_feature ) : ?>
              <label class="ccseo-blog-feature-toggle">
                <input type="checkbox" data-blog-feature="<?php echo esc_attr( $ccseo_feature_key ); ?>" data-blog-setting checked>
                <span class="ccseo-blog-feature-copy"><span class="ccseo-blog-feature-title"><strong><?php echo esc_html( $ccseo_feature['label'] ); ?></strong><span class="ccseo-help" tabindex="0" aria-label="<?php echo esc_attr( $ccseo_feature['description'] ); ?>" data-ccseo-tooltip="<?php echo esc_attr( $ccseo_feature['description'] ); ?>">?</span></span><span class="description"><?php echo esc_html( $ccseo_feature['description'] ); ?></span></span>
              </label>
            <?php endforeach; ?>
          </div>
          <label class="ccseo-blog-guidance">
            <span><?php echo esc_html__( 'Writing style guide', 'catapult-seo-operator' ); ?></span>
            <textarea id="ccseo-blog-style-guide" rows="6" data-blog-setting></textarea>
          </label>
        </div>
      </details>
      <div id="ccseo-blog-credit-estimates" class="ccseo-blog-credit-estimates" aria-live="polite"></div>
    </div>
  </details>

  <section class="ccseo-blog-panel ccseo-blog-projects-panel">
    <div class="ccseo-blog-section-head">
      <div>
        <h2><?php echo esc_html__( 'Blogs', 'catapult-seo-operator' ); ?></h2>
        <p class="description"><?php echo esc_html__( 'Anything that is being created, waiting on you, or scheduled for publication.', 'catapult-seo-operator' ); ?></p>
      </div>
      <button type="button" class="button" id="ccseo-blog-run-now"><?php echo esc_html__( 'Check progress now', 'catapult-seo-operator' ); ?></button>
    </div>
    <div id="ccseo-blog-projects" class="ccseo-blog-project-list"></div>
  </section>

  <section class="ccseo-blog-panel ccseo-blog-published-panel">
    <div class="ccseo-blog-section-head">
      <div>
        <h2><?php echo esc_html__( 'Published', 'catapult-seo-operator' ); ?></h2>
        <p class="description"><?php echo esc_html__( 'Completed Blog Writer posts that are live on this site.', 'catapult-seo-operator' ); ?></p>
      </div>
    </div>
    <div id="ccseo-blog-published" class="ccseo-blog-published-list"></div>
  </section>

  <section class="ccseo-blog-panel ccseo-blog-topics-panel">
    <div class="ccseo-blog-section-head">
      <div>
        <h2><?php echo esc_html__( 'Topic opportunities', 'catapult-seo-operator' ); ?></h2>
        <p class="ccseo-blog-planning-line" id="ccseo-blog-planning-line"></p>
      </div>
      <button type="button" class="button" id="ccseo-blog-refresh-topics"><?php echo esc_html__( 'Suggest new topics', 'catapult-seo-operator' ); ?></button>
    </div>
    <div class="ccseo-blog-worker" id="ccseo-blog-worker" aria-live="polite"></div>
    <div class="ccseo-blog-topic-controls">
      <label><input type="checkbox" id="ccseo-blog-auto-pick" data-blog-setting> <span><?php echo esc_html__( 'Automatically pick topics for me', 'catapult-seo-operator' ); ?></span></label>
      <label><input type="checkbox" id="ccseo-blog-auto-suggest" data-blog-setting> <span><?php echo esc_html__( 'Automatically suggest topics for me to pick', 'catapult-seo-operator' ); ?></span></label>
    </div>
    <p class="description" id="ccseo-blog-catalog-status"></p>
    <div id="ccseo-blog-topics" class="ccseo-blog-topics"></div>
  </section>

  <section class="ccseo-blog-panel ccseo-blog-create-panel">
    <div class="ccseo-blog-section-head">
      <div>
        <h2><?php echo esc_html__( 'Create on demand', 'catapult-seo-operator' ); ?></h2>
        <p class="description"><?php echo esc_html__( 'Start a one-off blog using your own topic and optional firsthand material.', 'catapult-seo-operator' ); ?></p>
      </div>
    </div>
    <label><span><?php echo esc_html__( 'Blog topic or working title', 'catapult-seo-operator' ); ?></span><input type="text" id="ccseo-blog-topic" maxlength="240"></label>
    <label><span><?php echo esc_html__( 'Additional input', 'catapult-seo-operator' ); ?></span><textarea id="ccseo-blog-additional" rows="4" placeholder="<?php echo esc_attr__( 'Add firsthand notes, examples, processes, opinions, constraints, or source material.', 'catapult-seo-operator' ); ?>"></textarea></label>
    <label class="ccseo-blog-checkbox"><input type="checkbox" id="ccseo-blog-ask-questions" checked><span><?php echo esc_html__( 'Ask me focused expert questions before writing.', 'catapult-seo-operator' ); ?></span></label>
    <p><button type="button" class="button button-primary" id="ccseo-blog-create"><?php echo esc_html__( 'Create blog post', 'catapult-seo-operator' ); ?></button></p>
  </section>

  <div class="cjg-modal ccseo-blog-modal ccseo-blog-setup" id="ccseo-blog-setup" hidden>
    <div class="cjg-modal-content ccseo-blog-setup-card" role="dialog" aria-modal="true" aria-labelledby="ccseo-blog-setup-title">
      <div class="ccseo-blog-section-head">
        <div>
          <div class="ccseo-auto-kicker"><?php echo esc_html__( 'Auto mode setup', 'catapult-seo-operator' ); ?></div>
          <h2 id="ccseo-blog-setup-title"><?php echo esc_html__( 'Choose how Blog Writer should work', 'catapult-seo-operator' ); ?></h2>
          <p class="description"><?php echo esc_html__( 'You can change these settings later. All AI work uses Catapult Cloud credits.', 'catapult-seo-operator' ); ?></p>
        </div>
        <button type="button" class="button" id="ccseo-blog-close-setup"><?php echo esc_html__( 'Close', 'catapult-seo-operator' ); ?></button>
      </div>
      <fieldset class="ccseo-blog-presets" role="radiogroup" aria-label="<?php echo esc_attr__( 'Blog automation mode', 'catapult-seo-operator' ); ?>">
        <label class="ccseo-blog-preset"><input type="radio" name="ccseo-blog-mode" value="on_demand"><span><strong><?php echo esc_html__( 'On Demand', 'catapult-seo-operator' ); ?></strong><span><?php echo esc_html__( 'Create a post whenever you want. Choose a topic, add optional expert input, and review it before publishing.', 'catapult-seo-operator' ); ?></span></span></label>
        <label class="ccseo-blog-preset"><input type="radio" name="ccseo-blog-mode" value="expert_auto"><span><strong><?php echo esc_html__( 'Expert Auto', 'catapult-seo-operator' ); ?> <span class="ccseo-blog-recommended"><?php echo esc_html__( 'Recommended', 'catapult-seo-operator' ); ?></span></strong><span><?php echo esc_html__( 'Blog Writer researches topic opportunities. You choose one and add useful firsthand insight; it handles the rest.', 'catapult-seo-operator' ); ?></span></span></label>
        <label class="ccseo-blog-preset"><input type="radio" name="ccseo-blog-mode" value="full_auto"><span><strong><?php echo esc_html__( 'Full Auto', 'catapult-seo-operator' ); ?></strong><span><?php echo esc_html__( 'Two fully generated posts per month by default, researched, optimized, illustrated, and scheduled without expert input.', 'catapult-seo-operator' ); ?></span></span></label>
      </fieldset>

      <div id="ccseo-blog-wizard-credit-estimates" class="ccseo-blog-credit-estimates ccseo-blog-wizard-estimates" aria-live="polite"></div>
      <div id="ccseo-blog-wizard-credit-status" class="ccseo-blog-credit-status" aria-live="polite">
        <div class="ccseo-status-loading" role="status">
          <span class="ccseo-status-spinner" aria-hidden="true"></span>
          <span class="ccseo-status-loading-copy"><strong><?php echo esc_html__( 'Getting your status...', 'catapult-seo-operator' ); ?></strong><span><?php echo esc_html__( 'Checking your Catapult Cloud account and balance.', 'catapult-seo-operator' ); ?></span></span>
        </div>
      </div>

      <details class="ccseo-blog-pipeline-config ccseo-blog-wizard-pipeline">
        <summary><strong><?php echo esc_html__( 'Article quality pipeline', 'catapult-seo-operator' ); ?></strong></summary>
        <div class="ccseo-blog-pipeline-body">
          <p class="description"><?php echo esc_html__( 'Choose the research, editing, image, and SEO work included in each new blog.', 'catapult-seo-operator' ); ?></p>
          <div class="ccseo-blog-pipeline-grid">
            <?php foreach ( $ccseo_blog_pipeline_features as $ccseo_feature_key => $ccseo_feature ) : ?>
              <label class="ccseo-blog-feature-toggle">
                <input type="checkbox" data-blog-wizard-feature="<?php echo esc_attr( $ccseo_feature_key ); ?>" checked>
                <span class="ccseo-blog-feature-copy"><span class="ccseo-blog-feature-title"><strong><?php echo esc_html( $ccseo_feature['label'] ); ?></strong><span class="ccseo-help" tabindex="0" aria-label="<?php echo esc_attr( $ccseo_feature['description'] ); ?>" data-ccseo-tooltip="<?php echo esc_attr( $ccseo_feature['description'] ); ?>">?</span></span><span class="description"><?php echo esc_html( $ccseo_feature['description'] ); ?></span></span>
              </label>
            <?php endforeach; ?>
          </div>
          <label class="ccseo-blog-guidance">
            <span><?php echo esc_html__( 'Writing style guide', 'catapult-seo-operator' ); ?></span>
            <textarea id="ccseo-blog-wizard-style-guide" rows="6"></textarea>
          </label>
        </div>
      </details>

      <div class="ccseo-blog-settings-grid ccseo-blog-wizard-settings">
        <label>
          <span><?php echo esc_html__( 'Days between posts', 'catapult-seo-operator' ); ?></span>
          <input type="number" id="ccseo-blog-wizard-cadence" min="7" max="60" value="14">
        </label>
        <label>
          <span><?php echo esc_html__( 'Work ahead', 'catapult-seo-operator' ); ?></span>
          <select id="ccseo-blog-wizard-horizon">
            <option value="14"><?php echo esc_html__( '2 weeks', 'catapult-seo-operator' ); ?></option>
            <option value="30" selected><?php echo esc_html__( '1 month', 'catapult-seo-operator' ); ?></option>
            <option value="45"><?php echo esc_html__( '6 weeks', 'catapult-seo-operator' ); ?></option>
            <option value="60"><?php echo esc_html__( '2 months', 'catapult-seo-operator' ); ?></option>
          </select>
        </label>
        <label>
          <span><?php echo esc_html__( 'Days to review', 'catapult-seo-operator' ); ?></span>
          <input type="number" id="ccseo-blog-wizard-review-days" min="1" max="30" value="7">
        </label>
        <label>
          <span><?php echo esc_html__( 'Publication time', 'catapult-seo-operator' ); ?></span>
          <input type="time" id="ccseo-blog-wizard-publish-time" value="09:00">
        </label>
      </div>

      <label class="ccseo-blog-guidance ccseo-blog-wizard-guidance">
        <span><?php echo esc_html__( 'Content boundaries or preferences', 'catapult-seo-operator' ); ?></span>
        <textarea id="ccseo-blog-wizard-guidance" rows="3" placeholder="<?php echo esc_attr__( 'Topics to prioritize or avoid, audience, tone, geography, or claims that require special care.', 'catapult-seo-operator' ); ?>"></textarea>
      </label>

      <div class="ccseo-blog-wizard-action">
        <p class="description"><?php echo esc_html__( 'Selecting an automatic mode starts the topic pipeline immediately. Finish the setup to save every choice above.', 'catapult-seo-operator' ); ?></p>
        <button type="button" class="button button-primary button-hero" id="ccseo-blog-save-setup"><?php echo esc_html__( 'Enable Blog Writer', 'catapult-seo-operator' ); ?></button>
      </div>
    </div>
  </div>

  <div class="ccseo-blog-modal" id="ccseo-blog-modal" hidden>
    <div class="ccseo-blog-modal-card" role="dialog" aria-modal="true" aria-labelledby="ccseo-blog-modal-title">
      <div class="ccseo-blog-section-head"><h2 id="ccseo-blog-modal-title"></h2><button type="button" class="button" data-ccseo-modal-close><?php echo esc_html__( 'Close', 'catapult-seo-operator' ); ?></button></div>
      <div id="ccseo-blog-modal-body"></div>
    </div>
  </div>
</div>
