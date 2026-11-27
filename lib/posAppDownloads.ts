/**
 * Direct download links for the Riskyc POS installers, read from the public GitHub releases of Kams2004/riskyc-pos
 * (the same releases the installed tills update themselves from). Each kind of file is taken from the newest release
 * that has one, so the phone app (.apk) can be attached to any release — including a desktop one — and still be found.
 */
const REPO = "Kams2004/riskyc-pos";
export const POS_RELEASES_PAGE = `https://github.com/${REPO}/releases/latest`;

export type PosAppKind = "windows" | "linuxAppImage" | "linuxDeb" | "android";

export interface PosAppDownload {
  kind: PosAppKind;
  url: string;
  version: string;
  sizeMb: number;
}

const MATCHERS: { kind: PosAppKind; test: RegExp }[] = [
  { kind: "windows", test: /x64-setup\.exe$/i },
  { kind: "linuxAppImage", test: /\.AppImage$/i },
  { kind: "linuxDeb", test: /\.deb$/i },
  // Only the phone app's own release file (riskyc-pos-X.Y.Z.apk), not test builds with extra words in the name.
  { kind: "android", test: /^riskyc-pos-\d+\.\d+\.\d+\.apk$/i },
];

interface GithubRelease {
  tag_name: string;
  draft: boolean;
  prerelease: boolean;
  published_at: string | null;
  assets: { name: string; browser_download_url: string; size: number }[];
}

/** The newest installer of each kind, in a fixed order (Windows first). Throws when GitHub can't be reached. */
export async function fetchPosAppDownloads(): Promise<PosAppDownload[]> {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=20`, {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const releases = ((await res.json()) as GithubRelease[])
    .filter((r) => !r.draft && r.published_at)
    .sort((a, b) => Date.parse(b.published_at!) - Date.parse(a.published_at!));

  const found: PosAppDownload[] = [];
  for (const { kind, test } of MATCHERS) {
    // Phone APKs can sit on any release (several on the same one): offer the highest version, which is also
    // what the phone app's own update check installs.
    if (kind === "android") {
      const apks = releases.flatMap((r) => r.assets.filter((a) => test.test(a.name)));
      const best = apks.sort((a, b) => compareVersions(versionOf(b.name) ?? "0.0.0", versionOf(a.name) ?? "0.0.0"))[0];
      if (best) {
        found.push({
          kind,
          url: best.browser_download_url,
          version: versionOf(best.name) ?? "",
          sizeMb: Math.max(1, Math.round(best.size / 1_000_000)),
        });
      }
      continue;
    }
    // Desktop installers come from regular releases only — what the tills' self-update also uses.
    const candidates = releases.filter((r) => !r.prerelease);
    for (const release of candidates) {
      const asset = release.assets.find((a) => test.test(a.name) && !a.name.endsWith(".sig"));
      if (asset) {
        found.push({
          kind,
          url: asset.browser_download_url,
          version: versionOf(asset.name) ?? release.tag_name.replace(/^[^\d]*/, ""),
          sizeMb: Math.max(1, Math.round(asset.size / 1_000_000)),
        });
        break;
      }
    }
  }
  return found;
}

/** -1, 0 or 1 comparing "1.10.0" and "1.9.2" numerically. */
function compareVersions(a: string, b: string): number {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0) ? -1 : 1;
  return 0;
}

/** "Riskyc.POS_0.1.8_x64-setup.exe" → "0.1.8", "riskyc-pos-1.0.1.apk" → "1.0.1". */
function versionOf(fileName: string): string | null {
  return fileName.match(/(\d+\.\d+\.\d+)/)?.[1] ?? null;
}
