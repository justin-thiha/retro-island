import { useState } from 'react';
import { ELSEWHERE_COPY as E } from './copy';

/** What a phone shows in place of the facilitator's controls (D24). */
export function ElsewhereLine({ link }: { /** Null when this browser does not hold it. */ link: string | null }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = (text: string) => {
    // Absent on a page not served over HTTPS.
    const write = navigator.clipboard?.writeText(text) ?? Promise.reject();
    write.then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  return (
    <>
      <p data-facilitator-elsewhere="">{E.line}</p>
      {link !== null && (
        <button type="button" className="btn" data-facilitator-copy="" onClick={() => copy(link)}>
          {copied ? E.copied : E.copy}
        </button>
      )}
      {link !== null && copied === false && (
        <p className="command-link" role="status">
          {E.copyFailed} <code>{link}</code>
        </p>
      )}
      <span className="sr-only" role="status">
        {copied && E.copied}
      </span>
    </>
  );
}
