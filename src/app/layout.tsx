import type { Metadata } from 'next';
import type { JSX } from 'react';
import { Figtree, IBM_Plex_Mono, Newsreader } from 'next/font/google';
import './globals.css';

// next/font downloads the files at build time and serves them from this server, so the browser asks no one else.
// Only the weights the screens use are listed: 400 for text, 500 for emphasis, 600 for bold.
const figtree = Figtree({
    variable: '--font-figtree',
    subsets: ['latin'],
    weight: ['400', '500', '600'],
});

// Headings and the text of questions. Static weights, because the variable file would also carry the optical-size
// axis, which makes it larger for no visible gain at these sizes.
const newsreader = Newsreader({
    variable: '--font-newsreader',
    subsets: ['latin'],
    weight: ['400', '500'],
});

const plexMono = IBM_Plex_Mono({
    variable: '--font-plex-mono',
    subsets: ['latin'],
    weight: '400',
});

export const metadata: Metadata = {
    title: 'AWS Learning Platform',
    description: 'AWS certification study and quiz platform',
};

const RootLayout = ({
    children,
}: Readonly<{
    children: React.ReactNode;
}>): JSX.Element => {
    return (
        // The variables are on <html>, where the theme's font stacks and the page's base styles are resolved.
        <html lang="en" className={`${figtree.variable} ${newsreader.variable} ${plexMono.variable}`}>
            <body className="antialiased">{children}</body>
        </html>
    );
};

export default RootLayout;
