"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";

const GRID_SIZE = 32;

const PALETTE = [
  "#cc71a1",
  "#9053a1",
  "#284392",
  "#49a9ca",
  "#83d7b9",
  "#418b47",
  "#a1b238",
  "#ffd34c",
  "#e46c2c",
  "#c73e3e",
  "#ffffff",
  "#93a9a8",
  "#31424b",
  "#202949",
  "#5b3047",
  "#804d33",
  "#bf8662",
  "#e5b389",
  "#ffe6c4",
  "#b1aaa1",
  "#494741",
  "#000000",
];

type Tool = "pen" | "eraser" | "fill";

function createEmptyGrid(): string[][] {
  return Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => "#ffffff")
  );
}

function floodFill(
  grid: string[][],
  startX: number,
  startY: number,
  newColor: string
): string[][] {
  const newGrid = grid.map((row) => [...row]);
  const targetColor = newGrid[startY][startX];
  if (targetColor === newColor) return newGrid;

  const stack: [number, number][] = [[startX, startY]];
  while (stack.length > 0) {
    const [x, y] = stack.pop()!;
    if (x < 0 || x >= GRID_SIZE || y < 0 || y >= GRID_SIZE) continue;
    if (newGrid[y][x] !== targetColor) continue;
    newGrid[y][x] = newColor;
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return newGrid;
}

export default function DrawPage() {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [grid, setGrid] = useState<string[][]>(createEmptyGrid);
  const [history, setHistory] = useState<string[][][]>([]);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState("#000000");
  const [canSubmit, setCanSubmit] = useState(true);
  const [limitMsg, setLimitMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [cellSize, setCellSize] = useState(10);
  const isDrawingRef = useRef(false);
  const lastCellRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const name = localStorage.getItem("userName");
    if (!name) {
      router.push("/");
      return;
    }

    const deviceId = localStorage.getItem("deviceId");
    if (deviceId) {
      fetch(`/api/check-limit?deviceId=${encodeURIComponent(deviceId)}`)
        .then((r) => r.json())
        .then((data) => {
          if (!data.canSubmit) {
            setCanSubmit(false);
            if (data.reason === "banned") {
              setLimitMsg("This device has been banned.");
            } else {
              setLimitMsg(
                `Daily limit reached. Try again in ~${data.remainingHours} hour(s).`
              );
            }
          }
        })
        .catch(() => {});
    }
  }, [router]);

  // Match the bitmap to the displayed board while keeping each pixel cell square.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(([entry]) => {
      const pixels = entry.contentRect.width * (window.devicePixelRatio || 1);
      setCellSize(Math.max(1, Math.round(pixels / GRID_SIZE)));
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  // Render canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const totalSize = cellSize * GRID_SIZE;
    canvas.width = totalSize;
    canvas.height = totalSize;

    // Draw pixels
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        ctx.fillStyle = grid[y][x];
        ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
      }
    }

    // Draw grid lines
    ctx.strokeStyle = "#e0e0e0";
    ctx.lineWidth = 0.5 * totalSize / (canvas.clientWidth || totalSize);
    for (let i = 0; i <= GRID_SIZE; i++) {
      ctx.beginPath();
      ctx.moveTo(i * cellSize, 0);
      ctx.lineTo(i * cellSize, totalSize);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * cellSize);
      ctx.lineTo(totalSize, i * cellSize);
      ctx.stroke();
    }
  }, [grid, cellSize]);

  const getCellFromEvent = useCallback(
    (e: React.TouchEvent | React.MouseEvent) => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      let clientX: number, clientY: number;

      if ("touches" in e) {
        if (e.touches.length === 0) return null;
        clientX = e.touches[0].clientX;
        clientY = e.touches[0].clientY;
      } else {
        clientX = e.clientX;
        clientY = e.clientY;
      }

      const x = Math.floor(((clientX - rect.left) / rect.width) * GRID_SIZE);
      const y = Math.floor(((clientY - rect.top) / rect.height) * GRID_SIZE);

      if (x < 0 || x >= GRID_SIZE || y < 0 || y >= GRID_SIZE) return null;
      return { x, y };
    },
    []
  );

  const applyTool = useCallback(
    (x: number, y: number) => {
      if (tool === "fill") {
        setGrid((prev) => {
          const fillColor = color;
          return floodFill(prev, x, y, fillColor);
        });
      } else {
        const drawColor = tool === "eraser" ? "#ffffff" : color;
        setGrid((prev) => {
          const newGrid = prev.map((row) => [...row]);
          newGrid[y][x] = drawColor;
          return newGrid;
        });
      }
    },
    [tool, color]
  );

  const handlePointerDown = useCallback(
    (e: React.TouchEvent | React.MouseEvent) => {
      e.preventDefault();
      const cell = getCellFromEvent(e);
      if (!cell) return;

      // Save history for undo
      setHistory((prev) => [...prev.slice(-20), grid.map((r) => [...r])]);
      isDrawingRef.current = true;
      lastCellRef.current = cell;
      applyTool(cell.x, cell.y);
    },
    [getCellFromEvent, applyTool, grid]
  );

  const handlePointerMove = useCallback(
    (e: React.TouchEvent | React.MouseEvent) => {
      e.preventDefault();
      if (!isDrawingRef.current) return;
      if (tool === "fill") return; // fill only on tap
      const cell = getCellFromEvent(e);
      if (!cell) return;
      if (
        lastCellRef.current &&
        lastCellRef.current.x === cell.x &&
        lastCellRef.current.y === cell.y
      )
        return;
      lastCellRef.current = cell;
      applyTool(cell.x, cell.y);
    },
    [getCellFromEvent, applyTool, tool]
  );

  const handlePointerUp = useCallback(() => {
    isDrawingRef.current = false;
    lastCellRef.current = null;
  }, []);

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setGrid(prev);
  };

  const handleClear = () => {
    setHistory((prev) => [...prev.slice(-20), grid.map((r) => [...r])]);
    setGrid(createEmptyGrid());
  };

  const handleSubmit = async () => {
    if (submitting || !canSubmit) return;
    setSubmitting(true);

    const name = localStorage.getItem("userName") || "Anonymous";
    const deviceId = localStorage.getItem("deviceId") || "";

    try {
      const res = await fetch("/api/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, deviceId, pixels: grid }),
      });

      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Failed to submit");
        setSubmitting(false);
        return;
      }

      // Navigate to gallery
      router.push(`/gallery?focus=${data.tile.x},${data.tile.y}`);
    } catch {
      alert("Network error. Please try again.");
      setSubmitting(false);
    }
  };

  const totalSize = cellSize * GRID_SIZE;

  return (
    <div className="drawing-page flex flex-col bg-surface">
      {/* Top toolbar */}
      <div className="drawing-toolbar theme-toolbar z-10 bg-surface border-b border-line">
        <button
          onClick={() => router.push("/")}
          className="justify-self-start border border-line px-3 text-sm hover:border-ink"
        >
          ← Back
        </button>
        <div className="drawing-tools">
          <button
            onClick={() => setTool("pen")}
            className={`text-sm px-2 sm:px-3 border transition-colors ${
              tool === "pen"
                ? "bg-ink text-surface border-ink"
                : "border-line hover:border-ink"
            }`}
          >
            Pen
          </button>
          <button
            onClick={() => setTool("eraser")}
            className={`text-sm px-2 sm:px-3 border transition-colors ${
              tool === "eraser"
                ? "bg-ink text-surface border-ink"
                : "border-line hover:border-ink"
            }`}
          >
            Eraser
          </button>
          <button
            onClick={() => setTool("fill")}
            className={`text-sm px-2 sm:px-3 border transition-colors ${
              tool === "fill"
                ? "bg-ink text-surface border-ink"
                : "border-line hover:border-ink"
            }`}
          >
            Fill
          </button>
          <button
            onClick={handleUndo}
            disabled={history.length === 0}
            className="text-sm border border-line px-2 sm:px-3 hover:border-ink transition-colors disabled:opacity-30 shrink-0"
          >
            Undo
          </button>
          <button
            onClick={handleClear}
            className="text-sm border border-line px-2 sm:px-3 hover:border-ink transition-colors shrink-0"
          >
            Clear
          </button>
        </div>
      </div>

      <div className="drawing-workspace">
        <div className="drawing-stage">
          <canvas
            ref={canvasRef}
            width={totalSize}
            height={totalSize}
            className="drawing-canvas touch-draw"
            onMouseDown={handlePointerDown}
            onMouseMove={handlePointerMove}
            onMouseUp={handlePointerUp}
            onMouseLeave={handlePointerUp}
            onTouchStart={handlePointerDown}
            onTouchMove={handlePointerMove}
            onTouchEnd={handlePointerUp}
          />
        </div>

        <div className="drawing-controls">
          <div className="drawing-palette" role="group" aria-label="Tile colors">
            {PALETTE.map((c) => (
              <button
                key={c}
                aria-label={`Use color ${c}`}
                aria-pressed={color === c && tool !== "eraser"}
                onClick={() => {
                  setColor(c);
                  if (tool === "eraser") setTool("pen");
                }}
                className={`aspect-square w-full border-2 transition-transform ${
                  color === c && tool !== "eraser"
                    ? "border-ink scale-110"
                    : "border-line"
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>

          {!canSubmit ? (
            <div className="text-center text-sm text-muted py-2">{limitMsg}</div>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={submitting}
              className="w-full bg-ink text-surface py-3 text-sm font-medium disabled:opacity-50 hover:bg-emphasis transition-colors"
            >
              {submitting ? "Submitting…" : "Submit Tile"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
