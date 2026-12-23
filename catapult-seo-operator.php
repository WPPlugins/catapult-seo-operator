<?php
/**
 * Plugin Name: Catapult SEO Operator
 * Description: Automatic on-site SEO and blog operator for schema, metadata, page improvements, internal links, research, and scheduled publishing.
 * Version:     0.3.15
 * Author:      Catapult Creative
 * Author URI:  https://launchcatapult.com/
 * License:     GPLv2 or later
 * License URI: https://www.gnu.org/licenses/gpl-2.0.html
 * Requires at least: 6.0
 * Requires PHP: 8.0
 * Text Domain: catapult-seo-operator
 */

if ( ! defined( 'ABSPATH' ) ) { exit; }

define( 'CC_SEO_OPERATOR_VER', '0.3.15' );
define( 'CC_SEO_OPERATOR_SLUG', 'catapult-seo-operator' );
define( 'CC_SEO_OPERATOR_URL', plugin_dir_url( __FILE__ ) );
define( 'CC_SEO_OPERATOR_PATH', plugin_dir_path( __FILE__ ) );
define( 'CC_SEO_OPERATOR_TERMS_VERSION', '1.2' );

function cc_seo_operator_terms_accepted() {
    $acceptance = get_option( 'cc_seo_operator_terms_acceptance', [] );
    return is_array( $acceptance )
        && isset( $acceptance['version'] )
        && hash_equals( CC_SEO_OPERATOR_TERMS_VERSION, (string) $acceptance['version'] );
}

function cc_seo_operator_initial_ai_mode() {
    // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotValidated -- Non-sensitive UI preference; validated below.
    $mode = isset( $_COOKIE['ccseo_ai_mode'] ) ? sanitize_key( wp_unslash( $_COOKIE['ccseo_ai_mode'] ) ) : '';
    return 'cloud' === $mode ? 'cloud' : 'local';
}

