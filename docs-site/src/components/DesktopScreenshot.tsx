import useBaseUrl from '@docusaurus/useBaseUrl';
import type {ReactNode} from 'react';

export default function DesktopScreenshot({name, alt, children}: {
  name: string;
  alt: string;
  children: ReactNode;
}) {
  const src = useBaseUrl('/img/' + name);
  return (
    <figure className="desktopScreenshotFrame">
      <img src={src} alt={alt} loading="lazy" className="desktopScreenshot" />
      <figcaption>{children}</figcaption>
    </figure>
  );
}
