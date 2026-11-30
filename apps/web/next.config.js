const isDesktopBuild = process.env.NEXT_PUBLIC_DOZU_BUILD_PROFILE === 'desktop';

/** @type {import('next').NextConfig} */
const nextConfig = {
    output: 'standalone',
    experimental: { outputFileTracingRoot: require('path').resolve(__dirname, '../..') },
    // Keep locale middleware rewrites on the supervisor's exact IPv4 origin.
    skipMiddlewareUrlNormalize: isDesktopBuild,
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
        unoptimized: isDesktopBuild,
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

module.exports = nextConfig;
