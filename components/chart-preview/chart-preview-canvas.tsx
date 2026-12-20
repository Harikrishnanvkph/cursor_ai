"use client"

import React, { RefObject, useState } from "react"
import ChartGenerator from "@/lib/chart_generator"
import { parseDimension } from "@/lib/utils/dimension-utils"
import { DecorationShapeRenderer } from "@/components/decorations/DecorationShapeRenderer"
import { useDecorationStore } from "@/lib/stores/decoration-store"
import { useLiveChartBindingContext } from "@/lib/data-binding"
import { CanvasOverlayProvider } from "@/components/shared/canvas-overlay-context"
import { cn } from "@/lib/utils"

interface ChartPreviewCanvasProps {
    chartContainerRef: RefObject<HTMLDivElement>;
    chartConfig: any;
    elevatedArtboard?: boolean;
    zoomPan: {
        zoom: number;
        panMode: boolean;
        isDragging: boolean;
        panOffset: { x: number; y: number };
        handleMouseDown: (e: React.MouseEvent) => void;
        handleMouseMove: (e: React.MouseEvent) => void;
        handleMouseUp: () => void;
        attachTouchHandlers?: (container: HTMLElement | null) => () => void;
    };
}

/**
 * The chart canvas area — handles both responsive (fills container) and
 * fixed-dimension modes, wraps <ChartGenerator/> with zoom/pan support.
 */
