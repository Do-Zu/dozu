// DOZU_TARGET=desktop builds the Desktop App's UI: a static export loaded from files by Electron
// (docs/adr/0009), run through apps/desktop/scripts/build-ui.cjs, which also drops the pages that
// do not ship. Without it this config is the Website build, unchanged.
const isDesktopTarget = process.env.DOZU_TARGET === 'desktop';

/** @type {import('next').NextConfig} */
const websiteConfig = {
    // Only the Docker image asks for the standalone server. On Windows its output links back into node_modules, and
    // Next 14 empties .next by following links, so the next build or dev run would delete the installed packages.
    output: process.env.NEXT_STANDALONE === '1' ? 'standalone' : undefined,
    experimental: { outputFileTracingRoot: require('path').resolve(__dirname, '../..') },
    reactStrictMode: false,
    env: {},
    eslint: {
        ignoreDuringBuilds: true,
    },
    async rewrites() {
        return [
            {
                source: '/api/proxy/:path*',
                destination: 'https://www.youtube.com/:path*',
            },
        ];
    },
    images: {
        remotePatterns: [
            {
                protocol: 'https',
                hostname: 'res.cloudinary.com',
                port: '',
                pathname: '/**',
            },
            {
                protocol: 'https',
                hostname: 'images.unsplash.com',
                port: '',
                pathname: '/**',
            },
            {
                protocol: 'https',
                hostname: 'framerusercontent.com',
                port: '',
                pathname: '/**',
            },
        ],
    },
};

/** @type {import('next').NextConfig} */
const desktopConfig = {
    output: 'export',
    trailingSlash: false,
    reactStrictMode: false,
    env: { NEXT_PUBLIC_DOZU_TARGET: 'desktop' },
    eslint: { ignoreDuringBuilds: true },
    images: { unoptimized: true },
};

module.exports = isDesktopTarget ? desktopConfig : websiteConfig;
