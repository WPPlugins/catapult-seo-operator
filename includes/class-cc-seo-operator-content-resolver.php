<?php
if ( ! defined( 'ABSPATH' ) ) { exit; }

/** Read-only resolution. Never copy template output into the editor source. */
class CC_SEO_Operator_Content_Resolver {
    private static $resolving = false;

    public static function resolve( WP_Post $post ) {
        if ( ! current_user_can( 'edit_post', $post->ID ) ) {
            return self::error( 'content_forbidden', 'You cannot preview this content.', 403 );
        }
        if ( self::$resolving || ! empty( $_SERVER['HTTP_X_CATAPULT_CONTENT_FETCH'] ) ) {
            return self::error( 'content_recursion', 'Recursive content resolution was blocked.' );
        }
        self::$resolving = true;
        // setup_postdata changes these globals; restore the exact prior context.
        $names = [ 'post', 'id', 'authordata', 'currentday', 'currentmonth', 'page', 'pages', 'multipage', 'more', 'numpages' ];
        $saved = [];
        foreach ( $names as $name ) {
            $saved[$name] = [ array_key_exists( $name, $GLOBALS ), $GLOBALS[$name] ?? null ];
        }
        $level = ob_get_level();
        try {
            $GLOBALS['post'] = $post;
            setup_postdata( $post );
            ob_start();
            // WordPress's the_content pipeline calls do_blocks: nested blocks,
            // core/block references (synced patterns) and dynamic render callbacks.
            if ( function_exists( 'cs_render_document_html' ) && get_post_meta( $post->ID, '_cornerstone_data', true ) ) {
                try {
                    $html = cs_render_document_html( $post->ID );
                    $source = 'cornerstone';
                } catch ( Throwable $e ) {
                    // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- Invoke the existing WordPress content pipeline.
                    $html = apply_filters( 'the_content', $post->post_content );
                    $source = has_blocks( $post->post_content ) ? 'wordpress_blocks' : 'classic_content';
                }
                if ( '' === trim( (string) $html ) && '' === trim( (string) ob_get_contents() ) ) {
                    // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- Invoke the existing WordPress content pipeline.
                    $html = apply_filters( 'the_content', $post->post_content );
                    $source = has_blocks( $post->post_content ) ? 'wordpress_blocks' : 'classic_content';
                }
            } else {
                // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- Invoke the existing WordPress content pipeline.
                $html = apply_filters( 'the_content', $post->post_content );
                $source = has_blocks( $post->post_content ) ? 'wordpress_blocks' : 'classic_content';
            }
            $output = '';
            while ( ob_get_level() > $level ) { $output = ob_get_clean() . $output; }
            $clean = self::extract( $output . (string) $html, false );
            if ( is_wp_error( $clean ) ) { return $clean; }
            $template = get_page_template_slug( $post->ID );
            // Custom templates may render fields instead of (or beyond) the body.
            $needs_live = '' === self::text( $clean ) || ( 'cornerstone' !== $source && $template && 'default' !== $template );
            if ( $needs_live && 'publish' === $post->post_status && ! $post->post_password && is_post_publicly_viewable( $post ) ) {
                $live = self::fetch( get_permalink( $post ) );
                if ( is_wp_error( $live ) ) { return $live; }
                $clean = self::extract( $live, true );
                if ( is_wp_error( $clean ) ) { return $clean; }
                $source = 'rendered_permalink';
            } elseif ( $needs_live && '' === self::text( $clean ) ) {
                return self::error( 'content_preview_unavailable', 'This template requires a live render. Public fallback is disabled for unpublished or password-protected content.', 409 );
            }
            return [
                'html' => $clean,
                'source' => $source,
                'resolution_status' => '' === self::text( $clean ) ? 'empty' : 'resolved',
                'diagnostics' => [ 'template' => $template ?: 'default', 'public_fallback' => 'rendered_permalink' === $source ],
            ];
        } catch ( Throwable $e ) {
            // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- Preserve the existing Catapult diagnostics hook.
            do_action( 'catapult_content_resolution_error', $e, $post );
            return self::error( 'content_render_failed', 'WordPress content rendering failed. Check the page renderer and server diagnostics.' );
        } finally {
            while ( ob_get_level() > $level ) { ob_end_clean(); }
            foreach ( $saved as $name => $value ) {
                // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedVariableFound -- Restore only the allowlisted WordPress globals captured above.
                if ( $value[0] ) { $GLOBALS[$name] = $value[1]; } else { unset( $GLOBALS[$name] ); }
            }
            self::$resolving = false;
        }
    }

    private static function error( $code, $message, $status = 502 ) {
        return new WP_Error( $code, $message, [ 'status' => $status ] );
    }

    private static function text( $html ) {
        return trim( html_entity_decode( wp_strip_all_tags( $html ), ENT_QUOTES | ENT_HTML5, 'UTF-8' ), " \t\n\r\0\x0B\xC2\xA0" );
    }

    private static function same_site( $url ) {
        $home = wp_parse_url( home_url( '/' ) );
        $parts = wp_parse_url( $url );
        return is_array( $parts ) && empty( $parts['user'] ) && empty( $parts['pass'] )
            && in_array( $parts['scheme'] ?? '', [ 'http', 'https' ], true )
            && strtolower( $parts['host'] ?? '' ) === strtolower( $home['host'] ?? '' )
            && ( $parts['port'] ?? ( 'https' === $parts['scheme'] ? 443 : 80 ) ) === ( $home['port'] ?? ( 'https' === $home['scheme'] ? 443 : 80 ) )
            && ! ( 'https' === $home['scheme'] && 'https' !== $parts['scheme'] );
    }