function cc_seo_operator_render_terms_page( $standalone = false ) {
    $acceptance = get_option( 'cc_seo_operator_terms_acceptance', [] );
    $accepted = cc_seo_operator_terms_accepted();
    $accepted_at = is_array( $acceptance ) && isset( $acceptance['accepted_at'] ) ? (string) $acceptance['accepted_at'] : '';
    $accepted_by = is_array( $acceptance ) && isset( $acceptance['accepted_by'] ) ? absint( $acceptance['accepted_by'] ) : 0;
    $user = $accepted_by ? get_userdata( $accepted_by ) : false;
    // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only admin page routing.
    $return_page = isset( $_GET['page'] ) ? sanitize_key( wp_unslash( $_GET['page'] ) ) : CC_SEO_OPERATOR_SLUG;
    $allowed_pages = [ CC_SEO_OPERATOR_SLUG, 'cc-seo-operator-blog', 'cc-seo-operator-settings', 'cc-seo-operator-credits', 'cc-seo-operator-terms' ];
    if ( ! in_array( $return_page, $allowed_pages, true ) ) {
        $return_page = CC_SEO_OPERATOR_SLUG;
    }
    ?>
    <div class="wrap cc-seo-operator ccseo-terms-wrap">
      <h1><?php echo esc_html__( 'Catapult SEO Operator Terms and Conditions', 'catapult-seo-operator' ); ?></h1>
      <?php if ( $standalone && $accepted ) : ?>
        <div class="notice notice-success inline"><p>
          <?php
          echo esc_html(
              sprintf(
                  /* translators: 1: terms version, 2: user display name, 3: UTC acceptance time. */
                  __( 'Terms version %1$s was accepted for this site by %2$s on %3$s UTC.', 'catapult-seo-operator' ),
                  CC_SEO_OPERATOR_TERMS_VERSION,
                  $user ? $user->display_name : __( 'an administrator', 'catapult-seo-operator' ),
                  $accepted_at ?: __( 'an unknown date', 'catapult-seo-operator' )
              )
          );
          ?>
        </p></div>
      <?php elseif ( ! $accepted ) : ?>
        <div class="notice notice-warning inline"><p><?php echo esc_html__( 'An administrator must accept these terms for this site before the plugin can connect to external services or perform SEO work.', 'catapult-seo-operator' ); ?></p></div>
      <?php endif; ?>

      <div class="ccseo-terms-card">
        <p><strong><?php echo esc_html__( 'Please read these terms before using the plugin.', 'catapult-seo-operator' ); ?></strong></p>
        <ol class="ccseo-terms-list">
          <li><strong><?php echo esc_html__( 'What the software does.', 'catapult-seo-operator' ); ?></strong> <?php echo esc_html__( 'Catapult SEO Operator is an AI-assisted SEO and publishing tool. Depending on the mode and actions you approve, it can read, research, generate, replace, schedule, publish, or otherwise change WordPress page and post content, featured media, JSON-LD schema, internal links, private plugin metadata, taxonomy terms, and compatible SEO metadata fields. Bulk and automatic modes can affect multiple items and can publish scheduled posts without another manual approval.', 'catapult-seo-operator' ); ?></li>
          <li><strong><?php echo esc_html__( 'Backups and review are your responsibility.', 'catapult-seo-operator' ); ?></strong> <?php echo esc_html__( 'Before making changes, you are responsible for creating and verifying a restorable backup, testing on staging when appropriate, reviewing proposed output, and confirming that each change is suitable for your site. You are responsible for restoring or correcting unwanted changes.', 'catapult-seo-operator' ); ?></li>
          <li><strong><?php echo esc_html__( 'AI output and results are not guaranteed.', 'catapult-seo-operator' ); ?></strong> <?php echo esc_html__( 'AI-generated suggestions can be incomplete, inaccurate, duplicated, misleading, or unsuitable. Catapult does not guarantee search rankings, traffic, accessibility, legal compliance, structured-data eligibility, or any other outcome. The plugin is not legal, tax, accessibility, or professional compliance advice.', 'catapult-seo-operator' ); ?></li>
          <li><strong><?php echo esc_html__( 'External services and data processing.', 'catapult-seo-operator' ); ?></strong> <?php echo esc_html__( 'When you choose a connected feature, relevant account, site, configuration, published content, expert input, drafts, and revision feedback may be transmitted over HTTPS to Catapult Cloud and its AI provider. Blog research can search and retrieve public web information, and generated images are returned to and stored in your WordPress Media Library. Client API Key mode encrypts your key for your WordPress user and sends requested content and the key from this site to OpenAI. Session-only keys expire after 12 hours; remembered keys remain encrypted until cleared. Your OpenAI key is not sent to Catapult Cloud. Google provides identity sign-in, and Stripe processes credit purchases. Their separate terms and privacy policies apply.', 'catapult-seo-operator' ); ?></li>
          <li><strong><?php echo esc_html__( 'Credits and charges.', 'catapult-seo-operator' ); ?></strong> <?php echo esc_html__( 'Catapult Cloud features may reserve and consume prepaid credits. Prices and estimates are shown before purchase or execution where supported, but actual usage may vary. Charges from a client-supplied OpenAI key are billed separately by OpenAI and are your responsibility.', 'catapult-seo-operator' ); ?></li>
          <li><strong><?php echo esc_html__( 'Yoast independence.', 'catapult-seo-operator' ); ?></strong> <?php echo esc_html__( 'Catapult SEO Operator is independent software. Catapult Creative and this plugin are not affiliated with, endorsed by, sponsored by, or associated with Yoast BV or the Yoast SEO plugin. Compatibility features merely read or update supported WordPress metadata fields when Yoast SEO is installed.', 'catapult-seo-operator' ); ?></li>
          <li><strong><?php echo esc_html__( 'Authorization and lawful use.', 'catapult-seo-operator' ); ?></strong> <?php echo esc_html__( 'By accepting, you confirm that you are authorized to act for the site owner, have permission to process the site content and account data involved, and will use the plugin lawfully and in accordance with applicable third-party terms.', 'catapult-seo-operator' ); ?></li>
          <li><strong><?php echo esc_html__( 'Warranty and liability.', 'catapult-seo-operator' ); ?></strong> <?php echo esc_html__( 'To the maximum extent permitted by law, the plugin and related services are provided as-is and without warranties. Catapult Creative is not responsible for lost data, unwanted site changes, downtime, lost revenue, search-ranking changes, third-party service failures, or indirect or consequential losses arising from use of the plugin. Nothing here excludes liability that cannot legally be excluded.', 'catapult-seo-operator' ); ?></li>
          <li><strong><?php echo esc_html__( 'Open-source rights.', 'catapult-seo-operator' ); ?></strong> <?php echo esc_html__( 'The WordPress plugin code is licensed under GPLv2 or later. These acknowledgments concern operation of the plugin and optional external services and do not reduce rights granted by the GPL.', 'catapult-seo-operator' ); ?></li>
          <li><strong><?php echo esc_html__( 'Changes to these terms.', 'catapult-seo-operator' ); ?></strong> <?php echo esc_html__( 'If these terms materially change, the terms version will change and an administrator will be asked to accept the new version before continuing.', 'catapult-seo-operator' ); ?></li>
        </ol>
        <p>
          <a href="https://launchcatapult.com/privacy-policy/" target="_blank" rel="noopener noreferrer"><?php echo esc_html__( 'Catapult Privacy Policy', 'catapult-seo-operator' ); ?></a> |
          <a href="https://openai.com/policies/terms-of-use/" target="_blank" rel="noopener noreferrer"><?php echo esc_html__( 'OpenAI Terms', 'catapult-seo-operator' ); ?></a> |
          <a href="https://policies.google.com/terms" target="_blank" rel="noopener noreferrer"><?php echo esc_html__( 'Google Terms', 'catapult-seo-operator' ); ?></a> |
          <a href="https://stripe.com/legal" target="_blank" rel="noopener noreferrer"><?php echo esc_html__( 'Stripe Legal', 'catapult-seo-operator' ); ?></a>
        </p>
      </div>

      <?php if ( ! $accepted ) : ?>
        <form class="ccseo-terms-form" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
          <input type="hidden" name="action" value="cc_seo_operator_accept_terms">
          <input type="hidden" name="return_page" value="<?php echo esc_attr( $return_page ); ?>">
          <?php wp_nonce_field( 'cc_seo_operator_accept_terms', 'cc_seo_operator_terms_nonce' ); ?>
          <label>
            <input type="checkbox" name="accept_terms" value="1" required>
            <strong><?php echo esc_html__( 'I am authorized to accept for this site, I have read and accept these terms, and I understand that I must back up the site before approving changes.', 'catapult-seo-operator' ); ?></strong>
          </label>
          <p><button type="submit" class="button button-primary button-hero"><?php echo esc_html__( 'Accept and continue', 'catapult-seo-operator' ); ?></button></p>
        </form>
      <?php endif; ?>
    </div>
    <?php
}

