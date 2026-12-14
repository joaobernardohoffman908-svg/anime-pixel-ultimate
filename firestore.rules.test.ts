// Security rules verification spec for Anime Pixel Legends playerAccounts.
export const DIRTY_DOZEN_EXPECTATIONS = [
  'unauthenticated_access_denied',
  'cross_user_read_write_denied',
  'unverified_email_denied',
  'spoofed_owner_uid_denied',
  'shadow_field_injection_denied',
  'immutable_owner_or_created_at_denied',
  'forged_server_timestamp_denied',
  'invalid_document_id_denied',
  'oversized_array_or_invalid_squad_denied',
  'oversized_string_denied',
  'invalid_field_types_denied',
  'collection_list_scrape_denied',
] as const;
