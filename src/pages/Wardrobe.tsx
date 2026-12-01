import { isCloudSyncEnabled, syncScope } from "@/lib/syncPreference";
import { useState, useRef, useEffect, useLayoutEffect, useCallback } from "react";
import { bboxTrim, normalizeTransparentCanvas, processClothingImage } from "@/lib/processClothing";
import { ArrowLeft, Plus, Trash2, Eye, EyeOff, Loader2, ImagePlus, X, Settings2, Lightbulb, BadgeAlert, Sparkles, CheckCircle2 } from "lucide-react";
import { loadWardrobe, saveWardrobe, ClothingItem, CATEGORY_TAGS, getAllCategories, loadCustomCategories, saveCustomCategories, DEFAULT_WARDROBE_CATEGORIES, generateItemId, getAllMaterials, loadCustomMaterials, saveCustomMaterials, getAllScenes, loadCustomScenes, saveCustomScenes, getDeletedDefaultCategories, ALL_COLORS, COLOR_TAGS, loadProfile } from "@/lib/store";
import { syncInsert, syncDelete, syncUpdate, syncLoad } from "@/lib/sync";
import { removeCachedImagesByPrefix, cacheUploadPreview } from "@/lib/imageCache";
import { uploadToStorage } from "@/lib/storage";
import { preprocessImage, perspectiveTransform } from "@/lib/imagePreprocess";
import { useApp } from "@/contexts/AppContext";
import ItemDetailModal from "@/components/ItemDetailModal";
import ItemEditModal from "@/components/ItemEditModal";
import ImageLightbox from "@/components/ImageLightbox";
import CropModal from "@/components/CropModal";
import PerspectiveModal from "@/components/PerspectiveModal";
import StraightenModal from "@/components/StraightenModal";
import RangeCropModal from "@/components/RangeCropModal";
import EraseCleanupModal from "@/components/EraseCleanupModal";
import YearMonthPicker from "@/components/YearMonthPicker";
import { toast } from "@/hooks/use-toast";
import { safeSetItem } from "@/lib/storageGuard";
import CachedImage from "@/components/CachedImage";
import { autoTagImage } from "@/lib/autoTag";

const getErrorMessage = (error: unknown, fallback: string) => {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return fallback;
};

const WalletIcon = () => (
  <svg width="34" height="34" viewBox="0 0 40 40" fill="none" className="shrink-0">
    <rect x="3" y="10" width="30" height="20" rx="5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M3 16.5 C3 16.5 10 14.5 17 15.5 C24 16.5 33 16.5 33 16.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    <circle cx="27" cy="20.5" r="2.5" stroke="currentColor" strokeWidth="1.4" />
    <circle cx="27" cy="20.5" r="1" fill="currentColor" opacity="0.5" />
  </svg>
);

