// Path helpers for grouping sessions by working directory.
// Windows paths compare case-insensitively; WSL / POSIX paths are case-sensitive.

const UNC_WSL = /^\/\/(wsl\$|wsl\.localhost)\//i;

/**
 * DSH's window is on Windows (navigator.userAgentData.platform / navigator.platform): only there is a
 * POSIX path a WSL session (buildWorld's windowsHost). Unknown counts as Windows.
 */
export function windowsUi(nav = typeof navigator !== "undefined" ? navigator : null) {
  const p = String(nav?.userAgentData?.platform || nav?.platform || "");
  return !p || /^win/i.test(p);
}

/** True for a WSL / POSIX path ("/home/mu/x") or a Windows UNC path into WSL ("\\wsl$\Ubuntu\..."). */
export function isWslPath(p) {
  if (typeof p !== "string") return false;
  const s = p.trim().replace(/\\/g, "/");
  return (s.startsWith("/") && !s.startsWith("//")) || UNC_WSL.test(s);
}

/** Normalised key: forward slashes, no trailing slash, lower case unless POSIX. "" for no path. */
export function normPath(p) {
  if (typeof p !== "string") return "";
  let s = p.trim().replace(/\\/g, "/");
  if (!s) return "";
  const unc = s.startsWith("//");
  const posix = s.startsWith("/") && !unc;
  s = (unc ? "//" : "") + s.slice(unc ? 2 : 0).replace(/\/{2,}/g, "/");
  if (s.length > 1) s = s.replace(/\/+$/, "");
  return posix ? s : s.toLowerCase();
}

/** Home directories and drive roots: sessions opened there say nothing about a project. */
export function isHomeLike(norm) {
  if (!norm) return true;
  return /^[a-z]:\/users\/[^/]+$/.test(norm)
    || /^[a-z]:$/.test(norm)
    || /^\/home\/[^/]+$/.test(norm)
    || /^\/Users\/[^/]+$/.test(norm) // (macOS)
    || norm === "/root" || norm === "/" || norm === "/home";
}

/** cwd is the workspace path or inside it. Both already normalised. */
export function isUnder(cwdNorm, wsNorm) {
  if (!cwdNorm || !wsNorm) return false;
  return cwdNorm === wsNorm || cwdNorm.startsWith(wsNorm.endsWith("/") ? wsNorm : wsNorm + "/");
}

/** Last path segment, original case. */
export function baseName(p) {
  return String(p ?? "").split(/[\\/]/).filter(Boolean).pop() ?? "";
}
