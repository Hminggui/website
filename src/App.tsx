import { useState, useEffect, useRef, useMemo, useCallback, ChangeEvent, WheelEvent, MouseEvent, ReactNode } from 'react';
import * as twgl from 'twgl.js';
import { jsPDF } from 'jspdf';
import 'svg2pdf.js';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Menu, X, Sun, Moon, ArrowLeftRight, Camera, 
  RotateCcw, ArrowUpRight, Image as ImageIcon, 
  Download, FileUp, Settings2, Trash2, HelpCircle,
  ChevronDown, ChevronUp
} from 'lucide-react';

// --- WebGL Shaders ---
const VS = `
  attribute vec2 position;
  attribute vec2 instanceOffset;
  attribute vec2 instanceSize;
  attribute vec4 instanceColor;
  attribute float instanceRadius;

  varying vec4 vColor;
  varying vec2 vUV;
  varying float vRadius;
  varying vec2 vSize;

  uniform vec2 uResolution;

  void main() {
    vColor = instanceColor;
    vUV = position * 0.5 + 0.5;
    vRadius = instanceRadius;
    vSize = instanceSize;
    
    vec2 pos = position * instanceSize * 0.5 + instanceOffset + instanceSize * 0.5;
    vec2 clipSpace = (pos / uResolution) * 2.0 - 1.0;
    gl_Position = vec4(clipSpace * vec2(1, -1), 0, 1);
  }
`;

const FS = `
  precision mediump float;
  varying vec4 vColor;
  varying vec2 vUV;
  varying float vRadius;
  varying vec2 vSize;

  float sdRoundedBox(in vec2 p, in vec2 b, in float r) {
    vec2 q = abs(p)-b+r;
    return min(max(q.x,q.y),0.0) + length(max(q,0.0)) - r;
  }

  void main() {
    vec2 p = (vUV - 0.5) * vSize;
    vec2 b = vSize * 0.5;
    float d = sdRoundedBox(p, b, vRadius);
    if (d > 0.0) discard;
    gl_FragColor = vColor;
  }
`;

// --- Types ---

interface Config {
  thresh: number;
  minSize: number;
  maxSize: number;
  ratio: number;
  gap: number;
  rad: number;
  
  colorMode: 'color' | 'grayscale' | 'binary';
  alphaMode: 'none' | 'lightness' | 'inverted-lightness';
  contrast: number;
  shapeMapping: 'random' | 'lightness' | 'color';
  svgColorMode: 'inherit' | 'original';

  expScale: number;
  cropMode: string;
  cropW: number;
  cropH: number;
  cropPosX: number;
  cropPosY: number;
  sourceZoom: number;
  svgEnabled: boolean;
  svgSeed: number;
  bgTransparent: boolean;
  bgColor: string;
}

interface CustomShape {
  id: number;
  canvas: HTMLCanvasElement;
  name: string;
  symbolOrig?: string;
  symbolCol?: string;
  hasFills: boolean;
  hasStrokes: boolean;
  origId: string;
  colId: string;
  targetLightness: number;
  targetColor: string;
}

interface AppState {
  source: 'none' | 'webcam' | 'image';
  rawW: number;
  rawH: number;
  cropTargetW: number;
  cropTargetH: number;
  cropX: number;
  cropY: number;
  w: number;
  h: number;
  previewScale: number;
  zoom: number;
  panX: number;
  panY: number;
  isDragging: boolean;
  lastX: number;
  lastY: number;
  isPanelOpen: boolean;
  theme: 'light' | 'dark';
  exportFmt: 'png' | 'svg' | 'pdf';
  customShapes: CustomShape[];
}

// --- Helpers ---
const CollapsibleSection = ({ title, defaultOpen = true, children }: { title: string, defaultOpen?: boolean, children: ReactNode }) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  return (
    <section className="bg-[var(--group-bg)] rounded-xl border border-[var(--border-light)] shadow-[var(--shadow-soft)] overflow-hidden">
      <button 
        onClick={() => setIsOpen(!isOpen)} 
        className="w-full p-3.5 flex justify-between items-center bg-[var(--group-bg)] hover:bg-[var(--group-bg-hover)] transition-colors"
      >
        <span className="text-[10px] text-[var(--text-secondary)] uppercase font-bold tracking-wider">{title}</span>
        {isOpen ? <ChevronUp size={14} className="text-[var(--text-secondary)]"/> : <ChevronDown size={14} className="text-[var(--text-secondary)]"/>}
      </button>
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: "spring", bounce: 0.5, duration: 0.6 }}
          >
            <div className="p-3.5 pt-0">
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};

// --- Start Screen Component ---
const StartScreen = ({ onComplete }: { onComplete: () => void }) => {
  useEffect(() => {
    const t = setTimeout(() => onComplete(), 3000);
    return () => clearTimeout(t);
  }, [onComplete]);

  const title = "PIXEL ENGINE PRO";
  
  return (
    <motion.div
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[var(--bg-gradient)] overflow-hidden"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.05, filter: 'blur(10px)' }}
      transition={{ duration: 0.8, ease: "easeInOut" }}
    >
      <div className="absolute inset-0 checkerboard-bg opacity-10" />
      <motion.div
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        exit={{ opacity: 0, scale: 0.5 }}
        transition={{ type: "spring", bounce: 0.6, duration: 1 }}
        className="flex mb-8 gap-1 relative z-10"
      >
        {[...Array(9)].map((_, i) => (
          <motion.div
            key={i}
            initial={{ y: -50, opacity: 0, rotate: -45 }}
            animate={{ y: 0, opacity: 1, rotate: 0 }}
            transition={{ delay: 0.1 * i, type: "spring", bounce: 0.7, duration: 0.8 }}
            className="w-4 h-4 md:w-6 md:h-6 rounded-sm bg-gradient-to-br from-[var(--accent)] to-blue-500 shadow-lg"
          />
        ))}
      </motion.div>
      <div className="flex gap-1 md:gap-2 mb-2 relative z-10 px-4 flex-wrap justify-center font-black text-4xl md:text-7xl lg:text-8xl tracking-tighter text-[var(--accent)] drop-shadow-2xl mix-blend-plus-lighter">
         {title.split("").map((char, i) => (
            <motion.span
              key={i}
              initial={{ y: 80, opacity: 0, filter: 'blur(10px)' }}
              animate={{ y: 0, opacity: 1, filter: 'blur(0px)' }}
              transition={{ delay: 0.3 + 0.05 * i, type: "spring", bounce: 0.6, duration: 1 }}
              className={char === ' ' ? 'w-4 md:w-8' : ''}
            >
              {char}
            </motion.span>
         ))}
      </div>
      <motion.p
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 1.5, duration: 0.5 }}
        className="text-[var(--text-secondary)] tracking-widest font-mono text-sm md:text-base mt-4 uppercase relative z-10"
      >
        Initializing Workspace...
      </motion.p>
    </motion.div>
  );
};

const MAX_DIM = 1080;