function cc_seo_operator_render_admin_page( $relative_file ) {
    if ( ! cc_seo_operator_terms_accepted() ) {
        cc_seo_operator_render_terms_page();
        return;
    }
    require CC_SEO_OPERATOR_PATH . $relative_file;
}

add_action( 'admin_post_cc_seo_operator_accept_terms', function() {
    if ( ! current_user_can( 'manage_options' ) ) {
        wp_die( esc_html__( 'You are not allowed to accept these terms for this site.', 'catapult-seo-operator' ), '', [ 'response' => 403 ] );
    }
    check_admin_referer( 'cc_seo_operator_accept_terms', 'cc_seo_operator_terms_nonce' );
    if ( ! isset( $_POST['accept_terms'] ) || '1' !== sanitize_text_field( wp_unslash( $_POST['accept_terms'] ) ) ) {
        wp_die( esc_html__( 'You must confirm that you accept the terms.', 'catapult-seo-operator' ), '', [ 'response' => 400 ] );
    }
    update_option( 'cc_seo_operator_terms_acceptance', [
        'version'     => CC_SEO_OPERATOR_TERMS_VERSION,
        'accepted_by' => get_current_user_id(),
        'accepted_at' => gmdate( 'Y-m-d H:i:s' ),
    ], false );
    $return_page = isset( $_POST['return_page'] ) ? sanitize_key( wp_unslash( $_POST['return_page'] ) ) : CC_SEO_OPERATOR_SLUG;
    $allowed_pages = [ CC_SEO_OPERATOR_SLUG, 'cc-seo-operator-blog', 'cc-seo-operator-settings', 'cc-seo-operator-credits', 'cc-seo-operator-terms' ];
    if ( ! in_array( $return_page, $allowed_pages, true ) ) {
        $return_page = CC_SEO_OPERATOR_SLUG;
    }
    wp_safe_redirect( add_query_arg( [ 'page' => $return_page, 'ccseo_terms_accepted' => '1' ], admin_url( 'admin.php' ) ) );
    exit;
} );

