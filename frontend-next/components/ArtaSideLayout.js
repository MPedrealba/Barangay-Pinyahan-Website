'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

const LEFT_POSTER = {
  src: '/images/ARTA.png',
  alt: 'ARTA - Bawal ang Red Tape (R.A. 11032) Official Poster',
  title: 'Anti-Red Tape Authority (R.A. 11032)',
};

const RIGHT_POSTER = {
  src: '/images/no%20noon%20break.jpg',
  alt: 'No Noon Break Policy (R.A. 9485) Official Poster',
  title: 'No Noon Break Policy (R.A. 9485)',
};

function PosterFrame({ poster, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(poster)}
      aria-label={`Enlarge ${poster.title}`}
      className="group relative w-full overflow-hidden rounded-xl border border-gray-200 bg-white shadow-md hover:shadow-xl transition-all duration-200 cursor-pointer p-0 block focus:outline-none focus:ring-2 focus:ring-[#006eb3]"
    >
      <img
        src={poster.src}
        alt={poster.alt}
        loading="lazy"
        className="w-full h-auto block transition-transform duration-300 group-hover:scale-[1.02]"
      />
      <span className="pointer-events-none absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 bg-black/75 text-white text-[11px] font-semibold px-2.5 py-1 rounded-full opacity-0 group-hover:opacity-100 transition-opacity shadow">
        <i className="fas fa-search-plus" aria-hidden="true" />
        <span>View</span>
      </span>
    </button>
  );
}

/**
 * Wraps page content with the ARTA (left) and No Noon Break (right) poster images
 * on desktop viewports, stacking them side-by-side below the content on smaller screens.
 */
export default function ArtaSideLayout({ children, className = '' }) {
  const [zoomedPoster, setZoomedPoster] = useState(null);

  useEffect(() => {
    if (!zoomedPoster) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setZoomedPoster(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [zoomedPoster]);

  return (
    <>
      <div className={`w-full max-w-[1480px] mx-auto ${className}`}>
        <div className="grid grid-cols-2 lg:grid-cols-[190px_minmax(0,1fr)_190px] xl:grid-cols-[225px_minmax(0,1fr)_225px] 2xl:grid-cols-[260px_minmax(0,1fr)_260px] gap-4 sm:gap-6 xl:gap-8 items-start">
          <aside
            aria-label={LEFT_POSTER.title}
            className="col-span-1 order-2 lg:order-1 lg:sticky lg:top-6"
          >
            <PosterFrame poster={LEFT_POSTER} onSelect={setZoomedPoster} />
          </aside>

          <div className="col-span-2 lg:col-span-1 order-1 lg:order-2 min-w-0">
            {children}
          </div>

          <aside
            aria-label={RIGHT_POSTER.title}
            className="col-span-1 order-3 lg:sticky lg:top-6"
          >
            <PosterFrame poster={RIGHT_POSTER} onSelect={setZoomedPoster} />
          </aside>
        </div>
      </div>

      {zoomedPoster && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={zoomedPoster.title}
          onClick={() => setZoomedPoster(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-2xl w-full flex flex-col items-center gap-3"
          >
            <button
              type="button"
              onClick={() => setZoomedPoster(null)}
              aria-label="Close poster preview"
              className="self-end w-9 h-9 rounded-full bg-white/15 hover:bg-white/30 text-white border border-white/30 flex items-center justify-center cursor-pointer transition-colors"
            >
              <i className="fas fa-times" aria-hidden="true" />
            </button>

            <img
              src={zoomedPoster.src}
              alt={zoomedPoster.alt}
              className="max-h-[82vh] w-auto max-w-full rounded-xl shadow-2xl object-contain bg-white"
            />

            <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-white/90">
              <span className="font-semibold">{zoomedPoster.title}</span>
              <Link
                href="/citizens-charter"
                className="bg-[#006eb3] hover:bg-[#005a94] text-white font-bold px-3.5 py-1.5 rounded-full no-underline transition-colors"
              >
                View Citizen&apos;s Charter
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
