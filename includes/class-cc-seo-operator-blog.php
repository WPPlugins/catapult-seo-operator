<?php
if ( ! defined( 'ABSPATH' ) ) { exit; }

class CC_SEO_Operator_Blog {
    const PROJECT_TYPE       = 'ccseo_blog_project';
    const SETTINGS_OPTION    = 'ccseo_blog_settings';
    const TOKEN_OPTION       = 'ccseo_cloud_site_token';
    const TOPICS_OPTION      = 'ccseo_blog_topic_pool';
    const TOPIC_JOB_OPTION   = 'ccseo_blog_topic_job';
    const CATALOG_JOBS_OPTION = 'ccseo_blog_catalog_jobs';
    const LAST_TICK_OPTION   = 'ccseo_blog_last_tick';
    const CREDIT_STATUS_OPTION = 'ccseo_blog_credit_status';
    const CREDIT_REFRESH_TRANSIENT = 'ccseo_blog_credit_status_refresh';
    const CREDIT_REFRESH_TTL_SECONDS = 60;
    const COMPETITORS_OPTION = 'ccseo_blog_competitors';
    const COMPETITOR_DISCOVERY_IMPORTED_OPTION = 'ccseo_blog_competitor_discovery_imported';
    const MAX_COMPETITORS = 6;
    const ACTIVITY_OPTION      = 'ccseo_blog_worker_activity';
    const CRON_HOOK          = 'ccseo_blog_operator_tick';
    const SCHEMA_META        = '_ccseo_blog_jsonld';
    const PROJECT_META       = '_ccseo_blog_project_data';

    public static function register() {
        add_action( 'init', [ __CLASS__, 'register_project_type' ] );
        add_filter( 'cron_schedules', [ __CLASS__, 'cron_schedules' ] );
        add_action( 'init', [ __CLASS__, 'ensure_cron' ] );
        add_action( self::CRON_HOOK, [ __CLASS__, 'tick' ] );
        add_action( 'rest_api_init', [ __CLASS__, 'register_routes' ] );
        add_action( 'admin_init', [ __CLASS__, 'maybe_refresh_credit_status' ] );
        add_action( 'admin_notices', [ __CLASS__, 'render_admin_notices' ] );
        add_action( 'wp_head', [ __CLASS__, 'render_standalone_schema' ], 25 );
        add_filter( 'wpseo_schema_graph', [ __CLASS__, 'filter_yoast_schema_graph' ], 20, 2 );
    }

    public static function register_project_type() {
        register_post_type( self::PROJECT_TYPE, [
            'label'           => 'Blog Writer Projects',
            'public'          => false,
            'show_ui'         => false,
            'show_in_rest'    => false,
            'supports'        => [ 'title' ],
            'capability_type' => 'post',
            'map_meta_cap'    => true,
        ] );
    }

    public static function cron_schedules( $schedules ) {
        if ( ! isset( $schedules['ccseo_fifteen_minutes'] ) ) {
            $schedules['ccseo_fifteen_minutes'] = [
                'interval' => 15 * MINUTE_IN_SECONDS,
                'display'  => __( 'Every 15 minutes (Catapult Blog Writer)', 'catapult-seo-operator' ),
            ];
        }
        return $schedules;
    }

    public static function ensure_cron() {
        if ( cc_seo_operator_terms_accepted() && ! wp_next_scheduled( self::CRON_HOOK ) ) {
            wp_schedule_event( time() + 2 * MINUTE_IN_SECONDS, 'ccseo_fifteen_minutes', self::CRON_HOOK );
        }
    }

    public static function deactivate() {
        wp_clear_scheduled_hook( self::CRON_HOOK );
    }

    public static function register_routes() {
        $routes = [
            [ '/blog/state', 'GET', 'rest_state' ],
            [ '/blog/credit-status/refresh', 'POST', 'rest_credit_status_refresh' ],
            [ '/competitors', 'GET', 'rest_competitors' ],
            [ '/competitors/save', 'POST', 'rest_save_competitors' ],
            [ '/competitors/discover', 'POST', 'rest_discover_competitors' ],
            [ '/blog/settings', 'POST', 'rest_settings' ],
            [ '/blog/cloud-token', 'POST', 'rest_cloud_token' ],
            [ '/blog/tick', 'POST', 'rest_tick' ],
            [ '/blog/topics/refresh', 'POST', 'rest_refresh_topics' ],
            [ '/blog/topics/(?P<key>[a-f0-9]{12})/approval', 'POST', 'rest_topic_approval' ],
            [ '/blog/projects', 'POST', 'rest_create_project' ],
            [ '/blog/projects/(?P<id>\d+)/expert', 'POST', 'rest_submit_expert' ],
            [ '/blog/projects/(?P<id>\d+)/revision', 'POST', 'rest_request_revision' ],
            [ '/blog/projects/(?P<id>\d+)/retry', 'POST', 'rest_retry_project' ],
            [ '/blog/projects/(?P<id>\d+)/image', 'POST', 'rest_select_image' ],
            [ '/blog/projects/(?P<id>\d+)/publish', 'POST', 'rest_publish' ],
            [ '/blog/projects/(?P<id>\d+)/approve', 'POST', 'rest_approve_project' ],
            [ '/blog/projects/(?P<id>\d+)', 'DELETE', 'rest_delete_project' ],
        ];
        foreach ( $routes as $route ) {
            register_rest_route( 'cc-seo-operator/v1', $route[0], [
                'methods'             => $route[1],
                'callback'            => [ __CLASS__, $route[2] ],
                'permission_callback' => [ __CLASS__, 'can_manage' ],
            ] );
        }
    }

    public static function can_manage() {
        return cc_seo_operator_terms_accepted() && current_user_can( 'manage_options' );
    }

    public static function cloud_connected() {
        return '' !== self::cloud_token();
    }

    public static function cloud_proxy_request( $method, $path, array $body = [] ) {
        return self::cloud_request( $method, $path, $body );
    }

    public static function maybe_refresh_credit_status( $force = false ) {
        if ( is_admin() && ! wp_doing_cron() && ! current_user_can( 'manage_options' ) ) return;
        if ( ! cc_seo_operator_terms_accepted() ) return;

        $settings = self::settings();
        if ( '' === self::cloud_token() ) {
            delete_option( self::CREDIT_STATUS_OPTION );
            delete_transient( self::CREDIT_REFRESH_TRANSIENT );
            return;
        }
        if ( ! $force && get_transient( self::CREDIT_REFRESH_TRANSIENT ) ) return;
        set_transient( self::CREDIT_REFRESH_TRANSIENT, '1', self::CREDIT_REFRESH_TTL_SECONDS );

        $account_result = self::cloud_request( 'GET', '/v1/account' );
        $estimates = self::credit_estimates();
        if ( is_wp_error( $account_result ) || empty( $account_result['account'] ) ) return;

        $balance = max( 0, (int) ( $account_result['account']['credits_balance'] ?? 0 ) );
        $forecast = in_array( $settings['mode'], [ 'expert_auto', 'full_auto' ], true ) && ! empty( $estimates['stages'] )
            ? self::monthly_credit_requirement( $settings, $estimates )
            : [ 'monthly_posts' => 0, 'required_credits' => 0 ];
        update_option( self::CREDIT_STATUS_OPTION, [
            'checked_at'       => gmdate( 'c' ),
            'mode'             => $settings['mode'],
            'monthly_posts'    => $forecast['monthly_posts'],
            'balance_credits'  => $balance,
            'required_credits' => $forecast['required_credits'],
            'shortfall_credits' => max( 0, $forecast['required_credits'] - $balance ),
            'credit_usd_value' => (float) ( $estimates['credit_usd_value'] ?? 0.001 ),
        ], false );
    }

    public static function render_admin_notices() {
        if ( ! cc_seo_operator_terms_accepted() || ! current_user_can( 'manage_options' ) ) return;

        $attention = [];
        foreach ( self::project_ids() as $project_id ) {
            $project = self::get_project( $project_id );
            $action = self::project_next_action( $project );
            if ( ! empty( $action['needs_user'] ) ) {
                $attention[] = [
                    'id'     => $project_id,
                    'title'  => (string) ( $project['topic']['title'] ?? 'Untitled blog' ),
                    'action' => (string) ( $action['label'] ?? 'Review' ),
                ];
            }
        }
        $attention_count = count( $attention );
        if ( $attention_count > 0 ) {
            $first = $attention[0];
            $queue_url = add_query_arg( [ 'page' => 'cc-seo-operator-blog' ], admin_url( 'admin.php' ) ) . '#ccseo-blog-project-' . absint( $first['id'] );
            ?>
            <div class="notice notice-error">
              <p>
                <strong><?php echo esc_html__( 'Catapult Blog Writer needs attention.', 'catapult-seo-operator' ); ?></strong>
                <?php
                echo esc_html(
                    sprintf(
                        /* translators: %d: number of Blog Writer projects requiring attention. */
                        _n( '%d blog needs a decision or recovery action.', '%d blogs need a decision or recovery action.', $attention_count, 'catapult-seo-operator' ),
                        $attention_count
                    )
                );
                ?>
                <a href="<?php echo esc_url( $queue_url ); ?>"><?php echo esc_html( $first['action'] . ': ' . $first['title'] ); ?></a>.
              </p>
            </div>
            <?php
        }

        $blog_settings = self::settings();
        if ( 'off' !== ( $blog_settings['mode'] ?? 'off' ) && empty( self::competitors() ) ) {
            $competitors_url = add_query_arg( [ 'page' => 'cc-seo-operator-settings' ], admin_url( 'admin.php' ) ) . '#ccseo-competitors';
            ?>
            <div class="notice notice-warning">
              <p>
                <strong><?php echo esc_html__( 'Catapult Blog Writer has no selected competitors.', 'catapult-seo-operator' ); ?></strong>
                <?php echo esc_html__( 'Add competitor sites so competitor research can focus on the businesses you actually want to outperform.', 'catapult-seo-operator' ); ?>
                <a href="<?php echo esc_url( $competitors_url ); ?>"><?php echo esc_html__( 'Choose competitors', 'catapult-seo-operator' ); ?></a>.
              </p>
            </div>
            <?php
        }

        $activity = get_option( self::ACTIVITY_OPTION, [] );
        $activity_project_id = is_array( $activity ) ? absint( $activity['project_id'] ?? 0 ) : 0;
        $attention_ids = array_map( 'absint', wp_list_pluck( $attention, 'id' ) );
        if ( is_array( $activity ) && 'error' === ( $activity['kind'] ?? '' ) && ! in_array( $activity_project_id, $attention_ids, true ) ) {
            $blog_url = add_query_arg( [ 'page' => 'cc-seo-operator-blog' ], admin_url( 'admin.php' ) );
            ?>
            <div class="notice notice-error">
              <p>
                <strong><?php echo esc_html__( 'Catapult Blog Writer could not continue.', 'catapult-seo-operator' ); ?></strong>
                <?php echo esc_html( (string) ( $activity['label'] ?? 'A Blog Writer task failed.' ) ); ?>
                <a href="<?php echo esc_url( $blog_url ); ?>"><?php echo esc_html__( 'Open Blog Writer', 'catapult-seo-operator' ); ?></a>.
              </p>
            </div>
            <?php
        }

        $credit = get_option( self::CREDIT_STATUS_OPTION, [] );
        $checked_at = is_array( $credit ) ? strtotime( (string) ( $credit['checked_at'] ?? '' ) ) : false;
        $shortfall = is_array( $credit ) ? absint( $credit['shortfall_credits'] ?? 0 ) : 0;
        if ( $shortfall > 0 && $checked_at && $checked_at >= time() - DAY_IN_SECONDS ) {
            $balance = absint( $credit['balance_credits'] ?? 0 );
            $required = absint( $credit['required_credits'] ?? 0 );
            $posts = max( 1, absint( $credit['monthly_posts'] ?? 1 ) );
            $credits_url = add_query_arg( [ 'page' => 'cc-seo-operator-credits' ], admin_url( 'admin.php' ) );
            ?>
            <div class="notice notice-warning">
              <p>
                <strong><?php echo esc_html__( 'Catapult Blog Writer may run out of credits.', 'catapult-seo-operator' ); ?></strong>
                <?php
                echo esc_html(
                    sprintf(
                        /* translators: 1: current credits, 2: estimated credits required, 3: estimated number of posts. */
                        _n(
                            'Your balance is %1$s credits; the current settings estimate about %2$s credits for %3$s post over the next 30 days.',
                            'Your balance is %1$s credits; the current settings estimate about %2$s credits for %3$s posts over the next 30 days.',
                            $posts,
                            'catapult-seo-operator'
                        ),
                        number_format_i18n( $balance ),
                        number_format_i18n( $required ),
                        number_format_i18n( $posts )
                    )
                );
                ?>
                <a href="<?php echo esc_url( $credits_url ); ?>"><?php echo esc_html__( 'Buy credits', 'catapult-seo-operator' ); ?></a>.
              </p>
            </div>
            <?php
        }
    }

    public static function rest_state() {
        self::maybe_refresh_credit_status();
        return self::state();
    }

    public static function rest_credit_status_refresh() {
        self::maybe_refresh_credit_status( true );
        return self::state();
    }

