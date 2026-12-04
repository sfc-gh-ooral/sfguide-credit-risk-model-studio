import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="max-w-xl py-16">
      <div className="eyebrow mb-2">Page not found</div>
      <h1 className="font-display text-3xl md:text-[40px] leading-tight text-ink">This page isn&apos;t part of the studio</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-ink-2">The link may be out of date. The portfolio overview is the start of the walkthrough.</p>
      <Link href="/" className="btn btn-primary mt-6"><ArrowLeft className="w-4 h-4" aria-hidden />Back to the portfolio</Link>
    </div>
  );
}