export default function App() {
  // Config state
  const [cfg, setCfg] = useState<Config>({
    thresh: 50, minSize: 4, maxSize: 128, ratio: 1.0, gap: 1, rad: 20,
    colorMode: 'color', alphaMode: 'none', contrast: 0, shapeMapping: 'random',
    svgColorMode: 'inherit',
    expScale: 4, cropMode: 'auto', cropW: 16, cropH: 9, cropPosX: 50, cropPosY: 50, sourceZoom: 1,
    svgEnabled: true, svgSeed: 1, bgTransparent: true, bgColor: '#ffffff'
  });

  // App running state
  const [state, setState] = useState<AppState>({
    source: 'none', rawW: 0, rawH: 0, cropTargetW: 0, cropTargetH: 0, cropX: 0, cropY: 0,
    w: 0, h: 0, previewScale: 1, zoom: 1, panX: 0, panY: 0, isDragging: false, lastX: 0, lastY: 0,
    isPanelOpen: true, theme: 'light', exportFmt: 'png', customShapes: []
  });

  const [showStartScreen, setShowStartScreen] = useState(true);

  // --- Refs ---
  const glCanvasRef = useRef<HTMLCanvasElement>(null); // Dedicated WebGL Canvas
  const canvasRef = useRef<HTMLCanvasElement>(null);   // Ref for 2D/SVG Fallback
  const bufferRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  
  const integrals = useRef<{
    R: Float32Array; G: Float32Array; B: Float32Array;
    SqR: Float32Array; SqG: Float32Array; SqB: Float32Array;
  }>({
    R: new Float32Array(0), G: new Float32Array(0), B: new Float32Array(0),
    SqR: new Float32Array(0), SqG: new Float32Array(0), SqB: new Float32Array(0)
  });

  const tintCanvasRef = useRef<HTMLCanvasElement>(document.createElement('canvas'));

  // WebGL context and persistent program info
  const glInfo = useRef<{
    gl: WebGLRenderingContext;
    programInfo: twgl.ProgramInfo;
    bufferInfo: twgl.BufferInfo;
    attribs: {
      instanceOffset: WebGLBuffer;
      instanceSize: WebGLBuffer;
      instanceColor: WebGLBuffer;
      instanceRadius: WebGLBuffer;
    };
  } | null>(null);

  // Instance data (reuse TypedArrays to avoid GC)
  const MAX_INSTANCES = 50000; 
  const instanceArrays = useRef({
    offsets: new Float32Array(MAX_INSTANCES * 2),
    sizes: new Float32Array(MAX_INSTANCES * 2),
    colors: new Float32Array(MAX_INSTANCES * 4),
    radii: new Float32Array(MAX_INSTANCES),
    count: 0
  });

  // Initialize WebGL
  useEffect(() => {
    if (!glCanvasRef.current) return;
    const gl = glCanvasRef.current.getContext('webgl', { 
      alpha: true, 
      antialias: true,
      preserveDrawingBuffer: true 
    });
    if (!gl) return;

    const programInfo = twgl.createProgramInfo(gl, [VS, FS]);
    const arrays = {
      position: { numComponents: 2, data: [-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1] },
    };
    const baseBufferInfo = twgl.createBufferInfoFromArrays(gl, arrays);

    // Create persistent instance buffers
    const instanceOffset = gl.createBuffer()!;
    const instanceSize = gl.createBuffer()!;
    const instanceColor = gl.createBuffer()!;
    const instanceRadius = gl.createBuffer()!;

    glInfo.current = { 
      gl, 
      programInfo, 
      bufferInfo: baseBufferInfo,
      attribs: { instanceOffset, instanceSize, instanceColor, instanceRadius }
    };
  }, []);

  // --- Theme ---
  useEffect(() => {
    const savedTheme = localStorage.getItem('quadtree-theme') as 'light' | 'dark' | null;
    if (savedTheme === 'dark') {
      document.documentElement.classList.add('dark');
      setState(s => ({ ...s, theme: 'dark' }));
    }
  }, []);

  const toggleTheme = () => {
    const isDark = document.documentElement.classList.toggle('dark');
    const newTheme = isDark ? 'dark' : 'light';
    setState(s => ({ ...s, theme: newTheme }));
    localStorage.setItem('quadtree-theme', newTheme);
  };

  // --- Source Setup ---
  const setupSource = useCallback((w: number, h: number) => {
    setState(s => ({ ...s, rawW: w, rawH: h }));
  }, []);

  const startWebcam = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" } 
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
        videoRef.current.onloadedmetadata = () => {
          setState(s => ({ ...s, source: 'webcam' }));
          setupSource(videoRef.current!.videoWidth, videoRef.current!.videoHeight);
        };
      }
    } catch (e) {
      alert("无法调用摄像头，请检查权限。");
    }
  };

  const stopWebcam = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach(t => t.stop());
      videoRef.current.srcObject = null;
    }
  };

  const handleFileLoad = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
      stopWebcam();
      const img = new Image();
      img.onload = () => {
        if (imgRef.current) imgRef.current.src = img.src;
        setState(s => ({ ...s, source: 'image' }));
        setupSource(img.width, img.height);
      };
      img.src = ev.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  // --- Crop & Resize ---
  useEffect(() => {
    if (state.rawW === 0) return;

    let targetW = state.rawW;
    let targetH = state.rawH;
    const isAuto = cfg.cropMode === 'auto';

    if (cfg.cropMode === 'custom') {
      const targetRatio = cfg.cropW / cfg.cropH;
      const currentRatio = state.rawW / state.rawH;
      if (currentRatio > targetRatio) { targetW = state.rawH * targetRatio; } else { targetH = state.rawW / targetRatio; }
    } else if (!isAuto) {
      const targetRatio = parseFloat(cfg.cropMode);
      const currentRatio = state.rawW / state.rawH;
      if (currentRatio > targetRatio) { targetW = state.rawH * targetRatio; } else { targetH = state.rawW / targetRatio; }
    }

    targetW = Math.max(1, targetW / cfg.sourceZoom);
    targetH = Math.max(1, targetH / cfg.sourceZoom);

    const slackX = state.rawW - targetW;
    const slackY = state.rawH - targetH;
    const cropX = slackX * (cfg.cropPosX / 100);
    const cropY = slackY * (cfg.cropPosY / 100);

    let previewScale = 1;
    if (targetW > MAX_DIM || targetH > MAX_DIM) {
      previewScale = Math.min(MAX_DIM / targetW, MAX_DIM / targetH);
    }

    const engineW = Math.floor(targetW * previewScale);
    const engineH = Math.floor(targetH * previewScale);

    setState(s => {
      const scale = Math.min((viewportRef.current?.clientWidth || window.innerWidth) / engineW, (viewportRef.current?.clientHeight || window.innerHeight) / engineH) * 0.8;
      return {
        ...s,
        cropTargetW: targetW,
        cropTargetH: targetH,
        cropX,
        cropY,
        previewScale,
        w: engineW,
        h: engineH,
        zoom: scale,
        panX: 0,
        panY: 0
      };
    });

    // High-DPI support
    const dpr = window.devicePixelRatio || 1;

    // Resize buffer and canvas
    if (glCanvasRef.current) {
      glCanvasRef.current.width = engineW * dpr;
      glCanvasRef.current.height = engineH * dpr;
      glCanvasRef.current.style.width = `${engineW}px`;
      glCanvasRef.current.style.height = `${engineH}px`;
    }
    if (canvasRef.current) { 
      canvasRef.current.width = engineW * dpr; 
      canvasRef.current.height = engineH * dpr; 
      canvasRef.current.style.width = `${engineW}px`;
      canvasRef.current.style.height = `${engineH}px`;
    }
    if (bufferRef.current) { 
      // Buffer operates at 1x scale for performance
      bufferRef.current.width = engineW; 
      bufferRef.current.height = engineH; 
    }

    // Allocate integral arrays
    const len = engineW * engineH;
    integrals.current = {
      R: new Float32Array(len), G: new Float32Array(len), B: new Float32Array(len),
      SqR: new Float32Array(len), SqG: new Float32Array(len), SqB: new Float32Array(len)
    };
  }, [state.rawW, state.rawH, cfg.cropMode, cfg.cropW, cfg.cropH, cfg.cropPosX, cfg.cropPosY]);

  const clearInstanceData = () => {
    instanceArrays.current.count = 0;
  };

  // --- Processing UI ---
  const computeIntegral = (data: Uint8ClampedArray) => {
    const { w, h } = state;
    const { R, G, B, SqR, SqG, SqB } = integrals.current;
    let sr = 0, sg = 0, sb = 0, ssr = 0, ssg = 0, ssb = 0;

    for (let i = 0; i < w * h; i++) {
      const id = i * 4;
      const r = data[id], g = data[id + 1], b = data[id + 2];
      const x = i % w;
      if (x === 0) { sr = 0; sg = 0; sb = 0; ssr = 0; ssg = 0; ssb = 0; }
      sr += r; sg += g; sb += b;
      ssr += r * r; ssg += g * g; ssb += b * b;

      const pr = i >= w ? i - w : -1;
      R[i] = sr + (pr >= 0 ? R[pr] : 0);
      G[i] = sg + (pr >= 0 ? G[pr] : 0);
      B[i] = sb + (pr >= 0 ? B[pr] : 0);
      SqR[i] = ssr + (pr >= 0 ? SqR[pr] : 0);
      SqG[i] = ssg + (pr >= 0 ? SqG[pr] : 0);
      SqB[i] = ssb + (pr >= 0 ? SqB[pr] : 0);
    }
  };

  const getSum = (arr: Float32Array, x: number, y: number, sw: number, sh: number) => {
    const { w } = state;
    const x0 = Math.max(0, x - 1), y0 = Math.max(0, y - 1);
    const x1 = Math.min(w - 1, x + sw - 1), y1 = Math.min(state.h - 1, y + sh - 1);
    const A = (x > 0 && y > 0) ? arr[y0 * w + x0] : 0;
    const B = (y > 0) ? arr[y0 * w + x1] : 0;
    const C = (x > 0) ? arr[y1 * w + x0] : 0;
    const D = arr[y1 * w + x1];
    return D - B - C + A;
  };

  // --- Interaction ---
  const handleWheel = (e: WheelEvent) => {
    setState(s => ({
      ...s,
      zoom: Math.max(0.1, Math.min(10, s.zoom * (e.deltaY > 0 ? 0.9 : 1.1)))
    }));
  };

  const handleMouseDown = (e: MouseEvent) => {
    setState(s => ({ ...s, isDragging: true, lastX: e.clientX, lastY: e.clientY }));
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (!state.isDragging) return;
    setState(s => ({
      ...s,
      panX: s.panX + (e.clientX - s.lastX),
      panY: s.panY + (e.clientY - s.lastY),
      lastX: e.clientX,
      lastY: e.clientY
    }));
  };

  const handleMouseUp = () => {
    setState(s => ({ ...s, isDragging: false }));
  };

  const resetView = () => {
    const scale = Math.min((viewportRef.current?.clientWidth || window.innerWidth) / state.w, (viewportRef.current?.clientHeight || window.innerHeight) / state.h) * 0.8;
    setState(s => ({ ...s, zoom: scale, panX: 0, panY: 0 }));
  };

  const renderBlock = (vx: number, vy: number, vw: number, vh: number, r: number, g: number, b: number, mode: 'canvas' | 'svg' | 'webgl', target: any, ratio: number, useSVG: boolean, renderScale: number) => {
    const x = vx * ratio * renderScale, y = vy * renderScale, w = vw * ratio * renderScale, h = vh * renderScale;
    const gap = cfg.gap * renderScale;
    const dW = w - gap, dH = h - gap;
    if (dW < 0.1 || dH < 0.1) return;

    // Apply Contrast
    const contrastFactor = (259 * (cfg.contrast + 255)) / (255 * (259 - cfg.contrast));
    let cr = Math.min(255, Math.max(0, contrastFactor * (r - 128) + 128));
    let cg = Math.min(255, Math.max(0, contrastFactor * (g - 128) + 128));
    let cb = Math.min(255, Math.max(0, contrastFactor * (b - 128) + 128));

    const lightness = (0.299 * cr + 0.587 * cg + 0.114 * cb);

    // Color Mode
    if (cfg.colorMode === 'grayscale') {
      cr = cg = cb = lightness;
    } else if (cfg.colorMode === 'binary') {
      const v = lightness > 127 ? 250 : 40;
      cr = cg = cb = v;
    }

    // Alpha Mode
    let alpha = 1.0;
    if (cfg.alphaMode === 'lightness') {
      alpha = Math.max(0, Math.min(1, lightness / 255));
    } else if (cfg.alphaMode === 'inverted-lightness') {
      alpha = Math.max(0, Math.min(1, 1.0 - (lightness / 255)));
    }

    if (mode === 'webgl') {
      const { offsets, sizes, colors, radii, count } = instanceArrays.current;
      if (count >= MAX_INSTANCES) return;

      offsets[count * 2] = x + gap/2;
      offsets[count * 2 + 1] = y + gap/2;
      sizes[count * 2] = dW;
      sizes[count * 2 + 1] = dH;
      
      colors[count * 4] = cr / 255;
      colors[count * 4 + 1] = cg / 255;
      colors[count * 4 + 2] = cb / 255;
      colors[count * 4 + 3] = alpha;
      
      radii[count] = Math.min(dW, dH) * (cfg.rad / 100) * 0.5;
      instanceArrays.current.count++;
      return;
    }

    const col = `rgba(${cr | 0},${cg | 0},${cb | 0},${alpha.toFixed(3)})`;

    if (useSVG) {
      let shapeObj = state.customShapes[0];
      if (cfg.shapeMapping === 'random') {
        const hash = Math.abs(Math.floor(Math.sin(vx * 12.9898 + vy * 78.233 + cfg.svgSeed) * 43758.5453));
        shapeObj = state.customShapes[hash % state.customShapes.length];
      } else if (cfg.shapeMapping === 'lightness') {
        let minDist = 999999;
        const lNorm = (lightness / 255) * 100;
        for (const s of state.customShapes) {
           const d = Math.abs(lNorm - s.targetLightness);
           if (d < minDist) { minDist = d; shapeObj = s; }
        }
      } else if (cfg.shapeMapping === 'color') {
        let minDist = 999999;
        for (const s of state.customShapes) {
           const hex = s.targetColor.replace('#', '');
           const hr = parseInt(hex.substring(0,2), 16) || 0;
           const hg = parseInt(hex.substring(2,4), 16) || 0;
           const hb = parseInt(hex.substring(4,6), 16) || 0;
           const dr = hr - cr, dg = hg - cg, db = hb - cb;
           const d = dr*dr + dg*dg + db*db;
           if (d < minDist) { minDist = d; shapeObj = s; }
        }
      }

      if (mode === 'canvas' && target instanceof CanvasRenderingContext2D) {
        tintCanvasRef.current.width = dW;
        tintCanvasRef.current.height = dH;
        const tintCtx = tintCanvasRef.current.getContext('2d')!;
        tintCtx.clearRect(0, 0, dW, dH);
        tintCtx.drawImage(shapeObj.canvas, 0, 0, dW, dH);
        
        if (cfg.svgColorMode === 'inherit') {
          tintCtx.globalCompositeOperation = 'source-in';
          tintCtx.fillStyle = `rgb(${cr|0},${cg|0},${cb|0})`;
          tintCtx.fillRect(0, 0, dW, dH);
          tintCtx.globalCompositeOperation = 'source-over';
        }

        target.globalAlpha = alpha;
        target.drawImage(tintCanvasRef.current, x + gap / 2, y + gap / 2);
        target.globalAlpha = 1.0;
      } else if (mode === 'svg' && Array.isArray(target)) {
        if (shapeObj.symbolOrig) {
           if (cfg.svgColorMode === 'inherit') {
             target.push(`<use href="#${shapeObj.colId}" x="${(x + gap / 2).toFixed(1)}" y="${(y + gap / 2).toFixed(1)}" width="${dW.toFixed(1)}" height="${dH.toFixed(1)}" style="color: ${col}; fill: ${col};" opacity="${alpha.toFixed(3)}" />`);
           } else {
             target.push(`<use href="#${shapeObj.origId}" x="${(x + gap / 2).toFixed(1)}" y="${(y + gap / 2).toFixed(1)}" width="${dW.toFixed(1)}" height="${dH.toFixed(1)}" opacity="${alpha.toFixed(3)}" />`);
           }
        } else {
           target.push(`<rect x="${(x + gap / 2).toFixed(1)}" y="${(y + gap / 2).toFixed(1)}" width="${dW.toFixed(1)}" height="${dH.toFixed(1)}" fill="${col}" />`);
        }
      }
      return;
    }

    const rad = Math.min(dW, dH) * (cfg.rad / 100) * 0.5;
    if (mode === 'canvas' && target instanceof CanvasRenderingContext2D) {
      target.fillStyle = col;
      target.beginPath();
      // @ts-ignore
      if (target.roundRect) target.roundRect(x + gap / 2, y + gap / 2, dW, dH, rad);
      else target.rect(x + gap / 2, y + gap / 2, dW, dH);
      target.fill();
    } else if (mode === 'svg' && Array.isArray(target)) {
      target.push(`<rect x="${(x + gap / 2).toFixed(1)}" y="${(y + gap / 2).toFixed(1)}" width="${dW.toFixed(1)}" height="${dH.toFixed(1)}" fill="${col}" rx="${rad.toFixed(1)}" ry="${rad.toFixed(1)}" />`);
    }
  };

  const recursiveSplit = (vx: number, vy: number, vw: number, vh: number, mode: 'canvas' | 'svg' | 'webgl', target: any, ratio: number, useSVG: boolean, renderScale: number) => {
    const rx = Math.floor(vx * ratio), ry = Math.floor(vy), rw = Math.floor(vw * ratio), rh = Math.floor(vh);
    if (rx >= state.w || ry >= state.h) return;
    const visW = Math.min(rw, state.w - rx), visH = Math.min(rh, state.h - ry);
    const area = visW * visH;
    if (area <= 0) return;

    const { R, G, B, SqR, SqG, SqB } = integrals.current;
    const sR = getSum(R, rx, ry, visW, visH), sG = getSum(G, rx, ry, visW, visH), sB = getSum(B, rx, ry, visW, visH);
    const avgR = sR / area, avgG = sG / area, avgB = sB / area;

    let split = false;
    if (vw > cfg.maxSize || vh > cfg.maxSize) split = true;
    else if (vw > cfg.minSize) {
      const ssR = getSum(SqR, rx, ry, visW, visH), ssG = getSum(SqG, rx, ry, visW, visH), ssB = getSum(SqB, rx, ry, visW, visH);
      const totalVar = Math.max(0, (ssR / area - avgR * avgR) + (ssG / area - avgG * avgG) + (ssB / area - avgB * avgB));
      const varianceThreshold = (100 - cfg.thresh) * 1.5;
      if (Math.sqrt(totalVar) > varianceThreshold) split = true;
    }

    if (split) {
      const hW = vw / 2, hH = vh / 2;
      if (hW * ratio >= 1 && hH >= 1) {
        recursiveSplit(vx, vy, hW, hH, mode, target, ratio, useSVG, renderScale);
        recursiveSplit(vx + hW, vy, vw - hW, hH, mode, target, ratio, useSVG, renderScale);
        recursiveSplit(vx, vy + hH, hW, vh - hH, mode, target, ratio, useSVG, renderScale);
        recursiveSplit(vx + hW, vy + hH, vw - hW, vh - hH, mode, target, ratio, useSVG, renderScale);
        return;
      }
    }
    renderBlock(vx, vy, vw, vh, avgR, avgG, avgB, mode, target, ratio, useSVG, renderScale);
  };

  const processQuadtree = (mode: 'canvas' | 'svg' | 'webgl', target: any, renderScale: number = 1) => {
    if (mode === 'canvas' && target instanceof CanvasRenderingContext2D) {
      target.clearRect(0, 0, target.canvas.width, target.canvas.height);
      if (!cfg.bgTransparent) {
        target.fillStyle = cfg.bgColor;
        target.fillRect(0, 0, target.canvas.width, target.canvas.height);
      }
    }

    if (mode === 'webgl') {
      clearInstanceData();
    }

    const useSVG = cfg.svgEnabled && state.customShapes.length > 0;
    const activeRatio = useSVG ? 1.0 : cfg.ratio;
    const vW = state.w / activeRatio;
    const vSize = Math.max(vW, state.h);

    recursiveSplit(0, 0, vSize, vSize, mode, target, activeRatio, useSVG, renderScale);

    if (mode === 'webgl' && glInfo.current) {
      const { gl, programInfo, bufferInfo, attribs } = glInfo.current;
      const { offsets, sizes, colors, radii, count } = instanceArrays.current;
      if (count === 0) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return;
      }

      const physicalW = state.w * renderScale;
      const physicalH = state.h * renderScale;

      gl.viewport(0, 0, physicalW, physicalH);
      if (cfg.bgTransparent) {
        gl.clearColor(0, 0, 0, 0);
      } else {
        const hex = cfg.bgColor.replace('#', '');
        const r = parseInt(hex.substring(0, 2), 16) / 255;
        const g = parseInt(hex.substring(2, 4), 16) / 255;
        const b = parseInt(hex.substring(4, 6), 16) / 255;
        gl.clearColor(r, g, b, 1.0);
      }
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      gl.useProgram(programInfo.program);

      // Efficient buffer updates
      gl.bindBuffer(gl.ARRAY_BUFFER, attribs.instanceOffset);
      gl.bufferData(gl.ARRAY_BUFFER, offsets.subarray(0, count * 2), gl.DYNAMIC_DRAW);

      gl.bindBuffer(gl.ARRAY_BUFFER, attribs.instanceSize);
      gl.bufferData(gl.ARRAY_BUFFER, sizes.subarray(0, count * 2), gl.DYNAMIC_DRAW);

      gl.bindBuffer(gl.ARRAY_BUFFER, attribs.instanceColor);
      gl.bufferData(gl.ARRAY_BUFFER, colors.subarray(0, count * 4), gl.DYNAMIC_DRAW);

      gl.bindBuffer(gl.ARRAY_BUFFER, attribs.instanceRadius);
      gl.bufferData(gl.ARRAY_BUFFER, radii.subarray(0, count), gl.DYNAMIC_DRAW);

      // Re-setup attributes (needed for instancing)
      const ext = gl.getExtension('ANGLE_instanced_arrays');
      if (!ext) return;

      // Position (Static)
      gl.bindBuffer(gl.ARRAY_BUFFER, bufferInfo.attribs!.position.buffer);
      const posLoc = gl.getAttribLocation(programInfo.program, "position");
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
      ext.vertexAttribDivisorANGLE(posLoc, 0);

      // Instance Offset
      gl.bindBuffer(gl.ARRAY_BUFFER, attribs.instanceOffset);
      const offLoc = gl.getAttribLocation(programInfo.program, "instanceOffset");
      gl.enableVertexAttribArray(offLoc);
      gl.vertexAttribPointer(offLoc, 2, gl.FLOAT, false, 0, 0);
      ext.vertexAttribDivisorANGLE(offLoc, 1);

      // Instance Size
      gl.bindBuffer(gl.ARRAY_BUFFER, attribs.instanceSize);
      const sizeLoc = gl.getAttribLocation(programInfo.program, "instanceSize");
      gl.enableVertexAttribArray(sizeLoc);
      gl.vertexAttribPointer(sizeLoc, 2, gl.FLOAT, false, 0, 0);
      ext.vertexAttribDivisorANGLE(sizeLoc, 1);

      // Instance Color
      gl.bindBuffer(gl.ARRAY_BUFFER, attribs.instanceColor);
      const colLoc = gl.getAttribLocation(programInfo.program, "instanceColor");
      gl.enableVertexAttribArray(colLoc);
      gl.vertexAttribPointer(colLoc, 4, gl.FLOAT, false, 0, 0);
      ext.vertexAttribDivisorANGLE(colLoc, 1);

      // Instance Radius
      gl.bindBuffer(gl.ARRAY_BUFFER, attribs.instanceRadius);
      const radLoc = gl.getAttribLocation(programInfo.program, "instanceRadius");
      gl.enableVertexAttribArray(radLoc);
      gl.vertexAttribPointer(radLoc, 1, gl.FLOAT, false, 0, 0);
      ext.vertexAttribDivisorANGLE(radLoc, 1);

      twgl.setUniforms(programInfo, { uResolution: [physicalW, physicalH] });
      ext.drawArraysInstancedANGLE(gl.TRIANGLES, 0, 6, count);
    }
  };

  // --- Main Loop ---
  useEffect(() => {
    let animId: number;
    const loop = () => {
      if (state.source !== 'none' && state.w > 0) {
        const bCtx = bufferRef.current?.getContext('2d', { willReadFrequently: true });
        
        let sourceToDraw: HTMLVideoElement | HTMLImageElement | null = null;
        if (state.source === 'webcam' && videoRef.current && videoRef.current.readyState >= 2) {
          sourceToDraw = videoRef.current;
        } else if (state.source === 'image' && imgRef.current) {
          sourceToDraw = imgRef.current;
        }

        if (sourceToDraw && bCtx) {
          bCtx.fillStyle = '#000';
          bCtx.fillRect(0, 0, state.w, state.h);
          bCtx.drawImage(sourceToDraw, state.cropX, state.cropY, state.cropTargetW, state.cropTargetH, 0, 0, state.w, state.h);
          const imgData = bCtx.getImageData(0, 0, state.w, state.h);
          computeIntegral(imgData.data);
          
          const dpr = window.devicePixelRatio || 1;
          if (!cfg.svgEnabled || state.customShapes.length === 0) {
            processQuadtree('webgl', null, dpr);
          } else {
            // Fallback to canvas for custom shapes (texture-based SVG logic can be further optimized)
            const ctx = canvasRef.current?.getContext('2d');
            if (ctx) processQuadtree('canvas', ctx, dpr);
          }
        }
      }
      animId = requestAnimationFrame(loop);
    };
    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [state.source, state.w, state.h, state.cropX, state.cropY, cfg, state.customShapes]);

  // --- Export ---
  const doExport = () => {
    if (state.w === 0) return alert("请先输入画面");
    const exportW = Math.floor(state.cropTargetW * cfg.expScale);
    const exportH = Math.floor(state.cropTargetH * cfg.expScale);
    const renderScale = exportW / state.w;

    const saveLink = (url: string, name: string) => {
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
    };

    if (state.exportFmt === 'png') {
      const ec = document.createElement('canvas');
      ec.width = exportW; ec.height = exportH;
      const ectx = ec.getContext('2d')!;
      if (!cfg.bgTransparent) {
        ectx.fillStyle = cfg.bgColor;
        ectx.fillRect(0, 0, ec.width, ec.height);
      }
      processQuadtree('canvas', ectx, renderScale);
      saveLink(ec.toDataURL('image/png'), `PixelArt_${exportW}x${exportH}.png`);
    } else {
      const chunks: string[] = [];
      chunks.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${exportW}" height="${exportH}" viewBox="0 0 ${exportW} ${exportH}">`);
      if (state.customShapes.length > 0 && cfg.svgEnabled) {
         chunks.push(`<defs>`);
         state.customShapes.forEach(shape => {
           if (cfg.svgColorMode === 'inherit' && shape.symbolCol) chunks.push(shape.symbolCol);
           if (cfg.svgColorMode === 'original' && shape.symbolOrig) chunks.push(shape.symbolOrig);
         });
         chunks.push(`</defs>`);
      }
      if (!cfg.bgTransparent) {
        chunks.push(`<rect width="100%" height="100%" fill="${cfg.bgColor}" />`);
      }
      processQuadtree('svg', chunks, renderScale);
      chunks.push(`</svg>`);
      
      if (state.exportFmt === 'svg') {
        const blob = new Blob([chunks.join('')], { type: 'image/svg+xml' });
        saveLink(URL.createObjectURL(blob), `PixelArt_${exportW}x${exportH}.svg`);
      } else if (state.exportFmt === 'pdf') {
        const svgString = chunks.join('');
        const parser = new DOMParser();
        const svgDoc = parser.parseFromString(svgString, "image/svg+xml");
        const svgElement = svgDoc.documentElement;
        const pdf = new jsPDF({
          orientation: exportW > exportH ? 'landscape' : 'portrait',
          unit: 'px',
          format: [exportW, exportH]
        });
        pdf.svg(svgElement, {
          x: 0,
          y: 0,
          width: exportW,
          height: exportH
        }).then(() => {
          pdf.save(`PixelArt_${exportW}x${exportH}.pdf`);
        });
      }
    }
  };

  // --- SVG Management ---
  const handleSVGUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []) as File[];
    if (!files.length) return;

    for (const file of files) {
      if (file.type !== 'image/svg+xml') continue;
      const text = await file.text();
      let symbolOrig = '';
      let symbolCol = '';
      try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(text, 'image/svg+xml');
        const root = doc.querySelector('svg');
        if (root) {
          const viewBox = root.getAttribute('viewBox') || '0 0 100 100';
          const baseIdStr = Date.now().toString() + Math.floor(Math.random()*1000);
          const origId = `shape-orig-${baseIdStr}`;
          const colId = `shape-col-${baseIdStr}`;
          
          symbolOrig = `<symbol id="${origId}" viewBox="${viewBox}" preserveAspectRatio="none">${root.innerHTML}</symbol>`;
          
          let hasFills = false;
          let hasStrokes = false;
          
          root.querySelectorAll('*').forEach(el => {
            if (el.hasAttribute('fill') && el.getAttribute('fill') !== 'none') {
               el.setAttribute('fill', 'currentColor');
               hasFills = true;
            }
            if (el.hasAttribute('stroke') && el.getAttribute('stroke') !== 'none') {
               el.setAttribute('stroke', 'currentColor');
               hasStrokes = true;
            }
            if (!el.hasAttribute('fill') && !el.hasAttribute('stroke') && ['path', 'rect', 'circle', 'polygon', 'ellipse'].includes(el.tagName.toLowerCase())) {
               el.setAttribute('fill', 'currentColor');
               hasFills = true;
            }
            if (el.hasAttribute('style')) {
               let style = el.getAttribute('style') || '';
               if (style.includes('fill')) hasFills = true;
               if (style.includes('stroke')) hasStrokes = true;
               style = style.replace(/fill\s*:\s*([^;]+);?/g, 'fill: currentColor;');
               style = style.replace(/stroke\s*:\s*([^;]+);?/g, 'stroke: currentColor;');
               el.setAttribute('style', style);
            }
          });
          
          symbolCol = `<symbol id="${colId}" viewBox="${viewBox}" preserveAspectRatio="none">${root.innerHTML}</symbol>`;
          
          const objectUrl = URL.createObjectURL(file);
          const img = new Image();
          img.onload = () => {
            const oc = document.createElement('canvas');
            oc.width = 128; oc.height = 128;
            const octx = oc.getContext('2d')!;
            let scale = 1;
            if (img.width > 0 && img.height > 0) scale = Math.min(128 / img.width, 128 / img.height);
            const w = (img.width || 128) * scale, h = (img.height || 128) * scale;
            octx.drawImage(img, (128 - w) / 2, (128 - h) / 2, w, h);
            setState(s => {
              const targetLightness = Math.round(100 - (s.customShapes.length * 25) % 100);
              return {
                ...s,
                customShapes: [...s.customShapes, { 
                  id: parseFloat(baseIdStr), 
                  canvas: oc, 
                  name: file.name, 
                  symbolOrig, 
                  symbolCol, 
                  hasFills, 
                  hasStrokes,
                  origId,
                  colId,
                  targetLightness, 
                  targetColor: '#ffffff' 
                }]
              };
            });
            URL.revokeObjectURL(objectUrl);
          };
          img.src = objectUrl;
        }
      } catch (err) {
        console.error("SVG Parse error", err);
      }
    }
    e.target.value = '';
  };

  const removeSVG = (id: number) => {
    setState(s => ({ ...s, customShapes: s.customShapes.filter(sh => sh.id !== id) }));
  };

  const outSizeText = useMemo(() => {
    if (state.cropTargetW > 0) {
      const outW = Math.floor(state.cropTargetW * cfg.expScale);
      const outH = Math.floor(state.cropTargetH * cfg.expScale);
      return `${outW} × ${outH} px`;
    }
    return '等待源';
  }, [state.cropTargetW, state.cropTargetH, cfg.expScale]);


  // --- Copy Paste & Drag and Drop ---
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.indexOf('image') !== -1) {
          const file = item.getAsFile();
          if (file) {
            const reader = new FileReader();
            reader.onload = (ev) => {
              stopWebcam();
              const img = new Image();
              img.onload = () => {
                if (imgRef.current) imgRef.current.src = img.src;
                setState(s => ({ ...s, source: 'image' }));
                setupSource(img.width, img.height);
              };
              img.src = ev.target?.result as string;
            };
            reader.readAsDataURL(file);
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [setupSource]);

  const handleDragOver = (e: any) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: any) => {
    e.preventDefault();
    e.stopPropagation();
    const files = e.dataTransfer.files;
    if (files.length > 0) {
      const file = files[0];
      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = (ev) => {
          stopWebcam();
          const img = new Image();
          img.onload = () => {
             if (imgRef.current) imgRef.current.src = img.src;
             setState(s => ({ ...s, source: 'image' }));
             setupSource(img.width, img.height);
          };
          img.src = ev.target?.result as string;
        };
        reader.readAsDataURL(file);
      }
    }
  };

  const sidebarVariants = {
    hidden: { opacity: 0, x: -50 },
    visible: { 
      opacity: 1, 
      x: 0, 
      transition: { 
        type: "spring", bounce: 0.2, duration: 0.6,
        staggerChildren: 0.1, delayChildren: 0.2 
      }
    }
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0, transition: { type: "spring", bounce: 0.4 } }
  };

  return (
    <>
      <AnimatePresence>
        {showStartScreen && <StartScreen onComplete={() => setShowStartScreen(false)} />}
      </AnimatePresence>
      <div 
        className={`relative flex flex-col md:flex-row h-screen w-screen bg-[var(--bg-gradient)] transition-colors duration-500 overflow-hidden`}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        {/* Invisible refs */}
        <video ref={videoRef} className="hidden" muted playsInline />
      <img ref={imgRef} className="hidden" aria-hidden="true" />
      <canvas ref={bufferRef} className="hidden" />

      {/* Main Viewport */}
      <main 
        ref={viewportRef}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        className={`flex-1 relative flex items-center justify-center cursor-grab active:cursor-grabbing checkerboard-bg transition-all duration-300 min-h-0 z-0 overflow-hidden bg-[var(--bg-gradient)]`}
      >
        {state.source === 'none' && (
          <div className="absolute flex flex-col items-center gap-3 opacity-60 text-center select-none z-0">
            <span className="text-2xl font-light tracking-widest text-[var(--text-secondary)]">等待输入源 (Waiting...)</span>
            <span className="text-sm font-light text-[var(--text-secondary)] px-4">请在侧边栏上传图片或开启摄像头</span>
          </div>
        )}
        
        <canvas 
          ref={glCanvasRef}
          className={`shadow-2xl rounded-sm transition-transform duration-75 rendering-pixelated ${(!cfg.svgEnabled || state.customShapes.length === 0) ? '' : 'hidden'}`}
          style={{
            transform: `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`
          }}
        />
        <canvas 
          ref={canvasRef}
          className={`shadow-2xl rounded-sm transition-transform duration-75 rendering-pixelated ${(!cfg.svgEnabled || state.customShapes.length === 0) ? 'hidden' : ''}`}
          style={{
            transform: `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`
          }}
        />

        {/* Floating Helpers */}
        <div className="absolute bottom-4 right-4 flex gap-3 z-[500]">
          <button onClick={resetView} className="p-3 bg-[var(--panel-bg)] text-[var(--text-primary)] border border-[var(--border-light)] rounded-full shadow-xl backdrop-blur-xl hover:bg-[var(--btn-hover)] transition" title="重置视图">
            <RotateCcw size={20} />
          </button>
          <button className="p-3 bg-[var(--panel-bg)] text-[var(--text-primary)] border border-[var(--border-light)] rounded-full shadow-xl backdrop-blur-xl hover:bg-[var(--btn-hover)] transition hidden md:flex" title="帮助">
            <HelpCircle size={20} />
          </button>
        </div>
      </main>

      {/* Sidebar Controls */}
      <aside
        className={`w-full md:w-[360px] h-[45vh] md:h-full shrink-0 flex flex-col bg-[var(--panel-bg)]/95 md:bg-[var(--panel-bg)] backdrop-blur-3xl p-4 md:p-5 box-border z-[10] overflow-y-auto custom-scrollbar transition-all duration-400 ease-[cubic-bezier(0.16,1,0.3,1)] shadow-[0_-10px_30px_rgba(0,0,0,0.05)] md:shadow-[10px_0_30px_rgba(0,0,0,0.05)] border-t md:border-t-0 md:border-r border-[var(--border-light)] md:order-first`}
      >
        <div className="flex justify-between items-center mb-4 md:mb-5 shrink-0 sticky top-0 bg-[var(--panel-bg)]/80 backdrop-blur-md py-1 z-10 -mx-1 px-1 rounded">
          <h1 className="text-base md:text-lg font-semibold tracking-wider text-[var(--accent)] drop-shadow-sm">Pixel Engine Pro</h1>
          <div className="flex gap-1.5">
            <button onClick={toggleTheme} className="p-2 bg-[var(--btn-bg)] border border-[var(--border-light)] rounded-lg hover:bg-[var(--btn-hover)] transition shadow-sm text-xs" title="切换主题">
              {state.theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
          </div>
        </div>

        <motion.div 
          className={`space-y-4 pb-10 ${showStartScreen ? 'invisible' : 'visible'}`}
          variants={sidebarVariants}
          initial="hidden"
          animate={showStartScreen ? "hidden" : "visible"}
        >
          {/* View Params */}
          <motion.div variants={itemVariants}>
            <CollapsibleSection title="1. 视图控制 (View)" defaultOpen={false}>
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">缩放</span>
                  <input type="range" min="0.1" max="10" step="0.1" value={state.zoom} onChange={e => setState(s => ({...s, zoom: +e.target.value}))} className="flex-1 h-1 bg-[var(--track-bg)] rounded-full appearance-none"/>
                  <input type="number" value={Number(state.zoom).toFixed(2)} onChange={e => setState(s => ({...s, zoom: +e.target.value}))} className="w-14 bg-[var(--input-bg)] border border-[var(--border-darker)] text-[var(--text-primary)] rounded-lg p-1 text-[11px] text-center shrink-0"/>
                </div>
              </div>
            </CollapsibleSection>
          </motion.div>

          {/* Source Group */}
          <motion.div variants={itemVariants}>
            <CollapsibleSection title="2. 输入源 (Source)">
              <div className="flex gap-2">
                <button 
                  onClick={startWebcam} 
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg border border-[var(--border-light)] transition-all ${state.source === 'webcam' ? 'bg-[var(--accent)] text-white' : 'bg-[var(--btn-bg)] text-[var(--text-primary)] hover:bg-[var(--btn-hover)]'}`}
                >
                  <Camera size={14} /> 实时画面
                </button>
                <label className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg border border-[var(--border-light)] bg-[var(--btn-bg)] text-[var(--text-primary)] hover:bg-[var(--btn-hover)] transition cursor-pointer text-xs font-medium">
                  <FileUp size={14} /> 上传图片
                  <input type="file" className="hidden" accept="image/*" onChange={handleFileLoad} tabIndex={1}/>
                </label>
              </div>
            </CollapsibleSection>
          </motion.div>

          {/* Crop Group */}
          <motion.div variants={itemVariants}>
            <CollapsibleSection title="3. 画面裁切 (Crop)">
              <select 
                value={cfg.cropMode}
                onChange={(e) => setCfg(c => ({ ...c, cropMode: e.target.value }))}
                className="w-full p-2 bg-[var(--input-bg)] text-[var(--text-primary)] border border-[var(--border-darker)] rounded-lg font-medium text-xs text-center cursor-pointer appearance-none outline-none mb-1.5 transition"
              >
                <option value="auto">原始比例 (Original)</option>
                <option value="1">1:1 (正方形)</option>
                <option value="1.333">4:3 (标准)</option>
                <option value="1.777">16:9 (宽屏)</option>
                <option value="0.562">9:16 (竖屏)</option>
                <option value="custom">自定义 (Custom)</option>
              </select>
              
              {cfg.cropMode === 'custom' && (
                <div className="space-y-2 mt-2">
                  <div className="flex items-center gap-2.5">
                    <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">宽比</span>
                    <input type="range" min="1" max="100" value={cfg.cropW} onChange={e => setCfg(c => ({...c, cropW: +e.target.value}))} className="flex-1 h-1 bg-[var(--track-bg)] rounded-full appearance-none"/>
                    <input type="number" value={cfg.cropW} onChange={e => setCfg(c => ({...c, cropW: +e.target.value}))} className="w-14 bg-[var(--input-bg)] border border-[var(--border-darker)] text-[var(--text-primary)] rounded-lg p-1 text-[11px] text-center shrink-0 uppercase"/>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">高比</span>
                    <input type="range" min="1" max="100" value={cfg.cropH} onChange={e => setCfg(c => ({...c, cropH: +e.target.value}))} className="flex-1 h-1 bg-[var(--track-bg)] rounded-full appearance-none"/>
                    <input type="number" value={cfg.cropH} onChange={e => setCfg(c => ({...c, cropH: +e.target.value}))} className="w-14 bg-[var(--input-bg)] border border-[var(--border-darker)] text-[var(--text-primary)] rounded-lg p-1 text-[11px] text-center shrink-0 uppercase"/>
                  </div>
                </div>
              )}

              <div className="mt-3">
                <div className="h-px bg-[var(--border-darker)] my-3" />
                <label className="mb-2 flex justify-between items-center text-[10px] text-[var(--text-secondary)] font-bold tracking-tight">源图像缩放编辑 (Zoom Effect)</label>
                <div className="flex items-center gap-2.5 mb-1.5">
                  <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">放大图像</span>
                  <input type="range" min="1" max="10" step="0.1" value={cfg.sourceZoom} onChange={e => setCfg(c => ({...c, sourceZoom: +e.target.value}))} className="flex-1 h-1 bg-[var(--track-bg)] rounded-full appearance-none"/>
                  <input type="number" value={Number(cfg.sourceZoom).toFixed(1)} onChange={e => setCfg(c => ({...c, sourceZoom: +e.target.value}))} className="w-14 bg-[var(--input-bg)] border border-[var(--border-darker)] text-[var(--text-primary)] rounded-lg p-1 text-[11px] text-center shrink-0"/>
                </div>
              </div>

              <div className={`mt-3 transition-opacity ${cfg.cropMode === 'auto' && cfg.sourceZoom <= 1 ? 'opacity-30 pointer-events-none' : 'opacity-100'}`}>
                <div className="h-px bg-[var(--border-darker)] my-3" />
                <label className="mb-2 text-[10px] text-[var(--text-secondary)] font-bold tracking-tight">画面位置调整 (Position)</label>
                <div className="flex items-center gap-2.5 mb-1.5">
                  <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">X位置</span>
                  <input type="range" min="0" max="100" value={cfg.cropPosX} onChange={e => setCfg(c => ({...c, cropPosX: +e.target.value}))} className="flex-1 h-1 bg-[var(--track-bg)] rounded-full appearance-none"/>
                  <input type="number" value={cfg.cropPosX} onChange={e => setCfg(c => ({...c, cropPosX: +e.target.value}))} className="w-14 bg-[var(--input-bg)] border border-[var(--border-darker)] text-[var(--text-primary)] rounded-lg p-1 text-[11px] text-center shrink-0"/>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">Y位置</span>
                  <input type="range" min="0" max="100" value={cfg.cropPosY} onChange={e => setCfg(c => ({...c, cropPosY: +e.target.value}))} className="flex-1 h-1 bg-[var(--track-bg)] rounded-full appearance-none"/>
                  <input type="number" value={cfg.cropPosY} onChange={e => setCfg(c => ({...c, cropPosY: +e.target.value}))} className="w-14 bg-[var(--input-bg)] border border-[var(--border-darker)] text-[var(--text-primary)] rounded-lg p-1 text-[11px] text-center shrink-0"/>
                </div>
              </div>
            </CollapsibleSection>
          </motion.div>

          {/* Background Group */}
          <motion.div variants={itemVariants}>
            <CollapsibleSection title="4. 背景颜色 (Background)" defaultOpen={false}>
                <label className="flex items-center gap-2 cursor-pointer text-[10px] text-[var(--text-secondary)]">
                  <input type="checkbox" className="hidden peer" checked={cfg.bgTransparent} onChange={e => setCfg(c => ({...c, bgTransparent: e.target.checked}))} />
                  <div className="w-[34px] h-[18px] bg-[var(--track-bg)] rounded-full relative transition peer-checked:bg-[var(--accent)] after:content-[''] after:absolute after:w-3.5 after:h-3.5 after:bg-white after:rounded-full after:top-0.5 after:left-0.5 after:transition peer-checked:after:left-[18px] after:shadow" />
                  透明
                </label>
              <input 
                type="color" 
                value={cfg.bgColor} 
                disabled={cfg.bgTransparent} 
                onChange={e => setCfg(c => ({...c, bgColor: e.target.value}))}
                className={`w-full h-8 cursor-pointer bg-none rounded-lg transition overflow-hidden p-0 border-none borer-[var(--border-darker)] ${cfg.bgTransparent ? 'opacity-30' : 'opacity-100'} mt-3`}
              />
                <div className="flex items-center gap-2.5 mt-2">
                  <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">Hex色值</span>
                  <input 
                    type="text" 
                    value={cfg.bgColor} 
                    disabled={cfg.bgTransparent}
                    onChange={e => {
                      const val = e.target.value;
                      if (/^#[0-9A-Fa-f]{0,6}$/.test(val)) {
                        setCfg(c => ({...c, bgColor: val}));
                      }
                    }}
                    className={`flex-1 p-1 bg-[var(--input-bg)] text-[var(--text-primary)] border border-[var(--border-darker)] rounded-md text-[10px] font-mono ${cfg.bgTransparent ? 'opacity-30' : 'opacity-100'}`}
                  />
                </div>
            </CollapsibleSection>
          </motion.div>

          {/* Constraints Group */}
          <motion.div variants={itemVariants}>
            <CollapsibleSection title="5. 基础控制 (Basic Control)">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">细节</span>
                  <input type="range" min="0" max="100" value={cfg.thresh} onChange={e => setCfg(c => ({...c, thresh: +e.target.value}))} className="flex-1 h-1 bg-[var(--track-bg)] rounded-full appearance-none"/>
                  <input type="number" value={cfg.thresh} onChange={e => setCfg(c => ({...c, thresh: +e.target.value}))} className="w-14 bg-[var(--input-bg)] border border-[var(--border-darker)] text-[var(--text-primary)] rounded-lg p-1 text-[11px] text-center shrink-0"/>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">尺寸</span>
                  <input type="range" min="2" max="64" value={cfg.minSize} onChange={e => setCfg(c => ({...c, minSize: +e.target.value}))} className="flex-1 h-1 bg-[var(--track-bg)] rounded-full appearance-none"/>
                  <input type="number" value={cfg.minSize} onChange={e => setCfg(c => ({...c, minSize: +e.target.value}))} className="w-14 bg-[var(--input-bg)] border border-[var(--border-darker)] text-[var(--text-primary)] rounded-lg p-1 text-[11px] text-center shrink-0"/>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">间距</span>
                  <input type="range" min="0" max="10" step="0.5" value={cfg.gap} onChange={e => setCfg(c => ({...c, gap: +e.target.value}))} className="flex-1 h-1 bg-[var(--track-bg)] rounded-full appearance-none"/>
                  <input type="number" value={cfg.gap} onChange={e => setCfg(c => ({...c, gap: +e.target.value}))} className="w-14 bg-[var(--input-bg)] border border-[var(--border-darker)] text-[var(--text-primary)] rounded-lg p-1 text-[11px] text-center shrink-0"/>
                </div>
              </div>
            </CollapsibleSection>
          </motion.div>

          {/* SVG Group */}
          <motion.div variants={itemVariants}>
          <CollapsibleSection title="6. 矢量图形 (SVG)" defaultOpen={false}>
            <div className="flex justify-between items-center mb-3">
              <label className="flex items-center gap-2 cursor-pointer text-[10px] text-[var(--text-secondary)]">
                <input type="checkbox" className="hidden peer" checked={cfg.svgEnabled} onChange={e => setCfg(c => ({...c, svgEnabled: e.target.checked}))} />
                <div className="w-[34px] h-[18px] bg-[var(--track-bg)] rounded-full relative transition peer-checked:bg-[var(--accent)] after:content-[''] after:absolute after:w-3.5 after:h-3.5 after:bg-white after:rounded-full after:top-0.5 after:left-0.5 after:transition peer-checked:after:left-[18px] after:shadow" />
                开启
              </label>
            </div>
            
            <div className="space-y-3">
              <div className="flex gap-2">
                <label className="flex-1 flex items-center justify-center gap-2 py-2 rounded-lg border border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--btn-hover)] transition cursor-pointer text-[11px] font-semibold">
                  <Download size={14} className="rotate-180" /> + 添加 SVG
                  <input type="file" className="hidden" accept=".svg" multiple onChange={handleSVGUpload} />
                </label>
                {state.customShapes.length > 0 && (
                  <button 
                    onClick={() => setState(s => ({ ...s, customShapes: [] }))}
                    className="flex-[0.4] flex items-center justify-center gap-1.5 py-2 rounded-lg border border-red-200 text-red-500 hover:bg-red-50 transition text-[11px]"
                  >
                    <Trash2 size={12} /> 清空
                  </button>
                )}
              </div>

              {state.customShapes.length > 0 && (
                <>
                  <div className="flex flex-col gap-2">
                    {state.customShapes.map(shape => (
                      <div key={shape.id} className="bg-[var(--btn-bg)] p-2 rounded-lg text-[10px] flex flex-col gap-2 border border-[var(--border-darker)] transition-all">
                        <div className="flex items-center justify-between">
                          <span className="truncate max-w-[100px] font-medium text-[var(--text-primary)]">{shape.name}</span>
                          <button onClick={() => removeSVG(shape.id)} className="text-red-500 hover:text-red-700 font-bold text-sm leading-none">&times;</button>
                        </div>
                        {cfg.shapeMapping === 'lightness' && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[var(--text-secondary)]">明度匹配:</span>
                            <input type="range" min="0" max="100" value={shape.targetLightness} onChange={e => {
                              const val = +e.target.value;
                              setState(s => ({...s, customShapes: s.customShapes.map(sh => sh.id === shape.id ? {...sh, targetLightness: val} : sh)}));
                            }} className="flex-1 h-1 bg-[var(--track-bg)] rounded-full appearance-none"/>
                          </div>
                        )}
                        {cfg.shapeMapping === 'color' && (
                          <div className="flex items-center justify-between gap-2 mt-1 border-t border-[var(--border-light)] pt-1">
                            <span className="text-[var(--text-secondary)]">Hex:</span>
                            <div className="flex items-center gap-1 flex-1">
                              <input type="color" value={shape.targetColor} onChange={e => {
                                const val = e.target.value;
                                setState(s => ({...s, customShapes: s.customShapes.map(sh => sh.id === shape.id ? {...sh, targetColor: val} : sh)}));
                              }} className="w-5 h-5 p-0 border-none rounded cursor-pointer shrink-0" />
                              <input type="text" value={shape.targetColor} onChange={e => {
                                const val = e.target.value;
                                if (/^#[0-9A-Fa-f]{0,6}$/.test(val)) {
                                  setState(s => ({...s, customShapes: s.customShapes.map(sh => sh.id === shape.id ? {...sh, targetColor: val} : sh)}));
                                }
                              }} className="flex-1 w-full bg-[var(--track-bg)] text-[9px] p-1 rounded border border-[var(--border-darker)] text-[var(--text-primary)] font-mono"/>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-2.5 mt-2">
                     <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">分配方式</span>
                     <select 
                        value={cfg.shapeMapping}
                        onChange={e => setCfg(c => ({...c, shapeMapping: e.target.value as any}))}
                        className="flex-1 p-1 bg-[var(--input-bg)] text-[var(--text-primary)] border border-[var(--border-darker)] rounded-md text-[10px] cursor-pointer"
                     >
                       <option value="random">随机分配 (Random)</option>
                       <option value="lightness">依原光明度分配 (By Lightness)</option>
                       <option value="color">依原图颜色分配 (By Color)</option>
                     </select>
                  </div>

                  <div className="flex items-center gap-2.5 mt-2">
                     <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">色彩模式</span>
                     <select 
                        value={cfg.svgColorMode}
                        onChange={e => setCfg(c => ({...c, svgColorMode: e.target.value as 'inherit' | 'original'}))}
                        className="flex-1 p-1 bg-[var(--input-bg)] text-[var(--text-primary)] border border-[var(--border-darker)] rounded-md text-[10px] cursor-pointer"
                     >
                       <option value="inherit">继承原图色彩 (Inherit Image Color)</option>
                       <option value="original">保留图形色彩 (Keep Original Color)</option>
                     </select>
                  </div>

                  {cfg.shapeMapping === 'random' && (
                    <div className="flex items-center gap-2.5">
                      <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">随机种子</span>
                      <input type="range" min="1" max="1000" value={cfg.svgSeed} onChange={e => setCfg(c => ({...c, svgSeed: +e.target.value}))} className="flex-1 h-1 bg-[var(--track-bg)] rounded-full appearance-none"/>
                      <input type="number" value={cfg.svgSeed} onChange={e => setCfg(c => ({...c, svgSeed: +e.target.value}))} className="w-14 bg-[var(--input-bg)] border border-[var(--border-darker)] text-[var(--text-primary)] rounded-lg p-1 text-[11px] text-center shrink-0"/>
                    </div>
                  )}
                </>
              )}
            </div>
          </CollapsibleSection>
        </motion.div>

        {/* Imaging Params */}
        <motion.div variants={itemVariants}>
          <CollapsibleSection title="6. 图像处理 (Image Processing)" defaultOpen={false}>
            <div className="space-y-3">
              <div className="flex items-center gap-2.5 mb-2">
                 <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">颜色模式</span>
                 <select 
                    value={cfg.colorMode}
                    onChange={e => setCfg(c => ({...c, colorMode: e.target.value as any}))}
                    className="flex-1 p-1.5 bg-[var(--input-bg)] text-[var(--text-primary)] border border-[var(--border-darker)] rounded-md text-[11px] cursor-pointer"
                 >
                   <option value="color">彩色 (Color)</option>
                   <option value="grayscale">灰度 (Grayscale)</option>
                   <option value="binary">黑白 (Binary)</option>
                 </select>
              </div>

              <div className="flex items-center gap-2.5 mb-2">
                 <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">透明控制</span>
                 <select 
                    value={cfg.alphaMode}
                    onChange={e => setCfg(c => ({...c, alphaMode: e.target.value as any}))}
                    className="flex-1 p-1.5 bg-[var(--input-bg)] text-[var(--text-primary)] border border-[var(--border-darker)] rounded-md text-[11px] cursor-pointer"
                 >
                   <option value="none">无 (None)</option>
                   <option value="lightness">明度控制不透明度 (White is Solid)</option>
                   <option value="inverted-lightness">反转明度 (Black is Solid)</option>
                 </select>
              </div>

              <div className="flex items-center gap-2.5">
                <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">对比度</span>
                <input type="range" min="-100" max="100" value={cfg.contrast} onChange={e => setCfg(c => ({...c, contrast: +e.target.value}))} className="flex-1 h-1 bg-[var(--track-bg)] rounded-full appearance-none"/>
                <input type="number" min="-100" max="100" value={cfg.contrast} onChange={e => setCfg(c => ({...c, contrast: +e.target.value}))} className="w-14 bg-[var(--input-bg)] border border-[var(--border-darker)] text-[var(--text-primary)] rounded-lg p-1 text-[11px] text-center shrink-0"/>
              </div>

              <div className="flex items-center gap-2.5">
                <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">形状比例</span>
                <input type="range" min="0.2" max="3" step="0.1" value={cfg.ratio} onChange={e => setCfg(c => ({...c, ratio: +e.target.value}))} className="flex-1 h-1 bg-[var(--track-bg)] rounded-full appearance-none"/>
                <input type="number" value={cfg.ratio} onChange={e => setCfg(c => ({...c, ratio: +e.target.value}))} className="w-14 bg-[var(--input-bg)] border border-[var(--border-darker)] text-[var(--text-primary)] rounded-lg p-1 text-[11px] text-center shrink-0"/>
              </div>
              
              {!cfg.svgEnabled || state.customShapes.length === 0 ? (
                <div className="flex items-center gap-2.5">
                  <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">圆角%</span>
                  <input type="range" min="0" max="100" value={cfg.rad} onChange={e => setCfg(c => ({...c, rad: +e.target.value}))} className="flex-1 h-1 bg-[var(--track-bg)] rounded-full appearance-none"/>
                  <input type="number" value={cfg.rad} onChange={e => setCfg(c => ({...c, rad: +e.target.value}))} className="w-14 bg-[var(--input-bg)] border border-[var(--border-darker)] text-[var(--text-primary)] rounded-lg p-1 text-[11px] text-center shrink-0"/>
                </div>
              ) : null}
            </div>
          </CollapsibleSection>
        </motion.div>

        {/* Export Group */}
        <motion.div variants={itemVariants}>
          <CollapsibleSection title="7. 导出与保存 (Export)" defaultOpen={false}>
            <select 
              value={state.exportFmt}
              onChange={(e) => setState(s => ({ ...s, exportFmt: e.target.value as 'png' | 'svg' | 'pdf' }))}
              className="w-full p-2 bg-[var(--input-bg)] text-[var(--text-primary)] border border-[var(--border-darker)] rounded-lg font-medium text-xs text-center cursor-pointer appearance-none outline-none mb-3 transition"
            >
              <option value="png">导出为 PNG (支持透明)</option>
              <option value="svg">导出为 SVG (支持透明)</option>
              <option value="pdf">导出为 PDF (矢量格式)</option>
            </select>
            <div className="flex items-center gap-2.5 mb-3">
              <span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">倍率</span>
              <input type="range" min="1" max="10" step="0.5" value={cfg.expScale} onChange={e => setCfg(c => ({...c, expScale: +e.target.value}))} className="flex-1 h-1 bg-[var(--track-bg)] rounded-full appearance-none"/>
              <input type="number" value={cfg.expScale} onChange={e => setCfg(c => ({...c, expScale: +e.target.value}))} className="w-14 bg-[var(--input-bg)] border border-[var(--border-darker)] text-[var(--text-primary)] rounded-lg p-1 text-[11px] text-center shrink-0"/>
            </div>
            <div className="text-[10px] text-[var(--text-secondary)] text-center mb-3 transition-colors">
              输出尺寸: <span className="text-[var(--text-primary)] font-bold">{outSizeText}</span>
            </div>
            <button 
              onClick={doExport}
              className="w-full py-3 bg-[var(--accent)] text-white rounded-xl shadow-lg hover:brightness-110 active:scale-[0.98] transition font-bold flex items-center justify-center gap-2"
            >
              <Download size={18} /> 确认导出
            </button>
          </CollapsibleSection>
        </motion.div>
        </motion.div>
      </aside>
    </div>
    </>
  );
}
