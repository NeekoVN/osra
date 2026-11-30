import { parseOszPackage, OszDifficultyEntry } from '../binary/OszParser.ts';

export interface MirrorFetchResult {
  beatmap: OszDifficultyEntry;
  audioBlobUrl?: string;
  backgroundBlobUrl?: string;
  beatmapsetId: number;
  beatmapId: number;
  difficultyRating?: number;
}

interface MirrorMetadata {
  beatmapsetId: number;
  beatmapId?: number;
  difficultyRating?: number;
}

interface DownloadCandidate {
  name: string;
  url: string;
}

interface MirrorProvider {
  name: string;
  candidates: DownloadCandidate[];
}

function isValidZip(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 100) return false;
  const header = new Uint8Array(buf, 0, 2);
  return header[0] === 0x50 && header[1] === 0x4b; // 'PK'
}

function createTimeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal) {
    return AbortSignal.timeout(ms);
  }
  const controller = new AbortController();
  setTimeout(() => controller.abort(new Error(`Request timed out after ${ms}ms`)), ms);
  return controller.signal;
}

function extractMetadataFromPayload(data: unknown, normHash: string): MirrorMetadata | null {
  if (!data || typeof data !== 'object') return null;

  // Nerinyan /search returns an array of beatmapset objects
  if (Array.isArray(data)) {
    for (const entry of data) {
      if (!entry || typeof entry !== 'object') continue;
      const setObj = entry as Record<string, unknown>;
      const beatmaps = Array.isArray(setObj.beatmaps) ? (setObj.beatmaps as Record<string, unknown>[]) : [];
      const matched =
        beatmaps.find((b) => typeof b.checksum === 'string' && b.checksum.toLowerCase() === normHash) ?? beatmaps[0];
      const setId = Number(setObj.id ?? matched?.beatmapset_id);
      if (Number.isFinite(setId) && setId > 0) {
        return {
          beatmapsetId: setId,
          beatmapId: typeof matched?.id === 'number' ? matched.id : undefined,
          difficultyRating: typeof matched?.difficulty_rating === 'number' ? matched.difficulty_rating : undefined
        };
      }
    }
    return null;
  }

  const obj = data as Record<string, unknown>;
  const rawSetId = obj.beatmapset_id ?? obj.ParentSetID ?? obj.id;
  const beatmapsetId = Number(rawSetId);
  if (!Number.isFinite(beatmapsetId) || beatmapsetId <= 0) return null;

  const rawBeatmapId = obj.id ?? obj.BeatmapID ?? obj.beatmap_id;
  const beatmapId = typeof rawBeatmapId === 'number' ? rawBeatmapId : undefined;
  const difficultyRating =
    typeof obj.difficulty_rating === 'number'
      ? obj.difficulty_rating
      : typeof obj.DifficultyRating === 'number'
        ? obj.DifficultyRating
        : undefined;

  return { beatmapsetId, beatmapId, difficultyRating };
}

function matchDifficulty(
  difficulties: OszDifficultyEntry[],
  normHash: string,
  beatmapId?: number
): OszDifficultyEntry | null {
  const byHash = difficulties.find((d) => d.checksum.toLowerCase() === normHash);
  if (byHash) return byHash;

  if (beatmapId) {
    const byId = difficulties.find((d) => d.beatmap.metadata.beatmapId === beatmapId);
    if (byId) return byId;
  }

  return difficulties[0] ?? null;
}

function buildMirrorProviders(beatmapsetId: number, hasWindow: boolean): MirrorProvider[] {
  return [
    {
      name: 'osu.direct',
      candidates: [
        ...(hasWindow ? [{ name: 'osu.direct (proxy)', url: `/api/osudirect/api/d/${beatmapsetId}` }] : []),
        { name: 'osu.direct (direct)', url: `https://osu.direct/api/d/${beatmapsetId}` }
      ]
    },
    {
      name: 'hinamizawa',
      candidates: [
        ...(hasWindow ? [{ name: 'hinamizawa (proxy)', url: `/api/hinamizawa/api/v1/hinai/d/${beatmapsetId}` }] : []),
        { name: 'hinamizawa (stream)', url: `https://mirror.hinamizawa.ai/api/v1/hinai/d/${beatmapsetId}` },
        ...(hasWindow ? [{ name: 'hinamizawa (resolve proxy)', url: `/api/hinamizawa/d/${beatmapsetId}` }] : []),
        { name: 'hinamizawa (resolve)', url: `https://mirror.hinamizawa.ai/d/${beatmapsetId}` }
      ]
    },
    {
      name: 'beatconnect',
      candidates: [
        ...(hasWindow ? [{ name: 'beatconnect (proxy)', url: `/api/beatconnect/b/${beatmapsetId}` }] : []),
        { name: 'beatconnect (direct)', url: `https://beatconnect.io/b/${beatmapsetId}` }
      ]
    },
    {
      name: 'nerinyan',
      candidates: [
        ...(hasWindow ? [{ name: 'nerinyan (proxy)', url: `/api/nerinyan/d/${beatmapsetId}` }] : []),
        { name: 'nerinyan (direct)', url: `https://api.nerinyan.moe/d/${beatmapsetId}` }
      ]
    },
    {
      name: 'sayobot',
      candidates: [
        ...(hasWindow
          ? [{ name: 'sayobot (proxy)', url: `/api/sayobot/beatmaps/download/full/${beatmapsetId}` }]
          : []),
        { name: 'sayobot (direct)', url: `https://dl.sayobot.cn/beatmaps/download/full/${beatmapsetId}` }
      ]
    },
    {
      name: 'catboy.best',
      candidates: [
        ...(hasWindow ? [{ name: 'catboy.best (proxy)', url: `/api/mirror/d/${beatmapsetId}` }] : []),
        { name: 'catboy.best (direct)', url: `https://catboy.best/d/${beatmapsetId}` }
      ]
    },
    {
      name: 'ripple',
      candidates: [
        ...(hasWindow ? [{ name: 'ripple (proxy)', url: `/api/ripple/d/${beatmapsetId}` }] : []),
        { name: 'ripple (direct)', url: `https://storage.ripple.moe/d/${beatmapsetId}` }
      ]
    }
  ];
}

