// Core of the editor: everything that touches the PDF goes through here.
// Does not depend on Electron or on any interface — it can be tested directly in Node.
import * as mupdf from "mupdf";
import type { UiLang } from "../shared/i18n.ts";
import { ENGINE_ONLY_REWRITING_ACTIONS, REWRITING_ACTIONS, rewritesOpenDocument } from "../shared/signature-policy.ts";
import { EngineContext } from "./context.ts";
import type {
  FontProvider,
  HeaderFooterSpec,
  ImagePageOptions,
  OcrWord,
  ProtectOptions,
  Recognizer,
  WatermarkSpec,
} from "./engine-types.ts";
import { SAVE_OPTIONS } from "./save-options.ts";
import * as annotationsTopic from "./topics/annotations.ts";
import * as attachmentsLinksTopic from "./topics/attachments-links.ts";
import * as decorateTopic from "./topics/decorate.ts";
import * as documentTopic from "./topics/document.ts";
import * as exportTopic from "./topics/export.ts";
import * as formsSignaturesTopic from "./topics/forms-signatures.ts";
import * as ocrLayerTopic from "./topics/ocr-layer.ts";
import * as optimizeTopic from "./topics/optimize.ts";
import * as pageFormatsTopic from "./topics/page-formats.ts";
import * as pagesTopic from "./topics/pages.ts";
import * as printTopic from "./topics/print.ts";
import * as protectionTopic from "./topics/protection.ts";
import * as renderTextTopic from "./topics/render-text.ts";
import * as saveTopic from "./topics/save.ts";
import * as textEditingTopic from "./topics/text-editing.ts";
import type * as T from "./types.ts";

/**
 * The engine's front door (ADR-001): every action is here, and each one passes the call to the topic module
 * that does it (src/engine/topics/), where it is described.
 */
export class PdfEngine {
  private readonly ctx: EngineContext;

  /**
   * `incrementalProbe` answers whether this `mupdf` build can append changes (default:
   * `probeIncrementalSave`); tests replace it to check the fallback. `lang` is Portuguese unless given.
   */
  constructor(opts: { fonts?: FontProvider; incrementalProbe?: () => boolean; lang?: UiLang } = {}) {
    this.ctx = new EngineContext(this, opts);
    this.trackRewritingActions();
  }

  /** The language of the messages and of the text written into documents from now on (ADR-009). */
  setLanguage(lang: UiLang): void {
    this.ctx.lang = lang;
  }

  language(): UiLang {
    return this.ctx.lang;
  }

  /**
   * Wraps every method named in `REWRITING_ACTIONS` so that, when it succeeds on a signed document and
   * rewrites the open document itself, the next save rewrites the file (the signatures are then knowingly
   * broken). The list in src/shared/signature-policy.ts stays the one place that names these actions.
   */
  private trackRewritingActions(): void {
    const self = this as unknown as Record<string, unknown>;
    for (const name of [...REWRITING_ACTIONS, ...ENGINE_ONLY_REWRITING_ACTIONS]) {
      const original = self[name];
      if (typeof original !== "function") throw new Error(`Unknown rewriting action: ${name}`);
      if (!rewritesOpenDocument(name)) continue;
      const method = original as (...args: unknown[]) => unknown;
      self[name] = (...args: unknown[]): unknown => {
        if (!this.ctx.signed) return method.apply(this, args);
        // Set before the call, so the DocInfo the action returns already reports the rewrite; set again
        // after it (an action that reopens the document clears it); put back if the action fails.
        const before = this.ctx.needsFullRewrite;
        const failed = (e: unknown): never => {
          this.ctx.needsFullRewrite = before;
          throw e;
        };
        this.ctx.needsFullRewrite = true;
        let result: unknown;
        try {
          result = method.apply(this, args);
        } catch (e) {
          return failed(e);
        }
        if (result instanceof Promise) {
          return result.then((value: unknown) => {
            this.ctx.needsFullRewrite = true;
            return value;
          }, failed);
        }
        this.ctx.needsFullRewrite = true;
        return result;
      };
    }
  }

  open(bytes: Uint8Array, title = "", password = ""): T.DocInfo {
    return documentTopic.open(this.ctx, bytes, title, password);
  }

  needsPassword(): boolean {
    return documentTopic.needsPassword(this.ctx);
  }

  unlock(password: string): T.DocInfo {
    return documentTopic.unlock(this.ctx, password);
  }

  cancelOpen(): void {
    documentTopic.cancelOpen(this.ctx);
  }

  close(): void {
    documentTopic.close(this.ctx);
  }

  hasSignatures(): boolean {
    return documentTopic.hasSignatures(this.ctx);
  }

  saveMode(): T.SaveMode {
    return documentTopic.saveMode(this.ctx);
  }

  info(): T.DocInfo {
    return documentTopic.info(this.ctx);
  }

