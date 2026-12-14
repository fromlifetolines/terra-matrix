import { DEFAULT_MATRIX_CHANNELS, CCTV_PRESETS, type CCTVPoint } from '../data/cctv-presets';
import { loadJsonStorage, saveJsonStorage } from '../utils/safe-storage';
import {
  mountResilientYouTube,
  parseLiveCandidate,
  type MountedYouTubeHandle,
} from '../services/live-video';

export const GRID_LAYOUTS = ['1x1', '1x2', '2x2', '2x3', '2x4', '3x3', '3x4', '4x4', '4x6', 'auto'] as const;
export type MatrixGridLayout = typeof GRID_LAYOUTS[number] | 'auto';

export interface MatrixChannel {
  id: string;
  name: string;
  videoId?: string;
  fallbackIds?: string[];
  channelId?: string;
  feed_url?: string;
  city?: string;
  country?: string;
}

const STORAGE_CHANNELS_KEY = 'terra_matrix_channels_v6';
const STORAGE_LAYOUT_KEY = 'terra_matrix_layout_v6';

// Known dead/broken/unembeddable YouTube video IDs to automatically filter out
const KNOWN_DEAD_VIDEOS = new Set([
  'WcMi5QCMKWI', 'Q5o_Y-f4Ees', 'hRwsYAXX-ug', '_bqSC_1QG5U', '7tygT_AEaUY',
  'oT06aeCSCbU', 'Pmt2TXVz7Ks', 'Rx7TjC0YGXQ', 'n8V3DKIZ2Rw', 'B_bpRfB5MJk',
  'k3rz4mLI__Y', 'RRk98xO-k6A', 'cGWJk46G2JE', 'SiSnNxIHe3w', '_VUoLPJN7Yk',
  'TL8MMGiF0hA', '_GDAswKx6Cg', '7pcL-0Wo77U', 'xL0ch83RAK8',
  '-8I5jHwDKZg', '-mwsrFbNKqA', '03pYP2Nmreo', '0v8x5wyXeB8', '1-iS7LArMPA',
  '1IJB-QjOzvM', '4993sBLAzGA', '49CcWK-UqDQ', '5dsrqrzTPEo', '8H3nRCFVR6Y',
  '8YrRACoeqKs', 'G8RIAgPxaMc', 'JQ_jwk_7OVE', 'LGuktGeHQxI', 'LIHPWcyaDqY',
  'PdX18mxuYRE', 'SX90gCtF3bY', 'TSISjkPA-E0', 'V0p9u7N_Jj0', 'W3A3gCqj7bY',
  'XWq5kBlakcQ', '_HetAfMZqIg', 'czJhGgFsp38', 'eJ7ZkQ5TC08', 'i2PpmC1IeKk',
  'o3C_VwQ_aIo', 'p39VVXzGdwI', 'qUf4uU8R33E', 'rL5YKnxBudA', 'u31qwQUeGuM',
  'uwuQyyxiaHI', 'yl9fSwJNJ8U', 'z2QHM5P_xs4',
]);

export class StreamMatrix {
  private container: HTMLElement;
  private channels: MatrixChannel[] = [];
  private currentLayout: MatrixGridLayout = '2x4';
  private soloChannelId: string | null = null;
  private fullscreenTileId: string | null = null;
  private editingChannelId: string | null = null;
  private mountedPlayers = new Map<string, MountedYouTubeHandle>();

  public isFullscreenMode = false;
  public onToggleFullscreen?: () => void;
  public onChannelFocus?: (channel: MatrixChannel) => void;

