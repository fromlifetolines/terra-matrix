import './styles/main.css';

// Global resilience guards: prevent transient third-party/network rejections from crashing the UI
if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    console.warn('[TerraMatrix] Unhandled promise rejection:', event.reason);
  });
}
import { GlobeScene } from './globe/GlobeScene';
import { StreamMatrix } from './matrix/StreamMatrix';
import { SpaceCamPanel } from './components/SpaceCam';
import { SpaceTrackingPanel, type SatelliteSublayerState } from './components/SpaceTrackingPanel';
import { SatelliteCardModal } from './components/SatelliteCard';
import { RegionPresetsPanel, type RegionPreset } from './components/RegionPresets';
import { IntelFeedPanel } from './components/IntelFeedPanel';
import { MarketsPanel } from './components/MarketsPanel';
import { FlightWatchPanel, type FlightItem } from './components/FlightWatchPanel';
import { AiSitrepModal } from './components/AiSitrepModal';
import { SearchBar, type SearchResult } from './components/SearchBar';
import { MeasureTool, type MeasureResult } from './components/MeasureTool';
import { DopplerRadarLegend } from './components/DopplerRadarLegend';
import { CctvExpandedModal } from './components/CctvExpandedModal';
import { DirectionsPanel } from './components/DirectionsPanel';
import { OsintPanel } from './components/OsintPanel';
import { EarthquakeAlertModal } from './components/EarthquakeAlertModal';
import { EarthquakeWatchPanel } from './components/EarthquakeWatchPanel';
import { CesiumCityViewer } from './globe/CesiumCityViewer';
import type { EarthquakeItem } from './globe/layers/EarthquakeLayer';
import type { GeoIncident } from './data/incidents-news';

class TerraMatrixApp {
  private globeScene!: GlobeScene;
  private cesiumCityViewer!: CesiumCityViewer;
  private streamMatrix!: StreamMatrix;
  private spaceCamPanel!: SpaceCamPanel;
  private spaceTrackingPanel!: SpaceTrackingPanel;
  private satelliteCardModal?: SatelliteCardModal;

  // Osiris Phase 2 & 3 Tactical Modules
  private regionPresets!: RegionPresetsPanel;
  private intelFeedPanel!: IntelFeedPanel;
  private marketsPanel!: MarketsPanel;
  private flightWatchPanel!: FlightWatchPanel;
  private earthquakeWatchPanel!: EarthquakeWatchPanel;
  private earthquakeAlertModal!: EarthquakeAlertModal;
  private aiSitrepModal!: AiSitrepModal;
  private searchBar!: SearchBar;
  private measureTool!: MeasureTool;
  private dopplerLegend!: DopplerRadarLegend;
  private cctvExpandedModal!: CctvExpandedModal;
  private directionsPanel!: DirectionsPanel;
  private osintPanel!: OsintPanel;

  private autoRotate = false;
  private isGlobeFullscreen = false;
  private isMatrixFullscreen = false;

  constructor() {
    try {
      this.initLayout();
    } catch (e) {
      console.error('[TerraMatrixApp] Layout initialization failed:', e);
    }

    try {
      this.initGlobe();
    } catch (e) {
      console.error('[TerraMatrixApp] Globe initialization failed:', e);
    }

    try {
      this.initMatrix();
    } catch (e) {
      console.error('[TerraMatrixApp] Matrix initialization failed:', e);
    }

    try {
      this.initClock();
      this.initHeaderActions();
      this.initRails();
      this.initPanels();
    } catch (e) {
      console.error('[TerraMatrixApp] Controls initialization failed:', e);
    }
  }

