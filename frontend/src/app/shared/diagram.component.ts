import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, effect, input, signal, viewChild } from '@angular/core';

type Canvas = { resized: () => void; zoom: { (z: 'fit-viewport', c: 'auto'): void; (): number; (z: number): void } };

/** Reads a UX4G semantic token's resolved colour, so the diagram follows light/dark theme without raw hex. */
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** The mouse wheel scrolls the page, not the diagram (bpmn-js pans on wheel by default, which traps page scroll). */
const noWheel = { zoomScroll: ['value', { toggle() {}, scroll() {}, stepZoom() {}, zoom() {}, reset() {} }] };

/** Read-only BPMN diagram (bpmn-js, loaded on first use). */
@Component({
  standalone: true,
  selector: 'ff-diagram',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ux4g-d-flex ux4g-flex-column ux4g-gap-y-xs">
      <div class="ux4g-d-flex ux4g-jc-between ux4g-ai-center ux4g-flex-wrap ux4g-gap-s">
        <p class="ux4g-body-xs-default ux4g-text-neutral-secondary">Drag to move the diagram. Use the buttons to zoom.</p>
        <div class="ux4g-d-flex ux4g-gap-x-2xs" role="group" aria-label="Diagram zoom">
          <button type="button" class="ux4g-icon-btn ux4g-icon-btn-text-primary ux4g-icon-btn-m" aria-label="Zoom out" (click)="zoomBy(0.8)">
            <span class="ux4g-icon-outlined" aria-hidden="true">zoom_out</span>
          </button>
          <button type="button" class="ux4g-icon-btn ux4g-icon-btn-text-primary ux4g-icon-btn-m" aria-label="Fit diagram to view" (click)="fit()">
            <span class="ux4g-icon-outlined" aria-hidden="true">fit_screen</span>
          </button>
          <button type="button" class="ux4g-icon-btn ux4g-icon-btn-text-primary ux4g-icon-btn-m" aria-label="Zoom in" (click)="zoomBy(1.25)">
            <span class="ux4g-icon-outlined" aria-hidden="true">zoom_in</span>
          </button>
        </div>
      </div>
      <div #canvas class="ff-canvas ux4g-radius-m ux4g-b-1 ux4g-border-control" role="img"
        aria-label="Workflow diagram. The same steps are listed in the Steps tab."></div>
      @if (error()) { <p class="ux4g-body-s-default ux4g-text-error">{{ error() }}</p> }
    </div>
  `,
})
export class DiagramComponent {
  readonly xml = input.required<string>();
  readonly themeKey = input(0);
  protected readonly error = signal<string | null>(null);
  private readonly container = viewChild.required<ElementRef<HTMLDivElement>>('canvas');
  private canvas: Canvas | null = null;
  private readonly rendered = signal(false);

  constructor() {
    afterNextRender(() => this.rendered.set(true));
    effect((onCleanup) => {
      if (!this.rendered()) return;
      const xml = this.xml();
      this.themeKey();
      const el = this.container().nativeElement;
      let cancelled = false;
      let destroy = () => {};
      onCleanup(() => { cancelled = true; this.canvas = null; destroy(); });

      import('bpmn-js/lib/NavigatedViewer').then(({ default: NavigatedViewer }) => {
        if (cancelled) return;
        const viewer = new NavigatedViewer({
          container: el,
          additionalModules: [noWheel],
          bpmnRenderer: {
            defaultFillColor: token('--ux4g-bg-neutral-elevated'),
            defaultStrokeColor: token('--ux4g-text-neutral-primary'),
            defaultLabelColor: token('--ux4g-text-neutral-primary'),
          },
        });
        const canvas = viewer.get('canvas') as Canvas;
        let imported = false;
        // Fit after layout settles, and again whenever the canvas changes size.
        const fit = () => { if (imported && !cancelled) { canvas.resized(); canvas.zoom('fit-viewport', 'auto'); } };
        const observer = new ResizeObserver(() => requestAnimationFrame(fit));
        observer.observe(el);
        destroy = () => { observer.disconnect(); viewer.destroy(); };
        this.canvas = canvas;
        viewer.importXML(xml)
          .then(() => { imported = true; this.error.set(null); requestAnimationFrame(fit); })
          .catch((e: unknown) => {
            if (cancelled) return;
            console.error('BPMN import failed', e);
            this.error.set('This diagram could not be drawn.');
          });
      });
    });
  }

  protected zoomBy(f: number) {
    const c = this.canvas;
    if (c) c.zoom(Math.min(4, Math.max(0.2, c.zoom() * f)));
  }

  protected fit() { this.canvas?.zoom('fit-viewport', 'auto'); }
}
