/**
 * Storm-chaser channel registry (§18).
 *
 * Link-only by design: live status cannot be verified without a YouTube
 * Data API key, and creator broadcasts must never be downloaded, restreamed,
 * or redistributed. Entries carry the official channel URL (verified from
 * public sources during the 2026-12-31 audit) and an explicit unverified
 * flag where identity could not be confirmed — never guess a handle.
 * Archived streams are never presented as current live coverage.
 */

export type StormChaserChannel = {
  name: string;
  handle: string | null;
  channelUrl: string | null;
  verified: boolean;
  note: string;
};

export const STORM_CHASER_CHANNELS: StormChaserChannel[] = [
  {
    name: 'Brandon Copic',
    handle: '@BrandonCopicWx',
    channelUrl: 'https://youtube.com/@BrandonCopicWx',
    verified: true,
    note: 'Verified in multiple official RyanhallYall stream descriptions (2026-12).',
  },
  {
    name: 'Freddy McKinney',
    handle: '@FreddyMcKinney',
    channelUrl: 'https://youtube.com/@FreddyMcKinney',
    verified: true,
    note: 'Verified in official RyanhallYall stream descriptions (2026-12).',
  },
  {
    name: 'Jaden Pappenheim',
    handle: '@JadenPappenheimWx',
    channelUrl: 'https://youtube.com/@JadenPappenheimWx',
    verified: true,
    note: 'Verified in official RyanhallYall stream descriptions (2026-12).',
  },
  {
    name: 'Brad Arnold',
    handle: '@StormChaserBradArnold',
    channelUrl: 'https://youtube.com/@StormChaserBradArnold',
    verified: true,
    note: 'Verified in official RyanhallYall stream descriptions (2026-12).',
  },
  {
    name: 'Brandon Adair',
    handle: null,
    channelUrl: null,
    verified: false,
    note: 'Named in the project spec, but no official handle was confirmed in audit sources. Do not guess a URL — supply the verified channel link before listing.',
  },
];

export const STORM_CHASER_NOTES =
  'Live status is not verified in-app (requires a YouTube Data API key). Links open the creator\u2019s official channel; streams are watched on the creator\u2019s page/embed only.';