  private initLayout(): void {
    const appEl = document.getElementById('app');
    if (!appEl) return;

    appEl.innerHTML = `
      <!-- Top Osiris Tactical Header -->
      <header class="terra-header">
        <div class="header-left">
          <div class="brand-badge">
            <span class="status-dot-emerald"></span>
            STATUS: LIVE
          </div>
          <div class="brand-title" style="display:flex;align-items:center;gap:8px;">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="var(--accent-cyan)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
              <circle cx="12" cy="12" r="3"></circle>
            </svg>
            <span>TERRA MATRIX</span>
          </div>
          <div class="brand-subtitle">// SITUATION INTELLIGENCE COMMAND <span style="color:var(--accent-cyan);font-weight:700;">V.4.1</span></div>
        </div>

        <!-- Global Search Bar Container -->
        <div class="header-search" id="header-search-container"></div>

        <div class="header-center">
          <div class="header-metric">
            <span>LAYERS:</span>
            <span class="metric-val" style="color:var(--accent-cyan);">26 ACTIVE</span>
          </div>
          <div class="header-metric">
            <span>ENTITIES:</span>
            <span class="metric-val" style="color:var(--accent-emerald);">47,861+</span>
          </div>
          <div class="header-metric">
            <span>SOLAR:</span>
            <span class="metric-val" style="color:var(--accent-amber);">Kp0 // QUIET</span>
          </div>
        </div>

        <div class="header-right">
          <button id="btn-ai-sitrep" class="header-btn" style="border-color:rgba(6,182,212,0.5);color:var(--accent-cyan);" title="Generate AI Multi-Domain SITREP Briefing">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8z"/><path d="M12 6v6l4 2"/></svg>
            AI SITREP
          </button>
          <button id="btn-auto-rotate" class="header-btn" title="Toggle Earth Auto-Rotation">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
            AUTO ROTATE
          </button>
          <button id="btn-reset-view" class="header-btn" title="Reset Camera Perspective">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polygon points="12 8 8 12 12 16 12 8"/></svg>
            RESET
          </button>
          <button id="btn-toggle-fullscreen" class="header-btn" title="切換 3D 地球全螢幕 / 切割視窗 (Toggle Fullscreen 3D Globe)">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path></svg>
            <span id="btn-fullscreen-text">GLOBE 3D</span>
          </button>
          <button id="btn-toggle-matrix-fullscreen" class="header-btn" title="切換 監視器矩陣全螢幕 / 切割視窗 (Toggle Fullscreen Live Matrix)">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
            <span id="btn-matrix-fullscreen-text">LIVE MATRIX</span>
          </button>
          <div class="tpe-clock">
            <span id="zulu-clock" class="clock-zulu">ZULU 00:00:00 UTC</span>
            <span class="clock-divider">|</span>
            <span id="tpe-clock" class="clock-local">0000-00-00 00:00:00 TPE</span>
          </div>
        </div>
      </header>

      <!-- Workspace: 3D Globe + Left & Right Rails + Floating Panels & Bottom Stream Matrix -->
      <main class="terra-workspace">
        <section class="globe-wrapper" id="globe-wrapper">
          <div id="globe-container"></div>
          <div id="cesium-container"></div>

          <!-- Left Vertical Category Rail (Osiris Domain Navigation) -->
          <div class="left-category-rail">
            <button class="category-rail-btn active" id="cat-btn-theaters" title="Strategic Regional Theaters & Hotspots">
              <span class="category-rail-icon">🎯</span>
              <span>THEATERS</span>
            </button>
            <button class="category-rail-btn active" id="cat-btn-air" title="Live ADS-B Radar Air Traffic">
              <span class="category-rail-icon">✈️</span>
              <span>AIR (7K+)</span>
            </button>
            <button class="category-rail-btn active" id="cat-btn-sea" title="Strategic Maritime Corridors & Ocean Currents">
              <span class="category-rail-icon">🚢</span>
              <span>SEA & CURR</span>
            </button>
            <button class="category-rail-btn active" id="cat-btn-space" title="Space Tracking & Orbiting Satellites">
              <span class="category-rail-icon">🛰️</span>
              <span>SPACE (1.3K)</span>
            </button>
            <button class="category-rail-btn active" id="cat-btn-cctv" title="Global CCTV Surveillance Network">
              <span class="category-rail-icon">📹</span>
              <span>CCTV</span>
            </button>
            <button class="category-rail-btn active" id="cat-btn-weather" title="Global Severe Weather & Cyclones">
              <span class="category-rail-icon">🌪️</span>
              <span>WEATHER</span>
            </button>
            <button class="category-rail-btn active" id="cat-btn-conflicts" title="Global Warzone Flashpoints">
              <span class="category-rail-icon">⚠️</span>
              <span>WARZONES</span>
            </button>
            <button class="category-rail-btn active" id="cat-btn-cyber" title="Cyber Threat Telemetry">
              <span class="category-rail-icon">⚡</span>
              <span>CYBER</span>
            </button>
          </div>

          <!-- Right Tactical Action Rail -->
          <div class="right-tactical-rail">
            <button class="tactical-rail-btn active" id="rail-btn-3d" title="3D Spherical Earth Globe">
              <span>🌐</span> 3D GLOBE
            </button>
            <button class="tactical-rail-btn" id="rail-btn-2d" title="2D Mercator Flat Map">
              <span>🗺️</span> 2D FLAT
            </button>
            <button class="tactical-rail-btn active" id="rail-btn-map" title="Tactical Dark Vector Map">
              <span>🌙</span> MAP
            </button>
            <button class="tactical-rail-btn" id="rail-btn-sat" title="NASA/ArcGIS Satellite Earth">
              <span>🛰️</span> SAT
            </button>
            <button class="tactical-rail-btn" id="rail-btn-3d-city" title="Cesium Ion 高擬真 3D 城市模型 (Google 3D Tiles)">
              <span>🏢</span> 3D CITY
            </button>
            <div class="tactical-rail-divider"></div>
            <button class="tactical-rail-btn" id="rail-btn-recon" title="Osiris 20-in-1 Recon & Cyber Threat Suite">
              <span>🛡️</span> RECON
            </button>
            <button class="tactical-rail-btn" id="rail-btn-route" title="Tactical Directions & Turn-by-Turn Navigation">
              <span>🛣️</span> ROUTE
            </button>
            <button class="tactical-rail-btn" id="rail-btn-intel" title="Toggle Live Intel & SIGINT Feed">
              <span>🚨</span> INTEL FEED
            </button>
            <button class="tactical-rail-btn" id="rail-btn-markets" title="Toggle Defense & Macro Markets">
              <span>📈</span> MARKETS
            </button>
            <button class="tactical-rail-btn" id="rail-btn-flight-radar" title="Open Air Radar Flight Watchlist">
              <span>✈️</span> FLIGHT WATCH
            </button>
            <button class="tactical-rail-btn" id="rail-btn-measure" title="Geodesic Great-Circle Distance Ruler">
              <span>📐</span> MEASURE
            </button>
            <button class="tactical-rail-btn active" id="rail-btn-radar" title="Toggle Weather Doppler Radar & dBZ Scale">
              <span>📡</span> DOPPLER
            </button>
            <button class="tactical-rail-btn active" id="rail-btn-cyclones" title="Live Typhoons & Tropical Cyclones Tracking">
              <span>🌀</span> CYCLONES
            </button>
            <button class="tactical-rail-btn active" id="rail-btn-quakes" title="Real-Time Seismic Early Warning & Quake List">
              <span>🌋</span> QUAKES
            </button>
            <button class="tactical-rail-btn active" id="rail-btn-disasters" title="Global Extreme Hazards (Volcanoes, Floods, Wildfires)">
              <span>🌋</span> DISASTERS
            </button>
            <button class="tactical-rail-btn active" id="rail-btn-faults" title="Global Tectonic Plates & Active Fault Lines">
              <span>⚡</span> FAULTS
            </button>
            <button class="tactical-rail-btn active" id="rail-btn-currents" title="Toggle Global Ocean Currents">
              <span>🌊</span> CURRENTS
            </button>
            <button class="tactical-rail-btn active" id="rail-btn-mil-bases" title="Toggle Global Military Bases">
              <span>🛡️</span> MIL BASES
            </button>
            <div class="tactical-rail-divider"></div>
            <button class="tactical-rail-btn active" id="rail-btn-sat-drawer" title="Toggle Space Tracking Drawer">
              <span>🛰️</span> TRACKING
            </button>
            <button class="tactical-rail-btn active" id="rail-btn-iss-cam" title="Toggle 24/7 ISS Live Cam">
              <span>📹</span> ISS CAM
            </button>
            <button class="tactical-rail-btn" id="rail-btn-target" title="Focus Taiwan HQ Command">
              <span>🎯</span> TAIWAN HQ
            </button>
          </div>

          <!-- Dynamic Info Card Modal -->
          <div id="globe-info-container"></div>
        </section>

        <!-- Bottom Telemetry & Marquee Bar -->
        <div class="telemetry-marquee-bar">
          <div class="telemetry-left">
            <span>CURSOR: <b id="bar-coords" class="telemetry-val">25.0400, 121.5000</b></span>
            <span>LOCATION: <b id="bar-location" class="telemetry-val">Taipei HQ / Global Intelligence Sphere</b></span>
            <span>ZOOM: <b id="bar-zoom" class="telemetry-val">2.3</b></span>
            <button id="btn-expand-globe" class="telemetry-expand-btn" title="切換 3D 地球全螢幕 / 切割視窗 (Toggle Fullscreen 3D Globe)">⛶ GLOBE FULLSCREEN</button>
            <button id="btn-expand-matrix" class="telemetry-expand-btn" title="切換 監視器全螢幕 / 切割視窗 (Toggle Fullscreen Live Matrix)">⛶ LIVE FULLSCREEN</button>
          </div>
          <div class="marquee-container">
            <div class="marquee-content" id="marquee-ticker">
              <span class="marquee-item"><span class="marquee-tag tag-solar">SOLAR FLUX</span> Kp 0 // Geomagnetic field quiet</span>
              <span class="marquee-item"><span class="marquee-tag tag-crypto">BTC/USD</span> $78,450.00 ▲ +2.4%</span>
              <span class="marquee-item"><span class="marquee-tag tag-crypto">ETH/USD</span> $2,548.20 ▲ +3.1%</span>
              <span class="marquee-item"><span class="marquee-tag tag-crypto">SOL/USD</span> $189.50 ▲ +5.8%</span>
              <span class="marquee-item"><span class="marquee-tag tag-quake">USGS M6.2</span> Tohoku, Japan Depth 22km</span>
              <span class="marquee-item"><span class="marquee-tag tag-quake">USGS M5.4</span> Hualien County, Taiwan Depth 18km</span>
              <span class="marquee-item"><span class="marquee-tag tag-quake">USGS M5.9</span> Tonga Trench Depth 10km</span>
              <span class="marquee-item"><span class="marquee-tag tag-solar">DEFCON 3</span> Elevated Readiness // Multi-domain telemetry nominal</span>
            </div>
          </div>
        </div>

        <!-- Live Stream Matrix Panel (Swiss Grid) -->
        <section class="matrix-wrapper" id="matrix-container"></section>
      </main>
    `;
  }