    public static function rest_competitors() {
        return self::competitor_settings_state();
    }

    public static function rest_save_competitors( WP_REST_Request $request ) {
        $value = $request->get_json_params();
        $competitors = self::sanitize_competitors( is_array( $value ) ? ( $value['competitors'] ?? [] ) : [] );
        update_option( self::COMPETITORS_OPTION, $competitors, false );
        return self::competitor_settings_state();
    }

    public static function rest_discover_competitors( WP_REST_Request $request ) {
        $description = self::limit_textarea( $request->get_param( 'description' ), 2000 );
        if ( strlen( $description ) < 20 ) {
            return new WP_Error( 'competitor_description_short', 'Describe the business, market, or competitors in at least 20 characters.', [ 'status' => 400 ] );
        }
        $result = self::cloud_request( 'POST', '/v1/competitors/discover', [
            'site'        => self::site_context(),
            'description' => $description,
        ] );
        if ( is_wp_error( $result ) ) return $result;
        return self::competitor_settings_state( $result );
    }

    public static function rest_settings( WP_REST_Request $request ) {
        $settings = self::sanitize_settings( $request->get_json_params() );
        update_option( self::SETTINGS_OPTION, $settings, false );
        delete_transient( self::CREDIT_REFRESH_TRANSIENT );
        self::ensure_cron();
        if ( in_array( $settings['mode'], [ 'expert_auto', 'full_auto' ], true ) ) {
            $result = self::tick();
            if ( is_wp_error( $result ) ) return $result;
        }
        return self::state();
    }

    public static function rest_cloud_token( WP_REST_Request $request ) {
        $token = trim( (string) $request->get_param( 'site_token' ) );
        if ( '' === $token ) {
            delete_option( self::TOKEN_OPTION );
            delete_option( self::CREDIT_STATUS_OPTION );
            delete_transient( self::CREDIT_REFRESH_TRANSIENT );
            return [ 'ok' => true, 'connected' => false ];
        }
        if ( ! preg_match( '/^cjst_[A-Za-z0-9_-]{20,}$/', $token ) ) {
            return new WP_Error( 'invalid_cloud_token', 'The Catapult Cloud site token is invalid.', [ 'status' => 400 ] );
        }
        $encrypted = self::encrypt_secret( $token );
        if ( '' === $encrypted ) {
            return new WP_Error( 'token_encryption_unavailable', 'This server cannot securely store the Catapult Cloud token required for background scheduling.', [ 'status' => 500 ] );
        }
        update_option( self::TOKEN_OPTION, $encrypted, false );
        delete_transient( self::CREDIT_REFRESH_TRANSIENT );
        $result = self::tick();
        if ( is_wp_error( $result ) ) return $result;
        return [ 'ok' => true, 'connected' => true ];
    }

    public static function rest_tick() {
        $result = self::tick();
        if ( is_wp_error( $result ) ) return $result;
        return self::state();
    }

    public static function rest_refresh_topics() {
        delete_option( self::TOPIC_JOB_OPTION );
        $existing = get_option( self::TOPICS_OPTION, [] );
        $approved = array_values( array_filter( is_array( $existing ) ? $existing : [], function( $topic ) {
            return ! empty( $topic['approved'] );
        } ) );
        update_option( self::TOPICS_OPTION, $approved, false );
        $result = self::start_topic_scan( true );
        if ( is_wp_error( $result ) ) return $result;
        return self::state();
    }

    public static function rest_topic_approval( WP_REST_Request $request ) {
        $key = sanitize_key( (string) $request['key'] );
        $approved = filter_var( $request->get_param( 'approved' ), FILTER_VALIDATE_BOOLEAN );
        $pool = get_option( self::TOPICS_OPTION, [] );
        $pool = is_array( $pool ) ? $pool : [];
        $found = false;
        foreach ( $pool as &$topic ) {
            $topic = self::sanitize_topic( $topic );
            if ( hash_equals( (string) $topic['key'], $key ) ) {
                $topic['approved'] = $approved;
                $topic['approved_at'] = $approved ? gmdate( 'c' ) : '';
                $found = true;
                break;
            }
        }
        unset( $topic );
        if ( ! $found ) return new WP_Error( 'topic_not_found', 'That topic is no longer waiting in the planning list.', [ 'status' => 404 ] );
        update_option( self::TOPICS_OPTION, array_values( $pool ), false );
        self::record_activity( $approved ? 'topic_approved' : 'topic_unapproved', $approved ? 'Topic approved for an upcoming blog.' : 'Topic returned to suggestions.' );
        $result = self::tick();
        if ( is_wp_error( $result ) ) return $result;
        return self::state();
    }

    public static function rest_create_project( WP_REST_Request $request ) {
        $topic = self::sanitize_topic( $request->get_param( 'topic' ) );
        if ( '' === $topic['title'] ) {
            return new WP_Error( 'missing_topic', 'Choose or enter a blog topic first.', [ 'status' => 400 ] );
        }
        $mode = sanitize_key( (string) $request->get_param( 'mode' ) );
        if ( ! in_array( $mode, [ 'on_demand', 'expert_auto' ], true ) ) {
            $mode = 'on_demand';
        }
        $pipeline = self::settings()['pipeline'];
        $ask_questions = ! empty( $pipeline['expert_questions'] )
            && filter_var( $request->get_param( 'ask_questions' ), FILTER_VALIDATE_BOOLEAN );
        $additional = self::limit_textarea( $request->get_param( 'additional_input' ), 12000 );
        $intended_at = 'expert_auto' === $mode ? self::next_slot() : '';
        $project_id = self::create_project( $topic, $mode, $intended_at );
        self::update_project( $project_id, [ 'additional_input' => $additional ] );
        $result = $ask_questions
            ? self::start_project_job( $project_id, 'blog_expert_questions', self::expert_payload( $project_id ) )
            : self::advance_pipeline( $project_id );
        if ( is_wp_error( $result ) ) {
            self::update_project( $project_id, [ 'state' => 'needs_attention', 'error' => $result->get_error_message() ] );
            return $result;
        }
        self::remove_topic_from_pool( $topic['title'] );
        return self::state();
    }

    public static function rest_submit_expert( WP_REST_Request $request ) {
        $project_id = absint( $request['id'] );
        $project = self::get_project( $project_id );
        if ( empty( $project ) ) return new WP_Error( 'not_found', 'Blog project not found.', [ 'status' => 404 ] );

        $questions = is_array( $project['expert_questions'] ?? null ) ? $project['expert_questions'] : [];
        $submitted = is_array( $request->get_param( 'answers' ) ) ? $request->get_param( 'answers' ) : [];
        $answers = [];
        foreach ( array_slice( $submitted, 0, 8 ) as $index => $answer ) {
            $question = isset( $questions[ $index ]['question'] ) ? $questions[ $index ]['question'] : ( $answer['question'] ?? '' );
            $answers[] = [
                'question' => sanitize_text_field( (string) $question ),
                'answer'   => self::limit_textarea( $answer['answer'] ?? '', 6000 ),
            ];
        }
        self::update_project( $project_id, [
            'expert_answers'  => $answers,
            'additional_input' => self::limit_textarea( $request->get_param( 'additional_input' ), 12000 ),
        ] );
        $result = self::advance_pipeline( $project_id );
        if ( is_wp_error( $result ) ) return $result;
        return self::state();
    }

    public static function rest_request_revision( WP_REST_Request $request ) {
        $project_id = absint( $request['id'] );
        $project = self::get_project( $project_id );
        if ( empty( $project ) || empty( $project['package'] ) ) {
            return new WP_Error( 'not_found', 'Generated blog project not found.', [ 'status' => 404 ] );
        }
        $feedback = self::limit_textarea( $request->get_param( 'feedback' ), 12000 );
        if ( '' === trim( $feedback ) ) {
            return new WP_Error( 'missing_feedback', 'Tell Blog Writer what you want changed.', [ 'status' => 400 ] );
        }
        $post_id = absint( $project['wp_post_id'] ?? 0 );
        if ( $post_id && 'future' === get_post_status( $post_id ) ) {
            wp_update_post( [ 'ID' => $post_id, 'post_status' => 'draft' ] );
        }
        $version = absint( $project['version'] ?? 1 ) + 1;
        self::update_project( $project_id, [
            'version'  => $version,
            'feedback' => $feedback,
            'state'    => 'revision_queued',
            'error'    => '',
            'completed_passes' => [],
        ] );
        $payload = self::article_payload( $project_id );
        $payload['article'] = $project['package'];
        $payload['feedback'] = $feedback;
        $result = self::start_project_job( $project_id, 'blog_revision', $payload );
        if ( is_wp_error( $result ) ) return $result;
        return self::state();
    }

    public static function rest_retry_project( WP_REST_Request $request ) {
        $project_id = absint( $request['id'] );
        $project = self::get_project( $project_id );
        if ( empty( $project ) ) {
            return new WP_Error( 'not_found', 'Blog project not found.', [ 'status' => 404 ] );
        }
        if ( 'needs_attention' !== ( $project['state'] ?? '' ) ) {
            return new WP_Error( 'retry_not_available', 'This blog project does not currently need a retry.', [ 'status' => 409 ] );
        }
        if ( ! empty( $project['cloud_job_id'] ) ) {
            return new WP_Error( 'job_in_progress', 'This blog project already has a Cloud job in progress.', [ 'status' => 409 ] );
        }

        $stage = sanitize_key( (string) ( $project['cloud_stage'] ?? '' ) );
        if ( 'blog_expert_questions' === $stage ) {
            $result = self::start_project_job( $project_id, $stage, self::expert_payload( $project_id ) );
        } elseif ( 'blog_source_research' === $stage ) {
            $result = self::start_project_job( $project_id, $stage, self::research_payload( $project_id ) );
        } elseif ( 'blog_competitor_research' === $stage ) {
            $payload = self::research_payload( $project_id );
            $payload['source_research'] = is_array( $project['source_research'] ?? null ) ? $project['source_research'] : [];
            $payload['selected_competitors'] = self::sanitize_competitors( $project['selected_competitors'] ?? [] );
            unset( $payload['expert'] );
            $result = self::start_project_job( $project_id, $stage, $payload );
        } elseif ( 'blog_article' === $stage ) {
            $result = self::start_project_job( $project_id, $stage, self::article_payload( $project_id ) );
        } elseif ( 'blog_editorial_review' === $stage ) {
            $payload = self::article_payload( $project_id );
            $payload['article'] = $project['package'] ?? [];
            $result = self::start_project_job( $project_id, $stage, $payload );
        } elseif ( 'blog_anti_ai_pass' === $stage ) {
            $result = self::start_project_job( $project_id, $stage, [
                'site'                => self::site_context(),
                'topic'               => $project['topic'],
                'expert'              => self::expert_context( $project ),
                'article'             => $project['package'] ?? [],
                'content_preferences' => self::content_preferences(),
            ] );
        } elseif ( 'blog_revision' === $stage ) {
            $payload = self::article_payload( $project_id );
            $payload['article'] = $project['package'] ?? [];
            $payload['feedback'] = (string) ( $project['feedback'] ?? '' );
            $result = self::start_project_job( $project_id, $stage, $payload );
        } elseif ( 'blog_images' === $stage ) {
            $result = self::start_image_job( $project_id );
        } else {
            // Local apply, image import, or scheduling failures have no active
            // Cloud stage. Resume from the first incomplete pipeline step.
            $result = self::advance_pipeline( $project_id );
        }

        if ( is_wp_error( $result ) ) return $result;
        return self::state();
    }

    public static function rest_select_image( WP_REST_Request $request ) {
        $project_id = absint( $request['id'] );
        $project = self::get_project( $project_id );
        $attachment_id = absint( $request->get_param( 'attachment_id' ) );
        $image_ids = array_map( 'absint', is_array( $project['image_ids'] ?? null ) ? $project['image_ids'] : [] );
        if ( ! in_array( $attachment_id, $image_ids, true ) || ! wp_attachment_is_image( $attachment_id ) ) {
            return new WP_Error( 'invalid_image', 'Choose one of the generated image options.', [ 'status' => 400 ] );
        }
        $post_id = absint( $project['wp_post_id'] ?? 0 );
        if ( $post_id ) set_post_thumbnail( $post_id, $attachment_id );
        self::update_project( $project_id, [
            'selected_image_id' => $attachment_id,
            'state'             => 'ready_review',
        ] );
        self::refresh_schema( $project_id );
        return self::state();
    }

    public static function rest_publish( WP_REST_Request $request ) {
        $project_id = absint( $request['id'] );
        $project = self::get_project( $project_id );
        $post_id = absint( $project['wp_post_id'] ?? 0 );
        if ( ! $post_id || ! current_user_can( 'publish_post', $post_id ) ) {
            return new WP_Error( 'cannot_publish', 'This generated blog post cannot be published.', [ 'status' => 403 ] );
        }
        $result = wp_update_post( [ 'ID' => $post_id, 'post_status' => 'publish' ], true );
        if ( is_wp_error( $result ) ) return $result;
        self::update_project( $project_id, [ 'state' => 'published', 'intended_at' => get_post_time( 'c', true, $post_id ) ] );
        self::refresh_schema( $project_id );
        return self::state();
    }

