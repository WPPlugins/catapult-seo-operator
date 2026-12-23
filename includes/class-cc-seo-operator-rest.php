<?php
if ( ! defined( 'ABSPATH' ) ) { exit; }
require_once __DIR__ . '/class-cc-seo-operator-content-resolver.php';

class CC_SEO_Operator_REST {

    const INTERNAL_LINK_SUMMARY_VERSION = '1';
    const INTERNAL_LINK_COMPLETE_META = '_ccseo_internal_links_completed_at';
    const AUTO_TEXT_EDIT_COMPLETE_META = '_ccseo_auto_text_edit_completed_at';
    const OPENAI_KEY_META = '_ccseo_openai_key_encrypted';
    const OPENAI_KEY_REMEMBER_META = '_ccseo_openai_key_remembered';
    const OPENAI_SESSION_META = '_ccseo_openai_session_transient';
    const OPENAI_SESSION_TTL = 12 * HOUR_IN_SECONDS;

    public static function can_manage_collections() {
        return cc_seo_operator_terms_accepted() && current_user_can( 'manage_options' );
    }

    public static function can_edit_post( WP_REST_Request $request ) {
        return cc_seo_operator_terms_accepted() && current_user_can( 'edit_post', (int) $request['id'] );
    }

    public static function can_update_text( WP_REST_Request $request ) {
        $post_id = (int) $request['id'];
        return self::can_edit_post( $request )
            && ( ! metadata_exists( 'post', $post_id, '_cornerstone_data' )
                || self::can_edit_cornerstone_meta( $post_id ) );
    }

    private static function can_edit_cornerstone_meta( $post_id ) {
        // Honor explicit third-party policies. Unregistered protected metadata
        // otherwise has no primitive edit_post_meta grant, even for administrators.
        $type = get_post_type( $post_id );
        if ( has_filter( 'auth_post_meta__cornerstone_data' )
            || has_filter( 'auth_post_meta__cornerstone_data_for_' . $type )
            || has_filter( 'auth_post_' . $type . '_meta__cornerstone_data' ) ) {
            return current_user_can( 'edit_post_meta', $post_id, '_cornerstone_data' );
        }
        // Only the fixed metadata key's validated text projection can be changed.
        return current_user_can( 'edit_post', $post_id );
    }

    public static function can_manage_ai() {
        return cc_seo_operator_terms_accepted() && current_user_can( 'manage_options' );
    }

    public static function register_routes() {
        register_rest_route( 'cc-seo-operator/v1', '/list', [
            'methods'  => 'GET',
            'callback' => [ __CLASS__, 'list_items' ],
            'permission_callback' => [ __CLASS__, 'can_manage_collections' ],
        ]);

        register_rest_route( 'cc-seo-operator/v1', '/content/(?P<id>\d+)', [
            'methods'  => 'GET',
            'callback' => [ __CLASS__, 'get_rendered_content' ],
            'permission_callback' => [ __CLASS__, 'can_edit_post' ],
        ]);

        register_rest_route( 'cc-seo-operator/v1', '/update/(?P<id>\d+)', [
            'methods'  => 'POST',
            'callback' => [ __CLASS__, 'update_content' ],
            'permission_callback' => [ __CLASS__, 'can_edit_post' ],
        ]);

        register_rest_route( 'cc-seo-operator/v1', '/script/(?P<id>\d+)', [
            'methods'  => 'GET',
            'callback' => [ __CLASS__, 'get_script' ],
            'permission_callback' => [ __CLASS__, 'can_edit_post' ],
        ]);

        register_rest_route( 'cc-seo-operator/v1', '/text-edit/context/(?P<id>\d+)', [
            'methods'  => 'GET',
            'callback' => [ __CLASS__, 'text_edit_context' ],
            'permission_callback' => [ __CLASS__, 'can_edit_post' ],
        ]);

        register_rest_route( 'cc-seo-operator/v1', '/text-edit/update/(?P<id>\d+)', [
            'methods'  => 'POST',
            'callback' => [ __CLASS__, 'text_edit_update' ],
            'permission_callback' => [ __CLASS__, 'can_update_text' ],
        ]);

        register_rest_route( 'cc-seo-operator/v1', '/internal-links/catalog', [
            'methods'  => 'GET',
            'callback' => [ __CLASS__, 'internal_link_catalog' ],
            'permission_callback' => [ __CLASS__, 'can_manage_collections' ],
        ]);

        register_rest_route( 'cc-seo-operator/v1', '/internal-links/catalog-summary/(?P<id>\d+)', [
            'methods'  => 'POST',
            'callback' => [ __CLASS__, 'update_internal_link_catalog_summary' ],
            'permission_callback' => [ __CLASS__, 'can_edit_post' ],
        ]);

        // Yoast bulk editor routes (only used when Yoast is active).
        register_rest_route( 'cc-seo-operator/v1', '/yoast/list', [
            'methods'  => 'GET',
            'callback' => [ __CLASS__, 'yoast_list_items' ],
            'permission_callback' => [ __CLASS__, 'can_manage_collections' ],
        ]);

        register_rest_route( 'cc-seo-operator/v1', '/yoast/update/(?P<id>\d+)', [
            'methods'  => 'POST',
            'callback' => [ __CLASS__, 'yoast_update_item' ],
            'permission_callback' => [ __CLASS__, 'can_edit_post' ],
        ]);

        register_rest_route( 'cc-seo-operator/v1', '/yoast/preview/(?P<id>\d+)', [
            'methods'  => 'POST',
            'callback' => [ __CLASS__, 'yoast_preview_item' ],
            'permission_callback' => [ __CLASS__, 'can_edit_post' ],
        ]);

        register_rest_route( 'cc-seo-operator/v1', '/editor/context/(?P<id>\d+)', [
            'methods'  => 'GET',
            'callback' => [ __CLASS__, 'editor_context' ],
            'permission_callback' => [ __CLASS__, 'can_edit_post' ],
        ]);

        register_rest_route( 'cc-seo-operator/v1', '/auto/complete/(?P<id>\d+)', [
            'methods'  => 'POST',
            'callback' => [ __CLASS__, 'auto_mark_complete' ],
            'permission_callback' => [ __CLASS__, 'can_edit_post' ],
        ]);

        register_rest_route( 'cc-seo-operator/v1', '/cloud/status', [
            'methods'  => 'GET',
            'callback' => [ __CLASS__, 'cloud_status' ],
            'permission_callback' => [ __CLASS__, 'can_manage_ai' ],
        ]);

        register_rest_route( 'cc-seo-operator/v1', '/cloud/request', [
            'methods'  => 'POST',
            'callback' => [ __CLASS__, 'cloud_request' ],
            'permission_callback' => [ __CLASS__, 'can_manage_ai' ],
        ]);

        register_rest_route( 'cc-seo-operator/v1', '/client-openai/key', [
            'methods'  => [ 'GET', 'POST', 'DELETE' ],
            'callback' => [ __CLASS__, 'client_openai_key' ],
            'permission_callback' => [ __CLASS__, 'can_manage_ai' ],
        ]);

        register_rest_route( 'cc-seo-operator/v1', '/client-openai/responses', [
            'methods'  => 'POST',
            'callback' => [ __CLASS__, 'client_openai_responses' ],
            'permission_callback' => [ __CLASS__, 'can_manage_ai' ],
        ]);
    }

    public static function cloud_status() {
        return [
            'connected' => class_exists( 'CC_SEO_Operator_Blog' ) && CC_SEO_Operator_Blog::cloud_connected(),
        ];
    }

    public static function cloud_request( WP_REST_Request $request ) {
        if ( ! class_exists( 'CC_SEO_Operator_Blog' ) || ! CC_SEO_Operator_Blog::cloud_connected() ) {
            return new WP_Error( 'cloud_required', 'Connect Catapult Cloud first.', [ 'status' => 400 ] );
        }

        $method = strtoupper( sanitize_key( (string) $request->get_param( 'method' ) ) );
        $path   = (string) $request->get_param( 'path' );
        $body   = $request->get_param( 'body' );
        $body   = is_array( $body ) ? $body : [];
        $allowed = [
            'GET /v1/account',
            'GET /v1/billing/packages',
            'POST /v1/jobs',
            'POST /v1/billing/checkout-session',
        ];
        if ( ! in_array( $method . ' ' . $path, $allowed, true ) ) {
            return new WP_Error( 'cloud_route_forbidden', 'That Catapult Cloud route is not available through WordPress.', [ 'status' => 403 ] );
        }

        $encoded = wp_json_encode( $body );
        if ( false === $encoded || strlen( $encoded ) > 1024 * 1024 ) {
            return new WP_Error( 'cloud_request_too_large', 'The Catapult Cloud request is too large.', [ 'status' => 413 ] );
        }

        return CC_SEO_Operator_Blog::cloud_proxy_request( $method, $path, $body );
    }

    public static function client_openai_key( WP_REST_Request $request ) {
        $user_id = get_current_user_id();
        $handle  = self::normalize_openai_session_handle( $request->get_param( 'session_handle' ) );

        if ( 'GET' === $request->get_method() ) {
            $remembered = (bool) get_user_meta( $user_id, self::OPENAI_KEY_REMEMBER_META, true );
            return [
                'active'     => '' !== self::get_openai_key( $user_id, $handle ),
                'remembered' => $remembered,
            ];
        }

        if ( 'DELETE' === $request->get_method() ) {
            delete_user_meta( $user_id, self::OPENAI_KEY_META );
            delete_user_meta( $user_id, self::OPENAI_KEY_REMEMBER_META );
            self::clear_openai_session_key( $user_id );
            return [ 'ok' => true, 'active' => false, 'remembered' => false ];
        }

        $key      = trim( (string) $request->get_param( 'key' ) );
        $remember = self::request_flag( $request->get_param( 'remember' ) );
        if ( strlen( $key ) < 20 || strlen( $key ) > 512 || 0 !== strpos( $key, 'sk-' ) ) {
            return new WP_Error( 'invalid_openai_key', 'Enter a valid OpenAI API key.', [ 'status' => 400 ] );
        }
        if ( ! $remember && '' === $handle ) {
            return new WP_Error( 'missing_openai_session', 'The browser session could not be secured. Reload and try again.', [ 'status' => 400 ] );
        }

        $encrypted = self::encrypt_user_secret( $user_id, $key );
        if ( '' === $encrypted ) {
            return new WP_Error( 'openai_key_encryption_unavailable', 'WordPress could not securely store the OpenAI key.', [ 'status' => 500 ] );
        }

        if ( $remember ) {
            update_user_meta( $user_id, self::OPENAI_KEY_META, $encrypted );
            update_user_meta( $user_id, self::OPENAI_KEY_REMEMBER_META, '1' );
            self::clear_openai_session_key( $user_id );
        } else {
            delete_user_meta( $user_id, self::OPENAI_KEY_META );
            delete_user_meta( $user_id, self::OPENAI_KEY_REMEMBER_META );
            self::clear_openai_session_key( $user_id );
            $transient_key = self::openai_session_transient_key( $user_id, $handle );
            set_transient( $transient_key, $encrypted, self::OPENAI_SESSION_TTL );
            update_user_meta( $user_id, self::OPENAI_SESSION_META, $transient_key );
        }

        return [ 'ok' => true, 'active' => true, 'remembered' => $remember ];
    }