  private initGlobe(): void {
    const container = document.getElementById('globe-container');
    if (!container) return;

    this.globeScene = new GlobeScene(container);

    // Update coordinates in bottom bar on mouse movement
    const map = this.globeScene.getMap();
    const coordsEl = document.getElementById('bar-coords');
    const zoomEl = document.getElementById('bar-zoom');

    map.on('mousemove', (e) => {
      if (coordsEl) {
        coordsEl.textContent = `${e.lngLat.lat.toFixed(4)}, ${e.lngLat.lng.toFixed(4)}`;
      }
    });

    map.on('zoom', () => {
      if (zoomEl) {
        zoomEl.textContent = map.getZoom().toFixed(1);
      }
    });

    // Initialize Cesium Ion 3D Photorealistic City Viewer
    const cesiumContainer = document.getElementById('cesium-container');
    if (cesiumContainer) {
      this.cesiumCityViewer = new CesiumCityViewer(cesiumContainer);
      this.cesiumCityViewer.onExit = (cameraState) => {
        this.globeScene.focusCoordinates(cameraState.lat, cameraState.lng, cameraState.zoom, cameraState.pitch, cameraState.bearing);
        document.getElementById('rail-btn-3d-city')?.classList.remove('active');
      };
      this.cesiumCityViewer.onSelectCctv = (cam) => {
        this.cctvExpandedModal.open(cam);
      };
      this.cesiumCityViewer.onTelemetry = ({ lat, lng, altM }) => {
        if (coordsEl) coordsEl.textContent = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
        if (zoomEl) zoomEl.textContent = `3D ALT ${altM}m`;
      };
    }

    // Intercept map click for distance measurement if tool active
    map.on('click', (e) => {
      if (this.measureTool && this.measureTool.getIsActive()) {
        this.measureTool.handleMapClick(e.lngLat.lat, e.lngLat.lng);
      }
      if (this.satelliteCardModal) {
        this.satelliteCardModal.destroy();
        this.satelliteCardModal = undefined;
      }
    });

    // In-place CCTV Expanded Live Surveillance Terminal (matches LIVE FROM SPACE behavior)
    this.cctvExpandedModal = new CctvExpandedModal({
      onFocusCamera: (lat, lng) => {
        this.globeScene.focusCoordinates(lat, lng, 13.5, 45, 0);
      },
    });

    // Handle CCTV Click: In-place expanded modal right over globe (does not redirect to bottom matrix)
    this.globeScene.onSelectCctv = (pt: any) => {
      this.cctvExpandedModal.open(pt);
    };

    // Handle Earthquake Click
    this.globeScene.onSelectEarthquake = (q: EarthquakeItem) => {
      const quakeTime =
        new Date(q.time).toLocaleString('en-US', {
          timeZone: 'Asia/Taipei',
          hour12: false,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }) + ' TPE';

      this.showInfoCard({
        badge: `MAG ${q.mag.toFixed(1)} SEISMIC`,
        badgeClass: q.mag >= 6.0 ? 'CRITICAL' : 'ELEVATED',
        title: q.place,
        content: `Magnitude: Richter ${q.mag.toFixed(1)}<br/>Depth: ${q.depth} km<br/>Time: ${quakeTime}`,
      });
    };

    // Handle Incident Click
    this.globeScene.onSelectIncident = (inc: GeoIncident) => {
      this.showInfoCard({
        badge: inc.level,
        badgeClass: inc.level,
        title: inc.title,
        content: `Location: ${inc.location}<br/>${inc.summary}`,
      });
    };

    // Handle News Click
    this.globeScene.onSelectNews = (n: any) => {
      let videoId = '';
      if (n.url) {
        const m = String(n.url).match(/(?:embed\/|v=|vi\/|youtu\.be\/|\/v\/)([a-zA-Z0-9_-]{11})/);
        if (m) videoId = m[1];
      }
      if (videoId) {
        this.streamMatrix.addChannel({
          id: n.id,
          name: n.source,
          videoId,
          city: n.city,
          country: n.country,
        });
      }

      this.showInfoCard({
        badge: 'LIVE BROADCAST',
        badgeClass: 'MONITOR',
        title: `${n.source} (${n.city || 'Global'}, ${n.country || 'Broadcast'})`,
        content: `${n.headline || '24/7 Global Satellite News Broadcast'}<br/><span style="color: var(--accent-emerald);">● 已同步加入下方 Swiss Grid 播放矩陣</span>`,
        actionLabel: n.url ? '↗️ OPEN BROADCAST' : undefined,
        onAction: n.url ? () => window.open(n.url, '_blank') : undefined,
      });
    };

    // Handle Real Live Flight Click: Display In-Flight Route Trajectory & Telemetry Dossier
    this.globeScene.onSelectFlight = (fl: any) => {
      const isMil = fl.category === 'military';
      const altM = Math.round(Number(fl.alt) || 0);
      const altFt = Math.round(altM * 3.28084);
      const spdKts = Math.round(Number(fl.speed_knots) || 0);
      const spdKmh = Math.round(spdKts * 1.852);
      const route = this.globeScene.getCurrentFlightRoute() || this.globeScene.resolveFlightRoute(fl);

      this.showInfoCard({
        badge: isMil ? 'AIR DEFENSE INTERCEPT // 3D TRAJECTORY' : 'IN-FLIGHT COCKPIT // ADS-B LIVE RADAR',
        badgeClass: isMil ? 'CRITICAL' : 'MONITOR',
        title: `FLIGHT ${fl.callsign || 'UNKNOWN'} // ${fl.model || 'AIRCRAFT'}`,
        content: `
          <div class="inflight-card-wrap">
            <!-- In-Flight Passenger Route Banner -->
            <div class="inflight-route-banner">
              <div class="inflight-airport">
                <span class="inflight-iata">${route.originIata}</span>
                <span class="inflight-city">${route.originCity}</span>
                <span class="inflight-time">🛫 DEP ${route.deptTime}</span>
              </div>

              <div class="inflight-plane-mid">
                <span style="font-size:15px;">✈️</span>
                <div class="inflight-progress-bar-wrap">
                  <div class="inflight-progress-bar-fill" style="width: ${route.progressPct}%;"></div>
                </div>
                <div class="inflight-progress-label">
                  <span>${route.elapsedStr}</span>
                  <span style="color:#10b981;font-weight:700;">${route.progressPct}%</span>
                  <span>${route.remainingStr}</span>
                </div>
              </div>

              <div class="inflight-airport is-dest">
                <span class="inflight-iata">${route.destIata}</span>
                <span class="inflight-city">${route.destCity}</span>
                <span class="inflight-time">🛬 ETA ${route.arrTime}</span>
              </div>
            </div>

            <!-- In-Flight Telemetry Grid -->
            <div class="inflight-telemetry-grid">
              <div class="inflight-telemetry-box">
                <div class="inflight-telemetry-k">LIVE ALTITUDE</div>
                <div class="inflight-telemetry-v" style="color:#38bdf8;">${altFt.toLocaleString()} FT <span style="font-size:9.5px;color:rgba(255,255,255,0.5);">(${altM} m)</span></div>
              </div>
              <div class="inflight-telemetry-box">
                <div class="inflight-telemetry-k">GROUND SPEED</div>
                <div class="inflight-telemetry-v" style="color:#34d399;">${spdKts} KTS <span style="font-size:9.5px;color:rgba(255,255,255,0.5);">(${spdKmh} km/h)</span></div>
              </div>
              <div class="inflight-telemetry-box">
                <div class="inflight-telemetry-k">TRACK & HEADING</div>
                <div class="inflight-telemetry-v">${Math.round(fl.heading || 0)}°</div>
              </div>
              <div class="inflight-telemetry-box">
                <div class="inflight-telemetry-k">SQUAWK CODE</div>
                <div class="inflight-telemetry-v ${fl.squawk === '7700' ? 'is-sqk-alert' : ''}">${fl.squawk || 'AUTO'}</div>
              </div>
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;font-size:10px;color:var(--text-muted);margin-top:1px;">
              <span>TOTAL ROUTE: <b style="color:#fff;">${route.totalDistKm.toLocaleString()} KM</b></span>
              <span>ICAO: <b style="color:#fff;">${fl.icao24 || 'N/A'}</b></span>
            </div>

            <!-- Live Trackers -->
            <div style="display: flex; gap: 8px; margin-top: 2px;">
              <a href="https://www.flightradar24.com/${encodeURIComponent(fl.callsign)}" target="_blank" rel="noopener noreferrer" style="color:#38bdf8; text-decoration:none; font-size:10px; border:1px solid rgba(56,189,248,0.4); padding:4px 8px; border-radius:3px; background:rgba(56,189,248,0.1); flex:1; text-align:center;">FLIGHTRADAR24 ↗</a>
              <a href="https://www.radarbox.com/data/flights/${encodeURIComponent(fl.callsign)}" target="_blank" rel="noopener noreferrer" style="color:#4ade80; text-decoration:none; font-size:10px; border:1px solid rgba(74,222,128,0.4); padding:4px 8px; border-radius:3px; background:rgba(74,222,128,0.1); flex:1; text-align:center;">RADARBOX ↗</a>
            </div>
          </div>
        `,
      });
    };

    // Handle 3D Satellite Click: Show High-Tech Satellite Dossier Modal
    this.globeScene.onSelectSatellite = (sat: any) => {
      const globeWrapper = document.getElementById('globe-wrapper');
      if (!globeWrapper) return;
      if (this.satelliteCardModal) {
        const existing = globeWrapper.querySelector('.satellite-detail-card');
        if (existing) existing.remove();
      }
      this.satelliteCardModal = new SatelliteCardModal(globeWrapper, sat, () => {
        this.satelliteCardModal = undefined;
      });
    };

    // Handle Weather Event Click: Severe Cyclone / Storm Alert
    this.globeScene.onSelectWeather = (ev: any) => {
      this.showInfoCard({
        badge: `${String(ev.severity || 'SEVERE').toUpperCase()} // WEATHER ALERT`,
        badgeClass: ev.severity === 'high' ? 'CRITICAL' : 'ELEVATED',
        title: ev.title,
        content: `
          <div style="margin-bottom:6px;font-size:11px;">
            <div><strong>Type:</strong> ${ev.type || 'Tropical Cyclone'}</div>
            <div><strong>Provider:</strong> ${ev.provider || 'NASA EONET'}</div>
            <div><strong>Date:</strong> ${ev.date || 'Active Alert'}</div>
            ${ev.area ? `<div><strong>Affected Region:</strong> ${ev.area}</div>` : ''}
          </div>
          <div style="color:var(--accent-sky);">● 氣象衛星即時動態追蹤中</div>
        `,
        actionLabel: ev.source ? '↗️ VIEW NOAA / EONET ADVISORY' : undefined,
        onAction: ev.source ? () => window.open(ev.source, '_blank') : undefined,
      });
    };
  }

