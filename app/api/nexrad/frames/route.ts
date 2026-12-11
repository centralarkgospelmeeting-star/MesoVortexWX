import { NextResponse } from 'next/server';
import { RADAR_SITES } from '../../../../lib/radar-config';
import { canonicalRadarProductId, getRadarCapability } from '../../../../lib/radar/capability-matrix';
import { fetchIemScanList, fetchLatestIemScan } from '../../../../lib/radar/iem-scan-time';
import { level2MomentForProduct } from '../../../../lib/radar/level2-product-map';
import { MAX_TRANSFERRED_STOPS } from '../../../../lib/radar/palette-transfer';

export const dynamic = 'force-dynamic';

const IEM_TILE = 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0';
/** Phase 18C: cap the verified loop at 12 published scans (one hour at 5 min). */
const MAX_LOOP_FRAMES = 12;

function unavailable(reason: string, extra: Record<string, unknown> = {}) {
  const capId = typeof extra.capabilityId === 'string' ? extra.capabilityId : undefined;
  const cap = capId ? getRadarCapability(capId) : undefined;
  return NextResponse.json(
    {
      data: null,
      available: false,
      error: reason,
      reason,
      playbackSupport: cap?.playbackSupport ?? 'NONE',
      archiveSupport: cap?.archiveSupport ?? 'UNKNOWN',
      verificationLevel: cap?.verification.level ?? 'UNVERIFIED',
      ...extra,
    },
    { status: 404, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const params = searchParams;
  const siteId = (searchParams.get('site') ?? 'KLZK').toUpperCase();
  const productKey = (searchParams.get('product') ?? 'ref').toLowerCase();
  const tilt = searchParams.get('tilt') ?? '0.5';

  const site =
    RADAR_SITES.find((s) => s.id === siteId || s.radarId === siteId) ||
    RADAR_SITES.find((s) => s.radarId === siteId.replace(/^K/, ''));

  if (!site) {
    return unavailable(`DATA UNAVAILABLE - Unknown radar site "${siteId}".`, { siteId });
  }

  const isTdwr = site.network === 'TDWR';
  const sector = isTdwr ? `T${site.radarId}` : site.radarId;

  const canonicalId = canonicalRadarProductId(productKey);
  // These are derived UI products. The map deliberately requests the real REF
  // input when it computes them, but the raw frames API must not alias them to REF.
  if (canonicalId === 'max_ref' || canonicalId === 'ref_x') {
    return unavailable(`DATA UNAVAILABLE - ${canonicalId} is derived in the map from real REF frames.`, {
      productKey,
      capabilityId: canonicalId,
    });
  }

  const cap = getRadarCapability(canonicalId);
  if (!cap) {
    return unavailable(`DATA UNAVAILABLE - Unknown radar product "${productKey}".`, { productKey });
  }

  // Data honesty: capability matrix is authoritative.
  if (cap.availability === 'UNAVAILABLE' || cap.availability === 'RESTRICTED') {
    return unavailable(cap.unavailableReason || `DATA UNAVAILABLE - ${cap.name} is not available.`, {
      productKey,
      capabilityId: cap.id,
      availability: cap.availability,
    });
  }

  if (isTdwr && !cap.networks.includes('TDWR')) {
    return unavailable(`DATA UNAVAILABLE - ${cap.name} is not supported for TDWR site ${site.id}.`, {
      productKey,
      capabilityId: cap.id,
      network: 'TDWR',
    });
  }

  if (!isTdwr && !cap.networks.includes('NEXRAD')) {
    return unavailable(`DATA UNAVAILABLE - ${cap.name} is not supported for NEXRAD site ${site.id}.`, {
      productKey,
      capabilityId: cap.id,
      network: 'NEXRAD',
    });
  }

  // Resolve an explicitly verified source. Products with separate providers
  // keep their distinct semantics; they are never aliased to REF or N0Q.
  let productCode = 'N0B';
  let latestTileUrl = '';
  let provider = isTdwr ? 'FAA TDWR / IEM RIDGE' : 'NOAA NEXRAD Level III / IEM RIDGE';
  // Only sources with a verified IEM volume-scan index can prove new scans.
  // All other sources stay LIVE ONLY and must not drive a reveal animation.
  let iemScanTarget: { radar: string; product: string } | null = null;

  if (isTdwr) {
    if (cap.id === 'ref') {
      productCode = 'TZL';
      iemScanTarget = { radar: sector, product: productCode };
    } else if (cap.id === 'vel') {
      productCode = 'TV0';
      iemScanTarget = { radar: sector, product: productCode };
    } else {
      return unavailable(`DATA UNAVAILABLE - ${cap.name} is not supported for TDWR site ${site.id}.`, {
        productKey,
        capabilityId: cap.id,
        network: 'TDWR',
      });
    }
    latestTileUrl = `${IEM_TILE}/ridge::${sector}-${productCode}-0/{z}/{x}/{y}.png`;
  } else if (cap.id === 'hhc') {
    productCode = 'BDHC';
    provider = 'NOAA NCEP opengeo WMS (RIDGEII BDHC)';
    latestTileUrl = `/api/radar/ncep-wms?product=hhc&site=${encodeURIComponent(sector)}&bbox={bbox-epsg-3857}&width=256&height=256`;
  } else if (cap.id === 'min_cc') {
    productCode = 'Volume-minimum RHOHV (derived from live Level II elevation cuts)';
    provider = 'NOAA NEXRAD Level II volume scan (derived)';
    latestTileUrl = `/api/radar/level2-tile?site=${encodeURIComponent(site.id)}&product=min_cc&z={z}&x={x}&y={y}`;
  } else if (cap.id === 'cc' || cap.id === 'zdr' || cap.id === 'kdp') {
    if (!cap.tiltSupport.includes(tilt)) {
      return unavailable(`DATA UNAVAILABLE - Elevation ${tilt}° is not supported for ${cap.name}.`, {
        productKey,
        capabilityId: cap.id,
        tilt,
      });
    }
    productCode = cap.id === 'cc' ? 'RHO' : cap.id === 'zdr' ? 'ZDR' : 'KDP (derived from PHI)';
    provider = 'NOAA NEXRAD Level II (single radar)';
    latestTileUrl = `/api/radar/level2-tile?site=${encodeURIComponent(site.id)}&product=${cap.id}&tilt=${encodeURIComponent(tilt)}&z={z}&x={x}&y={y}`;
  } else if (cap.id === 'super_res_ref' || cap.id === 'super_res_vel' || cap.id === 'phi') {
    // Phase 18A/22: raw Level II moments. Level II is the super-resolution
    // feed, so these supersede the legacy Level III rasters as the preferred
    // default. The product-to-moment mapping is shared with the map's failure
    // banner through `level2MomentForProduct`: 'super_res_ref' -> 'sr_ref',
    // 'super_res_vel' -> 'sr_vel', and 'phi' -> 'phi'.
    // Phase 18A: raw Level II moments. Level II is the super-resolution feed,
    // so these supersede the legacy Level III rasters as the preferred default.
    if (!cap.tiltSupport.includes(tilt)) {
      return unavailable(`DATA UNAVAILABLE - Elevation ${tilt}° is not supported for ${cap.name}.`, {
        productKey,
        capabilityId: cap.id,
        tilt,
      });
    }
    productCode = cap.id === 'super_res_ref' ? 'REFH (Level II reflectivity)'
      : cap.id === 'super_res_vel' ? 'VEL (Level II radial velocity)'
        : 'PS (Level II differential phase)';
    provider = 'NOAA NEXRAD Level II (single radar)';
    const level2Moment = level2MomentForProduct(cap.id) ?? 'sr_ref';
    // Phase 18C: the selected color table is applied when this app renders
    // the tiles itself. Only the Level II moments are self-rendered; the
    // IEM raster products carry a baked-in palette (see /api/radar/tile).
    const palette = (params.get('palette') || '').toLowerCase();
    const paletteParam = palette ? `&palette=${encodeURIComponent(palette)}` : '';
    // Phase 24B: an imported custom palette travels with the request so the
    // tile route renders from the operator's own stops. Length is bounded so a
    // crafted URL cannot become a payload.
    const rawStops = String(params.get('paletteStops') || '');
    const stopsParam = rawStops && rawStops.length <= 4000 && rawStops.split('|').length <= MAX_TRANSFERRED_STOPS
      ? `&paletteStops=${encodeURIComponent(rawStops)}`
      : '';
    const clutterRaw = Number(params.get('clutter') || 0);
    const clutterParam = Number.isFinite(clutterRaw) && clutterRaw > 0 ? `&clutter=${Math.max(0, Math.min(45, Math.round(clutterRaw)))}` : '';
    latestTileUrl = `/api/radar/level2-tile?site=${encodeURIComponent(site.id)}&product=${level2Moment}&tilt=${encodeURIComponent(tilt)}${paletteParam}${stopsParam}${clutterParam}&z={z}&x={x}&y={y}`;
  } else if (cap.id === 'sw') {
    if (!cap.tiltSupport.includes(tilt)) {
      return unavailable(`DATA UNAVAILABLE - Elevation ${tilt}° is not supported for ${cap.name}.`, { productKey, capabilityId: cap.id, tilt });
    }
    productCode = 'SW (spectrum width moment)';
    provider = 'NOAA NEXRAD Level II (single radar)';
    latestTileUrl = `/api/radar/level2-tile?site=${encodeURIComponent(site.id)}&product=sw&tilt=${encodeURIComponent(tilt)}&z={z}&x={x}&y={y}`;
  } else if (cap.id === 'gate_to_gate_shear') {
    if (!cap.tiltSupport.includes(tilt)) {
      return unavailable(`DATA UNAVAILABLE - Elevation ${tilt}° is not supported for ${cap.name}.`, { productKey, capabilityId: cap.id, tilt });
    }
    productCode = 'Gate-to-gate velocity difference (derived)';
    provider = 'NOAA NEXRAD Level II velocity moment (derived)';
    latestTileUrl = `/api/radar/level2-tile?site=${encodeURIComponent(site.id)}&product=gate_to_gate_shear&tilt=${encodeURIComponent(tilt)}&z={z}&x={x}&y={y}`;
  } else if (cap.source.type === 'NOAA_AWS_MRMS') {
    productCode = cap.source.productCode || cap.id;
    provider = cap.source.provider;
    latestTileUrl = `/api/radar/mrms-tile?product=${encodeURIComponent(cap.id)}&z={z}&x={x}&y={y}`;
  } else {
    const verifiedTiltCodes: Record<string, Partial<Record<string, string>>> = {
      ref: { '0.5': 'N0B', '0.9': 'N1B', '1.3': 'N2B', '1.8': 'N3B' },
      vel: { '0.5': 'N0U', '0.9': 'N1U', '1.3': 'N2U', '1.8': 'N3U' },
      srvel: { '0.5': 'N0S' },
    };
    if (!cap.tiltSupport.includes(tilt)) {
      return unavailable(`DATA UNAVAILABLE - Tilt ${tilt} is not supported for ${cap.name}.`, {
        productKey,
        capabilityId: cap.id,
        tilt,
      });
    }

    switch (cap.id) {
      case 'ref':
      case 'vel':
      case 'srvel':
        productCode = verifiedTiltCodes[cap.id]?.[tilt] ?? '';
        if (!productCode) {
          return unavailable(`DATA UNAVAILABLE - No verified IEM code for ${cap.name} at ${tilt}° tilt.`, {
            productKey,
            capabilityId: cap.id,
            tilt,
          });
        }
        iemScanTarget = { radar: sector, product: productCode };
        break;
      default:
        return unavailable(cap.unavailableReason || `DATA UNAVAILABLE - ${cap.name} is not available.`, {
          productKey,
          capabilityId: cap.id,
        });
    }
    latestTileUrl = `${IEM_TILE}/ridge::${sector}-${productCode}-0/{z}/{x}/{y}.png`;
  }

  // Support metadata comes from the authoritative capability matrix. The app
  // still returns one verified/live frame only; loopAvailable below is the
  // actual workstation capability, not a claimed archive loop.
  const playbackSupport = cap.playbackSupport;
  const archiveSupport = cap.archiveSupport;
  const compositeTileUrl = `${IEM_TILE}/nexrad-n0q-900913/{z}/{x}/{y}.png`;

  let scanTime: string | null = null;
  let scanTimeSource: string | null = null;
  let tileStamp: string | null = null;
  let frames: Array<{ time: string; label: string; tileUrl: string; ageMinutes: number }> = [];
  if (iemScanTarget) {
    const scan = await fetchLatestIemScan({ radar: iemScanTarget.radar, product: iemScanTarget.product });
    if (scan) {
      scanTime = scan.scanTime;
      tileStamp = scan.tileStamp;
      scanTimeSource = 'IEM RIDGE volume scan list (json/radar.py operation=list)';
      // Pin the live tile to the verified volume scan. The "-0" URL is latest
      // only and cannot prove that a new scan actually arrived.
      latestTileUrl = latestTileUrl.replace(`-${iemScanTarget.product}-0/`, `-${iemScanTarget.product}-${tileStamp}/`);
    }

    // Phase 18C playback restoration: build the loop from the real published
    // scan index. Every frame below is a scan IEM actually published; no
    // timestamps are interpolated and no frame is fabricated. Products whose
    // capability matrix records no verified archive stay at one live frame.
    const wantsLoop = (params.get('loop') ?? '1') !== '0';
    if (wantsLoop && cap.archiveSupport !== 'NONE') {
      const scanList = await fetchIemScanList({ radar: iemScanTarget.radar, product: iemScanTarget.product });
      const recent = scanList.slice(-MAX_LOOP_FRAMES);
      if (recent.length > 1) {
        const latest = recent[recent.length - 1];
        frames = recent.map((entry, index) => {
          const ageMinutes = Math.max(0, Math.round((Date.parse(latest.scanTime) - Date.parse(entry.scanTime)) / 60000));
          return {
            time: entry.scanTime,
            label: index === recent.length - 1 ? 'LIVE' : `${ageMinutes}m`,
            tileUrl: `${IEM_TILE}/ridge::${sector}-${iemScanTarget.product}-${entry.tileStamp}/{z}/{x}/{y}.png`,
            ageMinutes,
          };
        });
      }
    }
  }

  if (!frames.length) {
    frames = [
      {
        time: scanTime || '',
        label: scanTime ? `VERIFIED SCAN ${scanTime.replace('T', ' ').replace('Z', ' UTC')}` : 'LIVE ONLY',
        tileUrl: latestTileUrl,
        ageMinutes: 0,
      },
    ];
  }

  // A loop is only advertised when IEM published more than one real scan.
  const loopAvailable = frames.length > 1;

  const notes: string[] = [
    scanTime
      ? `SCAN SYNCHRONIZED - FastScan reveal is tied to IEM volume scan ${scanTime} for ${cap.name} (${productCode}).`
      : `LIVE ONLY - No verified scan-time index is available for ${cap.name} (${productCode}); FastScan reveal is disabled and no historical frames are fabricated.`,
  ];
  if (loopAvailable) {
    notes.push(`ARCHIVE LOOP VERIFIED - ${frames.length} published IEM volume scans for ${cap.name} (${productCode}).`);
  } else if (cap.archiveSupport !== 'NONE') {
    notes.push(`ARCHIVE LOOP UNAVAILABLE - IEM published only one scan for ${cap.name} (${productCode}) in the verification window, so no loop is claimed.`);
  } else {
    notes.push(`LIVE ONLY - No verified archive for ${cap.name} (${productCode}); no loop is claimed.`);
  }
  if (cap.availability === 'PARTIAL') {
    notes.push(`PARTIAL - ${cap.name} is available with limited verification.`);
  }

  return NextResponse.json(
    {
      data: frames,
      available: true,
      reason: notes.length ? notes.join(' ') : null,
      playbackSupport,
      archiveSupport,
      verificationLevel: cap.verification.level,
      provider,
      station: site.radarId,
      sector,
      network: site.network,
      siteId: site.id,
      product: productCode,
      productKey,
      capabilityId: cap.id,
      tilt,
      loopAvailable,
      notes: notes.length ? notes : undefined,
      scanTime,
      scanTimeSource,
      scanTimeAvailable: Boolean(scanTime),
      latestTileStamp: tileStamp,
      frames,
      latestTileUrl,
      compositeTileUrl,
    },
    {
      headers: {
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      },
    }
  );
}
