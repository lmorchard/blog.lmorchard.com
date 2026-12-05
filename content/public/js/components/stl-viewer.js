const stylesheets = [
  "/js/components/stl-viewer.css",
];
stylesheets.forEach((href) => {
  if (!document.querySelector(`link[href="${href}"]`)) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    document.head.appendChild(link);
  }
});

let threeBundlePromise = null;
function getThreeBundle() {
  if (!threeBundlePromise) {
    const bundleUrl = new URL("../vendor/bundles/three-stl.js", import.meta.url).href;
    threeBundlePromise = import(bundleUrl);
  }
  return threeBundlePromise;
}

class STLViewer extends HTMLElement {
  constructor() {
    super();
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.controls = null;
    this.mesh = null;
    this.renderRequested = false;
    this.resizeObserver = null;
    this.intersectObserver = null;
    this.isVisible = false;
    this.initialCameraPosition = null;
    this.initialTarget = null;
    this.modelDims = null;

    // Section cut and pogo animation state
    this.clipPlane = null;
    this.cutPercent = 100;
    this.isPogoing = false;
    this.pogoAnimId = null;
    this.pogoStartTime = null;
    this.wasPogoingBeforeHidden = false;
    this.autoPogo = true;
    this.enableSlice = true;
  }

  async connectedCallback() {
    const src = this.getAttribute("src");
    if (!src) {
      console.warn("stl-viewer: src attribute is required");
      return;
    }

    const title = this.getAttribute("title") || this.getAttribute("caption") || "3D Model";
    const height = this.getAttribute("height") || "380px";
    const colorHex = this.getAttribute("color") || "#2ec4b6"; // default teal accent
    this.enableSlice = this.getAttribute("slice") !== "false";
    this.autoPogo = this.getAttribute("pogo") !== "false" && this.enableSlice;

    this.innerHTML = `
      <div class="stl-stage ${this.enableSlice ? "has-slice" : ""}" style="height: ${height};">
        <div class="stl-toolbar">
          <div class="stl-info">
            <span class="stl-title">${title}</span>
            <span class="stl-dims">loading geometry…</span>
          </div>
        </div>
        <div class="stl-loading">
          <div class="stl-spinner"></div>
          <span>Loading 3D model…</span>
        </div>
        <div class="stl-controls" role="group" aria-label="Views">
          <button class="stl-btn active" data-view="iso" title="Isometric View">Iso</button>
          <button class="stl-btn" data-view="top" title="Top View">Top</button>
          <button class="stl-btn" data-view="front" title="Front View">Front</button>
          <button class="stl-btn" data-view="reset" title="Reset Camera">Reset</button>
          <a class="stl-btn stl-download-btn" href="${src}" download title="Download STL" aria-label="Download STL">
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
              <polyline points="7 10 12 15 17 10"/>
              <line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
          </a>
        </div>
        ${this.enableSlice ? `
        <div class="stl-slice-controls" role="group" aria-label="Z-slice control">
          <button class="stl-pogo-btn" title="Toggle Z-slice animation" aria-label="Toggle Z-slice animation">
            <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true">
              <polygon points="6,4 20,12 6,20"/>
            </svg>
          </button>
          <label class="stl-slice-label">Slice Z</label>
          <input type="range" class="stl-slice-slider" min="0" max="100" value="100" step="0.5" title="Z-slice height" aria-label="Z-slice height">
          <span class="stl-slice-val">100%</span>
        </div>
        ` : `<div></div>`}
      </div>
    `;

    this.stageEl = this.querySelector(".stl-stage");
    this.loadingEl = this.querySelector(".stl-loading");
    this.dimsEl = this.querySelector(".stl-dims");
    this.pogoBtn = this.querySelector(".stl-pogo-btn");
    this.sliceSlider = this.querySelector(".stl-slice-slider");
    this.sliceVal = this.querySelector(".stl-slice-val");

    // Hook up view buttons
    this.querySelectorAll(".stl-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.querySelectorAll(".stl-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const view = btn.dataset.view;
        this.setView(view);
      });
    });

    // Hook up slice and pogo controls
    if (this.pogoBtn) {
      this.pogoBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (this.isPogoing) {
          this.stopPogo();
        } else {
          this.startPogo();
        }
      });
    }

    if (this.sliceSlider) {
      this.sliceSlider.addEventListener("input", (e) => {
        e.stopPropagation();
        this.stopPogo();
        this.setCutPercent(parseFloat(this.sliceSlider.value));
        this.requestRender();
      });
      // Prevent orbit controls from rotating when dragging slider
      this.sliceSlider.addEventListener("pointerdown", (e) => e.stopPropagation());
      this.sliceSlider.addEventListener("mousedown", (e) => e.stopPropagation());
      this.sliceSlider.addEventListener("touchstart", (e) => e.stopPropagation());
    }

    // Lazy observe intersection before booting WebGL
    this.intersectObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const wasVisible = this.isVisible;
        this.isVisible = entry.isIntersecting;
        if (this.isVisible) {
          if (!this.renderer) {
            this.init3D(src, colorHex);
          } else {
            if (this.wasPogoingBeforeHidden || this.autoPogo) {
              this.startPogo();
            } else {
              this.requestRender();
            }
          }
        } else if (wasVisible && !this.isVisible) {
          if (this.isPogoing) {
            this.wasPogoingBeforeHidden = true;
            this.stopPogo();
          }
        }
      }
    }, { rootMargin: "300px 0px", threshold: 0 });

    this.intersectObserver.observe(this);

    document.addEventListener("visibilitychange", this.handleVisibilityChange);
  }

  handleVisibilityChange = () => {
    if (document.hidden) {
      if (this.isPogoing) {
        this.wasPogoingBeforeHidden = true;
        this.stopPogo();
      }
      this.renderRequested = false;
    } else if (this.isVisible) {
      if (this.wasPogoingBeforeHidden || this.autoPogo) {
        this.wasPogoingBeforeHidden = false;
        this.startPogo();
      } else {
        this.requestRender();
      }
    }
  };

  async init3D(src, colorHex) {
    try {
      const { THREE, STLLoader, OrbitControls } = await getThreeBundle();
      this.THREE = THREE;

      const width = this.stageEl.clientWidth || 600;
      const height = this.stageEl.clientHeight || 380;

      // Scene
      this.scene = new THREE.Scene();

      // Camera
      this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 1000);

      // Renderer (with proper DPR, depth, alpha, and local clipping for section cuts)
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(width, height);
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.1;
      this.renderer.localClippingEnabled = true;
      this.stageEl.appendChild(this.renderer.domElement);

      // Clipping plane: normal points downwards (-Z) so points with z <= cutVal are kept
      this.clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 100000);

      // Controls
      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.08;
      this.controls.screenSpacePanning = true;

      // On-demand render: only render when controls move (when not pogoing)
      this.controls.addEventListener("change", () => {
        if (!this.isPogoing) this.requestRender();
      });

      // Lighting
      const ambientLight = new THREE.AmbientLight(0xffffff, 0.9);
      this.scene.add(ambientLight);

      const dirLight1 = new THREE.DirectionalLight(0xffffff, 1.2);
      dirLight1.position.set(100, 150, 100);
      this.scene.add(dirLight1);

      const dirLight2 = new THREE.DirectionalLight(0x88aacc, 0.6);
      dirLight2.position.set(-100, -50, -100);
      this.scene.add(dirLight2);

      // Load STL
      const loader = new STLLoader();
      loader.load(
        src,
        (geometry) => {
          geometry.computeVertexNormals();

          // Compute dimensions
          geometry.computeBoundingBox();
          const bbox = geometry.boundingBox;
          const size = new THREE.Vector3();
          bbox.getSize(size);
          this.modelDims = size;
          if (this.dimsEl) {
            this.dimsEl.textContent = `${size.x.toFixed(1)} × ${size.y.toFixed(1)} × ${size.z.toFixed(1)} mm`;
          }

          // Center geometry
          geometry.center();

          // Material with clipping plane support and DoubleSide so sliced internal walls render
          const material = new THREE.MeshStandardMaterial({
            color: new THREE.Color(colorHex),
            roughness: 0.35,
            metalness: 0.1,
            clippingPlanes: [this.clipPlane],
            clipShadows: true,
            side: THREE.DoubleSide,
          });

          this.mesh = new THREE.Mesh(geometry, material);
          this.mesh.castShadow = true;
          this.mesh.receiveShadow = true;
          this.scene.add(this.mesh);

          // Add a subtle ground grid
          const maxDim = Math.max(size.x, size.y, size.z);
          const grid = new THREE.GridHelper(maxDim * 1.8, 18, 0x444444, 0x222222);
          grid.position.y = -size.z / 2 - 0.2;
          this.scene.add(grid);

          // Fit camera
          this.fitCamera(maxDim);

          // Initialize cut to 100% (closed)
          this.setCutPercent(100);

          // Hide loading
          if (this.loadingEl) {
            this.loadingEl.classList.add("hidden");
          }

          // Start pogo animation if enabled
          if (this.autoPogo && this.isVisible) {
            this.startPogo();
          } else {
            this.requestRender();
          }
        },
        undefined,
        (err) => {
          console.error("stl-viewer load error:", err);
          if (this.loadingEl) {
            this.loadingEl.innerHTML = `<span>Failed to load STL model</span>`;
          }
        }
      );

      // Responsive resize observer
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.renderer || !this.camera) return;
        const w = this.stageEl.clientWidth;
        const h = this.stageEl.clientHeight;
        if (w === 0 || h === 0) return;
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h);
        if (!this.isPogoing) this.requestRender();
      });
      this.resizeObserver.observe(this.stageEl);

    } catch (e) {
      console.error("Failed to initialize 3D viewer:", e);
      if (this.loadingEl) {
        this.loadingEl.innerHTML = `<span>Error initializing 3D viewer</span>`;
      }
    }
  }

  setCutPercent(pct) {
    this.cutPercent = pct;
    if (!this.clipPlane || !this.modelDims) return;

    if (pct >= 99.8) {
      this.clipPlane.set(new this.THREE.Vector3(0, 0, -1), 100000);
    } else {
      const minZ = -this.modelDims.z / 2;
      const maxZ = this.modelDims.z / 2;
      const t = Math.max(0, Math.min(1, pct / 100));
      const val = minZ + t * (maxZ - minZ) + (t === 0 ? 0.02 : 0);
      this.clipPlane.set(new this.THREE.Vector3(0, 0, -1), val);
    }

    if (this.sliceSlider && Math.abs(parseFloat(this.sliceSlider.value) - pct) > 0.5) {
      this.sliceSlider.value = pct;
    }
    if (this.sliceVal) {
      if (this.modelDims && this.modelDims.z) {
        const heightMm = (pct / 100 * this.modelDims.z).toFixed(1);
        this.sliceVal.textContent = `${heightMm}mm (${Math.round(pct)}%)`;
      } else {
        this.sliceVal.textContent = `${Math.round(pct)}%`;
      }
    }
  }

  startPogo() {
    if (!this.clipPlane || !this.modelDims) {
      this.autoPogo = true;
      return;
    }
    this.isPogoing = true;
    if (this.pogoBtn) {
      this.pogoBtn.classList.add("active");
      this.pogoBtn.title = "Pause Z-slice animation";
      this.pogoBtn.innerHTML = `
        <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true">
          <rect x="5" y="4" width="4" height="16" rx="1"/>
          <rect x="15" y="4" width="4" height="16" rx="1"/>
        </svg>
      `;
    }
    this.pogoStartTime = performance.now();
    this.tickPogo();
  }

  stopPogo() {
    this.isPogoing = false;
    if (this.pogoAnimId) {
      cancelAnimationFrame(this.pogoAnimId);
      this.pogoAnimId = null;
    }
    if (this.pogoBtn) {
      this.pogoBtn.classList.remove("active");
      this.pogoBtn.title = "Play Z-slice animation";
      this.pogoBtn.innerHTML = `
        <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true">
          <polygon points="6,4 20,12 6,20"/>
        </svg>
      `;
    }
    this.requestRender();
  }

  tickPogo = () => {
    if (!this.isPogoing || !this.isVisible) return;

    const now = performance.now();
    const cycleDuration = 7500; // 7.5 seconds per complete loop
    const minCut = 0; // cut down to 0% (build plate)
    const elapsed = (now - this.pogoStartTime) % cycleDuration;
    const p = elapsed / cycleDuration; // 0.0 to 1.0

    let pct = 100;
    if (p < 0.4) {
      // 0% - 40%: slice downwards from 100% down to minCut (3.0s)
      const prog = p / 0.4;
      const ease = (1 - Math.cos(prog * Math.PI)) / 2;
      pct = 100 - ease * (100 - minCut);
    } else if (p < 0.5) {
      // 40% - 50%: pause at minimum to inspect internal cavities (0.75s)
      pct = minCut;
    } else if (p < 0.9) {
      // 50% - 90%: rise back up from minCut to 100% (3.0s)
      const prog = (p - 0.5) / 0.4;
      const ease = (1 - Math.cos(prog * Math.PI)) / 2;
      pct = minCut + ease * (100 - minCut);
    } else {
      // 90% - 100%: pause at 100% full solid (0.75s)
      pct = 100;
    }

    this.setCutPercent(pct);

    if (this.controls) this.controls.update();
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }

    this.pogoAnimId = requestAnimationFrame(this.tickPogo);
  };

  fitCamera(maxDim) {
    const dist = maxDim * 2.0;
    this.camera.position.set(dist * 0.8, dist * 0.9, dist * 1.2);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
    this.initialCameraPosition = this.camera.position.clone();
    this.initialTarget = this.controls.target.clone();
    this.maxDim = maxDim;
  }

  setView(view) {
    if (!this.camera || !this.controls || !this.maxDim) return;
    const dist = this.maxDim * 2.1;
    this.controls.target.set(0, 0, 0);

    if (view === "top") {
      this.camera.position.set(0, dist * 1.4, 0.001);
    } else if (view === "front") {
      this.camera.position.set(0, 0, dist * 1.4);
    } else if (view === "iso" || view === "reset") {
      this.camera.position.set(dist * 0.8, dist * 0.9, dist * 1.2);
    }

    this.controls.update();
    if (!this.isPogoing) this.requestRender();
  }

  requestRender() {
    if (this.renderRequested || !this.renderer || !this.scene || !this.camera) return;
    this.renderRequested = true;
    requestAnimationFrame(() => {
      this.renderRequested = false;
      if (this.controls) this.controls.update();
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    });
  }

  disconnectedCallback() {
    this.stopPogo();
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    if (this.intersectObserver) this.intersectObserver.disconnect();
    if (this.resizeObserver) this.resizeObserver.disconnect();

    if (this.controls) {
      this.controls.dispose();
      this.controls = null;
    }
    if (this.mesh) {
      if (this.mesh.geometry) this.mesh.geometry.dispose();
      if (this.mesh.material) this.mesh.material.dispose();
      this.mesh = null;
    }
    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.domElement && this.renderer.domElement.parentNode) {
        this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
      }
      this.renderer = null;
    }
  }
}

customElements.define("stl-viewer", STLViewer);