  save(): Uint8Array {
    return saveTopic.save(this.ctx);
  }

  peekBytes(options = SAVE_OPTIONS): Uint8Array {
    return saveTopic.peekBytes(this.ctx, options);
  }

  draftBytes(): Uint8Array {
    return saveTopic.draftBytes(this.ctx);
  }

  writeRecoveryDraftToFile(tmpPath: string, maxBytes?: number): saveTopic.WriteRecoveryDraftResult {
    return saveTopic.writeRecoveryDraftToFile(this.ctx, tmpPath, maxBytes);
  }

  revisionState(): { docGen: number; contentRev: number; layerRev: number } {
    return this.ctx.revisionState();
  }

  reopen(bytes: Uint8Array, title: string, password?: string): T.DocInfo {
    return documentTopic.reopen(this.ctx, bytes, title, password);
  }

  exportProtected(opts: ProtectOptions): Uint8Array {
    return protectionTopic.exportProtected(this.ctx, opts);
  }

  rasterize(dpi = 150): Uint8Array {
    return protectionTopic.rasterize(this.ctx, dpi);
  }

  removeWatermarks(): { removed: number; pages: number; info: T.DocInfo } {
    return decorateTopic.removeWatermarks(this.ctx);
  }

  exportUnprotected(): Uint8Array {
    return protectionTopic.exportUnprotected(this.ctx);
  }

  isEncrypted(): boolean {
    return documentTopic.isEncrypted(this.ctx);
  }

  markModified(): T.DocInfo {
    return documentTopic.markModified(this.ctx);
  }

  setTitle(title: string): void {
    documentTopic.setTitle(this.ctx, title);
  }

  exportCompressed(level: "light" | "medium" | "strong"): {
    bytes: Uint8Array;
    before: number;
    after: number;
    images: number;
  } {
    return optimizeTopic.exportCompressed(this.ctx, level);
  }

  auditSpace(): T.SpaceAudit {
    return optimizeTopic.auditSpace(this.ctx);
  }

  exportOptimized(opts: T.OptimizeOptions): T.OptimizeResult {
    return optimizeTopic.exportOptimized(this.ctx, opts);
  }

  undo(): T.DocInfo {
    return saveTopic.undo(this.ctx);
  }

  redo(): T.DocInfo {
    return saveTopic.redo(this.ctx);
  }

  render(index: number, scale: number): { width: number; height: number; rgba: Uint8ClampedArray } {
    return renderTextTopic.render(this.ctx, index, scale);
  }

  renderPng(index: number, scale: number): Uint8Array {
    return renderTextTopic.renderPng(this.ctx, index, scale);
  }

  hasUnmappedType3(page?: number): boolean {
    return renderTextTopic.hasUnmappedType3(this.ctx, page);
  }

  recoverType3(recognize: Recognizer, page?: number): Promise<number> {
    return renderTextTopic.recoverType3(this.ctx, recognize, page);
  }

  pageText(index: number): T.TextBlock[] {
    return renderTextTopic.pageText(this.ctx, index);
  }

  search(needle: string): T.SearchHit[] {
    return renderTextTopic.search(this.ctx, needle);
  }

  searchAsync(
    needle: string,
    hooks?: { shouldYield?: () => boolean; yieldIfNeeded?: () => Promise<void> },
  ): Promise<T.SearchHit[]> {
    return renderTextTopic.searchAsync(this.ctx, needle, hooks);
  }

  annotations(index: number): T.AnnotInfo[] {
    return annotationsTopic.annotations(this.ctx, index);
  }

  allAnnotations(): (T.AnnotInfo & { page: number })[] {
    return annotationsTopic.allAnnotations(this.ctx);
  }

  applyAllRedactions(): { pages: number; info: T.DocInfo } {
    return annotationsTopic.applyAllRedactions(this.ctx);
  }

  redactByPatterns(req: T.SmartRedactRequest): T.SmartRedactResult {
    return annotationsTopic.redactByPatterns(this.ctx, req);
  }

  addAnnotation(index: number, spec: T.NewAnnot, author = ""): T.DocInfo {
    return annotationsTopic.addAnnotation(this.ctx, index, spec, author);
  }

  deleteAnnotation(index: number, id: number): T.DocInfo {
    return annotationsTopic.deleteAnnotation(this.ctx, index, id);
  }

  setAnnotationContents(index: number, id: number, text: string): T.DocInfo {
    return annotationsTopic.setAnnotationContents(this.ctx, index, id, text);
  }

  applyRedactions(index: number): T.DocInfo {
    return annotationsTopic.applyRedactions(this.ctx, index);
  }

  commentsSummary(): T.CommentSummaryItem[] {
    return annotationsTopic.commentsSummary(this.ctx);
  }

