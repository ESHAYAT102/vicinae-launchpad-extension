import { execFile } from "node:child_process";
import {
	access,
	copyFile,
	mkdir,
	readFile,
	readdir,
	rm,
	writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { basename, extname, join } from "node:path";
import { promisify } from "node:util";

type Candidate = { path: string; score: number };

const execFileAsync = promisify(execFile);
const projectRoot = join(import.meta.dir, "..");
const outputDirectory = join(projectRoot, "assets/app-icons");
const mapPath = join(projectRoot, "src/icon-map.json");

async function activeTheme() {
	try {
		const { stdout } = await execFileAsync("gsettings", [
			"get",
			"org.gnome.desktop.interface",
			"icon-theme",
		]);
		return stdout.trim().replace(/^['"]|['"]$/g, "") || "hicolor";
	} catch {
		return "hicolor";
	}
}

function score(path: string, rootPriority: number) {
	const scalable = path.includes("/scalable/") ? 1000 : 0;
	const size = Number(path.match(/\/(\d+)x\d+\//)?.[1] || 0);
	const svg = path.toLowerCase().endsWith(".svg") ? 100 : 0;
	return rootPriority + scalable + size + svg;
}

async function main() {
	const theme = await activeTheme();
	const desiredIcons = new Set<string>();
	const applicationRoots = [
		join(homedir(), ".local/share/applications"),
		"/usr/local/share/applications",
		"/usr/share/applications",
	];
	for (const root of applicationRoots) {
		let desktopFiles;
		try {
			desktopFiles = await readdir(root, { recursive: true });
		} catch {
			continue;
		}
		await Promise.all(
			desktopFiles
				.filter((file) => file.endsWith(".desktop"))
				.map(async (file) => {
					try {
						const contents = await readFile(join(root, file), "utf8");
						const icon = contents.match(/^Icon=(.*)$/m)?.[1]?.trim();
						if (icon && !icon.startsWith("/"))
							desiredIcons.add(icon.toLowerCase());
					} catch {
						// Ignore desktop entries that disappear during the scan.
					}
				}),
		);
	}
	const themeRoots = [
		join(homedir(), ".local/share/icons", theme),
		join(homedir(), ".icons", theme),
		join("/usr/share/icons", theme),
		join(homedir(), ".local/share/icons/hicolor"),
		"/usr/share/icons/hicolor",
		"/usr/share/pixmaps",
	];
	const icons = new Map<string, Candidate>();

	async function scan(directory: string, rootPriority: number): Promise<void> {
		let entries;
		try {
			entries = await readdir(directory, { withFileTypes: true });
		} catch {
			return;
		}

		await Promise.all(
			entries.map(async (entry) => {
				const path = join(directory, entry.name);
				if (entry.isDirectory()) return scan(path, rootPriority);
				if (!entry.isFile() && !entry.isSymbolicLink()) return;
				if (!/\.(png|svg|xpm)$/i.test(entry.name)) return;
				if (!path.includes("/apps/") && directory !== "/usr/share/pixmaps")
					return;

				const key = basename(entry.name, extname(entry.name)).toLowerCase();
				if (!desiredIcons.has(key)) return;
				const candidate = { path, score: score(path, rootPriority) };
				if (!icons.has(key) || candidate.score > icons.get(key)!.score)
					icons.set(key, candidate);
			}),
		);
	}

	for (let i = 0; i < themeRoots.length; i++) {
		try {
			await access(themeRoots[i]);
			await scan(themeRoots[i], (themeRoots.length - i) * 10000);
		} catch {
			// Missing inheritance roots are normal.
		}
	}

	await rm(outputDirectory, { recursive: true, force: true });
	await mkdir(outputDirectory, { recursive: true });
	const iconMap: Record<string, string> = {};
	let index = 0;
	for (const [name, candidate] of icons) {
		const extension = extname(candidate.path).toLowerCase();
		const filename = `${index}${extension}`;
		await copyFile(candidate.path, join(outputDirectory, filename));
		iconMap[name] = `app-icons/${filename}`;
		index++;
	}

	await writeFile(mapPath, `${JSON.stringify(iconMap, null, 2)}\n`);
	console.log(`Packaged ${index} icons from ${theme}`);
}

await main();
