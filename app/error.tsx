"use client";

import { Footer, Header } from "@/components/ui";

export default function PageError({ reset }: { reset: () => void }) {
  return (
    <>
      <Header />
      <main className="reading">
        <h1>This page couldn’t open.</h1>
        <p role="alert">
          Try again or return to your albums. Keep your browser data so
          AlbumDays can reopen your local library.
        </p>
        <button type="button" className="pill solid mt-8" onClick={reset}>
          Try again
        </button>
      </main>
      <Footer />
    </>
  );
}