    public static function client_openai_responses( WP_REST_Request $request ) {
        $user_id = get_current_user_id();
        $handle  = self::normalize_openai_session_handle( $request->get_param( 'session_handle' ) );
        $key     = self::get_openai_key( $user_id, $handle );
        if ( '' === $key ) {
            return new WP_Error( 'openai_key_required', 'Add a Client API Key on Catapult SEO Operator > Login & Settings first.', [ 'status' => 400 ] );
        }

        $payload = $request->get_param( 'request' );
        if ( ! is_array( $payload ) ) {
            return new WP_Error( 'invalid_openai_request', 'The OpenAI request must be a JSON object.', [ 'status' => 400 ] );
        }
        $encoded = wp_json_encode( $payload );
        if ( false === $encoded || strlen( $encoded ) > 1024 * 1024 ) {
            return new WP_Error( 'openai_request_too_large', 'The OpenAI request is too large.', [ 'status' => 413 ] );
        }

        $response = wp_safe_remote_post( 'https://api.openai.com/v1/responses', [
            'timeout'     => 120,
            'redirection' => 0,
            'headers'     => [
                'Authorization' => 'Bearer ' . $key,
                'Content-Type'  => 'application/json',
                'Accept'        => 'application/json',
            ],
            'body'        => $encoded,
        ] );
        if ( is_wp_error( $response ) ) {
            return new WP_Error( 'openai_request_failed', $response->get_error_message(), [ 'status' => 502 ] );
        }

        $status = (int) wp_remote_retrieve_response_code( $response );
        $data   = json_decode( wp_remote_retrieve_body( $response ), true );
        $data   = is_array( $data ) ? $data : [];
        if ( $status < 200 || $status >= 300 ) {
            $provider_error = $data['error'] ?? null;
            $message = is_array( $provider_error )
                ? ( $provider_error['message'] ?? 'OpenAI request failed.' )
                : ( is_string( $provider_error ) ? $provider_error : 'OpenAI request failed.' );
            $message = sanitize_text_field( (string) $message );
            return new WP_Error( 'openai_error', $message ?: 'OpenAI request failed.', [ 'status' => $status ?: 502 ] );
        }
        return $data;
    }

    public static function get_script( WP_REST_Request $req ) {
        $id   = (int) $req['id'];
        $post = get_post( $id );
        if ( ! $post ) {
            return new WP_Error( 'not_found', 'Post not found', [ 'status' => 404 ] );
        }

        $content = (string) $post->post_content;
        $script  = '';

        // Prefer our fenced block
        $markers = self::find_marker_pair( $content );
        if ( $markers ) {
            list( $start, $end ) = $markers;
            $between = self::between( $content, $start, $end );
            if ( $between && preg_match( '#<script\s+type=[\'"]application/ld\+json[\'"][^>]*>.*?</script>#is', $between, $m ) ) {
                $script = $m[0];
            }
        }

        // Otherwise, look for any user-editable ld+json inside post_content
        if ( ! $script && $content && preg_match( '#<script\s+type=[\'"]application/ld\+json[\'"][^>]*>.*?</script>#is', $content, $m ) ) {
            $script = $m[0];
        }

        return [ 'id' => $id, 'script' => $script ];
    }

    /**
     * GET /list?post_type=page|post&per_page=50&page=1&search=...
     */
    public static function list_items( WP_REST_Request $req ) {
        $type     = $req->get_param( 'post_type' );
        $per_page = max( 1, min( 100, intval( $req->get_param( 'per_page' ) ?: 50 ) ) );
        $paged    = max( 1, intval( $req->get_param( 'page' ) ?: 1 ) );
        $search   = sanitize_text_field( $req->get_param( 'search' ) ?: '' );

        if ( ! in_array( $type, [ 'page', 'post' ], true ) ) {
            return new WP_Error( 'invalid_type', 'Only pages and posts are supported.', [ 'status' => 400 ] );
        }

        $args = [
            'post_type'      => $type,
            'posts_per_page' => $per_page,
            'paged'          => $paged,
            'post_status'    => [ 'publish', 'draft', 'pending', 'future', 'private' ],
            's'              => $search,
            'orderby'        => 'modified',
            'order'          => 'DESC',
            'fields'         => 'ids',
        ];

        $q = new WP_Query( $args );
        $items = [];
        $counts = [
            'total'   => 0,
            'ready'   => 0,
            'missing' => 0,
            'stale'   => 0,
        ];

        foreach ( $q->posts as $id ) {
            $post = get_post( $id );
            if ( ! $post ) {
                $items[] = [
                    'id'           => $id,
                    'title'        => '(post unavailable)',
                    'status'       => 'error',
                    'modified'     => '',
                    'has_jsonld'   => false,
                    'text_edit'    => [
                        'supported' => false,
                        'mode'      => 'unknown',
                        'reason'    => 'Post not found.',
                    ],
                    'edit_link'    => '',
                    'permalink'    => '',
                    'relative_url' => '',
                    'list_error'   => 'Post not found.',
                ];
                continue;
            }

            try {
                $content = (string) $post->post_content;
                $text_edit = self::get_text_edit_capability( $post, null, true );

                // 1) Fast check in raw post_content (fenced or not)
                $has_jsonld = false;
                if ( $content && preg_match( '#<script\s+type=[\'"]application/ld\+json[\'"][^>]*>.*?</script>#is', $content ) ) {
                    $has_jsonld = true;
                } else {
                    $markers = self::find_marker_pair( $content );
                    if ( $content && $markers ) {
                        list( $start, $end ) = $markers;
                        $begin = strpos( $content, $start ) + strlen( $start );
                        $finish = strpos( $content, $end, $begin );
                        if ( $finish !== false ) {
                            $between = substr( $content, $begin, $finish - $begin );
                            if ( $between && preg_match( '#<script\s+type=[\'"]application/ld\+json[\'"][^>]*>.*?</script>#is', $between ) ) {
                                $has_jsonld = true;
                            }
                        }
                    }
                }

                // 2) If not found, check the RENDERED content (Cornerstone/shortcodes)
                if ( ! $has_jsonld ) {
                    $rendered = self::render_content_with_filters_safely( $content );
                    if ( $rendered && preg_match( '#<script\s+type=[\'"]application/ld\+json[\'"][^>]*>.*?</script>#is', $rendered ) ) {
                        $has_jsonld = true;
                    }
                }

                $items[] = [
                    'id'           => $id,
                    'title'        => get_the_title( $id ),
                    'status'       => $post->post_status,
                    'modified'     => get_post_modified_time( 'c', true, $post ),
                    'has_jsonld'   => $has_jsonld,
                    'internal_links_complete' => '' !== (string) get_post_meta( $id, self::INTERNAL_LINK_COMPLETE_META, true ),
                    'internal_links_completed_at' => (string) get_post_meta( $id, self::INTERNAL_LINK_COMPLETE_META, true ),
                    'auto_text_edit_complete' => '' !== (string) get_post_meta( $id, self::AUTO_TEXT_EDIT_COMPLETE_META, true ),
                    'text_edit'    => $text_edit,
                    'edit_link'    => get_edit_post_link( $id, '' ),
                    'permalink'    => self::get_post_frontend_permalink( $id ),
                    'relative_url' => self::get_post_relative_url( $id ),
                    'list_error'   => '',
                ];
            } catch ( Throwable $e ) {
                $items[] = [
                    'id'           => $id,
                    'title'        => get_the_title( $id ),
                    'status'       => $post->post_status,
                    'modified'     => get_post_modified_time( 'c', true, $post ),
                    'has_jsonld'   => false,
                    'text_edit'    => [
                        'supported' => false,
                        'mode'      => 'unknown',
                        'reason'    => 'This item could not be fully scanned.',
                    ],
                    'edit_link'    => get_edit_post_link( $id, '' ),
                    'permalink'    => self::get_post_frontend_permalink( $id ),
                    'relative_url' => self::get_post_relative_url( $id ),
                    'list_error'   => $e->getMessage(),
                ];
            }
        }

        return [
            'items'        => $items,
            'total'        => intval( $q->found_posts ),
            'total_pages'  => intval( $q->max_num_pages ),
            'per_page'     => $per_page,
            'page'         => $paged,
        ];
    }

    /**
     * GET /content/{id}
     * Returns rendered HTML for the post content area (shortcodes filtered).
     */
    public static function get_rendered_content( WP_REST_Request $req ) {
        $id   = intval( $req->get_param( 'id' ) );
        $post = get_post( $id );
        if ( ! $post ) {
            return new WP_Error( 'not_found', 'Post not found', [ 'status' => 404 ] );
        }

        $resolved = CC_SEO_Operator_Content_Resolver::resolve( $post );
        if ( is_wp_error( $resolved ) ) { return $resolved; }
        $html = $resolved['html'];
        return [
            'source' => $resolved['source'],
            'resolution_status' => $resolved['resolution_status'],
            'diagnostics' => $resolved['diagnostics'],
            'id'      => $id,
            'type'    => $post->post_type,
            'title'   => get_the_title( $id ),
            'html'    => $html,
            'status'  => $post->post_status,
            'permalink' => self::get_post_frontend_permalink( $id ),
            'relative_url' => self::get_post_relative_url( $id ),
            'modified'=> get_post_modified_time( 'c', true, $post ),
        ];
    }

