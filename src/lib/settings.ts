const HOVER_ZOOM_KEY = "sparks_setting_hover_zoom";

export function getHoverZoomSetting(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const val = localStorage.getItem(HOVER_ZOOM_KEY);
    if (val === null) return true; // Default enabled
    return val === "true";
  } catch {
    return true;
  }
}

export function setHoverZoomSetting(enabled: boolean): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(HOVER_ZOOM_KEY, enabled ? "true" : "false");
  window.dispatchEvent(new Event("sparks:settings-updated"));
}