if ( ! defined( 'CC_SEO_OPERATOR_API_BASE' ) ) {
    define( 'CC_SEO_OPERATOR_API_BASE', 'https://api.launchcatapult.com' );
}

// Admin screen
add_action( 'admin_menu', function() {
    global $cc_seo_operator_admin_hooks;

    $cc_seo_operator_admin_hooks = [];

    $operator_hook = add_menu_page(
        __( 'Catapult SEO Operator', 'catapult-seo-operator' ),
        __( 'Catapult SEO Operator', 'catapult-seo-operator' ),
        'manage_options',
        CC_SEO_OPERATOR_SLUG,
        '',
        'dashicons-chart-line',
        58
    );
    $cc_seo_operator_admin_hooks[] = $operator_hook;

    add_submenu_page(
        CC_SEO_OPERATOR_SLUG,
        __( 'Operator', 'catapult-seo-operator' ),
        __( 'Operator', 'catapult-seo-operator' ),
        'manage_options',
        CC_SEO_OPERATOR_SLUG,
        function() {
            cc_seo_operator_render_admin_page( 'includes/admin-page.php' );
        }
    );

    $cc_seo_operator_admin_hooks[] = add_submenu_page(
        CC_SEO_OPERATOR_SLUG,
        __( 'Blog Writer', 'catapult-seo-operator' ),
        __( 'Blog Writer', 'catapult-seo-operator' ),
        'manage_options',
        'cc-seo-operator-blog',
        function() {
            cc_seo_operator_render_admin_page( 'includes/blog-page.php' );
        }
    );

    $cc_seo_operator_admin_hooks[] = add_submenu_page(
        CC_SEO_OPERATOR_SLUG,
        __( 'Login & Settings', 'catapult-seo-operator' ),
        __( 'Login & Settings', 'catapult-seo-operator' ),
        'manage_options',
        'cc-seo-operator-settings',
        function() {
            cc_seo_operator_render_admin_page( 'includes/settings-page.php' );
        }
    );

    $cc_seo_operator_admin_hooks[] = add_submenu_page(
        CC_SEO_OPERATOR_SLUG,
        __( 'Payment & Credits', 'catapult-seo-operator' ),
        __( 'Payment & Credits', 'catapult-seo-operator' ),
        'manage_options',
        'cc-seo-operator-credits',
        function() {
            cc_seo_operator_render_admin_page( 'includes/credits-page.php' );
        }
    );

    $cc_seo_operator_admin_hooks[] = add_submenu_page(
        CC_SEO_OPERATOR_SLUG,
        __( 'Terms and Conditions', 'catapult-seo-operator' ),
        __( 'Terms', 'catapult-seo-operator' ),
        'manage_options',
        'cc-seo-operator-terms',
        function() {
            cc_seo_operator_render_terms_page( true );
        }
    );
});