    /**
     * GET /text-edit/context/{id}
     * Returns raw content, rendered HTML, Yoast focus keyphrase when available,
     * and text-edit metadata for raw HTML or Cornerstone builder content.
     */
    public static function text_edit_context( WP_REST_Request $req ) {
        $id   = intval( $req->get_param( 'id' ) );
        $post = get_post( $id );
        if ( ! $post ) {
            return new WP_Error( 'not_found', 'Post not found', [ 'status' => 404 ] );
        }

        $raw_content           = (string) $post->post_content;
        $cornerstone_document  = self::get_cornerstone_document_data( $post->ID );
        $resolved              = CC_SEO_Operator_Content_Resolver::resolve( $post );
        if ( is_wp_error( $resolved ) ) { return $resolved; }
        $rendered              = $resolved['html'];
        $capability            = self::get_text_edit_capability( $post, $cornerstone_document, true );
        if ( 'rendered_permalink' === $resolved['source'] ) {
            $capability = [ 'supported' => false, 'mode' => 'live_read_only', 'reason' => 'Live template content is read-only. Edit its template or custom fields in WordPress.' ];
        }
        $response              = [
            'source'           => $resolved['source'],
            'resolution_status'=> $resolved['resolution_status'],
            'diagnostics'      => $resolved['diagnostics'],
            'id'               => $id,
            'type'             => $post->post_type,
            'title'            => get_the_title( $id ),
            'status'           => $post->post_status,
            'modified'         => get_post_modified_time( 'c', true, $post ),
            'permalink'        => self::get_post_frontend_permalink( $id ),
            'relative_url'     => self::get_post_relative_url( $id ),
            'raw_content'      => $raw_content,
            'rendered_html'    => $rendered,
            'focus_keyphrase'  => self::yoast_active() ? self::yoast_get_meta( $id, 'focuskw' ) : '',
            'text_edit'        => $capability,
        ];

        if ( is_array( $cornerstone_document ) ) {
            $response['source_hash']         = self::structured_hash( $cornerstone_document );
            $response['cornerstone_fields']  = self::extract_cornerstone_text_fields( $cornerstone_document );
            $response['cornerstone_storage'] = self::detect_cornerstone_storage_mode( $post, $cornerstone_document );
        } else {
            $response['source_hash'] = self::content_hash( $raw_content );
        }

        return $response;
    }

    /**
     * POST /text-edit/update/{id}
     * Body for raw HTML: { "content": "<updated post_content>", "source_hash": "sha1..." }
     * Body for Cornerstone: { "cornerstone_updates": [{...}], "source_hash": "sha1..." }
     */
    public static function text_edit_update( WP_REST_Request $req ) {
        $id                  = intval( $req->get_param( 'id' ) );
        $new_content         = $req->get_param( 'content' );
        $source_hash         = $req->get_param( 'source_hash' );
        $cornerstone_updates = $req->get_param( 'cornerstone_updates' );
        $mark_links_complete = self::request_flag( $req->get_param( 'mark_internal_links_complete' ) );
        $mark_auto_text_edit = self::request_flag( $req->get_param( 'mark_auto_text_edit_complete' ) );

        if ( ! current_user_can( 'edit_post', $id ) ) {
            return new WP_Error( 'forbidden', 'Insufficient capability.', [ 'status' => 403 ] );
        }

        if ( ! is_string( $source_hash ) || $source_hash === '' ) {
            return new WP_Error( 'missing_source_hash', 'Expected source_hash for optimistic locking.', [ 'status' => 400 ] );
        }

        $post = get_post( $id );
        if ( ! $post ) {
            return new WP_Error( 'not_found', 'Post not found', [ 'status' => 404 ] );
        }

        $cornerstone_document = self::get_cornerstone_document_data( $post->ID );
        $capability           = self::get_text_edit_capability( $post, $cornerstone_document, true );
        if ( empty( $capability['supported'] ) ) {
            return new WP_Error(
                'text_edit_unsupported',
                isset( $capability['reason'] ) ? (string) $capability['reason'] : 'Text editing is not supported for this content.',
                [ 'status' => 400 ]
            );
        }

        if ( isset( $capability['mode'] ) && 'cornerstone' === $capability['mode'] ) {
            if ( ! is_array( $cornerstone_updates ) ) {
                return new WP_Error( 'bad_cornerstone_updates', 'Expected Cornerstone field updates.', [ 'status' => 400 ] );
            }

            $result = self::text_edit_update_cornerstone( $post, $cornerstone_document, $cornerstone_updates, $source_hash );
            if ( is_wp_error( $result ) ) {
                return $result;
            }
            $result = self::maybe_mark_internal_links_complete( $id, $result, $mark_links_complete );
            return self::maybe_mark_auto_text_edit_complete( $id, $result, $mark_auto_text_edit );
        }

        // Recheck on save: an empty dynamic render can also require live content.
        // Never accept a preview of template output as the editable body source.
        $resolved = CC_SEO_Operator_Content_Resolver::resolve( $post );
        if ( is_wp_error( $resolved ) ) { return $resolved; }
        if ( 'rendered_permalink' === $resolved['source'] ) {
            return new WP_Error( 'text_edit_unsupported', 'Live template content is read-only. Edit the original template or custom fields.', [ 'status' => 409 ] );
        }

        if ( ! is_string( $new_content ) ) {
            return new WP_Error( 'bad_content', 'Expected updated post content.', [ 'status' => 400 ] );
        }

        $current_content = (string) $post->post_content;
        $current_hash    = self::content_hash( $current_content );
        if ( ! hash_equals( $current_hash, $source_hash ) ) {
            return new WP_Error(
                'stale_content',
                'This content changed after suggestions were generated. Refresh and try again.',
                [ 'status' => 409, 'current_hash' => $current_hash ]
            );
        }

        $validation = self::validate_text_edit_html( $new_content, $current_content );
        if ( is_wp_error( $validation ) ) {
            return $validation;
        }

        $updated = wp_update_post( [
            'ID'           => $id,
            'post_content' => wp_slash( $new_content ),
        ], true );

        if ( is_wp_error( $updated ) ) {
            return $updated;
        }

        $fresh_post = get_post( $id );
        $saved      = $fresh_post ? (string) $fresh_post->post_content : $new_content;

        $response = self::maybe_mark_internal_links_complete( $id, [
            'ok'          => true,
            'id'          => $id,
            'content'     => $saved,
            'source_hash' => self::content_hash( $saved ),
            'modified'    => $fresh_post ? get_post_modified_time( 'c', true, $fresh_post ) : '',
        ], $mark_links_complete );
        return self::maybe_mark_auto_text_edit_complete( $id, $response, $mark_auto_text_edit );
    }

    private static function maybe_mark_internal_links_complete( $post_id, array $response, $should_mark ) {
        if ( $should_mark ) {
            $completed_at = current_time( 'mysql', true );
            update_post_meta( $post_id, self::INTERNAL_LINK_COMPLETE_META, $completed_at );
            $response['internal_links_complete']     = true;
            $response['internal_links_completed_at'] = $completed_at;
        }
        return $response;
    }

    private static function maybe_mark_auto_text_edit_complete( $post_id, array $response, $should_mark ) {
        if ( $should_mark ) {
            $completed_at = current_time( 'mysql', true );
            update_post_meta( $post_id, self::AUTO_TEXT_EDIT_COMPLETE_META, $completed_at );
            $response['auto_text_edit_complete']     = true;
            $response['auto_text_edit_completed_at'] = $completed_at;
        }
        return $response;
    }

    public static function auto_mark_complete( WP_REST_Request $req ) {
        $post = get_post( (int) $req['id'] );
        if ( ! $post || ! in_array( $post->post_type, [ 'page', 'post' ], true ) ) {
            return new WP_Error( 'not_found', 'Page or post not found.', [ 'status' => 404 ] );
        }
        $feature = sanitize_key( (string) $req->get_param( 'feature' ) );
        if ( 'text_edit' !== $feature ) {
            return new WP_Error( 'invalid_feature', 'Unsupported Auto mode completion feature.', [ 'status' => 400 ] );
        }
        return self::maybe_mark_auto_text_edit_complete( $post->ID, [
            'ok' => true,
            'id' => $post->ID,
        ], true );
    }

    public static function internal_link_catalog( WP_REST_Request $req ) {
        $args = [
            'post_type'      => [ 'page', 'post' ],
            'posts_per_page' => -1,
            'post_status'    => [ 'publish' ],
            'orderby'        => 'title',
            'order'          => 'ASC',
            'fields'         => 'ids',
        ];

        $q = new WP_Query( $args );
        $items = [];
        $counts = [
            'total'    => 0,
            'ready'    => 0,
            'missing'  => 0,
            'stale'    => 0,
            'enriched' => 0,
        ];

        foreach ( $q->posts as $id ) {
            $post = get_post( $id );
            if ( ! $post ) {
                continue;
            }

            $permalink = self::get_post_frontend_permalink( $id );
            $relative  = self::get_post_relative_url( $id );
            if ( '' === $permalink || '' === $relative ) {
                continue;
            }

            $source_hash  = self::internal_link_source_hash( $post );
            $summary      = (string) get_post_meta( $id, '_ccseo_internal_link_summary', true );
            $summary_hash = (string) get_post_meta( $id, '_ccseo_internal_link_summary_hash', true );
            $version      = (string) get_post_meta( $id, '_ccseo_internal_link_summary_version', true );
            $summary_exists = '' !== trim( $summary );
            $is_current   = $summary_exists
                && '' !== $summary_hash
                && hash_equals( $source_hash, $summary_hash )
                && self::INTERNAL_LINK_SUMMARY_VERSION === $version;
            $catalog_record = class_exists( 'CC_SEO_Operator_Content_Catalog' )
                ? CC_SEO_Operator_Content_Catalog::get( $id, $source_hash )
                : [];
            if ( ! empty( $catalog_record['summary'] ) ) {
                $summary        = (string) $catalog_record['summary'];
                $summary_exists = true;
                $is_current     = true;
            }
            $is_enriched = ! empty( $catalog_record )
                && CC_SEO_Operator_Content_Catalog::is_enriched( $catalog_record );

            $counts['total']++;
            if ( $is_current ) {
                $counts['ready']++;
            } elseif ( $summary_exists ) {
                $counts['stale']++;
            } else {
                $counts['missing']++;
            }
            if ( $is_enriched ) {
                $counts['enriched']++;
            }

            $items[] = [
                'id'           => $id,
                'type'         => $post->post_type,
                'title'        => get_the_title( $id ),
                'status'       => $post->post_status,
                'modified'     => get_post_modified_time( 'c', true, $post ),
                'permalink'    => $permalink,
                'relative_url' => $relative,
                'source_hash'  => $source_hash,
                'summary'      => $is_current ? $summary : '',
                'summary_exists' => $summary_exists,
                'summary_current' => $is_current,
                'summary_version' => $is_current ? $version : '',
                'catalog_version' => $is_enriched ? CC_SEO_Operator_Content_Catalog::VERSION : '',
                'catalog_enriched' => $is_enriched,
                'topics'        => $is_enriched ? $catalog_record['topics'] : [],
                'entities'      => $is_enriched ? $catalog_record['entities'] : [],
                'audience'      => $is_enriched ? $catalog_record['audience'] : [],
                'search_intent' => $is_enriched ? $catalog_record['search_intent'] : '',
                'content_role'  => $is_enriched ? $catalog_record['content_role'] : '',
                'keyphrases'    => $is_enriched ? $catalog_record['keyphrases'] : [],
            ];
        }

        return [
            'items' => $items,
            'total' => count( $items ),
            'counts' => $counts,
            'summary_version' => self::INTERNAL_LINK_SUMMARY_VERSION,
        ];
    }

