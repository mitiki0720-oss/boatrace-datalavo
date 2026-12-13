import { boatTheme } from "../../lib/theme";

type SiteHeaderProps = {
	currentHash: string;
};

const headerStyle = {
	position: "sticky" as const,
	top: 0,
	zIndex: 10,
	backdropFilter: "blur(18px)",
	background: "rgba(245, 251, 255, 0.82)",
	borderBottom: `1px solid ${boatTheme.colors.line}`,
};

const innerStyle = {
	width: "min(1600px, calc(100% - 48px))",
	margin: "0 auto",
	padding: "16px 0",
	display: "flex",
	alignItems: "center",
	justifyContent: "space-between",
	gap: "20px",
	flexWrap: "wrap" as const,
};

const brandBlockStyle = {
	display: "grid",
	gap: "6px",
};

const kickerStyle = {
	fontSize: "12px",
	letterSpacing: "0.24em",
	textTransform: "uppercase" as const,
	color: boatTheme.colors.aquaDeep,
	fontWeight: 700,
};

const titleStyle = {
	margin: 0,
	fontSize: "clamp(26px, 2.2vw, 36px)",
	lineHeight: 1.1,
	fontWeight: 800,
	color: boatTheme.colors.navy,
};

const sublineStyle = {
	margin: 0,
	fontSize: "14px",
	color: boatTheme.colors.muted,
};

const navStyle = {
	display: "flex",
	alignItems: "center",
	gap: "10px",
	flexWrap: "wrap" as const,
};

const navItems = [
	{ label: "Dashboard", hash: "#dashboard-page" },
	{ label: "Today", hash: "#races-page" },
	{ label: "Prediction", hash: "#prediction-page" },
	{ label: "Review", hash: "#review-page" },
	{ label: "Mobile", hash: "#mobile-page" },
];

export function SiteHeader({ currentHash }: SiteHeaderProps) {
	return (
		<header style={headerStyle}>
			<div style={innerStyle}>
				<div style={brandBlockStyle}>
					<span style={kickerStyle}>RACE DATA &amp; ANALYSIS</span>
					<h1 style={titleStyle}>KURARI DATA LAVO</h1>
					<p style={sublineStyle}>BOAT RACE EDITION｜展示・進入・モーター・水面を読む</p>
				</div>

				<nav aria-label="Primary" style={navStyle}>
					{navItems.map((item) => {
						const isActive = currentHash === item.hash;

						return (
							<a
								key={item.hash}
								href={item.hash}
								style={{
									padding: "10px 16px",
									borderRadius: "999px",
									border: `1px solid ${isActive ? boatTheme.colors.navy : boatTheme.colors.line}`,
									background: isActive ? boatTheme.colors.navy : "rgba(255, 255, 255, 0.72)",
									color: isActive ? boatTheme.colors.foam : boatTheme.colors.muted,
									fontSize: "15px",
									fontWeight: isActive ? 800 : 700,
									lineHeight: 1.2,
									whiteSpace: "nowrap" as const,
									textDecoration: "none",
									boxShadow: isActive ? boatTheme.shadow.soft : "none",
								}}
							>
								{item.label}
							</a>
						);
					})}
				</nav>
			</div>
		</header>
	);
}
