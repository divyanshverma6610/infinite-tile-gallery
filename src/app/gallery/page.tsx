"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";

interface TileData {
  id: number;
  n: number;
  x: number;
  y: number;
  cx: number;
  cy: number;
  name: string;
  deviceId: string;
  createdAt: string;
  imageData: string;
}

const TILE_RENDER_SIZE = 32; // pixels per tile at zoom=1
const CHUNK_SIZE = 32; // tiles per chunk dimension

function GalleryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Camera state
  const cameraRef = useRef({ x: 0, y: 0, zoom: 4 }); // zoom=4 means each tile is 4*32=128px
  const tilesRef = useRef<Map<string, TileData>>(new Map());
  const loadedChunksRef = useRef<Set<string>>(new Set());
  const loadingChunksRef = useRef<Set<string>>(new Set());
  const tileImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const rafRef = useRef<number>(0);

  // Interaction state
  const interactionRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    startCamX: number;
    startCamY: number;
    pinching: boolean;
    pinchStartDist: number;
    pinchStartZoom: number;
    pinchCenterX: number;
    pinchCenterY: number;
  }>({
    dragging: false,
    startX: 0,
    startY: 0,
    startCamX: 0,
    startCamY: 0,
    pinching: false,
    pinchStartDist: 0,
    pinchStartZoom: 4,
    pinchCenterX: 0,
    pinchCenterY: 0,
  });

  const [selectedTile, setSelectedTile] = useState<TileData | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deviceIdRef = useRef<string>("");

  useEffect(() => {
    deviceIdRef.current = localStorage.getItem("deviceId") || "";
    const name = localStorage.getItem("userName");
    if (!name) {
      router.push("/");
      return;
    }

    // Check for focus param
    const focus = searchParams.get("focus");
    if (focus) {
      const [fx, fy] = focus.split(",").map(Number);
      if (!isNaN(fx) && !isNaN(fy)) {
        cameraRef.current.x = -fx * TILE_RENDER_SIZE;
        cameraRef.current.y = -fy * TILE_RENDER_SIZE;
      }
    }

    render();
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadChunk = useCallback(async (cx: number, cy: number) => {
    const key = `${cx},${cy}`;
    if (loadedChunksRef.current.has(key) || loadingChunksRef.current.has(key))
      return;
    loadingChunksRef.current.add(key);

    try {
      const res = await fetch(
        `/api/chunks?cx=${cx}&cy=${cy}&radius=0`
      );
      const data = await res.json();
      if (data.tiles) {
        for (const tile of data.tiles) {
          const tileKey = `${tile.x},${tile.y}`;
          tilesRef.current.set(tileKey, tile);

          // Preload image
          if (tile.imageData && !tileImagesRef.current.has(tileKey)) {
            const img = new Image();
            img.src = `data:image/png;base64,${tile.imageData}`;
            img.onload = () => {
              tileImagesRef.current.set(tileKey, img);
              render();
            };
          }
        }
      }
      loadedChunksRef.current.add(key);
    } catch {
      // Retry later
    } finally {
      loadingChunksRef.current.delete(key);
    }
  }, []);

  const render = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.scale(dpr, dpr);

      const cam = cameraRef.current;
      const tileSize = TILE_RENDER_SIZE * cam.zoom;

      // Read the current theme when painting the gallery around the original tiles.
      const colors = getComputedStyle(canvas);
      ctx.fillStyle = colors.getPropertyValue("--bg").trim();
      ctx.fillRect(0, 0, w, h);

      // Calculate visible range (in tile coords)
      const centerX = w / 2 + cam.x * cam.zoom;
      const centerY = h / 2 + cam.y * cam.zoom;

      const minTileX = Math.floor((0 - centerX) / tileSize) - 1;
      const maxTileX = Math.ceil((w - centerX) / tileSize) + 1;
      const minTileY = Math.floor((0 - centerY) / tileSize) - 1;
      const maxTileY = Math.ceil((h - centerY) / tileSize) + 1;

      // Determine needed chunks
      const minChunkX = Math.floor(minTileX / CHUNK_SIZE);
      const maxChunkX = Math.floor(maxTileX / CHUNK_SIZE);
      const minChunkY = Math.floor(minTileY / CHUNK_SIZE);
      const maxChunkY = Math.floor(maxTileY / CHUNK_SIZE);

      for (let ccx = minChunkX; ccx <= maxChunkX; ccx++) {
        for (let ccy = minChunkY; ccy <= maxChunkY; ccy++) {
          loadChunk(ccx, ccy);
        }
      }

      // Draw grid lines
      ctx.strokeStyle = colors.getPropertyValue("--grid-line").trim();
      ctx.lineWidth = 1;

      // Vertical lines
      for (let tx = minTileX; tx <= maxTileX; tx++) {
        const screenX = centerX + tx * tileSize;
        ctx.beginPath();
        ctx.moveTo(screenX, 0);
        ctx.lineTo(screenX, h);
        ctx.stroke();
      }

      // Horizontal lines
      for (let ty = minTileY; ty <= maxTileY; ty++) {
        const screenY = centerY + ty * tileSize;
        ctx.beginPath();
        ctx.moveTo(0, screenY);
        ctx.lineTo(w, screenY);
        ctx.stroke();
      }

      // Draw tiles
      ctx.imageSmoothingEnabled = false;
      for (let tx = minTileX; tx <= maxTileX; tx++) {
        for (let ty = minTileY; ty <= maxTileY; ty++) {
          const key = `${tx},${ty}`;
          const img = tileImagesRef.current.get(key);
          if (img && img.complete) {
            const screenX = centerX + tx * tileSize;
            const screenY = centerY + ty * tileSize;
            ctx.drawImage(img, screenX, screenY, tileSize, tileSize);
          }
        }
      }

      // Draw origin marker (subtle)
      if (cam.zoom > 1) {
        const originX = centerX;
        const originY = centerY;
        ctx.strokeStyle = colors.getPropertyValue("--line-dark").trim();
        ctx.lineWidth = 1;
        ctx.strokeRect(originX, originY, tileSize, tileSize);
      }
    });
  }, [loadChunk]);

  // Repaint the canvas when its size or theme changes.
  useEffect(() => {
    const observer = new MutationObserver(render);
    observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
    window.addEventListener("resize", render);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", render);
    };
  }, [render]);

  // Periodic render to catch loaded images
  useEffect(() => {
    const interval = setInterval(render, 500);
    return () => clearInterval(interval);
  }, [render]);

  // Mouse/touch handlers
  const handlePointerDown = useCallback(
    (e: React.MouseEvent) => {
      const inter = interactionRef.current;
      inter.dragging = true;
      inter.startX = e.clientX;
      inter.startY = e.clientY;
      inter.startCamX = cameraRef.current.x;
      inter.startCamY = cameraRef.current.y;
    },
    []
  );

  const handlePointerMove = useCallback(
    (e: React.MouseEvent) => {
      const inter = interactionRef.current;
      if (!inter.dragging) return;
      const dx = e.clientX - inter.startX;
      const dy = e.clientY - inter.startY;
      cameraRef.current.x = inter.startCamX + dx / cameraRef.current.zoom;
      cameraRef.current.y = inter.startCamY + dy / cameraRef.current.zoom;
      render();
    },
    [render]
  );

  const handlePointerUp = useCallback(
    (e: React.MouseEvent) => {
      const inter = interactionRef.current;
      const dx = Math.abs(e.clientX - inter.startX);
      const dy = Math.abs(e.clientY - inter.startY);
      inter.dragging = false;

      // Detect tap (small movement)
      if (dx < 5 && dy < 5) {
        handleTap(e.clientX, e.clientY);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const handleTouchStart = useCallback(
    (e: React.TouchEvent) => {
      e.preventDefault();
      const inter = interactionRef.current;

      if (e.touches.length === 2) {
        inter.pinching = true;
        inter.dragging = false;
        const dx = e.touches[1].clientX - e.touches[0].clientX;
        const dy = e.touches[1].clientY - e.touches[0].clientY;
        inter.pinchStartDist = Math.sqrt(dx * dx + dy * dy);
        inter.pinchStartZoom = cameraRef.current.zoom;
        inter.pinchCenterX =
          (e.touches[0].clientX + e.touches[1].clientX) / 2;
        inter.pinchCenterY =
          (e.touches[0].clientY + e.touches[1].clientY) / 2;
        return;
      }

      inter.dragging = true;
      inter.pinching = false;
      inter.startX = e.touches[0].clientX;
      inter.startY = e.touches[0].clientY;
      inter.startCamX = cameraRef.current.x;
      inter.startCamY = cameraRef.current.y;
    },
    []
  );

  const handleTouchMove = useCallback(
    (e: React.TouchEvent) => {
      e.preventDefault();
      const inter = interactionRef.current;

      if (inter.pinching && e.touches.length === 2) {
        const dx = e.touches[1].clientX - e.touches[0].clientX;
        const dy = e.touches[1].clientY - e.touches[0].clientY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const scale = dist / inter.pinchStartDist;
        cameraRef.current.zoom = Math.max(
          0.5,
          Math.min(16, inter.pinchStartZoom * scale)
        );
        render();
        return;
      }

      if (!inter.dragging || e.touches.length !== 1) return;
      const ddx = e.touches[0].clientX - inter.startX;
      const ddy = e.touches[0].clientY - inter.startY;
      cameraRef.current.x = inter.startCamX + ddx / cameraRef.current.zoom;
      cameraRef.current.y = inter.startCamY + ddy / cameraRef.current.zoom;
      render();
    },
    [render]
  );

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      const inter = interactionRef.current;

      if (e.touches.length === 0 && !inter.pinching) {
        const ct = e.changedTouches[0];
        const dx = Math.abs(ct.clientX - inter.startX);
        const dy = Math.abs(ct.clientY - inter.startY);
        if (dx < 10 && dy < 10) {
          handleTap(ct.clientX, ct.clientY);
        }
      }

      if (e.touches.length < 2) {
        inter.pinching = false;
      }
      if (e.touches.length === 0) {
        inter.dragging = false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? 0.9 : 1.1;
      cameraRef.current.zoom = Math.max(
        0.5,
        Math.min(16, cameraRef.current.zoom * delta)
      );
      render();
    },
    [render]
  );

  const handleTap = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cam = cameraRef.current;
    const tileSize = TILE_RENDER_SIZE * cam.zoom;
    const centerX = rect.width / 2 + cam.x * cam.zoom;
    const centerY = rect.height / 2 + cam.y * cam.zoom;

    const tileX = Math.floor((clientX - rect.left - centerX) / tileSize);
    const tileY = Math.floor((clientY - rect.top - centerY) / tileSize);

    const key = `${tileX},${tileY}`;
    const tile = tilesRef.current.get(key);
    if (tile) {
      setSelectedTile(tile);
    } else {
      setSelectedTile(null);
    }
  }, []);

  const handleDelete = async () => {
    if (!selectedTile || deleting) return;
    if (!confirm("Delete this tile?")) return;
    setDeleting(true);

    try {
      const res = await fetch(`/api/tiles/${selectedTile.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId: deviceIdRef.current }),
      });
      const data = await res.json();
      if (res.ok) {
        // Remove from local cache
        const key = `${selectedTile.x},${selectedTile.y}`;
        tilesRef.current.delete(key);
        tileImagesRef.current.delete(key);
        setSelectedTile(null);
        render();
      } else {
        alert(data.error || "Failed to delete");
      }
    } catch {
      alert("Network error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="h-dvh w-full overflow-hidden relative no-overscroll">
      {/* Top bar */}
      <div className="theme-toolbar absolute top-0 left-0 right-0 z-10 gap-2 flex items-center justify-between px-3 py-2 bg-surface/90 border-b border-line">
        <button
          onClick={() => router.push("/")}
          className="min-h-10 shrink-0 text-sm border border-line px-2 sm:px-3 py-1.5 hover:border-ink transition-colors bg-surface"
        >
          ← Home
        </button>
        <span className="text-center text-xs sm:text-sm text-muted font-medium">
          Infinite Tile Gallery
        </span>
        <button
          onClick={() => router.push("/draw")}
          className="min-h-10 shrink-0 text-sm bg-ink text-surface px-2 sm:px-3 py-1.5 hover:bg-emphasis transition-colors"
        >
          + Draw
        </button>
      </div>

      {/* Canvas */}
      <canvas
        ref={canvasRef}
        className="w-full h-full touch-draw cursor-grab active:cursor-grabbing"
        onMouseDown={handlePointerDown}
        onMouseMove={handlePointerMove}
        onMouseUp={handlePointerUp}
        onMouseLeave={() => {
          interactionRef.current.dragging = false;
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onWheel={handleWheel}
      />

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-end sm:flex-row-reverse sm:justify-between sm:p-4">
        {/* Zoom controls */}
        <div className="pointer-events-auto flex gap-1 mx-3 mb-3 sm:m-0 sm:flex-col">
          <button
            aria-label="Zoom in"
            onClick={() => {
              cameraRef.current.zoom = Math.min(16, cameraRef.current.zoom * 1.3);
              render();
            }}
            className="w-11 h-11 bg-surface border border-line flex items-center justify-center text-lg hover:border-ink transition-colors"
          >
            +
          </button>
          <button
            aria-label="Zoom out"
            onClick={() => {
              cameraRef.current.zoom = Math.max(
                0.5,
                cameraRef.current.zoom * 0.7
              );
              render();
            }}
            className="w-11 h-11 bg-surface border border-line flex items-center justify-center text-lg hover:border-ink transition-colors"
          >
            −
          </button>
          <button
            onClick={() => {
              cameraRef.current = { x: 0, y: 0, zoom: 4 };
              render();
            }}
            className="w-11 h-11 bg-surface border border-line flex items-center justify-center text-xs hover:border-ink transition-colors"
            aria-label="Reset view"
            title="Reset view"
          >
            ⌂
          </button>
        </div>

        {/* Selected tile popover */}
        {selectedTile && (
          <div className="pointer-events-auto w-full max-h-[55dvh] overflow-y-auto bg-surface border-t border-line p-4 sm:w-96 sm:border animate-slide-up">
            <div className="max-w-md mx-auto">
              <div className="flex items-start gap-3">
                <div className="w-16 h-16 border border-line shrink-0">
                  {selectedTile.imageData && (
                    <img
                      src={`data:image/png;base64,${selectedTile.imageData}`}
                      alt="Tile"
                      className="w-full h-full"
                      style={{ imageRendering: "pixelated" }}
                    />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium wrap-anywhere">{selectedTile.name}</div>
                  <div className="text-xs text-muted mt-0.5">
                    Position: ({selectedTile.x}, {selectedTile.y})
                  </div>
                  <div className="text-xs text-muted">
                    {new Date(selectedTile.createdAt).toLocaleDateString()} at{" "}
                    {new Date(selectedTile.createdAt).toLocaleTimeString()}
                  </div>
                </div>
                <button
                  onClick={() => setSelectedTile(null)}
                  aria-label="Close tile details"
                  className="size-11 text-muted hover:text-ink text-lg shrink-0"
                >
                  ✕
                </button>
              </div>
              {selectedTile.deviceId === deviceIdRef.current && (
                <button
                  onClick={handleDelete}
                  disabled={deleting}
                  className="mt-3 w-full border border-ink text-ink py-2 text-xs font-medium hover:bg-ink hover:text-surface transition-colors disabled:opacity-50"
                >
                  {deleting ? "Deleting…" : "Delete My Tile"}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <style jsx>{`
        @keyframes slideUp {
          from {
            transform: translateY(100%);
          }
          to {
            transform: translateY(0);
          }
        }
        .animate-slide-up {
          animation: slideUp 0.2s ease-out;
        }
      `}</style>
    </div>
  );
}

export default function GalleryPage() {
  return (
    <Suspense
      fallback={
        <div className="h-dvh w-full flex items-center justify-center text-muted">
          Loading gallery…
        </div>
      }
    >
      <GalleryContent />
    </Suspense>
  );
}
