"use client";

import { useState, useEffect, useCallback } from "react";

interface AdminTile {
  id: number;
  n: number;
  x: number;
  y: number;
  name: string;
  deviceId: string;
  createdAt: string;
  status: string;
  imageData: string;
}

export default function AdminPage() {
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  const [tiles, setTiles] = useState<AdminTile[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [tilesLoading, setTilesLoading] = useState(false);

  const [banDeviceId, setBanDeviceId] = useState("");
  const [banReason, setBanReason] = useState("");
  const [actionMsg, setActionMsg] = useState("");

  // Edit position state
  const [editingTile, setEditingTile] = useState<AdminTile | null>(null);
  const [editX, setEditX] = useState("");
  const [editY, setEditY] = useState("");
  const [editLoading, setEditLoading] = useState(false);

  // Repack state
  const [repacking, setRepacking] = useState(false);

  useEffect(() => {
    checkAuth();
  }, []);

  const checkAuth = async () => {
    try {
      const res = await fetch("/api/admin/check");
      const data = await res.json();
      setAuthenticated(data.authenticated);
      if (data.authenticated) {
        loadTiles();
      }
    } catch {
      // Not authenticated
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setLoginLoading(true);

    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (res.ok) {
        setAuthenticated(true);
        loadTiles();
      } else {
        setLoginError(data.error || "Login failed");
      }
    } catch {
      setLoginError("Network error");
    } finally {
      setLoginLoading(false);
    }
  };

  const loadTiles = useCallback(
    async (p?: number, s?: string) => {
      setTilesLoading(true);
      try {
        const currentPage = p ?? page;
        const currentSearch = s ?? search;
        const params = new URLSearchParams({
          page: String(currentPage),
          ...(currentSearch ? { search: currentSearch } : {}),
        });
        const res = await fetch(`/api/admin/tiles?${params}`);
        const data = await res.json();
        if (data.tiles) {
          setTiles(data.tiles);
        }
      } catch {
        // Handle error
      } finally {
        setTilesLoading(false);
      }
    },
    [page, search]
  );

  const repackGrid = async () => {
    setRepacking(true);
    try {
      const res = await fetch("/api/admin/repack", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setActionMsg(data.message || "Grid repacked");
        loadTiles();
      } else {
        setActionMsg(data.error || "Repack failed");
      }
    } catch {
      setActionMsg("Network error");
    } finally {
      setRepacking(false);
      setTimeout(() => setActionMsg(""), 3000);
    }
  };

  const handleAction = async (
    endpoint: string,
    body: Record<string, unknown>,
    autoRepack = false
  ) => {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.ok) {
        if (autoRepack) {
          setActionMsg("Action completed. Repacking grid…");
          await repackGrid();
        } else {
          setActionMsg("Action completed");
          loadTiles();
        }
      } else {
        setActionMsg(data.error || "Action failed");
      }
    } catch {
      setActionMsg("Network error");
    }
    setTimeout(() => setActionMsg(""), 3000);
  };

  const handleBan = async () => {
    if (!banDeviceId.trim()) return;
    await handleAction("/api/admin/ban", {
      deviceId: banDeviceId.trim(),
      reason: banReason.trim() || undefined,
    });
    setBanDeviceId("");
    setBanReason("");
  };

  const handleUnban = async (deviceId: string) => {
    await handleAction("/api/admin/unban", { deviceId });
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    loadTiles(1, search);
  };

  const openEditPosition = (tile: AdminTile) => {
    setEditingTile(tile);
    setEditX(String(tile.x));
    setEditY(String(tile.y));
  };

  const handleMoveSubmit = async () => {
    if (!editingTile) return;
    const newX = parseInt(editX, 10);
    const newY = parseInt(editY, 10);
    if (isNaN(newX) || isNaN(newY)) {
      setActionMsg("X and Y must be numbers");
      setTimeout(() => setActionMsg(""), 3000);
      return;
    }
    setEditLoading(true);
    try {
      const res = await fetch("/api/admin/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tileId: editingTile.id, x: newX, y: newY }),
      });
      const data = await res.json();
      if (res.ok) {
        setActionMsg(`Tile moved to (${newX}, ${newY}). Repacking…`);
        setEditingTile(null);
        await repackGrid();
      } else {
        setActionMsg(data.error || "Move failed");
      }
    } catch {
      setActionMsg("Network error");
    } finally {
      setEditLoading(false);
      setTimeout(() => setActionMsg(""), 3000);
    }
  };

  if (loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center">
        <div className="text-muted">Loading…</div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-dvh flex items-center justify-center px-4 py-14">
        <div className="w-full max-w-sm">
          <h1 className="text-xl font-bold text-center mb-6">Admin Login</h1>
          <form onSubmit={handleLogin} className="space-y-3">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              className="w-full border border-line px-3 py-2.5 text-sm focus:outline-none focus:border-ink bg-surface"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              className="w-full border border-line px-3 py-2.5 text-sm focus:outline-none focus:border-ink bg-surface"
            />
            {loginError && (
              <div className="text-xs text-ink bg-subtle p-2 border border-line">
                {loginError}
              </div>
            )}
            <button
              type="submit"
              disabled={loginLoading}
              className="w-full bg-ink text-surface py-2.5 text-sm font-medium disabled:opacity-50"
            >
              {loginLoading ? "Signing in…" : "Sign In"}
            </button>
          </form>
          <p className="text-xs text-muted text-center mt-4">
            Default: admin@tiles.app / admin123
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-surface">
      {/* Header */}
      <div className="theme-toolbar sticky top-0 z-10 bg-surface border-b border-line pl-4 py-3 flex items-center justify-between">
        <h1 className="text-lg font-bold">Admin Panel</h1>
        <a href="/" className="text-xs text-muted hover:text-ink">
          ← Back to site
        </a>
      </div>

      <div className="max-w-4xl mx-auto p-4 space-y-6">
        {/* Status message */}
        {actionMsg && (
          <div className="text-xs bg-subtle border border-line p-2">
            {actionMsg}
          </div>
        )}

        {/* Edit Position Modal */}
        {editingTile && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30">
            <div className="bg-surface border border-line p-5 w-full max-w-sm mx-4 max-h-[calc(100dvh-2rem)] overflow-y-auto">
              <h3 className="text-sm font-bold mb-4">Edit Tile Position</h3>
              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 border border-line shrink-0">
                  {editingTile.imageData && (
                    <img
                      src={`data:image/png;base64,${editingTile.imageData}`}
                      alt=""
                      className="w-full h-full"
                      style={{ imageRendering: "pixelated" }}
                    />
                  )}
                </div>
                <div>
                  <div className="text-sm font-medium wrap-anywhere">{editingTile.name}</div>
                  <div className="text-xs text-muted">
                    Current: ({editingTile.x}, {editingTile.y})
                  </div>
                </div>
              </div>
              <div className="flex gap-2 mb-4">
                <div className="min-w-0 flex-1">
                  <label className="block text-xs text-muted uppercase tracking-wider mb-1">
                    X
                  </label>
                  <input
                    type="number"
                    value={editX}
                    onChange={(e) => setEditX(e.target.value)}
                    className="w-full border border-line px-3 py-2 text-sm focus:outline-none focus:border-ink"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <label className="block text-xs text-muted uppercase tracking-wider mb-1">
                    Y
                  </label>
                  <input
                    type="number"
                    value={editY}
                    onChange={(e) => setEditY(e.target.value)}
                    className="w-full border border-line px-3 py-2 text-sm focus:outline-none focus:border-ink"
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setEditingTile(null)}
                  className="flex-1 border border-line py-2 text-xs font-medium hover:border-ink transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleMoveSubmit}
                  disabled={editLoading}
                  className="flex-1 bg-ink text-surface py-2 text-xs font-medium hover:bg-emphasis transition-colors disabled:opacity-50"
                >
                  {editLoading ? "Moving…" : "Move Tile"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Repack + Ban section */}
        <div className="grid gap-4 sm:grid-cols-2">
          {/* Repack */}
          <div className="min-w-0 border border-line p-4">
            <h2 className="text-sm font-bold mb-2">Repack Grid</h2>
            <p className="text-xs text-muted mb-3">
              Removes all gaps in the spiral. Run after deleting, hiding, or moving tiles.
            </p>
            <button
              onClick={() => {
                if (confirm("Repack all tiles? This will reassign positions.")) {
                  repackGrid();
                }
              }}
              disabled={repacking}
              className="w-full bg-ink text-surface py-2 text-xs font-medium hover:bg-emphasis disabled:opacity-50"
            >
              {repacking ? "Repacking…" : "Repack Grid"}
            </button>
          </div>

          {/* Ban */}
          <div className="min-w-0 border border-line p-4">
            <h2 className="text-sm font-bold mb-2">Ban / Unban Device</h2>
            <div className="flex gap-2 flex-wrap">
              <input
                type="text"
                value={banDeviceId}
                onChange={(e) => setBanDeviceId(e.target.value)}
                placeholder="Device ID"
                className="flex-1 min-w-[150px] border border-line px-3 py-2 text-xs focus:outline-none focus:border-ink"
              />
              <input
                type="text"
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                placeholder="Reason"
                className="flex-1 min-w-[100px] border border-line px-3 py-2 text-xs focus:outline-none focus:border-ink"
              />
            </div>
            <div className="flex gap-2 mt-2">
              <button
                onClick={handleBan}
                className="flex-1 bg-ink text-surface px-4 py-2 text-xs font-medium hover:bg-emphasis"
              >
                Ban
              </button>
              <button
                onClick={() =>
                  banDeviceId.trim() && handleUnban(banDeviceId.trim())
                }
                className="flex-1 border border-line px-4 py-2 text-xs font-medium hover:border-ink"
              >
                Unban
              </button>
            </div>
          </div>
        </div>

        {/* Search */}
        <div>
          <form onSubmit={handleSearch} className="flex flex-wrap gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or device ID…"
              className="min-w-0 flex-[1_1_10rem] border border-line px-3 py-2 text-sm focus:outline-none focus:border-ink"
            />
            <button
              type="submit"
              className="border border-line px-4 py-2 text-xs font-medium hover:border-ink"
            >
              Search
            </button>
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setPage(1);
                  loadTiles(1, "");
                }}
                className="text-xs text-muted hover:text-ink px-2"
              >
                Clear
              </button>
            )}
          </form>
        </div>

        {/* Tiles list */}
        <div className="border border-line">
          <div className="border-b border-line px-4 py-2 flex items-center justify-between">
            <h2 className="text-sm font-bold">Tiles</h2>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  const p = Math.max(1, page - 1);
                  setPage(p);
                  loadTiles(p);
                }}
                disabled={page <= 1}
                className="text-xs border border-line px-2 py-1 disabled:opacity-30"
              >
                ← Prev
              </button>
              <span className="text-xs text-muted py-1">Page {page}</span>
              <button
                onClick={() => {
                  const p = page + 1;
                  setPage(p);
                  loadTiles(p);
                }}
                disabled={tiles.length < 20}
                className="text-xs border border-line px-2 py-1 disabled:opacity-30"
              >
                Next →
              </button>
            </div>
          </div>

          {tilesLoading ? (
            <div className="p-4 text-center text-xs text-muted">
              Loading…
            </div>
          ) : tiles.length === 0 ? (
            <div className="p-4 text-center text-xs text-muted">
              No tiles found
            </div>
          ) : (
            <div className="divide-y divide-line">
              {tiles.map((tile) => (
                <div
                  key={tile.id}
                  className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-3 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:px-4"
                >
                  <div className="w-10 h-10 border border-line shrink-0">
                    {tile.imageData && (
                      <img
                        src={`data:image/png;base64,${tile.imageData}`}
                        alt=""
                        className="w-full h-full"
                        style={{ imageRendering: "pixelated" }}
                      />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium wrap-anywhere">
                      {tile.name}
                      <span
                        className={`ml-2 text-xs px-1.5 py-0.5 border ${
                          tile.status === "active"
                            ? "text-ink border-line"
                            : "text-muted border-line bg-subtle"
                        }`}
                      >
                        {tile.status}
                      </span>
                    </div>
                    <div className="text-xs text-muted mt-0.5 truncate">
                      ({tile.x},{tile.y}) · #{tile.n} ·{" "}
                      {new Date(tile.createdAt).toLocaleString()}
                    </div>
                    <div className="text-xs text-muted truncate">
                      Device: {tile.deviceId}
                    </div>
                  </div>
                  <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-1 sm:justify-end">
                    <button
                      onClick={() => openEditPosition(tile)}
                      className="min-h-9 text-xs border border-line px-2 py-1 hover:border-ink"
                    >
                      Move
                    </button>
                    {tile.status === "active" ? (
                      <button
                        onClick={() =>
                          handleAction(
                            "/api/admin/hide",
                            { tileId: tile.id },
                            true
                          )
                        }
                        className="min-h-9 text-xs border border-line px-2 py-1 hover:border-ink"
                      >
                        Hide
                      </button>
                    ) : (
                      <button
                        onClick={() =>
                          handleAction(
                            "/api/admin/unhide",
                            { tileId: tile.id },
                            true
                          )
                        }
                        className="min-h-9 text-xs border border-line px-2 py-1 hover:border-ink"
                      >
                        Unhide
                      </button>
                    )}
                    <button
                      onClick={() => {
                        if (confirm("Permanently delete this tile?")) {
                          handleAction(
                            "/api/admin/delete",
                            { tileId: tile.id },
                            true
                          );
                        }
                      }}
                      className="min-h-9 text-xs border border-ink bg-ink text-surface px-2 py-1 hover:bg-emphasis"
                    >
                      Delete
                    </button>
                    <button
                      onClick={() => {
                        setBanDeviceId(tile.deviceId);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className="min-h-9 text-xs border border-line px-2 py-1 hover:border-ink"
                    >
                      Ban
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
