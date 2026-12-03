import type { Metadata } from "next";
import "./globals.css";
import { VILLAGE_NAME } from "@/constants/villageBrand";

export const metadata: Metadata = {
  metadataBase: new URL("https://lessor-panda-village.vercel.app"),
  title: VILLAGE_NAME,
  description: "레파와 레미가 지내는 강가 마을. 이름을 정하고 산책하며 둘을 만나는 3D 웹 게임.",
  openGraph: {
    title: VILLAGE_NAME,
    siteName: VILLAGE_NAME,
    description: "레파와 레미가 지내는 강가 마을에서의 산책.",
    url: "/",
    images: [{ url: "/images/village/share.jpg", width: 1200, height: 630, alt: "레파빌리지의 레파와 레미" }],
    locale: "ko_KR",
    type: "website",
  },
  twitter: { card: "summary_large_image", title: VILLAGE_NAME, images: ["/images/village/share.jpg"] },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="flex flex-col">{children}</body>
    </html>
  );
}