// Assets
add_action( 'admin_enqueue_scripts', function( $hook ) {
    global $cc_seo_operator_admin_hooks;

    if ( ! is_array( $cc_seo_operator_admin_hooks ) || ! in_array( $hook, $cc_seo_operator_admin_hooks, true ) ) return;

    wp_enqueue_style( 'cc-seo-operator', CC_SEO_OPERATOR_URL . 'assets/css/admin.css', [], CC_SEO_OPERATOR_VER );
    // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only admin page routing.
    if ( ! cc_seo_operator_terms_accepted() || ( isset( $_GET['page'] ) && 'cc-seo-operator-terms' === sanitize_key( wp_unslash( $_GET['page'] ) ) ) ) {
        return;
    }
    // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only admin page routing.
    $admin_page = isset( $_GET['page'] ) ? sanitize_key( wp_unslash( $_GET['page'] ) ) : CC_SEO_OPERATOR_SLUG;
    wp_enqueue_script( 'cc-seo-operator-ai-mode', CC_SEO_OPERATOR_URL . 'assets/js/ai-mode.js', [], CC_SEO_OPERATOR_VER, false );
    if ( 'cc-seo-operator-blog' === $admin_page ) {
        wp_enqueue_style( 'cc-seo-operator-blog', CC_SEO_OPERATOR_URL . 'assets/css/blog.css', [ 'cc-seo-operator' ], CC_SEO_OPERATOR_VER );
        wp_enqueue_script( 'cc-seo-operator-blog', CC_SEO_OPERATOR_URL . 'assets/js/blog.js', [], CC_SEO_OPERATOR_VER, true );
        wp_localize_script( 'cc-seo-operator-blog', 'CC_SEO_BLOG', [
            'rest' => [
                'root'  => esc_url_raw( rest_url() ),
                'nonce' => wp_create_nonce( 'wp_rest' ),
            ],
            'settings_url' => admin_url( 'admin.php?page=cc-seo-operator-settings' ),
            'credits_url'  => admin_url( 'admin.php?page=cc-seo-operator-credits' ),
        ] );
        return;
    }
    wp_enqueue_script( 'jquery' );
    wp_enqueue_script( 'cc-seo-operator', CC_SEO_OPERATOR_URL . 'assets/js/admin.js', ['jquery'], CC_SEO_OPERATOR_VER, true );
    if ( 'cc-seo-operator-settings' === $admin_page ) {
        wp_enqueue_script( 'cc-seo-operator-competitors', CC_SEO_OPERATOR_URL . 'assets/js/competitors.js', [], CC_SEO_OPERATOR_VER, true );
        wp_localize_script( 'cc-seo-operator-competitors', 'CC_SEO_COMPETITORS', [
            'rest' => [
                'root'  => esc_url_raw( rest_url() ),
                'nonce' => wp_create_nonce( 'wp_rest' ),
            ],
        ] );
    }

    $yoast_active = ( defined( 'WPSEO_VERSION' ) || class_exists( 'WPSEO_Meta' ) || function_exists( 'YoastSEO' ) );
    wp_localize_script( 'cc-seo-operator', 'CC_SEO_OPERATOR', [
        'rest' => [
            'root'  => esc_url_raw( rest_url() ),
            'nonce' => wp_create_nonce( 'wp_rest' ),
        ],
        'cloud' => [
            'api_base' => esc_url_raw( CC_SEO_OPERATOR_API_BASE ),
        ],
        'admin' => [
            // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only admin page routing.
            'page' => isset( $_GET['page'] ) ? sanitize_key( wp_unslash( $_GET['page'] ) ) : CC_SEO_OPERATOR_SLUG,
        ],
        'ui' => [
            'ai_mode' => cc_seo_operator_initial_ai_mode(),
        ],
        'flags' => [
            'unfiltered_html' => current_user_can( 'unfiltered_html' ),
        ],
        'markers' => [
            'start' => '<!-- cc-seo-operator:start -->',
            'end'   => '<!-- cc-seo-operator:end -->',
        ],
        // Used by the Yoast bulk UI.
        'site' => [
            'name'     => get_bloginfo( 'name' ),
            'home_url' => home_url( '/' ),
            'admin_url' => admin_url(),
        ],
        'assets' => [
            'schema' => CC_SEO_OPERATOR_URL . 'assets/schema/schemaorg-compact.json',
        ],
        // Conservative character caps for warnings + model instruction.
        'yoast' => [
            'active'       => $yoast_active,
            'title_max'    => 55,
            'metadesc_max' => 155,
        ],
        'i18n' => [
            'noScriptPermission' => __( 'Your role cannot save <script> tags in post content. WordPress will strip them. Use an account with unfiltered_html or run on staging.', 'catapult-seo-operator' ),
        ],
    ]);
});