export const ChartPreviewCanvas = React.memo(({
    chartContainerRef,
    chartConfig,
    elevatedArtboard = false,
    zoomPan,
}: ChartPreviewCanvasProps) => {
    const { zoom, panMode, isDragging, panOffset, handleMouseDown } = zoomPan;
    const decorationShapes = useDecorationStore(s => s.shapes);
    const hasDecorations = decorationShapes.length > 0;
    const drawingMode = useDecorationStore(s => s.drawingMode);
    const liveBindingContext = useLiveChartBindingContext();

    // Track container dimensions for DecorationShapeRenderer
    const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
    const [overlayEl, setOverlayEl] = useState<HTMLDivElement | null>(null);
    const containerRef = React.useRef<HTMLDivElement>(null);

    React.useLayoutEffect(() => {
        const el = chartContainerRef.current;
        if (!el) return;
        
        // Synchronously set the initial size before the browser paints to prevent 1-frame jumping
        setContainerSize({ width: el.clientWidth, height: el.clientHeight });

        const observer = new ResizeObserver(entries => {
            for (const entry of entries) {
                setContainerSize({ width: entry.contentRect.width, height: entry.contentRect.height });
            }
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, [chartContainerRef]);

    const isResponsive = false;
    const chartWidth = parseDimension(chartConfig?.width, 800);
    const chartHeight = parseDimension(chartConfig?.height, 600);

    if (isResponsive) {
        const rWidth = containerSize.width || 800;
        const rHeight = containerSize.height || 600;
        const displayWidth = Math.round(rWidth * zoom);
        const displayHeight = Math.round(rHeight * zoom);
        const exactScale = rWidth > 0 ? displayWidth / rWidth : zoom;

        return (
            <div
                className="absolute inset-0"
                style={{
                    backgroundColor: 'transparent',
                    width: '100%',
                    height: '100%',
                    top: 0, left: 0, right: 0, bottom: 0,
                    touchAction: panMode ? 'none' : 'manipulation'  // Prevent browser pinch-zoom on this area while allowing taps when panMode is off
                }}
            >
                {/* Background layer for dragging (only in pan mode) */}
                {panMode && (
                    <div
                        className="absolute inset-0"
                        style={{ cursor: isDragging ? 'grabbing' : 'grab', zIndex: 1 }}
                        onMouseDown={handleMouseDown}
                    />
                )}

                {/* Chart Area */}
                <div
                    className="absolute inset-0"
                    style={{
                        width: '100%', height: '100%',
                        top: 0, left: 0, right: 0, bottom: 0,
                        transform: isDragging
                            ? `translate3d(${Math.round((rWidth - displayWidth) / 2) + Math.round(panOffset.x)}px, ${Math.round((rHeight - displayHeight) / 2) + Math.round(panOffset.y)}px, 0px) scale(${exactScale})`
                            : `translate(${Math.round((rWidth - displayWidth) / 2) + Math.round(panOffset.x)}px, ${Math.round((rHeight - displayHeight) / 2) + Math.round(panOffset.y)}px) scale(${exactScale})`,
                        transformOrigin: 'top left',
                        willChange: isDragging ? 'transform' : 'auto',
                        backfaceVisibility: isDragging ? 'hidden' : 'visible',
                        WebkitBackfaceVisibility: isDragging ? 'hidden' : 'visible',
                        zIndex: 10,
                        cursor: panMode ? (isDragging ? 'grabbing' : 'grab') : 'default',
                        pointerEvents: 'auto'
                    }}
                    onMouseDown={panMode ? handleMouseDown : undefined}
                >
                    <div
                        className="absolute inset-0"
                        style={{
                            width: '100%', height: '100%',
                            top: 0, left: 0, right: 0, bottom: 0,
                            pointerEvents: panMode ? 'none' : 'auto',
                            userSelect: panMode ? 'none' : 'auto',
                            WebkitUserSelect: panMode ? 'none' : 'auto'
                        }}
                        onMouseDown={(e) => {
                            if (panMode) { handleMouseDown(e as any); e.preventDefault(); e.stopPropagation(); }
                            else { e.stopPropagation(); }
                        }}
                        onDragStart={(e) => { if (panMode) e.preventDefault(); }}
                    >
                        <div
                            ref={containerRef}
                            className="absolute inset-0"
                            style={{ width: '100%', height: '100%', top: 0, left: 0, right: 0, bottom: 0, pointerEvents: panMode ? 'none' : 'auto' }}
                        >
                            <ChartGenerator 
                                devicePixelRatioMultiplier={exactScale >= 1 ? Math.min(4, Math.ceil(exactScale)) : 1.0} 
                                responsiveWidth={rWidth}
                                responsiveHeight={rHeight}
                            />
                        </div>
                        {/* Decoration Shapes Layer (chart mode) */}
                        {(hasDecorations || drawingMode) && containerSize.width > 0 && (
                            <DecorationShapeRenderer
                                containerWidth={containerSize.width}
                                containerHeight={containerSize.height}
                                panMode={panMode}
                                zoom={zoom}
                                bindingContext={liveBindingContext}
                            />
                        )}
                    </div>
                </div>
            </div>
        );
    }

    // Non-responsive mode: fixed dimensions with CSS scale wrapper
    const cWidth = containerSize.width || chartContainerRef.current?.clientWidth || 800;
    const cHeight = containerSize.height || chartContainerRef.current?.clientHeight || 600;
    const padding = 40;
    const availableWidth = Math.max(10, cWidth - padding);
    const availableHeight = Math.max(10, cHeight - padding);
    
    const scaleX = availableWidth / chartWidth;
    const scaleY = availableHeight / chartHeight;
    const baseScale = Math.min(scaleX, scaleY, 1.0); // Never scale UP above 100%
    const finalScale = baseScale * zoom;

    const displayWidth = Math.round(chartWidth * finalScale);
    const displayHeight = Math.round(chartHeight * finalScale);
    const exactScale = displayWidth / chartWidth;

    return (
        <div
            className="relative flex-shrink-0"
            style={{
                width: displayWidth,
                height: displayHeight,
                margin: 'auto', // This centers it if the parent has flex
                backgroundColor: 'transparent',
                touchAction: panMode ? 'none' : 'manipulation'  // Prevent browser pinch-zoom on this area while allowing taps when panMode is off
            }}
        >
            {/* Background layer for dragging (only in pan mode) */}
            {panMode && (
                <div
                    className="absolute inset-0"
                    style={{ cursor: isDragging ? 'grabbing' : 'grab', zIndex: 1 }}
                    onMouseDown={handleMouseDown}
                />
            )}

            {/* Chart Area */}
            <div
                className={cn(
                    "absolute top-0 left-0",
                    elevatedArtboard && "shadow-[0_4px_20px_-2px_rgba(15,23,42,0.08),0_1px_3px_0_rgba(15,23,42,0.04)] ring-1 ring-slate-900/[0.04]"
                )}
                style={{
                    width: `${chartWidth}px`,
                    height: `${chartHeight}px`,
                    transform: isDragging
                        ? `translate3d(${Math.round(panOffset.x)}px, ${Math.round(panOffset.y)}px, 0px) scale(${exactScale})`
                        : `translate(${Math.round(panOffset.x)}px, ${Math.round(panOffset.y)}px) scale(${exactScale})`,
                    transformOrigin: 'top left',
                    willChange: isDragging ? 'transform' : 'auto',
                    backfaceVisibility: isDragging ? 'hidden' : 'visible',
                    WebkitBackfaceVisibility: isDragging ? 'hidden' : 'visible',
                    zIndex: 10,
                    cursor: panMode ? (isDragging ? 'grabbing' : 'grab') : 'default',
                    pointerEvents: 'auto'
                }}
                onMouseDown={panMode ? handleMouseDown : undefined}
            >
                <div
                    className="w-full h-full"
                    style={{
                        pointerEvents: panMode ? 'none' : 'auto',
                        userSelect: panMode ? 'none' : 'auto',
                        WebkitUserSelect: panMode ? 'none' : 'auto'
                    }}
                    onMouseDown={(e) => {
                        if (panMode) { handleMouseDown(e as any); e.preventDefault(); e.stopPropagation(); }
                        else { e.stopPropagation(); }
                    }}
                    onDragStart={(e) => { if (panMode) e.preventDefault(); }}
                >
                    <div 
                        ref={containerRef} 
                        className="w-full h-full"
                        style={{ 
                            width: '100%',
                            height: '100%',
                            position: 'relative',
                            pointerEvents: panMode ? 'none' : 'auto' 
                        }}
                    >
                        <ChartGenerator 
                            devicePixelRatioMultiplier={exactScale >= 1 ? Math.min(4, Math.ceil(exactScale)) : 1.0} 
                            responsiveWidth={chartWidth}
                            responsiveHeight={chartHeight}
                        />
                        {/* Decoration Shapes Layer (chart mode, fixed dimensions) */}
                        {(hasDecorations || drawingMode) && (
                            <CanvasOverlayProvider container={overlayEl} scale={exactScale}>
                                <DecorationShapeRenderer
                                    containerWidth={chartWidth}
                                    containerHeight={chartHeight}
                                    panMode={panMode}
                                    zoom={exactScale}
                                    bindingContext={liveBindingContext}
                                />
                            </CanvasOverlayProvider>
                        )}
                    </div>
                </div>
            </div>
            {/* Unscaled 1:1 screen-space portal target for decoration toolbars */}
            <div
                ref={setOverlayEl}
                data-export-ignore="true"
                className="absolute pointer-events-none z-[60]"
                style={{
                    left: Math.round(panOffset.x),
                    top: Math.round(panOffset.y),
                    width: displayWidth,
                    height: displayHeight,
                }}
            />
        </div>
    );
});