  private initRails(): void {
    // Left Category Rail buttons
    const bindCat = (id: string, layerKey: Parameters<GlobeScene['toggleLayer']>[0]) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.addEventListener('click', () => {
        const isActive = btn.classList.contains('active');
        const next = !isActive;
        btn.classList.toggle('active', next);
        this.globeScene.toggleLayer(layerKey, next);
      });
    };

    bindCat('cat-btn-air', 'sdk_air');
    bindCat('cat-btn-sea', 'maritime');
    bindCat('cat-btn-cctv', 'cctv');
    bindCat('cat-btn-weather', 'weather');
    bindCat('cat-btn-conflicts', 'global_incidents');

    // Theaters preset panel button
    document.getElementById('cat-btn-theaters')?.addEventListener('click', () => {
      this.regionPresets.toggle();
    });

    // Cyber dummy notification
    document.getElementById('cat-btn-cyber')?.addEventListener('click', (e) => {
      const btn = e.currentTarget as HTMLElement;
      btn.classList.toggle('active');
      this.showInfoCard({
        badge: 'CYBER TELEMETRY ACTIVE',
        badgeClass: 'MONITOR',
        title: 'BGP & Undersea Cable Routing Monitor',
        content:
          'Autonomous cyber defense nodes online. Zero abnormal BGP route hijackings detected in Asia-Pacific sector.',
      });
    });

    // Space button opens Space Tracking Drawer
    document.getElementById('cat-btn-space')?.addEventListener('click', () => {
      this.spaceTrackingPanel.toggle();
    });

    // Right Tactical Action Rail buttons
    const btn3d = document.getElementById('rail-btn-3d');
    const btn2d = document.getElementById('rail-btn-2d');
    const btnMap = document.getElementById('rail-btn-map');
    const btnSat = document.getElementById('rail-btn-sat');
    const btnRecon = document.getElementById('rail-btn-recon');
    const btnRoute = document.getElementById('rail-btn-route');
    const btnIntel = document.getElementById('rail-btn-intel');
    const btnMarkets = document.getElementById('rail-btn-markets');
    const btnFlightRadar = document.getElementById('rail-btn-flight-radar');
    const btnMeasure = document.getElementById('rail-btn-measure');
    const btnSatDrawer = document.getElementById('rail-btn-sat-drawer');
    const btnIssCam = document.getElementById('rail-btn-iss-cam');
    const btnTarget = document.getElementById('rail-btn-target');