  constructor(container: HTMLElement) {
    this.container = container;
    this.loadState();
    this.render();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          this.mountedPlayers.forEach((h) => h.setPaused(true));
        } else {
          this.mountedPlayers.forEach((h, id) => {
            h.setPaused(false);
            h.setMuted(this.soloChannelId !== id);
          });
        }
      });
    }
  }

  private loadState(): void {
    try {
      // Check v6 storage first, fallback to older keys
      let savedChannels = localStorage.getItem(STORAGE_CHANNELS_KEY);
      if (!savedChannels) {
        savedChannels = localStorage.getItem('terra_matrix_channels_v5') || localStorage.getItem('terra_matrix_channels_v4');
      }

      if (savedChannels) {
        let parsed: MatrixChannel[] = JSON.parse(savedChannels);

        // Auto-migrate legacy channel IDs to verified working streams BEFORE dead-video filtering
        parsed = parsed.map((ch) => {
          if (ch.id === 'tokyo-shibuya' || ch.name.includes('澀谷') || ch.name.includes('Shibuya')) {
            return {
              id: 'jp-tokyo-shibuya-scramble',
              name: '東京澀谷站前十字路口 24H 實況 4K (Shibuya Crossing Live)',
              videoId: 'dfVK7ld38Ys',
              fallbackIds: ['d1JuNg7knNo', '_k-5U7IeK8g'],
              city: 'Tokyo',
              country: 'Japan',
            };
          }
          if (ch.id === 'us-nyc-times-square' || ch.videoId === 'eJ7ZkQ5TC08' || ch.videoId === 'JQ_jwk_7OVE') {
            return {
              id: 'us-nyc-times-square',
              name: '紐約時代廣場 4K 實況 (Times Square NYC 4K 🔴)',
              videoId: 'VGnFLdQW39A',
              city: 'New York',
              country: 'USA',
            };
          }
          if (ch.id === 'fr-paris-eiffel' || ch.videoId === '5dsrqrzTPEo') {
            return {
              id: 'fr-paris-eiffel',
              name: '法國巴黎 聖心堂與蒙馬特高地 24/7 實況 (Paris Sacré-Cœur 🔴)',
              videoId: '-xzg3wujOVM',
              city: 'Paris',
              country: 'France',
            };
          }
          if (ch.id === 'dw-news' || ch.name.includes('DW News')) {
            return {
              id: 'de-dw-news',
              name: 'DW News 24/7 International',
              videoId: 'LuKwFajn37U',
              city: 'Berlin',
              country: 'Germany',
            };
          }
          if (ch.id === 'cts-news' || ch.name.includes('華視')) {
            return {
              id: 'tw-cts-news',
              name: '華視新聞 24H 實況直播 CH52',
              videoId: 'wM0g8EoUZ_E',
              city: 'Taipei',
              country: 'Taiwan',
            };
          }
          return ch;
        });

        // Filter out all dead feeds
        parsed = parsed.filter(
          (ch) => !ch.videoId || !KNOWN_DEAD_VIDEOS.has(ch.videoId)
        );

        // Ensure default verified channels if list is sparse
        if (parsed.length < 4) {
          this.channels = DEFAULT_MATRIX_CHANNELS.filter(Boolean).map((c) => ({
            id: c.id,
            name: c.name,
            videoId: c.videoId,
            fallbackIds: c.fallbackIds,
            channelId: c.channelId,
            feed_url: c.stream_url || c.feed_url,
            city: c.city,
            country: c.country,
          }));
        } else {
          this.channels = parsed;
        }
      } else {
        this.channels = DEFAULT_MATRIX_CHANNELS.filter(Boolean).map((c) => ({
          id: c.id,
          name: c.name,
          videoId: c.videoId,
          fallbackIds: c.fallbackIds,
          channelId: c.channelId,
          feed_url: c.stream_url || c.feed_url,
          city: c.city,
          country: c.country,
        }));
      }

      const savedLayout = localStorage.getItem(STORAGE_LAYOUT_KEY) || localStorage.getItem('terra_matrix_layout_v5');
      if (savedLayout && (GRID_LAYOUTS as readonly string[]).includes(savedLayout)) {
        this.currentLayout = savedLayout as MatrixGridLayout;
      }
    } catch (e) {
      console.warn('[StreamMatrix] Failed to load localStorage state, using defaults:', e);
      this.channels = DEFAULT_MATRIX_CHANNELS.map((c) => ({
        id: c.id,
        name: c.name,
        videoId: c.videoId,
        feed_url: c.stream_url || c.feed_url,
        city: c.city,
        country: c.country,
      }));
    }
  }

  private saveState(): void {
    saveJsonStorage(STORAGE_CHANNELS_KEY, this.channels);
    try {
      localStorage.setItem(STORAGE_LAYOUT_KEY, this.currentLayout);
    } catch (e) {
      console.warn('[StreamMatrix] Failed to save layout:', e);
    }
  }

  public setLayout(layout: MatrixGridLayout): void {
    this.currentLayout = layout;
    const targetMap: Record<string, number> = {
      '1x1': 1,
      '1x2': 2,
      '2x2': 4,
      '2x3': 6,
      '2x4': 8,
      '3x3': 9,
      '3x4': 12,
      '4x4': 16,
      '4x6': 24,
      'auto': 8,
    };
    const needed = targetMap[layout] || 8;
    if (this.channels.length < needed) {
      this.quickFillCurrentLayout();
    } else {
      this.saveState();
      this.render();
    }
  }

  public quickFillCurrentLayout(): void {
    const targetMap: Record<string, number> = {
      '1x1': 1,
      '1x2': 2,
      '2x2': 4,
      '2x3': 6,
      '2x4': 8,
      '3x3': 9,
      '3x4': 12,
      '4x4': 16,
      '4x6': 24,
      'auto': 8,
    };
    const needed = targetMap[this.currentLayout] || 8;
    const existingIds = new Set(this.channels.map((c) => c.id || c.videoId));

    for (const preset of CCTV_PRESETS) {
      if (this.channels.length >= needed) break;
      const key = preset.id || preset.videoId;
      if (key && !existingIds.has(key)) {
        this.channels.push({
          id: preset.id,
          name: preset.name,
          videoId: preset.videoId,
          feed_url: preset.stream_url || preset.feed_url,
          city: preset.city,
          country: preset.country,
        });
        existingIds.add(key);
      }
    }
    this.saveState();
    this.render();
  }

  public setFullscreenMode(active: boolean): void {
    this.isFullscreenMode = active;
    const btn = this.container.querySelector('#btn-matrix-fullscreen-toggle');
    if (btn) {
      btn.textContent = active ? '🗗 SPLIT VIEW' : '⛶ FULLSCREEN';
      btn.classList.toggle('active', active);
    }
  }

  public addChannel(channel: MatrixChannel): void {
    if (channel.feed_url) {
      channel.feed_url = resolveFeedUrl(channel.feed_url);
    }
    const exists = this.channels.some((c) => {
      if (channel.id && c.id === channel.id) return true;
      if (channel.videoId && c.videoId && c.videoId === channel.videoId) return true;
      if (channel.feed_url && c.feed_url && c.feed_url === channel.feed_url) return true;
      return false;
    });
    if (!exists) {
      this.channels.push(channel);
      this.saveState();
      this.render();
    }
  }

  public updateChannel(id: string, name: string, videoId: string): void {
    const target = this.channels.find((c) => c.id === id);
    if (target) {
      target.name = name.trim() || target.name;
      target.videoId = videoId.trim() || target.videoId;
      this.editingChannelId = null;
      this.saveState();
      this.render();
    }
  }

  public removeChannel(id: string): void {
    this.channels = this.channels.filter((c) => c.id !== id);
    if (this.soloChannelId === id) this.soloChannelId = null;
    if (this.fullscreenTileId === id) this.fullscreenTileId = null;
    if (this.editingChannelId === id) this.editingChannelId = null;
    this.saveState();
    this.render();
  }

  public toggleSoloAudio(channelId: string): void {
    if (this.soloChannelId === channelId) {
      this.soloChannelId = null;
      this.muteAllIframes();
    } else {
      this.soloChannelId = channelId;
      this.channels.forEach((c) => {
        const handle = this.mountedPlayers.get(c.id);
        if (handle) {
          handle.setMuted(c.id !== channelId);
        }
      });
    }
    this.updateAudioButtonsUI();
  }

  private muteAllIframes(): void {
    this.mountedPlayers.forEach((handle) => handle.setMuted(true));
  }

  private updateAudioButtonsUI(): void {
    this.channels.forEach((c) => {
      const btn = document.getElementById(`solo-btn-${c.id}`);
      if (btn) {
        const isSolo = this.soloChannelId === c.id;
        btn.classList.toggle('active-solo', isSolo);
        btn.title = isSolo ? 'Audio: SOLO (Active)' : 'Audio: Muted (Click for Solo)';
        btn.innerHTML = isSolo
          ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`
          : `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
      }
    });
  }

  public toggleTileFullscreen(channelId: string): void {
    this.fullscreenTileId = this.fullscreenTileId === channelId ? null : channelId;
    this.render();
  }

  public openPopoutWindow(videoId: string): void {
    window.open(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, '_blank', 'noopener,noreferrer');
  }

  public parseInputToVideoId(input: string): string | null {
    const candidate = parseLiveCandidate(input);
    if (!candidate) return null;
    if (candidate.kind === 'video') return candidate.videoId;
    if (candidate.kind === 'channel') return candidate.channelId;
    return null;
  }

  public render(): void {
    this.mountedPlayers.forEach((handle) => handle.destroy());
    this.mountedPlayers.clear();

    const activeChannels = this.fullscreenTileId
      ? this.channels.filter((c) => c.id === this.fullscreenTileId)
      : this.channels;

    this.container.innerHTML = `
      <div class="matrix-root ${this.fullscreenTileId ? 'has-fullscreen' : ''}">
        <!-- Matrix Header Bar -->
        <div class="matrix-header">
          <div class="matrix-title-group">
            <span class="matrix-badge">SWISS GRID</span>
            <span class="matrix-label">LIVE CCTV MATRIX</span>
            <span class="matrix-count">[${this.channels.length} FEEDS ACTIVE]</span>
          </div>

          <!-- Dual Input Add Bar -->
          <div class="matrix-quick-add">
            <input 
              type="text" 
              id="matrix-add-name" 
              class="matrix-input matrix-name-input" 
              placeholder="頻道名稱 (例如: 東京街景)" 
            />
            <input 
              type="text" 
              id="matrix-add-input" 
              class="matrix-input matrix-url-input" 
              placeholder="YouTube 網址或 ID" 
            />
            <button id="matrix-add-btn" class="matrix-btn">
              + ADD
            </button>
            <select id="matrix-preset-select" class="matrix-select" title="Preset Channels">
              <option value="" disabled selected>觀光景點/精選...</option>
              ${CCTV_PRESETS.map((p) => `<option value="${p.id}">${p.name}</option>`).join('')}
            </select>
          </div>

          <!-- Layout Switcher & Fullscreen Controls -->
          <div class="matrix-layout-presets">
            <button id="btn-matrix-quick-fill" class="matrix-btn matrix-quick-fill-btn" title="一鍵自動填滿當前網格格式 (Quick Fill Grid with Top Live Cameras)">
              ⚡ 填滿 (${this.channels.length})
            </button>
            ${GRID_LAYOUTS.map(
              (layout) => `
              <button class="layout-btn ${this.currentLayout === layout ? 'active' : ''}" data-layout="${layout}" title="${layout}">
                ${layout}
              </button>
            `
            ).join('')}
            <button id="btn-matrix-fullscreen-toggle" class="matrix-btn matrix-fullscreen-toggle-btn ${this.isFullscreenMode ? 'active' : ''}" title="切換監視器矩陣全螢幕 / 切割視窗 (Toggle Matrix Fullscreen)">
              ${this.isFullscreenMode ? '🗗 SPLIT VIEW' : '⛶ FULLSCREEN'}
            </button>
          </div>
        </div>

        <!-- Scrollable Matrix Video Grid -->
        <div class="matrix-scroll-container">
          <div class="matrix-grid grid-${this.currentLayout} ${this.fullscreenTileId ? 'has-fullscreen-tile' : ''}">
            ${
              activeChannels.length === 0
                ? `<div class="matrix-empty">No active streams. Add a YouTube stream ID or select a preset above.</div>`
                : activeChannels
                    .map((ch) => {
                      const isFullscreen = this.fullscreenTileId === ch.id;
                      const isSolo = this.soloChannelId === ch.id;
                      const isEditing = this.editingChannelId === ch.id;

                      return `
                <div class="matrix-tile ${isFullscreen ? 'tile-fullscreen' : ''}" id="tile-${ch.id}">
                  <!-- Tile Header -->
                  <div class="tile-bar">
                    <div class="tile-meta">
                      <span class="tile-live-indicator"><span class="dot"></span>LIVE</span>
                      <span class="tile-name" title="${ch.name}">${ch.name}</span>
                    </div>
                    <div class="tile-actions">
                      <!-- ✏️ (編輯此格) -->
                      <button class="tile-btn edit-btn" data-id="${ch.id}" title="✏️ 編輯此格">✏️</button>
                      <!-- ↗️ (開新分頁播放) -->
                      <button class="tile-btn popout-btn" data-videoid="${ch.videoId || ''}" title="↗️ 開新分頁播放">↗️</button>
                      <!-- Audio Solo Button -->
                      <button class="tile-btn solo-btn ${isSolo ? 'active-solo' : ''}" id="solo-btn-${ch.id}" data-id="${ch.id}" title="${isSolo ? '靜音' : '原音'}">
                        ${isSolo ? '🔊' : '🔇'}
                      </button>
                      <!-- Fullscreen Button -->
                      <button class="tile-btn fullscreen-btn" data-id="${ch.id}" title="單格全螢幕">⛶</button>
                      <!-- ✕ (刪除此格) -->
                      <button class="tile-btn remove-btn" data-id="${ch.id}" title="✕ 刪除此格">✕</button>
                    </div>
                  </div>

                  <!-- In-Place Edit Overlay -->
                  ${
                    isEditing
                      ? `
                    <div class="tile-edit-overlay">
                      <div class="tile-edit-header">EDIT FEED PARAMETERS</div>
                      <input type="text" class="tile-edit-input" id="edit-name-${ch.id}" value="${ch.name}" placeholder="Feed Name..." />
                      <input type="text" class="tile-edit-input" id="edit-video-${ch.id}" value="${ch.videoId || ''}" placeholder="YouTube URL or Video ID..." />
                      <div class="tile-edit-actions">
                        <button class="matrix-btn save-edit-btn" data-id="${ch.id}">SAVE & RELOAD</button>
                        <button class="matrix-btn cancel-edit-btn" data-id="${ch.id}" style="background:#111;color:#9ca3af;">CANCEL</button>
                      </div>
                    </div>
                  `
                      : ''
                  }

                  <!-- Video / Image Stream Wrapper -->
                  <div class="tile-frame-wrapper">
                    ${
                      ch.videoId || ch.channelId
                        ? `<div id="yt-host-${ch.id}" style="width: 100%; height: 100%;"></div>`
                        : ch.feed_url
                        ? `<img
                            src="${resolveFeedUrl(ch.feed_url)}"
                            alt="${ch.name}"
                            referrerpolicy="no-referrer"
                            style="width: 100%; height: 100%; object-fit: cover;"
                            onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"
                          />
                          <div class="cctv-tile-fallback" style="display: none; width: 100%; height: 100%; background: #000; align-items: center; justify-content: center; color: var(--accent-emerald); font-family: var(--font-mono); font-size: 11px;">
                            <span>● LIVE STREAM ACTIVE</span>
                          </div>`
                        : `<div class="cctv-tile-fallback" style="width: 100%; height: 100%; background: #000; display: flex; align-items: center; justify-content: center; color: var(--accent-emerald); font-family: var(--font-mono); font-size: 11px;">
                            <span>● MONITOR ACTIVE</span>
                          </div>`
                    }
                  </div>
                </div>
              `;
                    })
                    .join('')
            }
          </div>
        </div>
      </div>
    `;

    this.bindEvents();

    activeChannels.forEach((ch) => {
      if (ch.videoId || ch.channelId) {
        const host = this.container.querySelector(`#yt-host-${ch.id}`) as HTMLElement | null;
        if (host) {
          const handle = mountResilientYouTube(host, ch.videoId, {
            title: ch.name,
            iframeId: `iframe-${ch.id}`,
            autoplay: true,
            muted: this.soloChannelId !== ch.id,
            controls: true,
            fallbackIds: ch.fallbackIds,
            channelId: ch.channelId,
          });
          this.mountedPlayers.set(ch.id, handle);
        }
      }
    });
  }

  private bindEvents(): void {
    // Layout switcher (1x1, 1x2, 2x2, 2x3, 2x4, 3x3, 3x4, 4x4, 4x6, auto)
    this.container.querySelectorAll('.layout-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const layout = (e.currentTarget as HTMLElement).dataset.layout as MatrixGridLayout;
        if (layout) {
          this.fullscreenTileId = null;
          this.setLayout(layout);
        }
      });
    });

    // Quick Fill Button
    const quickFillBtn = this.container.querySelector('#btn-matrix-quick-fill');
    if (quickFillBtn) {
      quickFillBtn.addEventListener('click', () => {
        this.quickFillCurrentLayout();
      });
    }

    // Matrix Fullscreen Toggle Button
    const fsToggleBtn = this.container.querySelector('#btn-matrix-fullscreen-toggle');
    if (fsToggleBtn) {
      fsToggleBtn.addEventListener('click', () => {
        if (this.onToggleFullscreen) {
          this.onToggleFullscreen();
        }
      });
    }

    // Solo buttons
    this.channels.forEach((ch) => {
      const soloBtn = this.container.querySelector(`#solo-btn-${ch.id}`);
      if (soloBtn) {
        soloBtn.addEventListener('click', () => {
          this.toggleSoloAudio(ch.id);
        });
      }
    });

    // Fullscreen buttons
    this.container.querySelectorAll('.fullscreen-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const id = (e.currentTarget as HTMLElement).dataset.id;
        if (id) this.toggleTileFullscreen(id);
      });
    });

    // Popout buttons (new tab)
    this.container.querySelectorAll('.popout-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const videoId = (e.currentTarget as HTMLElement).dataset.videoid;
        if (videoId) this.openPopoutWindow(videoId);
      });
    });

    // Edit link buttons
    this.container.querySelectorAll('.edit-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const id = (e.currentTarget as HTMLElement).dataset.id;
        if (id) {
          this.editingChannelId = this.editingChannelId === id ? null : id;
          this.render();
        }
      });
    });

    // Save edit buttons
    this.container.querySelectorAll('.save-edit-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const id = (e.currentTarget as HTMLElement).dataset.id;
        if (!id) return;
        const nameInput = this.container.querySelector(`#edit-name-${id}`) as HTMLInputElement | null;
        const videoInput = this.container.querySelector(`#edit-video-${id}`) as HTMLInputElement | null;
        if (videoInput && nameInput) {
          const parsedId = this.parseInputToVideoId(videoInput.value);
          if (parsedId) {
            this.updateChannel(id, nameInput.value, parsedId);
          } else {
            videoInput.style.borderColor = '#ef4444';
          }
        }
      });
    });

    // Cancel edit buttons
    this.container.querySelectorAll('.cancel-edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.editingChannelId = null;
        this.render();
      });
    });

    // Remove buttons
    this.container.querySelectorAll('.remove-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const id = (e.currentTarget as HTMLElement).dataset.id;
        if (id) this.removeChannel(id);
      });
    });

    // Top Add Inputs & Button
    const nameInput = this.container.querySelector('#matrix-add-name') as HTMLInputElement | null;
    const addInput = this.container.querySelector('#matrix-add-input') as HTMLInputElement | null;
    const addBtn = this.container.querySelector('#matrix-add-btn') as HTMLButtonElement | null;
    const presetSelect = this.container.querySelector('#matrix-preset-select') as HTMLSelectElement | null;

    const handleAdd = () => {
      if (!addInput) return;
      const rawVal = addInput.value.trim();
      const videoId = this.parseInputToVideoId(rawVal);
      const customName = nameInput?.value.trim() || `Feed ${videoId || rawVal}`;

      if (videoId) {
        const newCh: MatrixChannel = {
          id: `ch-${Date.now()}`,
          name: customName,
          videoId,
        };
        this.addChannel(newCh);
        addInput.value = '';
        if (nameInput) nameInput.value = '';
      } else {
        addInput.classList.add('input-error');
        setTimeout(() => addInput.classList.remove('input-error'), 1500);
      }
    };

    if (addBtn) addBtn.addEventListener('click', handleAdd);
    if (addInput) {
      addInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleAdd();
      });
    }

    if (presetSelect) {
      presetSelect.addEventListener('change', () => {
        const pid = presetSelect.value;
        const target = CCTV_PRESETS.find((p) => p.id === pid);
        if (target) {
          this.addChannel({
            id: target.id,
            name: target.name,
            videoId: target.videoId,
            feed_url: target.stream_url || target.feed_url,
            city: target.city,
            country: target.country,
          });
          presetSelect.selectedIndex = 0;
        }
      });
    }
  }
}

export function resolveFeedUrl(url?: string): string {
  if (!url) return '';
  let u = url.trim();
  if (u.startsWith('/api/')) {
    return 'https://osirisai.live' + u;
  }
  if ((u.startsWith('http://') || u.includes('thb.gov.tw') || u.includes('skylinewebcams.com') || u.includes('etraffic.dgt.es') || u.includes('inmoves.nl')) && !u.includes('osirisai.live/api/cctv/proxy')) {
    return `https://osirisai.live/api/cctv/proxy?url=${encodeURIComponent(u)}`;
  }
  return u;
}