    public static function rest_approve_project( WP_REST_Request $request ) {
        $project_id = absint( $request['id'] );
        $project = self::get_project( $project_id );
        if ( empty( $project ) || 'ready_review' !== ( $project['state'] ?? '' ) ) {
            return new WP_Error( 'approval_not_available', 'This blog is not waiting for approval.', [ 'status' => 409 ] );
        }
        $result = 'expert_auto' === ( $project['mode'] ?? '' )
            ? self::schedule_project( $project_id )
            : self::publish_project_immediately( $project_id );
        if ( is_wp_error( $result ) ) return $result;
        self::record_activity( 'project_approved', 'Blog approved: ' . (string) ( $project['topic']['title'] ?? 'Untitled blog' ), $project_id );
        return self::state();
    }

    public static function rest_delete_project( WP_REST_Request $request ) {
        $project_id = absint( $request['id'] );
        $project = self::get_project( $project_id );
        if ( empty( $project ) ) return new WP_Error( 'not_found', 'Blog project not found.', [ 'status' => 404 ] );
        if ( 'published' === ( $project['state'] ?? '' ) ) {
            return new WP_Error( 'published_delete_blocked', 'Published posts must be managed from the WordPress Posts screen.', [ 'status' => 409 ] );
        }
        $post_id = absint( $project['wp_post_id'] ?? 0 );
        if ( $post_id ) wp_trash_post( $post_id );
        wp_trash_post( $project_id );
        self::record_activity( 'project_deleted', 'Blog project moved to Trash.' );
        return self::state();
    }

    public static function tick() {
        if ( ! cc_seo_operator_terms_accepted() ) return new WP_Error( 'terms_required', 'Accept the Catapult terms before Blog Writer can run.' );
        update_option( self::LAST_TICK_OPTION, gmdate( 'c' ), false );
        if ( '' === self::cloud_token() ) return new WP_Error( 'cloud_required', 'Connect Catapult Cloud before Blog Writer can run.' );

        self::process_catalog_jobs();
        $topic_process = self::process_topic_job();
        if ( is_wp_error( $topic_process ) ) return $topic_process;
        self::process_project_jobs();

        $settings = self::settings();
        if ( in_array( $settings['mode'], [ 'expert_auto', 'full_auto' ], true ) && ! empty( $settings['auto_suggest_topics'] ) ) {
            $topic_result = self::start_topic_scan( false );
            if ( is_wp_error( $topic_result ) ) {
                self::record_activity( 'error', $topic_result->get_error_message() );
                return $topic_result;
            }
        }
        if ( in_array( $settings['mode'], [ 'expert_auto', 'full_auto' ], true ) ) {
            $project_result = self::maintain_automatic_projects();
            if ( is_wp_error( $project_result ) ) return $project_result;
        }
        self::start_catalog_enrichment_jobs();
        self::maybe_refresh_credit_status();
        return true;
    }

    private static function process_catalog_jobs() {
        $jobs = get_option( self::CATALOG_JOBS_OPTION, [] );
        $jobs = is_array( $jobs ) ? $jobs : [];
        foreach ( $jobs as $post_id => $info ) {
            $result = self::cloud_request( 'GET', '/v1/blog/jobs/' . rawurlencode( (string) ( $info['job_id'] ?? '' ) ) );
            if ( is_wp_error( $result ) ) continue;
            $job = $result['job'] ?? [];
            if ( 'completed' === ( $job['status'] ?? '' ) && ! empty( $job['output'] ) ) {
                $post = get_post( absint( $post_id ) );
                if ( $post && 'publish' === $post->post_status ) {
                    $catalog = self::catalog();
                    $current = null;
                    foreach ( $catalog['items'] as $item ) {
                        if ( absint( $item['id'] ) === absint( $post_id ) ) {
                            $current = $item;
                            break;
                        }
                    }
                    if ( $current && hash_equals( (string) $current['source_hash'], (string) ( $info['source_hash'] ?? '' ) ) ) {
                        CC_SEO_Operator_Content_Catalog::store( absint( $post_id ), $current['source_hash'], $job['output'] );
                    }
                }
                self::ack_job( $job['id'] );
                unset( $jobs[ $post_id ] );
            } elseif ( 'failed' === ( $job['status'] ?? '' ) ) {
                unset( $jobs[ $post_id ] );
            }
        }
        update_option( self::CATALOG_JOBS_OPTION, $jobs, false );
    }

    private static function start_catalog_enrichment_jobs() {
        $jobs = get_option( self::CATALOG_JOBS_OPTION, [] );
        $jobs = is_array( $jobs ) ? $jobs : [];
        $open_slots = max( 0, 5 - count( $jobs ) );
        if ( 0 === $open_slots ) return;

        $catalog = self::catalog();
        foreach ( $catalog['items'] as $item ) {
            $post_id = absint( $item['id'] );
            if ( ! empty( $item['catalog_enriched'] ) || isset( $jobs[ $post_id ] ) ) continue;
            $text = self::post_model_text( $post_id );
            if ( '' === $text ) continue;
            $result = self::submit_cloud_job(
                'blog_catalog_enrich',
                [
                    'site' => self::site_context(),
                    'page' => [
                        'id'    => $post_id,
                        'title' => $item['title'],
                        'type'  => $item['type'],
                        'url'   => $item['permalink'],
                    ],
                    'full_page_text' => $text,
                ],
                'catalog:' . $post_id . ':' . $item['source_hash'],
                [ 'wp_post_id' => $post_id, 'title' => $item['title'], 'post_type' => $item['type'] ]
            );
            if ( ! is_wp_error( $result ) ) {
                $jobs[ $post_id ] = [
                    'job_id'      => $result['job']['id'],
                    'source_hash'  => $item['source_hash'],
                ];
                $open_slots--;
                if ( $open_slots <= 0 ) break;
            }
        }
        update_option( self::CATALOG_JOBS_OPTION, $jobs, false );
    }

    private static function start_topic_scan( $force ) {
        $existing = get_option( self::TOPIC_JOB_OPTION, [] );
        if ( ! $force && is_array( $existing ) && ! empty( $existing['job_id'] ) ) return true;
        $topics = get_option( self::TOPICS_OPTION, [] );
        if ( ! $force && is_array( $topics ) && count( $topics ) >= 4 ) return true;

        $catalog = self::catalog();
        if ( empty( $catalog['items'] ) ) return new WP_Error( 'empty_catalog', 'No published pages or posts are available for topic research.' );
        $result = self::submit_cloud_job(
            'blog_topic_candidates',
            [
                'site'            => self::site_context(),
                'catalog'         => self::compact_catalog( $catalog['items'] ),
                'reserved_topics' => self::reserved_topics(),
                'candidate_count' => 8,
                'guidance'        => self::settings()['content_guidance'],
            ],
            'topics:' . gmdate( 'Y-m-d-H' ) . ':' . wp_generate_uuid4(),
            [ 'mode' => self::settings()['mode'] ]
        );
        if ( is_wp_error( $result ) ) {
            self::record_activity( 'error', $result->get_error_message() );
            return $result;
        }
        update_option( self::TOPIC_JOB_OPTION, [ 'job_id' => $result['job']['id'], 'started_at' => gmdate( 'c' ) ], false );
        self::record_activity( 'topic_research', 'Researching new topic opportunities.' );
        return true;
    }

    private static function process_topic_job() {
        $info = get_option( self::TOPIC_JOB_OPTION, [] );
        if ( ! is_array( $info ) || empty( $info['job_id'] ) ) return true;
        $result = self::cloud_request( 'GET', '/v1/blog/jobs/' . rawurlencode( $info['job_id'] ) );
        if ( is_wp_error( $result ) ) {
            self::record_activity( 'error', $result->get_error_message() );
            return $result;
        }
        $job = $result['job'] ?? [];
        if ( 'completed' === ( $job['status'] ?? '' ) && ! empty( $job['output']['candidates'] ) ) {
            $existing = get_option( self::TOPICS_OPTION, [] );
            $approved = array_values( array_filter( is_array( $existing ) ? $existing : [], function( $topic ) {
                return ! empty( $topic['approved'] );
            } ) );
            $seen = [];
            foreach ( $approved as &$topic ) {
                $topic = self::sanitize_topic( $topic );
                $seen[ $topic['key'] ] = true;
            }
            unset( $topic );
            $suggestions = [];
            foreach ( array_slice( $job['output']['candidates'], 0, 12 ) as $candidate ) {
                $topic = self::sanitize_topic( $candidate );
                if ( '' === $topic['title'] || 'high' === $topic['cannibalization_risk'] || isset( $seen[ $topic['key'] ] ) ) continue;
                $topic['approved'] = false;
                $topic['approved_at'] = '';
                $topic['suggested_at'] = gmdate( 'c' );
                $seen[ $topic['key'] ] = true;
                $suggestions[] = $topic;
            }
            update_option( self::TOPICS_OPTION, array_values( array_merge( $approved, $suggestions ) ), false );
            self::ack_job( $job['id'] );
            delete_option( self::TOPIC_JOB_OPTION );
            self::record_activity( 'topics_ready', sprintf( '%d new topic suggestions are ready.', count( $suggestions ) ) );
        } elseif ( 'failed' === ( $job['status'] ?? '' ) ) {
            $message = sanitize_text_field( $job['error'] ?? 'Topic research failed.' );
            update_option( self::TOPIC_JOB_OPTION, [
                'job_id' => '',
                'error'  => $message,
            ], false );
            self::record_activity( 'error', $message );
            return new WP_Error( 'topic_research_failed', $message );
        }
        return true;
    }

    private static function process_project_jobs() {
        foreach ( self::project_ids() as $project_id ) {
            $project = self::get_project( $project_id );
            if ( empty( $project['cloud_job_id'] ) ) continue;
            $result = self::cloud_request( 'GET', '/v1/blog/jobs/' . rawurlencode( $project['cloud_job_id'] ) );
            if ( is_wp_error( $result ) ) continue;
            $job = $result['job'] ?? [];
            if ( 'failed' === ( $job['status'] ?? '' ) ) {
                $stage = sanitize_key( (string) ( $project['cloud_stage'] ?? '' ) );
                $attempts = is_array( $project['stage_attempts'] ?? null ) ? $project['stage_attempts'] : [];
                if ( '' !== $stage ) {
                    $attempts[ $stage ] = absint( $attempts[ $stage ] ?? 0 ) + 1;
                }
                self::update_project( $project_id, [
                    'state'        => 'needs_attention',
                    'error'        => sanitize_text_field( $job['error'] ?? 'Cloud job failed.' ),
                    'cloud_job_id' => '',
                    'stage_attempts' => $attempts,
                ] );
                continue;
            }
            if ( 'completed' !== ( $job['status'] ?? '' ) || empty( $job['output'] ) ) continue;
            $stage = (string) ( $project['cloud_stage'] ?? '' );
            $output = self::sanitize_cloud_output_links( $job['output'] );
            self::update_project( $project_id, [
                'cloud_job_id'  => '',
                'cloud_stage'   => '',
                'credits_used'  => absint( $project['credits_used'] ?? 0 ) + absint( $job['credits_charged'] ?? 0 ),
            ] );
            if ( 'blog_expert_questions' === $stage ) {
                self::update_project( $project_id, [
                    'state'            => 'waiting_expert',
                    'expert_questions' => is_array( $output['questions'] ?? null ) ? $output['questions'] : [],
                ] );
            } elseif ( 'blog_source_research' === $stage ) {
                self::update_project( $project_id, [ 'source_research' => $output ] );
                self::advance_pipeline( $project_id );
            } elseif ( 'blog_competitor_research' === $stage ) {
                self::update_project( $project_id, [ 'competitor_research' => $output ] );
                self::advance_pipeline( $project_id );
            } elseif ( in_array( $stage, [ 'blog_article', 'blog_revision', 'blog_editorial_review', 'blog_anti_ai_pass' ], true ) ) {
                $patch = [ 'package' => $output, 'feedback' => '' ];
                if ( in_array( $stage, [ 'blog_editorial_review', 'blog_anti_ai_pass' ], true ) ) {
                    $passes = is_array( $project['completed_passes'] ?? null ) ? $project['completed_passes'] : [];
                    $passes[] = $stage;
                    $patch['completed_passes'] = array_values( array_unique( $passes ) );
                }
                if ( 'blog_revision' === $stage ) {
                    $patch['completed_passes'] = [];
                    $patch['force_image_regeneration'] = ! empty( $output['regenerate_image'] );
                }
                self::update_project( $project_id, $patch );
                self::advance_pipeline( $project_id );
            } elseif ( 'blog_images' === $stage ) {
                $ids = self::import_images( $project_id, $output['images'] ?? [] );
                if ( is_wp_error( $ids ) ) {
                    self::update_project( $project_id, [ 'state' => 'needs_attention', 'error' => $ids->get_error_message() ] );
                } else {
                    self::update_project( $project_id, [
                        'image_ids' => $ids,
                        'force_image_regeneration' => false,
                    ] );
                    $project = self::get_project( $project_id );
                    if ( 'on_demand' === $project['mode'] && count( $ids ) > 1 ) {
                        self::update_project( $project_id, [ 'state' => 'image_selection' ] );
                    } else {
                        if ( ! empty( $ids[0] ) ) {
                            set_post_thumbnail( absint( $project['wp_post_id'] ), $ids[0] );
                            self::update_project( $project_id, [ 'selected_image_id' => $ids[0] ] );
                        }
                        self::finish_project_after_assets( $project_id );
                    }
                }
            }
            self::ack_job( $job['id'] );
        }
    }

