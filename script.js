        pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';

        const wrapper = document.getElementById('wrapper');
        const container = document.getElementById('container');
        const a4Page = document.getElementById('a4Page');
        const canvas = document.getElementById('mapCanvas');
        const ctx = canvas.getContext('2d');
        const itemContainer = document.getElementById('canvasContainer');
        const thumbCanvas = document.getElementById('thumbCanvas');
        const thumbCtx = thumbCanvas.getContext('2d');

        let zoomScale = 1;
        let panX = 0;
        let panY = 0;
        let isPanning = false;
        let startX = 0;
        let startY = 0;
        let offSubMode = 'items';
        let rotateTabActive = false;
        let currentDeviceMode = 'pc';

        let pageTargetWidth = 794;
        let pageTargetHeight = 1123;

        let isMovingDrawingBlock = false;
        let blockOffsetX = 0;
        let blockOffsetY = 0;
        let globalDrawingTranslateX = 0;
        let globalDrawingTranslateY = 0;

        let drawModeOn = false;
        let drawingLockOn = false; // Lock: only select / group / move / resize / delete
        let eraseModeOn = false;
        let isErasing = false;
        let eraserRadius = 20;
        let eraserPointerModel = null;
        let eraseStrokeSnapshot = null;
        let eraseSnapshotStack = [];
        let eraseRedoStack = [];
        let lastActionType = null;
        let lastUndoWasErase = false;

        let isDrawing = false;
        let paths = [];
        let currentPath = [];
        let bgImage = null;
        let activePathIndex = null;
        let multiPointPolyActive = false;

        let activeTextBox = null;
        let selectedDraggableItem = null;

        // Path selection, grouping & move (road / railway as single unit)
        let selectedPathIndices = [];
        // Native in-app clipboard: keeps map objects editable and preserves their original data/styles.
        let locationMapInternalClipboard = null;
        // Google Slides-style selection resize
        let isResizingSelection = false;
        let resizeHandleId = null; // nw,n,ne,e,se,s,sw,w
        let resizeStartBounds = null;
        let resizePathSnapshot = null;
        const RESIZE_HANDLE_SIZE = 8;
        // Path selection rotate (Google Slides-style)
        let isRotatingSelection = false;
        let rotateStartAngle = 0;
        let rotateCenter = null;
        let rotatePathSnapshot = null;
        const ROTATE_HANDLE_OFFSET = 28;
        // Handles / hit areas keep a comfortable SCREEN size at any zoom (Fit view shrinks the page to ~60 %),
        // bigger on touch devices. Values are returned in model (canvas) pixels.
        function selScreenK() {
            try { const r = canvas.getBoundingClientRect(); const k = r.width / (canvas.width || 1); if (isFinite(k) && k > 0.05) return k; } catch (e) {}
            return 1;
        }
        function isTouchUI() { return currentDeviceMode === 'mobile' || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches); }
        function handleSizeModel() { return Math.max(RESIZE_HANDLE_SIZE, (isTouchUI() ? 20 : 12) / selScreenK()); }
        function rotateOffsetModel() { return Math.max(ROTATE_HANDLE_OFFSET, (isTouchUI() ? 44 : 34) / selScreenK()); }
        function pathTolModel() { return Math.max(pathHitTolerance, (isTouchUI() ? 22 : 12) / selScreenK()); }
        let nextGroupId = 1;
        let isMovingSelectedPaths = false;
        let pathMoveStartModel = null;
        let pathMoveSnapshot = null;
        let pathHitTolerance = 14;
        // File System Access — persistent "Location Map" folder handle
        let locationMapDirHandle = null;
        const LSM_DIR_IDB_KEY = 'locationMapDirHandle';

        // 12px magnetic snap + node (vertex) editing
        // MAGNETIC_SNAP_PX is in SCREEN pixels (zoom-aware) — zoom in to place lines very close without snapping.
        const MAGNETIC_SNAP_PX = 12;
        let snapIndicator = null;        // {x, y} model coords of the vertex the pointer will snap to (green ring)
        let snapIndicatorKey = '';
        let nodeEditMode = false;
        let activeNode = null;
        let isDraggingNode = false;
        let nodeDragSnapshot = null;

        // Google Slides-style text tool (click-drag to size)
        let textToolActive = false;
        let isDraggingTextBox = false;
        let textDragStart = null;
        let textDragPreviewEl = null;

        // Marquee multi-select
        let isMarqueeSelecting = false;
        let marqueeStart = null;

        // Toast Helper (replaces native alert)
        let toastTimer = null;
        function showToast(msg) {
            const box = document.getElementById('toastBox');
            box.textContent = msg;
            box.style.display = 'block';
            clearTimeout(toastTimer);
            toastTimer = setTimeout(() => { box.style.display = 'none'; }, 3200);
        }

        function openModal(id) {
            document.getElementById(id).classList.add('open');
        }
        function closeModal(id) {
            document.getElementById(id).classList.remove('open');
        }

        // ================= OFFICIAL KERALA LOCATION SKETCH FORM GENERATOR =================
        function createOfficialTemplateDataURL() {
            // Fallback form matching official "ലൊക്കേഷൻ മാപ്പ്" PDF (no watermark text)
            const W = 794, H = 1123;
            const tCanvas = document.createElement('canvas');
            tCanvas.width = W;
            tCanvas.height = H;
            const tCtx = tCanvas.getContext('2d');

            tCtx.fillStyle = '#ffffff';
            tCtx.fillRect(0, 0, W, H);

            tCtx.strokeStyle = '#111111';
            tCtx.lineWidth = 2;
            tCtx.strokeRect(36, 36, W - 72, H - 72);

            // Title underlined
            tCtx.fillStyle = '#111';
            tCtx.font = 'bold 20px "Noto Sans Malayalam", Arial, sans-serif';
            tCtx.textAlign = 'center';
            tCtx.fillText('ലൊക്കേഷൻ മാപ്പ്', W / 2, 62);
            const tw = tCtx.measureText('ലൊക്കേഷൻ മാപ്പ്').width;
            tCtx.beginPath();
            tCtx.moveTo(W / 2 - tw / 2, 66);
            tCtx.lineTo(W / 2 + tw / 2, 66);
            tCtx.stroke();

            tCtx.font = '13px "Noto Sans Malayalam", Arial, sans-serif';
            tCtx.textAlign = 'left';
            tCtx.fillText('ജില്ല :', 52, 95);
            tCtx.fillText('താലൂക്ക് :', 52, 118);
            tCtx.fillText('വില്ലേജ് :', 52, 141);
            tCtx.fillText('കൈവശം:', 52, 164);
            tCtx.fillText('Doc No & SRO .', 52, 187);

            tCtx.fillText('തണ്ടപ്പേർ :', 420, 95);
            tCtx.fillText('റി. സ. :', 420, 118);
            tCtx.fillText('വിസ്തീർണ്ണം :', 420, 141);

            // Map box (നാലതിരുകൾ inside bottom)
            const mapTop = 205, mapBot = 880;
            tCtx.strokeRect(52, mapTop, W - 104, mapBot - mapTop);

            tCtx.font = 'bold 13px "Noto Sans Malayalam", Arial, sans-serif';
            let fy = mapBot - 110;
            tCtx.fillText('നാലതിരുകൾ', 68, fy);
            tCtx.font = '12px "Noto Sans Malayalam", Arial, sans-serif';
            fy += 22;
            ['കിഴക്ക് :', 'വടക്ക് :', 'പടിഞ്ഞാറ് :', 'തെക്ക് :'].forEach(lab => {
                tCtx.fillText(lab + ' ....................................................', 68, fy);
                fy += 20;
            });

            tCtx.font = '12px "Noto Sans Malayalam", Arial, sans-serif';
            tCtx.fillText('സർട്ടിഫിക്കറ്റ് നൽകുന്ന തീയതി : ........................', 52, mapBot + 28);
            tCtx.fillText('സർട്ടിഫിക്കറ്റ് നൽകുന്ന ഉദ്യോഗസ്ഥന്റെ സ്ഥാനപ്പേര് : ........................', 52, mapBot + 52);
            tCtx.fillText('സർട്ടിഫിക്കറ്റ് എന്താവശ്യത്തിനാണോ ആവശ്യപ്പെട്ടിട്ടുള്ളത്, ആ ആവശ്യത്തിന് മാത്രം', 52, mapBot + 80);
            tCtx.fillText('അനുവദിച്ചിട്ടുള്ളതാണ്.', 52, mapBot + 98);

            tCtx.textAlign = 'right';
            tCtx.fillText('വില്ലേജ് ഓഫീസറുടെ ഒപ്പ്', W - 52, H - 55);

            return tCanvas.toDataURL('image/png');
        }

        function applyKeralaRevenueTemplate() {
            bgImage = new Image();
            bgImage.onload = function() {
                const wm = document.getElementById('bgWatermark');
                if (wm) wm.style.display = 'none';
                redrawAll();
                showToast('ലൊക്കേഷൻ മാപ്പ് template loaded');
            };
            bgImage.onerror = function() {
                bgImage = new Image();
                bgImage.onload = function() {
                    const wm = document.getElementById('bgWatermark');
                    if (wm) wm.style.display = 'none';
                    redrawAll();
                };
                bgImage.src = createOfficialTemplateDataURL();
            };
            bgImage.src = 'template_form.png';
        }

        function loadKeralaRevenueTemplate() {
            // On first app load, hasUserWork is false → no confirm
            if (!hasUserWork()) {
                applyKeralaRevenueTemplate();
                return;
            }
            confirmBeforeReplaceWork('Load official template', function() {
                applyKeralaRevenueTemplate();
            });
        }

        // ================= DROPDOWN MENUS LOGIC =================
        function closeAllDropdowns() {
            document.querySelectorAll('.g-dropdown').forEach(d => d.classList.remove('open'));
            document.querySelectorAll('.g-menu-item').forEach(m => m.classList.remove('active'));
        }

        function openMenuDropdown(e, menuId) {
            e.stopPropagation();
            const menu = document.getElementById(menuId);
            const wasOpen = menu.classList.contains('open');
            closeAllDropdowns();
            if (!wasOpen) {
                openMenuById(menuId, e.currentTarget);
            }
        }

        function openMenuById(menuId, anchorEl) {
            const menu = document.getElementById(menuId);
            if (!menu || !anchorEl) return;
            const rect = anchorEl.getBoundingClientRect();
            menu.classList.add('open');
            let left = rect.left;
            let top = rect.bottom + 4;
            const mWidth = menu.offsetWidth || 280;
            if (left + mWidth > window.innerWidth - 12) {
                left = Math.max(10, window.innerWidth - mWidth - 12);
            }
            menu.style.left = left + 'px';
            menu.style.top = top + 'px';
        }

        window.addEventListener('click', (e) => {
            if (!e.target.closest('.g-dropdown')) {
                closeAllDropdowns();
            }
        });

        // ================= LINE & DOUBLE-LINE ROAD STYLES =================
        const roadStylesBase = {
            nh:              { outerWidth: 20,  outerColor: '#000000', innerWidth: 16.5, innerColor: '#ffffff', isBox: false, isRoad: true },
            sh:              { outerWidth: 15,  outerColor: '#000000', innerWidth: 11.7, innerColor: '#ffffff', isBox: false, isRoad: true },
            pwd:             { outerWidth: 12,  outerColor: '#000000', innerWidth: 8.7,  innerColor: '#ffffff', isBox: false, isRoad: true },
            panchayat:       { outerWidth: 10,  outerColor: '#000000', innerWidth: 6.7,  innerColor: '#ffffff', isBox: false, isRoad: true },
            mud:             { outerWidth: 8,   outerColor: '#000000', innerWidth: 5.4,  innerColor: '#ffffff', dash: [8, 5], isBox: false, isRoad: true },
            path:            { outerWidth: 1.8, outerColor: '#000000', innerWidth: 0,    innerColor: 'transparent', dash: [2, 4], isBox: false, isRoad: true },
            stream:          { outerWidth: 5,   outerColor: '#1769aa', innerWidth: 2.4,  innerColor: '#b8d8ef', isBox: false },
            plotLine:        { outerWidth: 2.2, outerColor: '#d93025', innerWidth: 0,    innerColor: 'transparent', isBox: false },
            railway:         { outerWidth: 1.4, outerColor: '#202020', innerWidth: 0,    innerColor: 'transparent', isBox: false, isRailway: true },
            electricLine:    { outerWidth: 1.6, outerColor: '#333333', innerWidth: 0,    innerColor: 'transparent', dash: [5, 5], isBox: false, isElectric: true },
            squarePlot:      { outerWidth: 2,   outerColor: '#d93025', innerWidth: 0,    innerColor: 'transparent', isBox: true },
            pointerArrow:    { outerWidth: 2,   outerColor: '#000000', innerWidth: 0,    innerColor: 'transparent', isBox: false, isArrow: true },
            basicLine:       { outerWidth: 2,   outerColor: '#000000', innerWidth: 0,    innerColor: 'transparent', isBox: false },
            elbowConnector:  { outerWidth: 2,   outerColor: '#000000', innerWidth: 0,    innerColor: 'transparent', isBox: false, isElbow: true },
            curvedConnector: { outerWidth: 2,   outerColor: '#000000', innerWidth: 0,    innerColor: 'transparent', isBox: false, isCurvedConn: true },
            curveLine:       { outerWidth: 2,   outerColor: '#000000', innerWidth: 0,    innerColor: 'transparent', isBox: false, isSmoothCurve: true, isMultiVertex: true },
            polylineTool:    { outerWidth: 2,   outerColor: '#000000', innerWidth: 0,    innerColor: 'transparent', isBox: false, isMultiVertex: true },
            polygonTool:     { outerWidth: 2,   outerColor: '#000000', innerWidth: 0,    innerColor: 'transparent', isBox: false, isMultiVertex: true, isPolygon: true },
            scribbleTool:    { outerWidth: 2,   outerColor: '#000000', innerWidth: 0,    innerColor: 'transparent', isBox: false, isFreehand: true }
        };

        // ================= CUSTOM ROAD (any width — black edge lines always stay 1.75 px) =================
        // Roads are stored as type "custom_<width>" (e.g. custom_30), so every drawn road keeps its own width,
        // old saved maps still open, and changing the width later never alters roads already drawn.
        const CUSTOM_ROAD_EDGE_PX = 1.75;
        const CUSTOM_ROAD_MIN = 6;
        const CUSTOM_ROAD_MAX = 150;
        const CUSTOM_ROAD_STORE_KEY = 'lsm_custom_road_width';

        function clampCustomRoadWidth(w) {
            w = parseFloat(w);
            if (!isFinite(w)) w = 30;
            return Math.min(CUSTOM_ROAD_MAX, Math.max(CUSTOM_ROAD_MIN, Math.round(w * 10) / 10));
        }

        function makeCustomRoadStyle(w) {
            w = clampCustomRoadWidth(w);
            return {
                outerWidth: w,
                outerColor: '#000000',
                innerWidth: Math.round((w - 2 * CUSTOM_ROAD_EDGE_PX) * 100) / 100,   // white fill → leaves 1.75 px black on each side
                innerColor: '#ffffff',
                isBox: false,
                isRoad: true,
                isCustomRoad: true
            };
        }

        const roadStyles = new Proxy(roadStylesBase, {
            get: function(target, key) {
                if (typeof key === 'string' && !(key in target)) {
                    const m = /^custom_(\d+(?:\.\d+)?)$/.exec(key);
                    if (m) target[key] = makeCustomRoadStyle(m[1]);
                }
                return target[key];
            }
        });

        function ensureRoadTypeOption(key, label) {
            const sel = document.getElementById('roadType');
            if (!sel) return;
            for (let i = 0; i < sel.options.length; i++) if (sel.options[i].value === key) return;
            const opt = document.createElement('option');
            opt.value = key;
            opt.textContent = label || key;
            sel.appendChild(opt);
        }

        function updateCustomRoadInfo() {
            const el = document.getElementById('customRoadWidth');
            const info = document.getElementById('customRoadInfo');
            if (!el || !info) return;
            const raw = parseFloat(el.value);
            const w = clampCustomRoadWidth(raw);
            const st = makeCustomRoadStyle(w);
            const note = (isFinite(raw) && (raw < CUSTOM_ROAD_MIN || raw > CUSTOM_ROAD_MAX))
                ? ' (limit ' + CUSTOM_ROAD_MIN + '–' + CUSTOM_ROAD_MAX + ')' : '';
            info.textContent = 'Total ' + w + ' · white ' + st.innerWidth + ' · edge ' + CUSTOM_ROAD_EDGE_PX + ' px/side' + note;
        }

        function selectCustomRoad() {
            const el = document.getElementById('customRoadWidth');
            const w = clampCustomRoadWidth(el ? el.value : 30);
            if (el) el.value = w;
            updateCustomRoadInfo();
            try { localStorage.setItem(CUSTOM_ROAD_STORE_KEY, String(w)); } catch (e) {}
            const key = 'custom_' + w;
            ensureRoadTypeOption(key, 'Custom ' + w);
            selectDrawingLine(key, '🛣️ Custom Road ' + w + 'px');
        }

        function initCustomRoadUI() {
            const el = document.getElementById('customRoadWidth');
            if (!el) return;
            let saved = null;
            try { saved = localStorage.getItem(CUSTOM_ROAD_STORE_KEY); } catch (e) {}
            if (saved) el.value = clampCustomRoadWidth(saved);
            updateCustomRoadInfo();
        }
        window.selectCustomRoad = selectCustomRoad;
        window.updateCustomRoadInfo = updateCustomRoadInfo;

        function selectDrawingLine(typeKey, labelText) {
            if (drawingLockOn) {
                showToast('Drawing locked — unlock to draw new lines');
                closeAllDropdowns();
                return;
            }
            finishActiveMultiVertexPath();
            clearPathSelection();
            deactivateTextTool();
            document.getElementById('roadType').value = typeKey;
            document.getElementById('activeLineLabel').textContent = labelText;

            document.querySelectorAll('#lineToolsMenu .g-dd-item').forEach(item => {
                item.classList.toggle('selected', item.dataset.line === (String(typeKey).indexOf('custom_') === 0 ? 'custom' : typeKey));
            });

            if (eraseModeOn) toggleEraserMode();
            drawModeOn = true;
            updateToolButtonsUI();
            closeAllDropdowns();

            updatePolyHintBanner();
        }

        function toggleDrawingLock() {
            drawingLockOn = !drawingLockOn;
            if (drawingLockOn) {
                finishActiveMultiVertexPath();
                deactivateTextTool();
                drawModeOn = false;
                if (eraseModeOn) toggleEraserMode();
                nodeEditMode = false;
                isDraggingNode = false;
                activeNode = null;
                offSubMode = 'items';
                document.getElementById('polyHintBanner').style.display = 'none';
                showToast('🔒 Drawing locked — Select / Group / Move / Resize / Delete only');
            } else {
                showToast('🔓 Drawing unlocked — you can draw again');
            }
            updateToolButtonsUI();
            redrawAll();
        }

        function activateSelectTool() {
            finishActiveMultiVertexPath();
            deactivateTextTool();
            drawModeOn = false;
            if (eraseModeOn) toggleEraserMode();
            offSubMode = 'items';
            updateToolButtonsUI();
            document.getElementById('polyHintBanner').style.display = 'none';
        }

        function activatePanTool() {
            finishActiveMultiVertexPath();
            clearPathSelection();
            deactivateTextTool();
            drawModeOn = false;
            if (eraseModeOn) toggleEraserMode();
            offSubMode = 'page';
            updateToolButtonsUI();
            document.getElementById('polyHintBanner').style.display = 'none';
        }

        function updateToolButtonsUI() {
            const selectBtn = document.getElementById('selectToolBtn');
            const panBtn = document.getElementById('panToolBtn');
            const lineBtn = document.getElementById('lineDropdownBtn');
            const eraserBtn = document.getElementById('eraserToggleBtn');
            const textBtn = document.getElementById('textToolBtn');
            const lockBtn = document.getElementById('drawingLockBtn');

            selectBtn.classList.toggle('active', !drawModeOn && !eraseModeOn && !textToolActive && offSubMode === 'items');
            panBtn.classList.toggle('active', !drawModeOn && !eraseModeOn && !textToolActive && offSubMode === 'page');
            lineBtn.classList.toggle('active', drawModeOn && !drawingLockOn);
            eraserBtn.classList.toggle('active', eraseModeOn && !drawingLockOn);
            if (textBtn) textBtn.classList.toggle('active', textToolActive && !drawingLockOn);
            if (lockBtn) {
                lockBtn.classList.toggle('active', drawingLockOn);
                lockBtn.innerHTML = drawingLockOn ? '🔒 Locked' : '🔓 Lock';
                lockBtn.title = drawingLockOn
                    ? 'Unlock — allow drawing again'
                    : 'Lock drawings — only Select, Group, Move, Resize, Delete';
            }

            if (drawingLockOn) {
                canvas.style.cursor = 'default';
            } else if (drawModeOn || eraseModeOn || textToolActive) {
                canvas.style.cursor = 'crosshair';
            } else if (offSubMode === 'page') {
                canvas.style.cursor = 'grab';
            } else {
                canvas.style.cursor = 'default';
            }
            // Mobile select mode: class for CSS hit-area / cursor
            const selecting = !drawModeOn && !eraseModeOn && !textToolActive && offSubMode === 'items';
            document.body.classList.toggle('mode-select-items', selecting);
        }

        // ================= SURVEY SYMBOLS & SOI CONVENTIONAL SIGNS =================
        const MAP_SYMBOLS = {
            NORTH_ARROW:'<path d="M12 2 4 21l8-5 8 5z"/><path d="M12 2v14"/>',
            DIR_ARROW:'<path d="M2 12h18m-7-7 7 7-7 7"/>',
            PLOT_MARKER:'<path d="M12 2 21 20H3Z"/><circle cx="12" cy="14" r="2.5"/>',
            UTILITY_POLE:'<path d="M12 22V3M4 7h16M7 4h10M5 7l-2 3m16-3 2 3M8 10h8M9 13h6"/>',
            HOUSE:'<path d="M3 11 12 3l9 8M5.5 9.5V21h13V9.5M9 21v-7h6v7"/>',
            BUILDING:'<rect x="5" y="2.5" width="14" height="19" rx="1"/><path d="M8 6h2m4 0h2M8 10h2m4 0h2M8 14h2m4 0h2M10 21v-4h4v4"/>',
            TEMPLE:'<path d="M3 10h18M5 10v10m14-10v10M3 20h18M12 3 4 8h16zM9 14h6M12 10v10"/>',
            MOSQUE:'<path d="M3 20V11h18v9M2 20h20M7 11V8a5 5 0 0 1 10 0v3M12 3V1M6 6 4 4m14 2 2-2M10 20v-5h4v5"/>',
            CHURCH:'<path d="M4 21V10l8-5 8 5v11M2 21h20M12 2v8m-3-5h6M9 21v-6h6v6"/>',
            TREE:'<path d="M12 2 5 11h4l-5 6h6v5h4v-5h6l-5-6h4z"/>',
            COCONUT_TREE:'<path d="M12 21 13 9M13 9C8 7 6 5 5 3c4 0 7 2 8 5 1-4 4-6 7-6-1 4-3 6-7 7M13 9c-3-2-6-2-9-1 2 3 5 4 9 3m0-2c3-2 5-2 8-1-2 3-5 4-8 3"/>',
            POND:'<path d="M3 8c2-2 4 2 6 0s4-2 6 0 4 2 6 0M3 13c2-2 4 2 6 0s4-2 6 0 4 2 6 0M3 18c2-2 4 2 6 0s4-2 6 0 4 2 6 0"/>',
            WELL:'<path d="M4 8h16M6 8v12h12V8M3 20h18M8 5h8M12 2v3M8 12h8"/>',
            JUNCTION:'<circle cx="12" cy="12" r="9"/><path d="M12 3v6m0 6v6M3 12h6m6 0h6"/>',
            PETROL_PUMP:'<rect x="5" y="3" width="11" height="18" rx="1.5"/><path d="M8 6h5v5H8zM16 7h2l2 3v7a2 2 0 0 1-4 0v-5M8 21v-2m5 2v-2"/>',
            HOSPITAL:'<rect x="3" y="4" width="18" height="17" rx="1"/><path d="M10 8h4m-2-2v8M8 21v-5h8v5"/>',
            BANK:'<path d="M2 8h20L12 3zM4 10v8m5-8v8m6-8v8m5-8v8M2 21h20M3 18h18"/>',
            SCHOOL:'<path d="M3 21V8l9-5 9 5v13M2 8h20M8 21v-6h8v6M7 10h2m6 0h2"/>',
            BUS_STOP:'<rect x="4" y="3" width="16" height="15" rx="3"/><path d="M7 7h10v5H7zM7 18l-2 3m12-3 2 3M4 15h16M8 18v1m8-1v1"/>',
            RAILWAY_STATION:'<path d="M7 3h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM7 7h10v5H7zM8 19l-3 3m11-3 3 3M8 16h.01M16 16h.01"/>',
            POLICE_STATION:'<path d="M12 2 21 6v6c0 5-4 8-9 10-5-2-9-5-9-10V6z"/><path d="M12 7v10m-5-5h10"/>',
            FIRE_STATION:'<path d="M12 2c2 4-1 5 2 8 1-2 2-3 2-4 4 4 5 7 3 11a8 8 0 0 1-14-1c-1-4 1-7 4-10 0 3 1 4 2 5 2-3 1-6 1-9z"/>',
            VILLAGE_OFFICE:'<path d="M2 9 12 3l10 6M4 10h16M5 10v9m4-9v9m6-9v9m4-9v9M2 21h20M10 14h4"/>',
            PANCHAYAT_OFFICE:'<path d="M3 21V8l9-5 9 5v13M2 8h20M7 12h3m4 0h3M7 16h3m4 0h3M10 21v-3h4v3"/>',
            SHOP:'<path d="M4 10v11h16V10M3 10l2-6h14l2 6M3 10a2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0M8 21v-6h5v6"/>',
            MARKET:'<path d="M3 9h18l-2-5H5zM4 9v12h16V9M8 13h8v8"/>',
            POST_OFFICE:'<rect x="3" y="5" width="18" height="14" rx="1"/><path d="m4 7 8 6 8-6M3 18l6-6m12 6-6-6"/>',
            MOBILE_TOWER:'<path d="m12 3-7 18m7-18 7 18M8 13h8M6 18h12M10 8h4M3 7a13 13 0 0 1 0 10M21 7a13 13 0 0 0 0 10"/>',
            TRANSFORMER:'<path d="M4 6h16v12H4zM8 6V3m8 3V3M8 18v3m8-3v3M7 9h3v6H7zm7 0h3v6h-3z"/>',
            WATER_TANK:'<path d="M4 8h16l-2 13H6zM3 8h18M7 5h10M9 5V3h6v2M8 12h8"/>',
            WATER_TAP:'<path d="M4 8h12a3 3 0 0 1 3 3v2M8 8V5h8v3M4 5h4M19 13v3m-2-1h4M19 19v2"/>',
            BRIDGE:'<path d="M2 8h20M4 8v12m16-12v12M2 20h20M4 8c2 8 14 8 16 0M8 10v5m8-5v5"/>',
            PARKING:'<circle cx="12" cy="12" r="9"/><path d="M9 18V6h4a4 4 0 0 1 0 8H9"/>',
            FACTORY:'<path d="M3 21V10l6 4V9l6 5V6h3l3 4v11zM6 18h2m3 0h2m3 0h2M15 3h3"/>',
            CONSTRUCTION:'<path d="M3 21h18M6 21V8h12v13M4 8h16M8 8V4h8v4M9 12h6m-6 4h6"/>',
            FOREST:'<path d="M7 2 2 10h3l-3 5h5v6h4v-6h4l-3-5h3L10 2zM17 7l-4 6h3l-2 4h4v4h3v-4h2l-2-4h2z"/>',
            CEMETERY:'<path d="M7 21V9a3 3 0 0 1 6 0v12M4 21h12M15 21V12a3 3 0 0 1 6 0v9M17 14h2"/>',
            FARM:'<path d="M3 21V10l9-6 9 6v11M2 21h20M8 21v-6h8v6M6 11h3m6 0h3"/>',
            CATTLE_FARM:'<path d="M4 11 3 7l4 2h10l4-2-1 4v7H4zM8 18v3m8-3v3M10 15h4"/>',
            AUTO_STAND:'<path d="M4 15 6 8h12l2 7v5H4zM6 15h12M7 20v2m10-2v2M7 11h10"/>',
            TAXI_STAND:'<path d="M3 14 5 8h14l2 6v6H3zM5 14h14M7 20v2m10-2v2M8 5h8v3H8z"/>',
            HARBOUR:'<path d="M12 3v13M8 7h8M3 13l9 5 9-5M4 17c2 3 4 4 8 4s6-1 8-4"/>',
            GROUND:'<path d="M3 18c3-2 5-2 9 0s6 2 9 0M4 14l8-10 8 10zM8 14v-3h8v3"/>',
            ROAD_WORK:'<path d="m12 3 9 17H3zM12 9v5m0 3h.01M6 21l2-3m10 3-2-3"/>',
            VILLAGE_OPEN:'<path d="M3 17 8 9l5 5 4-7 4 10"/><circle cx="6" cy="6" r="1.5"/><circle cx="18" cy="4" r="1.5"/>',
            VILLAGE_BUILTUP:'<rect x="3" y="4" width="7" height="7"/><rect x="13" y="3" width="8" height="6"/><rect x="7" y="14" width="9" height="7"/>',
            LEVEL_CROSSING:'<path d="M2 12h20M12 2v20M7 7l10 10m0-10L7 17"/>',
            CULVERT:'<path d="M2 8h20M2 16h20"/><rect x="8" y="8" width="8" height="8"/>',
            STREAM_PERENNIAL:'<path d="M3 3c8 3-2 6 6 9s-2 6 6 9 3-1 6 0"/>',
            STREAM_NONPERENNIAL:'<path d="M3 3c8 3-2 6 6 9s-2 6 6 9 3-1 6 0" stroke-dasharray="2 2"/>',
            CANAL:'<path d="M3 2c3 3 3 5 0 8s-3 5 0 8 3 3 0 4M21 2c-3 3-3 5 0 8s3 5 0 8-3 3 0 4M8 5h8m-8 7h8m-8 7h8"/>',
            RESERVOIR:'<path d="M3 7c3-2 5 2 8 0s5-2 10 0v12H3zM3 11c3-2 5 2 8 0s5-2 10 0"/>',
            MARSH:'<path d="M3 6h5m8 0h5M5 12h5m4 0h5M3 18h5m8 0h5"/>',
            SPOT_HEIGHT:'<circle cx="12" cy="12" r="2"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>',
            BOUNDARY_PILLAR:'<path d="M7 4h10v16H7zM5 4h14M5 20h14M12 7v10"/>',
            BENCH_MARK:'<path d="M3 18h18M5 18v-5h14v5M8 13V8h8v5M12 8V3"/>',
            TRIANGULATION_STATION:'<path d="M12 2 3 20h18zM12 2v18"/>',
            ORCHARD:'<circle cx="6" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
            SCATTERED_TREES:'<circle cx="5" cy="7" r="2.5"/><circle cx="16" cy="5" r="2"/><circle cx="12" cy="15" r="2.5"/><path d="M5 9v3m11-5v3m-4 8v3"/>',
            ROCKY_GROUND:'<path d="m2 18 5-9 4 5 4-10 7 14z"/>',
            EMBANKMENT:'<path d="M2 18 12 6l10 12zM4 20h16"/>',
            DAM:'<path d="M3 4 8 20h8l5-16M2 20h20M5 8h14M6 12h12"/>',
            AERODROME:'<path d="M12 2 14 10 22 15 21 18 14 15 13 21 16 22 16 23 12 22 8 23 8 22 11 21 10 15 3 18 2 15 10 10z"/>',
            LIGHTHOUSE:'<path d="M8 21h8l-2-13h-4zM9 8h6M12 2v3M5 21h14"/>',
            RUINS:'<path d="M3 21V8l4 3V6l5 4 4-5v5l5-3v14z"/>',
            POWER_LINE:'<path d="M4 3 8 21M20 3l-4 18M2 7h20M7 12h10"/>',
            TELEPHONE_LINE:'<path d="M4 4h16M4 20h16M4 4v16M20 4v16M4 4l16 16M20 4 4 20" stroke-dasharray="2 2"/>',
            /* Household / site item symbols */
            DOOR:'<path d="M5 3h11v18H5zM16 12h1.5M8 6h5v7H8z"/>',
            WINDOW:'<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M12 4v16M3 12h18"/>',
            GATE:'<path d="M3 21V6h4v15M17 21V6h4v15M7 8h10M7 12h10M7 16h10M3 21h18"/>',
            FENCE:'<path d="M3 8h18M3 16h18M5 8v8m3.5-8v8M12 8v8m3.5-8v8M19 8v8"/>',
            FRIDGE:'<rect x="6" y="2" width="12" height="20" rx="1.5"/><path d="M6 10h12M15 6v2M15 14v3"/>',
            SCOOTER:'<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M9 17h6M6 14 9 8h4l2 4h4"/>',
            BIKE:'<circle cx="5.5" cy="16.5" r="3.5"/><circle cx="18.5" cy="16.5" r="3.5"/><path d="M5.5 13 12 6l3 5h4M12 6v5"/>',
            CAR:'<path d="M4 15 6 9h12l2 6v4H4zM6 15h12M7 19v2m10-2v2M8 11h8"/>',
            BUS:'<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M3 12h18M7 17v2m10-2v2M6 8h3m3 0h3"/>',
            TRUCK:'<path d="M2 15V8h11v7M13 11h6l3 4v4h-9zM5 18v2m12-2v2M4 12h7"/>',
            AUTO_RICKSHAW:'<path d="M4 15 6 8h9l3 4 2 3v4H4zM6 15h11M7 19v2m9-2v2M8 11h6"/>',
            BED:'<path d="M3 10h18v8H3zM3 14h18M6 10V7h5v3M3 18v2m18-2v2"/>',
            CHAIR:'<path d="M6 10h12v5H6zM8 15v5m8-5v5M6 10V7a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v3"/>',
            TABLE:'<path d="M4 10h16v2H4zM6 12v8m12-8v8M8 20h-4m16 0h-4"/>',
            TOILET:'<path d="M6 3h8v6H6zM8 9v3h8a4 4 0 0 1 0 8H5"/><circle cx="17" cy="16" r="1.5"/>',
            BATHROOM:'<path d="M5 4h10v7H5zM7 11v3h9a3 3 0 0 1 0 6H5M4 21h16"/>',
            KITCHEN:'<path d="M4 5h16v14H4zM4 11h16M8 5v6m8-6v6M8 14h2m4 0h2"/>',
            STAIRS:'<path d="M3 21h5v-4h4v-4h4V9h5"/>',
            LADDER:'<path d="M7 3v18m10-18v18M7 7h10M7 12h10M7 17h10"/>',
            COMPOUND_WALL:'<path d="M2 8h20v12H2zM6 8v12m6-12v12m6-12v12M2 14h20"/>',
            BOREWELL:'<path d="M9 3h6v5H9zM8 8h8v13H8zM11 12h2m-2 4h2M12 3V1"/>',
            SEPTIC_TANK:'<rect x="3" y="8" width="18" height="10" rx="2"/><path d="M7 8V6h4v2m6 4h2M3 13h18"/>',
            GENERATOR:'<rect x="3" y="7" width="14" height="12" rx="1"/><path d="M17 11h3v5h-3M7 11h6v4H7zM8 19v2m6-2v2"/>',
            AC_UNIT:'<rect x="3" y="6" width="18" height="10" rx="1"/><path d="M6 11h12M3 16l2 3m16-3-2 3"/>',
            CCTV:'<path d="M3 10h11l5-4v12l-5-4H3zM3 10v8h8"/>',
            STREET_LIGHT:'<path d="M12 22V10m0-6 6 4H6zM9 4h6"/>',
            DUSTBIN:'<path d="M6 8h12l-1 13H7zM5 8h14M9 8V5h6v3M10 12v5m4-5v5"/>',
            PLAYGROUND:'<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18"/>',
            PARK:'<path d="M12 21 13 10M8 10c-3-1-4-4-3-6 3 0 5 2 5 5 1-4 4-5 7-5 0 3-2 5-4 6h-5z"/>',
            ATM:'<rect x="5" y="2" width="14" height="20" rx="1"/><path d="M8 6h8v5H8zM8 14h5m-5 3h8"/>',
            FLAG_POLE:'<path d="M6 22V3m0 1 12 3-12 3"/>',
            SIGN_BOARD:'<path d="M5 4h14v8H5zM12 12v10M8 22h8"/>'
        };

        const MAP_SYMBOL_COLORS = {
            /* Nature */
            TREE:'#1B7A3C', FOREST:'#1B7A3C', COCONUT_TREE:'#1B7A3C', FARM:'#2E7D32', ORCHARD:'#2E7D32',
            SCATTERED_TREES:'#1B7A3C', PARK:'#2E7D32', PLAYGROUND:'#00897B',
            /* Water */
            POND:'#1565C0', WELL:'#1565C0', WATER_TANK:'#0277BD', WATER_TAP:'#0277BD', HARBOUR:'#0277BD',
            CULVERT:'#1565C0', STREAM_PERENNIAL:'#1565C0', STREAM_NONPERENNIAL:'#5C6BC0', CANAL:'#0277BD',
            RESERVOIR:'#0277BD', MARSH:'#00838F', BOREWELL:'#0277BD',
            /* Earth / structure */
            EMBANKMENT:'#6D4C41', DAM:'#5D4037', COMPOUND_WALL:'#5D4037', FENCE:'#6D4C41', GATE:'#5D4037',
            /* Civic / services */
            HOSPITAL:'#C62828', FIRE_STATION:'#D84315', POLICE_STATION:'#283593', BANK:'#1A237E',
            SCHOOL:'#4527A0', POST_OFFICE:'#AD1457', ATM:'#2E7D32', VILLAGE_OFFICE:'#37474F', PANCHAYAT_OFFICE:'#37474F',
            /* Transport */
            BUS_STOP:'#E65100', RAILWAY_STATION:'#455A64', PARKING:'#1565C0', PETROL_PUMP:'#EF6C00',
            AUTO_STAND:'#F9A825', TAXI_STAND:'#F9A825', CAR:'#37474F', BUS:'#E65100', TRUCK:'#546E7A',
            SCOOTER:'#00838F', BIKE:'#00695C', AUTO_RICKSHAW:'#F9A825',
            /* Buildings */
            HOUSE:'#455A64', BUILDING:'#37474F', TEMPLE:'#6A1B9A', MOSQUE:'#2E7D32', CHURCH:'#4527A0',
            SHOP:'#C62828', MARKET:'#D84315', FACTORY:'#546E7A', CONSTRUCTION:'#EF6C00',
            /* Utilities */
            UTILITY_POLE:'#F9A825', MOBILE_TOWER:'#546E7A', TRANSFORMER:'#F57F17', POWER_LINE:'#F9A825',
            STREET_LIGHT:'#F9A825', GENERATOR:'#546E7A', CCTV:'#37474F',
            /* Markers */
            NORTH_ARROW:'#1565C0', DIR_ARROW:'#1565C0', PLOT_MARKER:'#C62828', JUNCTION:'#37474F',
            SPOT_HEIGHT:'#C62828', BOUNDARY_PILLAR:'#5D4037', BENCH_MARK:'#5D4037', TRIANGULATION_STATION:'#C62828',
            /* Household */
            DOOR:'#5D4037', WINDOW:'#0277BD', FRIDGE:'#455A64', BED:'#5D4037', CHAIR:'#6D4C41', TABLE:'#6D4C41',
            TOILET:'#00838F', BATHROOM:'#00838F', KITCHEN:'#EF6C00', STAIRS:'#5D4037', LADDER:'#6D4C41',
            SEPTIC_TANK:'#546E7A', AC_UNIT:'#0277BD', DUSTBIN:'#546E7A', FLAG_POLE:'#C62828', SIGN_BOARD:'#37474F',
            ROAD_WORK:'#EF6C00', LEVEL_CROSSING:'#C62828'
        };

        /** Soft coloured plate behind icon (legible on map + professional pin look) */
        const MAP_SYMBOL_PLATE = {
            HOSPITAL:'#FFEBEE', FIRE_STATION:'#FBE9E7', POLICE_STATION:'#E8EAF6', BANK:'#E8EAF6',
            SCHOOL:'#EDE7F6', TEMPLE:'#F3E5F5', MOSQUE:'#E8F5E9', CHURCH:'#EDE7F6',
            TREE:'#E8F5E9', FOREST:'#E8F5E9', PARK:'#E8F5E9', PLAYGROUND:'#E0F2F1',
            COCONUT_TREE:'#E8F5E9', FARM:'#E8F5E9', ORCHARD:'#E8F5E9', SCATTERED_TREES:'#E8F5E9',
            POND:'#E3F2FD', WELL:'#E3F2FD', WATER_TANK:'#E1F5FE', CANAL:'#E1F5FE',
            WATER_TAP:'#E1F5FE', BOREWELL:'#E1F5FE', RESERVOIR:'#E3F2FD', MARSH:'#E0F7FA',
            CULVERT:'#E3F2FD', STREAM_PERENNIAL:'#E3F2FD', HARBOUR:'#E3F2FD',
            HOUSE:'#ECEFF1', BUILDING:'#ECEFF1', SHOP:'#FFEBEE', MARKET:'#FBE9E7',
            FACTORY:'#ECEFF1', CONSTRUCTION:'#FFF3E0', VILLAGE_OFFICE:'#ECEFF1', PANCHAYAT_OFFICE:'#ECEFF1',
            NORTH_ARROW:'#E3F2FD', DIR_ARROW:'#E3F2FD', PLOT_MARKER:'#FFEBEE', JUNCTION:'#ECEFF1',
            PETROL_PUMP:'#FFF3E0', BUS_STOP:'#FFF3E0', PARKING:'#E3F2FD', RAILWAY_STATION:'#ECEFF1',
            AUTO_STAND:'#FFFDE7', TAXI_STAND:'#FFFDE7', CAR:'#ECEFF1', BUS:'#FFF3E0', TRUCK:'#ECEFF1',
            SCOOTER:'#E0F7FA', BIKE:'#E0F2F1', AUTO_RICKSHAW:'#FFFDE7',
            UTILITY_POLE:'#FFFDE7', MOBILE_TOWER:'#ECEFF1', TRANSFORMER:'#FFF8E1', STREET_LIGHT:'#FFFDE7',
            DOOR:'#EFEBE9', WINDOW:'#E3F2FD', GATE:'#EFEBE9', FENCE:'#EFEBE9', FRIDGE:'#ECEFF1',
            BED:'#EFEBE9', CHAIR:'#EFEBE9', TABLE:'#EFEBE9', TOILET:'#E0F7FA', BATHROOM:'#E0F7FA',
            KITCHEN:'#FFF3E0', STAIRS:'#EFEBE9', LADDER:'#EFEBE9', COMPOUND_WALL:'#EFEBE9',
            SEPTIC_TANK:'#ECEFF1', GENERATOR:'#ECEFF1', AC_UNIT:'#E3F2FD', CCTV:'#ECEFF1',
            DUSTBIN:'#ECEFF1', ATM:'#E8F5E9', FLAG_POLE:'#FFEBEE', SIGN_BOARD:'#ECEFF1',
            BRIDGE:'#EFEBE9', DAM:'#EFEBE9', EMBANKMENT:'#EFEBE9', ROAD_WORK:'#FFF3E0',
            POST_OFFICE:'#FCE4EC', CEMETERY:'#ECEFF1', GROUND:'#E8F5E9',
            LEVEL_CROSSING:'#FFEBEE', SPOT_HEIGHT:'#FFEBEE', BOUNDARY_PILLAR:'#EFEBE9'
        };

        const SYMBOL_LABELS = [
            ['NORTH_ARROW','North Arrow'],['DIR_ARROW','Direction Arrow'],['PLOT_MARKER','Main Plot'],['UTILITY_POLE','Electric Post'],
            ['HOUSE','House'],['BUILDING','Building'],['TEMPLE','Temple'],['MOSQUE','Mosque'],['CHURCH','Church'],
            ['TREE','Tree'],['COCONUT_TREE','Coconut Tree'],['POND','Pond'],['WELL','Well'],['JUNCTION','Junction'],
            ['PETROL_PUMP','Petrol Pump'],['HOSPITAL','Hospital'],['BANK','Bank'],['SCHOOL','School'],['BUS_STOP','Bus Stop'],
            ['RAILWAY_STATION','Railway Station'],['POLICE_STATION','Police Station'],['FIRE_STATION','Fire Station'],
            ['VILLAGE_OFFICE','Village Office'],['PANCHAYAT_OFFICE','Panchayat Office'],['SHOP','Shop'],['MARKET','Market'],
            ['POST_OFFICE','Post Office'],['MOBILE_TOWER','Mobile Tower'],['TRANSFORMER','Transformer'],
            ['WATER_TANK','Water Tank'],['WATER_TAP','Water Tap'],['BRIDGE','Bridge'],['PARKING','Parking'],
            ['FACTORY','Factory'],['CONSTRUCTION','Construction'],['FOREST','Forest'],['CEMETERY','Cemetery'],
            ['FARM','Farm'],['CATTLE_FARM','Cattle Farm'],['AUTO_STAND','Auto Stand'],['TAXI_STAND','Taxi Stand'],
            ['HARBOUR','Harbour'],['GROUND','Ground'],['ROAD_WORK','Road Work'],['VILLAGE_OPEN','Village (Open)'],
            ['VILLAGE_BUILTUP','Village (Built)'],['LEVEL_CROSSING','Level Crossing'],['CULVERT','Culvert'],
            ['STREAM_PERENNIAL','Perennial Stream'],['STREAM_NONPERENNIAL','Dry Stream'],['CANAL','Canal'],
            ['RESERVOIR','Reservoir'],['MARSH','Marsh / Swamp'],['SPOT_HEIGHT','Spot Height'],
            ['BOUNDARY_PILLAR','Boundary Pillar'],['BENCH_MARK','Bench Mark'],['TRIANGULATION_STATION','Triangulation'],
            ['ORCHARD','Orchard'],['SCATTERED_TREES','Scattered Trees'],['ROCKY_GROUND','Rocky Ground'],
            ['EMBANKMENT','Embankment'],['DAM','Dam'],['AERODROME','Aerodrome'],['LIGHTHOUSE','Lighthouse'],
            ['RUINS','Ruins'],['POWER_LINE','Power Line'],['TELEPHONE_LINE','Telephone Line'],
            ['DOOR','Door'],['WINDOW','Window'],['GATE','Gate'],['FENCE','Fence'],
            ['FRIDGE','Fridge'],['SCOOTER','Scooter'],['BIKE','Bicycle'],['CAR','Car'],
            ['BUS','Bus'],['TRUCK','Truck'],['AUTO_RICKSHAW','Auto Rickshaw'],
            ['BED','Bed'],['CHAIR','Chair'],['TABLE','Table'],['TOILET','Toilet'],
            ['BATHROOM','Bathroom'],['KITCHEN','Kitchen'],['STAIRS','Stairs'],['LADDER','Ladder'],
            ['COMPOUND_WALL','Compound Wall'],['BOREWELL','Borewell'],['SEPTIC_TANK','Septic Tank'],
            ['GENERATOR','Generator'],['AC_UNIT','AC Unit'],['CCTV','CCTV'],
            ['STREET_LIGHT','Street Light'],['DUSTBIN','Dustbin'],['PLAYGROUND','Playground'],
            ['PARK','Park'],['ATM','ATM'],['FLAG_POLE','Flag Pole'],['SIGN_BOARD','Sign Board']
        ];

        function makeMapSymbolSvg(code, size) {
            const content = MAP_SYMBOLS[code] || MAP_SYMBOLS.PLOT_MARKER;
            const color = MAP_SYMBOL_COLORS[code] || '#37474F';
            // No circle plate — clean vector glyph only (survey-map style)
            const sw = size >= 50 ? 1.45 : size >= 36 ? 1.55 : 1.65;
            return `<svg class="vector-map-symbol soi-conventional-symbol" data-symbol-code="${code}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">` +
                `<g class="sym-icon" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${content}</g>` +
                `</svg>`;
        }

        function buildSymbolsMegaGrid() {
            const grid = document.getElementById('symbolsGridContainer');
            grid.innerHTML = '';
            SYMBOL_LABELS.forEach(([code, label]) => {
                const card = document.createElement('div');
                card.className = 'symbol-card';
                card.dataset.search = (code + ' ' + label).toLowerCase();
                card.innerHTML = `${makeMapSymbolSvg(code, 28)}<span>${label}</span>`;
                card.onclick = () => {
                    addQuickSymbol(code, label);
                    closeAllDropdowns();
                };
                grid.appendChild(card);
            });
        }

        function filterSymbolGrid(query) {
            const q = (query || '').toLowerCase().trim();
            document.querySelectorAll('#symbolsGridContainer .symbol-card').forEach(card => {
                const hay = (card.dataset.search || '').toLowerCase();
                card.style.display = (!q || hay.includes(q)) ? 'flex' : 'none';
            });
        }
        window.filterSymbolGrid = filterSymbolGrid;

        // ---------- Online vector icons (Iconify — free, no API key) ----------
        // Smart + robust version
        //  • Icon DRAWINGS are fetched as JSON (fetch/CORS — the same way the search works) and rendered
        //    locally as inline SVG data-URIs. Nothing depends on remote <img src="https://..."> loading,
        //    which some ad-blockers / ISPs / firewalls block (that was the "broken image" problem).
        //  • Placed icons are fully embedded → saved maps, PDF/PNG export and offline use keep working.
        //  • 3 mirror hosts with automatic fallback + timeout, stale-search cancel, Retry button.
        //  • Malayalam / Manglish keywords (vathil, kinar, ambalam, വീട് …) are translated to English.
        //  • Quick category chips + "recently used" icons.
        const ICONIFY_HOSTS = ['https://api.iconify.design', 'https://api.simplesvg.com', 'https://api.unisvg.com'];
        const ICONIFY_DEFAULT_COLOR = '#37474F';
        const ICONIFY_RECENT_KEY = 'lsm_recent_online_icons_v1';
        const ICONIFY_PREFERRED_SETS = ['mdi', 'material-symbols', 'tabler', 'ph', 'lucide', 'maki', 'map', 'fa6-solid', 'bi', 'ri', 'carbon', 'healthicons', 'fluent', 'heroicons', 'iconoir'];
        let iconifyHostIdx = 0;
        let onlineSymbolSearchTimer = null;
        let onlineSearchAbort = null;
        let onlineSearchSeq = 0;
        const onlineIconCache = new Map(); // "prefix:name" -> icon record

        // Malayalam / Manglish → English search words (value array = several words are searched and merged)
        const ONLINE_ICON_DICT = (function() {
            const rows = [
                [['veedu', 'veed', 'vedu', 'വീട്'], ['house']],
                [['vathil', 'vaathil', 'vaathilu', 'വാതിൽ'], ['door']],
                [['jalakam', 'janal', 'janala', 'ജനൽ'], ['window']],
                [['kinar', 'kinaru', 'കിണർ'], ['well']],
                [['ambalam', 'kshethram', 'kshetram', 'ക്ഷേത്രം', 'അമ്പലം'], ['temple']],
                [['palli', 'pally', 'പള്ളി'], ['mosque', 'church']],
                [['masjid', 'musjid', 'മസ്ജിദ്'], ['mosque']],
                [['pallikoodam', 'pallikkoodam', 'skool', 'സ്കൂൾ'], ['school']],
                [['aashupathri', 'asupathri', 'ashupathri', 'ആശുപത്രി'], ['hospital']],
                [['kada', 'കട'], ['shop']],
                [['hotel', 'hotal', 'ഹോട്ടൽ'], ['restaurant']],
                [['bank', 'ബാങ്ക്'], ['bank']],
                [['paalam', 'palam', 'പാലം'], ['bridge']],
                [['maram', 'മരം'], ['tree']],
                [['thengu', 'thenga', 'തെങ്ങ്'], ['palm tree']],
                [['kulam', 'കുളം'], ['pond']],
                [['puzha', 'പുഴ'], ['river']],
                [['thodu', 'തോട്'], ['stream']],
                [['road', 'roadu', 'റോഡ്'], ['road']],
                [['bus stop', 'busstop', 'bus stand', 'ബസ് സ്റ്റോപ്പ്'], ['bus stop']],
                [['petrol pump', 'petrolpump', 'പെട്രോൾ പമ്പ്'], ['gas station']],
                [['tower', 'ടവർ'], ['tower']],
                [['vayal', 'വയൽ'], ['field']],
                [['kunnu', 'കുന്ന്'], ['hill']],
                [['transformer', 'ട്രാൻസ്ഫോർമർ'], ['transformer']],
                [['kodi', 'കൊടി'], ['flag']]
            ];
            const m = {};
            rows.forEach(function(r) {
                r[0].forEach(function(k) { m[k.normalize('NFC').toLowerCase()] = r[1]; });
            });
            return m;
        })();

        const ONLINE_ICON_CHIPS = [
            ['House', 'house'], ['Temple', 'temple'], ['Mosque', 'mosque'], ['Church', 'church'],
            ['School', 'school'], ['Hospital', 'hospital'], ['Shop', 'shop'], ['Bank', 'bank'],
            ['Bus stop', 'bus stop'], ['Petrol pump', 'gas station'], ['Coconut tree', 'palm tree'],
            ['Tree', 'tree'], ['Well', 'well'], ['Bridge', 'bridge'], ['Tower', 'tower'], ['Transformer', 'transformer']
        ];

        function translateOnlineIconQuery(raw) {
            const clean = String(raw || '').normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
            if (!clean) return { terms: [], note: '' };
            if (ONLINE_ICON_DICT[clean]) {
                const t = ONLINE_ICON_DICT[clean].slice();
                return { terms: t, note: '"' + raw.trim() + '" → ' + t.join(' / ') };
            }
            let changed = false;
            const out = clean.split(' ').map(function(tok) {
                const hit = ONLINE_ICON_DICT[tok];
                if (hit) { changed = true; return hit[0]; }
                return tok;
            }).join(' ');
            return { terms: [out], note: changed ? '"' + raw.trim() + '" → ' + out : '' };
        }

        // Fetch JSON from Iconify with host fallback + timeout. Rejects with AbortError only if the caller aborted.
        async function iconifyJson(path, outerSignal) {
            let lastErr = null;
            for (let k = 0; k < ICONIFY_HOSTS.length; k++) {
                const idx = (iconifyHostIdx + k) % ICONIFY_HOSTS.length;
                if (outerSignal && outerSignal.aborted) throw new DOMException('Aborted', 'AbortError');
                const ctrl = new AbortController();
                const onAbort = function() { ctrl.abort(); };
                if (outerSignal) outerSignal.addEventListener('abort', onAbort, { once: true });
                const timer = setTimeout(function() { ctrl.abort(); }, 9000);
                try {
                    const res = await fetch(ICONIFY_HOSTS[idx] + path, { signal: ctrl.signal, mode: 'cors' });
                    if (!res.ok) throw new Error('HTTP ' + res.status);
                    const data = await res.json();
                    iconifyHostIdx = idx;
                    return data;
                } catch (e) {
                    if (outerSignal && outerSignal.aborted) throw e;
                    lastErr = e;
                } finally {
                    clearTimeout(timer);
                    if (outerSignal) outerSignal.removeEventListener('abort', onAbort);
                }
            }
            throw lastErr || new Error('Icon server unreachable');
        }

        // Turn one entry of an Iconify JSON response into a self-contained record (aliases / flips / rotation baked in)
        function iconifyResolveRecord(json, name, depth) {
            depth = depth || 0;
            if (!json || depth > 6) return null;
            const icons = json.icons || {};
            const aliases = json.aliases || {};
            let rec = null;
            if (icons[name]) {
                rec = Object.assign({}, icons[name]);
            } else if (aliases[name] && aliases[name].parent) {
                const parent = iconifyResolveRecord(json, aliases[name].parent, depth + 1);
                if (!parent) return null;
                const a = aliases[name];
                rec = Object.assign({}, parent);
                ['width', 'height', 'left', 'top'].forEach(function(k) { if (a[k] != null) rec[k] = a[k]; });
                rec.hFlip = !!parent.hFlip !== !!a.hFlip;
                rec.vFlip = !!parent.vFlip !== !!a.vFlip;
                rec.rotate = (((parent.rotate || 0) + (a.rotate || 0)) % 4 + 4) % 4;
            }
            if (!rec || typeof rec.body !== 'string') return null;
            let w = rec.width != null ? rec.width : (json.width != null ? json.width : 16);
            let h = rec.height != null ? rec.height : (json.height != null ? json.height : 16);
            let l = rec.left != null ? rec.left : (json.left != null ? json.left : 0);
            let t = rec.top != null ? rec.top : (json.top != null ? json.top : 0);
            let body = rec.body;
            const rot = (((rec.rotate || 0) % 4) + 4) % 4;
            if (rec.hFlip || rec.vFlip || rot) {
                const cx = l + w / 2, cy = t + h / 2;
                const ops = [];
                if (rot) ops.push('rotate(' + (rot * 90) + ')');
                if (rec.hFlip) ops.push('scale(-1 1)');
                if (rec.vFlip) ops.push('scale(1 -1)');
                body = '<g transform="translate(' + cx + ' ' + cy + ') ' + ops.join(' ') + ' translate(' + (-cx) + ' ' + (-cy) + ')">' + body + '</g>';
                if (rot % 2) { const nw = h, nh = w; l = cx - nw / 2; t = cy - nh / 2; w = nw; h = nh; }
            }
            return { body: body, left: l, top: t, width: w, height: h };
        }

        function onlineIconSvgString(rec, size, color) {
            const c = color || ICONIFY_DEFAULT_COLOR;
            const body = String(rec.body).replace(/currentColor/g, c);
            const px = size ? ' width="' + size + '" height="' + size + '"' : '';
            return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="' +
                rec.left + ' ' + rec.top + ' ' + rec.width + ' ' + rec.height + '"' + px + ' fill="' + c + '">' + body + '</svg>';
        }

        function onlineIconDataUri(rec, size, color) {
            return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(onlineIconSvgString(rec, size, color));
        }

        // Download drawings for many icons at once: one request per icon set (prefix), cached in memory
        async function fetchOnlineIconRecords(ids, signal) {
            const byPrefix = {};
            ids.forEach(function(id) {
                if (onlineIconCache.has(id)) return;
                const i = id.indexOf(':');
                if (i < 1) return;
                const p = id.slice(0, i);
                (byPrefix[p] = byPrefix[p] || []).push(id.slice(i + 1));
            });
            const jobs = [];
            Object.keys(byPrefix).forEach(function(prefix) {
                const names = byPrefix[prefix];
                for (let i = 0; i < names.length; i += 40) {
                    const chunk = names.slice(i, i + 40);
                    jobs.push(
                        iconifyJson('/' + encodeURIComponent(prefix) + '.json?icons=' + chunk.map(encodeURIComponent).join(','), signal)
                            .then(function(json) {
                                chunk.forEach(function(n) {
                                    const rec = iconifyResolveRecord(json, n);
                                    if (rec) {
                                        rec.id = prefix + ':' + n;
                                        rec.name = n;
                                        onlineIconCache.set(rec.id, rec);
                                    }
                                });
                            })
                            .catch(function(e) {
                                if (signal && signal.aborted) throw e;
                                console.warn('Icon set load failed:', prefix, e);
                            })
                    );
                }
            });
            await Promise.all(jobs);
            return ids.map(function(id) { return onlineIconCache.get(id); }).filter(Boolean);
        }

        function loadRecentOnlineIcons() {
            try {
                const arr = JSON.parse(localStorage.getItem(ICONIFY_RECENT_KEY) || '[]');
                return (Array.isArray(arr) ? arr : []).filter(function(r) {
                    return r && typeof r.id === 'string' && typeof r.body === 'string' && isFinite(r.width) && isFinite(r.height);
                });
            } catch (e) { return []; }
        }

        function rememberOnlineIcon(rec) {
            try {
                const list = loadRecentOnlineIcons().filter(function(r) { return r.id !== rec.id; });
                list.unshift({ id: rec.id, name: rec.name, body: rec.body, left: rec.left, top: rec.top, width: rec.width, height: rec.height });
                localStorage.setItem(ICONIFY_RECENT_KEY, JSON.stringify(list.slice(0, 18)));
            } catch (e) { /* storage may be blocked — recents are optional */ }
        }

        function buildOnlineIconCard(rec) {
            const sep = rec.id.indexOf(':');
            const prefix = rec.id.slice(0, sep);
            const name = rec.id.slice(sep + 1);
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'symbol-card online-symbol-card';
            card.title = rec.id;
            const img = document.createElement('img');
            img.alt = name;
            img.width = 28;
            img.height = 28;
            img.src = onlineIconDataUri(rec, 28, ICONIFY_DEFAULT_COLOR);
            const span = document.createElement('span');
            span.textContent = name.replace(/-/g, ' ');
            card.appendChild(img);
            card.appendChild(span);
            card.addEventListener('mousedown', function(ev) { ev.preventDefault(); ev.stopPropagation(); });
            card.addEventListener('click', function(ev) {
                ev.preventDefault();
                ev.stopPropagation();
                insertOnlineIcon(prefix, name, rec.id);
            });
            return card;
        }

        function showRecentOnlineIcons() {
            const grid = document.getElementById('onlineSymbolsGrid');
            const status = document.getElementById('onlineSymbolsStatus');
            if (!grid) return;
            grid.innerHTML = '';
            const recents = loadRecentOnlineIcons();
            if (!recents.length) {
                if (status) status.textContent = 'Type a word (English / Manglish / Malayalam — door, vathil, കിണർ) or tap a category';
                return;
            }
            if (status) status.textContent = 'Recently used — click to place again';
            recents.forEach(function(r) {
                onlineIconCache.set(r.id, r);
                grid.appendChild(buildOnlineIconCard(r));
            });
        }

        function showOnlineSearchError(message, retryQuery) {
            const grid = document.getElementById('onlineSymbolsGrid');
            const status = document.getElementById('onlineSymbolsStatus');
            if (status) status.textContent = message;
            if (!grid) return;
            grid.innerHTML = '';
            const box = document.createElement('div');
            box.style.cssText = 'grid-column:1/-1;padding:10px;text-align:center;';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'tb-btn online-retry-btn';
            btn.textContent = '↻ Retry';
            btn.addEventListener('click', function(e) {
                e.preventDefault();
                e.stopPropagation();
                searchOnlineSymbols(retryQuery);
            });
            box.appendChild(btn);
            grid.appendChild(box);
        }

        async function searchOnlineSymbols(query) {
            const grid = document.getElementById('onlineSymbolsGrid');
            const status = document.getElementById('onlineSymbolsStatus');
            if (!grid) {
                console.warn('onlineSymbolsGrid missing');
                return;
            }
            const raw = (query || '').trim();
            const seq = ++onlineSearchSeq;
            if (onlineSearchAbort) { try { onlineSearchAbort.abort(); } catch (e) {} }
            if (raw.length < 2) {
                showRecentOnlineIcons();
                return;
            }
            const ctrl = new AbortController();
            onlineSearchAbort = ctrl;
            const tr = translateOnlineIconQuery(raw);
            if (status) status.textContent = 'Searching online icons for "' + tr.terms.join(' / ') + '"…';
            grid.innerHTML = '<div style="padding:12px;color:#5f6368;font-size:12px;grid-column:1/-1;">Loading…</div>';
            try {
                const results = await Promise.all(tr.terms.map(function(term) {
                    return iconifyJson('/search?query=' + encodeURIComponent(term) + '&limit=64&palette=false', ctrl.signal);
                }));
                if (seq !== onlineSearchSeq) return;
                // merge (interleave if several words), de-duplicate, put clean map-friendly icon sets first
                const lists = results.map(function(r) { return (r && r.icons) || []; });
                const maxLen = lists.reduce(function(m, l) { return Math.max(m, l.length); }, 0);
                const seen = new Set();
                const merged = [];
                for (let i = 0; i < maxLen; i++) {
                    lists.forEach(function(l) {
                        if (i < l.length && !seen.has(l[i])) { seen.add(l[i]); merged.push(String(l[i])); }
                    });
                }
                const pref = [], other = [];
                merged.forEach(function(id) {
                    (ICONIFY_PREFERRED_SETS.indexOf(id.split(':')[0]) >= 0 ? pref : other).push(id);
                });
                const ids = pref.concat(other).slice(0, 60);
                if (!ids.length) {
                    grid.innerHTML = '';
                    if (status) status.textContent = 'No icons found for "' + tr.terms.join(' / ') + '" — try another word (English works best)';
                    return;
                }
                const records = await fetchOnlineIconRecords(ids, ctrl.signal);
                if (seq !== onlineSearchSeq) return;
                if (!records.length) {
                    showOnlineSearchError('Icons were found but their drawings could not be loaded — check internet / VPN / ad-blocker, then Retry.', raw);
                    return;
                }
                grid.innerHTML = '';
                if (status) status.textContent = records.length + ' icons — click any to place on map' + (tr.note ? '  ·  ' + tr.note : '');
                records.forEach(function(rec) { grid.appendChild(buildOnlineIconCard(rec)); });
            } catch (err) {
                if (seq !== onlineSearchSeq || (err && err.name === 'AbortError' && ctrl.signal.aborted)) return;
                console.error('Iconify search error', err);
                showOnlineSearchError('Online search failed — could not reach the icon server (3 mirrors tried). Check internet / VPN / ad-blocker. Built-in symbols still work.', raw);
                if (typeof showToast === 'function') showToast('Online symbol search failed');
            }
        }

        function onOnlineSymbolSearchInput(value) {
            clearTimeout(onlineSymbolSearchTimer);
            onlineSymbolSearchTimer = setTimeout(function() {
                searchOnlineSymbols(value);
            }, 300);
        }

        function renderOnlineIconChips() {
            const box = document.getElementById('onlineSymbolChips');
            if (!box || box.dataset.built) return;
            box.dataset.built = '1';
            ONLINE_ICON_CHIPS.forEach(function(c) {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'online-chip';
                b.textContent = c[0];
                b.addEventListener('mousedown', function(e) { e.preventDefault(); e.stopPropagation(); });
                b.addEventListener('click', function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    const inp = document.getElementById('onlineSymbolSearchInput');
                    if (inp) inp.value = c[1];
                    clearTimeout(onlineSymbolSearchTimer);
                    searchOnlineSymbols(c[1]);
                });
                box.appendChild(b);
            });
        }

        async function insertOnlineIcon(prefix, name, fullId) {
            try {
                if (!prefix || !name) throw new Error('Invalid icon');
                const id = fullId || (prefix + ':' + name);
                let rec = onlineIconCache.get(id);
                if (!rec) {
                    showToast('Loading icon…');
                    const got = await fetchOnlineIconRecords([id]);
                    rec = got[0];
                }
                if (!rec) throw new Error('Icon data unavailable');
                const sizeEl = document.getElementById('iconSizeSelect');
                const sizeVal = (sizeEl && sizeEl.value) ? sizeEl.value : 'medium';
                const svgSize = sizeVal === 'large' ? 60 : sizeVal === 'small' ? 30 : sizeVal === 'tiny' ? 18 : 45;
                const safeId = 'CUSTOM_' + String(id).replace(/[^a-z0-9]+/gi, '_');
                const label = String(name).replace(/-/g, ' ');
                // Fully embedded SVG (data URI): no network needed after this point
                const imgUrl = onlineIconDataUri(rec, svgSize, ICONIFY_DEFAULT_COLOR);
                addOnlineIconItem(imgUrl, svgSize, safeId, label);
                rememberOnlineIcon(rec);
                try { closeAllDropdowns(); } catch (e) {}
                showToast('Symbol placed — drag to position');
            } catch (err) {
                console.error('insertOnlineIcon', err);
                showToast('Could not load icon — check internet');
            }
        }

        function addOnlineIconItem(imgUrl, svgSize, safeId, defaultLabel) {
            activateSelectTool();
            const labelFs = (document.getElementById('labelFontSize') && document.getElementById('labelFontSize').value) || '12px';
            const el = document.createElement('div');
            el.className = 'draggable-item';
            el.style.left = '50%';
            el.style.top = '50%';
            const displayState = rotateTabActive ? 'block' : 'none';

            const wrap = document.createElement('div');
            wrap.className = 'rotate-wrapper';

            const img = document.createElement('img');
            img.className = 'vector-map-symbol online-icon-img';
            img.setAttribute('data-symbol-code', safeId);
            img.setAttribute('data-custom-key', safeId);
            img.setAttribute('width', String(svgSize));
            img.setAttribute('height', String(svgSize));
            img.width = svgSize;
            img.height = svgSize;
            img.alt = defaultLabel || 'icon';
            img.draggable = false;
            img.crossOrigin = 'anonymous';
            img.src = imgUrl;

            const slider = document.createElement('input');
            slider.type = 'range';
            slider.className = 'rotation-slider';
            slider.min = '0';
            slider.max = '360';
            slider.value = '0';
            slider.style.display = displayState;
            slider.setAttribute('oninput', 'rotateElement(this)');

            wrap.appendChild(img);
            wrap.appendChild(slider);

            const label = document.createElement('span');
            label.className = 'icon-label editable-label';
            label.style.fontSize = labelFs;
            label.title = 'Double-click to edit';
            label.textContent = defaultLabel || 'Symbol';
            label.ondblclick = function() { editLabel(this); };

            const del = document.createElement('div');
            del.className = 'delete-btn';
            del.textContent = '✕';
            del.onclick = function() { el.remove(); if (typeof updateThumbnail === 'function') updateThumbnail(); };

            el.appendChild(wrap);
            el.appendChild(label);
            el.appendChild(del);

            makeElementDraggable(el);
            bindItemContextMenu(el);
            itemContainer.appendChild(el);
            selectItemElement(el);
            if (typeof updateThumbnail === 'function') updateThumbnail();
        }

        function addCustomSvgSymbol(svgHtml, defaultLabel) {
            // Legacy path: still support SVG HTML strings
            activateSelectTool();
            const labelFs = (document.getElementById('labelFontSize') && document.getElementById('labelFontSize').value) || '12px';
            const el = document.createElement('div');
            el.className = 'draggable-item';
            el.style.left = '50%';
            el.style.top = '50%';
            const displayState = rotateTabActive ? 'block' : 'none';
            el.innerHTML = '<div class="rotate-wrapper">' + svgHtml +
                '<input type="range" class="rotation-slider" min="0" max="360" value="0" style="display:' + displayState + ';" oninput="rotateElement(this)"></div>' +
                '<span class="icon-label editable-label" style="font-size:' + labelFs + ';" ondblclick="editLabel(this)" title="Double-click to edit">' +
                (defaultLabel || 'Symbol') + '</span>' +
                '<div class="delete-btn" onclick="this.parentElement.remove();updateThumbnail();">✕</div>';
            makeElementDraggable(el);
            bindItemContextMenu(el);
            itemContainer.appendChild(el);
            selectItemElement(el);
            if (typeof updateThumbnail === 'function') updateThumbnail();
        }

        window.searchOnlineSymbols = searchOnlineSymbols;
        window.onOnlineSymbolSearchInput = onOnlineSymbolSearchInput;
        window.insertOnlineIcon = insertOnlineIcon;
        window.addOnlineIconItem = addOnlineIconItem;
        window.addCustomSvgSymbol = addCustomSvgSymbol;

        const symbolImageCache = new Map();
        function getSymbolImage(svgNode) {
            if (!svgNode) return null;
            // Online icons: use the <img> bitmap (unrotated; canvas applies angle on export)
            if (svgNode.tagName === 'IMG' || svgNode.tagName === 'img') {
                return svgNode;
            }
            const code = (svgNode.dataset && svgNode.dataset.symbolCode) || svgNode.getAttribute('data-custom-key') || '';
            const cacheKey = 'norot:' + (code || (svgNode.outerHTML || '').slice(0, 80));
            if (symbolImageCache.has(cacheKey)) return symbolImageCache.get(cacheKey);
            // Clone without CSS rotate so export can apply angle via canvas transform
            let svg = svgNode.outerHTML || '';
            svg = svg.replace(/\sstyle=(["'])[^"']*\1/gi, '');
            svg = svg.replace(/currentColor/g, '#111111');
            if (svg && !/xmlns=/.test(svg)) {
                svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
            }
            const img = new Image();
            img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
            symbolImageCache.set(cacheKey, img);
            return img;
        }

        function drawSvgSymbolOnCanvas(pCtx, svgNode, x, y, width, height) {
            if (!svgNode) return;
            // Direct draw for <img>
            if (svgNode.tagName === 'IMG' || svgNode.tagName === 'img') {
                const w = width || parseFloat(svgNode.getAttribute('width')) || svgNode.width || 45;
                const h = height || parseFloat(svgNode.getAttribute('height')) || svgNode.height || w;
                if (svgNode.complete && svgNode.naturalWidth) {
                    pCtx.drawImage(svgNode, x - w / 2, y - h / 2, w, h);
                }
                return;
            }
            const img = getSymbolImage(svgNode);
            if (!img) return;
            if (img.complete && img.naturalWidth) pCtx.drawImage(img, x - width / 2, y - height / 2, width, height);
        }

        function addQuickSymbol(code, defaultLabel) {
            activateSelectTool();
            const sizeVal = document.getElementById('iconSizeSelect').value;
            const labelFs = document.getElementById('labelFontSize').value;
            const svgSize = sizeVal === 'large' ? 60 : sizeVal === 'small' ? 30 : sizeVal === 'tiny' ? 18 : 45;
            const el = document.createElement('div');
            el.className = 'draggable-item';
            el.style.left = '50%';
            el.style.top = '50%';
            const displayState = rotateTabActive ? 'block' : 'none';

            if (code === 'NORTH_ARROW') {
                el.innerHTML = `<div class="rotate-wrapper"><span class="north-label">N</span>${makeMapSymbolSvg(code, svgSize)}<input type="range" class="rotation-slider" min="0" max="360" value="0" style="display:${displayState};" oninput="rotateElement(this)"></div><div class="delete-btn" onclick="this.parentElement.remove();updateThumbnail();">✕</div>`;
            } else {
                el.innerHTML = `<div class="rotate-wrapper">${makeMapSymbolSvg(code, svgSize)}<input type="range" class="rotation-slider" min="0" max="360" value="0" style="display:${displayState};" oninput="rotateElement(this)"></div><span class="icon-label editable-label" style="font-size:${labelFs};" ondblclick="editLabel(this)" title="Double-click to edit">${defaultLabel}</span><div class="delete-btn" onclick="this.parentElement.remove();updateThumbnail();">✕</div>`;
            }
            makeElementDraggable(el);
            bindItemContextMenu(el);
            itemContainer.appendChild(el);
            selectItemElement(el);
            updateThumbnail();
        }

        // ================= VIEWPORT, ZOOM & ORIENTATION =================
        function updateTransform() {
            container.style.transform = `translate(${panX}px, ${panY}px) scale(${zoomScale})`;
        }

        function applyPresetZoom(val) {
            if (val === 'fit') {
                resetZoomAndPan();
                return;
            }
            const num = parseFloat(val);
            if (!isNaN(num)) {
                zoomScale = num;
                const wWidth = wrapper.clientWidth;
                const wHeight = wrapper.clientHeight;
                panX = (wWidth - (pageTargetWidth * zoomScale)) / 2;
                panY = Math.max(12, (wHeight - (pageTargetHeight * zoomScale)) / 2);
                updateTransform();
            }
        }

        function setOrientationValue(val) {
            document.getElementById('pageOrientation').value = val;
            changePageOrientation();
        }

        // ---- Page size (A5 / A4 / A3 / A2 / Letter / Legal / Custom) — 96 dpi: 1 mm = 3.7795 px ----
        const PAGE_SIZES_MM = {
            a5: [148, 210], a4: [210, 297], a3: [297, 420], a2: [420, 594],
            letter: [215.9, 279.4], legal: [215.9, 355.6]
        };
        const MM_TO_PX = 96 / 25.4;
        let pageWidthMm = 210, pageHeightMm = 297;   // current page in mm (after orientation)

        function setPageSizeValue(key) {
            const sel = document.getElementById('pageSizeSelect');
            if (sel) sel.value = key;
            changePageSize();
            if (key === 'custom') {
                const w = document.getElementById('customPageW');
                const side = document.getElementById('slideSidebar');
                if (side && side.classList.contains('hidden')) toggleSidebar();
                if (w) { w.focus(); w.select(); }
            }
        }

        function changePageSize() { changePageOrientation(); }

        function getPageSizeState() {
            const sel = document.getElementById('pageSizeSelect');
            return {
                pageSize: sel ? sel.value : 'a4',
                customW: parseFloat((document.getElementById('customPageW') || {}).value) || 210,
                customH: parseFloat((document.getElementById('customPageH') || {}).value) || 297
            };
        }

        function applyPageSizeState(d) {
            if (!d || !d.pageSize) return;
            const sel = document.getElementById('pageSizeSelect');
            if (sel && Array.from(sel.options).some(o => o.value === d.pageSize)) sel.value = d.pageSize;
            if (d.customW) document.getElementById('customPageW').value = d.customW;
            if (d.customH) document.getElementById('customPageH').value = d.customH;
        }

        function changePageOrientation() {
            const orientation = document.getElementById('pageOrientation').value;
            const st = getPageSizeState();
            const customRow = document.getElementById('customPageRow');
            if (customRow) customRow.style.display = (st.pageSize === 'custom') ? 'flex' : 'none';
            let base = PAGE_SIZES_MM[st.pageSize] || [st.customW, st.customH];
            // Portrait = short side as width; Landscape = long side as width (same as MS Word)
            let wMm = Math.min(base[0], base[1]), hMm = Math.max(base[0], base[1]);
            wMm = Math.min(1500, Math.max(50, wMm));
            hMm = Math.min(1500, Math.max(50, hMm));
            if (st.pageSize === 'custom') {
                // Custom: keep W x H exactly as typed in portrait; landscape swaps them
                wMm = Math.min(1500, Math.max(50, st.customW));
                hMm = Math.min(1500, Math.max(50, st.customH));
            }
            if (orientation === 'landscape') { const t = wMm; wMm = hMm; hMm = t; }
            pageWidthMm = wMm;
            pageHeightMm = hMm;
            pageTargetWidth = Math.round(wMm * MM_TO_PX);
            pageTargetHeight = Math.round(hMm * MM_TO_PX);
            // Thumbnail keeps page aspect, fits inside 180 x 212
            const ts = Math.min(180 / pageTargetWidth, 212 / pageTargetHeight);
            thumbCanvas.width = Math.max(40, Math.round(pageTargetWidth * ts));
            thumbCanvas.height = Math.max(40, Math.round(pageTargetHeight * ts));
            container.style.width = pageTargetWidth + 'px';
            container.style.height = pageTargetHeight + 'px';
            a4Page.style.width = pageTargetWidth + 'px';
            a4Page.style.height = pageTargetHeight + 'px';
            canvas.width = pageTargetWidth;
            canvas.height = pageTargetHeight;
            updatePrintPageStyle();

            resetZoomAndPan();
            redrawAll();
            try { updateThumbnail(); } catch (err) {}
        }

        /** @page size and print dimensions follow the chosen paper (CSS cannot read variables inside @page) */
        function updatePrintPageStyle() {
            let st = document.getElementById('dynPageStyle');
            if (!st) { st = document.createElement('style'); st.id = 'dynPageStyle'; document.head.appendChild(st); }
            const w = +pageWidthMm.toFixed(2), h = +pageHeightMm.toFixed(2);
            st.textContent = ':root{--page-w:' + w + 'mm;--page-h:' + h + 'mm;}' +
                '@media print{@page{size:' + w + 'mm ' + h + 'mm;margin:0;}}';
        }

        function resetZoomAndPan() {
            const wWidth = wrapper.clientWidth;
            const wHeight = wrapper.clientHeight;
            const scaleX = (wWidth - 44) / pageTargetWidth;
            const scaleY = (wHeight - 44) / pageTargetHeight;
            zoomScale = Math.min(scaleX, scaleY);
            if (zoomScale > 1.15) zoomScale = 1.15;
            if (zoomScale < 0.15) zoomScale = 0.15;
            panX = (wWidth - (pageTargetWidth * zoomScale)) / 2;
            panY = Math.max(12, (wHeight - (pageTargetHeight * zoomScale)) / 2);
            document.getElementById('zoomSelect').value = 'fit';
            updateTransform();
        }

        function toggleSidebar() {
            document.getElementById('slideSidebar').classList.toggle('hidden');
            setTimeout(resetZoomAndPan, 50);
        }

        function toggleGridLines() {
            a4Page.classList.toggle('show-grid');
        }

        function isTouchDevice() {
            return (('ontouchstart' in window) || (navigator.maxTouchPoints > 0) ||
                (window.matchMedia && window.matchMedia('(pointer: coarse)').matches));
        }

        function eventClientXY(e) {
            if (e.touches && e.touches.length) return { x: e.touches[0].clientX, y: e.touches[0].clientY };
            if (e.changedTouches && e.changedTouches.length) return { x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY };
            return { x: e.clientX, y: e.clientY };
        }

        function applyDeviceModeUI() {
            const btn = document.getElementById('deviceModeBtn');
            const mobile = currentDeviceMode === 'mobile';
            document.body.classList.toggle('mobile-mode', mobile);
            document.documentElement.classList.toggle('mobile-mode', mobile);
            if (btn) btn.innerHTML = mobile ? '📱 Mobile Mode' : '🖥️ PC Mode';
            const dock = document.getElementById('mobileDock');
            if (dock) dock.style.display = mobile ? 'flex' : 'none';
            // Prefer fit-to-width on phones
            resetZoomAndPan();
            if (mobile) {
                try { document.documentElement.style.overflow = 'hidden'; document.body.style.overflow = 'hidden'; } catch (e) {}
            } else {
                try { document.documentElement.style.overflow = ''; document.body.style.overflow = ''; } catch (e) {}
            }
        }

        function setDeviceMode(mode) {
            currentDeviceMode = (mode === 'mobile') ? 'mobile' : 'pc';
            applyDeviceModeUI();
            showToast(currentDeviceMode === 'mobile' ? '📱 Mobile mode — draw with finger, pinch to zoom' : '🖥️ PC mode');
        }

        function toggleDeviceMode() {
            setDeviceMode(currentDeviceMode === 'mobile' ? 'pc' : 'mobile');
        }

        /** Auto mobile when phone-sized or touch primary */
        function autoDetectDeviceMode() {
            const narrow = window.matchMedia && window.matchMedia('(max-width: 900px)').matches;
            if (narrow || (isTouchDevice() && window.innerWidth < 1100)) {
                currentDeviceMode = 'mobile';
            } else {
                currentDeviceMode = 'pc';
            }
            applyDeviceModeUI();
        }

        window.addEventListener('resize', function() {
            resetZoomAndPan();
        });
        window.addEventListener('orientationchange', function() {
            setTimeout(function() { resetZoomAndPan(); }, 200);
        });

        // Pinch-to-zoom + two-finger pan (mobile)
        let pinchState = null;
        function getTouchDist(t0, t1) {
            return Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        }
        function getTouchCenter(t0, t1) {
            return { x: (t0.clientX + t1.clientX) / 2, y: (t0.clientY + t1.clientY) / 2 };
        }
        function onPinchStart(e) {
            if (currentDeviceMode !== 'mobile') return;
            if (!e.touches || e.touches.length !== 2) return;
            e.preventDefault();
            const c = getTouchCenter(e.touches[0], e.touches[1]);
            const rect = wrapper.getBoundingClientRect();
            pinchState = {
                dist: getTouchDist(e.touches[0], e.touches[1]),
                scale: zoomScale,
                centerX: c.x - rect.left,
                centerY: c.y - rect.top,
                panX: panX,
                panY: panY
            };
            isDrawing = false;
        }
        function onPinchMove(e) {
            if (!pinchState || currentDeviceMode !== 'mobile') return;
            if (!e.touches || e.touches.length !== 2) return;
            e.preventDefault();
            const dist = getTouchDist(e.touches[0], e.touches[1]);
            const ratio = dist / Math.max(1, pinchState.dist);
            let next = pinchState.scale * ratio;
            next = Math.max(0.12, Math.min(3.0, next));
            const c = getTouchCenter(e.touches[0], e.touches[1]);
            const rect = wrapper.getBoundingClientRect();
            const cx = c.x - rect.left;
            const cy = c.y - rect.top;
            // Zoom about midpoint between fingers
            panX = cx - (cx - pinchState.panX) * (next / pinchState.scale);
            panY = cy - (cy - pinchState.panY) * (next / pinchState.scale);
            zoomScale = next;
            updateTransform();
        }
        function onPinchEnd(e) {
            if (!e.touches || e.touches.length < 2) pinchState = null;
        }
        wrapper.addEventListener('touchstart', onPinchStart, { passive: false });
        wrapper.addEventListener('touchmove', onPinchMove, { passive: false });
        wrapper.addEventListener('touchend', onPinchEnd);
        wrapper.addEventListener('touchcancel', onPinchEnd);

        // Mouse Wheel Zoom
        wrapper.addEventListener('wheel', (e) => {
            if (currentDeviceMode !== 'pc') return;
            e.preventDefault();
            const zoomFactor = 1.08;
            const rect = wrapper.getBoundingClientRect();
            const mouseX = e.clientX - rect.left;
            const mouseY = e.clientY - rect.top;
            const currentScale = zoomScale;
            if (e.deltaY < 0) zoomScale = Math.min(zoomScale * zoomFactor, 3.0);
            else zoomScale = Math.max(zoomScale / zoomFactor, 0.15);
            panX = mouseX - (mouseX - panX) * (zoomScale / currentScale);
            panY = mouseY - (mouseY - panY) * (zoomScale / currentScale);
            updateTransform();
        }, { passive: false });

        // ================= PATH SELECTION, GROUP, UNGROUP, MOVE =================
        function distPointToSeg(px, py, ax, ay, bx, by) {
            const dx = bx - ax, dy = by - ay;
            const len2 = dx * dx + dy * dy;
            if (len2 < 0.0001) return Math.hypot(px - ax, py - ay);
            let t = ((px - ax) * dx + (py - ay) * dy) / len2;
            t = Math.max(0, Math.min(1, t));
            return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
        }

        function pathHitTest(mx, my) {
            let bestIdx = -1;
            let bestDist = pathTolModel();
            for (let i = paths.length - 1; i >= 0; i--) {
                if (paths[i].hidden) continue;
                const pts = getRenderPoints(paths[i]);
                if (!pts || pts.length < 2) continue;
                for (let j = 0; j < pts.length - 1; j++) {
                    const d = distPointToSeg(mx, my, pts[j].x, pts[j].y, pts[j + 1].x, pts[j + 1].y);
                    if (d < bestDist) {
                        bestDist = d;
                        bestIdx = i;
                    }
                }
            }
            return bestIdx;
        }

        // Screen pixels per model pixel (page zoom / device scale) — used to keep snap radius = 12 SCREEN px
        function getScreenPerModel() {
            try {
                const r = canvas.getBoundingClientRect();
                const sc = r.width / (canvas.width || 1);
                if (isFinite(sc) && sc > 0.01) return sc;
            } catch (e) {}
            return 1;
        }

        function getSnapRadiusModel() {
            return Math.max(2, Math.min(60, MAGNETIC_SNAP_PX / getScreenPerModel()));
        }

        // true when the user holds Alt or Ctrl for this stroke = skip snap just once (no need to untick Snap 12px)
        function isSnapBypassEvent(e) {
            return !!(e && (e.altKey || e.ctrlKey));
        }

        // 12px magnetic snap to any existing vertex / endpoint (only when "Snap 12px" ticked; Alt/Ctrl = skip once)
        function magneticSnapPoint(x, y, excludePathIdx, excludePointIdx, bypass) {
            const snapEl = document.getElementById('straightMode');
            const snapOn = !!(snapEl && snapEl.checked) && !bypass;
            if (!snapOn) return { x, y, snapped: false };
            let best = null;
            const radius = getSnapRadiusModel();
            let bestD = radius;
            paths.forEach((p, pi) => {
                if (!p.points || p.hidden) return;
                p.points.forEach((pt, pti) => {
                    if (pi === excludePathIdx && pti === excludePointIdx) return;
                    const d = Math.hypot(pt.x - x, pt.y - y);
                    if (d < bestD) {
                        bestD = d;
                        best = { x: pt.x, y: pt.y };
                    }
                });
            });
            // Also snap to the earlier points of the line being drawn now — but never to its own moving tip
            // (the last point just follows the pointer; snapping to it made the line end stick / jump)
            if (currentPath && currentPath.length > 1) {
                for (let pti = 0; pti < currentPath.length - 1; pti++) {
                    if (pti === excludePointIdx && excludePathIdx === -1) continue;
                    const pt = currentPath[pti];
                    const d = Math.hypot(pt.x - x, pt.y - y);
                    if (d < bestD) {
                        bestD = d;
                        best = { x: pt.x, y: pt.y };
                    }
                }
            }
            if (best) return { x: best.x, y: best.y, snapped: true };
            return { x, y, snapped: false };
        }

        // Green ring that shows where the pointer will snap BEFORE you click / release
        function setSnapIndicator(pt) {
            const key = pt ? (Math.round(pt.x * 10) + ',' + Math.round(pt.y * 10)) : '';
            if (key === snapIndicatorKey) return false;
            snapIndicatorKey = key;
            snapIndicator = pt ? { x: pt.x, y: pt.y } : null;
            return true;
        }

        function updateSnapHover(e) {
            if (e.touches || !drawModeOn || eraseModeOn || drawingLockOn || isDrawing) return;
            const style = roadStyles[document.getElementById('roadType').value];
            if (!style || style.isFreehand) { if (setSnapIndicator(null)) redrawAll(); return; }
            const coord = getCoordinates(e);
            const sn = magneticSnapPoint(coord.x - globalDrawingTranslateX, coord.y - globalDrawingTranslateY, -1, -1, isSnapBypassEvent(e));
            if (setSnapIndicator(sn.snapped ? sn : null)) redrawAll();
        }

        // Hit-test a vertex (node) within 12px
        function nodeHitTest(mx, my) {
            let best = null;
            let bestD = MAGNETIC_SNAP_PX + 2;
            const searchIdxs = selectedPathIndices.length ? selectedPathIndices : paths.map((_, i) => i);
            searchIdxs.forEach(pi => {
                const p = paths[pi];
                if (!p || !p.points) return;
                p.points.forEach((pt, pti) => {
                    const d = Math.hypot(pt.x - mx, pt.y - my);
                    if (d < bestD) {
                        bestD = d;
                        best = { pathIndex: pi, pointIndex: pti };
                    }
                });
            });
            return best;
        }

        function enableNodeEditMode() {
            if (drawingLockOn) {
                showToast('Drawing locked — unlock to edit nodes');
                hidePathContextMenu();
                return;
            }
            if (!selectedPathIndices.length) {
                showToast('Select a line / polygon first');
                hidePathContextMenu();
                return;
            }
            nodeEditMode = true;
            activeNode = null;
            hidePathContextMenu();
            showToast('Node edit ON — drag any vertex. Other nodes stay fixed. Snap 12px.');
            redrawAll();
        }

        function disableNodeEditMode() {
            nodeEditMode = false;
            activeNode = null;
            isDraggingNode = false;
            nodeDragSnapshot = null;
        }

        function applyFillToSelectedPaths() {
            if (!selectedPathIndices.length) {
                showToast('Select a polygon / shape first');
                hidePathContextMenu();
                return;
            }
            const fill = getActivePolygonFill() || document.getElementById('polygonFillColor').value || '#90EE90';
            selectedPathIndices.forEach(i => {
                if (!paths[i]) return;
                paths[i].fillColor = fill;
                // Ensure closed for multi-point shapes
                const pts = paths[i].points;
                if (pts && pts.length >= 3) {
                    const f = pts[0], l = pts[pts.length - 1];
                    if (Math.hypot(f.x - l.x, f.y - l.y) > 1) {
                        pts.push({ x: f.x, y: f.y });
                    }
                    paths[i].closed = true;
                }
            });
            hidePathContextMenu();
            redrawAll();
            showToast('Fill applied');
        }

        function clearFillOnSelectedPaths() {
            if (!selectedPathIndices.length) {
                hidePathContextMenu();
                return;
            }
            selectedPathIndices.forEach(i => {
                if (paths[i]) paths[i].fillColor = null;
            });
            hidePathContextMenu();
            redrawAll();
            showToast('Fill removed');
        }

        function getGroupMembers(idx) {
            if (idx < 0 || idx >= paths.length) return [idx];
            const gid = paths[idx].groupId;
            if (!gid) return [idx];
            const members = [];
            paths.forEach((p, i) => { if (p.groupId === gid) members.push(i); });
            return members.length ? members : [idx];
        }

        // ================= MIXED SELECTION (lines + symbols/text together) =================
        // coSelItems = symbols / text boxes / QR selected TOGETHER with drawings (marquee, Select All).
        // They move, rotate and scale as one block with the lines (blue box + green rotate dot).
        let coSelItems = [];
        let coMoveSnap = null, coRotSnap = null, coResizeSnap = null, coDrag = null;

        function itemModelPos(el) {
            const p = getItemPagePos(el);
            return { x: p.x - globalDrawingTranslateX, y: p.y - globalDrawingTranslateY };
        }
        function setItemModelPos(el, x, y) {
            el.style.left = (x + globalDrawingTranslateX) + 'px';
            el.style.top = (y + globalDrawingTranslateY) + 'px';
        }
        function clearCoSel() {
            coSelItems.forEach(el => el.classList.remove('co-selected-item'));
            coSelItems = [];
        }
        function setCoSel(list) {
            clearCoSel();
            document.querySelectorAll('.draggable-item.selected-item').forEach(n => n.classList.remove('selected-item'));
            selectedDraggableItem = null;
            coSelItems = list.filter(el => el && el.isConnected);
            coSelItems.forEach(el => el.classList.add('co-selected-item'));
        }
        function hasMixedSelection() {
            return selectedPathIndices.length > 0 || coSelItems.length > 1;
        }
        function getCoItemBox(el) {
            const b = getElementPageBox(el);
            return { x: b.x - globalDrawingTranslateX, y: b.y - globalDrawingTranslateY, w: b.w, h: b.h };
        }
        function snapCoMove() {
            coMoveSnap = coSelItems.map(el => { const p = itemModelPos(el); return { el: el, x: p.x, y: p.y }; });
        }
        function applyCoMove(dx, dy) {
            if (!coMoveSnap) return;
            coMoveSnap.forEach(s => setItemModelPos(s.el, s.x + dx, s.y + dy));
        }
        function nudgeCoItems(dx, dy) {
            coSelItems.forEach(el => { const p = itemModelPos(el); setItemModelPos(el, p.x + dx, p.y + dy); });
        }
        function snapCoRotate() {
            coRotSnap = coSelItems.map(el => { const p = itemModelPos(el); return { el: el, x: p.x, y: p.y, deg: getItemRotationDeg(el) }; });
        }
        function applyCoRotate(cx, cy, angleRad) {
            if (!coRotSnap) return;
            const deg = angleRad * 180 / Math.PI;
            coRotSnap.forEach(s => {
                const np = rotatePointAround({ x: s.x, y: s.y }, cx, cy, angleRad);
                setItemModelPos(s.el, np.x, np.y);
                applyItemRotation(s.el, s.deg + deg);
            });
        }
        function snapCoResize() {
            coResizeSnap = coSelItems.map(el => { const p = itemModelPos(el); return { el: el, x: p.x, y: p.y }; });
        }
        function applyCoResize(b0, newX, newY, sx, sy) {
            if (!coResizeSnap) return;
            coResizeSnap.forEach(s => setItemModelPos(s.el, newX + (s.x - b0.x) * sx, newY + (s.y - b0.y) * sy));
        }
        /** Dragging one co-selected symbol drags the whole selection (other symbols + lines) */
        function prepCoDrag(el) {
            coDrag = null;
            if (!el || coSelItems.indexOf(el) < 0 || !(coSelItems.length > 1 || selectedPathIndices.length)) return;
            const p = getItemPagePos(el);
            coDrag = {
                el: el, x0: p.x, y0: p.y,
                others: coSelItems.filter(o => o !== el).map(o => { const q = getItemPagePos(o); return { el: o, x: q.x, y: q.y }; }),
                pathSnap: selectedPathIndices.length ? deepClonePaths(paths) : null
            };
        }
        function propagateCoDrag() {
            if (!coDrag || draggedElement !== coDrag.el) return;
            const dx = (parseFloat(coDrag.el.style.left) || 0) - coDrag.x0;
            const dy = (parseFloat(coDrag.el.style.top) || 0) - coDrag.y0;
            coDrag.others.forEach(o => {
                o.el.style.left = (o.x + dx) + 'px';
                o.el.style.top = (o.y + dy) + 'px';
            });
            if (coDrag.pathSnap) {
                paths = deepClonePaths(coDrag.pathSnap);
                applyPathMoveDelta(dx, dy);
                redrawAll();
            }
        }

        function clearPathSelection() {
            clearCoSel();
            selectedPathIndices = [];
            disableNodeEditMode();
            hidePathContextMenu();
            redrawAll();
        }

        function selectPathAt(mx, my, additive) {
            const hit = pathHitTest(mx, my);
            if (hit < 0) {
                if (!additive) clearPathSelection();
                return;
            }
            const members = getGroupMembers(hit);
            if (additive) {
                const already = members.every(i => selectedPathIndices.includes(i));
                if (already) {
                    selectedPathIndices = selectedPathIndices.filter(i => !members.includes(i));
                } else {
                    members.forEach(i => {
                        if (!selectedPathIndices.includes(i)) selectedPathIndices.push(i);
                    });
                }
            } else {
                selectedPathIndices = members.slice();
            }
            hidePathContextMenu();
            redrawAll();
        }

        function showPathContextMenu(clientX, clientY) {
            const menu = document.getElementById('pathContextMenu');
            if (!menu) return;
            const groupBtn = document.getElementById('ctxGroupBtn');
            const ungroupBtn = document.getElementById('ctxUngroupBtn');
            const canGroup = selectedPathIndices.length >= 2;
            const canUngroup = selectedPathIndices.some(i => paths[i] && paths[i].groupId);
            if (groupBtn) groupBtn.classList.toggle('disabled', !canGroup);
            if (ungroupBtn) ungroupBtn.classList.toggle('disabled', !canUngroup);
            menu.classList.add('open');
            // Position after open so we can measure real size; keep fully on screen
            menu.style.left = '0px';
            menu.style.top = '0px';
            menu.style.maxHeight = '';
            menu.style.overflowY = '';
            const pad = 8;
            const mw = menu.offsetWidth || 240;
            const mh = menu.offsetHeight || 320;
            const maxH = Math.max(160, window.innerHeight - pad * 2);
            let left = clientX;
            let top = clientY;
            if (left + mw > window.innerWidth - pad) left = window.innerWidth - mw - pad;
            if (left < pad) left = pad;
            if (mh > maxH) {
                menu.style.maxHeight = maxH + 'px';
                menu.style.overflowY = 'auto';
            }
            const useH = Math.min(mh, maxH);
            if (top + useH > window.innerHeight - pad) top = window.innerHeight - useH - pad;
            if (top < pad) top = pad;
            menu.style.left = left + 'px';
            menu.style.top = top + 'px';
        }

        function hidePathContextMenu() {
            document.getElementById('pathContextMenu').classList.remove('open');
        }

        function pathIntersectsRect(path, rx0, ry0, rx1, ry1) {
            if (!path || !path.points || path.points.length < 2) return false;
            const minX = Math.min(rx0, rx1), maxX = Math.max(rx0, rx1);
            const minY = Math.min(ry0, ry1), maxY = Math.max(ry0, ry1);
            for (let i = 0; i < path.points.length; i++) {
                const pt = path.points[i];
                if (pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY) return true;
            }
            for (let i = 0; i < path.points.length - 1; i++) {
                const a = path.points[i], b = path.points[i + 1];
                // sample midpoint
                const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
                if (mx >= minX && mx <= maxX && my >= minY && my <= maxY) return true;
                if (distPointToSeg((minX + maxX) / 2, (minY + maxY) / 2, a.x, a.y, b.x, b.y) < 8) {
                    // segment crosses center region roughly
                }
                // any endpoint already checked; also check if segment crosses rect edges simply via bbox overlap
                const segMinX = Math.min(a.x, b.x), segMaxX = Math.max(a.x, b.x);
                const segMinY = Math.min(a.y, b.y), segMaxY = Math.max(a.y, b.y);
                if (segMaxX >= minX && segMinX <= maxX && segMaxY >= minY && segMinY <= maxY) return true;
            }
            return false;
        }

        function selectPathsInMarquee(x0, y0, x1, y1, additive) {
            const hits = [];
            paths.forEach((p, i) => {
                if (pathIntersectsRect(p, x0, y0, x1, y1)) hits.push(i);
            });
            // expand to full groups
            const expanded = new Set();
            hits.forEach(i => getGroupMembers(i).forEach(m => expanded.add(m)));
            if (additive) {
                expanded.forEach(i => {
                    if (!selectedPathIndices.includes(i)) selectedPathIndices.push(i);
                });
            } else {
                selectedPathIndices = Array.from(expanded);
            }
            // symbols / text / QR whose centre is inside the box join the selection
            const rx0 = Math.min(x0, x1), rx1 = Math.max(x0, x1), ry0 = Math.min(y0, y1), ry1 = Math.max(y0, y1);
            const itemHits = Array.from(itemContainer.querySelectorAll(':scope > .draggable-item')).filter(el => {
                if (el.style.display === 'none') return false;
                const p = itemModelPos(el);
                return p.x >= rx0 && p.x <= rx1 && p.y >= ry0 && p.y <= ry1;
            });
            const merged = additive ? Array.from(new Set(coSelItems.concat(itemHits))) : itemHits;
            if (merged.length === 1 && !selectedPathIndices.length) {
                clearCoSel();
                selectItemElement(merged[0]);        // a single symbol keeps its own handles
            } else {
                setCoSel(merged);
            }
            redrawAll();
            const nTot = selectedPathIndices.length + coSelItems.length;
            if (nTot > 1 || selectedPathIndices.length) {
                showToast(nTot + ' selected — drag to move, green dot to rotate, blue corners to scale');
            }
        }

        function groupSelectedPaths() {
            if (selectedPathIndices.length < 2) {
                showToast('Select 2+ drawings first (drag-select or Ctrl+Click)');
                return;
            }
            const gid = nextGroupId++;
            // expand selection to include any existing group members
            const all = new Set();
            selectedPathIndices.forEach(i => getGroupMembers(i).forEach(m => all.add(m)));
            selectedPathIndices = Array.from(all);
            selectedPathIndices.forEach(i => {
                if (paths[i]) paths[i].groupId = gid;
            });
            showToast('Grouped (' + selectedPathIndices.length + '). Drag any one to move all together.');
            hidePathContextMenu();
            redrawAll();
        }

        function ungroupSelectedPaths() {
            let changed = false;
            const all = new Set();
            selectedPathIndices.forEach(i => getGroupMembers(i).forEach(m => all.add(m)));
            all.forEach(i => {
                if (paths[i] && paths[i].groupId) {
                    delete paths[i].groupId;
                    changed = true;
                }
            });
            selectedPathIndices = Array.from(all);
            if (changed) showToast('Ungrouped — each drawing is separate again');
            else showToast('No group on selection');
            hidePathContextMenu();
            redrawAll();
        }

        function startMoveSelectedPaths() {
            if (!selectedPathIndices.length) {
                showToast('Select drawings first (drag box or Ctrl+Click)');
                return;
            }
            // expand to full group
            const all = new Set();
            selectedPathIndices.forEach(i => getGroupMembers(i).forEach(m => all.add(m)));
            selectedPathIndices = Array.from(all);
            isMovingSelectedPaths = true;
            pathMoveSnapshot = deepClonePaths(paths); snapCoMove();
            hidePathContextMenu();
            showToast('Drag on the map to move all ' + selectedPathIndices.length + ' together');
            canvas.style.cursor = 'move';
            redrawAll();
        }

        function deleteSelectedPaths() {
            if (coSelItems.length) { coSelItems.forEach(el => el.remove()); coSelItems = []; }
            if (!selectedPathIndices.length) { redrawAll(); return; }
            const toDelete = new Set(selectedPathIndices);
            paths = paths.filter((_, i) => !toDelete.has(i));
            selectedPathIndices = [];
            lastActionType = 'draw';
            hidePathContextMenu();
            redrawAll();
            showToast('Deleted selected line(s)');
        }

        /** Expand selection to full groups; return sorted unique indices */
        function getExpandedSelectedPathIndices() {
            const all = new Set();
            (selectedPathIndices || []).forEach(i => {
                if (paths[i]) getGroupMembers(i).forEach(m => all.add(m));
            });
            return Array.from(all).filter(i => paths[i]).sort((a, b) => a - b);
        }

        /** Default stack level: dual-line roads = 0, everything else (line/stream/plot) = 10 */
        function isDualLineRoadPath(p) {
            if (!p) return false;
            const st = roadStyles[p.type];
            return !!(st && (st.isRoad || st.isRailway) && (st.innerWidth > 0 || st.isRailway));
        }
        function getPathZIndex(p) {
            if (!p) return 0;
            if (typeof p.zIndex === 'number' && isFinite(p.zIndex)) return p.zIndex;
            return isDualLineRoadPath(p) ? 0 : 10;
        }
        function maxPathZIndex() {
            let m = 0;
            paths.forEach(p => { m = Math.max(m, getPathZIndex(p)); });
            return m;
        }
        function minPathZIndex() {
            let m = 0;
            paths.forEach(p => { m = Math.min(m, getPathZIndex(p)); });
            return m;
        }

        /**
         * Layer order via zIndex so line/stream can go under or over roads
         * while dual-line roads still use two-pass drawing for clean junctions.
         */
        function bringSelectedPathsToFront() {
            const sel = getExpandedSelectedPathIndices();
            if (!sel.length) {
                showToast('Select a road or line first');
                return false;
            }
            const z = maxPathZIndex() + 1;
            sel.forEach(i => { if (paths[i]) paths[i].zIndex = z; });
            lastActionType = 'draw';
            hidePathContextMenu();
            redrawAll();
            showToast('⬆️ Brought to front');
            return true;
        }

        function sendSelectedPathsToBack() {
            const sel = getExpandedSelectedPathIndices();
            if (!sel.length) {
                showToast('Select a road or line first');
                return false;
            }
            // Put under the lowest existing layer (roads are usually 0)
            const z = minPathZIndex() - 1;
            sel.forEach(i => { if (paths[i]) paths[i].zIndex = z; });
            lastActionType = 'draw';
            hidePathContextMenu();
            redrawAll();
            showToast('⬇️ Sent to back (under roads)');
            return true;
        }

        function bringSelectedPathsForward() {
            const sel = getExpandedSelectedPathIndices();
            if (!sel.length) {
                showToast('Select a road or line first');
                return false;
            }
            // Move one step above the next higher non-selected layer
            const otherZs = [];
            paths.forEach((p, i) => {
                if (!sel.includes(i)) otherZs.push(getPathZIndex(p));
            });
            const cur = Math.max(...sel.map(i => getPathZIndex(paths[i])));
            const higher = otherZs.filter(z => z > cur).sort((a, b) => a - b);
            const newZ = higher.length ? higher[0] + 1 : cur + 1;
            sel.forEach(i => { if (paths[i]) paths[i].zIndex = newZ; });
            lastActionType = 'draw';
            hidePathContextMenu();
            redrawAll();
            showToast('⬆️ Brought forward');
            return true;
        }

        function sendSelectedPathsBackward() {
            const sel = getExpandedSelectedPathIndices();
            if (!sel.length) {
                showToast('Select a road or line first');
                return false;
            }
            const otherZs = [];
            paths.forEach((p, i) => {
                if (!sel.includes(i)) otherZs.push(getPathZIndex(p));
            });
            const cur = Math.min(...sel.map(i => getPathZIndex(paths[i])));
            const lower = otherZs.filter(z => z < cur).sort((a, b) => b - a);
            const newZ = lower.length ? lower[0] - 1 : cur - 1;
            sel.forEach(i => { if (paths[i]) paths[i].zIndex = newZ; });
            lastActionType = 'draw';
            hidePathContextMenu();
            redrawAll();
            showToast('⬇️ Sent backward');
            return true;
        }

        /** Arrange menu: path order if drawings selected, else symbol/text order */
        function arrangeBringToFront() {
            if (selectedPathIndices && selectedPathIndices.length) {
                bringSelectedPathsToFront();
                return;
            }
            bringSelectedToFront();
        }
        function arrangeBringForward() {
            if (selectedPathIndices && selectedPathIndices.length) {
                bringSelectedPathsForward();
                return;
            }
            bringSelectedForward();
        }
        function arrangeSendBackward() {
            if (selectedPathIndices && selectedPathIndices.length) {
                sendSelectedPathsBackward();
                return;
            }
            sendSelectedBackward();
        }
        function arrangeSendToBack() {
            if (selectedPathIndices && selectedPathIndices.length) {
                sendSelectedPathsToBack();
                return;
            }
            sendSelectedToBack();
        }

        window.bringSelectedPathsToFront = bringSelectedPathsToFront;
        window.sendSelectedPathsToBack = sendSelectedPathsToBack;
        window.bringSelectedPathsForward = bringSelectedPathsForward;
        window.sendSelectedPathsBackward = sendSelectedPathsBackward;
        window.arrangeBringToFront = arrangeBringToFront;
        window.arrangeBringForward = arrangeBringForward;
        window.arrangeSendBackward = arrangeSendBackward;
        window.arrangeSendToBack = arrangeSendToBack;


        function applyPathMoveDelta(dx, dy) {
            const moved = new Set();
            selectedPathIndices.forEach(i => {
                const members = getGroupMembers(i);
                members.forEach(mi => {
                    if (moved.has(mi) || !paths[mi]) return;
                    moved.add(mi);
                    paths[mi].points.forEach(pt => {
                        pt.x += dx;
                        pt.y += dy;
                    });
                });
            });
        }

        function getSelectionBounds() {
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            let any = false;
            selectedPathIndices.forEach(i => {
                const p = paths[i];
                if (!p || !p.points) return;
                p.points.forEach(pt => {
                    any = true;
                    if (pt.x < minX) minX = pt.x;
                    if (pt.y < minY) minY = pt.y;
                    if (pt.x > maxX) maxX = pt.x;
                    if (pt.y > maxY) maxY = pt.y;
                });
            });
            coSelItems.forEach(el => {
                const ib = getCoItemBox(el);
                any = true;
                if (ib.x < minX) minX = ib.x;
                if (ib.y < minY) minY = ib.y;
                if (ib.x + ib.w > maxX) maxX = ib.x + ib.w;
                if (ib.y + ib.h > maxY) maxY = ib.y + ib.h;
            });
            if (!any) return null;
            const pad = 6;
            return { x: minX - pad, y: minY - pad, w: (maxX - minX) + pad * 2, h: (maxY - minY) + pad * 2 };
        }

        function getResizeHandles(b) {
            if (!b) return [];
            const x = b.x, y = b.y, w = b.w, h = b.h, mx = x + w / 2, my = y + h / 2;
            const hs = handleSizeModel();
            const list = [
                { id: 'nw', x: x, y: y },
                { id: 'ne', x: x + w, y: y },
                { id: 'se', x: x + w, y: y + h },
                { id: 'sw', x: x, y: y + h }
            ];
            // Edge handles only when the box is big enough in that direction — on a thin straight line
            // they would sit ON the line and steal the click that should move it.
            if (h >= hs * 3 && w >= hs * 2) { list.push({ id: 'n', x: mx, y: y }); list.push({ id: 's', x: mx, y: y + h }); }
            if (w >= hs * 3 && h >= hs * 2) { list.push({ id: 'e', x: x + w, y: my }); list.push({ id: 'w', x: x, y: my }); }
            return list;
        }

        function hitTestResizeHandle(mx, my) {
            const b = getSelectionBounds();
            if (!b) return null;
            const hs = handleSizeModel() + 4 / selScreenK();
            const handles = getResizeHandles(b);
            for (let i = 0; i < handles.length; i++) {
                const h = handles[i];
                if (Math.abs(mx - h.x) <= hs && Math.abs(my - h.y) <= hs) return h.id;
            }
            return null;
        }

        function drawSelectionBoxAndHandles(pCtx) {
            const b = getSelectionBounds();
            if (!b) return;
            pCtx.save();
            pCtx.strokeStyle = '#1a73e8';
            pCtx.lineWidth = 1.5;
            pCtx.setLineDash([5, 4]);
            pCtx.strokeRect(b.x, b.y, b.w, b.h);
            pCtx.setLineDash([]);
            const handles = getResizeHandles(b);
            handles.forEach(h => {
                pCtx.fillStyle = '#ffffff';
                pCtx.strokeStyle = '#1a73e8';
                pCtx.lineWidth = 1.5;
                pCtx.beginPath();
                const hsz = handleSizeModel();
                pCtx.rect(h.x - hsz / 2, h.y - hsz / 2, hsz, hsz);
                pCtx.fill();
                pCtx.stroke();
            });
            // Rotate handle (circle above top-center) + stem
            const rh = getRotateHandlePoint(b);
            if (rh) {
                const topMid = { x: b.x + b.w / 2, y: b.y };
                pCtx.strokeStyle = '#34a853';
                pCtx.lineWidth = 1.5;
                pCtx.beginPath();
                pCtx.moveTo(topMid.x, topMid.y);
                pCtx.lineTo(rh.x, rh.y);
                pCtx.stroke();
                // green rotate dot
                pCtx.fillStyle = '#34a853';
                pCtx.strokeStyle = '#ffffff';
                pCtx.lineWidth = 2;
                pCtx.beginPath();
                pCtx.arc(rh.x, rh.y, handleSizeModel() / 2 + 3 / selScreenK(), 0, Math.PI * 2);
                pCtx.fill();
                pCtx.stroke();
                // small arc icon hint
                pCtx.strokeStyle = '#ffffff';
                pCtx.lineWidth = 1.5;
                pCtx.beginPath();
                pCtx.arc(rh.x, rh.y, 3.2, -Math.PI * 0.7, Math.PI * 0.4);
                pCtx.stroke();
            }
            pCtx.restore();
        }

        function applySelectionScaleFromHandle(mx, my) {
            if (!resizeStartBounds || !resizePathSnapshot || !resizeHandleId) return;
            const b0 = resizeStartBounds;
            let newX = b0.x, newY = b0.y, newW = b0.w, newH = b0.h;
            const id = resizeHandleId;
            // Fixed opposite edge / corner
            if (id.indexOf('w') >= 0) { newX = mx; newW = (b0.x + b0.w) - mx; }
            if (id.indexOf('e') >= 0) { newW = mx - b0.x; }
            if (id.indexOf('n') >= 0) { newY = my; newH = (b0.y + b0.h) - my; }
            if (id.indexOf('s') >= 0) { newH = my - b0.y; }
            // Corner: uniform scale (Google Slides-like) using average factor
            const isCorner = (id === 'nw' || id === 'ne' || id === 'sw' || id === 'se');
            if (isCorner && b0.w > 1 && b0.h > 1) {
                let sx = newW / b0.w, sy = newH / b0.h;
                // Keep sign for flip. Scale follows the LONGER side of the box — on a thin straight line the
                // tiny height used to explode the average (line suddenly 5x longer)
                const s = (b0.w >= b0.h) ? Math.abs(sx) : Math.abs(sy);
                sx = Math.sign(sx) * s;
                sy = Math.sign(sy) * s;
                if (id === 'se') { newW = b0.w * sx; newH = b0.h * sy; }
                if (id === 'sw') { newW = b0.w * sx; newH = b0.h * sy; newX = (b0.x + b0.w) - newW; }
                if (id === 'ne') { newW = b0.w * sx; newH = b0.h * sy; newY = (b0.y + b0.h) - newH; }
                if (id === 'nw') { newW = b0.w * sx; newH = b0.h * sy; newX = (b0.x + b0.w) - newW; newY = (b0.y + b0.h) - newH; }
            }
            if (Math.abs(newW) < 8) newW = Math.sign(newW) * 8 || 8;
            if (Math.abs(newH) < 8) newH = Math.sign(newH) * 8 || 8;
            const sx = newW / b0.w;
            const sy = newH / b0.h;
            // Map snapshot points into new box
            selectedPathIndices.forEach(i => {
                const src = resizePathSnapshot[i];
                if (!src || !src.points || !paths[i]) return;
                paths[i].points = src.points.map(pt => ({
                    x: newX + (pt.x - b0.x) * sx,
                    y: newY + (pt.y - b0.y) * sy
                }));
                if (src.bend > 0) paths[i].bend = Math.max(1, src.bend * (Math.abs(sx) + Math.abs(sy)) / 2);
            });
            applyCoResize(b0, newX, newY, sx, sy);
        }

        function selectAllPaths() {
            finishActiveMultiVertexPath();
            drawModeOn = false;
            eraseModeOn = false;
            textToolActive = false;
            offSubMode = 'items';
            selectedPathIndices = paths.map((_, i) => i);
            selectItemElement(null);
            setCoSel(Array.from(itemContainer.querySelectorAll(':scope > .draggable-item')));
            updateToolButtonsUI();
            redrawAll();
            if (selectedPathIndices.length || coSelItems.length) {
                showToast((selectedPathIndices.length + coSelItems.length) + ' selected (lines + symbols) — drag, rotate with green dot, scale with blue corners');
            } else {
                showToast('Nothing on the page');
            }
        }

        function fitSelectionToPage() {
            if (!selectedPathIndices.length) {
                showToast('Select drawings first');
                return;
            }
            const b = getSelectionBounds();
            if (!b || b.w < 1) return;
            const margin = 40;
            const targetW = pageTargetWidth - margin * 2;
            const scale = targetW / b.w;
            const newW = b.w * scale;
            const newH = b.h * scale;
            const newX = (pageTargetWidth - newW) / 2;
            const newY = Math.max(margin, (pageTargetHeight - newH) / 2);
            const snapshot = deepClonePaths(paths);
            selectedPathIndices.forEach(i => {
                const src = snapshot[i];
                if (!src || !src.points || !paths[i]) return;
                paths[i].points = src.points.map(pt => ({
                    x: newX + (pt.x - b.x) * scale,
                    y: newY + (pt.y - b.y) * scale
                }));
                if (src.bend > 0) paths[i].bend = Math.max(1, src.bend * scale);
            });
            lastActionType = 'draw';
            hidePathContextMenu();
            redrawAll();
            showToast('Fitted selection to page width');
        }

        // ================= DUPLICATE SELECTION (Ctrl+D) =================
        function duplicateSelectedPaths() {
            const sel = getExpandedSelectedPathIndices ? getExpandedSelectedPathIndices() : selectedPathIndices.slice();
            if (!sel.length) {
                // Also try duplicating selected item
                if (selectedDraggableItem) {
                    duplicateSelectedItem();
                    return;
                }
                showToast('Select drawings or a symbol first');
                return;
            }
            const offset = 18;
            const oldToNew = {};
            const newIndices = [];
            const groupMap = {};
            sel.forEach(i => {
                const src = paths[i];
                if (!src || !src.points) return;
                const clone = {
                    type: src.type,
                    points: src.points.map(pt => ({ x: pt.x + offset, y: pt.y + offset })),
                    fillColor: src.fillColor || null
                };
                if (src.centerLine) clone.centerLine = true;
                if (src.closed) clone.closed = true;
                if (typeof src.zIndex === 'number') clone.zIndex = src.zIndex;
                if (src.hidden) clone.hidden = true;
                if (src.bend > 0) clone.bend = src.bend;
                if (src.groupId != null) {
                    if (!groupMap[src.groupId]) groupMap[src.groupId] = nextGroupId++;
                    clone.groupId = groupMap[src.groupId];
                }
                paths.push(clone);
                newIndices.push(paths.length - 1);
            });
            if (!newIndices.length) {
                showToast('Nothing to duplicate');
                return;
            }
            selectedPathIndices = newIndices;
            lastActionType = 'draw';
            hidePathContextMenu();
            redrawAll();
            refreshLayerList();
            showToast('Duplicated ' + newIndices.length + ' drawing(s) — drag to place');
        }

        function duplicateSelectedItem() {
            const el = selectedDraggableItem;
            if (!el) {
                showToast('Select a symbol or text first');
                return;
            }
            const clone = el.cloneNode(true);
            const left = parseFloat(el.style.left) || 0;
            const top = parseFloat(el.style.top) || 0;
            clone.style.left = (left + 24) + 'px';
            clone.style.top = (top + 24) + 'px';
            clone.classList.remove('selected-item');
            makeElementDraggable(clone);
            clone.querySelectorAll('.editable-label').forEach(span => {
                span.ondblclick = function() { editLabel(this); };
            });
            clone.querySelectorAll('.draggable-text-style').forEach(td => {
                td.dataset.boundEdit = '';
                bindTextBoxEditing(td);
            });
            if (typeof bindItemContextMenu === 'function') bindItemContextMenu(clone);
            itemContainer.appendChild(clone);
            selectItemElement(clone);
            showToast('Symbol duplicated');
            refreshLayerList();
        }

        // ================= PATH SELECTION ROTATE =================
        function getSelectionCenter() {
            const b = getSelectionBounds();
            if (!b) return null;
            return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
        }

        function getRotateHandlePoint(b) {
            if (!b) return null;
            return { x: b.x + b.w / 2, y: b.y - rotateOffsetModel() };
        }

        function hitTestRotateHandle(mx, my) {
            const b = getSelectionBounds();
            if (!b) return false;
            const h = getRotateHandlePoint(b);
            if (!h) return false;
            const r = handleSizeModel() + 6 / selScreenK();
            return Math.hypot(mx - h.x, my - h.y) <= r;
        }

        function rotatePointAround(pt, cx, cy, angleRad) {
            const cos = Math.cos(angleRad), sin = Math.sin(angleRad);
            const dx = pt.x - cx, dy = pt.y - cy;
            return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
        }

        function applySelectionRotate(angleRad) {
            if (!rotateCenter || !rotatePathSnapshot) return;
            const cx = rotateCenter.x, cy = rotateCenter.y;
            selectedPathIndices.forEach(i => {
                const src = rotatePathSnapshot[i];
                if (!src || !src.points || !paths[i]) return;
                paths[i].points = src.points.map(pt => rotatePointAround(pt, cx, cy, angleRad));
            });
            applyCoRotate(cx, cy, angleRad);
        }

        function rotateSelectedPathsByDegrees(deg) {
            const sel = getExpandedSelectedPathIndices ? getExpandedSelectedPathIndices() : selectedPathIndices.slice();
            if (!sel.length && !coSelItems.length) {
                showToast('Select drawings first');
                return;
            }
            selectedPathIndices = sel;
            const c = getSelectionCenter();
            if (!c) return;
            const angleRad = (deg * Math.PI) / 180;
            const snap = deepClonePaths(paths);
            snapCoRotate();
            applyCoRotate(c.x, c.y, angleRad);
            selectedPathIndices.forEach(i => {
                const src = snap[i];
                if (!src || !src.points || !paths[i]) return;
                paths[i].points = src.points.map(pt => rotatePointAround(pt, c.x, c.y, angleRad));
            });
            lastActionType = 'draw';
            hidePathContextMenu();
            redrawAll();
            showToast('Rotated ' + deg + '°');
        }

        // ================= SIMPLE LAYER LIST =================
        function pathTypeLabel(p) {
            if (!p) return 'Drawing';
            const key = p.type || '';
            const labels = {
                nh: 'NH Road', sh: 'SH Road', pwd: 'PWD Road', panchayat: 'Panchayat',
                mud: 'Mud Road', railway: 'Railway', line: 'Line', stream: 'Stream',
                polygon: 'Polygon', freehand: 'Freehand', arrow: 'Arrow', custom: 'Custom Road'
            };
            if (labels[key]) return labels[key];
            if (key.indexOf('custom') === 0) return 'Custom Road';
            if (roadStyles && roadStyles[key] && roadStyles[key].label) return roadStyles[key].label;
            return key || 'Drawing';
        }

        function refreshLayerList() {
            const list = document.getElementById('layerListPanel');
            if (!list) return;
            list.innerHTML = '';
            // Paths (top of stack = end of array, show reverse for "top first")
            const pathOrder = paths.map((_, i) => i).reverse();
            pathOrder.forEach(i => {
                const p = paths[i];
                if (!p) return;
                const row = document.createElement('div');
                row.className = 'layer-row' + (selectedPathIndices.includes(i) ? ' active' : '');
                row.dataset.pathIndex = String(i);
                const label = pathTypeLabel(p) + (p.groupId != null ? ' 🔗' : '');
                const hidden = !!p.hidden;
                row.innerHTML =
                    '<button type="button" class="layer-vis" title="Show/Hide">' + (hidden ? '🙈' : '👁') + '</button>' +
                    '<span class="layer-name" title="Click to select">' + label + '</span>' +
                    '<button type="button" class="layer-del" title="Delete">✕</button>';
                row.querySelector('.layer-name').onclick = function(ev) {
                    ev.stopPropagation();
                    selectedPathIndices = getGroupMembers(i);
                    selectItemElement(null);
                    redrawAll();
                    refreshLayerList();
                    showToast(selectedPathIndices.length + ' selected');
                };
                row.querySelector('.layer-vis').onclick = function(ev) {
                    ev.stopPropagation();
                    paths[i].hidden = !paths[i].hidden;
                    redrawAll();
                    refreshLayerList();
                };
                row.querySelector('.layer-del').onclick = function(ev) {
                    ev.stopPropagation();
                    selectedPathIndices = getGroupMembers(i);
                    deleteSelectedPaths();
                    refreshLayerList();
                };
                list.appendChild(row);
            });
            // Items
            listLayerItems().forEach((el, idx) => {
                const row = document.createElement('div');
                row.className = 'layer-row' + (el === selectedDraggableItem ? ' active' : '');
                const nameEl = el.querySelector('.editable-label, .draggable-text-style');
                let name = (nameEl && (nameEl.textContent || nameEl.innerText)) || 'Symbol/Text';
                name = String(name).trim().slice(0, 22) || 'Symbol/Text';
                const hidden = el.style.display === 'none';
                row.innerHTML =
                    '<button type="button" class="layer-vis" title="Show/Hide">' + (hidden ? '🙈' : '👁') + '</button>' +
                    '<span class="layer-name" title="Click to select">📦 ' + name + '</span>' +
                    '<button type="button" class="layer-del" title="Delete">✕</button>';
                row.querySelector('.layer-name').onclick = function(ev) {
                    ev.stopPropagation();
                    selectedPathIndices = [];
                    selectItemElement(el);
                    redrawAll();
                    refreshLayerList();
                };
                row.querySelector('.layer-vis').onclick = function(ev) {
                    ev.stopPropagation();
                    el.style.display = (el.style.display === 'none') ? '' : 'none';
                    refreshLayerList();
                };
                row.querySelector('.layer-del').onclick = function(ev) {
                    ev.stopPropagation();
                    selectItemElement(el);
                    deleteSelectedItem();
                    refreshLayerList();
                };
                list.appendChild(row);
            });
            if (!list.children.length) {
                list.innerHTML = '<div class="layer-empty">No layers yet</div>';
            }
        }

        function openHelpModal() {
            openModal('helpModal');
        }

        function openTutorialVideo() {
            const url = 'docs/Location-Map-Studio-Tutorial-EN.mp4';
            window.open(url, '_blank', 'noopener');
        }

        // Canvas right-click / long-press → select + context menu
        function openPathMenuAtEvent(e) {
            if (drawModeOn || eraseModeOn) return false;
            const coord = getCoordinates(e);
            const mx = coord.x - globalDrawingTranslateX;
            const my = coord.y - globalDrawingTranslateY;
            const hit = pathHitTest(mx, my);
            if (hit >= 0) {
                if (!selectedPathIndices.includes(hit)) {
                    selectedPathIndices = getGroupMembers(hit);
                }
                const xy = eventClientXY(e);
                showPathContextMenu(xy.x, xy.y);
                redrawAll();
                return true;
            }
            hidePathContextMenu();
            return false;
        }
        canvas.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            openPathMenuAtEvent(e);
        });
        // Mobile long-press (~0.55s) opens path menu
        let longPressTimer = null;
        let longPressStart = null;
        canvas.addEventListener('touchstart', function(e) {
            if (currentDeviceMode !== 'mobile') return;
            if (!e.touches || e.touches.length !== 1) return;
            longPressStart = { x: e.touches[0].clientX, y: e.touches[0].clientY, e: e };
            clearTimeout(longPressTimer);
            longPressTimer = setTimeout(function() {
                if (!longPressStart) return;
                openPathMenuAtEvent(longPressStart.e);
                longPressStart = null;
            }, 550);
        }, { passive: true });
        canvas.addEventListener('touchmove', function(e) {
            if (!longPressStart || !e.touches || !e.touches[0]) return;
            const dx = e.touches[0].clientX - longPressStart.x;
            const dy = e.touches[0].clientY - longPressStart.y;
            if (Math.hypot(dx, dy) > 12) {
                clearTimeout(longPressTimer);
                longPressStart = null;
            }
        }, { passive: true });
        canvas.addEventListener('touchend', function() {
            clearTimeout(longPressTimer);
            longPressStart = null;
        });

        window.addEventListener('click', (e) => {
            if (!e.target.closest('#pathContextMenu')) hidePathContextMenu();
            if (!e.target.closest('#itemContextMenu')) hideItemContextMenu();
        });

        // ================= DRAWING & CONNECTOR ENGINE =================
        function getCoordinates(e) {
            const rect = canvas.getBoundingClientRect();
            let clientX, clientY;
            if (e.touches && e.touches.length) {
                clientX = e.touches[0].clientX; clientY = e.touches[0].clientY;
            } else if (e.changedTouches && e.changedTouches.length) {
                clientX = e.changedTouches[0].clientX; clientY = e.changedTouches[0].clientY;
            } else {
                clientX = e.clientX; clientY = e.clientY;
            }
            const rw = rect.width || 1, rh = rect.height || 1;
            return {
                x: (clientX - rect.left) * (canvas.width / rw),
                y: (clientY - rect.top) * (canvas.height / rh)
            };
        }

        function getActivePolygonFill() {
            const enabled = document.getElementById('polygonFillEnabled');
            const colorEl = document.getElementById('polygonFillColor');
            if (enabled && enabled.checked && colorEl) return colorEl.value;
            return null;
        }

        function finishActiveMultiVertexPath() {
            if (multiPointPolyActive && currentPath.length >= 2) {
                const activeType = document.getElementById('roadType').value;
                const style = roadStyles[activeType];
                const nativeMulti = isNativeMultiVertex(style);
                let pts = currentPath.slice();
                // Drop trailing duplicate tip used while drawing
                if (pts.length >= 2) {
                    const a = pts[pts.length - 1], b = pts[pts.length - 2];
                    if (Math.hypot(a.x - b.x, a.y - b.y) < 0.5) pts.pop();
                }
                // Close polygon if first≈last or tool is polygon (only Polyline / Polygon tools — not Bend-mode roads)
                let closed = false;
                if (nativeMulti && pts.length >= 3) {
                    const first = pts[0], last = pts[pts.length - 1];
                    if (Math.hypot(first.x - last.x, first.y - last.y) <= getSnapRadiusModel() + 2) {
                        pts[pts.length - 1] = { x: first.x, y: first.y };
                        closed = true;
                    } else if (style && style.isPolygon) {
                        pts.push({ x: first.x, y: first.y });
                        closed = true;
                    }
                }
                const fill = (closed || (style && style.isPolygon) || (style && style.isBox))
                    ? getActivePolygonFill()
                    : null;
                const newEntry = {
                    type: activeType,
                    points: pts,
                    fillColor: fill,
                    closed: closed,
                    centerLine: isRoadCenterLineEnabled()
                };
                // Bend mode: remember the corner radius so roads / lines keep their smooth valavu
                if (isBendModeOn() && isBendEligibleStyle(style) && !closed && pts.length >= 3) {
                    newEntry.bend = getBendRadiusSetting();
                }
                paths.push(newEntry);
                lastActionType = 'draw';
            }
            multiPointPolyActive = false;
            isDrawing = false;
            currentPath = [];
            activePathIndex = null;
            setSnapIndicator(null);
            redrawAll();
        }

        function startDrawing(e) {
            if (drawingLockOn) {
                if (eraseModeOn) return;
                if (drawModeOn) {
                    showToast('Drawing locked — unlock to draw');
                    return;
                }
            }
            if (eraseModeOn) {
                if (e.target === canvas) startErasing(e);
                return;
            }
            if (!drawModeOn || e.target !== canvas || e.button === 2) return;
            if (e.touches && e.touches.length > 1) return;

            e.preventDefault();
            const coord = getCoordinates(e);
            let targetModelCoord = {
                x: coord.x - globalDrawingTranslateX,
                y: coord.y - globalDrawingTranslateY
            };
            const activeType = document.getElementById('roadType').value;
            const style = roadStyles[activeType];

            // 12px magnetic snap — base/start point locks when snapped (Alt / Ctrl = skip snap for this stroke; Scribble never snaps)
            const snapBypass = isSnapBypassEvent(e) || !!(style && style.isFreehand);
            const snapped = magneticSnapPoint(targetModelCoord.x, targetModelCoord.y, -1, -1, snapBypass);
            targetModelCoord = { x: snapped.x, y: snapped.y };

            // Multi-point Polyline / Curve / Polygon click mode (+ any road / line while "Bend" mode is ON)
            if (style && isMultiVertexStyle(style)) {
                if (!multiPointPolyActive) {
                    multiPointPolyActive = true;
                    isDrawing = true;
                    currentPath = [targetModelCoord, { x: targetModelCoord.x, y: targetModelCoord.y }];
                } else {
                    // Close polygon if near first point (12px)
                    if (currentPath.length >= 3 && isNativeMultiVertex(style)) {
                        const first = currentPath[0];
                        if (Math.hypot(targetModelCoord.x - first.x, targetModelCoord.y - first.y) <= getSnapRadiusModel()) {
                            targetModelCoord = { x: first.x, y: first.y };
                            currentPath[currentPath.length - 1] = targetModelCoord;
                            finishActiveMultiVertexPath();
                            showToast('Polygon closed (snapped to start)');
                            return;
                        }
                    }
                    currentPath[currentPath.length - 1] = targetModelCoord;
                    currentPath.push({ x: targetModelCoord.x, y: targetModelCoord.y });
                }
                redrawAll();
                return;
            }

            isDrawing = true;
            activePathIndex = null;

            // Snap to end of previous road segment of same type (12 screen-px magnetic; Alt / Ctrl = start a separate line)
            if (document.getElementById('straightMode').checked && !snapBypass && paths.length > 0 && !style.isBox && !style.isFreehand) {
                const chainRadius = getSnapRadiusModel();
                for (let i = paths.length - 1; i >= 0; i--) {
                    if (paths[i].type === activeType && !paths[i].hidden && !paths[i].closed && paths[i].points && paths[i].points.length) {
                        let pts = paths[i].points;
                        let lastPt = pts[pts.length - 1];
                        if (Math.hypot(targetModelCoord.x - lastPt.x, targetModelCoord.y - lastPt.y) < chainRadius) {
                            targetModelCoord = { x: lastPt.x, y: lastPt.y };
                            activePathIndex = i;
                            break;
                        }
                    }
                }
            }

            currentPath = [targetModelCoord];
        }


        function constrainAnglePoint(base, tip, stepDeg) {
            // Snap line angle to nearest stepDeg (default 15°) for smooth Google-Slides-like drawing
            const step = (stepDeg || 15) * Math.PI / 180;
            const dx = tip.x - base.x;
            const dy = tip.y - base.y;
            const len = Math.hypot(dx, dy);
            if (len < 0.5) return tip;
            let ang = Math.atan2(dy, dx);
            ang = Math.round(ang / step) * step;
            return { x: base.x + Math.cos(ang) * len, y: base.y + Math.sin(ang) * len };
        }

        function getPageScale() {
            // CSS pixels of a4Page vs internal canvas pixels (handles zoom/pan scale)
            try {
                const r = a4Page.getBoundingClientRect();
                if (r.width > 1 && r.height > 1) {
                    return {
                        sx: r.width / pageTargetWidth,
                        sy: r.height / pageTargetHeight,
                        left: r.left,
                        top: r.top
                    };
                }
            } catch (e) {}
            return { sx: 1, sy: 1, left: 0, top: 0 };
        }

        function clientToPage(clientX, clientY) {
            const s = getPageScale();
            return {
                x: (clientX - s.left) / (s.sx || 1),
                y: (clientY - s.top) / (s.sy || 1)
            };
        }

        function getItemPagePos(item) {
            // Prefer style left/top (logical page px centre). CSS rotate on children
            // must NOT shift the anchor — getBoundingClientRect AABB would drift.
            let left = item.style.left || '';
            let top = item.style.top || '';
            let x, y;
            if (left.includes('%')) x = (parseFloat(left) / 100) * pageTargetWidth;
            else x = parseFloat(left);
            if (top.includes('%')) y = (parseFloat(top) / 100) * pageTargetHeight;
            else y = parseFloat(top);
            if (isFinite(x) && isFinite(y)) return { x, y };
            try {
                const ir = item.getBoundingClientRect();
                if (ir.width > 0 || ir.height > 0) {
                    const c = clientToPage(ir.left + ir.width / 2, ir.top + ir.height / 2);
                    if (isFinite(c.x) && isFinite(c.y)) return c;
                }
            } catch (e) {}
            x = item.offsetLeft + item.offsetWidth / 2;
            y = item.offsetTop + item.offsetHeight / 2;
            return { x, y };
        }

        function getElementPageBox(el) {
            // Page-pixel box of any DOM node inside a4Page
            try {
                const r = el.getBoundingClientRect();
                const tl = clientToPage(r.left, r.top);
                const br = clientToPage(r.right, r.bottom);
                return {
                    x: tl.x,
                    y: tl.y,
                    w: Math.max(1, br.x - tl.x),
                    h: Math.max(1, br.y - tl.y),
                    cx: (tl.x + br.x) / 2,
                    cy: (tl.y + br.y) / 2
                };
            } catch (e) {
                return null;
            }
        }

        function draw(e) {
            if (eraseModeOn) { eraseMove(e); return; }
            if (!drawModeOn) return;
            // Not drawing yet: only show the green snap ring where the pointer would snap
            if (!isDrawing) { updateSnapHover(e); return; }
            if (e.touches && e.touches.length > 1) return;

            e.preventDefault();
            const coord = getCoordinates(e);
            let targetModelCoord = {
                x: coord.x - globalDrawingTranslateX,
                y: coord.y - globalDrawingTranslateY
            };
            const activeType = document.getElementById('roadType').value;
            const style = roadStyles[activeType];
            const multiMode = !!(multiPointPolyActive && style && isMultiVertexStyle(style));

            // Live 12px magnetic snap while moving end point; the moving tip never snaps to itself,
            // base (index 0) stays fixed. Alt / Ctrl = no snap for this stroke. Scribble never snaps.
            const snapBypass = isSnapBypassEvent(e) || !!(style && style.isFreehand);
            const excludeBase = (multiMode && currentPath.length > 2) ? -1 : 0;
            const snapped = magneticSnapPoint(targetModelCoord.x, targetModelCoord.y, -1, excludeBase, snapBypass);
            targetModelCoord = { x: snapped.x, y: snapped.y };
            let showRing = snapped.snapped;

            // Shift = constrain angle to 15° steps (smooth Google Slides-like straight lines)
            if (e.shiftKey && currentPath.length >= 1) {
                const base = multiPointPolyActive
                    ? currentPath[Math.max(0, currentPath.length - 2)]
                    : currentPath[0];
                if (base) { targetModelCoord = constrainAnglePoint(base, targetModelCoord, 15); showRing = false; }
            }
            setSnapIndicator(showRing ? targetModelCoord : null);

            if (multiMode) {
                // Only the moving tip updates; earlier vertices stay steady
                currentPath[currentPath.length - 1] = targetModelCoord;
                redrawAll();
                return;
            }

            if (style && style.isFreehand) {
                currentPath.push(targetModelCoord);
            } else {
                // PERMANENT STRAIGHT: base point currentPath[0] stays fixed; only the end moves
                // → perfect straight segment, hand vibration can never bend the line.
                currentPath = [currentPath[0], targetModelCoord];
            }

            redrawAll();
        }

        function stopDrawing() {
            if (eraseModeOn) { stopErasing(); return; }
            const activeType = document.getElementById('roadType').value;
            const style = roadStyles[activeType];
            if (style && isMultiVertexStyle(style) && multiPointPolyActive) {
                return; // Wait for double-click or Enter
            }

            if (isDrawing && currentPath.length > 1) {
                // Ignore accidental taps / tiny hand-shake strokes (< 3 screen px) — straight tools only
                let tooShort = false;
                if (style && !style.isFreehand && currentPath.length === 2) {
                    const minLen = 3 / getScreenPerModel();
                    tooShort = Math.hypot(currentPath[1].x - currentPath[0].x, currentPath[1].y - currentPath[0].y) < minLen;
                }
                if (!tooShort) {
                    if (activePathIndex !== null) {
                        paths[activePathIndex].points.push(currentPath[1]);
                    } else {
                        const entry = { type: activeType, points: currentPath };
                        if (style && style.isBox) {
                            entry.fillColor = getActivePolygonFill();
                        }
                        if (style && style.isRoad && isRoadCenterLineEnabled()) {
                            entry.centerLine = true;
                        }
                        paths.push(entry);
                    }
                    lastActionType = 'draw';
                }
            }
            isDrawing = false;
            currentPath = [];
            activePathIndex = null;
            setSnapIndicator(null);
            redrawAll();
        }

        canvas.addEventListener('dblclick', (e) => {
            if (multiPointPolyActive) {
                e.preventDefault();
                if (currentPath.length > 2) currentPath.pop();
                finishActiveMultiVertexPath();
                return;
            }
        });

        // ===== Click-and-type: double-click (or double-tap) empty page space -> text box right there =====
        // Box size follows the selected font size, the caret is ready at once, and a new box can be
        // started right beside an existing one. Boxes left empty are cleaned up automatically.
        let lastTextCreateTs = 0;
        function pageSpotIsFree(target) {
            if (!target || !target.closest) return false;
            if (target.closest('.draggable-item')) return false;           // symbols / text boxes handle themselves
            return target === canvas || target === itemContainer || target === a4Page || target === wrapper ||
                   (target.closest('#a4Page') && !target.closest('.item-resize-handle, .item-rotate-handle'));
        }
        function textClickModeOk() {
            return !drawModeOn && !eraseModeOn && !textToolActive && !drawingLockOn && !multiPointPolyActive && offSubMode === 'items';
        }
        function createTextAtPoint(coord) {
            const now = Date.now();
            if (now - lastTextCreateTs < 300) return null;          // dblclick + double-tap must not make two
            lastTextCreateTs = now;
            sweepEmptyTextBoxes(null);
            clearPathSelection();
            const font = getSelectedTextFont();
            const fs = parseFloat(font.size) || 12;
            const bw = Math.max(140, Math.round(fs * 10));
            const bh = Math.max(26, Math.round(fs * 1.35) + 12);
            let cx = coord.x + bw / 2 - 6, cy = coord.y + bh / 2 - 6;      // click point = top-left of the text
            cx = Math.max(bw / 2 + 2, Math.min(pageTargetWidth - bw / 2 - 2, cx));
            cy = Math.max(bh / 2 + 2, Math.min(pageTargetHeight - bh / 2 - 2, cy));
            const td = addCustomText(null, null, cx, cy, bw, bh);
            if (td) td.dataset.autoRemove = '1';
            return td;
        }
        /** Remove still-empty boxes made by double-click (keep the one under the pointer / being typed in) */
        function sweepEmptyTextBoxes(target) {
            itemContainer.querySelectorAll('.draggable-text-style[data-auto-remove="1"]').forEach(td => {
                const item = td.closest('.draggable-item');
                if (!item) return;
                if (target && item.contains(target)) return;
                if ((td.innerText || '').trim() && !td.classList.contains('is-placeholder')) { delete td.dataset.autoRemove; return; }
                if (activeTextBox === td) activeTextBox = null;
                if (selectedDraggableItem === item) selectedDraggableItem = null;
                item.remove();
            });
        }
        /** A press on empty page = nothing selected: the toolbar font size then only sets the size for the NEXT box */
        function deselectTextOnEmptyPage(target) {
            if (!pageSpotIsFree(target)) return;
            document.querySelectorAll('.draggable-text-style.is-selected').forEach(n => n.classList.remove('is-selected'));
            activeTextBox = null;
            setFontSizeSelect(parseFloat(defaultTextSize) || 12);   // back to the "next box" size (12 px unless changed)
        }
        wrapper.addEventListener('mousedown', function(e) { sweepEmptyTextBoxes(e.target); deselectTextOnEmptyPage(e.target); }, true);
        wrapper.addEventListener('dblclick', function(e) {
            if (e.button !== 0 || !textClickModeOk() || !pageSpotIsFree(e.target)) return;
            e.preventDefault();
            createTextAtPoint(getCoordinates(e));
        });
        // touch screens: two quick taps on empty page = same thing
        (function() {
            let lastTap = null, startPt = null;
            wrapper.addEventListener('touchstart', function(e) {
                startPt = (e.touches.length === 1) ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
                if (e.touches.length === 1) { sweepEmptyTextBoxes(e.target); deselectTextOnEmptyPage(e.target); }
            }, { passive: true, capture: true });
            wrapper.addEventListener('touchend', function(e) {
                if (!startPt || e.changedTouches.length !== 1 || e.touches.length) { lastTap = null; return; }
                const t = e.changedTouches[0];
                if (Math.hypot(t.clientX - startPt.x, t.clientY - startPt.y) > 10) { lastTap = null; return; }   // it was a drag
                const tgt = document.elementFromPoint(t.clientX, t.clientY) || e.target;
                const now = Date.now();
                if (lastTap && now - lastTap.t < 400 && Math.hypot(t.clientX - lastTap.x, t.clientY - lastTap.y) < 30 &&
                    textClickModeOk() && pageSpotIsFree(tgt)) {
                    lastTap = null;
                    createTextAtPoint(getCoordinates({ clientX: t.clientX, clientY: t.clientY, touches: [t], changedTouches: [t] }));
                    return;
                }
                lastTap = pageSpotIsFree(tgt) ? { t: now, x: t.clientX, y: t.clientY } : null;
            }, { passive: true });
        })();

        window.addEventListener('keydown', (e) => {
            const t = e.target;
            const inField = t && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
            if (e.key === 'Enter' && multiPointPolyActive) {
                finishActiveMultiVertexPath();
            } else if (e.key === 'Escape') {
                if (multiPointPolyActive) {
                    multiPointPolyActive = false;
                    isDrawing = false;
                    currentPath = [];
                    redrawAll();
                } else {
                    clearPathSelection();
                    selectItemElement(null);
                    hidePathContextMenu();
                    hideItemContextMenu();
                }
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
                if (inField) return;
                if (selectedDraggableItem || selectedPathIndices.length || coSelItems.length) { e.preventDefault(); copySelectionForOffice(); }
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
                if (inField) return;
                if (locationMapInternalClipboard) { e.preventDefault(); pasteInternalMapSelection(); }
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
                if (inField) return;
                e.preventDefault();
                undoLast();
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
                if (inField) return;
                e.preventDefault();
                redoLast();
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
                if (inField) return;
                e.preventDefault();
                selectAllPaths();
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
                if (inField) return;
                e.preventDefault();
                duplicateSelectedPaths();
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g' && !e.shiftKey) {
                if (inField) return;
                e.preventDefault();
                groupSelectedPaths();
            } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'g') {
                if (inField) return;
                e.preventDefault();
                ungroupSelectedPaths();
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                if (inField) return;
                e.preventDefault();
                if (typeof saveToLocationMapFolder === 'function') saveToLocationMapFolder();
                else if (typeof downloadMapProjectFile === 'function') downloadMapProjectFile();
            } else if ((e.key === 'Delete' || e.key === 'Backspace') && (selectedPathIndices.length || coSelItems.length || selectedDraggableItem)) {
                if (inField) return;
                e.preventDefault();
                if (selectedPathIndices.length || coSelItems.length) deleteSelectedPaths();
                else if (selectedDraggableItem) deleteSelectedItem();
                refreshLayerList();
            } else if (!inField && !e.ctrlKey && !e.metaKey && !e.altKey) {
                const k = e.key.toLowerCase();
                if (k === 'v') { activateSelectTool(); showToast('Select tool (V)'); }
                else if (k === 'h') { activatePanTool(); showToast('Pan tool (H)'); }
                else if (k === 't') { activateTextTool(); showToast('Text tool (T)'); }
                else if (k === 'e') { toggleEraserMode(); }
                else if (k === 's') { toggleSnapQuick(); }
                else if (k === 'b') { toggleBendMode(); }
                else if (k === 'r' && (selectedPathIndices.length || coSelItems.length)) { rotateSelectedPathsByDegrees(90); }
                else if ((k === 'arrowleft' || k === 'arrowright' || k === 'arrowup' || k === 'arrowdown') && (selectedPathIndices.length || coSelItems.length)) {
                    e.preventDefault();
                    const step = e.shiftKey ? 10 : 1;
                    let dx = 0, dy = 0;
                    if (k === 'arrowleft') dx = -step;
                    if (k === 'arrowright') dx = step;
                    if (k === 'arrowup') dy = -step;
                    if (k === 'arrowdown') dy = step;
                    applyPathMoveDelta(dx, dy);
                    nudgeCoItems(dx, dy);
                    lastActionType = 'draw';
                    redrawAll();
                }
            }
        });

        canvas.addEventListener('mousedown', startDrawing);
        canvas.addEventListener('mousemove', draw);
        canvas.addEventListener('mouseleave', () => { if (setSnapIndicator(null)) redrawAll(); });
        // Tune the radius live: change the Bend px box while bent roads / lines are selected
        (function () {
            const br = document.getElementById('bendRadius');
            if (!br) return;
            br.addEventListener('input', () => {
                if (drawModeOn || !selectedPathIndices.length) return;
                const hasBend = selectedPathIndices.some(i => paths[i] && paths[i].bend > 0);
                if (hasBend) applyBendToSelectedPaths(getBendRadiusSetting());
            });
            const bm = document.getElementById('bendMode');
            if (bm) bm.addEventListener('change', () => { finishActiveMultiVertexPath(); updatePolyHintBanner(); });
        })();
        window.addEventListener('mouseup', stopDrawing);
        canvas.addEventListener('touchstart', startDrawing, { passive: false });
        canvas.addEventListener('touchmove', draw, { passive: false });
        window.addEventListener('touchend', stopDrawing);

        // ================= CANVAS RENDERING (Roads, Connectors, Curves, Railway) =================
        function drawArrowHead(pCtx, fromX, fromY, toX, toY, color) {
            const headLength = 15;
            const angle = Math.atan2(toY - fromY, toX - fromX);
            pCtx.save();
            pCtx.fillStyle = color;
            pCtx.beginPath();
            pCtx.moveTo(toX, toY);
            pCtx.lineTo(toX - headLength * Math.cos(angle - Math.PI / 7), toY - headLength * Math.sin(angle - Math.PI / 7));
            pCtx.lineTo(toX - headLength * 0.6 * Math.cos(angle), toY - headLength * 0.6 * Math.sin(angle));
            pCtx.lineTo(toX - headLength * Math.cos(angle + Math.PI / 7), toY - headLength * Math.sin(angle + Math.PI / 7));
            pCtx.closePath();
            pCtx.fill();
            pCtx.restore();
        }

        function drawRailwayConventionalOnCtx(pCtx, points) {
            if (!points || points.length < 2) return;
            pCtx.save();
            pCtx.strokeStyle = '#000000';
            pCtx.lineWidth = 1.35;
            pCtx.lineCap = 'round';
            pCtx.lineJoin = 'round';

            const railOffset = 2.5;
            const segments = [];
            let totalLength = 0;
            for (let i = 0; i < points.length - 1; i++) {
                const a = points[i], b = points[i + 1];
                const dx = b.x - a.x, dy = b.y - a.y;
                const len = Math.hypot(dx, dy);
                if (len < 0.01) continue;
                segments.push({ a, b, dx, dy, len, nx: -dy / len, ny: dx / len, start: totalLength });
                totalLength += len;
            }
            if (!segments.length) { pCtx.restore(); return; }

            for (const side of [-1, 1]) {
                pCtx.beginPath();
                let started = false;
                for (const seg of segments) {
                    const sx = seg.a.x + side * seg.nx * railOffset;
                    const sy = seg.a.y + side * seg.ny * railOffset;
                    const ex = seg.b.x + side * seg.nx * railOffset;
                    const ey = seg.b.y + side * seg.ny * railOffset;
                    if (!started) { pCtx.moveTo(sx, sy); started = true; }
                    else pCtx.lineTo(sx, sy);
                    pCtx.lineTo(ex, ey);
                }
                pCtx.stroke();
            }

            const sleeperSpacing = 10;
            const sleeperHalf = 4.2;
            for (let distance = 0; distance <= totalLength; distance += sleeperSpacing) {
                let seg = segments[segments.length - 1];
                for (const candidate of segments) {
                    if (distance <= candidate.start + candidate.len) { seg = candidate; break; }
                }
                const t = Math.max(0, Math.min(1, (distance - seg.start) / seg.len));
                const x = seg.a.x + seg.dx * t;
                const y = seg.a.y + seg.dy * t;
                pCtx.beginPath();
                pCtx.moveTo(x - seg.nx * sleeperHalf, y - seg.ny * sleeperHalf);
                pCtx.lineTo(x + seg.nx * sleeperHalf, y + seg.ny * sleeperHalf);
                pCtx.stroke();
            }
            pCtx.restore();
        }

        function drawPathGeometryOnCtx(pCtx, points, style) {
            pCtx.beginPath();
            if (style.isBox) {
                let s = points[0], e = points[1];
                pCtx.rect(s.x, s.y, e.x - s.x, e.y - s.y);
            } else if (style.isElbow && points.length >= 2) {
                let s = points[0], e = points[points.length - 1];
                let midX = (s.x + e.x) / 2;
                pCtx.moveTo(s.x, s.y);
                pCtx.lineTo(midX, s.y);
                pCtx.lineTo(midX, e.y);
                pCtx.lineTo(e.x, e.y);
            } else if (style.isCurvedConn && points.length >= 2) {
                let s = points[0], e = points[points.length - 1];
                let midX = (s.x + e.x) / 2;
                pCtx.moveTo(s.x, s.y);
                pCtx.bezierCurveTo(midX, s.y, midX, e.y, e.x, e.y);
            } else if (style.isSmoothCurve && points.length >= 3) {
                pCtx.moveTo(points[0].x, points[0].y);
                for (let i = 1; i < points.length - 1; i++) {
                    const xc = (points[i].x + points[i + 1].x) / 2;
                    const yc = (points[i].y + points[i + 1].y) / 2;
                    pCtx.quadraticCurveTo(points[i].x, points[i].y, xc, yc);
                }
                const last = points[points.length - 1];
                pCtx.lineTo(last.x, last.y);
            } else {
                pCtx.moveTo(points[0].x, points[0].y);
                for (let i = 1; i < points.length; i++) {
                    pCtx.lineTo(points[i].x, points[i].y);
                }
            }
        }


        // ================= BEND (valavu) — rounded corners for roads / lines / hairpin bends =================
        // A path keeps its normal corner points (blue node handles); `bend` = corner radius in model px.
        // Rendering turns every corner into a true circular arc (fillet), so
        //   • roads / lines get smooth curves,   • a sharp V of 3 points becomes a hairpin U-turn,
        //   • double-line roads stay parallel (both edges follow the same centre-line arc).
        function isBendModeOn() {
            const el = document.getElementById('bendMode');
            return !!(el && el.checked);
        }

        function getBendRadiusSetting() {
            const el = document.getElementById('bendRadius');
            let v = el ? parseFloat(el.value) : 40;
            if (!isFinite(v)) v = 40;
            return Math.max(2, Math.min(600, Math.round(v * 10) / 10));
        }

        // Tools that can have bends: roads, lines, stream, railway, electric, arrow, polyline …
        // (not box / elbow / curved connector / scribble / smooth Curve / polygon)
        function isBendEligibleStyle(st) {
            return !!(st && !st.isBox && !st.isElbow && !st.isCurvedConn && !st.isFreehand && !st.isSmoothCurve && !st.isPolygon);
        }

        function isNativeMultiVertex(st) {
            return !!(st && st.isMultiVertex);
        }

        // Click-point drawing: Polyline / Curve / Polygon always, and every road / line while Bend mode is ON
        function isMultiVertexStyle(st) {
            return !!(st && (st.isMultiVertex || (isBendModeOn() && isBendEligibleStyle(st))));
        }

        function pushDistinct(arr, pt, replaceLastIfSame) {
            const q = arr[arr.length - 1];
            if (q && Math.hypot(q.x - pt.x, q.y - pt.y) < 0.05) {
                if (replaceLastIfSame) arr[arr.length - 1] = pt;
                return;
            }
            arr.push(pt);
        }

        function buildBentPoints(pts, radius) {
            if (!pts || pts.length < 3 || !(radius > 0)) return pts;
            // remove consecutive duplicate points
            const P = [pts[0]];
            for (let i = 1; i < pts.length; i++) {
                const a = P[P.length - 1], b = pts[i];
                if (Math.hypot(a.x - b.x, a.y - b.y) > 0.01) P.push(b);
            }
            if (P.length < 3) return pts;
            const last = P.length - 1;
            const out = [{ x: P[0].x, y: P[0].y }];
            for (let i = 1; i < last; i++) {
                const A = P[i - 1], B = P[i], C = P[i + 1];
                const v1x = A.x - B.x, v1y = A.y - B.y;
                const v2x = C.x - B.x, v2y = C.y - B.y;
                const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
                const u1x = v1x / l1, u1y = v1y / l1, u2x = v2x / l2, u2y = v2y / l2;
                const cos = Math.max(-1, Math.min(1, u1x * u2x + u1y * u2y));
                const theta = Math.acos(cos);                 // angle between the two legs: π = straight, small = hairpin
                if (theta > Math.PI - 0.02 || theta < 0.02) { out.push({ x: B.x, y: B.y }); continue; }
                const tanHalf = Math.tan(theta / 2);
                // how much of each leg this corner may use (a leg shared with another rounded corner → half)
                const avail1 = (i - 1 === 0) ? l1 : l1 / 2;
                const avail2 = (i + 1 === last) ? l2 : l2 / 2;
                let r = radius;
                let t = r / tanHalf;                          // tangent length from the corner
                const maxT = Math.min(avail1, avail2);
                if (t > maxT) { t = maxT; r = t * tanHalf; }
                if (r < 0.3) { out.push({ x: B.x, y: B.y }); continue; }
                const T1 = { x: B.x + u1x * t, y: B.y + u1y * t };
                const T2 = { x: B.x + u2x * t, y: B.y + u2y * t };
                let bx = u1x + u2x, by = u1y + u2y;
                const bl = Math.hypot(bx, by) || 1;
                bx /= bl; by /= bl;
                const cd = r / Math.sin(theta / 2);           // corner → arc centre distance
                const O = { x: B.x + bx * cd, y: B.y + by * cd };
                const a1 = Math.atan2(T1.y - O.y, T1.x - O.x);
                const a2 = Math.atan2(T2.y - O.y, T2.x - O.x);
                let d = a2 - a1;
                while (d > Math.PI) d -= Math.PI * 2;
                while (d < -Math.PI) d += Math.PI * 2;
                const steps = Math.max(3, Math.min(120, Math.ceil(Math.abs(d) / 0.07), Math.ceil(r * Math.abs(d) / 2.5)));
                pushDistinct(out, T1);
                for (let k = 1; k < steps; k++) {
                    const a = a1 + d * (k / steps);
                    pushDistinct(out, { x: O.x + Math.cos(a) * r, y: O.y + Math.sin(a) * r });
                }
                pushDistinct(out, T2);
            }
            pushDistinct(out, { x: P[last].x, y: P[last].y }, true);
            return out;
        }

        // Points actually drawn / hit-tested / erased for a path (rounded if the path has a bend radius)
        function getRenderPoints(p) {
            if (!p || !p.points) return p ? p.points : null;
            const b = p.bend;
            if (!(b > 0) || p.points.length < 3 || p.closed) return p.points;
            if (!isBendEligibleStyle(roadStyles[p.type])) return p.points;
            return buildBentPoints(p.points, b);
        }

        function applyBendToSelectedPaths(radius) {
            if (!selectedPathIndices.length) {
                showToast('Select a road / line first');
                hidePathContextMenu();
                return;
            }
            const r = (radius === undefined || radius === null) ? getBendRadiusSetting() : radius;
            let n = 0;
            selectedPathIndices.forEach(i => {
                const pth = paths[i];
                if (!pth || !pth.points || pth.points.length < 3 || pth.closed) return;
                if (!isBendEligibleStyle(roadStyles[pth.type])) return;
                if (r > 0) pth.bend = r; else delete pth.bend;
                n++;
            });
            hidePathContextMenu();
            lastActionType = 'draw';
            redrawAll();
            if (!n) showToast('Bends need a line / road with 3 or more points (corner)');
            else showToast(r > 0 ? ('Bend radius ' + r + ' px applied — change the radius box to tune') : 'Sharp corners restored');
        }

        function clearBendOnSelectedPaths() {
            applyBendToSelectedPaths(0);
        }

        function updatePolyHintBanner() {
            const banner = document.getElementById('polyHintBanner');
            if (!banner) return;
            const st = roadStyles[document.getElementById('roadType').value];
            const show = drawModeOn && isMultiVertexStyle(st);
            const doneBtn = ' <button type="button" onclick="finishActiveMultiVertexPath()" style="margin-left:8px;border:0;border-radius:12px;padding:2px 10px;font-weight:700;cursor:pointer;background:#fff;color:#1a73e8;">✔ Done</button>';
            if (isNativeMultiVertex(st)) {
                banner.innerHTML = '✏️ Click points • near start = close polygon with fill • <b>Double-Click</b> / <b>Enter</b> to finish • Fill colour from toolbar 🎨' + (isBendModeOn() && isBendEligibleStyle(st) ? ' • Bend ON' : '') + doneBtn;
            } else {
                banner.innerHTML = '🛣️ Bend mode: click every corner point — corners become smooth valavu (radius from toolbar) • <b>Double-Click</b> / <b>Enter</b> to finish • Alt = no snap' + doneBtn;
            }
            banner.style.display = show ? 'block' : 'none';
        }

        function toggleBendMode(force) {
            finishActiveMultiVertexPath();
            const el = document.getElementById('bendMode');
            if (!el) return;
            el.checked = (typeof force === 'boolean') ? force : !el.checked;
            updatePolyHintBanner();
            showToast(el.checked
                ? 'Bend mode ON — click each corner point, double-click / Enter to finish (radius ' + getBendRadiusSetting() + ' px)'
                : 'Bend mode OFF — drag = perfect straight line');
        }

        function toggleSnapQuick() {
            const el = document.getElementById('straightMode');
            if (!el) return;
            el.checked = !el.checked;
            setSnapIndicator(null);
            redrawAll();
            showToast(el.checked ? 'Snap 12px ON  (hold Alt / Ctrl to skip once)' : 'Snap 12px OFF');
        }

        function isRoadCenterLineEnabled() {
            const el = document.getElementById('roadCenterLine');
            return !!(el && el.checked);
        }

        function applyCenterLineToSelected(on) {
            if (!selectedPathIndices.length) {
                showToast('Select a road first');
                return;
            }
            let n = 0;
            selectedPathIndices.forEach(i => {
                if (!paths[i]) return;
                const st = roadStyles[paths[i].type];
                if (st && st.isRoad) {
                    paths[i].centerLine = !!on;
                    n++;
                }
            });
            hidePathContextMenu();
            redrawAll();
            showToast(n ? (on ? 'Center dashed line added' : 'Center line removed') : 'Select a double-line road (NH/SH/PWD…)');
        }

        function drawPassOnCtx(pCtx, points, type, layer, fillColor, centerLine, ctrlPoints) {
            if (!points || points.length < 2) return;
            const style = roadStyles[type];
            if (!style) return;
            if (style.isRailway) {
                if (layer === 'outer') drawRailwayConventionalOnCtx(pCtx, points);
                return;
            }
            pCtx.save();
            pCtx.lineCap = style.isFreehand ? 'round' : 'butt';
            pCtx.lineJoin = style.isFreehand ? 'round' : 'miter';
            pCtx.miterLimit = 10;

            drawPathGeometryOnCtx(pCtx, points, style);

            // Colour fill for boxes and closed polygons
            if (layer === 'outer' && fillColor) {
                if (style.isBox || points.length >= 3) {
                    pCtx.closePath();
                    pCtx.fillStyle = fillColor;
                    pCtx.globalAlpha = 0.55;
                    pCtx.fill();
                    pCtx.globalAlpha = 1;
                    // Rebuild path for stroke after fill
                    drawPathGeometryOnCtx(pCtx, points, style);
                    if (!style.isBox && points.length >= 3) pCtx.closePath();
                }
            }

            if (layer === 'outer' && style.outerWidth > 0) {
                pCtx.lineWidth = style.outerWidth;
                pCtx.strokeStyle = style.outerColor;
                pCtx.setLineDash(style.dash || []);
                pCtx.stroke();

                if (style.isElectric) {
                    pCtx.font = '12px Arial';
                    pCtx.fillStyle = '#e67e22';
                    pCtx.textAlign = 'center';
                    pCtx.textBaseline = 'middle';
                    const markPts = ctrlPoints || points;   // one ⚡ per original segment, even on rounded bends
                    for (let i = 0; i < markPts.length - 1; i++) {
                        let p1 = markPts[i], p2 = markPts[i + 1];
                        pCtx.fillText('⚡', (p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
                    }
                }

                if (style.isArrow && points.length >= 2) {
                    const tip = points[points.length - 1];
                    const prev = points[points.length - 2];
                    drawArrowHead(pCtx, prev.x, prev.y, tip.x, tip.y, style.outerColor);
                }
            }

            if (layer === 'inner' && style.innerWidth > 0 && !style.isBox) {
                pCtx.lineWidth = style.innerWidth;
                pCtx.strokeStyle = style.innerColor;
                pCtx.setLineDash(style.dash || []);
                pCtx.stroke();
            }

            // Road center dashed line (− − − −) between the two edges
            if (layer === 'inner' && style.isRoad && centerLine) {
                drawPathGeometryOnCtx(pCtx, points, style);
                pCtx.lineWidth = 1.25;
                pCtx.strokeStyle = '#000000';
                pCtx.setLineDash([10, 8]);
                pCtx.lineCap = 'butt';
                pCtx.lineJoin = 'miter';
                pCtx.stroke();
            }
            pCtx.restore();
        }

        let redrawPending = false;
        function redrawAll() {
            if (redrawPending) return;
            redrawPending = true;
            requestAnimationFrame(() => {
                performRedraw();
                redrawPending = false;
            });
        }

        function getCombinedPaths() {
            let allPaths = [];
            paths.forEach((p, idx) => {
                if (p.hidden) return;
                if (idx === activePathIndex && isDrawing && currentPath.length > 0) {
                    allPaths.push({
                        type: p.type,
                        points: [...p.points, currentPath[1]],
                        fillColor: p.fillColor,
                        centerLine: p.centerLine,
                        groupId: p.groupId,
                        closed: p.closed,
                        zIndex: p.zIndex,
                        bend: p.bend
                    });
                } else {
                    allPaths.push(p);
                }
            });
            if (activePathIndex === null && isDrawing && currentPath.length > 0) {
                const liveType = document.getElementById('roadType').value;
                const liveStyle = roadStyles[liveType];
                const liveEntry = { type: liveType, points: currentPath, centerLine: isRoadCenterLineEnabled() };
                if (liveStyle && (liveStyle.isBox || liveStyle.isPolygon || liveStyle.isMultiVertex)) {
                    liveEntry.fillColor = getActivePolygonFill();
                }
                // live preview of the bend while clicking points
                if (multiPointPolyActive && isBendModeOn() && isBendEligibleStyle(liveStyle)) {
                    liveEntry.bend = getBendRadiusSetting();
                }
                allPaths.push(liveEntry);
            }
            return allPaths;
        }

        function performRedraw() {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            if (bgImage) {
                // Contain fit — preserve PDF form aspect (no stretch distortion)
                const cw = canvas.width, ch = canvas.height;
                const iw = bgImage.naturalWidth || bgImage.width;
                const ih = bgImage.naturalHeight || bgImage.height;
                if (iw > 0 && ih > 0) {
                    const scale = Math.min(cw / iw, ch / ih);
                    const dw = iw * scale, dh = ih * scale;
                    const dx = (cw - dw) / 2, dy = (ch - dh) / 2;
                    ctx.drawImage(bgImage, dx, dy, dw, dh);
                } else {
                    ctx.drawImage(bgImage, 0, 0, cw, ch);
                }
            }

            ctx.save();
            ctx.translate(globalDrawingTranslateX, globalDrawingTranslateY);
            const allPaths = getCombinedPaths();

            // Draw lowest zIndex first. Within the same z, dual-line roads use
            // two-pass (all outers then all inners) so junctions stay clean.
            // Line/stream with zIndex < road can sit under roads (Send to back).
            function pathZ(p) {
                if (typeof p.zIndex === 'number' && isFinite(p.zIndex)) return p.zIndex;
                const st = roadStyles[p.type];
                const dual = !!(st && (st.isRoad || st.isRailway) && (st.innerWidth > 0 || st.isRailway));
                return dual ? 0 : 10;
            }
            function isDualLineRoad(p) {
                const st = roadStyles[p.type];
                return !!(st && (st.isRoad || st.isRailway) && (st.innerWidth > 0 || st.isRailway));
            }
            const levels = Array.from(new Set(allPaths.map(pathZ))).sort((a, b) => a - b);
            levels.forEach(z => {
                const group = allPaths.filter(p => pathZ(p) === z);
                const roadPaths = group.filter(isDualLineRoad);
                const overlayPaths = group.filter(p => !isDualLineRoad(p));
                roadPaths.forEach(p => drawPassOnCtx(ctx, getRenderPoints(p), p.type, 'outer', p.fillColor, p.centerLine, p.points));
                roadPaths.forEach(p => drawPassOnCtx(ctx, getRenderPoints(p), p.type, 'inner', p.fillColor, p.centerLine, p.points));
                overlayPaths.forEach(p => {
                    const rp = getRenderPoints(p);
                    drawPassOnCtx(ctx, rp, p.type, 'outer', p.fillColor, p.centerLine, p.points);
                    drawPassOnCtx(ctx, rp, p.type, 'inner', p.fillColor, p.centerLine, p.points);
                });
            });

            // Selection highlight for selected / grouped roads & lines
            if ((selectedPathIndices.length > 0 || coSelItems.length > 1) && !drawModeOn && !eraseModeOn) {
                selectedPathIndices.forEach(idx => {
                    if (idx < 0 || idx >= paths.length) return;
                    const p = paths[idx];
                    if (!p || !p.points || p.points.length < 2) return;
                    ctx.save();
                    ctx.strokeStyle = '#1a73e8';
                    ctx.lineWidth = 3.5;
                    ctx.setLineDash([6, 4]);
                    ctx.lineCap = 'round';
                    ctx.lineJoin = 'round';
                    const hp = getRenderPoints(p);
                    ctx.beginPath();
                    ctx.moveTo(hp[0].x, hp[0].y);
                    for (let k = 1; k < hp.length; k++) {
                        ctx.lineTo(hp[k].x, hp[k].y);
                    }
                    ctx.stroke();
                    ctx.restore();
                });
                // Google Slides-style bounding box + resize handles
                drawSelectionBoxAndHandles(ctx);
            }

            // Node handles (vertices) when path selected or node-edit mode
            if ((nodeEditMode || selectedPathIndices.length > 0) && !drawModeOn && !eraseModeOn) {
                const idxs = selectedPathIndices.length ? selectedPathIndices : [];
                idxs.forEach(idx => {
                    const p = paths[idx];
                    if (!p || !p.points) return;
                    p.points.forEach((pt, pti) => {
                        const isActive = activeNode && activeNode.pathIndex === idx && activeNode.pointIndex === pti;
                        ctx.save();
                        ctx.fillStyle = isActive ? '#d93025' : '#1a73e8';
                        ctx.strokeStyle = '#ffffff';
                        ctx.lineWidth = 1.5;
                        ctx.beginPath();
                        ctx.arc(pt.x, pt.y, isActive ? 6 : 5, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.stroke();
                        ctx.restore();
                    });
                });
            }

            // Green ring = the pointer will snap to this vertex (hold Alt / Ctrl to skip)
            if (snapIndicator && drawModeOn && !eraseModeOn) {
                const sc = getScreenPerModel();
                ctx.save();
                ctx.setLineDash([]);
                ctx.lineWidth = 2 / sc;
                ctx.strokeStyle = '#188038';
                ctx.fillStyle = 'rgba(24,128,56,0.20)';
                ctx.beginPath();
                ctx.arc(snapIndicator.x, snapIndicator.y, 7 / sc, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.restore();
            }

            if (eraseModeOn && eraserPointerModel) {
                ctx.save();
                ctx.setLineDash([4, 4]);
                ctx.strokeStyle = '#e74c3c';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.arc(eraserPointerModel.x, eraserPointerModel.y, eraserRadius, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }
            ctx.restore();

            updateThumbnail();
            try { if (typeof refreshLayerList === 'function') refreshLayerList(); } catch (e) {}
        }

        function updateThumbnail() {
            if (!thumbCtx) return;
            thumbCtx.fillStyle = '#ffffff';
            thumbCtx.fillRect(0, 0, thumbCanvas.width, thumbCanvas.height);
            thumbCtx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
        }

        // ================= ERASER ENGINE =================
        function ptDist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

        function deepClonePaths(arr) {
            return arr.map(p => {
                const out = {
                    type: p.type,
                    points: (p.points || []).map(pt => ({ x: pt.x, y: pt.y })),
                    fillColor: p.fillColor || null
                };
                if (p.groupId != null) out.groupId = p.groupId;
                if (p.centerLine) out.centerLine = true;
                if (p.closed) out.closed = true;
                if (typeof p.zIndex === 'number' && isFinite(p.zIndex)) out.zIndex = p.zIndex;
                if (p.hidden) out.hidden = true;
                if (p.bend > 0) out.bend = p.bend;
                return out;
            });
        }

        function densifyPoints(points, maxLen) {
            if (points.length < 2) return points.slice();
            let result = [points[0]];
            for (let i = 1; i < points.length; i++) {
                const p0 = points[i - 1], p1 = points[i];
                const segLen = ptDist(p0, p1);
                if (segLen > maxLen) {
                    const steps = Math.ceil(segLen / maxLen);
                    for (let s = 1; s <= steps; s++) {
                        const t = s / steps;
                        result.push({ x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t });
                    }
                } else {
                    result.push(p1);
                }
            }
            return result;
        }

        function distToSegment(p, a, b) {
            const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
            if (l2 === 0) return ptDist(p, a);
            let t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2;
            t = Math.max(0, Math.min(1, t));
            return ptDist(p, { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
        }

        function eraseAt(mx, my, radius) {
            let changed = false;
            const newPaths = [];
            paths.forEach(path => {
                const style = roadStyles[path.type];
                if (style && style.isBox) {
                    const c0 = path.points[0], c1 = path.points[1];
                    const rx0 = Math.min(c0.x, c1.x), rx1 = Math.max(c0.x, c1.x);
                    const ry0 = Math.min(c0.y, c1.y), ry1 = Math.max(c0.y, c1.y);
                    const corners = [{ x: rx0, y: ry0 }, { x: rx1, y: ry0 }, { x: rx1, y: ry1 }, { x: rx0, y: ry1 }];
                    let minD = Infinity;
                    for (let i = 0; i < 4; i++) {
                        minD = Math.min(minD, distToSegment({ x: mx, y: my }, corners[i], corners[(i + 1) % 4]));
                    }
                    if (minD <= radius) { changed = true; return; }
                    newPaths.push(path);
                    return;
                }

                const dense = densifyPoints(getRenderPoints(path), 6);
                let chain = [];
                dense.forEach(pt => {
                    if (ptDist(pt, { x: mx, y: my }) <= radius) {
                        changed = true;
                        if (chain.length >= 2) {
                            const seg = { type: path.type, points: chain, fillColor: path.fillColor || null };
                            if (path.centerLine) seg.centerLine = true;
                            if (path.groupId != null) seg.groupId = path.groupId;
                            newPaths.push(seg);
                        }
                        chain = [];
                    } else {
                        chain.push(pt);
                    }
                });
                if (chain.length >= 2) {
                    const seg = { type: path.type, points: chain, fillColor: path.fillColor || null };
                    if (path.centerLine) seg.centerLine = true;
                    if (path.groupId != null) seg.groupId = path.groupId;
                    newPaths.push(seg);
                }
            });
            if (changed) paths = newPaths;
            return changed;
        }

        function toggleEraserMode() {
            if (drawingLockOn && !eraseModeOn) {
                showToast('Drawing locked — unlock to use eraser');
                return;
            }
            finishActiveMultiVertexPath();
            eraseModeOn = !eraseModeOn;
            if (eraseModeOn) {
                drawModeOn = false;
                clearPathSelection();
                deactivateTextTool();
            } else {
                isErasing = false;
                eraseStrokeSnapshot = null;
                eraserPointerModel = null;
            }
            updateToolButtonsUI();
            redrawAll();
        }

        function updateEraserSize() {
            eraserRadius = parseInt(document.getElementById('eraserSize').value, 10) || 20;
        }

        function startErasing(e) {
            if (e.touches && e.touches.length > 1) return;
            e.preventDefault();
            isErasing = true;
            eraseStrokeSnapshot = deepClonePaths(paths);
            const coord = getCoordinates(e);
            const mx = coord.x - globalDrawingTranslateX, my = coord.y - globalDrawingTranslateY;
            eraserPointerModel = { x: mx, y: my };
            eraseAt(mx, my, eraserRadius);
            redrawAll();
        }

        function eraseMove(e) {
            const coord = getCoordinates(e);
            const mx = coord.x - globalDrawingTranslateX, my = coord.y - globalDrawingTranslateY;
            eraserPointerModel = { x: mx, y: my };
            if (!isErasing) { redrawAll(); return; }
            if (e.touches && e.touches.length > 1) return;
            e.preventDefault();
            eraseAt(mx, my, eraserRadius);
            redrawAll();
        }

        function stopErasing() {
            if (!isErasing) return;
            isErasing = false;
            const changed = eraseStrokeSnapshot && JSON.stringify(eraseStrokeSnapshot) !== JSON.stringify(paths);
            if (changed) {
                eraseSnapshotStack.push(eraseStrokeSnapshot);
                eraseRedoStack = [];
                lastActionType = 'erase';
            }
            eraseStrokeSnapshot = null;
            redrawAll();
        }

        // ================= UNDO / REDO =================
        let redoStack = [];
        let itemRedoStack = [];

        function undoLast() {
            if (lastActionType === 'erase' && eraseSnapshotStack.length > 0) {
                eraseRedoStack.push(deepClonePaths(paths));
                paths = eraseSnapshotStack.pop();
                lastActionType = eraseSnapshotStack.length > 0 ? 'erase' : null;
                lastUndoWasErase = true;
                redrawAll();
                return;
            }
            if (paths.length === 0) return;
            let lastPath = paths[paths.length - 1];
            if (lastPath.points.length > 2) {
                redoStack.push({ type: 'point', pathIndex: paths.length - 1, point: lastPath.points.pop() });
            } else {
                redoStack.push({ type: 'path', path: paths.pop() });
            }
            lastUndoWasErase = false;
            redrawAll();
        }

        function redoLast() {
            if (lastUndoWasErase && eraseRedoStack.length > 0) {
                eraseSnapshotStack.push(deepClonePaths(paths));
                paths = eraseRedoStack.pop();
                lastActionType = 'erase';
                if (eraseRedoStack.length === 0) lastUndoWasErase = false;
                redrawAll();
                return;
            }
            if (redoStack.length === 0) return;
            const item = redoStack.pop();
            if (item.type === 'path') paths.push(item.path);
            else if (item.type === 'point' && paths[item.pathIndex]) paths[item.pathIndex].points.push(item.point);
            redrawAll();
        }

        function undoLastItem() {
            const items = document.querySelectorAll('.draggable-item');
            if (items.length > 0) {
                const last = items[items.length - 1];
                itemRedoStack.push({ html: last.outerHTML, left: last.style.left, top: last.style.top });
                last.remove();
            }
        }

        function redoLastItem() {
            if (itemRedoStack.length === 0) return;
            const saved = itemRedoStack.pop();
            const temp = document.createElement('div');
            temp.innerHTML = saved.html;
            const el = temp.firstChild;
            makeElementDraggable(el);
            el.querySelectorAll('.editable-label').forEach(span => { span.ondblclick = function() { editLabel(this); }; });
            el.querySelectorAll('.draggable-text-style').forEach(td => { td.dataset.boundEdit = ''; bindTextBoxEditing(td); });
            itemContainer.appendChild(el);
        }

        // ================= DRAGGABLE ITEMS & PAGE ALIGNMENT =================
        let draggedElement = null;
        let dragPendingEl = null;
        let dragStartClient = null;
        const DRAG_THRESHOLD_PX = 5;
        let isResizingItem = false;
        let itemResizeHandle = null; // nw,n,ne,e,se,s,sw,w
        let itemResizeStart = null; // {cx,cy,w,h, clientX, clientY, textEl}
        let isRotatingItem = false;   // green rotate handle on a selected symbol / text
        let itemRotateStart = null;   // {el, cx, cy, startAngle, startDeg}

        function selectItemElement(el) {
            if (el && coSelItems.indexOf(el) >= 0 && (coSelItems.length > 1 || selectedPathIndices.length)) return;   // member of a mixed selection: keep it
            if (el && coSelItems.length) clearCoSel();
            document.querySelectorAll('.draggable-item.selected-item').forEach(n => n.classList.remove('selected-item'));
            selectedDraggableItem = el;
            if (el) {
                el.classList.add('selected-item');
                ensureItemResizeHandles(el);
                // Only one thing is selected at a time: drop road/drawing selection handles
                if (typeof selectedPathIndices !== 'undefined' && selectedPathIndices.length) {
                    selectedPathIndices = [];
                    try { redrawAll(); } catch (err) {}
                }
            }
        }

        // ================= SYMBOL QUICK BAR (name · font size · delete) =================
        // Appears next to the selected symbol / QR — works with mouse AND finger (no double-click needed).
        let symbolBarEl = null;
        function symbolBarTarget() {
            const el = selectedDraggableItem;
            if (!el || !el.isConnected || coSelItems.length > 1) return null;
            if (el.querySelector('.draggable-text-style')) return null;          // text boxes have their own toolbar
            if (!el.querySelector('.vector-map-symbol, .draggable-qrcode-wrapper, .draggable-image-wrapper, .icon-label')) return null;
            return el;
        }
        function symbolLabelOf(el, create) {
            let lab = el.querySelector('.icon-label');
            if (!lab && create) {
                lab = document.createElement('span');
                lab.className = 'icon-label editable-label';
                lab.style.fontSize = '12px';
                lab.title = 'Double-click to edit';
                lab.ondblclick = function() { this.style.display = 'block'; editLabel(this); };
                const del = el.querySelector(':scope > .delete-btn');
                el.insertBefore(lab, del || null);
            }
            return lab;
        }
        function symbolLabelPx(lab) {
            return parseFloat(lab.style.fontSize) || parseFloat(getComputedStyle(lab).fontSize) || 12;
        }
        function ensureSymbolBar() {
            if (symbolBarEl) return symbolBarEl;
            const d = document.createElement('div');
            d.id = 'symbolQuickBar';
            d.innerHTML =
                '<button type="button" data-act="rotl" title="Rotate −15° (or drag the green handle)">⟲</button>' +
                '<button type="button" data-act="rotr" title="Rotate +15° (or drag the green handle)">⟳</button>' +
                '<span class="sqb-sep"></span>' +
                '<span class="sqb-img-only"><button type="button" data-act="imgdec" title="Smaller image">🔍−</button>' +
                '<button type="button" data-act="imginc" title="Bigger image">🔍+</button>' +
                '<span class="sqb-sep"></span></span>' +
                '<button type="button" data-act="name" title="Edit name">✎ Name</button>' +
                '<span class="sqb-sep"></span>' +
                '<button type="button" data-act="dec" title="Smaller text">A−</button>' +
                '<span class="sqb-size" id="sqbSize">12</span>' +
                '<button type="button" data-act="inc" title="Bigger text">A+</button>' +
                '<span class="sqb-sep"></span>' +
                '<button type="button" data-act="del" class="sqb-del" title="Delete symbol">🗑</button>';
            // keep the selection: do not let a press on the bar reach the page underneath
            ['mousedown', 'touchstart', 'pointerdown'].forEach(function(ev) {
                d.addEventListener(ev, function(e) { e.stopPropagation(); }, { passive: true });
            });
            d.addEventListener('click', function(e) {
                const b = e.target.closest('button');
                if (!b) return;
                e.stopPropagation();
                const el = symbolBarTarget();
                if (!el) return;
                const act = b.dataset.act;
                if (act === 'name') {
                    const lab = symbolLabelOf(el, true);
                    lab.style.display = 'block';
                    editLabel(lab);
                } else if (act === 'rotl' || act === 'rotr') {
                    applyItemRotation(el, getItemRotationDeg(el) + (act === 'rotr' ? 15 : -15));
                    try { updateItemRotateHandle(el); } catch (err) {}
                } else if (act === 'imginc' || act === 'imgdec') {
                    scaleImageItem(el, act === 'imginc' ? 1.1 : 1 / 1.1);
                } else if (act === 'inc' || act === 'dec') {
                    const lab = symbolLabelOf(el, true);
                    const px = Math.max(6, Math.min(60, Math.round(symbolLabelPx(lab) + (act === 'inc' ? 1 : -1))));
                    lab.style.fontSize = px + 'px';
                    lab.style.maxWidth = Math.max(120, px * 11) + 'px';     // long names wrap, not overflow
                    document.getElementById('sqbSize').textContent = px;
                    if (!lab.innerText.trim()) showToast('Name is empty — tap ✎ Name to add one');
                } else if (act === 'del') {
                    el.remove();
                    selectedDraggableItem = null;
                    try { updateThumbnail(); } catch (err) {}
                    try { refreshLayerList(); } catch (err) {}
                    showToast('Symbol deleted');
                }
                updateSymbolBar();
            });
            document.body.appendChild(d);
            symbolBarEl = d;
            return d;
        }
        function updateSymbolBar() {
            const el = symbolBarTarget();
            const bar = ensureSymbolBar();
            const editing = !!(el && el.querySelector('textarea'));
            if (!el || draggedElement || editing || document.body.classList.contains('printing-map')) {
                bar.style.display = 'none';
                return;
            }
            const lab = symbolLabelOf(el, false);
            document.getElementById('sqbSize').textContent = lab ? Math.round(symbolLabelPx(lab)) : 12;
            bar.style.display = 'flex';
            const imgOnly = bar.querySelector('.sqb-img-only');
            if (imgOnly) imgOnly.style.display = el.querySelector('.draggable-image-wrapper') ? 'contents' : 'none';
            const r = el.getBoundingClientRect();
            const bw = bar.offsetWidth, bh = bar.offsetHeight;
            let top = r.top - bh - 34;                 // above the rotate handle
            if (top < 8) top = Math.min(window.innerHeight - bh - 8, r.bottom + 30);
            let left = r.left + r.width / 2 - bw / 2;
            left = Math.max(8, Math.min(window.innerWidth - bw - 8, left));
            bar.style.top = top + 'px';
            bar.style.left = left + 'px';
        }
        setInterval(updateSymbolBar, 120);

        function makeElementDraggable(el) {
            el.addEventListener('mousedown', startDrag);
            el.addEventListener('touchstart', startDrag, { passive: false });
            bindItemContextMenu(el);
        }

        /** Top-most .draggable-item under a screen point (works even if canvas is on top) */
        function hitDraggableItemAt(clientX, clientY) {
            try {
                const stack = document.elementsFromPoint(clientX, clientY) || [];
                for (let i = 0; i < stack.length; i++) {
                    const n = stack[i];
                    if (!n || !n.closest) continue;
                    if (n.classList && n.classList.contains('item-rotate-handle')) {
                        return { item: n.parentElement, handle: n, rotate: true };
                    }
                    if (n.classList && n.classList.contains('item-resize-handle')) {
                        return { item: n.parentElement, handle: n };
                    }
                    const item = n.closest('.draggable-item');
                    if (item) return { item: item, handle: null };
                }
            } catch (err) {}
            return null;
        }

        // ===== Mobile-first item drag / resize (bypasses canvas swallowing touches) =====
        let mobileItemTouchId = null;
        function mobileCanMoveItems() {
            return !drawModeOn && !eraseModeOn && !textToolActive && offSubMode === 'items';
        }
        function onMobileItemTouchStart(e) {
            if (currentDeviceMode !== 'mobile') return;
            if (!e.touches || e.touches.length !== 1) return;
            if (!mobileCanMoveItems()) return;
            const t0 = e.touches[0];
            const hit = hitDraggableItemAt(t0.clientX, t0.clientY);
            if (!hit || !hit.item) return;
            // Rotate handle (green dot on top)
            if (hit.rotate) {
                e.preventDefault();
                e.stopPropagation();
                selectItemElement(hit.item);
                beginItemRotate(hit.item, t0.clientX, t0.clientY);
                mobileItemTouchId = t0.identifier;
                return;
            }
            // Resize handle
            if (hit.handle) {
                e.preventDefault();
                e.stopPropagation();
                selectItemElement(hit.item);
                const textEl = hit.item.querySelector('.draggable-text-style');
                const symbol = hit.item.querySelector('.vector-map-symbol');
                const qrBox = hit.item.querySelector('.draggable-qrcode-wrapper');
                const imgBox = hit.item.querySelector('.draggable-image-wrapper');
                const pos = getItemPagePos(hit.item);
                let w = 80, h = 40;
                if (imgBox) {
                    w = imgBox.offsetWidth || 160;
                    h = imgBox.offsetHeight || 120;
                } else if (qrBox) {
                    w = h = qrBox.offsetWidth || 120;
                } else if (textEl) {
                    w = textEl.offsetWidth || parseFloat(textEl.style.width) || 170;
                    h = textEl.offsetHeight || parseFloat(textEl.style.minHeight) || 36;
                } else if (symbol) {
                    w = parseFloat(symbol.getAttribute('width')) || symbol.width || 45;
                    h = parseFloat(symbol.getAttribute('height')) || symbol.height || 45;
                }
                isResizingItem = true;
                itemResizeHandle = hit.handle.dataset.handle || 'se';
                itemResizeStart = {
                    cx: pos.x, cy: pos.y, w: w, h: h,
                    clientX: t0.clientX, clientY: t0.clientY,
                    textEl: textEl, symbol: symbol, qrBox: qrBox, imgBox: imgBox, el: hit.item
                };
                dragPendingEl = null;
                draggedElement = null;
                mobileItemTouchId = t0.identifier;
                return;
            }
            // Move item
            e.preventDefault();
            e.stopPropagation();
            selectItemElement(hit.item);
            mobileItemTouchId = t0.identifier;
            dragPendingEl = hit.item;
            prepCoDrag(hit.item);
            dragStartClient = { x: t0.clientX, y: t0.clientY };
            draggedElement = null;
        }
        function onMobileItemTouchMove(e) {
            if (currentDeviceMode !== 'mobile') return;
            if (mobileItemTouchId == null && !draggedElement && !isResizingItem && !dragPendingEl) return;
            if (!e.touches || !e.touches.length) return;
            // multi-touch → let pinch handle it
            if (e.touches.length > 1) {
                dragPendingEl = null;
                draggedElement = null;
                isResizingItem = false;
                isRotatingItem = false;
                itemRotateStart = null;
                mobileItemTouchId = null;
                return;
            }
            const t0 = e.touches[0];
            if (mobileItemTouchId != null && t0.identifier !== mobileItemTouchId) return;

            if (isRotatingItem) {
                e.preventDefault();
                applyItemRotateDrag(e);
                return;
            }
            if (isResizingItem) {
                e.preventDefault();
                applyItemResize(e);
                return;
            }
            if (dragPendingEl && dragStartClient && !draggedElement) {
                const dist = Math.hypot(t0.clientX - dragStartClient.x, t0.clientY - dragStartClient.y);
                if (dist >= 3) {
                    draggedElement = dragPendingEl;
                    dragPendingEl = null;
                }
            }
            if (draggedElement) {
                e.preventDefault();
                // Prefer page coordinates (same as mouse path) for correct zoom/pan
                try {
                    const coord = getCoordinates(e);
                    draggedElement.style.left = coord.x + 'px';
                    draggedElement.style.top = coord.y + 'px';
                } catch (err) {
                    const containerRect = itemContainer.getBoundingClientRect();
                    const x = (t0.clientX - containerRect.left) / zoomScale;
                    const y = (t0.clientY - containerRect.top) / zoomScale;
                    draggedElement.style.left = x + 'px';
                    draggedElement.style.top = y + 'px';
                }
                propagateCoDrag();
            }
        }
        function onMobileItemTouchEnd(e) {
            if (currentDeviceMode !== 'mobile') return;
            if (mobileItemTouchId == null && !draggedElement && !isResizingItem) return;
            // If the ended touch is ours, clear
            let still = false;
            if (e.touches) {
                for (let i = 0; i < e.touches.length; i++) {
                    if (e.touches[i].identifier === mobileItemTouchId) still = true;
                }
            }
            if (!still) {
                if (draggedElement || isResizingItem || isRotatingItem) {
                    try { updateThumbnail(); } catch (err) {}
                }
                draggedElement = null;
                dragPendingEl = null;
                isResizingItem = false;
                itemResizeHandle = null;
                itemResizeStart = null;
                isRotatingItem = false;
                itemRotateStart = null;
                mobileItemTouchId = null;
            }
        }
        // Capture phase on wrapper so we run before canvas drawing handlers
        wrapper.addEventListener('touchstart', onMobileItemTouchStart, { passive: false, capture: true });
        wrapper.addEventListener('touchmove', onMobileItemTouchMove, { passive: false, capture: true });
        wrapper.addEventListener('touchend', onMobileItemTouchEnd, { capture: true });
        wrapper.addEventListener('touchcancel', onMobileItemTouchEnd, { capture: true });


        function ensureItemResizeHandles(el) {
            if (!el) return;
            // Handles copied by cloneNode (Duplicate) have no listeners — drop and rebuild them
            el.querySelectorAll('.item-resize-handle, .item-rotate-handle').forEach(h => {
                if (!h._bound) h.remove();
            });
            if (!el.querySelector('.item-resize-handle')) {
                // Google Slides-style: 4 corner blue handles (resize width + height)
                ['nw', 'ne', 'se', 'sw'].forEach(id => {
                    const h = document.createElement('div');
                    h.className = 'item-resize-handle ' + id;
                    h.dataset.handle = id;
                    h._bound = true;
                    h.addEventListener('mousedown', onItemResizeHandleDown);
                    h.addEventListener('touchstart', onItemResizeHandleDown, { passive: false });
                    el.appendChild(h);
                });
            }
            if (!el.querySelector('.item-rotate-handle')) {
                // Green rotate handle above the top-centre (rotates ONLY this item)
                const r = document.createElement('div');
                r.className = 'item-rotate-handle';
                r.title = 'Rotate (hold Shift for 15° steps)';
                r._bound = true;
                r.addEventListener('mousedown', onItemRotateHandleDown);
                r.addEventListener('touchstart', onItemRotateHandleDown, { passive: false });
                el.appendChild(r);
            }
            // Keep the dot glued to the rotated object (also when the box is resized / text grows)
            const tgt = getItemRotateTarget(el);
            if (tgt && tgt !== el && !tgt._rotHandleRO && typeof ResizeObserver !== 'undefined') {
                tgt._rotHandleRO = new ResizeObserver(function() { updateItemRotateHandle(el); });
                tgt._rotHandleRO.observe(tgt);
            }
            updateItemRotateHandle(el);
        }

        /**
         * Office-style rotate handle: the green dot (and its stem) orbit around the
         * centre of the glyph / text box, so it always sits "above" the rotated object.
         * Uses offset* metrics (unaffected by CSS transforms) in the item's local space.
         */
        function updateItemRotateHandle(el) {
            if (!el || !el.querySelector) return;
            const h = el.querySelector('.item-rotate-handle');
            if (!h) return;
            const tgt = getItemRotateTarget(el);
            // Pivot = centre of the glyph / text box. getBoundingClientRect() centre is rotation-invariant;
            // dividing by the item's own scale keeps it correct under page zoom. (SVG nodes have no offset* metrics.)
            const er = el.getBoundingClientRect();
            const sc = (el.offsetWidth && er.width) ? (er.width / el.offsetWidth) : 1;
            let px, py, H;
            if (tgt && tgt !== el) {
                const tr = tgt.getBoundingClientRect();
                px = (tr.left + tr.width / 2 - er.left) / sc;
                py = (tr.top + tr.height / 2 - er.top) / sc;
                // Unrotated height of the glyph (bounding box would be inflated while rotated)
                H = tgt.offsetHeight || parseFloat(tgt.style.height) || parseFloat(tgt.getAttribute('height')) || (tr.height / sc);
            } else {
                px = el.offsetWidth / 2;
                py = el.offsetHeight / 2;
                H = el.offsetHeight;
            }
            const size = parseFloat(getComputedStyle(h).width) || 14;
            const dist = H / 2 + 13 + size;               // centre of dot, measured from the pivot
            const rad = getItemRotationDeg(el) * Math.PI / 180;
            h.style.left = (px + dist * Math.sin(rad)) + 'px';
            h.style.top = (py - dist * Math.cos(rad)) + 'px';
            h.style.marginLeft = '0';
            h.style.marginTop = '0';
            h.style.transform = 'translate(-50%, -50%) rotate(' + (rad * 180 / Math.PI) + 'deg)';
        }
        window.updateItemRotateHandle = updateItemRotateHandle;

        /** The inner glyph / text box that actually turns (its centre = rotation pivot) */
        function getItemRotateTarget(el) {
            const wrap = el.querySelector('.rotate-wrapper');
            if (wrap) {
                const ch = Array.from(wrap.children).find(c => !c.classList.contains('rotation-slider'));
                if (ch) return ch;
            }
            return el.querySelector('.draggable-text-style') || el;
        }

        function beginItemRotate(el, clientX, clientY) {
            const tgt = getItemRotateTarget(el);
            const r = tgt.getBoundingClientRect();
            const cx = r.left + r.width / 2;
            const cy = r.top + r.height / 2;
            isRotatingItem = true;
            itemRotateStart = {
                el: el, cx: cx, cy: cy,
                startAngle: Math.atan2(clientY - cy, clientX - cx),
                startDeg: getItemRotationDeg(el)
            };
            dragPendingEl = null;
            draggedElement = null;
            document.body.style.cursor = 'grabbing';
        }

        function onItemRotateHandleDown(e) {
            if (e.cancelable) e.preventDefault();
            e.stopPropagation();
            const el = e.currentTarget.parentElement;
            if (!el || !el.classList.contains('draggable-item')) return;
            selectItemElement(el);
            const xy = (typeof eventClientXY === 'function') ? eventClientXY(e) : { x: e.clientX, y: e.clientY };
            beginItemRotate(el, xy.x, xy.y);
        }

        function applyItemRotateDrag(e) {
            if (!isRotatingItem || !itemRotateStart) return;
            const st = itemRotateStart;
            const xy = (typeof eventClientXY === 'function') ? eventClientXY(e) : { x: e.clientX, y: e.clientY };
            const ang = Math.atan2(xy.y - st.cy, xy.x - st.cx);
            let deg = st.startDeg + (ang - st.startAngle) * 180 / Math.PI;
            if (e.shiftKey) deg = Math.round(deg / 15) * 15;
            applyItemRotation(st.el, deg);
        }

        function onItemResizeHandleDown(e) {
            if (e.cancelable) e.preventDefault();
            e.stopPropagation();
            const el = e.currentTarget.parentElement;
            if (!el || !el.classList.contains('draggable-item')) return;
            selectItemElement(el);
            const textEl = el.querySelector('.draggable-text-style');
            const symbol = el.querySelector('.vector-map-symbol');
            const qrBox = el.querySelector('.draggable-qrcode-wrapper');
            const imgBox = el.querySelector('.draggable-image-wrapper');
            const pos = getItemPagePos(el);
            let w = 80, h = 40;
            if (imgBox) {
                w = imgBox.offsetWidth || 160;
                h = imgBox.offsetHeight || 120;
            } else if (qrBox) {
                w = h = qrBox.offsetWidth || 120;
            } else if (textEl) {
                w = textEl.offsetWidth || parseFloat(textEl.style.width) || 170;
                h = textEl.offsetHeight || parseFloat(textEl.style.minHeight) || 36;
            } else if (symbol) {
                w = parseFloat(symbol.getAttribute('width')) || 45;
                h = parseFloat(symbol.getAttribute('height')) || 45;
            } else {
                w = el.offsetWidth || 80;
                h = el.offsetHeight || 40;
            }
            isResizingItem = true;
            itemResizeHandle = e.currentTarget.dataset.handle;
            const xy = (typeof eventClientXY === 'function') ? eventClientXY(e) : { x: e.clientX, y: e.clientY };
            itemResizeStart = {
                cx: pos.x, cy: pos.y, w: w, h: h,
                clientX: xy.x, clientY: xy.y,
                textEl: textEl, symbol: symbol, qrBox: qrBox, imgBox: imgBox, el: el
            };
            dragPendingEl = null;
            draggedElement = null;
        }

        function applyItemResize(e) {
            if (!isResizingItem || !itemResizeStart || !itemResizeHandle) return;
            const st = itemResizeStart;
            const xy = (typeof eventClientXY === 'function') ? eventClientXY(e) : { x: e.clientX, y: e.clientY };
            const dx = (xy.x - st.clientX) / zoomScale;
            const dy = (xy.y - st.clientY) / zoomScale;
            const id = itemResizeHandle;
            if (st.imgBox) {
                // Image keeps its own proportions: corner drag scales it, opposite corner stays fixed
                const gx = id.includes('e') ? dx : -dx;
                const gy = id.includes('s') ? dy : -dy;
                const aspect = st.w / st.h;
                const grow = Math.abs(gx) >= Math.abs(gy * aspect) ? gx : gy * aspect;
                const nw = Math.round(Math.max(20, Math.min(2400, st.w + grow)));
                const nh = Math.round(nw / aspect);
                const dW = nw - st.w, dH = nh - st.h;
                st.imgBox.style.width = nw + 'px';
                st.imgBox.style.height = nh + 'px';
                st.el.style.left = (st.cx + (id.includes('e') ? dW / 2 : -dW / 2)) + 'px';
                st.el.style.top = (st.cy + (id.includes('s') ? dH / 2 : -dH / 2)) + 'px';
                try { updateItemRotateHandle(st.el); } catch (err) {}
                return;
            }
            if (st.qrBox) {
                // QR stays square: take the stronger of the horizontal / vertical drag
                const gx = id.includes('e') ? dx : -dx;
                const gy = id.includes('s') ? dy : -dy;
                const grow = Math.abs(gx) >= Math.abs(gy) ? gx : gy;
                const mods = parseInt(st.qrBox.dataset.qrModules, 10) || 41;
                const side = Math.round(Math.max(Math.max(40, qrMinSideFor(mods) - 20), Math.min(900, st.w + grow)));
                const ds = side - st.w;
                st.qrBox.style.width = side + 'px';
                st.qrBox.style.height = side + 'px';
                st.el.style.left = (st.cx + (id.includes('e') ? ds / 2 : -ds / 2)) + 'px';
                st.el.style.top = (st.cy + (id.includes('s') ? ds / 2 : -ds / 2)) + 'px';
                try { updateItemRotateHandle(st.el); } catch (err) {}
                return;
            }
            let w = st.w, h = st.h, cx = st.cx, cy = st.cy;
            // Google Slides: opposite edge stays fixed
            // Symbols can shrink very small (6px); text boxes keep their larger minimum
            const minW = st.symbol ? 6 : 40;
            const minH = st.symbol ? 6 : 24;
            if (id.includes('e')) { w = Math.max(minW, st.w + dx); cx = st.cx - st.w / 2 + w / 2; }
            if (id.includes('w')) { w = Math.max(minW, st.w - dx); cx = st.cx + st.w / 2 - w / 2; }
            if (id.includes('s')) { h = Math.max(minH, st.h + dy); cy = st.cy - st.h / 2 + h / 2; }
            if (id.includes('n')) { h = Math.max(minH, st.h - dy); cy = st.cy + st.h / 2 - h / 2; }
            // corners that only have one letter already handled via includes
            st.el.style.left = cx + 'px';
            st.el.style.top = cy + 'px';
            if (st.textEl) {
                st.textEl.style.width = Math.round(w) + 'px';
                st.textEl.style.minHeight = Math.round(h) + 'px';
                st.textEl.style.height = Math.round(h) + 'px';
            } else if (st.symbol) {
                st.symbol.setAttribute('width', Math.round(w));
                st.symbol.setAttribute('height', Math.round(h));
                st.symbol.style.width = Math.round(w) + 'px';
                st.symbol.style.height = Math.round(h) + 'px';
            }
            try { updateItemRotateHandle(st.el); } catch (err) {}
        }

        function startDrag(e) {
            // Resize handle takes priority
            if (e.target.classList && (e.target.classList.contains('item-resize-handle') || e.target.classList.contains('item-rotate-handle'))) return;
            selectItemElement(this);
            if (drawModeOn || eraseModeOn || offSubMode !== 'items' || e.target.className === 'delete-btn' || e.target.className === 'rotation-slider' || e.button === 2) return;
            if (e.target.isContentEditable || (e.target.classList && e.target.classList.contains('is-editing'))) return;
            // Multi-touch = pinch zoom, not item drag
            if (e.touches && e.touches.length > 1) return;
            // Touch: stop scroll/page gesture so symbol moves smoothly
            if (e.cancelable && e.touches) e.preventDefault();

            const xy = (typeof eventClientXY === 'function') ? eventClientXY(e) : { x: e.clientX, y: e.clientY };
            dragPendingEl = this;
            prepCoDrag(this);
            dragStartClient = { x: xy.x, y: xy.y };
            draggedElement = null;
            // Slightly easier to start drag on touch (mobile)
            if (e.touches) this.style.cursor = 'grabbing';
        }

        function onWrapperPointerDown(e) {
            if (e.target === canvas) {
                selectItemElement(null);
            }
            if ((offSubMode === 'page' && !drawModeOn && !eraseModeOn && !textToolActive) || e.button === 2) {
                isPanning = true;
                wrapper.style.cursor = 'grabbing';
                startX = e.clientX - panX;
                startY = e.clientY - panY;
                return;
            }

            // Google Slides-style text: click or drag on page to create sized text box
            if (textToolActive && e.button === 0) {
                const onPage = e.target === canvas || e.target === itemContainer || e.target === a4Page ||
                    (e.target.closest && e.target.closest('#a4Page'));
                if (onPage && !e.target.closest('.draggable-item')) {
                    e.preventDefault();
                    e.stopPropagation();
                    const coord = getCoordinates(e);
                    isDraggingTextBox = true;
                    textDragStart = { x: coord.x, y: coord.y };
                    const prev = document.getElementById('textDragPreview');
                    if (prev.parentElement !== itemContainer) itemContainer.appendChild(prev);
                    prev.style.display = 'block';
                    prev.style.left = coord.x + 'px';
                    prev.style.top = coord.y + 'px';
                    prev.style.width = '0px';
                    prev.style.height = '0px';
                    return;
                }
            }

            // Select / node-edit / move paths when Select tool is active
            if (offSubMode === 'items' && !drawModeOn && !eraseModeOn && !textToolActive && e.target === canvas && e.button === 0) {
                const coord = getCoordinates(e);
                const mx = coord.x - globalDrawingTranslateX;
                const my = coord.y - globalDrawingTranslateY;

                // Resize / rotate handles (Google Slides style) — highest priority when selection exists
                if (hasMixedSelection()) {
                    if (hitTestRotateHandle(mx, my)) {
                        isRotatingSelection = true;
                        rotateCenter = getSelectionCenter();
                        rotatePathSnapshot = deepClonePaths(paths);
                        snapCoRotate();
                        rotateStartAngle = Math.atan2(my - rotateCenter.y, mx - rotateCenter.x);
                        canvas.style.cursor = 'grabbing';
                        return;
                    }
                    const hid = hitTestResizeHandle(mx, my);
                    if (hid) {
                        isResizingSelection = true;
                        resizeHandleId = hid;
                        resizeStartBounds = getSelectionBounds();
                        resizePathSnapshot = deepClonePaths(paths);
                        snapCoResize();
                        canvas.style.cursor = hid + '-resize';
                        return;
                    }
                }

                // Node edit: grab a vertex (other nodes stay fixed) — blocked when drawing locked
                if (!drawingLockOn && (nodeEditMode || selectedPathIndices.length)) {
                    const nodeHit = nodeHitTest(mx, my);
                    if (nodeHit) {
                        if (!selectedPathIndices.includes(nodeHit.pathIndex)) {
                            selectedPathIndices = getGroupMembers(nodeHit.pathIndex);
                        }
                        activeNode = nodeHit;
                        isDraggingNode = true;
                        nodeDragSnapshot = deepClonePaths(paths);
                        nodeEditMode = true;
                        canvas.style.cursor = 'grabbing';
                        redrawAll();
                        return;
                    }
                }

                const hit = pathHitTest(mx, my);

                if (isMovingSelectedPaths && (selectedPathIndices.length || coSelItems.length)) {
                    pathMoveStartModel = { x: mx, y: my };
                    pathMoveSnapshot = deepClonePaths(paths); snapCoMove();
                    canvas.style.cursor = 'move';
                    return;
                }

                if (hit >= 0) {
                    const additive = e.ctrlKey || e.metaKey;
                    const inMulti = !additive && selectedPathIndices.indexOf(hit) >= 0 && (selectedPathIndices.length > 1 || coSelItems.length);
                    if (!inMulti) {
                        if (!additive) clearCoSel();
                        selectPathAt(mx, my, additive);
                    }
                    // Expand to full group so all move together
                    const all = new Set();
                    selectedPathIndices.forEach(i => getGroupMembers(i).forEach(m => all.add(m)));
                    selectedPathIndices = Array.from(all);
                    isMovingSelectedPaths = true;
                    pathMoveStartModel = { x: mx, y: my };
                    pathMoveSnapshot = deepClonePaths(paths); snapCoMove();
                    canvas.style.cursor = 'move';
                    redrawAll();
                    return;
                }

                // Empty area → marquee multi-select (or Shift keeps previous)
                if (!e.ctrlKey && !e.metaKey && !e.shiftKey) clearPathSelection();
                isMarqueeSelecting = true;
                marqueeStart = { x: mx, y: my };
                const mq = document.getElementById('marqueeSelectRect');
                if (mq.parentElement !== itemContainer) itemContainer.appendChild(mq);
                mq.style.display = 'block';
                mq.style.left = mx + 'px';
                mq.style.top = my + 'px';
                mq.style.width = '0px';
                mq.style.height = '0px';
            }
        }
        wrapper.addEventListener('mousedown', onWrapperPointerDown);

        // Finger / pen: same select · move · resize · rotate · marquee on lines and roads as the mouse.
        // (Items = symbols have their own touch code; drawing / text / eraser tools keep theirs.)
        wrapper.addEventListener('touchstart', function(e) {
            if (!e.touches || e.touches.length !== 1) return;
            if (e.target !== canvas) return;
            if (drawModeOn || eraseModeOn || textToolActive || offSubMode !== 'items') return;
            const t = e.touches[0];
            const proxy = {
                target: e.target, button: 0, clientX: t.clientX, clientY: t.clientY,
                touches: e.touches, changedTouches: e.changedTouches,
                ctrlKey: false, metaKey: false, shiftKey: false, altKey: false,
                cancelable: e.cancelable, preventDefault: function() {}, stopPropagation: function() {}
            };
            onWrapperPointerDown(proxy);
            if ((isMarqueeSelecting || isMovingSelectedPaths || isRotatingSelection || isResizingSelection || isDraggingNode) && e.cancelable) {
                e.preventDefault();       // no page scroll / ghost mouse events while dragging
            }
        }, { passive: false });

        function onPointerMoveWindow(e) {
            // Ignore multi-touch here (pinch handled on wrapper)
            if (e.touches && e.touches.length > 1) return;
            if (isPanning) {
                const xy = (typeof eventClientXY === 'function') ? eventClientXY(e) : { x: e.clientX, y: e.clientY };
                panX = xy.x - startX;
                panY = xy.y - startY;
                updateTransform();
            } else if (isRotatingSelection && rotateCenter && rotatePathSnapshot) {
                const coord = getCoordinates(e);
                const mx = coord.x - globalDrawingTranslateX;
                const my = coord.y - globalDrawingTranslateY;
                const ang = Math.atan2(my - rotateCenter.y, mx - rotateCenter.x);
                let dAng = ang - rotateStartAngle;
                if (e.shiftKey) { const stp = Math.PI / 12; dAng = Math.round(dAng / stp) * stp; }
                applySelectionRotate(dAng);
                redrawAll();
            } else if (isResizingSelection && resizeStartBounds) {
                const coord = getCoordinates(e);
                const mx = coord.x - globalDrawingTranslateX;
                const my = coord.y - globalDrawingTranslateY;
                applySelectionScaleFromHandle(mx, my);
                redrawAll();
            } else if (isMarqueeSelecting && marqueeStart) {
                const coord = getCoordinates(e);
                const mx = coord.x - globalDrawingTranslateX;
                const my = coord.y - globalDrawingTranslateY;
                const x0 = Math.min(marqueeStart.x, mx);
                const y0 = Math.min(marqueeStart.y, my);
                const w = Math.abs(mx - marqueeStart.x);
                const h = Math.abs(my - marqueeStart.y);
                const mq = document.getElementById('marqueeSelectRect');
                mq.style.left = x0 + 'px';
                mq.style.top = y0 + 'px';
                mq.style.width = w + 'px';
                mq.style.height = h + 'px';
            } else if (isDraggingNode && activeNode && nodeDragSnapshot) {
                const coord = getCoordinates(e);
                let mx = coord.x - globalDrawingTranslateX;
                let my = coord.y - globalDrawingTranslateY;
                const sn = magneticSnapPoint(mx, my, activeNode.pathIndex, activeNode.pointIndex, isSnapBypassEvent(e));
                mx = sn.x;
                my = sn.y;
                // Restore snapshot then move ONLY this node — other nodes steady
                paths = deepClonePaths(nodeDragSnapshot);
                const p = paths[activeNode.pathIndex];
                if (p && p.points && p.points[activeNode.pointIndex]) {
                    p.points[activeNode.pointIndex].x = mx;
                    p.points[activeNode.pointIndex].y = my;
                }
                redrawAll();
            } else if (isDraggingTextBox && textDragStart) {
                const coord = getCoordinates(e);
                const x0 = Math.min(textDragStart.x, coord.x);
                const y0 = Math.min(textDragStart.y, coord.y);
                const w = Math.abs(coord.x - textDragStart.x);
                const h = Math.abs(coord.y - textDragStart.y);
                const prev = document.getElementById('textDragPreview');
                prev.style.left = x0 + 'px';
                prev.style.top = y0 + 'px';
                prev.style.width = w + 'px';
                prev.style.height = h + 'px';
            } else if (isMovingSelectedPaths && pathMoveStartModel && (selectedPathIndices.length || coSelItems.length)) {
                const coord = getCoordinates(e);
                const mx = coord.x - globalDrawingTranslateX;
                const my = coord.y - globalDrawingTranslateY;
                const dx = mx - pathMoveStartModel.x;
                const dy = my - pathMoveStartModel.y;
                paths = deepClonePaths(pathMoveSnapshot);
                applyPathMoveDelta(dx, dy);
                applyCoMove(dx, dy);
                redrawAll();
            } else if (isMovingDrawingBlock) {
                const rect = itemContainer.getBoundingClientRect();
                globalDrawingTranslateX = (e.clientX - rect.left) / zoomScale - blockOffsetX;
                globalDrawingTranslateY = (e.clientY - rect.top) / zoomScale - blockOffsetY;
                redrawAll();
            } else if (isRotatingItem) {
                if (e.cancelable) e.preventDefault();
                applyItemRotateDrag(e);
            } else if (isResizingItem) {
                if (e.cancelable) e.preventDefault();
                applyItemResize(e);
            } else if (dragPendingEl && dragStartClient && !draggedElement) {
                const xy = (typeof eventClientXY === 'function') ? eventClientXY(e) : { x: e.clientX, y: e.clientY };
                const dist = Math.hypot(xy.x - dragStartClient.x, xy.y - dragStartClient.y);
                // Mobile: lower threshold so move starts sooner
                const thr = (e.touches || e.changedTouches) ? Math.min(DRAG_THRESHOLD_PX, 4) : DRAG_THRESHOLD_PX;
                if (dist >= thr) {
                    draggedElement = dragPendingEl;
                    dragPendingEl = null;
                }
            }
            if (draggedElement) {
                if (e.cancelable) e.preventDefault();
                const xy = (typeof eventClientXY === 'function') ? eventClientXY(e) : { x: e.clientX, y: e.clientY };
                try {
                    const modelCoord = getCoordinates(e);
                    draggedElement.style.left = modelCoord.x + 'px';
                    draggedElement.style.top = modelCoord.y + 'px';
                } catch (err) {
                    const containerRect = itemContainer.getBoundingClientRect();
                    draggedElement.style.left = ((xy.x - containerRect.left) / zoomScale) + 'px';
                    draggedElement.style.top = ((xy.y - containerRect.top) / zoomScale) + 'px';
                }
                propagateCoDrag();
            }
        }
        window.addEventListener('mousemove', onPointerMoveWindow);
        window.addEventListener('touchmove', onPointerMoveWindow, { passive: false });

        function onPointerUpWindow(e) {
            if (isRotatingItem) {
                isRotatingItem = false;
                itemRotateStart = null;
                document.body.style.cursor = '';
                try { updateThumbnail(); } catch (err) {}
                return;
            }
            if (isRotatingSelection) {
                isRotatingSelection = false;
                rotateCenter = null;
                rotatePathSnapshot = null;
                rotateStartAngle = 0;
                lastActionType = 'draw';
                redrawAll();
                refreshLayerList();
                return;
            }
            if (isResizingSelection) {
                isResizingSelection = false;
                resizeHandleId = null;
                resizeStartBounds = null;
                resizePathSnapshot = null;
                lastActionType = 'draw';
                redrawAll();
                refreshLayerList();
                return;
            }
            if (isMarqueeSelecting && marqueeStart) {
                const coord = getCoordinates(e);
                const mx = coord.x - globalDrawingTranslateX;
                const my = coord.y - globalDrawingTranslateY;
                const additive = e.ctrlKey || e.metaKey || e.shiftKey;
                const w = Math.abs(mx - marqueeStart.x);
                const h = Math.abs(my - marqueeStart.y);
                document.getElementById('marqueeSelectRect').style.display = 'none';
                isMarqueeSelecting = false;
                if (w > 6 || h > 6) {
                    selectPathsInMarquee(marqueeStart.x, marqueeStart.y, mx, my, additive);
                }
                marqueeStart = null;
                return;
            }
            if (isDraggingNode) {
                isDraggingNode = false;
                nodeDragSnapshot = null;
                lastActionType = 'draw';
                redrawAll();
                return;
            }
            if (isDraggingTextBox && textDragStart) {
                const coord = getCoordinates(e);
                let x0 = Math.min(textDragStart.x, coord.x);
                let y0 = Math.min(textDragStart.y, coord.y);
                let w = Math.abs(coord.x - textDragStart.x);
                let h = Math.abs(coord.y - textDragStart.y);
                document.getElementById('textDragPreview').style.display = 'none';
                isDraggingTextBox = false;
                // Google Slides: tiny click → default size at click point; drag → exact size
                if (w < 12 && h < 12) {
                    w = 180;
                    h = 40;
                    x0 = textDragStart.x;
                    y0 = textDragStart.y;
                }
                const finalW = Math.max(w, 60);
                const finalH = Math.max(h, 28);
                const cx = x0 + finalW / 2;
                const cy = y0 + finalH / 2;
                addCustomText(null, null, cx, cy, finalW, finalH);
                textDragStart = null;
                return;
            }
            if (isMovingSelectedPaths && pathMoveSnapshot) {
                lastActionType = 'draw';
            }
            isPanning = false;
            isMovingDrawingBlock = false;
            isMovingSelectedPaths = false;
            pathMoveStartModel = null;
            pathMoveSnapshot = null;
            draggedElement = null;
            dragPendingEl = null;
            dragStartClient = null;
            isResizingItem = false;
            itemResizeHandle = null;
            itemResizeStart = null;
            updateToolButtonsUI();
        }
        window.addEventListener('mouseup', onPointerUpWindow);
        window.addEventListener('touchend', onPointerUpWindow);
        window.addEventListener('touchcancel', onPointerUpWindow);

        function alignSelectedItemOnPage(pos) {
            const target = selectedDraggableItem || (activeTextBox && activeTextBox.closest('.draggable-item'));
            if (!target) {
                showToast('Select a symbol or text box on the map first');
                return;
            }
            if (pos === 'left') target.style.left = '120px';
            if (pos === 'center') target.style.left = (pageTargetWidth / 2) + 'px';
            if (pos === 'right') target.style.left = (pageTargetWidth - 120) + 'px';
            if (pos === 'top') target.style.top = '190px';
            if (pos === 'middle') target.style.top = (pageTargetHeight / 2) + 'px';
            if (pos === 'bottom') target.style.top = (pageTargetHeight - 160) + 'px';
            closeAllDropdowns();
        }

        function getSelectedLayerItem() {
            return selectedDraggableItem || (activeTextBox && activeTextBox.closest('.draggable-item')) || null;
        }

        function listLayerItems() {
            return Array.from(itemContainer.querySelectorAll(':scope > .draggable-item'));
        }

        function getItemZ(el) {
            const z = parseInt(el.style.zIndex || window.getComputedStyle(el).zIndex, 10);
            return isFinite(z) ? z : 50;
        }

        /** Google slides / Office style layer order */
        function bringSelectedToFront() {
            const el = getSelectedLayerItem();
            if (!el) { showToast('Select a symbol or text box first'); return; }
            itemContainer.appendChild(el);
            let maxZ = 50;
            listLayerItems().forEach(n => { maxZ = Math.max(maxZ, getItemZ(n)); });
            el.style.zIndex = String(maxZ + 1);
            selectItemElement(el);
            showToast('⬆️ Brought to front');
        }

        function sendSelectedToBack() {
            const el = getSelectedLayerItem();
            if (!el) { showToast('Select a symbol or text box first'); return; }
            const canvasEl = document.getElementById('mapCanvas');
            if (canvasEl && canvasEl.parentElement === itemContainer) {
                if (canvasEl.nextSibling) itemContainer.insertBefore(el, canvasEl.nextSibling);
                else itemContainer.appendChild(el);
            } else {
                itemContainer.insertBefore(el, itemContainer.firstChild);
            }
            let minZ = 50;
            listLayerItems().forEach(n => { if (n !== el) minZ = Math.min(minZ, getItemZ(n)); });
            el.style.zIndex = String(Math.max(1, minZ - 1));
            selectItemElement(el);
            showToast('⬇️ Sent to back');
        }

        function bringSelectedForward() {
            const el = getSelectedLayerItem();
            if (!el) { showToast('Select a symbol or text box first'); return; }
            let next = el.nextElementSibling;
            while (next && !next.classList.contains('draggable-item')) next = next.nextElementSibling;
            if (!next) { showToast('Already at front'); return; }
            if (next.nextSibling) itemContainer.insertBefore(el, next.nextSibling);
            else itemContainer.appendChild(el);
            el.style.zIndex = String(Math.max(getItemZ(el), getItemZ(next)) + 1);
            selectItemElement(el);
            showToast('⬆️ Brought forward');
        }

        function sendSelectedBackward() {
            const el = getSelectedLayerItem();
            if (!el) { showToast('Select a symbol or text box first'); return; }
            let prev = el.previousElementSibling;
            while (prev && !prev.classList.contains('draggable-item')) prev = prev.previousElementSibling;
            if (!prev) { showToast('Already at back'); return; }
            itemContainer.insertBefore(el, prev);
            const pz = getItemZ(prev);
            el.style.zIndex = String(Math.max(1, Math.min(getItemZ(el), pz) - 1));
            selectItemElement(el);
            showToast('⬇️ Sent backward');
        }

        window.bringSelectedToFront = bringSelectedToFront;
        window.sendSelectedToBack = sendSelectedToBack;
        window.bringSelectedForward = bringSelectedForward;
        window.sendSelectedBackward = sendSelectedBackward;

        function deleteSelectedItem() {
            if (selectedDraggableItem) {
                selectedDraggableItem.remove();
                selectedDraggableItem = null;
            }
        }

        function toggleRotateTab() {
            rotateTabActive = !rotateTabActive;
            const rtb = document.getElementById('rotateToggleBtn'); if (rtb) rtb.classList.toggle('active', rotateTabActive);
            document.querySelectorAll('.rotation-slider').forEach(s => {
                s.style.display = rotateTabActive ? 'block' : 'none';
            });
        }

        /** Read rotation degrees for a draggable item (slider, style, or computed matrix) */
        function getItemRotationDeg(item) {
            if (!item) return 0;
            // 1) Explicit data-rotation (set by slider / rotate menu) — most reliable
            const dr = item.getAttribute('data-rotation');
            if (dr != null && dr !== '') {
                const v = parseFloat(dr);
                if (isFinite(v)) return ((v % 360) + 360) % 360;
            }
            // 2) Slider value
            const slider = item.querySelector('.rotation-slider');
            if (slider && slider.value !== '' && slider.value != null) {
                const v = parseFloat(slider.value);
                if (isFinite(v) && Math.abs(v) > 0.01) return ((v % 360) + 360) % 360;
            }
            // 3) Inline style transform rotate(...) on glyph / text only — NOT computed matrix
            //    (matrix from parent scale/translate confuses Chrome vs Edge)
            function angleFromInline(el) {
                if (!el || !el.style) return null;
                const tr = el.style.transform || '';
                const m = tr.match(/rotate\(\s*([-\d.]+)\s*deg\s*\)/i);
                if (m) return parseFloat(m[1]);
                return null;
            }
            const candidates = [
                item.querySelector('.draggable-text-style'),
                item.querySelector('.vector-map-symbol'),
                item.querySelector('.rotate-wrapper')
            ];
            for (let i = 0; i < candidates.length; i++) {
                const a = angleFromInline(candidates[i]);
                if (a != null && isFinite(a) && Math.abs(a) > 0.05) {
                    return ((a % 360) + 360) % 360;
                }
            }
            // 4) Slider may be exactly 0
            if (slider) {
                const v = parseFloat(slider.value);
                if (isFinite(v)) return ((v % 360) + 360) % 360;
            }
            return 0;
        }

        /** Apply rotation consistently: slider value + transform on glyph/text */
        function applyItemRotation(item, deg) {
            if (!item) return;
            deg = ((parseFloat(deg) || 0) % 360 + 360) % 360;
            // Persist on dataset — reliable in Chrome even if transform is hidden/optimized away
            item.setAttribute('data-rotation', String(deg));
            const slider = item.querySelector('.rotation-slider');
            if (slider) {
                slider.value = String(Math.round(deg));
                slider.setAttribute('value', String(Math.round(deg)));
            }
            const wrap = item.querySelector('.rotate-wrapper');
            if (wrap) {
                wrap.style.transform = '';
                Array.from(wrap.children).forEach(function(ch) {
                    if (ch.classList.contains('rotation-slider')) return;
                    ch.style.transform = deg ? ('rotate(' + deg + 'deg)') : '';
                    ch.setAttribute('data-rotation', String(deg));
                });
            }
            const text = item.querySelector('.draggable-text-style');
            if (text && (!wrap || !wrap.contains(text))) {
                text.style.transform = deg ? ('rotate(' + deg + 'deg)') : '';
            }
            // Green dot follows the rotation (Office-style)
            try { updateItemRotateHandle(item); } catch (err) {}
        }

        function rotateElement(slider) {
            if (!slider) return;
            const deg = parseFloat(slider.value) || 0;
            const item = slider.closest('.draggable-item');
            if (item) applyItemRotation(item, deg);
            else {
                const wrap = slider.closest('.rotate-wrapper');
                if (wrap) {
                    Array.from(wrap.children).forEach(function(ch) {
                        if (ch === slider || ch.classList.contains('rotation-slider')) return;
                        ch.style.transform = 'rotate(' + deg + 'deg)';
                    });
                }
            }
        }
        window.getItemRotationDeg = getItemRotationDeg;
        window.applyItemRotation = applyItemRotation;


        function hideItemContextMenu() {
            document.getElementById('itemContextMenu').classList.remove('open');
        }

        function showItemContextMenu(clientX, clientY) {
            hidePathContextMenu();
            const menu = document.getElementById('itemContextMenu');
            if (!menu) return;
            menu.classList.add('open');
            menu.style.left = '0px';
            menu.style.top = '0px';
            menu.style.maxHeight = '';
            menu.style.overflowY = '';
            const pad = 8;
            const mw = menu.offsetWidth || 240;
            const mh = menu.offsetHeight || 320;
            const maxH = Math.max(160, window.innerHeight - pad * 2);
            let left = clientX;
            let top = clientY;
            if (left + mw > window.innerWidth - pad) left = window.innerWidth - mw - pad;
            if (left < pad) left = pad;
            if (mh > maxH) {
                menu.style.maxHeight = maxH + 'px';
                menu.style.overflowY = 'auto';
            }
            const useH = Math.min(mh, maxH);
            if (top + useH > window.innerHeight - pad) top = window.innerHeight - useH - pad;
            if (top < pad) top = pad;
            menu.style.left = left + 'px';
            menu.style.top = top + 'px';
        }

        function bindItemContextMenu(el) {
            if (!el || el.dataset.ctxBound === '1') return;
            el.dataset.ctxBound = '1';
            el.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                e.stopPropagation();
                selectItemElement(el);
                showItemContextMenu(e.clientX, e.clientY);
            });
        }

        function getSelectedItemRotateWrapper() {
            if (!selectedDraggableItem) return null;
            return selectedDraggableItem.querySelector('.rotate-wrapper');
        }

        function getSelectedItemSlider() {
            if (!selectedDraggableItem) return null;
            return selectedDraggableItem.querySelector('.rotation-slider');
        }

        function itemRotateBy(deg) {
            const item = selectedDraggableItem || (activeTextBox && activeTextBox.closest('.draggable-item'));
            if (!item) {
                showToast('Select a symbol or text first');
                hideItemContextMenu();
                return;
            }
            const current = getItemRotationDeg(item);
            let next = (current + deg) % 360;
            if (next < 0) next += 360;
            applyItemRotation(item, next);
            hideItemContextMenu();
            showToast('Rotated ' + deg + '°');
        }

        function itemShowFreeRotate() {
            if (!selectedDraggableItem) {
                showToast('Select a symbol or text first');
                hideItemContextMenu();
                return;
            }
            rotateTabActive = true;
            const rtb = document.getElementById('rotateToggleBtn'); if (rtb) rtb.classList.add('active');
            const slider = getSelectedItemSlider();
            if (slider) {
                slider.style.display = 'block';
                showToast('Use the slider under the object to rotate freely');
            } else {
                showToast('Rotation slider not available on this item');
            }
            hideItemContextMenu();
        }

        function editLabel(span) {
            const current = span.innerText;
            const currentFs = span.style.fontSize || '12px';
            const input = document.createElement('textarea');
            input.value = current;
            input.rows = Math.max(2, (current.match(/\n/g) || []).length + 1);
            input.style.cssText = `font-size:${currentFs};font-weight:bold;width:130px;min-height:36px;padding:3px 5px;border:2px solid #1a73e8;border-radius:4px;text-align:center;line-height:1.25;`;
            span.replaceWith(input);
            input.focus();
            input.select();

            function commitEdit() {
                const newSpan = document.createElement('span');
                newSpan.className = 'icon-label editable-label';
                newSpan.style.fontSize = currentFs;
                const newVal = input.value.trim();
                newSpan.innerText = newVal;
                newSpan.style.display = newVal ? 'block' : 'none';
                newSpan.ondblclick = function() { this.style.display = 'block'; editLabel(this); };
                input.replaceWith(newSpan);
            }
            input.addEventListener('blur', commitEdit);
            input.addEventListener('keydown', e => {
                if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey) {
                    e.preventDefault();
                    input.blur();
                }
            });
        }

        // ================= TEXT BOXES, FONT FORMATTING & ALIGNMENT =================
        const DEFAULT_TEXT_SIZE = '12px';          // size of every NEW text box unless the user picks another in the toolbar
        let defaultTextSize = DEFAULT_TEXT_SIZE;   // toolbar size while no text box is selected (used for the next box)

        function getSelectedTextFont() {
            const famEl = document.getElementById('fontFamilySelect');
            const sizeEl = document.getElementById('fontSizeSelect');
            return {
                family: (famEl && famEl.value) ? famEl.value : 'Arial',
                size: (sizeEl && sizeEl.value) ? sizeEl.value : DEFAULT_TEXT_SIZE
            };
        }

        /** Show a size in the toolbar box (adds the option if it is not in the list) */
        function setFontSizeSelect(px) {
            const sel = document.getElementById('fontSizeSelect');
            if (!sel) return;
            const val = Math.round(px) + 'px';
            let found = false;
            for (const opt of sel.options) { if (opt.value === val) { found = true; break; } }
            if (!found) {
                const o = document.createElement('option');
                o.value = val;
                o.textContent = Math.round(px);
                // keep the list sorted small → big
                let placed = false;
                for (const opt of sel.options) {
                    if (parseInt(opt.value, 10) > Math.round(px)) { sel.insertBefore(o, opt); placed = true; break; }
                }
                if (!placed) sel.appendChild(o);
            }
            sel.value = val;
        }

        function selectTextBox(textDiv) {
            if (!textDiv) return;
            document.querySelectorAll('.draggable-text-style.is-selected').forEach(node => {
                if (node !== textDiv) node.classList.remove('is-selected');
            });
            activeTextBox = textDiv;
            textDiv.classList.add('is-selected');
            selectItemElement(textDiv.closest('.draggable-item'));
            // toolbar always shows the real size of the box you are working on
            const boxPx = parseFloat(textDiv.style.fontSize) || parseFloat(getComputedStyle(textDiv).fontSize);
            if (boxPx) setFontSizeSelect(boxPx);
        }

        function stepFontSize(delta) {
            const sel = document.getElementById('fontSizeSelect');
            const hasBox = !!(activeTextBox && activeTextBox.isConnected);
            let curr = parseFloat(sel.value) || 12;
            if (hasBox) {
                curr = parseFloat(activeTextBox.style.fontSize) || parseFloat(getComputedStyle(activeTextBox).fontSize) || curr;
            }
            const nextPx = Math.max(6, Math.min(72, Math.round(curr) + delta));
            const next = nextPx + 'px';
            if (hasBox) activeTextBox.style.fontSize = next;
            else defaultTextSize = next;
            setFontSizeSelect(nextPx);
            showToast('Font size ' + nextPx + ' px' + (hasBox ? '' : ' (for next text box)'));
        }

        function toggleTextFormat(type) {
            if (!activeTextBox) {
                showToast('Click a Text Box first to format');
                return;
            }
            if (type === 'bold') {
                const isNormal = activeTextBox.style.fontWeight === 'normal';
                activeTextBox.style.fontWeight = isNormal ? 'bold' : 'normal';
            } else if (type === 'italic') {
                const isItalic = activeTextBox.style.fontStyle === 'italic';
                activeTextBox.style.fontStyle = isItalic ? 'normal' : 'italic';
            } else if (type === 'underline') {
                const isU = activeTextBox.style.textDecoration === 'underline';
                activeTextBox.style.textDecoration = isU ? 'none' : 'underline';
            }
        }

        function applyTextColor(colorVal) {
            document.getElementById('textColorIndicator').style.borderBottomColor = colorVal;
            if (activeTextBox) {
                activeTextBox.style.color = colorVal;
            }
        }

        function setTextAlignment(alignVal) {
            if (!activeTextBox) {
                showToast('Select a Text Box first to change alignment');
                return;
            }
            activeTextBox.style.textAlign = alignVal;
            closeAllDropdowns();
        }

        function setTextLineHeight(lhVal) {
            if (!activeTextBox) {
                showToast('Select a Text Box first');
                return;
            }
            activeTextBox.style.lineHeight = lhVal;
            closeAllDropdowns();
        }

        function bindTextBoxEditing(textDiv) {
            if (!textDiv || textDiv.dataset.boundEdit === '1') return;
            textDiv.dataset.boundEdit = '1';
            textDiv.addEventListener('click', (e) => {
                e.stopPropagation();
                selectTextBox(textDiv);
            });
            textDiv.addEventListener('dblclick', (e) => {
                e.stopPropagation();
                startTextBoxEdit(textDiv);
            });
        }

        function startTextBoxEdit(textDiv) {
            if (textDiv.isContentEditable) return;
            // Cancel any pending drag so edit never shifts the box
            dragPendingEl = null;
            dragStartClient = null;
            draggedElement = null;
            selectTextBox(textDiv);
            const parentItem = textDiv.closest('.draggable-item');
            // Freeze page position (centre) before layout changes from editing styles
            if (parentItem) {
                const pos = getItemPagePos(parentItem);
                parentItem.style.left = pos.x + 'px';
                parentItem.style.top = pos.y + 'px';
                // Keep box width stable so translate(-50%,-50%) does not jump left
                const tw = textDiv.offsetWidth || parseFloat(textDiv.style.width) || 170;
                textDiv.style.width = Math.max(tw, 60) + 'px';
                parentItem.classList.add('text-editing-active');
            }
            if (textDiv.classList.contains('is-placeholder')) {
                textDiv.textContent = '';
                textDiv.classList.remove('is-placeholder');
            }
            textDiv.classList.add('is-editing');
            textDiv.contentEditable = 'true';
            textDiv.focus();

            function onTabKey(ev) {
                if (ev.key !== 'Tab') return;
                ev.preventDefault();
                // Google Slides-style indent: insert 4 spaces at caret
                document.execCommand('insertText', false, '    ');
            }
            textDiv.addEventListener('keydown', onTabKey);

            function finish() {
                textDiv.contentEditable = 'false';
                textDiv.classList.remove('is-editing');
                textDiv.classList.remove('is-selected');
                if (parentItem) parentItem.classList.remove('text-editing-active');
                textDiv.removeEventListener('blur', finish);
                textDiv.removeEventListener('keydown', onTabKey);
                let val = (textDiv.innerText || '').trim();
                if (!val) {
                    textDiv.textContent = 'Type here…';
                    textDiv.classList.add('is-placeholder');
                } else {
                    delete textDiv.dataset.autoRemove;
                }
            }
            textDiv.addEventListener('blur', finish);
        }

        function activateTextTool() {
            if (drawingLockOn) {
                showToast('Drawing locked — unlock to add text');
                return;
            }
            finishActiveMultiVertexPath();
            clearPathSelection();
            if (eraseModeOn) toggleEraserMode();
            drawModeOn = false;
            textToolActive = true;
            offSubMode = 'items';
            updateToolButtonsUI();
            const btn = document.getElementById('textToolBtn');
            if (btn) btn.classList.add('active');
            canvas.style.cursor = 'crosshair';
            wrapper.style.cursor = 'crosshair';
            showToast('Text tool ON — click or drag on the map where you need the box (Google Slides style)');
        }

        function deactivateTextTool() {
            textToolActive = false;
            isDraggingTextBox = false;
            textDragStart = null;
            const prev = document.getElementById('textDragPreview');
            if (prev) prev.style.display = 'none';
            const btn = document.getElementById('textToolBtn');
            if (btn) btn.classList.remove('active');
            wrapper.style.cursor = '';
        }

        function addCustomText(initialText, initialFont, posX, posY, boxW, boxH) {
            deactivateTextTool();
            activateSelectTool();
            const font = initialFont || getSelectedTextFont();
            const el = document.createElement('div');
            el.className = 'draggable-item';
            const cx = (typeof posX === 'number') ? posX : (pageTargetWidth / 2);
            const cy = (typeof posY === 'number') ? posY : (pageTargetHeight / 2);
            el.style.left = cx + 'px';
            el.style.top = cy + 'px';
            const displayState = rotateTabActive ? 'block' : 'none';
            const hasText = initialText && String(initialText).trim();
            const phClass = hasText ? '' : ' is-placeholder';
            const w = (boxW && boxW > 40) ? Math.round(boxW) : 170;
            const h = (boxH && boxH > 24) ? Math.round(boxH) : 36;

            el.innerHTML = `
                <div class="rotate-wrapper">
                    <div class="draggable-text-style${phClass}" style="font-size:${font.size};font-family:${font.family};width:${w}px;min-height:${h}px;" contenteditable="false">Type here…</div>
                    <input type="range" class="rotation-slider" min="0" max="360" value="0" style="display:${displayState};" oninput="rotateElement(this)">
                </div>
                <div class="delete-btn" onclick="this.parentElement.remove()">✕</div>
            `;
            makeElementDraggable(el);
            bindItemContextMenu(el);
            itemContainer.appendChild(el);
            const textDiv = el.querySelector('.draggable-text-style');
            if (hasText) textDiv.innerText = String(initialText).trim();
            bindTextBoxEditing(textDiv);
            setTimeout(() => startTextBoxEdit(textDiv), 30);
            return textDiv;
        }

        // Clipboard has two formats: editable native map data for this app, plus PNG for Office.
        function captureInternalMapSelection() {
            const idx = getExpandedSelectedPathIndices ? getExpandedSelectedPathIndices() : selectedPathIndices.slice();
            const itemEls = [];
            if (selectedDraggableItem && selectedDraggableItem.isConnected) itemEls.push(selectedDraggableItem);
            (coSelItems || []).forEach(el => { if (el && el.isConnected && !itemEls.includes(el)) itemEls.push(el); });
            if (!idx.length && !itemEls.length) return false;
            locationMapInternalClipboard = {
                paths: idx.map(i => paths[i]).filter(Boolean).map(p => JSON.parse(JSON.stringify(p))),
                items: itemEls.map(el => ({ html: el.outerHTML, left: parseFloat(el.style.left) || 0, top: parseFloat(el.style.top) || 0 }))
            };
            return true;
        }

        function prepareClonedMapItem(clone) {
            clone.classList.remove('selected-item', 'co-selected-item');
            clone.querySelectorAll('.delete-btn, .rotation-slider').forEach(n => {
                if (n.classList.contains('rotation-slider') && rotateTabActive) n.style.display = 'block';
            });
            makeElementDraggable(clone);
            clone.querySelectorAll('.editable-label').forEach(span => { span.ondblclick = function() { editLabel(this); }; });
            clone.querySelectorAll('.draggable-text-style').forEach(td => { td.dataset.boundEdit = ''; bindTextBoxEditing(td); });
            if (typeof bindItemContextMenu === 'function') bindItemContextMenu(clone);
            return clone;
        }

        function pasteInternalMapSelection() {
            const clip = locationMapInternalClipboard;
            if (!clip) return false;
            const offset = 20, newPathIndices = [], newItems = [], groupMap = {};
            (clip.paths || []).forEach(src => {
                const clone = JSON.parse(JSON.stringify(src));
                clone.points = (src.points || []).map(pt => ({...pt, x: pt.x + offset, y: pt.y + offset}));
                if (src.groupId != null) { if (!groupMap[src.groupId]) groupMap[src.groupId] = nextGroupId++; clone.groupId = groupMap[src.groupId]; }
                paths.push(clone); newPathIndices.push(paths.length - 1);
            });
            (clip.items || []).forEach(data => {
                const holder = document.createElement('div'); holder.innerHTML = data.html;
                const clone = holder.firstElementChild; if (!clone) return;
                clone.style.left = (data.left + offset) + 'px'; clone.style.top = (data.top + offset) + 'px';
                prepareClonedMapItem(clone); itemContainer.appendChild(clone); newItems.push(clone);
            });
            clearPathSelection();
            selectedPathIndices = newPathIndices;
            coSelItems = newItems;
            newItems.forEach(el => el.classList.add('co-selected-item'));
            selectedDraggableItem = newItems.length === 1 && !newPathIndices.length ? newItems[0] : null;
            if (newPathIndices.length) { lastActionType = 'draw'; redrawAll(); }
            if (newItems.length) refreshLayerList();
            showToast('Pasted editable map objects — original format and styles preserved');
            return true;
        }

        async function copySelectionForOffice() {
            try {
                if (!captureInternalMapSelection()) throw new Error('Select a symbol, text, road or drawing first');
                let source = null;
                if (selectedDraggableItem && selectedDraggableItem.isConnected && !selectedPathIndices.length) {
                    if (typeof html2canvas !== 'function') throw new Error('Image renderer unavailable');
                    source = await html2canvas(selectedDraggableItem, {backgroundColor: null, scale: 2, useCORS: true});
                } else {
                    const b = getSelectionBounds();
                    if (!b) throw new Error('Selection copied for this map; Office image export unavailable for this selection');
                    const pad = 12, sx = Math.max(0, Math.floor(b.x - pad)), sy = Math.max(0, Math.floor(b.y - pad));
                    const sw = Math.min(canvas.width - sx, Math.ceil(b.w + pad * 2));
                    const sh = Math.min(canvas.height - sy, Math.ceil(b.h + pad * 2));
                    if (sw <= 0 || sh <= 0) throw new Error('Selection is outside the map page');
                    source = document.createElement('canvas'); source.width = sw * 2; source.height = sh * 2;
                    const c = source.getContext('2d'); c.scale(2, 2); c.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
                }
                const blob = await new Promise(resolve => source.toBlob(resolve, 'image/png'));
                if (blob && navigator.clipboard && window.ClipboardItem && navigator.clipboard.write) {
                    await navigator.clipboard.write([new ClipboardItem({'image/png': blob})]);
                    showToast('Copied: editable in Location Map; image format in MS Office / OpenOffice');
                } else { showToast('Copied in editable Location Map format. Office image clipboard is unavailable here.'); }
            } catch (err) { showToast(err.message || 'Copy failed'); }
        }
        window.copySelectionForOffice = copySelectionForOffice;
        function pasteIntoMap() { if (pasteInternalMapSelection()) return; pasteTextFromClipboard(); }
        window.pasteIntoMap = pasteIntoMap;

        function showClipboardHelp() {
            alert('Clipboard compatibility settings / help\n\n• Copy (Ctrl+C) keeps symbols, text and drawings editable when pasted back into Location Map.\n• Paste (Ctrl+V) in MS Word, PowerPoint, Excel, LibreOffice or OpenOffice.\n• To paste an image from Office into this map, copy it there and press Ctrl+V on the map page.\n• Browser clipboard image access requires HTTPS or localhost; if blocked, the app downloads a PNG instead.\n• Ctrl+V inside Location Map pastes native editable objects with their styles; Ctrl+D duplicates them.');
        }
        window.showClipboardHelp = showClipboardHelp;

        function insertPastedImage(blob) {
            const url = URL.createObjectURL(blob);
            const el = document.createElement('div');
            el.className = 'draggable-item pasted-image-item';
            el.style.left = '100px'; el.style.top = '100px'; el.style.width = '220px'; el.style.height = '160px';
            el.style.zIndex = String(Date.now());
            const img = document.createElement('img'); img.src = url; img.alt = 'Pasted image';
            img.style.cssText = 'width:100%;height:100%;object-fit:contain;display:block;pointer-events:none;';
            el.appendChild(img);
            const del = document.createElement('div'); del.className = 'delete-btn'; del.textContent = '✕';
            del.onclick = () => { URL.revokeObjectURL(url); el.remove(); updateThumbnail(); };
            el.appendChild(del);
            itemContainer.appendChild(el); makeElementDraggable(el); bindItemContextMenu(el); selectItemElement(el);
            showToast('Image pasted into map — drag to position and resize'); refreshLayerList();
        }
        document.addEventListener('paste', (e) => {
            const t = e.target;
            if (t && (t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName))) return;
            const items = e.clipboardData && e.clipboardData.items;
            if (!items) return;
            for (let i = 0; i < items.length; i++) {
                if (items[i].type && items[i].type.startsWith('image/')) {
                    const blob = items[i].getAsFile();
                    if (blob) { e.preventDefault(); insertPastedImage(blob); return; }
                }
            }
        });

        async function pasteTextFromClipboard() {
            try {
                if (navigator.clipboard && navigator.clipboard.readText) {
                    const txt = await navigator.clipboard.readText();
                    if (txt && txt.trim()) {
                        addCustomText(txt.trim());
                        return;
                    }
                }
                showToast('Text Box created — press Ctrl+V to paste');
                addCustomText();
            } catch (e) {
                addCustomText();
            }
        }

        // ================= ALL SYSTEM FONTS (Local Font Access API: Chrome / Edge) =================
        const SYS_FONT_TRIGGER = '__load_system_fonts__';
        let systemFontsLoaded = false;
        let lastFontSelectValue = 'Arial';

        function addSystemFontTriggerOption() {
            const sel = document.getElementById('fontFamilySelect');
            if (!sel || sel.querySelector('option[value="' + SYS_FONT_TRIGGER + '"]')) return;
            const o = document.createElement('option');
            o.value = SYS_FONT_TRIGGER;
            o.textContent = '🔤 Load all system fonts…';
            sel.appendChild(o);
        }

        /** Ask the browser for every installed font and add each family to the Font Family list */
        async function loadSystemFonts() {
            const sel = document.getElementById('fontFamilySelect');
            if (!sel || systemFontsLoaded) return;
            if (typeof window.queryLocalFonts !== 'function') {
                showToast('System fonts need Chrome or Edge (desktop) on https / localhost');
                return;
            }
            try {
                const faces = await window.queryLocalFonts();
                const existing = new Set(Array.from(sel.options).map(o => o.textContent.trim().toLowerCase()));
                const families = Array.from(new Set(faces.map(f => f.family))).filter(Boolean)
                    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
                const grp = document.createElement('optgroup');
                families.forEach(fam => {
                    if (existing.has(fam.toLowerCase())) return;
                    const o = document.createElement('option');
                    o.value = "'" + fam.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
                    o.textContent = fam;
                    grp.appendChild(o);
                });
                if (!grp.children.length) {
                    showToast('No system fonts returned — allow "Fonts" access when the browser asks, then try again');
                    return;   // keep the "Load all system fonts" option available
                }
                grp.label = 'System fonts (' + grp.children.length + ')';
                const trig = sel.querySelector('option[value="' + SYS_FONT_TRIGGER + '"]');
                if (trig) trig.remove();
                sel.appendChild(grp);
                systemFontsLoaded = true;
                showToast(grp.children.length + ' system fonts loaded');
            } catch (err) {
                showToast('System fonts permission denied — allow "Fonts" access in the browser prompt');
            }
        }

        // Fonts permission is remembered by the browser: after the first "Allow" load them automatically
        (function initSystemFonts() {
            addSystemFontTriggerOption();
            try {
                if (navigator.permissions && navigator.permissions.query && typeof window.queryLocalFonts === 'function') {
                    navigator.permissions.query({ name: 'local-fonts' }).then(function(st) {
                        if (st.state === 'granted') loadSystemFonts();
                    }).catch(function() {});
                }
            } catch (err) {}
        })();

        document.getElementById('fontFamilySelect').addEventListener('change', function() {
            if (this.value === SYS_FONT_TRIGGER) {
                this.value = lastFontSelectValue;   // keep the current font while loading
                loadSystemFonts();
                return;
            }
            lastFontSelectValue = this.value;
            if (activeTextBox && activeTextBox.isConnected) {
                activeTextBox.style.fontFamily = this.value;
            }
        });
        document.getElementById('fontSizeSelect').addEventListener('change', function() {
            if (activeTextBox && activeTextBox.isConnected) {
                activeTextBox.style.fontSize = this.value;
            } else {
                defaultTextSize = this.value;      // nothing selected → remember as size for the next text box
            }
        });

        // ================= QR CODE GENERATOR =================
        // Simple, scan-friendly QR:
        //  - one box: link / text / phone / GPS (GPS "lat, lng" becomes a Google Maps link)
        //  - error-correction M (L for long text) = fewer, bigger dots = scans faster
        //  - 4-module white quiet zone baked in, drawn at high resolution (sharp at any size)
        //  - resize with the blue corner handles (always square) or the size slider
        const QR_PX_PER_MODULE_MIN = 2.5;   // below this on screen a phone struggles to focus
        let qrSizeWanted = 120;

        function qrNormalizeInput(raw) {
            let t = String(raw || '').trim();
            if (!t) return '';
            const m = t.match(/^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
            if (m) return 'https://www.google.com/maps?q=' + m[1] + ',' + m[2];
            if (/^(https?:|tel:|mailto:|geo:|upi:|WIFI:)/i.test(t)) return t;
            if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t) && !/\s/.test(t)) return 'https://' + t;   // maps.app.goo.gl/xyz
            return t;
        }

        /** Draws QR (with quiet zone) into a canvas. Returns module count or 0 on failure. */
        function qrDrawToCanvas(text, canvas, targetPx) {
            if (!text || typeof QRCode === 'undefined') return 0;
            const level = text.length > 180 ? QRCode.CorrectLevel.L : QRCode.CorrectLevel.M;
            let qr;
            try {
                const tmp = document.createElement('div');
                qr = new QRCode(tmp, { text: text, width: 8, height: 8, correctLevel: level });
            } catch (err) { return 0; }
            const o = qr._oQRCode;
            if (!o) return 0;
            const n = o.getModuleCount();
            const quiet = 4;
            const total = n + quiet * 2;
            const cell = Math.max(2, Math.ceil(targetPx / total));   // whole pixels per module = razor-sharp
            canvas.width = canvas.height = total * cell;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = '#000000';
            for (let r = 0; r < n; r++) {
                for (let c = 0; c < n; c++) {
                    if (o.isDark(r, c)) ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
                }
            }
            return total;   // modules incl. quiet zone
        }

        function qrMinSideFor(totalModules) { return Math.ceil(totalModules * QR_PX_PER_MODULE_MIN); }

        function qrSetSize(v) {
            qrSizeWanted = Math.max(50, Math.min(400, parseInt(v, 10) || 120));
            const r = document.getElementById('qrSizeRange');
            if (r) r.value = qrSizeWanted;
            const lab = document.getElementById('qrSizeVal');
            if (lab) lab.textContent = qrSizeWanted;
            qrUpdateHint();
        }

        let qrPreviewModules = 0;
        function qrUpdatePreview() {
            const input = document.getElementById('mapLinkInput');
            const cv = document.getElementById('qrPreviewCanvas');
            const box = cv.parentElement;
            const text = qrNormalizeInput(input.value);
            qrPreviewModules = text ? qrDrawToCanvas(text, cv, 320) : 0;
            if (!qrPreviewModules) {
                const ctx = cv.getContext('2d');
                cv.width = cv.height = 160;
                ctx.fillStyle = '#eee'; ctx.fillRect(0, 0, 160, 160);
            }
            box.classList.toggle('ready', !!qrPreviewModules);
            qrUpdateHint();
        }

        function qrUpdateHint() {
            const hint = document.getElementById('qrHint');
            if (!hint) return;
            if (!qrPreviewModules) { hint.textContent = ''; hint.className = 'qr-hint'; return; }
            const need = qrMinSideFor(qrPreviewModules);
            if (qrSizeWanted < need) {
                hint.textContent = '⚠ Too small to scan easily — use ' + need + ' px or more';
                hint.className = 'qr-hint warn';
            } else {
                hint.textContent = '✔ Easy to scan';
                hint.className = 'qr-hint';
            }
        }

        function addGoogleMapQRCode() {
            const text = qrNormalizeInput(document.getElementById('mapLinkInput').value);
            const labelTxt = document.getElementById('qrCustomLabel').value.trim();
            if (!text) {
                showToast('Please paste a link, text or GPS location first!');
                return;
            }
            const cv = document.createElement('canvas');
            const modules = qrDrawToCanvas(text, cv, 640);
            if (!modules) {
                showToast('Text too long for a QR code — shorten it');
                return;
            }
            const side = Math.max(qrSizeWanted, qrMinSideFor(modules));
            activateSelectTool();
            const el = document.createElement('div');
            el.className = 'draggable-item';
            el.style.left = '50%';
            el.style.top = '50%';
            const displayState = rotateTabActive ? 'block' : 'none';

            el.innerHTML = `
                <div class="rotate-wrapper">
                    <div class="draggable-qrcode-wrapper" data-qr-modules="${modules}" style="width:${side}px;height:${side}px;">
                        <img class="qr-img" alt="QR code" src="${cv.toDataURL('image/png')}">
                    </div>
                    ${labelTxt ? `<span class="icon-label editable-label" style="color:#c0392b;" ondblclick="editLabel(this)"></span>` : ''}
                    <input type="range" class="rotation-slider" min="0" max="360" value="0" style="display:${displayState};" oninput="rotateElement(this)">
                </div>
                <div class="delete-btn" onclick="this.parentElement.remove()">✕</div>
            `;
            const lab = el.querySelector('.icon-label');
            if (lab) lab.textContent = labelTxt;      // textContent: label can never inject HTML
            makeElementDraggable(el);
            itemContainer.appendChild(el);
            document.getElementById('mapLinkInput').value = '';
            qrUpdatePreview();
            closeModal('qrModal');
            try { selectItemElement(el); } catch (err) {}
            showToast('QR added — drag blue corners to resize');
        }

        // Keep modal preview in sync whenever it opens
        (function() {
            const _open = window.openModal || openModal;
            window.openModal = function(id) {
                _open(id);
                if (id === 'qrModal') {
                    qrSetSize(qrSizeWanted);
                    qrUpdatePreview();
                    setTimeout(function() { const i = document.getElementById('mapLinkInput'); if (i) i.focus(); }, 50);
                }
            };
        })();

        // ================= INSERT IMAGE (photo / logo / sketch) — move · resize · rotate =================
        const IMG_INSERT_MAX_PX = 1600;           // stored resolution cap keeps save files and PDFs small

        function scaleImageItem(el, factor) {
            const box = el && el.querySelector('.draggable-image-wrapper');
            if (!box) return;
            const w = box.offsetWidth || 160, h = box.offsetHeight || 120;
            const nw = Math.round(Math.max(20, Math.min(2400, w * factor)));
            const nh = Math.round(nw * h / w);
            box.style.width = nw + 'px';
            box.style.height = nh + 'px';
            try { updateItemRotateHandle(el); } catch (err) {}
            try { updateThumbnail(); } catch (err) {}
        }

        function insertImageFromDataUrl(src, w, h) {
            activateSelectTool();
            const pageW = (typeof pageTargetWidth === 'number' && pageTargetWidth) ? pageTargetWidth : 794;
            let dw = Math.min(w, Math.round(pageW * 0.3), 260);
            dw = Math.max(40, dw);
            const dh = Math.max(20, Math.round(dw * h / w));
            const el = document.createElement('div');
            el.className = 'draggable-item';
            el.style.left = '50%';
            el.style.top = '50%';
            const displayState = rotateTabActive ? 'block' : 'none';
            el.innerHTML = `
                <div class="rotate-wrapper">
                    <div class="draggable-image-wrapper" style="width:${dw}px;height:${dh}px;">
                        <img class="item-img" alt="Inserted image" draggable="false" src="${src}">
                    </div>
                    <input type="range" class="rotation-slider" min="0" max="360" value="0" style="display:${displayState};" oninput="rotateElement(this)">
                </div>
                <div class="delete-btn" onclick="this.parentElement.remove();updateThumbnail();">✕</div>
            `;
            makeElementDraggable(el);
            itemContainer.appendChild(el);
            try { selectItemElement(el); } catch (err) {}
            try { updateThumbnail(); } catch (err) {}
            try { refreshLayerList(); } catch (err) {}
            showToast('Image added — drag to move · blue corners to resize · green dot to rotate · 🔍± bar');
        }

        function insertImageFile(file) {
            if (!file || !/^image\//.test(file.type)) { showToast('Please choose an image file'); return; }
            const reader = new FileReader();
            reader.onload = function(ev) {
                const probe = new Image();
                probe.onload = function() {
                    let w = probe.naturalWidth, h = probe.naturalHeight;
                    if (!w || !h) { showToast('Could not read this image'); return; }
                    let src = ev.target.result;
                    const big = Math.max(w, h) > IMG_INSERT_MAX_PX;
                    const keepAlpha = /png|webp|gif|svg/.test(file.type);
                    if (big || (!keepAlpha && file.size > 1.5 * 1024 * 1024)) {
                        const k = Math.min(1, IMG_INSERT_MAX_PX / Math.max(w, h));
                        const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
                        const c = document.createElement('canvas');
                        c.width = cw; c.height = ch;
                        const cx = c.getContext('2d');
                        if (!keepAlpha) { cx.fillStyle = '#fff'; cx.fillRect(0, 0, cw, ch); }
                        cx.drawImage(probe, 0, 0, cw, ch);
                        try { src = keepAlpha ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.9); } catch (err) {}
                        w = cw; h = ch;
                    }
                    insertImageFromDataUrl(src, w, h);
                };
                probe.onerror = function() { showToast('Could not read this image'); };
                probe.src = ev.target.result;
            };
            reader.readAsDataURL(file);
        }

        document.getElementById('imgInsertUploader').addEventListener('change', function(e) {
            Array.from(e.target.files || []).forEach(insertImageFile);
            e.target.value = '';
        });

        // ================= BACKGROUND UPLOADER (IMAGE & PDF) =================
        function applyBackgroundFile(file) {
            if (!file) return;
            const reader = new FileReader();
            if (file.type === 'application/pdf') {
                reader.onload = function(event) {
                    const typedarray = new Uint8Array(event.target.result);
                    pdfjsLib.getDocument(typedarray).promise.then(function(pdf) {
                        pdf.getPage(1).then(function(page) {
                            const viewport = page.getViewport({ scale: 2.0 });
                            const renderCanvas = document.createElement('canvas');
                            const rCtx = renderCanvas.getContext('2d');
                            renderCanvas.width = viewport.width;
                            renderCanvas.height = viewport.height;
                            page.render({ canvasContext: rCtx, viewport: viewport }).promise.then(function() {
                                bgImage = new Image();
                                bgImage.onload = function() {
                                    const wm = document.getElementById('bgWatermark');
                                    if (wm) wm.style.display = 'none';
                                    redrawAll();
                                    showToast('Background loaded — use ↩ Restore if this was accidental');
                                };
                                bgImage.src = renderCanvas.toDataURL('image/png');
                            });
                        });
                    });
                };
                reader.readAsArrayBuffer(file);
            } else {
                reader.onload = function(event) {
                    bgImage = new Image();
                    bgImage.onload = function() {
                        const wm = document.getElementById('bgWatermark');
                        if (wm) wm.style.display = 'none';
                        redrawAll();
                        showToast('Background loaded — use ↩ Restore if this was accidental');
                    };
                    bgImage.src = event.target.result;
                };
                reader.readAsDataURL(file);
            }
        }

        document.getElementById('bgUploader').addEventListener('change', function(e) {
            const file = e.target.files[0];
            if (!file) return;
            // Snapshot current work, then load only after confirm
            confirmBeforeReplaceWork('Load background: ' + file.name, function() {
                applyBackgroundFile(file);
            });
            // Allow re-selecting same file later
            e.target.value = '';
        });

        function removeUploadedBackground() {
            confirmBeforeReplaceWork('Remove background', function() {
                bgImage = null;
                document.getElementById('bgUploader').value = '';
                const wm = document.getElementById('bgWatermark');
                if (wm) wm.style.display = 'none';
                redrawAll();
            });
        }

        // ================= EXPORT HIGH-RES PDF & PNG =================
        function drawMultilineTextOnExport(pCtx, text, x, y, lineHeight, align) {
            if (!text) return;
            const lines = String(text).split(/\r\n|\r|\n/);
            const lh = lineHeight || 14;
            pCtx.textAlign = align || 'center';
            pCtx.lineJoin = 'round';
            // ~0.3mm white stroke buffer around glyphs (matches on-screen text-shadow)
            lines.forEach((line, i) => {
                const yy = y + i * lh;
                pCtx.strokeStyle = '#ffffff';
                pCtx.lineWidth = 2.3; // ~2 × 1.15px for full halo
                pCtx.strokeText(line, x, yy);
                pCtx.fillText(line, x, yy);
            });
        }

        async function buildMergedExportCanvas() {
            // Wait for any online <img> symbols to finish loading
            const pendingSymbols = Array.from(document.querySelectorAll('.vector-map-symbol')).map(node => {
                if (node.tagName === 'IMG' || node.tagName === 'img') {
                    if (node.complete && node.naturalWidth) return Promise.resolve();
                    return new Promise(resolve => {
                        node.onload = resolve;
                        node.onerror = resolve;
                        setTimeout(resolve, 2000);
                    });
                }
                const img = getSymbolImage(node);
                if (!img || (img.complete && img.naturalWidth)) return Promise.resolve();
                return new Promise(resolve => { img.onload = resolve; img.onerror = resolve; });
            });
            await Promise.all(pendingSymbols);

            // CRITICAL (Chrome): read rotation WHILE elements are still visible.
            // Chrome often returns transform:none for visibility:hidden nodes; Edge does not.
            const items = Array.from(document.querySelectorAll('.draggable-item')).sort((a, b) => {
                const za = parseInt(a.style.zIndex || '50', 10) || 50;
                const zb = parseInt(b.style.zIndex || '50', 10) || 50;
                if (za !== zb) return za - zb;
                const pos = a.compareDocumentPosition(b);
                if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
                if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
                return 0;
            });
            // Drop selection chrome first so rects are not inflated by blue outline
            const savedPathSel = (selectedPathIndices || []).slice();
            selectedPathIndices = [];
            const hiddenSel = [];
            document.querySelectorAll('.draggable-item.selected-item').forEach(el => {
                el.classList.remove('selected-item');
                hiddenSel.push(el);
            });
            document.querySelectorAll('.item-resize-handle, .item-rotate-handle').forEach(h => { h.style.visibility = 'hidden'; });
            document.querySelectorAll('.delete-btn').forEach(h => { h.style.visibility = 'hidden'; });
            document.querySelectorAll('.rotation-slider').forEach(h => { h.style.visibility = 'hidden'; });
            document.querySelectorAll('.draggable-text-style.is-selected').forEach(el => el.classList.remove('is-selected'));

            const itemExportMeta = items.map(function(item) {
                const textNode = item.querySelector('.draggable-text-style');
                const angleDeg = getItemRotationDeg(item);
                const itemPos = getItemPagePos(item);
                // Live centre only used when angle ≈ 0 (see draw loop)
                let textCenter = null;
                if (textNode && !textNode.classList.contains('is-placeholder') && Math.abs(angleDeg) < 0.5) {
                    try {
                        const r = textNode.getBoundingClientRect();
                        if (r.width > 0 || r.height > 0) {
                            textCenter = clientToPage(r.left + r.width / 2, r.top + r.height / 2);
                        }
                    } catch (err) {}
                }
                let symbolCenter = null;
                const sym = item.querySelector('.vector-map-symbol');
                if (sym && Math.abs(angleDeg) < 0.5) {
                    try {
                        const r = sym.getBoundingClientRect();
                        if (r.width > 0 || r.height > 0) {
                            symbolCenter = clientToPage(r.left + r.width / 2, r.top + r.height / 2);
                        }
                    } catch (err) {}
                }
                return {
                    item: item,
                    angleDeg: angleDeg,
                    itemPos: itemPos,
                    textCenter: textCenter,
                    symbolCenter: symbolCenter
                };
            });

            // Selection already cleared above (before geometry snapshot)

            // Sync canvas redraw without selection chrome
            if (typeof performRedraw === 'function') performRedraw();

            const outCanvas = document.createElement('canvas');
            outCanvas.width = pageTargetWidth;
            outCanvas.height = pageTargetHeight;
            const pCtx = outCanvas.getContext('2d');
            pCtx.imageSmoothingEnabled = true;
            pCtx.imageSmoothingQuality = 'high';
            pCtx.fillStyle = '#ffffff';
            pCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);
            // Canvas already at pageTarget resolution — 1:1 copy
            pCtx.drawImage(canvas, 0, 0, pageTargetWidth, pageTargetHeight);

            itemExportMeta.forEach(function(meta) {
                const item = meta.item;
                const angleDeg = meta.angleDeg || 0;
                const itemPos = meta.itemPos;
                const textNode = item.querySelector('.draggable-text-style');
                const mapSymbolNode = item.querySelector('.vector-map-symbol');
                const northLabel = item.querySelector('.north-label');
                const qrCanvas = item.querySelector('.draggable-qrcode-wrapper img.qr-img') || item.querySelector('.draggable-qrcode-wrapper img') || item.querySelector('.draggable-qrcode-wrapper canvas');
                const labelNode = item.querySelector('.icon-label');
                const imgBoxNode = item.querySelector('.draggable-image-wrapper');
                const imgNode = imgBoxNode ? imgBoxNode.querySelector('img') : null;

                pCtx.save();
                // IMPORTANT: always anchor at style left/top centre (itemPos).
                // getBoundingClientRect centre is the AABB of a rotated box — using it
                // AFTER the last update shifted rotated text in PDF (screen looked OK).
                // Only for nearly-unrotated items may we nudge to live centre.
                let anchor = itemPos;
                if (Math.abs(angleDeg) < 0.5) {
                    if (textNode && meta.textCenter && isFinite(meta.textCenter.x) && isFinite(meta.textCenter.y)) {
                        anchor = meta.textCenter;
                    } else if (mapSymbolNode && meta.symbolCenter && isFinite(meta.symbolCenter.x)) {
                        anchor = meta.symbolCenter;
                    }
                }
                pCtx.translate(anchor.x, anchor.y);
                // Text rotates as a whole; symbols rotate glyph only (see branch below)

                if (textNode && !textNode.classList.contains('is-placeholder')) {
                    if (angleDeg) pCtx.rotate((angleDeg * Math.PI) / 180);
                    const comp = window.getComputedStyle(textNode);
                    const fSize = comp.fontSize || '18px';
                    const fFamily = comp.fontFamily || 'Arial';
                    const fWeight = comp.fontWeight || 'bold';
                    const fStyle = comp.fontStyle || 'normal';
                    const fColor = comp.color || '#000000';
                    let tAlign = comp.textAlign || 'center';
                    if (tAlign === 'start') tAlign = 'left';
                    if (tAlign === 'end') tAlign = 'right';
                    const text = (textNode.innerText || '').replace(/\u00a0/g, ' ').replace(/\s+$/, '');
                    if (text.trim()) {
                        const fsNum = parseFloat(fSize) || 18;
                        let lh = fsNum * 1.3;
                        if (comp.lineHeight && comp.lineHeight !== 'normal') {
                            const plh = parseFloat(comp.lineHeight);
                            if (isFinite(plh) && plh > 0) lh = plh;
                        }
                        const lines = text.split(/\r\n|\r|\n/);
                        const totalH = lines.length * lh;
                        pCtx.font = fStyle + ' ' + fWeight + ' ' + fSize + ' ' + fFamily;
                        pCtx.fillStyle = fColor;
                        pCtx.textBaseline = 'middle';
                        pCtx.textAlign = (tAlign === 'left' || tAlign === 'right') ? tAlign : 'center';
                        // Draw relative to item centre (0,0) — matches CSS translate(-50%,-50%)
                        let tx = 0;
                        if (tAlign === 'left') {
                            const w = parseFloat(textNode.style.width) || textNode.offsetWidth || 170;
                            tx = -w / 2 + 8;
                        } else if (tAlign === 'right') {
                            const w = parseFloat(textNode.style.width) || textNode.offsetWidth || 170;
                            tx = w / 2 - 8;
                        }
                        const ty0 = -totalH / 2 + lh / 2;
                        drawMultilineTextOnExport(pCtx, text, tx, ty0, lh, pCtx.textAlign);
                    }
                } else if (mapSymbolNode) {
                    const symbolSize = parseFloat(mapSymbolNode.getAttribute('width')) || mapSymbolNode.width || 45;
                    // On screen only the glyph rotates (label outside rotate-wrapper stays upright).
                    // Match that: rotate symbol drawing only, then draw label unrotated.
                    pCtx.save();
                    if (angleDeg) pCtx.rotate((angleDeg * Math.PI) / 180);
                    drawSvgSymbolOnCanvas(pCtx, mapSymbolNode, 0, northLabel ? 6 : 0, symbolSize, symbolSize);
                    if (northLabel) {
                        pCtx.font = 'bold 13px Arial';
                        pCtx.fillStyle = '#1565C0';
                        pCtx.textAlign = 'center';
                        pCtx.textBaseline = 'top';
                        pCtx.fillText('N', 0, -symbolSize / 2 - 8);      // N sits ABOVE the arrow tip
                    }
                    pCtx.restore();
                    if (labelNode && labelNode.innerText && labelNode.style.display !== 'none') {
                        const fs = labelNode.style.fontSize || '12px';
                        pCtx.font = 'bold ' + fs + ' Arial';
                        pCtx.fillStyle = '#000';
                        pCtx.textBaseline = 'top';
                        pCtx.textAlign = 'center';
                        drawMultilineTextOnExport(pCtx, labelNode.innerText, 0, symbolSize / 2 + 4, Math.round((parseFloat(fs) || 12) * 1.25), 'center');
                    }
                } else if (imgNode) {
                    const iw = imgBoxNode.offsetWidth || 160, ih = imgBoxNode.offsetHeight || 120;
                    pCtx.save();
                    if (angleDeg) pCtx.rotate((angleDeg * Math.PI) / 180);
                    pCtx.imageSmoothingEnabled = true;
                    pCtx.imageSmoothingQuality = 'high';
                    try { pCtx.drawImage(imgNode, -iw / 2, -ih / 2, iw, ih); } catch (ie) {}
                    pCtx.restore();
                    if (labelNode && labelNode.innerText && labelNode.style.display !== 'none') {
                        const ifs = parseFloat(labelNode.style.fontSize) || 12;
                        pCtx.font = 'bold ' + ifs + 'px Arial';
                        pCtx.fillStyle = '#000';
                        pCtx.textBaseline = 'top';
                        pCtx.textAlign = 'center';
                        drawMultilineTextOnExport(pCtx, labelNode.innerText, 0, ih / 2 + 6, Math.round(ifs * 1.25), 'center');
                    }
                } else if (qrCanvas) {
                    const qBox = item.querySelector('.draggable-qrcode-wrapper');
                    const side = (qBox && qBox.offsetWidth) || 120;
                    pCtx.imageSmoothingEnabled = true;
                    pCtx.fillStyle = 'white';
                    pCtx.fillRect(-side / 2, -side / 2, side, side);
                    pCtx.strokeStyle = '#cfd4da';
                    pCtx.lineWidth = 1;
                    pCtx.strokeRect(-side / 2, -side / 2, side, side);
                    try { pCtx.drawImage(qrCanvas, -side / 2, -side / 2, side, side); } catch (qe) {}
                    if (labelNode && labelNode.innerText) {
                        const qfs = parseFloat(labelNode.style.fontSize) || 12;
                        pCtx.font = 'bold ' + qfs + 'px Arial';
                        pCtx.fillStyle = '#c0392b';
                        pCtx.textBaseline = 'top';
                        pCtx.textAlign = 'center';
                        drawMultilineTextOnExport(pCtx, labelNode.innerText, 0, side / 2 + 6, Math.round(qfs * 1.25), 'center');
                    }
                }
                pCtx.restore();
            });

            // Restore UI
            document.querySelectorAll('.item-resize-handle, .item-rotate-handle').forEach(h => { h.style.visibility = ''; });
            document.querySelectorAll('.delete-btn').forEach(h => { h.style.visibility = ''; });
            document.querySelectorAll('.rotation-slider').forEach(h => { h.style.visibility = ''; });
            hiddenSel.forEach(el => el.classList.add('selected-item'));
            selectedPathIndices = savedPathSel;
            if (typeof redrawAll === 'function') redrawAll();

            return outCanvas;
        }


        /** Browser Print / Save as PDF — prints the A4 page exactly as on screen */
        function printMapPage() {
            try {
                // Clear selection chrome
                const savedPathSel = (selectedPathIndices || []).slice();
                selectedPathIndices = [];
                document.querySelectorAll('.draggable-item.selected-item, .draggable-item.co-selected-item').forEach(el => el.classList.remove('selected-item', 'co-selected-item'));
                document.querySelectorAll('.item-resize-handle, .item-rotate-handle, .delete-btn, .rotation-slider').forEach(h => {
                    h.dataset._prevVis = h.style.visibility;
                    h.style.visibility = 'hidden';
                });
                if (typeof performRedraw === 'function') performRedraw();

                // Reset zoom/pan so page is 1:1 for print
                const cont = document.getElementById('container');
                const prevTransform = cont ? cont.style.transform : '';
                const prevZoom = typeof zoomScale !== 'undefined' ? zoomScale : 1;
                if (cont) cont.style.transform = 'none';
                document.body.classList.add('printing-map');

                const restore = function() {
                    document.body.classList.remove('printing-map');
                    if (cont) cont.style.transform = prevTransform;
                    document.querySelectorAll('.item-resize-handle, .item-rotate-handle, .delete-btn, .rotation-slider').forEach(h => {
                        h.style.visibility = h.dataset._prevVis || '';
                        delete h.dataset._prevVis;
                    });
                    selectedPathIndices = savedPathSel;
                    if (typeof redrawAll === 'function') redrawAll();
                    window.removeEventListener('afterprint', restore);
                };
                window.addEventListener('afterprint', restore);
                // Fallback restore if afterprint doesn't fire
                setTimeout(restore, 60000);

                showToast('Print dialog — choose "Save as PDF" for exact page');
                setTimeout(function() { window.print(); }, 80);
            } catch (err) {
                console.error(err);
                showToast('Print failed');
            }
        }
        window.printMapPage = printMapPage;

        async function compileAndSavePDF() {
            const outCanvas = await buildMergedExportCanvas();
            // PNG keeps text/lines sharp so PDF matches on-screen layout
            const imgData = outCanvas.toDataURL('image/png');
            const { jsPDF } = window.jspdf;
            const pdfW = +pageWidthMm.toFixed(2);
            const pdfH = +pageHeightMm.toFixed(2);
            const doc = new jsPDF({ orientation: pdfW > pdfH ? 'landscape' : 'portrait', unit: 'mm', format: [Math.min(pdfW, pdfH), Math.max(pdfW, pdfH)], compress: true });
            // Fill the whole page — same aspect as the canvas
            doc.addImage(imgData, 'PNG', 0, 0, pdfW, pdfH, undefined, 'NONE');
            const titleName = (document.getElementById('docTitleInput').value || 'Location_Sketch').replace(/\s+/g, '_');
            doc.save(titleName + '.pdf');
            showToast('✅ PDF Downloaded — matches screen layout');
        }

        async function exportMapAsPNG() {
            const outCanvas = await buildMergedExportCanvas();
            const link = document.createElement('a');
            const titleName = (document.getElementById('docTitleInput').value || 'Location_Sketch').replace(/\s+/g, '_');
            link.download = titleName + '.png';
            link.href = outCanvas.toDataURL('image/png');
            link.click();
            showToast('✅ PNG Image Downloaded!');
        }

        function resetSketchState() {
            // Keep recovery snapshot so Clear is reversible via ↩ Restore
            if (typeof captureRecoverySnapshot === 'function' && hasUserWork()) {
                captureRecoverySnapshot('before:clear');
            }
            paths = [];
            activePathIndex = null;
            selectedPathIndices = [];
            globalDrawingTranslateX = 0;
            globalDrawingTranslateY = 0;
            document.querySelectorAll('.draggable-item').forEach(item => item.remove());
            hidePathContextMenu();
            redrawAll();
            resetZoomAndPan();
            activateSelectTool();
            showToast('Canvas cleared — ↩ Restore to undo');
        }

        // ================= AUTO-SAVE / RECOVERY (accidental file load safe) =================
        const LSM_RECOVERY_NAME = '__AUTOSAVE_RECOVERY__';
        let lastRecoverySnapshot = null; // in-memory last good state
        let autosaveTimer = null;

        function hasUserWork() {
            if (paths && paths.length > 0) return true;
            if (document.querySelectorAll('.draggable-item').length > 0) return true;
            return false;
        }

        function captureRecoverySnapshot(reason) {
            try {
                lastRecoverySnapshot = serializeSketchState();
                lastRecoverySnapshot._reason = reason || 'autosave';
                lastRecoverySnapshot._savedAt = Date.now();
                // Persist to IndexedDB (best-effort)
                openLSMDB().then(db => {
                    const tx = db.transaction(LSM_STORE, 'readwrite');
                    const store = tx.objectStore(LSM_STORE);
                    const reqAll = store.getAll();
                    reqAll.onsuccess = () => {
                        const existing = (reqAll.result || []).find(m => m.name === LSM_RECOVERY_NAME);
                        const record = {
                            name: LSM_RECOVERY_NAME,
                            data: lastRecoverySnapshot,
                            updatedAt: Date.now(),
                            createdAt: existing ? existing.createdAt : Date.now()
                        };
                        if (existing) record.id = existing.id;
                        store.put(record);
                    };
                }).catch(() => {});
            } catch (e) {}
        }

        async function loadRecoveryFromIDB() {
            try {
                const db = await openLSMDB();
                const tx = db.transaction(LSM_STORE, 'readonly');
                const req = tx.objectStore(LSM_STORE).getAll();
                return await new Promise(resolve => {
                    req.onsuccess = () => {
                        const rec = (req.result || []).find(m => m.name === LSM_RECOVERY_NAME);
                        resolve(rec ? rec.data : null);
                    };
                    req.onerror = () => resolve(null);
                });
            } catch (e) {
                return null;
            }
        }

        function restoreLastWork(silent) {
            const snap = lastRecoverySnapshot;
            if (!snap) {
                loadRecoveryFromIDB().then(data => {
                    if (data) {
                        lastRecoverySnapshot = data;
                        restoreFromSnapshot(data);
                        if (!silent) showToast('↩ Previous work restored');
                    } else if (!silent) {
                        showToast('No previous work to restore');
                    }
                });
                return;
            }
            restoreFromSnapshot(snap);
            if (!silent) showToast('↩ Previous work restored');
        }

        function confirmBeforeReplaceWork(actionLabel, onConfirm) {
            // Always keep a recovery snapshot first
            if (hasUserWork()) captureRecoverySnapshot('before:' + actionLabel);
            if (!hasUserWork()) {
                onConfirm();
                return;
            }
            const ok = window.confirm(
                '⚠️ You have drawings / text on the map.\n\n' +
                'Action: ' + actionLabel + '\n\n' +
                'Your current work will be auto-saved.\n' +
                'You can restore it anytime with "↩ Restore last work".\n\n' +
                'Continue?'
            );
            if (ok) onConfirm();
            else showToast('Cancelled — work kept');
        }

        function startAutosaveLoop() {
            if (autosaveTimer) clearInterval(autosaveTimer);
            autosaveTimer = setInterval(() => {
                if (hasUserWork()) captureRecoverySnapshot('interval');
            }, 30000); // every 30s
            // Also save when tab loses focus
            window.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'hidden' && hasUserWork()) {
                    captureRecoverySnapshot('blur');
                }
            });
            window.addEventListener('beforeunload', (e) => {
                if (hasUserWork()) {
                    captureRecoverySnapshot('unload');
                }
            });
        }

        // ================= INDEXED-DB SAVED MAPS =================
        // v2: meta + data split so listing many maps stays fast (data loaded only on open)

        const LSM_IDB_NAME = 'LocationSketchMakerDB';
        const LSM_IDB_VERSION = 2;
        const LSM_STORE = 'maps';          // legacy v1 (kept for migration)
        const LSM_META_STORE = 'mapsMeta'; // { id, name, folder, updatedAt, createdAt, pathCount, itemCount }
        const LSM_DATA_STORE = 'mapsData'; // { id, data }
        const LSM_DEFAULT_FOLDER = 'My Maps';
        const LSM_SITE_URL = 'https://villageoffice.github.io/Location-Map/';
        let currentLoadedMapId = null;

        function openLSMDB() {
            return new Promise((resolve, reject) => {
                const req = indexedDB.open(LSM_IDB_NAME, LSM_IDB_VERSION);
                req.onupgradeneeded = function(e) {
                    const db = e.target.result;
                    const oldV = e.oldVersion || 0;
                    if (!db.objectStoreNames.contains(LSM_STORE)) {
                        const store = db.createObjectStore(LSM_STORE, { keyPath: 'id', autoIncrement: true });
                        store.createIndex('name', 'name', { unique: false });
                        store.createIndex('updatedAt', 'updatedAt', { unique: false });
                    }
                    if (!db.objectStoreNames.contains(LSM_META_STORE)) {
                        const meta = db.createObjectStore(LSM_META_STORE, { keyPath: 'id', autoIncrement: true });
                        meta.createIndex('name', 'name', { unique: false });
                        meta.createIndex('folder', 'folder', { unique: false });
                        meta.createIndex('updatedAt', 'updatedAt', { unique: false });
                    }
                    if (!db.objectStoreNames.contains(LSM_DATA_STORE)) {
                        db.createObjectStore(LSM_DATA_STORE, { keyPath: 'id' });
                    }
                    // Migrate v1 combined records → meta+data (runs inside upgrade transaction)
                    if (oldV < 2 && db.objectStoreNames.contains(LSM_STORE)) {
                        const tx = e.target.transaction;
                        const oldStore = tx.objectStore(LSM_STORE);
                        const metaStore = tx.objectStore(LSM_META_STORE);
                        const dataStore = tx.objectStore(LSM_DATA_STORE);
                        oldStore.openCursor().onsuccess = function(ev) {
                            const cursor = ev.target.result;
                            if (!cursor) return;
                            const m = cursor.value;
                            if (m && m.id !== LSM_DIR_IDB_KEY && m.name !== '__dir_handle__') {
                                const metaRec = {
                                    id: m.id,
                                    name: m.name || 'Untitled',
                                    folder: m.folder || LSM_DEFAULT_FOLDER,
                                    updatedAt: m.updatedAt || Date.now(),
                                    createdAt: m.createdAt || m.updatedAt || Date.now(),
                                    pathCount: (m.data && m.data.paths) ? m.data.paths.length : 0,
                                    itemCount: (m.data && m.data.items) ? m.data.items.length : 0
                                };
                                try { metaStore.put(metaRec); } catch (err) {}
                                if (m.data) {
                                    try { dataStore.put({ id: m.id, data: m.data }); } catch (err) {}
                                }
                            }
                            cursor.continue();
                        };
                    }
                };
                req.onsuccess = e => resolve(e.target.result);
                req.onerror = e => reject(e.target.error);
            });
        }

        function sketchSummaryFromState(state) {
            return {
                pathCount: (state && state.paths) ? state.paths.length : 0,
                itemCount: (state && state.items) ? state.items.length : 0
            };
        }

        async function idbPutMapRecord(name, folder, state, existingId) {
            const db = await openLSMDB();
            const summary = sketchSummaryFromState(state);
            const now = Date.now();
            let createdAt = now;
            if (existingId != null && existingId !== LSM_DIR_IDB_KEY) {
                try {
                    const prev = await new Promise((resolve) => {
                        const tx = db.transaction(LSM_META_STORE, 'readonly');
                        const req = tx.objectStore(LSM_META_STORE).get(existingId);
                        req.onsuccess = function() { resolve(req.result || null); };
                        req.onerror = function() { resolve(null); };
                    });
                    if (prev && prev.createdAt) createdAt = prev.createdAt;
                } catch (e) {}
            }
            return new Promise((resolve, reject) => {
                const tx = db.transaction([LSM_META_STORE, LSM_DATA_STORE], 'readwrite');
                const metaStore = tx.objectStore(LSM_META_STORE);
                const dataStore = tx.objectStore(LSM_DATA_STORE);
                const meta = {
                    name: name,
                    folder: folder || LSM_DEFAULT_FOLDER,
                    updatedAt: now,
                    createdAt: createdAt,
                    pathCount: summary.pathCount,
                    itemCount: summary.itemCount
                };
                let resolvedId = existingId;
                if (existingId != null && existingId !== LSM_DIR_IDB_KEY) {
                    meta.id = existingId;
                    const putMeta = metaStore.put(meta);
                    putMeta.onsuccess = function() {
                        resolvedId = putMeta.result;
                        dataStore.put({ id: resolvedId, data: state });
                    };
                } else {
                    const addMeta = metaStore.add(meta);
                    addMeta.onsuccess = function() {
                        resolvedId = addMeta.result;
                        dataStore.put({ id: resolvedId, data: state });
                    };
                }
                tx.oncomplete = function() { resolve(resolvedId); };
                tx.onerror = function() { reject(tx.error); };
            });
        }

        async function idbGetMapData(id) {
            const db = await openLSMDB();
            return new Promise((resolve) => {
                const tx = db.transaction(LSM_DATA_STORE, 'readonly');
                const req = tx.objectStore(LSM_DATA_STORE).get(id);
                req.onsuccess = function() {
                    resolve(req.result ? req.result.data : null);
                };
                req.onerror = function() { resolve(null); };
            });
        }

        async function idbListMapMeta() {
            const db = await openLSMDB();
            return new Promise((resolve) => {
                const out = [];
                const tx = db.transaction(LSM_META_STORE, 'readonly');
                const req = tx.objectStore(LSM_META_STORE).openCursor();
                req.onsuccess = function() {
                    const cursor = req.result;
                    if (!cursor) {
                        resolve(out);
                        return;
                    }
                    const v = cursor.value;
                    if (v && v.name !== LSM_RECOVERY_NAME && v.id !== LSM_DIR_IDB_KEY) {
                        out.push({
                            id: v.id,
                            name: v.name,
                            folder: v.folder || LSM_DEFAULT_FOLDER,
                            updatedAt: v.updatedAt,
                            createdAt: v.createdAt,
                            pathCount: v.pathCount || 0,
                            itemCount: v.itemCount || 0
                        });
                    }
                    cursor.continue();
                };
                req.onerror = function() { resolve(out); };
            });
        }

        async function idbDeleteMap(id) {
            const db = await openLSMDB();
            return new Promise((resolve) => {
                const tx = db.transaction([LSM_META_STORE, LSM_DATA_STORE, LSM_STORE], 'readwrite');
                try { tx.objectStore(LSM_META_STORE).delete(id); } catch (e) {}
                try { tx.objectStore(LSM_DATA_STORE).delete(id); } catch (e) {}
                try { tx.objectStore(LSM_STORE).delete(id); } catch (e) {}
                tx.oncomplete = function() { resolve(true); };
                tx.onerror = function() { resolve(false); };
            });
        }

        function serializeSketchState() {
            const itemsData = Array.from(document.querySelectorAll('.draggable-item')).map(el => ({
                html: el.outerHTML.replace(/\s*co-selected-item/g, ''),
                left: el.style.left,
                top: el.style.top
            }));
            return {
                paths: paths,
                bgImageSrc: bgImage ? bgImage.src : null,
                items: itemsData,
                pageOrientation: document.getElementById('pageOrientation').value,
                pageSetup: getPageSizeState(),
                globalDrawingTranslateX,
                globalDrawingTranslateY,
                savedAt: Date.now()
            };
        }

        function restoreFromSnapshot(data) {
            paths = data.paths || [];
            globalDrawingTranslateX = data.globalDrawingTranslateX || 0;
            globalDrawingTranslateY = data.globalDrawingTranslateY || 0;
            if (data.pageSetup) applyPageSizeState(data.pageSetup);
            if (data.pageOrientation) {
                document.getElementById('pageOrientation').value = data.pageOrientation;
                changePageOrientation();
            }
            document.querySelectorAll('.draggable-item').forEach(item => item.remove());
            (data.items || []).forEach(saved => {
                const temp = document.createElement('div');
                temp.innerHTML = saved.html;
                const el = temp.firstChild;
                if (!el) return;
                el.style.left = saved.left;
                el.style.top = saved.top;
                // maps saved earlier have the "N" under the north arrow — put it above the arrow
                el.querySelectorAll('.north-label').forEach(nl => {
                    const wrap = nl.parentElement;
                    if (wrap && wrap.firstElementChild !== nl) wrap.insertBefore(nl, wrap.firstElementChild);
                });
                makeElementDraggable(el);
                el.querySelectorAll('.editable-label').forEach(span => { span.ondblclick = function() { editLabel(this); }; });
                el.querySelectorAll('.draggable-text-style').forEach(td => { td.dataset.boundEdit = ''; bindTextBoxEditing(td); });
                itemContainer.appendChild(el);
            });
            if (data.bgImageSrc) {
                bgImage = new Image();
                bgImage.onload = function() { redrawAll(); };
                bgImage.src = data.bgImageSrc;
            } else {
                redrawAll();
            }
        }

        function promptMapFileName(defaultName) {
            const titleEl = document.getElementById('docTitleInput');
            const base = (defaultName || (titleEl && titleEl.value) || 'Location_Map').trim() || 'Location_Map';
            let name;
            try {
                name = window.prompt('Save map as (file name):', base);
            } catch (e) {
                name = base;
            }
            if (name === null) return null;
            return String(name).trim().replace(/[\\/:*?"<>|]/g, '_') || base;
        }

        function buildProjectPayload(fileBase) {
            const state = serializeSketchState();
            const project = {
                format: 'LocationSketchStudio',
                version: 1,
                name: fileBase,
                exportedAt: new Date().toISOString(),
                paths: state.paths,
                items: state.items,
                bgImageSrc: state.bgImageSrc,
                pageOrientation: state.pageOrientation,
                pageSetup: state.pageSetup,
                globalDrawingTranslateX: state.globalDrawingTranslateX,
                globalDrawingTranslateY: state.globalDrawingTranslateY,
                savedAt: state.savedAt
            };
            let json;
            try {
                json = JSON.stringify(project);
            } catch (serErr) {
                project.bgImageSrc = null;
                project._bgOmitted = true;
                json = JSON.stringify(project);
                showToast('Note: background omitted (file too large)');
            }
            return { project, json, fname: fileBase.replace(/\.lsm\.json$/i, '').replace(/\.json$/i, '') + '.lsm.json' };
        }

        // Persist directory handle in same IDB (Chrome/Edge File System Access API)
        async function saveDirHandleToIDB(handle) {
            try {
                const db = await openLSMDB();
                const tx = db.transaction(LSM_STORE, 'readwrite');
                const store = tx.objectStore(LSM_STORE);
                store.put({ id: LSM_DIR_IDB_KEY, name: '__dir_handle__', handle: handle, updatedAt: Date.now() });
            } catch (e) {}
        }

        async function loadDirHandleFromIDB() {
            try {
                const db = await openLSMDB();
                return await new Promise((resolve) => {
                    const tx = db.transaction(LSM_STORE, 'readonly');
                    const req = tx.objectStore(LSM_STORE).get(LSM_DIR_IDB_KEY);
                    req.onsuccess = () => {
                        const rec = req.result;
                        resolve(rec && rec.handle ? rec.handle : null);
                    };
                    req.onerror = () => resolve(null);
                });
            } catch (e) {
                return null;
            }
        }

        async function ensureLocationMapFolder() {
            // Restore previous handle if possible
            if (!locationMapDirHandle) {
                locationMapDirHandle = await loadDirHandleFromIDB();
            }
            if (locationMapDirHandle) {
                try {
                    let perm = await locationMapDirHandle.queryPermission({ mode: 'readwrite' });
                    if (perm !== 'granted') {
                        perm = await locationMapDirHandle.requestPermission({ mode: 'readwrite' });
                    }
                    if (perm === 'granted') return locationMapDirHandle;
                } catch (e) {
                    locationMapDirHandle = null;
                }
            }
            if (typeof window.showDirectoryPicker !== 'function') {
                return null;
            }
            showToast('📁 Select or create a folder named "Location Map"');
            const handle = await window.showDirectoryPicker({
                id: 'location-map-folder',
                mode: 'readwrite',
                startIn: 'downloads'
            });
            locationMapDirHandle = handle;
            await saveDirHandleToIDB(handle);
            return handle;
        }

        async function saveToLocationMapFolder() {
            try {
                const fileBase = promptMapFileName();
                if (!fileBase) return;
                const titleEl = document.getElementById('docTitleInput');
                if (titleEl) titleEl.value = fileBase;
                const { json, fname } = buildProjectPayload(fileBase);

                // Prefer File System Access API → write into user-chosen "Location Map" folder
                if (typeof window.showDirectoryPicker === 'function') {
                    try {
                        const dir = await ensureLocationMapFolder();
                        if (dir) {
                            const fileHandle = await dir.getFileHandle(fname, { create: true });
                            const writable = await fileHandle.createWritable();
                            await writable.write(json);
                            await writable.close();
                            // Openable launcher — double-click opens the online studio with this map
                            try {
                                const project = JSON.parse(json);
                                const htmlName = fname.replace(/\.lsm\.json$/i, '.lsm.html');
                                const html = buildOpenableLauncherHtml(fileBase, project);
                                const fh2 = await dir.getFileHandle(htmlName, { create: true });
                                const w2 = await fh2.createWritable();
                                await w2.write(html);
                                await w2.close();
                            } catch (e) {}
                            try { captureRecoverySnapshot('folder-save'); } catch (e) {}
                            // Mirror to My Maps (IndexedDB) — metadata split so many files stay fast
                            try {
                                const id = await idbPutMapRecord(fileBase, LSM_DEFAULT_FOLDER, serializeSketchState(), currentLoadedMapId);
                                if (id != null && id !== true) currentLoadedMapId = id;
                            } catch (e) {}
                            showToast('✅ Folder: ' + fname + ' + .lsm.html (open HTML → site loads map)');
                            return;
                        }
                    } catch (fsErr) {
                        if (fsErr && fsErr.name === 'AbortError') {
                            showToast('Save cancelled');
                            return;
                        }
                        console.warn('Folder save failed, falling back to download', fsErr);
                    }
                }

                // Fallback: normal browser download
                const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = fname;
                a.style.display = 'none';
                document.body.appendChild(a);
                a.click();
                setTimeout(function() {
                    try { document.body.removeChild(a); } catch (e) {}
                    URL.revokeObjectURL(url);
                }, 250);
                try { captureRecoverySnapshot('export-file'); } catch (e) {}
                showToast('✅ Downloaded: ' + fname + ' (put it in a "Location Map" folder)');
            } catch (err) {
                console.error(err);
                showToast('Save failed: ' + (err && err.message ? err.message : 'error'));
            }
        }

        async function openFromLocationMapFolder() {
            try {
                if (typeof window.showDirectoryPicker === 'function') {
                    const dir = await ensureLocationMapFolder();
                    if (dir) {
                        // List .lsm.json files
                        const files = [];
                        for await (const entry of dir.values()) {
                            if (entry.kind === 'file' && /\.lsm\.json$/i.test(entry.name)) {
                                files.push(entry);
                            }
                        }
                        if (!files.length) {
                            showToast('No .lsm.json files in this folder');
                            return;
                        }
                        // Prefer last modified if available; else first
                        let chosen = files[0];
                        if (files.length > 1) {
                            const names = files.map(f => f.name).join('\n');
                            const pick = window.prompt('Files in folder:\n' + names + '\n\nType exact file name to open:', files[0].name);
                            if (!pick) return;
                            chosen = files.find(f => f.name === pick.trim()) || files.find(f => f.name.toLowerCase() === pick.trim().toLowerCase());
                            if (!chosen) {
                                showToast('File not found in folder');
                                return;
                            }
                        }
                        const file = await chosen.getFile();
                        handleMapProjectFile(file);
                        return;
                    }
                }
                openMapProjectFilePicker();
            } catch (err) {
                if (err && err.name === 'AbortError') return;
                console.error(err);
                openMapProjectFilePicker();
            }
        }

        async function saveNamedMapToIDB(forceNew) {
            const titleEl = document.getElementById('docTitleInput');
            const suggested = (titleEl.value || 'Location Map').trim();
            let name;
            try {
                name = window.prompt(
                    forceNew
                        ? 'Save As — new name in My Maps (this browser):'
                        : 'Save to My Maps — name (this browser):',
                    suggested
                );
            } catch (e) {
                name = suggested;
            }
            if (name === null) return;
            const finalName = String(name).trim() || suggested || 'Location Map';
            if (titleEl) titleEl.value = finalName;
            try {
                const state = serializeSketchState();
                const existingId = forceNew ? null : currentLoadedMapId;
                const id = await idbPutMapRecord(finalName, LSM_DEFAULT_FOLDER, state, existingId);
                if (id != null && id !== true) currentLoadedMapId = id;
                showToast('✅ Saved in My Maps: "' + finalName + '"');
            } catch (err) {
                console.error(err);
                showToast('Error saving map');
            }
        }

        async function saveAsNewMapToIDB() {
            return saveNamedMapToIDB(true);
        }

        function downloadMapProjectFile() {
            // Prefer folder save when available; else classic download
            if (typeof window.showDirectoryPicker === 'function') {
                saveToLocationMapFolder();
                return;
            }
            try {
                const fileBase = promptMapFileName();
                if (!fileBase) return;
                const titleEl = document.getElementById('docTitleInput');
                if (titleEl) titleEl.value = fileBase;
                const { json, fname } = buildProjectPayload(fileBase);
                const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = fname;
                a.style.display = 'none';
                document.body.appendChild(a);
                a.click();
                setTimeout(function() {
                    try { document.body.removeChild(a); } catch (e) {}
                    URL.revokeObjectURL(url);
                }, 250);
                try { captureRecoverySnapshot('export-file'); } catch (e) {}
                showToast('✅ Saved file: ' + fname);
            } catch (err) {
                console.error(err);
                showToast('Save File failed: ' + (err && err.message ? err.message : 'error'));
            }
        }

        function openMapProjectFilePicker() {
            try {
                let input = document.getElementById('mapProjectUploader');
                if (!input) {
                    input = document.createElement('input');
                    input.type = 'file';
                    input.id = 'mapProjectUploader';
                    input.accept = '.lsm.json,.lsm.html,.json,.html,application/json,text/json,text/html';
                    input.style.display = 'none';
                    document.body.appendChild(input);
                    input.addEventListener('change', function(e) {
                        const file = e.target.files && e.target.files[0];
                        if (file) handleMapProjectFile(file);
                        e.target.value = '';
                    });
                }
                input.value = '';
                input.click();
            } catch (err) {
                console.error(err);
                showToast('Open File failed');
            }
        }

        function parseProjectFromText(text, fileName) {
            let data = null;
            const trimmed = (text || '').trim();
            if (!trimmed) return null;
            if (trimmed.charAt(0) === '{' || trimmed.charAt(0) === '[') {
                data = JSON.parse(trimmed);
            } else {
                // .lsm.html launcher: extract LSM_PAYLOAD = {...};
                const m = trimmed.match(/LSM_PAYLOAD\s*=\s*(\{[\s\S]*?\});/);
                if (m) data = JSON.parse(m[1]);
            }
            if (!data || typeof data !== 'object') return null;
            if (data.format && data.format !== 'LocationSketchStudio') {
                if (!data.paths && !data.items) return null;
            }
            if (!data.name && fileName) {
                data.name = String(fileName).replace(/\.lsm\.(json|html)$/i, '').replace(/\.(json|html)$/i, '');
            }
            return data;
        }

        function handleMapProjectFile(file) {
            if (!file) return;
            const reader = new FileReader();
            reader.onerror = function() { showToast('Could not read file'); };
            reader.onload = function(ev) {
                try {
                    const data = parseProjectFromText(ev.target.result, file.name);
                    if (!data) {
                        showToast('Not a Location Map file (.lsm.json / .lsm.html)');
                        return;
                    }
                    const doLoad = function() {
                        restoreFromSnapshot(data);
                        const titleEl = document.getElementById('docTitleInput');
                        if (titleEl && data.name) titleEl.value = data.name;
                        currentLoadedMapId = null;
                        showToast('📂 Opened "' + (data.name || file.name) + '" — edit & add freely');
                    };
                    if (typeof confirmBeforeReplaceWork === 'function') {
                        confirmBeforeReplaceWork('Open project: ' + (data.name || file.name), doLoad);
                    } else {
                        doLoad();
                    }
                } catch (err) {
                    console.error(err);
                    showToast('Invalid project file (need .lsm.json or .lsm.html)');
                }
            };
            reader.readAsText(file, 'utf-8');
        }

        window.downloadMapProjectFile = downloadMapProjectFile;
        window.openMapProjectFilePicker = openMapProjectFilePicker;
        window.handleMapProjectFile = handleMapProjectFile;
        window.saveNamedMapToIDB = saveNamedMapToIDB;
        window.saveAsNewMapToIDB = saveAsNewMapToIDB;
        window.saveToLocationMapFolder = saveToLocationMapFolder;
        window.openFromLocationMapFolder = openFromLocationMapFolder;
        window.exportOpenableLauncherFile = exportOpenableLauncherFile;
        window.duplicateSelectedPaths = duplicateSelectedPaths;
        window.rotateSelectedPathsByDegrees = rotateSelectedPathsByDegrees;
        window.refreshLayerList = refreshLayerList;
        wireLsmImportReceiver();

        function openSavedMapsPanel() {
            openModal('savedMapsOverlay');
            refreshSavedMapsList();
        }
        function closeSavedMapsPanel() {
            closeModal('savedMapsOverlay');
        }

        async function refreshSavedMapsList() {
            const listEl = document.getElementById('savedMapsList');
            if (!listEl) return;
            listEl.innerHTML = '<div style="text-align:center;color:#80868b;padding:16px;">Loading…</div>';
            try {
                // Metadata only — full map data is NOT loaded until user clicks Load
                let maps = await idbListMapMeta();
                maps = maps.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

                // Also surface legacy v1 records not yet migrated (best-effort)
                try {
                    const db = await openLSMDB();
                    const legacy = await new Promise((resolve) => {
                        if (!db.objectStoreNames.contains(LSM_STORE)) { resolve([]); return; }
                        const tx = db.transaction(LSM_STORE, 'readonly');
                        const req = tx.objectStore(LSM_STORE).getAll();
                        req.onsuccess = () => resolve(req.result || []);
                        req.onerror = () => resolve([]);
                    });
                    const known = new Set(maps.map(m => m.id));
                    legacy.forEach(m => {
                        if (!m || m.name === LSM_RECOVERY_NAME || m.id === LSM_DIR_IDB_KEY || m.name === '__dir_handle__') return;
                        if (known.has(m.id)) return;
                        maps.push({
                            id: m.id,
                            name: m.name || 'Untitled',
                            folder: m.folder || LSM_DEFAULT_FOLDER,
                            updatedAt: m.updatedAt,
                            pathCount: (m.data && m.data.paths) ? m.data.paths.length : 0,
                            itemCount: (m.data && m.data.items) ? m.data.items.length : 0,
                            _legacy: true
                        });
                    });
                    maps.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
                } catch (e) {}

                if (!maps.length) {
                    listEl.innerHTML =
                        '<div style="text-align:center;color:#80868b;padding:24px;">' +
                        'No maps in <b>My Maps</b> yet.<br><br>' +
                        'Use <b>💾 Save to My Maps</b> or <b>Save As</b> with any name.<br>' +
                        'Many maps stay fast — data loads only when you open one.' +
                        '</div>';
                    return;
                }

                // Group by folder
                const folders = {};
                maps.forEach(m => {
                    const f = m.folder || LSM_DEFAULT_FOLDER;
                    if (!folders[f]) folders[f] = [];
                    folders[f].push(m);
                });

                listEl.innerHTML = '';
                const toolbar = document.createElement('div');
                toolbar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;';
                toolbar.innerHTML =
                    '<button class="g-pill-btn primary" type="button" id="mymapsSaveBtn">💾 Save current</button>' +
                    '<button class="g-pill-btn" type="button" id="mymapsSaveAsBtn">💾 Save As (new name)</button>' +
                    '<button class="g-pill-btn" type="button" id="mymapsExportBtn">⬇️ Export openable file</button>';
                listEl.appendChild(toolbar);
                toolbar.querySelector('#mymapsSaveBtn').onclick = function() { saveNamedMapToIDB(false); };
                toolbar.querySelector('#mymapsSaveAsBtn').onclick = function() { saveNamedMapToIDB(true); };
                toolbar.querySelector('#mymapsExportBtn').onclick = function() { exportOpenableLauncherFile(); };

                Object.keys(folders).sort().forEach(folderName => {
                    const head = document.createElement('div');
                    head.style.cssText = 'font-size:12px;font-weight:700;color:#1a73e8;margin:10px 0 6px;';
                    head.textContent = '📁 ' + folderName + ' (' + folders[folderName].length + ')';
                    listEl.appendChild(head);

                    folders[folderName].forEach(m => {
                        const row = document.createElement('div');
                        row.className = 'saved-map-row';
                        const dateStr = m.updatedAt ? new Date(m.updatedAt).toLocaleString() : '';
                        const stats = (m.pathCount || 0) + ' lines · ' + (m.itemCount || 0) + ' items';
                        row.innerHTML =
                            '<div style="min-width:0;flex:1;">' +
                            '<div style="font-weight:700;font-size:14px;overflow:hidden;text-overflow:ellipsis;">' + (m.name || 'Untitled') + '</div>' +
                            '<div style="font-size:11px;color:#5f6368;">' + dateStr + ' · ' + stats + '</div>' +
                            '</div>' +
                            '<div style="display:flex;gap:6px;flex-shrink:0;">' +
                            '<button class="g-pill-btn primary" type="button" data-load>📂</button>' +
                            '<button class="g-pill-btn" type="button" data-export title="Export openable file">⬇️</button>' +
                            '<button class="g-pill-btn danger" type="button" data-del>🗑️</button>' +
                            '</div>';
                        row.querySelector('[data-load]').onclick = async function() {
                            const doLoad = async function() {
                                let data = null;
                                if (m._legacy) {
                                    const db = await openLSMDB();
                                    data = await new Promise((resolve) => {
                                        const tx = db.transaction(LSM_STORE, 'readonly');
                                        const req = tx.objectStore(LSM_STORE).get(m.id);
                                        req.onsuccess = function() { resolve(req.result && req.result.data); };
                                        req.onerror = function() { resolve(null); };
                                    });
                                } else {
                                    data = await idbGetMapData(m.id);
                                }
                                if (!data) {
                                    showToast('Could not load map data');
                                    return;
                                }
                                restoreFromSnapshot(data);
                                currentLoadedMapId = m.id;
                                document.getElementById('docTitleInput').value = m.name || 'Location Map';
                                closeSavedMapsPanel();
                                showToast('Loaded "' + m.name + '" — edit & add freely');
                            };
                            confirmBeforeReplaceWork('Load saved map: ' + m.name, doLoad);
                        };
                        row.querySelector('[data-export]').onclick = async function() {
                            let data = m._legacy ? null : await idbGetMapData(m.id);
                            if (!data && m._legacy) {
                                const db = await openLSMDB();
                                data = await new Promise((resolve) => {
                                    const tx = db.transaction(LSM_STORE, 'readonly');
                                    const req = tx.objectStore(LSM_STORE).get(m.id);
                                    req.onsuccess = function() { resolve(req.result && req.result.data); };
                                    req.onerror = function() { resolve(null); };
                                });
                            }
                            if (!data) { showToast('No data to export'); return; }
                            exportOpenableLauncherFile(m.name, data);
                        };
                        row.querySelector('[data-del]').onclick = async function() {
                            if (!window.confirm('Delete "' + m.name + '" from My Maps?')) return;
                            await idbDeleteMap(m.id);
                            refreshSavedMapsList();
                        };
                        listEl.appendChild(row);
                    });
                });
            } catch (e) {
                console.error(e);
                listEl.innerHTML = 'Unable to load saved maps.';
            }
        }

        // ================= OPENABLE LAUNCHER (.lsm.html) =================
        // Double-click / open this file → opens https://villageoffice.github.io/Location-Map/
        // and loads the map for edit. Also works via postMessage.

        function buildOpenableLauncherHtml(fileBase, projectObj) {
            const payload = JSON.stringify(projectObj);
            const safeName = String(fileBase || 'Location_Map').replace(/[\\/:*?"<>|]/g, '_');
            const site = LSM_SITE_URL;
            return '<!DOCTYPE html>\n<html lang="ml"><head><meta charset="UTF-8">' +
                '<meta name="viewport" content="width=device-width,initial-scale=1">' +
                '<title>' + safeName + ' — Location Map</title>' +
                '<style>body{font-family:system-ui,sans-serif;max-width:480px;margin:40px auto;padding:16px;line-height:1.5}' +
                'button{background:#1a73e8;color:#fff;border:0;border-radius:8px;padding:12px 18px;font-size:15px;cursor:pointer;width:100%}' +
                'button:hover{background:#1557b0}.hint{color:#5f6368;font-size:13px;margin-top:14px}</style></head><body>' +
                '<h2 style="margin:0 0 8px">📍 ' + safeName + '</h2>' +
                '<p style="margin:0 0 16px;color:#3c4043">Location Sketch Map — open in studio to edit.</p>' +
                '<button type="button" id="openBtn">Open in Location Map Studio</button>' +
                '<p class="hint">Opens <b>villageoffice.github.io/Location-Map</b> and loads this map. You can edit, add roads/symbols, and save again.</p>' +
                '<script>\n' +
                'var LSM_PAYLOAD = ' + payload + ';\n' +
                'var SITE = ' + JSON.stringify(site) + ';\n' +
                'function sendToStudio(w){\n' +
                '  try { w.postMessage({ type: "LSM_IMPORT", format: "LocationSketchStudio", data: LSM_PAYLOAD }, "*"); } catch(e) {}\n' +
                '}\n' +
                'function openStudio(){\n' +
                '  var w = window.open(SITE + (SITE.indexOf("?")>=0?"&":"?") + "import=1", "_blank");\n' +
                '  if (!w) { alert("Please allow pop-ups, then click again."); return; }\n' +
                '  var n = 0;\n' +
                '  var t = setInterval(function(){\n' +
                '    n++; sendToStudio(w);\n' +
                '    if (n >= 25) clearInterval(t);\n' +
                '  }, 400);\n' +
                '}\n' +
                'document.getElementById("openBtn").onclick = openStudio;\n' +
                'setTimeout(openStudio, 600);\n' +
                '<\/script></body></html>';
        }

        function exportOpenableLauncherFile(nameOverride, dataOverride) {
            try {
                const titleEl = document.getElementById('docTitleInput');
                const fileBase = promptMapFileName(nameOverride || (titleEl && titleEl.value) || 'Location_Map');
                if (!fileBase) return;
                if (titleEl && !nameOverride) titleEl.value = fileBase;

                let project;
                if (dataOverride) {
                    project = {
                        format: 'LocationSketchStudio',
                        version: 1,
                        name: fileBase,
                        exportedAt: new Date().toISOString(),
                        paths: dataOverride.paths,
                        items: dataOverride.items,
                        bgImageSrc: dataOverride.bgImageSrc,
                        pageOrientation: dataOverride.pageOrientation,
                        pageSetup: dataOverride.pageSetup,
                        globalDrawingTranslateX: dataOverride.globalDrawingTranslateX,
                        globalDrawingTranslateY: dataOverride.globalDrawingTranslateY,
                        savedAt: dataOverride.savedAt || Date.now()
                    };
                } else {
                    project = buildProjectPayload(fileBase).project;
                }

                // Prefer folder write as .lsm.html + .lsm.json
                const html = buildOpenableLauncherHtml(fileBase, project);
                const fnameHtml = fileBase.replace(/\.lsm\.html$/i, '').replace(/\.html$/i, '').replace(/\.lsm\.json$/i, '') + '.lsm.html';
                const fnameJson = fileBase.replace(/\.lsm\.json$/i, '').replace(/\.json$/i, '').replace(/\.lsm\.html$/i, '') + '.lsm.json';

                const writeBlobDownload = function(name, text, mime) {
                    const blob = new Blob([text], { type: mime });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = name;
                    a.style.display = 'none';
                    document.body.appendChild(a);
                    a.click();
                    setTimeout(function() {
                        try { document.body.removeChild(a); } catch (e) {}
                        URL.revokeObjectURL(url);
                    }, 300);
                };

                const doFolder = async function() {
                    if (typeof window.showDirectoryPicker !== 'function') return false;
                    try {
                        const dir = await ensureLocationMapFolder();
                        if (!dir) return false;
                        const fh = await dir.getFileHandle(fnameHtml, { create: true });
                        const w = await fh.createWritable();
                        await w.write(html);
                        await w.close();
                        try {
                            const fj = await dir.getFileHandle(fnameJson, { create: true });
                            const wj = await fj.createWritable();
                            await wj.write(JSON.stringify(project));
                            await wj.close();
                        } catch (e) {}
                        showToast('✅ Saved in folder: ' + fnameHtml + ' (double-click to open site)');
                        return true;
                    } catch (e) {
                        if (e && e.name === 'AbortError') return true;
                        return false;
                    }
                };

                doFolder().then(function(ok) {
                    if (ok) return;
                    writeBlobDownload(fnameHtml, html, 'text/html;charset=utf-8');
                    try {
                        writeBlobDownload(fnameJson, JSON.stringify(project), 'application/json;charset=utf-8');
                    } catch (e) {}
                    showToast('✅ Downloaded ' + fnameHtml + ' — open it to launch the studio');
                });
            } catch (err) {
                console.error(err);
                showToast('Export failed');
            }
        }

        function wireLsmImportReceiver() {
            window.addEventListener('message', function(ev) {
                try {
                    const msg = ev.data;
                    if (!msg || msg.type !== 'LSM_IMPORT') return;
                    const data = msg.data || msg;
                    if (!data || (!data.paths && !data.items && !data.format)) return;
                    const doLoad = function() {
                        restoreFromSnapshot(data);
                        const titleEl = document.getElementById('docTitleInput');
                        if (titleEl && data.name) titleEl.value = data.name;
                        currentLoadedMapId = null;
                        showToast('📂 Opened "' + (data.name || 'map') + '" — edit & add freely');
                    };
                    if (typeof confirmBeforeReplaceWork === 'function' && hasUserWork()) {
                        confirmBeforeReplaceWork('Import map from file', doLoad);
                    } else {
                        doLoad();
                    }
                } catch (e) {
                    console.error(e);
                }
            });

            // File Handling API / launchQueue (when installed as PWA)
            if ('launchQueue' in window) {
                try {
                    window.launchQueue.setConsumer(async function(launchParams) {
                        if (!launchParams || !launchParams.files || !launchParams.files.length) return;
                        const fh = launchParams.files[0];
                        const file = await fh.getFile();
                        handleMapProjectFile(file);
                    });
                } catch (e) {}
            }
        }

        // ================= ONLINE / VISIT COUNTER (GitHub Pages friendly) =================
        // Change COUNTER_NAMESPACE if you host your own copy (unique key per site)
        const COUNTER_NAMESPACE = 'location-sketch-studio-v4';
        const COUNTER_KEY = 'visits';

        async function updateOnlineVisitBadge() {
            const countEl = document.getElementById('onlineUsersCount');
            const labelEl = document.getElementById('onlineUsersLabel');
            if (!countEl) return;

            // Session presence (this browser tab counts as 1 "online" locally)
            try {
                const sessionKey = 'lsm_session_' + COUNTER_NAMESPACE;
                if (!sessionStorage.getItem(sessionKey)) {
                    sessionStorage.setItem(sessionKey, String(Date.now()));
                }
            } catch (e) {}

            // Total visits via free CounterAPI (no backend needed — works on GitHub Pages)
            try {
                const url = 'https://api.counterapi.dev/v1/' + encodeURIComponent(COUNTER_NAMESPACE) + '/' + encodeURIComponent(COUNTER_KEY) + '/up';
                const res = await fetch(url, { method: 'GET', mode: 'cors' });
                if (res.ok) {
                    const data = await res.json();
                    const total = (data && (data.count != null ? data.count : data.value));
                    if (total != null) {
                        countEl.textContent = total;
                        if (labelEl) labelEl.textContent = ' Visits';
                        document.getElementById('onlineUsersBadge').title = 'Total visits (online host). Local file shows only after hosting.';
                        return;
                    }
                }
            } catch (err) {
                // offline / blocked / local file
            }

            // Fallback when not hosted / API blocked
            countEl.textContent = '1';
            if (labelEl) labelEl.textContent = ' (local)';
            document.getElementById('onlineUsersBadge').title = 'Local mode — host on GitHub Pages for live visit count';
        }


        // Project file open input
        (function wireMapProjectUploader() {
            const inp = document.getElementById('mapProjectUploader');
            if (!inp || inp.dataset.bound === '1') return;
            inp.dataset.bound = '1';
            inp.addEventListener('change', function(e) {
                const file = e.target.files && e.target.files[0];
                if (file) handleMapProjectFile(file);
                e.target.value = '';
            });
        })();

        // ================= INITIALIZE STUDIO =================
        function wireSymbolSearchUI() {
            const builtIn = document.getElementById('symbolSearchInput');
            if (builtIn && !builtIn.dataset.wired) {
                builtIn.dataset.wired = '1';
                builtIn.addEventListener('input', function() {
                    filterSymbolGrid(this.value);
                });
                builtIn.addEventListener('keydown', function(e) { e.stopPropagation(); });
            }
            const online = document.getElementById('onlineSymbolSearchInput');
            if (online && !online.dataset.wired) {
                online.dataset.wired = '1';
                online.addEventListener('input', function() {
                    onOnlineSymbolSearchInput(this.value);
                });
                online.addEventListener('keydown', function(e) {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        clearTimeout(onlineSymbolSearchTimer);
                        searchOnlineSymbols(this.value);
                    }
                });
            }
            const btn = document.getElementById('onlineSymbolSearchBtn');
            if (btn && !btn.dataset.wired) {
                btn.dataset.wired = '1';
                btn.addEventListener('click', function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    const q = document.getElementById('onlineSymbolSearchInput');
                    searchOnlineSymbols(q ? q.value : '');
                });
            }
            renderOnlineIconChips();
            // Keep symbols menu open while interacting inside it
            const menu = document.getElementById('shapeSymbolsMenu');
            if (menu && !menu.dataset.keepOpen) {
                menu.dataset.keepOpen = '1';
                menu.addEventListener('click', function(e) { e.stopPropagation(); });
                menu.addEventListener('mousedown', function(e) { e.stopPropagation(); });
            }
            // Tabs
            document.querySelectorAll('[data-symbol-tab]').forEach(tab => {
                if (tab.dataset.wired) return;
                tab.dataset.wired = '1';
                tab.addEventListener('click', function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    const which = this.getAttribute('data-symbol-tab');
                    document.querySelectorAll('[data-symbol-tab]').forEach(x => x.classList.toggle('active', x === this));
                    const built = document.getElementById('builtInSymbolsSection');
                    const onl = document.getElementById('onlineSymbolsSection');
                    if (built) built.style.display = which === 'builtin' ? '' : 'none';
                    if (onl) onl.style.display = which === 'online' ? '' : 'none';
                    if (which === 'online') {
                        const oi = document.getElementById('onlineSymbolSearchInput');
                        if (!oi || (oi.value || '').trim().length < 2) showRecentOnlineIcons();
                    }
                });
            });
        }

        window.addEventListener('load', async () => {
            buildSymbolsMegaGrid();
            autoDetectDeviceMode();
            wireSymbolSearchUI();
            initCustomRoadUI();
            changePageOrientation();
            loadKeralaRevenueTemplate();
            updateOnlineVisitBadge();
            startAutosaveLoop();
            try {
                const recovered = await loadRecoveryFromIDB();
                if (recovered && ((recovered.paths && recovered.paths.length) || (recovered.items && recovered.items.length))) {
                    lastRecoverySnapshot = recovered;
                    const ageMin = Math.round((Date.now() - (recovered._savedAt || recovered.savedAt || 0)) / 60000);
                    const ageTxt = ageMin > 0 ? (ageMin + ' min ago') : 'just now';
                    if (window.confirm('↩ Found auto-saved work from ' + ageTxt + '.\n\nRestore it now?')) {
                        restoreFromSnapshot(recovered);
                        showToast('↩ Previous work restored');
                    }
                }
            } catch (e) {}
        });

        window.mobileDockAction = function(action) {
            setDeviceMode('mobile');
            if (action === 'select') { activateSelectTool(); offSubMode = 'items'; updateToolButtonsUI(); showToast('Select / Move — drag symbols'); }
            else if (action === 'draw') {
                activateSelectTool();
                // turn on draw with current road type
                const rt = document.getElementById('roadType');
                if (rt) selectDrawingLine(rt.value || 'nh', 'Draw');
                else if (typeof activateDrawMode === 'function') activateDrawMode();
                showToast('Draw mode');
            }
            else if (action === 'text') { activateTextTool(); showToast('Text — tap & drag'); }
            else if (action === 'symbol') {
                const btn = document.getElementById('shapeDropdownBtn');
                if (btn) openMenuDropdown({ currentTarget: btn, stopPropagation: function(){}, preventDefault: function(){} }, 'shapeSymbolsMenu');
                else openMenuById && openMenuById('shapeSymbolsMenu', btn);
            }
            else if (action === 'undo') { undoLast(); }
            else if (action === 'pdf') { compileAndSavePDF(); }
            else if (action === 'fit') { resetZoomAndPan(); showToast('Fit page'); }
        };

        window.toggleDeviceMode = toggleDeviceMode;
        window.setDeviceMode = setDeviceMode;
