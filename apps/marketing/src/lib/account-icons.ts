import { getImage } from 'astro:assets';
import type { ImageMetadata } from 'astro';
import bank from '../assets/account-icons/bangladesh-bank.png';
import bkash from '../assets/account-icons/bkash.jpg';
import cash from '../assets/account-icons/taka.jpg';
import type { AccountIconImages, AccountIconSource } from '../components/AccountIcon';

async function optimizeIcon(src: ImageMetadata): Promise<AccountIconSource> {
  const [standard, retina] = await Promise.all([
    getImage({ src, width: 38, height: 38, format: 'webp' }),
    getImage({ src, width: 76, height: 76, format: 'webp' }),
  ]);
  return { src: standard.src, srcSet: `${standard.src} 1x, ${retina.src} 2x` };
}

/** Called only by Astro frontmatter; React receives serializable, optimized local URLs. */
export async function getAccountIconImages(): Promise<AccountIconImages> {
  const [bankImage, bkashImage, cashImage] = await Promise.all([
    optimizeIcon(bank),
    optimizeIcon(bkash),
    optimizeIcon(cash),
  ]);
  return { bank: bankImage, bkash: bkashImage, cash: cashImage };
}
