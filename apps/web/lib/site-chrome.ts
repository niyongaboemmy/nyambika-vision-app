/** Browsing screens that carry the desktop nav and footer. Immersive ones (Looks, AR, showroom, shows), public
 *  one-offs (poll votes, passports) and the studio / admin shells draw their own chrome. */
const ON = /^\/(?:$|(?:bag|circle|closet|confirm|credits|custom|diary|family|join|looks$|makers|measurements|morning|muse|orders|own|saved|sew$|shop|signin|trust|tryon$|wardrobe)(?:\/|$)|mirror(?:\/3d)?\/?$|m\/[^/]+(?:\/pieces\/[^/]+)?\/?$)/;

export const hasSiteChrome = (path: string) => ON.test(path);

const MEMBERS_ONLY = /^\/(?:bag|circle|closet|custom|diary|f|family|g|gifts|looks$|measurements|mirror|morning|orders|own|saved|sew$|tryon$|wardrobe)(?:\/|$)/;

/** Signed-out shoppers go through sign in and land on the screen they picked. */
export const gated = (href: string, signedIn: boolean) => (!signedIn && MEMBERS_ONLY.test(href) ? `/signin?next=${encodeURIComponent(href)}` : href);

/** A garment's own page (the shop itself is `/m/<handle>`, its 3D room `/m/<handle>/showroom`). */
export const pieceHref = (handle: string, productId: string) => `/m/${handle}/pieces/${productId}`;