export default function Wardrobe() {
  const { settings, togglePriceVisible } = useApp();
  const [items, setItems] = useState<ClothingItem[]>(loadWardrobe());
  const [activeCategory, setActiveCategory] = useState("全部");
  const [showAdd, setShowAdd] = useState(false);
  const [selectedItem, setSelectedItem] = useState<ClothingItem | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [editItem, setEditItem] = useState<ClothingItem | null>(null);
  const [categories, setCategories] = useState<string[]>(getAllCategories());
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const addFormRef = useRef<HTMLDivElement>(null);
  const classificationEditedRef = useRef(false);
  const uploadShellRef = useRef<HTMLDivElement>(null);
  const processingRunRef = useRef(false);
  const processImageRef = useRef<(() => Promise<void>) | null>(null);
  const previousClassifyIndexRef = useRef(-1);
  const addBtnRef = useRef<HTMLButtonElement>(null);

  const [newCategory, setNewCategory] = useState("");
  const [newTags, setNewTags] = useState<string[]>([]);
  const [newPrice, setNewPrice] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [newImage, setNewImage] = useState("");
  const [newSize, setNewSize] = useState<string[]>([]);
  const [newMaterial, setNewMaterial] = useState<string[]>([]);
  const [newSeason, setNewSeason] = useState("");
  const [newColor, setNewColor] = useState("");
  const [newScene, setNewScene] = useState<string[]>([]);
  const [newPurchaseDate, setNewPurchaseDate] = useState("");
  const [autoTagging, setAutoTagging] = useState(false);
  const [autoTagApplied, setAutoTagApplied] = useState(false);
  // 自定义选项输入
  const [customCatInput, setCustomCatInput] = useState("");
  const [customMatInput, setCustomMatInput] = useState("");
  const [customSceneInput, setCustomSceneInput] = useState("");
  const [showCatInput, setShowCatInput] = useState(false);
  const [showMatInput, setShowMatInput] = useState(false);
  const [showSceneInput, setShowSceneInput] = useState(false);
  const [uploadedPreviews, setUploadedPreviews] = useState<string[]>([]);
  const [originalPreviews, setOriginalPreviews] = useState<string[]>([]);
  const [preparedPreviews, setPreparedPreviews] = useState<string[]>([]);
  const [perspectiveIndex, setPerspectiveIndex] = useState<number | null>(null);
  const [cropSelectionIndex, setCropSelectionIndex] = useState<number | null>(null);
  const [straightenIndex, setStraightenIndex] = useState<number | null>(null);
  const [eraseCleanupIndex, setEraseCleanupIndex] = useState<number | null>(null);
  // Newly uploaded photos must pass through direction/straighten and
  // four-point perspective review before background removal.
  const [correctionQueue, setCorrectionQueue] = useState<number[]>([]);
  const [autoProcessAfterCorrection, setAutoProcessAfterCorrection] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isUploading, setIsUploading] = useState(false); // 防重复点击
  const [processingIndex, setProcessingIndex] = useState(-1);
  const [processingResults, setProcessingResults] = useState<Array<{ url: string; transparentUrl?: string; rawTransparentUrl?: string; restoreSourceUrl?: string }>>([]);
  const [reprocessIndex, setReprocessIndex] = useState<number | null>(null);
  const [newRendered3dUrl, setNewRendered3dUrl] = useState("");
  const [cropImageUrl, setCropImageUrl] = useState("");
  const [cropRect, setCropRect] = useState({ x: 50, y: 50, w: 600, h: 600 });
  const [cropping, setCropping] = useState(false);
  const [cropDrag, setCropDrag] = useState<"move" | "resize" | null>(null);
  const [cropQueueIndex, setCropQueueIndex] = useState(0);
  const [croppedFinalUrls, setCroppedFinalUrls] = useState<Array<{ url: string; transparentUrl?: string }>>([]);
  // ── 批量分类模式 ──
  const [batchClassifyMode, setBatchClassifyMode] = useState(false);
  const [batchValidationError, setBatchValidationError] = useState("");
  const currentBatchTransparentRef = useRef<string | undefined>(undefined);
  const batchAccumulatorRef = useRef<ClothingItem[]>([]);
  // ── 模型下载进度 ──
  const [modelDownloading, setModelDownloading] = useState(false);
  const [modelProgress, setModelProgress] = useState({ pct: 0, stage: "" });
  const [modelError, setModelError] = useState(false);
  // ── 上传限制 ──
  const MAX_UPLOAD = 15;
  const SUGGEST_UPLOAD = 10;
  const [overLimitToast, setOverLimitToast] = useState<string | null>(null);
  const [pendingFiles, setPendingFiles] = useState<File[] | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);
  const [showSuggestDialog, setShowSuggestDialog] = useState(false);
  const [showPhotoGuide, setShowPhotoGuide] = useState(false);
  const cropStartRef = useRef({ x: 0, y: 0, rect: { x: 50, y: 50, w: 600, h: 600 } });
  const cropCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const uploadEditorActive = cropping
    || cropSelectionIndex !== null
    || eraseCleanupIndex !== null
    || straightenIndex !== null
    || perspectiveIndex !== null;
  const uploadWorkflowActive = uploadEditorActive || isProcessing || modelError || batchClassifyMode || autoProcessAfterCorrection;
  const uploadStepKey = cropping
    ? "crop"
    : cropSelectionIndex !== null
      ? `range-${cropSelectionIndex}`
      : eraseCleanupIndex !== null
        ? `erase-${eraseCleanupIndex}`
        : straightenIndex !== null
          ? `straighten-${straightenIndex}`
          : perspectiveIndex !== null
            ? `perspective-${perspectiveIndex}`
            : isProcessing
              ? "processing"
              : modelError
                ? "model-error"
                : batchClassifyMode
                  ? `classify-${cropQueueIndex}`
                  : autoProcessAfterCorrection
                    ? "preparing"
                    : "idle";

  // 登录后从云端加载衣橱
  // syncLoad: 未登录/出错→null，登录但云端空→[]，均不覆盖本地；
  // 仅登录且有云端数据时覆盖本地 + 持久化
  useEffect(() => {
    let cancelled = false;
    syncLoad().then((cloudItems) => {
      if (cancelled || !cloudItems) return;
      setItems(cloudItems);
      saveWardrobe(cloudItems);
    });
    return () => { cancelled = true; };
  }, []);


  useEffect(() => {
    if (!showAdd || cropping || batchClassifyMode || cropSelectionIndex !== null || straightenIndex !== null || perspectiveIndex !== null || eraseCleanupIndex !== null) return;
    const handler = (e: MouseEvent) => {
      if (addFormRef.current && !addFormRef.current.contains(e.target as Node)
          && addBtnRef.current && !addBtnRef.current.contains(e.target as Node)) {
        setShowAdd(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showAdd, cropping, batchClassifyMode, cropSelectionIndex, straightenIndex, perspectiveIndex, eraseCleanupIndex]);

  useLayoutEffect(() => {
    if (!batchClassifyMode) return;
    if (cropQueueIndex === previousClassifyIndexRef.current) return;
    if (addFormRef.current) addFormRef.current.scrollTop = 0;
    previousClassifyIndexRef.current = cropQueueIndex;
  }, [batchClassifyMode, cropQueueIndex]);

  // 上传流程始终由 Wardrobe 根节点这一处滚动；步骤切换只替换内部内容。
  // 这样不会在图片处理结束时卸载一个滚动层、再挂载另一个滚动层。
  useLayoutEffect(() => {
    if (!uploadWorkflowActive || !uploadShellRef.current) return;
    uploadShellRef.current.scrollTop = 0;
  }, [uploadWorkflowActive, uploadStepKey]);

  // AI 自动识别：进入分类编辑时，用「四角透视后的透明图」预填标签。
  // 失败（Edge Function 未部署 / 超时 / 额度用尽）则静默回退到手动选择，不打断流程。
  useEffect(() => {
    if (!batchClassifyMode) return;
    setAutoTagApplied(false);
    const img = currentBatchTransparentRef.current;
    if (!img || !isCloudSyncEnabled()) return;
    let cancelled = false;
    classificationEditedRef.current = false;
    setAutoTagging(true);
    // 先清空上一次残留，避免旧标签混入
    setNewCategory("");
    setNewColor("");
    setNewTags([]);
    setNewMaterial([]);
    setNewSeason("");
    autoTagImage(img)
      .then((tags) => {
        if (cancelled || classificationEditedRef.current) return;
        setAutoTagApplied(true);
        if (tags.category) setNewCategory(tags.category);
        if (tags.color) setNewColor(tags.color);
        const merged = Array.from(new Set([...tags.tags, ...tags.style])).slice(0, 12);
        setNewTags(merged);
        if (tags.material.length) setNewMaterial(tags.material);
        if (tags.season.length) setNewSeason(tags.season[0]);
      })
      .catch((error: unknown) => {
        console.warn("[Wardrobe] AI 自动识别失败，已回退到手动选择", error);
      })
      .finally(() => {
        if (!cancelled) setAutoTagging(false);
      });
    return () => {
      cancelled = true;
    };
  }, [batchClassifyMode, cropQueueIndex]);

  const handleAddCategory = () => {
    const name = newCategoryName.trim();
    if (!name || categories.includes(name)) return;
    const customs = loadCustomCategories();
    saveCustomCategories([...customs, name]);
    setCategories(getAllCategories());
    setNewCategoryName("");
  };

  // ── 粘贴图片 ──
  const handlePasteImage = useCallback(async () => {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const types = item.types;
        for (const t of types) {
          if (t.startsWith("image/")) {
            const blob = await item.getType(t);
            const reader = new FileReader();
            const dataUrl = await new Promise<string>((resolve) => {
              reader.onload = () => resolve(reader.result as string);
              reader.readAsDataURL(blob);
            });
            setUploadedPreviews(prev => [...prev, dataUrl]);
            setShowAdd(true);
            return;
          }
        }
      }
      toast({ title: "剪贴板未识别到可用图片，请复制衣物图片后重试" });
    } catch (error: unknown) {
      console.warn("[Wardrobe] 读取剪贴板图片失败", error);
      toast({ title: "剪贴板未识别到可用图片，请复制衣物图片后重试" });
    }
  }, []);

  // ── Ctrl+V / ⌘V 粘贴快捷键 ──
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "v") {
        const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
        if (tag === "input" || tag === "textarea") return;
        e.preventDefault();
        handlePasteImage();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [handlePasteImage]);

  const handleDeleteCategory = (cat: string) => {
    if (cat === "全部") return;
    const customs = loadCustomCategories();
    const defaults = [...DEFAULT_WARDROBE_CATEGORIES] as string[];
    if (defaults.includes(cat)) {
      const deletedDefaults = [...getDeletedDefaultCategories()];
      if (!deletedDefaults.includes(cat)) {
        deletedDefaults.push(cat);
        safeSetItem(`sk_deleted_default_categories_${loadProfile().id}`, JSON.stringify(deletedDefaults));
      }
    } else {
      saveCustomCategories(customs.filter(c => c !== cat));
    }
    setCategories(getAllCategories());
    if (activeCategory === cat) setActiveCategory("全部");
  };

  const filtered = activeCategory === "全部" ? items : items.filter(i => i.category === activeCategory);
  const totalSpent = items.reduce((sum, i) => sum + (i.price || 0), 0);

  const toggleTag = (tag: string) => {
    setNewTags(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]);
  };

  const toggleSize = (s: string) => setNewSize(prev => prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s]);
  const toggleMaterial = (m: string) => setNewMaterial(prev => prev.includes(m) ? prev.filter(x => x !== m) : [...prev, m]);
  const toggleSeason = (s: string) => setNewSeason(prev => prev === s ? "" : s);
  const toggleScene = (s: string) => setNewScene(prev => prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s]);

  const readFiles = (files: File[]) => {
    const startIndex = uploadedPreviews.length;
    const readers = files.map(
      (file) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (ev) => resolve(ev.target?.result as string);
          reader.onerror = () => reject(new Error("图片读取失败，请重新选择"));
          reader.readAsDataURL(file);
        })
    );
    Promise.all(readers)
      // Normalize phone EXIF orientation before the user sees correction tools.
      // This also caps large camera photos before local perspective processing.
      .then((results) => Promise.all(results.map((result) => preprocessImage(result))))
      .then((results) => {
        const indexes = results.map((_, index) => startIndex + index);
        setUploadedPreviews((prev) => [...prev, ...results]);
        setOriginalPreviews((prev) => [...prev, ...results]);
        setCorrectionQueue((prev) => [...prev, ...indexes]);
        // Open the correction flow immediately so it cannot be missed behind
        // the tiny preview controls.
        if (cropSelectionIndex === null && indexes.length > 0) {
          setCropSelectionIndex(indexes[0]);
        }
      })
      .catch((error) => {
        console.error("[Wardrobe] upload preview normalization failed", error);
        toast({ title: "图片读取失败", description: "请重新选择图片", variant: "destructive" });
      });
  };

  const handleMultiImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const fileArray = Array.from(files);
    const totalAfter = uploadedPreviews.length + fileArray.length;

    // 上限：15 张
    if (totalAfter > MAX_UPLOAD) {
      setOverLimitToast(`最多支持一次上传 ${MAX_UPLOAD} 张图片，请重新选择。`);
      setTimeout(() => setOverLimitToast(null), 3000);
      // 清空 input 以便用户重新选择同一批文件
      e.target.value = "";
      return;
    }

    // 建议：10-15 张
    if (fileArray.length > SUGGEST_UPLOAD || totalAfter > SUGGEST_UPLOAD) {
      setPendingFiles(fileArray);
      setShowSuggestDialog(true);
      e.target.value = "";
      return;
    }

    // < 10 张直接读
    readFiles(fileArray);
    e.target.value = "";
  };

  const confirmSuggestUpload = () => {
    if (pendingFiles) readFiles(pendingFiles);
    setPendingFiles(null);
    setShowSuggestDialog(false);
  };

  const cancelSuggestUpload = () => {
    setPendingFiles(null);
    setShowSuggestDialog(false);
  };

  const removePreview = (index: number) => {
    setUploadedPreviews((prev) => {
      const next = [...prev];
      next.splice(index, 1);
      return next;
    });
    setCorrectionQueue((prev) => prev.filter((value) => value !== index).map((value) => value > index ? value - 1 : value));
    setOriginalPreviews((prev) => prev.filter((_, valueIndex) => valueIndex !== index));
    setPreparedPreviews((prev) => prev.filter((_, valueIndex) => valueIndex !== index));
  };

  const continueCropSelectionFlow = (completedIndex: number) => {
    const remaining = correctionQueue.filter((index) => index !== completedIndex);
    setCorrectionQueue(remaining);
    setCropSelectionIndex(null);
    setReprocessIndex(completedIndex);
    toast({ title: "衣物范围已确认", description: "正在自动开始智能抠图", duration: 1000 });
    setAutoProcessAfterCorrection(true);
  };

  /**
   * 批量处理：AI 抠图 → 逐张裁剪队列
   */
  const processImage = async () => {
    if (uploadedPreviews.length === 0) {
      toast({ title: "请先上传衣物照片", duration: 1000 });
      return;
    }

    if (reprocessIndex === null && (correctionQueue.length > 0 || cropSelectionIndex !== null)) {
      const nextIndex = correctionQueue[0] ?? cropSelectionIndex;
      if (nextIndex !== null && nextIndex !== undefined) setCropSelectionIndex(nextIndex);
      toast({ title: "请先选择衣物范围", description: "确认有效衣物区域后再开始抠图", duration: 1000 });
      return;
    }

    // 双击、effect 重跑或热更新都不能开启第二条并发处理链。
    if (processingRunRef.current) return;
    processingRunRef.current = true;

    setModelError(false);
    const total = uploadedPreviews.length;
    setPreparedPreviews([...uploadedPreviews]);
    const modelDownloaded = localStorage.getItem("ai_model_downloaded_v170_quint8") === "true";

    if (!modelDownloaded) {
      setModelDownloading(true);
      setModelError(false);
      setModelProgress({ pct: 0, stage: "准备下载抠图引擎..." });
    }

    setIsProcessing(true);
    setProcessingIndex(0);
    setModelProgress({ pct: 0, stage: "正在缩放和读取图片..." });
    const results: Array<{ url: string; transparentUrl?: string; rawTransparentUrl?: string; restoreSourceUrl?: string }> = reprocessIndex === null
      ? Array.from({ length: total }, () => ({ url: "", transparentUrl: undefined }))
      : [...processingResults];
    while (results.length < total) results.push({ url: "", transparentUrl: undefined });
    const indexesToProcess = reprocessIndex === null
      ? Array.from({ length: total }, (_, index) => index)
      : [reprocessIndex];

    try {
      for (const i of indexesToProcess) {
        setProcessingIndex(i);
        try {
          const r = await processClothingImage(uploadedPreviews[i], {
            onProgress: (stage) => {
              console.log(`[Wardrobe] ${stage} ${i + 1}/${total}`);
              const stageLabel: Record<string, string> = {
                "缩放": "正在缩放和读取图片...",
                "AI抠图": "正在加载本地 AI 抠图引擎...",
                "去白底": "AI 抠图未完成，正在尝试备用去底...",
                "裁剪": "正在裁掉透明留白...",
                "标准化": "正在整理衣物尺寸和位置...",
                "白底": "正在生成衣橱展示图...",
                "智能优化": "检测到复杂背景，正在自动比较更干净的结果...",
              };
              setModelProgress((prev) => ({ ...prev, stage: stageLabel[stage] || stage }));
            },
            onModelProgress: (key, loaded, totalBytes) => {
              const pct = totalBytes > 0 ? Math.round((loaded / totalBytes) * 100) : 0;
              const stage = key.startsWith("fetch:")
                ? "正在下载抠图模型..."
                : key === "compute:decode"
                  ? "正在读取图片..."
                  : key === "compute:inference"
                    ? "模型下载完成，正在进行 AI 抠图计算..."
                    : key === "compute:mask"
                      ? "正在生成透明背景..."
                      : key === "compute:encode"
                        ? "正在输出抠图结果..."
                        : "正在初始化抠图引擎...";
              setModelProgress({ pct, stage });
              if (key.startsWith("compute:") && !modelDownloaded) {
                setModelDownloading(false);
              }
            },
          });
          if (!modelDownloaded) {
            safeSetItem("ai_model_downloaded_v170_quint8", "true");
          }
          results[i] = {
            url: r.whiteBgUrl,
            transparentUrl: r.transparentUrl,
            rawTransparentUrl: r.rawTransparentUrl,
            restoreSourceUrl: r.sourceUrl,
          };
        } catch (error: unknown) {
          console.error(`处理失败 [${i + 1}/${total}]:`, error);
          toast({
            title: `第 ${i + 1} 张抠图失败`,
            description: getErrorMessage(error, "请重试"),
            variant: "destructive",
          });
          if (reprocessIndex === null) results[i] = { url: "", transparentUrl: undefined };
        }
      }
    } catch (outerErr) {
      console.error("[Wardrobe] 模型加载失败", outerErr);
      setModelDownloading(false);
      setModelError(true);
      setIsProcessing(false);
      setProcessingIndex(-1);
      processingRunRef.current = false;
      toast({ title: "模型加载失败", description: "请检查网络后重试", variant: "destructive" });
      return;
    }

    setModelDownloading(false);
    setProcessingIndex(-1);
    setIsProcessing(false);

    const firstGoodIndex = results.findIndex((result) => result.url !== "");
    if (firstGoodIndex === -1) {
      // 所有图片都失败时保留上传队列，显示可重试状态；
      // 不进入后续全屏编辑步骤，也不留下 isProcessing 遮罩。
      setModelError(true);
      processingRunRef.current = false;
      toast({ title: "抠图未完成", description: "原图已保留，没有将整张照片加入衣橱，请重试", variant: "destructive" });
      return;
    }

    const nextWorkflowIndex = reprocessIndex ?? firstGoodIndex;
    setReprocessIndex(null);
    setProcessingResults(results);
    setCroppedFinalUrls([]);
    setCropQueueIndex(nextWorkflowIndex);
    setUploadedPreviews([]);
    setEraseCleanupIndex(nextWorkflowIndex);
    processingRunRef.current = false;
  };

  // 保持自动续跑调用到最新处理函数，避免把整个异步流水线变成 Hook 依赖。
  processImageRef.current = processImage;

  // Once the last correction modal closes, continue the pipeline without
  // making the user hunt for the background-removal button again.
  useEffect(() => {
    if (!autoProcessAfterCorrection || cropSelectionIndex !== null) return;
    setAutoProcessAfterCorrection(false);
    void processImageRef.current?.();
  }, [autoProcessAfterCorrection, cropSelectionIndex]);

  /**
   * 将透明背景的图片合成到纯白画布上，生成电商展示图
   */
  const compositeOnWhite = (blob: Blob): Promise<string> => {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const canvas = document.createElement("canvas");
        canvas.width = 1024;
        canvas.height = 1024;
        const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

        // 纯白背景
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // 计算等比缩放，居中放置，占用画布 75-80%
        const maxRatio = 0.75;
        const scale = Math.min(
          (canvas.width * maxRatio) / img.width,
          (canvas.height * maxRatio) / img.height
        );
        const dw = img.width * scale;
        const dh = img.height * scale;
        const dx = (canvas.width - dw) / 2;
        const dy = (canvas.height - dh) / 2;

        ctx.drawImage(img, dx, dy, dw, dh);
        resolve(canvas.toDataURL("image/png"));
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("图片合成失败"));
      };
      img.src = url;
    });
  };

  const finishEraseCleanup = (
    index: number,
    results: Array<{ url: string; transparentUrl?: string }>
  ) => {
    setProcessingResults(results);
    setEraseCleanupIndex(null);
    setStraightenIndex(index);
  };

  const backToRangeSelection = (index: number) => {
    const latestInputs = preparedPreviews.length ? [...preparedPreviews] : [...uploadedPreviews];
    if (originalPreviews[index]) latestInputs[index] = originalPreviews[index];
    setAutoProcessAfterCorrection(false);
    setReprocessIndex(index);
    setEraseCleanupIndex(null);
    setStraightenIndex(null);
    setPerspectiveIndex(null);
    setBatchClassifyMode(false);
    setUploadedPreviews(latestInputs);
    setCorrectionQueue((previous) => previous.includes(index) ? previous : [index, ...previous]);
    setCropSelectionIndex(index);
  };

  const finishPostCutoutRotation = (
    index: number,
    results: Array<{ url: string; transparentUrl?: string }>
  ) => {
    setProcessingResults(results);
    setStraightenIndex(null);
    setPerspectiveIndex(index);
  };

  const applyPostCutoutRotation = async (index: number, rotatedUrl: string) => {
    setIsProcessing(true);
    setModelProgress({ pct: 100, stage: "正在生成方向校正后的衣物图片..." });
    try {
      // Rotation produces a new transparent canvas. Trim that canvas before
      // standardizing, otherwise every workflow step shrinks the garment again.
      const trimmedUrl = await bboxTrim(rotatedUrl);
      const transparentUrl = await normalizeTransparentCanvas(trimmedUrl);
      const whiteBgUrl = await compositeOnWhite(await (await fetch(transparentUrl)).blob());
      const nextResults = [...processingResults];
      // Keep the pre-rotation cleanup workspace so going back to step 2 can
      // still restore pixels from the retained source photo.
      nextResults[index] = { ...nextResults[index], url: whiteBgUrl, transparentUrl };
      finishPostCutoutRotation(index, nextResults);
    } catch (error) {
      console.error("[Wardrobe] post-cutout rotation failed", error);
      toast({ title: "方向校正结果生成失败", description: "请重新调整方向", variant: "destructive" });
    } finally {
      setIsProcessing(false);
    }
  };

  const applyEraseCleanup = async (index: number, erasedUrl: string) => {
    setIsProcessing(true);
    setModelProgress({ pct: 100, stage: "正在生成清理后的衣物图片..." });
    try {
      // Manual cleanup happens in the original AI-mask coordinate space.
      // Only after the user finishes do we trim transparent margins and place
      // the garment onto the standard product canvas.
      const trimmedUrl = await bboxTrim(erasedUrl);
      const transparentUrl = await normalizeTransparentCanvas(trimmedUrl);
      const whiteBgUrl = await compositeOnWhite(await (await fetch(transparentUrl)).blob());
      const nextResults = [...processingResults];
      // `erasedUrl` is still in raw AI-mask coordinates. Retain it together
      // with restoreSourceUrl; otherwise returning from step 3 silently loses
      // the true original-pixel restore layer.
      nextResults[index] = {
        ...nextResults[index],
        url: whiteBgUrl,
        transparentUrl,
        rawTransparentUrl: erasedUrl,
      };
      finishEraseCleanup(index, nextResults);
    } catch (error) {
      console.error("[Wardrobe] erase cleanup failed", error);
      toast({ title: "擦除结果生成失败", description: "请重试或选择跳过", variant: "destructive" });
    } finally {
      setIsProcessing(false);
    }
  };

  const finishPostCutoutPerspective = (
    index: number,
    results: Array<{ url: string; transparentUrl?: string }>
  ) => {
    setProcessingResults(results);
    setPerspectiveIndex(null);
    setCropQueueIndex(index);
    setNewImage(results[index].url);
    currentBatchTransparentRef.current = results[index].transparentUrl;
    setBatchValidationError("");
    setBatchClassifyMode(true);
  };

  const applyPostCutoutPerspective = async (index: number, transformedUrl: string) => {
    setIsProcessing(true);
    setModelProgress({ pct: 100, stage: "正在重新整理透视校正后的透明衣物..." });
    try {
      // Perspective output may contain large transparent margins. Re-detect the
      // actual garment bounds so its visual size stays consistent in the grid.
      const trimmedUrl = await bboxTrim(transformedUrl);
      const transparentUrl = await normalizeTransparentCanvas(trimmedUrl);
      const whiteBgUrl = await compositeOnWhite(await (await fetch(transparentUrl)).blob());
      const nextResults = [...processingResults];
      nextResults[index] = { ...nextResults[index], url: whiteBgUrl, transparentUrl };
      finishPostCutoutPerspective(index, nextResults);
    } catch (error) {
      console.error("[Wardrobe] post-cutout perspective failed", error);
      toast({ title: "透视校正结果生成失败", description: "请重新调整四个角点", variant: "destructive" });
    } finally {
      setIsProcessing(false);
    }
  };

  /** OOM 回退：将图片压缩到极小尺寸（300px），给 WASM 最后一次机会 */
  const compressToTiny = (dataUrl: string): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const scale = 300 / Math.max(img.width, img.height);
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.7));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  };

  /**
   * 裁剪拖拽处理
   */
  const getCropEventPos = (e: React.MouseEvent | React.TouchEvent) => {
    const canvas = cropCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    if ("touches" in e) {
      return {
        x: (e.touches[0].clientX - rect.left) * scaleX,
        y: (e.touches[0].clientY - rect.top) * scaleY,
      };
    }
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handleCropStart = (e: React.MouseEvent | React.TouchEvent) => {
    const pos = getCropEventPos(e);
    const { x, y, w, h } = cropRect;
    const edgeMargin = 20;
    if (pos.x > x + w - edgeMargin && pos.y > y + h - edgeMargin) {
      setCropDrag("resize");
    } else {
      setCropDrag("move");
    }
    cropStartRef.current = { x: pos.x, y: pos.y, rect: { ...cropRect } };
    if (e.cancelable) e.preventDefault();
  };

  const handleCropMove = (e: React.MouseEvent | React.TouchEvent) => {
    if (!cropDrag) return;
    const pos = getCropEventPos(e);
    const start = cropStartRef.current;
    const dx = pos.x - start.x;
    const dy = pos.y - start.y;
    const canvas = cropCanvasRef.current!;
    const cw = canvas.width, ch = canvas.height;

    if (cropDrag === "move") {
      setCropRect({
        x: Math.max(0, Math.min(start.rect.x + dx, cw - start.rect.w)),
        y: Math.max(0, Math.min(start.rect.y + dy, ch - start.rect.h)),
        w: start.rect.w,
        h: start.rect.h,
      });
    } else if (cropDrag === "resize") {
      const nw = Math.max(60, Math.min(start.rect.w + dx, cw - start.rect.x));
      const nh = Math.max(60, Math.min(start.rect.h + dy, ch - start.rect.y));
      setCropRect({ ...start.rect, w: nw, h: nh });
    }
    if (e.cancelable) e.preventDefault();
  };

  const handleCropEnd = () => {
    setCropDrag(null);
  };

  /**
   * 应用裁剪：从画布中裁出选定区域，重新合成到纯白背景
   */
  const applyCrop = (): Promise<string> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const srcCanvas = document.createElement("canvas");
        srcCanvas.width = img.width;
        srcCanvas.height = img.height;
        const srcCtx = srcCanvas.getContext("2d", { willReadFrequently: true })!;
        srcCtx.drawImage(img, 0, 0);

        const { x, y, w, h } = cropRect;
        // 从源画布裁出选定区域
        const croppedData = srcCtx.getImageData(x, y, w, h);

        // 智能裁剪：去除裁剪区域内的多余透明边缘
        let top = 0, bottom = h, left = 0, right = w;
        const pixels = croppedData.data;

        // 从上往下找第一个不透明的像素
        for (let row = 0; row < h; row++) {
          let hasContent = false;
          for (let col = 0; col < w; col++) {
            if (pixels[(row * w + col) * 4 + 3] > 30) { hasContent = true; break; }
          }
          if (hasContent) { top = row; break; }
        }
        // 从下往上
        for (let row = h - 1; row >= 0; row--) {
          let hasContent = false;
          for (let col = 0; col < w; col++) {
            if (pixels[(row * w + col) * 4 + 3] > 30) { hasContent = true; break; }
          }
          if (hasContent) { bottom = row; break; }
        }
        // 从左往右
        for (let col = 0; col < w; col++) {
          let hasContent = false;
          for (let row = 0; row < h; row++) {
            if (pixels[(row * w + col) * 4 + 3] > 30) { hasContent = true; break; }
          }
          if (hasContent) { left = col; break; }
        }
        // 从右往左
        for (let col = w - 1; col >= 0; col--) {
          let hasContent = false;
          for (let row = 0; row < h; row++) {
            if (pixels[(row * w + col) * 4 + 3] > 30) { hasContent = true; break; }
          }
          if (hasContent) { right = col; break; }
        }

        const contentW = right - left + 1;
        const contentH = bottom - top + 1;

        // 重新合成到纯白 1024×1024 画布
        const destCanvas = document.createElement("canvas");
        destCanvas.width = 1024;
        destCanvas.height = 1024;
        const destCtx = destCanvas.getContext("2d", { willReadFrequently: true })!;
        destCtx.fillStyle = "#FFFFFF";
        destCtx.fillRect(0, 0, 1024, 1024);

        // 等比缩放 + 居中
        const maxRatio = 0.80;
        const scale = Math.min(
          (destCanvas.width * maxRatio) / contentW,
          (destCanvas.height * maxRatio) / contentH
        );
        const dw = contentW * scale;
        const dh = contentH * scale;
        const dx = (destCanvas.width - dw) / 2;
        const dy = (destCanvas.height - dh) / 2;

        // 从源裁出内容区域
        const tempCanvas = document.createElement("canvas");
        tempCanvas.width = contentW;
        tempCanvas.height = contentH;
        const tempCtx = tempCanvas.getContext("2d", { willReadFrequently: true })!;
        tempCtx.putImageData(srcCtx.getImageData(x + left, y + top, contentW, contentH), 0, 0);

        destCtx.drawImage(tempCanvas, dx, dy, dw, dh);
        resolve(destCanvas.toDataURL("image/png"));
      };
      img.onerror = () => reject(new Error("裁剪失败"));
      img.src = cropImageUrl;
    });
  };

  /** 裁剪确认 → 进入分类编辑步骤 */
  const confirmCrop = async () => {
    setIsProcessing(true);
    try {
      const finalUrl = await applyCrop();
      const queue = processingResults.filter((r) => r.url !== "");
      const currentItem = queue[cropQueueIndex];
      // 保存裁剪结果到表单，进入分类模式
      setNewImage(finalUrl);
      setBatchValidationError("");
      currentBatchTransparentRef.current = currentItem?.transparentUrl;
      setCropping(false);
      setBatchClassifyMode(true);
    } catch (error: unknown) {
      console.error("[Wardrobe] 裁剪失败", error);
      toast({ title: "裁剪失败", description: getErrorMessage(error, "请重试"), variant: "destructive" });
    } finally {
      setIsProcessing(false);
    }
  };

  /** 跳过裁剪 → 直接进入分类编辑 */
  const cancelCrop = () => {
    const queue = processingResults.filter((r) => r.url !== "");
    const currentItem = queue[cropQueueIndex];
    setNewImage(currentItem.url);
    setBatchValidationError("");
    currentBatchTransparentRef.current = currentItem.transparentUrl;
    setCropping(false);
    setBatchClassifyMode(true);
  };

  /** 批量模式：跳过/完成当前张，推进到下一张或结束批量（不负责上传与入库） */
  const advanceToNextOrFinish = () => {
    const nextIdx = correctionQueue[0] ?? -1;
    if (nextIdx !== -1) {
      // 还有下一张：重置当前表单，回到范围选择重走完整链路
      setCropQueueIndex(nextIdx);
      setNewImage("");
      currentBatchTransparentRef.current = undefined;
      setNewCategory(""); setNewTags([]); setNewPrice(""); setNewNotes("");
      setNewSize([]); setNewMaterial([]); setNewSeason(""); setNewColor(""); setNewScene([]); setNewPurchaseDate("");
      setBatchValidationError("");
      setBatchClassifyMode(false);
      setUploadedPreviews(preparedPreviews.length ? [...preparedPreviews] : [...originalPreviews]);
      setCropSelectionIndex(nextIdx);
    } else {
      const allItems = [...batchAccumulatorRef.current];
      setItems(loadWardrobe());
      toast({ title: "✅ 全部添加完成", description: `共 ${allItems.length} 张图片已加入衣橱` });
      batchAccumulatorRef.current = [];
      setBatchClassifyMode(false);
      setProcessingResults([]);
      resetForm();
    }
  };

  /** 批量模式：分类确认 → 下一张或批量保存 */
  const handleBatchClassifyNext = async () => {
    const accountScope = syncScope();
    if (isUploading) return;
    // 当前图已被取消（newImage 为空，例如点了卡片右上角 X）→ 直接跳过这张进入下一张/结束
    if (!newImage) { advanceToNextOrFinish(); return; }
    if (!newCategory) {
      setBatchValidationError("请先选择衣物分类，再确认上传");
      return;
    }
    setBatchValidationError("");
    setIsUploading(true);
    try {
    const itemId = generateItemId();
    let imageUrl = newImage;
    let transparentUrl = currentBatchTransparentRef.current;
    try {
      if (imageUrl && !imageUrl.startsWith("https://")) {
        imageUrl = await uploadToStorage(imageUrl, itemId, "main");
        if (accountScope !== syncScope()) return;
      }
      if (transparentUrl && !transparentUrl.startsWith("https://")) {
        transparentUrl = await uploadToStorage(transparentUrl, itemId, "transparent");
        if (accountScope !== syncScope()) return;
      }
    } catch (error: unknown) {
      console.warn("[Wardrobe] 云端图片上传失败，保留本地图片继续保存", error);
    }

    const item: ClothingItem = {
      id: itemId, category: newCategory, tags: newTags,
      imageUrl, transparentUrl, price: Number(newPrice) || 0,
      notes: newNotes || undefined,
      size: newSize.length > 0 ? newSize.join("、") : undefined,
      material: newMaterial.length > 0 ? newMaterial.join("、") : undefined,
      season: newSeason || undefined,
      color: newColor || undefined,
      colorGroup: newColor ? COLOR_TAGS[newColor] || undefined : undefined,
      scene: newScene.length > 0 ? newScene.join("、") : undefined,
      purchaseDate: newPurchaseDate || undefined,
      tempRange: [10, 28], addedAt: new Date().toISOString(),
    };
    if (accountScope !== syncScope()) return;
    const updated = [...loadWardrobe(), item];
    if (!saveWardrobe(updated)) throw new Error("本机存储空间不足，当前图片尚未保存");
    setItems(updated);
    void syncInsert(item);
    batchAccumulatorRef.current.push(item);
    advanceToNextOrFinish();
    setIsUploading(false);
    } catch (error: unknown) {
      console.error("[BatchClassify] 错误:", error);
      toast({ title: "上传失败，请点击重试", description: getErrorMessage(error, "请稍后重试"), variant: "destructive" });
      setIsUploading(false);
    }
  };

  /**
   * 裁剪队列全部完成后，批量添加到衣橱
   */
  const batchAddAll = async (items: Array<{ url: string; transparentUrl?: string }>) => {
    const accountScope = syncScope();
    if (items.length === 0) return;
    const currentItems = loadWardrobe();

    const toAdd: ClothingItem[] = [];
    for (let i = 0; i < items.length; i++) {
      const { url, transparentUrl: tUrl } = items[i];
      if (!url) continue;
      const itemId = generateItemId();
      let imageUrl = url;
      let transparentUrl = tUrl;

      try {
        if (imageUrl && !imageUrl.startsWith("https://")) {
          imageUrl = await uploadToStorage(imageUrl, itemId, "main");
        if (accountScope !== syncScope()) return;
        }
        if (transparentUrl && !transparentUrl.startsWith("https://")) {
          transparentUrl = await uploadToStorage(transparentUrl, itemId, "transparent");
        if (accountScope !== syncScope()) return;
        }
      } catch (error: unknown) {
        console.warn("[Wardrobe] 批量上传云端失败，保留本地图片继续保存", error);
      }

      toAdd.push({
        id: itemId,
        category: "外套",
        tags: [],
        imageUrl,
        transparentUrl,
        price: 0,
        tempRange: [10, 28] as [number, number],
        addedAt: new Date().toISOString(),
      });
    }

    if (toAdd.length === 0) return;
    const updated = [...currentItems, ...toAdd];
    setItems(updated);
    saveWardrobe(updated);
    toAdd.forEach((item) => void syncInsert(item).catch((error: unknown) => {
      console.warn(`[Wardrobe] 单品 ${item.id} 云端同步失败`, error);
    }));
    setNewImage(items[0]?.url || "");
    resetFormExceptImage();
  };

  const resetUploadWorkflow = () => {
    processingRunRef.current = false;
    setIsProcessing(false);
    setModelDownloading(false);
    setModelError(false);
    setModelProgress({ pct: 0, stage: "" });
    setProcessingIndex(-1);
    setReprocessIndex(null);
    setCorrectionQueue([]);
    setAutoProcessAfterCorrection(false);
    setCropSelectionIndex(null);
    setEraseCleanupIndex(null);
    setStraightenIndex(null);
    setPerspectiveIndex(null);
    setCropping(false);
    setCropImageUrl("");
    setCropDrag(null);
    setBatchClassifyMode(false);
    setBatchValidationError("");
    setAutoTagging(false);
  };

  const resetFormExceptImage = () => {
    resetUploadWorkflow();
    setNewCategory(""); setNewTags([]); setNewPrice(""); setNewNotes(""); setNewSize([]); setNewMaterial([]); setNewSeason(""); setNewScene([]); setNewPurchaseDate(""); setUploadedPreviews([]); setOriginalPreviews([]); setPreparedPreviews([]); setNewRendered3dUrl(""); setProcessingResults([]); setCropQueueIndex(0); setCroppedFinalUrls([]);
  };

  const handleAdd = async () => {
    const accountScope = syncScope();
    if (isUploading) return;
    if (!newCategory) {
      toast({ title: "请先选择衣物品类" });
      return;
    }
    if (!newImage) {
      toast({ title: "请先上传并处理衣物照片" });
      return;
    }
    setIsUploading(true);
    const itemId = generateItemId();
    const transparentSrc = undefined; // single-add mode

    // Upload images to Supabase Storage instead of storing base64
    let imageUrl = newImage;
    let transparentUrl = transparentSrc || undefined;
    try {
      if (newImage && !newImage.startsWith("https://")) {
        toast({ title: "📤 上传图片到云端..." });
        imageUrl = await uploadToStorage(newImage, itemId, "main");
        if (accountScope !== syncScope()) return;
      }
      if (transparentSrc && !transparentSrc?.startsWith("https://")) {
        transparentUrl = await uploadToStorage(transparentSrc, itemId, "transparent");
      }
    } catch (error: unknown) {
      console.error("Storage upload failed, falling back to base64:", getErrorMessage(error, "未知错误"));
      // Fallback to base64 if upload fails
    }

    const item: ClothingItem = {
      id: itemId,
      category: newCategory,
      tags: newTags,
      imageUrl,
      transparentUrl,
      rendered3dUrl: newRendered3dUrl || undefined,
      price: Number(newPrice) || 0,
      notes: newNotes || undefined,
      tempRange: [10, 28],
      addedAt: new Date().toISOString(),
      size: newSize.length > 0 ? newSize.join("、") : undefined,
      material: newMaterial.length > 0 ? newMaterial.join("、") : undefined,
      season: newSeason || undefined,
      color: newColor || undefined,
      colorGroup: newColor ? COLOR_TAGS[newColor] || undefined : undefined,
      scene: newScene.length > 0 ? newScene.join("、") : undefined,
      purchaseDate: newPurchaseDate || undefined,
    };
    if (accountScope !== syncScope()) return;
    const updated = [...loadWardrobe(), item];
    try {
      if (!saveWardrobe(updated)) throw new Error("本机存储空间不足，尚未保存");
      setItems(updated);
      // Sync to Supabase (best-effort, never blocks)
      void syncInsert(item).catch((error: unknown) => {
        console.warn(`[Wardrobe] 单品 ${item.id} 云端同步失败`, error);
      });
      if (!imageUrl.startsWith("local://")) {
        void cacheUploadPreview(itemId, imageUrl).catch((error: unknown) => {
          console.warn(`[Wardrobe] 单品 ${item.id} 图片缓存失败`, error);
        });
      }
      toast({ title: "✅ 已添加到衣橱", duration: 1000 });
      setIsUploading(false);
      resetForm();
    } catch (error: unknown) {
      console.error("Save error:", error);
      toast({
        title: "保存失败",
        description: "存储空间不足，请删除部分衣物后重试",
        variant: "destructive",
      });
      setIsUploading(false);
    }
  };

  const resetForm = () => {
    resetUploadWorkflow();
    setNewCategory(""); setNewTags([]); setNewPrice(""); setNewNotes(""); setNewImage(""); setNewSize([]); setNewMaterial([]); setNewSeason(""); setNewScene([]); setNewPurchaseDate(""); setUploadedPreviews([]); setOriginalPreviews([]); setPreparedPreviews([]); setNewRendered3dUrl(""); setProcessingResults([]); setCropQueueIndex(0); setCroppedFinalUrls([]); setShowAdd(false);
  };

  const handleDelete = (id: string) => { setShowDeleteConfirm(id); };
  const confirmDelete = () => {
    if (!showDeleteConfirm) return;
    const id = showDeleteConfirm;
    const updated = items.filter(i => i.id !== id);
    if (!saveWardrobe(updated)) return;
    setItems(updated);
    void syncDelete(id).catch((error: unknown) => {
      console.warn(`[Wardrobe] 单品 ${id} 云端删除失败`, error);
    });
    void removeCachedImagesByPrefix(id).catch((error: unknown) => {
      console.warn(`[Wardrobe] 单品 ${id} 本地缓存清理失败`, error);
    });
    setShowDeleteConfirm(null);
  };

  const availableTags = CATEGORY_TAGS[newCategory] || [];

  const toggleAddPanel = () => {
    const opening = !showAdd;
    setShowAdd(opening);
    if (opening && localStorage.getItem("wardrobe_photo_guide_seen") !== "true") {
      setShowPhotoGuide(true);
    }
  };

  const finishPhotoGuide = () => {
    safeSetItem("wardrobe_photo_guide_seen", "true");
    setShowPhotoGuide(false);
  };

  return (
    <div
      ref={uploadShellRef}
      data-wardrobe-upload-shell={uploadWorkflowActive ? uploadStepKey : undefined}
      className={`app-page app-bottom-space px-3 pt-2 warm-gradient text-base ${uploadWorkflowActive ? "wardrobe-upload-shell" : ""}`}
    >
      <div className="flex items-center gap-2 mb-3">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <WalletIcon />
          <span className="text-sm font-semibold text-foreground/80">
            {settings.priceVisible ? `我的衣橱值 ¥${totalSpent.toLocaleString()}` : "我的衣橱值 ***"}
          </span>
        </div>
        <button type="button" onClick={() => setShowPhotoGuide(true)} className="rounded-full bg-muted/30 p-2 text-foreground/60 transition-transform active:scale-95" aria-label="查看衣物拍摄技巧">
          <Lightbulb size={16} />
        </button>
        <button onClick={togglePriceVisible} className={`rounded-full p-2 transition-transform active:scale-95 ${settings.priceVisible ? "bg-muted" : "bg-muted/30"}`}>
          {settings.priceVisible ? <Eye size={16} className="text-foreground/60" /> : <EyeOff size={16} className="text-muted-foreground/50" />}
        </button>
        <button ref={addBtnRef} type="button" onClick={toggleAddPanel} aria-label={showAdd ? "收起添加衣物" : "添加衣物"} className={`rounded-full p-2 transition-transform active:scale-95 ${showAdd ? "bg-muted" : "bg-muted/30"}`}>
          <Plus size={16} className="text-foreground/60" />
        </button>
      </div>

      {showPhotoGuide && (
        <div className="fixed inset-0 z-[420] flex items-center justify-center bg-black/55 px-4 py-5 backdrop-blur-sm">
          <section role="dialog" aria-modal="true" aria-labelledby="photo-guide-title" className="relative max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-[28px] bg-[#FFFDF8] shadow-2xl">
            <button type="button" onClick={() => setShowPhotoGuide(false)} className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/5 text-neutral-500" aria-label="关闭拍摄提示">
              <X size={16} />
            </button>

            <div className="relative overflow-hidden rounded-t-[28px] bg-[#ECE9E2] px-5 pb-5 pt-6">
              <div className="absolute -right-3 -top-2 h-24 w-24 rounded-full bg-white/50" />
              <p className="text-xs font-medium tracking-[0.18em] text-neutral-500">AI 识衣小抄</p>
              <h2 id="photo-guide-title" className="mt-2 text-[24px] font-bold leading-tight text-neutral-900">拍得好，抠图少烦恼</h2>
              <p className="mt-2 max-w-[250px] text-xs leading-5 text-neutral-600">上传前花 3 秒看一眼，衣物会更清楚、更规整。</p>
            </div>

            <div className="space-y-3 p-4">
              <div className="rounded-2xl border border-[#E3D29F] bg-[#F4E8C4] p-4 text-[#403A2C] shadow-[0_8px_20px_rgba(116,94,39,0.10)]">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#776126]">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#D9BC62] text-[#302812]" aria-label="重要提示">
                    <BadgeAlert size={14} strokeWidth={2.2} />
                  </span>
                  网购衣物优先这样做
                </div>
                <p className="mt-2 text-lg font-bold leading-7">直接使用电商商品展示图</p>
                <p className="mt-1 text-xs leading-5 text-[#6F654F]">图片清楚、光线明亮、版型规整，通常比自己拍摄的照片处理效果更好。</p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {[
                  ["1 件", "一张图只放一件衣物"],
                  ["摆正", "铺平衣物，正面拍摄"],
                  ["别斜拍", "镜头与衣物尽量平行"],
                  ["光线好", "自然明亮，颜色更准确"],
                  ["有反差", "背景不要和衣物同色"],
                  ["无遮挡", "袖口、裤脚、裙摆要完整"],
                ].map(([title, detail]) => (
                  <div key={title} className="rounded-2xl border border-black/5 bg-white p-3">
                    <p className="text-sm font-bold text-neutral-800">{title}</p>
                    <p className="mt-1 text-[11px] leading-4 text-neutral-500">{detail}</p>
                  </div>
                ))}
              </div>

              <p className="px-1 text-center text-[11px] leading-5 text-neutral-400">记住口诀：一图一件、摆正平拍、明亮无遮挡。</p>
              <button type="button" onClick={finishPhotoGuide} className="h-12 w-full rounded-2xl bg-primary text-sm font-semibold text-primary-foreground shadow-sm">记住啦，开始上传</button>
            </div>
          </section>
        </div>
      )}

      {/* Category tabs — light raised style to separate from sub-tags */}
      <div className="flex gap-1.5 overflow-x-auto pb-2 mb-3 scrollbar-hide items-center">
        {categories.map(cat => (
          <button key={cat} onClick={() => setActiveCategory(cat)}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
              activeCategory === cat
                ? "bg-muted text-foreground/70"
                : "bg-muted/20 text-muted-foreground/60"
            }`}>
            {cat}
          </button>
        ))}
        <button onClick={() => setShowCategoryManager(true)}
          className="shrink-0 rounded-lg p-1.5 bg-muted/20 hover:bg-muted/40 transition-colors">
          <Settings2 size={14} className="text-muted-foreground/50" />
        </button>
      </div>

      {(showAdd || batchClassifyMode) && !uploadEditorActive && (
          <div
            data-wardrobe-upload-stage
            data-wardrobe-upload-flow={batchClassifyMode ? "classify" : "add"}
            ref={addFormRef}
            onClickCapture={() => { classificationEditedRef.current = true; }}
            onChangeCapture={() => { classificationEditedRef.current = true; }}
            className={uploadWorkflowActive
              ? "relative min-h-[100dvh] overflow-x-hidden bg-[#F7F7F7] px-3 pb-[calc(8rem+env(safe-area-inset-bottom,0px))] pt-3"
              : "glass-card relative z-10 mb-3 p-2.5 animate-fade-in"}
          >
          {/* 批量模式进度 */}
          {batchClassifyMode && (
            <div className="flex items-center justify-between mb-2 -mt-0.5">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => { setBatchClassifyMode(false); setPerspectiveIndex(cropQueueIndex); }} className="btn-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground" aria-label="返回四角透视"><ArrowLeft size={16} /></button>
                <span className="text-[10px] bg-primary/10 text-primary rounded-md px-2 py-0.5 font-medium">
                  第 {cropQueueIndex + 1}/{originalPreviews.length || processingResults.length} 张
                </span>
                <span className="text-[10px] text-muted-foreground">填写分类后点击「确认，下一张」</span>
              </div>
              <button
                onClick={() => {
                  // 放弃批量：丢弃所有未处理图片，只保留已添加的
                  if (batchAccumulatorRef.current.length > 0) {
                    const currentWardrobe = loadWardrobe();
                    setItems(currentWardrobe);
                    toast({ title: `已保存 ${batchAccumulatorRef.current.length} 张`, description: "其余图片已丢弃", duration: 1000 });
                  }
                  batchAccumulatorRef.current = [];
                  setBatchClassifyMode(false);
                  setProcessingResults([]);
                  setCropImageUrl("");
                  setCropping(false);
                  resetForm();
                }}
                className="text-[10px] text-destructive/60 hover:text-destructive underline"
              >
                取消批量
              </button>
            </div>
          )}
          {/* AI 自动识别状态提示 */}
          {batchClassifyMode && (
            autoTagging ? (
              <div className="relative mb-3 overflow-hidden rounded-2xl border border-blue-100 bg-gradient-to-r from-blue-50 via-indigo-50/70 to-blue-50 px-4 py-3 text-blue-900 shadow-sm animate-fade-in">
                <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/50 to-transparent" />
                <div className="relative flex items-center gap-2.5">
                  <div className="shrink-0 rounded-full bg-blue-500/10 p-1.5 text-blue-600">
                    <Sparkles size={16} className="animate-pulse" />
                  </div>
                  <div className="min-w-0 leading-tight">
                    <p className="text-[13px] font-semibold tracking-wide text-blue-800">AI 正在识别衣物标签…</p>
                    <p className="text-[10px] text-blue-600/80">智能分析品类 · 风格 · 场景，请稍候</p>
                  </div>
                  <Loader2 size={18} className="ml-auto shrink-0 animate-spin text-blue-500 opacity-90" />
                </div>
              </div>
            ) : (
              <div className="mb-3 flex items-center gap-2.5 rounded-2xl border border-blue-100 bg-blue-50/80 px-4 py-2.5 animate-fade-in">
                <div className="shrink-0 rounded-full bg-blue-500/10 p-1.5 text-blue-600">
                  <Sparkles size={16} />
                </div>
                <div className="min-w-0 leading-tight">
                  <p className="text-[13px] font-semibold text-blue-800">{autoTagApplied ? "AI 已自动识别标签" : "请填写衣物标签"}</p>
                  <p className="text-[10px] text-blue-600/80">{autoTagApplied ? "已为你填好，可直接保存或微调" : "选择类别后即可保存，其他信息可以选填"}</p>
                </div>
                <CheckCircle2 size={18} className="ml-auto shrink-0 text-blue-500" />
              </div>
            )
          )}
          {/* ── Row 1: 左列双按钮 | 中间购入时间胶囊 | 右列价格 ── */}
          <div className="flex gap-2 mb-2 items-stretch">
            {/* 左列：上下堆叠两个等高按钮 */}
            {!batchClassifyMode && (
            <div className="flex-1 flex flex-col gap-1.5">
              <button
                onClick={() => { setTimeout(() => fileRef.current?.click(), 50); }}
                className="flex-1 rounded-xl px-2.5 py-1.5 text-xs font-medium bg-muted text-foreground/70">
                📷 图片上传
              </button>
              <button
                onClick={handlePasteImage}
                className="flex-1 rounded-xl px-2.5 py-1.5 text-xs font-medium bg-secondary/40 text-muted-foreground hover:bg-secondary/60 transition-colors">
                📋 粘贴图片
              </button>
            </div>
            )}
            {/* 中间：购入时间胶囊 */}
            <div className="flex-1 flex flex-col rounded-xl bg-secondary/40 overflow-hidden">
              <div className="flex items-center justify-center px-2 pt-1.5 pb-1">
                <span className="text-xs font-medium text-muted-foreground">购入时间</span>
              </div>
              <div className="mx-2 h-px bg-border/40 shrink-0" />
              <div className="flex-1 flex items-center px-2 pb-1.5 pt-1">
                <YearMonthPicker value={newPurchaseDate} onChange={setNewPurchaseDate} />
              </div>
            </div>
            {/* 右列：价格 */}
            <input
              type="number"
              placeholder="¥ 价格"
              className="w-16 shrink-0 rounded-xl bg-secondary/40 px-2 py-1.5 text-xs outline-none focus:ring-2 focus:ring-primary/30"
              value={newPrice}
              onChange={e => setNewPrice(e.target.value)}
            />
          </div>

          {/* Hidden file input */}
          {!batchClassifyMode && (<input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={handleMultiImageUpload} />)}

          {/* Image previews — 横向滚动胶片条 */}
          {uploadedPreviews.length > 0 && (
            <div className="mb-2">
              <div className="flex items-center justify-between mb-1.5 px-0.5">
                <span className="text-[11px] text-muted-foreground font-medium">已选 {uploadedPreviews.length} 张</span>
                <span className="text-[10px] text-muted-foreground/70">左右滑动查看 · 点右上角删除</span>
              </div>
              <div className="-mx-0.5 flex gap-2 overflow-x-auto pb-2 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {uploadedPreviews.map((src, idx) => {
                  const isProcessingThis = isProcessing && idx === processingIndex;
                  return (
                    <div
                      key={idx}
                      className={`relative shrink-0 w-24 h-32 rounded-xl overflow-hidden bg-black/5 snap-start transition-colors ${
                        isProcessingThis ? "border-2 border-primary ring-2 ring-primary/30" : "border border-border"
                      }`}
                    >
                      <CachedImage src={src} alt={`上传 ${idx + 1}`} className="w-full h-full object-cover" />
                      <button
                        onClick={() => removePreview(idx)}
                        className="absolute top-1 right-1 rounded-full bg-black/45 p-1 backdrop-blur-sm active:bg-black/65"
                        title="删除"
                        aria-label="删除该图片"
                      >
                        <X size={12} className="text-white" />
                      </button>
                      {isProcessingThis && (
                        <div className="absolute bottom-0 inset-x-0 bg-primary/85 py-0.5 text-center text-[10px] text-primary-foreground font-medium flex items-center justify-center gap-1">
                          <Loader2 size={10} className="animate-spin" /> 处理中
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Process button (image mode, previews exist, not yet processed) */}
          {!batchClassifyMode && uploadedPreviews.length > 0 && !newImage && (
            <div className="mb-2">
              <button
                onClick={processImage}
                disabled={isProcessing}
                className="w-full rounded-lg bg-accent/20 py-1.5 text-xs font-medium text-accent-foreground flex items-center justify-center gap-1.5 hover:bg-accent/30 transition-colors disabled:opacity-50"
              >
                {isProcessing ? (
                  <span className="flex items-center gap-1.5"><Loader2 size={14} className="animate-spin" /><span>{modelDownloading ? "正在准备抠图引擎..." : `智能抠图处理中 (${processingIndex + 1}/${uploadedPreviews.length})`}</span></span>
                ) : (
                  <span>✨ 智能抠图{uploadedPreviews.length > 1 ? ` (${uploadedPreviews.length}张)` : ""}</span>
                )}
              </button>
              {isProcessing && processingIndex >= 0 && uploadedPreviews.length > 1 && (
                <div className="mt-1 space-y-1">
                  <div className="flex justify-between text-[10px] text-muted-foreground">
                    <span>处理进度</span>
                    <span>{processingIndex + 1} / {uploadedPreviews.length}</span>
                  </div>
                  <div className="h-1 rounded-full bg-secondary overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-300"
                      style={{ width: `${((processingIndex + 1) / uploadedPreviews.length) * 100}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ═══════ 模型下载进度弹窗 ═══════ */}
          {isProcessing && (
            <div className="absolute inset-0 z-[300] bg-black/20 flex min-h-[100dvh] items-center justify-center">
              <div className="bg-white rounded-2xl shadow-xl w-[80vw] max-w-xs p-6 animate-fade-in">
                <div className="flex flex-col items-center gap-3">
                  <Loader2 size={28} className="animate-spin text-primary" />
                  <p className="text-sm font-medium text-foreground text-center">
                    {modelDownloading ? "正在准备抠图引擎" : "正在处理衣物图片"}
                  </p>
                  <p className="text-xs text-muted-foreground text-center">
                    第 {Math.max(1, processingIndex + 1)} / {uploadedPreviews.length} 张，请勿关闭页面
                  </p>
                  {/* Progress bar */}
                  <div className="w-full h-2 rounded-full bg-secondary overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-300"
                      style={{ width: `${modelProgress.pct}%` }}
                    />
                  </div>
                  <p className="text-[10px] text-muted-foreground text-center">
                    {modelProgress.stage || "请稍候..."}
                    {modelProgress.pct > 0 ? ` ${modelProgress.pct}%` : ""}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* ═══════ 模型下载失败重试弹窗 ═══════ */}
          {modelError && (
            <div className="absolute inset-0 z-[300] bg-black/20 flex min-h-[100dvh] items-center justify-center">
              <div className="bg-white rounded-2xl shadow-xl w-[80vw] max-w-xs p-6 animate-fade-in">
                <div className="flex flex-col items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center">
                    <X size={20} className="text-red-400" />
                  </div>
                  <p className="text-sm font-medium text-foreground">模型加载失败</p>
                  <p className="text-xs text-muted-foreground text-center">请检查网络后重试</p>
                  <div className="flex gap-3 mt-1">
                    <button
                      onClick={() => { setModelError(false); setUploadedPreviews([]); }}
                      className="h-9 px-4 rounded-xl bg-neutral-100 text-xs font-medium text-muted-foreground hover:bg-neutral-200 transition-colors"
                    >
                      取消
                    </button>
                    <button
                      onClick={() => { setModelError(false); processImage(); }}
                      className="h-9 px-4 rounded-xl bg-primary text-xs font-medium text-white hover:bg-primary/90 transition-colors"
                    >
                      重试
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Processed image preview */}
          {/* ═══════ 上传数量超限提示 ═══════ */}
          {overLimitToast && (
            <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] bg-destructive text-destructive-foreground rounded-xl px-4 py-2.5 shadow-lg animate-fade-in text-sm font-medium">
              {overLimitToast}
            </div>
          )}

          {/* ═══════ 建议性提示（10-15 张） ═══════ */}
          {showSuggestDialog && (
            <div className="fixed inset-0 z-[300] bg-black/20 flex items-center justify-center">
              <div className="bg-white rounded-2xl shadow-xl w-[80vw] max-w-xs p-6 animate-fade-in">
                <div className="flex flex-col items-center gap-3">
                  <span className="text-3xl">📸</span>
                  <p className="text-sm font-medium text-foreground text-center">
                    一次上传较多图片可能需要较长时间处理
                  </p>
                  <p className="text-xs text-muted-foreground text-center">
                    建议每次不超过 {SUGGEST_UPLOAD} 张
                  </p>
                  <div className="flex gap-3 mt-1">
                    <button
                      onClick={cancelSuggestUpload}
                      className="h-9 px-4 rounded-xl bg-neutral-100 text-xs font-medium text-muted-foreground hover:bg-neutral-200 transition-colors"
                    >
                      重新选择
                    </button>
                    <button
                      onClick={confirmSuggestUpload}
                      className="h-9 px-4 rounded-xl bg-primary text-xs font-medium text-white hover:bg-primary/90 transition-colors"
                    >
                      继续上传
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {newImage && (
            <div className="relative mb-2 rounded-lg overflow-hidden border-2 border-primary/30 bg-white" style={{ maxHeight: "30vh" }}>
              <img src={newImage} alt="处理结果" className="w-full object-contain bg-white p-1" style={{ maxHeight: "24vh" }} />
              <div className="absolute top-1 left-1 rounded-full bg-primary/80 px-1.5 py-0.5 text-[10px] text-primary-foreground font-medium">✅ 已处理</div>
              <button onClick={() => advanceToNextOrFinish()} className="absolute top-1 right-1 rounded-full bg-destructive/80 p-0.5" title="放弃这张，进入下一张">
                <X size={12} className="text-destructive-foreground" />
              </button>
            </div>
          )}

          {/* ── 类别 + 标签 ── */}
          <div className="mb-2">
            <div className="flex items-center gap-1.5 mb-1">
              <span className="text-[11px] text-muted-foreground">类别（必选）</span>
              <button onClick={() => setShowCatInput(v => !v)}
                className="w-4 h-4 rounded-full bg-muted/30 flex items-center justify-center text-muted-foreground hover:bg-muted/60 transition-colors"
              ><Plus size={10} /></button>
            </div>
            {showCatInput && (
              <div className="flex gap-1 mb-1.5">
                <input
                  placeholder="新增类别..."
                  className="flex-1 rounded-full bg-secondary/60 px-2.5 py-1 text-[10px] outline-none"
                  value={customCatInput}
                  onChange={e => setCustomCatInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter" && customCatInput.trim()) {
                      saveCustomCategories([...loadCustomCategories(), customCatInput.trim()]);
                      setCategories(getAllCategories());
                      setNewCategory(customCatInput.trim());
                      setBatchValidationError("");
                      setCustomCatInput("");
                      setShowCatInput(false);
                    }
                  }}
                />
              </div>
            )}
            <div className="flex gap-1 overflow-x-auto scrollbar-hide">
              {categories.filter(c => c !== "全部").map(c => (
                <button
                  key={c}
                  onClick={() => { setNewCategory(c); setNewTags([]); setBatchValidationError(""); }}
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-medium transition-colors ${
                    newCategory === c ? "bg-muted text-foreground/70" : "bg-muted/20 text-muted-foreground/60"
                  }`}
                >{c}</button>
              ))}
            </div>
          </div>
          {availableTags.length > 0 && (
            <div className="mb-2">
              <span className="text-[11px] text-muted-foreground mb-1 block">标签</span>
              <div className="flex flex-wrap gap-1">
                {availableTags.map(tag => (
                  <button
                    key={tag}
                    onClick={() => toggleTag(tag)}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-medium transition-colors ${
                      newTags.includes(tag) ? "bg-muted text-foreground/70" : "bg-muted/20 text-muted-foreground/60"
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ── 尺寸 / 材质 / 季节 / 场景 ── */}
          <div className="mb-1">
            {/* ① 尺寸 */}
            <div>
              <span className="text-[11px] text-muted-foreground mb-1 block">尺寸</span>
              <div className="flex flex-wrap gap-1">
                {["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"].map(s => (
                  <button
                    key={s}
                    onClick={() => toggleSize(s)}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-medium transition-colors ${
                      newSize.includes(s) ? "bg-muted text-foreground/70" : "bg-muted/20 text-muted-foreground/60"
                    }`}
                  >{s}</button>
                ))}
              </div>
            </div>
            {/* ② 材质 */}
            <div>
              <div className="flex items-center gap-1.5 mb-1">
                <span className="text-[11px] text-muted-foreground">材质</span>
                <button onClick={() => setShowMatInput(v => !v)}
                  className="w-4 h-4 rounded-full bg-muted/30 flex items-center justify-center text-muted-foreground hover:bg-muted/60 transition-colors"
                ><Plus size={10} /></button>
              </div>
              {showMatInput && (
                <div className="flex gap-1 mb-1.5">
                  <input
                    placeholder="新增材质..."
                    className="flex-1 rounded-full bg-secondary/60 px-2.5 py-1 text-[10px] outline-none"
                    value={customMatInput}
                    onChange={e => setCustomMatInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === "Enter" && customMatInput.trim()) {
                        saveCustomMaterials([...loadCustomMaterials(), customMatInput.trim()]);
                        setCustomMatInput("");
                        setShowMatInput(false);
                      }
                    }}
                  />
                </div>
              )}
              <div className="flex flex-wrap gap-1">
                {getAllMaterials().map(m => (
                  <button
                    key={m}
                    onClick={() => toggleMaterial(m)}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-medium transition-colors ${
                      newMaterial.includes(m) ? "bg-muted text-foreground/70" : "bg-muted/20 text-muted-foreground/60"
                    }`}
                  >{m}</button>
                ))}
              </div>
            </div>
            {/* ③ 适用季节 */}
            <div>
              <span className="text-[11px] text-muted-foreground mb-1 block">季节</span>
              <div className="flex flex-wrap gap-1">
                {["夏季", "春秋", "冬季", "一年四季"].map(s => (
                  <button
                    key={s}
                    onClick={() => toggleSeason(s)}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-medium transition-colors ${
                      newSeason === s ? "bg-muted text-foreground/70" : "bg-muted/20 text-muted-foreground/60"
                    }`}
                  >{s}</button>
                ))}
              </div>
            </div>
            {/* ④ 主色（可选项） */}
            <div>
              <span className="text-[11px] text-muted-foreground mb-1 block">主色 <span className="text-[10px] text-muted-foreground/60">选填</span></span>
              <div className="flex flex-wrap gap-1">
                {ALL_COLORS.map(c => (
                  <button
                    key={c}
                    onClick={() => setNewColor(prev => prev === c ? "" : c)}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-medium transition-colors ${
                      newColor === c ? "bg-muted text-foreground/70" : "bg-muted/20 text-muted-foreground/60"
                    }`}
                  >{c}</button>
                ))}
                {newColor && (
                  <button onClick={() => setNewColor("")} className="text-[10px] text-muted-foreground/50 hover:text-muted-foreground">清除</button>
                )}
              </div>
            </div>
            {/* ⑤ 适用场景 */}
            <div>
              <div className="flex items-center gap-1.5 mb-1">
                <span className="text-[11px] text-muted-foreground">场景</span>
                <button onClick={() => setShowSceneInput(v => !v)}
                  className="w-4 h-4 rounded-full bg-muted/30 flex items-center justify-center text-muted-foreground hover:bg-muted/60 transition-colors"
                ><Plus size={10} /></button>
              </div>
              {showSceneInput && (
                <div className="flex gap-1 mb-1.5">
                  <input
                    placeholder="新增场景..."
                    className="flex-1 rounded-full bg-secondary/60 px-2.5 py-1 text-[10px] outline-none"
                    value={customSceneInput}
                    onChange={e => setCustomSceneInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === "Enter" && customSceneInput.trim()) {
                        saveCustomScenes([...loadCustomScenes(), customSceneInput.trim()]);
                        setCustomSceneInput("");
                        setShowSceneInput(false);
                      }
                    }}
                  />
                </div>
              )}
              <div className="flex flex-wrap gap-1">
                {getAllScenes().map(s => (
                  <button
                    key={s}
                    onClick={() => toggleScene(s)}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-medium transition-colors ${
                      newScene.includes(s) ? "bg-muted text-foreground/70" : "bg-muted/20 text-muted-foreground/60"
                    }`}
                  >{s}</button>
                ))}
              </div>
            </div>
          </div>

          {/* ── Row 3: notes (left) + submit button (right) ── */}
          <div className="flex items-center gap-1.5">
              <input
                placeholder="备注（购买人、渠道等）"
                className="flex-1 min-w-0 rounded-lg bg-secondary/60 px-2 py-1.5 text-xs outline-none"
                value={newNotes}
                onChange={e => setNewNotes(e.target.value)}
              />
              {batchClassifyMode ? (
              <button
                onClick={handleBatchClassifyNext}
                disabled={isUploading}
                className="shrink-0 rounded-lg bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
              >
                {isUploading ? "上传中..." : "确认，下一张"}
              </button>
              ) : (
              <button
                onClick={handleAdd}
                disabled={isUploading}
                className="shrink-0 rounded-lg bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
              >
                {isUploading ? "上传中..." : "添加到衣橱"}
              </button>
              )}
          </div>
          </div>
      )}

      {batchClassifyMode && batchValidationError && (
        <div data-wardrobe-upload-stage className="absolute inset-0 z-[350] flex min-h-[100dvh] items-center justify-center bg-black/35 px-5 backdrop-blur-sm">
          <div role="alertdialog" aria-modal="true" className="w-full max-w-xs rounded-2xl bg-white p-5 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-xl">!</div>
            <p className="text-sm font-semibold text-destructive">请选择衣物分类</p>
            <p className="mt-1.5 text-xs text-muted-foreground">选择分类后才能确认上传这件衣物</p>
            <button
              type="button"
              onClick={() => setBatchValidationError("")}
              className="mt-4 h-10 w-full rounded-xl bg-primary text-sm font-medium text-primary-foreground"
            >
              知道了
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2">
        {filtered.map(item => (
          <div key={item.id} className="glass-card p-1.5 relative group animate-fade-in cursor-pointer"
            onClick={() => setSelectedItem(item)}
            onDoubleClick={(e) => { e.preventDefault(); setSelectedItem(null); setEditItem(item); }}>
            <div className="aspect-[4/5] rounded-lg bg-white flex items-center justify-center overflow-hidden mb-1 p-1">
              {item.imageUrl ? (
                <CachedImage src={item.imageUrl} alt={item.subCategory || item.name || item.category} className="w-full h-full object-cover" />
              ) : (
                <span className="text-lg text-neutral-400">{item.subCategory || item.name || item.category}</span>
              )}
            </div>
            <p className="text-[10px] font-medium text-foreground truncate text-center">{item.subCategory || item.name || item.category}</p>
            {settings.priceVisible && item.price > 0 && (
              <p className="text-[10px] text-primary text-center font-medium">¥{item.price}</p>
            )}
            <button aria-label={`删除衣物：${item.subCategory || item.name || item.category}`} onClick={e => { e.stopPropagation(); handleDelete(item.id); }}
              className="absolute top-1.5 right-1.5 rounded-full w-5 h-5 flex items-center justify-center bg-white/80 shadow-sm">
              <X size={10} className="text-neutral-400" strokeWidth={2} />
            </button>
          </div>
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="text-center py-8">
          <p className="text-sm text-muted-foreground">暂无单品，点击 + 添加</p>
        </div>
      )}

      {selectedItem && (
        <ItemDetailModal item={selectedItem} onClose={() => setSelectedItem(null)} onEdit={(itm) => { setSelectedItem(null); setEditItem(itm); }} />
      )}
      {editItem && (
        <ItemEditModal
          item={editItem}
          onSave={(updated) => {
            const newItems = items.map(i => i.id === updated.id ? updated : i);
            if (!saveWardrobe(newItems)) return;
            setItems(newItems);
            void syncUpdate(updated);
            setEditItem(null);
            toast({ title: "已保存修改", duration: 1000 });
          }}
          onClose={() => setEditItem(null)}
        />
      )}
      {lightboxImage && <ImageLightbox imageUrl={lightboxImage} onClose={() => setLightboxImage(null)} />}

      {/* 裁剪 UI */}
      {cropping && cropImageUrl && (
        <div data-wardrobe-upload-stage>
        <CropModal
          embedded
          imageUrl={cropImageUrl}
          canvasRef={cropCanvasRef}
          rect={cropRect}
          drag={cropDrag}
          isProcessing={isProcessing}
          currentIndex={cropQueueIndex}
          totalCount={processingResults.filter((r) => r.url !== "").length}
          onCropStart={handleCropStart}
          onCropMove={handleCropMove}
          onCropEnd={handleCropEnd}
          onConfirm={confirmCrop}
          onCancel={cancelCrop}
        />
        </div>
      )}

      {cropSelectionIndex !== null && uploadedPreviews[cropSelectionIndex] && (
        <div data-wardrobe-upload-stage>
        <RangeCropModal
          embedded
          key={`range-${cropSelectionIndex}`}
          imageUrl={uploadedPreviews[cropSelectionIndex]}
          onApply={(url) => {
            setUploadedPreviews((prev) => {
              const next = [...prev];
              next[cropSelectionIndex] = url;
              return next;
            });
            continueCropSelectionFlow(cropSelectionIndex);
          }}
          onCancel={() => continueCropSelectionFlow(cropSelectionIndex)}
          onBack={() => { setAutoProcessAfterCorrection(false); setCropSelectionIndex(null); }}
        />
        </div>
      )}

      {/* AI 抠图后先手动擦除，再校正方向，最后做四角透视。 */}
      {eraseCleanupIndex !== null && processingResults[eraseCleanupIndex]?.transparentUrl && (
        <div data-wardrobe-upload-stage>
        <EraseCleanupModal
          embedded
          key={`erase-${eraseCleanupIndex}`}
          imageUrl={processingResults[eraseCleanupIndex].rawTransparentUrl || processingResults[eraseCleanupIndex].transparentUrl!}
          restoreImageUrl={processingResults[eraseCleanupIndex].restoreSourceUrl}
          currentIndex={eraseCleanupIndex}
          totalCount={processingResults.length}
          onApply={(url) => void applyEraseCleanup(eraseCleanupIndex, url)}
          onSkip={() => finishEraseCleanup(eraseCleanupIndex, processingResults)}
          onBack={() => backToRangeSelection(eraseCleanupIndex)}
        />
        </div>
      )}

      {straightenIndex !== null && processingResults[straightenIndex]?.transparentUrl && (
        <div data-wardrobe-upload-stage>
        <StraightenModal
          embedded
          key={`rotate-${straightenIndex}`}
          imageUrl={processingResults[straightenIndex].transparentUrl!}
          onApply={(url) => void applyPostCutoutRotation(straightenIndex, url)}
          onCancel={() => finishPostCutoutRotation(straightenIndex, processingResults)}
          onBack={() => { setStraightenIndex(null); setEraseCleanupIndex(straightenIndex); }}
        />
        </div>
      )}

      {/* 方向旋转完成后进入四角透视。 */}
      {perspectiveIndex !== null && processingResults[perspectiveIndex]?.transparentUrl && (
        <div data-wardrobe-upload-stage>
        <PerspectiveModal
          embedded
          key={`perspective-${perspectiveIndex}`}
          imageUrl={processingResults[perspectiveIndex].transparentUrl!}
          onApply={(url) => void applyPostCutoutPerspective(perspectiveIndex, url)}
          onCancel={() => finishPostCutoutPerspective(perspectiveIndex, processingResults)}
          onBack={() => { setPerspectiveIndex(null); setStraightenIndex(perspectiveIndex); }}
        />
        </div>
      )}

      {showCategoryManager && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-foreground/40 backdrop-blur-sm" onClick={() => setShowCategoryManager(false)}>
          <div className="glass-card p-4 w-[80vw] max-w-sm animate-fade-in relative" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-foreground">管理分类</h3>
              <button onClick={() => setShowCategoryManager(false)}><X size={16} /></button>
            </div>
            <div className="flex flex-wrap gap-1.5 mb-3">
              {categories.filter(c => c !== "全部").map(cat => (
                <span key={cat} className="flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground">
                  {cat}
                  <button onClick={() => handleDeleteCategory(cat)} className="hover:text-destructive transition-colors">
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input placeholder="新分类名称"
                className="flex-1 rounded-lg bg-secondary/60 px-2.5 py-2 text-xs outline-none focus:ring-2 focus:ring-primary/30"
                value={newCategoryName}
                onChange={e => setNewCategoryName(e.target.value)}
                onKeyDown={e => e.key === "Enter" && handleAddCategory()}
              />
              <button onClick={handleAddCategory} className="rounded-lg bg-primary px-3 py-2 text-xs text-primary-foreground font-medium">
                添加
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════ 删除确认弹窗 ═══════ */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-[200] bg-black/20 flex items-center justify-center" onClick={() => setShowDeleteConfirm(null)}>
          <div className="bg-white rounded-2xl shadow-xl w-[80vw] max-w-sm p-6 animate-fade-in" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-semibold text-foreground mb-2">确认删除</h3>
            <p className="text-xs text-muted-foreground mb-5">确定要删除这件衣物吗？删除后无法恢复。</p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowDeleteConfirm(null)}
                className="flex-1 h-10 rounded-xl bg-neutral-100 text-xs font-medium text-muted-foreground hover:bg-neutral-200 transition-colors"
              >
                取消
              </button>
              <button
                onClick={confirmDelete}
                className="flex-1 h-10 rounded-xl bg-destructive text-xs font-medium text-destructive-foreground hover:bg-destructive/90 transition-colors"
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