    private static function maintain_automatic_projects() {
        $settings = self::settings();
        if ( ! in_array( $settings['mode'], [ 'expert_auto', 'full_auto' ], true ) ) return true;
        $horizon = time() + absint( $settings['horizon_days'] ) * DAY_IN_SECONDS;
        $active = 0;
        foreach ( self::project_ids() as $project_id ) {
            $project = self::get_project( $project_id );
            $intended = strtotime( (string) ( $project['intended_at'] ?? '' ) );
            if ( in_array( ( $project['mode'] ?? '' ), [ 'expert_auto', 'full_auto' ], true ) && $intended && $intended <= $horizon && 'published' !== ( $project['state'] ?? '' ) ) {
                $active++;
            }
        }
        $target = max( 1, (int) floor( absint( $settings['horizon_days'] ) / max( 7, absint( $settings['cadence_days'] ) ) ) );
        if ( $active >= $target ) return true;

        $pool = get_option( self::TOPICS_OPTION, [] );
        if ( ! is_array( $pool ) || empty( $pool ) ) return true;
        $selected_index = null;
        foreach ( $pool as $index => $candidate ) {
            if ( ! empty( $candidate['approved'] ) ) {
                $selected_index = $index;
                break;
            }
        }
        if ( null === $selected_index && ! empty( $settings['auto_pick_topics'] ) ) $selected_index = array_key_first( $pool );
        if ( null === $selected_index ) return true;

        $topic = self::sanitize_topic( $pool[ $selected_index ] );
        if ( '' === $topic['title'] ) return true;
        $project_id = self::create_project( $topic, $settings['mode'], self::next_slot() );
        if ( ! $project_id ) return new WP_Error( 'project_create_failed', 'WordPress could not create the next blog project.' );
        unset( $pool[ $selected_index ] );
        update_option( self::TOPICS_OPTION, array_values( $pool ), false );
        self::record_activity( 'project_started', 'Started blog: ' . $topic['title'], $project_id );
        $ask_questions = 'expert_auto' === $settings['mode'] && ! empty( $settings['pipeline']['expert_questions'] );
        $result = $ask_questions
            ? self::start_project_job( $project_id, 'blog_expert_questions', self::expert_payload( $project_id ) )
            : self::advance_pipeline( $project_id );
        if ( is_wp_error( $result ) ) {
            self::update_project( $project_id, [ 'state' => 'needs_attention', 'error' => $result->get_error_message() ] );
            return $result;
        }
        return true;
    }

    private static function advance_pipeline( $project_id ) {
        $project = self::get_project( $project_id );
        if ( empty( $project ) ) return new WP_Error( 'not_found', 'Blog project not found.' );
        $pipeline = self::project_pipeline( $project );

        if ( ! empty( $pipeline['source_research'] ) && empty( $project['source_research'] ) ) {
            return self::start_project_job( $project_id, 'blog_source_research', self::research_payload( $project_id ) );
        }
        if ( ! empty( $pipeline['competitor_research'] ) && empty( $project['competitor_research'] ) ) {
            $payload = self::research_payload( $project_id );
            $payload['source_research'] = is_array( $project['source_research'] ?? null ) ? $project['source_research'] : [];
            $payload['selected_competitors'] = self::sanitize_competitors( $project['selected_competitors'] ?? [] );
            unset( $payload['expert'] );
            return self::start_project_job( $project_id, 'blog_competitor_research', $payload );
        }
        if ( empty( $project['package'] ) ) {
            return self::start_project_job( $project_id, 'blog_article', self::article_payload( $project_id ) );
        }

        $passes = is_array( $project['completed_passes'] ?? null ) ? $project['completed_passes'] : [];
        if ( ! empty( $pipeline['editorial_review'] ) && ! in_array( 'blog_editorial_review', $passes, true ) ) {
            $payload = self::article_payload( $project_id );
            $payload['article'] = $project['package'];
            return self::start_project_job( $project_id, 'blog_editorial_review', $payload );
        }
        if ( ! empty( $pipeline['anti_ai_pass'] ) && ! in_array( 'blog_anti_ai_pass', $passes, true ) ) {
            return self::start_project_job( $project_id, 'blog_anti_ai_pass', [
                'site'                => self::site_context(),
                'topic'               => $project['topic'],
                'expert'              => self::expert_context( $project ),
                'article'             => $project['package'],
                'content_preferences' => self::content_preferences(),
            ] );
        }

        $applied = self::apply_article_package( $project_id );
        if ( is_wp_error( $applied ) ) {
            self::update_project( $project_id, [ 'state' => 'needs_attention', 'error' => $applied->get_error_message() ] );
            return $applied;
        }
        $needs_image = ! empty( $pipeline['featured_images'] )
            && ( empty( $project['image_ids'] ) || ! empty( $project['force_image_regeneration'] ) );
        return $needs_image ? self::start_image_job( $project_id ) : self::finish_project_after_assets( $project_id );
    }

    private static function start_image_job( $project_id ) {
        $project = self::get_project( $project_id );
        $package = is_array( $project['package'] ?? null ) ? $project['package'] : [];
        $prompts = is_array( $package['image_prompts'] ?? null ) ? $package['image_prompts'] : [];
        $count = 'on_demand' === ( $project['mode'] ?? '' ) ? 3 : 1;
        if ( empty( $prompts ) ) {
            $prompts = [ 'Editorial landscape image for ' . ( $package['title'] ?? $project['topic']['title'] ) . ', no text, logos, or trademarks' ];
        }
        while ( count( $prompts ) < $count ) $prompts[] = $prompts[0];
        return self::start_project_job( $project_id, 'blog_images', [
            'title'   => $package['title'] ?? $project['topic']['title'],
            'prompts' => array_slice( $prompts, 0, $count ),
            'count'   => $count,
            'size'    => '1536x1024',
            'quality' => 'medium',
            'format'  => 'webp',
        ] );
    }

    private static function start_project_job( $project_id, $stage, array $payload ) {
        $project = self::get_project( $project_id );
        if ( empty( $project ) ) return new WP_Error( 'not_found', 'Blog project not found.' );
        $version = max( 1, absint( $project['version'] ?? 1 ) );
        $attempts = is_array( $project['stage_attempts'] ?? null ) ? $project['stage_attempts'] : [];
        $attempt = absint( $attempts[ $stage ] ?? 0 );
        $idempotency_key = 'project:' . $project_id . ':' . $stage . ':v' . $version;
        if ( $attempt > 0 ) $idempotency_key .= ':retry' . $attempt;
        $result = self::submit_cloud_job(
            $stage,
            $payload,
            $idempotency_key,
            [
                'project_id'      => $project_id,
                'project_version' => $version,
                'mode'            => $project['mode'],
                'title'           => $project['topic']['title'],
            ]
        );
        if ( is_wp_error( $result ) ) {
            self::update_project( $project_id, [
                'state'        => 'needs_attention',
                'error'        => $result->get_error_message(),
                'cloud_job_id' => '',
                'cloud_stage'  => $stage,
            ] );
            self::record_activity( 'error', $result->get_error_message(), $project_id );
            return $result;
        }
        $state = [
            'blog_expert_questions' => 'generating_questions',
            'blog_source_research'  => 'researching_sources',
            'blog_competitor_research' => 'researching_competitors',
            'blog_article'          => 'writing',
            'blog_editorial_review' => 'editorial_review',
            'blog_anti_ai_pass'     => 'natural_writing_edit',
            'blog_revision'         => 'revising',
            'blog_images'           => 'generating_images',
        ][ $stage ] ?? 'generating';
        self::update_project( $project_id, [
            'cloud_job_id' => $result['job']['id'],
            'cloud_stage'  => $stage,
            'state'        => $state,
            'error'        => '',
        ] );
        self::record_activity( 'project_working', self::stage_activity_label( $stage, $project['topic']['title'] ?? '' ), $project_id );
        return $result;
    }

    private static function article_payload( $project_id ) {
        $project = self::get_project( $project_id );
        return [
            'site'    => self::site_context(),
            'topic'   => $project['topic'],
            'catalog' => self::compact_catalog(
                self::catalog()['items'],
                ( $project['topic']['title'] ?? '' ) . ' ' . ( $project['topic']['angle'] ?? '' ),
                60
            ),
            'expert'  => self::expert_context( $project ),
            'content_preferences' => self::content_preferences(),
            'existing_post' => absint( $project['wp_post_id'] ?? 0 ) ? [
                'id'  => absint( $project['wp_post_id'] ),
                'url' => get_permalink( absint( $project['wp_post_id'] ) ),
            ] : [],
            'source_research' => is_array( $project['source_research'] ?? null ) ? $project['source_research'] : [],
            'competitor_research' => is_array( $project['competitor_research'] ?? null ) ? $project['competitor_research'] : [],
        ];
    }

    private static function research_payload( $project_id ) {
        $project = self::get_project( $project_id );
        return [
            'site'     => self::site_context(),
            'topic'    => $project['topic'],
            'catalog'  => self::compact_catalog(
                self::catalog()['items'],
                ( $project['topic']['title'] ?? '' ) . ' ' . ( $project['topic']['angle'] ?? '' ),
                60
            ),
            'expert'   => self::expert_context( $project ),
            'guidance' => self::settings()['content_guidance'],
        ];
    }

    private static function expert_context( array $project ) {
        return [
            'answers'          => is_array( $project['expert_answers'] ?? null ) ? $project['expert_answers'] : [],
            'additional_input' => (string) ( $project['additional_input'] ?? '' ),
        ];
    }

    private static function content_preferences() {
        $settings = self::settings();
        return [
            'guidance'      => $settings['content_guidance'],
            'styling_guide' => $settings['styling_guide'],
            'language'      => get_bloginfo( 'language' ),
        ];
    }

    private static function expert_payload( $project_id ) {
        $project = self::get_project( $project_id );
        return [
            'site'     => self::site_context(),
            'topic'    => $project['topic'],
            'catalog'  => self::compact_catalog(
                self::catalog()['items'],
                ( $project['topic']['title'] ?? '' ) . ' ' . ( $project['topic']['angle'] ?? '' ),
                40
            ),
            'guidance' => self::settings()['content_guidance'],
        ];
    }

    private static function apply_article_package( $project_id ) {
        $project = self::get_project( $project_id );
        $package = is_array( $project['package'] ?? null ) ? self::sanitize_cloud_output_links( $project['package'] ) : [];
        if ( empty( $package['title'] ) || empty( $package['content_html'] ) ) {
            return new WP_Error( 'invalid_package', 'The generated article package is incomplete.' );
        }
        $post_id = absint( $project['wp_post_id'] ?? 0 );
        $postarr = [
            'post_title'   => sanitize_text_field( $package['title'] ),
            'post_name'    => sanitize_title( $package['slug'] ?? $package['title'] ),
            'post_excerpt' => sanitize_textarea_field( $package['excerpt'] ?? '' ),
            'post_content' => wp_kses_post( $package['content_html'] ),
            'post_status'  => 'draft',
            'post_type'    => 'post',
            'post_author'  => self::author_id(),
        ];
        if ( $post_id ) $postarr['ID'] = $post_id;
        $result = wp_insert_post( $postarr, true );
        if ( is_wp_error( $result ) ) return $result;
        $post_id = absint( $result );
        self::update_project( $project_id, [ 'wp_post_id' => $post_id ] );
        update_post_meta( $post_id, '_ccseo_blog_project_id', $project_id );
        $pipeline = self::project_pipeline( $project );
        if ( ! empty( $pipeline['seo_finishing'] ) ) {
            update_post_meta( $post_id, '_yoast_wpseo_focuskw', sanitize_text_field( $package['focus_keyphrase'] ?? '' ) );
            update_post_meta( $post_id, '_yoast_wpseo_title', sanitize_text_field( $package['seo_title'] ?? '' ) );
            update_post_meta( $post_id, '_yoast_wpseo_metadesc', sanitize_text_field( $package['meta_description'] ?? '' ) );
        }
        update_post_meta( $post_id, '_ccseo_blog_sources', self::sanitize_sources( $package['sources'] ?? [] ) );
        update_post_meta( $post_id, '_ccseo_blog_research_summary', sanitize_textarea_field( $package['research_summary'] ?? '' ) );

        self::set_terms( $post_id, 'category', $package['category_names'] ?? [] );
        self::set_terms( $post_id, 'post_tag', $package['tag_names'] ?? [] );
        self::refresh_schema( $project_id );
        return $post_id;
    }