function cc_seo_operator_is_supported_editor_screen( $hook ) {
    if ( ! in_array( $hook, [ 'post.php', 'post-new.php' ], true ) ) {
        return false;
    }
    $screen = get_current_screen();
    return $screen && in_array( $screen->post_type, [ 'page', 'post' ], true );
}

add_action( 'admin_enqueue_scripts', function( $hook ) {
    if ( ! cc_seo_operator_terms_accepted() ) {
        return;
    }
    if ( ! cc_seo_operator_is_supported_editor_screen( $hook ) ) {
        return;
    }
    // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Core post editor ID; capability is checked below.
    $post_id = isset( $_GET['post'] ) ? absint( $_GET['post'] ) : 0;
    if ( ! $post_id && isset( $GLOBALS['post']->ID ) ) {
        $post_id = (int) $GLOBALS['post']->ID;
    }
    if ( ! $post_id || ! current_user_can( 'edit_post', $post_id ) ) {
        return;
    }

    wp_enqueue_style( 'cc-seo-operator-editor', CC_SEO_OPERATOR_URL . 'assets/css/editor.css', [], CC_SEO_OPERATOR_VER );
    wp_enqueue_script(
        'cc-seo-operator-editor',
        CC_SEO_OPERATOR_URL . 'assets/js/editor.js',
        [ 'wp-api-fetch', 'wp-block-editor', 'wp-blocks', 'wp-components', 'wp-data', 'wp-edit-post', 'wp-element', 'wp-i18n', 'wp-plugins' ],
        CC_SEO_OPERATOR_VER,
        true
    );
    wp_localize_script( 'cc-seo-operator-editor', 'CC_SEO_EDITOR', [
        'post_id' => $post_id,
        'rest'    => [
            'root'  => esc_url_raw( rest_url() ),
            'nonce' => wp_create_nonce( 'wp_rest' ),
        ],
        'cloud'   => [
            'api_base' => esc_url_raw( CC_SEO_OPERATOR_API_BASE ),
        ],
        'site'    => [
            'name' => get_bloginfo( 'name' ),
            'url'  => home_url( '/' ),
        ],
        'flags'   => [
            'unfiltered_html' => current_user_can( 'unfiltered_html' ),
        ],
        'yoast'   => [
            'active'       => ( defined( 'WPSEO_VERSION' ) || class_exists( 'WPSEO_Meta' ) || function_exists( 'YoastSEO' ) ),
            'title_max'    => 55,
            'metadesc_max' => 155,
        ],
    ] );
} );

add_action( 'add_meta_boxes', function( $post_type, $post ) {
    if ( ! cc_seo_operator_terms_accepted() ) {
        return;
    }
    if ( ! in_array( $post_type, [ 'page', 'post' ], true ) || ! $post instanceof WP_Post ) {
        return;
    }
    if ( function_exists( 'use_block_editor_for_post' ) && use_block_editor_for_post( $post ) ) {
        return;
    }
    add_meta_box(
        'cc-seo-operator-editor-panel',
        __( 'Catapult SEO', 'catapult-seo-operator' ),
        function() {
            echo '<div id="ccseo-classic-editor-root"></div>';
        },
        $post_type,
        'normal',
        'high'
    );
}, 10, 2 );


/**
 * ================================
 * 1) CLEANUP FILTER (priority 11)
 * Removes <p> and <br> around fenced blocks inserted by wpautop or builders.
 * ================================
 */
