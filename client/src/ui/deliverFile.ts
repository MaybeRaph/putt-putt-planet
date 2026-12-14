import { h } from './dom';

/** Hand the player a file: the share sheet on phones, a download everywhere else. */
export async function deliverFile(file: File): Promise<'saved' | 'shared'> {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  const coarse = matchMedia('(pointer: coarse)').matches;
  if (coarse && nav.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: 'Putt-Putt Planet' });
    return 'shared';
  }
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return 'saved';
}
