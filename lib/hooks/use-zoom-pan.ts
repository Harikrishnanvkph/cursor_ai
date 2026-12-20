import { useState, useEffect, useCallback, useRef, useMemo, type SetStateAction } from "react"

/**
 * Calculate the distance between two touch points.
 */
function getTouchDistance(t1: Touch, t2: Touch): number {
    const dx = t1.clientX - t2.clientX;
    const dy = t1.clientY - t2.clientY;
    return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Manages zoom level and pan (drag) state for the chart preview canvas.
 * Supports both mouse-based and touch-based (pinch-to-zoom) interactions.
 */
export function useZoomPan() {
    const [zoom, setZoom] = useState(1);
    const [panMode, setPanMode] = useState(false);
    const [isDragging, setIsDragging] = useState(false);
    const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
    const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });

    // Refs for touch interaction tracking (avoiding stale closure issues)
    const touchStateRef = useRef({
        // The live values synced from state
        currentZoom: 1,
        currentPanOffset: { x: 0, y: 0 },
        panMode: false,

        // Captured snapshots at the moment of touchstart
        initialZoom: 1,
        initialDistance: 0,
        initialPanOffset: { x: 0, y: 0 },
        touchStartPos: { x: 0, y: 0 },

        // Active gesture flags
        isPinching: false,
        isPanning: false,
    });

    // Keep touchStateRef in sync with current zoom, panOffset, and panMode synchronously
    touchStateRef.current.currentZoom = zoom;
    touchStateRef.current.currentPanOffset = panOffset;
    touchStateRef.current.panMode = panMode;

    // RAF batching refs to prevent main-thread lag on 60/120Hz touchmove events
    const pendingPanRef = useRef({ x: 0, y: 0 });
    const panRafIdRef = useRef<number | null>(null);
    const pendingZoomRef = useRef(1);
    const zoomRafIdRef = useRef<number | null>(null);
    const isDraggingRef = useRef(false);
    isDraggingRef.current = isDragging;

    const setPanOffsetSynced = useCallback((value: SetStateAction<{ x: number; y: number }>) => {
        if (panRafIdRef.current !== null) {
            cancelAnimationFrame(panRafIdRef.current);
            panRafIdRef.current = null;
        }
        setPanOffset((prev) => {
            const next = typeof value === 'function' ? value(prev) : value;
            pendingPanRef.current = next;
            return next;
        });
    }, []);

    const setZoomSynced = useCallback((value: SetStateAction<number>) => {
        if (zoomRafIdRef.current !== null) {
            cancelAnimationFrame(zoomRafIdRef.current);
            zoomRafIdRef.current = null;
        }
        setZoom((prev) => {
            const next = typeof value === 'function' ? value(prev) : value;
            pendingZoomRef.current = next;
            return next;
        });
    }, []);

    const schedulePanUpdate = useCallback((newOffset: { x: number; y: number }) => {
        pendingPanRef.current = newOffset;
        if (panRafIdRef.current === null) {
            panRafIdRef.current = requestAnimationFrame(() => {
                setPanOffset(pendingPanRef.current);
                panRafIdRef.current = null;
            });
        }
    }, []);

    const flushPanUpdate = useCallback(() => {
        if (panRafIdRef.current !== null) {
            cancelAnimationFrame(panRafIdRef.current);
            panRafIdRef.current = null;
        }
        setPanOffset(pendingPanRef.current);
    }, []);

    const scheduleZoomUpdate = useCallback((newZoom: number) => {
        pendingZoomRef.current = newZoom;
        if (zoomRafIdRef.current === null) {
            zoomRafIdRef.current = requestAnimationFrame(() => {
                setZoom(pendingZoomRef.current);
                zoomRafIdRef.current = null;
            });
        }
    }, []);

    const flushZoomUpdate = useCallback(() => {
        if (zoomRafIdRef.current !== null) {
            cancelAnimationFrame(zoomRafIdRef.current);
            zoomRafIdRef.current = null;
        }
        setZoom(pendingZoomRef.current);
    }, []);

    // Cleanup pending animation frames on unmount
    useEffect(() => {
        return () => {
            if (panRafIdRef.current !== null) cancelAnimationFrame(panRafIdRef.current);
            if (zoomRafIdRef.current !== null) cancelAnimationFrame(zoomRafIdRef.current);
        };
    }, []);

    const handleZoomIn = useCallback(() => {
        setZoom(prev => Math.min(prev + 0.1, 5));
    }, []);

    const handleZoomOut = useCallback(() => {
        setZoom(prev => Math.max(prev - 0.1, 0.1));
    }, []);

    const handleResetZoom = useCallback(() => {
        setZoomSynced(1);
        setPanOffsetSynced({ x: 0, y: 0 });
    }, [setZoomSynced, setPanOffsetSynced]);

    const handleMouseDown = useCallback((e: React.MouseEvent) => {
        if (!panMode) return;
        isDraggingRef.current = true;
        setIsDragging(true);
        setDragStart({
            x: e.clientX - panOffset.x,
            y: e.clientY - panOffset.y
        });
        e.preventDefault();
        e.stopPropagation();
    }, [panMode, panOffset]);

    const handleMouseMove = useCallback((e: React.MouseEvent) => {
        if (isDraggingRef.current) {
            schedulePanUpdate({
                x: e.clientX - dragStart.x,
                y: e.clientY - dragStart.y
            });
            e.preventDefault();
        }
    }, [dragStart, schedulePanUpdate]);

    const handleMouseUp = useCallback(() => {
        if (!isDraggingRef.current) return;
        isDraggingRef.current = false;
        flushPanUpdate();
        setIsDragging(false);
    }, [flushPanUpdate]);

    // Handle mouse move globally while dragging
    useEffect(() => {
        if (!isDragging) return;

        const handleGlobalMouseMove = (e: MouseEvent) => {
            schedulePanUpdate({
                x: e.clientX - dragStart.x,
                y: e.clientY - dragStart.y
            });
        };

        const handleGlobalMouseUp = () => {
            if (!isDraggingRef.current) return;
            isDraggingRef.current = false;
            flushPanUpdate();
            setIsDragging(false);
        };

        window.addEventListener('mousemove', handleGlobalMouseMove);
        window.addEventListener('mouseup', handleGlobalMouseUp);

        return () => {
            window.removeEventListener('mousemove', handleGlobalMouseMove);
            window.removeEventListener('mouseup', handleGlobalMouseUp);
        };
    }, [isDragging, dragStart, schedulePanUpdate, flushPanUpdate]);

    /**
     * Attach pinch-to-zoom and single-finger pan touch handlers to a container element.
     * Call this inside a useEffect with the container ref.
     *
     * - Two-finger pinch: zooms in/out (always active)
     * - Single-finger drag: pans the canvas ONLY when panMode is enabled (pan icon clicked)
     * - When panMode is off: single-finger touch passes through naturally for chart interactions (tap slice, bar, tooltip, etc.)
     */
    const attachTouchHandlers = useCallback((container: HTMLElement | null) => {
        if (!container) return () => {};

        const state = touchStateRef.current;

        const handleTouchStart = (e: TouchEvent) => {
            if (e.touches.length === 2) {
                // Two-finger pinch-to-zoom
                e.preventDefault();
                state.isPinching = true;
                state.isPanning = false;
                state.initialDistance = getTouchDistance(e.touches[0], e.touches[1]);
                state.initialZoom = state.currentZoom;
            } else if (e.touches.length === 1) {
                if (state.panMode) {
                    // Single-finger panning ONLY when panMode is explicitly active
                    e.preventDefault();
                    state.isPanning = true;
                    state.isPinching = false;
                    state.touchStartPos = {
                        x: e.touches[0].clientX,
                        y: e.touches[0].clientY,
                    };
                    state.initialPanOffset = { ...state.currentPanOffset };
                    setIsDragging(true);
                } else {
                    // In normal mode: DO NOT preventDefault and DO NOT pan!
                    // Allows clicks, taps, tooltips, and data selections to function smoothly
                    state.isPanning = false;
                    state.isPinching = false;
                }
            }
        };

        const handleTouchMove = (e: TouchEvent) => {
            if (state.isPinching && e.touches.length === 2) {
                e.preventDefault();
                const currentDistance = getTouchDistance(e.touches[0], e.touches[1]);
                if (state.initialDistance > 0) {
                    const scale = currentDistance / state.initialDistance;
                    const newZoom = Math.min(Math.max(state.initialZoom * scale, 0.1), 5);
                    scheduleZoomUpdate(newZoom);
                }
            } else if (state.isPanning && state.panMode && e.touches.length === 1) {
                e.preventDefault();
                const dx = e.touches[0].clientX - state.touchStartPos.x;
                const dy = e.touches[0].clientY - state.touchStartPos.y;
                schedulePanUpdate({
                    x: state.initialPanOffset.x + dx,
                    y: state.initialPanOffset.y + dy,
                });
            }
        };

        const handleTouchEnd = (e: TouchEvent) => {
            if (state.isPinching && e.touches.length < 2) {
                state.isPinching = false;
                flushZoomUpdate();
            }
            if (state.isPanning && e.touches.length === 0) {
                state.isPanning = false;
                flushPanUpdate();
                setIsDragging(false);
            }
        };

        // Use { passive: false } so we can call preventDefault() when panning/pinching
        container.addEventListener('touchstart', handleTouchStart, { passive: false });
        container.addEventListener('touchmove', handleTouchMove, { passive: false });
        container.addEventListener('touchend', handleTouchEnd, { passive: false });
        container.addEventListener('touchcancel', handleTouchEnd, { passive: false });

        return () => {
            container.removeEventListener('touchstart', handleTouchStart);
            container.removeEventListener('touchmove', handleTouchMove);
            container.removeEventListener('touchend', handleTouchEnd);
            container.removeEventListener('touchcancel', handleTouchEnd);
        };
    }, [scheduleZoomUpdate, flushZoomUpdate, schedulePanUpdate, flushPanUpdate, setIsDragging]);

    return useMemo(() => ({
        zoom,
        panMode,
        isDragging,
        panOffset,
        dragStart,
        setZoom: setZoomSynced,
        setPanMode,
        setPanOffset: setPanOffsetSynced,
        handleZoomIn,
        handleZoomOut,
        handleResetZoom,
        handleMouseDown,
        handleMouseMove,
        handleMouseUp,
        attachTouchHandlers,
    }), [
        zoom,
        panMode,
        isDragging,
        panOffset,
        dragStart,
        setZoomSynced,
        setPanOffsetSynced,
        handleZoomIn,
        handleZoomOut,
        handleResetZoom,
        handleMouseDown,
        handleMouseMove,
        handleMouseUp,
        attachTouchHandlers,
    ]);
}