    btn3d?.addEventListener('click', () => {
      if (this.cesiumCityViewer && this.cesiumCityViewer.getIsActive()) {
        this.cesiumCityViewer.exitCityMode();
        btn3dCity?.classList.remove('active');
      }
      this.globeScene.setProjection('globe');
      btn3d.classList.add('active');
      btn2d?.classList.remove('active');
    });

    btn2d?.addEventListener('click', () => {
      if (this.cesiumCityViewer && this.cesiumCityViewer.getIsActive()) {
        this.cesiumCityViewer.exitCityMode();
        btn3dCity?.classList.remove('active');
      }
      this.globeScene.setProjection('mercator');
      btn2d.classList.add('active');
      btn3d?.classList.remove('active');
    });

    btnMap?.addEventListener('click', () => {
      this.globeScene.setBaseStyle('dark');
      btnMap.classList.add('active');
      btnSat?.classList.remove('active');
    });

    btnSat?.addEventListener('click', () => {
      this.globeScene.setBaseStyle('sat');
      btnSat.classList.add('active');
      btnMap?.classList.remove('active');
    });

    const btn3dCity = document.getElementById('rail-btn-3d-city');
    btn3dCity?.addEventListener('click', () => {
      if (this.cesiumCityViewer && this.cesiumCityViewer.getIsActive()) {
        this.cesiumCityViewer.exitCityMode();
        btn3dCity.classList.remove('active');
      } else if (this.cesiumCityViewer) {
        const map = this.globeScene.getMap();
        const center = map.getCenter();
        const zoom = Math.max(14.5, map.getZoom());
        const pitch = map.getPitch();
        const bearing = map.getBearing();
        this.cesiumCityViewer.enterCityMode(center.lng, center.lat, zoom, pitch, bearing);
        btn3dCity.classList.add('active');
      }
    });

    btnRecon?.addEventListener('click', () => {
      const active = this.osintPanel.toggle();
      btnRecon.classList.toggle('active', active);
    });

    btnRoute?.addEventListener('click', () => {
      const active = this.directionsPanel.toggle();
      btnRoute.classList.toggle('active', active);
    });

    btnIntel?.addEventListener('click', () => {
      this.intelFeedPanel.toggle();
      btnIntel.classList.toggle('active');
    });

    btnMarkets?.addEventListener('click', () => {
      this.marketsPanel.toggle();
      btnMarkets.classList.toggle('active');
    });

    btnFlightRadar?.addEventListener('click', () => {
      // Sync active flights from GlobeScene
      const allFlights = this.globeScene.getAllFlights();
      this.flightWatchPanel.updateFlights(allFlights);
      this.flightWatchPanel.toggle();
      btnFlightRadar.classList.toggle('active');
    });

    btnMeasure?.addEventListener('click', () => {
      const active = this.measureTool.toggle();
      btnMeasure.classList.toggle('active', active);
    });

    const btnRadar = document.getElementById('rail-btn-radar');
    btnRadar?.addEventListener('click', () => {
      const isVis = this.dopplerLegend.toggle();
      this.globeScene.toggleDopplerRadar(isVis);
      btnRadar.classList.toggle('active', isVis);
    });

    const btnCyclones = document.getElementById('rail-btn-cyclones');
    btnCyclones?.addEventListener('click', () => {
      const active = btnCyclones.classList.toggle('active');
      this.globeScene.toggleCyclones(active);
    });

    const btnQuakes = document.getElementById('rail-btn-quakes');
    btnQuakes?.addEventListener('click', () => {
      const allQuakes = this.globeScene.getAllEarthquakes();
      this.earthquakeWatchPanel.updateQuakes(allQuakes);
      this.earthquakeWatchPanel.toggle();
      btnQuakes.classList.toggle('active');
    });

    const btnDisasters = document.getElementById('rail-btn-disasters');
    btnDisasters?.addEventListener('click', () => {
      const active = btnDisasters.classList.toggle('active');
      this.globeScene.toggleDisasters(active);
    });

    const btnFaults = document.getElementById('rail-btn-faults');
    btnFaults?.addEventListener('click', () => {
      const active = btnFaults.classList.toggle('active');
      this.globeScene.toggleFaults(active);
    });

    const btnCurrents = document.getElementById('rail-btn-currents');
    btnCurrents?.addEventListener('click', () => {
      const active = btnCurrents.classList.toggle('active');
      this.globeScene.toggleOceanCurrents(active);
    });

    const btnMilBases = document.getElementById('rail-btn-mil-bases');
    btnMilBases?.addEventListener('click', () => {
      const active = btnMilBases.classList.toggle('active');
      this.globeScene.toggleMilitaryBases(active);
    });

    btnSatDrawer?.addEventListener('click', () => {
      this.spaceTrackingPanel.toggle();
    });

    btnIssCam?.addEventListener('click', () => {
      this.spaceCamPanel.toggle();
      btnIssCam.classList.toggle('active');
    });