    public static function update_internal_link_catalog_summary( WP_REST_Request $req ) {
        $id          = (int) $req['id'];
        $post        = get_post( $id );
        $summary     = $req->get_param( 'summary' );
        $source_hash = $req->get_param( 'source_hash' );

        if ( ! $post || ! in_array( $post->post_type, [ 'page', 'post' ], true ) ) {
            return new WP_Error( 'not_found', 'Page or post not found.', [ 'status' => 404 ] );
        }
        if ( 'publish' !== $post->post_status ) {
            return new WP_Error( 'invalid_status', 'Only published content can be added to the internal-link catalog.', [ 'status' => 400 ] );
        }
        if ( ! is_string( $summary ) || ! is_string( $source_hash ) || '' === trim( $summary ) || '' === trim( $source_hash ) ) {
            return new WP_Error( 'invalid_summary', 'Expected a summary and source hash.', [ 'status' => 400 ] );
        }

        $current_hash = self::internal_link_source_hash( $post );
        if ( ! hash_equals( $current_hash, trim( $source_hash ) ) ) {
            return new WP_Error(
                'stale_catalog_source',
                'This content changed while its internal-link summary was being generated.',
                [ 'status' => 409, 'current_hash' => $current_hash ]
            );
        }

        $summary = sanitize_textarea_field( $summary );
        $summary = function_exists( 'mb_substr' ) ? mb_substr( $summary, 0, 1800 ) : substr( $summary, 0, 1800 );
        if ( '' === trim( $summary ) ) {
            return new WP_Error( 'invalid_summary', 'The catalog summary was empty after sanitization.', [ 'status' => 400 ] );
        }

        update_post_meta( $id, '_ccseo_internal_link_summary', $summary );
        update_post_meta( $id, '_ccseo_internal_link_summary_hash', $current_hash );
        update_post_meta( $id, '_ccseo_internal_link_summary_version', self::INTERNAL_LINK_SUMMARY_VERSION );
        if ( class_exists( 'CC_SEO_Operator_Content_Catalog' ) ) {
            CC_SEO_Operator_Content_Catalog::merge_summary( $id, $current_hash, $summary );
        }

        $stored_summary = (string) get_post_meta( $id, '_ccseo_internal_link_summary', true );
        $stored_hash    = (string) get_post_meta( $id, '_ccseo_internal_link_summary_hash', true );
        $stored_version = (string) get_post_meta( $id, '_ccseo_internal_link_summary_version', true );
        if ( $stored_summary !== $summary || ! hash_equals( $current_hash, $stored_hash ) || self::INTERNAL_LINK_SUMMARY_VERSION !== $stored_version ) {
            return new WP_Error( 'catalog_summary_store_failed', 'WordPress could not confirm the internal-link catalog summary was stored.', [ 'status' => 500 ] );
        }

        return [
            'ok'          => true,
            'id'          => $id,
            'source_hash' => $current_hash,
            'summary'     => $stored_summary,
            'summary_version' => $stored_version,
        ];
    }

    /**
     * POST /update/{id}
     * Body: { "script": "<script type='application/ld+json'>…</script>" }
     * Inserts/replaces fenced block in post_content. No storage; writes directly.
     */
    public static function update_content( WP_REST_Request $req ) {
        $id     = intval( $req->get_param( 'id' ) );
        $script = $req->get_param( 'script' );

        if ( ! current_user_can( 'edit_post', $id ) ) {
            return new WP_Error( 'forbidden', 'Insufficient capability.', [ 'status' => 403 ] );
        }
        $script = self::normalize_jsonld_script( $script );
        if ( is_wp_error( $script ) ) {
            return $script;
        }

        // If the user can't store <script>, WordPress will strip it; surface an error.
        if ( ! current_user_can( 'unfiltered_html' ) ) {
            return new WP_Error( 'no_unfiltered', 'Your role cannot save <script> tags in content.', [ 'status' => 400 ] );
        }

        $post = get_post( $id );
        if ( ! $post ) {
            return new WP_Error( 'not_found', 'Post not found', [ 'status' => 404 ] );
        }

        $content = $post->post_content ?? '';

        $start = '<!-- cc-seo-operator:start -->';
        $end   = '<!-- cc-seo-operator:end -->';

        $fenced = $start . "\n" . $script . "\n" . $end;

        $existing_markers = self::find_marker_pair( $content );
        if ( $existing_markers ) {
            list( $start, $end ) = $existing_markers;
            // Replace existing fenced block.
            $content = self::replace_between( $content, $start, $end, "\n" . $script . "\n" );
        } else {
            // Append to end (with a separating newline).
            $content = rtrim( $content ) . "\n\n" . $fenced . "\n";
        }

        $updated = wp_update_post( [
            'ID'           => $id,
            'post_content' => wp_slash( $content ),
        ], true );

        if ( is_wp_error( $updated ) ) {
            return $updated;
        }

        return [ 'ok' => true, 'id' => $id, 'content' => $content ];
    }

    /**
     * =============================
     * YOAST BULK ROUTES
     * =============================
     */

    private static function yoast_active() {
        return ( defined( 'WPSEO_VERSION' ) || class_exists( 'WPSEO_Meta' ) || function_exists( 'YoastSEO' ) );
    }

    /**
     * Return a fixed JSON-LD tag with parsed data and HTML-safe JSON encoding.
     * Shared by the save endpoint and public rendering of existing schema.
     */
    public static function normalize_jsonld_script( $script ) {
        if ( ! is_string( $script ) || strlen( $script ) > 1024 * 1024
            || ! preg_match( '#\A\s*<script\b([^>]*)>(.*?)</script>\s*\z#is', $script, $matches )
            || ! preg_match( '#(?:^|\s)type\s*=\s*([\'"])application/ld\+json\1(?:\s|$)#i', $matches[1] ) ) {
            return new WP_Error( 'bad_script', 'Expected one application/ld+json script containing a JSON object or array.', [ 'status' => 400 ] );
        }

        $data = json_decode( $matches[2] );
        if ( JSON_ERROR_NONE !== json_last_error() || ( ! is_object( $data ) && ! is_array( $data ) ) ) {
            return new WP_Error( 'bad_jsonld', 'Schema must contain a valid JSON object or array.', [ 'status' => 400 ] );
        }

        // Rebuild the tag and escape HTML delimiters so JSON cannot execute code.
        $json = wp_json_encode( $data, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES );
        if ( false === $json ) {
            return new WP_Error( 'bad_jsonld', 'Schema could not be encoded safely.', [ 'status' => 400 ] );
        }
        return '<script type="application/ld+json" id="cc-seo-operator" data-catapult-jsonld="1">' . "\n" . $json . "\n</script>";
    }

    private static function validate_text_edit_html( $proposed, $original ) {
        // Existing embeds and scripts may be preserved, but never added or edited.
        $protected = [];
        preg_match_all( '#<(script|style|iframe|object)\b[^>]*>.*?</\1\s*>#is', $original, $blocks );
        $protected = $blocks[0];
        $remaining = str_replace( $protected, '', $original );
        preg_match_all( '%(<!--.*?(-->|$))|(<[^>]*(>|$))%s', $remaining, $tags );
        foreach ( $tags[0] as $tag ) {
            if ( ! preg_match( '#^<\s*/?\s*(script|style|iframe|object)\b#i', $tag ) && wp_kses_post( $tag ) !== $tag ) {
                $protected[] = $tag;
            }
        }

        $safe = $proposed;
        foreach ( array_unique( $protected ) as $index => $fragment ) {
            if ( substr_count( $proposed, $fragment ) > substr_count( $original, $fragment ) ) {
                return new WP_Error( 'unsafe_html', 'Text edits cannot add executable code or unsupported markup.', [ 'status' => 400 ] );
            }
            $safe = str_replace( $fragment, '<!-- ccseo-preserved-' . $index . ' -->', $safe );
        }
        $safe = wp_kses_normalize_entities( $safe );
        if ( wp_kses_post( $safe ) !== $safe ) {
            return new WP_Error( 'unsafe_html', 'Text edits cannot add executable code or unsupported markup.', [ 'status' => 400 ] );
        }
        return true;
    }

    private static function request_flag( $value ) {
        return true === $value || 1 === $value || '1' === $value || 'true' === $value || 'yes' === $value || 'on' === $value;
    }

    private static function normalize_openai_session_handle( $value ) {
        $value = trim( (string) $value );
        return preg_match( '/^[A-Za-z0-9_-]{32,128}$/', $value ) ? $value : '';
    }

    private static function openai_session_transient_key( $user_id, $handle ) {
        return 'ccseo_openai_' . substr( hash( 'sha256', absint( $user_id ) . '|' . $handle ), 0, 40 );
    }

    private static function clear_openai_session_key( $user_id ) {
        $transient_key = (string) get_user_meta( $user_id, self::OPENAI_SESSION_META, true );
        if ( preg_match( '/^ccseo_openai_[a-f0-9]{40}$/', $transient_key ) ) {
            delete_transient( $transient_key );
        }
        delete_user_meta( $user_id, self::OPENAI_SESSION_META );
    }

    private static function get_openai_key( $user_id, $handle ) {
        $remembered = (bool) get_user_meta( $user_id, self::OPENAI_KEY_REMEMBER_META, true );
        if ( $remembered ) {
            return self::decrypt_user_secret( $user_id, (string) get_user_meta( $user_id, self::OPENAI_KEY_META, true ) );
        }
        if ( '' === $handle ) {
            return '';
        }
        return self::decrypt_user_secret(
            $user_id,
            (string) get_transient( self::openai_session_transient_key( $user_id, $handle ) )
        );
    }

    private static function user_secret_key( $user_id ) {
        return hash( 'sha256', wp_salt( 'auth' ) . '|ccseo-user-secret|' . absint( $user_id ), true );
    }

    private static function encrypt_user_secret( $user_id, $value ) {
        try {
            $key = self::user_secret_key( $user_id );
            if ( function_exists( 'sodium_crypto_secretbox' ) ) {
                $nonce = random_bytes( SODIUM_CRYPTO_SECRETBOX_NONCEBYTES );
                return 'sodium:' . base64_encode( $nonce . sodium_crypto_secretbox( $value, $nonce, $key ) );
            }
            if ( function_exists( 'openssl_encrypt' ) ) {
                $iv = random_bytes( 12 );
                $tag = '';
                $cipher = openssl_encrypt( $value, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag );
                if ( false !== $cipher ) {
                    return 'openssl:' . base64_encode( $iv . $tag . $cipher );
                }
            }
        } catch ( Throwable $e ) {
            return '';
        }
        return '';
    }

