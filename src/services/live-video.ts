/**
 * Live Video Playback & Verification Engine (adapted from worldmonitor live-video architecture).
 * - Uses official https://www.youtube.com/embed/... with origin & widget_referrer
 * - Supports video IDs, channel live embeds (embed/live_stream?channel=UC...), and HLS .m3u8
 * - Integrates YouTube IFrame Player API to detect Error 100/101/150/153 & timeouts
 * - Automatically falls back through candidate sources and remembers dead streams for 5 minutes
 */

export type LiveCandidate =
  | { kind: 'video'; videoId: string }
  | { kind: 'channel'; channelId: string }
  | { kind: 'hls'; url: string };

export interface YouTubePlayerLike {
  getVideoData?: () => { video_id?: string; isLive?: boolean; title?: string };
  getPlayerState?: () => number;
  mute?: () => void;
  unMute?: () => void;
  isMuted?: () => boolean;
  playVideo?: () => void;
  pauseVideo?: () => void;
  destroy?: () => void;
}

interface YouTubeNamespaceLike {
  Player: new (
    target: HTMLIFrameElement | string,
    options: {
      events?: {
        onReady?: (e: { target: YouTubePlayerLike }) => void;
        onError?: (e: { data: number }) => void;
        onStateChange?: (e: { data: number }) => void;
      };
    },
  ) => YouTubePlayerLike;
}

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{22}$/;
const FAILURE_MEMORY_MS = 5 * 60_000;
const recentFailures = new Map<string, number>();

export function isRecentlyFailed(key: string): boolean {
  const at = recentFailures.get(key);
  if (at === undefined) return false;
  if (Date.now() - at >= FAILURE_MEMORY_MS) {
    recentFailures.delete(key);
    return false;
  }
  return true;
}

export function markFailed(key: string): void {
  recentFailures.set(key, Date.now());
}

export function clearFailed(key: string): void {
  recentFailures.delete(key);
}

/**
 * Parse a videoId, channelId, YouTube URL, or HLS .m3u8 URL into a structured LiveCandidate.
 */
export function parseLiveCandidate(rawInput: string): LiveCandidate | null {
  const raw = rawInput.trim();
  if (!raw) return null;
  if (VIDEO_ID_RE.test(raw)) return { kind: 'video', videoId: raw };
  if (CHANNEL_ID_RE.test(raw)) return { kind: 'channel', channelId: raw };

  if (raw.toLowerCase().includes('.m3u8') && /^https?:\/\//i.test(raw)) {
    return { kind: 'hls', url: raw };
  }

  try {
    const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const url = new URL(withScheme);
    const host = url.hostname.toLowerCase();

    if (host === 'youtu.be' || host.endsWith('.youtu.be')) {
      const id = url.pathname.split('/').filter(Boolean)[0];
      if (id && VIDEO_ID_RE.test(id)) return { kind: 'video', videoId: id };
    }

    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts[0] === 'watch') {
        const v = url.searchParams.get('v');
        if (v && VIDEO_ID_RE.test(v)) return { kind: 'video', videoId: v };
      }
      if (parts[0] === 'embed' && parts[1] === 'live_stream') {
        const ch = url.searchParams.get('channel');
        if (ch && CHANNEL_ID_RE.test(ch)) return { kind: 'channel', channelId: ch };
      }
      if (parts[0] && ['live', 'embed', 'shorts', 'v'].includes(parts[0]) && parts[1] && VIDEO_ID_RE.test(parts[1])) {
        return { kind: 'video', videoId: parts[1] };
      }
      if (parts[0] === 'channel' && parts[1] && CHANNEL_ID_RE.test(parts[1])) {
        return { kind: 'channel', channelId: parts[1] };
      }
    }
  } catch {
    // Fallback regex extraction
    const vidMatch = raw.match(/(?:embed\/|v=|vi\/|youtu\.be\/|\/live\/|\/v\/)([A-Za-z0-9_-]{11})/);
    if (vidMatch) return { kind: 'video', videoId: vidMatch[1] };
    const chMatch = raw.match(/(?:channel\/|channel=)(UC[A-Za-z0-9_-]{22})/);
    if (chMatch) return { kind: 'channel', channelId: chMatch[1] };
  }
  return null;
}

export interface YouTubeEmbedOptions {
  autoplay?: boolean;
  muted?: boolean;
  controls?: boolean;
  quality?: string;
}