    private static function finish_project_after_assets( $project_id ) {
        $project = self::get_project( $project_id );
        self::refresh_schema( $project_id );
        if ( 'full_auto' === ( $project['mode'] ?? '' ) ) {
            $result = self::schedule_project( $project_id );
            if ( is_wp_error( $result ) ) {
                self::update_project( $project_id, [ 'state' => 'needs_attention', 'error' => $result->get_error_message() ] );
            }
        } else {
            self::update_project( $project_id, [ 'state' => 'ready_review' ] );
            self::record_activity( 'needs_user', 'Draft ready for approval: ' . (string) ( $project['topic']['title'] ?? 'Untitled blog' ), $project_id );
        }
    }

    private static function publish_project_immediately( $project_id ) {
        $project = self::get_project( $project_id );
        $post_id = absint( $project['wp_post_id'] ?? 0 );
        if ( ! $post_id ) return new WP_Error( 'missing_post', 'Generated WordPress post is missing.' );
        $published = wp_update_post( [
            'ID'          => $post_id,
            'post_status' => 'publish',
        ], true );
        if ( is_wp_error( $published ) ) return $published;
        self::update_project( $project_id, [
            'state'       => 'published',
            'intended_at' => get_post_time( 'c', true, $post_id ),
            'error'       => '',
        ] );
        self::refresh_schema( $project_id );
        return $post_id;
    }

    private static function schedule_project( $project_id ) {
        $project = self::get_project( $project_id );
        $post_id = absint( $project['wp_post_id'] ?? 0 );
        if ( ! $post_id ) return new WP_Error( 'missing_post', 'Generated WordPress post is missing.' );
        $intended = (string) ( $project['intended_at'] ?? '' );
        $review_cutoff = time() + absint( self::settings()['review_days'] ) * DAY_IN_SECONDS;
        if ( ! $intended || strtotime( $intended ) < $review_cutoff ) {
            $intended = self::next_slot( $project_id );
            self::update_project( $project_id, [ 'intended_at' => $intended ] );
        }
        $local = get_date_from_gmt( gmdate( 'Y-m-d H:i:s', strtotime( $intended ) ), 'Y-m-d H:i:s' );
        $result = wp_update_post( [
            'ID'            => $post_id,
            'post_status'   => 'future',
            'post_date'     => $local,
            'post_date_gmt' => gmdate( 'Y-m-d H:i:s', strtotime( $intended ) ),
            'edit_date'     => true,
        ], true );
        if ( is_wp_error( $result ) ) return $result;
        self::update_project( $project_id, [ 'state' => 'scheduled' ] );
        self::refresh_schema( $project_id );
        return $post_id;
    }

    private static function import_images( $project_id, $images ) {
        if ( ! is_array( $images ) || empty( $images ) ) return new WP_Error( 'missing_images', 'The image job returned no images.' );
        require_once ABSPATH . 'wp-admin/includes/image.php';
        $project = self::get_project( $project_id );
        $post_id = absint( $project['wp_post_id'] ?? 0 );
        $title = sanitize_file_name( $project['package']['slug'] ?? $project['topic']['title'] ?? 'blog-image' );
        $ids = [];
        foreach ( array_slice( $images, 0, 3 ) as $index => $image ) {
            $bytes = base64_decode( (string) ( $image['b64_json'] ?? '' ), true );
            if ( false === $bytes || '' === $bytes ) continue;
            $format = sanitize_key( (string) ( $image['format'] ?? 'webp' ) );
            if ( ! in_array( $format, [ 'png', 'jpeg', 'webp' ], true ) ) $format = 'webp';
            $extension = 'jpeg' === $format ? 'jpg' : $format;
            $filename = $title . '-' . ( $index + 1 ) . '.' . $extension;
            $upload = wp_upload_bits( $filename, null, $bytes );
            if ( ! empty( $upload['error'] ) ) continue;
            $attachment_id = wp_insert_attachment( [
                'post_mime_type' => (string) ( $image['mime_type'] ?? 'image/' . $format ),
                'post_title'     => sanitize_text_field( $project['package']['title'] ?? $project['topic']['title'] ),
                'post_content'   => '',
                'post_status'    => 'inherit',
            ], $upload['file'], $post_id, true );
            if ( is_wp_error( $attachment_id ) ) continue;
            wp_update_attachment_metadata( $attachment_id, wp_generate_attachment_metadata( $attachment_id, $upload['file'] ) );
            update_post_meta( $attachment_id, '_wp_attachment_image_alt', sanitize_text_field( $project['package']['title'] ?? $project['topic']['title'] ) );
            update_post_meta( $attachment_id, '_ccseo_blog_generated_image', $project_id );
            $ids[] = absint( $attachment_id );
        }
        return ! empty( $ids ) ? $ids : new WP_Error( 'image_import_failed', 'WordPress could not import the generated image files.' );
    }

    private static function refresh_schema( $project_id ) {
        $project = self::get_project( $project_id );
        $post_id = absint( $project['wp_post_id'] ?? 0 );
        if ( empty( self::project_pipeline( $project )['seo_finishing'] ) ) {
            if ( $post_id ) delete_post_meta( $post_id, self::SCHEMA_META );
            return;
        }
        $package = is_array( $project['package'] ?? null ) ? $project['package'] : [];
        $post = $post_id ? get_post( $post_id ) : null;
        if ( ! $post || empty( $package ) ) return;
        $author = get_userdata( $post->post_author );
        $image_id = absint( $project['selected_image_id'] ?? get_post_thumbnail_id( $post_id ) );
        $image_url = $image_id ? wp_get_attachment_image_url( $image_id, 'full' ) : '';
        $schema = [
            '@context'         => 'https://schema.org',
            '@type'            => 'BlogPosting',
            '@id'              => get_permalink( $post_id ) . '#blogposting',
            'headline'         => get_the_title( $post_id ),
            'description'      => sanitize_text_field( $package['jsonld']['description'] ?? $package['excerpt'] ?? '' ),
            'keywords'         => implode( ', ', array_map( 'sanitize_text_field', is_array( $package['jsonld']['keywords'] ?? null ) ? $package['jsonld']['keywords'] : [] ) ),
            'wordCount'        => absint( $package['word_count'] ?? str_word_count( wp_strip_all_tags( $post->post_content ) ) ),
            'inLanguage'       => get_bloginfo( 'language' ),
            'datePublished'    => get_post_time( 'c', true, $post ),
            'dateModified'     => get_post_modified_time( 'c', true, $post ),
            'mainEntityOfPage' => [ '@type' => 'WebPage', '@id' => get_permalink( $post_id ) ],
            'author'           => [
                '@type' => 'Person',
                'name'  => $author ? $author->display_name : get_bloginfo( 'name' ),
            ],
            'publisher'        => [
                '@type' => 'Organization',
                'name'  => get_bloginfo( 'name' ),
                'url'   => home_url( '/' ),
            ],
        ];
        if ( $image_url ) $schema['image'] = [ $image_url ];
        update_post_meta( $post_id, self::SCHEMA_META, $schema );
    }

    public static function render_standalone_schema() {
        if ( ! is_singular( 'post' ) || self::yoast_active() ) return;
        $schema = get_post_meta( get_queried_object_id(), self::SCHEMA_META, true );
        if ( is_array( $schema ) && ! empty( $schema['@type'] ) ) {
            echo "\n<script type=\"application/ld+json\" id=\"ccseo-blog-operator-schema\">";
            echo wp_json_encode( $schema, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT );
            echo "</script>\n";
        }
    }

    public static function filter_yoast_schema_graph( $graph, $context ) {
        $post_id = isset( $context->post ) && $context->post instanceof WP_Post ? $context->post->ID : get_queried_object_id();
        $schema = $post_id ? get_post_meta( $post_id, self::SCHEMA_META, true ) : [];
        if ( ! is_array( $schema ) || empty( $schema['@type'] ) ) return $graph;
        $filtered = [];
        foreach ( is_array( $graph ) ? $graph : [] as $piece ) {
            if ( ! is_array( $piece ) ) {
                $filtered[] = $piece;
                continue;
            }
            $types = is_array( $piece['@type'] ?? null ) ? $piece['@type'] : [ $piece['@type'] ?? '' ];
            if ( array_intersect( $types, [ 'Article', 'BlogPosting', 'NewsArticle' ] ) ) continue;
            $filtered[] = $piece;
        }
        $filtered[] = $schema;
        return $filtered;
    }

    private static function state() {
        $projects = [];
        foreach ( self::project_ids() as $project_id ) {
            $project = self::get_project( $project_id );
            if ( empty( $project ) ) continue;
            $post_id = absint( $project['wp_post_id'] ?? 0 );
            if ( $post_id && 'publish' === get_post_status( $post_id ) && 'published' !== $project['state'] ) {
                self::update_project( $project_id, [ 'state' => 'published' ] );
                $project['state'] = 'published';
            }
            $projects[] = self::public_project( $project_id, $project );
        }
        usort( $projects, function( $left, $right ) {
            return strcmp( (string) ( $right['post_date'] ?? '' ), (string) ( $left['post_date'] ?? '' ) );
        } );
        $catalog = self::catalog();
        $topic_job = get_option( self::TOPIC_JOB_OPTION, [] );
        $settings = self::settings();
        $credit_status = get_option( self::CREDIT_STATUS_OPTION, [] );
        $topics = array_values( array_map( [ __CLASS__, 'sanitize_topic' ], is_array( get_option( self::TOPICS_OPTION, [] ) ) ? get_option( self::TOPICS_OPTION, [] ) : [] ) );
        return [
            'settings'      => $settings,
            'connected'     => '' !== self::cloud_token(),
            'topics'        => $topics,
            'topic_job'     => is_array( $topic_job ) ? $topic_job : [],
            'projects'      => $projects,
            'planning'      => self::planning_status( $settings, $topics, $projects ),
            'worker'        => self::worker_status( $settings, $topic_job, $projects ),
            'catalog'       => [
                'total'    => absint( $catalog['counts']['total'] ?? 0 ),
                'ready'    => absint( $catalog['counts']['ready'] ?? 0 ),
                'enriched' => absint( $catalog['counts']['enriched'] ?? 0 ),
            ],
            'last_tick'     => (string) get_option( self::LAST_TICK_OPTION, '' ),
            'next_tick'     => wp_next_scheduled( self::CRON_HOOK ) ? gmdate( 'c', wp_next_scheduled( self::CRON_HOOK ) ) : '',
            'wp_cron_disabled' => defined( 'DISABLE_WP_CRON' ) && DISABLE_WP_CRON,
            'credit_estimates' => self::credit_estimates(),
            'credit_status' => is_array( $credit_status ) && ! empty( $credit_status ) ? [
                'checked_at'       => sanitize_text_field( (string) ( $credit_status['checked_at'] ?? '' ) ),
                'balance_credits'  => absint( $credit_status['balance_credits'] ?? 0 ),
                'required_credits' => absint( $credit_status['required_credits'] ?? 0 ),
                'shortfall_credits' => absint( $credit_status['shortfall_credits'] ?? 0 ),
            ] : [],
        ];
    }

    private static function public_project( $project_id, array $project ) {
        $post_id = absint( $project['wp_post_id'] ?? 0 );
        $image_ids = array_map( 'absint', is_array( $project['image_ids'] ?? null ) ? $project['image_ids'] : [] );
        $action = self::project_next_action( $project );
        $progress = self::project_progress( $project );
        return [
            'id'               => $project_id,
            'mode'             => $project['mode'],
            'state'            => $project['state'],
            'generated'        => ! empty( $project['package'] ) && $post_id > 0,
            'topic'            => $project['topic'],
            'post_date'        => $project['intended_at'] ?: ( $post_id ? get_post_time( 'c', true, $post_id ) : get_post_time( 'c', true, $project_id ) ),
            'wp_post_id'       => $post_id,
            'post_status'      => $post_id ? get_post_status( $post_id ) : '',
            'edit_url'         => $post_id ? get_edit_post_link( $post_id, 'raw' ) : '',
            'preview_url'      => $post_id ? get_preview_post_link( $post_id ) : '',
            'view_url'         => $post_id ? get_permalink( $post_id ) : '',
            'expert_questions' => self::sanitize_cloud_output_links( $project['expert_questions'] ?? [] ),
            'additional_input' => $project['additional_input'] ?? '',
            'image_ids'        => $image_ids,
            'images'           => array_values( array_filter( array_map( function( $id ) {
                $url = wp_get_attachment_image_url( $id, 'medium_large' );
                return $url ? [ 'id' => $id, 'url' => $url ] : null;
            }, $image_ids ) ) ),
            'selected_image_id' => absint( $project['selected_image_id'] ?? 0 ),
            'error'             => (string) ( $project['error'] ?? '' ),
            'can_retry'         => 'needs_attention' === ( $project['state'] ?? '' ) && empty( $project['cloud_job_id'] ),
            'retry_stage'       => sanitize_key( (string) ( $project['cloud_stage'] ?? '' ) ),
            'credits_used'      => absint( $project['credits_used'] ?? 0 ),
            'change_summary'    => (string) ( $project['package']['change_summary'] ?? '' ),
            'created_at'        => (string) ( $project['created_at'] ?? '' ),
            'updated_at'        => (string) ( $project['updated_at'] ?? '' ),
            'needs_user_action' => ! empty( $action['needs_user'] ),
            'next_action'       => $action,
            'progress'          => $progress,
        ];
    }