    private static function decrypt_user_secret( $user_id, $value ) {
        $key = self::user_secret_key( $user_id );
        if ( 0 === strpos( $value, 'sodium:' ) && function_exists( 'sodium_crypto_secretbox_open' ) ) {
            $decoded = base64_decode( substr( $value, 7 ), true );
            if ( false === $decoded || strlen( $decoded ) <= SODIUM_CRYPTO_SECRETBOX_NONCEBYTES ) {
                return '';
            }
            $nonce = substr( $decoded, 0, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES );
            $plain = sodium_crypto_secretbox_open( substr( $decoded, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES ), $nonce, $key );
            return false === $plain ? '' : $plain;
        }
        if ( 0 === strpos( $value, 'openssl:' ) && function_exists( 'openssl_decrypt' ) ) {
            $decoded = base64_decode( substr( $value, 8 ), true );
            if ( false === $decoded || strlen( $decoded ) <= 28 ) {
                return '';
            }
            $plain = openssl_decrypt(
                substr( $decoded, 28 ),
                'aes-256-gcm',
                $key,
                OPENSSL_RAW_DATA,
                substr( $decoded, 0, 12 ),
                substr( $decoded, 12, 16 )
            );
            return false === $plain ? '' : $plain;
        }
        return '';
    }

    private static function content_hash( $content ) {
        return sha1( (string) $content );
    }

    private static function structured_hash( $value ) {
        $normalized = self::normalize_structured_data( $value );
        $for_hash   = self::normalize_structured_data_for_hash( $normalized );
        return sha1( wp_json_encode( $for_hash ) ?: '' );
    }

    private static function yoast_title_template( WP_Post $post ) {
        $saved = self::yoast_get_meta( $post->ID, 'title' );
        if ( '' !== trim( $saved ) ) {
            return $saved;
        }

        if ( class_exists( 'WPSEO_Options' ) && is_callable( [ 'WPSEO_Options', 'get' ] ) ) {
            $template = WPSEO_Options::get( 'title-' . $post->post_type );
            if ( is_string( $template ) && '' !== trim( $template ) ) {
                return $template;
            }
        }

        return '%%title%% %%page%% %%sep%% %%sitename%%';
    }

    private static function yoast_resolve_text( $template, WP_Post $post, $post_title = '' ) {
        $source = clone $post;
        if ( is_string( $post_title ) && '' !== trim( $post_title ) ) {
            $source->post_title = wp_strip_all_tags( $post_title );
        }

        if ( class_exists( 'WPSEO_Replace_Vars' ) ) {
            try {
                $replace_vars = new WPSEO_Replace_Vars();
                return trim( wp_strip_all_tags( (string) $replace_vars->replace( (string) $template, $source ) ) );
            } catch ( Throwable $e ) {
                // Fall through to the conservative replacements below.
            }
        }

        $separator = '-';
        if ( class_exists( 'WPSEO_Options' ) && is_callable( [ 'WPSEO_Options', 'get' ] ) ) {
            $separator = (string) WPSEO_Options::get( 'separator' );
        }
        $resolved = strtr( (string) $template, [
            '%%title%%'    => get_the_title( $source ),
            '%%sitename%%' => get_bloginfo( 'name' ),
            '%%sep%%'      => $separator ?: '-',
            '%%page%%'     => '',
        ] );
        return trim( preg_replace( '/\s+/u', ' ', wp_strip_all_tags( $resolved ) ) );
    }

    public static function yoast_preview_item( WP_REST_Request $req ) {
        if ( ! self::yoast_active() ) {
            return new WP_Error( 'yoast_inactive', 'Yoast SEO is not active.', [ 'status' => 400 ] );
        }
        $post = get_post( (int) $req['id'] );
        if ( ! $post || ! in_array( $post->post_type, [ 'page', 'post' ], true ) ) {
            return new WP_Error( 'not_found', 'Post not found.', [ 'status' => 404 ] );
        }
        $template   = $req->get_param( 'title' );
        $post_title = $req->get_param( 'post_title' );
        $template   = is_string( $template ) ? wp_strip_all_tags( $template ) : self::yoast_title_template( $post );
        return [
            'id'             => $post->ID,
            'title_template' => $template,
            'resolved_title' => self::yoast_resolve_text( $template, $post, is_string( $post_title ) ? $post_title : '' ),
        ];
    }

    public static function editor_context( WP_REST_Request $req ) {
        $post = get_post( (int) $req['id'] );
        if ( ! $post || ! in_array( $post->post_type, [ 'page', 'post' ], true ) ) {
            return new WP_Error( 'not_found', 'Post not found.', [ 'status' => 404 ] );
        }
        $cornerstone = self::get_cornerstone_document_data( $post->ID );
        $resolved = CC_SEO_Operator_Content_Resolver::resolve( $post );
        if ( is_wp_error( $resolved ) ) { return $resolved; }
        $capability  = self::get_text_edit_capability( $post, $cornerstone, false );
        $external    = 'rendered_permalink' === $resolved['source'] || self::has_external_content_editor( $post, $capability );
        $external    = (bool) apply_filters( 'cc_seo_operator_external_content_editor', $external, $post, $capability );
        $script_request = new WP_REST_Request( 'GET', '/cc-seo-operator/v1/script/' . $post->ID );
        $script_request->set_url_params( [ 'id' => $post->ID ] );
        $script_data = self::get_script( $script_request );
        $template    = self::yoast_active() ? self::yoast_title_template( $post ) : '';

        return [
            'id'                => $post->ID,
            'post_type'         => $post->post_type,
            'title'             => get_the_title( $post ),
            'permalink'         => self::get_post_frontend_permalink( $post->ID ),
            'raw_content'       => (string) $post->post_content,
            'rendered_html'     => $resolved['html'],
            'source'            => $resolved['source'],
            'resolution_status' => $resolved['resolution_status'],
            'diagnostics'       => $resolved['diagnostics'],
            'jsonld_script'     => is_array( $script_data ) && isset( $script_data['script'] ) ? $script_data['script'] : '',
            'external_editor'   => $external,
            'external_reason'   => $external ? ( isset( $capability['reason'] ) ? (string) $capability['reason'] : 'The body is managed by an external content editor.' ) : '',
            'yoast_active'      => self::yoast_active(),
            'yoast'             => [
                'focus_keyphrase' => self::yoast_active() ? self::yoast_get_meta( $post->ID, 'focuskw' ) : '',
                'seo_title'       => $template,
                'resolved_title'  => self::yoast_active() ? self::yoast_resolve_text( $template, $post ) : '',
                'meta_desc'       => self::yoast_active() ? self::yoast_get_meta( $post->ID, 'metadesc' ) : '',
            ],
        ];
    }

    private static function has_external_content_editor( WP_Post $post, array $capability ) {
        if ( isset( $capability['mode'] ) && 'cornerstone' === $capability['mode'] ) {
            return true;
        }

        $builder_meta = [
            '_elementor_edit_mode',
            '_elementor_data',
            '_fl_builder_enabled',
            '_fl_builder_data',
            '_wpb_vc_js_status',
            '_bricks_editor_mode',
            '_bricks_page_content_2',
            'ct_builder_shortcodes',
        ];
        foreach ( $builder_meta as $meta_key ) {
            if ( metadata_exists( 'post', $post->ID, $meta_key ) ) {
                return true;
            }
        }
        if ( 'on' === get_post_meta( $post->ID, 'et_pb_use_builder', true ) ) {
            return true;
        }

        return (bool) preg_match( '/\[(?:et_pb_|vc_row|fl_builder_insert_layout|oxygen|bricks_template)/i', (string) $post->post_content );
    }

    private static function internal_link_source_hash( WP_Post $post ) {
        $cornerstone_document = self::get_cornerstone_document_data( $post->ID );
        $rendered              = self::render_text_edit_html( $post, $cornerstone_document );
        $text                  = html_entity_decode( wp_strip_all_tags( (string) $rendered ), ENT_QUOTES | ENT_HTML5, 'UTF-8' );
        $text                  = preg_replace( '/\s+/u', ' ', $text );
        return self::content_hash( trim( (string) $text ) );
    }

    private static function get_post_frontend_permalink( $post_id ) {
        $permalink = get_permalink( $post_id );
        return is_string( $permalink ) ? $permalink : '';
    }

    private static function get_post_relative_url( $post_id ) {
        $permalink = self::get_post_frontend_permalink( $post_id );
        if ( '' === $permalink ) {
            return '';
        }

        $relative = wp_make_link_relative( $permalink );
        if ( ! is_string( $relative ) ) {
            return '';
        }

        if ( '' === $relative ) {
            return '/';
        }

        return $relative;
    }

    private static function get_text_edit_capability( WP_Post $post, $cornerstone_document = null, $scan_cornerstone_fields = false ) {
        $content = (string) $post->post_content;
        $template = get_page_template_slug( $post->ID );
        if ( ( ( $template && 'default' !== $template ) || '' === trim( $content ) ) && ! is_array( $cornerstone_document ) && ! metadata_exists( 'post', $post->ID, '_cornerstone_data' ) ) {
            return [ 'supported' => false, 'mode' => 'live_read_only', 'reason' => 'Template or empty-body content is read-only. Edit the original template or custom fields.' ];
        }

        $has_cornerstone_meta      = metadata_exists( 'post', $post->ID, '_cornerstone_data' ) || metadata_exists( 'post', $post->ID, '_cornerstone_version' );
        $has_cornerstone_shortcode = (bool) preg_match( '/\[(?:cs|x)_[^\]]+/i', $content );

        if ( $has_cornerstone_meta || $has_cornerstone_shortcode ) {
            if ( ! is_array( $cornerstone_document ) ) {
                $cornerstone_document = self::get_cornerstone_document_data( $post->ID );
            }

            if ( ! is_array( $cornerstone_document ) ) {
                return [
                    'supported' => false,
                    'mode'      => 'cornerstone',
                    'reason'    => 'Cornerstone document data is not available for text editing.',
                ];
            }

            if ( $scan_cornerstone_fields ) {
                $fields = self::extract_cornerstone_text_fields( $cornerstone_document );
                if ( ! count( $fields ) ) {
                    return [
                        'supported' => false,
                        'mode'      => 'cornerstone',
                        'reason'    => 'No safely editable Cornerstone text fields were found on this page.',
                    ];
                }
            }

            return [
                'supported' => true,
                'mode'      => 'cornerstone',
                'reason'    => '',
                'storage'   => self::detect_cornerstone_storage_mode( $post, $cornerstone_document ),
            ];
        }

        return [
            'supported' => true,
            'mode'      => 'raw_html',
            'reason'    => '',
        ];
    }