export function buildYouTubeEmbedUrl(
  candidate: Extract<LiveCandidate, { kind: 'video' | 'channel' }>,
  options: YouTubeEmbedOptions = {},
): string {
  const origin = typeof window !== 'undefined' && window.location.origin !== 'null'
    ? window.location.origin
    : 'https://localhost';

  const params = new URLSearchParams({
    autoplay: options.autoplay === false ? '0' : '1',
    mute: options.muted === false ? '0' : '1',
    controls: options.controls === false ? '0' : '1',
    playsinline: '1',
    modestbranding: '1',
    rel: '0',
    enablejsapi: '1',
    origin,
    widget_referrer: origin,
  });
  if (options.quality) params.set('vq', options.quality);

  if (candidate.kind === 'channel') {
    return `https://www.youtube.com/embed/live_stream?channel=${candidate.channelId}&${params.toString()}`;
  }
  return `https://www.youtube.com/embed/${candidate.videoId}?${params.toString()}`;
}

export function buildWatchUrl(candidate: LiveCandidate): string | null {
  if (candidate.kind === 'video') return `https://www.youtube.com/watch?v=${candidate.videoId}`;
  if (candidate.kind === 'channel') return `https://www.youtube.com/channel/${candidate.channelId}/live`;
  return null;
}

let ytApiPromise: Promise<YouTubeNamespaceLike | null> | null = null;

function getLoadedYtApi(): YouTubeNamespaceLike | null {
  const yt = (window as unknown as { YT?: { Player?: unknown } }).YT;
  return yt?.Player ? (yt as unknown as YouTubeNamespaceLike) : null;
}

export function loadYouTubeIframeApi(): Promise<YouTubeNamespaceLike | null> {
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const existing = getLoadedYtApi();
    if (existing) {
      resolve(existing);
      return;
    }

    const win = window as unknown as { onYouTubeIframeAPIReady?: () => void };
    const prevReady = win.onYouTubeIframeAPIReady;
    win.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      resolve(getLoadedYtApi());
    };

    if (document.querySelector('script[data-youtube-iframe-api="true"]')) {
      const check = getLoadedYtApi();
      if (check) resolve(check);
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.dataset.youtubeIframeApi = 'true';
    script.onerror = () => {
      console.warn('[live-video] YouTube IFrame API blocked or failed to load');
      ytApiPromise = null;
      script.remove();
      resolve(null);
    };
    document.head.appendChild(script);
  });

  return ytApiPromise;
}

export interface MountYouTubeOptions extends YouTubeEmbedOptions {
  title: string;
  iframeId?: string;
  iframeClass?: string;
  fallbackIds?: readonly string[];
  channelId?: string;
  onStatusChange?: (status: 'connecting' | 'live' | 'offline', detail?: string) => void;
}

export interface MountedYouTubeHandle {
  destroy: () => void;
  setMuted: (muted: boolean) => void;
  setPaused: (paused: boolean) => void;
}

/**
 * Mounts a YouTube live player into `container` with automatic error detection (100/101/150/153),
 * multi-candidate fallback (primary videoId -> fallbackIds -> channelId), and clean offline UI.
 */
