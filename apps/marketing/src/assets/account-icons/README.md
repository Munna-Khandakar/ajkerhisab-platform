# Landing account images

Original files downloaded from the URLs supplied by the product owner on 2026-12-20:

- `bkash.jpg`: https://static.vecteezy.com/system/resources/previews/039/340/798/non_2x/bkash-logo-free-vector.jpg
- `bangladesh-bank.png`: https://images.seeklogo.com/logo-png/21/1/bangladesh-bank-logo-png_seeklogo-219689.png
- `taka.jpg`: https://media.istockphoto.com/id/2085300735/vector/bangladeshi-taka-vector-illustration-bangladesh-money-set-bundle-banknotes-money-bag-200.jpg?s=612x612&w=0&k=20&c=eCyvWizPq7WAoxUulgqbxGVRL6fWc-hncRkG9XyUA7M=

Used in the stacked sample cards, the hero's floating bKash card, and the dashboard preview's
Overview/Accounts lists. `AccountIcon.tsx` is the shared renderer; `lib/account-icons.ts`
prepares small WebP variants in Astro frontmatter and passes plain image URLs into the
interactive preview. Originals remain unchanged. Normal/high-density variants are served
from the marketing origin. Images are decorative because each account name is already
present beside its image.

These are third-party supplied assets; downloading them does not assign them the repository's
license or imply an endorsement by the depicted institutions.