    private static function project_next_action( array $project ) {
        $state = (string) ( $project['state'] ?? '' );
        if ( 'needs_attention' === $state ) return [ 'needs_user' => true, 'type' => 'retry', 'label' => 'Retry this stage' ];
        if ( 'waiting_expert' === $state ) return [ 'needs_user' => true, 'type' => 'expert', 'label' => 'Answer expert questions' ];
        if ( 'image_selection' === $state ) return [ 'needs_user' => true, 'type' => 'image', 'label' => 'Choose a featured image' ];
        if ( 'ready_review' === $state ) return [ 'needs_user' => true, 'type' => 'review', 'label' => 'Review and approve draft' ];
        return [ 'needs_user' => false, 'type' => '', 'label' => '' ];
    }

    private static function project_progress( array $project ) {
        $state = (string) ( $project['state'] ?? 'queued' );
        $steps = [
            'queued' => 1, 'generating_questions' => 1, 'waiting_expert' => 1,
            'researching_sources' => 2, 'researching_competitors' => 3,
            'researching' => 3, 'writing' => 4, 'editorial_review' => 5,
            'natural_writing_edit' => 6, 'revision_queued' => 6, 'revising' => 6,
            'generating_images' => 7, 'image_selection' => 7, 'ready_review' => 7,
            'scheduled' => 7, 'published' => 7, 'needs_attention' => 1,
        ];
        $current = absint( $steps[ $state ] ?? 1 );
        if ( 'needs_attention' === $state ) {
            $stage_steps = [
                'blog_expert_questions' => 1, 'blog_source_research' => 2,
                'blog_competitor_research' => 3, 'blog_article' => 4,
                'blog_editorial_review' => 5, 'blog_anti_ai_pass' => 6,
                'blog_revision' => 6, 'blog_images' => 7,
            ];
            $current = absint( $stage_steps[ $project['cloud_stage'] ?? '' ] ?? 1 );
        }
        return [ 'current' => max( 1, min( 7, $current ) ), 'total' => 7 ];
    }

    private static function planning_status( array $settings, array $topics, array $projects ) {
        $automatic = in_array( $settings['mode'], [ 'expert_auto', 'full_auto' ], true );
        $target = $automatic ? max( 1, (int) floor( absint( $settings['horizon_days'] ) / max( 7, absint( $settings['cadence_days'] ) ) ) ) : 0;
        $horizon = time() + absint( $settings['horizon_days'] ) * DAY_IN_SECONDS;
        $active = 0;
        foreach ( $projects as $project ) {
            $intended = strtotime( (string) ( $project['post_date'] ?? '' ) );
            if ( $automatic && 'published' !== ( $project['state'] ?? '' ) && $intended && $intended <= $horizon ) $active++;
        }
        $approved = count( array_filter( $topics, function( $topic ) { return ! empty( $topic['approved'] ); } ) );
        return [
            'target'             => $target,
            'active'             => $active,
            'approved'           => $approved,
            'approvals_needed'   => max( 0, $target - $active - $approved ),
            'suggested'          => max( 0, count( $topics ) - $approved ),
        ];
    }

    private static function worker_status( array $settings, $topic_job, array $projects ) {
        foreach ( $projects as $project ) {
            if ( ! empty( $project['needs_user_action'] ) ) {
                return [
                    'kind'       => 'attention',
                    'label'      => (string) ( $project['next_action']['label'] ?? 'Needs attention' ),
                    'detail'     => (string) ( $project['topic']['title'] ?? 'Untitled blog' ),
                    'project_id' => absint( $project['id'] ?? 0 ),
                    'updated_at' => (string) ( $project['updated_at'] ?? '' ),
                ];
            }
        }
        $recorded = get_option( self::ACTIVITY_OPTION, [] );
        if ( is_array( $recorded ) && 'error' === ( $recorded['kind'] ?? '' ) ) return $recorded;
        if ( is_array( $topic_job ) && ! empty( $topic_job['job_id'] ) ) {
            return [ 'kind' => 'working', 'label' => 'Researching new topic opportunities', 'detail' => 'Reviewing site coverage and competing content.', 'updated_at' => (string) ( $topic_job['started_at'] ?? '' ) ];
        }
        $working_states = [ 'queued', 'generating_questions', 'researching_sources', 'researching_competitors', 'researching', 'writing', 'editorial_review', 'natural_writing_edit', 'generating_images', 'revision_queued', 'revising' ];
        foreach ( $projects as $project ) {
            if ( in_array( $project['state'] ?? '', $working_states, true ) ) {
                return [
                    'kind'       => 'working',
                    'label'      => self::state_activity_label( $project['state'] ?? '' ),
                    'detail'     => (string) ( $project['topic']['title'] ?? 'Untitled blog' ),
                    'project_id' => absint( $project['id'] ?? 0 ),
                    'updated_at' => (string) ( $project['updated_at'] ?? '' ),
                ];
            }
        }
        if ( is_array( $recorded ) && ! empty( $recorded['label'] ) ) return $recorded;
        if ( in_array( $settings['mode'], [ 'expert_auto', 'full_auto' ], true ) ) {
            return [ 'kind' => 'idle', 'label' => 'Automation is active', 'detail' => 'Blog Writer is waiting for the next eligible topic or publishing slot.', 'updated_at' => (string) get_option( self::LAST_TICK_OPTION, '' ) ];
        }
        return [ 'kind' => 'idle', 'label' => 'Ready when you are', 'detail' => 'Create a blog on demand or enable an automatic mode.', 'updated_at' => (string) get_option( self::LAST_TICK_OPTION, '' ) ];
    }

    private static function state_activity_label( $state ) {
        $labels = [
            'queued' => 'Preparing blog project', 'generating_questions' => 'Researching expert questions',
            'researching_sources' => 'Researching authoritative sources', 'researching_competitors' => 'Comparing competing coverage',
            'researching' => 'Researching the article', 'writing' => 'Writing the draft',
            'editorial_review' => 'Running editorial review', 'natural_writing_edit' => 'Refining the writing',
            'generating_images' => 'Generating the featured image', 'revision_queued' => 'Preparing requested revisions',
            'revising' => 'Revising the draft',
        ];
        return (string) ( $labels[ $state ] ?? 'Moving the blog pipeline forward' );
    }

    private static function stage_activity_label( $stage, $title = '' ) {
        $states = [
            'blog_expert_questions' => 'Researching expert questions', 'blog_source_research' => 'Researching authoritative sources',
            'blog_competitor_research' => 'Comparing competing coverage', 'blog_article' => 'Writing the draft',
            'blog_editorial_review' => 'Running editorial review', 'blog_anti_ai_pass' => 'Refining the writing',
            'blog_revision' => 'Revising the draft', 'blog_images' => 'Generating the featured image',
        ];
        return (string) ( $states[ $stage ] ?? 'Working on blog' ) . ( '' !== $title ? ': ' . $title : '' );
    }

    private static function record_activity( $kind, $message, $project_id = 0 ) {
        update_option( self::ACTIVITY_OPTION, [
            'kind'       => sanitize_key( (string) $kind ),
            'label'      => sanitize_text_field( (string) $message ),
            'detail'     => '',
            'project_id' => absint( $project_id ),
            'updated_at' => gmdate( 'c' ),
        ], false );
    }

    private static function create_project( array $topic, $mode, $intended_at = '' ) {
        $project_id = wp_insert_post( [
            'post_type'   => self::PROJECT_TYPE,
            'post_status' => 'private',
            'post_title'  => $topic['title'],
            'post_author' => self::author_id(),
        ] );
        $settings = self::settings();
        update_post_meta( $project_id, self::PROJECT_META, [
            'mode'              => $mode,
            'state'             => 'queued',
            'topic'             => $topic,
            'intended_at'       => $intended_at,
            'cloud_job_id'      => '',
            'cloud_stage'       => '',
            'package'           => [],
            'pipeline'          => $settings['pipeline'],
            'selected_competitors' => self::competitors(),
            'source_research'   => [],
            'competitor_research' => [],
            'completed_passes'  => [],
            'expert_questions'  => [],
            'expert_answers'    => [],
            'additional_input'  => '',
            'wp_post_id'        => 0,
            'image_ids'         => [],
            'selected_image_id' => 0,
            'force_image_regeneration' => false,
            'error'             => '',
            'feedback'          => '',
            'version'           => 1,
            'stage_attempts'    => [],
            'credits_used'      => 0,
            'created_at'        => gmdate( 'c' ),
            'updated_at'        => gmdate( 'c' ),
        ] );
        return absint( $project_id );
    }

    private static function get_project( $project_id ) {
        $post = get_post( $project_id );
        if ( ! $post || self::PROJECT_TYPE !== $post->post_type ) return [];
        $data = get_post_meta( $project_id, self::PROJECT_META, true );
        return is_array( $data ) ? $data : [];
    }

    private static function update_project( $project_id, array $patch ) {
        $data = self::get_project( $project_id );
        if ( empty( $data ) ) return false;
        $data = array_merge( $data, $patch, [ 'updated_at' => gmdate( 'c' ) ] );
        update_post_meta( $project_id, self::PROJECT_META, $data );
        return true;
    }

    private static function competitors() {
        return self::sanitize_competitors( get_option( self::COMPETITORS_OPTION, [] ) );
    }

    private static function competitor_settings_state( $discovery = null ) {
        $connected = self::cloud_connected();
        $competitors = self::competitors();
        if ( $connected && null === $discovery ) {
            $discovery = self::cloud_request( 'GET', '/v1/competitors/discovery' );
        }
        if ( is_wp_error( $discovery ) ) {
            $discovery = [
                'eligible' => false,
                'used'     => false,
                'status'   => 'unavailable',
                'error'    => $discovery->get_error_message(),
            ];
        } elseif ( ! is_array( $discovery ) ) {
            $discovery = [
                'eligible' => false,
                'used'     => false,
                'status'   => $connected ? 'loading' : 'disconnected',
                'error'    => '',
            ];
        }

        $discovered = self::sanitize_competitors( $discovery['competitors'] ?? [] );
        $discovery_job_id = sanitize_text_field( (string) ( $discovery['job_id'] ?? '' ) );
        $imported_job_id = sanitize_text_field( (string) get_option( self::COMPETITOR_DISCOVERY_IMPORTED_OPTION, '' ) );
        if ( ! empty( $discovered ) && ! empty( $discovery['used'] ) && '' !== $discovery_job_id && ! hash_equals( $imported_job_id, $discovery_job_id ) ) {
            $competitors = self::sanitize_competitors( array_merge( $competitors, $discovered ) );
            update_option( self::COMPETITORS_OPTION, $competitors, false );
            update_option( self::COMPETITOR_DISCOVERY_IMPORTED_OPTION, $discovery_job_id, false );
        }
        return [
            'connected'   => $connected,
            'competitors' => $competitors,
            'max'         => self::MAX_COMPETITORS,
            'discovery'   => [
                'eligible' => ! empty( $discovery['eligible'] ),
                'used'     => ! empty( $discovery['used'] ),
                'status'   => sanitize_key( (string) ( $discovery['status'] ?? ( $connected ? 'loading' : 'disconnected' ) ) ),
                'job_id'   => $discovery_job_id,
                'error'    => sanitize_text_field( (string) ( $discovery['error'] ?? '' ) ),
            ],
        ];
    }

    private static function sanitize_competitors( $value ) {
        $items = is_array( $value ) ? $value : [];
        $sanitized = [];
        $hosts = [];
        foreach ( $items as $item ) {
            if ( ! is_array( $item ) ) continue;
            $name = sanitize_text_field( (string) ( $item['name'] ?? $item['site_name'] ?? '' ) );
            $name = function_exists( 'mb_substr' ) ? mb_substr( $name, 0, 160 ) : substr( $name, 0, 160 );
            $url = esc_url_raw( (string) ( $item['url'] ?? '' ), [ 'http', 'https' ] );
            $host = strtolower( (string) wp_parse_url( $url, PHP_URL_HOST ) );
            if ( '' === $name || '' === $url || '' === $host || in_array( $host, $hosts, true ) ) continue;
            $hosts[] = $host;
            $sanitized[] = [ 'name' => $name, 'url' => $url ];
            if ( count( $sanitized ) >= self::MAX_COMPETITORS ) break;
        }
        return $sanitized;
    }

    private static function project_ids() {
        return get_posts( [
            'post_type'      => self::PROJECT_TYPE,
            'post_status'    => 'private',
            'posts_per_page' => 200,
            'orderby'        => 'date',
            'order'          => 'DESC',
            'fields'         => 'ids',
        ] );
    }

    private static function submit_cloud_job( $stage, array $payload, $idempotency_key, array $context = [] ) {
        return self::cloud_request( 'POST', '/v1/blog/jobs', [
            'stage'           => $stage,
            'payload'         => $payload,
            'idempotency_key' => $idempotency_key,
            'client_context'  => $context,
        ] );
    }

