import {
	Action,
	ActionPanel,
	closeMainWindow,
	getApplications,
	Grid,
	Icon,
	open,
	showToast,
	Toast,
	type Application,
} from "@vicinae/api";
import { readFile } from "node:fs/promises";
import { useEffect, useState } from "react";
import iconMap from "./icon-map.json";

type AppEntry = Application & {
	section: string;
	iconSource: string | { fileIcon: string };
};

function sectionFor(name: string) {
	const firstCharacter = name.trim().charAt(0).toUpperCase();
	return /^[A-Z]$/.test(firstCharacter) ? firstCharacter : "#";
}

async function loadApplications(): Promise<AppEntry[]> {
	const applications = await getApplications();
	const entries = await Promise.all(
		applications.map(async (application) => {
			let iconName = application.icon || "";
			let desktopIcon = "";
			try {
				const desktopEntry = await readFile(application.path, "utf8");
				desktopIcon = desktopEntry.match(/^Icon=(.*)$/m)?.[1]?.trim() || "";
			} catch {
				// Some applications do not expose a readable desktop entry.
			}
			if (!iconName) iconName = desktopIcon;

			const packagedIcons = iconMap as Record<string, string>;
			const packagedIcon =
				packagedIcons[iconName.toLowerCase()] ||
				packagedIcons[desktopIcon.toLowerCase()];

			return {
				...application,
				section: sectionFor(application.name),
				iconSource:
					packagedIcon || application.icon || { fileIcon: application.path },
			};
		}),
	);

	return entries.sort((a, b) => a.name.localeCompare(b.name));
}

async function launchApplication(application: Application) {
	await closeMainWindow({ clearRootSearch: true });
	await open("", application);
}

function AppItem({ application }: { application: AppEntry }) {
	return (
		<Grid.Item
			id={application.id}
			title={application.name}
			content={application.iconSource}
			icon={application.iconSource}
			keywords={[application.id]}
			actions={
				<ActionPanel>
					<Action
						title={`Open ${application.name}`}
						icon={Icon.AppWindow}
						onAction={() => launchApplication(application)}
					/>
				</ActionPanel>
			}
		/>
	);
}

export default function Launchpad() {
	const [applications, setApplications] = useState<AppEntry[]>([]);
	const [isLoading, setIsLoading] = useState(true);
	const alphabeticalSections = Array.from(
		new Set(applications.map((application) => application.section)),
	).sort((a, b) => {
		if (a === "#") return 1;
		if (b === "#") return -1;
		return a.localeCompare(b);
	});

	useEffect(() => {
		let active = true;

		loadApplications()
			.then((loaded) => {
				if (active) setApplications(loaded);
			})
			.catch((error) => {
				if (!active) return;
				showToast({
					style: Toast.Style.Failure,
					title: "Could not load applications",
					message: error instanceof Error ? error.message : String(error),
				});
			})
			.finally(() => {
				if (active) setIsLoading(false);
			});

		return () => {
			active = false;
		};
	}, []);

	return (
		<Grid
			columns={5}
			aspectRatio="1"
			fit={Grid.Fit.Contain}
			inset={Grid.Inset.Medium}
			isLoading={isLoading}
			searchBarPlaceholder="Applications"
			navigationTitle="Applications"
		>
			{alphabeticalSections.map((section) => {
				const sectionApps = applications.filter(
					(application) => application.section === section,
				);
				if (sectionApps.length === 0) return null;

				return (
					<Grid.Section key={section} title={section} columns={5}>
						{sectionApps.map((application) => (
							<AppItem key={application.id} application={application} />
						))}
					</Grid.Section>
				);
			})}
			{!isLoading && applications.length === 0 ? (
				<Grid.EmptyView
					title="No applications found"
					description="Vicinae did not return any installed applications."
					icon={Icon.AppWindow}
				/>
			) : null}
		</Grid>
	);
}
