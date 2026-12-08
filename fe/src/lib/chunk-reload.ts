// Tab mở từ trước một lần deploy mới vẫn giữ tên chunk cũ (vd. layout-view-<hash>.js).
// Bản mới đã xóa các file đó nên import() lỗi. Tải lại trang để lấy index.html mới,
// có chặn lặp: nếu vừa reload trong 10 giây thì để ErrorBoundary hiện lỗi như thường.

const RELOAD_KEY = "chunk-reload-at";
const RELOAD_GUARD_MS = 10_000;

const CHUNK_ERROR_PATTERNS = [
  "Failed to fetch dynamically imported module", // Chrome, Edge
  "error loading dynamically imported module", // Firefox
  "Importing a module script failed", // Safari
  "Unable to preload CSS", // Vite preload CSS
];

export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return CHUNK_ERROR_PATTERNS.some((p) => message.includes(p));
}

/** Tải lại trang một lần. Trả về true nếu đã gọi reload. */
export function reloadForNewDeploy(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    if (Date.now() - last < RELOAD_GUARD_MS) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    // sessionStorage bị chặn: vẫn reload, chấp nhận không có chặn lặp
  }
  window.location.reload();
  return true;
}

/** Bắt lỗi preload/import chunk của Vite trước khi nó tới ErrorBoundary. */
export function registerChunkReload(): void {
  window.addEventListener("vite:preloadError", (event) => {
    if (reloadForNewDeploy()) event.preventDefault();
  });
}