    private static function text_edit_update_cornerstone( WP_Post $post, $cornerstone_document, $cornerstone_updates, $source_hash ) {
        if ( ! self::can_edit_cornerstone_meta( $post->ID ) ) {
            return new WP_Error( 'cornerstone_forbidden', 'You cannot update this post\'s Cornerstone data.', [ 'status' => 403 ] );
        }
        if ( ! is_array( $cornerstone_document ) ) {
            return new WP_Error( 'missing_cornerstone_document', 'Cornerstone document data is not available.', [ 'status' => 400 ] );
        }

        $current_hash = self::structured_hash( $cornerstone_document );
        if ( ! hash_equals( $current_hash, $source_hash ) ) {
            return new WP_Error(
                'stale_content',
                'This Cornerstone document changed after suggestions were generated. Refresh and try again.',
                [ 'status' => 409, 'current_hash' => $current_hash ]
            );
        }

        $updates = self::normalize_cornerstone_updates( $cornerstone_updates );
        if ( is_wp_error( $updates ) ) {
            return $updates;
        }
        if ( ! count( $updates ) ) {
            return new WP_Error( 'empty_cornerstone_updates', 'No Cornerstone text changes were provided.', [ 'status' => 400 ] );
        }

        // Build authority from persisted data, never from the client-supplied paths.
        $allowed_fields = [];
        foreach ( self::extract_cornerstone_text_fields( $cornerstone_document ) as $field ) {
            $allowed_fields[ wp_json_encode( $field['path'] ) ] = $field;
        }
        $seen_paths = [];
        foreach ( $updates as $update ) {
            $path           = $update['path'];
            $path_key       = wp_json_encode( $path );
            if ( ! isset( $allowed_fields[ $path_key ] )
                || $allowed_fields[ $path_key ]['path'] !== $path
                || $allowed_fields[ $path_key ]['field_id'] !== $update['field_id'] ) {
                return new WP_Error( 'cornerstone_field_forbidden', 'Only the current server-approved Cornerstone text fields can be updated.', [ 'status' => 403 ] );
            }
            if ( isset( $seen_paths[ $path_key ] ) ) {
                return new WP_Error( 'duplicate_cornerstone_field', 'Each Cornerstone text field may be updated only once per request.', [ 'status' => 400 ] );
            }
            $seen_paths[ $path_key ] = true;
            $current_value  = self::get_structured_value_by_path( $cornerstone_document, $path, $found );
            $field_id       = isset( $update['field_id'] ) ? (string) $update['field_id'] : 'cornerstone-field';
            $original_value = $update['original_fragment'];
            $proposed_value = $update['proposed_fragment'];

            if ( ! $found || ! is_string( $current_value ) ) {
                return new WP_Error(
                    'cornerstone_path_missing',
                    sprintf( 'Cornerstone field %s could not be found in the saved document.', $field_id ),
                    [ 'status' => 409 ]
                );
            }

            if ( $current_value !== $original_value ) {
                return new WP_Error(
                    'cornerstone_value_changed',
                    sprintf( 'Cornerstone field %s no longer matches the source text.', $field_id ),
                    [ 'status' => 409 ]
                );
            }

            if ( $proposed_value === $original_value ) {
                continue;
            }

            // Metadata writes bypass post_content's KSES filters. Enforce them here.
            $normalized_html = wp_kses_normalize_entities( $proposed_value );
            if ( ! current_user_can( 'unfiltered_html' ) && wp_kses_post( $normalized_html ) !== $normalized_html ) {
                return new WP_Error( 'cornerstone_html_forbidden', 'Your role can only save WordPress-allowed HTML in Cornerstone text fields.', [ 'status' => 403 ] );
            }
            $validation = self::validate_text_edit_html( $proposed_value, $original_value );
            if ( is_wp_error( $validation ) ) {
                return $validation;
            }

            if ( ! self::set_structured_value_by_path( $cornerstone_document, $path, $proposed_value ) ) {
                return new WP_Error(
                    'cornerstone_path_write_failed',
                    sprintf( 'Cornerstone field %s could not be updated.', $field_id ),
                    [ 'status' => 409 ]
                );
            }
        }

        update_post_meta( $post->ID, '_cornerstone_data', wp_slash( $cornerstone_document ) );

        $synced_content = self::sync_cornerstone_post_content( $post->ID );
        if ( is_wp_error( $synced_content ) ) {
            return $synced_content;
        }

        // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- Cornerstone compatibility hook.
        do_action( 'cs_purge_tmp' );
        clean_post_cache( $post->ID );

        $fresh_post      = get_post( $post->ID );
        $fresh_document  = self::get_cornerstone_document_data( $post->ID );
        $fresh_content   = $fresh_post ? (string) $fresh_post->post_content : ( is_string( $synced_content ) ? $synced_content : '' );
        $fresh_rendered  = $fresh_post ? self::render_text_edit_html( $fresh_post, $fresh_document ) : '';
        $fresh_hash      = is_array( $fresh_document ) ? self::structured_hash( $fresh_document ) : $current_hash;

        return [
            'ok'                 => true,
            'id'                 => $post->ID,
            'content'            => $fresh_content,
            'rendered_html'      => $fresh_rendered,
            'cornerstone_fields' => is_array( $fresh_document ) ? self::extract_cornerstone_text_fields( $fresh_document ) : [],
            'source_hash'        => $fresh_hash,
            'modified'           => $fresh_post ? get_post_modified_time( 'c', true, $fresh_post ) : '',
        ];
    }

    private static function get_cornerstone_document_data( $post_id ) {
        if ( ! metadata_exists( 'post', $post_id, '_cornerstone_data' ) ) {
            return null;
        }

        $value = get_post_meta( $post_id, '_cornerstone_data', true );
        if ( '' === $value || null === $value ) {
            return null;
        }

        if ( is_string( $value ) ) {
            $decoded = json_decode( $value, true );
            if ( JSON_ERROR_NONE === json_last_error() ) {
                $value = $decoded;
            }
        }

        $normalized = self::normalize_structured_data( $value );
        return is_array( $normalized ) ? $normalized : null;
    }

    private static function normalize_structured_data( $value ) {
        if ( is_object( $value ) ) {
            $value = (array) $value;
        }

        if ( ! is_array( $value ) ) {
            return $value;
        }

        $normalized = [];
        foreach ( $value as $key => $child ) {
            $normalized[ $key ] = self::normalize_structured_data( $child );
        }

        return $normalized;
    }

    private static function normalize_structured_data_for_hash( $value ) {
        if ( ! is_array( $value ) ) {
            return $value;
        }

        $normalized = [];
        foreach ( $value as $key => $child ) {
            $normalized[ $key ] = self::normalize_structured_data_for_hash( $child );
        }

        if ( self::is_associative_array( $normalized ) ) {
            ksort( $normalized );
        }

        return $normalized;
    }

    private static function is_associative_array( array $value ) {
        $expected = 0;
        foreach ( array_keys( $value ) as $key ) {
            if ( $key !== $expected ) {
                return true;
            }
            $expected++;
        }
        return false;
    }

    private static function call_with_buffered_output( callable $callback, &$buffered_output = '' ) {
        $starting_level = ob_get_level();
        ob_start();

        try {
            $result = $callback();
        } catch ( Throwable $e ) {
            while ( ob_get_level() > $starting_level ) {
                $buffered_output .= (string) ob_get_clean();
            }
            throw $e;
        }

        while ( ob_get_level() > $starting_level ) {
            $buffered_output .= (string) ob_get_clean();
        }

        return $result;
    }

    private static function combine_rendered_output( $rendered, $buffered_output ) {
        $parts = [];

        if ( is_string( $buffered_output ) && '' !== $buffered_output ) {
            $parts[] = $buffered_output;
        }

        if ( is_string( $rendered ) && '' !== $rendered ) {
            $parts[] = $rendered;
        }

        return implode( '', $parts );
    }

    private static function render_content_with_filters_safely( $content ) {
        $buffered_output = '';

        try {
            $rendered = self::call_with_buffered_output(
                static function() use ( $content ) {
                    // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- WordPress core content filter.
                    return apply_filters( 'the_content', (string) $content );
                },
                $buffered_output
            );
        } catch ( Throwable $e ) {
            return is_string( $buffered_output ) ? $buffered_output : '';
        }

        return self::combine_rendered_output( $rendered, $buffered_output );
    }

    private static function render_text_edit_html( WP_Post $post, $cornerstone_document = null ) {
        if ( is_array( $cornerstone_document ) && function_exists( 'cs_render_document_html' ) ) {
            try {
                $buffered_output = '';
                $rendered = self::call_with_buffered_output(
                    static function() use ( $post ) {
                        return cs_render_document_html( $post->ID );
                    },
                    $buffered_output
                );
                $combined = self::combine_rendered_output( $rendered, $buffered_output );
                if ( '' !== $combined ) {
                    return $combined;
                }
            } catch ( Throwable $e ) {
                // Fall through to WordPress content rendering.
            }
        }

        return self::render_content_with_filters_safely( (string) $post->post_content );
    }

    private static function sync_cornerstone_post_content( $post_id ) {
        $content = (string) get_post_field( 'post_content', $post_id );

        if ( function_exists( 'cs_render_document_html_with_comment' ) ) {
            try {
                $rendered = cs_render_document_html_with_comment( $post_id );
                if ( is_string( $rendered ) ) {
                    $content = $rendered;
                }
            } catch ( Throwable $e ) {
                // Leave post_content as-is if Cornerstone's renderer is unavailable.
            }
        }

        $updated = wp_update_post( [
            'ID'           => $post_id,
            'post_content' => wp_slash( $content ),
        ], true );

        if ( is_wp_error( $updated ) ) {
            return $updated;
        }

        return $content;
    }

    private static function detect_cornerstone_storage_mode( WP_Post $post, $cornerstone_document = null ) {
        $content = (string) $post->post_content;

        if ( preg_match( '/\[(?:cs|x)_[^\]]+/i', $content ) ) {
            return 'shortcode';
        }

        if ( is_array( $cornerstone_document ) ) {
            return 'html';
        }

        return 'unknown';
    }

    private static function extract_cornerstone_text_fields( $document ) {
        if ( ! is_array( $document ) ) {
            return [];
        }

        $fields = [];
        self::walk_cornerstone_document( $document, [], '', $fields );
        return $fields;
    }

    private static function walk_cornerstone_document( $value, array $path, $element_type, array &$fields ) {
        if ( is_array( $value ) ) {
            $current_element_type = $element_type;
            if ( isset( $value['_type'] ) && is_string( $value['_type'] ) && '' !== trim( $value['_type'] ) ) {
                $current_element_type = (string) $value['_type'];
            }

            foreach ( $value as $key => $child ) {
                self::walk_cornerstone_document( $child, array_merge( $path, [ $key ] ), $current_element_type, $fields );
            }
            return;
        }

        if ( ! is_string( $value ) || ! self::cornerstone_string_is_editable( $value, $path, $element_type ) ) {
            return;
        }

        $fields[] = [
            'field_id'          => 'cs_' . ( count( $fields ) + 1 ),
            'element_type'      => (string) $element_type,
            'key'               => self::get_last_string_path_part( $path ),
            'path'              => array_values( $path ),
            'path_label'        => self::format_structured_path( $path ),
            'original_fragment' => $value,
            'original_text'     => self::normalize_visible_text( $value ),
        ];
    }