  exportCommentsSummary(format: "md" | "csv" | "pdf"): Uint8Array {
    return annotationsTopic.exportCommentsSummary(this.ctx, format);
  }

  attachments(): T.AttachmentInfo[] {
    return attachmentsLinksTopic.attachments(this.ctx);
  }

  getAttachmentData(key: string): Uint8Array {
    return attachmentsLinksTopic.getAttachmentData(this.ctx, key);
  }

  addAttachment(filename: string, bytes: Uint8Array, mimetype = "application/octet-stream"): T.DocInfo {
    return attachmentsLinksTopic.addAttachment(this.ctx, filename, bytes, mimetype);
  }

  deleteAttachment(key: string): T.DocInfo {
    return attachmentsLinksTopic.deleteAttachment(this.ctx, key);
  }

  layers(): T.LayerInfo[] {
    return attachmentsLinksTopic.layers(this.ctx);
  }

  setLayerVisibility(index: number, visible: boolean): T.LayerInfo[] {
    const out = attachmentsLinksTopic.setLayerVisibility(this.ctx, index, visible);
    this.ctx.bumpLayerRev();
    return out;
  }

  links(index: number): T.LinkInfo[] {
    return attachmentsLinksTopic.links(this.ctx, index);
  }

  addLink(index: number, rect: T.Rect, target: { page: number } | { uri: string }): T.DocInfo {
    return attachmentsLinksTopic.addLink(this.ctx, index, rect, target);
  }

  deleteLink(index: number, linkIndex: number): T.DocInfo {
    return attachmentsLinksTopic.deleteLink(this.ctx, index, linkIndex);
  }

  autoOutline(): { count: number; info: T.DocInfo } {
    return attachmentsLinksTopic.autoOutline(this.ctx);
  }

  addBatesNumbering(spec: T.BatesSpec): { nextNumber: number; info: T.DocInfo } {
    return pageFormatsTopic.addBatesNumbering(this.ctx, spec);
  }

  setPageLabelRules(rules: T.PageLabelRule[]): T.DocInfo {
    return pageFormatsTopic.setPageLabelRules(this.ctx, rules);
  }

  clearPageLabels(): T.DocInfo {
    return pageFormatsTopic.clearPageLabels(this.ctx);
  }

  fields(index: number): T.FieldInfo[] {
    return formsSignaturesTopic.fields(this.ctx, index);
  }

  setField(index: number, id: number, value: string | boolean): T.DocInfo {
    return formsSignaturesTopic.setField(this.ctx, index, id, value);
  }

  createField(spec: T.CreateFieldSpec): { id: number; info: T.DocInfo } {
    return formsSignaturesTopic.createField(this.ctx, spec);
  }

  deleteField(pageIndex: number, id: number): T.DocInfo {
    return formsSignaturesTopic.deleteField(this.ctx, pageIndex, id);
  }

  autoDetectFields(pageIndex: number): { created: number; info: T.DocInfo } {
    return formsSignaturesTopic.autoDetectFields(this.ctx, pageIndex);
  }

  inspectPfx(pfxBytes: Uint8Array, password: string): T.PfxCertInfo {
    return formsSignaturesTopic.inspectCertificate(this.ctx, pfxBytes, password);
  }

  signDigital(opts: T.DigitalSignOptions): { bytes: Uint8Array; cert: T.PfxCertInfo } {
    return formsSignaturesTopic.signDigital(this.ctx, opts);
  }

  verifySignatures(rawBytes?: Uint8Array): T.SignatureVerifyInfo[] {
    return formsSignaturesTopic.verifySignatures(this.ctx, rawBytes);
  }

  rotatePages(indices: number[], degrees: number): T.DocInfo {
    return pagesTopic.rotatePages(this.ctx, indices, degrees);
  }

  pageRotation(index: number): number {
    return pagesTopic.pageRotation(this.ctx, index);
  }

  deletePages(indices: number[]): T.DocInfo {
    return pagesTopic.deletePages(this.ctx, indices);
  }

  reorderPages(order: number[]): T.DocInfo {
    return pagesTopic.reorderPages(this.ctx, order);
  }

  insertBlankPage(at: number, size: [number, number] = [595, 842]): T.DocInfo {
    return pagesTopic.insertBlankPage(this.ctx, at, size);
  }

  insertFromPdf(bytes: Uint8Array, at: number): T.DocInfo {
    return pagesTopic.insertFromPdf(this.ctx, bytes, at);
  }

  extractPages(indices: number[]): Uint8Array {
    return pagesTopic.extractPages(this.ctx, indices);
  }

  split(every: number): Uint8Array[] {
    return pagesTopic.split(this.ctx, every);
  }

  editText(req: T.EditTextRequest): T.EditTextResult {
    return textEditingTopic.editText(this.ctx, req);
  }

