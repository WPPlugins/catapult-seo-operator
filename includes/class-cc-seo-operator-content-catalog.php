<?php
if ( ! defined( 'ABSPATH' ) ) { exit; }

/**
 * One versioned content-intelligence record shared by internal linking and
 * Blog Writer. Source HTML remains in WordPress; cloud requests receive only
 * the bounded projection needed for the requested job.
 */
class CC_SEO_Operator_Content_Catalog {
    const VERSION  = '2';
    const META_KEY = '_ccseo_content_catalog';

    public static function get( $post_id, $source_hash = '' ) {
        $record = get_post_meta( $post_id, self::META_KEY, true );
        $record = is_array( $record ) ? $record : [];

        if ( empty( $record ) ) {
            $legacy_summary = (string) get_post_meta( $post_id, '_ccseo_internal_link_summary', true );
            $legacy_hash    = (string) get_post_meta( $post_id, '_ccseo_internal_link_summary_hash', true );
            if ( '' !== trim( $legacy_summary ) && '' !== $legacy_hash && ( '' === $source_hash || hash_equals( $source_hash, $legacy_hash ) ) ) {
                $record = [
                    'version'     => self::VERSION,
                    'source_hash' => $legacy_hash,
                    'summary'     => $legacy_summary,
                    'topics'      => [],
                    'entities'    => [],
                    'audience'    => [],
                    'search_intent' => '',
                    'content_role'  => '',
                    'keyphrases'    => [],
                ];
            }
        }

        if ( empty( $record ) || self::VERSION !== (string) ( $record['version'] ?? '' ) ) {
            return [];
        }
        if ( '' !== $source_hash ) {
            $stored_hash = (string) ( $record['source_hash'] ?? '' );
            if ( '' === $stored_hash || ! hash_equals( $source_hash, $stored_hash ) ) {
                return [];
            }
        }

        return self::sanitize_record( $record );
    }

    public static function store( $post_id, $source_hash, array $entry ) {
        $record = self::sanitize_record( array_merge( $entry, [
            'version'     => self::VERSION,
            'source_hash' => (string) $source_hash,
            'updated_at'  => gmdate( 'c' ),
        ] ) );
        update_post_meta( $post_id, self::META_KEY, $record );

        // Keep the legacy internal-link cache synchronized while existing
        // clients transition to the unified record.
        if ( '' !== $record['summary'] ) {
            update_post_meta( $post_id, '_ccseo_internal_link_summary', $record['summary'] );
            update_post_meta( $post_id, '_ccseo_internal_link_summary_hash', $record['source_hash'] );
            update_post_meta( $post_id, '_ccseo_internal_link_summary_version', CC_SEO_Operator_REST::INTERNAL_LINK_SUMMARY_VERSION );
        }

        return self::get( $post_id, $source_hash );
    }

    public static function merge_summary( $post_id, $source_hash, $summary ) {
        $record = self::get( $post_id, $source_hash );
        $record['summary'] = sanitize_textarea_field( (string) $summary );
        return self::store( $post_id, $source_hash, $record );
    }

    public static function is_enriched( array $record ) {
        return ! empty( $record['summary'] )
            && ( ! empty( $record['topics'] ) || ! empty( $record['keyphrases'] ) )
            && ! empty( $record['search_intent'] );
    }

    private static function sanitize_record( array $record ) {
        return [
            'version'       => sanitize_text_field( (string) ( $record['version'] ?? self::VERSION ) ),
            'source_hash'   => sanitize_text_field( (string) ( $record['source_hash'] ?? '' ) ),
            'summary'       => self::limit_textarea( $record['summary'] ?? '', 1800 ),
            'topics'        => self::string_list( $record['topics'] ?? [], 8, 100 ),
            'entities'      => self::string_list( $record['entities'] ?? [], 8, 100 ),
            'audience'      => self::string_list( $record['audience'] ?? [], 4, 100 ),
            'search_intent' => sanitize_key( (string) ( $record['search_intent'] ?? '' ) ),
            'content_role'  => sanitize_key( (string) ( $record['content_role'] ?? '' ) ),
            'keyphrases'    => self::string_list( $record['keyphrases'] ?? [], 8, 100 ),
            'updated_at'    => sanitize_text_field( (string) ( $record['updated_at'] ?? '' ) ),
        ];
    }

    private static function string_list( $value, $limit, $max_length ) {
        $values = is_array( $value ) ? array_slice( $value, 0, $limit ) : [];
        return array_values( array_filter( array_map( function( $item ) use ( $max_length ) {
            $item = sanitize_text_field( (string) $item );
            return function_exists( 'mb_substr' ) ? mb_substr( $item, 0, $max_length ) : substr( $item, 0, $max_length );
        }, $values ) ) );
    }

    private static function limit_textarea( $value, $length ) {
        $value = sanitize_textarea_field( (string) $value );
        return function_exists( 'mb_substr' ) ? mb_substr( $value, 0, $length ) : substr( $value, 0, $length );
    }
}