add_filter( 'the_content', function( $content ) {

    // Remove <p> wrapper at start
    $content = preg_replace(
        '#<p>\s*(<!--\s*(?:cc-seo-operator|catapult-jsonld-cloud):start\s*-->)\s*(?:<br\s*/?>\s*)*#i',
        '$1',
        $content
    );

    // Remove <p> wrapper at end
    $content = preg_replace(
        '#\s*(?:<br\s*/?>\s*)*(<!--\s*(?:cc-seo-operator|catapult-jsonld-cloud):end\s*-->)\s*</p>#i',
        '$1',
        $content
    );

    // Remove <br> after start marker
    $content = preg_replace(
        '#(<!--\s*(?:cc-seo-operator|catapult-jsonld-cloud):start\s*-->)\s*(?:<br\s*/?>\s*)+#i',
        '$1',
        $content
    );

    // Remove <br> before end marker
    $content = preg_replace(
        '#</script>\s*(?:<br\s*/?>\s*)+(<!--\s*(?:cc-seo-operator|catapult-jsonld-cloud):end\s*-->)#i',
        '</script>$1',
        $content
    );

    return $content;
}, 11 );


/**
 * ================================
 * 2) APPEND FILTER (priority 99)
 * Append our fenced JSON-LD ONLY if it isn't already in rendered HTML.
 * Supports Cornerstone, Divi, Gutenberg, Classic.
 * ================================
 */
function cc_seo_operator_safe_jsonld_markup( $script ) {
    $normalized = CC_SEO_Operator_REST::normalize_jsonld_script( $script );
    return is_wp_error( $normalized ) ? '' : $normalized;
}

function cc_seo_operator_render_jsonld( $content ) {
    global $post;
    if ( ! ( $post instanceof WP_Post ) ) {
        return $content;
    }

    $has_schema = false;
    // Normalize the entire owned block, including legacy content, at render time.
    $content = preg_replace_callback(
        '#<!--\s*(cc-seo-operator|catapult-jsonld-cloud):start\s*-->(.*?)<!--\s*\1:end\s*-->#is',
        function( $match ) use ( &$has_schema ) {
            $safe = cc_seo_operator_safe_jsonld_markup( trim( $match[2] ) );
            $has_schema = $has_schema || '' !== $safe;
            return $safe;
        },
        $content
    );
    // Also validate already-rendered owned tags instead of trusting their ID.
    $content = preg_replace_callback(
        '#<script\b[^>]*\s+id\s*=\s*([\'"])(?:cc-seo-operator|catapult-jsonld-cloud)\1[^>]*>.*?</script>#is',
        function( $match ) use ( &$has_schema ) {
            $safe = cc_seo_operator_safe_jsonld_markup( $match[0] );
            $has_schema = $has_schema || '' !== $safe;
            return $safe;
        },
        $content
    );
    if ( $has_schema ) {
        return $content;
    }

    // Page builders may omit the saved block. Only append parsed, re-encoded JSON.
    foreach ( [ 'cc-seo-operator', 'catapult-jsonld-cloud' ] as $prefix ) {
        $start = '<!-- ' . $prefix . ':start -->';
        $end   = '<!-- ' . $prefix . ':end -->';
        $begin = strpos( $post->post_content, $start );
        if ( false === $begin ) {
            continue;
        }
        $begin += strlen( $start );
        $finish = strpos( $post->post_content, $end, $begin );
        if ( false === $finish ) {
            continue;
        }
        $safe = cc_seo_operator_safe_jsonld_markup( trim( substr( $post->post_content, $begin, $finish - $begin ) ) );
        if ( '' !== $safe ) {
            return rtrim( $content ) . "\n" . $safe;
        }
    }
    return $content;
}
add_filter( 'the_content', 'cc_seo_operator_render_jsonld', 99 );


// Shared content intelligence, REST routes, and autonomous Blog Writer.
require_once CC_SEO_OPERATOR_PATH . 'includes/class-cc-seo-operator-content-catalog.php';
require_once CC_SEO_OPERATOR_PATH . 'includes/class-cc-seo-operator-rest.php';
add_action( 'rest_api_init', [ 'CC_SEO_Operator_REST', 'register_routes' ] );
require_once CC_SEO_OPERATOR_PATH . 'includes/class-cc-seo-operator-blog.php';
CC_SEO_Operator_Blog::register();
register_deactivation_hook( __FILE__, [ 'CC_SEO_Operator_Blog', 'deactivate' ] );