async function fetchOszBuffer(
  cand: DownloadCandidate,
  onProgress?: (msg: string) => void
): Promise<ArrayBuffer | null> {
  try {
    onProgress?.(`Fetching .osz from ${cand.name}...`);
    const resp = await fetch(cand.url, { signal: createTimeoutSignal(25000) });
    if (!resp.ok) return null;

    const contentType = resp.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      try {
        const data = await resp.json();
        if (data && typeof data.download_url === 'string') {
          const directResp = await fetch(data.download_url, { signal: createTimeoutSignal(25000) });
          if (directResp.ok) {
            const buf = await directResp.arrayBuffer();
            return isValidZip(buf) ? buf : null;
          }
        }
      } catch {
        return null;
      }
      return null;
    }

    const buf = await resp.arrayBuffer();
    return isValidZip(buf) ? buf : null;
  } catch (err: unknown) {
    const error = err instanceof Error ? err : new Error(String(err));
    const isTimeout =
      error.name === 'TimeoutError' || error.name === 'AbortError' || error.message.includes('timed out');
    if (isTimeout) {
      onProgress?.(`${cand.name} timed out. Trying fallback mirror...`);
    }
    return null;
  }
}

/**
 * Client for fetching beatmaps and .osz archives from public mirrors (no supporter tag required)
 */
export class MirrorClient {
  /**
   * Automatically looks up and downloads a beatmap by MD5 hash from public mirrors.
   * If a mirror returns a DMCA-stripped .osz (missing both audio and background), continues
   * checking remaining mirrors for a complete archive before falling back to the stripped copy.
   */
  public static async fetchByMd5(
    hash: string,
    onProgress?: (msg: string) => void
  ): Promise<MirrorFetchResult> {
    const normHash = hash.toLowerCase().trim();
    onProgress?.(`Looking up beatmap metadata for hash ${normHash.slice(0, 8)}...`);

    const hasWindow = typeof window !== 'undefined';
    const metadataEndpoints = [
      ...(hasWindow ? [`/api/osudirect/api/v2/md5/${normHash}`] : []),
      `https://osu.direct/api/v2/md5/${normHash}`,
      ...(hasWindow ? [`/api/mirror/api/v2/md5/${normHash}`] : []),
      `https://catboy.best/api/v2/md5/${normHash}`,
      ...(hasWindow ? [`/api/nerinyan/search?q=${normHash}`] : []),
      `https://api.nerinyan.moe/search?q=${normHash}`
    ];

    let metadata: MirrorMetadata | null = null;
    for (const ep of metadataEndpoints) {
      try {
        const metaResp = await fetch(ep, { signal: createTimeoutSignal(10000) });
        if (!metaResp.ok) continue;
        const data = await metaResp.json();
        metadata = extractMetadataFromPayload(data, normHash);
        if (metadata) break;
      } catch (e) {
        console.warn(`Metadata lookup failed at ${ep}:`, e);
      }
    }

    if (!metadata) {
      throw new Error(
        `Beatmap with hash ${normHash} could not be located on mirrors (osu.direct / catboy.best / nerinyan). Please upload your beatmap file (.osz or .osu).`
      );
    }

    const { beatmapsetId, beatmapId, difficultyRating } = metadata;
    onProgress?.(`Found beatmapset #${beatmapsetId}. Downloading .osz archive...`);

    const providers = buildMirrorProviders(beatmapsetId, hasWindow);
    let bestPartialResult: MirrorFetchResult | null = null;

    for (const provider of providers) {
      for (const cand of provider.candidates) {
        const oszBuffer = await fetchOszBuffer(cand, onProgress);
        if (!oszBuffer) continue;

        onProgress?.(`Extracting .osz package from ${cand.name}...`);
        let pkg;
        try {
          pkg = parseOszPackage(oszBuffer, normHash);
        } catch {
          continue;
        }

        const matchedDiff = matchDifficulty(pkg.difficulties, normHash, beatmapId);
        if (!matchedDiff) continue;

        const result: MirrorFetchResult = {
          beatmap: matchedDiff,
          audioBlobUrl: pkg.audioBlobUrl,
          backgroundBlobUrl: pkg.backgroundBlobUrl,
          beatmapsetId,
          beatmapId: beatmapId || matchedDiff.beatmap.metadata.beatmapId,
          difficultyRating
        };

        // Return immediately if the archive includes audio or background media
        if (pkg.audioBlobUrl || pkg.backgroundBlobUrl) {
          return result;
        }

        // DMCA-stripped archive (no audio & no background): keep as fallback and try other mirrors
        if (!bestPartialResult) {
          bestPartialResult = result;
        }
        onProgress?.(`${provider.name} has no audio/background (DMCA). Checking other mirrors...`);
        break;
      }
    }

    if (bestPartialResult) {
      return bestPartialResult;
    }

    throw new Error(
      `Failed to download .osz package for beatmapset #${beatmapsetId} from mirrors. Please upload your beatmap file (.osz or .osu).`
    );
  }
}