    private static function cornerstone_string_is_editable( $value, array $path, $element_type ) {
        $trimmed = trim( (string) $value );
        if ( '' === $trimmed ) {
            return false;
        }

        if ( preg_match( '/\{\{[\s\S]*?\}\}/', $trimmed ) ) {
            return false;
        }

        if ( preg_match( '#^(https?:)?//#i', $trimmed ) || preg_match( '/^(mailto|tel|sms):/i', $trimmed ) ) {
            return false;
        }

        if ( preg_match( '/^(#(?:[0-9a-f]{3,8})|rgba?\(|hsla?\()/i', $trimmed ) ) {
            return false;
        }

        if ( strlen( $trimmed ) > 20000 ) {
            return false;
        }

        $visible_text = self::normalize_visible_text( $trimmed );
        if ( '' === $visible_text || ! preg_match( '/[A-Za-z]/', $visible_text ) ) {
            return false;
        }

        $raw_last_key = self::get_last_string_path_part( $path );
        if ( ! $path || ! is_string( $path[ count( $path ) - 1 ] ) || 0 === strpos( $raw_last_key, '_' ) ) {
            return false;
        }
        if ( in_array( $raw_last_key, [ '_label', '_fallback_label', '_label_text', '_sortable_label', '_option_label' ], true ) ) {
            return false;
        }

        $path_keys                    = self::get_normalized_path_keys( $path );
        $recent_keys                  = array_slice( $path_keys, -4 );
        $last_key                     = self::normalize_path_key( $raw_last_key );
        $html_field_on_text_element   = 'html' === $last_key && self::cornerstone_element_type_is_text_bearing( $element_type );
        $structured_content_text_key  = self::cornerstone_structured_content_key_is_editable( $raw_last_key, $path_keys );

        // Ancestor names must never turn styling, code, URLs, or settings into text.
        if ( count( array_intersect( $path_keys, self::cornerstone_text_key_denylist() ) )
            || count( array_intersect( self::tokenize_structured_identifier( $element_type ), [ 'code', 'script', 'javascript', 'css', 'raw', 'embed', 'shortcode', 'html' ] ) ) ) {
            return false;
        }
        if ( '' !== trim( $element_type ) && ! self::cornerstone_element_type_is_text_bearing( $element_type ) ) {
            return false;
        }
        if ( 'headline_two' === $last_key ) {
            return false;
        }

        if ( ! $html_field_on_text_element && ! $structured_content_text_key && ! in_array( $last_key, self::cornerstone_text_key_allowlist(), true ) ) {
            return false;
        }

        if ( 'html' === $last_key && ! $html_field_on_text_element ) {
            return false;
        }

        if ( ! $structured_content_text_key && in_array( $last_key, [ 'title', 'label', 'value' ], true ) && ! self::cornerstone_generic_label_key_is_safe( $element_type, $recent_keys ) ) {
            return false;
        }

        return true;
    }

    private static function cornerstone_text_key_allowlist() {
        return [
            'content',
            'text',
            'text_content',
            'text_subheadline_content',
            'title',
            'subtitle',
            'subheadline',
            'headline',
            'heading',
            'html',
            'quote',
            'citation',
            'caption',
            'summary',
            'description',
            'message',
            'label',
            'prefix',
            'suffix',
            'tab_label',
            'tab_title',
            'accordion_title',
            'accordion_content',
            'toggle_title',
            'toggle_content',
            'button_text',
            'button_text_alt',
            'lead',
            'subtext',
            'value',
        ];
    }

    private static function cornerstone_text_key_denylist() {
        return [
            'settings',
            'config',
            'configuration',
            'events',
            'actions',
            'callbacks',
            'parameters',
            'metadata',
            'conditions',
            '_id',
            '_type',
            'id',
            'identifier',
            'slug',
            'class',
            'class_name',
            'style',
            'styles',
            'selector',
            'href',
            'src',
            'url',
            'rel',
            'target',
            'icon',
            'icon_color',
            'custom_css',
            'custom_attributes',
            'font_family',
            'font_size',
            'line_height',
            'letter_spacing',
            'text_align',
            'text_color',
            'margin',
            'padding',
            'width',
            'height',
            'min_width',
            'max_width',
            'min_height',
            'max_height',
            'image',
            'images',
            'video',
            'audio',
            'background',
            'background_color',
            'border',
            'border_color',
            'shadow',
            'opacity',
            'display',
            'position',
            'transform',
            'transition',
            'animation',
            'shortcode',
            'script',
            'code',
            'anchor',
            'anchor_id',
            'modal_id',
        ];
    }

    private static function cornerstone_structured_content_key_is_editable( $raw_last_key, array $path_keys ) {
        if ( count( $path_keys ) < 2 || 'p_data' !== $path_keys[ count( $path_keys ) - 2 ] ) {
            return false;
        }

        $tokens = self::tokenize_structured_identifier( $raw_last_key );
        if ( ! count( $tokens ) ) {
            return false;
        }

        $joined = implode( '_', $tokens );
        $exact_matches = [
            'accordion_content',
            'accordion_title',
            'button_text',
            'button_text_alt',
            'caption',
            'citation',
            'content',
            'description',
            'heading',
            'headline',
            'headline_one',
            'headline_two',
            'headline_three',
            'headline_four',
            'headline_five',
            'headline_six',
            'label',
            'lead',
            'message',
            'prefix',
            'quote',
            'subheadline',
            'subtitle',
            'subtext',
            'suffix',
            'summary',
            'tab_label',
            'tab_title',
            'text',
            'text_content',
            'title',
            'toggle_content',
            'toggle_title',
        ];

        if ( in_array( $joined, $exact_matches, true ) ) {
            return true;
        }

        if ( 'headline' === $tokens[0] && count( $tokens ) <= 2 ) {
            return true;
        }

        return false;
    }

    private static function cornerstone_generic_label_key_is_safe( $element_type, array $recent_keys ) {
        if ( self::cornerstone_element_type_is_text_bearing( $element_type ) ) {
            return true;
        }

        return count( array_intersect( $recent_keys, [ 'tab', 'tabs', 'accordion', 'toggle', 'alert', 'quote', 'button' ] ) ) > 0;
    }

    private static function cornerstone_element_type_is_text_bearing( $element_type ) {
        $normalized_type = self::normalize_path_key( $element_type );
        $safe_types = [
            'accordion',
            'accordion_item',
            'alert',
            'base_alert',
            'base_button',
            'base_headline',
            'base_quote',
            'base_text',
            'base_toggleable',
            'button',
            'card',
            'classic_text',
            'content_area',
            'feature_box',
            'headline',
            'modal',
            'notification',
            'promo',
            'quote',
            'search_dropdown',
            'search_inline',
            'search_modal',
            'statbar',
            'tab',
            'tabs',
            'testimonial',
            'text',
            'text_block',
            'text_editor',
            'toggle',
            'toggleable',
        ];

        if ( in_array( $normalized_type, $safe_types, true ) ) {
            return true;
        }

        return false;
    }

    private static function get_normalized_path_keys( array $path ) {
        $keys = [];
        foreach ( $path as $part ) {
            if ( is_string( $part ) ) {
                $keys[] = self::normalize_path_key( $part );
            }
        }
        return $keys;
    }

    private static function normalize_path_key( $value ) {
        return implode( '_', self::tokenize_structured_identifier( $value ) );
    }

    private static function tokenize_structured_identifier( $value ) {
        $value = preg_replace( '/([a-z0-9])([A-Z])/', '$1_$2', (string) $value );
        $value = strtolower( (string) $value );
        $parts = preg_split( '/[^a-z0-9]+/', $value );

        return array_values( array_filter( array_map( 'trim', is_array( $parts ) ? $parts : [] ), 'strlen' ) );
    }

    private static function normalize_visible_text( $value ) {
        $text = html_entity_decode( wp_strip_all_tags( (string) $value ), ENT_QUOTES, get_bloginfo( 'charset' ) ?: 'UTF-8' );
        $text = preg_replace( '/\s+/u', ' ', $text );
        return trim( (string) $text );
    }

    private static function get_last_string_path_part( array $path ) {
        for ( $index = count( $path ) - 1; $index >= 0; $index-- ) {
            if ( is_string( $path[ $index ] ) ) {
                return (string) $path[ $index ];
            }
        }

        return '';
    }

    private static function format_structured_path( array $path ) {
        if ( ! count( $path ) ) {
            return '(root)';
        }

        $out = '';
        foreach ( $path as $part ) {
            if ( is_int( $part ) ) {
                $out .= '[' . $part . ']';
                continue;
            }

            if ( '' !== $out ) {
                $out .= '.';
            }
            $out .= (string) $part;
        }

        return $out;
    }

    private static function normalize_cornerstone_updates( $updates ) {
        if ( ! is_array( $updates ) || array_values( $updates ) !== $updates ) {
            return new WP_Error( 'bad_cornerstone_updates', 'Cornerstone updates must be a list.', [ 'status' => 400 ] );
        }
        $normalized = [];

        foreach ( is_array( $updates ) ? $updates : [] as $update ) {
            if ( ! is_array( $update ) ) {
                return new WP_Error( 'bad_cornerstone_update', 'Every Cornerstone update must be an object.', [ 'status' => 400 ] );
            }

            $path = self::normalize_structured_path_array( isset( $update['path'] ) ? $update['path'] : [] );
            if ( ! count( $path ) ) {
                return new WP_Error( 'bad_cornerstone_path', 'Each Cornerstone update requires a valid path.', [ 'status' => 400 ] );
            }

            $original_fragment = isset( $update['original_fragment'] ) && is_string( $update['original_fragment'] ) ? $update['original_fragment'] : null;
            $proposed_fragment = isset( $update['proposed_fragment'] ) && is_string( $update['proposed_fragment'] ) ? $update['proposed_fragment'] : null;
            if ( null === $original_fragment || null === $proposed_fragment || ! isset( $update['field_id'] ) || ! is_string( $update['field_id'] ) || '' === $update['field_id'] ) {
                return new WP_Error( 'bad_cornerstone_update', 'Each Cornerstone update requires its server field ID and original and proposed text.', [ 'status' => 400 ] );
            }

            $normalized[] = [
                'field_id'          => isset( $update['field_id'] ) ? (string) $update['field_id'] : '',
                'path'              => $path,
                'original_fragment' => $original_fragment,
                'proposed_fragment' => $proposed_fragment,
            ];
        }

        return $normalized;
    }

