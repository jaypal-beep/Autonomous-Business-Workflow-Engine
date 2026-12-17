import { useEffect, useRef, useState } from 'react';
import NavigatedViewer from 'bpmn-js/lib/NavigatedViewer';
import 'bpmn-js/dist/assets/diagram-js.css';
import 'bpmn-js/dist/assets/bpmn-js.css';

type Canvas = { resized: () => void; zoom: { (z: 'fit-viewport', c: 'auto'): void; (): number; (z: number): void } };

/** Reads a UX4G semantic token's resolved colour, so the diagram follows light/dark theme without raw hex. */
function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** The mouse wheel scrolls the page, not the diagram (bpmn-js pans on wheel by default, which traps page scroll). */
const noWheel = { zoomScroll: ['value', { toggle() {}, scroll() {}, stepZoom() {}, zoom() {}, reset() {} }] };

export function Diagram({ xml, themeKey }: { xml: string; themeKey: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<Canvas | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const viewer = new NavigatedViewer({
      container: ref.current,
      additionalModules: [noWheel],
      bpmnRenderer: {
        defaultFillColor: token('--ux4g-bg-neutral-elevated'),
        defaultStrokeColor: token('--ux4g-text-neutral-primary'),
        defaultLabelColor: token('--ux4g-text-neutral-primary'),
      },
    });
    let cancelled = false;
    let imported = false;
    const canvas = viewer.get('canvas') as Canvas;
    canvasRef.current = canvas;
    // Fit after layout settles, and again whenever the canvas changes size.
    const fit = () => { if (imported && !cancelled) { canvas.resized(); canvas.zoom('fit-viewport', 'auto'); } };
    const observer = new ResizeObserver(() => requestAnimationFrame(fit));
    observer.observe(ref.current);
    setError(null);
    viewer.importXML(xml)
      .then(() => { imported = true; requestAnimationFrame(fit); })
      .catch((e: unknown) => {
        if (cancelled) return; // effect was cleaned up (e.g. React StrictMode re-run): not a real failure
        console.error('BPMN import failed', e);
        setError('This diagram could not be drawn.');
      });
    return () => { cancelled = true; canvasRef.current = null; observer.disconnect(); viewer.destroy(); };
  }, [xml, themeKey]);

  const zoomBy = (f: number) => { const c = canvasRef.current; if (c) c.zoom(Math.min(4, Math.max(0.2, c.zoom() * f))); };
  const fit = () => canvasRef.current?.zoom('fit-viewport', 'auto');

  return (
    <div className="ux4g-d-flex ux4g-flex-column ux4g-gap-y-xs">
      <div className="ux4g-d-flex ux4g-jc-between ux4g-ai-center ux4g-flex-wrap ux4g-gap-s">
        <p className="ux4g-body-xs-default ux4g-text-neutral-secondary">Drag to move the diagram. Use the buttons to zoom.</p>
        <div className="ux4g-d-flex ux4g-gap-x-2xs" role="group" aria-label="Diagram zoom">
          <button type="button" className="ux4g-icon-btn ux4g-icon-btn-text-primary ux4g-icon-btn-m" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.25)}>
            <span className="ux4g-icon-outlined" aria-hidden="true">zoom_out</span>
          </button>
          <button type="button" className="ux4g-icon-btn ux4g-icon-btn-text-primary ux4g-icon-btn-m" aria-label="Fit diagram to view" onClick={fit}>
            <span className="ux4g-icon-outlined" aria-hidden="true">fit_screen</span>
          </button>
          <button type="button" className="ux4g-icon-btn ux4g-icon-btn-text-primary ux4g-icon-btn-m" aria-label="Zoom in" onClick={() => zoomBy(1.25)}>
            <span className="ux4g-icon-outlined" aria-hidden="true">zoom_in</span>
          </button>
        </div>
      </div>
      <div ref={ref} className="ff-canvas ux4g-radius-m ux4g-b-1 ux4g-border-control" role="img"
        aria-label="Workflow diagram. The same steps are listed in the Steps tab." />
      {error && <p className="ux4g-body-s-default ux4g-text-error">{error}</p>}
    </div>
  );
}
