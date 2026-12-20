export interface AccountIconSource {
  src: string;
  srcSet: string;
}

export type AccountIconImages = Record<'bank' | 'bkash' | 'cash', AccountIconSource>;

/** Account names are adjacent, so the image is decorative in every placement. */
export function AccountIcon({
  image,
  className = '',
}: {
  image: AccountIconSource;
  className?: string;
}) {
  return (
    <span className={`account-image ${className}`} aria-hidden="true">
      <img
        src={image.src}
        srcSet={image.srcSet}
        alt=""
        width={38}
        height={38}
        loading="lazy"
        decoding="async"
      />
    </span>
  );
}