    private static function normalize_structured_path_array( $path ) {
        if ( ! is_array( $path ) || array_values( $path ) !== $path ) {
            return [];
        }
        $normalized = [];

        foreach ( is_array( $path ) ? $path : [] as $part ) {
            if ( is_int( $part ) ) {
                $normalized[] = $part;
                continue;
            }

            if ( is_string( $part ) && preg_match( '/^\d+$/', $part ) && (string) intval( $part ) === $part ) {
                $normalized[] = intval( $part );
                continue;
            }

            if ( is_string( $part ) && '' !== $part ) {
                $normalized[] = $part;
                continue;
            }
            return [];
        }

        return $normalized;
    }

    private static function get_structured_value_by_path( $value, array $path, &$found = false ) {
        $current = $value;

        foreach ( $path as $part ) {
            if ( ! is_array( $current ) || ! array_key_exists( $part, $current ) ) {
                $found = false;
                return null;
            }

            $current = $current[ $part ];
        }

        $found = true;
        return $current;
    }

    private static function set_structured_value_by_path( &$value, array $path, $replacement ) {
        if ( ! is_array( $value ) || ! count( $path ) ) {
            return false;
        }

        $current =& $value;
        $last    = array_pop( $path );

        foreach ( $path as $part ) {
            if ( ! is_array( $current ) || ! array_key_exists( $part, $current ) ) {
                return false;
            }

            $current =& $current[ $part ];
        }

        if ( ! is_array( $current ) || ! array_key_exists( $last, $current ) ) {
            return false;
        }

        $current[ $last ] = $replacement;
        return true;
    }

    private static function yoast_get_meta( $post_id, $key ) {
        // Prefer Yoast's API when available.
        if ( class_exists( 'WPSEO_Meta' ) && method_exists( 'WPSEO_Meta', 'get_value' ) ) {
            return (string) WPSEO_Meta::get_value( $key, $post_id );
        }

        // Fallback to post meta keys.
        $map = [
            'focuskw'  => '_yoast_wpseo_focuskw',
            'title'    => '_yoast_wpseo_title',
            'metadesc' => '_yoast_wpseo_metadesc',
        ];
        $meta_key = isset( $map[ $key ] ) ? $map[ $key ] : '';
        if ( ! $meta_key ) return '';
        return (string) get_post_meta( $post_id, $meta_key, true );
    }

    private static function yoast_set_meta( $post_id, $key, $value ) {
        $value = is_string( $value ) ? $value : '';

        // Prefer Yoast's API when available.
        if ( class_exists( 'WPSEO_Meta' ) && method_exists( 'WPSEO_Meta', 'set_value' ) ) {
            try {
                WPSEO_Meta::set_value( $key, $value, $post_id );
            } catch ( Throwable $e ) {
                // Fall through to update_post_meta.
            }
        }

        // Always also set the canonical meta key directly (safe fallback).
        $map = [
            'focuskw'  => '_yoast_wpseo_focuskw',
            'title'    => '_yoast_wpseo_title',
            'metadesc' => '_yoast_wpseo_metadesc',
        ];
        if ( isset( $map[ $key ] ) ) {
            update_post_meta( $post_id, $map[ $key ], $value );
        }

        // Yoast sometimes stores an additional text input field for the focus keyword.
        if ( $key === 'focuskw' ) {
            update_post_meta( $post_id, '_yoast_wpseo_focuskw_text_input', $value );
        }
    }

    private static function yoast_maybe_reindex_post( $post_id ) {
        // Lightweight: let Yoast hooks run if present.
        // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- Yoast compatibility hook.
        do_action( 'wpseo_save_post', $post_id );
        // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- Yoast compatibility hook.
        do_action( 'wpseo_saved_postdata', $post_id );

        if ( ! function_exists( 'YoastSEO' ) ) {
            return;
        }

        try {
            $yoast = YoastSEO();
            if ( ! is_object( $yoast ) || ! isset( $yoast->classes ) || ! is_object( $yoast->classes ) ) {
                return;
            }

            $classes = $yoast->classes;
            $container = isset( $classes->container ) ? $classes->container : null;

            if ( ! $container || ! is_object( $container ) || ! method_exists( $container, 'get' ) ) {
                return;
            }

            $watcher_class = '\\Yoast\\WP\\SEO\\Integrations\\Watchers\\Indexable_Post_Watcher';
            if ( method_exists( $container, 'has' ) && ! $container->has( $watcher_class ) ) {
                return;
            }

            $watcher = $container->get( $watcher_class );
            if ( ! is_object( $watcher ) ) {
                return;
            }

            // Method names vary across Yoast versions; try a few safe candidates.
            foreach ( [
                'build_indexable',
                'build_indexable_for_post',
                'ensure_indexable',
                'update_indexable',
                'watch',
            ] as $method ) {
                if ( method_exists( $watcher, $method ) ) {
                    try {
                        $watcher->{$method}( $post_id );
                    } catch ( Throwable $e ) {
                        // Ignore.
                    }
                    break;
                }
            }
        } catch ( Throwable $e ) {
            // Ignore.
        }
    }

    /**
     * GET /yoast/list?post_type=page|post&per_page=50&page=1&search=...&published_only=1
     */
    public static function yoast_list_items( WP_REST_Request $req ) {
        if ( ! self::yoast_active() ) {
            return new WP_Error( 'yoast_inactive', 'Yoast SEO is not active.', [ 'status' => 400 ] );
        }

        $type     = $req->get_param( 'post_type' );
        $per_page = max( 1, min( 100, intval( $req->get_param( 'per_page' ) ?: 50 ) ) );
        $paged    = max( 1, intval( $req->get_param( 'page' ) ?: 1 ) );
        $search   = sanitize_text_field( $req->get_param( 'search' ) ?: '' );

        $published_only = $req->get_param( 'published_only' );
        $published_only = ( $published_only === '1' || $published_only === 1 || $published_only === true || $published_only === 'true' );

        if ( ! in_array( $type, [ 'page', 'post' ], true ) ) {
            return new WP_Error( 'invalid_type', 'Only pages and posts are supported.', [ 'status' => 400 ] );
        }

        $post_status = $published_only ? [ 'publish' ] : [ 'publish', 'draft', 'pending', 'future', 'private' ];

        $args = [
            'post_type'      => $type,
            'posts_per_page' => $per_page,
            'paged'          => $paged,
            'post_status'    => $post_status,
            's'              => $search,
            'orderby'        => 'modified',
            'order'          => 'DESC',
            'fields'         => 'ids',
        ];

        $q = new WP_Query( $args );
        $items = [];

        foreach ( $q->posts as $id ) {
            $post = get_post( $id );
            if ( ! $post ) continue;
            $title_template = self::yoast_title_template( $post );

            $items[] = [
                'id'        => $id,
                'title'     => get_the_title( $id ),
                'status'    => $post->post_status,
                'modified'  => get_post_modified_time( 'c', true, $post ),
                'edit_link' => get_edit_post_link( $id, '' ),
                'yoast'     => [
                    'focus_keyphrase' => self::yoast_get_meta( $id, 'focuskw' ),
                    'seo_title'       => $title_template,
                    'resolved_title'  => self::yoast_resolve_text( $title_template, $post ),
                    'meta_desc'       => self::yoast_get_meta( $id, 'metadesc' ),
                ],
            ];
        }

        return [
            'items'        => $items,
            'total'        => intval( $q->found_posts ),
            'total_pages'  => intval( $q->max_num_pages ),
            'per_page'     => $per_page,
            'page'         => $paged,
        ];
    }

    /**
     * POST /yoast/update/{id}
     * Body: { "focus_keyphrase": "...", "title": "...", "meta_desc": "..." }
     */
    public static function yoast_update_item( WP_REST_Request $req ) {
        if ( ! self::yoast_active() ) {
            return new WP_Error( 'yoast_inactive', 'Yoast SEO is not active.', [ 'status' => 400 ] );
        }

        $id = intval( $req->get_param( 'id' ) );
        if ( ! current_user_can( 'edit_post', $id ) ) {
            return new WP_Error( 'forbidden', 'Insufficient capability.', [ 'status' => 403 ] );
        }

        $post = get_post( $id );
        if ( ! $post ) {
            return new WP_Error( 'not_found', 'Post not found', [ 'status' => 404 ] );
        }

        $focus = $req->get_param( 'focus_keyphrase' );
        $title = $req->get_param( 'title' );
        $desc  = $req->get_param( 'meta_desc' );

        $focus = is_string( $focus ) ? sanitize_text_field( $focus ) : '';
        $title = is_string( $title ) ? wp_strip_all_tags( $title ) : '';
        $desc  = is_string( $desc ) ? wp_strip_all_tags( $desc ) : '';

        // Persist.
        self::yoast_set_meta( $id, 'focuskw', $focus );
        self::yoast_set_meta( $id, 'title', $title );
        self::yoast_set_meta( $id, 'metadesc', $desc );

        // Nudge Yoast to refresh indexables if possible.
        self::yoast_maybe_reindex_post( $id );

        return [
            'ok'   => true,
            'id'   => $id,
            'yoast'=> [
                'focus_keyphrase' => self::yoast_get_meta( $id, 'focuskw' ),
                'seo_title'       => self::yoast_get_meta( $id, 'title' ),
                'meta_desc'       => self::yoast_get_meta( $id, 'metadesc' ),
            ],
        ];
    }

    private static function between( $text, $start, $end ) {
        $pos = strpos( $text, $start );
        if ( $pos === false ) return '';
        $pos += strlen( $start );
        $endPos = strpos( $text, $end, $pos );
        if ( $endPos === false ) return '';
        return substr( $text, $pos, $endPos - $pos );
    }

    private static function find_marker_pair( $content ) {
        $pairs = [
            [ '<!-- cc-seo-operator:start -->', '<!-- cc-seo-operator:end -->' ],
            [ '<!-- catapult-jsonld-cloud:start -->', '<!-- catapult-jsonld-cloud:end -->' ],
        ];

        foreach ( $pairs as $pair ) {
            if ( str_contains( $content, $pair[0] ) && str_contains( $content, $pair[1] ) ) {
                return $pair;
            }
        }

        return null;
    }

    private static function replace_between( $text, $start, $end, $replacement ) {
        $pos = strpos( $text, $start );
        if ( $pos === false ) return $text;
        $pos2 = strpos( $text, $end, $pos + strlen( $start ) );
        if ( $pos2 === false ) return $text;
        return substr( $text, 0, $pos + strlen( $start ) ) . $replacement . substr( $text, $pos2 );
    }
}