  replaceText(
    needle: string,
    replacement: string,
    opts: { page?: number; matchCase?: boolean } = {},
  ): { count: number; pages: number; info: T.DocInfo } {
    return textEditingTopic.replaceText(this.ctx, needle, replacement, opts);
  }

  addImageToPage(index: number, rect: T.Rect, imageBytes: Uint8Array): T.DocInfo {
    return decorateTopic.addImageToPage(this.ctx, index, rect, imageBytes);
  }

  cropPages(indices: number[], margins: T.CropMargins): T.DocInfo {
    return pageFormatsTopic.cropPages(this.ctx, indices, margins);
  }

  normalizePageSizes(indices: number[], target: "A4" | "Letter"): T.DocInfo {
    return pageFormatsTopic.normalizePageSizes(this.ctx, indices, target);
  }

  flatten(): { count: number; info: T.DocInfo } {
    return pagesTopic.flatten(this.ctx);
  }

  sanitizeMetadata(): { removed: number; info: T.DocInfo } {
    return pagesTopic.sanitizeMetadata(this.ctx);
  }

  setOutline(nodes: T.OutlineNode[]): T.DocInfo {
    return attachmentsLinksTopic.setOutline(this.ctx, nodes);
  }

  exportCsv(): string {
    return exportTopic.exportCsv(this.ctx);
  }

  comparePdf(otherBytes: Uint8Array, otherName = this.ctx.t("engine.otherPdf")): T.CompareReport {
    return exportTopic.comparePdf(this.ctx, otherBytes, otherName);
  }

  exportText(): string {
    return exportTopic.exportText(this.ctx);
  }

  exportDocx(progress?: (done: number, total: number) => void): Uint8Array {
    return exportTopic.exportDocx(this.ctx, progress);
  }

  addHeaderFooter(spec: HeaderFooterSpec): T.DocInfo {
    return decorateTopic.addHeaderFooter(this.ctx, spec);
  }

  addWatermark(spec: WatermarkSpec): T.DocInfo {
    return decorateTopic.addWatermark(this.ctx, spec);
  }

  imagesToPdf(images: Uint8Array[], opts: ImagePageOptions = {}, title = this.ctx.t("engine.images")): T.DocInfo {
    return pagesTopic.imagesToPdf(this.ctx, images, opts, title);
  }

  insertImages(images: Uint8Array[], at: number, opts: ImagePageOptions = {}): T.DocInfo {
    return pagesTopic.insertImages(this.ctx, images, at, opts);
  }

  pageImage(index: number, dpi: number, format: "png" | "jpg"): Uint8Array {
    return printTopic.pageImage(this.ctx, index, dpi, format);
  }

  printSvg(
    index: number,
    maxBytes = 8_000_000,
    opts?: { autoRotate?: boolean; includeAnnots?: boolean },
  ): string | null {
    return printTopic.printSvg(this.ctx, index, maxBytes, opts);
  }

  printImage(
    index: number,
    dpi: number,
    opts?: { autoRotate?: boolean; includeAnnots?: boolean; grayscale?: boolean },
  ): Uint8Array {
    return printTopic.printImage(this.ctx, index, dpi, opts);
  }

  needsOcr(index: number): boolean {
    return ocrLayerTopic.needsOcr(this.ctx, index);
  }

  ocrPage(
    index: number,
    recognize: Recognizer,
    dpi = 300,
    cleanup = true,
    isCancelled?: () => boolean,
  ): Promise<ocrLayerTopic.OcrPageResult> {
    return ocrLayerTopic.ocrPage(this.ctx, index, recognize, dpi, cleanup, isCancelled);
  }

  prepareOcrPage(
    index: number,
    dpi = 300,
    cleanup = true,
    opts?: { needPng: boolean; detectOrientation?: Recognizer["detectOrientation"]; isCancelled?: () => boolean },
  ): Promise<ocrLayerTopic.PreparedOcrPage> {
    return ocrLayerTopic.prepareOcrPage(this.ctx, index, dpi, cleanup, opts);
  }

  commitOcrPage(
    prep: ocrLayerTopic.PreparedOcrPage,
    recognized: OcrWord[],
    isCancelled?: () => boolean,
  ): ocrLayerTopic.OcrPageResult {
    return ocrLayerTopic.commitOcrPage(this.ctx, prep, recognized, isCancelled);
  }
}

export { openStates } from "./content.ts";
export { base14For, textWidth, winAnsiByte, winAnsiHex } from "./encoding.ts";
export type {
  FontProvider,
  HeaderFooterSpec,
  ImagePageOptions,
  MarginPos,
  OcrSymbol,
  OcrWord,
  ProtectOptions,
  Recognizer,
  WatermarkSpec,
} from "./engine-types.ts";
export { probeIncrementalSave } from "./save-options.ts";
export type { Point } from "./types.ts";
export { mupdf };
