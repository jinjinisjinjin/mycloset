import { resolveImageSrc } from "./imageCache";
/**
 * 换装引擎核心 — Canvas 分层渲染 & 锚点自适应缩放
 *
 * 用法:
 *   const engine = new DressingEngine(canvas, "female");
 *   engine.setItem("上衣", shirtImage);
 *   engine.setItem("裙子", skirtImage);
 *   engine.render();
 *
 * 缩放策略:
 *  - 上衣/外套 → 肩宽锚点 × 1.05
 *  - 裤子/裙子 → 腰宽锚点 × 1.05
 *  - 其他品类 → 区域宽度 × 0.85 (fallback)
 *
 * 对齐策略:
 *  - 上衣/外套 → X 居中于肩线中心，Y 顶部对齐肩线中心
 *  - 下装 → X 居中于腰线中心，Y 顶部对齐腰线中心
 */

import { AVATARS, getLayerOrder, getAvatarKey } from "./dressing-zones";
import { ANCHORS, CATEGORY_ANCHOR, FIT_COEFFICIENT, isOnePieceDress, type BodyAnchor, type AnchorTarget } from "./bodyAnchors";

export interface DressingItem {
  category: string;
  imageUrl: string;
}

interface ItemMeta {
  tags?: string[];
  name?: string;
}

export class DressingEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private avatarKey: string;
  private layers: Map<string, HTMLImageElement> = new Map();
  private meta: Map<string, ItemMeta> = new Map();
  private avatarImg: HTMLImageElement | null = null;
  private ready = false;

  constructor(canvas: HTMLCanvasElement, avatarKeyOrGender: string) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.avatarKey = AVATARS[avatarKeyOrGender] ? avatarKeyOrGender : getAvatarKey(avatarKeyOrGender);
  }

  async init(): Promise<void> {
    const cfg = AVATARS[this.avatarKey];
    if (!cfg) throw new Error(`未找到底图: ${this.avatarKey}`);
    this.canvas.width = cfg.width;
    this.canvas.height = cfg.height;
    this.avatarImg = await this.loadImage(cfg.src);
    this.ready = true;
  }

  async setItem(category: string, imageUrl: string | null, metadata?: { tags?: string[]; name?: string }): Promise<void> {
    if (!imageUrl) { this.layers.delete(category); this.meta.delete(category); return; }
    this.layers.set(category, await this.loadImage(imageUrl));
    if (metadata) this.meta.set(category, metadata);
  }

  removeItem(category: string): void { this.layers.delete(category); this.meta.delete(category); }
  clear(): void { this.layers.clear(); this.meta.clear(); }

  render(): void {
    if (!this.ready || !this.avatarImg) return;
    const ctx = this.ctx, w = this.canvas.width, h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(this.avatarImg, 0, 0, w, h);

    const sorted = [...this.layers.entries()].sort(
      ([a], [b]) => getLayerOrder(a) - getLayerOrder(b)
    );
    for (const [cat, img] of sorted) {
      this.drawAtAnchor(img, cat);
    }
  }

  /**
   * 骨骼锚点自适应缩放 + 居中对齐
   *
   * - 上衣/外套: 以肩宽 × 1.05 为目标宽度，等比缩放
   * - 裤子/裙子: 以腰宽 × 1.05 为目标宽度，等比缩放
   * - X 对齐到 anchor CX，Y 顶部对齐到 anchor CY
   */
  private drawAtAnchor(img: HTMLImageElement, category: string): void {
    const ctx = this.ctx;
    const anchor = ANCHORS[this.avatarKey];
    if (!anchor) return;

    const m = this.meta.get(category);
    // 连衣裙/连体裤 → shoulder 锚点
    const target: AnchorTarget = isOnePieceDress(m?.tags, m?.name)
      ? "shoulder"
      : CATEGORY_ANCHOR[category] || "shoulder";

    const { cx, cy, targetWidth } = this.getAnchorParams(anchor, target);

    // 等比缩放：目标宽 / 衣服原宽 = 缩放比
    const scale = targetWidth / img.width;
    const drawW = img.width * scale;
    const drawH = img.height * scale;

    // X: 居中于锚点
    const dx = cx - drawW / 2;
    // Y: 顶部对齐锚点 Y
    const dy = cy;

    ctx.save();
    ctx.drawImage(img, dx, dy, drawW, drawH);
    ctx.restore();
  }

  private getAnchorParams(anchor: BodyAnchor, target: AnchorTarget): {
    cx: number; cy: number; targetWidth: number;
  } {
    if (target === "waist") {
      return {
        cx: anchor.waistCX,
        cy: anchor.waistCY,
        targetWidth: anchor.waistWidth * FIT_COEFFICIENT,
      };
    }
    return {
      cx: anchor.shoulderCX,
      cy: anchor.shoulderCY,
      targetWidth: anchor.shoulderWidth * FIT_COEFFICIENT,
    };
  }

  toDataURL(type = "image/png", quality = 0.95): string {
    return this.canvas.toDataURL(type, quality);
  }

  private async loadImage(src: string): Promise<HTMLImageElement> {
    const resolved = await resolveImageSrc(src);
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        // 验证图片加载了有效尺寸
        if (img.width > 0 && img.height > 0) {
          resolve(img);
        } else {
          reject(new Error(`图片尺寸无效: ${img.width}x${img.height}`));
        }
      };
      img.onerror = () => reject(new Error(`加载失败: ${src}`));
      img.src = resolved;
    });
  }
}
