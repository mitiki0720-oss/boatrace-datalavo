// The map is embedded only in the validated optimized publication build.
const optimizedImages: Record<string, string> = (() => {
	try {
		const parsed = JSON.parse(import.meta.env.VITE_BOAT_WEBP_MAP || "{}");
		return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
	} catch { return {}; }
})();

export function withBasePath(path: string): string {
	if (!path) {
		return import.meta.env.BASE_URL || "/";
	}

	if (/^(?:[a-z]+:)?\/\//i.test(path) || path.startsWith("data:")) {
		return path;
	}

	const baseUrl = import.meta.env.BASE_URL || "/";
	const normalizedBaseUrl = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
	const normalizedPath = path.startsWith("/") ? path.slice(1) : path;

	const mapped = Object.prototype.hasOwnProperty.call(optimizedImages, normalizedPath) ? optimizedImages[normalizedPath] : undefined;
	return `${normalizedBaseUrl}${typeof mapped === "string" && mapped === normalizedPath.replace(/\.png$/, ".webp") ? mapped : normalizedPath}`;
}