    private static function cloud_request( $method, $path, array $body = [] ) {
        $token = self::cloud_token();
        if ( '' === $token ) return new WP_Error( 'cloud_required', 'Connect Catapult Cloud before using Blog Writer.' );
        $base = untrailingslashit( CC_SEO_OPERATOR_API_BASE );
        if ( 0 !== strpos( $base, 'https://' ) ) {
            return new WP_Error( 'insecure_cloud_url', 'Catapult Cloud requires HTTPS.' );
        }
        $args = [
            'method'      => $method,
            'timeout'     => 25,
            'redirection' => 2,
            'headers'     => [
                'Authorization' => 'Bearer ' . $token,
                'Accept'        => 'application/json',
                'Content-Type'  => 'application/json',
            ],
        ];
        if ( 'GET' !== $method ) $args['body'] = wp_json_encode( $body );
        $response = wp_safe_remote_request( $base . $path, $args );
        if ( is_wp_error( $response ) ) return $response;
        $status = wp_remote_retrieve_response_code( $response );
        $data = json_decode( wp_remote_retrieve_body( $response ), true );
        $data = is_array( $data ) ? $data : [];
        if ( $status < 200 || $status >= 300 ) {
            return new WP_Error( 'cloud_error', self::cloud_error_message( $method, $path, $body, $status, $data ), [ 'status' => $status ] );
        }
        return $data;
    }

    private static function cloud_error_message( $method, $path, array $body, $status, array $data ) {
        $raw = sanitize_text_field( (string) ( $data['error'] ?? $data['message'] ?? '' ) );
        $generic_not_found = 404 === (int) $status && ( '' === $raw || in_array( strtolower( rtrim( $raw, '.' ) ), [ 'not found', 'page not found' ], true ) );
        $operation = 'contacting Catapult Cloud';

        if ( 'POST' === $method && '/v1/blog/jobs' === $path ) {
            $stage = sanitize_key( (string) ( $body['stage'] ?? '' ) );
            $labels = [
                'blog_topic_candidates'     => 'starting topic research',
                'blog_expert_questions'     => 'starting expert-question research',
                'blog_source_research'      => 'starting authoritative source research',
                'blog_competitor_research'  => 'starting competitor research',
                'blog_article'              => 'starting the blog draft',
                'blog_editorial_review'     => 'starting editorial review',
                'blog_anti_ai_pass'         => 'starting the natural-writing pass',
                'blog_revision'             => 'starting a requested revision',
                'blog_images'               => 'starting featured-image generation',
                'blog_catalog_enrich'       => 'starting content-catalog enrichment',
            ];
            $operation = (string) ( $labels[ $stage ] ?? 'starting a Blog Writer stage' );
        } elseif ( preg_match( '#^/v1/blog/jobs/[^/]+/ack$#', $path ) ) {
            $operation = 'finishing a completed Blog Writer job';
        } elseif ( preg_match( '#^/v1/blog/jobs/[^/]+$#', $path ) ) {
            $operation = 'checking Blog Writer job progress';
        } elseif ( '/v1/blog/estimates' === $path ) {
            $operation = 'loading Blog Writer credit estimates';
        } elseif ( '/v1/account' === $path ) {
            $operation = 'checking the Catapult Cloud credit balance';
        }

        if ( $generic_not_found && 0 === strpos( $path, '/v1/blog/' ) ) {
            return sprintf(
                'Catapult Cloud could not run Blog Writer while %s (HTTP 404). The deployed Cloud API does not recognize the Blog Writer endpoint and needs the current server routes.',
                $operation
            );
        }
        if ( 404 === (int) $status && preg_match( '#^/v1/blog/jobs/[^/]+$#', $path ) ) {
            return sprintf(
                'Catapult Cloud no longer has this Blog Writer job (HTTP 404 while %s). Retry the affected stage to create a replacement job.%s',
                $operation,
                '' !== $raw ? ' Cloud response: ' . $raw : ''
            );
        }
        if ( '' === $raw ) $raw = 'The request did not include an error explanation.';
        return sprintf( 'Catapult Cloud returned HTTP %1$d while %2$s: %3$s', (int) $status, $operation, $raw );
    }

    private static function ack_job( $job_id ) {
        $result = self::cloud_request( 'POST', '/v1/blog/jobs/' . rawurlencode( (string) $job_id ) . '/ack' );
        if ( ! is_wp_error( $result ) ) delete_transient( 'ccseo_blog_credit_estimates' );
    }

    private static function catalog() {
        $request = new WP_REST_Request( 'GET', '/cc-seo-operator/v1/internal-links/catalog' );
        $result = CC_SEO_Operator_REST::internal_link_catalog( $request );
        return is_array( $result ) ? $result : [ 'items' => [], 'counts' => [] ];
    }

    private static function compact_catalog( array $items, $query = '', $limit = 400 ) {
        $query_terms = preg_split( '/[^a-z0-9]+/i', strtolower( (string) $query ), -1, PREG_SPLIT_NO_EMPTY );
        $query_terms = array_values( array_unique( array_filter( $query_terms, function( $term ) {
            return strlen( $term ) >= 3;
        } ) ) );
        if ( ! empty( $query_terms ) ) {
            usort( $items, function( $left, $right ) use ( $query_terms ) {
                $score = function( $item ) use ( $query_terms ) {
                    $haystack = strtolower( implode( ' ', [
                        $item['title'] ?? '',
                        $item['summary'] ?? '',
                        implode( ' ', is_array( $item['topics'] ?? null ) ? $item['topics'] : [] ),
                        implode( ' ', is_array( $item['keyphrases'] ?? null ) ? $item['keyphrases'] : [] ),
                    ] ) );
                    $points = 0;
                    foreach ( $query_terms as $term ) {
                        if ( false !== strpos( $haystack, $term ) ) $points++;
                    }
                    return $points;
                };
                return $score( $right ) <=> $score( $left );
            } );
        }
        $summary_limit = empty( $query_terms ) ? 220 : 500;
        return array_values( array_map( function( $item ) use ( $summary_limit ) {
            return [
                'id'            => (string) absint( $item['id'] ?? 0 ),
                'type'          => sanitize_key( $item['type'] ?? '' ),
                'title'         => sanitize_text_field( $item['title'] ?? '' ),
                'url'           => esc_url_raw( $item['permalink'] ?? '' ),
                'relative_url'  => sanitize_text_field( $item['relative_url'] ?? '' ),
                'summary'       => self::limit_textarea( $item['summary'] ?? '', $summary_limit ),
                'topics'        => self::string_list( $item['topics'] ?? [], 8, 100 ),
                'entities'      => self::string_list( $item['entities'] ?? [], 8, 100 ),
                'audience'      => self::string_list( $item['audience'] ?? [], 4, 100 ),
                'search_intent' => sanitize_key( $item['search_intent'] ?? '' ),
                'content_role'  => sanitize_key( $item['content_role'] ?? '' ),
                'keyphrases'    => self::string_list( $item['keyphrases'] ?? [], 8, 100 ),
            ];
        }, array_slice( $items, 0, max( 1, min( 400, absint( $limit ) ) ) ) ) );
    }

    private static function post_model_text( $post_id ) {
        $request = new WP_REST_Request( 'GET', '/cc-seo-operator/v1/content/' . $post_id );
        $request->set_param( 'id', $post_id );
        $context = CC_SEO_Operator_REST::get_rendered_content( $request );
        if ( is_wp_error( $context ) ) return '';
        $html = (string) ( $context['rendered_html'] ?? $context['raw_content'] ?? '' );
        $text = html_entity_decode( wp_strip_all_tags( $html ), ENT_QUOTES | ENT_HTML5, 'UTF-8' );
        $text = trim( preg_replace( '/\s+/u', ' ', $text ) );
        return function_exists( 'mb_substr' ) ? mb_substr( $text, 0, 30000 ) : substr( $text, 0, 30000 );
    }

    private static function reserved_topics() {
        $topics = [];
        foreach ( self::project_ids() as $project_id ) {
            $project = self::get_project( $project_id );
            if ( ! empty( $project['topic']['title'] ) && ! in_array( $project['state'], [ 'needs_attention' ], true ) ) {
                $topics[] = $project['topic']['title'];
            }
        }
        return array_values( array_unique( $topics ) );
    }

    private static function next_slot( $exclude_project_id = 0 ) {
        $settings = self::settings();
        $timezone = wp_timezone();
        $candidate = new DateTimeImmutable( 'now', $timezone );
        $candidate = $candidate->modify( '+' . absint( $settings['review_days'] ) . ' days' );
        [ $hour, $minute ] = array_pad( array_map( 'intval', explode( ':', $settings['publish_time'] ) ), 2, 0 );
        $candidate = $candidate->setTime( $hour, $minute );

        $occupied = [];
        $posts = get_posts( [
            'post_type'      => 'post',
            'post_status'    => [ 'publish', 'future' ],
            'posts_per_page' => 500,
            'date_query'     => [ [ 'after' => gmdate( 'Y-m-d', time() - 60 * DAY_IN_SECONDS ), 'inclusive' => true ] ],
        ] );
        foreach ( $posts as $post ) $occupied[] = strtotime( $post->post_date_gmt . ' UTC' );
        foreach ( self::project_ids() as $project_id ) {
            if ( absint( $project_id ) === absint( $exclude_project_id ) ) continue;
            $project = self::get_project( $project_id );
            if ( ! empty( $project['intended_at'] ) ) $occupied[] = strtotime( $project['intended_at'] );
        }

        $cadence = max( 7, absint( $settings['cadence_days'] ) ) * DAY_IN_SECONDS;
        if ( ! empty( $occupied ) ) {
            $latest = max( $occupied );
            if ( $candidate->getTimestamp() < $latest + $cadence ) {
                $candidate = $candidate->setTimestamp( $latest + $cadence )->setTimezone( $timezone )->setTime( $hour, $minute );
            }
        }
        $weekdays = array_map( 'absint', is_array( $settings['preferred_weekdays'] ) ? $settings['preferred_weekdays'] : [ 2, 4 ] );
        for ( $tries = 0; $tries < 90; $tries++ ) {
            $timestamp = $candidate->getTimestamp();
            $weekday_ok = empty( $weekdays ) || in_array( (int) $candidate->format( 'N' ), $weekdays, true );
            $spacing_ok = true;
            foreach ( $occupied as $existing ) {
                if ( abs( $existing - $timestamp ) < $cadence ) {
                    $spacing_ok = false;
                    break;
                }
            }
            if ( $weekday_ok && $spacing_ok ) return gmdate( 'c', $timestamp );
            $candidate = $candidate->modify( '+1 day' );
        }
        return gmdate( 'c', $candidate->getTimestamp() );
    }

    private static function settings() {
        return self::sanitize_settings( get_option( self::SETTINGS_OPTION, [] ) );
    }

    private static function sanitize_settings( $value ) {
        $value = is_array( $value ) ? $value : [];
        $mode = sanitize_key( $value['mode'] ?? 'off' );
        if ( ! in_array( $mode, [ 'off', 'on_demand', 'expert_auto', 'full_auto' ], true ) ) $mode = 'off';
        $time = preg_match( '/^(?:[01]\d|2[0-3]):[0-5]\d$/', (string) ( $value['publish_time'] ?? '' ) )
            ? $value['publish_time']
            : '09:00';
        $weekdays = array_values( array_filter( array_unique( array_map( 'absint', is_array( $value['preferred_weekdays'] ?? null ) ? $value['preferred_weekdays'] : [ 2, 4 ] ) ), function( $day ) {
            return $day >= 1 && $day <= 7;
        } ) );
        $pipeline_input = is_array( $value['pipeline'] ?? null ) ? $value['pipeline'] : [];
        $pipeline = [];
        foreach ( [ 'source_research', 'competitor_research', 'expert_questions', 'editorial_review', 'anti_ai_pass', 'featured_images', 'seo_finishing' ] as $feature ) {
            $pipeline[ $feature ] = ! array_key_exists( $feature, $pipeline_input )
                || filter_var( $pipeline_input[ $feature ], FILTER_VALIDATE_BOOLEAN );
        }
        $default_style = 'Write as a seasoned professional in the site\'s field for the site\'s actual audience. Write from the organization\'s perspective, using "we" and "our" when natural. Match the site\'s terminology, geography, services, and brand voice. Be direct, specific, useful, and restrained. Do not invent claims, experience, credentials, statistics, quotations, or community involvement. Open by answering the reader\'s likely question, use clear headings, and end with a relevant call to action.';
        return [
            'mode'               => $mode,
            'cadence_days'       => max( 7, min( 60, absint( $value['cadence_days'] ?? 14 ) ) ),
            'horizon_days'       => max( 7, min( 60, absint( $value['horizon_days'] ?? 30 ) ) ),
            'review_days'        => max( 1, min( 30, absint( $value['review_days'] ?? 7 ) ) ),
            'publish_time'       => $time,
            'preferred_weekdays' => $weekdays,
            'content_guidance'   => self::limit_textarea( $value['content_guidance'] ?? '', 4000 ),
            'styling_guide'      => self::limit_textarea( $value['styling_guide'] ?? $default_style, 6000 ),
            'pipeline'           => $pipeline,
            'author_id'          => absint( $value['author_id'] ?? self::default_author_id() ),
            'auto_suggest_topics' => array_key_exists( 'auto_suggest_topics', $value )
                ? filter_var( $value['auto_suggest_topics'], FILTER_VALIDATE_BOOLEAN )
                : in_array( $mode, [ 'expert_auto', 'full_auto' ], true ),
            'auto_pick_topics'   => array_key_exists( 'auto_pick_topics', $value )
                ? filter_var( $value['auto_pick_topics'], FILTER_VALIDATE_BOOLEAN )
                : 'full_auto' === $mode,
        ];
    }