    btnTarget?.addEventListener('click', () => {
      this.globeScene.focusCoordinates(25.04, 121.5, 7.5, 45, 355);
    });
  }

  private initPanels(): void {
    const globeWrapper = document.getElementById('globe-wrapper');
    if (!globeWrapper) return;

    // 1. Mount 24/7 Live SpaceCam Panel (top-right)
    this.spaceCamPanel = new SpaceCamPanel(globeWrapper);

    // 2. Mount Space Tracking Left Drawer
    this.spaceTrackingPanel = new SpaceTrackingPanel(globeWrapper, (state: SatelliteSublayerState) => {
      this.globeScene.toggleLayer('satellites', state.all);
      this.globeScene.toggleLayer('sat_comms', state.comms);
      this.globeScene.toggleLayer('sat_military', state.military);
      this.globeScene.toggleLayer('sat_navigation', state.navigation);
      this.globeScene.toggleLayer('sat_earth', state.earth_obs);
      this.globeScene.toggleLayer('sat_science', state.science);
    });

    // 3. Mount Strategic Region Presets Panel (Left)
    this.regionPresets = new RegionPresetsPanel(globeWrapper, (region: RegionPreset) => {
      this.globeScene.focusCoordinates(
        region.lat,
        region.lng,
        region.zoom,
        region.pitch,
        region.bearing
      );
      this.showInfoCard({
        badge: region.hot ? 'WARZONE SECTOR // HIGH THREAT' : 'STRATEGIC REGIONAL THEATER',
        badgeClass: region.hot ? 'CRITICAL' : 'MONITOR',
        title: region.label,
        content: `Target Geodetic: ${region.lat.toFixed(2)}°, ${region.lng.toFixed(2)}°<br/>${
          region.desc || 'Active Geostrategic Theater'
        }`,
      });
    });

    // 4. Mount Live Intel & SIGINT Feed Panel (Right)
    this.intelFeedPanel = new IntelFeedPanel(
      globeWrapper,
      (lat: number, lng: number, zoom: number, title: string) => {
        this.globeScene.focusCoordinates(lat, lng, zoom, 45, 0);
        this.showInfoCard({
          badge: 'TACTICAL SIGINT LOCATE',
          badgeClass: 'CRITICAL',
          title,
          content: `Target located at ${lat.toFixed(3)}°, ${lng.toFixed(3)}°`,
        });
      }
    );

    // 5. Mount Macro & Defense Markets Panel (Right)
    this.marketsPanel = new MarketsPanel(globeWrapper, {
      onTriggerAiOverview: () => {
        this.aiSitrepModal.toggle();
      },
    });

    // 5b. Mount Tactical Route Navigation Planner (OSRM GPS)
    this.directionsPanel = new DirectionsPanel({
      parentElement: globeWrapper,
      onDrawRoute: (coords) => {
        this.globeScene.drawNavigationRoute(coords, true);
      },
      onClearRoute: () => {
        this.globeScene.clearNavigationRoute();
      },
      getMapCenter: () => {
        const c = this.globeScene.getMap().getCenter();
        return { lat: c.lat, lng: c.lng };
      },
    });

    // 5c. Mount Osiris 20-in-1 Recon & Cyber Threat Suite
    this.osintPanel = new OsintPanel(globeWrapper);

    // 6. Mount Flight Watch Panel (Right)
    this.flightWatchPanel = new FlightWatchPanel(
      globeWrapper,
      (fl: FlightItem) => {
        this.globeScene.highlightFlight(fl);
        this.globeScene.onSelectFlight?.(fl);
      },
      (filterCat: string) => {
        this.globeScene.filterFlights(filterCat);
      }
    );

    // 6b. Mount Earthquake Watchlist Drawer (Right)
    this.earthquakeWatchPanel = new EarthquakeWatchPanel(
      globeWrapper,
      (quake: EarthquakeItem) => {
        this.globeScene.focusEarthquake(quake);
      }
    );

    // 6c. Mount Earthquake Early Warning (EEW) Alert Modal
    const appEl = document.getElementById('app') || document.body;
    this.earthquakeAlertModal = new EarthquakeAlertModal(
      appEl,
      (quake: EarthquakeItem) => {
        this.globeScene.focusEarthquake(quake);
      }
    );

    // Connect GlobeScene live EEW alert event
    this.globeScene.onNewEarthquakeAlert = (quake: EarthquakeItem) => {
      this.earthquakeAlertModal.showAlert(quake);
      this.earthquakeWatchPanel.updateQuakes(this.globeScene.getAllEarthquakes());
    };

    // 7. Mount AI Tactical SITREP Modal (Backdrop)
    this.aiSitrepModal = new AiSitrepModal(appEl);

    // 8. Mount Geodesic Measure Tool HUD
    this.measureTool = new MeasureTool(globeWrapper, (res: MeasureResult | null) => {
      if (res) {
        this.globeScene.drawMeasureLine(res.pointA, res.pointB);
      } else {
        this.globeScene.clearMeasureLine();
      }
    });

    // 9. Mount Global Search Bar in Header
    const searchContainer = document.getElementById('header-search-container');
    if (searchContainer) {
      this.searchBar = new SearchBar(
        searchContainer,
        (res: SearchResult) => {
          if (res.category === 'FLIGHT') {
            const flight = res.flightData || {
              callsign: res.title.replace(/^✈️\s*/, '').split(' ')[0],
              lat: res.lat,
              lng: res.lng,
              heading: res.bearing || 0,
              alt: 10668,
              speed_knots: 450,
              model: 'AIRCRAFT',
            };
            this.globeScene.highlightFlight(flight);
            this.globeScene.onSelectFlight?.(flight);
            return;
          }
          if (res.category === 'CCTV') {
            this.globeScene.focusCoordinates(res.lat, res.lng, 15.5, 45, 0);
            if (res.cctvData && this.cctvExpandedModal) {
              this.cctvExpandedModal.open(res.cctvData);
            }
            if (this.cesiumCityViewer && this.cesiumCityViewer.getIsActive()) {
              this.cesiumCityViewer.flyToCoordinates(res.lng, res.lat, 16.5, 45, 0);
            }
            this.showInfoCard({
              badge: `CCTV // 60FPS LIVE SURVEILLANCE`,
              badgeClass: 'MONITOR',
              title: res.title,
              content: `${res.subtitle}<br/>Geodetic Lat/Lng: ${res.lat.toFixed(4)}°, ${res.lng.toFixed(4)}°`,
            });
            return;
          }
          this.globeScene.focusCoordinates(res.lat, res.lng, res.zoom, res.pitch, res.bearing);
          if (this.cesiumCityViewer && this.cesiumCityViewer.getIsActive()) {
            this.cesiumCityViewer.flyToCoordinates(res.lng, res.lat, res.zoom, res.pitch || 35, res.bearing || 0);
          }
          this.showInfoCard({
            badge: `${res.category} // TARGET LOCATED`,
            badgeClass: 'MONITOR',
            title: res.title,
            content: `${res.subtitle}<br/>Geodetic Lat/Lng: ${res.lat.toFixed(4)}°, ${res.lng.toFixed(4)}°`,
          });
        },
        () => this.globeScene.getAllFlights()
      );
    }

    // 10. Mount Doppler Radar Legend with 4D Animation Loop
    this.dopplerLegend = new DopplerRadarLegend({
      onToggleRadar: (en) => {
        this.globeScene.toggleDopplerRadar(en);
        const btn = document.getElementById('rail-btn-radar');
        btn?.classList.toggle('active', en);
      },
      onFrameChange: (path) => {
        this.globeScene.setDopplerRadarFrame(path);
      },
    });
    this.dopplerLegend.init(globeWrapper);

    // 11. Wire callbacks for Military Bases, Ocean Currents, Cyclones, Disasters & Faults
    this.globeScene.onSelectMilitaryBase = (base: any) => {
      this.showInfoCard({
        badge: `BASE // ${base.branch} [${base.country}]`,
        badgeClass: base.alliance === 'STRATEGIC_COMPETITOR' ? 'CRITICAL' : 'MONITOR',
        title: base.name,
        content: `
          <div style="margin-bottom:4px;"><b style="color:var(--accent-cyan);">${base.status}</b></div>
          <div><b>Runway:</b> ${base.runway}</div>
          <div style="margin-top:3px;"><b>Stationed:</b> ${base.stationed}</div>
          <div style="margin-top:4px;color:var(--text-muted);font-size:10.5px;">${base.significance}</div>
        `,
        actionLabel: 'FOCUS FACILITY',
        onAction: () => {
          const coords = base.coordinates || (base.geometry && base.geometry.coordinates);
          if (coords) {
            this.globeScene.focusCoordinates(coords[1], coords[0], 11, 45, 0);
          }
        },
      });
    };

    this.globeScene.onSelectOceanCurrent = (curr: any) => {
      this.showInfoCard({
        badge: `HYDRO // ${curr.type} CURRENT`,
        badgeClass: curr.type === 'WARM' ? 'ELEVATED' : 'MONITOR',
        title: curr.name,
        content: `
          <div><b>Basin:</b> ${curr.basin}</div>
          <div><b>Velocity:</b> <span style="color:var(--accent-emerald);font-weight:700;">${curr.speed}</span> | <b>Temp:</b> ${curr.temp}</div>
          <div style="margin-top:4px;color:var(--text-muted);font-size:10.5px;">${curr.impact}</div>
        `,
      });
    };

    this.globeScene.onSelectCyclone = (c: any) => {
      if (!c || !c.name) {
        this.showInfoCard({
          badge: 'NORMAL MONITORING // NO ACTIVE CYCLONES',
          badgeClass: 'MONITOR',
          title: '全球熱帶氣旋狀態：無活躍颱風 (NO ACTIVE STORMS)',
          content: `
            <div style="font-size:11px;margin-bottom:8px;">
              當前西北太平洋與各主要洋區無活躍編號颱風或颶風生成。<br/>
              NASA EONET、JTWC 與 NOAA 國家颶風中心維持 24/7 連續自動監視中。
            </div>
            <div style="color:var(--accent-emerald);">● 氣象衛星雲圖與風場預報模型運作正常</div>
          `,
        });
        return;
      }
      this.showInfoCard({
        badge: `${c.alertLevel || 'CRITICAL'} // TROPICAL CYCLONE`,
        badgeClass: 'CRITICAL',
        title: `TYPHOON ${c.name || 'CYCLONE'}`,
        content: `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;font-size:11px;margin-bottom:8px;">
            <div><strong>Classification:</strong> ${c.classification || 'Typhoon'}</div>
            <div><strong>Category:</strong> CAT ${c.category || 0}</div>
            <div><strong>Central Pressure:</strong> ${c.pressureHpa || 950} hPa</div>
            <div><strong>Sustained Wind:</strong> ${c.windKmh || 0} km/h (${c.windKnots || 0} kts)</div>
            <div><strong>Basin:</strong> ${c.basin || 'Western Pacific'}</div>
            <div><strong>Storm Radius:</strong> Gale 7-lvl (~${Math.round(c.radiusGaleKm || 220)}km)</div>
          </div>
          <div style="color:var(--accent-coral);">● 暴風半徑與未來預測路徑已即時投影於 3D 視界</div>
        `,
      });
    };

    this.globeScene.onSelectDisaster = (d: any) => {
      const icon = d.category === 'volcano' ? '🌋' : d.category === 'flood' ? '🌊' : d.category === 'wildfire' ? '🔥' : '⚠️';
      this.showInfoCard({
        badge: `${String(d.severity || 'HIGH').toUpperCase()} // NATURAL HAZARD`,
        badgeClass: d.severity === 'CRITICAL' ? 'CRITICAL' : 'ELEVATED',
        title: `${icon} ${d.title}`,
        content: `
          <div style="font-size:11px;margin-bottom:8px;">
            <div><strong>Event Type:</strong> ${d.type || d.category}</div>
            <div><strong>Source Intelligence:</strong> ${d.source || 'NASA EONET / GDACS'}</div>
            <div><strong>Detected Time:</strong> ${new Date(d.date).toLocaleString()}</div>
            <div style="margin-top:6px;color:rgba(255,255,255,0.85);">${d.description || ''}</div>
          </div>
        `,
        actionLabel: d.url ? '↗️ VIEW CRISIS BULLETIN' : undefined,
        onAction: d.url ? () => window.open(d.url, '_blank') : undefined,
      });
    };

    this.globeScene.onSelectFault = (f: any) => {
      this.showInfoCard({
        badge: 'GEODYNAMIC // TECTONIC BOUNDARY',
        badgeClass: 'MONITOR',
        title: `FAULT BOUNDARY: ${f.Name || 'TECTONIC PLATE'}`,
        content: `
          <div style="font-size:11px;margin-bottom:6px;">
            <div><strong>Plates Involved:</strong> ${f.PlateA || 'A'} ↔ ${f.PlateB || 'B'}</div>
            <div><strong>Boundary Mechanism:</strong> ${f.Type || 'Continental Margin / Subduction / Rift'}</div>
            <div><strong>Geological Source:</strong> ${f.Source || 'PB2002 Global Plate Model'}</div>
          </div>
          <div style="color:var(--accent-amber);">● 環太平洋火山地震帶與主要構造斷裂帶</div>
        `,
      });
    };

    // Update counts when satellites load
    setTimeout(() => {
      const counts = this.globeScene.getSatellitesCounts();
      this.spaceTrackingPanel.setCounts(counts);
    }, 1500);
  }

  private initMatrix(): void {
    const container = document.getElementById('matrix-container');
    if (!container) return;

    this.streamMatrix = new StreamMatrix(container);
    this.streamMatrix.onToggleFullscreen = () => {
      this.toggleMatrixFullscreen();
    };
  }

  private showInfoCard(opts: {
    badge: string;
    badgeClass: string;
    title: string;
    content: string;
    actionLabel?: string;
    onAction?: () => void;
  }): void {
    const container = document.getElementById('globe-info-container');
    if (!container) return;

    container.innerHTML = `
      <div class="globe-info-card">
        <button class="card-close-btn" id="info-card-close">&times;</button>
        <span class="info-badge ${opts.badgeClass}">${opts.badge}</span>
        <div class="info-title">${opts.title}</div>
        <div class="info-desc">${opts.content}</div>
        ${
          opts.actionLabel
            ? `<button class="matrix-btn" id="info-card-action" style="margin-top: 8px;">${opts.actionLabel}</button>`
            : ''
        }
      </div>
    `;

    document.getElementById('info-card-close')?.addEventListener('click', () => {
      container.innerHTML = '';
    });

    if (opts.actionLabel && opts.onAction) {
      document.getElementById('info-card-action')?.addEventListener('click', () => {
        opts.onAction?.();
        container.innerHTML = '';
      });
    }
  }

  private initClock(): void {
    const tpeClockEl = document.getElementById('tpe-clock');
    const zuluClockEl = document.getElementById('zulu-clock');

    const update = () => {
      const now = new Date();
      if (tpeClockEl) {
        const parts = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Taipei',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }).formatToParts(now);
        const y = parts.find((p) => p.type === 'year')?.value || '2026';
        const m = parts.find((p) => p.type === 'month')?.value || '09';
        const d = parts.find((p) => p.type === 'day')?.value || '09';
        const h = parts.find((p) => p.type === 'hour')?.value || '00';
        const min = parts.find((p) => p.type === 'minute')?.value || '00';
        const s = parts.find((p) => p.type === 'second')?.value || '00';
        tpeClockEl.textContent = `${y}-${m}-${d} ${h}:${min}:${s} TPE`;
      }
      if (zuluClockEl) {
        const zuluTime = now.toISOString().substring(11, 19) + ' UTC';
        zuluClockEl.textContent = `ZULU ${zuluTime}`;
      }
    };
    update();
    setInterval(update, 1000);
  }

  private initHeaderActions(): void {
    const rotateBtn = document.getElementById('btn-auto-rotate');
    if (rotateBtn) {
      rotateBtn.style.color = 'var(--text-dim)';
      rotateBtn.addEventListener('click', () => {
        this.autoRotate = !this.autoRotate;
        this.globeScene.setAutoRotate(this.autoRotate);
        if (this.cesiumCityViewer && this.cesiumCityViewer.getIsActive()) {
          this.cesiumCityViewer.setAutoRotate(this.autoRotate);
        }
        rotateBtn.style.color = this.autoRotate ? 'var(--accent-emerald)' : 'var(--text-dim)';
      });
    }

    const resetBtn = document.getElementById('btn-reset-view');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        if (this.cesiumCityViewer && this.cesiumCityViewer.getIsActive()) {
          this.cesiumCityViewer.exitCityMode();
          document.getElementById('rail-btn-3d-city')?.classList.remove('active');
        }
        this.globeScene.focusCoordinates(25.04, 121.5, 2.3, 30, 0);
      });
    }

    const aiSitrepBtn = document.getElementById('btn-ai-sitrep');
    if (aiSitrepBtn) {
      aiSitrepBtn.addEventListener('click', () => {
        this.aiSitrepModal.toggle();
      });
    }

    const fullscreenBtn = document.getElementById('btn-toggle-fullscreen');
    if (fullscreenBtn) {
      fullscreenBtn.addEventListener('click', () => {
        this.toggleGlobeFullscreen();
      });
    }

    const expandGlobeBtn = document.getElementById('btn-expand-globe');
    if (expandGlobeBtn) {
      expandGlobeBtn.addEventListener('click', () => {
        this.toggleGlobeFullscreen();
      });
    }

    const matrixFullscreenBtn = document.getElementById('btn-toggle-matrix-fullscreen');
    if (matrixFullscreenBtn) {
      matrixFullscreenBtn.addEventListener('click', () => {
        this.toggleMatrixFullscreen();
      });
    }

    const expandMatrixBtn = document.getElementById('btn-expand-matrix');
    if (expandMatrixBtn) {
      expandMatrixBtn.addEventListener('click', () => {
        this.toggleMatrixFullscreen();
      });
    }

    // Keyboard Shortcuts: 'F' toggles Globe Fullscreen, 'M' toggles Matrix Fullscreen, 'ESC' exits Fullscreen
    window.addEventListener('keydown', (e) => {
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea') return;

      if (e.key === 'f' || e.key === 'F') {
        if (!e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          this.toggleGlobeFullscreen();
        }
      } else if (e.key === 'm' || e.key === 'M') {
        if (!e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          this.toggleMatrixFullscreen();
        }
      } else if (e.key === 'Escape') {
        if (this.isGlobeFullscreen) {
          this.toggleGlobeFullscreen(false);
        }
        if (this.isMatrixFullscreen) {
          this.toggleMatrixFullscreen(false);
        }
      }
    });
  }

  public toggleGlobeFullscreen(force?: boolean): void {
    const workspace = document.querySelector('.terra-workspace');
    if (!workspace) return;

    this.isGlobeFullscreen = force !== undefined ? force : !this.isGlobeFullscreen;
    
    // Mutually exclusive fullscreen modes
    if (this.isGlobeFullscreen && this.isMatrixFullscreen) {
      this.toggleMatrixFullscreen(false);
    }

    workspace.classList.toggle('globe-fullscreen', this.isGlobeFullscreen);

    const btn = document.getElementById('btn-toggle-fullscreen');
    const label = document.getElementById('btn-fullscreen-text');
    const expandBtn = document.getElementById('btn-expand-globe');

    if (this.isGlobeFullscreen) {
      btn?.classList.add('active');
      if (btn) btn.style.color = 'var(--accent-cyan)';
      if (label) label.textContent = 'SPLIT VIEW';
      if (expandBtn) expandBtn.textContent = '🗗 SPLIT VIEW';
    } else {
      btn?.classList.remove('active');
      if (btn) btn.style.color = '';
      if (label) label.textContent = 'GLOBE 3D';
      if (expandBtn) expandBtn.textContent = '⛶ GLOBE FULLSCREEN';
    }

    // Trigger canvas resize for MapLibre, Three.js, and Cesium
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
      if (this.globeScene) {
        try {
          this.globeScene.getMap()?.resize();
        } catch {}
      }
    });
  }

  public toggleMatrixFullscreen(force?: boolean): void {
    const workspace = document.querySelector('.terra-workspace');
    if (!workspace) return;

    this.isMatrixFullscreen = force !== undefined ? force : !this.isMatrixFullscreen;

    // Mutually exclusive fullscreen modes
    if (this.isMatrixFullscreen && this.isGlobeFullscreen) {
      this.toggleGlobeFullscreen(false);
    }

    workspace.classList.toggle('matrix-fullscreen', this.isMatrixFullscreen);
    this.streamMatrix?.setFullscreenMode(this.isMatrixFullscreen);

    const headerBtn = document.getElementById('btn-toggle-matrix-fullscreen');
    const headerLabel = document.getElementById('btn-matrix-fullscreen-text');
    const expandBtn = document.getElementById('btn-expand-matrix');

    if (this.isMatrixFullscreen) {
      headerBtn?.classList.add('active');
      if (headerBtn) headerBtn.style.color = 'var(--accent-cyan)';
      if (headerLabel) headerLabel.textContent = 'SPLIT VIEW';
      if (expandBtn) expandBtn.textContent = '🗗 SPLIT VIEW';
    } else {
      headerBtn?.classList.remove('active');
      if (headerBtn) headerBtn.style.color = '';
      if (headerLabel) headerLabel.textContent = 'LIVE MATRIX';
      if (expandBtn) expandBtn.textContent = '⛶ LIVE FULLSCREEN';
    }

    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
    });
  }
}