    private static function fetch( $url ) {
        // No cookies, authorization headers or preview tokens cross this boundary.
        // Redirects are surfaced rather than following a login/home/off-site page.
        if ( ! self::same_site( $url ) ) {
            return self::error( 'content_unsafe_url', 'The permalink is not a same-site URL.' );
        }
        $response = wp_safe_remote_get( $url, [
            'timeout' => 8, 'redirection' => 0, 'limit_response_size' => 2097153,
            'cookies' => [], 'headers' => [ 'X-Catapult-Content-Fetch' => '1', 'Accept' => 'text/html' ],
        ] );
        if ( is_wp_error( $response ) ) {
            return self::error( 'content_fetch_failed', 'The live page request failed or timed out. Try again or check loopback access.' );
        }
        $status = wp_remote_retrieve_response_code( $response );
        if ( $status >= 300 && $status < 400 ) {
            return self::error( 'content_redirect', 'The live page redirected. Check its canonical permalink or access restrictions.' );
        }
        if ( 200 !== $status ) {
            return self::error( 'content_http_error', 'The live page returned HTTP ' . (int) $status . '.' );
        }
        $type = wp_remote_retrieve_header( $response, 'content-type' );
        $body = wp_remote_retrieve_body( $response );
        if ( false === stripos( (string) $type, 'text/html' ) || strlen( $body ) > 2097152 || '' === trim( $body ) ) {
            return self::error( 'content_invalid_response', 'The live page returned empty, oversized or non-HTML output.' );
        }
        return $body;
    }

    /** Retain semantic HTML, but never execute remote markup in the admin UI. */
    public static function extract( $html, $document ) {
        if ( ! class_exists( 'DOMDocument' ) ) {
            return self::error( 'content_dom_unavailable', 'PHP DOM is required for safe content extraction.' );
        }
        $dom = new DOMDocument();
        $previous = libxml_use_internal_errors( true );
        try {
            $loaded = $dom->loadHTML( '<?xml encoding="UTF-8">' . ( $document ? $html : '<html><body><div id="cjg-fragment">' . $html . '</div></body></html>' ), LIBXML_NONET );
        } finally {
            libxml_clear_errors();
            libxml_use_internal_errors( $previous );
        }
        if ( ! $loaded ) { return self::error( 'content_parse_failed', 'HTML could not be parsed.' ); }
        $xpath = new DOMXPath( $dom );
        // Remove chrome and executable content before locating the primary region.
        if ( $document && $xpath->query( '//*[@id="loginform" or @id="challenge-form" or @id="cf-challenge-running"]|//form[contains(@class,"post-password-form")]' )->length ) {
            return self::error( 'content_access_blocked', 'The live page requires authentication or passed back an access challenge.' );
        }
        $remove = $xpath->query( '//script|//style|//noscript|//nav|//footer|//aside|//form|//iframe|//object|//embed|//template|//header[not(ancestor::article or ancestor::main)]|//*[@hidden or @aria-hidden="true" or @role="navigation" or @role="banner" or @role="contentinfo" or @role="dialog"]' );
        foreach ( iterator_to_array( $remove ) as $node ) { $node->parentNode->removeChild( $node ); }
        foreach ( iterator_to_array( $xpath->query( '//*[@id or @class]' ) ) as $node ) {
            $labels = $node->getAttribute( 'id' ) . ' ' . $node->getAttribute( 'class' );
            if ( preg_match( '/(?:^|[\s_-])(?:cookie|consent|sidebar|widget|related-posts|site-header|site-footer|wp-block-navigation)(?:$|[\s_-])/i', $labels ) && $node->parentNode ) {
                $node->parentNode->removeChild( $node );
            }
        }
        $root = null;
        $queries = $document ? [ '//main|//*[@role="main"]', '//article', '//*[contains(concat(" ",normalize-space(@class)," ")," entry-content ") or @id="content" or @id="main-content"]' ] : [ '//*[@id="cjg-fragment"]' ];
        foreach ( $queries as $query ) {
            $nodes = $xpath->query( $query );
            if ( 1 === $nodes->length ) { $root = $nodes->item( 0 ); break; }
        }
        if ( ! $root ) {
            return self::error( 'content_primary_missing', 'No unambiguous primary content region was found. The page may be blocked or the template needs a main element.' );
        }
        $result = '';
        foreach ( $root->childNodes as $child ) { $result .= $dom->saveHTML( $child ); }
        // Small semantic allowlist preserves articles, tables, links and FAQs.
        $allowed = [];
        foreach ( [ 'div', 'section', 'article', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'a', 'strong', 'em', 'b', 'i', 'span', 'br', 'hr', 'blockquote', 'figure', 'figcaption', 'details', 'summary', 'sup', 'sub', 'pre', 'code' ] as $tag ) {
            $allowed[$tag] = [ 'href' => true, 'title' => true, 'colspan' => true, 'rowspan' => true, 'scope' => true, 'start' => true ];
        }
        $result = wp_kses( $result, $allowed );
        if ( $document && '' === self::text( $result ) ) {
            return self::error( 'content_primary_empty', 'The live page primary content region is empty.' );
        }
        return $result;
    }
}