    private static function project_pipeline( array $project ) {
        $settings = self::settings();
        $pipeline = is_array( $project['pipeline'] ?? null ) ? $project['pipeline'] : $settings['pipeline'];
        return array_merge( $settings['pipeline'], $pipeline );
    }

    private static function site_context() {
        return [
            'name'        => get_bloginfo( 'name' ),
            'url'         => home_url( '/' ),
            'description' => get_bloginfo( 'description' ),
            'language'    => get_bloginfo( 'language' ),
            'timezone'    => wp_timezone_string(),
        ];
    }

    public static function sanitize_topic( $value ) {
        if ( is_string( $value ) ) $value = [ 'title' => $value ];
        $value = is_array( $value ) ? self::sanitize_cloud_output_links( $value ) : [];
        $title = sanitize_text_field( $value['title'] ?? '' );
        $key = substr( md5( strtolower( trim( wp_strip_all_tags( $title ) ) ) ), 0, 12 );
        return [
            'key'                      => $key,
            'title'                    => $title,
            'angle'                    => self::limit_textarea( $value['angle'] ?? '', 1000 ),
            'rationale'                => self::limit_textarea( $value['rationale'] ?? '', 1000 ),
            'authority_fit'            => self::limit_textarea( $value['authority_fit'] ?? '', 1000 ),
            'uncovered_reason'         => self::limit_textarea( $value['uncovered_reason'] ?? '', 1000 ),
            'search_intent'            => sanitize_text_field( $value['search_intent'] ?? '' ),
            'expert_value'             => self::limit_textarea( $value['expert_value'] ?? '', 1000 ),
            'nearest_content_title'    => sanitize_text_field( $value['nearest_content_title'] ?? '' ),
            'nearest_content_url'      => esc_url_raw( self::strip_openai_tracking_from_url( $value['nearest_content_url'] ?? '' ) ),
            'cannibalization_risk'     => in_array( $value['cannibalization_risk'] ?? '', [ 'low', 'medium', 'high' ], true ) ? $value['cannibalization_risk'] : 'medium',
            'competitor_opportunity'   => self::limit_textarea( $value['competitor_opportunity'] ?? '', 1000 ),
            'approved'                 => ! empty( $value['approved'] ),
            'approved_at'              => sanitize_text_field( $value['approved_at'] ?? '' ),
            'suggested_at'             => sanitize_text_field( $value['suggested_at'] ?? '' ),
        ];
    }

    private static function remove_topic_from_pool( $title ) {
        $pool = get_option( self::TOPICS_OPTION, [] );
        if ( ! is_array( $pool ) ) return;
        $needle = strtolower( trim( (string) $title ) );
        $pool = array_values( array_filter( $pool, function( $topic ) use ( $needle ) {
            return strtolower( trim( (string) ( $topic['title'] ?? '' ) ) ) !== $needle;
        } ) );
        update_option( self::TOPICS_OPTION, $pool, false );
    }

    private static function set_terms( $post_id, $taxonomy, $names ) {
        $names = self::string_list( $names, 'category' === $taxonomy ? 3 : 12, 100 );
        if ( empty( $names ) ) return;
        if ( 'category' !== $taxonomy ) {
            wp_set_post_terms( $post_id, $names, $taxonomy, false );
            return;
        }
        $term_ids = [];
        foreach ( $names as $name ) {
            $term = term_exists( $name, $taxonomy );
            if ( ! $term ) $term = wp_insert_term( $name, $taxonomy );
            if ( is_wp_error( $term ) ) continue;
            $term_ids[] = absint( is_array( $term ) ? $term['term_id'] : $term );
        }
        if ( ! empty( $term_ids ) ) wp_set_post_terms( $post_id, $term_ids, $taxonomy, false );
    }

    private static function credit_estimates() {
        if ( '' === self::cloud_token() ) return [];
        $cache_key = 'ccseo_blog_credit_estimates';
        $cached = get_transient( $cache_key );
        if ( is_array( $cached ) ) return $cached;
        $result = self::cloud_request( 'GET', '/v1/blog/estimates' );
        if ( is_wp_error( $result ) || ! is_array( $result['estimates'] ?? null ) ) return [];
        set_transient( $cache_key, $result['estimates'], 15 * MINUTE_IN_SECONDS );
        return $result['estimates'];
    }

    private static function monthly_credit_requirement( array $settings, array $estimates ) {
        $mode = (string) ( $settings['mode'] ?? 'off' );
        if ( ! in_array( $mode, [ 'expert_auto', 'full_auto' ], true ) ) {
            return [ 'monthly_posts' => 0, 'required_credits' => 0 ];
        }
        $stages = is_array( $estimates['stages'] ?? null ) ? $estimates['stages'] : [];
        $credits_for = function( $stage ) use ( $stages ) {
            return max( 0, (float) ( $stages[ $stage ]['estimated_credits'] ?? 0 ) );
        };
        $pipeline = is_array( $settings['pipeline'] ?? null ) ? $settings['pipeline'] : [];
        $per_article = $credits_for( 'blog_article' )
            + max( 0, (float) ( $estimates['topic_research_share_credits'] ?? 0 ) );
        if ( ! empty( $pipeline['source_research'] ) ) $per_article += $credits_for( 'blog_source_research' );
        if ( ! empty( $pipeline['competitor_research'] ) ) $per_article += $credits_for( 'blog_competitor_research' );
        if ( 'expert_auto' === $mode && ! empty( $pipeline['expert_questions'] ) ) $per_article += $credits_for( 'blog_expert_questions' );
        if ( ! empty( $pipeline['editorial_review'] ) ) $per_article += $credits_for( 'blog_editorial_review' );
        if ( ! empty( $pipeline['anti_ai_pass'] ) ) $per_article += $credits_for( 'blog_anti_ai_pass' );
        if ( ! empty( $pipeline['featured_images'] ) ) {
            $per_article += max( 0, (float) ( $stages['blog_images']['estimated_credits_per_image'] ?? $credits_for( 'blog_images' ) ) );
        }
        $monthly_posts = max( 1, (int) round( 30 / max( 7, absint( $settings['cadence_days'] ?? 14 ) ) ) );
        return [
            'monthly_posts'    => $monthly_posts,
            'required_credits' => max( 0, (int) ceil( $per_article * $monthly_posts ) ),
        ];
    }

    private static function sanitize_sources( $sources ) {
        $output = [];
        foreach ( array_slice( is_array( $sources ) ? $sources : [], 0, 24 ) as $source ) {
            $url = esc_url_raw( self::strip_openai_tracking_from_url( $source['url'] ?? '' ) );
            if ( ! $url ) continue;
            $output[] = [
                'title'     => sanitize_text_field( $source['title'] ?? '' ),
                'url'       => $url,
                'publisher' => sanitize_text_field( $source['publisher'] ?? '' ),
            ];
        }
        return $output;
    }

    private static function author_id() {
        $settings = self::settings();
        $user = get_userdata( absint( $settings['author_id'] ) );
        return $user && user_can( $user, 'edit_posts' ) ? $user->ID : self::default_author_id();
    }

    private static function default_author_id() {
        $acceptance = get_option( 'cc_seo_operator_terms_acceptance', [] );
        $candidate = absint( is_array( $acceptance ) ? ( $acceptance['accepted_by'] ?? 0 ) : 0 );
        if ( $candidate && get_userdata( $candidate ) ) return $candidate;
        $admins = get_users( [ 'role' => 'administrator', 'number' => 1, 'fields' => 'ID' ] );
        return ! empty( $admins ) ? absint( $admins[0] ) : 1;
    }

    private static function cloud_token() {
        return self::decrypt_secret( (string) get_option( self::TOKEN_OPTION, '' ) );
    }

    private static function encrypt_secret( $value ) {
        $key = hash( 'sha256', wp_salt( 'auth' ), true );
        if ( function_exists( 'sodium_crypto_secretbox' ) ) {
            $nonce = random_bytes( SODIUM_CRYPTO_SECRETBOX_NONCEBYTES );
            return 'sodium:' . base64_encode( $nonce . sodium_crypto_secretbox( $value, $nonce, $key ) );
        }
        if ( function_exists( 'openssl_encrypt' ) ) {
            $iv = random_bytes( 12 );
            $tag = '';
            $cipher = openssl_encrypt( $value, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag );
            if ( false !== $cipher ) return 'openssl:' . base64_encode( $iv . $tag . $cipher );
        }
        return '';
    }

    private static function decrypt_secret( $value ) {
        if ( 0 === strpos( $value, 'sodium:' ) && function_exists( 'sodium_crypto_secretbox_open' ) ) {
            $decoded = base64_decode( substr( $value, 7 ), true );
            if ( false === $decoded || strlen( $decoded ) <= SODIUM_CRYPTO_SECRETBOX_NONCEBYTES ) return '';
            $nonce = substr( $decoded, 0, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES );
            $plain = sodium_crypto_secretbox_open( substr( $decoded, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES ), $nonce, hash( 'sha256', wp_salt( 'auth' ), true ) );
            return false === $plain ? '' : $plain;
        }
        if ( 0 === strpos( $value, 'openssl:' ) && function_exists( 'openssl_decrypt' ) ) {
            $decoded = base64_decode( substr( $value, 8 ), true );
            if ( false === $decoded || strlen( $decoded ) <= 28 ) return '';
            $iv = substr( $decoded, 0, 12 );
            $tag = substr( $decoded, 12, 16 );
            $plain = openssl_decrypt( substr( $decoded, 28 ), 'aes-256-gcm', hash( 'sha256', wp_salt( 'auth' ), true ), OPENSSL_RAW_DATA, $iv, $tag );
            return false === $plain ? '' : $plain;
        }
        return '';
    }

    private static function sanitize_cloud_output_links( $value ) {
        if ( is_array( $value ) ) {
            foreach ( $value as $key => $item ) $value[ $key ] = self::sanitize_cloud_output_links( $item );
            return $value;
        }
        return is_string( $value ) ? self::strip_openai_tracking_from_text( $value ) : $value;
    }

    private static function strip_openai_tracking_from_text( $value ) {
        return (string) preg_replace_callback( '~https?://[^\s<>"\']+~iu', function( $match ) {
            $url = (string) $match[0];
            $trailing = '';
            while ( preg_match( '/[)\],.;!?]$/u', $url, $punctuation ) ) {
                $trailing = $punctuation[0] . $trailing;
                $url = substr( $url, 0, -strlen( $punctuation[0] ) );
            }
            return self::strip_openai_tracking_from_url( $url ) . $trailing;
        }, (string) $value );
    }

    private static function strip_openai_tracking_from_url( $value ) {
        $original = trim( (string) $value );
        if ( '' === $original ) return '';
        $encoded_ampersands = false !== stripos( $original, '&amp;' );
        $decoded = html_entity_decode( $original, ENT_QUOTES | ENT_HTML5, 'UTF-8' );
        $fragment = '';
        $fragment_pos = strpos( $decoded, '#' );
        if ( false !== $fragment_pos ) {
            $fragment = substr( $decoded, $fragment_pos );
            $decoded = substr( $decoded, 0, $fragment_pos );
        }
        $query_pos = strpos( $decoded, '?' );
        if ( false === $query_pos ) return $original;
        $base = substr( $decoded, 0, $query_pos );
        $pairs = explode( '&', substr( $decoded, $query_pos + 1 ) );
        $kept = [];
        $removed = false;
        foreach ( $pairs as $pair ) {
            $parts = explode( '=', $pair, 2 );
            $key = strtolower( rawurldecode( str_replace( '+', ' ', $parts[0] ?? '' ) ) );
            $item = strtolower( trim( rawurldecode( str_replace( '+', ' ', $parts[1] ?? '' ) ) ) );
            if ( 'utm_source' === $key && 'openai' === $item ) {
                $removed = true;
                continue;
            }
            if ( '' !== $pair ) $kept[] = $pair;
        }
        if ( ! $removed ) return $original;
        $separator = $encoded_ampersands ? '&amp;' : '&';
        return $base . ( ! empty( $kept ) ? '?' . implode( $separator, $kept ) : '' ) . $fragment;
    }

    private static function string_list( $value, $limit, $max_length ) {
        $items = is_array( $value ) ? array_slice( $value, 0, $limit ) : [];
        return array_values( array_filter( array_map( function( $item ) use ( $max_length ) {
            $item = sanitize_text_field( (string) $item );
            return function_exists( 'mb_substr' ) ? mb_substr( $item, 0, $max_length ) : substr( $item, 0, $max_length );
        }, $items ) ) );
    }

    private static function limit_textarea( $value, $length ) {
        $value = sanitize_textarea_field( (string) $value );
        return function_exists( 'mb_substr' ) ? mb_substr( $value, 0, $length ) : substr( $value, 0, $length );
    }

    private static function yoast_active() {
        return defined( 'WPSEO_VERSION' ) || class_exists( 'WPSEO_Meta' ) || function_exists( 'YoastSEO' );
    }
}