export function mountResilientYouTube(
  container: HTMLElement,
  primaryVideoId: string | undefined,
  options: MountYouTubeOptions,
): MountedYouTubeHandle {
  let destroyed = false;
  let player: YouTubePlayerLike | null = null;
  let currentIframe: HTMLIFrameElement | null = null;
  let watchdogTimer: ReturnType<typeof setTimeout> | null = null;

  const candidates: Array<Extract<LiveCandidate, { kind: 'video' | 'channel' }>> = [];
  const seen = new Set<string>();

  const pushCandidate = (raw?: string) => {
    if (!raw) return;
    const parsed = parseLiveCandidate(raw);
    if (!parsed || parsed.kind === 'hls') return;
    const key = parsed.kind === 'video' ? `v:${parsed.videoId}` : `c:${parsed.channelId}`;
    if (!seen.has(key)) {
      seen.add(key);
      candidates.push(parsed);
    }
  };

  pushCandidate(primaryVideoId);
  options.fallbackIds?.forEach((id) => pushCandidate(id));
  pushCandidate(options.channelId);

  // Order non-failed candidates first
  const ordered = [
    ...candidates.filter((c) => !isRecentlyFailed(c.kind === 'video' ? c.videoId : c.channelId)),
    ...candidates.filter((c) => isRecentlyFailed(c.kind === 'video' ? c.videoId : c.channelId)),
  ];

  let attemptIndex = 0;

  const cleanupAttempt = () => {
    if (watchdogTimer !== null) {
      clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
    try {
      player?.destroy?.();
    } catch {
      // Ignore YT destroy errors
    }
    player = null;
    currentIframe = null;
  };

  const showOfflineState = (reason: string) => {
    cleanupAttempt();
    if (destroyed) return;
    options.onStatusChange?.('offline', reason);
    const firstCandidate = ordered[0];
    const watchUrl = firstCandidate ? buildWatchUrl(firstCandidate) : null;

    container.innerHTML = `
      <div class="live-video-offline" style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;background:#070b10;color:#94a3b8;font-family:var(--font-mono,monospace);font-size:11px;padding:12px;text-align:center;">
        <div style="color:#f87171;font-weight:700;letter-spacing:0.06em;">● STREAM OFFLINE / EMBED BLOCKED</div>
        <div style="color:#64748b;font-size:10px;max-width:240px;">${reason}</div>
        <div style="display:flex;gap:8px;margin-top:4px;flex-wrap:wrap;justify-content:center;">
          <button type="button" class="lv-retry-btn" style="background:rgba(16,185,129,0.15);border:1px solid rgba(16,185,129,0.45);color:#34d399;padding:4px 10px;border-radius:4px;cursor:pointer;font-size:10px;font-family:inherit;">↻ RETRY</button>
          ${watchUrl ? `<a href="${watchUrl}" target="_blank" rel="noopener noreferrer" style="background:rgba(59,130,246,0.15);border:1px solid rgba(59,130,246,0.45);color:#60a5fa;padding:4px 10px;border-radius:4px;text-decoration:none;font-size:10px;">↗ OPEN ON YOUTUBE</a>` : ''}
        </div>
      </div>
    `;

    const retryBtn = container.querySelector('.lv-retry-btn');
    retryBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      ordered.forEach((c) => clearFailed(c.kind === 'video' ? c.videoId : c.channelId));
      attemptIndex = 0;
      void tryNext();
    });
  };

  const tryNext = async () => {
    if (destroyed) return;
    cleanupAttempt();

    if (attemptIndex >= ordered.length) {
      showOfflineState('串流暫時離線或禁止外部嵌入，請稍後重試或於 YouTube 開啟');
      return;
    }

    const candidate = ordered[attemptIndex]!;
    const candidateKey = candidate.kind === 'video' ? candidate.videoId : candidate.channelId;
    attemptIndex += 1;
    options.onStatusChange?.('connecting');

    const iframe = document.createElement('iframe');
    if (options.iframeId) iframe.id = options.iframeId;
    if (options.iframeClass) iframe.className = options.iframeClass;
    iframe.src = buildYouTubeEmbedUrl(candidate, options);
    iframe.title = options.title;
    iframe.frameBorder = '0';
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen';
    iframe.allowFullscreen = true;
    iframe.style.width = '100%';
    iframe.style.height = '100%';
    iframe.style.border = '0';

    container.innerHTML = '';
    container.appendChild(iframe);
    currentIframe = iframe;

    const yt = await loadYouTubeIframeApi();
    if (destroyed || currentIframe !== iframe) return;

    if (!yt) {
      // Adblocker blocked iframe_api; keep raw iframe visible as best effort
      options.onStatusChange?.('live');
      return;
    }

    let settled = false;
    const advanceOnError = (reason: string) => {
      if (settled || destroyed || currentIframe !== iframe) return;
      settled = true;
      markFailed(candidateKey);
      console.warn(`[live-video] ${candidateKey} failed (${reason}), trying fallback (${attemptIndex}/${ordered.length})`);
      void tryNext();
    };

    // If player neither reports ready+playing nor error within 14s, try fallback
    watchdogTimer = setTimeout(() => {
      if (!settled) {
        const state = player?.getPlayerState?.();
        if (state === 1 || state === 3) {
          settled = true;
          options.onStatusChange?.('live');
        } else {
          advanceOnError('load-timeout');
        }
      }
    }, 14_000);

    try {
      player = new yt.Player(iframe, {
        events: {
          onReady: () => {
            if (destroyed || currentIframe !== iframe) return;
            if (options.muted !== false) player?.mute?.();
            if (options.autoplay !== false) player?.playVideo?.();
          },
          onStateChange: (ev) => {
            if (destroyed || currentIframe !== iframe) return;
            // 1 = PLAYING
            if (ev.data === 1 && !settled) {
              settled = true;
              if (watchdogTimer !== null) {
                clearTimeout(watchdogTimer);
                watchdogTimer = null;
              }
              clearFailed(candidateKey);
              options.onStatusChange?.('live');
            }
          },
          onError: (ev) => {
            advanceOnError(`yt-error-${ev.data}`);
          },
        },
      });
    } catch {
      // If YT.Player fails to bind, keep the iframe
      if (watchdogTimer !== null) {
        clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
      options.onStatusChange?.('live');
    }
  };

  void tryNext();

  return {
    destroy: () => {
      destroyed = true;
      cleanupAttempt();
    },
    setMuted: (muted: boolean) => {
      if (player) {
        if (muted) player.mute?.();
        else player.unMute?.();
      } else if (currentIframe?.contentWindow) {
        currentIframe.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: muted ? 'mute' : 'unMute', args: '' }),
          '*',
        );
      }
    },
    setPaused: (paused: boolean) => {
      if (player) {
        if (paused) player.pauseVideo?.();
        else player.playVideo?.();
      } else if (currentIframe?.contentWindow) {
        currentIframe.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: paused ? 'pauseVideo' : 'playVideo', args: '' }),
          '*',
        );
      }
    },
  };
}