// Bootstrap
function bootstrapTerraMatrix() {
  try {
    new TerraMatrixApp();
  } catch (err) {
    console.error('[TerraMatrix] Fatal bootstrap error:', err);
    const appEl = document.getElementById('app');
    if (appEl && (!appEl.hasChildNodes() || appEl.children.length === 0)) {
      appEl.innerHTML = `
        <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;background:#050507;color:#ef4444;font-family:monospace;text-align:center;padding:24px;box-sizing:border-box;">
          <div style="font-size:32px;margin-bottom:12px;">⚠️</div>
          <h2 style="font-size:18px;letter-spacing:0.1em;margin:0 0 8px 0;color:#f87171;">TERRA MATRIX // BOOTSTRAP ANOMALY</h2>
          <p style="color:#9ca3af;max-width:560px;font-size:13px;line-height:1.6;margin:0 0 20px 0;">${(err as Error)?.message || 'Uncaught error during tactical engine initialization.'}</p>
          <button onclick="location.reload()" style="background:rgba(16,185,129,0.15);border:1px solid #10b981;color:#10b981;padding:8px 18px;border-radius:4px;font-family:monospace;font-size:12px;font-weight:700;cursor:pointer;letter-spacing:0.05em;">RETRY REBOOT</button>
        </div>
      `;
    }
  }
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', bootstrapTerraMatrix);
} else {
  bootstrapTerraMatrix();
}

